import { useEffect, useState } from 'react'

// The shared market note written every 15 minutes by the agent Worker (agent/src/market-note.ts): by the AI model from
// facts code picked, or by code itself when the model's note could not be used. Read from our own origin.

export type SharedNote = {
  text: string
  /** 'ai': written by the model. 'code': written by code from the same facts. */
  source: 'ai' | 'code'
  /** True when the daily AI budget was used up, so code wrote it. */
  paused: boolean
  facts: string[]
  readAt: number
  madeAt: number
  /** OffRouter receipt id of an AI note; missing on a code note and on notes from before 7 Dec 2026. */
  receipt?: string | null
}

/** OffRouter's proof page, opened on one receipt: the reader's own browser checks the enclave signed it. */
export const receiptUrl = (id: string) => `https://offrouter.org/proof?receipt=${encodeURIComponent(id)}`
/** The same receipt as JSON from OffRouter: model, time, step hashes, the enclave check and its ed25519 signature. */
export const receiptJsonUrl = (id: string) => `https://offrouter.org/v1/private/receipts/${encodeURIComponent(id)}`

export const NOTE_PATH = '/api/agent/market-note'
const REFRESH_MS = 60_000

export async function readMarketNote(signal?: AbortSignal): Promise<SharedNote | null> {
  const r = await fetch(NOTE_PATH, { signal })
  if (!r.ok) throw new Error(`market note: HTTP ${r.status}`)
  return ((await r.json()) as { note: SharedNote | null }).note
}

/** The latest note, re-read every minute. Null until there is one, or while the note cannot be read. */
export function useMarketNote(): SharedNote | null {
  const [note, setNote] = useState<SharedNote | null>(null)
  useEffect(() => {
    let alive = true
    const ctrl = new AbortController()
    const load = () =>
      readMarketNote(ctrl.signal)
        .then((n) => alive && setNote((old) => (n && old?.madeAt === n.madeAt ? old : n)))
        .catch(() => {})
    void load()
    const t = window.setInterval(load, REFRESH_MS)
    return () => {
      alive = false
      ctrl.abort()
      window.clearInterval(t)
    }
  }, [])
  return note
}

/** The label a note is shown under: only a note the model wrote is called an AI note. */
export const noteLabel = (n: SharedNote) => (n.source === 'ai' ? 'AI note' : 'Market note')
