import test from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULT_CONFIG, resolveConfig } from '../src/host/config.js'
import { costStateVersion, createCostCalculator, roundAmount } from '../src/host/cost.js'
import { createWeeklyCostTracker } from '../src/host/weekly-cost.js'
import { createWeekStore } from '../src/host/week-store.js'
import {
  StarterCostRemote,
  STARTER_COST_REMOTE_NAMESPACE,
  STARTER_COST_REMOTE_SERVICE,
} from '../src/host/weekly-remote.js'
import {
  beijingDateKey,
  datesFromMondayTo,
  mondayOfDate,
} from '../src/host/week-time.js'

const quiet = { warn() {}, error() {} }

function beijingTime(year, month, day, hour, minute = 0) {
  return Date.UTC(year, month - 1, day, hour - 8, minute)
}

function makeEvent(type, time, data, seq) {
  return { type, time, data, seq }
}

function messageData(turn, step, usage, provider = 'deepseek-account', model = 'deepseek-flash') {
  return {
    turn,
    step,
    usage,
    message: { source: { provider, model } },
    stream: [],
  }
}

function costFor(usage, time, costConfig = DEFAULT_CONFIG.cost, model = 'deepseek-flash') {
  const calculator = createCostCalculator(costConfig)
  const buckets = {
    uncachedInputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
    cacheReadTokens: usage.cacheReadTokens ?? 0,
    cacheWriteTokens: usage.cacheWriteTokens ?? 0,
  }
  return calculator.priceSample(buckets, { provider: 'deepseek-account', model }, time)
}

function sumCost(samples) {
  let amount = 0
  for (const sample of samples) amount = roundAmount(amount + sample.amount)
  return amount
}

function createQuery(sessions) {
  const byId = new Map(sessions.map(session => [session.id, session]))
  return {
    async listSessions() {
      return [...byId.values()].map(session => ({
        header: {
          id: session.id,
          createdAt: 0,
          isSeeded: false,
          ...(session.origin === undefined ? {} : { origin: session.origin }),
        },
        live: false,
        persisted: true,
      }))
    },
    async readSession(id) {
      const session = byId.get(id)
      if (session === undefined) throw new Error(`missing session ${id}`)
      return {
        session: { id },
        inheritedEventCount: session.inheritedEventCount ?? 0,
        events: structuredClone(session.events),
      }
    },
  }
}

function createMemoryStore(document = null) {
  return {
    document,
    saves: 0,
    closed: false,
    async load() {
      return this.document === null ? null : structuredClone(this.document)
    },
    async save(value) {
      this.document = structuredClone(value)
      this.saves += 1
      return true
    },
    async close() {
      this.closed = true
    },
  }
}

test('Beijing calendar helpers choose a Monday-to-today week', () => {
  const wednesday = beijingTime(2026, 12, 30, 23, 59)
  assert.equal(beijingDateKey(wednesday), '2026-12-30')
  assert.equal(beijingDateKey(wednesday + 2 * 60_000), '2026-12-31')
  assert.equal(mondayOfDate('2026-12-30'), '2026-12-28')
  assert.equal(mondayOfDate('2026-12-28'), '2026-12-28')
  assert.equal(mondayOfDate('2027-01-03'), '2026-12-28')
  assert.deepEqual(datesFromMondayTo('2026-12-30'), [
    '2026-12-28', '2026-12-29', '2026-12-30',
  ])
  assert.deepEqual(datesFromMondayTo('2026-12-28'), ['2026-12-28'])
})

