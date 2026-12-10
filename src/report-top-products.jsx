import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import { api } from "./api";
import { defaultRange, rangeDateBounds } from "./report-analytics";
import { PeriodToolbar, ProductThumb } from "./report-ui";
import { useSectionScroll } from "./section-nav";
import { useI18n } from "./i18n";

const PAGE_SIZES = [10, 20, 50, 100];

function useDebounced(value, delay = 320) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function rangeDates(range) {
  const current = range || defaultRange();
  const { fromDate, toDate } = rangeDateBounds(current);
  return { fromDate: fromDate || "", toDate: toDate || "" };
}

function sortChoiceFor(initialSort) {
  const allowed = new Set(["units:desc", "revenue:desc", "units:asc", "returns:desc", "name:asc"]);
  const candidate = `${initialSort}:desc`;
  if (initialSort === "name") return "name:asc";
  return allowed.has(candidate) ? candidate : "units:desc";
}

// Deep-link slugs used by the dashboard spotlights ("view top products" /
// "view most returned") so the ranking opens on the matching sort and refresh
// or back/forward keeps it.
function sortSectionChoice(section) {
  if (section === "products-most-returned") return "returns";
  if (section === "products-best-selling") return "units";
  return "";
}

/**
 * Dedicated product-performance view.
 *
 * Rankings are aggregated and paginated on the server (grouped by product ID)
 * so the browser only ever holds one page of rows. Sorting, searching and the
 * date range are all applied before aggregation, which keeps this view usable
 * with tens of thousands of products.
 */
