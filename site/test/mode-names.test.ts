// The mode where our server trades by itself is called Autopilot (owner, 15 Dec 2026). The old name may stay only where a
// reader who knew it is told so ("formerly"), never as the name of a button or a mode.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../../', import.meta.url)
const inDir = (dir: string) => readdirSync(new URL(dir, root)).filter((f) => /\.tsx?$/.test(f)).map((f) => dir + f)
const FILES = ['README.md', 'SECURITY.md', 'site/index.html', 'site/public/llms.txt', ...['site/src/pages/', 'site/src/sections/', 'site/src/components/', 'agent/src/'].flatMap(inDir)]

test('the old mode name is gone from the site, the bot and the docs', () => {
  for (const file of FILES) {
    const text = readFileSync(new URL(file, root), 'utf8').replace(/\s+/g, ' ')
    assert.doesNotMatch(text.replace(/formerly "?Run on its own"?/g, ''), /run(ning)? on its own/i, file)
  }
})
