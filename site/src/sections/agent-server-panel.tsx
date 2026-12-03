import { useCallback, useEffect, useState } from 'react'
import { StepNote } from '@/components/setup-step'
import { AgentReceiptList } from '@/components/agent-receipt-list'
import { handOver, serverCannotTrade, serverForget, serverResume, serverStatus, serverStop, telegramLink, type ServerState } from '@/data/agent-server'
import { useAction } from '@/hooks/use-action'
import type { AgentKey } from '@/lib/agent-run'
import type { CarryRule, Limits } from '@/lib/agent-rule'
import { LIGHTER_TERMS_URL, restrictedNames } from '@/lib/lighter-restricted'

const day = (unix: number) => new Date(unix * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/**
 * "Run on its own", before hand-over: what changes and what the risk is, then a two-press button. The seed leaves this
 * browser only here, and the server keeps it only after Lighter confirms the key is registered and locked.
 */
export function AgentHandOver({
  agentKey,
  rule,
  limits,
  markets,
  disabled,
  onDone,
}: {
  agentKey: AgentKey & { validUntil: number }
  rule: CarryRule
  limits: Limits
  markets: string
  disabled: boolean
  onDone: (s: ServerState) => void
}) {
  const act = useAction()
  const [armed, setArmed] = useState(false)
  const [notRestricted, setNotRestricted] = useState(false)
  const go = () => {
    if (!armed) return setArmed(true)
    setArmed(false)
    void act.run(async (say) => {
      say('Handing the key to the server. It checks the key with Lighter first…')
      onDone(await handOver(agentKey, rule, limits, notRestricted))
    })
  }
  return (
    <div className="agent-mode">
      <h3 className="setup-legend">What changes</h3>
      <p className="setup-why">
        Our server keeps a sealed copy of the agent key and runs this rule every minute, also when this page is closed. It sends orders without asking. The key
        still cannot withdraw or transfer. If our server were broken into, someone could make bad trades in {markets} until {day(agentKey.validUntil)}, when the
        key expires.
      </p>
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
          className={`setup-btn ${armed ? 'is-main' : ''}`}
          disabled={disabled || act.busy || !notRestricted}
          onClick={go}
          onBlur={() => setArmed(false)}
        >
          {armed ? 'Press again: hand the key to the server' : 'Run on its own'}
        </button>
      </div>
      <StepNote note={act.note} error={act.error} />
    </div>
  )
}

/** Telegram's official mark (Simple Icons 16.39.0), beside words that already name it, so it carries no alt text. */
export const TelegramLogo = () => <img className="telegram-logo" src="/logos/telegram.svg" alt="" width={16} height={16} />

/** "Run on its own", after hand-over: the server's status, its note, Stop, Start again, and taking the key back. */
export function AgentServerPanel({ agentKey, onLeave }: { agentKey: AgentKey; onLeave: () => void }) {
  const act = useAction()
  const [state, setState] = useState<ServerState | null>(null)
  const [armStop, setArmStop] = useState(false)

  const refresh = useCallback(() => act.run(async () => setState(await serverStatus(agentKey))), [act.run, agentKey])
  useEffect(() => {
    void refresh()
  }, [refresh])

  const agent = state?.agent
  const stop = () => {
    if (!armStop) return setArmStop(true)
    setArmStop(false)
    void act.run(async (say) => {
      say('Stopping on the server: cancel orders, close positions…')
      setState(await serverStop(agentKey))
      say('Stopped on the server.')
    })
  }
  const resume = () => act.run(async () => setState(await serverResume(agentKey)))
  const [tgUrl, setTgUrl] = useState<string | null>(null)
  const connectTelegram = () => act.run(async () => setTgUrl((await telegramLink(agentKey)).url))
  // Always ask the server to delete its copy. Leave without its yes only when it cannot be trading with this key.
  const takeBack = () =>
    act.run(async () => {
      try {
        await serverForget(agentKey)
      } catch (e) {
        if (!serverCannotTrade(e)) throw e
      }
      onLeave()
    })

  return (
    <div className="agent-mode">
      <h3 className="setup-legend">Running on its own</h3>
      <p className={`agent-proposal ${agent?.status === 'running' ? 'is-order' : 'is-stopped'}`}>
        {!agent
          ? act.busy
            ? 'Asking the server…'
            : act.error
              ? 'The server could not confirm this key. See the reason below.'
              : 'The server has no agent for this account.'
          : agent.status === 'running'
            ? 'Running. '
            : 'Stopped. '}
        {agent?.note}
      </p>
      {agent && (
        <p className="setup-small">
          Server checked at {new Date(agent.updatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Key expires {day(agent.validUntil)}
          .
        </p>
      )}
      <div className="setup-row">
        {agent?.status === 'running' ? (
          <button
            type="button"
            className={`setup-btn agent-stop ${armStop ? 'is-armed' : ''}`}
            disabled={act.busy}
            onClick={stop}
            onBlur={() => setArmStop(false)}
          >
            {armStop ? 'Press again: cancel orders and close all' : 'Stop'}
          </button>
        ) : (
          agent && (
            <button type="button" className="setup-btn" disabled={act.busy} onClick={() => void resume()}>
              Start again
            </button>
          )
        )}
        <button type="button" className="setup-link" disabled={act.busy} onClick={() => void refresh()}>
          Ask the server again
        </button>
        <button type="button" className="setup-link" disabled={act.busy || agent?.status === 'running'} onClick={() => void takeBack()}>
          Take it back to this browser
        </button>
      </div>
      {agent && (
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
            <button type="button" className="setup-btn telegram-go" disabled={act.busy} onClick={() => void connectTelegram()}>
              <TelegramLogo />
              {agent.telegramLinked ? 'Move to another chat' : 'Connect Telegram'}
            </button>
          )}
        </div>
      )}
      <StepNote note={act.note} error={act.error} />
      <AgentReceiptList receipts={state?.receipts ?? []} title="Server receipts" />
    </div>
  )
}
