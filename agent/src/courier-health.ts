// Once a day the Worker checks that the courier answers, and keeps its Supabase project awake.
// 12 Dec 2026: the free Supabase project behind the courier was paused after a week without traffic. Its address stopped
// resolving, Cloudflare answered 530, and "Run on its own" stopped at the next order with nobody told beforehand.
// The check sends a call the courier always refuses (tx type 0 is not a trading type), so nothing reaches Lighter and
// nothing is ever signed. It does carry the real courier key, so a wrong key, a wrong region or a dead host all show up.

import type { CourierEnv } from './courier'

/** 03:00 UTC, 10:00 in Jakarta: the check runs in the one cron minute that matches. */
export const HEALTH_HOUR_UTC = 3

export const isHealthSlot = (scheduledTime: number) => {
  const d = new Date(scheduledTime)
  return d.getUTCHours() === HEALTH_HOUR_UTC && d.getUTCMinutes() === 0
}

export type CourierHealth = { ok: boolean; why: string }

type HealthEnv = CourierEnv & { SUPABASE_ANON_KEY?: string }

const short = (s: string) => (s.length > 120 ? `${s.slice(0, 120)}...` : s)

/**
 * Touches the project's own REST address with its public anon key, so a project with no other traffic still has some.
 * Best effort: only a host that does not answer at all counts as a failure, an HTTP error from PostgREST does not.
 */
async function keepAwake(env: HealthEnv, doFetch: typeof fetch): Promise<string | null> {
  if (!env.SUPABASE_ANON_KEY) return null
  try {
    const base = new URL(env.COURIER_URL).origin
    await doFetch(`${base}/rest/v1/`, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${env.SUPABASE_ANON_KEY}` } })
    return null
  } catch (e) {
    return `Supabase did not answer (${short(e instanceof Error ? e.message : String(e))})`
  }
}

export async function checkCourier(env: HealthEnv, doFetch: typeof fetch = fetch): Promise<CourierHealth> {
  const awake = await keepAwake(env, doFetch)
  if (awake) return { ok: false, why: awake }
  let r: Response
  try {
    r = await doFetch(env.COURIER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-region': env.COURIER_REGION, 'x-courier-key': env.COURIER_SECRET },
      body: JSON.stringify({ tx_type: 0, tx_info: '{}' }),
    })
  } catch (e) {
    return { ok: false, why: `the courier did not answer (${short(e instanceof Error ? e.message : String(e))})` }
  }
  const body = (await r.json().catch(() => null)) as { error?: string } | null
  if (r.status === 403 && body?.error === 'tx_type_not_allowed') return { ok: true, why: '' }
  const what = body?.error ?? 'no JSON'
  return { ok: false, why: `the courier answered ${r.status} (${short(what)}), not its usual refusal` }
}

export const pushCourierDown = (why: string) =>
  `The check on Stockpit's order courier failed today: ${why}.\n` +
  'While it is down, "Run on its own" cannot send orders, and our server cannot close positions at your stop in either mode. This check runs once a day, and you hear again if it is still down.'