export function TopProductsView({ range, onChangeRange, onBack, initialSort = "units", section = "" }) {
  const { t, lang, formatMoney, formatNumber, formatPeriodLabel } = useI18n();
  const sortOptions = useMemo(
    () => [
      { value: "units:desc", label: lang === "bn" ? "সর্বাধিক বিক্রি (পিস)" : "Highest units sold" },
      { value: "revenue:desc", label: lang === "bn" ? "সর্বোচ্চ আয়" : "Highest revenue" },
      { value: "units:asc", label: lang === "bn" ? "সর্বনিম্ন বিক্রি" : "Lowest sales" },
      { value: "returns:desc", label: lang === "bn" ? "সর্বাধিক ফেরত" : "Most returned" },
      { value: "name:asc", label: lang === "bn" ? "পণ্যের নাম (A–Z)" : "Product name (A–Z)" },
    ],
    [lang],
  );
  const [sortValue, setSortValue] = useState(() => sortChoiceFor(sortSectionChoice(section) || initialSort));
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 320);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [includeZero, setIncludeZero] = useState(false);
  const [detail, setDetail] = useState(null);
  const [state, setState] = useState({
    loading: true,
    error: "",
    items: [],
    total: 0,
    totalPages: 1,
    pageTotals: { units: 0, revenue: 0 },
  });

  // Keep the ranking in sync when a deep link changes the requested sort.
  useEffect(() => {
    const nextSort = sortSectionChoice(section);
    if (nextSort) setSortValue(sortChoiceFor(nextSort));
  }, [section]);

  // Reveal the ranking panel when arrived via a section shortcut.
  useSectionScroll(section ? "products-rankings" : "");

  const requestRef = useRef(0);
  const { fromDate, toDate } = useMemo(() => rangeDates(range), [range]);
  const [sort, dir] = sortValue.split(":");
  const isReturns = sort === "returns";
  const periodLabel = formatPeriodLabel(range || defaultRange());

  // A new filter always starts from the first page.
  useEffect(() => {
    setPage(1);
  }, [fromDate, toDate, debouncedSearch, sortValue, pageSize, includeZero]);

  useEffect(() => {
    const myId = requestRef.current + 1;
    requestRef.current = myId;
    let cancelled = false;
    setState((previous) => ({ ...previous, loading: true, error: "" }));
    api
      .productRankings({
        fromDate,
        toDate,
        search: debouncedSearch.trim() || undefined,
        sort,
        dir,
        page,
        pageSize,
        includeZero: includeZero ? "true" : undefined,
      })
      .then((result) => {
        if (cancelled || myId !== requestRef.current) return;
        setState({
          loading: false,
          error: "",
          items: result.items || [],
          total: result.total || 0,
          totalPages: result.totalPages || 1,
          pageTotals: result.pageTotals || { units: 0, revenue: 0 },
        });
        if (result.page && result.page !== page) setPage(result.page);
      })
      .catch((error) => {
        if (cancelled || myId !== requestRef.current) return;
        setState({
          loading: false,
          error: error?.message || "Could not load product performance.",
          items: [],
          total: 0,
          totalPages: 1,
          pageTotals: { units: 0, revenue: 0 },
        });
      });
    return () => {
      cancelled = true;
    };
  }, [fromDate, toDate, debouncedSearch, sort, dir, page, pageSize, includeZero]);

  const { loading, error, items, total, totalPages, pageTotals } = state;
  const safePage = Math.min(page, totalPages);
  const showFrom = total ? (safePage - 1) * pageSize + 1 : 0;
  const showTo = Math.min(safePage * pageSize, total);

  return (
    <section className="page report-page top-products-page">
      <div className="page-title row-title no-print">
        <div>
          <span className="eyebrow">{t("report.tabs.productsStickers")}</span>
          <h1>{isReturns ? (lang === "bn" ? "সর্বাধিক ফেরত আসা পণ্য" : "Most Returned Products") : (lang === "bn" ? "সেরা বিক্রিত পণ্যসমূহ" : "Top-Selling Products")}</h1>
          <p>
            {periodLabel}
          </p>
        </div>
        <div className="period-toolbar-actions">
          <button type="button" className="secondary-button" onClick={onBack}>
            <ArrowLeft size={15} /> {t("common.back")}
          </button>
        </div>
      </div>

      <PeriodToolbar range={range} onChange={onChangeRange} />

      <article className="panel analytics-panel product-rankings-panel" id="products-rankings" aria-busy={loading}>
        <div className="panel-heading">
          <div>
            <p>{t("report.tabs.productsStickers")}</p>
            <h2>
              {formatNumber(total)} · {periodLabel}
            </h2>
          </div>
          {loading ? (
            <span className="rankings-refreshing" role="status">
              <Loader2 size={14} className="spin" /> {t("common.loadingWorkspace")}
            </span>
          ) : null}
        </div>

        <div className="rankings-toolbar">
          <label className="rankings-search">
            <Search size={15} />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("dashboard.searchCatalog")}
              aria-label={t("dashboard.searchCatalog")}
            />
            {search ? (
              <button
                type="button"
                className="rankings-search-clear"
                onClick={() => setSearch("")}
                aria-label={t("common.clear")}
                title={t("common.clear")}
              >
                <X size={14} />
              </button>
            ) : null}
          </label>
          <label className="rankings-select">
            <span>{t("dashboard.sortLabel")}</span>
            <select value={sortValue} onChange={(event) => setSortValue(event.target.value)}>
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="rankings-select">
            <span>{t("common.rows")}</span>
            <select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {formatNumber(size)}
                </option>
              ))}
            </select>
          </label>
          <label className="rankings-toggle">
            <input
              type="checkbox"
              checked={includeZero}
              onChange={(event) => setIncludeZero(event.target.checked)}
            />
            {lang === "bn" ? "বিক্রি না হওয়া পণ্যও দেখান" : "Include products with no sales"}
          </label>
        </div>

        {error ? (
          <div className="analytics-empty-state error">
            <AlertCircle size={20} />
            <p>{error}</p>
          </div>
        ) : loading && !items.length ? (
          <div className="analytics-empty-state">
            <Loader2 size={20} className="spin" />
            <p>{t("common.loadingWorkspace")}</p>
          </div>
        ) : !items.length ? (
          <div className="analytics-empty-state">
            <TrendingUp size={20} />
            <p>{t("dashboard.noMatchingText")}</p>
          </div>
        ) : (
          <>
            <div className="analytics-table-wrap">
              <table className="analytics-table product-rankings-table">
                <thead>
                  <tr>
                    <th className="rank-col">#</th>
                    <th className="rank-product-col">{t("report.colProduct")}</th>
                    <th className="rank-brand-col">{lang === "bn" ? "ব্র্যান্ড" : "Brand"}</th>
                    <th className="num">{t("common.units")}</th>
                    <th className="num">{t("common.revenue")}</th>
                    <th className="num rank-returns-col">{t("common.returns")}</th>
                    <th className="num rank-details-col">{t("common.view")}</th>
                  </tr>
                </thead>
                <tbody className={loading ? "is-loading" : undefined}>
                  {items.map((row) => (
                    <tr
                      key={row.productKey}
                      className="rank-row"
                      onClick={() => setDetail(row)}
                    >
                      <td className="rank-col">
                        <span className={`rank-chip${row.rank <= 3 ? " top" : ""}`}>{formatNumber(row.rank)}</span>
                      </td>
                      <td className="rank-product-col">
                        <span className="rank-product">
                          <ProductThumb src={row.productImageUrl} className="rank-product-media" />
                          <span className="rank-product-copy">
                            <strong className="rank-product-name" title={row.productName}>
                              {row.productName}
                            </strong>
                            {row.productModel ? (
                              <small className="rank-product-sub">{row.productModel}</small>
                            ) : null}
                          </span>
                        </span>
                      </td>
                      <td className="rank-brand-col">{row.brandName || "—"}</td>
                      <td className="num">{formatNumber(row.units)}</td>
                      <td className="num">{formatMoney(row.revenue)}</td>
                      <td className="num rank-returns-col">
                        {row.returns ? (
                          <span className="return-count">
                            <RotateCcw size={13} /> {formatNumber(row.returns)}
                          </span>
                        ) : (
                          formatNumber(0)
                        )}
                      </td>
                      <td className="num rank-details-col">
                        <button
                          type="button"
                          className="text-button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setDetail(row);
                          }}
                        >
                          {t("common.view")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rankings-pager no-print">
              <span className="rankings-pager-summary">
                {t("common.showingRange", { from: formatNumber(showFrom), to: formatNumber(showTo), total: formatNumber(total) })} ·{" "}
                {t("common.pageOf", { page: formatNumber(safePage), totalPages: formatNumber(totalPages) })} ·{" "}
                {formatNumber(pageTotals.units)} · {formatMoney(pageTotals.revenue)}
              </span>
              <div className="rankings-pager-controls">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  disabled={safePage <= 1 || loading}
                >
                  <ChevronLeft size={15} /> {t("common.prev")}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                  disabled={safePage >= totalPages || loading}
                >
                  {t("common.next")} <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </>
        )}
      </article>

      {detail ? (
        <div className="rankings-detail-backdrop no-print" onClick={() => setDetail(null)}>
          <div
            className="rankings-detail"
            role="dialog"
            aria-modal="true"
            aria-label={`${detail.productName} details`}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="rankings-detail-close"
              onClick={() => setDetail(null)}
              aria-label={t("common.close")}
              title={t("common.close")}
            >
              <X size={18} />
            </button>
            <div className="rankings-detail-head">
              <ProductThumb
                src={detail.productImageUrl}
                alt={detail.productName}
                className="rankings-detail-media"
              />
              <div className="rankings-detail-title">
                <h3>{detail.productName}</h3>
                <p>
                  {[detail.brandName, detail.productModel]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
              </div>
            </div>
            <dl className="rankings-detail-grid">
              <div>
                <dt>#</dt>
                <dd>#{formatNumber(detail.rank)}</dd>
              </div>
              <div>
                <dt>{t("common.units")}</dt>
                <dd>{formatNumber(detail.units)}</dd>
              </div>
              <div>
                <dt>{t("common.revenue")}</dt>
                <dd>{formatMoney(detail.revenue)}</dd>
              </div>
              <div>
                <dt>{t("report.salesTransactions")}</dt>
                <dd>{formatNumber(detail.transactions)}</dd>
              </div>
              <div>
                <dt>{t("common.returns")}</dt>
                <dd>{formatNumber(detail.returns)}</dd>
              </div>
              <div>
                <dt>{t("common.returned")}</dt>
                <dd>{formatNumber(detail.returnedUnits)}</dd>
              </div>
              {detail.totalQrs ? (
                <div>
                  <dt>QR</dt>
                  <dd>{formatNumber(detail.totalQrs)}</dd>
                </div>
              ) : null}
            </dl>
            <div className="rankings-detail-actions">
              <button type="button" className="secondary-button" onClick={() => setDetail(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
