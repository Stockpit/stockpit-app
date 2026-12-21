import { useEffect, useState } from 'react'
import { readTokenBalance } from '@/data/token-balance'

/** Whole $STOCKPIT in a wallet, read once when the panel opens. Null while it reads, 'failed' when the chain gives none. */
export function useTokenBalance(wallet: string): number | 'failed' | null {
  const [held, setHeld] = useState<number | 'failed' | null>(null)
  useEffect(() => {
    let current = true
    readTokenBalance(wallet).then(
      (n) => current && setHeld(n),
      () => current && setHeld('failed'),
    )
    return () => {
      current = false
    }
  }, [wallet])
  return held
}
