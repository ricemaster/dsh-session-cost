import { PLUGIN_ID } from './config.js'
import { formatGreeting } from './greeting.js'

export const TOOL_NAME = 'starter_hello'

const MAX_NAME_LENGTH = 80

/**
 * Build a raw JSON-Schema tool definition. Raw tools own their argument
 * validation, so validateInput below checks every accepted shape.
 * @param {Readonly<{ greeting: string, target: string, signature: string, includeTimestamp: boolean }>} settings
 * @param {{ now?: () => Date }} [options]
 */
export function createStarterTool(settings, options = {}) {
  const now = options.now ?? (() => new Date())

  return {
    name: TOOL_NAME,
    description:
      'Return a greeting from the DSH plugin starter. Use it to check that the starter plugin is active or to produce a sample greeting.',
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          maxLength: MAX_NAME_LENGTH,
          description: `Who to greet. At most ${MAX_NAME_LENGTH} characters; surrounding whitespace is trimmed. Omit or leave blank to use the target configured in the plugin.`,
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          plugin: { type: 'string' },
          greeting: { type: 'string' },
          target: { type: 'string' },
          signature: { type: 'string' },
          generatedAt: { type: 'string' },
        },
        required: ['plugin', 'greeting', 'target', 'signature', 'generatedAt'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{
          type: 'text',
          text: formatGreeting(value, { includeTimestamp: settings.includeTimestamp }),
        }]
      },
    },
    async execute(args, exec) {
      exec?.signal?.throwIfAborted()
      const input = validateInput(args)

      return {
        plugin: PLUGIN_ID,
        greeting: settings.greeting,
        target: input.name ?? settings.target,
        signature: settings.signature,
        generatedAt: now().toISOString(),
      }
    },
  }
}

/**
 * @param {unknown} args
 * @returns {{ name?: string }}
 */
function validateInput(args) {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    throw new TypeError(`${TOOL_NAME}: arguments must be an object`)
  }

  for (const key of Object.keys(args)) {
    if (key !== 'name') {
      throw new TypeError(`${TOOL_NAME}: unknown argument "${key}"`)
    }
  }

  const { name } = args
  if (name === undefined) return {}
  if (typeof name !== 'string') {
    throw new TypeError(`${TOOL_NAME}: "name" must be a string`)
  }

  const trimmed = name.trim()
  if (trimmed === '') return {}
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new TypeError(`${TOOL_NAME}: "name" must be at most ${MAX_NAME_LENGTH} characters`)
  }
  return { name: trimmed }
}
