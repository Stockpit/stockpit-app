import type { LighterAccount } from '@/data/lighter-account'
import type { ServerState } from '@/data/agent-server'
import type { StockMarket } from '@/data/lighter-markets'
import { useAgentSignIn } from '@/hooks/use-agent-sign-in'
import type { SavedAgentKey } from '@/lib/agent-key-store'
import type { CarryRule, Limits } from '@/lib/agent-rule'
import { AgentLive } from '@/sections/agent-live'
import { AgentPreview } from '@/sections/agent-preview'
import { AgentSignedOut } from '@/sections/agent-signed-out'
import type { Setup } from '@/sections/setup-panel'

export type ConsoleProps = {
  address?: string
  /** The locked key for this account, once this browser has one. */
  agentKey: SavedAgentKey | null
  /** No key for this account in this browser yet, so it may have to sign in to an agent made elsewhere. */
  mayHaveAgent: boolean
  markets: StockMarket[]
  /** When the market board's latest read came back from Lighter. */
  marketsReadAt: Date | null
  /** The markets picked in setup, which the key will be locked to. */
  picked: number[]
  account: LighterAccount | null | undefined
  /** Why the account could not be read, while Lighter does not answer. */
  accountError: string | null
  /** The wallet is connected and on Robinhood Chain, so it can sign a deposit. */
  ready: boolean
  /** Opens the page's Add USDG panel. */
  onAddFunds: () => void
  /** The user's rule (saved per wallet, the default until they change it); the page owns it so setup and agent share one. */
  rule: CarryRule
  onSaveRule: (r: CarryRule) => void
  /** Saves the limits; the page owns them like the rule. */
  onSaveLimits: (l: Limits) => void
  setup: Setup
  /** What sign-in already read from our server, so the console needs no second ask. */
  initialServer: ServerState | null
  /** Signed in: this browser now holds the account's agent key. */
  onSignedIn: (key: SavedAgentKey, state: ServerState) => void
  /** The key was removed (here or in another browser) and is gone from this browser too. */
  onKeyGone: () => void
}

// /app is one terminal with three faces: the agent this browser holds the key for, the agent of an account that still has
// to sign in here, or, with no agent yet, the same screen running the user's rule as a preview beside the setup steps.
export function AgentConsole(props: ConsoleProps) {
  // Keyed by wallet: another wallet is another agent, so its saved state is read fresh at mount.
  return props.address && props.agentKey ? (
    <AgentLive key={props.address} {...props} address={props.address} agentKey={props.agentKey} />
  ) : (
    <AgentAway {...props} />
  )
}

function AgentAway(props: ConsoleProps) {
  const { address, account, mayHaveAgent, onSignedIn } = props
  const signIn = useAgentSignIn(mayHaveAgent && address && account ? { address, account: account.index } : null, onSignedIn)
  return signIn.seen.kind === 'agent' ? <AgentSignedOut {...props} agent={signIn.seen.agent} signIn={signIn} /> : <AgentPreview {...props} signIn={signIn} />
}
