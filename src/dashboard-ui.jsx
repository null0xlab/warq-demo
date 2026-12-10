import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  ChevronRight,
  CircleDollarSign,
  Clock,
  Crown,
  MessageCircle,
  Package,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  Users,
} from "lucide-react";
import { buildReport, defaultRange } from "./report-analytics";
import {
  DeltaBadge,
  InfoTip,
  PerformanceChart,
  PeriodToolbar,
  ProductSpotlight,
  RevenueTrendChart,
} from "./report-ui";
import { useI18n } from "./i18n";
import { AiBusinessInsights } from "./ai-business-insights";
import { CategoryBadge } from "./category-badge";
import { CategoryFilter } from "./category-filter";
import { categorySearchText, normalizeCategory } from "../shared/categories.js";

const CATALOG_PAGE_SIZE = 12;

// Shows the product photo when one exists, mirroring the QR folder thumbnails.
// Falls back to the product initial so cards never render an empty tile.
function CatalogProductThumb({ src, name }) {
  const [failed, setFailed] = useState(false);
  const initial = String(name || "P").trim().charAt(0).toUpperCase() || "P";
  const showImage = Boolean(src) && !failed;
  return (
    <span
      className={`product-card-avatar${showImage ? " has-image" : ""}`}
      aria-hidden="true"
    >
      {showImage ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        initial
      )}
    </span>
  );
}

export function DashboardSkeleton() {
  return (
    <section className="page dashboard-page dashboard-skeleton" aria-busy="true" aria-label="Loading dashboard">
      <div className="dashboard-skeleton-head">
        <div style={{ display: "grid", gap: 8, width: "min(360px, 70%)" }}>
          <div className="warq-skel" style={{ height: 12, width: "55%" }} />
          <div className="warq-skel" style={{ height: 32, width: "85%" }} />
          <div className="warq-skel" style={{ height: 14, width: "65%" }} />
        </div>
        <div className="warq-skel" style={{ height: 40, width: 140 }} />
      </div>

      <div className="warq-skel" style={{ height: 56, width: "100%", borderRadius: 14 }} />
      <div className="warq-skel" style={{ height: 120, width: "100%", borderRadius: 16 }} />

      <div className="dashboard-skeleton-kpis">
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div className="dashboard-skeleton-card" key={idx}>
            <div className="warq-skel" style={{ height: 13, width: "55%" }} />
            <div className="warq-skel" style={{ height: 28, width: "75%" }} />
            <div className="warq-skel" style={{ height: 12, width: "60%" }} />
          </div>
        ))}
      </div>

      <div className="dashboard-skeleton-charts">
        <div className="dashboard-skeleton-card" style={{ minHeight: 260 }}>
          <div className="warq-skel" style={{ height: 16, width: "45%" }} />
          <div className="warq-skel" style={{ height: 200, width: "100%" }} />
        </div>
        <div className="dashboard-skeleton-card" style={{ minHeight: 260 }}>
          <div className="warq-skel" style={{ height: 16, width: "50%" }} />
          <div className="warq-skel" style={{ height: 52, width: "100%" }} />
          <div className="warq-skel" style={{ height: 52, width: "100%" }} />
          <div className="warq-skel" style={{ height: 52, width: "100%" }} />
        </div>
      </div>
    </section>
  );
}

