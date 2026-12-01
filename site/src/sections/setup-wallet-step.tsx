import { useEffect, useState } from 'react'
import { SetupStep, StepNote, type StepState } from '@/components/setup-step'
import { useAction } from '@/hooks/use-action'
import { connect, disconnect, switchToRobinhood, useWallet, walletRequest } from '@/lib/browser-wallet'
import { encBalanceOf, shortAddress, USDG, usdgFromUnits } from '@/lib/lighter-chain'

// Step 1: pick an installed wallet, move it to Robinhood Chain, show its ETH (for gas) and USDG.
export function SetupWalletStep({ state }: { state: StepState }) {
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
    <SetupStep n={1} title="Connect your wallet" why="Your wallet signs every step. Stockpit never sees its key." state={state}>
      {!w.address && (
        <>
          {w.wallets.length === 0 ? (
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
                  <dt>USDG</dt>
                  <dd className="num">{bal.usdg.toFixed(2)}</dd>
                </div>
                <div>
                  <dt>ETH for gas</dt>
                  <dd className="num">{bal.eth.toFixed(5)}</dd>
                </div>
              </>
            )}
          </dl>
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
        </>
      )}
    </SetupStep>
  )
}
