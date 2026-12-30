/** Calendar helpers for the Beijing (UTC+8, no daylight saving) week. */
const DAY_MS = 24 * 60 * 60 * 1000
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * @param {number} timeMs Unix epoch milliseconds
 * @returns {string} Beijing date as YYYY-MM-DD
 */
export function beijingDateKey(timeMs) {
  return new Date(timeMs + BEIJING_OFFSET_MS).toISOString().slice(0, 10)
}

/**
 * @param {string} dateKey YYYY-MM-DD
 * @param {number} days signed day offset
 * @returns {string} shifted YYYY-MM-DD
 */
export function addDateDays(dateKey, days) {
  if (!DATE_PATTERN.test(dateKey)) throw new TypeError(`invalid date key: ${dateKey}`)
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10)
}

/**
 * @param {string} dateKey YYYY-MM-DD
 * @returns {number} JavaScript weekday, Sunday = 0
 */
export function weekdayOfDate(dateKey) {
  if (!DATE_PATTERN.test(dateKey)) throw new TypeError(`invalid date key: ${dateKey}`)
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

/**
 * @param {string} dateKey YYYY-MM-DD
 * @returns {string} Monday of that date's week
 */
export function mondayOfDate(dateKey) {
  const weekday = weekdayOfDate(dateKey)
  return addDateDays(dateKey, -((weekday + 6) % 7))
}

/**
 * @param {string} today YYYY-MM-DD
 * @returns {string[]} Monday through today, inclusive
 */
export function datesFromMondayTo(today) {
  const monday = mondayOfDate(today)
  const dates = []
  for (let cursor = monday; cursor <= today; cursor = addDateDays(cursor, 1)) {
    dates.push(cursor)
  }
  return dates
}
