import { useState } from 'react'
import { StepNote } from '@/components/setup-step'
import { serverRemove, setMode, telegramLink, type ServerState } from '@/data/agent-server'
import { useAction } from '@/hooks/use-action'
import type { AgentKey, ServerAgent } from '@/lib/agent-run'
import { LIGHTER_TERMS_URL, restrictedNames } from '@/lib/lighter-restricted'
import { dayDate } from '@/lib/us-time'

const day = (unix: number) => dayDate(unix * 1000)

/** Telegram's official mark (Simple Icons 16.39.0), beside words that already name it, so it carries no alt text. */
export const TelegramLogo = () => <img className="telegram-logo" src="/logos/telegram.svg" alt="" width={16} height={16} />

type Props = {
  agentKey: AgentKey
  agent: ServerAgent
  /** The key's markets in words, for the risk line. */
  markets: string
  /** Why the rule cannot run on its own yet (it must fit every locked market), or null. */
  ruleProblem: string | null
  /** Markets the rule passes over because of Lighter's limits there, in words, or null. */
  skipsLine: string | null
  /** Each answer from the server. */
  onState: (s: ServerState) => void
  /** After Remove agent: the server deleted the key. */
  onRemoved: () => void
  /** The page is busy with another job (an order being sent). */
  busy: boolean
}

/**
 * The agent's mode and what goes with it (owner, 4 Dec 2026): the agent belongs to the account and our server keeps
 * its key in both modes, so this panel only switches who trades with it. Also Telegram, and Remove agent.
 */
export function AgentModePanel({ agentKey, agent, markets, ruleProblem, skipsLine, onState, onRemoved, busy }: Props) {
  const act = useAction()
  const [armed, setArmed] = useState<'server' | 'remove' | null>(null)
  const [notRestricted, setNotRestricted] = useState(false)
  const [tgUrl, setTgUrl] = useState<string | null>(null)
  const onServer = agent.mode === 'server'
  const off = busy || act.busy

  const toServer = () => {
    if (armed !== 'server') return setArmed('server')
    setArmed(null)
    void act.run(async (say) => {
      say('Switching. The server checks the key and the rule with Lighter first…')
      onState(await setMode(agentKey, 'server', notRestricted))
      say('Running on its own.')
    })
  }
  const toAsk = () =>
    act.run(async (say) => {
      onState(await setMode(agentKey, 'ask'))
      say('Ask first: this page proposes and you approve what opens. Our server only closes, at your exits.')
    })
  const connectTelegram = () => act.run(async () => setTgUrl((await telegramLink(agentKey)).url))
  const remove = () => {
    if (armed !== 'remove') return setArmed('remove')
    setArmed(null)
    void act.run(async (say) => {
      say('Removing: cancel orders, close positions, then our server deletes the key…')
      await serverRemove(agentKey)
      onRemoved()
    })
  }

  return (
    <div className="agent-mode">
      <h3 className="setup-legend">{onServer ? 'Now: Run on its own' : 'Now: Ask first'}</h3>
      <p className="setup-why">
        {onServer
          ? 'Our server reads Lighter every minute and sends orders on your rule without asking, also with every page closed. Only you can withdraw or transfer, not the agent.'
          : 'An open Stockpit page proposes orders, and nothing opens until you approve it. Our server checks what you approved every minute and closes it at your stop, take profit or close level, also with every page closed. A position you open on Lighter yourself stays yours to close.'}{' '}
        Our server keeps a sealed copy of the agent key in both modes, so every browser your wallet signs in to shows this same agent. Key expires{' '}
        {day(agent.validUntil)}.
      </p>

      {onServer ? (
        <div className="setup-row">
          <button type="button" className="setup-btn" disabled={off} onClick={() => void toAsk()}>
            Switch to Ask first
          </button>
        </div>
      ) : (
        <>
          <h3 className="setup-legend">Run on its own instead</h3>
          <p className="setup-why">
            Our server would send orders without asking. If our server were broken into, someone could make bad trades in {markets} until{' '}
            {day(agent.validUntil)}, when the key expires. Only you can withdraw or transfer, not the agent.
          </p>
          {ruleProblem && <p className="setup-error">Fix the rule first (Edit rule): {ruleProblem}</p>}
          {!ruleProblem && skipsLine && <p className="setup-small">The server skips {skipsLine} and uses the next best market.</p>}
          <label className="agent-confirm">
            <input type="checkbox" checked={notRestricted} onChange={(e) => setNotRestricted(e.target.checked)} />
            <span>
              I do not live in, and am not in, any country where{' '}
              <a href={LIGHTER_TERMS_URL} target="_blank" rel="noreferrer">
                Lighter is not available
              </a>
              : {restrictedNames()}.
            </span>
          </label>
          <div className="setup-row">
            <button
              type="button"
              className={`setup-btn ${armed === 'server' ? 'is-main' : ''}`}
              disabled={off || !notRestricted || Boolean(ruleProblem)}
              onClick={toServer}
              onBlur={() => setArmed(null)}
            >
              {armed === 'server' ? 'Press again: run on its own' : 'Run on its own'}
            </button>
          </div>
        </>
      )}

      <div className="setup-row telegram-row">
        <span className="setup-small telegram-status">
          <TelegramLogo />
          {agent.telegramLinked
            ? 'A Telegram chat follows this agent: orders sent, stops, and when it cannot run for 5 minutes.'
            : 'Telegram is not connected.'}
        </span>
        {tgUrl ? (
          <a className="setup-btn telegram-go" href={tgUrl} target="_blank" rel="noreferrer">
            <TelegramLogo />
            Open @stockpitai_bot (works once, 15 minutes)
          </a>
        ) : (
          <button type="button" className="setup-btn telegram-go" disabled={off} onClick={() => void connectTelegram()}>
            <TelegramLogo />
            {agent.telegramLinked ? 'Move to another chat' : 'Connect Telegram'}
          </button>
        )}
      </div>

      <h3 className="setup-legend">Remove agent</h3>
      <p className="setup-why">
        Cancels its orders, closes its positions in {markets}, then our server deletes the key. Every browser loses it. Your USDG stays in your Lighter account.
      </p>
      <div className="setup-row">
        <button
          type="button"
          className={`setup-btn agent-stop ${armed === 'remove' ? 'is-armed' : ''}`}
          disabled={off}
          onClick={remove}
          onBlur={() => setArmed(null)}
        >
          {armed === 'remove' ? 'Press again: close all and remove' : 'Remove agent'}
        </button>
      </div>
      <StepNote note={act.note} error={act.error} />
    </div>
  )
}
