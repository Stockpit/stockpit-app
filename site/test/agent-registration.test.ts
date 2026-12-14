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

// Registered 14 Dec 2026 in the Identity Registry on Robinhood Chain (4663), tx 0x503ecef5…14f1.
test('the registration is agent #26989 in the registry on Robinhood Chain', () => {
  assert.deepEqual(file.registrations, [
    { agentId: 26989, agentRegistry: 'eip155:4663:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432' },
  ])
})
