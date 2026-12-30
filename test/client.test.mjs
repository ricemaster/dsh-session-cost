import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PACKAGE_NAME = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).name

function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

function loadClientRegistration() {
  const source = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
  let registration
  vm.runInNewContext(source, {
    window: {
      __ModuleLoader__: {
        load(definition) {
          registration = definition
        },
      },
    },
  })
  assert.ok(registration, 'client.js must register a module-loader factory')
  return registration
}

test('client factory registers dictionaries, slot entry, balance reader, and account events', async () => {
  const registration = loadClientRegistration()
  assert.equal(registration.id, PACKAGE_NAME)

  const react = { createElement: () => null }
  const reactDom = { createPortal: value => value }
  const plugin = registration.factory((id) => {
    if (id === 'react') return react
    if (id === 'react-dom') return reactDom
    throw new Error(`unexpected module request: ${id}`)
  })

  assert.deepEqual([...plugin.inject], ['slots', 'locale', 'remote', 'remote:account'])

  const effects = []
  const localeRegistrations = []
  const slotRegistrations = []
  const eventHandlers = new Map()
  const remoteCalls = []
  const remoteMounts = []
  const starterCostRemote = {
    async week() {
      return weekResponse
    },
  }
  let slotInjectionKey
  let balanceResponse = {
    ok: true,
    value: {
      status: 'ready',
      value: [{ currency: 'CNY', balance: '10.00' }],
      bonusWallets: [{ currency: 'CNY', balance: '2.50' }],
    },
  }

  const accountUi = {
    clientMetadata(locale) {
      return { version: 'test-version', locale, timezoneOffsetSeconds: 28800 }
    },
  }

  const ctx = {
    effect(callback) {
      effects.push(callback)
      return () => {}
    },
    on(name, listener) {
      eventHandlers.set(name, listener)
      return () => {}
    },
    get(name) {
      if (name === 'accountUi') return accountUi
      if (name === 'remote:starterCost') return starterCostRemote
      return undefined
    },
    locale: {
      register(ns, dictionaries) {
        localeRegistrations.push({ ns, dictionaries })
        return () => {}
      },
      getSnapshot() {
        return { active: 'zh' }
      },
    },
    remote: {
      async $mount(contribution) {
        remoteMounts.push(contribution)
        return () => {}
      },
      account: {
        async getBalance(metadata) {
          remoteCalls.push(metadata)
          return balanceResponse
        },
      },
    },
    slots: {
      inject(key, callback) {
        slotInjectionKey = key
        return callback()
      },
      register(options, component) {
        slotRegistrations.push({ options, component })
        return () => {}
      },
    },
  }
  let weekResponse = {
    ok: true,
    value: {
      weekStart: '2026-12-28',
      today: '2026-12-29',
      currency: 'CNY',
      days: [
        { date: '2026-12-28', amount: 1.5, pricedTokens: 100, unpricedTokens: 0 },
        { date: '2026-12-29', amount: 0.25, pricedTokens: 20, unpricedTokens: 0 },
      ],
      total: { amount: 1.75, pricedTokens: 120, unpricedTokens: 0 },
    },
  }

  plugin.apply(ctx)

  assert.equal(effects.length, 2)
  const disposers = effects.map(callback => callback())
  for (const dispose of disposers) assert.equal(typeof dispose, 'function')
  assert.equal(typeof eventHandlers.get('account-ui/change'), 'function')
  assert.equal(typeof eventHandlers.get('account-ui/refresh'), 'function')

  assert.equal(localeRegistrations.length, 1)
  const localeRegistration = plain(localeRegistrations[0])
  assert.equal(typeof localeRegistration.ns, 'string')
  assert.deepEqual(localeRegistration.dictionaries, {
    en: {
      costLabel: 'Session',
      costNote: 'Estimated from configured token prices; not a bill.',
      costUnpriced: 'Unpriced',
      costPartlyUnpriced: '(partly unpriced)',
      balanceLabel: 'Balance',
      balanceNote: 'Signed-in DeepSeek account: recharge + bonus wallets.',
      balanceLoading: 'Loading…',
      balanceSignedOut: 'Sign in to view',
      balanceUnavailable: 'Unavailable',
      currentCostLabel: 'This session estimate',
      costDialogTitle: 'Session cost estimate',
      accountTotalLabel: 'Account total',
      rechargeLabel: 'Recharge',
      bonusLabel: 'Bonus',
      dailyLabel: 'Weekly overall spend',
      weekTotalLabel: 'Weekly total',
      weekLoading: 'Loading…',
      weekUnavailable: 'Daily estimates unavailable',
      weekdaySun: 'Sun',
      weekdayMon: 'Mon',
      weekdayTue: 'Tue',
      weekdayWed: 'Wed',
      weekdayThu: 'Thu',
      weekdayFri: 'Fri',
      weekdaySat: 'Sat',
    },
    zh: {
      costLabel: '会话',
      costNote: '按配置的 token 价格估算，不是账单',
      costUnpriced: '未定价',
      costPartlyUnpriced: '（部分未定价）',
      balanceLabel: '余额',
      balanceNote: '已登录 DeepSeek 账户：充值余额 + 赠金余额',
      balanceLoading: '加载中…',
      balanceSignedOut: '登录后查看',
      balanceUnavailable: '暂不可用',
      currentCostLabel: '本会话估算',
      costDialogTitle: '会话花费估算',
      accountTotalLabel: '账户总额',
      rechargeLabel: '充值金额',
      bonusLabel: '赠送金额',
      dailyLabel: '本周全局花费',
      weekTotalLabel: '本周总花费',
      weekLoading: '加载中…',
      weekUnavailable: '每日估算暂不可用',
      weekdaySun: '周日',
      weekdayMon: '周一',
      weekdayTue: '周二',
      weekdayWed: '周三',
      weekdayThu: '周四',
      weekdayFri: '周五',
      weekdaySat: '周六',
    },
  })
  const NS = localeRegistration.ns

  assert.equal(slotInjectionKey, 'conversation.composer.dock')
  assert.equal(slotRegistrations.length, 1)
  const slot = slotRegistrations[0]
  assert.equal(slot.options.name, 'conversation.composer.dock')
  assert.equal(slot.options.id, 'dsh-plugin-starter.status')
  assert.equal(slot.options.order, 50)
  assert.equal(slot.options.locale, NS)
  assert.equal(typeof slot.options.inject, 'function')
  assert.equal(typeof slot.component, 'function')

  const injected = slot.options.inject()
  assert.equal(typeof injected.readBalance, 'function')
  assert.equal(typeof injected.readWeek, 'function')
  assert.equal(typeof injected.subscribeAccountUi, 'function')

  assert.deepEqual(plain(await injected.readBalance()), {
    status: 'ready',
    text: '¥12.50',
    totalText: '¥12.50',
    rechargeText: '¥10.00',
    bonusText: '¥2.50',
  })
  assert.deepEqual(remoteCalls[0], {
    version: 'test-version',
    locale: 'zh',
    timezoneOffsetSeconds: 28800,
  })

  balanceResponse = { ok: true, value: null }
  assert.deepEqual(plain(await injected.readBalance()), { status: 'signed-out' })

  balanceResponse = { ok: false, error: { code: 'denied' } }
  assert.deepEqual(plain(await injected.readBalance()), { status: 'error' })

  balanceResponse = { ok: true, value: { status: 'failed' } }
  assert.deepEqual(plain(await injected.readBalance()), { status: 'error' })

  balanceResponse = {
    ok: true,
    value: {
      status: 'ready',
      value: [{ currency: 'USD', balance: '1.005' }],
      bonusWallets: [
        { currency: 'USD', balance: '0E-16' },
        { currency: 'CNY', balance: '1234.567' },
      ],
    },
  }
  assert.deepEqual(plain(await injected.readBalance()), {
    status: 'ready',
    text: '¥1,234.56 / $1.00',
    totalText: '¥1,234.56 / $1.00',
    rechargeText: '$1.00',
    bonusText: '¥1,234.56',
  })

  balanceResponse = {
    ok: true,
    value: {
      status: 'ready',
      value: [
        { currency: 'CNY', balance: '1.' },
        { currency: 'USD', balance: '.5' },
      ],
      bonusWallets: [
        { currency: 'CNY', balance: '1e+3' },
        { currency: 'USD', balance: '0E-16' },
      ],
    },
  }
  assert.deepEqual(plain(await injected.readBalance()), {
    status: 'ready',
    text: '¥1,001.00 / $0.50',
    totalText: '¥1,001.00 / $0.50',
    rechargeText: '¥1.00 / $0.50',
    bonusText: '¥1,000.00',
  })

  assert.deepEqual(plain(await injected.readWeek()), {
    status: 'ready',
    week: {
      weekStart: '2026-12-28',
      today: '2026-12-29',
      currency: 'CNY',
      days: [
        { date: '2026-12-28', amount: 1.5, pricedTokens: 100, unpricedTokens: 0 },
        { date: '2026-12-29', amount: 0.25, pricedTokens: 20, unpricedTokens: 0 },
      ],
      total: { amount: 1.75, pricedTokens: 120, unpricedTokens: 0 },
    },
  })
  assert.equal(remoteMounts.length, 1)
  assert.equal(remoteMounts[0].package, PACKAGE_NAME)
  assert.deepEqual(plain(remoteMounts[0].descriptors), [{
    id: '@ricemaster/dsh-session-cost#starterCost/week',
    service: 'starterCostRemote',
    namespace: 'starterCost',
    method: 'week',
    invocation: { kind: 'direct' },
    parameters: [],
    result: { mode: 'src-json' },
  }])

  weekResponse = { ok: false, error: { code: 'unavailable' } }
  assert.deepEqual(plain(await injected.readWeek()), { status: 'error' })

  weekResponse = {
    ok: true,
    value: {
      weekStart: '2026-12-28',
      today: '2026-12-29',
      currency: 'CNY',
      days: [{ date: '2026-12-29', amount: 'not-a-number', pricedTokens: 0, unpricedTokens: 0 }],
    },
  }
  assert.deepEqual(plain(await injected.readWeek()), { status: 'error' })

  const events = []
  const unsubscribe = injected.subscribeAccountUi((event) => { events.push(event) })
  const change = eventHandlers.get('account-ui/change')
  const refresh = eventHandlers.get('account-ui/refresh')

  change({ view: { status: 'signed-out' } }, false)
  assert.deepEqual(plain(events), [{ type: 'change', reset: false, signedIn: false }])

  change({ view: { status: 'signed-out' } }, false)
  assert.equal(events.length, 1)

  change({ view: { status: 'credential-stored' } }, false)
  assert.deepEqual(plain(events[1]), { type: 'change', reset: false, signedIn: true })

  change({ view: { status: 'credential-stored' } }, false)
  assert.equal(events.length, 2)

  change({ view: { status: 'credential-stored' } }, true)
  assert.deepEqual(plain(events[2]), { type: 'change', reset: true, signedIn: true })

  refresh()
  assert.deepEqual(plain(events[3]), { type: 'refresh' })

  unsubscribe()
  refresh()
  assert.equal(events.length, 4)
})

