import { MotionConfig } from 'motion/react'
import { CustomCursor } from '@/components/custom-cursor'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { TEST_ACCOUNT } from '@/data/key-lock-proof'
import { useStockMarkets } from '@/data/use-stock-markets'
import { liquidationDistancePct } from '@/data/lighter-trading'
import { useTradingAccount } from '@/data/use-trading-account'
import { shortAddress } from '@/lib/lighter-chain'
import { signedPct, usd } from '@/lib/format-number'
import { clock } from '@/lib/us-time'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

// /agent/:account: one Lighter account as anyone can read it from Lighter: equity, free margin, and each open position
// with its entry, profit or loss, and how far the price is from liquidation. Nothing here comes from Stockpit's server.
export function AgentPage({ account }: { account: number }) {
  const read = useTradingAccount(account)
  const board = useStockMarkets()
  const a = read.account
  const open = a ? [...a.positions.entries()].filter(([, p]) => p.base !== 0) : []
  const markFor = (id: number) => board.markets.find((m) => m.id === id)?.price ?? 0

  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main">
        <div className="section-head">
          <SectionLabel>{account === TEST_ACCOUNT ? "Stockpit's own account" : 'Agent account'}</SectionLabel>
          <h1 className="display" aria-label={`Account ${account}, live from Lighter.`}>
            <SplitTextReveal text={`Account #${account},`} onMount />
            <SplitTextReveal text="live from Lighter." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
          </h1>
          <p className="lead">
            {account === TEST_ACCOUNT
              ? 'The account we test on first, with our own money. Every number below is read from Lighter Robinhood, not from us.'
              : 'Every number below is read from Lighter Robinhood, not from Stockpit.'}
          </p>
        </div>

        <dl className="setup-facts">
          <div>
            <dt>Owner wallet</dt>
            <dd className="num">{a?.wallet ? shortAddress(a.wallet) : read.status === 'loading' ? '…' : 'no data yet'}</dd>
          </div>
          <div>
            <dt>Equity</dt>
            <dd className="num">{a ? usd(a.equity) : '…'}</dd>
          </div>
          <div>
            <dt>Free margin</dt>
            <dd className="num">{a ? usd(a.available) : '…'}</dd>
          </div>
          <div>
            <dt>Open positions</dt>
            <dd className="num">{a ? open.length : '…'}</dd>
          </div>
        </dl>

        <div className="mk-table-wrap">
          <table className="mk-table num">
            <caption className="sr-only">Open positions of account {account}</caption>
            <thead>
              <tr>
                <th scope="col">Market</th>
                <th scope="col">Side</th>
                <th scope="col" className="is-num">Size</th>
                <th scope="col" className="is-num">Entry</th>
                <th scope="col" className="is-num">Price now</th>
                <th scope="col" className="is-num">Profit or loss</th>
                <th scope="col" className="is-num">Liquidation</th>
                <th scope="col" className="is-num">Distance</th>
              </tr>
            </thead>
            <tbody>
              {open.map(([id, p]) => {
                const mark = markFor(id)
                const dist = liquidationDistancePct(mark, p.liquidationPrice)
                return (
                  <tr key={id}>
                    <th scope="row" className="font-mono font-semibold">{p.symbol}</th>
                    <td>{p.base > 0 ? 'Long' : 'Short'}</td>
                    <td className="is-num">{Math.abs(p.base)}</td>
                    <td className="is-num">{usd(p.entry)}</td>
                    <td className="is-num">{mark ? usd(mark) : 'no data yet'}</td>
                    <td className={`is-num ${p.unrealizedPnl >= 0 ? 'text-accent-deep' : 'text-muted'}`}>{(p.unrealizedPnl >= 0 ? '+' : '−') + usd(Math.abs(p.unrealizedPnl))}</td>
                    <td className="is-num">{p.liquidationPrice > 0 ? usd(p.liquidationPrice) : 'none'}</td>
                    <td className="is-num">{dist === null ? 'none' : signedPct(dist, 1).replace('+', '')}</td>
                  </tr>
                )
              })}
              {open.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-muted">
                    {read.status === 'loading' ? 'Reading Lighter…' : read.status === 'error' && !a ? `Could not read account #${account}: ${read.error}` : 'No open positions right now.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-4 max-w-2xl text-xs leading-relaxed text-muted">
          {read.readAt ? `Read from api.rh.lighter.xyz at ${clock(read.readAt)}, refreshed every 30 seconds. ` : ''}
          Trades with their reasons and receipts will show here once the agent runs on its own for this account.
        </p>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
