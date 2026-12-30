import { resolveConfig } from './src/host/config.js'
import { createStarterTool } from './src/host/tool.js'
import { createCostProjectionDefinition } from './src/host/cost-projection.js'
import { createWeeklyCostTracker } from './src/host/weekly-cost.js'
import { createWeekStore } from './src/host/week-store.js'
import {
  StarterCostRemote,
  STARTER_COST_REMOTE_SERVICE,
} from './src/host/weekly-remote.js'

export const name = 'dsh-plugin-starter'

// The tools service must be ready before this plugin activates. The cost
// projection is an optional capability and waits for sessionProjections below.
export const inject = ['tools']

/**
 * Register the starter plugin's Host capabilities.
 * The registration below is an effect of this plugin and is removed on unload,
 * disable, or hot replacement.
 * @param {any} ctx
 * @param {unknown} config
 */
export function apply(ctx, config) {
  const settings = resolveConfig(config)

  ctx.effect(
    () => ctx.tools.register(createStarterTool(settings)),
    'dsh-plugin-starter: starter_hello tool',
  )

  ctx.inject(['sessionProjections'], async (scope) => {
    await scope.sessionProjections.register(createCostProjectionDefinition(settings.cost))
  })

  // The weekly view is a Host aggregate over every Session, not a Session
  // projection. Its cache uses DSH's built-in JSON storage and is rebuilt from
  // the durable logs whenever the price fingerprint changes or on restart.
  ctx.inject(['sessionQuery', 'storage'], (scope) => {
    const store = createWeekStore(scope.storage)
    const tracker = createWeeklyCostTracker({
      costConfig: settings.cost,
      sessionQuery: scope.sessionQuery,
      store,
    })
    scope.effect(() => {
      const off = scope.on('session/event', (session, event) => {
        tracker.handleLive(session.id, event)
      }, { global: true })
      tracker.start()
      return async () => {
        off()
        await tracker.dispose()
      }
    }, 'dsh-plugin-starter: weekly cost aggregation')
    scope.provide(STARTER_COST_REMOTE_SERVICE, new StarterCostRemote(scope, tracker))
  })
}
