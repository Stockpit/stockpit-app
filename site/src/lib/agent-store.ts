import { DEFAULT_RULE, type CarryRule, type Limits, type NotNow } from '@/lib/agent-rule'
import type { Receipt } from '@/lib/agent-run'

// What "Ask first" keeps in this browser, one set per wallet: limits (the Rule & limits step), the rule, whether the agent is stopped,
// the day's starting equity for the daily loss limit, and receipts of what was sent to Lighter.

/** The limits in plain words (wording from PR #13, 3 Dec 2026). */
export const limitsText = (l: Limits) =>
  `Positions up to $${l.maxPositionUsd.toLocaleString('en-US')}. No new trades after a ${l.dailyLossPct}% loss in a day.`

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

/** The saved rule. A rule saved before 3 Dec 2026 also holds a single `market`; markets now come from the key, so it is dropped. */
export const loadRule = (wallet: string): CarryRule => {
  const { market: _old, ...saved } = read<CarryRule & { market?: number }>('rule', wallet) ?? {}
  return { ...DEFAULT_RULE, ...saved }
}
export const saveRule = (wallet: string, r: CarryRule) => write('rule', wallet, r)

/** The markets last picked in setup, kept so a reload before the key is locked does not lose them. */
export const loadPicked = (wallet: string) => read<number[]>('picked', wallet)
export const savePicked = (wallet: string, ids: number[]) => write('picked', wallet, ids)

/** Proposals the user answered "Not now"; old entries are dropped when read against fresh numbers (activeNotNow). */
export const loadNotNow = (wallet: string): NotNow[] => read<NotNow[]>('notNow', wallet) ?? []
export const saveNotNow = (wallet: string, list: NotNow[]) => write('notNow', wallet, list)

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
