import { getDb, query, resetDatabase } from "../src/demo/db.js";
import { seedAll } from "../src/demo/seed.js";
import {
  getAnalyticsCustomers,
  getAnalyticsReport,
  getAnalyticsWarranties,
  getDashboardSummary,
  getExportPeriodRecords,
  getFilteredSalesForExport,
  getPaginatedSales,
} from "../src/demo/analytics.js";
import { getProductRankings } from "../src/demo/product-rankings.js";
import { buildBusinessInsights, buildBusinessReport } from "../src/demo/insights.js";

const db = await getDb();
await resetDatabase();
await seedAll();

const owner = await query("SELECT id, email, role FROM users WHERE role = 'merchant' ORDER BY created_at LIMIT 1");
const ownerId = owner.rows[0].id;

const out = {};
out.summary = await getDashboardSummary(db, { ownerId, periodType: "all" });
out.report = await getAnalyticsReport(db, { ownerId, periodType: "all" });
out.customers = await getAnalyticsCustomers(db, { ownerId, pageSize: 5 });
out.warranties = await getAnalyticsWarranties(db, { ownerId, pageSize: 5 });
out.sales = await getPaginatedSales(db, { ownerId, page: 1, pageSize: 5 });
out.salesExport = await getFilteredSalesForExport(db, { ownerId });
out.exportData = await getExportPeriodRecords(db, { ownerId, periodType: "all" });
out.rankings = await getProductRankings(db, { ownerId, page: 1, pageSize: 5 });
const user = await query("SELECT * FROM users WHERE id = $1", [ownerId]);
out.insights = await buildBusinessInsights(db, { ownerId, user: user.rows[0] });
out.reportText = buildBusinessReport(out.insights, { language: "en" });

const brief = (value) => JSON.parse(JSON.stringify(value, (key, item) => (typeof item === "bigint" ? Number(item) : item)));
const summary = out.summary;
console.log(JSON.stringify({
  ownerId,
  summaryKeys: Object.keys(summary),
  period: summary.period?.totals,
  customersBlock: summary.period?.customers,
  activeWarranties: summary.stats?.activeWarranties,
  products: summary.products?.length,
  trendPoints: summary.trend?.length,
  recentSales: summary.recent?.sales?.length ?? null,
  reportSections: Object.keys(out.report || {}),
  reportCategories: out.report?.categories?.length,
  customersRows: out.customers?.rows?.length,
  warrantiesRows: out.warranties?.rows?.length,
  salesRows: out.sales?.rows?.length,
  exportRows: Array.isArray(out.salesExport?.rows) ? out.salesExport.rows.length : typeof out.salesExport,
  exportDataKeys: Object.keys(out.exportData || {}),
  rankingsRows: out.rankings?.rows?.length,
  insightsFacts: out.insights?.facts?.length,
  reportHighlights: out.reportText?.highlights?.length,
  sampleRow: brief(out.sales?.rows?.[0] || null),
}, null, 2));
await resetDatabase();
