// Verification harness for the expanded demo seed. Seeds once, then reports the
// catalog breadth and the analytics each shop would see in the default report
// range (this month) plus all-time, so we can confirm multiple products show up.
import { getDb, query } from "../src/demo/db.js";
import { seedAll } from "../src/demo/seed.js";
import { getProductRankings } from "../src/demo/product-rankings.js";
import { getDashboardSummary } from "../src/demo/analytics.js";
import { rangeDateBounds, defaultRange } from "../src/report-analytics.js";

await getDb();
await seedAll();
const db = { query: (sql, params) => query(sql, params) };

const shops = await query("SELECT id, shop_name FROM users WHERE role='merchant' ORDER BY created_at");
const { fromDate, toDate } = rangeDateBounds(defaultRange());

for (const shop of shops.rows) {
  const ownerId = shop.id;
  const catalog = await query(
    "SELECT COUNT(DISTINCT product_name)::int AS products, COUNT(DISTINCT category)::int AS categories, COUNT(*)::int AS qrs FROM qrs WHERE owner_id=$1",
    [ownerId],
  );
  const monthSales = await query(
    "SELECT COUNT(DISTINCT product_name)::int AS products, COUNT(*)::int AS sales FROM sales WHERE owner_id=$1 AND sale_date >= $2 AND sale_date < $3",
    [ownerId, fromDate, toDate],
  );
  const allSales = await query(
    "SELECT COUNT(DISTINCT product_name)::int AS products, COUNT(*)::int AS sales FROM sales WHERE owner_id=$1",
    [ownerId],
  );
  const withImages = await query(
    "SELECT COUNT(DISTINCT product_name)::int AS products FROM qrs WHERE owner_id=$1 AND product_image_url IS NOT NULL AND product_image_url <> ''",
    [ownerId],
  );
  const cats = await query(
    "SELECT category, COUNT(DISTINCT product_name)::int AS products FROM qrs WHERE owner_id=$1 GROUP BY 1 ORDER BY 2 DESC",
    [ownerId],
  );

  const monthRankings = await getProductRankings({ query: (sql, params) => query(sql, params) }, {
    ownerId,
    fromDate,
    toDate,
    page: 1,
    pageSize: 100,
    includeZero: true,
  });
  const allSummary = await getDashboardSummary({ query: (sql, params) => query(sql, params) }, {
    ownerId,
    periodType: "all",
  });

  console.log(`\n=== ${shop.shop_name} (${ownerId}) ===`);
  console.log("catalog:", catalog.rows[0]);
  console.log("with images:", withImages.rows[0].products);
  console.log("categories:", cats.rows.map((r) => `${r.category}=${r.products}`).join(", "));
  console.log(`sales this month (${fromDate.slice(0, 10)}..):`, monthSales.rows[0]);
  console.log("sales all time:", allSales.rows[0]);
  console.log("rankings(this month) items:", Array.isArray(monthRankings?.items) ? monthRankings.items.length : monthRankings?.items);
  console.log("summary.products:", Array.isArray(allSummary?.products) ? allSummary.products.length : allSummary?.products);
}
