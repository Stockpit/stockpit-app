import { useCallback, useRef, useState } from 'react'
import { walletError } from '@/lib/browser-wallet'

/** One button's async job: busy while it runs, a progress line the job can update, and the error in plain words. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const running = useRef(false)

  const run = useCallback(async (job: (say: (line: string) => void) => Promise<void>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      await job(setNote)
    } catch (e) {
      setError(walletError(e))
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])

  return { busy, note, error, run, setNote }
}
