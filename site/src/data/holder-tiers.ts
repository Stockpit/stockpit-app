// What holding $STOCKPIT adds (owner, 15 Dec 2026). One list for the agent server, /token, /roadmap and /api/v1/holders.
// Once posted, an amount may go down, never up. Stops, limits, Stop and withdrawing are never on this list. It is read by
// the site's functions too, so it stays free of `@/` imports.

/** Whole $STOCKPIT the wallet needs for Autopilot to open positions. */
export const AUTOPILOT_TOKENS = 1_000_000

/** Each step keeps what is below it. `planned` is not switched on yet. */
export const holderTiers: { tokens: number; short: string; live: string[]; planned: string[] }[] = [
  { tokens: AUTOPILOT_TOKENS, short: '1M', live: ['Autopilot', 'a vote on what we build'], planned: ['10 funding alerts'] },
  { tokens: 5_000_000, short: '5M', live: ['a daily summary in Telegram'], planned: ['one rule tested on all markets'] },
  { tokens: 15_000_000, short: '15M', live: [], planned: ['first seats on Telegram trading'] },
]

export const freeForEveryone = ['Ask first', 'the rule test', 'your stop loss, take profit and limits', 'the Stop button', 'withdrawing']

export const tokenAmount = (n: number) => n.toLocaleString('en-US')
