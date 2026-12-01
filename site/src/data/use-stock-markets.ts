import { useEffect, useState } from 'react'
import { readStockMarkets, type StockMarket } from '@/data/lighter-markets'

export type MarketsState =
  | { status: 'loading'; markets: StockMarket[]; readAt: null }
  | { status: 'ready'; markets: StockMarket[]; readAt: Date }
  | { status: 'error'; markets: StockMarket[]; readAt: Date | null }

const REFRESH_MS = 30_000

/** Reads Lighter every 30 s. If a refresh fails, the last good read stays on screen with its own read time. */
export function useStockMarkets(): MarketsState {
  const [state, setState] = useState<MarketsState>({ status: 'loading', markets: [], readAt: null })
  useEffect(() => {
    let alive = true
    let ctrl = new AbortController()
    const load = () => {
      ctrl.abort()
      ctrl = new AbortController()
      readStockMarkets(ctrl.signal)
        .then((r) => alive && setState({ status: 'ready', markets: r.markets, readAt: r.readAt }))
        .catch((e: Error) => {
          if (!alive || e.name === 'AbortError') return
          setState((s) => ({ status: 'error', markets: s.markets, readAt: s.readAt }))
        })
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      alive = false
      ctrl.abort()
      clearInterval(timer)
    }
  }, [])
  return state
}
