// The published proof of the agent trading on its own must match Lighter's own trade list (saved 9 Dec 2026) and the
// rows shown on /security, so neither can drift from what Lighter recorded.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AGENT_ORDERS } from '../src/data/key-lock-proof.ts'

type Fill = { trade_id: number; price: string; size: string }
type Sent = { what: string; lighter_code: number; lighter_tx_hash: string; filled_on_lighter?: Fill[] }
const proof = JSON.parse(readFileSync(new URL('../public/proof/agent-orders-56922-2026-12-03.json', import.meta.url), 'utf8')) as {
  steps: { sent_to_lighter: Sent[] }[]
}
const lighter = JSON.parse(readFileSync(new URL('./fixtures/lighter-trades-56922-2026-12-09.json', import.meta.url), 'utf8')) as {
  trades: { trade_id: number; tx_hash: string; price: string; size: string }[]
}

const orders = proof.steps.flatMap((s) => s.sent_to_lighter).filter((s) => s.filled_on_lighter)

test('every order in the agent proof is a fill in Lighter trade list, same tx hash, size and price', () => {
  assert.equal(orders.length, 6)
  for (const o of orders) {
    assert.equal(o.lighter_code, 200)
    assert.equal(o.filled_on_lighter!.length, 1)
    const f = o.filled_on_lighter![0]
    const t = lighter.trades.find((x) => x.trade_id === f.trade_id)
    assert.ok(t, `trade ${f.trade_id} is in Lighter's list`)
    assert.equal(t.tx_hash, o.lighter_tx_hash)
    assert.deepEqual([t.size, t.price], [f.size, f.price])
  }
})

test('the rows on /security show the same fill prices, in order', () => {
  assert.deepEqual(
    AGENT_ORDERS.map(([, result]) => result),
    orders.map((o) => 'Filled $' + o.filled_on_lighter![0].price),
  )
})
