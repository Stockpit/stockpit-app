import { useRef, useState } from 'react'
import { CandleChart } from '@/components/candle-chart'
import { FadeUp } from '@/components/fade-up'
import { RollText } from '@/components/roll-text'
import { SectionHeading } from '@/components/section-heading'
import { useCandles } from '@/data/use-candles'
import type { MarketsState } from '@/data/use-stock-markets'
import { clock, signedPct, usd, usdCompact } from '@/lib/format-number'

const CHART_HOURS = 72

// The trading board: the picked market's live chart on the left, every stock perp in a scrolling list beside it, so a
// click on any row changes the chart in view. On a phone the list sits under the chart and a pick scrolls back up to it.
export function MarketsSection({ board }: { board: MarketsState }) {
  const [pickedId, setPickedId] = useState(15) // NVDA
  const chartRef = useRef<HTMLDivElement>(null)
  const picked = board.markets.find((m) => m.id === pickedId) ?? board.markets[0]
  const candles = useCandles(picked?.id ?? pickedId, CHART_HOURS)

  const pick = (id: number) => {
    setPickedId(id)
    const top = chartRef.current?.getBoundingClientRect().top ?? 0
    if (top < 0) chartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <section id="markets" className="section bg-paper text-ink">
      <div className="wrap">
        <SectionHeading label="Live markets" title="Every stock perp," accent="priced live.">
          {board.markets.length > 0 ? `${board.markets.length} markets. ` : ''}Prices, volume and funding come straight from
          Lighter Robinhood mainnet and refresh every 30 seconds. Pick a market to see its last three days of hourly candles.
        </SectionHeading>

        <FadeUp delay={0.2} className="board">
          <div ref={chartRef} className="board-chart">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line px-5 py-4">
              <span className="text-xl font-bold tracking-tight">{picked?.symbol ?? 'NVDA'}</span>
              {picked && <span className="num text-xl font-semibold">{usd(picked.price)}</span>}
              {picked && (
                <span className={`num font-mono text-xs ${picked.changePct >= 0 ? 'text-accent-deep' : 'text-muted'}`}>
                  {picked.changePct >= 0 ? '▲' : '▼'} {signedPct(picked.changePct)} 24h
                </span>
              )}
              <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.16em] text-muted">1h · last {CHART_HOURS}h</span>
            </div>
            <div className="px-2 py-3 sm:px-3">
              <CandleChart candles={candles.candles} label={`${picked?.symbol ?? 'NVDA'} hourly candles, last ${CHART_HOURS} hours`} />
            </div>
            <dl className="board-facts">
              <div>
                <dt>Volume 24h</dt>
                <dd className="num">{picked ? usdCompact(picked.volumeUsd) : 'no data yet'}</dd>
              </div>
              <div>
                <dt>Open interest</dt>
                <dd className="num">{picked ? usdCompact(picked.openInterestUsd) : 'no data yet'}</dd>
              </div>
              <div>
                <dt>Funding / yr</dt>
                <dd className="num">{picked?.fundingAprPct == null ? 'no data yet' : signedPct(picked.fundingAprPct)}</dd>
              </div>
            </dl>
          </div>

          <div className="board-list" data-lenis-prevent>
            <table className="num w-full text-[13px]">
              <thead>
                <tr>
                  <th scope="col">Market</th>
                  <th scope="col" className="text-right">Price</th>
                  <th scope="col" className="text-right">24h</th>
                  <th scope="col" className="hidden text-right sm:table-cell">Vol 24h</th>
                </tr>
              </thead>
              <tbody>
                {board.markets.map((m) => {
                  const on = m.id === picked?.id
                  return (
                    <tr key={m.id} className={on ? 'is-on' : ''}>
                      <th scope="row">
                        <button
                          type="button"
                          onClick={() => pick(m.id)}
                          aria-pressed={on}
                          data-cursor="Chart"
                          className="roll-host flex w-full items-center gap-2.5 py-2.5 text-left font-mono font-semibold tracking-wide"
                        >
                          <span className={`h-1.5 w-1.5 shrink-0 ${on ? 'bg-accent' : 'bg-line'}`} aria-hidden />
                          <RollText text={m.symbol} />
                        </button>
                      </th>
                      <td className="text-right font-medium">{usd(m.price)}</td>
                      <td className={`text-right ${m.changePct >= 0 ? 'text-accent-deep' : 'text-muted'}`}>
                        {m.changePct >= 0 ? '▲' : '▼'} {signedPct(m.changePct)}
                      </td>
                      <td className="hidden text-right text-muted sm:table-cell">{usdCompact(m.volumeUsd)}</td>
                    </tr>
                  )
                })}
                {board.markets.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-muted">
                      {board.status === 'loading' ? 'Reading Lighter mainnet…' : 'Lighter could not be reached just now. No data yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </FadeUp>

        <p className="mt-4 max-w-2xl text-xs leading-relaxed text-muted">
          {board.readAt ? `Read from api.rh.lighter.xyz at ${clock(board.readAt)}, refreshed every 30 seconds. ` : ''}
          Funding / yr: the current hourly rate over a year, positive means longs pay shorts. Stocks, ETFs and pre-IPO
          markets only. Data, not investment advice.
        </p>
      </div>
    </section>
  )
}
