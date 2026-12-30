import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

import { DEFAULT_CONFIG, resolveConfig } from '../src/host/config.js'
import { createStarterTool, TOOL_NAME } from '../src/host/tool.js'

const PACKAGE_NAME = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).name

test('resolveConfig fills defaults and trims overrides', () => {
  assert.deepEqual(resolveConfig(undefined), DEFAULT_CONFIG)
  const settings = resolveConfig({
    greeting: '  Hi  ',
    target: ' Ada ',
    signature: '  — test  ',
    includeTimestamp: false,
  })
  assert.deepEqual(settings, {
    greeting: 'Hi',
    target: 'Ada',
    signature: '— test',
    includeTimestamp: false,
    cost: DEFAULT_CONFIG.cost,
  })
  assert.ok(Object.isFrozen(settings))
})

test('resolveConfig rejects invalid values and unknown fields', () => {
  assert.throws(() => resolveConfig('nope'), /config must be an object/)
  assert.throws(() => resolveConfig([]), /config must be an object/)
  assert.throws(() => resolveConfig({ greeting: 1 }), /"greeting" must be a string/)
  assert.throws(() => resolveConfig({ target: '   ' }), /"target" must not be empty/)
  assert.throws(() => resolveConfig({ includeTimestamp: 'yes' }), /"includeTimestamp" must be a boolean/)
  assert.throws(() => resolveConfig({ greetingg: 'typo' }), /unknown config field "greetingg"/)
  assert.equal(resolveConfig({ signature: '' }).signature, '')
})

test('starter_hello returns a canonical greeting value', async () => {
  const settings = resolveConfig({ greeting: 'Hi', target: 'there' })
  const fixed = new Date('2026-01-02T03:04:05.000Z')
  const tool = createStarterTool(settings, { now: () => fixed })

  assert.equal(tool.name, TOOL_NAME)
  assert.equal(tool.parameters.properties.name.type, 'string')
  assert.equal(tool.parameters.properties.name.maxLength, 80)
  assert.equal(tool.parameters.additionalProperties, false)

  const value = await tool.execute({ name: '  Ada  ' }, { signal: new AbortController().signal })
  assert.deepEqual(value, {
    plugin: PACKAGE_NAME,
    greeting: 'Hi',
    target: 'Ada',
    signature: DEFAULT_CONFIG.signature,
    generatedAt: fixed.toISOString(),
  })

  const content = tool.output.render({ name: 'Ada' }, value)
  assert.deepEqual(content, [{
    type: 'text',
    text: `Hi, Ada!\n${DEFAULT_CONFIG.signature}\nGenerated at ${fixed.toISOString()}`,
  }])
})

test('starter_hello falls back to the configured target and can hide timestamps', async () => {
  const settings = resolveConfig({ greeting: 'Hello', target: 'team', includeTimestamp: false, signature: '' })
  const tool = createStarterTool(settings, { now: () => new Date('2026-01-02T03:04:05.000Z') })
  const value = await tool.execute({}, { signal: new AbortController().signal })
  assert.equal(value.target, 'team')
  assert.deepEqual(tool.output.render({}, value), [{ type: 'text', text: 'Hello, team!' }])
  assert.equal((await tool.execute({ name: '   ' }, { signal: new AbortController().signal })).target, 'team')
})

test('starter_hello validates raw arguments and honors abort', async () => {
  const tool = createStarterTool(resolveConfig(undefined))
  const signal = new AbortController().signal

  await assert.rejects(() => tool.execute(null, { signal }), /arguments must be an object/)
  await assert.rejects(() => tool.execute({ name: 42 }, { signal }), /"name" must be a string/)
  await assert.rejects(() => tool.execute({ other: 'x' }, { signal }), /unknown argument "other"/)
  await assert.rejects(() => tool.execute({ name: 'x'.repeat(81) }, { signal }), /at most 80 characters/)

  const aborted = new AbortController()
  aborted.abort()
  await assert.rejects(() => tool.execute({}, { signal: aborted.signal }), { name: 'AbortError' })
})
