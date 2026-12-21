import { MotionConfig } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { CustomCursor } from '@/components/custom-cursor'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { findAccount, readKeys, type LighterKey } from '@/data/lighter-account'
import { AGENT_ORDERS, AGENT_ORDERS_PROOF_URL, KEY_LOCK_PROOF_URL, PROOF, WITHDRAW_PROOF } from '@/data/key-lock-proof'
import { useAction } from '@/hooks/use-action'
import { LIGHTER_TERMS_URL, restrictedNames } from '@/lib/lighter-restricted'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

// What the agent key can do is set by Lighter, not by Stockpit: these are Lighter's own rules and error codes
// (docs.lighter.xyz api-keys, "API key restrictions" and "Restriction errors", read 1 Dec 2026).
const CAN: [string, string][] = [
  ['Open, change and cancel orders', 'Only in the markets you locked it to.'],
  ['Set leverage and margin', 'Only in those markets.'],
  ['Cancel all orders in one market', 'One locked market at a time.'],
  ['Read your account', 'With a login token it signs itself.'],
]
const CANNOT: [string, string, string][] = [
  ['Withdraw', '71003', 'Tested 9 Dec 2026, see the proof below.'],
  ['Transfer to anyone', '71003', 'Same rule in Lighter\'s docs. A transfer also needs your wallet\'s signature.'],
  ['Trade another market', '71002', 'Market not allowed.'],
  ['Work after its date', '71001', 'API key has expired.'],
  ['Loosen its own lock', 'wallet only', 'Only your wallet can sign a new lock.'],
]

function ProofLines({ rows }: { rows: [string, string, boolean][] }) {
  return (
    <ol className="agent-receipts">
      {rows.map(([step, answer, ok]) => (
        <li key={step} className="agent-receipt">
          <p className={ok ? 'is-ok-line' : 'is-refused-line'}>
            {step}: <strong>{answer}</strong>
          </p>
        </li>
      ))}
    </ol>
  )
}

/** Account number or wallet address, the way people have it at hand. */
async function resolveAccount(input: string): Promise<number | null> {
  const v = input.trim()
  if (/^\d+$/.test(v)) return Number(v)
  if (/^0x[0-9a-fA-F]{40}$/.test(v)) return (await findAccount(v))?.index ?? null
  throw new Error('Enter a Lighter account number or a 0x wallet address.')
}

