// The daily courier check (12 Dec 2026: the Supabase project behind the courier was paused after a week without traffic,
// its address stopped resolving and Cloudflare answered 530). Replays each way the courier can fail, with a fake fetch.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkCourier, HEALTH_HOUR_UTC, isHealthSlot, pushCourierDown } from '../src/courier-health.ts'

const ENV = {
  COURIER_URL: 'https://abc123.supabase.co/functions/v1/courier',
  COURIER_REGION: 'ap-northeast-1',
  COURIER_SECRET: 'x'.repeat(40),
}

type Call = { url: string; init?: RequestInit }

/** A fetch that answers each URL with what the test says and remembers every call. */
function fakeFetch(answer: (url: string, init?: RequestInit) => Response | Error) {
  const calls: Call[] = []
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    const a = answer(url, init)
    if (a instanceof Error) throw a
    return a
  }) as unknown as typeof fetch
  return { f, calls }
}

const refusal = () => Response.json({ error: 'tx_type_not_allowed', tx_type: 0 }, { status: 403 })

test('a courier that gives its usual refusal is fine, and nothing but that call is sent', async () => {
  const { f, calls } = fakeFetch(() => refusal())
  assert.deepEqual(await checkCourier(ENV, f), { ok: true, why: '' })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, ENV.COURIER_URL)
  const body = JSON.parse(String(calls[0].init?.body))
  assert.equal(body.tx_type, 0) // not a trading type: the courier refuses it before it reaches Lighter
  const headers = calls[0].init?.headers as Record<string, string>
  assert.equal(headers['x-courier-key'], ENV.COURIER_SECRET)
  assert.equal(headers['x-region'], 'ap-northeast-1')
})

test('a dead host (the paused project) fails with the reason', async () => {
  const { f } = fakeFetch(() => new Error('Could not resolve host'))
  const r = await checkCourier(ENV, f)
  assert.equal(r.ok, false)
  assert.match(r.why, /did not answer.*Could not resolve host/)
})

test('Cloudflare 530 with no JSON fails', async () => {
  const { f } = fakeFetch(() => new Response('error code: 1016', { status: 530 }))
  const r = await checkCourier(ENV, f)
  assert.equal(r.ok, false)
  assert.match(r.why, /530.*no JSON/)
})

test('a wrong courier key, a wrong region and a server error all fail', async () => {
  for (const [status, error] of [[401, 'unauthorized'], [421, 'wrong_region'], [500, 'boom']] as const) {
    const { f } = fakeFetch(() => Response.json({ error }, { status }))
    const r = await checkCourier(ENV, f)
    assert.equal(r.ok, false, `${status}`)
    assert.match(r.why, new RegExp(`${status}.*${error}`))
  }
})

test('a 403 for any other reason is not the usual refusal', async () => {
  const { f } = fakeFetch(() => Response.json({ error: 'something_else' }, { status: 403 }))
  assert.equal((await checkCourier(ENV, f)).ok, false)
})

test('with the anon key, the project own REST address is touched first, on the same host only', async () => {
  const { f, calls } = fakeFetch((url) => (url.includes('/rest/v1/') ? new Response('{}', { status: 401 }) : refusal()))
  const r = await checkCourier({ ...ENV, SUPABASE_ANON_KEY: 'anon-public-key' }, f)
  assert.equal(r.ok, true) // an HTTP error from PostgREST still means the project is awake
  assert.equal(calls.length, 2)
  assert.equal(calls[0].url, 'https://abc123.supabase.co/rest/v1/')
  assert.equal((calls[0].init?.headers as Record<string, string>).apikey, 'anon-public-key')
  assert.equal(calls[1].url, ENV.COURIER_URL)
})

test('without the anon key, only the courier is called', async () => {
  const { f, calls } = fakeFetch(() => refusal())
  await checkCourier(ENV, f)
  assert.equal(calls.length, 1)
})

test('with the anon key, a host that does not answer fails at the first call', async () => {
  const { f, calls } = fakeFetch(() => new Error('NXDOMAIN'))
  const r = await checkCourier({ ...ENV, SUPABASE_ANON_KEY: 'k' }, f)
  assert.equal(r.ok, false)
  assert.match(r.why, /Supabase did not answer/)
  assert.equal(calls.length, 1)
})

test('the check runs in one cron minute a day', () => {
  const day = Date.UTC(2026, 11, 12)
  let hits = 0
  for (let m = 0; m < 24 * 60; m++) if (isHealthSlot(day + m * 60_000)) hits++
  assert.equal(hits, 1)
  assert.equal(isHealthSlot(day + HEALTH_HOUR_UTC * 3_600_000), true)
})

test('the message says why and what it means, without a dash or a promise', () => {
  const m = pushCourierDown('the courier did not answer (Could not resolve host)')
  assert.match(m, /Could not resolve host/)
  assert.match(m, /cannot send orders, and our server cannot close positions at your stop in either mode/)
  assert.doesNotMatch(m, /—|–/)
})
