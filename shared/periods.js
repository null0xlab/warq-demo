/**
 * Single source of truth for reporting periods.
 *
 * Every current range, like-for-like comparison range, granularity decision and
 * boundary used by the dashboard, analytics, reports, sales views and exports is
 * derived here so the frontend and the server can never disagree about what a
 * period (or its comparison window) means. All boundaries are expressed as
 * Asia/Dhaka calendar date keys (YYYY-MM-DD) so a shop day starts and ends in the
 * shop's local time no matter where the browser or server runs.
 */
export const DHAKA_TIME_ZONE = 'Asia/Dhaka';
export const DHAKA_UTC_OFFSET_MINUTES = 360;
const DAY_MS = 86400000;

const dhakaFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DHAKA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function dhakaParts(nowMs = Date.now()) {
  const parts = dhakaFormatter.formatToParts(new Date(Number(nowMs)));
  const value = {};
  for (const part of parts) {
    if (part.type !== 'literal') value[part.type] = part.value;
  }
  return { year: Number(value.year), month: Number(value.month), day: Number(value.day) };
}

export function dateKeyFromParts({ year, month, day }) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseDateKey(key) {
  const match = String(key || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateKey(key) {
  return Boolean(parseDateKey(key));
}

export function dhakaTodayKey(nowMs = Date.now()) {
  return dateKeyFromParts(dhakaParts(nowMs));
}

export function addDaysToKey(key, days) {
  const parts = parseDateKey(key);
  if (!parts) return null;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return dateKeyFromParts({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  });
}

export function dayStartUtcMs(key) {
  const parts = parseDateKey(key);
  if (!parts) return NaN;
  return Date.UTC(parts.year, parts.month - 1, parts.day) - DHAKA_UTC_OFFSET_MINUTES * 60000;
}

export function dayEndUtcMs(key) {
  return dayStartUtcMs(key) + DAY_MS - 1;
}

export function compareDateKeys(left, right) {
  return String(left).localeCompare(String(right));
}

export function daysBetweenKeys(fromKey, toKey) {
  return Math.round((dayStartUtcMs(toKey) - dayStartUtcMs(fromKey)) / DAY_MS);
}

export function lastDayOfMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isLastDayOfMonthKey(key) {
  const parts = parseDateKey(key);
  if (!parts) return false;
  return parts.day === lastDayOfMonth(parts.year, parts.month);
}

export function monthKeyRange(year, month) {
  return {
    fromDate: dateKeyFromParts({ year, month, day: 1 }),
    toDate: dateKeyFromParts({ year, month, day: lastDayOfMonth(year, month) }),
  };
}

export function previousMonthParts(year, month) {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

/** Same calendar month/day in another year, clamped so Feb 29 becomes Feb 28. */
export function sameMonthDayInYear(key, targetYear) {
  const parts = parseDateKey(key);
  if (!parts) return null;
  const day = Math.min(parts.day, lastDayOfMonth(targetYear, parts.month));
  return dateKeyFromParts({ year: targetYear, month: parts.month, day });
}

/** The equal-length window immediately before `range` (used for trailing N days and custom ranges). */
export function previousEqualPeriod(range) {
  const length = daysBetweenKeys(range.fromDate, range.toDate) + 1;
  const previousTo = addDaysToKey(range.fromDate, -1);
  const previousFrom = addDaysToKey(previousTo, -(length - 1));
  return { fromDate: previousFrom, toDate: previousTo };
}

/**
 * Bucket size for trend widgets.
 *
 * A single shop day is broken into hours, ranges up to about three months stay
 * daily, and longer ranges roll up to months so every chart of the same period
 * is drawn at the same resolution.
 */
export function periodGranularity(fromDate, toDate, periodType = '') {
  if (!fromDate || !toDate) return 'month';
  const type = String(periodType || '').toLowerCase();
  const span = daysBetweenKeys(fromDate, toDate) + 1;
  if (type === 'today' || type === 'yesterday' || span <= 1) return 'hour';
  return span <= 90 ? 'day' : 'month';
}

function isFullCalendarMonth(fromParts, toParts, toDate) {
  return (
    fromParts.day === 1 &&
    fromParts.year === toParts.year &&
    fromParts.month === toParts.month &&
    isLastDayOfMonthKey(toDate)
  );
}

function isFullCalendarYear(fromParts, toParts) {
  return (
    fromParts.month === 1 &&
    fromParts.day === 1 &&
    toParts.month === 12 &&
    toParts.day === 31 &&
    fromParts.year === toParts.year
  );
}

/**
 * Like-for-like comparison window for a current range.
 *
 * - Full calendar month -> previous full calendar month.
 * - Month in progress -> the same elapsed day count of the previous month,
 *   clamped when the previous month is shorter (so Dec 1-9 compares to Nov 1-9).
 * - Full calendar year -> previous full calendar year.
 * - Year in progress -> the same elapsed span of the previous year, clamped
 *   (so Jan 1-Dec 9 2026 compares to Jan 1-Dec 9 2025).
 * - Anything else (today, yesterday, trailing N days, custom) -> the equal-length
 *   window immediately before the current range.
 * - No real range (All Time) -> null (there is nothing to compare against).
 */
export function comparisonPeriod({ fromDate, toDate, periodType } = {}) {
  const from = String(fromDate || '').trim();
  const to = String(toDate || '').trim();
  if (!isValidDateKey(from) || !isValidDateKey(to)) return null;
  if (compareDateKeys(from, to) > 0) return null;

  const fromParts = parseDateKey(from);
  const toParts = parseDateKey(to);
  const fullMonth = isFullCalendarMonth(fromParts, toParts, to);
  const fullYear = isFullCalendarYear(fromParts, toParts);
  const type = String(periodType || '').toLowerCase();

  if (type === 'month' || type === 'lastmonth') {
    const prev = previousMonthParts(fromParts.year, fromParts.month);
    const last = lastDayOfMonth(prev.year, prev.month);
    const elapsed = daysBetweenKeys(from, to) + 1;
    const endDay = fullMonth ? last : Math.min(elapsed, last);
    return {
      fromDate: dateKeyFromParts({ ...prev, day: 1 }),
      toDate: dateKeyFromParts({ ...prev, day: endDay }),
    };
  }

  if (type === 'year') {
    const prevYear = fromParts.year - 1;
    const prevTo = fullYear ? `${prevYear}-12-31` : sameMonthDayInYear(to, prevYear);
    return { fromDate: `${prevYear}-01-01`, toDate: prevTo };
  }

  if (fullMonth) {
    const prev = previousMonthParts(fromParts.year, fromParts.month);
    return monthKeyRange(prev.year, prev.month);
  }

  if (fullYear) {
    const prevYear = fromParts.year - 1;
    return { fromDate: `${prevYear}-01-01`, toDate: `${prevYear}-12-31` };
  }

  return previousEqualPeriod({ fromDate: from, toDate: to });
}

/** Normalized period identity derived from a date range and an optional period type. */
export function describePeriod({ fromDate, toDate, periodType } = {}) {
  const from = String(fromDate || '').trim();
  const to = String(toDate || '').trim();
  if (!isValidDateKey(from) || !isValidDateKey(to) || compareDateKeys(from, to) > 0) {
    return { isAllTime: true, fromDate: null, toDate: null, spanDays: null, granularity: 'month', type: 'all' };
  }
  const type = String(periodType || '').toLowerCase() || 'custom';
  return {
    isAllTime: false,
    fromDate: from,
    toDate: to,
    spanDays: daysBetweenKeys(from, to) + 1,
    granularity: periodGranularity(from, to, type),
    type,
  };
}
