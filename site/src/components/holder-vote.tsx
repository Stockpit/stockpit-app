import { useEffect, useState } from 'react'
import { tokenAmount } from '@/data/holder-tiers'
import { holderVote, VOTE_TOKENS, voteMessage, type VoteCount } from '@/data/holder-vote'
import { shortAddress, TOKEN_TICKER } from '@/data/stockpit-token'
import { useAction } from '@/hooks/use-action'
import { openWalletPicker, useWallet, walletRequest } from '@/lib/browser-wallet'
import { clock, dayTime } from '@/lib/us-time'

const REFRESH_MS = 60_000

async function vote(init?: RequestInit): Promise<VoteCount> {
  const r = await fetch('/api/agent/vote', init)
  const j = (await r.json().catch(() => null)) as (VoteCount & { error?: string }) | null
  if (!r.ok || !j?.votes) throw new Error(j?.error ?? `The vote did not answer (${r.status}).`)
  return j
}

/** The ballot on /token. Anyone sees the count; a wallet with enough $STOCKPIT signs one choice and may change it until the close. */
export function HolderVote() {
  const w = useWallet()
  const [count, setCount] = useState<VoteCount | null>(null)
  const [failed, setFailed] = useState(false)
  const [choice, setChoice] = useState<string | null>(null)
  const { busy, note, error, run, setNote } = useAction()

  useEffect(() => {
    let alive = true
    const read = () =>
      vote().then(
        (c) => alive && (setCount(c), setFailed(false)),
        () => alive && setFailed(true),
      )
    void read()
    const t = window.setInterval(() => void read(), REFRESH_MS)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [])
  useEffect(() => setNote(null), [w.address, setNote])

  const total = count ? Object.values(count.votes).reduce((a, b) => a + b, 0) : 0
  const open = count ? count.state === 'open' : Date.now() < holderVote.closesAt
  const picked = holderVote.options.find((o) => o.id === choice)

  const send = () =>
    run(async (say) => {
      if (!picked || !w.address) return
      say('Sign the message in your wallet. It is free and sends nothing.')
      try {
        const message = voteMessage(picked, w.address, new Date())
        const signature = await walletRequest<string>('personal_sign', [message, w.address])
        setCount(await vote({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, signature }) }))
        say(`Saved: ${picked.name}. You can change it until the vote closes.`)
      } catch (e) {
        setNote(null)
        throw e
      }
    })

  const Line = open ? 'label' : 'div'
  return (
    <section className="sec-block" id="vote" aria-labelledby="token-vote">
      <h2 id="token-vote" className="setup-title">
        {holderVote.question}
      </h2>
      <p className="setup-why">
        One vote per wallet holding {tokenAmount(VOTE_TOKENS)} ${TOKEN_TICKER}, with one free signature.{' '}
        {open ? 'Closes' : 'Closed'} {dayTime(holderVote.closesAt)}. Every balance is read again at the close, and only wallets that
        still hold enough are counted.
      </p>
      <div className="ballot" role={open ? 'radiogroup' : undefined} aria-labelledby="token-vote">
        {holderVote.options.map((o) => {
          const n = count?.votes[o.id] ?? 0
          return (
            <Line key={o.id} className="ballot-line">
              {open ? <input type="radio" name="holder-vote" value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} /> : <span />}
              <span>
                <span className="ballot-name">{o.name}</span>
                <span className="ballot-about block">{o.about}</span>
              </span>
              <span className="ballot-count num">
                {count ? n : failed ? 'no data yet' : '…'}
                {count && <span className="sr-only"> {n === 1 ? 'vote' : 'votes'}</span>}
              </span>
              <span className="ballot-share" style={{ width: total ? `${(n / total) * 100}%` : 0 }} aria-hidden />
            </Line>
          )
        })}
      </div>
      <div className="ballot-foot">
        {open &&
          (w.address ? (
            <button type="button" className="setup-btn is-main" disabled={!picked || busy} onClick={() => void send()}>
              {busy ? 'Waiting for your wallet' : picked ? `Vote for ${picked.name}` : 'Pick one to vote'}
            </button>
          ) : (
            <button type="button" className="setup-btn is-main" disabled={w.connecting} onClick={() => void openWalletPicker()}>
              Connect wallet to vote
            </button>
          ))}
        <p className="setup-small">
          {w.address && open && `Voting as ${shortAddress(w.address)}. `}
          {count?.state === 'counting' && 'Reading every balance again before the final count. '}
          {count?.state === 'closed' && 'Final count. '}
          {count && `${total} ${total === 1 ? 'vote' : 'votes'}, read ${clock(count.readAt)}.`}
          {!count && failed && 'Our server did not answer. The count shows again when it does.'}
        </p>
      </div>
      <p className={error || w.error ? 'setup-error' : 'setup-small'} role="status">
        {error ?? w.error ?? note}
      </p>
    </section>
  )
}
