import { useState } from 'react'
import { SetupStep, StepNote, type StepState } from '@/components/setup-step'
import { nextNonce, readKeys, sendTx, setKeyRestrictions, type LighterAccount } from '@/data/lighter-account'
import type { StockMarket } from '@/data/lighter-markets'
import { readTradingAccount } from '@/data/lighter-trading'
import { useAction } from '@/hooks/use-action'
import { noServerAgent, saveAgent, syncLock } from '@/data/agent-server'
import { saveAgentKey, type SavedAgentKey } from '@/lib/agent-key-store'
import type { CarryRule, Limits } from '@/lib/agent-rule'
import { busyMarkets } from '@/lib/agent-run'
import { walletRequest } from '@/lib/browser-wallet'
import { freeKeySlot, LIGHTER_CHAIN_ID, restrictionMessage, TX_TYPE } from '@/lib/lighter-chain'
import { loadSigner } from '@/lib/browser-signer-loader'
import { APPROVAL_DAYS, integratorFor, INTEGRATOR, type IntegratorFee } from '@/lib/integrator'
import { activateAgentKey, createKeyClient, newKeySeed, signApproveIntegrator, signChangePubKey } from '@/lib/lighter-signer'
import type { Waiting } from '@/lib/setup-order'
import { dayDate } from '@/lib/us-time'

type Props = {
  state: StepState
  address?: string
  account: LighterAccount | null | undefined
  picked: number[]
  days: number
  markets: StockMarket[]
  saved: SavedAgentKey | null
  onSaved: (k: SavedAgentKey | null) => void
  /** Saved with the key on our server. */
  rule: CarryRule
  limits: Limits
  /** What the step still needs before the key can be made, and the step that gives it. */
  waiting: Waiting | null
}

const date = (unix: number) => dayDate(unix * 1000)

