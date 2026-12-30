import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

import { validateBundle } from '../scripts/validate.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

test('bundle manifest, patch, locales, icon, and runtime files are valid', () => {
  assert.deepEqual(validateBundle(ROOT), [])
})
