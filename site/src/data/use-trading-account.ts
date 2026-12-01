import { useEffect, useState } from 'react'
import { readTradingAccount, type TradingAccount } from '@/data/lighter-trading'

export type TradingAccountState =
  | { status: 'loading'; account: null; readAt: null }
  | { status: 'ready'; account: TradingAccount; readAt: Date }
  | { status: 'error'; account: TradingAccount | null; readAt: Date | null; error: string }

const REFRESH_MS = 30_000

/** One Lighter account, read every 30 s. A failed refresh keeps the last good read on screen with its read time. */
export function useTradingAccount(index: number): TradingAccountState {
  const [state, setState] = useState<TradingAccountState>({ status: 'loading', account: null, readAt: null })
  useEffect(() => {
    let alive = true
    const load = () =>
      readTradingAccount(index)
        .then((account) => alive && setState({ status: 'ready', account, readAt: new Date() }))
        .catch((e: Error) => alive && setState((s) => ({ status: 'error', account: s.account, readAt: s.readAt, error: e.message })))
    void load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [index])
  return state
}
