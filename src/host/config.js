/** Constants and configuration handling shared by the Host modules. */
import { DEFAULT_HOLIDAYS, DEFAULT_PRICING } from './cost.js'

export const PLUGIN_ID = '@ricemaster/dsh-session-cost'

const BASE_DEFAULTS = Object.freeze({
  greeting: 'Hello',
  target: 'there',
  signature: '— DSH Plugin Starter',
  includeTimestamp: true,
})

const STRING_FIELDS = ['greeting', 'target', 'signature']
const ALLOWED_FIELDS = new Set([...STRING_FIELDS, 'includeTimestamp', 'cost'])
const COST_FIELDS = new Set(['currency', 'pricing', 'peakMultiplier', 'holidays'])
const PRICE_FIELDS = ['cacheHit', 'cacheMiss', 'output']
const CURRENCIES = new Set(['CNY', 'USD'])
const HOLIDAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolveCostConfig(raw) {
  if (raw === undefined || raw === null) raw = {}
  if (!isRecord(raw)) {
    throw new TypeError(`${PLUGIN_ID}: config field "cost" must be an object`)
  }
  for (const key of Object.keys(raw)) {
    if (!COST_FIELDS.has(key)) {
      throw new TypeError(`${PLUGIN_ID}: unknown config field "cost.${key}"`)
    }
  }

  const currency = raw.currency ?? 'CNY'
  if (!CURRENCIES.has(currency)) {
    throw new TypeError(`${PLUGIN_ID}: config field "cost.currency" must be "CNY" or "USD"`)
  }

  const pricing = {}
  for (const [model, rate] of Object.entries(DEFAULT_PRICING[currency])) {
    pricing[model] = { ...rate }
  }
  if (raw.pricing !== undefined) {
    if (!isRecord(raw.pricing)) {
      throw new TypeError(`${PLUGIN_ID}: config field "cost.pricing" must be an object`)
    }
    for (const [rawModel, rawRate] of Object.entries(raw.pricing)) {
      const model = rawModel.trim()
      if (model === '') {
        throw new TypeError(`${PLUGIN_ID}: config field "cost.pricing" has an empty model name`)
      }
      if (!isRecord(rawRate)) {
        throw new TypeError(`${PLUGIN_ID}: config field "cost.pricing.${model}" must be an object`)
      }
      for (const key of Object.keys(rawRate)) {
        if (!PRICE_FIELDS.includes(key)) {
          throw new TypeError(`${PLUGIN_ID}: unknown config field "cost.pricing.${model}.${key}"`)
        }
      }
      for (const field of PRICE_FIELDS) {
        const value = rawRate[field]
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
          throw new TypeError(`${PLUGIN_ID}: config field "cost.pricing.${model}.${field}" must be a non-negative number`)
        }
      }
      pricing[model] = {
        cacheHit: rawRate.cacheHit,
        cacheMiss: rawRate.cacheMiss,
        output: rawRate.output,
      }
    }
  }
  for (const model of Object.keys(pricing)) pricing[model] = Object.freeze(pricing[model])
  Object.freeze(pricing)

  const peakMultiplier = raw.peakMultiplier ?? 2
  if (typeof peakMultiplier !== 'number' || !Number.isFinite(peakMultiplier) || peakMultiplier < 1) {
    throw new TypeError(`${PLUGIN_ID}: config field "cost.peakMultiplier" must be a number >= 1`)
  }

  let holidays
  if (raw.holidays === undefined) {
    holidays = [...DEFAULT_HOLIDAYS]
  } else {
    if (!Array.isArray(raw.holidays)) {
      throw new TypeError(`${PLUGIN_ID}: config field "cost.holidays" must be an array of YYYY-MM-DD strings`)
    }
    for (const day of raw.holidays) {
      if (typeof day !== 'string' || !HOLIDAY_PATTERN.test(day)) {
        throw new TypeError(`${PLUGIN_ID}: config field "cost.holidays" must contain YYYY-MM-DD strings`)
      }
    }
    holidays = [...new Set(raw.holidays)]
  }
  Object.freeze(holidays)

  return Object.freeze({ currency, pricing, peakMultiplier, holidays })
}

/**
 * Merge a row's raw config with the defaults and validate the result.
 * Unknown keys are rejected so typos fail while the plugin loads instead of
 * being silently ignored.
 * @param {unknown} raw
 * @returns {Readonly<{ greeting: string, target: string, signature: string, includeTimestamp: boolean, cost: Readonly<{ currency: string, pricing: Readonly<Record<string, Readonly<{ cacheHit: number, cacheMiss: number, output: number }>>>, peakMultiplier: number, holidays: readonly string[] }> }>}
 */
export function resolveConfig(raw) {
  if (raw === undefined || raw === null) raw = {}
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError(`${PLUGIN_ID}: config must be an object`)
  }

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_FIELDS.has(key)) {
      throw new TypeError(`${PLUGIN_ID}: unknown config field "${key}"`)
    }
  }

  const merged = { ...BASE_DEFAULTS }

  for (const field of STRING_FIELDS) {
    const value = raw[field]
    if (value === undefined) continue
    if (typeof value !== 'string') {
      throw new TypeError(`${PLUGIN_ID}: config field "${field}" must be a string`)
    }
    const trimmed = value.trim()
    if (field !== 'signature' && trimmed === '') {
      throw new TypeError(`${PLUGIN_ID}: config field "${field}" must not be empty`)
    }
    merged[field] = trimmed
  }

  if (raw.includeTimestamp !== undefined) {
    if (typeof raw.includeTimestamp !== 'boolean') {
      throw new TypeError(`${PLUGIN_ID}: config field "includeTimestamp" must be a boolean`)
    }
    merged.includeTimestamp = raw.includeTimestamp
  }

  merged.cost = resolveCostConfig(raw.cost)
  return Object.freeze(merged)
}

/** Resolved defaults used when the plugin row omits a field. */
export const DEFAULT_CONFIG = resolveConfig({})
