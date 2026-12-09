/**
 * WarQ Server-Side Business Intelligence & Analytics Engine
 *
 * Computes dashboard quick-view summaries, multi-category business reports,
 * period-over-period comparisons, time-series trends, customer analytics,
 * warranty analytics, sticker order statistics, and paginated drill-downs
 * directly in PostgreSQL so large datasets remain fast and responsive.
 */
import {
  addDaysToKey,
  compareDateKeys,
  dayEndUtcMs,
  dayStartUtcMs,
  daysBetweenKeys,
  dhakaParts,
  dhakaTodayKey,
  isValidDateKey,
  parseDateKey,
} from './date-ranges.js';
import { comparisonPeriod, periodGranularity } from '../../shared/periods.js';
import { categorySearchCondition } from './category-search.js';
import { CATEGORY_GROUPS } from '../../shared/categories.js';

const CACHE_TTL_MS = 15000;
const CACHE_MAX_ENTRIES = 240;
const analyticsCache = new Map();

function round2(value) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function normalizeSearch(value) {
  return String(value || '')
    .replace(/[%_\\]/g, ' ')
    .trim()
    .slice(0, 80);
}

const BENGALI_DIGIT_CHARS = '০১২৩৪৫৬৭৮৯';

const ACCENT_PAIRS = {
  à: 'a', á: 'a', â: 'a', ã: 'a', ä: 'a', å: 'a',
  ç: 'c',
  è: 'e', é: 'e', ê: 'e', ë: 'e',
  ì: 'i', í: 'i', î: 'i', ï: 'i',
  ñ: 'n',
  ò: 'o', ó: 'o', ô: 'o', õ: 'o', ö: 'o', ø: 'o',
  ù: 'u', ú: 'u', û: 'u', ü: 'u',
  ý: 'y', ÿ: 'y',
};
const ACCENT_FROM = Object.keys(ACCENT_PAIRS).join('');
const ACCENT_TO = Object.values(ACCENT_PAIRS).join('');

function digitNormalize(value) {
  return String(value ?? '').replace(/[০-৯]/g, (digit) => String(BENGALI_DIGIT_CHARS.indexOf(digit)));
}

