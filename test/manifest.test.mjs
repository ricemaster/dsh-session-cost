import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { validateBundle } from '../scripts/validate.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

test('bundle manifest, patch, locales, icon, and runtime files are valid', () => {
  assert.deepEqual(validateBundle(ROOT), [])
})

test('localized plugin titles describe cost and weekly statistics', () => {
  const zh = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale', 'zh.json'), 'utf8'))
  const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale', 'en.json'), 'utf8'))
  assert.equal(zh.meta.title, '会话费用与本周统计')
  assert.equal(en.meta.title, 'Session cost & weekly stats')
})

test('package is publishable under the documented npm name', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.name, '@ricemaster/dsh-session-cost')
  assert.notEqual(pkg.private, true)
  assert.equal(pkg.publishConfig?.access, 'public')
  assert.equal(pkg.scripts?.prepublishOnly, 'npm run check')
})
