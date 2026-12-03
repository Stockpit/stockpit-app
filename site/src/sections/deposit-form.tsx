import { useState } from 'react'
import { StepNote } from '@/components/setup-step'
import { findAccount, type LighterAccount } from '@/data/lighter-account'
import { useAction } from '@/hooks/use-action'
import { waitForReceipt, walletRequest } from '@/lib/browser-wallet'
import {
  encAllowance,
  encApprove,
  encBalanceOf,
  encDeposit,
  LIGHTER_CONTRACT,
  MIN_DEPOSIT_USDG,
  ROBINHOOD_CHAIN,
  USDG,
  usdgFromUnits,
  usdgUnits,
} from '@/lib/lighter-chain'
import { usd } from '@/lib/format-number'

type Props = { address?: string; account: LighterAccount | null | undefined; onAccount: (a: LighterAccount | null) => void }

const tx = (hash: string) => `${ROBINHOOD_CHAIN.explorer}/tx/${hash}`

// The wallet's Lighter account, and moving USDG into it, opened from Add USDG (owner's decisions, 3 Dec 2026: deposits
// are not a setup step). The first deposit opens the Lighter account. The deposit is simulated first with eth_call (no
// money moves); if the simulation fails nothing is sent. The wallet signs each step.
export function DepositForm({ address, account, onAccount }: Props) {
  const act = useAction()
  const [amount, setAmount] = useState('5')
  const [lastTx, setLastTx] = useState<string | null>(null)
  const value = Number(amount)
  const valid = Number.isFinite(value) && value >= MIN_DEPOSIT_USDG

  const deposit = () =>
    act.run(async (say) => {
      if (!address) throw new Error('Connect a wallet first.')
      const units = usdgUnits(value)
      const have = BigInt(await walletRequest<string>('eth_call', [{ to: USDG, data: encBalanceOf(address) }, 'latest']))
      if (have < units) throw new Error(`Your wallet has ${usdgFromUnits(have).toFixed(2)} USDG, less than ${value}.`)

      const allowed = BigInt(await walletRequest<string>('eth_call', [{ to: USDG, data: encAllowance(address, LIGHTER_CONTRACT) }, 'latest']))
      if (allowed < units) {
        say(`Approve ${value} USDG for Lighter in your wallet.`)
        const h = await walletRequest<string>('eth_sendTransaction', [{ from: address, to: USDG, data: encApprove(LIGHTER_CONTRACT, units) }])
        setLastTx(h)
        say('Waiting for the approval to land…')
        if ((await waitForReceipt(h)).status !== '0x1') throw new Error('The approval failed on chain. Nothing was deposited.')
      }

      say('Checking the deposit first. No money moves in this check.')
      try {
        await walletRequest('eth_call', [{ from: address, to: LIGHTER_CONTRACT, data: encDeposit(address, units) }, 'latest'])
      } catch (e) {
        throw new Error(`The deposit check failed, so nothing was sent. ${(e as Error).message}`)
      }

      say(`Confirm the ${value} USDG deposit in your wallet.`)
      const h = await walletRequest<string>('eth_sendTransaction', [{ from: address, to: LIGHTER_CONTRACT, data: encDeposit(address, units) }])
      setLastTx(h)
      say('Waiting for the deposit to land…')
      if ((await waitForReceipt(h)).status !== '0x1') throw new Error('The deposit failed on chain.')

      const before = account?.collateral ?? 0
      say('Deposit sent. Waiting for Lighter to credit it (usually a few minutes)…')
      for (let i = 0; i < 40; i++) {
        // A read that fails while waiting is skipped, not the end of the wait.
        const a = await findAccount(address).catch(() => null)
        if (a && a.collateral > before) {
          onAccount(a)
          say(`Lighter credited it. Account #${a.index} now holds ${usd(a.collateral)}.`)
          return
        }
        await new Promise((r) => setTimeout(r, 8000))
      }
      say('The deposit landed on chain but Lighter has not shown it yet. Press "Read again" in a few minutes.')
    })

  const reread = () =>
    act.run(async (say) => {
      if (!address) return
      onAccount(await findAccount(address))
      say('Read from Lighter just now.')
    })

  return (
    <>
      {account === undefined ? (
        <p className="setup-why">Reading Lighter…</p>
      ) : account ? (
        <dl className="setup-facts">
          <div>
            <dt>Lighter account</dt>
            <dd className="num">#{account.index}</dd>
          </div>
          <div>
            <dt>Collateral</dt>
            <dd className="num">{usd(account.collateral)}</dd>
          </div>
          <div>
            <dt>Open orders</dt>
            <dd className="num">{account.openOrders}</dd>
          </div>
          <div>
            <dt>Positions</dt>
            <dd className="num">{account.positions}</dd>
          </div>
        </dl>
      ) : (
        <p className="setup-why">This wallet has no Lighter account yet. Your first deposit opens one.</p>
      )}

      <div className="setup-row">
        <label className="setup-field">
          <span>USDG</span>
          <input type="number" inputMode="decimal" min={MIN_DEPOSIT_USDG} step="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <button type="button" className="setup-btn is-main" disabled={!valid || act.busy} onClick={() => void deposit()}>
          {account && account.collateral > 0 ? 'Add USDG' : 'Deposit USDG'}
        </button>
        <button type="button" className="setup-link" disabled={act.busy} onClick={() => void reread()}>
          Read again
        </button>
      </div>
      {!valid && <p className="setup-why">Minimum {MIN_DEPOSIT_USDG} USDG.</p>}
      <StepNote note={act.note} error={act.error} />
      {lastTx && (
        <a className="setup-link" href={tx(lastTx)} target="_blank" rel="noreferrer">
          See the last transaction on the explorer ↗
        </a>
      )}
    </>
  )
}
