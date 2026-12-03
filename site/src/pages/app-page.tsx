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
import { SetupStrip } from '@/sections/setup-strip'
import { SetupWalletStep } from '@/sections/setup-wallet-step'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

const NVDA = 15
const stepState = (done: boolean, open: boolean): StepState => (done ? 'done' : open ? 'now' : 'later')

// /app: the agent dashboard (PLAN 14). The action bar, then the five setup steps as one strip (folded away once done),
// then the agent, the markets, results and withdraw. Everything that moves money or touches the key is signed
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
  const nextStep = steps.find(([, d]) => !d)?.[0] ?? null

  const setup = (
    <SetupStrip
      steps={[
        { title: 'Wallet', done: ready, node: <SetupWalletStep state={stepState(ready, true)} /> },
        {
          title: 'Fund',
          done: funded,
          node: <SetupDepositStep state={stepState(funded, ready)} address={wallet.address} account={account} onAccount={setAccount} />,
        },
        {
          title: 'Markets',
          done: keyLocked,
          node: (
            <SetupMarketsStep
              state={stepState(funded && picked.length > 0 && keyLocked, funded)}
              markets={board.markets}
              picked={picked}
              onPick={setPicked}
              days={days}
              onDays={setDays}
            />
          ),
        },
        {
          title: 'Key',
          done: keyLocked,
          node: (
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
          ),
        },
        { title: 'Limits', done: keyLocked, node: <SetupLimitsStep state={keyLocked ? 'done' : 'later'} address={wallet.address} /> },
      ]}
    />
  )

  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main console">
        <h1 className="console-title">Agent console</h1>
        <AgentConsole
          address={wallet.address}
          agentKey={keyLocked ? key : null}
          markets={board.markets}
          marketsReadAt={board.readAt}
          account={account}
          nextStep={nextStep}
          setup={setup}
        />
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
