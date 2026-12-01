import { useEffect, useState } from 'react'
import { readFundingHistory, type FundingHour } from '@/data/lighter-fundings'

export type FundingHistoryState = { status: 'loading' | 'ready' | 'error'; hours: FundingHour[] }

// Funding is charged once an hour, so one read per market pick (and every 10 minutes) is plenty.
const REFRESH_MS = 10 * 60_000

export function useFundingHistory(market: number, hours: number): FundingHistoryState {
  const [state, setState] = useState<FundingHistoryState>({ status: 'loading', hours: [] })
  useEffect(() => {
    let alive = true
    let ctrl = new AbortController()
    setState({ status: 'loading', hours: [] })
    const load = () => {
      ctrl.abort()
      ctrl = new AbortController()
      readFundingHistory(market, hours, ctrl.signal)
        .then((h) => alive && setState({ status: 'ready', hours: h }))
        .catch((e: Error) => {
          if (alive && e.name !== 'AbortError') setState((s) => ({ status: 'error', hours: s.hours }))
        })
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      alive = false
      ctrl.abort()
      clearInterval(timer)
    }
  }, [market, hours])
  return state
}
