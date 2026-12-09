/**
 * Deterministic Asia/Dhaka date resolution. Every boundary used by the
 * assistant, insights and appointments is derived here from the server clock,
 * never from a browser clock or model output.
 */
export const DHAKA_TIME_ZONE = 'Asia/Dhaka';
export const DHAKA_UTC_OFFSET_MINUTES = 360;
const DAY_MS = 86400000;

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DHAKA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function dhakaParts(nowMs = Date.now()) {
  const parts = dateFormatter.formatToParts(new Date(nowMs));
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

export function localDayStartIso(key) {
  return new Date(dayStartUtcMs(key)).toISOString();
}

export function localDayEndIso(key) {
  return new Date(dayEndUtcMs(key)).toISOString();
}

export function compareDateKeys(left, right) {
  return String(left).localeCompare(String(right));
}

export function daysBetweenKeys(fromKey, toKey) {
  return Math.round((dayStartUtcMs(toKey) - dayStartUtcMs(fromKey)) / DAY_MS);
}

export function isoWeekday(key) {
  const parts = parseDateKey(key);
  if (!parts) return null;
  const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

const ENGLISH_WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export const WEEKDAY_ALIASES = {
  1: ['monday', 'sombar', 'sombar', 'shombar', 'সোমবার'],
  2: ['tuesday', 'mongolbar', 'mongolbar', 'মঙ্গলবার'],
  3: ['wednesday', 'budhbar', 'budbar', 'বুধবার'],
  4: ['thursday', 'brihoshpotibar', 'brihaspatibar', 'বৃহস্পতিবার'],
  5: ['friday', 'shukrobar', 'shukrabar', 'শুক্রবার'],
  6: ['saturday', 'shonibar', 'shanibar', 'শনিবার'],
  7: ['sunday', 'robibar', 'rabibar', 'রবিবার'],
};

export function weekdayLabel(iso) {
  return WEEKDAY_ALIASES[iso]?.[0] || '';
}

const DIGIT_MAP = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

/** Convert Bengali/Devanagari/Arabic-Indic digits to ASCII digits. */
export function toAsciiDigits(value) {
  return String(value || '').replace(/[\u09E6-\u09EF\u0966-\u096F\u0660-\u0669\u06F0-\u06F9]/g, (digit) => DIGIT_MAP[digit] || digit);
}

function normalizeExpression(value) {
  return toAsciiDigits(value)
    .toLowerCase()
    .replace(/[।,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Month aliases in English, romanized Bengali and Bengali script. The assistant
 * receives requests such as "নভেম্বর মাসের হিসাব", "November sales" and
 * "compare November with October", so a month name must resolve to a real
 * Asia/Dhaka period instead of silently falling back to the current month.
 */
export const MONTH_ALIASES = {
  1: ['january', 'জানুয়ারি', 'জানুয়ারি'],
  2: ['february', 'ফেব্রুয়ারি', 'ফেব্রুয়ারি'],
  3: ['march', 'মার্চ'],
  4: ['april', 'এপ্রিল'],
  5: ['may', 'মে'],
  6: ['june', 'জুন'],
  7: ['july', 'jul', 'জুলাই'],
  8: ['august', 'aug', 'আগস্ট'],
  9: ['september', 'sept', 'sep', 'সেপ্টেম্বর'],
  10: ['october', 'oct', 'অক্টোবর'],
  11: ['november', 'nov', 'নভেম্বর'],
  12: ['december', 'dec', 'ডিসেম্বর'],
};

export function monthName(month) {
  return {
    1: 'January', 2: 'February', 3: 'March', 4: 'April', 5: 'May', 6: 'June',
    7: 'July', 8: 'August', 9: 'September', 10: 'October', 11: 'November', 12: 'December',
  }[month] || '';
}

function findMonthMentions(text) {
  const mentions = [];
  for (const [month, aliases] of Object.entries(MONTH_ALIASES)) {
    for (const alias of aliases) {
      if (/[^\x00-\x7F]/.test(alias)) {
        const pattern = new RegExp(`${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\u0980-\\u09FF])`, 'g');
        let match;
        while ((match = pattern.exec(text))) {
          mentions.push({ month: Number(month), index: match.index, length: alias.length });
        }
      } else {
        // "may" is also an English modal verb, so it only counts as a month
        // when a month context or a year follows it.
        const pattern = alias === 'may'
          ? /(?:^|[^a-z])(may)(?=\s+(?:\d{4}|month|sales?\b|revenue|profit|returns?\b|income|loss|hisab|becha|bikri|বিক্রি|হিসাব))/g
          : new RegExp(`(?:^|[^a-z])(${alias})(?![a-z])`, 'g');
        let match;
        while ((match = pattern.exec(text))) {
          mentions.push({ month: Number(month), index: match.index + match[0].indexOf(match[1]), length: alias.length });
        }
      }
    }
  }
  const byPosition = new Map();
  for (const mention of mentions) {
    const key = `${mention.index}:${mention.month}`;
    const existing = byPosition.get(key);
    if (!existing || mention.length > existing.length) byPosition.set(key, mention);
  }
  return [...byPosition.values()].sort((a, b) => a.index - b.index);
}

function yearAfterMention(text, mention) {
  const tail = text.slice(mention.index + mention.length, mention.index + mention.length + 14);
  const match = tail.match(/^[^0-9]{0,6}((?:19|20)\d{2})\b/);
  return match ? Number(match[1]) : null;
}

function resolveMonthRange(month, yearHint, nowMs) {
  const today = dhakaParts(nowMs);
  let year = yearHint;
  if (!year) {
    year = today.year;
    // Without an explicit year, a month later than the current one means the
    // most recent completed occurrence, never a future one.
    if (month > today.month) year -= 1;
  }
  const full = monthRangeForParts({ year, month });
  const isCurrent = year === today.year && month === today.month;
  const isFuture = year > today.year || (year === today.year && month > today.month);
  if (isCurrent) {
    return { ...currentMonthToDate(nowMs), kind: 'month_to_date', monthInProgress: true, month, year };
  }
  return {
    ...full,
    kind: isFuture ? 'future_month' : 'month',
    future: isFuture,
    month,
    year,
    label: formatPeriodLabel(full.fromDate, full.toDate),
  };
}

/**
 * Parse one or more explicit month names into deterministic Dhaka ranges.
 * Two named months become a comparison: the later month is the current side and
 * the earlier month is capped to the same elapsed day count when the later
 * month is still in progress, so an incomplete month is never compared against
 * a complete one as if both were final.
 */
export function parseMonthNameExpression(text, nowMs = Date.now()) {
  const mentions = findMonthMentions(text);
  if (!mentions.length) return null;
  if (mentions.length > 3) return { ambiguous: true };
  const ranges = mentions.map((mention) => resolveMonthRange(mention.month, yearAfterMention(text, mention), nowMs));
  if (ranges.some((range) => range.future)) {
    return { future: true, label: formatPeriodLabel(ranges[0].fromDate, ranges[0].toDate) };
  }
  if (ranges.length === 1) return ranges[0];
  const ordered = [...ranges].sort((a, b) => compareDateKeys(a.fromDate, b.fromDate));
  const earlier = ordered[0];
  const later = ordered[ordered.length - 1];
  let comparison = { fromDate: earlier.fromDate, toDate: earlier.toDate };
  if (later.kind === 'month_to_date') {
    // Compare like with like: the same number of elapsed days from the earlier
    // month's start (e.g. Nov 1-15 vs Oct 1-15), never a partial month against
    // a complete one.
    const elapsed = daysBetweenKeys(later.fromDate, later.toDate) + 1;
    const cappedEnd = addDaysToKey(earlier.fromDate, elapsed - 1);
    comparison = {
      fromDate: earlier.fromDate,
      toDate: compareDateKeys(cappedEnd, earlier.toDate) > 0 ? earlier.toDate : cappedEnd,
    };
  }
  return {
    fromDate: later.fromDate,
    toDate: later.toDate,
    kind: 'month_comparison',
    monthInProgress: later.kind === 'month_to_date',
    comparison,
    label: formatPeriodLabel(later.fromDate, later.toDate),
  };
}

function monthRangeForParts({ year, month }) {
  const fromDate = dateKeyFromParts({ year, month, day: 1 });
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { fromDate, toDate: dateKeyFromParts({ year, month, day: lastDay }) };
}

export function currentMonthToDate(nowMs = Date.now()) {
  const parts = dhakaParts(nowMs);
  return {
    fromDate: dateKeyFromParts({ ...parts, day: 1 }),
    toDate: dateKeyFromParts(parts),
    kind: 'month_to_date',
    label: 'This month to date',
  };
}

export function previousCalendarMonth(nowMs = Date.now()) {
  const parts = dhakaParts(nowMs);
  const year = parts.month === 1 ? parts.year - 1 : parts.year;
  const month = parts.month === 1 ? 12 : parts.month - 1;
  const range = monthRangeForParts({ year, month });
  return { ...range, kind: 'previous_month', label: 'Previous calendar month' };
}

export function previousMonthToDateEquivalent(nowMs = Date.now()) {
  const current = currentMonthToDate(nowMs);
  const previous = previousCalendarMonth(nowMs);
  const elapsed = daysBetweenKeys(current.fromDate, current.toDate) + 1;
  const end = addDaysToKey(previous.fromDate, elapsed - 1);
  const capped = compareDateKeys(end, previous.toDate) > 0 ? previous.toDate : end;
  return { fromDate: previous.fromDate, toDate: capped, kind: 'previous_month_to_date', label: 'Previous month to date' };
}

export function lastNDays(n, nowMs = Date.now()) {
  const toDate = dhakaTodayKey(nowMs);
  const fromDate = addDaysToKey(toDate, -(Math.max(1, Math.min(366, n)) - 1));
  return { fromDate, toDate, kind: 'last_n_days', label: `Last ${n} days` };
}

/** Trailing calendar months, clamped to the target month's last day. */
export function lastNCalendarMonths(n, nowMs = Date.now()) {
  const count = Math.max(1, Math.min(24, Number(n) || 0));
  const toDate = dhakaTodayKey(nowMs);
  const [year, month, day] = toDate.split('-').map(Number);
  const total = year * 12 + (month - 1) - count;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12 + 12) % 12 + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const fromDate = dateKeyFromParts({
    year: targetYear,
    month: targetMonth,
    day: Math.min(day, lastDay),
  });
  return { fromDate, toDate, kind: 'last_n_months', label: `Last ${count} months` };
}

export function previousEqualPeriod(range) {
  const length = daysBetweenKeys(range.fromDate, range.toDate) + 1;
  const previousTo = addDaysToKey(range.fromDate, -1);
  const previousFrom = addDaysToKey(previousTo, -(length - 1));
  return { fromDate: previousFrom, toDate: previousTo };
}

export function validatePeriodRange(fromDate, toDate, maxDays = 366) {
  if (!isValidDateKey(fromDate) || !isValidDateKey(toDate)) {
    return { ok: false, reason: 'invalid_date' };
  }
  if (compareDateKeys(fromDate, toDate) > 0) return { ok: false, reason: 'reversed' };
  if (daysBetweenKeys(fromDate, toDate) + 1 > maxDays) return { ok: false, reason: 'too_long' };
  return { ok: true };
}

export function formatPeriodLabel(fromDate, toDate) {
  const format = (key) => {
    const parts = parseDateKey(key);
    if (!parts) return key;
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)));
  };
  return fromDate === toDate ? format(fromDate) : `${format(fromDate)} – ${format(toDate)}`;
}

export function parsePeriodExpression(value, nowMs = Date.now()) {
  const text = normalizeExpression(value);
  if (!text) return null;

  const explicitPair = text.match(/(\d{4}-\d{2}-\d{2})\s*(?:to|theke|থেকে|–|-|—)\s*(\d{4}-\d{2}-\d{2})/);
  if (explicitPair) {
    const range = { fromDate: explicitPair[1], toDate: explicitPair[2], kind: 'explicit' };
    if (!validatePeriodRange(range.fromDate, range.toDate).ok) return { ambiguous: true };
    return { ...range, label: formatPeriodLabel(range.fromDate, range.toDate) };
  }

  const singleIso = text.match(/^\s*(\d{4}-\d{2}-\d{2})\s*$/);
  if (singleIso && isValidDateKey(singleIso[1])) {
    return {
      fromDate: singleIso[1],
      toDate: singleIso[1],
      kind: 'explicit',
      label: formatPeriodLabel(singleIso[1], singleIso[1]),
    };
  }

  const namedDate = parseNamedDateExpression(text, nowMs);
  if (namedDate) return namedDate;

  // "গতকাল থেকে আজ" / "yesterday to today" is a two-day span, not yesterday.
  if (/(?:গতকাল|yesterday)\s*(?:থেকে|to|theke)\s*(?:আজ|today)/.test(text)) {
    const toDate = dhakaTodayKey(nowMs);
    const fromDate = addDaysToKey(toDate, -1);
    return { fromDate, toDate, kind: 'explicit', label: formatPeriodLabel(fromDate, toDate) };
  }

  const realtime = parseRealtimeExpression(text, nowMs);
  if (realtime) return realtime;

  const thisMonth = /(this\s+month|current\s+month|ei\s*ma(?:sh|s)|e\s*ma(?:sh|s)|এই\s*মাস|চলতি\s*মাস|এ\s*মাস)/.test(text);
  const lastMonth = /(last\s+month|previous\s+month|gato\s*ma(?:sh|s)|gata\s*ma(?:sh|s)|গত\s*মাস|বিগত\s*মাস|আগের\s*মাস)/.test(text);
  if (thisMonth && lastMonth) return { ambiguous: true };
  if (lastMonth) return previousCalendarMonth(nowMs);
  if (thisMonth) return currentMonthToDate(nowMs);

  const namedMonth = parseMonthNameExpression(text, nowMs);
  if (namedMonth) return namedMonth;

  // Bangladesh seasonal windows. These are approximate calendar windows (the
  // Eid dates follow the lunar calendar elsewhere); a season in progress is
  // clamped to today so no future sales are implied.
  const summer = /(summer|grishma|garmi|গরম|গ্রীষ্ম)/.test(text);
  const winter = /(winter|sh[ie]{2}t|sheetkal|শীত|শীতকাল)/.test(text);
  const monsoon = /(monsoon|barsha|বর্ষা|বর্ষাকাল)/.test(text);
  const puja = /(puja|pujo|autumn|shorot|শরৎ|দুর্গা)/.test(text);
  const seasonName = summer ? 'summer' : winter ? 'winter' : monsoon ? 'monsoon' : puja ? 'puja' : null;
  if (seasonName) {
    const season = seasonRange(seasonName, nowMs);
    if (season) return season;
  }

  const lastDays = text.match(new RegExp(`(?:last|past|previous|recent|শেষ|গত|বিগত)\\s*${NUMBER}\\s*${DAY_UNIT}`));
  if (lastDays) return lastNDays(numberValue(lastDays[1]), nowMs);

  const previousNDays = text.match(new RegExp(`${NUMBER}\\s*${DAY_UNIT}\\s*(?:ago|age|আগে)`));
  if (previousNDays) return lastNDays(numberValue(previousNDays[1]), nowMs);

  // "৭ দিনের বিক্রি" / "7 day sales" name a lookback span without "last".
  const spanDays = text.match(new RegExp(`(?<!\\d)${NUMBER}\\s*${DAY_UNIT}(?:ের|ে)?(?:\\s|$|,)`));
  if (spanDays) return lastNDays(numberValue(spanDays[1]), nowMs);

  const spanMonths = text.match(new RegExp(`(?<!\\d)${NUMBER}\\s*(?:months?|মাস)(?:ের|ে)?(?:\\s|$|,)`));
  if (spanMonths) return lastNCalendarMonths(numberValue(spanMonths[1]), nowMs);

  if (/(today|ajke|aj\b|আজ|আজকে)/.test(text)) {
    const key = dhakaTodayKey(nowMs);
    return { fromDate: key, toDate: key, kind: 'day', label: 'Today' };
  }
  if (/(yesterday|gotokal|গতকাল)/.test(text)) {
    const key = addDaysToKey(dhakaTodayKey(nowMs), -1);
    return { fromDate: key, toDate: key, kind: 'day', label: 'Yesterday' };
  }

  const thisWeek = /(this\s+week|current\s+week|ei\s*sop?taho|এই\s*সপ্তাহ|চলতি\s*সপ্তাহ)/.test(text);
  if (thisWeek) return currentWeekToDate(nowMs);

  return null;
}

function weekdayFromAlias(text) {
  const source = String(text || '').toLowerCase();
  for (const [iso, aliases] of Object.entries(WEEKDAY_ALIASES)) {
    for (const alias of aliases) {
      if (/[^\x00-\x7F]/.test(alias)) {
        if (source.includes(alias)) return Number(iso);
      } else if (new RegExp(`\\b${alias}\\b`, 'i').test(source)) {
        return Number(iso);
      }
    }
  }
  return null;
}

export function parseDateExpression(value, nowMs = Date.now()) {
  const text = normalizeExpression(value);
  if (!text) return { error: 'empty' };
  const today = dhakaTodayKey(nowMs);

  const iso = text.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (iso) {
    if (!isValidDateKey(iso[1])) return { error: 'invalid_date' };
    return { dateKey: iso[1], source: 'iso' };
  }

  if (/(today|ajke|aj\b|আজ)/.test(text)) return { dateKey: today, source: 'today' };
  if (/(tomorrow|agami\s*kal|আগামীকাল)/.test(text)) {
    return { dateKey: addDaysToKey(today, 1), source: 'tomorrow' };
  }
  if (/(day\s+after\s+tomorrow|parshu|porShu|পরশু)/i.test(text)) {
    return { dateKey: addDaysToKey(today, 2), source: 'day_after_tomorrow' };
  }

  const nextMatch = /(?:next|agami|আগামী)\s+(.+)$/.exec(text) || /(?:^|\s)(monday|tuesday|wednesday|thursday|friday|saturday|sunday|sombar|mongolbar|budhbar|brihoshpotibar|shukrobar|shonibar|robibar)(?:$|\s)/i.exec(text);
  if (nextMatch) {
    const weekday = weekdayFromAlias(nextMatch[1] || nextMatch[0]);
    if (weekday) {
      const todayIso = isoWeekday(today);
      let offset = weekday - todayIso;
      if (offset <= 0) offset += 7;
      return { dateKey: addDaysToKey(today, offset), source: 'next_weekday', weekday };
    }
  }

  return { error: 'unrecognized' };
}

export function validateServiceDate(dateKey, { nowMs = Date.now(), horizonDays = 60 } = {}) {
  if (!isValidDateKey(dateKey)) return { ok: false, reason: 'invalid_date' };
  const today = dhakaTodayKey(nowMs);
  if (compareDateKeys(dateKey, today) < 0) return { ok: false, reason: 'past' };
  if (daysBetweenKeys(today, dateKey) > horizonDays) return { ok: false, reason: 'out_of_horizon' };
  return { ok: true };
}

export function validateOperatingWeekdays(value) {
  if (!Array.isArray(value) || value.length === 0) return { ok: false, reason: 'empty' };
  const seen = new Set();
  for (const item of value) {
    if (!Number.isInteger(item) || item < 1 || item > 7) return { ok: false, reason: 'invalid_weekday' };
    if (seen.has(item)) return { ok: false, reason: 'duplicate_weekday' };
    seen.add(item);
  }
  return { ok: true, value: [...seen].sort((a, b) => a - b) };
}

export function validateHolidayKeys(value) {
  if (!Array.isArray(value)) return { ok: false, reason: 'invalid_holidays' };
  const seen = new Set();
  for (const item of value) {
    if (!isValidDateKey(item)) return { ok: false, reason: 'invalid_holiday' };
    seen.add(item);
  }
  return { ok: true, value: [...seen].sort() };
}

/* ------------------------------------------------------------------------- *
 * Real-time Asia/Dhaka windows.
 *
 * Business questions such as "what sold in the last 30 minutes" or "show me
 * the last hour" cannot be expressed as a calendar day. Every boundary below
 * is still derived from the server clock in Asia/Dhaka, and callers receive
 * both the exact millisecond window and the covering Dhaka date keys so the
 * existing day-based tools keep working unchanged.
 * ------------------------------------------------------------------------- */

export function dhakaClockParts(nowMs = Date.now()) {
  const shifted = new Date(Number(nowMs) + DHAKA_UTC_OFFSET_MINUTES * 60000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

export function dhakaWallClockMs(parts = {}) {
  const { year, month, day, hour = 0, minute = 0, second = 0 } = parts;
  return Date.UTC(year, month - 1, day, hour, minute, second) - DHAKA_UTC_OFFSET_MINUTES * 60000;
}

function windowFromMs(fromMs, toMs, kind, label) {
  const start = Math.min(Number(fromMs), Number(toMs));
  const end = Math.max(Number(fromMs), Number(toMs));
  return {
    fromDate: dateKeyFromParts(dhakaClockParts(start)),
    toDate: dateKeyFromParts(dhakaClockParts(end)),
    fromMs: start,
    toMs: end,
    kind,
    label,
  };
}

export function formatWindowLabel(fromMs, toMs) {
  const start = new Date(Number(fromMs));
  const end = new Date(Number(toMs));
  const startParts = dhakaClockParts(fromMs);
  const endParts = dhakaClockParts(toMs);
  const dateFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: DHAKA_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: DHAKA_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  });
  const sameDay =
    startParts.year === endParts.year &&
    startParts.month === endParts.month &&
    startParts.day === endParts.day;
  if (sameDay) {
    return `${dateFormat.format(start)}, ${timeFormat.format(start)} to ${timeFormat.format(end)} (Asia/Dhaka)`;
  }
  return `${dateFormat.format(start)}, ${timeFormat.format(start)} to ${dateFormat.format(end)}, ${timeFormat.format(end)} (Asia/Dhaka)`;
}

export function lastNMinutes(n, nowMs = Date.now()) {
  const minutes = Math.max(1, Math.min(1440, Number(n) || 0));
  const toMs = Number(nowMs);
  const fromMs = toMs - minutes * 60000;
  return windowFromMs(fromMs, toMs, 'last_minutes', `Last ${minutes} minute${minutes === 1 ? '' : 's'}`);
}

export function lastNHours(n, nowMs = Date.now()) {
  const hours = Math.max(1, Math.min(72, Number(n) || 0));
  const toMs = Number(nowMs);
  const fromMs = toMs - hours * 3600000;
  return windowFromMs(fromMs, toMs, 'last_hours', `Last ${hours} hour${hours === 1 ? '' : 's'}`);
}

export function rightNowWindow(nowMs = Date.now()) {
  return { ...lastNMinutes(30, nowMs), kind: 'right_now', label: 'Last 30 minutes (right now)' };
}

export function thisHourToDate(nowMs = Date.now()) {
  const parts = dhakaClockParts(nowMs);
  const fromMs = dhakaWallClockMs({ ...parts, minute: 0, second: 0 });
  return windowFromMs(fromMs, nowMs, 'hour_to_date', 'This hour to date');
}

function hour12Label(hour, minute) {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function todaySinceHour(hour, minute = 0, nowMs = Date.now()) {
  const parts = dhakaClockParts(nowMs);
  const safeHour = Math.max(0, Math.min(23, Number(hour) || 0));
  const safeMinute = Math.max(0, Math.min(59, Number(minute) || 0));
  const fromMs = dhakaWallClockMs({ ...parts, hour: safeHour, minute: safeMinute, second: 0 });
  if (fromMs >= Number(nowMs)) return null;
  return windowFromMs(
    fromMs,
    nowMs,
    'today_since_hour',
    `Today since ${hour12Label(safeHour, safeMinute)}`,
  );
}

export function aroundClockTime(hour, minute = 0, nowMs = Date.now()) {
  const parts = dhakaClockParts(nowMs);
  const safeHour = Math.max(0, Math.min(23, Number(hour) || 0));
  const safeMinute = Math.max(0, Math.min(59, Number(minute) || 0));
  const center = dhakaWallClockMs({ ...parts, hour: safeHour, minute: safeMinute, second: 0 });
  return windowFromMs(
    center - 30 * 60000,
    center + 30 * 60000,
    'around_time',
    `Around ${hour12Label(safeHour, safeMinute)} (plus or minus 30 minutes)`,
  );
}

export function thisYearToDate(nowMs = Date.now()) {
  const parts = dhakaClockParts(nowMs);
  const fromDate = dateKeyFromParts({ year: parts.year, month: 1, day: 1 });
  const toDate = dateKeyFromParts(parts);
  return {
    fromDate,
    toDate,
    fromMs: dayStartUtcMs(fromDate),
    toMs: Number(nowMs),
    kind: 'year_to_date',
    label: 'This year to date',
  };
}

export function calendarYear(year, nowMs = Date.now()) {
  const target = Number(year);
  const currentYear = dhakaClockParts(nowMs).year;
  if (target === currentYear) return thisYearToDate(nowMs);
  const fromDate = `${String(target).padStart(4, '0')}-01-01`;
  const toDate = `${String(target).padStart(4, '0')}-12-31`;
  const isFuture = compareDateKeys(fromDate, dhakaTodayKey(nowMs)) > 0;
  return {
    fromDate,
    toDate,
    fromMs: dayStartUtcMs(fromDate),
    toMs: dayEndUtcMs(toDate),
    kind: isFuture ? 'future_year' : 'year',
    future: isFuture,
    label: `Year ${target}`,
  };
}

export function previousCalendarYear(nowMs = Date.now()) {
  return calendarYear(dhakaClockParts(nowMs).year - 1, nowMs);
}

/**
 * Approximate Bangladesh season windows used for "summer sales", "winter
 * stock" and similar questions. Eid dates follow the lunar calendar and are
 * handled by the seasonal_analysis tool, not here. A season still in progress
 * is clamped to today so the range never implies future sales.
 */
export function seasonRange(name, nowMs = Date.now()) {
  const key = String(name || '').trim().toLowerCase();
  const { year, month } = dhakaClockParts(nowMs);
  const today = dhakaTodayKey(nowMs);
  const lastDayOfFebruary = new Date(Date.UTC(year, 2, 0)).getUTCDate();
  let fromDate;
  let toDate;
  let label;
  if (key === 'summer') {
    fromDate = `${year}-04-01`;
    toDate = `${year}-06-30`;
    label = 'Summer (April to June)';
  } else if (key === 'monsoon') {
    fromDate = `${year}-06-01`;
    toDate = `${year}-09-30`;
    label = 'Monsoon (June to September)';
  } else if (key === 'puja' || key === 'autumn') {
    fromDate = `${year}-09-01`;
    toDate = `${year}-10-31`;
    label = 'Autumn / Durga Puja (September to October)';
  } else if (key === 'winter') {
    if (month <= 2) {
      fromDate = `${year - 1}-12-01`;
      toDate = `${year}-02-${String(lastDayOfFebruary).padStart(2, '0')}`;
    } else {
      fromDate = `${year}-11-01`;
      toDate = `${year}-12-31`;
    }
    label = 'Winter (November to February)';
  } else {
    return null;
  }
  if (compareDateKeys(fromDate, today) > 0) {
    return { future: true, fromDate, toDate, kind: 'season', label };
  }
  const clampedTo = compareDateKeys(toDate, today) > 0 ? today : toDate;
  return {
    fromDate,
    toDate: clampedTo,
    fromMs: dayStartUtcMs(fromDate),
    toMs: dayEndUtcMs(clampedTo),
    kind: 'season',
    label,
  };
}


export function currentWeekToDate(nowMs = Date.now()) {
  const today = dhakaTodayKey(nowMs);
  const iso = isoWeekday(today);
  const fromDate = addDaysToKey(today, -(iso - 1));
  return { fromDate, toDate: today, kind: 'week_to_date', label: 'This week to date' };
}

export function previousCalendarWeek(nowMs = Date.now()) {
  const today = dhakaTodayKey(nowMs);
  const iso = isoWeekday(today);
  const thisMonday = addDaysToKey(today, -(iso - 1));
  const fromDate = addDaysToKey(thisMonday, -7);
  const toDate = addDaysToKey(thisMonday, -1);
  return {
    fromDate,
    toDate,
    fromMs: dayStartUtcMs(fromDate),
    toMs: dayEndUtcMs(toDate),
    kind: 'previous_week',
    label: 'Previous week',
  };
}

/**
 * Named periods the model may request. The model never supplies raw dates for
 * these: it may only pick one of these tokens, and the server resolves it from
 * the Dhaka clock. This is the safety valve for phrasing the deterministic
 * parser did not recognise (for example a mixed Bengali sentence).
 */
export const PERIOD_TOKEN_NAMES = [
  'now',
  'today',
  'yesterday',
  'this_week',
  'last_week',
  'this_month',
  'last_month',
  'this_year',
  'last_year',
  'last_5_minutes',
  'last_10_minutes',
  'last_15_minutes',
  'last_30_minutes',
  'last_60_minutes',
  'last_hour',
  'last_6_hours',
  'last_12_hours',
  'last_24_hours',
];

export function resolvePeriodToken(token, nowMs = Date.now()) {
  const key = String(token || '').trim().toLowerCase();
  switch (key) {
    case 'now': return rightNowWindow(nowMs);
    case 'today': {
      const date = dhakaTodayKey(nowMs);
      return { fromDate: date, toDate: date, kind: 'day', label: 'Today' };
    }
    case 'yesterday': {
      const date = addDaysToKey(dhakaTodayKey(nowMs), -1);
      return { fromDate: date, toDate: date, kind: 'day', label: 'Yesterday' };
    }
    case 'this_week': return currentWeekToDate(nowMs);
    case 'last_week': return previousCalendarWeek(nowMs);
    case 'this_month': return currentMonthToDate(nowMs);
    case 'last_month': return previousCalendarMonth(nowMs);
    case 'this_year': return thisYearToDate(nowMs);
    case 'last_year': return previousCalendarYear(nowMs);
    case 'last_5_minutes': return lastNMinutes(5, nowMs);
    case 'last_10_minutes': return lastNMinutes(10, nowMs);
    case 'last_15_minutes': return lastNMinutes(15, nowMs);
    case 'last_30_minutes': return lastNMinutes(30, nowMs);
    case 'last_60_minutes': return lastNMinutes(60, nowMs);
    case 'last_hour': return lastNHours(1, nowMs);
    case 'last_6_hours': return lastNHours(6, nowMs);
    case 'last_12_hours': return lastNHours(12, nowMs);
    case 'last_24_hours': return lastNHours(24, nowMs);
    default: return null;
  }
}

function to24Hour(hour, meridiem) {
  let value = Number(hour);
  const marker = String(meridiem || '').toLowerCase();
  if (marker === 'pm' && value < 12) value += 12;
  if (marker === 'am' && value === 12) value = 0;
  return value;
}

const MINUTE_UNIT = '(?:(?:minutes?|mins?)(?![a-z])|মিনিট)';
const HOUR_UNIT = '(?:(?:hours?|hrs?)(?![a-z])|ঘণ্টা|ঘন্টা)';
const DAY_UNIT = '(?:(?:days?)(?![a-z])|দিন)';
const WEEK_UNIT = '(?:(?:weeks?)(?![a-z])|সপ্তাহ)';
const LAST_PREFIX = '(?:last|past|previous|recent|gato|gata|গত|বিগত|শেষ)';

// Bengali and romanized number words used in ordinary shop talk ("গত তিন
// দিন" / "last tin days"). Longer words come first so "একুশ" is not read as
// "এক" followed by leftover text.
const NUMBER_WORDS = {
  একুশ: 21, পঁচিশ: 25, পনেরো: 15, এগারো: 11, বারো: 12, তেরো: 13, চৌদ্দ: 14,
  ষোল: 16, সতেরো: 17, আঠারো: 18, উনিশ: 19, বিশ: 20, ত্রিশ: 30, চল্লিশ: 40,
  পঞ্চাশ: 50, ষাট: 60, নব্বই: 90,
  এক: 1, দুই: 2, দু: 2, তিন: 3, চার: 4, পাঁচ: 5, ছয়: 6, সাত: 7, আট: 8, নয়: 9, দশ: 10,
  ek: 1, dui: 2, tin: 3, char: 4, panch: 5, choy: 6, shat: 7, aat: 8, noy: 9, dosh: 10,
  bish: 20, trish: 30,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90,
};
const NUMBER_WORD_PATTERN = Object.keys(NUMBER_WORDS)
  .sort((a, b) => b.length - a.length)
  .join('|');
const NUMBER = `(\\d{1,4}|${NUMBER_WORD_PATTERN})`;

function numberValue(token) {
  const text = String(token || '').trim();
  if (/^\d+$/.test(text)) return Number(text);
  return NUMBER_WORDS[text] || 0;
}


function bengaliHour(period, hour) {
  const value = Number(hour);
  switch (period) {
    case 'সকাল': return value === 12 ? 0 : value;
    case 'রাত': return value === 12 ? 0 : (value >= 6 ? value + 12 : value);
    case 'দুপুর':
    case 'বিকাল':
    case 'বিকেল':
    case 'সন্ধ্যা': return value < 12 ? value + 12 : value;
    default: return value;
  }
}

function parseRealtimeExpression(text, nowMs) {
  // A month name is resolved by the dedicated month parser later; do not let
  // a bare year or a time expression swallow "December 2026".
  if (findMonthMentions(text).length) return null;

  // "last 5-10 minutes" / "গত ৫-১০ মিনিট" means the widest requested lookback.
  const minuteRange = text.match(new RegExp(`(\\d{1,4}|${NUMBER_WORD_PATTERN})\\s*(?:-|–|—|to|theke|থেকে)\\s*(\\d{1,4}|${NUMBER_WORD_PATTERN})\\s*${MINUTE_UNIT}`));
  if (minuteRange) return lastNMinutes(Math.max(numberValue(minuteRange[1]), numberValue(minuteRange[2])), nowMs);

  const minutes = text.match(new RegExp(`${LAST_PREFIX}\\s*${NUMBER}\\s*${MINUTE_UNIT}`));
  if (minutes) return lastNMinutes(numberValue(minutes[1]), nowMs);
  const minutesAgo = text.match(new RegExp(`${NUMBER}\\s*${MINUTE_UNIT}\\s*(?:ago|before|age|আগে)`));
  if (minutesAgo) return lastNMinutes(numberValue(minutesAgo[1]), nowMs);

  const hourRange = text.match(new RegExp(`(\\d{1,3}|${NUMBER_WORD_PATTERN})\\s*(?:-|–|—|to|theke|থেকে)\\s*(\\d{1,3}|${NUMBER_WORD_PATTERN})\\s*${HOUR_UNIT}`));
  if (hourRange) return lastNHours(Math.max(numberValue(hourRange[1]), numberValue(hourRange[2])), nowMs);

  const hours = text.match(new RegExp(`${LAST_PREFIX}\\s*${NUMBER}\\s*${HOUR_UNIT}`));
  if (hours) return lastNHours(numberValue(hours[1]), nowMs);
  const hoursAgo = text.match(new RegExp(`${NUMBER}\\s*${HOUR_UNIT}\\s*(?:ago|before|age|আগে)`));
  if (hoursAgo) return lastNHours(numberValue(hoursAgo[1]), nowMs);

  const weeks = text.match(new RegExp(`${LAST_PREFIX}\\s*${NUMBER}\\s*${WEEK_UNIT}`));
  if (weeks) return lastNDays(numberValue(weeks[1]) * 7, nowMs);

  const months = text.match(new RegExp(`${LAST_PREFIX}\\s*${NUMBER}\\s*(?:months?|মাস)`));
  if (months) return lastNCalendarMonths(numberValue(months[1]), nowMs);

  if (/(?:last|past|previous|recent)\s+hour\b|(?:gato|gata)\s+ghonta/.test(text)) {
    return lastNHours(1, nowMs);
  }

  // "আজ সকাল থেকে" is a today-to-date window starting at a Bengali day part,
  // not a whole calendar day. The exact start hour is deterministic.
  const todaySince = text.match(/(?:আজ|today)\s*(সকাল|দুপুর|বিকাল|বিকেল|সন্ধ্যা|রাত|morning|noon|afternoon|evening|night)\s*(?:থেকে|since|from)/);
  if (todaySince) {
    const startHours = {
      সকাল: 6, দুপুর: 12, বিকাল: 15, বিকেল: 15, সন্ধ্যা: 18, রাত: 20,
      morning: 6, noon: 12, afternoon: 15, evening: 18, night: 20,
    };
    const window = todaySinceHour(startHours[todaySince[1]] ?? 6, 0, nowMs);
    if (window) return window;
  }

  if (/(right\s*now|just\s*now|this\s*moment|at\s*this\s*moment|ekhon|এখন|এই\s*মুহূর্তে|এই\s*মুহুর্তে)/.test(text)) {
    return rightNowWindow(nowMs);
  }
  if (/(this\s+hour|current\s+hour|এই\s*ঘণ্টা|চলতি\s*ঘণ্টা)/.test(text)) return thisHourToDate(nowMs);

  const since = text.match(/(?:since|after|from)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (since) {
    const window = todaySinceHour(
      to24Hour(since[1], since[3]),
      Number(since[2] || 0),
      nowMs,
    );
    if (window) return window;
  }

  // Bengali clock time: "সকাল ১০টা", "রাত ৮টার বিক্রি", "দুপুর ২:৩০".
  const bengaliClock = text.match(/(সকাল|দুপুর|বিকাল|বিকেল|সন্ধ্যা|রাত)\s*(\d{1,2})(?::(\d{2}))?\s*(?:টা|টায়|টার)?/);
  if (bengaliClock) {
    return aroundClockTime(
      bengaliHour(bengaliClock[1], bengaliClock[2]),
      Number(bengaliClock[3] || 0),
      nowMs,
    );
  }

  const around = text.match(/(?:around|about|approx(?:imately)?|at|pray|pr[ae]y|নাগাদ|প্রায়)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (around) {
    return aroundClockTime(
      to24Hour(around[1], around[3]),
      Number(around[2] || 0),
      nowMs,
    );
  }
  const bareClock = text.match(/(?:^|[^\d])(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (bareClock) {
    return aroundClockTime(
      to24Hour(bareClock[1], bareClock[3]),
      Number(bareClock[2] || 0),
      nowMs,
    );
  }

  if (/(this\s+year|current\s+year|(?:the\s+)?(?:entire|whole|full)\s+year|ei\s*bochor|e\s*bochor|এই\s*বছর|চলতি\s*বছর|এ\s*বছর|এবছর|এবারের|এবার|এই\s*সাল|চলতি\s*সাল|সারা\s*বছর|পুরো\s*বছর|সম্পূর্ণ\s*বছর)/.test(text)) {
    return thisYearToDate(nowMs);
  }
  if (/(last\s+year|previous\s+year|gato\s*bochor|gata\s*bochor|গত\s*বছর|বিগত\s*বছর|আগের\s*বছর|গত\s*সাল)/.test(text)) {
    return previousCalendarYear(nowMs);
  }
  if (/(last\s+week|previous\s+week|gato\s*sop?taho|gata\s*sop?taho|গত\s*সপ্তাহ|বিগত\s*সপ্তাহ|আগের\s*সপ্তাহ)/.test(text)) {
    return previousCalendarWeek(nowMs);
  }
  if (/(yearly|annual|per\s+year|বাৎসরিক|বার্ষিক|বছরের\s+(?:রিপোর্ট|হিসাব|বিক্রয়|বিক্রি|লাভ)|সালের\s+(?:রিপোর্ট|হিসাব|বিক্রয়|বিক্রি|লাভ))/.test(text)) {
    return thisYearToDate(nowMs);
  }

  const years = text.match(/\b(20\d{2})\b/g) || [];
  if (years.length === 1) return calendarYear(Number(years[0]), nowMs);
  if (years.length > 1) return { ambiguous: true };

  return null;
}

const NAMED_MONTHS = (() => {
  const list = [];
  for (const [month, aliases] of Object.entries(MONTH_ALIASES)) {
    for (const alias of aliases) list.push({ month: Number(month), alias });
  }
  return list.sort((a, b) => b.alias.length - a.alias.length);
})();
const NAMED_MONTH_PATTERN = NAMED_MONTHS
  .map(({ alias }) => alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');
const NAMED_MONTH_NUMBER = new Map(NAMED_MONTHS.map(({ alias, month }) => [alias, month]));

function monthNumberFromAlias(alias) {
  return NAMED_MONTH_NUMBER.get(String(alias || '').toLowerCase()) || 0;
}

function namedDateKey(day, month, year) {
  const key = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidDateKey(key) ? key : null;
}

/**
 * Resolve explicit calendar days written with an English or Bengali month name
 * and an optional four-digit year, e.g. "December 1, 2026", "1 December 2026",
 * "১ ডিসেম্বর ২০২৬" or "১ ডিসেম্বর থেকে ৫ ডিসেম্বর". Month-only expressions such
 * as "December 2026" are left to the month parser so they keep resolving to the
 * whole month.
 */
export function parseNamedDateExpression(value, nowMs = Date.now()) {
  const text = normalizeExpression(value);
  const monthFirst = new RegExp(
    `(?<![a-z\\u0980-\\u09FF])(${NAMED_MONTH_PATTERN})\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s+((?:19|20)\\d{2}))?`,
    'gi',
  );
  const monthFirstRange = new RegExp(
    `(?<![a-z\\u0980-\\u09FF])(${NAMED_MONTH_PATTERN})\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?\\s*(?:theke|to|থেকে|-|–|—)\\s*(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s+((?:19|20)\\d{2}))?`,
    'gi',
  );
  const dayFirst = new RegExp(
    `(?<!\\d)(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?\\s+(${NAMED_MONTH_PATTERN})(?:,?\\s+((?:19|20)\\d{2}))?`,
    'gi',
  );
  const dayFirstRange = new RegExp(
    `(?<!\\d)(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?\\s*(?:theke|to|থেকে|-|–|—)\\s*(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?\\s+(${NAMED_MONTH_PATTERN})(?:,?\\s+((?:19|20)\\d{2}))?`,
    'gi',
  );
  const defaultYear = dhakaClockParts(nowMs).year;
  const keys = new Set();
  let sawCandidate = false;
  const rangeSpans = [];
  const inRangeSpan = (index) => rangeSpans.some(([start, end]) => index >= start && index < end);
  for (const match of text.matchAll(monthFirstRange)) {
    sawCandidate = true;
    rangeSpans.push([match.index, match.index + match[0].length]);
    const month = monthNumberFromAlias(match[1]);
    const year = Number(match[4] || defaultYear);
    for (const day of [match[2], match[3]]) {
      const key = namedDateKey(Number(day), month, year);
      if (key) keys.add(key);
    }
  }
  for (const match of text.matchAll(dayFirstRange)) {
    sawCandidate = true;
    rangeSpans.push([match.index, match.index + match[0].length]);
    const month = monthNumberFromAlias(match[3]);
    const year = Number(match[4] || defaultYear);
    for (const day of [match[1], match[2]]) {
      const key = namedDateKey(Number(day), month, year);
      if (key) keys.add(key);
    }
  }
  for (const match of text.matchAll(monthFirst)) {
    if (inRangeSpan(match.index)) continue;
    sawCandidate = true;
    const key = namedDateKey(
      Number(match[2]),
      monthNumberFromAlias(match[1]),
      Number(match[3] || defaultYear),
    );
    if (key) keys.add(key);
  }
  for (const match of text.matchAll(dayFirst)) {
    if (inRangeSpan(match.index)) continue;
    sawCandidate = true;
    const key = namedDateKey(
      Number(match[1]),
      monthNumberFromAlias(match[2]),
      Number(match[3] || defaultYear),
    );
    if (key) keys.add(key);
  }
  if (!keys.size) return sawCandidate ? { ambiguous: true } : null;
  const dates = [...keys].sort(compareDateKeys);
  if (dates.length > 2) return { ambiguous: true };
  const fromDate = dates[0];
  const toDate = dates[dates.length - 1];
  return {
    fromDate,
    toDate,
    fromMs: dayStartUtcMs(fromDate),
    toMs: dayEndUtcMs(toDate),
    kind: 'explicit',
    label: formatPeriodLabel(fromDate, toDate),
  };
}
