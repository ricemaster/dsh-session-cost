/**
 * Shared sample fold for per-session cost projections and the weekly
 * cross-session aggregator. A sample is provisional while it belongs to the
 * latest assistant attempt of a turn/step; the next sample for that step
 * replaces it. The returned amounts let callers update either one running
 * total or date buckets without duplicating the event rules.
 */
import { createCostCalculator } from './cost.js'

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function routeOf(provider, model) {
  if (typeof model !== 'string' || model === '') return null
  return { provider: typeof provider === 'string' ? provider : '', model }
}

function sameRoute(left, right) {
  return left !== null && right !== null
    && left.provider === right.provider && left.model === right.model
}

function bucketsEqual(left, right) {
  return left.uncachedInputTokens === right.uncachedInputTokens
    && left.outputTokens === right.outputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens
}

function bucketsFromUsage(usage) {
  if (!isRecord(usage)) return null
  if (!isNonNegativeNumber(usage.inputTokens) || !isNonNegativeNumber(usage.outputTokens)) return null
  const cacheReadTokens = usage.cacheReadTokens ?? 0
  const cacheWriteTokens = usage.cacheWriteTokens ?? 0
  if (!isNonNegativeNumber(cacheReadTokens) || !isNonNegativeNumber(cacheWriteTokens)) return null
  return {
    uncachedInputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
  }
}

function lastUsageFromStream(stream) {
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record && record.type === 'chunk' && record.chunk && record.chunk.type === 'usage') {
      return record.chunk.usage
    }
  }
  return undefined
}

function hasFinishChunk(stream) {
  if (!Array.isArray(stream)) return false
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record && record.type === 'chunk' && record.chunk && record.chunk.type === 'finish') return true
  }
  return false
}

function usageBucketsOfEvent(event) {
  const data = isRecord(event.data) ? event.data : {}
  if (event.type === 'assistant/message') {
    const direct = bucketsFromUsage(data.usage)
    if (direct !== null) return direct
  }
  return bucketsFromUsage(lastUsageFromStream(data.stream))
}

function sampleOf(amount, pricedTokens, unpricedTokens) {
  return { amount, pricedTokens, unpricedTokens }
}

/**
 * Build the event folder used by both the current-session projection and the
 * weekly aggregator.
 * @param {{ currency: string, pricing: Record<string, unknown>, peakMultiplier: number, holidays: readonly string[] }} costConfig
 */
export function createCostSampleFolder(costConfig) {
  const calculator = createCostCalculator(costConfig)

  /**
   * @param {{ route: { provider: string, model: string } | null, last: object | null }} state
   * @param {any} event
   * @param {{ day?: string, counted?: boolean }} metadata
   */
  function apply(state, event, metadata = {}) {
    const unchanged = { state, added: null, removed: null }
    if (!isRecord(event)) return unchanged

    switch (event.type) {
      case 'request/header': {
        const config = isRecord(event.data) && isRecord(event.data.header) ? event.data.header.config : undefined
        const route = isRecord(config) ? routeOf(config.provider, config.model) : null
        if (route === null || sameRoute(state.route, route)) return unchanged
        return { state: { ...state, route }, added: null, removed: null }
      }
      case 'request/context': {
        const data = isRecord(event.data) ? event.data : {}
        const route = routeOf(data.provider, data.model)
        if (route === null || sameRoute(state.route, route)) return unchanged
        return { state: { ...state, route }, added: null, removed: null }
      }
      case 'llm/retry-started': {
        const last = state.last
        if (last === null || !isRecord(event.data)
          || last.turn !== event.data.turn || last.step !== event.data.step) return unchanged
        // The already-counted sample remains spend; clearing the provisional
        // marker makes the next sample accumulate instead of replacing it.
        return { state: { ...state, last: null }, added: null, removed: null }
      }
      case 'assistant/message':
      case 'assistant/attempt': {
        const data = isRecord(event.data) ? event.data : {}
        if (typeof data.turn !== 'number' || typeof data.step !== 'number') return unchanged
        const buckets = usageBucketsOfEvent(event)
        if (buckets === null) return unchanged

        const previous = state.last !== null
          && state.last.turn === data.turn && state.last.step === data.step
          ? state.last
          : undefined

        const messageSource = event.type === 'assistant/message'
          ? routeOf(data.message?.source?.provider, data.message?.source?.model)
          : null
        const route = messageSource ?? state.route
        const finish = event.type === 'assistant/attempt' && hasFinishChunk(data.stream)

        // Mirror DSH's tokenUsage fold: an attempt's usage is provisional and
        // a later settlement for the same step replaces it.
        if (previous !== undefined && bucketsEqual(previous.buckets, buckets)) {
          if (!finish) return unchanged
          return {
            state: state.last === null ? state : { ...state, last: null },
            added: null,
            removed: null,
          }
        }

        const sample = calculator.priceSample(buckets, route, event.time)
        const nextLast = finish ? null : {
          turn: data.turn,
          step: data.step,
          buckets,
          amount: sample.amount,
          pricedTokens: sample.pricedTokens,
          unpricedTokens: sample.unpricedTokens,
          ...(metadata.day === undefined ? {} : { day: metadata.day }),
          ...(metadata.counted === undefined ? {} : { counted: metadata.counted }),
        }

        return {
          state: {
            ...state,
            route: route ?? state.route,
            last: nextLast,
          },
          added: sampleOf(sample.amount, sample.pricedTokens, sample.unpricedTokens),
          removed: previous === undefined
            ? null
            : {
              ...sampleOf(previous.amount, previous.pricedTokens, previous.unpricedTokens),
              ...(previous.day === undefined ? {} : { day: previous.day }),
              ...(previous.counted === undefined ? {} : { counted: previous.counted }),
            },
        }
      }
      default:
        return unchanged
    }
  }

  return { apply }
}
