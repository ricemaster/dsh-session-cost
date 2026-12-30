/**
 * Estimated model cost helpers.
 * Prices are per 1,000,000 tokens, off-peak, in costConfig.currency.
 * Official DeepSeek list prices checked 2026-12-29:
 * https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
 */

export const COST_FOLD_VERSION = 1

export const DEFAULT_PRICING = Object.freeze({
  CNY: Object.freeze({
    'deepseek-flash': Object.freeze({ cacheHit: 0.02, cacheMiss: 1, output: 4 }),
    'deepseek-v4-pro': Object.freeze({ cacheHit: 0.15, cacheMiss: 4.5, output: 13.5 }),
  }),
  USD: Object.freeze({
    'deepseek-flash': Object.freeze({ cacheHit: 0.003, cacheMiss: 0.15, output: 0.6 }),
    'deepseek-v4-pro': Object.freeze({ cacheHit: 0.022, cacheMiss: 0.66, output: 1.98 }),
  }),
})

/**
 * Weekdays that are Chinese public holidays. Weekends are always off-peak and
 * need no entry. The default covers the official 2026-2027 schedules; assign
 * cost.holidays in the plugin config to extend or replace it.
 */
export const DEFAULT_HOLIDAYS = Object.freeze([
  '2026-01-01', '2026-01-02',
  '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-23',
  '2026-04-06',
  '2026-05-01', '2026-05-04', '2026-05-05',
  '2026-06-19',
  '2026-09-25',
  '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07',
  '2027-01-01',
  '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12',
  '2027-04-05',
  '2027-05-03', '2027-05-04', '2027-05-05',
  '2027-06-09',
  '2027-09-15',
  '2027-10-01', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07',
])

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
const TOKENS_PER_PRICE_UNIT = 1_000_000

function pad2(value) {
  return String(value).padStart(2, '0')
}

/**
 * Beijing wall-clock fields for one epoch millisecond timestamp.
 * @param {number} timeMs
 */
export function beijingClock(timeMs) {
  const shifted = new Date(timeMs + BEIJING_OFFSET_MS)
  return {
    date: `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`,
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
  }
}

/**
 * Official DeepSeek peak rule: Beijing time, Monday-Friday, 09:00-12:00 and
 * 14:00-18:00, excluding Chinese public holidays.
 * @param {number} timeMs
 * @param {Iterable<string> | Set<string>} [holidays]
 */
export function isPeakTime(timeMs, holidays = DEFAULT_HOLIDAYS) {
  if (!Number.isFinite(timeMs)) return false
  const { date, weekday, hour } = beijingClock(timeMs)
  if (weekday === 0 || weekday === 6) return false
  const holidaySet = holidays instanceof Set ? holidays : new Set(holidays)
  if (holidaySet.has(date)) return false
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)
}

/** Keep accumulated estimates stable through replacement arithmetic. */
export function roundAmount(value) {
  return Math.round((value + Number.EPSILON) * 1e10) / 1e10
}

/**
 * Find the price for a provider/model route. A qualified "provider/model"
 * override wins; otherwise the model id is looked up directly.
 */
export function priceForRoute(costConfig, route) {
  if (route === null || typeof route !== 'object') return null
  const provider = typeof route.provider === 'string' ? route.provider : ''
  const model = typeof route.model === 'string' ? route.model : ''
  if (model === '') return null
  if (provider !== '') {
    const qualified = `${provider}/${model}`
    if (Object.hasOwn(costConfig.pricing, qualified)) return costConfig.pricing[qualified]
  }
  return Object.hasOwn(costConfig.pricing, model) ? costConfig.pricing[model] : null
}

/**
 * Build the pure token-to-money calculator for one resolved cost config.
 * cacheWriteTokens has no separate DeepSeek list price and is charged at the
 * cache-miss input rate. Reasoning tokens are part of outputTokens.
 */
export function createCostCalculator(costConfig) {
  const holidaySet = new Set(costConfig.holidays)

  return {
    /**
     * @param {{ uncachedInputTokens: number, outputTokens: number, cacheReadTokens: number, cacheWriteTokens: number }} buckets
     * @param {{ provider: string, model: string } | null} route
     * @param {number} timeMs
     * @returns {{ amount: number, pricedTokens: number, unpricedTokens: number }}
     */
    priceSample(buckets, route, timeMs) {
      const tokens = buckets.uncachedInputTokens + buckets.outputTokens
        + buckets.cacheReadTokens + buckets.cacheWriteTokens
      const price = priceForRoute(costConfig, route)
      if (price === null) return { amount: 0, pricedTokens: 0, unpricedTokens: tokens }

      const multiplier = isPeakTime(timeMs, holidaySet) ? costConfig.peakMultiplier : 1
      const amount = roundAmount((
        (buckets.uncachedInputTokens + buckets.cacheWriteTokens) * price.cacheMiss * multiplier
        + buckets.cacheReadTokens * price.cacheHit * multiplier
        + buckets.outputTokens * price.output * multiplier
      ) / TOKENS_PER_PRICE_UNIT)

      return { amount, pricedTokens: tokens, unpricedTokens: 0 }
    },
  }
}

/**
 * Persisted projection state depends on the price table and schedule, so the
 * state version is a fingerprint of the resolved cost config. Changing prices
 * invalidates old checkpoints instead of continuing old totals.
 */
export function costStateVersion(costConfig) {
  const pricing = {}
  for (const key of Object.keys(costConfig.pricing).sort()) {
    const rate = costConfig.pricing[key]
    pricing[key] = { cacheHit: rate.cacheHit, cacheMiss: rate.cacheMiss, output: rate.output }
  }
  const payload = JSON.stringify({
    fold: COST_FOLD_VERSION,
    currency: costConfig.currency,
    pricing,
    peakMultiplier: costConfig.peakMultiplier,
    holidays: [...costConfig.holidays].sort(),
  })

  let hash = 0x811c9dc5
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}
