import { useState } from 'react'
import { SetupStep, StepNote, type StepState } from '@/components/setup-step'
import { changeToPlusTier, nextNonce, readKeys, sendTx, setKeyRestrictions, type LighterAccount } from '@/data/lighter-account'
import type { StockMarket } from '@/data/lighter-markets'
import { useAction } from '@/hooks/use-action'
import { forgetAgentKey, saveAgentKey, type SavedAgentKey } from '@/lib/agent-key-store'
import { walletRequest } from '@/lib/browser-wallet'
import { freeKeySlot, LIGHTER_CHAIN_ID, restrictionMessage, TX_TYPE } from '@/lib/lighter-chain'
import { loadSigner } from '@/lib/browser-signer-loader'
import { APPROVAL_DAYS, feeLine, feePct, integratorFor, INTEGRATOR, LIGHTER_PLUS_FEE, type IntegratorFee } from '@/lib/integrator'
import { activateAgentKey, approveIntegratorText, createAuthToken, createKeyClient, newKeySeed, signApproveIntegrator, signChangePubKey } from '@/lib/lighter-signer'

type Props = {
  state: StepState
  address?: string
  account: LighterAccount | null | undefined
  picked: number[]
  days: number
  markets: StockMarket[]
  saved: SavedAgentKey | null
  onSaved: (k: SavedAgentKey | null) => void
}

