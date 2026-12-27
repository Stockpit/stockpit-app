import { tokenAmount } from '@/data/holder-tiers'
import { holderVote, readVoteMessage, VOTE_TOKENS, type VoteCount } from '@/data/holder-vote'
import { readTokenBalance } from '@/data/token-balance'
import { personalSignSigner, WALLET_LOGIN_MAX_AGE_MS } from '@/lib/wallet-proof'

// The holder vote (owner, 15 Dec 2026): one vote per wallet with 1,000,000 $STOCKPIT, one free signature. The balance is
// read when the vote comes in and again once the vote closes, so moving the same tokens between wallets counts once.

export class VoteError extends Error {
  readonly status: 400 | 403 | 503
  constructor(message: string, status: 400 | 403 | 503) {
    super(message)
    this.status = status
  }
}

/** Wallets read per minute after the close, and how long the server keeps trying the ones the chain did not answer for. */
const COUNT_PER_MINUTE = 40
const COUNT_FOR_MS = 7 * 24 * 60 * 60_000

export async function voteCount(db: D1Database, now: number): Promise<VoteCount> {
  const { id, closesAt, options } = holderVote
  const rows = await db.prepare('SELECT choice, counted, COUNT(*) AS n FROM votes WHERE vote = ? GROUP BY choice, counted').bind(id).all<{ choice: string; counted: number | null; n: number }>().then((r) => r.results)
  const state = now < closesAt ? 'open' : rows.some((r) => r.counted === null) ? 'counting' : 'closed'
  const votes = Object.fromEntries(options.map((o) => [o.id, 0]))
  for (const r of rows) if (r.counted !== 0 && r.choice in votes) votes[r.choice] += r.n
  return { id, state, closesAt, votes, readAt: now }
}

export async function castVote(db: D1Database, b: Record<string, unknown>, now: number): Promise<VoteCount> {
  if (now >= holderVote.closesAt) throw new VoteError('This vote has closed.', 403)
  if (typeof b.message !== 'string' || typeof b.signature !== 'string') throw new VoteError('message and signature are needed', 400)
  const m = readVoteMessage(b.message)
  if (!m) throw new VoteError('This is not a message for the current vote. Reload the page and try again.', 400)
  if (Math.abs(now - m.at) > WALLET_LOGIN_MAX_AGE_MS) throw new VoteError('This signature is too old or too far ahead. Sign again.', 400)
  let signer: string
  try {
    signer = personalSignSigner(b.message, b.signature)
  } catch {
    throw new VoteError('The signature could not be read.', 400)
  }
  if (signer !== m.wallet) throw new VoteError('The signature is not from the wallet the message names.', 403)
  const held = await readTokenBalance(m.wallet).catch(() => {
    throw new VoteError('Could not read your $STOCKPIT balance from Robinhood Chain. Your vote was not saved. Try again in a minute.', 503)
  })
  if (held < VOTE_TOKENS) throw new VoteError(`Voting needs ${tokenAmount(VOTE_TOKENS)} $STOCKPIT in your wallet. It holds ${tokenAmount(held)}.`, 403)
  await db
    .prepare('INSERT INTO votes (vote, wallet, choice, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (vote, wallet) DO UPDATE SET choice = ?3, at = ?4 WHERE at < ?4')
    .bind(holderVote.id, m.wallet, m.choice, m.at)
    .run()
  return voteCount(db, now)
}

/** After the close: reads each voter's balance once more. A wallet the chain does not answer for is tried again next minute. */
export async function countVotes(db: D1Database, now: number) {
  if (now < holderVote.closesAt || now > holderVote.closesAt + COUNT_FOR_MS) return
  const { results } = await db.prepare('SELECT wallet FROM votes WHERE vote = ? AND counted IS NULL LIMIT ?').bind(holderVote.id, COUNT_PER_MINUTE).all<{ wallet: string }>()
  for (const { wallet } of results) {
    const held = await readTokenBalance(wallet).catch(() => null)
    if (held === null) continue
    await db.prepare('UPDATE votes SET counted = ? WHERE vote = ? AND wallet = ?').bind(held >= VOTE_TOKENS ? 1 : 0, holderVote.id, wallet).run()
  }
}
