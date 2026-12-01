import { sendTx } from '@/data/lighter-account'
import type { AgentRuntime } from '@/lib/agent-run'
import { dayStartEquity } from '@/lib/agent-store'
import { loadSigner } from '@/lib/browser-signer-loader'

/** "Ask first" in the browser: the signer loads on first use, transactions go straight to Lighter, state is local. */
export const browserAgentRuntime = (wallet: string): AgentRuntime => ({
  ready: loadSigner,
  sendTx,
  dayStart: (equityNow) => dayStartEquity(wallet, equityNow),
})
