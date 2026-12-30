import test from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULT_CONFIG, resolveConfig } from '../src/host/config.js'
import {
  beijingClock,
  costStateVersion,
  isPeakTime,
} from '../src/host/cost.js'
import { createCostProjectionDefinition } from '../src/host/cost-projection.js'

/** Epoch milliseconds for a Beijing wall-clock time. */
function beijingTime(year, month, day, hour, minute = 0) {
  return Date.UTC(year, month - 1, day, hour - 8, minute)
}

function makeEvent(type, time, data) {
  return { type, time, data, seq: 1 }
}

function routeData(provider, model) {
  return { header: { config: { provider, model } } }
}

function messageData(turn, step, usage, provider, model) {
  return {
    turn,
    step,
    usage,
    message: { source: { provider, model } },
    stream: [],
  }
}

const FLASH_USAGE = {
  inputTokens: 1_000_000,
  outputTokens: 1_000_000,
  cacheReadTokens: 1_000_000,
  cacheWriteTokens: 0,
}

test('cost defaults, currency tables, overrides, and validation', () => {
  assert.equal(DEFAULT_CONFIG.cost.currency, 'CNY')
  assert.deepEqual(DEFAULT_CONFIG.cost.pricing['deepseek-flash'], {
    cacheHit: 0.02,
    cacheMiss: 1,
    output: 4,
  })
  assert.equal(DEFAULT_CONFIG.cost.peakMultiplier, 2)
  assert.ok(DEFAULT_CONFIG.cost.holidays.includes('2026-10-01'))

  const usd = resolveConfig({ cost: { currency: 'USD' } })
  assert.deepEqual(usd.cost.pricing['deepseek-v4-pro'], {
    cacheHit: 0.022,
    cacheMiss: 0.66,
    output: 1.98,
  })

  const custom = resolveConfig({
    cost: {
      currency: 'CNY',
      pricing: {
        'deepseek-flash': { cacheHit: 0.01, cacheMiss: 0.5, output: 2 },
        'other-model': { cacheHit: 1, cacheMiss: 2, output: 3 },
      },
      peakMultiplier: 1.5,
      holidays: ['2026-01-05'],
    },
  })
  assert.equal(custom.cost.pricing['deepseek-flash'].output, 2)
  assert.equal(custom.cost.pricing['deepseek-v4-pro'].output, 13.5)
  assert.equal(custom.cost.pricing['other-model'].cacheHit, 1)
  assert.equal(custom.cost.peakMultiplier, 1.5)
  assert.deepEqual([...custom.cost.holidays], ['2026-01-05'])

  assert.throws(() => resolveConfig({ cost: 'nope' }), /"cost" must be an object/)
  assert.throws(() => resolveConfig({ cost: { currency: 'EUR' } }), /cost\.currency/)
  assert.throws(() => resolveConfig({ cost: { unknown: 1 } }), /cost\.unknown/)
  assert.throws(() => resolveConfig({
    cost: { pricing: { 'deepseek-flash': { cacheHit: -1, cacheMiss: 1, output: 1 } } },
  }), /non-negative number/)
  assert.throws(() => resolveConfig({
    cost: { pricing: { 'deepseek-flash': { cacheHit: 0.02 } } },
  }), /cacheMiss.*non-negative number/)
  assert.throws(() => resolveConfig({ cost: { peakMultiplier: 0.5 } }), />= 1/)
  assert.throws(() => resolveConfig({ cost: { holidays: ['2026/01/01'] } }), /YYYY-MM-DD/)
})

