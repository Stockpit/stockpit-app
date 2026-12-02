import { useState } from 'react'
import { METHODS, WORKS_WITH } from '@/data/agent-connect'

// One tab per way in (MCP, agent skill, Hermes, cURL), the snippet under it and a copy button, as on Equito.
export function AgentConnectTabs() {
  const [active, setActive] = useState(METHODS[0].id)
  const [copied, setCopied] = useState(false)
  const method = METHODS.find((m) => m.id === active) ?? METHODS[0]

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(method.snippet)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="connect">
      <div className="connect-tabs" role="tablist" aria-label="Ways to connect">
        {METHODS.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            id={`connect-tab-${m.id}`}
            aria-selected={m.id === active}
            aria-controls="connect-panel"
            className={`connect-tab ${m.id === active ? 'is-on' : ''}`}
            onClick={() => {
              setActive(m.id)
              setCopied(false)
            }}
          >
            {m.name}
          </button>
        ))}
      </div>
      <div className="connect-panel" id="connect-panel" role="tabpanel" aria-labelledby={`connect-tab-${method.id}`}>
        <pre>{method.snippet}</pre>
        <button type="button" className="connect-copy" onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

/** The agents people use today, with their official logos. */
export function WorksWith() {
  return (
    <div className="works-with">
      <p>Works with the agents people use today</p>
      <ul>
        {WORKS_WITH.map((w) => (
          <li key={w.name}>
            <a href={w.href}>
              <img src={w.logo} alt="" width={22} height={22} />
              {w.name}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
