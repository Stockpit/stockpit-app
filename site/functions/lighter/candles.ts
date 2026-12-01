// Cloudflare Pages Function: GET /lighter/candles?market_id=15&resolution=1h&start_timestamp=…&end_timestamp=…&count_back=…
// Lighter answers the old /candlesticks with an empty 403 for every caller (checked 1 Dec 2026, also on main Lighter);
// /candles is the live endpoint. Visitors ask this same-origin relay and it answers everyone from one cached upstream
// read per minute. Each query parameter Lighter
// documents has its own check; anything else is dropped.
const UPSTREAM = 'https://api.rh.lighter.xyz/api/v1/candles'

const epochSeconds = (v: string) => /^\d{1,13}$/.test(v)
const QUERY_RULES: Record<string, (v: string) => boolean> = {
  market_id: (v) => /^\d{1,6}$/.test(v),
  resolution: (v) => /^\d{1,2}[mhd]$/.test(v),
  start_timestamp: epochSeconds,
  end_timestamp: epochSeconds,
  count_back: (v) => /^\d{1,3}$/.test(v) && Number(v) <= 500,
}

export const onRequestGet = async ({ request }: { request: Request }): Promise<Response> => {
  const url = new URL(request.url)
  const out = new URLSearchParams()
  for (const [name, ok] of Object.entries(QUERY_RULES)) {
    const v = url.searchParams.get(name)
    if (v === null || !ok(v)) return json(400, { error: `missing or bad ${name}` })
    out.set(name, v)
  }
  const r = await fetch(`${UPSTREAM}?${out}`, { cf: { cacheTtl: 60, cacheEverything: true } } as RequestInit)
  return new Response(r.body, {
    status: r.status,
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' },
  })
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
