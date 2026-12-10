import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { CustomCursor } from '@/components/custom-cursor'
import type { ServerState } from '@/data/agent-server'
import { findAccount, type LighterAccount } from '@/data/lighter-account'
import { useStockMarkets } from '@/data/use-stock-markets'
import { loadAgentKey, type SavedAgentKey } from '@/lib/agent-key-store'
import { DEFAULT_RULE, ruleProblemAcross, type CarryRule, type Limits } from '@/lib/agent-rule'
import { DEFAULT_LIMITS, loadLimits, loadPicked, loadRule, saveLimits, savePicked, saveRule } from '@/lib/agent-store'
import { useWallet } from '@/lib/browser-wallet'
import { keyStepWaiting, setupStates } from '@/lib/setup-order'
import { AddFundsPanel } from '@/sections/add-funds-panel'
import { AgentConsole } from '@/sections/agent-console'
import { AgentSignIn } from '@/sections/agent-sign-in'
import { SetupKeyStep } from '@/sections/setup-key-step'
import { SetupMarketsStep } from '@/sections/setup-markets-step'
import { SetupRuleStep } from '@/sections/setup-rule-step'
import { SetupStrip } from '@/sections/setup-strip'
import { SetupWalletStep } from '@/sections/setup-wallet-step'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

const NVDA = 15

