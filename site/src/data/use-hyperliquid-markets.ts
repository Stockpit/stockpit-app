import { useEffect, useState } from 'react'
import { readHyperliquidMarkets, type HyperliquidMarket } from '@/data/hyperliquid-funding'

const REFRESH_MS = 30_000

/**
 * Hyperliquid's stock perps by coin, read every 30 s, as often as the Lighter board. Empty until the first answer; a
 * failed refresh keeps the last good read.
 */
export function useHyperliquidMarkets(): Map<string, HyperliquidMarket> {
  const [markets, setMarkets] = useState<Map<string, HyperliquidMarket>>(() => new Map())
  useEffect(() => {
    let ctrl = new AbortController()
    const load = () => {
      ctrl.abort()
      ctrl = new AbortController()
      const { signal } = ctrl
      readHyperliquidMarkets(signal)
        .then((read) => !signal.aborted && setMarkets(read))
        .catch(() => {})
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      ctrl.abort()
      clearInterval(timer)
    }
  }, [])
  return markets
}
