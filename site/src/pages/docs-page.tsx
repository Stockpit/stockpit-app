import { MotionConfig } from 'motion/react'
import { useEffect, type ReactNode } from 'react'
import { AgentConnectTabs, WorksWith } from '@/components/agent-connect-tabs'
import { CustomCursor } from '@/components/custom-cursor'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { MCP_URL, METHODS, REPO, REPO_URL, SITE_URL, TOOLS } from '@/data/agent-connect'
import { BuiltOnDocs } from '@/sections/built-on-docs'
import { DocsSideMenu, type DocsSection } from '@/sections/docs-side-menu'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

// /docs: how Stockpit is built (Lighter and OffRouter, at the top; /offrouter lands there), how to point your own AI agent at Stockpit (MCP, skill, HTTP), what the numbers mean, and where trading
// happens. Commands come from data/agent-connect.ts, the same list the landing page shows.

const C = ({ children }: { children: ReactNode }) => <code className="font-mono text-[0.92em]">{children}</code>
const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="underline underline-offset-4" href={href}>
    {children}
  </a>
)
const Code = ({ children }: { children: string }) => (
  <pre className="overflow-x-auto border border-line bg-paper p-4 font-mono text-[13px] leading-relaxed whitespace-pre">{children}</pre>
)

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="sec-block" aria-labelledby={id}>
      <h2 id={id} className="setup-title docs-anchor">
        {title}
      </h2>
      <div className="grid max-w-[72ch] gap-4 text-[16px] leading-relaxed">{children}</div>
    </section>
  )
}

const ON_THIS_PAGE: DocsSection[] = [
  { id: 'docs-built', label: 'How Stockpit is built' },
  { id: 'docs-connect', label: 'Connect your agent' },
  { id: 'docs-tools', label: 'Tools' },
  { id: 'docs-http', label: 'HTTP API' },
  { id: 'docs-numbers', label: 'Reading the numbers' },
  { id: 'docs-trading', label: 'Trading' },
  { id: 'docs-files', label: 'Files for machines' },
]

