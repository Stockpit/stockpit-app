import { useEffect } from 'react'
import { useCountdown, type LogKind } from '@/components/agent-loop-log'
import { noteLabel, receiptJsonUrl, receiptUrl, type SharedNote } from '@/data/market-note'
import { clock } from '@/lib/us-time'
import { towardOpen, type Scan, type ScanRow } from '@/lib/market-scan'

// The agent's view of the market, as the user reads it: one plain sentence on what it is doing, the steps of its latest
// pass (read, rule check, decision) with their times, and the ledger of every stock perp against the rule's open level.
// Every number comes from a Lighter read; the components only lay it out.

export type CycleTone = 'done' | 'ai' | 'hold' | 'act' | 'warn'
export type CycleStep = { label: string; at?: Date; text: React.ReactNode; tone?: CycleTone }

const pct = (n: number) => `${n.toFixed(1)}%`
const sideText = (r: ScanRow) => (r.side === 'long' ? 'Longs' : r.side === 'short' ? 'Shorts' : '')

/**
 * The shared market note as a step of the pass, labelled by who wrote it, with the link to OffRouter's receipt when the
 * model wrote it. No step before the first note.
 */
export function noteSteps(note: SharedNote | null): CycleStep[] {
  if (!note) return []
  const why = note.paused
    ? ' AI note paused for today (daily limit), so code wrote this one.'
    : note.source === 'code'
      ? ' Written by code this time: the AI note could not be used.'
      : ''
  const receipt = note.source === 'ai' && note.receipt && (
    <>
      {' '}
      <a href={receiptUrl(note.receipt)} target="_blank" rel="noreferrer">
        Check its receipt
      </a>{' '}
      (
      <a href={receiptJsonUrl(note.receipt)} target="_blank" rel="noreferrer">
        as data
      </a>
      )
    </>
  )
  return [
    {
      label: noteLabel(note),
      at: new Date(note.madeAt),
      text: (
        <>
          {note.text}
          {why}
          {receipt}
        </>
      ),
      tone: 'ai',
    },
  ]
}

/** Puts each new market note into the pass log once. */
export function useNoteLog(note: SharedNote | null, add: (kind: LogKind, text: string, at?: Date) => void) {
  useEffect(() => {
    if (note) add('ai', `${noteLabel(note)} · ${note.text}`, new Date(note.madeAt))
  }, [note, add])
}

/** The one sentence a newcomer reads first: what the agent is doing now and why. */
export function AgentHeadline({ children }: { children: React.ReactNode }) {
  return (
    <p className="watch-headline" aria-live="polite">
      {children}
    </p>
  )
}

