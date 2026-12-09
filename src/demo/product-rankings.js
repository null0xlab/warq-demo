/**
 * WarQ product-sales rankings — server-side aggregation.
 *
 * The analytics dashboard must stay responsive even when a shop has tens of
 * thousands of products, so product performance is aggregated in the database
 * (one GROUP BY, indexed on owner/date) and only the requested page of rows is
 * returned to the browser. The frontend never downloads the whole catalog to
 * rank products.
 *
 * Ranking metric
 * --------------
 * Net units sold = quantity of non-returned sales minus nothing extra: a
 * returned sale row keeps its original quantity but contributes 0 units and 0
 * revenue (the product row is marked `returned`). Returned transactions are
 * counted separately so units and revenue stay clearly distinguishable.
 *
 * Product identity
 * ----------------
 * Rows are grouped by the product's unique ID when present. Legacy rows without
 * an ID fall back to a name-scoped key so two products that merely share a name
 * but have different IDs are never merged.
 */
import { dayStartUtcMs, dayEndUtcMs, isValidDateKey } from './date-ranges.js';
import { categorySearchCondition } from './category-search.js';

export const RANKING_SORTS = new Set(['units', 'revenue', 'returns', 'name', 'transactions', 'profit']);
export const RANKING_DIRECTIONS = new Set(['asc', 'desc']);
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 5000;
export const MIN_PAGE_SIZE = 1;
export const MAX_SEARCH_LENGTH = 80;

const CACHE_TTL_MS = 15000;
const CACHE_MAX_ENTRIES = 120;
const rankingCache = new Map();

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function normalizeSort(value) {
  const sort = String(value || 'units').toLowerCase();
  return RANKING_SORTS.has(sort) ? sort : 'units';
}

function normalizeDirection(value, sort) {
  const direction = String(value || '').toLowerCase();
  if (RANKING_DIRECTIONS.has(direction)) return direction;
  return sort === 'name' ? 'asc' : 'desc';
}

function normalizeSearch(value) {
  return String(value || '')
    .replace(/[%_\\]/g, ' ')
    .trim()
    .slice(0, MAX_SEARCH_LENGTH);
}

/**
 * SQL expression for a QR row's folder-scoped group key.
 *
 * Mirrors the client's qrGroupId(). QR codes added to an existing folder carry
 * a NEW request id, so grouping by requestId would split one real-world product
 * into several entries. The stored folder id is authoritative; the legacy
 * fallback keeps older rows (without a stored folder) consistent with the
 * client. `product_id` alone is NOT unique — a placeholder like "P1" can be
 * shared by every product — so it must never be the sole grouping key.
 */
function qrGroupKeyExpr(alias) {
  return `COALESCE(NULLIF(${alias}.group_id, ''), NULLIF(${alias}.request_id, '') || '_' || regexp_replace(COALESCE(${alias}.product_id, ${alias}.product_name, ''), '[^A-Za-z0-9_-]', '_', 'g'))`;
}

/**
 * SQL expression mapping a QR row to its canonical product key (folder +
 * product identity). Matches the client's qrProductKey() so the dashboard
 * spotlight and this ranking view always agree on which product is which.
 */
function qrProductKeyExpr(alias) {
  return `(${qrGroupKeyExpr(alias)}) || ':' || COALESCE(${alias}.product_id, ${alias}.product_name, 'unknown')`;
}

/**
 * SQL expression mapping a sale row to its canonical product key. A sale
 * resolves to the folder-scoped product of the QR it belongs to (joined as
 * `qrAlias`); rows whose QR cannot be resolved fall back to their own
 * requestId:product identity, exactly like the client.
 */
function saleProductKeyExpr(saleAlias, qrAlias) {
  return `CASE WHEN ${qrAlias}.id IS NOT NULL
      THEN ${qrProductKeyExpr(qrAlias)}
      ELSE COALESCE(${saleAlias}.request_id, '') || ':' || COALESCE(${saleAlias}.product_id, ${saleAlias}.product_name, 'unknown')
    END`;
}

function haystackExpr(alias) {
  return `LOWER(COALESCE(${alias}.product_name, '') || ' ' || COALESCE(${alias}.brand_name, '') || ' ' || COALESCE(${alias}.product_model, ''))`;
}