test('client status strip uses a single-color outline wallet icon and matches host statistics colors and typography', () => {
  const source = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
  assert.match(source, /dsh-plugin-starter__icon/)
  assert.doesNotMatch(source, /data:image\/png;base64/)
  assert.doesNotMatch(source, /WALLET_ICON/)
  assert.match(source, /function WalletOutlineIcon/)
  assert.match(source, /viewBox: '0 0 16 16'/)
  assert.match(source, /stroke: 'currentColor'/)
  assert.match(source, /strokeWidth: 1/)
  assert.match(source, /vectorEffect: 'non-scaling-stroke'/)
  assert.match(source, /h\(WalletOutlineIcon, \{[\s\S]{0,160}?className: 'dsh-plugin-starter__icon'/)
  assert.match(source, /h\(WalletOutlineIcon, \{[\s\S]{0,160}?className: 'dsh-plugin-starter__titleIcon'/)
  assert.match(source, /var\(--dsw-alias-label-tertiary\)/)
  assert.match(source, /var\(--dsw-alias-separator-primary\)/)
  assert.match(source, /var\(--dsh-content-font-size-secondary, 13px\)/)
  assert.match(source, /var\(--dsh-content-font-delta-secondary, 0px\)/)
  assert.doesNotMatch(source, /≈/)
  assert.match(source, /\.dsh-plugin-starter__title \{[\s\S]{0,400}?font-weight: 500/)
  assert.doesNotMatch(source, /dsh-plugin-starter__dot/)
  assert.doesNotMatch(source, /background: var\(--dsw-alias-bg-layer-1\)/)
  assert.doesNotMatch(source, /border: 1px solid var\(--dsw-alias-border-l1\)/)
  assert.match(source, /createPortal/)
  assert.match(source, /aria-haspopup/)
  assert.match(source, /ctx\.get\('remote:starterCost'\)/)
  assert.match(source, /dsh-plugin-starter__panel/)
  assert.match(source, /dsh-plugin-starter__title/)
  assert.match(source, /本会话估算/)
  assert.match(source, /账户总额/)
  assert.match(source, /充值金额/)
  assert.match(source, /赠送金额/)
  assert.match(source, /本周全局花费/)
  assert.match(source, /本周总花费/)
  assert.match(source, /data-starter-week-total/)
  assert.match(source, /\.dsh-plugin-starter__total \{[\s\S]{0,500}?border-top: 0\.5px solid var\(--dsw-alias-border-l2\)/)
  assert.doesNotMatch(source, /dsh-plugin-starter__note/)
})