test('a weekly snapshot includes zero days before any Session has usage', async () => {
  const now = beijingTime(2026, 12, 30, 10)
  const store = createMemoryStore()
  const tracker = createWeeklyCostTracker({
    costConfig: DEFAULT_CONFIG.cost,
    sessionQuery: createQuery([]),
    store,
    now: () => now,
    logger: quiet,
  })
  await tracker.start()
  const snapshot = await tracker.snapshot()
  assert.equal(snapshot.weekStart, '2026-12-28')
  assert.equal(snapshot.today, '2026-12-30')
  assert.equal(snapshot.currency, 'CNY')
  assert.deepEqual(snapshot.days, [
    { date: '2026-12-28', amount: 0, pricedTokens: 0, unpricedTokens: 0 },
    { date: '2026-12-29', amount: 0, pricedTokens: 0, unpricedTokens: 0 },
    { date: '2026-12-30', amount: 0, pricedTokens: 0, unpricedTokens: 0 },
  ])
  assert.deepEqual(snapshot.total, { amount: 0, pricedTokens: 0, unpricedTokens: 0 })
  await tracker.flush()
  assert.equal(store.document.v, 1)
  assert.equal(store.document.pricingVersion, costStateVersion(DEFAULT_CONFIG.cost))
  assert.deepEqual(store.document.sessions, {})
  await tracker.dispose()
  assert.equal(store.closed, true)
})

test('weekly totals aggregate every Session once and skip fork-inherited prefixes', async () => {
  const monday = beijingTime(2026, 12, 28, 10)
  const tuesday = beijingTime(2026, 12, 29, 10)
  const wednesday = beijingTime(2026, 12, 30, 10)
  const thursday = beijingTime(2026, 12, 31, 10)
  const usageA = { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 1_000_000 }
  const usageB = { inputTokens: 0, outputTokens: 2_000_000 }
  const usageC = { inputTokens: 500_000, outputTokens: 100_000 }
  const usageD = { inputTokens: 250_000, cacheReadTokens: 750_000, outputTokens: 125_000 }

  const shared = [
    makeEvent('request/context', monday, {
      provider: 'deepseek-account', model: 'deepseek-flash',
    }, 1),
    makeEvent('assistant/message', monday, messageData(1, 1, usageA), 2),
  ]
  const sessions = [
    { id: 'parent', events: shared },
    {
      id: 'other-session',
      events: [makeEvent('assistant/message', tuesday, messageData(1, 1, usageB), 1)],
    },
    {
      id: 'fork-child',
      inheritedEventCount: 2,
      events: [
        ...shared,
        makeEvent('assistant/message', wednesday, messageData(2, 1, usageC), 3),
      ],
    },
    {
      id: 'subagent-child',
      origin: 'subagent',
      events: [makeEvent('assistant/message', thursday, messageData(1, 1, usageD), 1)],
    },
  ]
  const now = beijingTime(2026, 12, 31, 10)
  const store = createMemoryStore()
  const tracker = createWeeklyCostTracker({
    costConfig: DEFAULT_CONFIG.cost,
    sessionQuery: createQuery(sessions),
    store,
    now: () => now,
    logger: quiet,
  })
  await tracker.start()
  const first = await tracker.snapshot()
  assert.deepEqual(first.days.map(day => day.date), [
    '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31',
  ])
  assert.equal(first.days[0].amount, sumCost([costFor(usageA, monday)]))
  assert.equal(first.days[1].amount, sumCost([costFor(usageB, tuesday)]))
  assert.equal(first.days[2].amount, sumCost([costFor(usageC, wednesday)]))
  assert.equal(first.days[3].amount, sumCost([costFor(usageD, thursday)]))
  assert.equal(first.days[0].pricedTokens, 3_000_000)
  assert.equal(first.days[1].pricedTokens, 2_000_000)
  assert.deepEqual(first.total, {
    amount: sumCost(first.days),
    pricedTokens: first.days.reduce((sum, day) => sum + day.pricedTokens, 0),
    unpricedTokens: first.days.reduce((sum, day) => sum + day.unpricedTokens, 0),
  })

  await tracker.flush()
  const persisted = structuredClone(store.document)
  assert.equal(Object.keys(persisted.sessions).length, 4)
  assert.equal(persisted.sessions['fork-child'].throughSeq, 3)
  await tracker.dispose()

  // A restart reloads the same cache and reconciles the same immutable logs
  // without charging earlier samples again.
  const secondStore = createMemoryStore(persisted)
  const second = createWeeklyCostTracker({
    costConfig: DEFAULT_CONFIG.cost,
    sessionQuery: createQuery(sessions),
    store: secondStore,
    now: () => now,
    logger: quiet,
  })
  await second.start()
  const restarted = await second.snapshot()
  assert.deepEqual(restarted.days, first.days)
  assert.deepEqual(restarted.total, first.total)
  assert.equal(secondStore.saves, 0)
  await second.dispose()
})

