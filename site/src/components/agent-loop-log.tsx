import { useCallback, useEffect, useRef, useState } from 'react'

// The agent's pass log: one line for each read and decision, with the numbers it read. Every line comes from a real
// read or a real reply; nothing is made up. The log lives in this page only and starts empty on reload.

export type LogKind = 'read' | 'ai' | 'rule' | 'act' | 'hold' | 'warn' | 'ok'
export type LogLine = { id: number; at: Date; kind: LogKind; text: string }

const MAX_LINES = 80
const time = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/** Log lines for one page session, newest last. */
export function useAgentLog() {
  const [lines, setLines] = useState<LogLine[]>([])
  const next = useRef(0)
  const add = useCallback((kind: LogKind, text: string, at = new Date()) => {
    setLines((l) => [...l, { id: next.current++, at, kind, text }].slice(-MAX_LINES))
  }, [])
  return { lines, add }
}

/** Seconds until the next read, ticking once a second. */
export function useCountdown(nextAt: number | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (nextAt === null) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [nextAt])
  return nextAt === null ? null : Math.max(0, Math.ceil((nextAt - now) / 1000))
}

export function AgentLogView({ lines, empty }: { lines: LogLine[]; empty: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines])
  return (
    <div className="agent-log" ref={box} role="log" aria-live="polite" aria-label="Agent log">
      {lines.length === 0 ? (
        <p className="agent-log-line is-hold">{empty}</p>
      ) : (
        lines.map((l) => (
          <p key={l.id} className={`agent-log-line is-${l.kind}`}>
            <time className="agent-log-time">{time(l.at)}</time>
            <span>{l.text}</span>
          </p>
        ))
      )}
      <span className="agent-log-cursor" aria-hidden />
    </div>
  )
}
