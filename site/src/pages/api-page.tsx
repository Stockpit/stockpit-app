import { MotionConfig } from 'motion/react'
import { useState } from 'react'
import { CustomCursor } from '@/components/custom-cursor'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

// /api: the public read-only API (functions/api/v1) for other agents, each endpoint with a live "Try it" that shows
// Lighter's real numbers as our API returns them. Long lists are cut so the page stays readable.

type Endpoint = { id: string; path: string; what: string; fields: string }

const ENDPOINTS: Endpoint[] = [
  {
    id: 'markets',
    path: '/api/v1/markets',
    what: 'Every stock perp on Lighter Robinhood, sorted by 24h volume. Add ?sort=funding|change|open_interest, &order=asc and &limit=1 to 100 to rank them, or ?symbols=NVDA,TSLA for just those.',
    fields: 'symbol, market_id, price, change_24h_pct, volume_24h_usd, open_interest_usd, funding_apr_pct',
  },
  {
    id: 'funding',
    path: '/api/v1/markets/NVDA/funding?hours=24',
    what: 'The funding Lighter charged each hour for one market, oldest first. hours is 1 to 720, default 168.',
    fields: 'pct per hour (positive: longs paid shorts), summary: avg_apr_pct, min_apr_pct, max_apr_pct, longs_paid_hours',
  },
  {
    id: 'account',
    path: '/api/v1/accounts/56922',
    what: 'One Lighter account as anyone can read it.',
    fields: 'equity_usd, free_margin_usd, positions: side, size, entry_price, unrealized_pnl_usd, liquidation_price, liquidation_distance_pct',
  },
]

const KEEP = 3

/** Cut long arrays to their first few rows and say how many were left out. */
function trim(v: unknown): unknown {
  if (Array.isArray(v)) {
    const rows = v.slice(0, KEEP).map(trim)
    return v.length > KEEP ? [...rows, `… ${v.length - KEEP} more`] : rows
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x)]))
  return v
}

type Shown = { status: number; text: string } | { error: string }

function EndpointBlock({ e }: { e: Endpoint }) {
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState<Shown | null>(null)

  const run = async () => {
    setBusy(true)
    setShown(null)
    try {
      const r = await fetch(e.path)
      const type = r.headers.get('content-type') ?? ''
      if (!type.includes('application/json')) throw new Error('This endpoint answers only where the site runs on Cloudflare Pages.')
      setShown({ status: r.status, text: JSON.stringify(trim(await r.json()), null, 2) })
    } catch (err) {
      setShown({ error: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="sec-block" aria-labelledby={`api-${e.id}`}>
      <h2 id={`api-${e.id}`} className="setup-title">
        <span className="font-mono text-[0.55em] tracking-normal normal-case break-all">GET {e.path}</span>
      </h2>
      <p className="setup-why">{e.what}</p>
      <p className="setup-small font-mono">{e.fields}</p>
      <div className="setup-row">
        <button type="button" className="setup-btn is-main" onClick={() => void run()} disabled={busy}>
          {busy ? 'Reading…' : 'Try it'}
        </button>
        <a className="setup-link" href={e.path} target="_blank" rel="noreferrer">
          Open raw
        </a>
      </div>
      {shown && 'error' in shown && <p className="setup-error">{shown.error}</p>}
      {shown && 'text' in shown && (
        <div className="grid gap-2">
          <p className="setup-note">
            HTTP {shown.status} · long lists cut to {KEEP} rows
          </p>
          <pre className="max-h-[420px] overflow-auto border border-line bg-paper p-4 font-mono text-[13px] leading-relaxed whitespace-pre">
            {shown.text}
          </pre>
        </div>
      )}
    </section>
  )
}

export function ApiPage() {
  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main sec-main">
        <div className="section-head">
          <SectionLabel>API</SectionLabel>
          <h1 className="display" aria-label="For other agents, read it live.">
            <SplitTextReveal text="For other agents," onMount />
            <SplitTextReveal text="read it live." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
          </h1>
          <p className="lead">
            The same Lighter Robinhood numbers this site shows, as JSON. Read only, no key, open to any origin, cached 30
            seconds. Every reply has the time Lighter was read. A value Lighter did not give is null.
          </p>
        </div>

        {ENDPOINTS.map((e) => (
          <EndpointBlock key={e.id} e={e} />
        ))}

        <section className="sec-block" aria-labelledby="api-mcp">
          <h2 id="api-mcp" className="setup-title">MCP</h2>
          <p className="setup-why">
            The same three reads as tools for AI apps, at POST /mcp: list_stock_markets, get_funding_history and
            get_account. A fourth, compare_funding, puts Lighter and Hyperliquid funding side by side. Read only. No tool can trade, sign or move money.
          </p>
          <pre className="overflow-auto border border-line bg-paper p-4 font-mono text-[13px] leading-relaxed whitespace-pre">
            {`claude mcp add --transport http stockpit ${typeof window === 'undefined' ? '' : window.location.origin}/mcp`}
          </pre>
        </section>

        <section className="sec-block" aria-labelledby="api-errors">
          <h2 id="api-errors" className="setup-title">Errors</h2>
          <p className="setup-why">
            Always JSON with one field, error. 400 for bad input, 404 for a symbol or account Lighter does not have, 502
            when Lighter does not answer. We never fill in a number Lighter did not give.
          </p>
        </section>

        <section className="sec-block" aria-labelledby="api-files">
          <h2 id="api-files" className="setup-title">For machines</h2>
          <p className="setup-why">
            <a className="underline underline-offset-4" href="/llms.txt">
              llms.txt
            </a>{' '}
            says what Stockpit is, these endpoints and what the agent key can and cannot do.{' '}
            <a className="underline underline-offset-4" href="/openapi.json">
              openapi.json
            </a>{' '}
            describes the endpoints in OpenAPI 3.1.
          </p>
        </section>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
