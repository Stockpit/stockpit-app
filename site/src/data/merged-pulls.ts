// Every pull request merged into the public repo, counted by GitHub itself. The visitor's browser asks (no key): a shared
// server address would run into GitHub's limit for callers without one.

const WEEK_MS = 7 * 86_400_000
// One page holds the 100 pull requests touched last, so it has the newest merge and the whole week's.
const SEARCH = 'https://api.github.com/search/issues?q=repo:Stockpit/stockpit-app+is:pr+is:merged&sort=updated&order=desc&per_page=100'

export type MergedPulls = { total: number; week: number; lastAt: Date; readAt: Date }
type RawSearch = { total_count?: number; items?: { pull_request?: { merged_at?: string | null } }[] }

export function toMergedPulls(raw: RawSearch, readAt: Date): MergedPulls {
  const times = (raw.items ?? []).flatMap((i) => (i.pull_request?.merged_at ? [Date.parse(i.pull_request.merged_at)] : []))
  if (!raw.total_count || times.length === 0) throw new Error('GitHub sent no merged pull requests')
  return {
    total: raw.total_count,
    week: times.filter((t) => t > readAt.getTime() - WEEK_MS).length,
    lastAt: new Date(Math.max(...times)),
    readAt,
  }
}

export async function readMergedPulls(signal?: AbortSignal): Promise<MergedPulls> {
  const r = await fetch(SEARCH, { signal })
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`)
  return toMergedPulls((await r.json()) as RawSearch, new Date())
}