// /security: what the key can and cannot do, our own mainnet proof, a live check of any account's keys, what "Run on
// its own" adds, and where Lighter is not available.
export function SecurityPage() {
  const act = useAction()
  const [input, setInput] = useState('')
  const [found, setFound] = useState<{ account: number; keys: LighterKey[] } | null>(null)

  const check = (e: FormEvent) => {
    e.preventDefault()
    void act.run(async () => {
      setFound(null)
      const account = await resolveAccount(input)
      if (account === null) throw new Error('Lighter has no account for that wallet yet.')
      setFound({ account, keys: await readKeys(account) })
    })
  }

  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main sec-main">
        <div className="section-head">
          <SectionLabel>Security</SectionLabel>
          <h1 className="display" aria-label="It can trade. Only you can withdraw.">
            <SplitTextReveal text="It can trade." onMount />
            <SplitTextReveal text="Only you can withdraw." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
          </h1>
          <p className="lead">
            The agent never holds your wallet. It holds a separate Lighter key that your wallet locked. Lighter enforces
            the lock, so these limits hold even if Stockpit is wrong or broken.
          </p>
        </div>

        <section className="sec-block" aria-labelledby="sec-can">
          <h2 id="sec-can" className="setup-title">What the key can do</h2>
          <ul className="sec-list">
            {CAN.map(([what, note]) => (
              <li key={what}>
                <span className="sec-mark is-ok" aria-hidden>
                  ✓
                </span>
                <strong>{what}</strong>
                <span className="text-muted">{note}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="sec-block" aria-labelledby="sec-cannot">
          <h2 id="sec-cannot" className="setup-title">What Lighter refuses</h2>
          <ul className="sec-list">
            {CANNOT.map(([what, code, why]) => (
              <li key={what}>
                <span className="sec-mark is-no" aria-hidden>
                  ✕
                </span>
                <strong>{what}</strong>
                <span className="text-muted">
                  <span className="num font-mono text-ink">{code}</span> · {why}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="sec-block" aria-labelledby="sec-proof">
          <h2 id="sec-proof" className="setup-title">Proof on mainnet</h2>
          <p className="setup-why">
            Our own tests on Lighter mainnet, account #56922. Each line is Lighter's answer. Check any account's keys below.
          </p>
          <h3 className="sec-proof-date">9 Dec 2026: the key tries to take the money</h3>
          <ProofLines rows={WITHDRAW_PROOF} />
          <p className="setup-why">
            The balance stayed at 1.761252 USDG. Lighter's replies word for word, with times and links to check the key
            and the balance: <a className="underline underline-offset-4" href={KEY_LOCK_PROOF_URL}>{KEY_LOCK_PROOF_URL}</a>
          </p>
          <h3 className="sec-proof-date">3-4 Dec 2026: the agent trades on its own</h3>
          <ProofLines rows={AGENT_ORDERS} />
          <p className="setup-why">
            Autopilot with a $10, 10x rule that opens when funding pays 15% a year or more. Our server sent each order
            with the locked key and Lighter filled it. Each receipt with its Lighter tx hash, matched to the fill in
            Lighter's own trade list:{' '}
            <a className="underline underline-offset-4" href={AGENT_ORDERS_PROOF_URL}>{AGENT_ORDERS_PROOF_URL}</a>
          </p>
          <h3 className="sec-proof-date">1 Dec 2026: the key trades inside its lock</h3>
          <ProofLines rows={PROOF} />
        </section>

        <section className="sec-block" aria-labelledby="sec-check">
          <h2 id="sec-check" className="setup-title">Check any account</h2>
          <p className="setup-why">
            Lighter shows which keys an account has to anyone. The lock on a key is shown only to someone holding it. In
            /app, the Key & start step has "Check on Lighter" for yours.
          </p>
          <form className="setup-row" onSubmit={check}>
            <label className="setup-field is-wide">
              <span>Account number or wallet</span>
              <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Account number" spellCheck={false} />
            </label>
            <button type="submit" className="setup-btn is-main" disabled={act.busy || !input.trim()}>
              Read from Lighter
            </button>
          </form>
          {act.error && <p className="setup-error">{act.error}</p>}
          {found && (
            <dl className="setup-facts">
              {found.keys.length === 0 && (
                <div>
                  <dt>Account #{found.account}</dt>
                  <dd>No API keys</dd>
                </div>
              )}
              {found.keys.map((k) => (
                <div key={k.slot}>
                  <dt>Key #{k.slot}</dt>
                  <dd className="num">{k.publicKey.slice(0, 12)}…</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section className="sec-block" aria-labelledby="sec-server">
          <h2 id="sec-server" className="setup-title">Ask first or Autopilot</h2>
          <p className="setup-why">
            Your agent key is in your browser, and our server keeps a sealed copy in both modes, so every browser your
            wallet signs in to shows the same agent. Ask first: your browser signs, and nothing opens until you press
            Approve. Our server then signs only the order that closes it, at your stop, take profit or close level, also
            with every page closed. Autopilot: our server signs and sends every order for you. What our server sends
            goes through a relay in Tokyo. The lock holds
            in both: no withdrawal, no transfer, no other market. If our server were broken into, someone could make bad
            trades in your locked markets until the key expires. You can stop the agent at any time, and Remove agent
            deletes our copy. Orders are checked against your limits when they are built and again before they are sent,
            and a position Lighter would liquidate before its stop is not opened.
          </p>
        </section>

        <section className="sec-block" aria-labelledby="sec-where">
          <h2 id="sec-where" className="setup-title">Where it is not available</h2>
          <p className="setup-why">
            Lighter's{' '}
            <a className="underline underline-offset-4" href={LIGHTER_TERMS_URL} target="_blank" rel="noreferrer">
              terms
            </a>{' '}
            exclude people who live in or are in: {restrictedNames('terms')}. Sanctioned people and places are excluded
            too. {restrictedNames('probe')} is not in the terms, but Lighter refused our orders sent from there, so we
            leave it out as well. Stockpit refuses all of these, also when our server sends the orders.
          </p>
        </section>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
