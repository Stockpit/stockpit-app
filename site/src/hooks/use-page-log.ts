import { useCallback, useRef, useState } from 'react'
import type { FeedRow } from '@/lib/agent-feed'

const MAX_LINES = 40

/**
 * What only this page knows and no receipt says: a read that failed, an order you passed on. Newest first, gone on
 * reload. The same trouble again and again stays one line, with its latest time.
 */
export function usePageLog() {
  const [rows, setRows] = useState<FeedRow[]>([])
  const next = useRef(0)
  const add = useCallback((kind: string, tone: FeedRow['tone'], text: string, more: string[]) => {
    setRows((was) => {
      const row: FeedRow = { key: `p${next.current++}`, at: Date.now(), kind, tone, text, more }
      const rest = was[0]?.text === text ? was.slice(1) : was
      return [row, ...rest].slice(0, MAX_LINES)
    })
  }, [])
  return { rows, add }
}
