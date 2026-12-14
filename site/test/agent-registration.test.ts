import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const pub = new URL('../public/', import.meta.url)
const file = JSON.parse(readFileSync(new URL('agent-registration.json', pub), 'utf8'))

test('ERC-8004 registration file has the fields the standard requires', () => {
  assert.equal(file.type, 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1')
  for (const key of ['name', 'description', 'image']) assert.ok(file[key], key)
  assert.ok(existsSync(new URL(file.image.replace('https://stockpit.pro/', ''), pub)), 'the image is on the site')
  for (const s of file.services) assert.match(s.endpoint, /^https:\/\/(stockpit\.pro|github\.com\/Stockpit)\//)
})

// Empty until the owner registers; then one entry in the Identity Registry on Robinhood Chain (4663).
test('any registration points at the registry on Robinhood Chain', () => {
  for (const r of file.registrations) {
    assert.ok(Number.isInteger(r.agentId))
    assert.equal(r.agentRegistry, 'eip155:4663:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432')
  }
})
