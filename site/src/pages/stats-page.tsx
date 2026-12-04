import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { CustomCursor } from '@/components/custom-cursor'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { readStockMarkets, type MarketsRead } from '@/data/lighter-markets'
import { readPartnerStats } from '@/data/lighter-partner-stats'
import { readAccountTrades } from '@/data/lighter-trading'
import { INTEGRATOR } from '@/lib/integrator'
import { usdCompact } from '@/lib/format-number'
import { clock } from '@/lib/us-time'
import { TEST_ACCOUNT_SINCE, throughStockpit, type ThroughStockpit } from '@/lib/through-stockpit'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

// /stats: public numbers only. Trades through Stockpit come from Lighter's partnerStats for the account our orders are
// attributed to, with a fee of 0 (Stockpit is free, owner 4 Dec 2026), plus that account's own test trades, which
// partnerStats never counts. With attribution off there is nothing to read,
// and the page says so instead of showing zeros as if they meant something.

type Load<T> = { data: T } | { error: string } | null

function useRead<T>(read: (signal: AbortSignal) => Promise<T>, on: boolean): Load<T> {
  const [state, setState] = useState<Load<T>>(null)
  useEffect(() => {
    if (!on) return
    const ctl = new AbortController()
    read(ctl.signal).then(
      (data) => setState({ data }),
      (e: Error) => !ctl.signal.aborted && setState({ error: e.message }),
    )
    return () => ctl.abort()
  }, [read, on])
  return state
}

async function readThrough(signal: AbortSignal): Promise<ThroughStockpit & { readAt: Date }> {
  const account = INTEGRATOR?.account ?? 0
  const [partner, own] = await Promise.all([readPartnerStats(account, signal), readAccountTrades(account, TEST_ACCOUNT_SINCE)])
  return { ...throughStockpit(partner, own.fills, own.more), readAt: partner.readAt }
}

function Facts({ rows }: { rows: [string, string][] }) {
  // Three numbers take three equal columns, with no empty fourth cell (owner, 4 Dec 2026).
  return (
    <dl className={`setup-facts${rows.length === 3 ? ' is-three' : ''}`}>
      {rows.map(([dt, dd]) => (
        <div key={dt}>
          <dt>{dt}</dt>
          <dd className="num">{dd}</dd>
        </div>
      ))}
    </dl>
  )
}

function Through() {
  const earned = useRead(readThrough, INTEGRATOR !== null)
  if (!INTEGRATOR) return <p className="setup-why">No data yet. Lighter attribution is not switched on, so Lighter counts no trades for Stockpit.</p>
  if (!earned) return <p className="setup-note">Reading Lighter…</p>
  if ('error' in earned) return <p className="setup-error">Lighter did not answer: {earned.error}</p>
  const s = earned.data
  const plus = s.atLeast ? '+' : ''
  return (
    <>
      <Facts
        rows={[
          ['Volume', `${usdCompact(s.volumeUsd)}${plus}`],
          ['Trades', `${s.trades}${plus}`],
          ['Accounts', String(s.accounts)],
        ]}
      />
      <p className="setup-note">Read from Lighter at {clock(s.readAt)}. Every trade placed through Stockpit.</p>
    </>
  )
}

function Market() {
  const read = useRead<MarketsRead>(readStockMarkets, true)
  if (!read) return <p className="setup-note">Reading Lighter…</p>
  if ('error' in read) return <p className="setup-error">Lighter did not answer: {read.error}</p>
  const { markets, readAt } = read.data
  const sum = (k: 'volumeUsd' | 'openInterestUsd') => markets.reduce((a, m) => a + m[k], 0)
  return (
    <>
      <Facts
        rows={[
          ['Stock perps', String(markets.length)],
          ['24h volume', usdCompact(sum('volumeUsd'))],
          ['Open interest', usdCompact(sum('openInterestUsd'))],
          ['Read at', clock(readAt)],
        ]}
      />
      <p className="setup-note">Lighter Robinhood mainnet, every stock and ETF perp, read {clock(readAt)}.</p>
    </>
  )
}

export function StatsPage() {
  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main sec-main">
        <div className="section-head">
          <SectionLabel>Stats</SectionLabel>
          <h1 className="display" aria-label="Numbers anyone can check.">
            <SplitTextReveal text="Numbers anyone" onMount />
            <SplitTextReveal text="can check." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
          </h1>
          <p className="lead">Every number here is read live from Lighter. Where Lighter has nothing yet, this page says so.</p>
        </div>

        <section className="sec-block" aria-labelledby="stats-earned">
          <h2 id="stats-earned" className="setup-title">
            Trades through Stockpit
          </h2>
          <Through />
        </section>

        <section className="sec-block" aria-labelledby="stats-market">
          <h2 id="stats-market" className="setup-title">
            The market it trades
          </h2>
          <Market />
        </section>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
