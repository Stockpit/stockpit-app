import { DEFAULT_RULE, type CarryRule, type Limits } from '@/lib/agent-rule'
import type { Receipt } from '@/lib/agent-run'

// What "Ask first" keeps in this browser, one set per wallet: limits (step 5), the rule, whether the agent is stopped,
// the day's starting equity for the daily loss limit, and receipts of what was sent to Lighter.

export const DEFAULT_LIMITS: Limits = { maxPositionUsd: 100, dailyLossPct: 5 }


const key = (what: string, wallet: string) => `stockpit.${what}.${wallet.toLowerCase()}`

function read<T>(what: string, wallet: string): T | null {
  try {
    const raw = localStorage.getItem(key(what, wallet))
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(what: string, wallet: string, value: unknown) {
  try {
    localStorage.setItem(key(what, wallet), JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export const loadLimits = (wallet: string): Limits => ({ ...DEFAULT_LIMITS, ...read<Partial<Limits>>('limits', wallet) })
export const saveLimits = (wallet: string, l: Limits) => write('limits', wallet, l)

export const loadRule = (wallet: string, market: number): CarryRule => {
  const saved = read<CarryRule>('rule', wallet)
  return saved && saved.market === market ? { ...DEFAULT_RULE, ...saved } : { ...DEFAULT_RULE, market }
}
export const saveRule = (wallet: string, r: CarryRule) => write('rule', wallet, r)

/** True after the agent key was handed to the "Run on its own" server; the browser then stops proposing. */
export const loadOnServer = (wallet: string) => read<boolean>('onServer', wallet) === true
export const saveOnServer = (wallet: string, on: boolean) => write('onServer', wallet, on)

export const loadStopped = (wallet: string) => read<boolean>('stopped', wallet) === true
export const saveStopped = (wallet: string, stopped: boolean) => write('stopped', wallet, stopped)

const MAX_RECEIPTS = 50
export const loadReceipts = (wallet: string) => read<Receipt[]>('receipts', wallet) ?? []
export function addReceipt(wallet: string, r: Receipt): Receipt[] {
  const next = [r, ...loadReceipts(wallet)].slice(0, MAX_RECEIPTS)
  write('receipts', wallet, next)
  return next
}

/**
 * Equity at the first read of the UTC day. The daily loss limit compares against it. If this browser was closed all
 * day, the first read today becomes the start, so the limit counts from when the page was opened.
 */
export function dayStartEquity(wallet: string, equityNow: number, now = new Date()): number {
  const day = now.toISOString().slice(0, 10)
  const saved = read<{ day: string; equity: number }>('dayStart', wallet)
  if (saved && saved.day === day) return saved.equity
  write('dayStart', wallet, { day, equity: equityNow })
  return equityNow
}
