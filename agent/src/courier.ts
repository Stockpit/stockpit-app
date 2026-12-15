import type { LighterReply } from '@/data/lighter-account'

// Sends a signed transaction through the Supabase courier in Tokyo (courier/index.ts). The courier only forwards
// trading types to Lighter's sendTx; it holds no key and cannot change a signed transaction.

export type CourierEnv = { COURIER_URL: string; COURIER_REGION: string; COURIER_SECRET: string }

export function courierSend(env: CourierEnv) {
  return async (txType: number, txInfo: string): Promise<LighterReply> => {
    const r = await fetch(env.COURIER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-region': env.COURIER_REGION, 'x-courier-key': env.COURIER_SECRET },
      body: JSON.stringify({ tx_type: txType, tx_info: txInfo }),
    })
    const body = (await r.json().catch(() => null)) as (LighterReply & { error?: string }) | null
    // The courier's own refusals carry {error}; Lighter's replies carry {code}. A 5xx without a reply from Lighter (the
    // courier could not reach it, or Supabase timed out) may still have arrived there, so it counts as no answer.
    if (typeof body?.code !== 'number' && r.status >= 500) throw new Error(`courier ${r.status}: ${body?.error ?? 'no JSON'}`)
    if (!body || typeof body.code !== 'number') return { code: r.status, message: `courier: ${body?.error ?? 'no JSON'}` }
    return body
  }
}
