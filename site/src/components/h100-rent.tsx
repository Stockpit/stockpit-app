import { useEffect, useState } from 'react'
import { FLOPX_URL, readH100Rent, type GpuRent } from '@/data/flopx-gpu-rent'
import { usd } from '@/lib/format-number'
import { hourMinute } from '@/lib/us-time'

/** Flopx writes a new price every 5 minutes. */
const REFRESH_MS = 5 * 60_000

/**
 * The H100's hourly rent, with the label Flopx asked for (an asking price, not a quote to trade on), its mark and link,
 * and when Flopx last updated it. A failed read shows no price.
 */
export function H100Rent() {
  const [rent, setRent] = useState<GpuRent | null>(null)
  useEffect(() => {
    const ctrl = new AbortController()
    const load = () =>
      readH100Rent(ctrl.signal)
        .catch(() => null)
        .then((read) => !ctrl.signal.aborted && setRent(read))
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      ctrl.abort()
      clearInterval(timer)
    }
  }, [])
  return (
    <dl className="term-rent">
      <dt>
        <a href={FLOPX_URL} target="_blank" rel="noopener noreferrer">
          <img src="/logos/flopx.svg" alt="" width={14} height={14} />
          FLOPX index, asking price
        </a>
      </dt>
      <dd>
        H100 {rent ? `${usd(rent.usdPerHour)} an hour` : 'no data yet'}
        {rent && <time dateTime={rent.updatedAt.toISOString()}>{hourMinute(rent.updatedAt)}</time>}
      </dd>
    </dl>
  )
}
