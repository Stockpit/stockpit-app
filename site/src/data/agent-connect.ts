// How someone points their own AI agent at Stockpit. One list, used by the landing page and /docs, so both always show
// the same commands. The skill file is skills/stockpit/SKILL.md in the public repo, also served at /SKILL.md.

/** The site's public address. Change it here, in skills/stockpit/SKILL.md and public/llms.txt on domain day. */
export const SITE_URL = 'https://stockpit.pro'
export const MCP_URL = `${SITE_URL}/mcp`
export const REPO = 'Stockpit/stockpit-app'
export const REPO_URL = `https://github.com/${REPO}`
/** Stockpit on X (owner, 7 Dec 2026). */
export const X_URL = 'https://x.com/stockpithq'

/** One tab per way in, as on Equito: skills.sh alone covers Claude Code, Cursor, Codex, Hermes and more. */
export type Method = { id: string; name: string; snippet: string }

export const METHODS: Method[] = [
  {
    id: 'mcp',
    name: 'MCP',
    snippet: `# Claude Code
claude mcp add --transport http stockpit ${MCP_URL}

# Cursor and most other clients: .cursor/mcp.json
{
  "mcpServers": {
    "stockpit": { "url": "${MCP_URL}" }
  }
}`,
  },
  {
    id: 'skill',
    name: 'Agent skill',
    snippet: `# skills.sh: Claude Code, Cursor, Codex, Hermes and more
npx skills add ${REPO}

# Your agent now knows which call answers which question,
# what each number means, and that it cannot trade for you.`,
  },
  {
    id: 'hermes',
    name: 'Hermes',
    snippet: `# ~/.hermes/config.yaml
mcp_servers:
  stockpit:
    url: "${MCP_URL}"

# then add the skill
hermes skills install ${SITE_URL}/SKILL.md`,
  },
  {
    id: 'curl',
    name: 'cURL',
    snippet: `# No key, no signup
curl ${SITE_URL}/api/v1/markets
curl "${SITE_URL}/api/v1/markets/NVDA/funding?hours=24"
curl ${SITE_URL}/api/v1/accounts/56922`,
  },
]

/**
 * Agents that can use Stockpit today: each one takes a remote MCP server by URL, reads skills.sh skills, or both.
 * Logos are the official marks (Simple Icons, or the brand's own site or repo). Each links to setup in /docs.
 */
const AGENTS: [string, string][] = [
  ['Claude Code', 'claude.svg'],
  ['Claude Desktop', 'claude.svg'],
  ['ChatGPT', 'openai.svg'],
  ['Codex', 'openai.svg'],
  ['Cursor', 'cursor.svg'],
  ['Windsurf', 'windsurf.svg'],
  ['GitHub Copilot', 'github-copilot.svg'],
  ['Gemini CLI', 'gemini.svg'],
  ['Zed', 'zed.svg'],
  ['Warp', 'warp.svg'],
  ['JetBrains AI', 'jetbrains.svg'],
  ['Cline', 'cline.svg'],
  ['Goose', 'goose.svg'],
  ['OpenCode', 'opencode.svg'],
  ['Hermes Agent', 'hermes-agent.png'],
  ['n8n', 'n8n.svg'],
  ['skills.sh', 'skills-sh.png'],
]

export const WORKS_WITH = AGENTS.map(([name, file]) => ({ name, logo: `/logos/${file}`, href: '/docs#docs-connect' }))

export const TOOLS: [string, string][] = [
  ['list_stock_markets', 'Every stock perp: price, 24h change, volume, open interest, yearly funding.'],
  ['get_funding_history', 'The funding one market charged each hour on Lighter or Hyperliquid, with the yearly average, low and high.'],
  ['compare_funding', 'Funding on Lighter and Hyperliquid side by side, for every stock on both.'],
  ['get_account', 'One Lighter account: equity, free margin, positions and how far each is from liquidation.'],
]
