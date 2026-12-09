import type { PublicAgent } from '@/lib/agent-run'
import type { NoteRow } from './store'

// GET /api/agent/status: what the agent server shows anyone who opens the address. The owner's own state is the POST to
// the same path, which needs a Lighter login token signed by the account's agent key. This GET reads two D1 rows and
// writes nothing: the team's own agent (Stockpit's account #56922) and the latest market note.

/** Stockpit's own Lighter account: partner attribution and the team's test agent (README, llms.txt). */
export const TEAM_ACCOUNT = 56922

const SITE = 'https://stockpit.pro'

/** Where each claim can be checked, as data. The proof files are fixed records; the rest is read live. */
export const PROOF_LINKS = {
  key_lock_withdrawal_refused: `${SITE}/proof/key-lock-2026-12-09.json`,
  agent_orders_on_its_own: `${SITE}/proof/agent-orders-56922-2026-12-03.json`,
  team_account_trades: `${SITE}/api/v1/accounts/${TEAM_ACCOUNT}/trades`,
  team_account_trades_on_lighter: `https://api.rh.lighter.xyz/api/v1/trades?account_index=${TEAM_ACCOUNT}&market_type=perp&sort_by=timestamp&sort_dir=desc&limit=100`,
  market_agent_on_offrouter: 'https://offrouter.org/v1/studio/agents/0x3ca045a0b56e544a6a62610f210af323/public',
  offrouter_enclave_attestation: 'https://offrouter.org/v1/gateway/attestation',
}

const receiptJson = (id: string) => `https://offrouter.org/v1/private/receipts/${encodeURIComponent(id)}`

export function publicStatusBody(team: PublicAgent | null, note: NoteRow | null, now: number) {
  return {
    read_at: new Date(now).toISOString(),
    service: 'Stockpit agent server',
    team_agent: team && {
      ...team,
      key_valid: team.validUntil > now / 1000,
      what: 'The team agent on Lighter account #56922: its key is locked by the wallet to these market ids until validUntil (unix seconds). Mode "server" is Run on its own.',
    },
    market_note: note && {
      source: note.source,
      made_at: new Date(note.made_at).toISOString(),
      offrouter_receipt: note.receipt,
      offrouter_receipt_json: note.receipt ? receiptJson(note.receipt) : null,
    },
    proof: PROOF_LINKS,
    any_account: `${SITE}/api/agent/public?account=<lighter account index>`,
    owner_state: 'POST /api/agent/status with a Lighter login token signed by the agent key returns the full state to the account owner.',
  }
}
