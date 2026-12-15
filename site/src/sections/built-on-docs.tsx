import { AgentPulse, BuiltOnRow, judgeText } from '@/components/offrouter-proof'
import { OFFROUTER_AGENT_URL, OFFROUTER_ATTESTATION_URL, OFFROUTER_PUBLIC_URL, useOffRouterAgent } from '@/data/offrouter-agent'
import { lighterTradesUrl } from '@/data/public-api'

// The top of /docs (#docs-built): which part of Stockpit runs on Lighter, which part on OffRouter, and how anyone can
// check the OffRouter part. The full run list lives on OffRouter's own agent page, linked below.

const ON_LIGHTER: [string, string][] = [
  ['Your account and your USDG', 'Deposited to Lighter from your own wallet. Stockpit never holds it.'],
  ['Every order', 'Signed with the locked key and sent to Lighter: by your browser after you approve, or by our server for your exits and on Autopilot.'],
  ['The key lock', 'Only you can withdraw. Lighter refuses any withdrawal or transfer from the agent key (71003).'],
]
const ON_OFFROUTER: [string, string][] = [
  ['The market agent', 'Every four hours it reads every stock perp on Lighter and writes a short summary.'],
  ['The AI notes on the home page', 'Each one written by the model links the receipt the enclave signed for it. When none can be made, code writes a plain note and says so.'],
]

/** A ticked or numbered list in the security page's style. */
function MarkList({ items, numbered = false }: { items: [string, string][]; numbered?: boolean }) {
  const List = numbered ? 'ol' : 'ul'
  return (
    <List className="sec-list">
      {items.map(([what, note], i) => (
        <li key={what}>
          <span className="sec-mark is-ok" aria-hidden>
            {numbered ? i + 1 : '✓'}
          </span>
          <strong>{what}</strong>
          <span className="text-muted">{note}</span>
        </li>
      ))}
    </List>
  )
}

const Link = ({ href, children }: { href: string; children: string }) => (
  <a className="underline underline-offset-4" href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
)

export function BuiltOnDocs() {
  const { agent, readAt, error } = useOffRouterAgent()
  const steps: [string, string][] = [
    ['Sealed', 'The agent runs inside a hardware enclave on OffRouter. Its instructions and its wallet key stay inside attested hardware, so neither we nor OffRouter read its prompts.'],
    [agent?.judge ? `Judged ${agent.judge.score}/100` : 'Judged', judgeText(agent)],
    [agent ? `Alive: ${agent.goodRuns} good runs` : 'Alive', 'It works on a schedule and pays for every run from its own wallet on Robinhood Chain. Failed runs stay on its list, with their reason.'],
    ['Receipted', 'Each model call gets a receipt signed in the enclave: hashes and a signature, never what was asked or answered.'],
    ['Reads only', `Its one tool reads web pages${agent?.tools.length ? ` (${agent.tools.join(', ')})` : ''}. It has no Lighter key and cannot send, change or cancel an order.`],
  ]

  return (
    <>
      <p>
        Trades on Lighter, AI on OffRouter. Your money and your orders live on Lighter. The AI runs on OffRouter, the private
        AI layer for Robinhood Chain, where it is sealed, judged and receipted. It never touches an order.
      </p>
      <BuiltOnRow />
      <AgentPulse agent={agent} readAt={readAt} error={error} />
      <h3 className="font-mono text-[12px] uppercase tracking-[0.08em] text-muted">On Lighter</h3>
      <MarkList items={ON_LIGHTER} />
      <p>
        It trades for real: Stockpit's own account #56922 has sent orders through the app since 1 Dec 2026 (small test
        trades by the team). Lighter lists them itself: <Link href={lighterTradesUrl(56922, 100)}>its trades on Lighter's API</Link>,
        or the same rows from ours with the side and role worked out:{' '}
        <Link href="/api/v1/accounts/56922/trades">/api/v1/accounts/56922/trades</Link>.
      </p>
      <h3 className="font-mono text-[12px] uppercase tracking-[0.08em] text-muted">On OffRouter</h3>
      <MarkList items={ON_OFFROUTER} />
      <MarkList items={steps} numbered />
      <p>
        Check it yourself: <Link href={OFFROUTER_AGENT_URL}>its page on OffRouter</Link> (every run with its receipts), the{' '}
        <Link href={OFFROUTER_PUBLIC_URL}>raw public read</Link> this block shows, and{' '}
        <Link href="https://offrouter.org/proof">OffRouter's receipt check</Link>. Each AI note's receipt is also JSON: take{' '}
        <code>note.receipt</code> from <Link href="/api/agent/market-note">/api/agent/market-note</Link> and read{' '}
        <code>offrouter.org/v1/private/receipts/&lt;receipt&gt;</code> (
        <Link href="https://offrouter.org/v1/private/receipts/rcpt-3c551b8aaeb6f61b14a327be">example from 9 Dec 2026</Link>). The
        enclave itself: <Link href={OFFROUTER_ATTESTATION_URL}>OffRouter's attestation</Link>, an Intel TDX quote as JSON.
      </p>
    </>
  )
}