/** The latest pass of the agent, as numbered steps on a gold rail, with a countdown to the next pass. */
export function AgentCycle({ title, steps, nextReadAt }: { title: string; steps: CycleStep[]; nextReadAt: number | null }) {
  const left = useCountdown(nextReadAt)
  return (
    <div className="watch-cycle">
      <div className="watch-cycle-head">
        <span>{title}</span>
        <span className="num">{left === null ? 'paused' : left === 0 ? 'reading…' : `next pass in 0:${String(left).padStart(2, '0')}`}</span>
      </div>
      <ol className="watch-steps">
        {steps.map((s, i) => (
          <li key={s.label} className={`watch-step is-${s.tone ?? 'done'}`}>
            <span className="watch-step-label">
              <span className="num">{String(i + 1).padStart(2, '0')}</span> {s.label}
              {s.at && <time className="num"> · {clock(s.at)}</time>}
            </span>
            <span className="watch-step-text">{s.text}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function LedgerRow({ r, enterAprPct, skip }: { r: ScanRow; enterAprPct: number; skip?: string }) {
  const fill = towardOpen(r, enterAprPct)
  return (
    <tr className={skip ? 'is-skipped' : r.opens ? 'is-open' : undefined} title={skip ? `Skipped: ${skip}` : undefined}>
      <th scope="row">{r.symbol}</th>
      <td>{r.carryPct === null ? 'no data yet' : r.carryPct > 0 ? sideText(r) : `${sideText(r)} pay`}</td>
      <td className="num">{r.carryPct === null ? '' : pct(r.carryPct)}</td>
      <td className="watch-ledger-gap">
        {r.carryPct !== null && (
          <>
            <span className="watch-bar" aria-hidden>
              <span style={{ width: `${fill * 100}%` }} />
            </span>
            <span className="num">{skip ? 'skipped, Lighter limit' : r.opens ? 'reached' : `${pct(r.toOpenPct ?? 0)} to go`}</span>
          </>
        )}
      </td>
    </tr>
  )
}

/** Every stock perp ranked by what the rule's side collects, with a gold bar toward the open level. */
/** `skipped`: markets the rule passes over because of Lighter's limits there (leverage cap, smallest size), by id. */
export function MarketLedger({
  scan,
  enterAprPct,
  readAt,
  top = 8,
  skipped,
}: {
  scan: Scan
  enterAprPct: number
  readAt: Date | null
  top?: number
  skipped?: Map<number, string>
}) {
  const head = (
    <thead>
      <tr>
        <th scope="col">Market</th>
        <th scope="col">Side paid</th>
        <th scope="col" className="num">
          % a year
        </th>
        <th scope="col">To your {enterAprPct}%</th>
      </tr>
    </thead>
  )
  const first = scan.rows.slice(0, top)
  const rest = scan.rows.slice(top)
  return (
    <div className="watch-ledger">
      <div className="watch-ledger-scroll">
        <table>
          <caption className="sr-only">Stock perps ranked by funding for your rule</caption>
          {head}
          <tbody>
            {first.map((r) => (
              <LedgerRow key={r.id} r={r} enterAprPct={enterAprPct} skip={skipped?.get(r.id)} />
            ))}
          </tbody>
        </table>
      </div>
      {rest.length > 0 && (
        <details className="watch-ledger-more">
          <summary>All {scan.rows.length} markets</summary>
          <div className="watch-ledger-scroll">
            <table>
              {head}
              <tbody>
                {rest.map((r) => (
                  <LedgerRow key={r.id} r={r} enterAprPct={enterAprPct} skip={skipped?.get(r.id)} />
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <p className="setup-small">
        {readAt ? `Read from Lighter at ${clock(readAt)}.` : 'Reading Lighter…'}
        {scan.noData > 0 && ` ${scan.noData} market${scan.noData === 1 ? '' : 's'} had no funding rate in this read.`}
      </p>
    </div>
  )
}

/** Plain words for the terms on this panel, one tap away. */
export function ReadingGuide() {
  return (
    <details className="watch-guide">
      <summary>How to read this</summary>
      <dl>
        <div>
          <dt>Funding</dt>
          <dd>Every hour on Lighter, one side of a market pays the other. When longs pay, shorts collect, and the other way round.</dd>
        </div>
        <div>
          <dt>% a year</dt>
          <dd>That hourly payment kept up for a year, as a share of the position. It changes every hour, so it is a speed, not a promise.</dd>
        </div>
        <div>
          <dt>Side paid</dt>
          <dd>The side that collects on that market right now. Your rule opens on that side once its pay reaches your open level.</dd>
        </div>
        <div>
          <dt>To your level</dt>
          <dd>How many points of yearly pay are still missing before your rule would open. A full gold bar means reached.</dd>
        </div>
        <div>
          <dt>AI note</dt>
          <dd>
            Every 15 minutes an AI model, run by OffRouter in a sealed GPU enclave, writes what it sees from facts our code picked with their numbers. It only explains: your rule decides every trade. Each AI note links the receipt the enclave signed for it. When the AI note cannot be
            used, code writes a plain market note instead and says so.
          </dd>
        </div>
        <div>
          <dt>Pass</dt>
          <dd>One round of the agent: read Lighter, check your rule, decide. Nothing is sent unless the decision is a trade and you approve it.</dd>
        </div>
      </dl>
    </details>
  )
}
