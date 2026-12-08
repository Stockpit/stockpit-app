import type { StockMarket } from '@/data/lighter-markets'

// The shared market note (owner's decision, 3 Dec 2026, PLAN section 13): every 15 minutes, one note for every user.
// Code picks the facts, with their numbers and units already written; the model only turns them into a few sentences.
// The model never decides a trade. If it fails, is slow, goes over the daily cap, or writes a number that is not in the
// facts, the note is written by code from the same facts and labelled as such.
// Since 7 Dec 2026 (owner) the model runs on OffRouter, in a GPU enclave, and each AI note keeps its signed receipt id.

/** OffRouter's id for Gemma 4 31B, served in a Phala GPU enclave (GET https://offrouter.org/v1/models). */
export const NOTE_MODEL = 'gemma-4-31b'
export const NOTE_EVERY_MIN = 15
/** Dollars Stockpit may spend on notes per UTC day (owner agreed 7 Dec 2026). */
export const DAILY_USD_CAP = 0.05
/**
 * Booked before a call, and for a call that failed after it may have been charged: above the worst case (the prompt
 * plus 200 output tokens at $0.18 and $0.552 per million), so the cap can never be passed.
 */
export const USD_BOOKED = 0.001
export const NOTE_TIMEOUT_MS = 60_000
/** A market's funding must move at least this many points a year between notes to count as a change. */
export const CHANGE_POINTS = 2

/** Funding % a year by symbol, kept from the previous note to say what changed. */
export type Snapshot = Record<string, number>
export type PrevNote = { snapshot: Snapshot; readAt: number }

export type NoteSource = 'ai' | 'code'
export type MarketNote = {
  text: string
  source: NoteSource
  /** True when the daily cap stopped the model call, so the note was written by code. */
  paused: boolean
  facts: string[]
  snapshot: Snapshot
  readAt: number
  /** Dollars this note cost, to book against the daily cap. */
  usd: number
  /** OffRouter receipt id, only on a note the model wrote. */
  receipt: string | null
}

const one = (n: number) => n.toFixed(1)
const utc = (ms: number) => new Date(ms).toISOString().slice(11, 16)
/** Who collects at this rate, in words: positive funding means longs pay shorts. */
const collects = (apr: number, past = false) => (apr >= 0 ? `shorts ${past ? 'collected' : 'collect'} ${one(apr)}% a year` : `longs ${past ? 'collected' : 'collect'} ${one(-apr)}% a year`)

/** The facts for one note, most telling first: what changed since the last note, the best pay each way, the big moves. */
export function pickFacts(markets: StockMarket[], prev: PrevNote | null): { facts: string[]; snapshot: Snapshot } {
  const funded = markets.filter((m): m is StockMarket & { fundingAprPct: number } => m.fundingAprPct !== null)
  const snapshot: Snapshot = Object.fromEntries(funded.map((m) => [m.symbol, Number(one(m.fundingAprPct))]))

  const changes = prev
    ? funded
        .filter((m) => m.symbol in prev.snapshot && Math.abs(snapshot[m.symbol] - prev.snapshot[m.symbol]) >= CHANGE_POINTS)
        .sort((a, b) => Math.abs(snapshot[b.symbol] - prev.snapshot[b.symbol]) - Math.abs(snapshot[a.symbol] - prev.snapshot[a.symbol]))
        .slice(0, 3)
        .map((m) => `${m.symbol}: ${collects(prev.snapshot[m.symbol], true)} at ${utc(prev.readAt)} UTC, now ${collects(snapshot[m.symbol])}`)
    : []
  const shorts = funded
    .filter((m) => m.fundingAprPct > 0)
    .sort((a, b) => b.fundingAprPct - a.fundingAprPct)
    .slice(0, 3)
    .map((m) => `${m.symbol}: ${collects(m.fundingAprPct)}`)
  const longs = funded
    .filter((m) => m.fundingAprPct < 0)
    .sort((a, b) => a.fundingAprPct - b.fundingAprPct)
    .slice(0, 3)
    .map((m) => `${m.symbol}: ${collects(m.fundingAprPct)}`)
  const moves = [...markets]
    .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))
    .slice(0, 2)
    .filter((m) => m.changePct !== 0)
    .map((m) => `${m.symbol}: price ${m.changePct > 0 ? 'up' : 'down'} ${one(Math.abs(m.changePct))}% in 24 hours`)

  return { facts: [...changes, ...longs, ...shorts, ...moves], snapshot }
}

export function notePrompt(facts: string[], markets: number, readAt: number) {
  return [
    {
      role: 'system',
      content:
        'You write one short market note for a trading agent log. Use only the facts given, with their numbers and units exactly as written. ' +
        'If a fact says what changed, start with it. No advice, no predictions, no profit claims. Plain English, at most 3 short sentences, no em dashes.',
    },
    { role: 'user', content: `Stock perps on Lighter, read at ${utc(readAt)} UTC, out of ${markets} markets:\n${facts.map((f) => `- ${f}`).join('\n')}` },
  ]
}

/** The note written by code from the same facts: used whenever the model's note cannot be used. */
export const codeNote = (facts: string[]) => (facts.length ? `${facts.slice(0, 4).join('. ')}.` : 'Lighter gave no funding rates in this read.')

const numbersIn = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)

/**
 * The model's note, cleaned, or null when it cannot be shown: empty, too long, or holding a number that is in none of
 * the facts (a made-up figure). Em dashes become commas.
 */
export function checkedNote(text: string | null | undefined, facts: string[], markets: number): string | null {
  const t = (text ?? '').replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim()
  if (!t || t.length > 600) return null
  const allowed = new Set([...facts.flatMap(numbersIn), markets, 24])
  return numbersIn(t).every((n) => allowed.has(n)) ? t : null
}

/** One model call: its answer, the dollars it was charged (null when unknown) and its receipt id (null when none). */
export type AskModel = (messages: ReturnType<typeof notePrompt>) => Promise<{ text: string | null; usd: number | null; receipt: string | null }>

/** Rejects after ms, so a stuck model call (70 and 100 s seen on Workers AI on 3 Dec) cannot hold the note. */
async function within<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([p, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error(`no answer in ${ms / 1000} s`)), ms)))])
  } finally {
    clearTimeout(timer)
  }
}

/** One note from one market read. `usedToday` is the dollars already spent today; the caller books what this returns. */
export async function makeNote(
  markets: StockMarket[],
  readAt: number,
  prev: PrevNote | null,
  usedToday: number,
  ask: AskModel,
  timeoutMs = NOTE_TIMEOUT_MS,
): Promise<MarketNote> {
  const { facts, snapshot } = pickFacts(markets, prev)
  const byCode = (paused: boolean, usd: number): MarketNote => ({ facts, snapshot, readAt, text: codeNote(facts), source: 'code', paused, usd, receipt: null })
  if (!facts.length) return byCode(false, 0)
  if (usedToday + USD_BOOKED > DAILY_USD_CAP) return byCode(true, 0)
  try {
    const r = await within(ask(notePrompt(facts, markets.length, readAt)), timeoutMs)
    const usd = r.usd ?? USD_BOOKED
    const text = checkedNote(r.text, facts, markets.length)
    // The receipt covers the model's answer, so it goes only with a note the model wrote.
    return text ? { facts, snapshot, readAt, text, source: 'ai', paused: false, usd, receipt: r.receipt } : byCode(false, usd)
  } catch {
    // A timed-out call may still be billed, so the booked amount counts against the cap.
    return byCode(false, USD_BOOKED)
  }
}
