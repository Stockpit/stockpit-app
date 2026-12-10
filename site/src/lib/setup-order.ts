import type { StepState } from '@/components/setup-step'

// The order of the /app setup (owner, 10 Dec 2026). Steps 02 Markets and 03 Rule & limits only read Lighter's public
// data and keep the picks in this page, so they open without a wallet: anyone can write a rule and replay it on 30 days
// before connecting. Step 04 Key & start makes and locks the key, so it waits for a wallet with USDG and a rule that
// fits, and says which step to go back to. Each step has an id, so /app#rule opens step 03 directly.

export const SETUP_IDS = ['wallet', 'markets', 'rule', 'key'] as const
export type SetupId = (typeof SETUP_IDS)[number]

const stepState = (done: boolean, open: boolean): StepState => (done ? 'done' : open ? 'now' : 'later')

type Progress = {
  /** A wallet is connected on Robinhood Chain. */
  ready: boolean
  /** The Lighter account holds USDG. */
  funded: boolean
  keyLocked: boolean
  /** No market picked in step 02. */
  noMarkets: boolean
  /** Why the rule does not fit the picked markets, if it does not. */
  ruleProblem: string | null
}

export function setupStates(p: Progress): Record<SetupId, StepState> {
  return {
    wallet: stepState(p.ready && p.funded, true),
    markets: stepState(p.keyLocked, true),
    rule: stepState(p.keyLocked, true),
    key: stepState(p.keyLocked, p.funded && !p.noMarkets && !p.ruleProblem),
  }
}

export type Waiting = { text: string; goTo: SetupId; label: string }

/** What step 04 still needs, and the step that gives it; null once the key can be made. */
export function keyStepWaiting(p: Progress): Waiting | null {
  if (!p.ready) return { text: 'Connect your wallet and add USDG in step 01 first.', goTo: 'wallet', label: 'Go to step 01' }
  if (!p.funded) return { text: 'Add USDG in step 01 first: the first deposit opens your Lighter account.', goTo: 'wallet', label: 'Go to step 01' }
  if (p.noMarkets) return { text: 'Pick at least one market in step 02 first.', goTo: 'markets', label: 'Go to step 02' }
  if (p.ruleProblem) return { text: `Fix the rule in step 03 first: ${p.ruleProblem}`, goTo: 'rule', label: 'Go to step 03' }
  return null
}

/** The step a link like /app#rule opens, or null when the hash names none of them. */
export function stepFromHash(hash: string, ids: readonly string[]): number | null {
  const i = ids.indexOf(decodeURIComponent(hash.replace(/^#/, '')))
  return i === -1 ? null : i
}
