import { useMemo, useState } from 'react'
import { SidePanel } from '@/components/side-panel'
import { StepNote } from '@/components/setup-step'
import type { AgentSignIn } from '@/hooks/use-agent-sign-in'
import { skippedMarkets, type CarryRule } from '@/lib/agent-rule'
import { DEFAULT_LIMITS, loadLimits } from '@/lib/agent-store'
import { openWalletPicker, pickerReady, useWallet } from '@/lib/browser-wallet'
import { shortAddress } from '@/lib/lighter-chain'
import { scanMarkets, type ScanRow } from '@/lib/market-scan'
import { marketNamed } from '@/lib/terminal-command'
import type { ConsoleProps } from '@/sections/agent-console'
import { AgentMoneyCard } from '@/sections/agent-money-card'
import { AgentWithdraw } from '@/sections/agent-withdraw'
import { AppTerminal, useShownMarket } from '@/sections/app-terminal'
import { nextStep, SetupList } from '@/sections/setup-panel'

/** What the rule would do on the prices read last, in one sentence. */
function previewText(r: CarryRule, opening: ScanRow | undefined, closest: ScanRow | null): string {
  if (opening?.carryPct != null) return `Right now your rule would ${opening.side} ${opening.symbol}, $${r.sizeUsd} at ${r.leverage}x: ${opening.side}s collect ${opening.carryPct.toFixed(1)}% a year.`
  if (closest?.carryPct != null) return `Right now your rule would wait. Closest is ${closest.symbol}, where ${closest.side}s collect ${closest.carryPct.toFixed(1)}% a year; it opens at ${r.enterAprPct}%.`
  return 'Reading Lighter…'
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
  // Read again with the rule and the markets too: the setup step changes the saved limits without telling this page.
  const limits = useMemo(() => (address ? loadLimits(address) : DEFAULT_LIMITS), [rule, markets, address])
  // Markets whose limits on Lighter do not take this rule's order: the agent passes them over, so the preview does too.
  const skipped = useMemo(() => new Map(skippedMarkets(rule, markets.map((m) => m.spec), limits).map((x) => [x.id, x.why])), [rule, markets, limits])
  const opening = scan.opening.filter((r) => !skipped.has(r.id))
  const [shown, setShown] = useShownMarket(undefined, (opening[0] ?? scan.best)?.id)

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
        backtest={{ rule, limits }}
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
                <p className="term-foot">{previewText(rule, opening[0], scan.best)} This is a preview on live prices. Nothing is sent.</p>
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