export function Dashboard({
  data,
  navigate,
  onOpenProduct,
  reportRange,
  onReportRangeChange,
  onOpenReport,
  onViewRankings,
  onReturnSale,
  loadingPeriod = false,
  primitives,
  catalogState,
  onCatalogStateChange,
}) {
  const {
    t,
    formatMoney,
    formatNumber,
    formatDateTime,
    formatPeriodLabel,
    formatDuration,
  } = useI18n();

  const {
    SaleRow,
    UserAccessStatusCard,
    SearchBar,
    DataToolbarSelect,
    Pagination,
    Empty,
    useDebouncedValue,
    usePagedList,
    activeAccess,
    warrantyText,
  } = primitives;

  const { stats = {}, products = [], accessRequests = [], stickerOrders = {} } = data || {};
  const currentRange = reportRange || defaultRange();
  const periodLabel = formatPeriodLabel(currentRange);

  // Use server-aggregated period data when present; fallback to buildReport only if raw arrays passed without summary
  const hasServerPeriod = Boolean(data?.period?.totals);
  const fallbackReport = useMemo(() => {
    if (hasServerPeriod) return null;
    return buildReport(data?.sales || [], data?.qrs || [], currentRange);
  }, [hasServerPeriod, data?.sales, data?.qrs, currentRange]);

  const periodTotals = hasServerPeriod ? data.period.totals : (fallbackReport?.totals || {});
  const periodCustomers = hasServerPeriod
    ? data.period.customers
    : {
        activeCustomers: fallbackReport?.customerPurchases?.length || 0,
        newCustomers: 0,
        returningCustomers: 0,
      };
  const comparisons = hasServerPeriod ? (data.period.comparisons || {}) : {};
  const compareRange = hasServerPeriod ? (comparisons.previousPeriod || null) : null;
  const stickerPeriod = hasServerPeriod ? (stickerOrders.period || null) : null;
  const trendSeries = hasServerPeriod ? (data.period.trend || []) : [];
  const trendGranularity = hasServerPeriod ? (data.period.granularity || "day") : "day";
  const bestSeller = hasServerPeriod ? data.period.bestSeller : (fallbackReport?.bestSellers?.[0] || null);
  const mostReturned = hasServerPeriod ? data.period.mostReturned : (fallbackReport?.mostReturned?.[0] || null);
  const isAllTime = hasServerPeriod ? Boolean(data.period.isAllTime) : currentRange.type === "all";

  const displaySales = useMemo(() => {
    if (Array.isArray(data?.recentSales)) return data.recentSales.slice(0, 5);
    if (fallbackReport?.activitySales?.length) return fallbackReport.activitySales.slice(0, 5);
    return (data?.sales || []).slice(0, 5);
  }, [data?.recentSales, data?.sales, fallbackReport]);

  const recentCustomers = useMemo(() => {
    if (Array.isArray(data?.recentCustomers)) return data.recentCustomers;
    return [];
  }, [data?.recentCustomers]);

  const userHasAccess = activeAccess(data?.user);
  const endsAtMs = data?.user?.subscriptionEndsAt ? new Date(data.user.subscriptionEndsAt).getTime() : null;
  const expiringSubscriptionSoon = Boolean(
    userHasAccess &&
      !data?.user?.unlimitedAccess &&
      endsAtMs &&
      endsAtMs - Date.now() < 7 * 86400000,
  );

  const [catalogQuery, setCatalogQuery] = useState(() => catalogState?.query || "");
  const [catalogSort, setCatalogSort] = useState(() => catalogState?.sort || "revenue");
  const [catalogCats, setCatalogCats] = useState(() => catalogState?.cats || []);
  const debouncedCatalogQuery = useDebouncedValue(catalogQuery);

  useEffect(() => {
    onCatalogStateChange?.({
      query: catalogQuery,
      sort: catalogSort,
      cats: catalogCats,
    });
  }, [catalogQuery, catalogSort, catalogCats, onCatalogStateChange]);

  const catalogCategoryCounts = useMemo(() => {
    const counts = {};
    for (const product of products) {
      const key = normalizeCategory(product.category);
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [products]);

  const catalogFiltered = useMemo(() => {
    const q = debouncedCatalogQuery.trim().toLowerCase();
    const catSet = new Set(catalogCats.map((entry) => normalizeCategory(entry)));
    let list = products;
    if (catSet.size) {
      list = list.filter((product) => catSet.has(normalizeCategory(product.category)));
    }
    if (q) {
      list = list.filter((product) =>
        [product.productName, product.brandName, product.productModel, categorySearchText(product.category)]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(q)),
      );
    }
    const revenueOf = (item) => Number(item.revenue || 0);
    const soldOf = (item) => Number(item.sold || 0);
    const stockOf = (item) => Math.max(0, Number(item.inStock != null ? item.inStock : (Number(item.quantity) || 0) - (Number(item.sold) || 0)));
    const sorted = [...list];
    if (catalogSort === "sold") sorted.sort((a, b) => soldOf(b) - soldOf(a) || revenueOf(b) - revenueOf(a));
    else if (catalogSort === "name") sorted.sort((a, b) => String(a.productName || "").localeCompare(String(b.productName || "")));
    else if (catalogSort === "nameDesc") sorted.sort((a, b) => String(b.productName || "").localeCompare(String(a.productName || "")));
    else if (catalogSort === "stock") sorted.sort((a, b) => stockOf(b) - stockOf(a) || revenueOf(b) - revenueOf(a));
    else if (catalogSort === "returns") sorted.sort((a, b) => Number(b.returned || 0) - Number(a.returned || 0) || revenueOf(b) - revenueOf(a));
    else sorted.sort((a, b) => revenueOf(b) - revenueOf(a));
    return sorted;
  }, [products, debouncedCatalogQuery, catalogSort, catalogCats]);
  const catalog = usePagedList(catalogFiltered, CATALOG_PAGE_SIZE);

  const expiringWarrantiesCount = Number(stats.expiringSoonWarranties || 0);
  const pendingStickerCount = Number(stats.pendingStickerOrders || 0);
  const expiredWarrantiesCount = Number(stats.expiredWarranties || 0);

  return (
    <section className="page dashboard-page">
      {/* 1. Greeting & User Header */}
      <div className="greeting">
        <div>
          <span className="eyebrow">{t("dashboard.eyebrow")}</span>
          <h1>{t("dashboard.hello", { name: data?.user?.name?.split(" ")[0] || data?.user?.shopName || "there" })}</h1>
          {userHasAccess ? (
            <p>
              {data?.user?.unlimitedAccess
                ? t("access.unlimitedSummary")
                : t("access.activeUntil", { date: formatDateTime(data?.user?.subscriptionEndsAt) })}
            </p>
          ) : null}
        </div>
        <div className="greeting-actions">
          <button
            type="button"
            className="chat-shortcut-button"
            onClick={() => navigate("chat")}
          >
            <MessageCircle size={17} />
            <span>{t("nav.chat")}</span>
          </button>
        </div>
      </div>

      {/* 2. Compact Subscription Strip when healthy; full CTA card when inactive or expiring soon */}
      {userHasAccess && !expiringSubscriptionSoon ? (
        <div className="access-strip-compact">
          <div className="access-strip-left">
            <span className="access-strip-icon"><Crown size={17} /></span>
            <div className="access-strip-copy">
              <strong>{data?.user?.unlimitedAccess ? t("access.unlimitedTitle") : (data?.user?.subscriptionPlanName || t("access.activeTitle"))}</strong>
              <span className="access-badge-live" style={{ padding: "3px 9px", fontSize: 11.5 }}>
                <span className="pulse-dot" /> {t("access.activeAccess")}
              </span>
              <small>
                {data?.user?.unlimitedAccess
                  ? t("access.lifetimeUnlimited")
                  : formatDateTime(data?.user?.subscriptionEndsAt)}
              </small>
            </div>
          </div>
          <div className="access-strip-right">
            <button type="button" className="text-button" onClick={() => navigate("subscription")}>
              {t("access.managePlan")} →
            </button>
          </div>
        </div>
      ) : (
        <UserAccessStatusCard
          user={data?.user}
          onSubscribe={() => navigate("subscription")}
          accessRequest={accessRequests?.[0]}
        />
      )}

      {/* 3. Date Filtering Toolbar + Full Reports CTA */}
      <PeriodToolbar
        range={currentRange}
        onChange={onReportRangeChange}
        onOpenReport={onOpenReport}
      />

      {/* 4. Business Quick View KPIs */}
      <div className="quickview-header">
        <div>
          <span className="eyebrow">{t("dashboard.quickViewEyebrow")}</span>
          <h2>{t("dashboard.quickViewSubtitle", { period: periodLabel })}</h2>
        </div>
        {loadingPeriod ? <small>{t("common.loadingWorkspace")}</small> : null}
      </div>

      <div className="kpi-grid-6">
        <article className="kpi-card tone-blue">
          <div className="kpi-card-top">
            <span className="kpi-card-label">
              {t("dashboard.totalRevenue")}
              <InfoTip text={t("dashboard.totalRevenueTip")} />
            </span>
            <span className="kpi-card-icon"><TrendingUp size={17} /></span>
          </div>
          <div className="kpi-card-value">{formatMoney(periodTotals.revenue || 0)}</div>
          <div className="kpi-card-foot">
            <DeltaBadge
              comparison={comparisons.revenue}
              isAllTime={isAllTime}
              compareRange={compareRange}
              periodLabel={periodLabel}
              currentValue={periodTotals.revenue || 0}
              valueKind="money"
            />
            <span className="kpi-card-note">{t("dashboard.totalRevenueNote")}</span>
          </div>
        </article>

        <article className="kpi-card tone-purple">
          <div className="kpi-card-top">
            <span className="kpi-card-label">
              {t("dashboard.netProfit")}
              <InfoTip text={t("dashboard.netProfitTip")} />
            </span>
            <span className="kpi-card-icon"><CircleDollarSign size={17} /></span>
          </div>
          <div className="kpi-card-value">{formatMoney(periodTotals.profit || 0)}</div>
          <div className="kpi-card-foot">
            <DeltaBadge
              comparison={comparisons.profit}
              isAllTime={isAllTime}
              compareRange={compareRange}
              periodLabel={periodLabel}
              currentValue={periodTotals.profit || 0}
              valueKind="money"
            />
            <span className="kpi-card-note">
              {t("dashboard.netProfitNote", {
                margin: formatNumber(periodTotals.profitMarginPct || 0, { maximumFractionDigits: 1 }),
              })}
            </span>
          </div>
        </article>

        <article className="kpi-card tone-green is-clickable" onClick={() => navigate("sales")}>
          <div className="kpi-card-top">
            <span className="kpi-card-label">
              {t("dashboard.totalSales")}
              <InfoTip text={t("dashboard.totalSalesTip")} />
            </span>
            <span className="kpi-card-icon"><ShoppingBag size={17} /></span>
          </div>
          <div className="kpi-card-value">{formatNumber(periodTotals.units || 0)}</div>
          <div className="kpi-card-foot">
            <DeltaBadge
              comparison={comparisons.units}
              isAllTime={isAllTime}
              compareRange={compareRange}
              periodLabel={periodLabel}
              currentValue={periodTotals.units || 0}
            />
            <span className="kpi-card-note">
              {t("dashboard.totalSalesNote", {
                tx: formatNumber(periodTotals.transactions ?? periodTotals.units ?? 0),
                returns: formatNumber(periodTotals.returns || 0),
              })}
            </span>
          </div>
        </article>

        <article className="kpi-card tone-teal is-clickable" onClick={() => onOpenReport("report-customers")}>
          <div className="kpi-card-top">
            <span className="kpi-card-label">
              {t("dashboard.registeredCustomers")}
              <InfoTip text={t("dashboard.registeredCustomersTip")} />
            </span>
            <span className="kpi-card-icon"><Users size={17} /></span>
          </div>
          <div className="kpi-card-value">{formatNumber(stats.totalCustomers || 0)}</div>
          <div className="kpi-card-foot">
            <DeltaBadge
              comparison={comparisons.newCustomers}
              isAllTime={isAllTime}
              compareRange={compareRange}
              periodLabel={periodLabel}
              currentValue={periodCustomers.newCustomers || 0}
            />
            <span className="kpi-card-note">
              {t("dashboard.registeredCustomersNote", {
                active: formatNumber(periodCustomers.activeCustomers || 0),
                newCount: formatNumber(periodCustomers.newCustomers || 0),
              })}
            </span>
          </div>
        </article>

        <article className="kpi-card tone-green is-clickable" onClick={() => onOpenReport("report-warranties")}>
          <div className="kpi-card-top">
            <span className="kpi-card-label">
              {t("dashboard.activeWarranties")}
              <InfoTip text={t("dashboard.activeWarrantiesTip")} />
            </span>
            <span className="kpi-card-icon"><BadgeCheck size={17} /></span>
          </div>
          <div className="kpi-card-value">{formatNumber(stats.activeWarranties || 0)}</div>
          <div className="kpi-card-foot">
            <span className="kpi-card-note">
              {t("dashboard.activeWarrantiesNote", {
                expired: formatNumber(expiredWarrantiesCount),
                expiring: formatNumber(expiringWarrantiesCount),
              })}
            </span>
          </div>
        </article>

        <article className="kpi-card tone-orange is-clickable" onClick={() => navigate(pendingStickerCount > 0 ? "requests" : "qrs")}>
          <div className="kpi-card-top">
            <span className="kpi-card-label">
              {t("dashboard.stickerOrders")}
              <InfoTip text={t("dashboard.stickerOrdersTip")} />
            </span>
            <span className="kpi-card-icon"><Package size={17} /></span>
          </div>
          <div className="kpi-card-value">{formatNumber(stats.availableQr || 0)}</div>
          <div className="kpi-card-foot">
            <DeltaBadge
              comparison={stickerPeriod?.comparison}
              isAllTime={isAllTime}
              compareRange={stickerPeriod?.previousPeriod || null}
              periodLabel={periodLabel}
              currentValue={stickerPeriod?.orders || 0}
            />
            <span className="kpi-card-note">
              {t("dashboard.stickerOrdersNote", {
                pending: formatNumber(pendingStickerCount),
                available: formatNumber(stats.availableQr || 0),
              })}
            </span>
          </div>
        </article>
      </div>

      {/* 5. Trend Chart + Business Action Center */}
      <div className="dashboard-insights-grid">
        <article className="panel dashboard-trend-panel">
          <div className="panel-heading">
            <div>
              <p>{t("dashboard.trendEyebrow")}</p>
              <h2>{t("dashboard.trendTitle")} ({periodLabel})</h2>
            </div>
          </div>
          <RevenueTrendChart series={trendSeries} granularity={trendGranularity} height={240} />
        </article>

        <article className="panel dashboard-ops-panel">
          <div className="panel-heading">
            <div>
              <p>{t("dashboard.opsEyebrow")}</p>
              <h2>{t("dashboard.opsTitle")}</h2>
            </div>
          </div>
          <div className="ops-list">
            <button
              type="button"
              className={`ops-item ${expiringWarrantiesCount > 0 ? "is-alert" : ""}`}
              onClick={() => onOpenReport("report-expiring-warranties")}
            >
              <span className="ops-item-left">
                <span className="ops-item-icon"><Clock size={16} /></span>
                <span className="ops-item-text">
                  <strong>{t("dashboard.expiringTitle")}</strong>
                  <small>
                    {expiringWarrantiesCount > 0
                      ? t("dashboard.expiringAction", { count: formatNumber(expiringWarrantiesCount) })
                      : t("dashboard.expiringZero")}
                  </small>
                </span>
              </span>
              <ChevronRight size={15} />
            </button>

            <button
              type="button"
              className={`ops-item ${pendingStickerCount > 0 ? "is-alert" : ""}`}
              onClick={() => navigate("requests")}
            >
              <span className="ops-item-left">
                <span className="ops-item-icon"><Package size={16} /></span>
                <span className="ops-item-text">
                  <strong>{t("dashboard.pendingOrdersTitle")}</strong>
                  <small>
                    {pendingStickerCount > 0
                      ? t("dashboard.pendingOrdersAction", { count: formatNumber(pendingStickerCount) })
                      : t("dashboard.pendingOrdersZero")}
                  </small>
                </span>
              </span>
              <ChevronRight size={15} />
            </button>

            <button type="button" className="ops-item" onClick={() => onOpenReport("report-expired-warranties")}>
              <span className="ops-item-left">
                <span className="ops-item-icon"><AlertTriangle size={16} /></span>
                <span className="ops-item-text">
                  <strong>{t("dashboard.expiredWarrantiesTitle")}</strong>
                  <small>{t("dashboard.expiredWarrantiesAction", { count: formatNumber(expiredWarrantiesCount) })}</small>
                </span>
              </span>
              <ChevronRight size={15} />
            </button>
          </div>
        </article>
      </div>

      {/* 6. Product Spotlights + Interactive Product Performance Chart (preserved) */}
      <div className="analytics-panels" style={{ marginBottom: 18 }}>
        <div className="analytics-stat-grid spotlight-grid">
          <ProductSpotlight
            label={t("dashboard.bestSellerLabel")}
            product={bestSeller}
            emptyText={t("common.noDataYet")}
            Icon={BadgeCheck}
            tone="green"
            metric={bestSeller ? t("dashboard.unitsSoldText", { count: formatNumber(bestSeller.units) }) : ""}
            submetric={bestSeller ? formatMoney(bestSeller.revenue) : ""}
            actionLabel={t("dashboard.viewTopProducts")}
            onAction={onViewRankings ? () => onViewRankings("units") : undefined}
          />
          <ProductSpotlight
            label={t("dashboard.mostReturnedLabel")}
            product={mostReturned}
            emptyText={t("dashboard.noReturnsYet")}
            Icon={RotateCcw}
            tone="orange"
            metric={mostReturned ? t("dashboard.returnedCountText", { count: formatNumber(mostReturned.returns) }) : ""}
            submetric={mostReturned ? t("dashboard.returnRateText", { rate: formatNumber(mostReturned.returnRate) }) : ""}
            actionLabel={t("dashboard.viewMostReturned")}
            onAction={onViewRankings ? () => onViewRankings("returns") : undefined}
          />
        </div>

        <PerformanceChart rows={products} range={currentRange} rangeLabel={periodLabel} />
      </div>

      {data?.features?.insights ? (
        <AiBusinessInsights range={currentRange} features={data.features} />
      ) : null}

      {/* 7. Recent Sales Activity + Recent Customer Activity */}
      <div className="dashboard-activity-grid">
        <article className="panel recent-sales">
          <div className="panel-heading">
            <div>
              <p>{t("dashboard.recentSalesEyebrow")}</p>
              <h2>
                {data?.recentFromPeriod === false
                  ? t("dashboard.recentSalesFallbackTitle")
                  : t("dashboard.recentSalesTitle", { period: periodLabel })}
              </h2>
            </div>
            <button type="button" className="text-button" onClick={() => navigate("sales")}>
              {t("dashboard.viewAllSales")}
            </button>
          </div>
          {displaySales.length ? (
            <div className="activity-feed-list">
              {displaySales.map((sale) => (
                <SaleRow
                  key={sale.id}
                  sale={sale}
                  onReturnSale={onReturnSale}
                />
              ))}
            </div>
          ) : (
            <Empty
              Icon={ShoppingBag}
              title={t("dashboard.noSalesTitle")}
              text={t("dashboard.noSalesText")}
            />
          )}
        </article>

        <article className="panel recent-customers-panel">
          <div className="panel-heading">
            <div>
              <p>{t("dashboard.recentCustomersEyebrow")}</p>
              <h2>{t("dashboard.recentCustomersTitle")}</h2>
            </div>
            <button type="button" className="text-button" onClick={() => onOpenReport("report-customers")}>
              {t("dashboard.fullReports")} →
            </button>
          </div>
          {recentCustomers.length ? (
            <div className="recent-customer-list">
              {recentCustomers.map((c) => (
                <div className="recent-customer-row" key={c.key}>
                  <div className="recent-customer-left">
                    <span className="customer-avatar">{String(c.name || c.phone || "?").slice(0, 1).toUpperCase()}</span>
                    <div className="recent-customer-meta">
                      <strong>{c.name}</strong>
                      <small>{[c.phone, c.lastProduct].filter(Boolean).join(" · ") || "—"}</small>
                    </div>
                  </div>
                  <div className="recent-customer-right">
                    <strong>{formatMoney(c.totalSpent)}</strong>
                    <small>{t("dashboard.purchasesCount", { count: formatNumber(c.purchases) })}</small>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty
              Icon={Users}
              title={t("common.noDataYet")}
              text={t("dashboard.recentCustomersEmpty")}
            />
          )}
        </article>
      </div>

      {/* 8. Product Catalog & Inventory Overview (preserved + word-wrap fixed) */}
      <article className="panel product-list">
        <div className="panel-heading">
          <div>
            <p>{t("dashboard.catalogEyebrow")}</p>
            <h2>{t("dashboard.catalogTitle")}</h2>
            <small className="panel-heading-count">
              {t("dashboard.productsTotal", { count: formatNumber(products.length) })}
              {catalogFiltered.length !== products.length
                ? t("dashboard.matchingCount", { count: formatNumber(catalogFiltered.length) })
                : ""}
            </small>
          </div>
          <button type="button" className="text-button" onClick={() => navigate("qrs")}>
            {t("dashboard.manageQrInventory")}
          </button>
        </div>
        {products.length ? (
          <>
            <div className="data-toolbar">
              <SearchBar
                value={catalogQuery}
                onChange={setCatalogQuery}
                placeholder={t("dashboard.searchCatalog")}
                label={t("dashboard.searchCatalog")}
              />
              <DataToolbarSelect
                label={t("dashboard.sortLabel")}
                value={catalogSort}
                onChange={setCatalogSort}
                options={[
                  ["revenue", t("dashboard.sortRevenue")],
                  ["sold", t("dashboard.sortSold")],
                  ["stock", t("dashboard.sortStock")],
                  ["name", t("dashboard.sortNameAsc")],
                  ["nameDesc", t("dashboard.sortNameDesc")],
                  ["returns", t("dashboard.sortReturns")],
                ]}
              />
              <CategoryFilter
                value={catalogCats}
                onChange={setCatalogCats}
                counts={catalogCategoryCounts}
                label={t("qrs.filterCategory")}
                placeholder={t("qrs.categoryAny")}
              />
            </div>
            {catalog.slice.length ? (
              <>
                <div className="catalog-grid">
                  {catalog.slice.map((product) => {
                    const total = Math.max(0, Number(product.quantity) || 0);
                    const sold = Math.max(0, Number(product.sold) || 0);
                    const returned = Math.max(0, Number(product.returned) || 0);
                    const stockLeft = Math.max(0, Number(product.inStock != null ? product.inStock : total - sold - returned));
                    const stockPct = total ? Math.min(100, Math.round((sold / total) * 100)) : 0;
                    return (
                      <button
                        type="button"
                        className="product-card"
                        key={product.id}
                        onClick={() => onOpenProduct(product)}
                        aria-label={product.productName}
                      >
                        <span className="product-card-top">
                          <CatalogProductThumb src={product.productImageUrl} name={product.productName} />
                          <span className="product-card-id">
                            <strong className="product-card-name" title={product.productName}>{product.productName}</strong>
                            <small className="product-card-brand" title={[product.brandName, product.productModel].filter(Boolean).join(" · ")}>
                              {[product.brandName, product.productModel].filter(Boolean).join(" · ") || "—"}
                            </small>
                            <CategoryBadge category={product.category} className="product-card-category" />
                          </span>
                          <span className="product-card-price">
                            {product.defaultPrice != null ? (
                              <small className="product-card-price-label">
                                {t("dashboard.priceLabel", { price: formatMoney(product.defaultPrice) })}
                              </small>
                            ) : (
                              <small className="product-card-price-label">{t("common.revenue")}</small>
                            )}
                            <strong className="product-card-revenue">{formatMoney(product.revenue)}</strong>
                          </span>
                        </span>
                        <span className="product-card-divider" aria-hidden="true" />
                        <span className="product-card-foot">
                          <span className="product-card-stock">
                            <strong>{formatNumber(sold)}</strong>
                            <span className="product-card-stock-total">/ {formatNumber(total)}</span>
                          </span>
                          <span className={`stock-badge ${stockLeft === 0 ? "out" : stockLeft <= 5 ? "low" : "ok"}`}>
                            {stockLeft === 0 ? t("dashboard.outOfStock") : t("dashboard.inStock", { count: formatNumber(stockLeft) })}
                          </span>
                          {product.returned ? (
                            <span className="pill warning">{t("dashboard.returnedBadge", { count: formatNumber(product.returned) })}</span>
                          ) : null}
                          {product.warrantyDuration ? (
                            <span className="product-card-warranty-pill">
                              <ShieldCheck size={11} /> {warrantyText(product.warrantyDuration, formatDuration)}
                            </span>
                          ) : null}
                        </span>
                        <span className="product-card-bar" aria-hidden="true">
                          <span className={stockPct >= 100 ? "full" : ""} style={{ width: `${stockPct}%` }} />
                        </span>
                      </button>
                    );
                  })}
                </div>
                <Pagination
                  page={catalog.page}
                  pageCount={catalog.pageCount}
                  total={catalog.total}
                  pageSize={CATALOG_PAGE_SIZE}
                  start={catalog.start}
                  onPage={catalog.setPage}
                  itemLabel="products"
                />
              </>
            ) : (
              <Empty
                Icon={Search}
                title={t("dashboard.noMatchingTitle")}
                text={t("dashboard.noMatchingText")}
              />
            )}
          </>
        ) : (
          <Empty
            Icon={QrCode}
            title={t("dashboard.noProductsTitle")}
            text={t("dashboard.noProductsText")}
          />
        )}
      </article>
    </section>
  );
}