test('a live settlement replaces an attempt and moves the charge across midnight', async () => {
  const now = beijingTime(2026, 12, 29, 10)
  const store = createMemoryStore()
  const tracker = createWeeklyCostTracker({
    costConfig: DEFAULT_CONFIG.cost,
    sessionQuery: createQuery([]),
    store,
    now: () => now,
    logger: quiet,
  })
  await tracker.start()

  const mondayLate = beijingTime(2026, 12, 28, 23, 59)
  const tuesdayEarly = beijingTime(2026, 12, 29, 0, 1)
  const attemptUsage = { inputTokens: 500_000, outputTokens: 200_000 }
  const messageUsage = { inputTokens: 1_000_000, outputTokens: 500_000 }
  tracker.handleLive('live-session', makeEvent('request/context', mondayLate, {
    provider: 'deepseek-account', model: 'deepseek-flash',
  }, 1))
  tracker.handleLive('live-session', makeEvent('assistant/attempt', mondayLate, {
    turn: 1,
    step: 1,
    stream: [{ type: 'chunk', time: mondayLate, chunk: { type: 'usage', usage: attemptUsage } }],
  }, 2))
  tracker.handleLive('live-session', makeEvent('assistant/message', tuesdayEarly,
    messageData(1, 1, messageUsage), 3))
  tracker.handleLive('live-session', makeEvent('turn/end', tuesdayEarly, {
    turn: 1, reason: { kind: 'completed' },
  }, 4))

  await new Promise(resolve => setTimeout(resolve, 30))
  const snapshot = await tracker.snapshot()
  assert.deepEqual(snapshot.days, [
    { date: '2026-12-28', amount: 0, pricedTokens: 0, unpricedTokens: 0 },
    {
      date: '2026-12-29',
      amount: sumCost([costFor(messageUsage, tuesdayEarly)]),
      pricedTokens: 1_500_000,
      unpricedTokens: 0,
    },
  ])
  assert.deepEqual(snapshot.total, {
    amount: sumCost([costFor(messageUsage, tuesdayEarly)]),
    pricedTokens: 1_500_000,
    unpricedTokens: 0,
  })
  assert.ok(store.saves >= 1)
  assert.equal(store.document.sessions['live-session'].throughSeq, 4)
  await tracker.dispose()
})