// Step 4, the last: a new Lighter API key made in this browser (then kept sealed on our server), registered with one wallet signature, then locked with a second
// one to the picked markets and an expiry. The lock is signed by the wallet, so whoever holds the key cannot loosen it:
// Lighter refuses withdrawals, transfers and any market outside the list (error 71003).
export function SetupKeyStep({ state, address, account, picked, days, markets, saved, onSaved, rule, limits, waiting }: Props) {
  const act = useAction()
  const [checked, setChecked] = useState<string | null>(null)
  const names = (ids: number[]) => ids.map((id) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`).join(', ')
  const locked = saved !== null && saved.validUntil > Date.now() / 1000
  // Every account but our own approves the free attribution; before the account is known, assume it will.
  const attribution = account ? integratorFor(account.index) : INTEGRATOR
  // What the next signature locks the key to, said before the wallet asks (the wallet's own text is hard to read).
  const same = (a: number[], b: number[]) => [...a].sort().join() === [...b].sort().join()
  const willLock = picked.length > 0 && !(locked && saved && same(picked, saved.markets))

  // A key that loses a market can no longer close what is open there, not even at the stop, and the agent would take the
  // account for empty and open another position beside it (owner, 15 Dec 2026: GOOGL open, then the key moved to NVDA).
  const nothingLeftBehind = async (key: SavedAgentKey) => {
    const dropped = key.markets.filter((id) => !picked.includes(id))
    if (dropped.length === 0) return
    const open = names(busyMarkets(await readTradingAccount(key.account), dropped))
    if (open) throw new Error(`${open} is still open. With the new markets your agent could not close it, not even at your stop. Keep ${open} picked, or press Stop first so it closes.`)
  }

  const lock = async (key: SavedAgentKey, say: (s: string) => void) => {
    if (!address) throw new Error('Connect a wallet first.')
    await nothingLeftBehind(key)
    const timestamp = Math.floor(Date.now() / 1000)
    const r = { accountIndex: key.account, apiKeyIndex: key.slot, pubKey: key.pubKey, marketIds: picked, validUntil: timestamp + days * 86400, timestamp }
    say(`Sign "Set API Key Restrictions" in your wallet: ${names(picked)}, ${days} days.`)
    const sig = await walletRequest<string>('personal_sign', [restrictionMessage(r), address])
    // Again after the signature: the agent may have opened something while the wallet was asking.
    await nothingLeftBehind(key)
    const res = await setKeyRestrictions(r, sig)
    if (res.code !== 200) throw new Error(`Lighter did not lock the key: ${res.message ?? res.code}`)
    const next = { ...key, markets: picked, validUntil: r.validUntil }
    saveAgentKey(next)
    say(`Locked. Key #${key.slot} trades only ${names(picked)} until ${date(r.validUntil)}.`)
    return next
  }

  // The agent belongs to the account (owner, 4 Dec 2026): our server keeps the sealed key, so every browser the wallet
  // signs in to has it. A new key starts as Ask first. If our server does not answer, the key still works here and the
  // console saves it on its next read.
  const toServer = async (key: SavedAgentKey, isNew: boolean, say: (s: string) => void) => {
    try {
      if (!isNew) {
        try {
          await syncLock(key)
          return
        } catch (e) {
          if (!noServerAgent(e)) throw e
        }
      }
      await saveAgent(key, rule, limits, isNew)
    } catch (e) {
      say(`Locked, but our server did not take it yet (${e instanceof Error ? e.message : String(e)}). The console tries again in a minute.`)
    }
  }

  // Only while the key is still unlocked: a market-locked key gets 71003 for the approval. A fee of 0 needs no wallet
  // signature (Lighter docs, Partner Attribution), so the agent key signs it alone.
  const approveAttribution = async (key: SavedAgentKey, f: IntegratorFee, say: (s: string) => void) => {
    await activateAgentKey(key.seed, LIGHTER_CHAIN_ID, key.account, key.slot)
    const nonce = await nextNonce(key.account, key.slot)
    const expiryMs = Date.now() + APPROVAL_DAYS * 86_400_000
    say('Telling Lighter these trades come from Stockpit, with no fee. No signature needed…')
    const res = await sendTx(TX_TYPE.approveIntegrator, await signApproveIntegrator(key.account, key.slot, '', nonce, f, expiryMs))
    if (res.code !== 200) throw new Error(`Lighter did not take the Stockpit attribution, so the agent's orders would be refused: ${res.message ?? res.code}`)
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
      // The lock comes first in importance: whatever happens to the approval, the key is locked before this ends.
      let attributionError: unknown = null
      if (attribution) await approveAttribution(key, attribution, say).catch((e) => (attributionError = e))
      // The console shows only after our server has the key, so it does not save it a second time.
      const next = await lock(key, say)
      await toServer(next, true, say)
      onSaved(next)
      if (attributionError) throw attributionError
    })

  const relock = () =>
    act.run(async (say) => {
      if (!saved) return
      const next = await lock(saved, say)
      await toServer(next, false, say)
      onSaved(next)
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

  return (
    <SetupStep
      n={4}
      title="Lock the agent key and start"
      why="A separate trading key, kept sealed on our server so every browser you sign in to has it. Locked by your wallet: it can trade, it can't withdraw. Free: Stockpit adds no fee."
      state={state}
      waiting={
        waiting && (
          <p className="setup-waiting">
            {waiting.text}{' '}
            <a className="setup-link" href={`#${waiting.goTo}`}>
              {waiting.label}
            </a>
          </p>
        )
      }
    >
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
            <dd>This browser and our server, sealed</dd>
          </div>
        </dl>
      )}

      {!saved && attribution && (
        <p className="setup-why">
          <strong>Free:</strong> Stockpit adds no fee, and your Lighter account stays on its Standard tier, which charges 0%.
          The key tells Lighter once that its trades come from Stockpit, so Lighter can count them on our public stats.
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
      </div>
      <StepNote note={checked ?? act.note} error={act.error} />
      <p className="setup-small">
        You sign twice: once to add the key to your Lighter account, once to lock it. To end the agent, use Remove agent in
        its Mode panel: it closes everything, then our server deletes the key.
      </p>
    </SetupStep>
  )
}
