/**
 * The starterCost session projection estimates model spend from durable
 * assistant usage. It tracks the active model route from request/header,
 * request/context, and assistant message metadata so each sample is priced at
 * the route and event time that produced it.
 */
import { createSchema } from './schema.js'
import { costStateVersion, roundAmount } from './cost.js'
import { createCostSampleFolder } from './cost-fold.js'

const PROJECTION_KEY = 'starterCost'

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function validateRoute(route, label) {
  if (route === null) return
  if (!isRecord(route) || typeof route.provider !== 'string' || typeof route.model !== 'string' || route.model === '') {
    throw new TypeError(`${PROJECTION_KEY}: ${label} must be null or { provider, model }`)
  }
}

function validateTokens(value, label) {
  if (!isNonNegativeNumber(value)) throw new TypeError(`${PROJECTION_KEY}: ${label} must be a non-negative number`)
}

function validateView(view) {
  if (!isRecord(view)) throw new TypeError(`${PROJECTION_KEY}: view must be an object`)
  if (typeof view.currency !== 'string' || view.currency === '') {
    throw new TypeError(`${PROJECTION_KEY}: view.currency must be a non-empty string`)
  }
  validateTokens(view.amount, 'view.amount')
  validateTokens(view.pricedTokens, 'view.pricedTokens')
  validateTokens(view.unpricedTokens, 'view.unpricedTokens')
  return view
}

function validateBuckets(buckets, label) {
  if (!isRecord(buckets)) throw new TypeError(`${PROJECTION_KEY}: ${label} must be an object`)
  for (const key of ['uncachedInputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens']) {
    validateTokens(buckets[key], `${label}.${key}`)
  }
}

function validateState(state) {
  if (!isRecord(state)) throw new TypeError(`${PROJECTION_KEY}: state must be an object`)
  validateTokens(state.amount, 'state.amount')
  validateTokens(state.pricedTokens, 'state.pricedTokens')
  validateTokens(state.unpricedTokens, 'state.unpricedTokens')
  validateRoute(state.route, 'state.route')
  if (state.last !== null) {
    if (!isRecord(state.last)) throw new TypeError(`${PROJECTION_KEY}: state.last must be null or an object`)
    if (typeof state.last.turn !== 'number' || typeof state.last.step !== 'number') {
      throw new TypeError(`${PROJECTION_KEY}: state.last must carry turn and step`)
    }
    validateBuckets(state.last.buckets, 'state.last.buckets')
    validateTokens(state.last.amount, 'state.last.amount')
    validateTokens(state.last.pricedTokens, 'state.last.pricedTokens')
    validateTokens(state.last.unpricedTokens, 'state.last.unpricedTokens')
  }
  validateView(state.view)
  return state
}

function makeView(currency, amount, pricedTokens, unpricedTokens) {
  return { amount, currency, pricedTokens, unpricedTokens }
}

/**
 * Build the `starterCost` projection unit for one resolved cost config.
 * @param {{ currency: string, pricing: Record<string, { cacheHit: number, cacheMiss: number, output: number }>, peakMultiplier: number, holidays: readonly string[] }} costConfig
 */
export function createCostProjectionDefinition(costConfig) {
  const sampleFolder = createCostSampleFolder(costConfig)
  const stateVersion = costStateVersion(costConfig)
  const stateSchema = createSchema(validateState)
  const viewSchema = createSchema(validateView)

  return {
    key: PROJECTION_KEY,
    stateVersion,
    stateSchema,
    init() {
      return {
        amount: 0,
        pricedTokens: 0,
        unpricedTokens: 0,
        route: null,
        last: null,
        view: makeView(costConfig.currency, 0, 0, 0),
      }
    },
    apply(state, event) {
      const folded = sampleFolder.apply(state, event)
      if (folded.state === state) return state

      const sampleChanged = folded.added !== null || folded.removed !== null
      if (!sampleChanged) {
        return {
          ...state,
          route: folded.state.route,
          last: folded.state.last,
        }
      }

      const amount = Math.max(0, roundAmount(
        state.amount - (folded.removed?.amount ?? 0) + (folded.added?.amount ?? 0),
      ))
      const pricedTokens = Math.max(0,
        state.pricedTokens - (folded.removed?.pricedTokens ?? 0) + (folded.added?.pricedTokens ?? 0))
      const unpricedTokens = Math.max(0,
        state.unpricedTokens - (folded.removed?.unpricedTokens ?? 0) + (folded.added?.unpricedTokens ?? 0))

      return {
        ...state,
        amount,
        pricedTokens,
        unpricedTokens,
        route: folded.state.route,
        last: folded.state.last,
        view: makeView(costConfig.currency, amount, pricedTokens, unpricedTokens),
      }
    },
    wire: {
      viewSchema,
      view: state => state.view,
      summary: false,
    },
  }
}
