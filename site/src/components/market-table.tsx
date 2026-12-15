import type { StockMarket } from '@/data/lighter-markets'
import { signedPct, usd, usdCompact } from '@/lib/format-number'
import type { Scan } from '@/lib/market-scan'

type Props = {
  scan: Scan
  markets: StockMarket[]
  /** The rule's open level, % a year. */
  opensAt: number
  shown: number | null
  onMarket: (id: number) => void
  /** Markets the rule passes over because of Lighter's limits there, with the reason, by id. */
  skipped?: Map<number, string>
}

/** Every market of the key (or of Lighter, before there is a key), best pay for the rule first. */
export function MarketTable({ scan, markets, opensAt, shown, onMarket, skipped }: Props) {
  const byId = new Map(markets.map((m) => [m.id, m]))
  if (scan.rows.length === 0) return <p className="term-note is-alone">Reading Lighter…</p>
  return (
    <table className="term-table num">
      <caption className="sr-only">Markets ranked by what your rule's side collects</caption>
      <thead>
        <tr>
          <th scope="col">Market</th>
          <th scope="col" className="is-num">
            Price
          </th>
          <th scope="col" className="is-num">
            24h
          </th>
          <th scope="col" className="is-num is-wide">
            24h volume
          </th>
          <th scope="col" className="is-num">
            Collects, a year
          </th>
          <th scope="col" className="is-wide">
            Your rule
          </th>
        </tr>
      </thead>
      <tbody>
        {scan.rows.map((r) => {
          const m = byId.get(r.id)
          const skip = skipped?.get(r.id)
          return (
            <tr key={r.id} className={r.id === shown ? 'is-shown' : undefined} onClick={() => onMarket(r.id)}>
              <th scope="row">
                <button type="button">{r.symbol}</button>
              </th>
              <td className="is-num">{m && m.price > 0 ? usd(m.price) : 'no data yet'}</td>
              <td className={`is-num ${(m?.changePct ?? 0) < 0 ? 'is-down' : 'is-up'}`}>{m ? signedPct(m.changePct, 1) : ''}</td>
              <td className="is-num is-wide">{m ? usdCompact(m.volumeUsd) : ''}</td>
              <td className={`is-num ${r.opens && !skip ? 'is-gold' : ''}`}>{r.carryPct === null ? 'no data yet' : `${r.side} ${r.carryPct.toFixed(1)}%`}</td>
              <td className="is-wide">{skip ? `skipped: ${skip}` : r.opens ? `past your ${opensAt}%` : r.toOpenPct === null ? '' : `${r.toOpenPct.toFixed(1)} points to go`}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
