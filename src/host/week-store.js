/**
 * DSH built-in JSON storage adapter for the weekly cost cache. The value is a
 * reconstructable cache: session logs remain the source of truth, so a
 * missing, stale, or malformed cache is rebuilt rather than trusted.
 */
const UNIT_NAME = 'starter_cost_week'
const TABLE_NAME = 'state'
const RECORD_KEY = 'current'
const UNIT_VERSION = 1

/**
 * @param {any} storage optional `ctx.storage` service
 */
export function createWeekStore(storage) {
  let unitPromise
  let closed = false

  async function open() {
    if (closed) return null
    if (unitPromise !== undefined) return unitPromise
    unitPromise = (async () => {
      if (storage === undefined || storage === null || storage.backend === undefined) return null
      let backend
      try {
        backend = storage.backend.get('json')
      } catch {
        // The composition may mount storage without the optional JSON backend.
        // The weekly view still works from in-memory aggregation.
        return null
      }
      if (backend === undefined || backend === null || backend.kv === undefined) return null
      return backend.kv.open({
        name: UNIT_NAME,
        version: UNIT_VERSION,
        tables: [TABLE_NAME],
        hasGlobal: false,
        layout: 'single',
      })
    })()
    return unitPromise
  }

  return {
    async load() {
      const unit = await open()
      if (unit === null) return null
      const snapshot = await unit.loadAll()
      const table = snapshot?.tables?.[TABLE_NAME]
      if (table === undefined || table === null) return null
      return table[RECORD_KEY] ?? null
    },

    async save(value) {
      const unit = await open()
      if (unit === null) return false
      await unit.putRecord(TABLE_NAME, RECORD_KEY, value)
      return true
    },

    async close() {
      if (closed) return
      closed = true
      if (unitPromise === undefined) return
      try {
        const unit = await unitPromise
        await unit?.close()
      } finally {
        unitPromise = undefined
      }
    },
  }
}