export function DocsPage() {
  // The page is drawn after the browser has looked for the #anchor, so a link from outside (or /offrouter) would stay at
  // the top. Jump to it once the sections exist.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1))
    // After the web fonts load, since they change the height of everything above the anchor.
    if (id) void document.fonts.ready.then(() => document.getElementById(id)?.scrollIntoView())
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main sec-main">
        <div className="section-head">
          <SectionLabel>Docs</SectionLabel>
          <h1 className="display" aria-label="Your agent, Lighter's numbers.">
            <SplitTextReveal text="Your agent," onMount />
            <SplitTextReveal text="Lighter's numbers." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
          </h1>
          <p className="lead">
            Stockpit gives any AI agent live data on stock perps from Lighter Robinhood: prices, funding and accounts. No
            key, no signup. These tools read only. Trading happens in the app, signed by the user's own wallet.
          </p>
        </div>

        <div className="docs-layout">
          <DocsSideMenu sections={ON_THIS_PAGE} />
          <div className="docs-body">
            <Block id="docs-built" title="How Stockpit is built">
              <BuiltOnDocs />
            </Block>

            <Block id="docs-connect" title="Connect your agent">
              <p>
                The MCP server is <C>{MCP_URL}</C> (streamable HTTP). Pick a way in:
              </p>
              <AgentConnectTabs />
              <p>
                Any agent below that takes an MCP server by URL (ChatGPT calls it a connector, Windsurf and Gemini CLI a server
                URL) gets the same address: <C>{MCP_URL}</C>. No key.
              </p>
              <WorksWith />
              <p>
                <strong>skills.sh</strong> installs <A href={`${REPO_URL}/blob/main/skills/stockpit/SKILL.md`}>skills/stockpit/SKILL.md</A>, an
                open Agent Skills file that Claude Code, Cursor, Codex and Hermes read. To pick the agents and install for every
                project:
              </p>
              <Code>{`npx skills add ${REPO} --skill stockpit -g -a claude-code -a cursor -a codex -a hermes-agent`}</Code>
              <p className="text-muted">
                The skills.sh CLI needs Node 22.20 or newer. <C>-g</C> installs into your home folder. Without it the skill goes
                into the current project. The skill tells your agent which call answers which question and what each number means.
              </p>
            </Block>

            <Block id="docs-tools" title="Tools">
              <p>
                Four MCP tools: the three reads of the HTTP API, plus funding on Hyperliquid for the stocks listed there too.
                None of them trades, signs or moves money.
              </p>
              <ul className="own-agent-tools">
                {TOOLS.map(([name, what]) => (
                  <li key={name}>
                    <code>{name}</code>
                    <span>{what}</span>
                  </li>
                ))}
              </ul>
              <p>
                Arguments: <C>get_funding_history</C> takes <C>symbol</C> (a ticker like NVDA) and <C>hours</C> (1 to 720, default
                168) and <C>venue</C> (lighter or hyperliquid, default lighter). <C>compare_funding</C> takes none.{' '}
                <C>get_account</C> takes <C>account_index</C>. Protocol versions 2026-07-28 and 2025-03-26 to 2025-11-25.
              </p>
            </Block>

            <Block id="docs-http" title="HTTP API">
              <p>
                GET only, JSON, open to any origin, cached 30 seconds. Every reply has <C>read_at</C> (when Lighter was read) and{' '}
                <C>source</C>. Errors are <C>{'{ "error": "..." }'}</C>: 400 bad input, 404 unknown symbol or account, 502 when
                Lighter does not answer.
              </p>
              <Code>{METHODS.find((m) => m.id === 'curl')!.snippet}</Code>
              <p>
                Try each endpoint live on the <A href="/api">API page</A>.
              </p>
            </Block>

            <Block id="docs-numbers" title="Reading the numbers">
              <ul className="grid list-disc gap-2 pl-5">
                <li>
                  <C>funding_apr_pct</C>: yearly funding at the current hourly rate, in percent. Positive means longs pay shorts, so
                  a short collects it.
                </li>
                <li>
                  Funding history <C>pct</C>: percent per hour, positive when longs paid shorts.
                </li>
                <li>
                  <C>liquidation_distance_pct</C>: how far the mark price is from the liquidation price, in percent.
                </li>
                <li>
                  A value Lighter did not give is <C>null</C>. Stockpit never fills one in.
                </li>
              </ul>
            </Block>

            <Block id="docs-trading" title="Trading">
              <p>
                Trades happen in the <A href="/app">app</A>, not over MCP. There the user's wallet creates a Lighter key locked to the
                markets they pick, with an end date. Lighter refuses withdrawals and transfers from that key (error 71003). The user
                approves each trade, or turns on Autopilot (formerly Run on its own) and our server trades their rule. Autopilot opens
                positions only for wallets holding 1,000,000 $STOCKPIT (<A href="/token">what holding adds</A>); Ask first needs none.
                See <A href="/security">Security</A>.
              </p>
              <p>
                Fees: none. Stockpit charges nothing, and the user's Lighter account stays on its Standard tier, which charges 0%. Reads
                over MCP and HTTP are free too. Perps can be liquidated and you can lose your margin. Nothing here is investment advice.
              </p>
            </Block>

            <Block id="docs-files" title="Files for machines">
              <ul className="grid list-disc gap-2 pl-5">
                <li>
                  <A href="/llms.txt">{`${SITE_URL}/llms.txt`}</A>: what Stockpit is and every endpoint, in plain text.
                </li>
                <li>
                  <A href="/openapi.json">{`${SITE_URL}/openapi.json`}</A>: the HTTP API in OpenAPI 3.1.
                </li>
                <li>
                  <A href="/SKILL.md">{`${SITE_URL}/SKILL.md`}</A>: the agent skill.
                </li>
                <li>
                  <A href={REPO_URL}>github.com/{REPO}</A>: the code.
                </li>
              </ul>
            </Block>
          </div>
        </div>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
