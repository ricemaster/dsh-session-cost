/** Pure greeting formatting, kept separate so it is easy to test. */

/**
 * @param {{ greeting: string, target: string }} value
 * @returns {string}
 */
export function composeGreeting({ greeting, target }) {
  return `${greeting}, ${target}!`
}

/**
 * Convert the tool's canonical value into the text the model reads.
 * @param {{ greeting: string, target: string, signature: string, generatedAt: string }} value
 * @param {{ includeTimestamp?: boolean }} [options]
 * @returns {string}
 */
export function formatGreeting(value, options = {}) {
  let text = composeGreeting(value)
  if (value.signature !== '') text += `\n${value.signature}`
  if (options.includeTimestamp !== false) text += `\nGenerated at ${value.generatedAt}`
  return text
}
