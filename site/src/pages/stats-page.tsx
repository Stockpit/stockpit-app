import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { CustomCursor } from '@/components/custom-cursor'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { TEST_ACCOUNT } from '@/data/key-lock-proof'
import { readStockMarkets, type MarketsRead } from '@/data/lighter-markets'
import { readPartnerStats, type PartnerStats } from '@/data/lighter-partner-stats'
import { INTEGRATOR } from '@/lib/integrator'
import { clock, usd, usdCompact } from '@/lib/format-number'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

// /stats: public numbers only. What Stockpit earned comes from Lighter's partnerStats for our integrator account; while
// the fee is off there is nothing to read, and the page says so instead of showing zeros as if they meant something.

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

const readEarned = (signal: AbortSignal) => readPartnerStats(INTEGRATOR?.account ?? 0, signal)

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="setup-facts">
      {rows.map(([dt, dd]) => (
        <div key={dt}>
          <dt>{dt}</dt>
          <dd className="num">{dd}</dd>
        </div>
      ))}
    </dl>
  )
}

function Earned() {
  const earned = useRead<PartnerStats>(readEarned, INTEGRATOR !== null)
  if (!INTEGRATOR)
    return <p className="setup-why">No data yet. The integrator fee is not switched on, so no order has carried it.</p>
  if (!earned) return <p className="setup-note">Reading Lighter…</p>
  if ('error' in earned) return <p className="setup-error">Lighter did not answer: {earned.error}</p>
  const s = earned.data
  return (
    <>
      <Facts rows={[['Fees earned', usd(s.feesUsd)], ['Volume', usdCompact(s.volumeUsd)], ['Trades', String(s.trades)], ['Accounts', String(s.clients)]]} />
      <p className="setup-note">
        Lighter partnerStats for account #{INTEGRATOR.account}, read {clock(s.readAt)}.
      </p>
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
      <Facts rows={[['Stock perps', String(markets.length)], ['24h volume', usdCompact(sum('volumeUsd'))], ['Open interest', usdCompact(sum('openInterestUsd'))], ['Read at', clock(readAt)]]} />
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
          <h2 id="stats-earned" className="setup-title">What Stockpit earned</h2>
          <Earned />
        </section>

        <section className="sec-block" aria-labelledby="stats-market">
          <h2 id="stats-market" className="setup-title">The market it trades</h2>
          <Market />
        </section>

        <section className="sec-block" aria-labelledby="stats-own">
          <h2 id="stats-own" className="setup-title">Our own account</h2>
          <p className="setup-why">
            We trade our own rules first, on Lighter account #{TEST_ACCOUNT}.{' '}
            <a className="underline underline-offset-4" href={`/agent/${TEST_ACCOUNT}`}>
              See its positions and receipts
            </a>
            .
          </p>
        </section>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