// /app: the agent dashboard (PLAN 14). The action bar, the money card (Add USDG, Withdraw), then the setup steps as one
// strip (folded away once done), then the agent, the markets and the results. Everything that moves money or touches the key is signed
// in the user's own wallet; Stockpit's code here only reads Lighter and prepares what the wallet signs.
export function AppPage() {
  const wallet = useWallet()
  const board = useStockMarkets()
  const [account, setAccount] = useState<LighterAccount | null | undefined>(undefined)
  // Set while Lighter does not answer the account read; the read is tried again every 30 seconds until it does.
  const [accountError, setAccountError] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedAgentKey | null>(null)
  // What sign-in read from our server with the key, so the console starts from it.
  const [signedIn, setSignedIn] = useState<ServerState | null>(null)
  // The account's agent shows (before sign-in) in place of setup, so the setup preview below would be wrong about it.
  const [serverAgentShown, setServerAgentShown] = useState(false)
  const [picked, setPicked] = useState<number[]>([NVDA])
  const [days, setDays] = useState(30)
  const [fundsOpen, setFundsOpen] = useState(false)
  const [rule, setRule] = useState<CarryRule>(DEFAULT_RULE)
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS)

  const ready = Boolean(wallet.address && wallet.onRobinhood)

  useEffect(() => {
    setAccount(undefined)
    setAccountError(null)
    if (!ready || !wallet.address) return
    const address = wallet.address
    let alive = true
    let retry: number | undefined
    // A failed read is not "no account" (3 Dec 2026: while Lighter was down the page said "No Lighter account yet" and
    // hid a running agent with an open position). Keep it unknown and try again.
    const load = () =>
      findAccount(address)
        .then((a) => {
          if (!alive) return
          setAccount(a)
          setAccountError(null)
        })
        .catch((e: unknown) => {
          if (!alive) return
          setAccountError(e instanceof Error ? e.message : String(e))
          retry = window.setTimeout(load, 30_000)
        })
    void load()
    return () => {
      alive = false
      window.clearTimeout(retry)
    }
  }, [ready, wallet.address])

  // One rule for the whole page (owner, 3 Dec 2026: editable from the start, not only after setup): saved per wallet.
  useEffect(() => {
    setRule(wallet.address ? loadRule(wallet.address) : DEFAULT_RULE)
    setLimits(wallet.address ? loadLimits(wallet.address) : DEFAULT_LIMITS)
  }, [wallet.address])
  const saveNewRule = (r: CarryRule) => {
    if (wallet.address) saveRule(wallet.address, r)
    setRule(r)
  }
  const saveNewLimits = (l: Limits) => {
    if (wallet.address) saveLimits(wallet.address, l)
    setLimits(l)
  }

  useEffect(() => {
    const k = wallet.address ? loadAgentKey(wallet.address) : null
    setSaved(k)
    setSignedIn(null)
    // The picks are kept per wallet (3 Dec 2026: 16 were picked, the page lost them, and the key was locked to NVDA alone).
    const last = wallet.address ? loadPicked(wallet.address) : null
    if (last?.length) setPicked(last)
    else if (k?.markets.length) setPicked(k.markets)
  }, [wallet.address])
  const pickMarkets = (ids: number[]) => {
    if (wallet.address) savePicked(wallet.address, ids)
    setPicked(ids)
  }

  // A key saved for another Lighter account (the wallet was used elsewhere) is not this account's key. While Lighter does
  // not answer, the saved key for this wallet is kept, so a running agent stays on screen with its last read.
  const key = saved && (account ? saved.account === account.index : account === undefined && accountError !== null) ? saved : null
  const funded = Boolean(account && account.collateral > 0)
  const keyLocked = Boolean(key && key.validUntil > Date.now() / 1000)

  // The rule fits the picked markets and Lighter's limits there (the same check as at hand-over), so the key may be made.
  const pickedSpecs = board.markets.filter((m) => picked.includes(m.id)).map((m) => m.spec)
  const ruleProblem = picked.length ? ruleProblemAcross(rule, pickedSpecs, limits) : 'Pick at least one market in the Markets step.'
  const progress = { ready, funded, keyLocked, noMarkets: picked.length === 0, ruleProblem: picked.length ? ruleProblem : null }
  const states = setupStates(progress)

  const setup = (
    <SetupStrip
      steps={[
        {
          id: 'wallet',
          title: 'Wallet & USDG',
          done: ready && funded,
          notReady: ready ? 'Add USDG first: the first deposit opens your Lighter account.' : 'Connect your wallet first.',
          node: <SetupWalletStep state={states.wallet} account={account} onAccount={setAccount} />,
        },
        {
          id: 'markets',
          title: 'Markets',
          done: keyLocked,
          ready: picked.length > 0,
          notReady: 'Pick at least one market.',
          node: (
            <SetupMarketsStep
              state={states.markets}
              markets={board.markets}
              rule={rule}
              limits={limits}
              picked={picked}
              onPick={pickMarkets}
              days={days}
              onDays={setDays}
            />
          ),
        },
        {
          id: 'rule',
          title: 'Rule & limits',
          done: keyLocked,
          ready: !ruleProblem,
          notReady: ruleProblem ?? undefined,
          node: (
            <SetupRuleStep
              state={states.rule}
              rule={rule}
              limits={limits}
              picked={picked}
              board={board.markets}
              onSaveRule={saveNewRule}
              onSaveLimits={saveNewLimits}
            />
          ),
        },
        {
          id: 'key',
          title: 'Key & start',
          done: keyLocked,
          node: (
            <SetupKeyStep
              state={states.key}
              waiting={keyStepWaiting(progress)}
              address={wallet.address}
              account={account}
              picked={picked}
              days={days}
              markets={board.markets}
              saved={key}
              onSaved={setSaved}
              rule={rule}
              limits={limits}
            />
          ),
        },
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
          accountError={accountError}
          ready={ready}
          onAddFunds={() => setFundsOpen(true)}
          rule={rule}
          onSaveRule={saveNewRule}
          onSaveLimits={saveNewLimits}
          preview={!(serverAgentShown && !key && wallet.address && account)}
          initialServer={signedIn}
          onKeyGone={() => {
            setSaved(null)
            setSignedIn(null)
          }}
          setup={
            accountError && account === undefined ? null : !key && wallet.address && account ? (
              <AgentSignIn
                address={wallet.address}
                account={account}
                setup={setup}
                onShown={setServerAgentShown}
                onKey={(k, s) => {
                  setSignedIn(s)
                  setSaved(k)
                }}
              />
            ) : (
              setup
            )
          }
        />
        <AddFundsPanel open={fundsOpen} onClose={() => setFundsOpen(false)} address={wallet.address} account={account} onAccount={setAccount} />
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
