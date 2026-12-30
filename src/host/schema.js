/**
 * Minimal parse-compatible schema objects.
 *
 * DSH 0.4.x validates projection state and wire views through `.parse()`.
 * Implementing that small surface here keeps the bundle dependency-free.
 * safeParse is included for callers that prefer the conventional result shape.
 */
export function createSchema(validate) {
  const parse = (value) => validate(value)
  return {
    parse,
    safeParse(value) {
      try {
        return { success: true, data: parse(value) }
      } catch (error) {
        return { success: false, error }
      }
    },
  }
}
