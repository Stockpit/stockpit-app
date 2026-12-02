import { AgentConnectTabs, WorksWith } from '@/components/agent-connect-tabs'
import { SectionHeading } from '@/components/section-heading'
import { TOOLS } from '@/data/agent-connect'

// For people who already have an AI agent: connect it over MCP or the skill and it reads Lighter's stock perps live.
// Reads only, stated plainly: trading stays in /app behind the user's own wallet.
export function OwnAgentSection() {
  return (
    <section id="your-agent" className="section">
      <div className="wrap">
        <SectionHeading label="Your own AI" title="Bring your agent." accent="It reads the market live.">
          Claude, Cursor, Hermes or any agent that speaks MCP or reads skills can ask Stockpit for prices, funding and
          positions on every stock perp. No key, no signup. These tools read only: trading happens in the app, signed
          by your wallet.
        </SectionHeading>
        <div className="own-agent">
          <AgentConnectTabs />
          <ul className="own-agent-tools">
            {TOOLS.map(([name, what]) => (
              <li key={name}>
                <code>{name}</code>
                <span>{what}</span>
              </li>
            ))}
          </ul>
        </div>
        <WorksWith />
        <a href="/docs" className="pill-btn mt-12">
          Read the docs →
        </a>
      </div>
    </section>
  )
}
