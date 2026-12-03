import type { CarryRule } from '@/lib/agent-rule'

// A rule from plain words, English or Indonesian, without a model: the text is cut into clauses and each clause is read
// by its keywords. What the words do not say keeps the current rule's value and is listed as assumed, so the user sees
// exactly what was understood before saving. The server may try a model first; this parser is the fallback and the
// check, so the same words always give the same rule here.

/** The example in the words box. The page is in English (owner, 3 Dec 2026); Indonesian words are still read. */
export const WORDS_EXAMPLE = 'short when funding is over 15% a year, at most $50, stop at a 5% loss'

export type MarketName = { id: number; symbol: string }

/** `marketNote`: set when the words name a market, since the markets come from the agent key, not the rule. */
export type RuleFromWords = { rule: CarryRule; heard: string[]; assumed: string[]; marketNote: string | null }

const STOP_WORDS = /\b(stop|stoploss|rugi|loss|cut)\b/
const CLOSE_WORDS = /\b(close|tutup|exit|keluar|jual\s+balik)\b/
const PERCENT = /(-?\d+(?:[.,]\d+)?)\s*%/
const DOLLARS = /\$\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(?:usdg|usd|dollars?|dolar)\b/
const LEVERAGE = /(\d+(?:[.,]\d+)?)\s*x\b|\b(?:leverage|lev)\s*(\d+(?:[.,]\d+)?)/

/** "15,5" is 15.5 (Indonesian decimal comma); "1,000" and "1.000" are a thousand. */
function number(raw: string): number {
  const s = raw.trim()
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ''))
  return Number(s.replace(',', '.'))
}

const clauses = (text: string) =>
  text
    .toLowerCase()
    // A comma or dot between two digits is part of a number ("15,5%", "$1,000"), not the end of a clause.
    .split(/[;\n]|,(?!\d)|(?<!\d),|\.(?!\d)|\s+(?:and|dan|lalu|then)\s+/)
    .map((c) => c.trim())
    .filter(Boolean)

function findMarket(text: string, markets: MarketName[]): MarketName | null {
  const words = new Set(text.toUpperCase().match(/[A-Z][A-Z0-9]{0,9}/g) ?? [])
  return markets.find((m) => words.has(m.symbol.toUpperCase())) ?? null
}

export function ruleFromWords(text: string, markets: MarketName[], current: CarryRule): RuleFromWords {
  const rule: CarryRule = { ...current }
  const heard: string[] = []
  const said = new Set<keyof CarryRule>()

  const market = findMarket(text, markets)
  const marketNote = market
    ? `The agent watches every market your key is locked to, so naming ${market.symbol} does not limit it. To trade only ${market.symbol}, lock only ${market.symbol} in the Markets step.`
    : null

  const lower = text.toLowerCase()
  const short = /\bshort\b/.test(lower)
  const long = /\blong\b/.test(lower)
  if (short !== long) {
    rule.only = short ? 'short' : 'long'
    said.add('only')
    heard.push(`${short ? 'Short' : 'Long'} only`)
  }

  for (const c of clauses(text)) {
    const p = PERCENT.exec(c)
    if (p) {
      const v = Math.abs(number(p[1]))
      if (STOP_WORDS.test(c) && !said.has('stopLossPct')) {
        rule.stopLossPct = v
        said.add('stopLossPct')
        heard.push(`Stop at a loss of ${v}%`)
      } else if (CLOSE_WORDS.test(c) && !said.has('exitAprPct')) {
        rule.exitAprPct = v
        said.add('exitAprPct')
        heard.push(`Close under ${v}% a year`)
      } else if (!STOP_WORDS.test(c) && !CLOSE_WORDS.test(c) && !said.has('enterAprPct')) {
        rule.enterAprPct = v
        said.add('enterAprPct')
        heard.push(`Open at ${v}% a year`)
      }
    }
    const d = DOLLARS.exec(c)
    if (d && !said.has('sizeUsd')) {
      rule.sizeUsd = number(d[1] ?? d[2])
      said.add('sizeUsd')
      heard.push(`Size $${rule.sizeUsd}`)
    }
    const l = LEVERAGE.exec(c)
    if (l && !said.has('leverage')) {
      rule.leverage = number(l[1] ?? l[2])
      said.add('leverage')
      heard.push(`Leverage ${rule.leverage}x`)
    }
  }

  const assumed: string[] = []
  if (!said.has('only')) assumed.push(current.only ? `${current.only} only` : 'Either side')
  if (!said.has('enterAprPct')) assumed.push(`Open at ${rule.enterAprPct}% a year`)
  if (!said.has('exitAprPct')) assumed.push(`Close under ${rule.exitAprPct}% a year`)
  if (!said.has('sizeUsd')) assumed.push(`Size $${rule.sizeUsd}`)
  if (!said.has('leverage')) assumed.push(`Leverage ${rule.leverage}x`)
  if (!said.has('stopLossPct')) assumed.push(`Stop at a loss of ${rule.stopLossPct}%`)
  return { rule, heard, assumed, marketNote }
}
