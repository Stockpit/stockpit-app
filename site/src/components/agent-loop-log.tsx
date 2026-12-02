import { useCallback, useEffect, useRef, useState } from 'react'

// The agent at work, shown as what it really does: a loop (read Lighter, check the rule, propose, you approve, send) and
// a log of each pass with the numbers it read. Every line comes from a real read or a real reply; nothing is made up.
// The log lives in this page only and starts empty on reload.

export type LoopStage = 'read' | 'check' | 'propose' | 'approve' | 'send'
export type LogKind = 'read' | 'rule' | 'act' | 'hold' | 'warn' | 'ok'
export type LogLine = { id: number; at: Date; kind: LogKind; text: string }

const STAGES: [LoopStage, string][] = [
  ['read', 'Read Lighter'],
  ['check', 'Check rule'],
  ['propose', 'Propose'],
  ['approve', 'You approve'],
  ['send', 'Send'],
]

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
function useCountdown(nextAt: number | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (nextAt === null) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [nextAt])
  return nextAt === null ? null : Math.max(0, Math.ceil((nextAt - now) / 1000))
}

export function AgentLoop({ stage, upTo = 'send', nextReadAt, label }: { stage: LoopStage | null; upTo?: LoopStage; nextReadAt: number | null; label: string }) {
  const left = useCountdown(nextReadAt)
  const last = STAGES.findIndex(([s]) => s === upTo)
  return (
    <div className="agent-loop">
      <div className="agent-loop-head">
        <span className="agent-loop-label">{label}</span>
        <span className="agent-loop-next num">{left === null ? 'paused' : left === 0 ? 'reading…' : `next read in 0:${String(left).padStart(2, '0')}`}</span>
      </div>
      <ol className="agent-loop-stages">
        {STAGES.map(([s, name], i) => (
          <li key={s} className={`${s === stage ? 'is-on' : ''} ${i > last ? 'is-off' : ''}`} aria-current={s === stage ? 'step' : undefined}>
            <span className="num">0{i + 1}</span>
            {name}
          </li>
        ))}
      </ol>
    </div>
  )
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
