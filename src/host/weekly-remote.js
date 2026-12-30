/**
 * Source-mode Remote surface for the weekly cost cache. The Typert Gateway
 * discovers the visible `typertRemote` binding and the versioned prototype
 * marker; plain JavaScript therefore does not need generated Host artifacts.
 */
const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods'
const SERVICE_KEY = 'starterCostRemote'
const NAMESPACE = 'starterCost'

export class StarterCostRemote {
  /**
   * @param {any} ctx Host plugin/scope context
   * @param {{ snapshot: () => Promise<object> }} tracker weekly cost aggregator
   */
  constructor(ctx, tracker) {
    this.ctx = ctx
    this.tracker = tracker
    this.typertRemote = Object.freeze({
      service: this,
      serviceKey: SERVICE_KEY,
      namespace: NAMESPACE,
    })
  }

  /**
   * @returns {Promise<object>} Monday-through-today cost estimates for all Sessions
   */
  async week() {
    return await this.tracker.snapshot()
  }
}

Object.defineProperty(StarterCostRemote.prototype, REMOTE_METHOD_DESCRIPTOR, {
  configurable: true,
  value: Object.freeze({
    version: 1,
    methods: Object.freeze([
      Object.freeze({
        method: 'week',
        invocation: Object.freeze({ kind: 'direct' }),
      }),
    ]),
  }),
})

export const STARTER_COST_REMOTE_SERVICE = SERVICE_KEY
export const STARTER_COST_REMOTE_NAMESPACE = NAMESPACE