function foldSearchText(value) {
  return digitNormalize(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function foldedColumn(expr) {
  return `translate(LOWER(COALESCE(${expr}, '')), '${ACCENT_FROM}', '${ACCENT_TO}')`;
}

function digitsOnly(expr) {
  return `REGEXP_REPLACE(COALESCE(${expr}, ''), '[^0-9]', '', 'g')`;
}

/**
 * Builds AND-combined search predicates: every whitespace-separated token must
 * match at least one text column, the category haystack, or the canonical
 * digits of a phone column. Accent folding, Bengali-digit mapping and
 * last-ten-digit phone equivalence keep Bangladeshi numbers searchable in any
 * of their common written forms.
 */
function buildSearchConditions(params, alias, search, textColumns, phoneColumns = []) {
  const tokens = foldSearchText(normalizeSearch(search))
    .split(' ')
    .filter((token) => /[a-z0-9\u0980-\u09ff]/.test(token))
    .slice(0, 8);
  const conditions = [];
  for (const token of tokens) {
    params.push(`%${token}%`);
    const textParam = `$${params.length}`;
    const parts = textColumns.map((column) => `${foldedColumn(column)} LIKE ${textParam}`);
    parts.push(categorySearchCondition(alias, textParam));
    const digits = digitNormalize(token).replace(/[^0-9]/g, '');
    const numericToken = /^[\d+()\-]+$/.test(token) && digits.length > 0;
    if (numericToken && phoneColumns.length) {
      params.push(`%${digits}%`);
      const digitParam = `$${params.length}`;
      for (const column of phoneColumns) {
        parts.push(`${digitsOnly(column)} LIKE ${digitParam}`);
      }
      if (digits.length >= 6) {
        params.push(digits.slice(-10));
        const tailParam = `$${params.length}`;
        for (const column of phoneColumns) {
          parts.push(`RIGHT(${digitsOnly(column)}, 10) = ${tailParam}`);
        }
      }
    }
    conditions.push(`(${parts.join(' OR ')})`);
  }
  return conditions;
}

// SQL fragments kept identical to product-rankings.js & report-analytics.js
const SALE_DATE_EXPR = `COALESCE(s.sale_date, s.sold_at, s.activated_at, s.activation_date, s.created_at)`;
const RETURN_DATE_EXPR = `COALESCE(s.returned_at, s.sale_date, s.sold_at, s.activated_at, s.activation_date, s.created_at)`;
const QR_ACTIVATED_EXPR = `COALESCE(q.activated_at, q.activation_date, q.sale_date, q.sold_at, q.created_at)`;
const IS_RETURNED_EXPR = `(s.status = 'returned' OR s.returned_at IS NOT NULL)`;
const IS_ACTIVATED_EXPR = `(s.status = 'activated' OR s.activated_at IS NOT NULL)`;
const IS_ACTIVE_WARRANTY_EXPR = `NOT ${IS_RETURNED_EXPR} AND ${IS_ACTIVATED_EXPR} AND s.warranty_duration IS NOT NULL AND (s.warranty_expires_at IS NULL OR s.warranty_expires_at > NOW())`;

const CATEGORY_GROUP_MEMBERS = new Map(
  CATEGORY_GROUPS.map((group) => [group.key, group.categories.map((category) => category.key)]),
);

function parseFilterList(value) {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(',');
  const out = [];
  for (const entry of raw) {
    for (const part of String(entry).split(',')) {
      const trimmed = part.trim();
      if (trimmed) out.push(trimmed);
    }
  }
  return out;
}

function expandCategoryFilters(value) {
  const keys = new Set();
  for (const entry of parseFilterList(value)) {
    const key = entry.toLowerCase();
    const members = CATEGORY_GROUP_MEMBERS.get(key);
    if (members) {
      for (const member of members) keys.add(member);
    } else {
      keys.add(key);
    }
  }
  return [...keys];
}

function parseAmountFilter(value) {
  if (value == null || value === '') return null;
  const parsed = Number(String(value).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

const SALE_AMOUNT_EXPR = `COALESCE(s.actual_price, s.default_price, 0)`;

function buildSaleConditions(params, {
  fromDate,
  toDate,
  search,
  status,
  categories,
  brands,
  minAmount,
  maxAmount,
} = {}) {
  const bounds = resolvePeriodBounds({ fromDate, toDate });
  const conditions = [`s.owner_id = $1`];

  if (!bounds.isAllTime && bounds.fromIso && bounds.toIso) {
    params.push(bounds.fromIso, bounds.toIso);
    conditions.push(`${SALE_DATE_EXPR} >= $${params.length - 1}::timestamptz AND ${SALE_DATE_EXPR} <= $${params.length}::timestamptz`);
  }

  const st = String(status || 'all').toLowerCase();
  if (st === 'returned') {
    conditions.push(IS_RETURNED_EXPR);
  } else if (st === 'awaiting') {
    conditions.push(`NOT ${IS_RETURNED_EXPR} AND s.status <> 'activated' AND s.activated_at IS NULL`);
  } else if (st === 'expired') {
    conditions.push(`NOT ${IS_RETURNED_EXPR} AND ${IS_ACTIVATED_EXPR} AND s.warranty_expires_at IS NOT NULL AND s.warranty_expires_at <= NOW()`);
  } else if (st === 'active') {
    conditions.push(IS_ACTIVE_WARRANTY_EXPR);
  } else if (st === 'no_warranty') {
    conditions.push(`NOT ${IS_RETURNED_EXPR} AND ${IS_ACTIVATED_EXPR} AND s.warranty_duration IS NULL`);
  }

  const q = String(search || '').trim();
  if (q) {
    conditions.push(...buildSearchConditions(
      params,
      's',
      q,
      [
        's.product_name',
        's.code',
        'CAST(COALESCE(s.serial, 0) AS TEXT)',
        's.product_model',
        's.brand_name',
        's.customer_name',
        's.customer_email',
        's.customer_address',
        's.customer_notes',
      ],
      ['s.customer_phone'],
    ));
  }

  const categoryKeys = expandCategoryFilters(categories);
  if (categoryKeys.length) {
    params.push(categoryKeys);
    conditions.push(`LOWER(COALESCE(s.category, 'general_retail')) = ANY($${params.length}::text[])`);
  }

  const brandKeys = parseFilterList(brands).map((brand) => brand.toLowerCase());
  if (brandKeys.length) {
    const wantsNone = brandKeys.includes('__none__');
    const listed = brandKeys.filter((brand) => brand !== '__none__');
    if (listed.length && wantsNone) {
      params.push(listed);
      conditions.push(`(LOWER(COALESCE(s.brand_name, '')) = ANY($${params.length}::text[]) OR COALESCE(s.brand_name, '') = '')`);
    } else if (listed.length) {
      params.push(listed);
      conditions.push(`LOWER(COALESCE(s.brand_name, '')) = ANY($${params.length}::text[])`);
    } else if (wantsNone) {
      conditions.push(`COALESCE(s.brand_name, '') = ''`);
    }
  }

  const min = parseAmountFilter(minAmount);
  if (min != null) {
    params.push(min);
    conditions.push(`${SALE_AMOUNT_EXPR} >= $${params.length}::numeric`);
  }
  const max = parseAmountFilter(maxAmount);
  if (max != null) {
    params.push(max);
    conditions.push(`${SALE_AMOUNT_EXPR} <= $${params.length}::numeric`);
  }

  return conditions;
}

const SALE_SORT_SQL = {
  oldest: `${SALE_DATE_EXPR} ASC`,
  priceDesc: `${SALE_AMOUNT_EXPR} DESC, ${SALE_DATE_EXPR} DESC`,
  priceAsc: `${SALE_AMOUNT_EXPR} ASC, ${SALE_DATE_EXPR} DESC`,
  name: `LOWER(COALESCE(s.customer_name, '')) ASC, ${SALE_DATE_EXPR} DESC`,
  brand: `LOWER(COALESCE(s.brand_name, '')) ASC, ${SALE_DATE_EXPR} DESC`,
  newest: `${SALE_DATE_EXPR} DESC`,
};

function saleOrderBy(sort) {
  return SALE_SORT_SQL[String(sort || 'newest')] || SALE_SORT_SQL.newest;
}

function getCache(key, nowMs = Date.now()) {
  const hit = analyticsCache.get(key);
  if (!hit) return null;
  if (nowMs - hit.at > CACHE_TTL_MS) {
    analyticsCache.delete(key);
    return null;
  }
  return hit.value;
}

function setCache(key, value, nowMs = Date.now()) {
  analyticsCache.set(key, { at: nowMs, value });
  if (analyticsCache.size > CACHE_MAX_ENTRIES) {
    const oldest = analyticsCache.keys().next().value;
    analyticsCache.delete(oldest);
  }
}

export function invalidateAnalyticsCache(ownerId = null) {
  if (!ownerId) {
    analyticsCache.clear();
    return;
  }
  const prefix = `${ownerId}|`;
  for (const key of analyticsCache.keys()) {
    if (key.startsWith(prefix)) analyticsCache.delete(key);
  }
}

export function resolvePeriodBounds({ fromDate, toDate, periodType } = {}) {
  const from = String(fromDate || '').trim();
  const to = String(toDate || '').trim();
  if (!from && !to) {
    return {
      isAllTime: true,
      fromDate: null,
      toDate: null,
      fromIso: null,
      toIso: null,
      spanDays: null,
      granularity: 'month',
      periodType: 'all',
      previous: null,
    };
  }
  if (!isValidDateKey(from) || !isValidDateKey(to)) {
    const error = new Error('Provide valid fromDate and toDate values (YYYY-MM-DD).');
    error.status = 400;
    error.code = 'invalid-argument';
    throw error;
  }
  if (compareDateKeys(from, to) > 0) {
    const error = new Error('The start date must be on or before the end date.');
    error.status = 400;
    error.code = 'invalid-argument';
    throw error;
  }
  const spanDays = daysBetweenKeys(from, to) + 1;
  if (spanDays > 3660) {
    const error = new Error('The selected date range is too large.');
    error.status = 400;
    error.code = 'invalid-argument';
    throw error;
  }

  const resolvedType = String(periodType || '').toLowerCase() || inferPeriodType(from, to);
  const previous = comparisonPeriod({ fromDate: from, toDate: to, periodType: resolvedType });

  return {
    isAllTime: false,
    fromDate: from,
    toDate: to,
    fromIso: new Date(dayStartUtcMs(from)).toISOString(),
    toIso: new Date(dayEndUtcMs(to)).toISOString(),
    spanDays,
    granularity: periodGranularity(from, to, resolvedType),
    periodType: resolvedType,
    previous: previous
      ? {
          fromDate: previous.fromDate,
          toDate: previous.toDate,
          fromIso: new Date(dayStartUtcMs(previous.fromDate)).toISOString(),
          toIso: new Date(dayEndUtcMs(previous.toDate)).toISOString(),
        }
      : null,
  };
}

/**
 * Best-effort period identity when a caller sends only date keys (older clients,
 * direct API calls, tests). Full calendar months and years keep their
 * like-for-like previous-period meaning; everything else uses the immediately
 * preceding equal-length window.
 */
function inferPeriodType(from, to) {
  const fromParts = parseDateKey(from);
  const toParts = parseDateKey(to);
  if (!fromParts || !toParts) return 'custom';
  if (fromParts.day === 1 && fromParts.year === toParts.year && fromParts.month === toParts.month) {
    return 'month';
  }
  if (fromParts.month === 1 && fromParts.day === 1 && toParts.month === 12 && toParts.day === 31 && fromParts.year === toParts.year) {
    return 'year';
  }
  if (from === to) return 'today';
  return 'custom';
}

function calcComparison(currentValue, prevValue, hasPrevData) {
  const current = round2(currentValue);
  const hasBaseline = Boolean(hasPrevData);
  if (!hasBaseline || prevValue == null) {
    return {
      current,
      previous: null,
      delta: null,
      pct: null,
      direction: 'none',
      comparable: false,
      hasBaseline,
    };
  }
  const previous = round2(prevValue);
  if (previous === 0) {
    return {
      current,
      previous: 0,
      delta: current,
      pct: null,
      direction: current > 0 ? 'up' : 'flat',
      comparable: false,
      hasBaseline,
      state: current > 0 ? 'new' : 'no_change',
    };
  }
  const delta = round2(current - previous);
  const pct = round2(((current - previous) / Math.abs(previous)) * 100);
  return {
    current,
    previous,
    delta,
    pct,
    direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
    comparable: true,
    hasBaseline,
    state: pct === 0 ? 'no_change' : 'ok',
  };
}

const QR_GROUP_KEY_EXPR = (alias) =>
  `COALESCE(NULLIF(${alias}.group_id, ''), NULLIF(${alias}.request_id, '') || '_' || regexp_replace(COALESCE(${alias}.product_id, ${alias}.product_name, ''), '[^A-Za-z0-9_-]', '_', 'g'))`;
const QR_PRODUCT_KEY_EXPR = (alias) =>
  `(${QR_GROUP_KEY_EXPR(alias)}) || ':' || COALESCE(${alias}.product_id, ${alias}.product_name, 'unknown')`;
const SALE_PRODUCT_KEY_EXPR = (sAlias, qAlias) =>
  `CASE WHEN ${qAlias}.id IS NOT NULL THEN ${QR_PRODUCT_KEY_EXPR(qAlias)} ELSE COALESCE(${sAlias}.request_id, '') || ':' || COALESCE(${sAlias}.product_id, ${sAlias}.product_name, 'unknown') END`;

const CUSTOMER_KEY_EXPR = (alias) => `
  CASE
    WHEN NULLIF(regexp_replace(COALESCE(${alias}.customer_phone, ''), '[^0-9]', '', 'g'), '') IS NOT NULL
      THEN 'p:' || RIGHT(
        CASE
          WHEN regexp_replace(${alias}.customer_phone, '[^0-9]', '', 'g') LIKE '880%'
            AND LENGTH(regexp_replace(${alias}.customer_phone, '[^0-9]', '', 'g')) = 13
          THEN '0' || SUBSTRING(regexp_replace(${alias}.customer_phone, '[^0-9]', '', 'g'), 4)
          ELSE regexp_replace(${alias}.customer_phone, '[^0-9]', '', 'g')
        END,
        11
      )
    WHEN NULLIF(LOWER(TRIM(COALESCE(${alias}.customer_name, ''))), '') IS NOT NULL
      THEN 'n:' || LOWER(TRIM(${alias}.customer_name))
    ELSE NULL
  END
`;

function warrantyDurationFromRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const fields = ['months', 'days', 'hours', 'minutes', 'seconds'];
  return fields.some((f) => Number(raw[f] || 0) > 0) ? raw : null;
}

function rowWarrantyStatus(row, nowMs = Date.now()) {
  if (row.status === 'returned' || row.returned_at) return 'voided';
  const dur = warrantyDurationFromRow(
    typeof row.warranty_duration === 'string'
      ? JSON.parse(row.warranty_duration)
      : row.warranty_duration,
  );
  if (!dur) return 'no_warranty';
  if (row.status !== 'activated' && !row.activated_at && !row.activation_date) {
    return 'pending_activation';
  }
  if (!row.warranty_expires_at) return 'pending_activation';
  return new Date(row.warranty_expires_at).getTime() > nowMs ? 'active' : 'expired';
}

function formatSaleRow(row) {
  const dur = typeof row.warranty_duration === 'string'
    ? JSON.parse(row.warranty_duration)
    : row.warranty_duration;
  const warrantyDuration = warrantyDurationFromRow(dur);
  const status = row.status || (row.activated_at ? 'activated' : 'pending_activation');
  return {
    id: row.id,
    ownerId: row.owner_id,
    qrId: row.qr_id,
    code: row.code,
    requestId: row.request_id,
    productId: row.product_id,
    productName: row.product_name,
    productModel: row.product_model,
    brandName: row.brand_name,
    category: row.category || 'general_retail',
    quantity: Number(row.quantity || 1),
    serial: row.serial,
    defaultPrice: row.default_price != null ? Number(row.default_price) : null,
    costPrice: row.cost_price != null ? Number(row.cost_price) : null,
    actualPrice: row.actual_price != null ? Number(row.actual_price) : null,
    unitPrice: row.unit_price != null ? Number(row.unit_price) : null,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    customerAddress: row.customer_address,
    customerNotes: row.customer_notes,
    saleDate: row.sale_date ? new Date(row.sale_date).toISOString() : null,
    soldAt: row.sold_at ? new Date(row.sold_at).toISOString() : null,
    activatedAt: row.activated_at ? new Date(row.activated_at).toISOString() : null,
    activationDate: row.activation_date ? new Date(row.activation_date).toISOString() : null,
    warrantyDuration,
    warrantyExpiresAt: row.warranty_expires_at ? new Date(row.warranty_expires_at).toISOString() : null,
    warrantyVoidedAt: row.warranty_voided_at ? new Date(row.warranty_voided_at).toISOString() : null,
    status,
    warrantyStatus: rowWarrantyStatus({ ...row, warranty_duration: warrantyDuration, status }),
    returnedAt: row.returned_at ? new Date(row.returned_at).toISOString() : null,
    returnReason: row.return_reason,
    shopName: row.shop_name,
    shopAddress: row.shop_address,
    dataSource: row.data_source || 'live',
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

async function queryPeriodMetrics(db, ownerId, fromIso, toIso, { includeCustomerSplit = true } = {}) {
  const params = [ownerId];
  let saleRangeCond = '';
  let returnRangeCond = '';
  let warrantyRangeCond = '';
  if (fromIso && toIso) {
    params.push(fromIso, toIso);
    saleRangeCond = `AND ${SALE_DATE_EXPR} >= $2::timestamptz AND ${SALE_DATE_EXPR} <= $3::timestamptz`;
    returnRangeCond = `AND ${RETURN_DATE_EXPR} >= $2::timestamptz AND ${RETURN_DATE_EXPR} <= $3::timestamptz`;
    warrantyRangeCond = `AND ${QR_ACTIVATED_EXPR} >= $2::timestamptz AND ${QR_ACTIVATED_EXPR} <= $3::timestamptz`;
  }

  const salesSql = includeCustomerSplit
    ? `
    WITH customer_first AS (
      SELECT
        ${CUSTOMER_KEY_EXPR('s')} AS ckey,
        MIN(${SALE_DATE_EXPR}) AS first_purchase_at
      FROM sales s
      WHERE s.owner_id = $1
        AND NOT ${IS_RETURNED_EXPR}
        AND ${CUSTOMER_KEY_EXPR('s')} IS NOT NULL
      GROUP BY 1
    ),
    scoped AS (
      SELECT
        s.id,
        ${IS_RETURNED_EXPR} AS is_ret,
        GREATEST(1, COALESCE(s.quantity, 1))::int AS qty,
        COALESCE(s.actual_price, s.default_price, 0)::numeric AS rev,
        (COALESCE(s.cost_price, 0) * GREATEST(1, COALESCE(s.quantity, 1)))::numeric AS cost,
        ${CUSTOMER_KEY_EXPR('s')} AS ckey
      FROM sales s
      WHERE s.owner_id = $1
        ${saleRangeCond}
    ),
    period_customers AS (
      SELECT DISTINCT sc.ckey, cf.first_purchase_at
      FROM scoped sc
      LEFT JOIN customer_first cf ON cf.ckey = sc.ckey
      WHERE NOT sc.is_ret AND sc.ckey IS NOT NULL
    )
    SELECT
      COALESCE(SUM(CASE WHEN NOT is_ret THEN qty ELSE 0 END), 0)::int AS units,
      COALESCE(SUM(qty), 0)::int AS gross_units,
      COALESCE(SUM(CASE WHEN NOT is_ret THEN 1 ELSE 0 END), 0)::int AS transactions,
      COUNT(*)::int AS sales_in_range,
      COALESCE(SUM(CASE WHEN is_ret THEN 1 ELSE 0 END), 0)::int AS cohort_returns,
      COALESCE(SUM(CASE WHEN NOT is_ret THEN rev ELSE 0 END), 0)::numeric AS revenue,
      COALESCE(SUM(CASE WHEN NOT is_ret THEN cost ELSE 0 END), 0)::numeric AS cost,
      COALESCE(SUM(CASE WHEN NOT is_ret THEN rev - cost ELSE 0 END), 0)::numeric AS profit,
      COALESCE(SUM(CASE WHEN NOT is_ret AND ckey IS NULL THEN 1 ELSE 0 END), 0)::int AS without_phone,
      (SELECT COUNT(*)::int FROM period_customers) AS active_customers,
      ${
        fromIso
          ? `(SELECT COUNT(*)::int FROM period_customers WHERE first_purchase_at >= $2::timestamptz) AS new_customers`
          : `(SELECT COUNT(*)::int FROM period_customers) AS new_customers`
      }
    FROM scoped;
  `
    : `
    SELECT
      COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN GREATEST(1, COALESCE(s.quantity, 1)) ELSE 0 END), 0)::int AS units,
      COALESCE(SUM(GREATEST(1, COALESCE(s.quantity, 1))), 0)::int AS gross_units,
      COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN 1 ELSE 0 END), 0)::int AS transactions,
      COUNT(*)::int AS sales_in_range,
      COALESCE(SUM(CASE WHEN ${IS_RETURNED_EXPR} THEN 1 ELSE 0 END), 0)::int AS cohort_returns,
      COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN COALESCE(s.actual_price, s.default_price, 0) ELSE 0 END), 0)::numeric AS revenue,
      COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN COALESCE(s.cost_price, 0) * GREATEST(1, COALESCE(s.quantity, 1)) ELSE 0 END), 0)::numeric AS cost,
      COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN COALESCE(s.actual_price, s.default_price, 0) - COALESCE(s.cost_price, 0) * GREATEST(1, COALESCE(s.quantity, 1)) ELSE 0 END), 0)::numeric AS profit,
      0::int AS without_phone,
      COUNT(DISTINCT CASE WHEN NOT ${IS_RETURNED_EXPR} THEN ${CUSTOMER_KEY_EXPR('s')} ELSE NULL END)::int AS active_customers,
      0::int AS new_customers
    FROM sales s
    WHERE s.owner_id = $1
      ${saleRangeCond};
  `;

  const returnsSql = `
    SELECT
      COUNT(*)::int AS returns_count,
      COALESCE(SUM(COALESCE(s.actual_price, s.default_price, 0)), 0)::numeric AS returned_value
    FROM sales s
    WHERE s.owner_id = $1
      AND ${IS_RETURNED_EXPR}
      ${returnRangeCond};
  `;

  const warrantiesSql = `
    SELECT
      COUNT(*) FILTER (
        WHERE q.status <> 'returned' AND q.returned_at IS NULL
          AND q.warranty_duration IS NOT NULL
          AND (q.status = 'activated' OR q.activated_at IS NOT NULL OR q.activation_date IS NOT NULL)
          AND q.warranty_expires_at IS NOT NULL AND q.warranty_expires_at > NOW()
      )::int AS active_warranties,
      COUNT(*) FILTER (
        WHERE q.status <> 'returned' AND q.returned_at IS NULL
          AND q.warranty_duration IS NOT NULL
          AND (q.status = 'activated' OR q.activated_at IS NOT NULL OR q.activation_date IS NOT NULL)
          AND q.warranty_expires_at IS NOT NULL AND q.warranty_expires_at <= NOW()
      )::int AS expired_warranties,
      COUNT(*) FILTER (
        WHERE q.status = 'returned' OR q.returned_at IS NOT NULL
      )::int AS voided_warranties,
      COUNT(*) FILTER (
        WHERE q.status <> 'returned' AND q.returned_at IS NULL
          AND q.warranty_duration IS NULL
      )::int AS no_warranty,
      COUNT(*) FILTER (
        WHERE q.status <> 'returned' AND q.returned_at IS NULL
          AND q.warranty_duration IS NOT NULL
          AND (q.status <> 'activated' AND q.activated_at IS NULL AND q.activation_date IS NULL OR q.warranty_expires_at IS NULL)
      )::int AS pending_warranties
    FROM qrs q
    WHERE q.owner_id = $1
      AND (q.status IN ('activated', 'returned') OR q.activated_at IS NOT NULL OR q.activation_date IS NOT NULL)
      ${warrantyRangeCond};
  `;

  const [salesRes, returnsRes, warrantiesRes] = await Promise.all([
    db.query(salesSql, params),
    db.query(returnsSql, params),
    db.query(warrantiesSql, params),
  ]);

  const s = salesRes.rows[0] || {};
  const r = returnsRes.rows[0] || {};
  const w = warrantiesRes.rows[0] || {};

  const units = Number(s.units || 0);
  const grossUnits = Number(s.gross_units || 0);
  const transactions = Number(s.transactions || 0);
  const salesInRange = Number(s.sales_in_range || 0);
  const cohortReturns = Number(s.cohort_returns || 0);
  const returns = Number(r.returns_count || 0);
  const revenue = round2(s.revenue);
  const cost = round2(s.cost);
  const profit = round2(s.profit);
  const activeCustomers = Number(s.active_customers || 0);
  const newCustomers = Number(s.new_customers || 0);
  const returningCustomers = Math.max(0, activeCustomers - newCustomers);
  const returnRate = salesInRange
    ? round2((cohortReturns / salesInRange) * 100)
    : returns
      ? 100
      : 0;
  const avgOrderValue = transactions > 0 ? round2(revenue / transactions) : 0;
  const profitMarginPct = revenue > 0 ? round2((profit / revenue) * 100) : 0;
  const repeatSharePct = activeCustomers > 0 ? round2((returningCustomers / activeCustomers) * 100) : 0;

  return {
    totals: {
      units,
      grossUnits,
      transactions,
      salesInRange,
      revenue,
      cost,
      profit,
      avgOrderValue,
      profitMarginPct,
      returns,
      returnedValue: round2(r.returned_value),
      returnRate,
      returnRateBase: salesInRange,
    },
    customers: {
      activeCustomers,
      newCustomers,
      returningCustomers,
      repeatSharePct,
      salesWithoutCustomer: Number(s.without_phone || 0),
    },
    warrantyTotals: {
      active: Number(w.active_warranties || 0),
      expired: Number(w.expired_warranties || 0),
      voided: Number(w.voided_warranties || 0),
      noWarranty: Number(w.no_warranty || 0),
      pending: Number(w.pending_warranties || 0),
      total:
        Number(w.active_warranties || 0) +
        Number(w.expired_warranties || 0) +
        Number(w.voided_warranties || 0),
    },
  };
}

async function queryPeriodStickerOrders(db, ownerId, fromIso, toIso) {
  const params = [ownerId];
  let rangeCond = '';
  if (fromIso && toIso) {
    params.push(fromIso, toIso);
    rangeCond = 'AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz';
  }
  const sql = `
    SELECT
      COUNT(*)::int AS orders,
      COALESCE(SUM(COALESCE(total_qr_codes, 0)), 0)::int AS stickers
    FROM sticker_requests
    WHERE owner_id = $1 ${rangeCond};
  `;
  const res = await db.query(sql, params);
  const row = res.rows[0] || {};
  return { orders: Number(row.orders || 0), stickers: Number(row.stickers || 0) };
}

async function queryTrendSeries(db, ownerId, bounds) {
  const { isAllTime, fromDate, toDate, fromIso, toIso, granularity } = bounds;
  const params = [ownerId];
  let dateCond = '';
  let retCond = '';
  if (!isAllTime && fromIso && toIso) {
    params.push(fromIso, toIso);
    dateCond = `AND ${SALE_DATE_EXPR} >= $2::timestamptz AND ${SALE_DATE_EXPR} <= $3::timestamptz`;
    retCond = `AND ${RETURN_DATE_EXPR} >= $2::timestamptz AND ${RETURN_DATE_EXPR} <= $3::timestamptz`;
  }

  const fmt = granularity === 'hour' ? 'YYYY-MM-DD HH24' : granularity === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
  const bucketExpr = `TO_CHAR(${SALE_DATE_EXPR} AT TIME ZONE 'Asia/Dhaka', '${fmt}')`;
  const retBucketExpr = `TO_CHAR(${RETURN_DATE_EXPR} AT TIME ZONE 'Asia/Dhaka', '${fmt}')`;

  const sql = `
    WITH net_agg AS (
      SELECT
        ${bucketExpr} AS bucket,
        COALESCE(SUM(GREATEST(1, COALESCE(s.quantity, 1))), 0)::int AS units,
        COUNT(*)::int AS transactions,
        COALESCE(SUM(COALESCE(s.actual_price, s.default_price, 0)), 0)::numeric AS revenue,
        COALESCE(SUM(COALESCE(s.cost_price, 0) * GREATEST(1, COALESCE(s.quantity, 1))), 0)::numeric AS cost
      FROM sales s
      WHERE s.owner_id = $1
        AND NOT ${IS_RETURNED_EXPR}
        ${dateCond}
      GROUP BY 1
    ),
    ret_agg AS (
      SELECT
        ${retBucketExpr} AS bucket,
        COUNT(*)::int AS returns
      FROM sales s
      WHERE s.owner_id = $1
        AND ${IS_RETURNED_EXPR}
        ${retCond}
      GROUP BY 1
    )
    SELECT
      COALESCE(n.bucket, r.bucket) AS bucket,
      COALESCE(n.units, 0)::int AS units,
      COALESCE(n.transactions, 0)::int AS transactions,
      COALESCE(n.revenue, 0)::numeric AS revenue,
      COALESCE(n.cost, 0)::numeric AS cost,
      (COALESCE(n.revenue, 0) - COALESCE(n.cost, 0))::numeric AS profit,
      COALESCE(r.returns, 0)::int AS returns
    FROM net_agg n
    FULL OUTER JOIN ret_agg r ON r.bucket = n.bucket
    ORDER BY 1 ASC;
  `;

  const res = await db.query(sql, params);
  const map = new Map(
    (res.rows || []).map((row) => [
      row.bucket,
      {
        key: row.bucket,
        units: Number(row.units || 0),
        transactions: Number(row.transactions || 0),
        revenue: round2(row.revenue),
        cost: round2(row.cost),
        profit: round2(row.profit),
        returns: Number(row.returns || 0),
      },
    ]),
  );

  // Zero-fill contiguous calendar buckets when a bounded range is requested
  if (!isAllTime && fromDate && toDate) {
    const series = [];
    if (granularity === 'hour') {
      let cur = fromDate;
      while (cur && compareDateKeys(cur, toDate) <= 0) {
        for (let hour = 0; hour < 24; hour += 1) {
          const key = `${cur} ${String(hour).padStart(2, '0')}`;
          series.push(
            map.get(key) || {
              key,
              units: 0,
              transactions: 0,
              revenue: 0,
              cost: 0,
              profit: 0,
              returns: 0,
            },
          );
        }
        cur = addDaysToKey(cur, 1);
      }
      return series;
    }
    if (granularity === 'day') {
      let cur = fromDate;
      while (cur && compareDateKeys(cur, toDate) <= 0) {
        series.push(
          map.get(cur) || {
            key: cur,
            units: 0,
            transactions: 0,
            revenue: 0,
            cost: 0,
            profit: 0,
            returns: 0,
          },
        );
        cur = addDaysToKey(cur, 1);
      }
      return series;
    }

    const startParts = parseDateKey(fromDate);
    const endParts = parseDateKey(toDate);
    let y = startParts.year;
    let m = startParts.month;
    while (y < endParts.year || (y === endParts.year && m <= endParts.month)) {
      const key = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
      series.push(
        map.get(key) || {
          key,
          units: 0,
          transactions: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
          returns: 0,
        },
      );
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return series;
  }

  return [...map.values()];
}

async function queryGlobalOwnerStats(db, ownerId) {
  const qrsSql = `
    SELECT
      COUNT(*)::int AS total_qrs,
      COUNT(*) FILTER (WHERE status IN ('generated', 'inactive'))::int AS available_qr,
      COUNT(*) FILTER (WHERE status IN ('sold', 'activated'))::int AS sold_or_activated,
      COUNT(*) FILTER (WHERE status = 'activated')::int AS activated_qrs,
      COUNT(*) FILTER (WHERE status = 'returned' OR returned_at IS NOT NULL)::int AS returned_qrs,
      COUNT(*) FILTER (
        WHERE status = 'activated' AND warranty_duration IS NOT NULL
          AND warranty_expires_at IS NOT NULL AND warranty_expires_at > NOW()
      )::int AS active_warranties,
      COUNT(*) FILTER (
        WHERE status = 'activated' AND warranty_duration IS NOT NULL
          AND warranty_expires_at IS NOT NULL AND warranty_expires_at <= NOW()
      )::int AS expired_warranties,
      COUNT(*) FILTER (
        WHERE status = 'activated' AND warranty_duration IS NOT NULL
          AND warranty_expires_at IS NOT NULL
          AND warranty_expires_at > NOW()
          AND warranty_expires_at <= NOW() + INTERVAL '30 days'
      )::int AS expiring_soon_30d,
      COUNT(*) FILTER (
        WHERE status <> 'returned' AND returned_at IS NULL AND warranty_duration IS NULL
      )::int AS no_warranty_products,
      COUNT(*) FILTER (WHERE data_source = 'demo')::int AS demo_qrs
    FROM qrs
    WHERE owner_id = $1;
  `;

  const salesSql = `
    SELECT
      COUNT(*) FILTER (WHERE NOT ${IS_RETURNED_EXPR})::int AS net_transactions,
      COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN GREATEST(1, COALESCE(quantity, 1)) ELSE 0 END), 0)::int AS net_units,
      COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN COALESCE(actual_price, default_price, 0) ELSE 0 END), 0)::numeric AS revenue,
      COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN COALESCE(cost_price, 0) * GREATEST(1, COALESCE(quantity, 1)) ELSE 0 END), 0)::numeric AS cost,
      COUNT(*) FILTER (WHERE ${IS_RETURNED_EXPR})::int AS returned_sales,
      COUNT(*) FILTER (WHERE data_source = 'demo')::int AS demo_sales,
      COUNT(DISTINCT CASE WHEN NOT ${IS_RETURNED_EXPR} THEN ${CUSTOMER_KEY_EXPR('s')} ELSE NULL END)::int AS total_customers
    FROM sales s
    WHERE s.owner_id = $1;
  `;

  const reqSql = `
    SELECT
      COUNT(*)::int AS total_orders,
      COALESCE(SUM(COALESCE(total_qr_codes, 0)), 0)::int AS total_stickers_ordered,
      COUNT(*) FILTER (WHERE fulfillment = 'digital')::int AS digital_orders,
      COUNT(*) FILTER (WHERE fulfillment = 'physical')::int AS physical_orders,
      COUNT(*) FILTER (WHERE fulfillment = 'physical' AND payment_status <> 'paid')::int AS unpaid_physical_orders,
      COUNT(*) FILTER (WHERE fulfillment = 'physical' AND payment_status = 'paid' AND delivery_status <> 'delivered')::int AS active_physical_deliveries,
      COUNT(*) FILTER (WHERE fulfillment = 'physical' AND delivery_status = 'delivered')::int AS delivered_physical_orders,
      COUNT(*) FILTER (WHERE status = 'generating')::int AS generating_orders,
      COALESCE(SUM(CASE WHEN fulfillment = 'physical' AND payment_status = 'paid' THEN COALESCE(total_price, 0) ELSE 0 END), 0)::numeric AS paid_sticker_spend,
      COALESCE(SUM(CASE WHEN fulfillment = 'physical' THEN COALESCE(total_price, 0) ELSE 0 END), 0)::numeric AS total_physical_value
    FROM sticker_requests
    WHERE owner_id = $1;
  `;

  const [qRes, sRes, rRes] = await Promise.all([
    db.query(qrsSql, [ownerId]),
    db.query(salesSql, [ownerId]),
    db.query(reqSql, [ownerId]),
  ]);

  const q = qRes.rows[0] || {};
  const s = sRes.rows[0] || {};
  const r = rRes.rows[0] || {};

  const revenue = round2(s.revenue);
  const cost = round2(s.cost);
  const profit = round2(revenue - cost);
  const totalSalesCount = Math.max(Number(s.net_transactions || 0), Number(q.sold_or_activated || 0));
  const totalReturns = Math.max(Number(q.returned_qrs || 0), Number(s.returned_sales || 0));
  const pendingStickerOrders = Number(r.unpaid_physical_orders || 0) + Number(r.active_physical_deliveries || 0) + Number(r.generating_orders || 0);

  return {
    qrs: Number(q.total_qrs || 0),
    demoQrs: Number(q.demo_qrs || 0),
    demoSales: Number(s.demo_sales || 0),
    stickerOrders: {
      totalOrders: Number(r.total_orders || 0),
      totalStickersOrdered: Number(r.total_stickers_ordered || 0),
      digitalOrders: Number(r.digital_orders || 0),
      physicalOrders: Number(r.physical_orders || 0),
      unpaidPhysicalOrders: Number(r.unpaid_physical_orders || 0),
      activePhysicalDeliveries: Number(r.active_physical_deliveries || 0),
      deliveredPhysicalOrders: Number(r.delivered_physical_orders || 0),
      generatingOrders: Number(r.generating_orders || 0),
      pendingStickerOrders,
      paidStickerSpend: round2(r.paid_sticker_spend),
      totalPhysicalValue: round2(r.total_physical_value),
    },
    stats: {
      totalQrs: Number(q.total_qrs || 0),
      generatedQrCount: Number(q.total_qrs || 0),
      totalSales: totalSalesCount,
      totalSoldOrActivated: totalSalesCount,
      soldQrCount: totalSalesCount,
      totalNetUnits: Number(s.net_units || 0),
      totalAmount: revenue,
      totalRevenue: revenue,
      totalCost: cost,
      totalProfit: profit,
      totalReturns,
      returnedQrs: Number(q.returned_qrs || 0),
      returnedQrCount: Number(q.returned_qrs || 0),
      activeWarranties: Number(q.active_warranties || 0),
      activeWarrantyCount: Number(q.active_warranties || 0),
      expiredWarranties: Number(q.expired_warranties || 0),
      expiredWarrantyCount: Number(q.expired_warranties || 0),
      expiredQrs: Number(q.expired_warranties || 0),
      expiredQrCount: Number(q.expired_warranties || 0),
      expiringSoonWarranties: Number(q.expiring_soon_30d || 0),
      voidedWarranties: Number(q.returned_qrs || 0),
      voidedWarrantyCount: Number(q.returned_qrs || 0),
      noWarrantyProducts: Number(q.no_warranty_products || 0),
      activatedQrs: Number(q.activated_qrs || 0),
      activatedQrCount: Number(q.activated_qrs || 0),
      unactivatedQrs: Math.max(0, Number(q.total_qrs || 0) - Number(q.activated_qrs || 0) - Number(q.returned_qrs || 0)),
      availableQr: Number(q.available_qr || 0),
      availableQrCount: Number(q.available_qr || 0),
      totalCustomers: Number(s.total_customers || 0),
      pendingStickerOrders,
    },
  };
}

async function queryCatalogProducts(db, ownerId) {
  const sql = `
    WITH qr_agg AS (
      SELECT
        ${QR_PRODUCT_KEY_EXPR('q')} AS product_key,
        ${QR_GROUP_KEY_EXPR('q')} AS group_id,
        MAX(q.request_id) AS request_id,
        MAX(q.product_id) AS product_id,
        MAX(q.product_name) AS product_name,
        MAX(q.product_model) AS product_model,
        MAX(q.brand_name) AS brand_name,
        MAX(q.shop_name) AS shop_name,
        MAX(q.shop_address) AS shop_address,
        MAX(q.default_price) AS default_price,
        MAX(q.cost_price) AS cost_price,
        MAX(q.category) AS category,
        MAX(NULLIF(q.product_image_url, '')) AS product_image_url,
        MAX(q.warranty_terms) AS warranty_terms,
        MAX(q.notes) AS notes,
        MAX(q.warranty_duration::text) AS warranty_duration_text,
        COUNT(*)::int AS quantity,
        COUNT(*) FILTER (WHERE q.status = 'returned' OR q.returned_at IS NOT NULL)::int AS returned,
        COUNT(*) FILTER (WHERE q.status IN ('sold', 'activated'))::int AS sold,
        COUNT(*) FILTER (WHERE q.status = 'activated')::int AS activated,
        COUNT(*) FILTER (WHERE q.status = 'activated' AND q.warranty_duration IS NOT NULL AND q.warranty_expires_at > NOW())::int AS active_warranties,
        COUNT(*) FILTER (WHERE q.status = 'activated' AND q.warranty_duration IS NOT NULL AND q.warranty_expires_at <= NOW())::int AS expired_warranties,
        COUNT(*) FILTER (WHERE q.status = 'returned' OR q.returned_at IS NOT NULL)::int AS voided_warranties,
        COUNT(*) FILTER (WHERE q.status <> 'returned' AND q.returned_at IS NULL AND q.warranty_duration IS NULL)::int AS no_warranty
      FROM qrs q
      WHERE q.owner_id = $1
      GROUP BY 1, 2
    ),
    sales_agg AS (
      SELECT
        ${SALE_PRODUCT_KEY_EXPR('s', 'sq')} AS product_key,
        COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN COALESCE(s.actual_price, s.default_price, 0) ELSE 0 END), 0)::numeric AS revenue,
        COALESCE(SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} THEN COALESCE(s.cost_price, 0) * GREATEST(1, COALESCE(s.quantity, 1)) ELSE 0 END), 0)::numeric AS cost
      FROM sales s
      LEFT JOIN qrs sq ON sq.id = s.qr_id AND sq.owner_id = s.owner_id
      WHERE s.owner_id = $1
      GROUP BY 1
    )
    SELECT
      qa.*,
      COALESCE(sa.revenue, 0)::numeric AS revenue,
      (COALESCE(sa.revenue, 0) - COALESCE(sa.cost, 0))::numeric AS profit
    FROM qr_agg qa
    LEFT JOIN sales_agg sa ON sa.product_key = qa.product_key
    ORDER BY COALESCE(sa.revenue, 0) DESC, qa.sold DESC, qa.product_name ASC;
  `;
  const res = await db.query(sql, [ownerId]);
  return (res.rows || []).map((row) => {
    let warrantyDuration = null;
    if (row.warranty_duration_text) {
      try { warrantyDuration = warrantyDurationFromRow(JSON.parse(row.warranty_duration_text)); } catch {}
    }
    const sold = Number(row.sold || 0);
    const returned = Number(row.returned || 0);
    const closed = sold + returned;
    return {
      id: row.product_key,
      productKey: row.product_key,
      groupId: row.group_id,
      requestId: row.request_id,
      productId: row.product_id || null,
      productName: row.product_name || 'Unnamed product',
      productModel: row.product_model || null,
      brandName: row.brand_name || null,
      shopName: row.shop_name || '',
      shopAddress: row.shop_address || '',
      defaultPrice: row.default_price != null ? Number(row.default_price) : null,
      costPrice: row.cost_price != null ? Number(row.cost_price) : null,
      warrantyDuration,
      notes: row.notes || '',
      category: row.category || 'general_retail',
      productImageUrl: row.product_image_url || null,
      warrantyTerms: row.warranty_terms || null,
      hasWarranty: Boolean(warrantyDuration),
      quantity: Number(row.quantity || 0),
      sold,
      activated: Number(row.activated || 0),
      returned,
      revenue: round2(row.revenue),
      profit: round2(row.profit),
      activeWarranties: Number(row.active_warranties || 0),
      expiredWarranties: Number(row.expired_warranties || 0),
      voidedWarranties: Number(row.voided_warranties || 0),
      noWarranty: Number(row.no_warranty || 0),
      returnRate: closed ? round2((returned / closed) * 100) : 0,
    };
  });
}

async function querySpotlights(db, ownerId, fromIso, toIso) {
  const params = [ownerId];
  let saleDateCond = '';
  let retDateCond = '';
  if (fromIso && toIso) {
    params.push(fromIso, toIso);
    saleDateCond = `AND ${SALE_DATE_EXPR} >= $2::timestamptz AND ${SALE_DATE_EXPR} <= $3::timestamptz`;
    retDateCond = `AND ${RETURN_DATE_EXPR} >= $2::timestamptz AND ${RETURN_DATE_EXPR} <= $3::timestamptz`;
  }
  const sql = `
    WITH base AS (
      SELECT
        ${SALE_PRODUCT_KEY_EXPR('s', 'sq')} AS product_key,
        MAX(s.product_name) AS product_name,
        MAX(s.product_model) AS product_model,
        MAX(s.brand_name) AS brand_name,
        MAX(NULLIF(sq.product_image_url, '')) AS product_image_url,
        SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} ${saleDateCond} THEN GREATEST(1, COALESCE(s.quantity, 1)) ELSE 0 END)::int AS units,
        SUM(CASE WHEN NOT ${IS_RETURNED_EXPR} ${saleDateCond} THEN COALESCE(s.actual_price, s.default_price, 0) ELSE 0 END)::numeric AS revenue,
        SUM(CASE WHEN ${IS_RETURNED_EXPR} ${retDateCond} THEN 1 ELSE 0 END)::int AS returns,
        SUM(CASE WHEN ${saleDateCond ? `(${SALE_DATE_EXPR} >= $2::timestamptz AND ${SALE_DATE_EXPR} <= $3::timestamptz)` : 'TRUE'} THEN 1 ELSE 0 END)::int AS cohort_sales,
        SUM(CASE WHEN ${IS_RETURNED_EXPR} ${saleDateCond} THEN 1 ELSE 0 END)::int AS cohort_returns
      FROM sales s
      LEFT JOIN qrs sq ON sq.id = s.qr_id AND sq.owner_id = s.owner_id
      WHERE s.owner_id = $1
      GROUP BY 1
    )
    SELECT * FROM base WHERE units > 0 OR returns > 0;
  `;
  const res = await db.query(sql, params);
  const rows = (res.rows || []).map((row) => {
    const units = Number(row.units || 0);
    const returns = Number(row.returns || 0);
    const cohortSales = Number(row.cohort_sales || 0);
    const cohortReturns = Number(row.cohort_returns || 0);
    const returnRate = cohortSales
      ? round2((cohortReturns / cohortSales) * 100)
      : returns
        ? 100
        : 0;
    return {
      key: row.product_key,
      productKey: row.product_key,
      productName: row.product_name || 'Unnamed product',
      productModel: row.product_model || '',
      brandName: row.brand_name || '',
      productImageUrl: row.product_image_url || '',
      units,
      revenue: round2(row.revenue),
      returns,
      returnRate,
    };
  });

  const bestSeller = [...rows]
    .filter((r) => r.units > 0)
    .sort((a, b) => b.units - a.units || b.revenue - a.revenue || a.productName.localeCompare(b.productName))[0] || null;
  const mostReturned = [...rows]
    .filter((r) => r.returns > 0)
    .sort((a, b) => b.returns - a.returns || b.returnRate - a.returnRate || a.productName.localeCompare(b.productName))[0] || null;

  return { bestSeller, mostReturned };
}

async function queryRecentSalesAndCustomers(db, ownerId, fromIso, toIso) {
  const params = [ownerId];
  let periodFilter = '';
  if (fromIso && toIso) {
    params.push(fromIso, toIso);
    periodFilter = `AND ${SALE_DATE_EXPR} >= $2::timestamptz AND ${SALE_DATE_EXPR} <= $3::timestamptz`;
  }

  const recentSalesSql = `
    SELECT s.*
    FROM sales s
    WHERE s.owner_id = $1
      ${periodFilter}
    ORDER BY ${SALE_DATE_EXPR} DESC
    LIMIT 6;
  `;
  const fallbackSalesSql = `
    SELECT s.*
    FROM sales s
    WHERE s.owner_id = $1
    ORDER BY ${SALE_DATE_EXPR} DESC
    LIMIT 6;
  `;
  const recentCustomersSql = `
    SELECT
      ${CUSTOMER_KEY_EXPR('s')} AS customer_key,
      MAX(NULLIF(TRIM(s.customer_name), '')) AS name,
      MAX(NULLIF(TRIM(s.customer_phone), '')) AS phone,
      COUNT(*)::int AS purchases,
      COALESCE(SUM(COALESCE(s.actual_price, s.default_price, 0)), 0)::numeric AS total_spent,
      MAX(${SALE_DATE_EXPR}) AS last_purchase_at,
      (ARRAY_AGG(s.product_name ORDER BY ${SALE_DATE_EXPR} DESC))[1] AS last_product
    FROM sales s
    WHERE s.owner_id = $1
      AND NOT ${IS_RETURNED_EXPR}
      AND ${CUSTOMER_KEY_EXPR('s')} IS NOT NULL
      ${periodFilter}
    GROUP BY 1
    ORDER BY MAX(${SALE_DATE_EXPR}) DESC
    LIMIT 5;
  `;

  const [periodRes, custRes] = await Promise.all([
    db.query(recentSalesSql, params),
    db.query(recentCustomersSql, params),
  ]);

  let salesRows = periodRes.rows || [];
  let recentFromPeriod = true;
  if (!salesRows.length && periodFilter) {
    const fb = await db.query(fallbackSalesSql, [ownerId]);
    salesRows = fb.rows || [];
    recentFromPeriod = false;
  }

  return {
    recentSales: salesRows.map(formatSaleRow),
    recentFromPeriod,
    recentCustomers: (custRes.rows || []).map((row) => ({
      key: row.customer_key,
      name: row.name || 'Unnamed customer',
      phone: row.phone || '',
      purchases: Number(row.purchases || 0),
      totalSpent: round2(row.total_spent),
      lastPurchaseAt: row.last_purchase_at ? new Date(row.last_purchase_at).toISOString() : null,
      lastProduct: row.last_product || '',
    })),
  };
}

async function queryCategoryBreakdown(db, ownerId, fromIso, toIso) {
  const params = [ownerId];
  let dateCond = '';
  if (fromIso && toIso) {
    params.push(fromIso, toIso);
    dateCond = `AND ${SALE_DATE_EXPR} >= $2::timestamptz AND ${SALE_DATE_EXPR} <= $3::timestamptz`;
  }
  const sql = `
    SELECT
      COALESCE(NULLIF(s.category, ''), 'general_retail') AS category,
      COUNT(*)::int AS transactions,
      COALESCE(SUM(GREATEST(1, COALESCE(s.quantity, 1))), 0)::int AS units,
      COALESCE(SUM(COALESCE(s.actual_price, s.default_price, 0)), 0)::numeric AS revenue,
      COALESCE(SUM(COALESCE(s.actual_price, s.default_price, 0) - COALESCE(s.cost_price, 0) * GREATEST(1, COALESCE(s.quantity, 1))), 0)::numeric AS profit
    FROM sales s
    WHERE s.owner_id = $1
      AND NOT ${IS_RETURNED_EXPR}
      ${dateCond}
    GROUP BY 1
    ORDER BY revenue DESC, units DESC;
  `;
  const res = await db.query(sql, params);
  return (res.rows || []).map((row) => ({
    category: row.category,
    transactions: Number(row.transactions || 0),
    units: Number(row.units || 0),
    revenue: round2(row.revenue),
    profit: round2(row.profit),
  }));
}

async function queryExpiringSoonWarranties(db, ownerId, limit = 10) {
  const sql = `
    SELECT
      q.id,
      q.code,
      q.product_name,
      q.product_model,
      q.customer_name,
      q.customer_phone,
      q.activated_at,
      q.warranty_expires_at
    FROM qrs q
    WHERE q.owner_id = $1
      AND q.status = 'activated'
      AND q.warranty_duration IS NOT NULL
      AND q.warranty_expires_at IS NOT NULL
      AND q.warranty_expires_at > NOW()
      AND q.warranty_expires_at <= NOW() + INTERVAL '30 days'
    ORDER BY q.warranty_expires_at ASC
    LIMIT $2;
  `;
  const res = await db.query(sql, [ownerId, limit]);
  return (res.rows || []).map((row) => ({
    id: row.id,
    code: row.code,
    productName: row.product_name,
    productModel: row.product_model || '',
    customerName: row.customer_name || '',
    customerPhone: row.customer_phone || '',
    activatedAt: row.activated_at ? new Date(row.activated_at).toISOString() : null,
    warrantyExpiresAt: row.warranty_expires_at ? new Date(row.warranty_expires_at).toISOString() : null,
  }));
}

export async function getDashboardSummary(db, {
  ownerId,
  fromDate,
  toDate,
  periodType,
  bypassCache = false,
  nowMs = Date.now(),
} = {}) {
  const bounds = resolvePeriodBounds({ fromDate, toDate, periodType });
  const cacheKey = `${ownerId}|summary|${bounds.periodType}|${bounds.fromDate || 'all'}|${bounds.toDate || 'all'}`;
  if (!bypassCache) {
    const cached = getCache(cacheKey, nowMs);
    if (cached) return cached;
  }

  const [global, currentPeriod, prevPeriod, trend, products, spotlights, recent, currentStickers, prevStickers] = await Promise.all([
    queryGlobalOwnerStats(db, ownerId),
    queryPeriodMetrics(db, ownerId, bounds.fromIso, bounds.toIso),
    bounds.previous
      ? queryPeriodMetrics(db, ownerId, bounds.previous.fromIso, bounds.previous.toIso)
      : Promise.resolve(null),
    queryTrendSeries(db, ownerId, bounds),
    queryCatalogProducts(db, ownerId),
    querySpotlights(db, ownerId, bounds.fromIso, bounds.toIso),
    queryRecentSalesAndCustomers(db, ownerId, bounds.fromIso, bounds.toIso),
    queryPeriodStickerOrders(db, ownerId, bounds.fromIso, bounds.toIso),
    bounds.previous
      ? queryPeriodStickerOrders(db, ownerId, bounds.previous.fromIso, bounds.previous.toIso)
      : Promise.resolve(null),
  ]);

  const hasPrevData = Boolean(
    prevPeriod &&
      (prevPeriod.totals.transactions > 0 ||
        prevPeriod.totals.revenue > 0 ||
        prevPeriod.totals.returns > 0),
  );
  const hasPrevStickerData = Boolean(prevStickers && prevStickers.orders > 0);

  const comparisons = {
    hasBaseline: hasPrevData,
    previousPeriod: bounds.previous
      ? { fromDate: bounds.previous.fromDate, toDate: bounds.previous.toDate }
      : null,
    revenue: calcComparison(currentPeriod.totals.revenue, prevPeriod?.totals.revenue, hasPrevData),
    profit: calcComparison(currentPeriod.totals.profit, prevPeriod?.totals.profit, hasPrevData),
    units: calcComparison(currentPeriod.totals.units, prevPeriod?.totals.units, hasPrevData),
    transactions: calcComparison(currentPeriod.totals.transactions, prevPeriod?.totals.transactions, hasPrevData),
    returns: calcComparison(currentPeriod.totals.returns, prevPeriod?.totals.returns, hasPrevData),
    customers: calcComparison(currentPeriod.customers.activeCustomers, prevPeriod?.customers.activeCustomers, hasPrevData),
    newCustomers: calcComparison(currentPeriod.customers.newCustomers, prevPeriod?.customers.newCustomers, hasPrevData),
  };

  const stickerOrders = {
    ...global.stickerOrders,
    period: {
      orders: currentStickers.orders,
      stickers: currentStickers.stickers,
      previousPeriod: bounds.previous
        ? { fromDate: bounds.previous.fromDate, toDate: bounds.previous.toDate }
        : null,
      comparison: calcComparison(currentStickers.orders, prevStickers?.orders, hasPrevStickerData),
    },
  };

  const payload = {
    stats: {
      ...global.stats,
      totalProducts: products.length,
      totalCreatedProducts: products.length,
    },
    demoData: {
      qrs: global.demoQrs,
      sales: global.demoSales,
      present: global.demoQrs > 0 || global.demoSales > 0,
    },
    stickerOrders,
    period: {
      fromDate: bounds.fromDate,
      toDate: bounds.toDate,
      isAllTime: bounds.isAllTime,
      periodType: bounds.periodType,
      granularity: bounds.granularity,
      ...currentPeriod,
      comparisons,
      trend,
      bestSeller: spotlights.bestSeller,
      mostReturned: spotlights.mostReturned,
    },
    recentSales: recent.recentSales,
    recentFromPeriod: recent.recentFromPeriod,
    recentCustomers: recent.recentCustomers,
    products,
  };

  setCache(cacheKey, payload, nowMs);
  return payload;
}

export async function getAnalyticsReport(db, {
  ownerId,
  fromDate,
  toDate,
  periodType,
  bypassCache = false,
  nowMs = Date.now(),
} = {}) {
  const bounds = resolvePeriodBounds({ fromDate, toDate, periodType });
  const cacheKey = `${ownerId}|report|${bounds.periodType}|${bounds.fromDate || 'all'}|${bounds.toDate || 'all'}`;
  if (!bypassCache) {
    const cached = getCache(cacheKey, nowMs);
    if (cached) return cached;
  }

  const [summary, categories, expiringSoon, returnRowsRes] = await Promise.all([
    getDashboardSummary(db, { ownerId, fromDate, toDate, periodType, bypassCache, nowMs }),
    queryCategoryBreakdown(db, ownerId, bounds.fromIso, bounds.toIso),
    queryExpiringSoonWarranties(db, ownerId, 12),
    (async () => {
      const params = [ownerId];
      let retCond = '';
      let saleCond = '';
      if (!bounds.isAllTime && bounds.fromIso && bounds.toIso) {
        params.push(bounds.fromIso, bounds.toIso);
        retCond = `AND ${RETURN_DATE_EXPR} >= $2::timestamptz AND ${RETURN_DATE_EXPR} <= $3::timestamptz`;
        saleCond = `AND ${SALE_DATE_EXPR} >= $2::timestamptz AND ${SALE_DATE_EXPR} <= $3::timestamptz`;
      }
      const sql = `
        WITH ret AS (
          SELECT
            ${SALE_PRODUCT_KEY_EXPR('s', 'sq')} AS product_key,
            MAX(s.product_name) AS product_name,
            MAX(s.brand_name) AS brand_name,
            COUNT(*)::int AS returns
          FROM sales s
          LEFT JOIN qrs sq ON sq.id = s.qr_id AND sq.owner_id = s.owner_id
          WHERE s.owner_id = $1 AND ${IS_RETURNED_EXPR} ${retCond}
          GROUP BY 1
        ),
        cohort AS (
          SELECT
            ${SALE_PRODUCT_KEY_EXPR('s', 'sq')} AS product_key,
            COUNT(*)::int AS sales_in_period,
            COUNT(*) FILTER (WHERE ${IS_RETURNED_EXPR})::int AS returned_in_period
          FROM sales s
          LEFT JOIN qrs sq ON sq.id = s.qr_id AND sq.owner_id = s.owner_id
          WHERE s.owner_id = $1 ${saleCond}
          GROUP BY 1
        )
        SELECT ret.*, COALESCE(c.sales_in_period, 0)::int AS sales_in_period, COALESCE(c.returned_in_period, 0)::int AS returned_in_period
        FROM ret
        LEFT JOIN cohort c ON c.product_key = ret.product_key
        ORDER BY ret.returns DESC, ret.product_name ASC
        LIMIT 50;
      `;
      return db.query(sql, params);
    })(),
  ]);

  // Monthly breakdown for current year (or bounded/all-time)
  let monthly = [];
  if (bounds.granularity === 'month') {
    monthly = summary.period.trend.map((m) => ({
      key: m.key,
      units: m.units,
      transactions: m.transactions,
      revenue: m.revenue,
      cost: m.cost,
      profit: m.profit,
      returns: m.returns,
    }));
  } else {
    // Also fetch year-to-date monthly comparison for Financial Overview
    const today = parseDateKey(bounds.toDate || dhakaTodayKey(nowMs));
    const y = today.year;
    const yearBounds = resolvePeriodBounds({ fromDate: `${y}-01-01`, toDate: `${y}-12-31` });
    monthly = await queryTrendSeries(db, ownerId, yearBounds);
  }

  const monthsWithSales = monthly.filter((m) => m.units > 0 || m.revenue > 0);
  const bestMonth = monthsWithSales.reduce((best, m) => (!best || m.revenue > best.revenue ? m : best), null);
  const lowestMonth = monthsWithSales.reduce((low, m) => (!low || m.revenue < low.revenue ? m : low), null);

  const returnRows = (returnRowsRes.rows || []).map((row) => {
    const returnRate = row.sales_in_period
      ? round2((Number(row.returned_in_period || 0) / Number(row.sales_in_period)) * 100)
      : 100;
    return {
      key: row.product_key,
      productName: row.product_name || 'Unnamed product',
      brandName: row.brand_name || '',
      returns: Number(row.returns || 0),
      returnRate,
    };
  });

  // Sticker requests breakdown
  const reqBreakdownSql = `
    SELECT
      fulfillment,
      payment_status,
      delivery_status,
      COUNT(*)::int AS count,
      COALESCE(SUM(COALESCE(total_qr_codes, 0)), 0)::int AS stickers,
      COALESCE(SUM(COALESCE(total_price, 0)), 0)::numeric AS amount
    FROM sticker_requests
    WHERE owner_id = $1
    GROUP BY 1, 2, 3;
  `;
  const reqRes = await db.query(reqBreakdownSql, [ownerId]);
  const stickerOrderBreakdown = (reqRes.rows || []).map((r) => ({
    fulfillment: r.fulfillment || 'digital',
    paymentStatus: r.payment_status || 'not_required',
    deliveryStatus: r.delivery_status || 'digital_ready',
    count: Number(r.count || 0),
    stickers: Number(r.stickers || 0),
    amount: round2(r.amount),
  }));

  const payload = {
    ...summary,
    categories,
    expiringSoon,
    returnRows,
    monthly: [...monthly].sort((a, b) => b.key.localeCompare(a.key)),
    bestMonth,
    lowestMonth,
    stickerOrderBreakdown,
  };

  setCache(cacheKey, payload, nowMs);
  return payload;
}

export async function getAnalyticsCustomers(db, {
  ownerId,
  fromDate,
  toDate,
  search = '',
  segment = 'all',
  sort = 'purchases',
  dir = 'desc',
  page = 1,
  pageSize = 10,
} = {}) {
  const bounds = resolvePeriodBounds({ fromDate, toDate });
  const q = normalizeSearch(search).toLowerCase();
  const safePage = clampInt(page, 1, 1000000, 1);
  const safeSize = clampInt(pageSize, 1, 100, 10);
  const offset = (safePage - 1) * safeSize;

  const params = [ownerId];
  let dateCond = '';
  let fromStartParam = null;
  if (!bounds.isAllTime && bounds.fromIso && bounds.toIso) {
    params.push(bounds.fromIso, bounds.toIso);
    fromStartParam = '$2';
    dateCond = `AND ${SALE_DATE_EXPR} >= $2::timestamptz AND ${SALE_DATE_EXPR} <= $3::timestamptz`;
  }

  let segCond = '';
  if (segment === 'new' && fromStartParam) {
    segCond = `WHERE agg.first_purchase_at >= ${fromStartParam}::timestamptz`;
  } else if (segment === 'returning' && fromStartParam) {
    segCond = `WHERE agg.first_purchase_at < ${fromStartParam}::timestamptz`;
  }

  let searchCond = '';
  if (q) {
    params.push(`%${q}%`);
    const p = `$${params.length}`;
    searchCond = `${segCond ? 'AND' : 'WHERE'} (LOWER(COALESCE(agg.name, '')) LIKE ${p} OR LOWER(COALESCE(agg.phone, '')) LIKE ${p} OR LOWER(COALESCE(agg.address, '')) LIKE ${p} OR LOWER(COALESCE(agg.top_product, '')) LIKE ${p})`;
  }

  const sortCol = {
    purchases: 'agg.purchases',
    revenue: 'agg.revenue',
    profit: 'agg.profit',
    recent: 'agg.last_purchase_at',
    name: 'LOWER(COALESCE(agg.name, agg.phone, \'\'))',
  }[String(sort || 'purchases')] || 'agg.purchases';
  const sortDir = String(dir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  params.push(safeSize, offset);
  const limitParam = `$${params.length - 1}`;
  const offsetParam = `$${params.length}`;

  const sql = `
    WITH customer_first AS (
      SELECT
        ${CUSTOMER_KEY_EXPR('s')} AS ckey,
        MIN(${SALE_DATE_EXPR}) AS first_purchase_at
      FROM sales s
      WHERE s.owner_id = $1
        AND NOT ${IS_RETURNED_EXPR}
        AND ${CUSTOMER_KEY_EXPR('s')} IS NOT NULL
      GROUP BY 1
    ),
    scoped AS (
      SELECT
        ${CUSTOMER_KEY_EXPR('s')} AS ckey,
        NULLIF(TRIM(s.customer_name), '') AS customer_name,
        NULLIF(TRIM(s.customer_phone), '') AS customer_phone,
        NULLIF(TRIM(s.customer_address), '') AS customer_address,
        s.product_name,
        s.product_model,
        GREATEST(1, COALESCE(s.quantity, 1))::int AS qty,
        COALESCE(s.actual_price, s.default_price, 0)::numeric AS rev,
        (COALESCE(s.cost_price, 0) * GREATEST(1, COALESCE(s.quantity, 1)))::numeric AS cost,
        ${SALE_DATE_EXPR} AS event_at
      FROM sales s
      WHERE s.owner_id = $1
        AND NOT ${IS_RETURNED_EXPR}
        AND ${CUSTOMER_KEY_EXPR('s')} IS NOT NULL
        ${dateCond}
    ),
    agg AS (
      SELECT
        sc.ckey AS key,
        MAX(sc.customer_name) AS name,
        MAX(sc.customer_phone) AS phone,
        MAX(sc.customer_address) AS address,
        COUNT(*)::int AS purchases,
        COALESCE(SUM(sc.qty), 0)::int AS units,
        COALESCE(SUM(sc.rev), 0)::numeric AS revenue,
        COALESCE(SUM(sc.cost), 0)::numeric AS cost,
        COALESCE(SUM(sc.rev - sc.cost), 0)::numeric AS profit,
        MAX(sc.event_at) AS last_purchase_at,
        MIN(cf.first_purchase_at) AS first_purchase_at,
        (ARRAY_AGG(sc.product_name ORDER BY sc.event_at DESC))[1] AS top_product,
        (ARRAY_AGG(sc.product_model ORDER BY sc.event_at DESC))[1] AS top_model,
        COUNT(DISTINCT sc.product_name)::int AS distinct_products
      FROM scoped sc
      LEFT JOIN customer_first cf ON cf.ckey = sc.ckey
      GROUP BY sc.ckey
    )
    SELECT
      agg.*,
      COUNT(*) OVER()::int AS total_count
    FROM agg
    ${segCond}
    ${searchCond}
    ORDER BY ${sortCol} ${sortDir}, agg.revenue DESC, agg.key ASC
    LIMIT ${limitParam} OFFSET ${offsetParam};
  `;

  const res = await db.query(sql, params);
  const rows = res.rows || [];
  const total = rows.length ? Number(rows[0].total_count || 0) : 0;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));

  return {
    items: rows.map((row, idx) => ({
      rank: offset + idx + 1,
      key: row.key,
      name: row.name || '',
      phone: row.phone || '',
      address: row.address || '',
      purchases: Number(row.purchases || 0),
      units: Number(row.units || 0),
      revenue: round2(row.revenue),
      cost: round2(row.cost),
      profit: round2(row.profit),
      topProduct: row.top_product || '',
      topModel: row.top_model || '',
      distinctProducts: Number(row.distinct_products || 0),
      lastPurchaseAt: row.last_purchase_at ? new Date(row.last_purchase_at).toISOString() : null,
      firstPurchaseAt: row.first_purchase_at ? new Date(row.first_purchase_at).toISOString() : null,
      isReturning: Boolean(
        bounds.fromIso &&
          row.first_purchase_at &&
          new Date(row.first_purchase_at).getTime() < new Date(bounds.fromIso).getTime(),
      ),
    })),
    page: Math.min(safePage, totalPages),
    pageSize: safeSize,
    total,
    totalPages,
  };
}

export async function getAnalyticsWarranties(db, {
  ownerId,
  fromDate,
  toDate,
  search = '',
  status = 'all',
  page = 1,
  pageSize = 12,
} = {}) {
  const bounds = resolvePeriodBounds({ fromDate, toDate });
  const q = normalizeSearch(search).toLowerCase();
  const safePage = clampInt(page, 1, 1000000, 1);
  const safeSize = clampInt(pageSize, 1, 100, 12);
  const offset = (safePage - 1) * safeSize;

  const params = [ownerId];
  const conditions = [
    `q.owner_id = $1`,
    `(q.status IN ('activated', 'returned') OR q.activated_at IS NOT NULL OR q.activation_date IS NOT NULL)`,
  ];

  if (!bounds.isAllTime && bounds.fromIso && bounds.toIso) {
    params.push(bounds.fromIso, bounds.toIso);
    conditions.push(`${QR_ACTIVATED_EXPR} >= $2::timestamptz AND ${QR_ACTIVATED_EXPR} <= $3::timestamptz`);
  }

  const st = String(status || 'all').toLowerCase();
  if (st === 'active') {
    conditions.push(`q.status <> 'returned' AND q.returned_at IS NULL AND q.warranty_duration IS NOT NULL AND q.warranty_expires_at > NOW()`);
  } else if (st === 'expiring_soon') {
    conditions.push(`q.status <> 'returned' AND q.returned_at IS NULL AND q.warranty_duration IS NOT NULL AND q.warranty_expires_at > NOW() AND q.warranty_expires_at <= NOW() + INTERVAL '30 days'`);
  } else if (st === 'expired') {
    conditions.push(`q.status <> 'returned' AND q.returned_at IS NULL AND q.warranty_duration IS NOT NULL AND q.warranty_expires_at <= NOW()`);
  } else if (st === 'voided') {
    conditions.push(`(q.status = 'returned' OR q.returned_at IS NOT NULL)`);
  } else if (st === 'no_warranty') {
    conditions.push(`q.status <> 'returned' AND q.returned_at IS NULL AND q.warranty_duration IS NULL`);
  }

  if (q) {
    conditions.push(...buildSearchConditions(
      params,
      'q',
      q,
      ['q.product_name', 'q.code', 'q.customer_name'],
      ['q.customer_phone'],
    ));
  }

  params.push(safeSize, offset);
  const limitParam = `$${params.length - 1}`;
  const offsetParam = `$${params.length}`;

  const sql = `
    SELECT
      q.id,
      q.code,
      q.serial,
      q.product_name,
      q.product_model,
      q.customer_name,
      q.customer_phone,
      ${QR_ACTIVATED_EXPR} AS activated_at,
      q.activation_date,
      q.warranty_expires_at,
      q.returned_at,
      q.status,
      q.warranty_duration,
      COUNT(*) OVER()::int AS total_count
    FROM qrs q
    WHERE ${conditions.join(' AND ')}
    ORDER BY ${QR_ACTIVATED_EXPR} DESC NULLS LAST, q.id ASC
    LIMIT ${limitParam} OFFSET ${offsetParam};
  `;

  const res = await db.query(sql, params);
  const rows = res.rows || [];
  const total = rows.length ? Number(rows[0].total_count || 0) : 0;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));

  return {
    items: rows.map((row) => ({
      id: row.id || row.code,
      code: row.code,
      serial: row.serial,
      productName: row.product_name || 'Unnamed product',
      productModel: row.product_model || '',
      customerName: row.customer_name || '',
      customerPhone: row.customer_phone || '',
      activatedAt: row.activated_at ? new Date(row.activated_at).toISOString() : null,
      warrantyExpiresAt: row.warranty_expires_at ? new Date(row.warranty_expires_at).toISOString() : null,
      returnedAt: row.returned_at ? new Date(row.returned_at).toISOString() : null,
      status: rowWarrantyStatus(row),
      warrantyDuration: warrantyDurationFromRow(
        typeof row.warranty_duration === 'string' ? JSON.parse(row.warranty_duration) : row.warranty_duration,
      ),
    })),
    page: Math.min(safePage, totalPages),
    pageSize: safeSize,
    total,
    totalPages,
  };
}

export async function getPaginatedSales(db, {
  ownerId,
  fromDate,
  toDate,
  search = '',
  status = 'all',
  sort = 'newest',
  categories = '',
  brands = '',
  minAmount = '',
  maxAmount = '',
  page = 1,
  pageSize = 8,
} = {}) {
  const safePage = clampInt(page, 1, 1000000, 1);
  const safeSize = clampInt(pageSize, 1, 100, 8);
  const offset = (safePage - 1) * safeSize;

  const params = [ownerId];
  const conditions = buildSaleConditions(params, {
    fromDate,
    toDate,
    search,
    status,
    categories,
    brands,
    minAmount,
    maxAmount,
  });

  params.push(safeSize, offset);
  const limitParam = `$${params.length - 1}`;
  const offsetParam = `$${params.length}`;

  const sql = `
    SELECT
      s.*,
      COUNT(*) OVER()::int AS total_count,
      COALESCE(SUM(CASE WHEN ${IS_RETURNED_EXPR} THEN 0 ELSE ${SALE_AMOUNT_EXPR} END) OVER(), 0)::numeric AS filtered_amount,
      COALESCE(SUM(CASE WHEN ${IS_RETURNED_EXPR} THEN 1 ELSE 0 END) OVER(), 0)::int AS filtered_returns,
      COALESCE(SUM(CASE WHEN ${IS_ACTIVE_WARRANTY_EXPR} THEN 1 ELSE 0 END) OVER(), 0)::int AS filtered_active
    FROM sales s
    WHERE ${conditions.join(' AND ')}
    ORDER BY ${saleOrderBy(sort)}, s.id ASC
    LIMIT ${limitParam} OFFSET ${offsetParam};
  `;

  const facetParams = [ownerId];
  const facetConditions = buildSaleConditions(facetParams, { fromDate, toDate, search, status });
  const facetWhere = facetConditions.join(' AND ');
  const facetCategorySql = `
    SELECT LOWER(COALESCE(s.category, 'general_retail')) AS category_key, COUNT(*)::int AS count
    FROM sales s
    WHERE ${facetWhere}
    GROUP BY 1;
  `;
  const facetBrandSql = `
    SELECT COALESCE(TRIM(s.brand_name), '') AS brand_label, COUNT(*)::int AS count
    FROM sales s
    WHERE ${facetWhere}
    GROUP BY 1
    ORDER BY 2 DESC, 1 ASC;
  `;

  const [res, categoryRes, brandRes] = await Promise.all([
    db.query(sql, params),
    db.query(facetCategorySql, facetParams),
    db.query(facetBrandSql, facetParams),
  ]);

  const rows = res.rows || [];
  const total = rows.length ? Number(rows[0].total_count || 0) : 0;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));

  const categoryCounts = {};
  for (const row of categoryRes.rows || []) {
    categoryCounts[row.category_key] = Number(row.count || 0);
  }
  const brandFacets = (brandRes.rows || []).map((row) => ({
    value: row.brand_label ? row.brand_label : '__none__',
    label: row.brand_label || '',
    count: Number(row.count || 0),
  }));

  return {
    items: rows.map(formatSaleRow),
    page: Math.min(safePage, totalPages),
    pageSize: safeSize,
    total,
    totalPages,
    totals: {
      count: total,
      amount: rows.length ? round2(rows[0].filtered_amount || 0) : 0,
      returns: rows.length ? Number(rows[0].filtered_returns || 0) : 0,
      active: rows.length ? Number(rows[0].filtered_active || 0) : 0,
    },
    facets: { categories: categoryCounts, brands: brandFacets },
  };
}

export async function getFilteredSalesForExport(db, {
  ownerId,
  fromDate,
  toDate,
  search = '',
  status = 'all',
  sort = 'newest',
  categories = '',
  brands = '',
  minAmount = '',
  maxAmount = '',
  limit = 5000,
} = {}) {
  const safeLimit = clampInt(limit, 1, 20000, 5000);
  const params = [ownerId];
  const conditions = buildSaleConditions(params, {
    fromDate,
    toDate,
    search,
    status,
    categories,
    brands,
    minAmount,
    maxAmount,
  });
  params.push(safeLimit);
  const limitParam = `$${params.length}`;

  const sql = `
    SELECT s.*
    FROM sales s
    WHERE ${conditions.join(' AND ')}
    ORDER BY ${saleOrderBy(sort)}, s.id ASC
    LIMIT ${limitParam};
  `;

  const res = await db.query(sql, params);
  const rows = res.rows || [];
  return { items: rows.map(formatSaleRow), total: rows.length };
}

export async function getExportPeriodRecords(db, { ownerId, fromDate, toDate } = {}) {
  const bounds = resolvePeriodBounds({ fromDate, toDate });
  const params = [ownerId];
  let salesFilter = '';
  let qrsFilter = '';
  if (!bounds.isAllTime && bounds.fromIso && bounds.toIso) {
    params.push(bounds.fromIso, bounds.toIso);
    salesFilter = `AND ((${SALE_DATE_EXPR} >= $2::timestamptz AND ${SALE_DATE_EXPR} <= $3::timestamptz) OR (${RETURN_DATE_EXPR} >= $2::timestamptz AND ${RETURN_DATE_EXPR} <= $3::timestamptz))`;
    qrsFilter = `AND (q.status IN ('activated', 'returned') OR q.activated_at IS NOT NULL OR q.activation_date IS NOT NULL) AND ${QR_ACTIVATED_EXPR} >= $2::timestamptz AND ${QR_ACTIVATED_EXPR} <= $3::timestamptz`;
  }

  const [salesRes, qrsRes] = await Promise.all([
    db.query(
      `SELECT s.* FROM sales s WHERE s.owner_id = $1 ${salesFilter} ORDER BY ${SALE_DATE_EXPR} DESC;`,
      params,
    ),
    db.query(
      `SELECT q.id, q.code, q.serial, q.request_id, q.group_id, q.product_id, q.product_name, q.product_model, q.brand_name, q.category, q.product_image_url, q.warranty_duration, q.warranty_expires_at, q.activated_at, q.activation_date, q.sale_date, q.sold_at, q.returned_at, q.status, q.created_at FROM qrs q WHERE q.owner_id = $1 ${qrsFilter};`,
      params,
    ),
  ]);

  const qrs = (qrsRes.rows || []).map((row) => {
    const dur = typeof row.warranty_duration === 'string'
      ? JSON.parse(row.warranty_duration)
      : row.warranty_duration;
    return {
      id: row.id,
      code: row.code,
      serial: row.serial,
      requestId: row.request_id,
      groupId: row.group_id,
      productId: row.product_id,
      productName: row.product_name,
      productModel: row.product_model,
      brandName: row.brand_name,
      category: row.category || 'general_retail',
      productImageUrl: row.product_image_url || null,
      warrantyDuration: warrantyDurationFromRow(dur),
      warrantyExpiresAt: row.warranty_expires_at ? new Date(row.warranty_expires_at).toISOString() : null,
      activatedAt: row.activated_at ? new Date(row.activated_at).toISOString() : null,
      activationDate: row.activation_date ? new Date(row.activation_date).toISOString() : null,
      saleDate: row.sale_date ? new Date(row.sale_date).toISOString() : null,
      soldAt: row.sold_at ? new Date(row.sold_at).toISOString() : null,
      returnedAt: row.returned_at ? new Date(row.returned_at).toISOString() : null,
      status: row.status,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    };
  });

  return {
    sales: (salesRes.rows || []).map(formatSaleRow),
    qrs,
  };
}