function parseRange(fromDate, toDate, nowMs) {
  const from = String(fromDate || '').trim();
  const to = String(toDate || '').trim();
  if (!from && !to) return { fromDate: null, toDate: null, fromIso: null, toIso: null };
  if (!isValidDateKey(from) || !isValidDateKey(to)) {
    const error = new Error('Provide valid fromDate and toDate values (YYYY-MM-DD).');
    error.status = 400;
    error.code = 'invalid-argument';
    throw error;
  }
  if (from > to) {
    const error = new Error('The start date must be on or before the end date.');
    error.status = 400;
    error.code = 'invalid-argument';
    throw error;
  }
  // Guard against absurd ranges that would scan the whole history unintentionally.
  const spanDays = Math.round((dayStartUtcMs(to) - dayStartUtcMs(from)) / 86400000) + 1;
  if (spanDays > 3660) {
    const error = new Error('The selected date range is too large.');
    error.status = 400;
    error.code = 'invalid-argument';
    throw error;
  }
  return {
    fromDate: from,
    toDate: to,
    fromIso: new Date(dayStartUtcMs(from)).toISOString(),
    toIso: new Date(dayEndUtcMs(to)).toISOString(),
  };
}

/**
 * Aggregate product rankings for one owner and period.
 *
 * @param {object} db          Postgres/PGlite handle with `query(sql, params)`.
 * @param {object} options
 * @param {string} options.ownerId
 * @param {string} [options.fromDate]  YYYY-MM-DD (inclusive)
 * @param {string} [options.toDate]    YYYY-MM-DD (inclusive)
 * @param {string} [options.search]
 * @param {string} [options.sort]      units | revenue | returns | name | transactions
 * @param {string} [options.dir]       asc | desc
 * @param {number} [options.page]      1-based
 * @param {number} [options.pageSize]
 * @param {boolean} [options.includeZero] Include products with no sales in period
 * @param {number} [options.nowMs]
 */
