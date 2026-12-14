// The $STOCKPIT CA setting. Before launch it is empty and nothing shows; on launch day a mistyped address must fail
// here instead of going out on the site.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TOKEN_ADDRESS, TOKEN_LIVE, isAddress, shortAddress, tokenLinks, tokenNoscriptHtml } from '../src/data/stockpit-token.ts'

const CA = '0x39dbed3a2bd333467115de45665cc57f813c4571' // the PONS token, used only to check URL shapes

test('the setting is empty or a full address, and TOKEN_LIVE follows it', () => {
  assert.ok(TOKEN_ADDRESS === '' || isAddress(TOKEN_ADDRESS), `not a contract address: "${TOKEN_ADDRESS}"`)
  assert.equal(TOKEN_LIVE, TOKEN_ADDRESS !== '')
  assert.equal(isAddress(CA.slice(0, -1)), false)
  assert.equal(isAddress(` ${CA}`), false)
})

test('short form keeps 0x + 4 and the last 4; every link carries the address', () => {
  assert.equal(shortAddress('0x8e04abcdef0123456789abcdef0123456789681f'), '0x8e04…681f')
  const links = tokenLinks(CA)
  assert.deepEqual(links.map(([n]) => n), ['Blockscout', 'GeckoTerminal', 'Pons'])
  for (const [, href] of links) assert.ok(href.startsWith('https://') && href.endsWith(CA), href)
})

test('static HTML: nothing before launch, the full address and links after', () => {
  assert.equal(tokenNoscriptHtml(''), '')
  assert.equal(tokenNoscriptHtml('0x123'), '')
  const html = tokenNoscriptHtml(CA)
  assert.ok(html.includes(`<code>${CA}</code>`))
  assert.ok(html.includes('$STOCKPIT'))
  assert.ok(html.includes('href="/token"'))
  for (const [, href] of tokenLinks(CA)) assert.ok(html.includes(`href="${href}"`))
})
