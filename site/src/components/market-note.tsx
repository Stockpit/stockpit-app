import { noteLabel, receiptJsonUrl, receiptUrl, type SharedNote } from '@/data/market-note'
import { ageText } from '@/lib/trade-rows'
import { dayTime } from '@/lib/us-time'

function whoWrote(note: SharedNote): string {
  if (note.paused) return 'The AI note is paused for today (daily limit), so code wrote this one.'
  if (note.source === 'code') return 'Written by code this time: the AI note could not be used.'
  return 'Written by an AI model, run by OffRouter in a sealed GPU enclave, from numbers our code picked.'
}

/** The shared market note in full: what it says, who wrote it, and the receipt of an AI note. */
export function MarketNote({ note }: { note: SharedNote | null }) {
  if (!note) return <p className="term-note is-alone">No note yet. A new one is written every 15 minutes.</p>
  const age = ageText(note.madeAt, Date.now())
  return (
    <article className="term-ai-note">
      <h2>
        {noteLabel(note)} <time dateTime={new Date(note.madeAt).toISOString()}>{age === 'now' ? 'just now' : `${age} ago`}, {dayTime(note.madeAt)}</time>
      </h2>
      <p>{note.text}</p>
      <p>{whoWrote(note)} It only explains: your rule decides every trade.</p>
      {note.source === 'ai' && note.receipt && (
        <p>
          <a href={receiptUrl(note.receipt)} target="_blank" rel="noreferrer">
            Check its receipt
          </a>
          <a href={receiptJsonUrl(note.receipt)} target="_blank" rel="noreferrer">
            Receipt as data
          </a>
        </p>
      )}
    </article>
  )
}
