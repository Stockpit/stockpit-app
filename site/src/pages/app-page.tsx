import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { CustomCursor } from '@/components/custom-cursor'
import type { StepState } from '@/components/setup-step'
import { findAccount, type LighterAccount } from '@/data/lighter-account'
import { useStockMarkets } from '@/data/use-stock-markets'
import { loadAgentKey, type SavedAgentKey } from '@/lib/agent-key-store'
import { useWallet } from '@/lib/browser-wallet'
import { AgentConsole } from '@/sections/agent-console'
import { SetupDepositStep } from '@/sections/setup-deposit-step'
import { SetupKeyStep } from '@/sections/setup-key-step'
import { SetupLimitsStep } from '@/sections/setup-limits-step'
import { SetupMarketsStep } from '@/sections/setup-markets-step'
import { SetupWalletStep } from '@/sections/setup-wallet-step'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

const NVDA = 15
const stepState = (done: boolean, open: boolean): StepState => (done ? 'done' : open ? 'now' : 'later')

// /app: the agent console. Main column: the agent card, its proposal, position, feed and rule. Side: the five setup
// steps, each unlocked by the one before, folded away once done. Everything that moves money or touches the key is signed
// in the user's own wallet; Stockpit's code here only reads Lighter and prepares what the wallet signs.
export function AppPage() {
  const wallet = useWallet()
  const board = useStockMarkets()
  const [account, setAccount] = useState<LighterAccount | null | undefined>(undefined)
  const [saved, setSaved] = useState<SavedAgentKey | null>(null)
  const [picked, setPicked] = useState<number[]>([NVDA])
  const [days, setDays] = useState(30)

  const ready = Boolean(wallet.address && wallet.onRobinhood)

  useEffect(() => {
    setAccount(undefined)
    if (!ready || !wallet.address) return
    let alive = true
    findAccount(wallet.address)
      .then((a) => alive && setAccount(a))
      .catch(() => alive && setAccount(null))
    return () => {
      alive = false
    }
  }, [ready, wallet.address])

  useEffect(() => {
    const k = wallet.address ? loadAgentKey(wallet.address) : null
    setSaved(k)
    if (k?.markets.length) setPicked(k.markets)
  }, [wallet.address])

  // A key saved for another Lighter account (the wallet was used elsewhere) is not this account's key.
  const key = saved && account && saved.account === account.index ? saved : null
  const funded = Boolean(account && account.collateral > 0)
  const keyLocked = Boolean(key && key.validUntil > Date.now() / 1000)

  const steps: [string, boolean][] = [
    ['connect your wallet', ready],
    ['fund your Lighter account', funded],
    ['pick its markets', keyLocked],
    ['create and lock the agent key', keyLocked],
    ['set its limits', keyLocked],
  ]
  const done = steps.filter(([, d]) => d).length
  const nextStep = steps.find(([, d]) => !d)?.[0] ?? null
  const setupDone = nextStep === null

  const setup = (
    <ol className="setup">
      <SetupWalletStep state={stepState(ready, true)} />
      <SetupDepositStep state={stepState(funded, ready)} address={wallet.address} account={account} onAccount={setAccount} />
      <SetupMarketsStep
        state={stepState(funded && picked.length > 0 && keyLocked, funded)}
        markets={board.markets}
        picked={picked}
        onPick={setPicked}
        days={days}
        onDays={setDays}
      />
      <SetupKeyStep
        state={stepState(keyLocked, funded && picked.length > 0)}
        address={wallet.address}
        account={account}
        picked={picked}
        days={days}
        markets={board.markets}
        saved={key}
        onSaved={setSaved}
      />
      <SetupLimitsStep state={keyLocked ? 'done' : 'later'} address={wallet.address} />
    </ol>
  )

  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main console">
        <h1 className="console-title">Agent console</h1>
        <div className={`console-grid ${setupDone ? 'is-set' : ''}`}>
          <div className="console-main">
            <AgentConsole address={wallet.address} agentKey={keyLocked ? key : null} markets={board.markets} marketsReadAt={board.readAt} account={account} nextStep={nextStep} />
          </div>
          <aside className="console-side" aria-label="Setup">
            {setupDone ? (
              <details className="console-setup">
                <summary>
                  <span className="console-setup-title">Setup</span>
                  <span className="console-setup-count">Done · change it</span>
                </summary>
                {setup}
              </details>
            ) : (
              <div className="console-setup">
                <p className="console-setup-head">
                  <span className="console-setup-title">Setup</span>
                  <span className="console-setup-count">
                    {done} of {steps.length}
                  </span>
                </p>
                <div className="console-progress" aria-hidden>
                  <span style={{ width: `${(done / steps.length) * 100}%` }} />
                </div>
                {setup}
              </div>
            )}
          </aside>
        </div>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
