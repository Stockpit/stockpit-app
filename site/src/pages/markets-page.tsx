import { MotionConfig } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CandleChart } from '@/components/candle-chart'
import { CustomCursor } from '@/components/custom-cursor'
import { FundingBars } from '@/components/funding-bars'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { summarizeFunding } from '@/data/lighter-fundings'
import type { StockMarket } from '@/data/lighter-markets'
import { useCandles } from '@/data/use-candles'
import { useFundingHistory } from '@/data/use-funding-history'
import { useStockMarkets } from '@/data/use-stock-markets'
import { signedPct, usd, usdCompact } from '@/lib/format-number'
import { clock } from '@/lib/us-time'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

const HOURS = 168 // 7 days

type SortKey = 'symbol' | 'price' | 'changePct' | 'volumeUsd' | 'openInterestUsd' | 'fundingAprPct'
const COLUMNS: { key: SortKey; label: string; num: boolean }[] = [
  { key: 'symbol', label: 'Market', num: false },
  { key: 'price', label: 'Price', num: true },
  { key: 'changePct', label: '24h', num: true },
  { key: 'volumeUsd', label: 'Volume 24h', num: true },
  { key: 'openInterestUsd', label: 'Open interest', num: true },
  { key: 'fundingAprPct', label: 'Funding / yr', num: true },
]

const pickFromUrl = () => new URLSearchParams(window.location.search).get('m')?.toUpperCase() ?? 'NVDA'

function sortMarkets(markets: StockMarket[], key: SortKey, down: boolean) {
  const v = (m: StockMarket) => (key === 'symbol' ? m.symbol : (m[key] ?? -Infinity))
  return [...markets].sort((a, b) => {
    const x = v(a)
    const y = v(b)
    const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number)
    return down ? -c : c
  })
}

