/**
 * Deterministic business insights and report narrative for the static demo.
 *
 * Production WarQ computes these figures on the server and optionally asks a
 * language model to narrate the fact bundle. The demo has no model provider, so
 * every figure here is still computed from the same PostgreSQL schema and the
 * narrative is written from those numbers with fixed templates. Nothing is
 * invented and no customer contact data is included.
 */
import { getDashboardSummary, resolvePeriodBounds } from './analytics.js';
import { dhakaTodayKey } from './date-ranges.js';

const money = (value) => Number(value || 0);

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function parseDay(iso) {
  const value = String(iso || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  return { y, m, d };
}

/** Compact, human-readable label for a resolved date range. */
function formatPeriodLabel(bounds) {
  if (bounds.isAllTime) return "all recorded time";
  const from = parseDay(bounds.fromDate);
  const to = parseDay(bounds.toDate) || from;
  if (!from) return "the selected period";
  if (from.y === to.y && from.m === to.m && from.d === to.d) {
    return `${from.d} ${MONTHS[from.m - 1]} ${from.y}`;
  }
  if (from.y === to.y && from.m === to.m) {
    return `${from.d}–${to.d} ${MONTHS[from.m - 1]} ${from.y}`;
  }
  if (from.y === to.y) {
    return `${from.d} ${MONTHS[from.m - 1]} – ${to.d} ${MONTHS[to.m - 1]} ${from.y}`;
  }
  return `${from.d} ${MONTHS[from.m - 1]} ${from.y} – ${to.d} ${MONTHS[to.m - 1]} ${to.y}`;
}

function fact(id, label, value, unit, period) {
  return { id, label, value, unit, period };
}

function percentOrNull(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 10000) / 100;
}

function subscriptionSummary(user) {
  const access = user?.access || {};
  const endMs = access.endAt ? new Date(access.endAt).getTime() : null;
  const active = Boolean(access.active) && (endMs == null || endMs > Date.now());
  return {
    status: active ? 'active' : 'inactive',
    plan: access.plan || user?.plan || null,
    endsAt: access.endAt || null,
  };
}

