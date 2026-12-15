import { useEffect, useState } from 'react'
import { SetupStep, StepNote, type StepState } from '@/components/setup-step'
import type { LighterAccount } from '@/data/lighter-account'
import { useAction } from '@/hooks/use-action'
import { connect, disconnect, openWalletPicker, pickerReady, switchToRobinhood, useWallet, walletRequest } from '@/lib/browser-wallet'
import { encBalanceOf, shortAddress, USDG, usdgFromUnits } from '@/lib/lighter-chain'
import { DepositForm } from '@/sections/deposit-form'

type Props = {
  state: StepState
  account: LighterAccount | null | undefined
  onAccount: (a: LighterAccount | null) => void
  /** Closes the side panel this step is in: the wallet picker is an ordinary layer, so it would open behind the panel. */
  onPicker: () => void
}

// Step 1, Wallet & USDG (owner's decision, 3 Dec 2026): pick an installed wallet, move it to Robinhood Chain, show its ETH
// (for gas) and USDG, then put USDG into the Lighter account. The first deposit opens that account, and the agent key
// needs it, so both belong to the first step. Later top-ups use Add beside the balance.
export function SetupWalletStep({ state, account, onAccount, onPicker }: Props) {
  const w = useWallet()
  const act = useAction()
  const [bal, setBal] = useState<{ eth: number; usdg: number } | null>(null)

  useEffect(() => {
    setBal(null)
    if (!w.address || !w.onRobinhood) return
    let alive = true
    Promise.all([
      walletRequest<string>('eth_getBalance', [w.address, 'latest']),
      walletRequest<string>('eth_call', [{ to: USDG, data: encBalanceOf(w.address) }, 'latest']),
    ])
      .then(([eth, usdg]) => alive && setBal({ eth: Number(BigInt(eth)) / 1e18, usdg: usdgFromUnits(BigInt(usdg)) }))
      .catch(() => alive && setBal(null))
    return () => {
      alive = false
    }
  }, [w.address, w.onRobinhood])

  return (
    <SetupStep
      n={1}
      title="Connect your wallet and add USDG"
      why="Your wallet signs every step. Stockpit never sees its key. Your USDG goes into your own Lighter account, and only you can withdraw it."
      state={state}
    >
      {!w.address && (
        <>
          {pickerReady ? (
            <div className="setup-row">
              <button
                type="button"
                className="setup-btn is-main"
                onClick={() => {
                  onPicker()
                  void openWalletPicker()
                }}
              >
                Connect wallet
              </button>
              <span className="setup-small">A browser wallet, or a phone wallet by QR code.</span>
            </div>
          ) : w.wallets.length === 0 ? (
            <p className="setup-why">No browser wallet found. Install one (MetaMask, Rabby or Coinbase Wallet), then reload this page.</p>
          ) : (
            <div className="setup-row">
              {w.wallets.map((x) => (
                <button key={x.info.uuid} type="button" className="setup-btn" disabled={w.connecting} onClick={() => void connect(x)}>
                  {x.info.icon && <img src={x.info.icon} alt="" width={20} height={20} />}
                  {x.info.name}
                </button>
              ))}
            </div>
          )}
          {w.error && <StepNote note={null} error={w.error} />}
        </>
      )}

      {w.address && (
        <>
          <dl className="setup-facts">
            <div>
              <dt>Wallet</dt>
              <dd className="num">{shortAddress(w.address)}</dd>
            </div>
            <div>
              <dt>Network</dt>
              <dd>{w.onRobinhood ? 'Robinhood Chain' : `Chain ${w.chainId}`}</dd>
            </div>
            {bal && (
              <>
                <div>
                  <dt>USDG in wallet</dt>
                  <dd className="num">{bal.usdg.toFixed(2)}</dd>
                </div>
                <div>
                  <dt>ETH in wallet</dt>
                  <dd className="num">{bal.eth.toFixed(5)}</dd>
                </div>
              </>
            )}
          </dl>
          {bal && (
            <p className="setup-small">
              What your wallet holds, not a fee. ETH pays the network fee when your wallet sends a transaction here (approve, deposit). Trades on Lighter use no
              ETH.
            </p>
          )}
          <div className="setup-row">
            {!w.onRobinhood && (
              <button type="button" className="setup-btn is-main" disabled={act.busy} onClick={() => void act.run(async () => switchToRobinhood())}>
                Switch to Robinhood Chain
              </button>
            )}
            <button type="button" className="setup-link" onClick={disconnect}>
              Disconnect
            </button>
          </div>
          <StepNote note={null} error={act.error} />
          {w.onRobinhood && (
            <div className="wallet-usdg">
              <h3 className="wallet-usdg-title">USDG on Lighter</h3>
              <DepositForm address={w.address} account={account} onAccount={onAccount} />
            </div>
          )}
        </>
      )}
    </SetupStep>
  )
}