export async function getProductRankings(db, options = {}) {
  const ownerId = String(options.ownerId || '').trim();
  if (!ownerId) {
    const error = new Error('An owner is required.');
    error.status = 400;
    error.code = 'invalid-argument';
    throw error;
  }
  const nowMs = Number(options.nowMs) || Date.now();
  const range = parseRange(options.fromDate, options.toDate, nowMs);
  const search = normalizeSearch(options.search);
  const sort = normalizeSort(options.sort);
  const dir = normalizeDirection(options.dir, sort);
  const pageSize = clampInt(options.pageSize, MIN_PAGE_SIZE, MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE);
  const includeZero = Boolean(options.includeZero);
  const requestedPage = clampInt(options.page, 1, 1_000_000, 1);

  const cacheKey = JSON.stringify([ownerId, range.fromDate, range.toDate, search, sort, dir, pageSize, includeZero, requestedPage]);
  const cached = rankingCache.get(cacheKey);
  if (cached && nowMs - cached.at < CACHE_TTL_MS) return cached.value;

  const sortColumn = {
    units: 'units',
    revenue: 'revenue',
    returns: 'returns',
    profit: 'profit',
    name: 'name_sort',
    transactions: 'transactions',
  }[sort];
  const sortDir = dir === 'asc' ? 'ASC' : 'DESC';
  // Always add a stable tiebreaker so pagination never repeats/skips rows.
  const orderBy = sort === 'name'
    ? `${sortColumn} ${sortDir}, product_key ASC`
    : `${sortColumn} ${sortDir}, revenue DESC, name_sort ASC, product_key ASC`;

  const values = [ownerId];
  let paramIndex = 2;
  let dateFilter = '';
  if (range.fromIso && range.toIso) {
    dateFilter = `AND s.sale_date >= $${paramIndex}::timestamptz AND s.sale_date <= $${paramIndex + 1}::timestamptz`;
    values.push(range.fromIso, range.toIso);
    paramIndex += 2;
  }

  const salesAgg = `
    sales_scoped AS (
      SELECT
        ${saleProductKeyExpr('s', 'sq')} AS product_key,
        s.product_name AS product_name,
        s.product_model AS product_model,
        s.brand_name AS brand_name,
        s.category AS category,
        ${haystackExpr('s')} AS haystack,
        CASE WHEN s.status = 'returned' OR s.returned_at IS NOT NULL THEN 1 ELSE 0 END AS is_returned,
        COALESCE(s.quantity, 1) AS quantity,
        COALESCE(s.cost_price, 0) AS unit_cost,
        COALESCE(s.actual_price, s.default_price, 0) AS revenue
      FROM sales s
      LEFT JOIN qrs sq ON sq.id = s.qr_id AND sq.owner_id = s.owner_id
      WHERE s.owner_id = $1
        ${dateFilter}
    ),
    sales_agg AS (
      SELECT
        product_key,
        MAX(product_name) AS product_name,
        MAX(product_model) AS product_model,
        MAX(brand_name) AS brand_name,
        MAX(category) AS category,
        MAX(haystack) AS haystack,
        SUM(CASE WHEN is_returned = 0 THEN quantity ELSE 0 END)::int AS units,
        SUM(CASE WHEN is_returned = 1 THEN quantity ELSE 0 END)::int AS returned_units,
        SUM(CASE WHEN is_returned = 1 THEN 1 ELSE 0 END)::int AS returns,
        SUM(CASE WHEN is_returned = 0 THEN 1 ELSE 0 END)::int AS transactions,
        SUM(CASE WHEN is_returned = 0 THEN revenue ELSE 0 END)::numeric AS revenue,
        SUM(CASE WHEN is_returned = 0 THEN quantity * unit_cost ELSE 0 END)::numeric AS cost,
        SUM(CASE WHEN is_returned = 0 THEN revenue - quantity * unit_cost ELSE 0 END)::numeric AS profit,
        COUNT(*)::int AS total_orders
      FROM sales_scoped
      GROUP BY product_key
    )`;

  const catalogAgg = `
    catalog AS (
      SELECT
        ${qrProductKeyExpr('q')} AS product_key,
        MAX(q.product_name) AS product_name,
        MAX(q.product_model) AS product_model,
        MAX(q.brand_name) AS brand_name,
        MAX(q.category) AS category,
        MAX(${haystackExpr('q')}) AS haystack,
        COUNT(*)::int AS total_qrs
      FROM qrs q
      WHERE q.owner_id = $1
      GROUP BY ${qrProductKeyExpr('q')}
    ),
    images AS (
      SELECT
        ${qrProductKeyExpr('q')} AS product_key,
        MAX(q.product_image_url) AS product_image_url
      FROM qrs q
      WHERE q.owner_id = $1
        AND q.product_image_url IS NOT NULL
        AND q.product_image_url <> ''
      GROUP BY ${qrProductKeyExpr('q')}
    )`;

  let cte;
  let combinedSelect;
  if (includeZero) {
    cte = `WITH ${salesAgg}, ${catalogAgg},
    combined AS (
      SELECT
        COALESCE(s.product_key, c.product_key) AS product_key,
        COALESCE(s.product_name, c.product_name) AS product_name,
        COALESCE(s.product_model, c.product_model) AS product_model,
        COALESCE(s.brand_name, c.brand_name) AS brand_name,
        COALESCE(s.category, c.category, 'general_retail') AS category,
        COALESCE(s.haystack, c.haystack, '') AS haystack,
        COALESCE(s.units, 0) AS units,
        COALESCE(s.returned_units, 0) AS returned_units,
        COALESCE(s.returns, 0) AS returns,
        COALESCE(s.transactions, 0) AS transactions,
        COALESCE(s.revenue, 0) AS revenue,
        COALESCE(s.cost, 0) AS cost,
        COALESCE(s.profit, 0) AS profit,
        COALESCE(c.total_qrs, 0) AS total_qrs,
        COALESCE(img.product_image_url, '') AS product_image_url
      FROM sales_agg s
      FULL OUTER JOIN catalog c ON c.product_key = s.product_key
      LEFT JOIN images img ON img.product_key = COALESCE(s.product_key, c.product_key)
    )`;
    combinedSelect = `SELECT combined.* FROM combined`;
  } else {
    cte = `WITH ${salesAgg}, ${catalogAgg},
    combined AS (
      SELECT
        s.product_key, s.product_name, s.product_model, s.brand_name,
        COALESCE(s.category, 'general_retail') AS category,
        s.haystack, s.units, s.returned_units, s.returns, s.transactions, s.revenue, s.cost, s.profit,
        0 AS total_qrs,
        COALESCE(img.product_image_url, '') AS product_image_url
      FROM sales_agg s
      LEFT JOIN images img ON img.product_key = s.product_key
    )`;
    combinedSelect = `SELECT combined.* FROM combined`;
  }

  values.push(search ? `%${search.toLowerCase()}%` : '');
  const searchParam = `$${paramIndex}`;
  paramIndex += 1;

  const limitParam = `$${paramIndex}`;
  const offsetParam = `$${paramIndex + 1}`;
  values.push(pageSize, (requestedPage - 1) * pageSize);
  const offsetValueIndex = values.length - 1;
  const countValues = values.slice(0, offsetValueIndex - 1);

  // The search parameter stays referenced even when empty so the driver can
  // always infer its type, and so the count query can reuse the same bindings.
  const searchFilter = `WHERE (${searchParam} = '' OR combined.haystack LIKE ${searchParam} OR ${categorySearchCondition('combined', searchParam)})`;

  const sql = `${cte}
    SELECT
      combined.*,
      LOWER(COALESCE(combined.product_name, 'unknown')) AS name_sort,
      COALESCE(SUM(combined.units) OVER (), 0)::int AS total_units,
      COALESCE(SUM(combined.returns) OVER (), 0)::int AS total_returns,
      COALESCE(SUM(combined.revenue) OVER (), 0)::numeric AS total_revenue,
      COALESCE(SUM(combined.profit) OVER (), 0)::numeric AS total_profit,
      COUNT(*) OVER () AS total_count
    FROM (
      ${combinedSelect}
      ${searchFilter}
    ) combined
    ORDER BY ${orderBy}
    LIMIT ${limitParam} OFFSET ${offsetParam}`;

  let result = await db.query(sql, values);
  let rows = result.rows || [];
  let total = rows.length ? Number(rows[0].total_count || rows.length) : 0;
  if (!rows.length && requestedPage > 1) {
    // Page is beyond the last page (e.g. after a filter narrowed the result).
    // Run a cheap count, then re-query the clamped page so the caller receives
    // real rows instead of an empty page.
    const countSql = `${cte}
      SELECT COUNT(*)::int AS total_count
      FROM (
        ${combinedSelect}
        ${searchFilter}
      ) combined`;
    const countResult = await db.query(countSql, countValues);
    total = Number(countResult.rows?.[0]?.total_count || 0);
    const clampedPage = Math.max(1, Math.min(requestedPage, Math.ceil(total / pageSize) || 1));
    if (clampedPage !== requestedPage) {
      values[offsetValueIndex] = (clampedPage - 1) * pageSize;
      result = await db.query(sql, values);
      rows = result.rows || [];
    }
  }
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(requestedPage, totalPages);
  const offset = (safePage - 1) * pageSize;
  const items = rows.map((row, index) => ({
    rank: offset + index + 1,
    productKey: row.product_key,
    productName: row.product_name || 'Unnamed product',
    productModel: row.product_model || '',
    brandName: row.brand_name || '',
    category: row.category || 'general_retail',
    units: Number(row.units || 0),
    returnedUnits: Number(row.returned_units || 0),
    returns: Number(row.returns || 0),
    transactions: Number(row.transactions || 0),
    revenue: round2(row.revenue),
    cost: round2(row.cost),
    profit: round2(row.profit),
    totalQrs: Number(row.total_qrs || 0),
    productImageUrl: row.product_image_url || '',
  }));
  const first = rows[0] || {};
  const grandTotals = {
    units: Number(first.total_units || 0),
    returns: Number(first.total_returns || 0),
    revenue: round2(first.total_revenue),
    profit: round2(first.total_profit),
    products: total,
  };
  const totals = items.reduce(
    (acc, item) => ({ units: acc.units + item.units, revenue: acc.revenue + item.revenue }),
    { units: 0, revenue: 0 },
  );
  const value = {
    items,
    page: safePage,
    pageSize,
    total,
    totalPages,
    hasMore: safePage < totalPages,
    hasPrevious: safePage > 1,
    includeZero,
    sort,
    dir,
    search,
    range: { fromDate: range.fromDate, toDate: range.toDate },
    pageTotals: { units: totals.units, revenue: round2(totals.revenue) },
    totals: grandTotals,
  };

  rankingCache.set(cacheKey, { at: nowMs, value });
  if (rankingCache.size > CACHE_MAX_ENTRIES) {
    const oldest = rankingCache.keys().next().value;
    rankingCache.delete(oldest);
  }
  return value;
}