export async function buildBusinessInsights(db, { ownerId, fromDate, toDate, user } = {}) {
  const bounds = resolvePeriodBounds({ fromDate, toDate });
  const summary = await getDashboardSummary(db, { ownerId, fromDate, toDate });
  const period = summary.period || {};
  const totals = period.totals || {};
  const previous = period.previous?.totals || null;
  const customers = period.customers || {};
  const stats = summary.stats || {};
  const label = formatPeriodLabel(bounds);
  const periodKey = `${bounds.fromDate || 'all'}..${bounds.toDate || 'all'}`;

  // Labels are display-only (the panel heading and chat bubbles print the
  // period separately), so they intentionally omit it instead of repeating
  // "in <period>" on every card.
  const facts = [
    fact('sales.units', 'Net units sold', Number(totals.units || 0), 'units', periodKey),
    fact('sales.returnedUnits', 'Returned units', Number(totals.returns || 0), 'units', periodKey),
    fact('sales.revenue', 'Net revenue', money(totals.revenue), 'BDT', periodKey),
    fact('sales.cost', 'Cost of goods', money(totals.cost), 'BDT', periodKey),
    fact('sales.profit', 'Net profit', money(totals.profit), 'BDT', periodKey),
    fact('sales.returnRate', 'Return rate', Number(totals.returnRate || 0), 'percent', periodKey),
    fact('customers.newBuyers', 'New buyers', Number(customers.newCustomers || 0), 'customers', periodKey),
    fact('customers.repeatBuyers', 'Repeat buyers', Number(customers.returningCustomers || 0), 'customers', periodKey),
    fact('customers.repeatShare', 'Repeat share', Number(customers.repeatSharePct || 0), 'percent', periodKey),
    fact('customers.withoutPhone', 'Sales without a customer phone', Number(customers.salesWithoutCustomer || 0), 'sales', periodKey),
    fact('warranty.active', 'Active warranties now', Number(stats.activeWarranties || 0), 'warranties', dhakaTodayKey()),
    fact('warranty.expiringSoon', 'Active warranties expiring within 30 days', Number(stats.expiringSoonWarranties || 0), 'warranties', dhakaTodayKey()),
  ];

  const deltas = [
    ['compare.revenuePercent', 'Revenue vs previous equal period', percentOrNull(Number(totals.revenue || 0), Number(previous?.revenue || 0))],
    ['compare.unitsPercent', 'Units vs previous equal period', percentOrNull(Number(totals.units || 0), Number(previous?.units || 0))],
    ['compare.returnsPercent', 'Returns vs previous equal period', percentOrNull(Number(totals.returns || 0), Number(previous?.returns || 0))],
    ['compare.profitPercent', 'Profit vs previous equal period', percentOrNull(Number(totals.profit || 0), Number(previous?.profit || 0))],
  ];
  for (const [id, text, value] of deltas) {
    if (value != null) facts.push(fact(id, text, value, 'percent', periodKey));
  }

  const topProducts = (summary.products || [])
    .filter((product) => Number(product.sold || product.units || 0) > 0)
    .sort((left, right) => Number(right.sold || right.units || 0) - Number(left.sold || left.units || 0))
    .slice(0, 5)
    .map((product) => ({
      productName: String(product.productName || 'Unnamed product').slice(0, 120),
      productModel: String(product.productModel || '').slice(0, 80),
      units: Number(product.sold || product.units || 0),
      revenue: money(product.revenue),
      returns: Number(product.returned || product.returns || 0),
    }));

  topProducts.forEach((product, index) => {
    const position = index + 1;
    const name = `${product.productName}${product.productModel ? ` (${product.productModel})` : ''}`;
    facts.push(fact(`topProducts.${position}.units`, `${name} units`, product.units, 'units', periodKey));
    facts.push(fact(`topProducts.${position}.revenue`, `${name} revenue`, product.revenue, 'BDT', periodKey));
    facts.push(fact(`topProducts.${position}.returns`, `${name} returns`, product.returns, 'returns', periodKey));
  });

  return {
    fromDate: bounds.fromDate,
    toDate: bounds.toDate,
    periodLabel: label,
    timezone: 'Asia/Dhaka',
    currency: 'BDT',
    facts,
    alerts: stats.expiringSoonWarranties
      ? [
          {
            id: 'warranty.expiring30d',
            title: 'Warranties expiring within 30 days',
            qrCount: Number(stats.expiringSoonWarranties || 0),
          },
        ]
      : [],
    subscription: subscriptionSummary(user),
    topProducts,
    comparison: {
      hasBaseline: Boolean(previous),
      revenue: Number(previous?.revenue || 0),
      units: Number(previous?.units || 0),
      returns: Number(previous?.returns || 0),
      profit: Number(previous?.profit || 0),
    },
    generatedAt: new Date().toISOString(),
    narrativeSource: 'deterministic',
  };
}

