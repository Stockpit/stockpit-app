import { useState } from 'react'
import { ageText, type FeedRow } from '@/lib/agent-feed'
import { dayTime } from '@/lib/us-time'

/** The log: one line per thing that happened. A click opens its reason and shows its market on the chart. */
export function AgentFeedList({ rows, empty, onMarket }: { rows: FeedRow[]; empty: string; onMarket: (id: number) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const now = Date.now()
  if (rows.length === 0) return <p className="term-note is-alone">{empty}</p>
  return (
    <ol className="term-feed">
      {rows.map((r) => {
        const isOpen = open === r.key
        return (
          <li key={r.key}>
            <button
              type="button"
              className="term-feed-row"
              aria-expanded={isOpen}
              onClick={() => {
                setOpen(isOpen ? null : r.key)
                if (!isOpen && r.market !== undefined) onMarket(r.market)
              }}
            >
              <time dateTime={new Date(r.at).toISOString()}>{ageText(r.at, now)}</time>
              <span className={`is-${r.tone}`}>{r.kind}</span>
              <span>{r.text}</span>
              <span className={r.end && `is-${r.end.tone}`}>{r.end?.text}</span>
            </button>
            {isOpen && (
              <div className="term-feed-more">
                {r.more.map((line) => (
                  <p key={line}>{line}</p>
                ))}
                <p>{dayTime(r.at)}</p>
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}