test('Beijing peak windows, weekends, and holidays', () => {
  assert.equal(isPeakTime(beijingTime(2026, 12, 29, 9, 0)), true)
  assert.equal(isPeakTime(beijingTime(2026, 12, 29, 11, 59)), true)
  assert.equal(isPeakTime(beijingTime(2026, 12, 29, 12, 0)), false)
  assert.equal(isPeakTime(beijingTime(2026, 12, 29, 13, 59)), false)
  assert.equal(isPeakTime(beijingTime(2026, 12, 29, 14, 0)), true)
  assert.equal(isPeakTime(beijingTime(2026, 12, 29, 17, 59)), true)
  assert.equal(isPeakTime(beijingTime(2026, 12, 29, 18, 0)), false)
  assert.equal(isPeakTime(beijingTime(2026, 12, 26, 10, 0)), false)
  assert.equal(isPeakTime(beijingTime(2026, 10, 1, 10, 0)), false)
  assert.equal(isPeakTime(beijingTime(2027, 6, 9, 10, 0)), false)
  assert.equal(isPeakTime(beijingTime(2027, 6, 10, 10, 0)), true)

  const clock = beijingClock(Date.UTC(2026, 11, 29, 16, 0))
  assert.equal(clock.date, '2026-12-30')
  assert.equal(clock.hour, 0)
})

test('starterCost prices peak and off-peak samples and keeps view references stable', () => {
  const settings = resolveConfig(undefined)
  const definition = createCostProjectionDefinition(settings.cost)
  assert.equal(definition.key, 'starterCost')
  assert.equal(definition.stateVersion, costStateVersion(settings.cost))
  assert.equal(definition.wire.summary, false)

  let state = definition.init()
  assert.deepEqual(state.view, { amount: 0, currency: 'CNY', pricedTokens: 0, unpricedTokens: 0 })
  assert.equal(definition.stateSchema.parse(state), state)
  assert.equal(definition.wire.viewSchema.parse(state.view), state.view)
  assert.throws(() => definition.wire.viewSchema.parse({
    amount: -1, currency: 'CNY', pricedTokens: 0, unpricedTokens: 0,
  }), /view\.amount/)

  const peak = beijingTime(2026, 12, 29, 10, 0)
  state = definition.apply(state, makeEvent('request/header', peak,
    routeData('deepseek-account', 'deepseek-flash')))
  const initialView = state.view

  const changedRoute = definition.apply(state, makeEvent('request/context', peak, {
    provider: 'deepseek-account',
    model: 'deepseek-v4-pro',
  }))
  assert.equal(changedRoute.view, initialView)
  assert.deepEqual(changedRoute.route, { provider: 'deepseek-account', model: 'deepseek-v4-pro' })
  state = definition.apply(changedRoute, makeEvent('request/context', peak, {
    provider: 'deepseek-account',
    model: 'deepseek-flash',
  }))

  state = definition.apply(state, makeEvent('assistant/message', peak,
    messageData(1, 1, FLASH_USAGE, 'deepseek-account', 'deepseek-flash')))
  assert.equal(state.amount, 10.04)
  assert.equal(state.pricedTokens, 3_000_000)
  assert.equal(state.unpricedTokens, 0)
  assert.deepEqual(state.view, {
    amount: 10.04,
    currency: 'CNY',
    pricedTokens: 3_000_000,
    unpricedTokens: 0,
  })

  const offPeak = beijingTime(2026, 12, 29, 12, 0)
  state = definition.apply(state, makeEvent('assistant/message', offPeak,
    messageData(1, 2, FLASH_USAGE, 'deepseek-account', 'deepseek-flash')))
  assert.equal(state.amount, 15.06)
  assert.equal(state.pricedTokens, 6_000_000)
})

test('an attempt is replaced by its same-step settlement', () => {
  const definition = createCostProjectionDefinition(resolveConfig(undefined).cost)
  const time = beijingTime(2026, 12, 29, 10, 0)
  let state = definition.init()
  state = definition.apply(state, makeEvent('request/context', time, {
    provider: 'deepseek-account',
    model: 'deepseek-flash',
  }))

  const attemptUsage = { inputTokens: 500_000, outputTokens: 200_000 }
  state = definition.apply(state, makeEvent('assistant/attempt', time, {
    turn: 1,
    step: 1,
    stream: [{
      type: 'chunk',
      time,
      chunk: { type: 'usage', usage: attemptUsage },
    }],
  }))
  assert.equal(state.amount, 2.6)
  assert.ok(state.last !== null)

  const messageUsage = { inputTokens: 1_000_000, outputTokens: 500_000 }
  state = definition.apply(state, makeEvent('assistant/message', time,
    messageData(1, 1, messageUsage, 'deepseek-account', 'deepseek-flash')))
  assert.equal(state.amount, 6)
  assert.equal(state.pricedTokens, 1_500_000)
  assert.equal(state.unpricedTokens, 0)
})

