import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { CustomCursor } from '@/components/custom-cursor'
import { SectionLabel } from '@/components/section-label'
import type { StepState } from '@/components/setup-step'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { findAccount, type LighterAccount } from '@/data/lighter-account'
import { useStockMarkets } from '@/data/use-stock-markets'
import { loadAgentKey, type SavedAgentKey } from '@/lib/agent-key-store'
import { useWallet } from '@/lib/browser-wallet'
import { AgentStep } from '@/sections/agent-step'
import { SetupDepositStep } from '@/sections/setup-deposit-step'
import { SetupKeyStep } from '@/sections/setup-key-step'
import { SetupLimitsStep } from '@/sections/setup-limits-step'
import { SetupMarketsStep } from '@/sections/setup-markets-step'
import { SetupWalletStep } from '@/sections/setup-wallet-step'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

const NVDA = 15
const stepState = (done: boolean, open: boolean): StepState => (done ? 'done' : open ? 'now' : 'later')

// /app: five setup steps, each unlocked by the one before, then step 6 where the agent proposes and the user approves. Everything that moves money or touches the key is
// signed in the user's own wallet; Stockpit's code here only reads Lighter and prepares what the wallet signs.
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

  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main">
        <div className="section-head">
          <SectionLabel>Set up</SectionLabel>
          <h1 className="display" aria-label="Your agent, your limits.">
            <SplitTextReveal text="Your agent," onMount />
            <SplitTextReveal text="your limits." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
          </h1>
          <p className="lead">
            Six steps, in this order. Your wallet signs the setup; after that the agent only proposes, and nothing is sent until you approve it.
          </p>
        </div>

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
          <SetupLimitsStep state={stepState(false, keyLocked)} address={wallet.address} />
          <AgentStep state={stepState(false, keyLocked)} address={wallet.address} agentKey={keyLocked ? key : null} markets={board.markets} />
        </ol>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
