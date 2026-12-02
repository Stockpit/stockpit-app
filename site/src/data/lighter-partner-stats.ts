import { LIGHTER_API } from '@/data/lighter-markets'

// What our integrator account earned, from Lighter's public GET /partnerStats (no login). Lighter leaves out fields
// that are zero, so a missing field reads as 0 only when Lighter answered code 200 at all.

export type PartnerStats = {
  feesUsd: number
  volumeUsd: number
  trades: number
  clients: number
  readAt: Date
}

type RawPartnerStats = {
  code?: number
  total_fees_earned?: string
  total_volume?: string
  total_trades?: number
  unique_clients?: number
}

export function toPartnerStats(raw: RawPartnerStats, readAt: Date): PartnerStats {
  if (raw.code !== 200) throw new Error(`Lighter answered partnerStats with code ${raw.code ?? 'none'}`)
  return {
    feesUsd: Number(raw.total_fees_earned ?? 0),
    volumeUsd: Number(raw.total_volume ?? 0),
    trades: raw.total_trades ?? 0,
    clients: raw.unique_clients ?? 0,
    readAt,
  }
}

export async function readPartnerStats(account: number, signal?: AbortSignal): Promise<PartnerStats> {
  const r = await fetch(`${LIGHTER_API}/partnerStats?account_index=${account}`, { signal })
  return toPartnerStats((await r.json()) as RawPartnerStats, new Date())
}