test('a finished attempt and a retried step accumulate instead of replacing', () => {
  const definition = createCostProjectionDefinition(resolveConfig(undefined).cost)
  const time = beijingTime(2026, 12, 29, 10, 0)
  const attemptUsage = { inputTokens: 500_000, outputTokens: 200_000 }
  const messageUsage = { inputTokens: 1_000_000, outputTokens: 500_000 }
  const base = () => {
    let state = definition.init()
    state = definition.apply(state, makeEvent('request/context', time, {
      provider: 'deepseek-account',
      model: 'deepseek-flash',
    }))
    return state
  }

  let finished = base()
  finished = definition.apply(finished, makeEvent('assistant/attempt', time, {
    turn: 1,
    step: 1,
    stream: [
      { type: 'chunk', time, chunk: { type: 'usage', usage: attemptUsage } },
      { type: 'chunk', time, chunk: { type: 'finish', reason: { kind: 'stop' } } },
    ],
  }))
  assert.equal(finished.last, null)
  assert.equal(finished.amount, 2.6)
  finished = definition.apply(finished, makeEvent('assistant/message', time,
    messageData(1, 1, messageUsage, 'deepseek-account', 'deepseek-flash')))
  assert.equal(finished.amount, 8.6)

  let retried = base()
  retried = definition.apply(retried, makeEvent('assistant/attempt', time, {
    turn: 1,
    step: 1,
    stream: [{ type: 'chunk', time, chunk: { type: 'usage', usage: attemptUsage } }],
  }))
  retried = definition.apply(retried, makeEvent('llm/retry-started', time, { turn: 1, step: 1 }))
  assert.equal(retried.amount, 2.6)
  assert.equal(retried.last, null)
  retried = definition.apply(retried, makeEvent('assistant/message', time,
    messageData(1, 1, messageUsage, 'deepseek-account', 'deepseek-flash')))
  assert.equal(retried.amount, 8.6)
})

test('unpriced routes report tokens separately and config changes fingerprint the state version', () => {
  const definition = createCostProjectionDefinition(resolveConfig(undefined).cost)
  const time = beijingTime(2026, 12, 29, 10, 0)
  let state = definition.init()
  state = definition.apply(state, makeEvent('request/context', time, {
    provider: 'other-provider',
    model: 'unknown-model',
  }))
  state = definition.apply(state, makeEvent('assistant/message', time,
    messageData(1, 1, { inputTokens: 1000, outputTokens: 500 }, 'other-provider', 'unknown-model')))
  assert.equal(state.amount, 0)
  assert.equal(state.pricedTokens, 0)
  assert.equal(state.unpricedTokens, 1500)
  assert.deepEqual(state.view, { amount: 0, currency: 'CNY', pricedTokens: 0, unpricedTokens: 1500 })

  const qualified = resolveConfig({
    cost: {
      pricing: {
        'deepseek-account/deepseek-flash': { cacheHit: 1, cacheMiss: 2, output: 3 },
      },
    },
  })
  const qualifiedDefinition = createCostProjectionDefinition(qualified.cost)
  let qualifiedState = qualifiedDefinition.init()
  qualifiedState = qualifiedDefinition.apply(qualifiedState, makeEvent('request/header', time,
    routeData('deepseek-account', 'deepseek-flash')))
  qualifiedState = qualifiedDefinition.apply(qualifiedState, makeEvent('assistant/message', time,
    messageData(1, 1, { inputTokens: 0, outputTokens: 1_000_000 }, 'deepseek-account', 'deepseek-flash')))
  assert.equal(qualifiedState.amount, 6)

  const usd = resolveConfig({ cost: { currency: 'USD' } })
  assert.notEqual(
    createCostProjectionDefinition(usd.cost).stateVersion,
    definition.stateVersion,
  )
})