test('a deleted Session or an ahead-of-log checkpoint triggers a clean rebuild', async () => {
  const monday = beijingTime(2026, 12, 28, 10)
  const now = beijingTime(2026, 12, 28, 10)
  const usageA = { inputTokens: 300_000, outputTokens: 100_000 }
  const usageB = { inputTokens: 0, outputTokens: 500_000 }
  const eventsA = [
    makeEvent('request/context', monday, {
      provider: 'deepseek-account', model: 'deepseek-flash',
    }, 1),
    makeEvent('assistant/message', monday, messageData(1, 1, usageA), 2),
  ]
  const eventsB = [
    makeEvent('assistant/message', monday, messageData(1, 1, usageB), 1),
  ]
  const aOnly = [{ id: 'a', events: eventsA }]
  const both = [
    { id: 'a', events: eventsA },
    { id: 'b', events: eventsB },
  ]

  const originalStore = createMemoryStore()
  const original = createWeeklyCostTracker({
    costConfig: DEFAULT_CONFIG.cost,
    sessionQuery: createQuery(both),
    store: originalStore,
    now: () => now,
    logger: quiet,
  })
  await original.start()
  await original.flush()
  const originalSnapshot = await original.snapshot()
  const document = structuredClone(originalStore.document)
  await original.dispose()

  // A Session no longer present in the query corpus must not leave its cached
  // charge behind in the aggregate.
  const deletedStore = createMemoryStore(document)
  const deleted = createWeeklyCostTracker({
    costConfig: DEFAULT_CONFIG.cost,
    sessionQuery: createQuery(aOnly),
    store: deletedStore,
    now: () => now,
    logger: quiet,
  })
  await deleted.start()
  const deletedSnapshot = await deleted.snapshot()
  assert.equal(deletedSnapshot.days[0].amount, sumCost([costFor(usageA, monday)]))
  assert.deepEqual(deletedSnapshot.total, {
    amount: sumCost([costFor(usageA, monday)]),
    pricedTokens: 400_000,
    unpricedTokens: 0,
  })
  await deleted.flush()
  assert.deepEqual(Object.keys(deletedStore.document.sessions), ['a'])
  await deleted.dispose()

  // A cache checkpoint ahead of its shorter log cannot be adjusted by
  // subtraction; the stale day amount must be discarded, not added to.
  const aheadDocument = structuredClone(document)
  aheadDocument.sessions.a.throughSeq = 999
  aheadDocument.days['2026-12-28'].amount += 100
  const aheadStore = createMemoryStore(aheadDocument)
  const ahead = createWeeklyCostTracker({
    costConfig: DEFAULT_CONFIG.cost,
    sessionQuery: createQuery(both),
    store: aheadStore,
    now: () => now,
    logger: quiet,
  })
  await ahead.start()
  const aheadSnapshot = await ahead.snapshot()
  assert.deepEqual(aheadSnapshot.days, originalSnapshot.days)
  assert.deepEqual(aheadSnapshot.total, originalSnapshot.total)
  await ahead.flush()
  assert.equal(aheadStore.document.sessions.a.throughSeq, 2)
  await ahead.dispose()
})

test('events arriving during startup reconciliation are buffered exactly once', async () => {
  const monday = beijingTime(2026, 12, 28, 10)
  const tuesday = beijingTime(2026, 12, 29, 10)
  const now = beijingTime(2026, 12, 29, 10)
  const usageA = { inputTokens: 100_000, outputTokens: 50_000 }
  const usageB = { inputTokens: 200_000, outputTokens: 100_000 }
  const initial = [
    makeEvent('request/context', monday, {
      provider: 'deepseek-account', model: 'deepseek-flash',
    }, 1),
    makeEvent('assistant/message', monday, messageData(1, 1, usageA), 2),
  ]
  let release
  const gate = new Promise(resolve => { release = resolve })
  let enteredResolve
  const entered = new Promise(resolve => { enteredResolve = resolve })
  const sessionQuery = {
    async listSessions() {
      return [{ header: { id: 'buffered' }, live: true, persisted: false }]
    },
    async readSession(id) {
      enteredResolve()
      await gate
      return {
        session: { id },
        inheritedEventCount: 0,
        events: structuredClone(initial),
      }
    },
  }
  const tracker = createWeeklyCostTracker({
    costConfig: DEFAULT_CONFIG.cost,
    sessionQuery,
    store: createMemoryStore(),
    now: () => now,
    logger: quiet,
  })
  const ready = tracker.start()
  await entered
  tracker.handleLive('buffered', makeEvent('assistant/message', tuesday,
    messageData(2, 1, usageB), 3))
  release()
  await ready
  const snapshot = await tracker.snapshot()
  assert.equal(snapshot.days[0].amount, sumCost([costFor(usageA, monday)]))
  assert.equal(snapshot.days[1].amount, sumCost([costFor(usageB, tuesday)]))
  await tracker.dispose()
})

