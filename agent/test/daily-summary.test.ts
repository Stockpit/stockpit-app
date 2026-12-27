// The daily Telegram summary (owner, 15 Dec 2026, wallets with 5,000,000 $STOCKPIT): when it is due, who gets it, that it is
// sent once, and its numbers on real fills of #56922 (site/test/fixtures, read from Lighter on 9 and 12 Dec 2026).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { toFills, type TradingAccount } from '../../site/src/data/lighter-trading.ts'
import type { MarketSpec } from '../../site/src/lib/agent-rule.ts'
import { needsMore, sendSummaries, summaryDue, summaryText } from '../src/daily-summary.ts'
import { getAgent, linkChat, muteChat, putAgent, setSummaryOff } from '../src/store.ts'
import { parseCommand } from '../src/telegram.ts'
import { memoryD1 } from './memory-d1.ts'

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../../site/test/fixtures/${name}`, import.meta.url), 'utf8'))
const at = (iso: string) => Date.parse(iso)

test('due from 4:15 to 4:45 PM in New York, in winter and in summer', () => {
  assert.equal(summaryDue(at('2026-12-28T21:14:59Z')), null)
  assert.equal(summaryDue(at('2026-12-28T21:15:00Z')), '2026-12-28')
  assert.equal(summaryDue(at('2026-12-28T21:44:00Z')), '2026-12-28')
  assert.equal(summaryDue(at('2026-12-28T21:45:00Z')), null)
  assert.equal(summaryDue(at('2027-07-01T20:15:00Z')), '2027-07-01')
  assert.equal(summaryDue(at('2027-07-01T21:15:00Z')), null)
})

const spec = (id: number, symbol: string, fundingAprPct: number | null) => ({ id, symbol, fundingAprPct, mark: 20 }) as unknown as MarketSpec
const account = { equity: 1.79, positions: new Map() } as unknown as TradingAccount
const row = { account: 56922, status: 'running', mode: 'server' } as const

test('the numbers: only the last 24 hours count, with entries from before them', () => {
  const fills = toFills(fixture('lighter-trades-56922-2026-12-03.json').trades, 56922, 0)
  const closeAt = Math.max(...fills.map((f) => f.at))
  // A day after the open but not after the close: the open drops out, its entry price must not.
  const openAt = Math.min(...fills.map((f) => f.at))
  const now = openAt + 24 * 60 * 60_000 + 1
  assert.ok(closeAt > now - 24 * 60 * 60_000)
  const t = summaryText({ row, account, specs: [spec(53, 'SMCI', 35), spec(24, 'CRCL', -70.1)], fills, fillsCut: false, funding: 0.000039 }, now)
  assert.match(t, /Orders filled: 1\n/)
  assert.match(t, /Closed positions: \+\$0\.08\n/)
  assert.match(t, /Funding received: \+\$0\.0000\n/)
  assert.match(t, /Lighter account #56922, running, Autopilot\./)
  assert.match(t, /Open now: no position/)
  assert.match(t, /Paying most in your markets: CRCL, longs collect 70\.1% a year\./)
  assert.match(t, /not advice/)
  assert.doesNotMatch(t, /—|undefined|NaN/)
})

test('a quiet day, and a list Lighter cut short', () => {
  const quiet = summaryText({ row: { ...row, status: 'stopped', mode: 'ask' }, account, specs: [spec(24, 'CRCL', null)], fills: [], fillsCut: false, funding: 0 }, at('2026-12-28T21:15:00Z'))
  assert.match(quiet, /^Daily summary, Dec 28, 4:15 PM EST\nLighter account #56922, stopped\.\n/)
  assert.match(quiet, /Orders filled: 0\nClosed positions: none\nFunding received: \$0\.00\n/)
  assert.doesNotMatch(quiet, /Paying most/)
  const cut = summaryText({ row, account, specs: [], fills: [], fillsCut: true, funding: null }, 0)
  assert.equal(cut.match(/no data yet/g)?.length, 3)
})

let held: Record<string, number>
let lighter: boolean
beforeEach(() => {
  held = {}
  lighter = true
})
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  if (init?.body) {
    const data = (JSON.parse(String(init.body)) as { params: [{ data: string }] }).params[0].data
    const n = held[`0x${data.slice(-40)}`]
    if (n === undefined) throw new TypeError('fetch failed')
    return new Response(JSON.stringify({ result: '0x' + (BigInt(n) * 10n ** 18n).toString(16).padStart(64, '0') }))
  }
  if (!lighter) return new Response('down', { status: 502 })
  const nvda = fixture('lighter-rh-nvda-trading-2026-12-01.json')
  if (url.includes('/account?')) return Response.json({ accounts: [nvda.account] })
  if (url.includes('/orderBookDetails')) return Response.json({ order_book_details: [nvda.details] })
  if (url.includes('/funding-rates')) return Response.json({ funding_rates: nvda.fundings })
  if (url.includes('/trades')) return Response.json({ trades: [] })
  if (url.includes('/positionFunding')) return Response.json({ position_fundings: [] })
  throw new Error(`unexpected read: ${url}`)
}) as typeof fetch

const wallet = (n: number) => `0x${String(n).repeat(40)}`
async function agents(n: number) {
  const db = memoryD1()
  for (let i = 1; i <= n; i++) {
    await putAgent(db, { account: i, wallet: wallet(i), slot: 5, pubkey: 'pk', seed_sealed: 's', markets: '[15]', valid_until: 1_900_000_000, rule: '{}', limits: '{}', status: 'running', mode: 'ask' }, 1)
    await linkChat(db, i, `chat${i}`)
  }
  const sent: string[] = []
  const run = (iso: string) => sendSummaries(db, at(iso), async (chat, text) => void sent.push(`${chat}: ${text.split('\n')[0]}`))
  return { db, sent, run }
}

test('5,000,000 gets it once a day; less, muted, off and unlinked get nothing', async () => {
  const { db, sent, run } = await agents(5)
  held = { [wallet(1)]: 5_000_000, [wallet(2)]: 4_999_999, [wallet(3)]: 9_000_000, [wallet(4)]: 9_000_000, [wallet(5)]: 9_000_000 }
  await muteChat(db, 'chat3', 1)
  await setSummaryOff(db, 4, true)
  await linkChat(db, 1, 'chat5') // chat5 now follows agent 1, so agent 5 has no chat
  await run('2026-12-28T21:14:00Z')
  assert.deepEqual(sent, [])
  await run('2026-12-28T21:15:00Z')
  await run('2026-12-28T21:16:00Z')
  assert.deepEqual(sent, ['chat5: Daily summary, Dec 28, 4:15 PM EST'])
  await run('2026-12-29T21:15:00Z')
  assert.equal(sent.length, 2)
})

test('two minutes at once send it once', async () => {
  const { sent, run } = await agents(1)
  held = { [wallet(1)]: 5_000_000 }
  await Promise.all([run('2026-12-28T21:15:00Z'), run('2026-12-28T21:15:00Z')])
  assert.equal(sent.length, 1)
})

test('Lighter or the chain down: tried again the next minute, and one agent never blocks the next', async () => {
  const { db, sent, run } = await agents(2)
  held = { [wallet(2)]: 5_000_000 }
  await run('2026-12-28T21:15:00Z')
  assert.deepEqual(sent, ['chat2: Daily summary, Dec 28, 4:15 PM EST'])
  assert.equal((await getAgent(db, 1))!.summary_day, null)
  held[wallet(1)] = 5_000_000
  lighter = false
  await run('2026-12-28T21:16:00Z')
  assert.equal(sent.length, 1)
  lighter = true
  await run('2026-12-28T21:17:00Z')
  assert.deepEqual(sent.slice(1), ['chat1: Daily summary, Dec 28, 4:17 PM EST'])
})

test('/summary, and what a smaller wallet reads', () => {
  assert.deepEqual(parseCommand('/summary'), { cmd: 'summary' })
  assert.deepEqual(parseCommand('/summary OFF'), { cmd: 'summary', set: 'off' })
  assert.deepEqual(parseCommand('/summary on'), { cmd: 'summary', set: 'on' })
  assert.match(needsMore(12), /5,000,000 \$STOCKPIT\. This agent's wallet holds 12\. \/status and \/receipts work without any\./)
})
