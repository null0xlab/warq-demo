function toNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function round(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : 0;
}

export function qrGroupId(record) {
  return String(
    record?.groupId ||
      `${record?.requestId}_${String(record?.productId || record?.productName || "").replace(/[^A-Za-z0-9_-]/g, "_")}`,
  );
}

export function qrProductKey(record) {
  return `${qrGroupId(record)}:${record?.productId || record?.productName || ""}`;
}

export function warrantyDurationOf(record) {
  const duration = record?.warrantyDuration;
  if (duration && typeof duration === "object") {
    const fields = ["months", "days", "hours", "minutes", "seconds"];
    if (fields.some((field) => toNumber(duration[field]) > 0)) return duration;
  }
  const months = toNumber(record?.warrantyMonths);
  return months > 0 ? { months } : null;
}

export function hasWarranty(record) {
  return warrantyDurationOf(record) != null;
}

export function isReturnedUnit(unit) {
  return unit?.status === "returned" || Boolean(unit?.returnedAt);
}

export function isSoldUnit(unit) {
  return !isReturnedUnit(unit) && (unit?.status === "sold" || unit?.status === "activated");
}

export function isActivatedUnit(unit) {
  return !isReturnedUnit(unit) && (unit?.status === "activated" || Boolean(unit?.activatedAt || unit?.activationDate));
}

export function isInStockUnit(unit) {
  return !isSoldUnit(unit) && !isReturnedUnit(unit);
}

function warrantyStart(record) {
  return record?.activatedAt || record?.activationDate || record?.soldAt || record?.saleDate || record?.warrantyStartsAt || null;
}

export function warrantyExpiryOf(record) {
  if (record?.warrantyExpiresAt) return record.warrantyExpiresAt;
  const duration = warrantyDurationOf(record);
  const start = warrantyStart(record);
  if (!duration || !start) return null;
  const end = new Date(start);
  if (Number.isNaN(end.getTime())) return null;
  end.setMonth(end.getMonth() + toNumber(duration.months));
  end.setDate(end.getDate() + toNumber(duration.days));
  end.setHours(end.getHours() + toNumber(duration.hours));
  end.setMinutes(end.getMinutes() + toNumber(duration.minutes));
  end.setSeconds(end.getSeconds() + toNumber(duration.seconds));
  return end.toISOString();
}

export function warrantyStateOf(record, nowMs = Date.now()) {
  if (isReturnedUnit(record)) return "voided";
  if (!hasWarranty(record)) return "no_warranty";
  const expired = Boolean(record?.status === "activated" || record?.activatedAt || record?.activationDate);
  if (!expired) return "pending_activation";
  const expiry = warrantyExpiryOf(record);
  if (!expiry) return "pending_activation";
  return new Date(expiry).getTime() > nowMs ? "active" : "expired";
}

export function saleRevenueOf(sale) {
  const actual = sale?.actualPrice;
  if (actual != null && actual !== "") return toNumber(actual);
  return toNumber(sale?.defaultPrice);
}

export function saleQuantityOf(sale) {
  const quantity = toNumber(sale?.quantity);
  return quantity > 0 ? Math.floor(quantity) : 1;
}

export function unitCostOf(unit, fallback = null) {
  const cost = unit?.costPrice;
  if (cost != null && cost !== "") return toNumber(cost);
  return fallback;
}

export function computeUnitStats(units = [], nowMs = Date.now()) {
  const stats = {
    quantity: 0,
    sold: 0,
    activated: 0,
    returned: 0,
    inStock: 0,
    activeWarranties: 0,
    expiredWarranties: 0,
    pendingWarranties: 0,
    voidedWarranties: 0,
    noWarranty: 0,
  };
  for (const unit of units) {
    stats.quantity += 1;
    if (isReturnedUnit(unit)) {
      stats.returned += 1;
      stats.voidedWarranties += 1;
      continue;
    }
    if (unit?.status === "sold" || unit?.status === "activated") stats.sold += 1;
    if (unit?.status === "activated") stats.activated += 1;
    if (unit?.status !== "sold" && unit?.status !== "activated") stats.inStock += 1;
    const warranty = warrantyStateOf(unit, nowMs);
    if (warranty === "active") stats.activeWarranties += 1;
    else if (warranty === "expired") stats.expiredWarranties += 1;
    else if (warranty === "no_warranty") stats.noWarranty += 1;
    else if (warranty === "pending_activation") stats.pendingWarranties += 1;
  }
  return stats;
}

