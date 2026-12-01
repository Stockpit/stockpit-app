import { useEffect, useState } from 'react'
import { readCandles, type Candle } from '@/data/lighter-markets'

export type CandlesState = { status: 'loading' | 'error'; candles: Candle[] } | { status: 'ready'; candles: Candle[] }

// Hourly candles barely move within a few minutes, so ask rarely.
const REFRESH_MS = 5 * 60_000

/** Last `hours` hourly candles for one Lighter market, refreshed every 5 minutes. */
export function useCandles(marketId: number, hours: number): CandlesState {
  const [state, setState] = useState<CandlesState>({ status: 'loading', candles: [] })
  useEffect(() => {
    let alive = true
    let ctrl = new AbortController()
    const load = () => {
      ctrl.abort()
      ctrl = new AbortController()
      readCandles(marketId, hours, ctrl.signal)
        .then((candles) => alive && setState({ status: 'ready', candles }))
        .catch((e: Error) => {
          if (alive && e.name !== 'AbortError') setState((s) => ({ status: 'error', candles: s.candles }))
        })
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      alive = false
      ctrl.abort()
      clearInterval(timer)
    }
  }, [marketId, hours])
  return state
}