const LABELS = {
  en: {
    title: 'Business report',
    summary: (label) => `This report covers ${label}. All figures are calculated by WarQ from your own sales and warranty records.`,
    revenue: 'Net revenue',
    profit: 'Net profit',
    units: 'Net units sold',
    returns: 'Returned units',
    repeat: 'Repeat buyers',
    warranty: 'Active warranties',
    empty: 'No sales were recorded in this period, so there is no comparison baseline yet.',
    lookAt: 'Review the products with the highest return rate before ordering more stock.',
    keepProfiles: 'Keep customer phone numbers on sales so repeat-buyer trends stay measurable.',
    watchWarranty: 'Check warranties expiring soon so customers are not surprised at the counter.',
    note: 'This narrative is generated locally from the figures above. The demo has no language model.',
  },
  bn: {
    title: 'ব্যবসার প্রতিবেদন',
    summary: (label) => `এই প্রতিবেদনটি ${label} সময়ের জন্য। সব সংখ্যা WarQ আপনার নিজের বিক্রয় ও ওয়ারেন্টি তথ্য থেকে হিসাব করেছে।`,
    revenue: 'নেট আয়',
    profit: 'নেট লাভ',
    units: 'নেট বিক্রিত ইউনিট',
    returns: 'ফেরত ইউনিট',
    repeat: 'পুনরায় ক্রেতা',
    warranty: 'সক্রিয় ওয়ারেন্টি',
    empty: 'এই সময়ে কোনো বিক্রয় নেই, তাই তুলনার ভিত্তি এখনো তৈরি হয়নি।',
    lookAt: 'আরও স্টক অর্ডারের আগে সবচেয়ে বেশি ফেরত হওয়া পণ্যগুলো দেখুন।',
    keepProfiles: 'পুনরায় ক্রেতার ধারা মাপতে বিক্রয়ে গ্রাহকের ফোন নম্বর রাখুন।',
    watchWarranty: 'শীঘ্রই শেষ হওয়া ওয়ারেন্টিগুলো দেখুন যাতে ক্রেতা কাউন্টারে অবাক না হন।',
    note: 'এই বিবরণটি উপরের সংখ্যা থেকেই স্থানীয়ভাবে তৈরি। ডেমোতে কোনো ভাষা মডেল নেই।',
  },
  banglish: {
    title: 'Business report',
    summary: (label) => `Ei report ${label} er jonno. Shob shongkha WarQ apnar nijer sales ar warranty record theke hishab koreche.`,
    revenue: 'Net revenue',
    profit: 'Net profit',
    units: 'Net units sold',
    returns: 'Returned units',
    repeat: 'Repeat buyers',
    warranty: 'Active warranties',
    empty: 'Ei somoye kono sale nei, tai tulonar baseline ekhono nei.',
    lookAt: 'Aro stock order korar age shobcheye beshi return howa product gulo dekhen.',
    keepProfiles: 'Repeat buyer trend map korte sale e customer phone number rakhen.',
    watchWarranty: 'Taratur shesh hote thaka warranty gulo dekhen jate customer counter e obak na hon.',
    note: 'Ei narrative uporer shongkha theke local vabe toiri. Demo te kono language model nei.',
  },
};

export function buildBusinessReport(insights, { language = 'en' } = {}) {
  const copy = LABELS[language] || LABELS.en;
  const factMap = new Map((insights?.facts || []).map((entry) => [entry.id, entry]));
  const value = (id, fallback = 0) => Number(factMap.get(id)?.value ?? fallback);
  const fmt = (number) => new Intl.NumberFormat('en-BD', { maximumFractionDigits: 2 }).format(Number(number || 0));
  const periodLabel = insights?.periodLabel || 'the selected period';

  const highlights = [
    { text: `${copy.revenue}: BDT ${fmt(value('sales.revenue'))}.`, factIds: ['sales.revenue'] },
    { text: `${copy.profit}: BDT ${fmt(value('sales.profit'))}.`, factIds: ['sales.profit'] },
    { text: `${copy.units}: ${fmt(value('sales.units'))}; ${copy.returns.toLowerCase()}: ${fmt(value('sales.returnedUnits'))}.`, factIds: ['sales.units', 'sales.returnedUnits'] },
    { text: `${copy.repeat}: ${fmt(value('customers.repeatBuyers'))}.`, factIds: ['customers.repeatBuyers'] },
    { text: `${copy.warranty}: ${fmt(value('warranty.active'))}.`, factIds: ['warranty.active'] },
  ];
  const revenueDelta = factMap.get('compare.revenuePercent');
  if (revenueDelta) {
    highlights.push({
      text: `Revenue change vs the previous equal period: ${revenueDelta.value > 0 ? '+' : ''}${revenueDelta.value}%.`,
      factIds: ['compare.revenuePercent'],
    });
  }

  const recommendations = [
    { text: copy.lookAt, confidence: 'medium', factIds: ['sales.returnedUnits'] },
    { text: copy.keepProfiles, confidence: 'medium', factIds: ['customers.withoutPhone'] },
    { text: copy.watchWarranty, confidence: 'high', factIds: ['warranty.expiringSoon'] },
  ];

  return {
    title: copy.title,
    summary: value('sales.units') > 0 ? copy.summary(periodLabel) : `${copy.summary(periodLabel)} ${copy.empty}`,
    highlights,
    recommendations,
    periodLabel,
    fromDate: insights?.fromDate || '',
    toDate: insights?.toDate || '',
    language,
    note: copy.note,
    generatedAt: new Date().toISOString(),
    narrativeSource: 'deterministic',
  };
}
