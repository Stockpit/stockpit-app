import { useMemo, useState } from 'react'
import { SidePanel } from '@/components/side-panel'
import { StepNote } from '@/components/setup-step'
import type { AgentSignIn } from '@/hooks/use-agent-sign-in'
import type { FeedRow } from '@/lib/agent-feed'
import { skippedMarkets, type CarryRule } from '@/lib/agent-rule'
import { DEFAULT_LIMITS, loadLimits } from '@/lib/agent-store'
import { openWalletPicker, pickerReady, useWallet } from '@/lib/browser-wallet'
import { capitalize } from '@/lib/capitalize'
import { shortAddress } from '@/lib/lighter-chain'
import { scanMarkets, type Scan } from '@/lib/market-scan'
import { marketNamed } from '@/lib/terminal-command'
import type { ConsoleProps } from '@/sections/agent-console'
import { AgentMoneyCard } from '@/sections/agent-money-card'
import { AgentWithdraw } from '@/sections/agent-withdraw'
import { AppTerminal, useShownMarket } from '@/sections/app-terminal'
import { nextStep, SetupList } from '@/sections/setup-panel'

const PREVIEW_ONLY = 'This is your rule on live prices. Nothing is sent: there is no agent on this account yet.'

/** What the rule makes of one read of every market, as the lines of the log: what it would do now, then who is past its level. */
function previewRows(r: CarryRule, { opening, best: closest }: Pick<Scan, 'opening' | 'best'>, at: number): FeedRow[] {
  const best = opening[0] ?? closest
  if (!best?.side || best.carryPct === null)
    return [{ key: 'now', at, kind: 'Waits', tone: 'muted', text: 'No funding rates yet', more: ['Lighter gave no funding rates in this read.'] }]
  const pays = `${capitalize(best.side)}s on ${best.symbol} collect ${best.carryPct.toFixed(1)}% a year`
  const now: FeedRow = {
    key: 'now',
    at,
    kind: 'Preview',
    tone: best.opens ? 'gold' : 'muted',
    text: best.opens ? `Would ${best.side} ${best.symbol}, $${r.sizeUsd} at ${r.leverage}x` : `Would wait: ${best.symbol} is closest`,
    more: [best.opens ? `${pays}, past the ${r.enterAprPct}% open level.` : `${pays}. The rule opens at ${r.enterAprPct}%.`, PREVIEW_ONLY],
    market: best.id,
  }
  const others = opening.slice(1, 12).map(
    (m): FeedRow => ({
      key: `m${m.id}`,
      at,
      kind: `Past ${r.enterAprPct}%`,
      tone: 'plain',
      text: `${m.symbol} ${m.side}s collect`,
      end: { text: `${m.carryPct?.toFixed(1)}%`, tone: 'gold' },
      more: [`The agent holds one position at a time and takes the market that pays most, so ${best.symbol} comes first.`],
      market: m.id,
    }),
  )
  return [now, ...others]
}

/**
 * No agent on this account yet: the same screen on every stock perp, running the user's rule (the default until they
 * change it) as a preview, with the setup steps beside it. It decides with the same entrySide as the real agent
 * (scanMarkets), has no account and sends nothing.
 */