export function computeSalesStats(sales = [], { unitCost = null } = {}) {
  const stats = {
    salesCount: 0,
    returnsCount: 0,
    unitsSold: 0,
    revenue: 0,
    goodsCost: 0,
    loadedCost: 0,
    operatingCost: 0,
    discounts: 0,
    refunds: 0,
    grossProfit: 0,
    netProfit: 0,
    grossMargin: 0,
    netMargin: 0,
  };
  const hasUnitCost = unitCost != null && unitCost !== "";
  for (const sale of sales) {
    const quantity = saleQuantityOf(sale);
    if (isReturnedUnit(sale)) {
      stats.returnsCount += 1;
      stats.refunds += saleRevenueOf(sale);
      continue;
    }
    const revenue = saleRevenueOf(sale);
    const loaded = toNumber(sale?.costPrice) * quantity;
    const goods = hasUnitCost ? toNumber(unitCost) * quantity : loaded;
    const base = toNumber(sale?.defaultPrice);
    const actual = sale?.actualPrice;
    let discount = 0;
    if (actual != null && actual !== "" && base > 0 && base > toNumber(actual)) {
      discount = (base - toNumber(actual)) * quantity;
    }
    stats.salesCount += 1;
    stats.unitsSold += quantity;
    stats.revenue += revenue;
    stats.loadedCost += loaded;
    stats.goodsCost += goods;
    stats.discounts += discount;
  }
  stats.revenue = round(stats.revenue);
  stats.goodsCost = round(stats.goodsCost);
  stats.loadedCost = round(stats.loadedCost);
  stats.operatingCost = round(Math.max(0, stats.loadedCost - stats.goodsCost));
  stats.discounts = round(stats.discounts);
  stats.refunds = round(stats.refunds);
  stats.grossProfit = round(stats.revenue - stats.goodsCost);
  stats.netProfit = round(stats.revenue - stats.loadedCost);
  stats.grossMargin = stats.revenue ? round((stats.grossProfit / stats.revenue) * 100) : 0;
  stats.netMargin = stats.revenue ? round((stats.netProfit / stats.revenue) * 100) : 0;
  return stats;
}

export function resolveUnitCost({ product = {}, units = [] } = {}) {
  if (product?.costPrice != null && product.costPrice !== "") return toNumber(product.costPrice);
  for (const unit of units) {
    if (unit?.costPrice != null && unit.costPrice !== "") return toNumber(unit.costPrice);
  }
  return null;
}

export function resolveDefaultPrice({ product = {}, units = [] } = {}) {
  if (product?.defaultPrice != null && product.defaultPrice !== "") return toNumber(product.defaultPrice);
  for (const unit of units) {
    if (unit?.defaultPrice != null && unit.defaultPrice !== "") return toNumber(unit.defaultPrice);
  }
  return null;
}

export function productEarliestCreatedAt(units = []) {
  let earliest = null;
  for (const unit of units) {
    const value = unit?.createdAt;
    if (!value) continue;
    const time = new Date(value).getTime();
    if (!Number.isFinite(time)) continue;
    if (earliest == null || time < earliest) earliest = time;
  }
  return earliest;
}

export function unitsForProduct(qrs = [], productKey = "") {
  if (!productKey) return [];
  return qrs.filter((qr) => qr && qrProductKey(qr) === productKey);
}

export function salesForProduct(sales = [], qrs = [], productKey = "") {
  if (!productKey) return [];
  const keyByQrId = new Map();
  for (const qr of qrs) {
    const qrKey = qrProductKey(qr);
    if (qr?.id) keyByQrId.set(qr.id, qrKey);
    if (qr?.code) keyByQrId.set(qr.code, qrKey);
  }
  return sales.filter((sale) => {
    if (!sale) return false;
    const byQr = sale.qrId ? keyByQrId.get(sale.qrId) : null;
    const key = byQr || qrProductKey(sale);
    return key === productKey;
  });
}

export function computeProductMetrics({ product = {}, units = [], sales = [], now = Date.now(), unitCost } = {}) {
  const resolvedUnitCost = unitCost !== undefined ? unitCost : resolveUnitCost({ product, units });
  const unitStats = computeUnitStats(units, now);
  const salesStats = computeSalesStats(sales, { unitCost: resolvedUnitCost });
  const closed = Number(unitStats.sold || 0) + Number(unitStats.returned || 0);
  return {
    ...unitStats,
    ...salesStats,
    unitCost: resolvedUnitCost,
    defaultPrice: resolveDefaultPrice({ product, units }),
    revenue: round(salesStats.revenue),
    cost: round(salesStats.goodsCost),
    profit: round(salesStats.netProfit),
    returnRate: closed ? round((Number(unitStats.returned || 0) / closed) * 100) : 0,
  };
}

export function salesProfitBreakdown(metrics = {}) {
  return {
    revenue: round(metrics.revenue || 0),
    goodsCost: round(metrics.goodsCost || 0),
    operatingCost: round(metrics.operatingCost || 0),
    totalCost: round((metrics.goodsCost || 0) + (metrics.operatingCost || 0)),
    grossProfit: round(metrics.grossProfit || 0),
    grossMargin: round(metrics.grossMargin || 0),
    netProfit: round(metrics.netProfit || 0),
    netMargin: round(metrics.netMargin || 0),
    discounts: round(metrics.discounts || 0),
    refunds: round(metrics.refunds || 0),
    returnsCount: Number(metrics.returnsCount || 0),
    unitsSold: Number(metrics.unitsSold || 0),
  };
}
