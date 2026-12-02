// How someone points their own AI agent at Stockpit. One list, used by the landing page and /docs, so both always show
// the same commands. The skill file is skills/stockpit/SKILL.md in the public repo, also served at /SKILL.md.

/** The site's public address. Change it here, in skills/stockpit/SKILL.md and public/llms.txt on domain day. */
export const SITE_URL = 'https://stockpit-49n.pages.dev'
export const MCP_URL = `${SITE_URL}/mcp`
export const REPO = 'Stockpit/stockpit-app'
export const REPO_URL = `https://github.com/${REPO}`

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

/** The agents people use, with their official logos; each links to its setup in /docs. */
export const WORKS_WITH = [
  { name: 'Claude Code', logo: '/logos/claude.svg', href: '/docs#docs-connect' },
  { name: 'Cursor', logo: '/logos/cursor.svg', href: '/docs#docs-connect' },
  { name: 'Hermes Agent', logo: '/logos/hermes-agent.png', href: '/docs#docs-connect' },
  { name: 'skills.sh', logo: '/logos/skills-sh.png', href: '/docs#docs-connect' },
]

export const TOOLS: [string, string][] = [
  ['list_stock_markets', 'Every stock perp: price, 24h change, volume, open interest, yearly funding.'],
  ['get_funding_history', 'The funding one market charged each hour, with the yearly average, low and high.'],
  ['get_account', 'One Lighter account: equity, free margin, positions and how far each is from liquidation.'],
]
