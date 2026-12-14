import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// 15 Dec 2026: SECURITY.md, the security page, the home page and index.html still said the key was only in the browser in
// Ask first, while the server had kept a sealed copy in both modes since 4 Dec 2026.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ')

const PAGES = ['../../SECURITY.md', '../src/pages/security-page.tsx', '../src/sections/modes-section.tsx', '../index.html']

for (const path of PAGES) {
  test(`${path} says our server keeps a sealed copy of the agent key in both modes`, () => {
    const text = read(path)
    assert.match(text, /sealed copy/)
    assert.match(text, /in both/)
    assert.doesNotMatch(text, /(key|seed) stays in (your|the user's) browser|KEY LIVES IN|Only in "Run on its own"|In Run on its own our server holds/i)
  })
}