const date = (unix: number) => new Date(unix * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

// Step 4, the last: a new Lighter API key made in this browser, registered with one wallet signature, then locked with a second
// one to the picked markets and an expiry. The lock is signed by the wallet, so whoever holds the key cannot loosen it:
// Lighter refuses withdrawals, transfers and any market outside the list (error 71003).
export function SetupKeyStep({ state, address, account, picked, days, markets, saved, onSaved }: Props) {
  const act = useAction()
  const [checked, setChecked] = useState<string | null>(null)
  const names = (ids: number[]) => ids.map((id) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`).join(', ')
  const locked = saved !== null && saved.validUntil > Date.now() / 1000
  // Before the account is known, show the fee everyone else pays; our own account pays none.
  const fee = account ? integratorFor(account.index) : INTEGRATOR
  // What the next signature locks the key to, said before the wallet asks (the wallet's own text is hard to read).
  const same = (a: number[], b: number[]) => [...a].sort().join() === [...b].sort().join()
  const willLock = picked.length > 0 && !(locked && saved && same(picked, saved.markets))

  const lock = async (key: SavedAgentKey, say: (s: string) => void) => {
    if (!address) throw new Error('Connect a wallet first.')
    const timestamp = Math.floor(Date.now() / 1000)
    const r = { accountIndex: key.account, apiKeyIndex: key.slot, pubKey: key.pubKey, marketIds: picked, validUntil: timestamp + days * 86400, timestamp }
    say(`Sign "Set API Key Restrictions" in your wallet: ${names(picked)}, ${days} days.`)
    const sig = await walletRequest<string>('personal_sign', [restrictionMessage(r), address])
    const res = await setKeyRestrictions(r, sig)
    if (res.code !== 200) throw new Error(`Lighter did not lock the key: ${res.message ?? res.code}`)
    const next = { ...key, markets: picked, validUntil: r.validUntil }
    saveAgentKey(next)
    onSaved(next)
    say(`Locked. Key #${key.slot} trades only ${names(picked)} until ${date(r.validUntil)}.`)
  }

  // Only while the key is still unlocked: a market-locked key gets 71003 for both the approval and the tier change.
  const approveFee = async (key: SavedAgentKey, f: IntegratorFee, say: (s: string) => void) => {
    if (!address) throw new Error('Connect a wallet first.')
    await activateAgentKey(key.seed, LIGHTER_CHAIN_ID, key.account, key.slot)
    const nonce = await nextNonce(key.account, key.slot)
    const expiryMs = Date.now() + APPROVAL_DAYS * 86_400_000
    say(`Sign "Approve Integrator" in your wallet: Stockpit may add at most ${feePct(f.takerFee)} to each trade, for ${APPROVAL_DAYS} days.`)
    const sig = await walletRequest<string>('personal_sign', [await approveIntegratorText(key.account, key.slot, nonce, f, expiryMs), address])
    const res = await sendTx(TX_TYPE.approveIntegrator, await signApproveIntegrator(key.account, key.slot, sig, nonce, f, expiryMs))
    if (res.code !== 200) throw new Error(`Lighter did not take the fee approval: ${res.message ?? res.code}`)
    say('Approved. Moving your Lighter account to the Plus tier, which trades with an integrator fee need…')
    const tier = await changeToPlusTier(key.account, await createAuthToken(key.account, key.slot))
    if (tier.code !== 200) throw new Error(`Lighter did not move the account to Plus: ${tier.message ?? tier.code}`)
  }

  const create = () =>
    act.run(async (say) => {
      if (!address || !account) throw new Error('Add USDG in the Wallet & USDG step first: the first deposit opens your Lighter account.')
      if (picked.length === 0) throw new Error('Pick at least one market in the Markets step.')
      say("Loading Lighter's signer (7.7 MB, only the first time)…")
      await loadSigner()

      const slot = freeKeySlot((await readKeys(account.index)).map((k) => k.slot))
      if (slot === null) throw new Error('Every API key slot on this Lighter account is in use.')
      const nonce = await nextNonce(account.index, slot)
      const seed = newKeySeed()
      const { pubKey, registerText } = await createKeyClient(seed, LIGHTER_CHAIN_ID, account.index, nonce, slot)

      say(`Sign "Register Lighter Account" in your wallet. It adds key #${slot} to account #${account.index}.`)
      const walletSig = await walletRequest<string>('personal_sign', [registerText, address])
      const res = await sendTx(TX_TYPE.changePubKey, await signChangePubKey(account.index, walletSig, nonce, slot))
      if (res.code !== 200) throw new Error(`Lighter did not register the key: ${res.message ?? res.code}`)

      const key: SavedAgentKey = { wallet: address, account: account.index, slot, seed, pubKey: pubKey.replace(/^0x/, '').toLowerCase(), markets: [], validUntil: 0, createdAt: Date.now() }
      saveAgentKey(key)
      onSaved(key)

      say('Registered. Waiting for Lighter to show the key…')
      for (let i = 0; i < 30; i++) {
        if ((await readKeys(account.index)).some((k) => k.slot === slot && k.publicKey === key.pubKey)) break
        await new Promise((r) => setTimeout(r, 2000))
      }
      // The lock comes first in importance: whatever happens to the fee approval, the key is locked before this ends.
      let feeError: unknown = null
      if (fee) await approveFee(key, fee, say).catch((e) => (feeError = e))
      await lock(key, say)
      if (feeError) throw feeError
    })

  const relock = () =>
    act.run(async (say) => {
      if (saved) await lock(saved, say)
    })

  const check = () =>
    act.run(async () => {
      if (!saved) return
      const k = (await readKeys(saved.account)).find((x) => x.slot === saved.slot)
      setChecked(
        !k ? `Lighter has no key #${saved.slot} on account #${saved.account}.`
        : k.publicKey === saved.pubKey ? `Lighter holds key #${saved.slot} and it matches the one in this browser.`
        : `Key #${saved.slot} on Lighter is a different key now. This browser's copy no longer works.`,
      )
    })

  const forget = () => {
    if (!address) return
    forgetAgentKey(address)
    onSaved(null)
    setChecked(null)
  }

  return (
    <SetupStep n={4} title="Lock the agent key and start" why={`A separate trading key, kept in this browser. Locked by your wallet: it can trade, it can't withdraw.${fee ? ` Fee: ${feePct(fee.takerFee)} per trade to Stockpit, plus ${feePct(LIGHTER_PLUS_FEE)} to Lighter.` : ''}`} state={state}>
      {saved && (
        <dl className="setup-facts">
          <div>
            <dt>Agent key</dt>
            <dd className="num">#{saved.slot}</dd>
          </div>
          <div>
            <dt>Trades only</dt>
            <dd>{saved.markets.length ? names(saved.markets) : 'not locked yet'}</dd>
          </div>
          <div>
            <dt>Valid until</dt>
            <dd>{saved.validUntil ? date(saved.validUntil) : 'not locked yet'}</dd>
          </div>
          <div>
            <dt>Kept in</dt>
            <dd>This browser</dd>
          </div>
        </dl>
      )}

      {!saved && fee && (
        <p className="setup-why">
          <strong>Fee:</strong> {feeLine(fee)} You approve this once with a third signature, and your Lighter account
          moves to the Plus tier.
        </p>
      )}
      {willLock && (
        <p className="setup-why">
          {locked ? 'Lock again to change it to' : 'The key will be locked to'} {picked.length} market{picked.length === 1 ? '' : 's'}: {names(picked)}. Change
          them in the Markets step.
        </p>
      )}
      <div className="setup-row">
        {!saved && (
          <button type="button" className="setup-btn is-main" disabled={act.busy || picked.length === 0} onClick={() => void create()}>
            Create and lock key
          </button>
        )}
        {saved && (
          <button type="button" className={`setup-btn ${locked ? '' : 'is-main'}`} disabled={act.busy || picked.length === 0} onClick={() => void relock()}>
            {locked ? 'Lock again with the picked markets' : 'Lock the key'}
          </button>
        )}
        {saved && (
          <button type="button" className="setup-link" disabled={act.busy} onClick={() => void check()}>
            Check on Lighter
          </button>
        )}
        {saved && (
          <button type="button" className="setup-link" disabled={act.busy} onClick={forget}>
            Forget this key
          </button>
        )}
      </div>
      <StepNote note={checked ?? act.note} error={act.error} />
      <p className="setup-small">
        {fee ? 'You sign three times: to add the key, to approve the fee, and to lock it.' : 'You sign twice: once to add the key to your Lighter account, once to lock it.'} Forgetting it here only removes
        this browser's copy. The locked key on Lighter stays harmless and expires on its date.
      </p>
    </SetupStep>
  )
}
