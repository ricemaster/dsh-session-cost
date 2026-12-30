window.__ModuleLoader__.load({
  id: '@ricemaster/dsh-session-cost',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement

    const NS = 'dshPluginStarter'
    const COST_PROJECTION = 'starterCost'
    // The Host exposes this namespace through the Gateway's source-mode Remote
    // fallback. The descriptor has no parameters, so no generated Zod codec is
    // needed and the client remains build-free and dependency-free.
    const COST_REMOTE_CONTRIBUTION = Object.freeze({
      package: '@ricemaster/dsh-session-cost',
      descriptors: Object.freeze([
        Object.freeze({
          id: '@ricemaster/dsh-session-cost#starterCost/week',
          service: 'starterCostRemote',
          namespace: 'starterCost',
          method: 'week',
          invocation: Object.freeze({ kind: 'direct' }),
          parameters: Object.freeze([]),
          result: Object.freeze({ mode: 'src-json' }),
        }),
      ]),
    })

    // A 16px outline wallet in the same currentColor, 1px regular-stroke
    // language as the host's composer statistics icons.
    function WalletOutlineIcon({ className, size = 16 }) {
      return h(
        'svg',
        {
          className,
          width: size,
          height: size,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1,
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('rect', {
          x: 1.75,
          y: 2.5,
          width: 12.5,
          height: 11,
          rx: 1.75,
          vectorEffect: 'non-scaling-stroke',
        }),
        h('path', {
          d: 'M1.75 5H14.25',
          vectorEffect: 'non-scaling-stroke',
        }),
        h('path', {
          d: 'M14.25 7.5H11.75C10.92157 7.5 10.25 8.17157 10.25 9C10.25 9.82843 10.92157 10.5 11.75 10.5H14.25',
          vectorEffect: 'non-scaling-stroke',
        }),
        h('circle', {
          cx: 12.25,
          cy: 9,
          r: 0.5,
          fill: 'currentColor',
          stroke: 'none',
        }),
      )
    }

    const en = {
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
    }
    const zh = {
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
    }

    const css = [
      '.dsh-plugin-starter {',
      '  box-sizing: border-box;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 6px;',
      '  width: fit-content;',
      '  max-width: calc(100% - 24px);',
      '  padding: 1px 8px;',
      '  margin: 0;',
      '  appearance: none;',
      '  border: 0;',
      '  border-radius: var(--dsw-radius-sm);',
      '  background: transparent;',
      '  font: inherit;',
      '  color: var(--dsw-alias-label-tertiary);',
      '  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);',
      '  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));',
      '  white-space: nowrap;',
      '  cursor: pointer;',
      '}',
      '.dsh-plugin-starter:hover,',
      '.dsh-plugin-starter[aria-expanded="true"] {',
      '  background: var(--dsw-alias-interactive-bg-hover);',
      '  color: var(--dsw-alias-label-secondary);',
      '}',
      '.dsh-plugin-starter:focus-visible {',
      '  outline: 2px solid var(--dsw-alias-label-secondary);',
      '  outline-offset: 2px;',
      '}',
      '.dsh-plugin-starter__icon {',
      '  flex: none;',
      '  display: block;',
      '  width: 16px;',
      '  height: 16px;',
      '}',
      '.dsh-plugin-starter__sep {',
      '  flex: none;',
      '  color: var(--dsw-alias-separator-primary);',
      '}',
      '.dsh-plugin-starter__metric {',
      '  flex: 0 1 auto;',
      '  display: inline-flex;',
      '  align-items: baseline;',
      '  gap: 4px;',
      '  min-width: 0;',
      '}',
      '.dsh-plugin-starter__label { flex: none; }',
      '.dsh-plugin-starter__value {',
      '  min-width: 0;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.dsh-plugin-starter__panel {',
      '  position: fixed;',
      '  position-area: none;',
      '  z-index: 1100;',
      '  box-sizing: border-box;',
      '  width: max-content;',
      '  min-width: min(300px, calc(100vw - 24px));',
      '  max-width: min(440px, calc(100vw - 24px));',
      '  max-height: calc(100dvh - 12px - max(12px, var(--dsh-frame-overlay-top, 12px)));',
      '  margin: 0;',
      '  padding: 16px;',
      '  border: 0;',
      '  border-radius: var(--dsw-radius-lg);',
      '  background: var(--dsw-specific-menu);',
      '  backdrop-filter: var(--dsw-menu-backdrop-filter);',
      '  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);',
      '  box-shadow: var(--dsw-elevation-prominent);',
      '  overflow-x: hidden;',
      '  overflow-y: auto;',
      '  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);',
      '  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);',
      '  top: max(12px, var(--dsh-frame-overlay-top, 12px));',
      '  bottom: calc(anchor(top) + 8px);',
      '  left: anchor(left);',
      '  right: 12px;',
      '  align-self: end;',
      '  justify-self: start;',
      '  height: fit-content;',
      '  min-height: 0;',
      '  position-try-fallbacks: --dsh-starter-stat-window, --dsh-starter-stat-opposite, --dsh-starter-stat-wide-opposite, --dsh-starter-stat-tall, --dsh-starter-stat-viewport;',
      '  font-size: 12px;',
      '  line-height: 18px;',
      '  color: var(--dsw-alias-label-secondary);',
      '  cursor: default;',
      '}',
      '@position-try --dsh-starter-stat-window {',
      '  position-area: none;',
      '  top: max(12px, var(--dsh-frame-overlay-top, 12px));',
      '  bottom: calc(anchor(top) + 8px);',
      '  left: 12px;',
      '  right: 12px;',
      '  margin: 0;',
      '  align-self: safe end;',
      '  justify-self: safe end;',
      '}',
      '@position-try --dsh-starter-stat-opposite {',
      '  top: calc(anchor(bottom) + 8px);',
      '  bottom: 12px;',
      '  align-self: start;',
      '}',
      '@position-try --dsh-starter-stat-wide-opposite {',
      '  top: calc(anchor(bottom) + 8px);',
      '  bottom: 12px;',
      '  left: 12px;',
      '  right: 12px;',
      '  align-self: start;',
      '  justify-self: safe end;',
      '}',
      '@position-try --dsh-starter-stat-tall {',
      '  position-area: none;',
      '  top: max(12px, var(--dsh-frame-overlay-top, 12px));',
      '  bottom: 12px;',
      '  left: anchor(left);',
      '  right: 12px;',
      '  margin: 0;',
      '  align-self: safe start;',
      '  justify-self: start;',
      '}',
      '@position-try --dsh-starter-stat-viewport {',
      '  position-area: none;',
      '  inset: max(12px, var(--dsh-frame-overlay-top, 12px)) 12px 12px;',
      '  margin: 0;',
      '  align-self: safe start;',
      '  justify-self: safe end;',
      '}',
      '.dsh-plugin-starter__title {',
      '  display: flex;',
      '  justify-content: space-between;',
      '  gap: 16px;',
      '  margin-bottom: 8px;',
      '  color: var(--dsw-alias-label-primary);',
      '  font-weight: 500;',
      '}',
      '.dsh-plugin-starter__titleLabel {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  min-width: 0;',
      '}',
      '.dsh-plugin-starter__titleIcon {',
      '  flex: none;',
      '  display: block;',
      '  width: 14px;',
      '  height: 14px;',
      '}',
      '.dsh-plugin-starter__titleValue {',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.dsh-plugin-starter__rule {',
      '  margin-bottom: 10px;',
      '  border-top: 0.5px solid var(--dsw-alias-border-l2);',
      '}',
      '.dsh-plugin-starter__details {',
      '  display: grid;',
      '  grid-template-columns: minmax(76px, auto) minmax(0, 1fr);',
      '  gap: 6px 16px;',
      '  margin: 0;',
      '  color: var(--dsw-alias-label-tertiary);',
      '}',
      '.dsh-plugin-starter__details dt,',
      '.dsh-plugin-starter__details dd {',
      '  min-width: 0;',
      '  margin: 0;',
      '}',
      '.dsh-plugin-starter__details dd {',
      '  color: var(--dsw-alias-label-secondary);',
      '  font-variant-numeric: tabular-nums;',
      '  text-align: right;',
      '  overflow-wrap: anywhere;',
      '}',
      '.dsh-plugin-starter__day[data-current-day="true"] {',
      '  color: var(--dsw-alias-label-secondary);',
      '}',
      '.dsh-plugin-starter__sectionLabel {',
      '  margin-top: 14px;',
      '  margin-bottom: 8px;',
      '  padding-top: 10px;',
      '  border-top: 0.5px solid var(--dsw-alias-border-l2);',
      '  color: var(--dsw-alias-label-tertiary);',
      '}',
      '.dsh-plugin-starter__status {',
      '  color: var(--dsw-alias-label-tertiary);',
      '}',
      '.dsh-plugin-starter__total {',
      '  display: flex;',
      '  justify-content: space-between;',
      '  gap: 16px;',
      '  margin-top: 14px;',
      '  padding-top: 10px;',
      '  border-top: 0.5px solid var(--dsw-alias-border-l2);',
      '  color: var(--dsw-alias-label-primary);',
      '  font-weight: 500;',
      '}',
      '.dsh-plugin-starter__totalValue {',
      '  min-width: 0;',
      '  overflow-wrap: anywhere;',
      '  text-align: right;',
      '  font-variant-numeric: tabular-nums;',
      '}',
    ].join('\n')

    function currencySymbol(currency) {
      if (currency === 'CNY') return '¥'
      if (currency === 'USD') return '$'
      return `${currency} `
    }

    function groupThousands(digits) {
      return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    }

    function formatCost(amount, currency) {
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return '—'
      const symbol = currencySymbol(currency)
      if (amount === 0) return `${symbol}0.00`
      if (amount < 0.0001) return `<${symbol}0.0001`
      const decimals = amount < 1 ? 4 : 2
      const fixed = amount.toFixed(decimals)
      const [integer, fraction] = fixed.split('.')
      return `${symbol}${groupThousands(integer)}.${fraction}`
    }

    function formatCostEstimate(view, currency, t) {
      if (view === undefined || view === null) return '—'
      const pricedTokens = view.pricedTokens ?? 0
      const unpricedTokens = view.unpricedTokens ?? 0
      if (pricedTokens === 0 && unpricedTokens > 0) return t('costUnpriced')
      const text = formatCost(view.amount, currency)
      if (text === '—') return text
      return unpricedTokens > 0 ? `${text} ${t('costPartlyUnpriced')}` : text
    }

    function parseDecimal(input) {
      const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(String(input).trim())
      if (match === null || (match[2] === '' && (match[3] ?? '') === '')) return null
      const sign = match[1] === '-' ? -1n : 1n
      const fraction = match[3] ?? ''
      const integer = match[2] === '' ? '0' : match[2]
      let value = BigInt(integer + fraction)
      let scale = fraction.length - Number(match[4] ?? '0')
      if (scale < 0) {
        value *= 10n ** BigInt(-scale)
        scale = 0
      }
      return { value: sign * value, scale }
    }

    function formatCents(cents) {
      const integer = cents / 100n
      const fraction = (cents % 100n).toString().padStart(2, '0')
      return `${groupThousands(integer.toString())}.${fraction}`
    }

    function formatDecimalTotal(total, currency) {
      const symbol = currencySymbol(currency)
      const negative = total.value < 0n
      const absolute = negative ? -total.value : total.value
      if (absolute === 0n) return `${symbol}0.00`
      const denominator = 10n ** BigInt(total.scale)
      if (!negative) {
        const cents = (absolute * 100n) / denominator
        if (cents === 0n) return `<${symbol}0.01`
        return `${symbol}${formatCents(cents)}`
      }
      let cents = (absolute * 200n + denominator) / (denominator * 2n)
      if (cents === 0n) cents = 1n
      return `-${symbol}${formatCents(cents)}`
    }

    function summarizeWallets(wallets) {
      const groups = new Map()
      for (const wallet of wallets) {
        if (!wallet || typeof wallet.currency !== 'string' || typeof wallet.balance !== 'string') continue
        const parsed = parseDecimal(wallet.balance)
        if (parsed === null) continue
        let group = groups.get(wallet.currency)
        if (group === undefined) {
          group = []
          groups.set(wallet.currency, group)
        }
        group.push(parsed)
      }

      const totals = []
      for (const [currency, decimals] of groups) {
        const scale = Math.max(...decimals.map(item => item.scale))
        let value = 0n
        for (const item of decimals) {
          value += item.value * 10n ** BigInt(scale - item.scale)
        }
        totals.push({ currency, value, scale })
      }
      totals.sort((left, right) => {
        if (left.currency === right.currency) return 0
        if (left.currency === 'CNY') return -1
        if (right.currency === 'CNY') return 1
        return left.currency.localeCompare(right.currency)
      })
      return totals
    }

    function formatWalletBucket(wallets, fallbackCurrency) {
      const totals = summarizeWallets(wallets).filter(item => item.value !== 0n)
      if (totals.length === 0) {
        return formatDecimalTotal({ currency: fallbackCurrency, value: 0n, scale: 0 }, fallbackCurrency)
      }
      return totals.map(item => formatDecimalTotal(item, item.currency)).join(' / ')
    }

    function formatWalletBreakdown(recharge, bonus) {
      const totals = summarizeWallets([...recharge, ...bonus])
      if (totals.length === 0) return null
      const text = totals.map(item => formatDecimalTotal(item, item.currency)).join(' / ')
      return {
        text,
        totalText: text,
        rechargeText: formatWalletBucket(recharge, totals[0].currency),
        bonusText: formatWalletBucket(bonus, totals[0].currency),
      }
    }

    const WEEKDAY_KEYS = [
      'weekdaySun',
      'weekdayMon',
      'weekdayTue',
      'weekdayWed',
      'weekdayThu',
      'weekdayFri',
      'weekdaySat',
    ]

    function formatDayLabel(date, t) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
      if (match === null) return date
      const weekday = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay()
      return `${t(WEEKDAY_KEYS[weekday])} ${date.slice(5)}`
    }

    function StarterStatus({ t, useProjection, readBalance, readWeek, subscribeAccountUi }) {
      const cost = useProjection(COST_PROJECTION)
      const usage = useProjection('tokenUsage')
      const [balance, setBalance] = React.useState({ status: 'loading' })
      const [dialogOpen, setDialogOpen] = React.useState(false)
      const [week, setWeek] = React.useState({ status: 'idle' })
      const rootRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const weekGenerationRef = React.useRef(0)
      const idSuffix = React.useId().replace(/[^\w-]/g, '')
      const anchorName = `--dsh-starter-${idSuffix}`
      const dialogId = `dsh-plugin-starter-cost-${idSuffix}`
      const trackerRef = React.useRef({ disposed: false, inFlight: false, pending: false, generation: 0 })
      const previousUsageRef = React.useRef(undefined)
      const usageTotal = usage === undefined
        ? 0
        : (usage.uncachedInputTokens ?? 0) + (usage.outputTokens ?? 0)
          + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)

      const requestBalance = () => {
        const tracker = trackerRef.current
        if (tracker.disposed || tracker.inFlight) return
        tracker.inFlight = true
        const generation = tracker.generation
        Promise.resolve()
          .then(() => readBalance())
          .then((next) => {
            if (tracker.disposed || generation !== tracker.generation) return
            setBalance(next)
          }, () => {
            if (tracker.disposed || generation !== tracker.generation) return
            setBalance({ status: 'error' })
          })
          .finally(() => {
            tracker.inFlight = false
            if (tracker.pending && !tracker.disposed) {
              tracker.pending = false
              requestBalance()
            }
          })
      }

      const refreshBalance = () => {
        const tracker = trackerRef.current
        if (tracker.disposed) return
        tracker.generation += 1
        if (tracker.inFlight) {
          tracker.pending = true
          return
        }
        requestBalance()
      }

      const handleAccountEvent = (event) => {
        const tracker = trackerRef.current
        if (event?.type === 'refresh') {
          setBalance({ status: 'loading' })
          refreshBalance()
          return
        }
        if (event?.signedIn === false) {
          tracker.generation += 1
          tracker.pending = false
          setBalance({ status: 'signed-out' })
          return
        }
        if (event?.reset) setBalance({ status: 'loading' })
        refreshBalance()
      }

      const toggleDialog = () => {
        const nextOpen = !dialogOpen
        setDialogOpen(nextOpen)
        if (nextOpen) refreshBalance()
      }

      React.useEffect(() => {
        const tracker = trackerRef.current
        tracker.disposed = false
        refreshBalance()
        const unsubscribe = typeof subscribeAccountUi === 'function'
          ? subscribeAccountUi(handleAccountEvent)
          : undefined
        const onFocus = () => {
          refreshBalance()
        }
        const hasWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function'
        if (hasWindow) window.addEventListener('focus', onFocus)
        return () => {
          tracker.disposed = true
          if (typeof unsubscribe === 'function') unsubscribe()
          if (hasWindow && typeof window.removeEventListener === 'function') {
            window.removeEventListener('focus', onFocus)
          }
        }
      }, [])

      React.useEffect(() => {
        if (previousUsageRef.current === undefined) {
          previousUsageRef.current = usageTotal
          return undefined
        }
        if (previousUsageRef.current === usageTotal) return undefined
        previousUsageRef.current = usageTotal
        const timer = setTimeout(refreshBalance, 2000)
        return () => clearTimeout(timer)
      }, [usageTotal])

      React.useEffect(() => {
        if (!dialogOpen) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            setDialogOpen(false)
            rootRef.current?.focus?.()
          }
        }
        const outside = (event) => {
          const target = event.target
          if (typeof Node !== 'undefined' && !(target instanceof Node)) return false
          if (rootRef.current?.contains?.(target) === true) return false
          if (panelRef.current?.contains?.(target) === true) return false
          setDialogOpen(false)
          return true
        }
        const onPointerDown = (event) => {
          outside(event)
        }
        const onClick = (event) => {
          outside(event)
        }
        document.addEventListener('keydown', onKeyDown)
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('click', onClick, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown)
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('click', onClick, true)
        }
      }, [dialogOpen])

      React.useEffect(() => {
        if (!dialogOpen) return undefined
        if (typeof readWeek !== 'function') {
          setWeek({ status: 'error' })
          return undefined
        }
        let cancelled = false
        const load = () => {
          const generation = weekGenerationRef.current + 1
          weekGenerationRef.current = generation
          Promise.resolve()
            .then(() => readWeek())
            .then((next) => {
              if (cancelled || generation !== weekGenerationRef.current) return
              if (next?.status === 'ready') setWeek(next)
              else setWeek({ status: 'error' })
            }, () => {
              if (cancelled || generation !== weekGenerationRef.current) return
              setWeek({ status: 'error' })
            })
        }
        setWeek(previous => previous.status === 'ready' ? previous : { status: 'loading' })
        load()
        const timer = setInterval(load, 4000)
        return () => {
          cancelled = true
          weekGenerationRef.current += 1
          clearInterval(timer)
        }
      }, [dialogOpen, readWeek])

      const costText = formatCostEstimate(cost, cost?.currency, t)

      const balanceText = balance.status === 'ready'
        ? balance.text
        : balance.status === 'signed-out'
          ? t('balanceSignedOut')
          : balance.status === 'error'
            ? t('balanceUnavailable')
            : t('balanceLoading')

      const balanceReady = balance.status === 'ready'
      const balanceRows = [
        {
          key: 'total',
          label: t('accountTotalLabel'),
          value: balanceReady ? (balance.totalText ?? balance.text) : balanceText,
        },
        {
          key: 'recharge',
          label: t('rechargeLabel'),
          value: balanceReady ? (balance.rechargeText ?? '—') : '—',
        },
        {
          key: 'bonus',
          label: t('bonusLabel'),
          value: balanceReady ? (balance.bonusText ?? '—') : '—',
        },
      ]
      const weekReady = week.status === 'ready'
        && week.week !== null && typeof week.week === 'object'
        && Array.isArray(week.week.days)
        && typeof week.week.currency === 'string'
        && week.week.total !== null && typeof week.week.total === 'object'
      const weekTotalText = weekReady
        ? formatCostEstimate(week.week.total, week.week.currency, t)
        : '—'

      const costTitle = `${t('costLabel')} ${costText} — ${t('costNote')}`
      const balanceTitle = `${t('balanceLabel')} ${balanceText} — ${t('balanceNote')}`
      const accessibleLabel = [costTitle, balanceTitle].join(', ')

      const trigger = h(
        'button',
        {
          ref: rootRef,
          type: 'button',
          className: 'dsh-plugin-starter',
          'data-dsh-plugin-starter': 'status',
          'aria-haspopup': 'dialog',
          'aria-expanded': dialogOpen,
          'aria-controls': dialogOpen ? dialogId : undefined,
          'aria-label': accessibleLabel,
          title: dialogOpen ? undefined : accessibleLabel,
          style: { anchorName },
          onClick: toggleDialog,
        },
        h(WalletOutlineIcon, {
          className: 'dsh-plugin-starter__icon',
          size: 16,
        }),
        h('span', {
          className: 'dsh-plugin-starter__metric',
          'data-starter-metric': 'cost',
          title: dialogOpen ? undefined : costTitle,
        },
        h('span', { className: 'dsh-plugin-starter__label' }, t('costLabel')),
        h('span', { className: 'dsh-plugin-starter__value' }, costText)),
        h('span', {
          className: 'dsh-plugin-starter__sep',
          'aria-hidden': 'true',
        }, '·'),
        h('span', {
          className: 'dsh-plugin-starter__metric',
          'data-starter-metric': 'balance',
          title: dialogOpen ? undefined : balanceTitle,
        },
        h('span', { className: 'dsh-plugin-starter__label' }, t('balanceLabel')),
        h('span', { className: 'dsh-plugin-starter__value' }, balanceText)),
      )

      const panel = dialogOpen
        ? createPortal(
            h(
              'div',
              {
                ref: panelRef,
                id: dialogId,
                className: 'dsh-plugin-starter__panel',
                role: 'dialog',
                'aria-label': t('costDialogTitle'),
                'data-dsh-plugin-starter': 'cost-panel',
                style: { positionAnchor: anchorName },
              },
              h(
                'div',
                { className: 'dsh-plugin-starter__title' },
                h(
                  'span',
                  { className: 'dsh-plugin-starter__titleLabel' },
                  h(WalletOutlineIcon, {
                    className: 'dsh-plugin-starter__titleIcon',
                    size: 14,
                  }),
                  t('currentCostLabel'),
                ),
                h('span', { className: 'dsh-plugin-starter__titleValue' }, costText),
              ),
              h('div', {
                className: 'dsh-plugin-starter__rule',
                'aria-hidden': 'true',
              }),
              h(
                'dl',
                {
                  className: 'dsh-plugin-starter__details',
                  'data-starter-balance-details': 'true',
                },
                ...balanceRows.map(row => h(
                  React.Fragment,
                  { key: row.key },
                  h('dt', { 'data-starter-balance': row.key }, row.label),
                  h('dd', { 'data-starter-balance': row.key }, row.value),
                )),
              ),
              h('div', { className: 'dsh-plugin-starter__sectionLabel' }, t('dailyLabel')),
              weekReady
                ? h(
                    'dl',
                    {
                      className: 'dsh-plugin-starter__details',
                      'data-starter-daily-details': 'true',
                    },
                    ...week.week.days.map(day => h(
                      React.Fragment,
                      { key: day.date },
                      h('dt', {
                        className: 'dsh-plugin-starter__day',
                        'data-current-day': day.date === week.week.today ? 'true' : undefined,
                        'aria-current': day.date === week.week.today ? 'date' : undefined,
                      }, formatDayLabel(day.date, t)),
                      h('dd', null, formatCostEstimate(day, week.week.currency, t)),
                    )),
                  )
                : h(
                    'div',
                    {
                      className: 'dsh-plugin-starter__status',
                      'data-starter-week-status': week.status,
                    },
                    week.status === 'error' ? t('weekUnavailable') : t('weekLoading'),
                  ),
              h(
                'div',
                {
                  className: 'dsh-plugin-starter__total',
                  'data-starter-week-total': 'true',
                },
                h('span', null, t('weekTotalLabel')),
                h('span', { className: 'dsh-plugin-starter__totalValue' }, weekTotalText),
              ),
            ),
            document.body,
          )
        : null

      return h(React.Fragment, null, h('style', null, css), trigger, panel)
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote:account'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, { en, zh }),
          'dsh-plugin-starter: dictionaries',
        )

        // `$mount` claims an effect on this plugin's context, so the namespace
        // is withdrawn automatically when the Client plugin unloads. Keep the
        // strip usable even if the Host does not provide the new Remote.
        let remoteReady
        try {
          remoteReady = Promise.resolve(ctx.remote.$mount(COST_REMOTE_CONTRIBUTION))
            .catch((error) => {
              console.warn('dsh-plugin-starter: weekly cost Remote unavailable', error)
              return undefined
            })
        } catch (error) {
          console.warn('dsh-plugin-starter: weekly cost Remote unavailable', error)
          remoteReady = Promise.resolve(undefined)
        }

        const accountListeners = new Set()
        let lastSignedIn
        const notifyAccount = (event) => {
          for (const listener of [...accountListeners]) {
            try {
              listener(event)
            } catch (error) {
              console.error('dsh-plugin-starter: account listener failed', error)
            }
          }
        }
        ctx.effect(() => {
          const offChange = ctx.on('account-ui/change', (state, reset) => {
            const status = state && state.view ? state.view.status : undefined
            const signedIn = status === 'credential-stored' ? true : status === 'signed-out' ? false : undefined
            const shouldNotify = reset === true || signedIn !== lastSignedIn
            lastSignedIn = signedIn
            if (shouldNotify) notifyAccount({ type: 'change', reset: reset === true, signedIn })
          })
          const offRefresh = ctx.on('account-ui/refresh', () => {
            notifyAccount({ type: 'refresh' })
          })
          return () => {
            offChange()
            offRefresh()
            accountListeners.clear()
          }
        }, 'dsh-plugin-starter: account updates')

        const subscribeAccountUi = (listener) => {
          accountListeners.add(listener)
          return () => {
            accountListeners.delete(listener)
          }
        }

        const readBalance = async () => {
          try {
            const locale = ctx.locale.getSnapshot().active
            const accountUi = ctx.get('accountUi')
            let metadata
            if (accountUi !== undefined && accountUi !== null && typeof accountUi.clientMetadata === 'function') {
              try {
                metadata = accountUi.clientMetadata(locale)
              } catch (error) {
                metadata = undefined
              }
            }
            if (metadata === undefined) {
              const boot = globalThis.__DSH_BOOT__
              const releaseVersion = boot && boot.release && typeof boot.release.version === 'string'
                ? boot.release.version
                : ''
              metadata = {
                version: releaseVersion !== '' ? releaseVersion : '0.0.0',
                locale,
                timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
              }
            }

            const result = await ctx.remote.account.getBalance(metadata)
            if (result === null || typeof result !== 'object' || result.ok !== true) {
              return { status: 'error' }
            }
            if (result.value === null) return { status: 'signed-out' }
            if (result.value === null || typeof result.value !== 'object' || result.value.status !== 'ready') {
              return { status: 'error' }
            }
            const recharge = Array.isArray(result.value.value) ? result.value.value : []
            const bonus = Array.isArray(result.value.bonusWallets) ? result.value.bonusWallets : []
            const breakdown = formatWalletBreakdown(recharge, bonus)
            if (breakdown === null) return { status: 'error' }
            return { status: 'ready', ...breakdown }
          } catch (error) {
            return { status: 'error' }
          }
        }

        const readWeek = async () => {
          try {
            const mounted = await remoteReady
            if (typeof mounted !== 'function') {
              console.warn('dsh-plugin-starter: weekly cost Remote mount did not complete')
              return { status: 'error' }
            }
            // The namespace is mounted by this same plugin, so it cannot be a
            // declared inject dependency (that would wait on itself). Optional
            // service lookup reaches the namespace installed by `$mount`.
            const namespace = ctx.get('remote:starterCost')
            if (namespace === undefined || namespace === null || typeof namespace.week !== 'function') {
              console.warn('dsh-plugin-starter: weekly cost Remote namespace is unavailable')
              return { status: 'error' }
            }
            const result = await namespace.week()
            if (result === null || typeof result !== 'object' || result.ok !== true) {
              console.warn('dsh-plugin-starter: weekly cost Remote call failed', result?.error)
              return { status: 'error' }
            }
            const value = result.value
            if (value === null || typeof value !== 'object'
              || typeof value.weekStart !== 'string'
              || typeof value.today !== 'string'
              || typeof value.currency !== 'string'
              || !Array.isArray(value.days)
              || value.total === null || typeof value.total !== 'object') {
              console.warn('dsh-plugin-starter: weekly cost Remote returned an invalid snapshot')
              return { status: 'error' }
            }
            const validDays = value.days.every(day => (
              day !== null && typeof day === 'object'
              && typeof day.date === 'string'
              && typeof day.amount === 'number' && Number.isFinite(day.amount)
              && typeof day.pricedTokens === 'number'
              && typeof day.unpricedTokens === 'number'
            ))
            const validTotal = value.total !== null && typeof value.total === 'object'
              && typeof value.total.amount === 'number' && Number.isFinite(value.total.amount)
              && typeof value.total.pricedTokens === 'number'
              && typeof value.total.unpricedTokens === 'number'
            if (!validDays || !validTotal) {
              console.warn('dsh-plugin-starter: weekly cost Remote returned an invalid day')
              return { status: 'error' }
            }
            return { status: 'ready', week: value }
          } catch (error) {
            console.warn('dsh-plugin-starter: weekly cost refresh failed', error)
            return { status: 'error' }
          }
        }

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'dsh-plugin-starter.status',
          order: 50,
          locale: NS,
          inject: () => ({ readBalance, readWeek, subscribeAccountUi }),
        }, StarterStatus))
      },
    }
  },
})