export function AgentPreview({ address, account, accountError, ready, onAddFunds, markets, marketsReadAt, rule, setup, signIn }: ConsoleProps & { signIn: AgentSignIn }) {
  const wallet = useWallet()
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const scan = useMemo(() => scanMarkets(rule, markets), [rule, markets])
  // Markets whose limits on Lighter do not take this rule's order: the agent passes them over, so the preview does too.
  const skipped = useMemo(() => {
    const limits = address ? loadLimits(address) : DEFAULT_LIMITS
    return new Map(skippedMarkets(rule, markets.map((m) => m.spec), limits).map((x) => [x.id, x.why]))
  }, [rule, markets, address])
  const opening = scan.opening.filter((r) => !skipped.has(r.id))
  const [shown, setShown] = useShownMarket(undefined, (opening[0] ?? scan.best)?.id)

  const readAt = marketsReadAt?.getTime()
  const rows = readAt ? previewRows(rule, { opening, best: scan.best }, readAt) : []

  // An account that is not read yet, or a read that failed, is not "no account": setup waits until Lighter says whether
  // there is one and our server whether it has an agent, so nobody with a running agent is told to set one up.
  const lighterDown = account === undefined && accountError !== null
  const asking = signIn.seen.kind === 'loading'
  const checking = lighterDown || asking || (ready && account === undefined)
  const next = nextStep(setup.steps)
  const mainButton = (
    <>
      {!address && <StepNote note={null} error={wallet.error ?? null} />}
      {!address && pickerReady ? (
        <button type="button" className="term-go" onClick={() => void openWalletPicker()}>
          Connect wallet
        </button>
      ) : (
        next && (
          <button type="button" className="term-go" disabled={checking} onClick={() => setup.open(next.id)}>
            {checking ? 'Checking…' : address ? `Next: ${next.title}` : 'Connect wallet'}
          </button>
        )
      )}
    </>
  )

  return (
    <>
      <AppTerminal
        status={{ text: checking ? 'Checking' : 'No agent yet', tone: 'idle' }}
        account={address && <AccountButton text={account ? `#${account.index}` : shortAddress(address)} onClick={() => setup.open('wallet')} />}
        markets={markets}
        marketsReadAt={marketsReadAt}
        scan={scan}
        rule={rule}
        skipped={skipped}
        shown={shown}
        onMarket={setShown}
        marketsFoot={{ text: 'Every stock perp on Lighter. Your agent can trade up to 16 of them.', change: { label: 'Pick its markets', onClick: () => setup.open('markets') } }}
        facts={null}
        orders={[]}
        feed={{ rows, empty: 'Reading Lighter…' }}
        tabs={[]}
        side={
          <>
            {address && (
              <AgentMoneyCard
                ready={ready}
                money={account && { free: account.available, total: account.collateral }}
                lighterDown={accountError !== null}
                onAdd={onAddFunds}
                onWithdraw={() => setWithdrawOpen(true)}
              />
            )}
            {signIn.seen.kind === 'unknown' && (
              <section className="term-ask">
                <h2>Our server did not answer</h2>
                <p>If this account already has an agent, sign in to open it. It sends nothing and costs nothing.</p>
                <StepNote note={signIn.note} error={signIn.error} />
                <button type="button" className="term-btn" disabled={signIn.busy} onClick={signIn.signInNow}>
                  Sign in
                </button>
              </section>
            )}
            {checking ? (
              <p className="term-foot">
                {lighterDown
                  ? 'Lighter is not answering, so this page cannot see your account yet. It tries again every 30 seconds.'
                  : asking
                    ? `Asking our server whether account #${account?.index} has an agent…`
                    : 'Reading your Lighter account…'}
              </p>
            ) : (
              <>
                <SetupList {...setup} />
                <p className="term-foot">Until then your rule runs here as a preview on live Lighter prices. Nothing is sent.</p>
              </>
            )}
            <RiskLine />
          </>
        }
        sideEnd={mainButton}
        bar={mainButton}
        sheetLabel="Setup"
        sheetOpen={sheet}
        onSheet={setSheet}
        command={{
          placeholder: 'Type a market: nvda',
          hints: [],
          run: (text) => {
            const found = marketNamed(text, markets)
            if (found) setShown(found.id)
            return { text: found ? '' : 'Type a market, like nvda. The other commands work once you have an agent.' }
          },
        }}
      />
      <SidePanel open={withdrawOpen} title="Withdraw" onClose={() => setWithdrawOpen(false)}>
        <AgentWithdraw free={account?.available ?? null} total={account?.collateral ?? null} readAt={null} />
      </SidePanel>
    </>
  )
}

/** The account in the top bar; a click opens the wallet step, where the wallet can be disconnected. */
export function AccountButton({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button type="button" className="term-account num" onClick={onClick}>
      <span className="sr-only">Wallet and account </span>
      {text}
    </button>
  )
}

export function RiskLine() {
  return <p className="term-foot">Only you can withdraw. Perps can be liquidated and you can lose your margin. Not investment advice.</p>
}
