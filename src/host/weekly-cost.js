/**
 * Host-side weekly cost aggregation across every Session. Durable session logs
 * are the source of truth; the JSON document at `week-store.js` is a
 * reconstructable cache. The aggregator consumes the same sample fold as the
 * `starterCost` projection, attributes each priced sample to its Beijing
 * calendar day, and skips fork-inherited prefixes so a forked Session does not
 * charge the parent's spend twice.
 */
import { costStateVersion, roundAmount } from './cost.js'
import { createCostSampleFolder } from './cost-fold.js'
import {
  addDateDays,
  beijingDateKey,
  datesFromMondayTo,
  mondayOfDate,
} from './week-time.js'

export const WEEK_DOCUMENT_VERSION = 1
const RETENTION_DAYS = 14
const FLUSH_DELAY_MS = 1500
const FLUSH_RETRY_MS = 5000
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TOKEN_KEYS = ['uncachedInputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens']

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isNonNegativeInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function emptyTracker() {
  return { route: null, last: null }
}

function emptyEntry() {
  return { throughSeq: -1, tracker: emptyTracker() }
}

function emptyBucket() {
  return { amount: 0, pricedTokens: 0, unpricedTokens: 0 }
}

function validDateKey(value) {
  return typeof value === 'string' && DATE_PATTERN.test(value)
}

function validRoute(route) {
  return route === null || (
    isRecord(route)
    && typeof route.provider === 'string'
    && typeof route.model === 'string'
    && route.model !== ''
  )
}

function validBuckets(buckets) {
  return isRecord(buckets) && TOKEN_KEYS.every(key => isNonNegativeNumber(buckets[key]))
}

function validLast(last) {
  if (last === null) return true
  if (!isRecord(last)
    || typeof last.turn !== 'number'
    || typeof last.step !== 'number'
    || !validBuckets(last.buckets)
    || !isNonNegativeNumber(last.amount)
    || !isNonNegativeNumber(last.pricedTokens)
    || !isNonNegativeNumber(last.unpricedTokens)) return false
  if (last.day !== undefined && !validDateKey(last.day)) return false
  if (last.counted !== undefined && typeof last.counted !== 'boolean') return false
  return true
}

function validEntry(entry) {
  return isRecord(entry)
    && Number.isSafeInteger(entry.throughSeq)
    && entry.throughSeq >= -1
    && isRecord(entry.tracker)
    && validRoute(entry.tracker.route)
    && validLast(entry.tracker.last)
}

function validBucket(bucket) {
  return isRecord(bucket)
    && isNonNegativeNumber(bucket.amount)
    && isNonNegativeNumber(bucket.pricedTokens)
    && isNonNegativeNumber(bucket.unpricedTokens)
}

function validStoredDocument(document, pricingVersion) {
  if (!isRecord(document)
    || document.v !== WEEK_DOCUMENT_VERSION
    || document.pricingVersion !== pricingVersion
    || !isRecord(document.sessions)
    || !isRecord(document.days)) return false
  for (const entry of Object.values(document.sessions)) {
    if (!validEntry(entry)) return false
  }
  for (const [day, bucket] of Object.entries(document.days)) {
    if (!validDateKey(day) || !validBucket(bucket)) return false
  }
  return true
}

function roundTokens(value) {
  return Math.max(0, Math.round(value))
}

/**
 * @param {object} options
 * @param {any} options.costConfig resolved config.cost
 * @param {any} options.sessionQuery Host session query service
 * @param {any} options.store adapter from `createWeekStore`
 * @param {() => number} [options.now] clock seam
 * @param {{ warn: (...args: any[]) => void, error: (...args: any[]) => void }} [options.logger]
 */
