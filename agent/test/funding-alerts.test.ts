// Run: npm test. Funding alerts on @stockpitai_bot: parsing, crossings, one message per crossing, and the D1 rows.
// Market numbers come from the real Lighter read of 3 Dec 2026 (site/test/fixtures/lighter-rh-board-2026-12-03.json).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toStockMarkets, type StockMarket } from '../../site/src/data/lighter-markets.ts'
import { checkAlerts, crossed, listText, parseAlert, type FundingAlert } from '../src/funding-alerts.ts'
import { allAlerts, chatAlerts, putAlert, removeAlert, saveSteps } from '../src/funding-alerts-store.ts'
import { parseCommand } from '../src/telegram.ts'
import { memoryD1 } from './memory-d1.ts'

const board = JSON.parse(readFileSync(new URL('../../site/test/fixtures/lighter-rh-board-2026-12-03.json', import.meta.url), 'utf8'))
const READ = new Date(Date.UTC(2026, 11, 3, 12, 0))
const NOW = 1_796_100_000_000

/** One market from the real read, with only its funding changed where a case needs it. */
function market(fundingAprPct: number | null): StockMarket[] {
  const m = toStockMarkets(board.order_book_details, board.funding_rates).find((x) => x.symbol === 'NVDA')
  assert.ok(m, 'NVDA is in the real read')
  return [{ ...m, fundingAprPct }]
}

test('the bot reads /alert with a symbol and a level, and /unalert with a symbol', () => {
  assert.deepEqual(parseCommand('/alert nvda 20'), { cmd: 'alert', args: ['nvda', '20'] })
  assert.deepEqual(parseCommand('/alerts'), { cmd: 'alerts' })
  assert.deepEqual(parseCommand('/unalert tsla'), { cmd: 'unalert', symbol: 'TSLA' })
  assert.deepEqual(parseAlert(['nvda', '20%']), { symbol: 'NVDA', apr: 20 })
  assert.deepEqual(parseAlert(['TSLA', '-15,5']), { symbol: 'TSLA', apr: -15.5 })
  for (const bad of [[], ['NVDA'], ['NVDA', '0'], ['NVDA', 'abc'], ['NVDA', '9000'], ['$$', '20']]) assert.equal(parseAlert(bad), null, bad.join(' '))
})

test('a positive level fires at or above it, a negative one at or below it', () => {
  assert.equal(crossed(20, 20), true)
  assert.equal(crossed(20, 19.9), false)
  assert.equal(crossed(-20, -25), true)
  assert.equal(crossed(-20, 10), false)
})

test('one message per crossing: fire, stay quiet, re-arm, fire again', () => {
  const a: FundingAlert = { chatId: '1', symbol: 'NVDA', apr: 20, armed: true }
  const first = checkAlerts([a], market(25), READ)
  assert.equal(first.length, 1)
  assert.equal(first[0].armed, false)
  assert.match(first[0].fire ?? '', /^NVDA funding is \+25\.0% a year now, longs pay shorts \(Lighter, 2026-12-03 12:00 UTC\)\./)
  assert.match(first[0].fire ?? '', /A reading, not advice\./)
  // Still above while disarmed: nothing to write, nothing to send.
  assert.deepEqual(checkAlerts([{ ...a, armed: false }], market(30), READ), [])
  // Back under: re-armed quietly.
  assert.deepEqual(checkAlerts([{ ...a, armed: false }], market(10), READ), [{ alert: { ...a, armed: false }, armed: true, fire: null }])
  // No funding from Lighter or an unknown symbol: no change.
  assert.deepEqual(checkAlerts([a], market(null), READ), [])
  assert.deepEqual(checkAlerts([{ ...a, symbol: 'ZZZ' }], market(25), READ), [])
})

test('rows: at most 3 per chat, a symbol is replaced not added, and only changed flags are written', async () => {
  const db = memoryD1()
  assert.equal(await putAlert(db, 'A', 'NVDA', 20, NOW), true)
  assert.equal(await putAlert(db, 'A', 'TSLA', -20, NOW + 1), true)
  assert.equal(await putAlert(db, 'A', 'AAPL', 15, NOW + 2), true)
  assert.equal(await putAlert(db, 'A', 'MSFT', 15, NOW + 3), false, 'a fourth symbol is refused')
  assert.equal(await putAlert(db, 'A', 'NVDA', 30, NOW + 4), true, 'changing an existing one is fine')
  assert.equal(await putAlert(db, 'B', 'NVDA', 20, NOW), true, 'another chat has its own 3')
  assert.deepEqual(
    (await chatAlerts(db, 'A')).map((a) => [a.symbol, a.apr]),
    [['NVDA', 30], ['TSLA', -20], ['AAPL', 15]],
  )

  const steps = checkAlerts(await allAlerts(db), market(35), READ)
  assert.deepEqual(steps.map((s) => [s.alert.chatId, s.fire !== null]), [['A', true], ['B', true]])
  await saveSteps(db, steps)
  assert.deepEqual((await allAlerts(db)).filter((a) => a.symbol === 'NVDA').map((a) => a.armed), [false, false])

  await removeAlert(db, 'A', 'NVDA')
  assert.match(listText(await chatAlerts(db, 'A')), /^Your funding alerts:\nTSLA: at or below -20\.0% a year\nAAPL: at or above \+15\.0% a year$/)
  assert.match(listText([]), /^No funding alerts\./)
})
