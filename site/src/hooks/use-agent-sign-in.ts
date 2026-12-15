import { useEffect, useRef, useState } from 'react'
import { noServerAgent, publicAgent, signIn, type ServerState } from '@/data/agent-server'
import { useAction } from '@/hooks/use-action'
import { saveAgentKey, type SavedAgentKey } from '@/lib/agent-key-store'
import type { PublicAgent } from '@/lib/agent-run'

// Connect wallet = sign in (owner, 4 Dec 2026). The agent belongs to the account and our server keeps its key, so a
// browser without the key asks in public whether the account has an agent. No agent: setup, with no signature. An agent:
// the wallet is asked once to sign "Sign in to Stockpit" (no gas, sends nothing), the server answers the key, and the
// page shows the full console. If the user cancels, the agent's public status, position and results stay in view with a
// Sign in button; changing anything waits for sign-in.

/** What the public read said: nothing to ask yet, still asking, no agent, the agent, or no answer from our server. */
export type SeenAgent = { kind: 'off' } | { kind: 'loading' } | { kind: 'none' } | { kind: 'agent'; agent: PublicAgent } | { kind: 'unknown' }

const READ_EVERY_MS = 60_000

/** `who`: the connected wallet and its Lighter account, or null while there is nothing to sign in to. */
export function useAgentSignIn(who: { address: string; account: number } | null, onKey: (key: SavedAgentKey, state: ServerState) => void) {
  const act = useAction()
  const address = who?.address
  const account = who?.account
  const [seen, setSeen] = useState<SeenAgent>({ kind: 'off' })
  // The wallet is asked by itself once per wallet and account; after a cancel only the Sign in button asks again.
  const asked = useRef('')

  useEffect(() => {
    if (account === undefined) return setSeen({ kind: 'off' })
    setSeen({ kind: 'loading' })
    const ctl = new AbortController()
    const read = () =>
      publicAgent(account, ctl.signal).then(
        (agent) => setSeen(agent ? { kind: 'agent', agent } : { kind: 'none' }),
        () => !ctl.signal.aborted && setSeen((was) => (was.kind === 'agent' ? was : { kind: 'unknown' })),
      )
    void read()
    const t = setInterval(read, READ_EVERY_MS)
    return () => {
      ctl.abort()
      clearInterval(t)
    }
  }, [address, account])

  const signInNow = () =>
    act.run(async (say) => {
      if (account === undefined || !address) return
      say('Sign "Sign in to Stockpit" in your wallet. It sends nothing and costs nothing.')
      try {
        const r = await signIn(account, address)
        saveAgentKey(r.key)
        act.setNote(null)
        onKey(r.key, { agent: r.agent, receipts: r.receipts })
      } catch (e) {
        if (!noServerAgent(e)) throw e
        setSeen({ kind: 'none' })
        act.setNote(null)
      }
    })

  useEffect(() => {
    const key = `${address}:${account}`
    if (seen.kind !== 'agent' || asked.current === key) return
    asked.current = key
    void signInNow()
  }, [seen.kind, address, account])

  return { seen, signInNow: () => void signInNow(), busy: act.busy, note: act.note, error: act.error }
}

export type AgentSignIn = ReturnType<typeof useAgentSignIn>
