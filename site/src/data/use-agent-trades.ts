import { useEffect, useMemo, useState } from 'react'
import { readAccountFunding, readAccountTrades, readFeeRates, type FeeRates, type Fill } from '@/data/lighter-trading'
import { filledOrders, type FilledOrder } from '@/lib/filled-orders'

// What an agent did on Lighter since its key was made: its fills, its funding payments, and the fees Lighter lists. One
// read feeds the trades beside the chart, the results and the marks on the chart. Null while reading, 'error' when
// Lighter did not answer.

export type AgentTrades = {
  trades: { fills: Fill[]; more: boolean; readAt: Date } | null | 'error'
  funding: { received: number; more: boolean; readAt: Date } | null | 'error'
  rates: FeeRates | null | 'error'
}

const NOTHING_YET: AgentTrades = { trades: null, funding: null, rates: null }

type Agent = {
  account: number
  /** When the agent key was made (ms): trades are counted from here. */
  since: number
  markets: number[]
}

/** `lastReceiptAt`: a new receipt means something was sent, so everything is read again. */
export function useAgentTrades(agent: Agent | null, lastReceiptAt: number): AgentTrades & { orders: FilledOrder[] } {
  const [state, setState] = useState<AgentTrades>(NOTHING_YET)
  const marketsKey = agent?.markets.join(',') ?? ''
  const account = agent?.account
  const since = agent?.since
  useEffect(() => {
    if (account === undefined || since === undefined) return setState(NOTHING_YET)
    let alive = true
    const markets = marketsKey.split(',').map(Number)
    const put = (patch: Partial<AgentTrades>) => alive && setState((s) => ({ ...s, ...patch }))
    readAccountTrades(account, since).then(
      (t) => put({ trades: { ...t, fills: t.fills.filter((f) => markets.includes(f.market)) } }),
      () => put({ trades: 'error' }),
    )
    readAccountFunding(account, since, markets).then((funding) => put({ funding }), () => put({ funding: 'error' }))
    readFeeRates().then((rates) => put({ rates }), () => put({ rates: 'error' }))
    return () => {
      alive = false
    }
  }, [account, since, marketsKey, lastReceiptAt])
  // A list cut short may start in the middle of a position, where a close would read as an open: no orders then, and the
  // list shows the receipts instead.
  const { trades } = state
  const orders = useMemo(() => (trades && trades !== 'error' && !trades.more ? filledOrders(trades.fills) : []), [trades])
  return { ...state, orders }
}
