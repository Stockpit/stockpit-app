// The app's log: each order from Lighter's fills once, with the reason from its receipt, and refused orders kept in sight.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ageText, checkedRow, orderRows } from '@/lib/agent-feed'
import type { TradingAccount } from '@/data/lighter-trading'
import type { MarketSpec, PositionView } from '@/lib/agent-rule'
import type { FilledOrder } from '@/lib/filled-orders'

const T = 1_797_330_000_000
const name = (id: number) => (id === 30 ? 'CRCL' : 'NVDA')
const open: FilledOrder = { at: T, market: 30, action: 'open', side: 'short', size: 0.22, price: 45.568, pnl: null }
const close: FilledOrder = { at: T + 3_600_000, market: 30, action: 'close', side: 'short', size: 0.22, price: 43.06, pnl: 0.55 }
const sent = (what: string, code = 200) => ({ what, code })
const openReceipt = { at: T + 4000, action: 'Open short 0.22 CRCL, worst price $45.11', reason: 'Funding is 22.3% a year.', sent: [sent('Leverage 10x'), sent('Open short 0.22 CRCL, worst price $45.11')], after: 'short 0.22 CRCL' }

test('an order and its receipt are one line, newest first', () => {
  const rows = orderRows([open, close], [openReceipt], name)
  assert.deepEqual(rows.map((r) => [r.kind, r.text, r.end?.text]), [
    ['Closed', 'CRCL short at $43.06', '+$0.55'],
    ['Opened', 'CRCL short at $45.57', '$10.02'],
  ])
  assert.equal(rows[1].more[0], 'Funding is 22.3% a year.')
  assert.match(rows[1].more[1], /Open short 0\.22 CRCL, worst price \$45\.11: accepted/)
  assert.deepEqual(rows[0].more, ['Filled on Lighter. No receipt from Stockpit for it.'])
})

test('Stop closes several markets with one receipt, and every close shows its reason', () => {
  const nvda: FilledOrder = { ...close, market: 15, side: 'long', pnl: -0.2 }
  const stop = { at: close.at + 3000, action: 'Stop: cancel orders and close positions', reason: 'You pressed Stop.', sent: [sent('Close short 0.22 CRCL, worst price $43.50'), sent('Close long 0.05 NVDA, worst price $170.10')] }
  const rows = orderRows([close, nvda], [stop], name)
  assert.equal(rows.length, 2)
  assert.ok(rows.every((r) => r.more[0] === 'You pressed Stop.'))
})

test('a refused or unanswered order has no fill, so it keeps its own line', () => {
  const refused = { ...openReceipt, sent: [sent('Open short 0.22 CRCL, worst price $45.11', 20558)] }
  const [row] = orderRows([], [refused], name)
  assert.equal(row.kind, 'Refused')
  assert.match(row.more[1], /country Lighter does not serve/)
  assert.equal(orderRows([open], [refused], name).length, 2, 'a refused try never explains another fill')
  assert.equal(orderRows([], [{ ...openReceipt, sent: [sent('Open short 0.22 CRCL, worst price $45.11', 0)] }], name)[0].kind, 'No answer')
})

test('what the owner changed is a line of its own', () => {
  const [row] = orderRows([], [{ at: T, action: 'Switched to Autopilot', reason: 'Changed by you.', sent: [] }], name)
  assert.deepEqual([row.kind, row.text], ['You', 'Switched to Autopilot'])
})

test('each look at Lighter is a line: what is open and what it makes, or that nothing is', () => {
  const spec = (id: number, symbol: string) => ({ id, symbol }) as MarketSpec
  const specs = [spec(30, 'CRCL'), spec(15, 'NVDA')]
  const proposal = { kind: 'hold' as const, reason: 'Holding the short.' }
  const look = (positions: [number, Partial<PositionView>][]) =>
    checkedRow({ specs, proposal, readAt: new Date(T), account: { positions: new Map(positions) } as unknown as TradingAccount })
  const none = look([[30, { base: 0, unrealizedPnl: 0 }]])
  assert.deepEqual([none.kind, none.text, none.end, none.more], ['Checked', '2 markets, nothing open', undefined, ['Holding the short.']])
  const held = look([[30, { base: -0.22, unrealizedPnl: -0.1 }], [15, { base: 0.1, unrealizedPnl: 0.4 }]])
  assert.deepEqual([held.text, held.end, held.market], ['CRCL short, NVDA long', { text: '+$0.30', tone: 'up' }, 30])
})

test('ages stay short', () => {
  assert.deepEqual([0, 59_000, 60_000, 3_599_000, 3_600_000, 90_000_000].map((ms) => ageText(T, T + ms)), ['now', 'now', '1m', '59m', '1h', '1d'])
})