test('a pricing fingerprint change rebuilds the cache with the new currency and prices', async () => {
  const monday = beijingTime(2026, 12, 28, 10)
  const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000 }
  const events = [
    makeEvent('request/context', monday, {
      provider: 'deepseek-account', model: 'deepseek-flash',
    }, 1),
    makeEvent('assistant/message', monday, messageData(1, 1, usage), 2),
  ]
  const sessions = [{ id: 'priced', events }]
  const now = beijingTime(2026, 12, 28, 10)
  const cnyStore = createMemoryStore()
  const cny = createWeeklyCostTracker({
    costConfig: DEFAULT_CONFIG.cost,
    sessionQuery: createQuery(sessions),
    store: cnyStore,
    now: () => now,
    logger: quiet,
  })
  await cny.start()
  await cny.flush()
  const oldDocument = structuredClone(cnyStore.document)
  await cny.dispose()

  const usdConfig = resolveConfig({ cost: { currency: 'USD' } }).cost
  const usdStore = createMemoryStore(oldDocument)
  const usd = createWeeklyCostTracker({
    costConfig: usdConfig,
    sessionQuery: createQuery(sessions),
    store: usdStore,
    now: () => now,
    logger: quiet,
  })
  await usd.start()
  const snapshot = await usd.snapshot()
  assert.equal(snapshot.currency, 'USD')
  assert.equal(snapshot.days[0].amount, sumCost([costFor(usage, monday, usdConfig)]))
  assert.equal(snapshot.days[0].amount, 1.5)
  await usd.flush()
  assert.notEqual(usdStore.document.pricingVersion, oldDocument.pricingVersion)
  assert.equal(usdStore.document.pricingVersion, costStateVersion(usdConfig))
  await usd.dispose()
})

test('the JSON storage adapter uses one single-layout unit through the bundled backend', async () => {
  const opened = []
  let closed = false
  let content = { x: 1 }
  const unit = {
    async loadAll() {
      return { tables: { state: { current: structuredClone(content) } }, global: null }
    },
    async putRecord(table, key, value) {
      assert.equal(table, 'state')
      assert.equal(key, 'current')
      content = structuredClone(value)
    },
    async close() {
      closed = true
    },
  }
  const storage = {
    backend: {
      get(name) {
        assert.equal(name, 'json')
        return {
          kv: {
            async open(descriptor) {
              opened.push(descriptor)
              return unit
            },
          },
        }
      },
    },
  }
  const store = createWeekStore(storage)
  assert.deepEqual(await store.load(), { x: 1 })
  assert.equal(await store.save({ x: 2 }), true)
  assert.deepEqual(await store.load(), { x: 2 })
  assert.deepEqual(opened, [{
    name: 'starter_cost_week',
    version: 1,
    tables: ['state'],
    hasGlobal: false,
    layout: 'single',
  }])
  await store.close()
  assert.equal(closed, true)
})

test('the source-mode Remote exposes its namespace, binding, and week marker', async () => {
  const snapshot = { weekStart: '2026-12-28', today: '2026-12-28', currency: 'CNY', days: [] }
  const service = new StarterCostRemote({}, { async snapshot() { return snapshot } })
  assert.equal(STARTER_COST_REMOTE_SERVICE, 'starterCostRemote')
  assert.equal(STARTER_COST_REMOTE_NAMESPACE, 'starterCost')
  assert.equal(service.typertRemote.service, service)
  assert.equal(service.typertRemote.serviceKey, 'starterCostRemote')
  assert.equal(service.typertRemote.namespace, 'starterCost')
  assert.deepEqual(await service.week(), snapshot)
  const marker = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(service),
    '@deepseek-ai/dsh-typert-protocol/remote-methods',
  )
  assert.deepEqual(JSON.parse(JSON.stringify(marker.value)), {
    version: 1,
    methods: [{ method: 'week', invocation: { kind: 'direct' } }],
  })
})
