// On a phone the chart merges hourly candles so each one stays readable, over the same span of time.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hoursPerCandle, mergeCandles, withLivePrice } from '@/lib/merge-candles'

const H = 3_600_000
const hour = (i: number, o: number, h: number, l: number, c: number) => ({ t: i * H, o, h, l, c, v: 100 })

test('a wide chart keeps hourly candles, a phone merges them', () => {
  assert.equal(hoursPerCandle(72, 900), 1)
  // 7 days on the 1087px a 1280px laptop gives /markets: still hourly.
  assert.equal(hoursPerCandle(168, 1087), 1)
  // 72 hours on the 263px a phone gave the chart (4 Dec 2026): 2h candles, about 7px each.
  assert.equal(hoursPerCandle(72, 263), 2)
  // 7 days on the same phone: 4h candles.
  assert.equal(hoursPerCandle(168, 263), 4)
  assert.equal(hoursPerCandle(72, 0), 1, 'not measured yet: draw hourly')
})

test('merged candles keep open, high, low and close of their hours', () => {
  const hours = [hour(0, 10, 11, 9, 10.5), hour(1, 10.5, 12, 10, 11), hour(2, 11, 11, 11, 11), hour(3, 11, 11.5, 8, 9)]
  assert.deepEqual(mergeCandles(hours, 2), [
    { t: 0, o: 10, h: 12, l: 9, c: 11, v: 200 },
    { t: 2 * H, o: 11, h: 11.5, l: 8, c: 9, v: 200 },
  ])
  assert.equal(mergeCandles(hours, 1), hours)
})

test('groups count back from the newest hour, so the last candle is always current', () => {
  const hours = [0, 1, 2, 3, 4].map((i) => hour(i, i, i + 1, i - 1, i + 0.5))
  const merged = mergeCandles(hours, 2)
  assert.equal(merged.length, 3)
  assert.deepEqual(merged[0], hours[0], 'the oldest group holds the one hour left over')
  assert.equal(merged[2].c, hours[4].c)
  assert.equal(merged[2].t, hours[3].t)
})

test('the price read now moves the last candle, or starts the hour that has none yet', () => {
  const candles = [hour(0, 10, 11, 9, 10.5), hour(1, 10.5, 11, 10, 10.8)]
  assert.deepEqual(withLivePrice(candles, 12, H + 60_000).at(-1), { t: H, o: 10.5, h: 12, l: 10, c: 12, v: 100 })
  assert.deepEqual(withLivePrice(candles, 9.5, H + 60_000).at(-1), { t: H, o: 10.5, h: 11, l: 9.5, c: 9.5, v: 100 })
  const next = withLivePrice(candles, 12, 2 * H + 60_000)
  assert.equal(next.length, 3)
  assert.deepEqual(next.at(-1), { t: 2 * H, o: 12, h: 12, l: 12, c: 12, v: 0 })
  assert.equal(withLivePrice(candles, 0, H), candles, 'no price read: the candles stay as they are')
  assert.deepEqual(withLivePrice([], 12, H), [])
})
