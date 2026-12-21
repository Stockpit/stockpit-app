// $STOCKPIT, the one setting for launch day (Pons, Robinhood Chain). While TOKEN_ADDRESS is empty nothing shows a
// contract: no hero CA, no /token page (the path falls back to the home page) and no CA in the static HTML. Nothing
// says a token is coming either. vite.config.ts imports this file, so it stays free of `@/` imports.
import { ROBINHOOD_CHAIN } from '../lib/lighter-chain.ts'
import { AUTOPILOT_TOKENS, tokenAmount } from './holder-tiers.ts'

export const TOKEN_TICKER = 'STOCKPIT'
export const TOKEN_ADDRESS: string = '0x8D059B48950DC9F9B7A21648cd390eCd023b7DE7'

export const isAddress = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a)
export const TOKEN_LIVE = isAddress(TOKEN_ADDRESS)

// "0x8e04…681f": people match the last four characters against the explorer.
export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`

// URL shapes checked 10 Dec 2026 on the PONS token itself. No DexScreener: it does not index Pons pools.
export const tokenLinks = (a: string): [string, string][] => [
  ['Blockscout', `${ROBINHOOD_CHAIN.explorer}/token/${a}`],
  ['GeckoTerminal', `https://www.geckoterminal.com/robinhood/tokens/${a}`],
  ['Pons', `https://ponsfamily.com/launchpad/${a}`],
]

// The CA as plain HTML for readers that run no script (vite.config.ts puts it in index.html's noscript block).
export function tokenNoscriptHtml(a: string): string {
  if (!isAddress(a)) return ''
  const links = tokenLinks(a).map(([name, href]) => `<a href="${href}">${name}</a>`).join(', ')
  return `<h2>$${TOKEN_TICKER} token</h2>\n        <p>Contract address on Robinhood Chain: <code>${a}</code>. Check it on ${links}. Autopilot opens positions only for wallets holding ${tokenAmount(AUTOPILOT_TOKENS)} $${TOKEN_TICKER}; Ask first needs none. Details: <a href="/token">stockpit.pro/token</a>.</p>`
}
