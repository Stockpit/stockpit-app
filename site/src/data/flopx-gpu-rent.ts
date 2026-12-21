// What one hour of an Nvidia H100 rents for, from Flopx's open price index (public, no key, updated every 5 minutes).
// Shown next to NVDA as background only: no rule, order or limit reads it.

export const FLOPX_URL = 'https://flopx.xyz'
/** `src` lets Flopx count the reads that come from Stockpit. */
const INDEX_URL = `${FLOPX_URL}/v1/index?src=stockpit`
const H100 = 'H100_SXM'
/** Six missed updates in a row: too old to show as today's price. */
const TOO_OLD_MS = 30 * 60_000

export type RawFlopxIndex = { updatedAt: string; gpus: { gpu: string; index: number | null }[] }
export type GpuRent = { usdPerHour: number; updatedAt: Date }

/** The H100 price, or null when Flopx has none or it is out of date. */
export function toH100Rent(raw: RawFlopxIndex, now: number): GpuRent | null {
  const price = raw.gpus.find((g) => g.gpu === H100)?.index
  const updatedAt = new Date(raw.updatedAt)
  const fresh = now - updatedAt.getTime() <= TOO_OLD_MS
  return price && price > 0 && fresh ? { usdPerHour: price, updatedAt } : null
}

export async function readH100Rent(signal?: AbortSignal): Promise<GpuRent | null> {
  const r = await fetch(INDEX_URL, { signal })
  if (!r.ok) throw new Error(`Flopx index: HTTP ${r.status}`)
  return toH100Rent((await r.json()) as RawFlopxIndex, Date.now())
}