export function createWeeklyCostTracker({
  costConfig,
  sessionQuery,
  store,
  now = () => Date.now(),
  logger = console,
}) {
  const sampleFolder = createCostSampleFolder(costConfig)
  const pricingVersion = costStateVersion(costConfig)
  const currency = costConfig.currency

  const sessions = new Map()
  const days = new Map()
  const buffered = []
  let phase = 'idle'
  let disposed = false
  let started = false
  let dirty = false
  let updatedAt = now()
  let flushTimer
  let retryTimer
  let flushingPromise
  let readyPromise
  let lastPersistedAt
  let persistenceError

  function today() {
    return beijingDateKey(now())
  }

  function retained(day) {
    if (!validDateKey(day)) return false
    const current = today()
    const oldest = addDateDays(current, -(RETENTION_DAYS - 1))
    return day >= oldest && day <= current
  }

  function pruneDays() {
    const current = today()
    const oldest = addDateDays(current, -(RETENTION_DAYS - 1))
    for (const day of days.keys()) {
      if (!validDateKey(day) || day < oldest || day > current) days.delete(day)
    }
  }

  function adjustDay(day, sample, sign) {
    if (!validDateKey(day) || !retained(day)) return false
    const current = days.get(day)
    if (sign < 0 && current === undefined) return false

    const base = current ?? emptyBucket()
    const amount = Math.max(0, roundAmount(base.amount + sign * sample.amount))
    const pricedTokens = roundTokens(base.pricedTokens + sign * sample.pricedTokens)
    const unpricedTokens = roundTokens(base.unpricedTokens + sign * sample.unpricedTokens)

    if (amount === 0 && pricedTokens === 0 && unpricedTokens === 0) {
      days.delete(day)
    } else {
      days.set(day, { amount, pricedTokens, unpricedTokens })
    }
    return true
  }

  function applyEvent(entry, event, inherited) {
    if (!isRecord(event)) return false
    const day = isNonNegativeNumber(event.time)
      ? beijingDateKey(event.time)
      : beijingDateKey(now())
    const previousTracker = entry.tracker
    const folded = sampleFolder.apply(previousTracker, event, {
      day,
      counted: !inherited,
    })
    entry.tracker = folded.state

    let changed = folded.state !== previousTracker
    if (folded.removed !== null && folded.removed.counted !== false) {
      if (adjustDay(folded.removed.day, folded.removed, -1)) changed = true
    }
    if (folded.added !== null && !inherited) {
      if (adjustDay(day, folded.added, 1)) changed = true
    }
    if (typeof event.seq === 'number' && Number.isFinite(event.seq)) {
      entry.throughSeq = Math.max(entry.throughSeq, event.seq)
    }
    return changed
  }

  function applyLiveEvent(sessionId, event) {
    let entry = sessions.get(sessionId)
    if (entry === undefined) {
      entry = emptyEntry()
      sessions.set(sessionId, entry)
    }
    if (isRecord(event) && typeof event.seq === 'number' && event.seq <= entry.throughSeq) {
      return false
    }
    return applyEvent(entry, event, false)
  }

  function applyBuffered() {
    let changed = false
    for (const item of buffered.splice(0)) {
      if (applyLiveEvent(item.sessionId, item.event)) changed = true
    }
    return changed
  }

  function markDirty() {
    dirty = true
    updatedAt = now()
  }

  function requestFlush(delayMs) {
    if (disposed || !dirty) return
    if (flushTimer !== undefined) clearTimeout(flushTimer)
    flushTimer = setTimeout(() => {
      flushTimer = undefined
      void flushNow()
    }, delayMs)
    flushTimer.unref?.()
  }

  function requestRetry() {
    if (disposed || retryTimer !== undefined) return
    retryTimer = setTimeout(() => {
      retryTimer = undefined
      if (dirty) void flushNow()
    }, FLUSH_RETRY_MS)
    retryTimer.unref?.()
  }

  function serialize() {
    const serializedSessions = {}
    for (const [id, entry] of sessions) {
      const last = entry.tracker.last
      serializedSessions[id] = {
        throughSeq: entry.throughSeq,
        tracker: {
          route: entry.tracker.route === null ? null : { ...entry.tracker.route },
          last: last === null ? null : {
            turn: last.turn,
            step: last.step,
            buckets: { ...last.buckets },
            amount: last.amount,
            pricedTokens: last.pricedTokens,
            unpricedTokens: last.unpricedTokens,
            ...(last.day === undefined ? {} : { day: last.day }),
            ...(last.counted === undefined ? {} : { counted: last.counted }),
          },
        },
      }
    }
    const serializedDays = {}
    for (const [day, bucket] of days) {
      serializedDays[day] = { ...bucket }
    }
    return {
      v: WEEK_DOCUMENT_VERSION,
      pricingVersion,
      currency,
      updatedAt,
      sessions: serializedSessions,
      days: serializedDays,
    }
  }

  async function flushNow() {
    if (flushingPromise !== undefined) return flushingPromise
    flushingPromise = (async () => {
      while (dirty) {
        dirty = false
        const document = serialize()
        try {
          const persisted = await store.save(document)
          if (persisted) {
            lastPersistedAt = now()
            persistenceError = undefined
          }
        } catch (error) {
          dirty = true
          persistenceError = error
          logger.warn('dsh-plugin-starter: weekly cost cache write failed; will retry', error)
          requestRetry()
          break
        }
      }
    })().finally(() => {
      flushingPromise = undefined
    })
    return flushingPromise
  }

  async function loadCache() {
    let document
    try {
      document = await store.load()
    } catch (error) {
      persistenceError = error
      logger.warn('dsh-plugin-starter: weekly cost cache read failed; rebuilding', error)
      return false
    }
    if (!validStoredDocument(document, pricingVersion)) return false

    sessions.clear()
    for (const [id, entry] of Object.entries(document.sessions)) {
      sessions.set(id, {
        throughSeq: entry.throughSeq,
        tracker: {
          route: entry.tracker.route === null ? null : { ...entry.tracker.route },
          last: entry.tracker.last === null ? null : {
            ...entry.tracker.last,
            buckets: { ...entry.tracker.last.buckets },
          },
        },
      })
    }
    days.clear()
    for (const [day, bucket] of Object.entries(document.days)) {
      if (validDateKey(day) && validBucket(bucket)) days.set(day, { ...bucket })
    }
    if (isNonNegativeNumber(document.updatedAt)) updatedAt = document.updatedAt
    pruneDays()
    return true
  }

  async function reconcileSession(sessionId) {
    let snapshot
    try {
      snapshot = await sessionQuery.readSession(sessionId)
    } catch (error) {
      logger.warn(`dsh-plugin-starter: skipped unreadable session ${sessionId}`, error)
      return false
    }
    const events = Array.isArray(snapshot?.events) ? snapshot.events : []
    const lastEvent = events.length > 0 ? events[events.length - 1] : undefined
    const lastSeq = isRecord(lastEvent) && typeof lastEvent.seq === 'number' ? lastEvent.seq : -1

    let entry = sessions.get(sessionId)
    if (entry !== undefined && entry.throughSeq > lastSeq) {
      // The cached checkpoint is ahead of the current log. Its day buckets
      // cannot be adjusted incrementally, so ask the caller for a full rebuild.
      return 'rebuild'
    }
    if (entry === undefined) {
      entry = emptyEntry()
      sessions.set(sessionId, entry)
    }
    const inheritedCount = isNonNegativeInteger(snapshot?.inheritedEventCount)
      ? Math.min(snapshot.inheritedEventCount, events.length)
      : 0

    let changed = false
    for (let index = 0; index < events.length; index += 1) {
      const event = events[index]
      if (!isRecord(event) || typeof event.seq !== 'number' || event.seq <= entry.throughSeq) continue
      if (applyEvent(entry, event, index < inheritedCount)) changed = true
    }
    return changed
  }

  async function reconcileAll() {
    let rebuilt = false
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let records
      try {
        records = await sessionQuery.listSessions()
      } catch (error) {
        logger.warn('dsh-plugin-starter: weekly cost backfill listing failed', error)
        return rebuilt
      }
      if (!Array.isArray(records)) return rebuilt

      const listed = new Set()
      for (const record of records) {
        const id = record?.header?.id
        if (typeof id === 'string' && id !== '') listed.add(id)
      }

      let removed = false
      for (const id of sessions.keys()) {
        if (!listed.has(id)) {
          removed = true
          break
        }
      }
      if (removed) {
        // Deleted Sessions cannot be subtracted from the aggregate safely
        // without their per-day contribution, so rebuild the affected cache.
        sessions.clear()
        days.clear()
        rebuilt = true
      }

      let changed = false
      let restart = false
      for (const id of listed) {
        if (disposed) break
        const result = await reconcileSession(id)
        if (result === 'rebuild') {
          restart = true
          break
        }
        if (result) changed = true
      }
      if (!restart) {
        pruneDays()
        return changed || rebuilt
      }

      sessions.clear()
      days.clear()
      rebuilt = true
    }
    return rebuilt
  }

  async function initialize() {
    let loaded = false
    try {
      loaded = await loadCache()
      const reconciled = await reconcileAll()
      phase = 'ready'
      const bufferedChanged = applyBuffered()
      if (!loaded || reconciled || bufferedChanged) {
        markDirty()
        requestFlush(0)
      }
    } catch (error) {
      logger.warn('dsh-plugin-starter: weekly cost initialization failed', error)
      phase = 'ready'
      const bufferedChanged = applyBuffered()
      if (!loaded || bufferedChanged) {
        markDirty()
        requestFlush(0)
      }
    }
  }

  function start() {
    if (started) return readyPromise
    started = true
    phase = 'loading'
    readyPromise = initialize()
    return readyPromise
  }

  function handleLive(sessionId, event) {
    if (disposed || typeof sessionId !== 'string' || sessionId === '') return
    if (phase !== 'ready') {
      buffered.push({ sessionId, event })
      return
    }
    const changed = applyLiveEvent(sessionId, event)
    if (changed) {
      markDirty()
      requestFlush(FLUSH_DELAY_MS)
    }
    if (isRecord(event) && event.type === 'turn/end') requestFlush(0)
  }

  async function snapshot() {
    if (!started) start()
    await readyPromise
    pruneDays()
    const todayKey = today()
    const weekStart = mondayOfDate(todayKey)
    const total = emptyBucket()
    const weekDays = datesFromMondayTo(todayKey).map(date => {
      const bucket = days.get(date) ?? emptyBucket()
      total.amount = roundAmount(total.amount + bucket.amount)
      total.pricedTokens = roundTokens(total.pricedTokens + bucket.pricedTokens)
      total.unpricedTokens = roundTokens(total.unpricedTokens + bucket.unpricedTokens)
      return {
        date,
        amount: bucket.amount,
        pricedTokens: bucket.pricedTokens,
        unpricedTokens: bucket.unpricedTokens,
      }
    })
    return {
      weekStart,
      today: todayKey,
      currency,
      days: weekDays,
      total,
      updatedAt,
      lastPersistedAt: lastPersistedAt ?? null,
    }
  }

  async function flush() {
    if (!started) start()
    await readyPromise
    if (flushTimer !== undefined) {
      clearTimeout(flushTimer)
      flushTimer = undefined
    }
    await flushNow()
  }

  async function dispose() {
    if (disposed) {
      if (readyPromise !== undefined) await readyPromise.catch(() => undefined)
      return
    }
    disposed = true
    if (flushTimer !== undefined) clearTimeout(flushTimer)
    if (retryTimer !== undefined) clearTimeout(retryTimer)
    flushTimer = undefined
    retryTimer = undefined
    if (readyPromise !== undefined) await readyPromise.catch(() => undefined)
    if (dirty) await flushNow().catch(() => undefined)
    await store.close()
  }

  return {
    start,
    handleLive,
    snapshot,
    flush,
    dispose,
    get persistenceError() { return persistenceError },
  }
}