/** Test/maintenance helper: drop cached ranking pages. */
export function clearProductRankingCache() {
  rankingCache.clear();
}

export function registerProductRankingRoutes(deps) {
  const { app, route, fail, getDb, subscribed, customer } = deps;

  const load = async (req, authenticate) => {
    const { token } = await authenticate(req);
    const db = getDb();
    if (!db) fail(503, 'unavailable', 'The WarQ database is not ready.');
    try {
      return await getProductRankings(db, {
        ownerId: token.uid,
        fromDate: req.query?.fromDate,
        toDate: req.query?.toDate,
        search: req.query?.search,
        sort: req.query?.sort,
        dir: req.query?.dir,
        page: req.query?.page,
        pageSize: req.query?.pageSize,
        includeZero: req.query?.includeZero === 'true' || req.query?.includeZero === '1',
      });
    } catch (error) {
      if (error?.status && error?.code) fail(error.status, error.code, error.message);
      throw error;
    }
  };

  app.get('/api/productRankings', route((req) => load(req, subscribed)));

  // The dashboard's product-performance card is available to every signed-in
  // owner (like the dashboard itself), so it uses the same customer-level
  // authorization instead of the QR-operation subscription gate.
  if (customer) {
    app.get('/api/productPerformance', route((req) => load(req, customer)));
  }
}
