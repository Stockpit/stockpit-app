import { useEffect, useState } from 'react'
import { readAccount, type AccountRead } from '@/data/lighter-markets'

export type AccountState = { status: 'loading' | 'error'; account: null } | { status: 'ready'; account: AccountRead }

export function useLighterAccount(index: number): AccountState {
  const [state, setState] = useState<AccountState>({ status: 'loading', account: null })
  useEffect(() => {
    const ctrl = new AbortController()
    readAccount(index, ctrl.signal)
      .then((account) => setState({ status: 'ready', account }))
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setState({ status: 'error', account: null })
      })
    return () => ctrl.abort()
  }, [index])
  return state
}