// /markets: every stock perp on Lighter Robinhood in one sortable table, and for the picked market its last 7 days of
// hourly candles and of what funding actually charged each hour. All numbers are live reads; nothing is stored.
export function MarketsPage() {
  const board = useStockMarkets()
  const [symbol, setSymbol] = useState(pickFromUrl)
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: 'volumeUsd', down: true })
  const detailRef = useRef<HTMLDivElement>(null)

  const picked = board.markets.find((m) => m.symbol === symbol) ?? board.markets[0]
  const candles = useCandles(picked?.id ?? 15, HOURS)
  const funding = useFundingHistory(picked?.id ?? 15, HOURS)
  const summary = summarizeFunding(funding.hours)
  const rows = useMemo(() => sortMarkets(board.markets, sort.key, sort.down), [board.markets, sort])

  useEffect(() => {
    if (picked) window.history.replaceState(null, '', `/markets?m=${picked.symbol}`)
  }, [picked])

  const pick = (s: string) => {
    setSymbol(s)
    const top = detailRef.current?.getBoundingClientRect().top ?? 0
    if (top < 0) detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, down: !s.down } : { key, down: key !== 'symbol' }))

  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main">
        <div className="section-head">
          <SectionLabel>Markets</SectionLabel>
          <h1 className="display" aria-label="Every stock perp, on one board.">
            <SplitTextReveal text="Every stock perp," onMount />
            <SplitTextReveal text="on one board." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
          </h1>
          <p className="lead">
            {board.markets.length > 0 ? `${board.markets.length} stock, ETF and pre-IPO perps` : 'Stock, ETF and pre-IPO perps'} on
            Lighter Robinhood, read live from mainnet. Pick one for its last 7 days.
          </p>
        </div>

        <section ref={detailRef} className="mk-detail" aria-label={`${picked?.symbol ?? 'Market'}, last 7 days`}>
          <div className="mk-detail-head">
            <span className="text-2xl font-bold tracking-tight">{picked?.symbol ?? '…'}</span>
            {picked && <span className="num text-2xl font-semibold">{usd(picked.price)}</span>}
            {picked && (
              <span className={`num font-mono text-xs ${picked.changePct >= 0 ? 'text-accent-deep' : 'text-muted'}`}>
                {picked.changePct >= 0 ? '▲' : '▼'} {signedPct(picked.changePct)} 24h
              </span>
            )}
            <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.16em] text-muted">1h · last 7 days</span>
          </div>
          <div className="px-2 py-3 sm:px-3">
            <CandleChart candles={candles.candles} label={`${picked?.symbol ?? 'Market'} hourly candles, last 7 days`} />
          </div>

          <div className="mk-funding">
            <h2 className="setup-legend">Funding Lighter charged, each hour</h2>
            <FundingBars hours={funding.hours} label={`${picked?.symbol ?? 'Market'} hourly funding, last 7 days`} />
            <dl className="setup-facts">
              <div>
                <dt>Now, a year</dt>
                <dd className="num">{picked?.fundingAprPct == null ? 'no data yet' : signedPct(picked.fundingAprPct)}</dd>
              </div>
              <div>
                <dt>7-day average, a year</dt>
                <dd className="num">{summary ? signedPct(summary.avgAprPct) : 'no data yet'}</dd>
              </div>
              <div>
                <dt>Range, a year</dt>
                <dd className="num">{summary ? `${signedPct(summary.minAprPct, 1)} to ${signedPct(summary.maxAprPct, 1)}` : 'no data yet'}</dd>
              </div>
              <div>
                <dt>Hours longs paid</dt>
                <dd className="num">{summary ? `${summary.longsPaidHours} of ${summary.hours}` : 'no data yet'}</dd>
              </div>
            </dl>
            <p className="setup-small">
              Gold bars: longs paid shorts that hour. Grey: shorts paid longs. A short collects when the bars are gold.
            </p>
          </div>
        </section>

        <div className="mk-table-wrap" data-lenis-prevent>
          <table className="mk-table num">
            <caption className="sr-only">Stock perps on Lighter Robinhood. Select a column header to sort.</caption>
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c.key} scope="col" className={c.num ? 'is-num' : ''} aria-sort={sort.key === c.key ? (sort.down ? 'descending' : 'ascending') : 'none'}>
                    <button type="button" onClick={() => sortBy(c.key)}>
                      {c.label}
                      <span aria-hidden="true">{sort.key === c.key ? (sort.down ? ' ↓' : ' ↑') : ''}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const on = m.id === picked?.id
                return (
                  // The whole row picks the market (owner, 4 Dec 2026: only the symbol answered a click). The button inside
                  // keeps it reachable by keyboard.
                  <tr key={m.id} className={on ? 'is-on' : ''} onClick={() => pick(m.symbol)}>
                    <th scope="row">
                      <button type="button" aria-pressed={on} data-cursor="Chart">
                        <span className={`mk-dot ${on ? 'is-on' : ''}`} aria-hidden />
                        {m.symbol}
                      </button>
                    </th>
                    <td className="is-num">{usd(m.price)}</td>
                    <td className={`is-num ${m.changePct >= 0 ? 'text-accent-deep' : 'text-muted'}`}>{signedPct(m.changePct)}</td>
                    <td className="is-num">{usdCompact(m.volumeUsd)}</td>
                    <td className="is-num">{usdCompact(m.openInterestUsd)}</td>
                    <td className="is-num">{m.fundingAprPct == null ? 'no data yet' : signedPct(m.fundingAprPct)}</td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={COLUMNS.length} className="py-12 text-center text-muted">
                    {board.status === 'loading' ? 'Reading Lighter mainnet…' : 'Lighter could not be reached just now. No data yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-4 max-w-2xl text-xs leading-relaxed text-muted">
          {board.readAt ? `Read from api.rh.lighter.xyz at ${clock(board.readAt)}, refreshed every 30 seconds. ` : ''}
          Funding / yr: Lighter's current rate over a year. Positive means longs pay shorts. Data, not investment advice.
        </p>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
