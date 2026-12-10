import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  ArrowUpDown,
  BadgeCheck,
  BarChart3,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock,
  Copy,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Minus,
  Package,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Table2,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  allTimeRange,
  buildReport,
  customRange,
  dateInputValue,
  defaultRange,
  lastDaysRange,
  lastMonthRange,
  monthRange,
  rangeDateBounds,
  rangeLabel,
  shiftMonth,
  todayRange,
  yearRange,
  yesterdayRange,
} from "./report-analytics";
import { exportProfessionalCompleteReport } from "./report-exports";
import { api } from "./api";
import { useI18n } from "./i18n";
import { DataToolbarSelect } from "./ui-enhancements";
import { CategoryIcon } from "./category-icons";
import { SearchBar } from "./search-bar";
import { useDebouncedValue } from "./use-search";
import { useSectionScroll } from "./section-nav";
import { CATEGORY_GROUPS, categoryGroup, categoryLabel as sharedCategoryLabel, groupLabel } from "../shared/categories.js";

const WARRANTY_COLORS = ["#22c55e", "#f97316", "#ef4444", "#64748b"];
const WARRANTY_PILL = {
  active: "success",
  expired: "danger",
  voided: "warning",
  no_warranty: "neutral",
  pending_activation: "warning",
};

/**
 * Deep-link slugs used by dashboard and other shortcuts to open an exact
 * report section. `tab` selects which analytics group renders, `anchor` is the
 * DOM id the page scrolls to, and `warrantyFilter` (optional) pre-selects the
 * coverage-table status so the relevant rows are visible on arrival.
 */
const REPORT_SECTIONS = {
  "report-performance": { tab: "performance", anchor: "report-performance" },
  "report-customers": { tab: "customers", anchor: "report-customers" },
  "report-warranties": { tab: "warranties", anchor: "report-warranties" },
  "report-warranty-coverage": { tab: "warranties", anchor: "report-warranty-coverage" },
  "report-expiring-warranties": { tab: "warranties", anchor: "report-warranty-coverage", warrantyFilter: "expiring_soon" },
  "report-expired-warranties": { tab: "warranties", anchor: "report-warranty-coverage", warrantyFilter: "expired" },
  "report-products-stickers": { tab: "productsStickers", anchor: "report-products-stickers" },
  "report-financials": { tab: "financials", anchor: "report-financials" },
};

export { rangeDateBounds };

export function InfoTip({ text }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <span
      className="warq-tip-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="warq-tip-btn"
        aria-label={text}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onBlur={() => setOpen(false)}
      >
        <HelpCircle size={12} />
      </button>
      {open ? <span className="warq-tip-popover" role="tooltip">{text}</span> : null}
    </span>
  );
}

/**
 * Click-to-copy QR code chip. Reuses the existing `.sale-qr-id-copy-btn`
 * interaction pattern from the sales/folder views (clipboard write + short
 * "Copied" confirmation) so report QR IDs behave exactly like the rest of
 * the app instead of introducing a second copy mechanism.
 */
export function CopyableQrCode({ code, className = "", title }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);
  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  }, []);
  if (!code) return null;

  const handleCopy = async (event) => {
    event?.stopPropagation();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const helper = document.createElement("textarea");
        helper.value = code;
        helper.setAttribute("readonly", "");
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.appendChild(helper);
        helper.select();
        document.execCommand("copy");
        document.body.removeChild(helper);
      }
    } catch {
      const helper = document.createElement("textarea");
      helper.value = code;
      helper.setAttribute("readonly", "");
      helper.style.position = "fixed";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      document.body.removeChild(helper);
    }
    setCopied(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      className={`sale-qr-id-copy-btn qr-copy-btn ${copied ? "is-copied" : ""} ${className}`.trim()}
      onClick={handleCopy}
      title={title || t("sales.copyQrTitle")}
      aria-label={copied ? t("common.copied") : `${t("common.copy")} ${code}`}
    >
      <span className="qr-copy-code">{code}</span>
      {copied ? (
        <span className="qr-copy-feedback">
          <Check size={11} aria-hidden="true" /> {t("common.copied")}
        </span>
      ) : (
        <Copy size={11} aria-hidden="true" />
      )}
    </button>
  );
}

function compactDateKey(key, locale, options) {
  const [year, month, day] = String(key).split("-").map(Number);
  if (!year || !month || !day) return String(key);
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

function monthShortLabel(year, month, locale) {
  return compactDateKey(
    `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`,
    locale,
    { month: "short" },
  );
}

export function comparisonRangeLabel(range, locale) {
  const fromKey = range?.fromDate;
  if (!fromKey) return "";
  const toKey = range?.toDate || fromKey;
  const [fy, fm, fd] = String(fromKey).split("-").map(Number);
  const [ty, tm, td] = String(toKey).split("-").map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return "";
  if (fromKey === toKey) {
    return compactDateKey(fromKey, locale, { day: "numeric", month: "short" });
  }
  if (fy === ty && fm === tm) {
    return `${monthShortLabel(fy, fm, locale)} ${fd} – ${td}`;
  }
  if (fy === ty) {
    return `${monthShortLabel(fy, fm, locale)} ${fd} – ${monthShortLabel(ty, tm, locale)} ${td}`;
  }
  return `${monthShortLabel(fy, fm, locale)} ${fd}, ${fy} – ${monthShortLabel(ty, tm, locale)} ${td}, ${ty}`;
}

export function DeltaBadge({
  comparison,
  isAllTime = false,
  invertTone = false,
  compareRange = null,
  periodLabel = "",
  currentValue = null,
  valueKind = "number",
}) {
  const { t, formatMoney, formatNumber, locale } = useI18n();
  if (isAllTime) {
    return <span className="delta-badge none">{t("dashboard.allTimeBaseline")}</span>;
  }

  const rangeText = comparisonRangeLabel(compareRange, locale) || t("dashboard.priorPeriodLabel");
  const formatValue = (value) =>
    valueKind === "money" ? formatMoney(Number(value || 0)) : formatNumber(Number(value || 0));

  if (!comparison) {
    return (
      <span className="delta-badge none" title={t("dashboard.noComparisonTip")}>
        {t("dashboard.noComparison")}
      </span>
    );
  }

  const hasBaseline = comparison.hasBaseline !== false && comparison.previous != null;
  if (!hasBaseline) {
    return (
      <span className="delta-badge none" title={t("dashboard.noBaselineTip", { range: rangeText })}>
        {t("dashboard.noBaselineShort")}
      </span>
    );
  }

  const current = currentValue == null ? comparison.current : currentValue;
  const previous = Number(comparison.previous || 0);
  const diff = Number(comparison.delta != null ? comparison.delta : (Number(current || 0) - previous));
  const signedDiff = `${diff > 0 ? "+" : diff < 0 ? "-" : ""}${formatValue(Math.abs(diff))}`;
  const detail = t("dashboard.compareTip", {
    period: periodLabel || t("dashboard.thisPeriodLabel"),
    current: formatValue(current),
    range: rangeText,
    previous: formatValue(previous),
    diff: signedDiff,
  });

  if (!comparison.comparable || comparison.pct == null) {
    const isNew = comparison.state === "new" || (!comparison.state && Number(current || 0) > previous);
    const label = isNew ? t("dashboard.newValue") : t("dashboard.valueNoChange");
    const tone = isNew ? "up" : "flat";
    const Icon = isNew ? TrendingUp : Minus;
    return (
      <span className={`delta-badge ${tone}`} title={detail}>
        <Icon size={12} />
        <span>{label}</span>
      </span>
    );
  }

  const pct = Number(comparison.pct);
  const absPct = formatNumber(Math.abs(pct), { maximumFractionDigits: 1 });
  const signed = `${pct > 0 ? "+" : pct < 0 ? "-" : ""}${absPct}%`;
  let tone = pct > 0 ? "up" : pct < 0 ? "down" : "flat";
  if (invertTone && tone !== "flat") tone = tone === "up" ? "down" : "up";
  const Icon = pct > 0 ? TrendingUp : pct < 0 ? TrendingDown : Minus;
  return (
    <span className={`delta-badge ${tone}`} title={detail}>
      <Icon size={12} />
      <span>{t("dashboard.vsPrevRange", { pct: signed, range: rangeText })}</span>
    </span>
  );
}

const HOUR_KEY_RE = /^(\d{4}-\d{2}-\d{2}) (\d{2})$/;

function hourKeyLabel(key, locale, lang) {
  const match = String(key).match(HOUR_KEY_RE);
  if (!match) return null;
  const hour = Number(match[2]);
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : locale, {
    hour: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2000, 0, 1, hour)));
}

export function RevenueTrendChart({ series = [], granularity = "day", height = 240 }) {
  const { t, formatMoney, formatMonthKey, formatNumber, locale, lang } = useI18n();
  const data = useMemo(
    () =>
      (series || []).map((point) => {
        let shortLabel = point.key;
        const hourLabel = granularity === "hour" ? hourKeyLabel(point.key, locale, lang) : null;
        if (hourLabel) {
          shortLabel = hourLabel;
        } else if (granularity === "month" && /^\d{4}-\d{2}$/.test(point.key)) {
          const [y, m] = point.key.split("-").map(Number);
          shortLabel = new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-US", {
            month: "short",
          }).format(new Date(y, m - 1, 1));
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(point.key)) {
          const [y, m, d] = point.key.split("-").map(Number);
          shortLabel = new Intl.DateTimeFormat(locale, {
            day: "numeric",
            month: "short",
          }).format(new Date(y, m - 1, d));
        }
        return {
          ...point,
          shortLabel,
          fullLabel: hourLabel
            ? `${point.key}:00`
            : granularity === "month" && /^\d{4}-\d{2}$/.test(point.key)
              ? formatMonthKey(point.key)
              : point.key,
        };
      }),
    [series, granularity, lang, locale, formatMonthKey],
  );

  const hasActivity = data.some((d) => d.revenue > 0 || d.profit !== 0 || d.units > 0);
  if (!hasActivity) {
    return (
      <div className="analytics-empty-state">
        <p>{t("dashboard.trendEmpty")}</p>
      </div>
    );
  }

  return (
    <div className="analytics-chart-container" style={{ width: "100%", height, minWidth: 0 }}>
      <ResponsiveContainer width="99%" height="100%" debounce={80} minWidth={0} minHeight={0}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 2 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="shortLabel"
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
            minTickGap={16}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
            width={58}
            tickFormatter={(v) =>
              new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(v)
            }
          />
          <Tooltip
            contentStyle={{
              background: "rgba(15,23,42,0.96)",
              border: 0,
              borderRadius: 10,
              color: "#f8fafc",
              fontSize: 12,
            }}
            labelStyle={{ color: "#cbd5e1", fontWeight: 700, marginBottom: 4 }}
            labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel || ""}
            formatter={(val, name) => {
              if (name === "units") return [formatNumber(val), t("common.units")];
              if (name === "profit") return [formatMoney(val), t("common.profit")];
              return [formatMoney(val), t("common.revenue")];
            }}
          />
          <Bar dataKey="revenue" name="revenue" fill="#159f70" radius={[5, 5, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          <Line
            type="monotone"
            dataKey="profit"
            name="profit"
            stroke="#6366f1"
            strokeWidth={2.2}
            dot={data.length <= 16 ? { r: 3, fill: "#6366f1" } : false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SalesVolumeChart({ series = [], granularity = "day", height = 220 }) {
  const { t, formatNumber, locale, lang } = useI18n();
  const data = useMemo(
    () =>
      (series || []).map((point) => {
        let shortLabel = point.key;
        const hourLabel = granularity === "hour" ? hourKeyLabel(point.key, locale, lang) : null;
        if (hourLabel) {
          shortLabel = hourLabel;
        } else if (granularity === "month" && /^\d{4}-\d{2}$/.test(point.key)) {
          const [y, m] = point.key.split("-").map(Number);
          shortLabel = new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-US", {
            month: "short",
          }).format(new Date(y, m - 1, 1));
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(point.key)) {
          const [y, m, d] = point.key.split("-").map(Number);
          shortLabel = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(
            new Date(y, m - 1, d),
          );
        }
        return { ...point, shortLabel };
      }),
    [series, granularity, lang, locale],
  );
  const hasActivity = data.some((d) => d.units > 0 || d.returns > 0);
  if (!hasActivity) {
    return (
      <div className="analytics-empty-state">
        <p>{t("dashboard.trendEmpty")}</p>
      </div>
    );
  }
  return (
    <div className="analytics-chart-container" style={{ width: "100%", height, minWidth: 0 }}>
      <ResponsiveContainer width="99%" height="100%" debounce={80} minWidth={0} minHeight={0}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 2 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} minTickGap={16} />
          <YAxis tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} width={38} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              background: "rgba(15,23,42,0.96)",
              border: 0,
              borderRadius: 10,
              color: "#f8fafc",
              fontSize: 12,
            }}
            formatter={(val, name) => [
              formatNumber(val),
              name === "returns" ? t("common.returns") : t("common.units"),
            ]}
          />
          <Bar dataKey="units" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          <Bar dataKey="returns" fill="#f97316" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PeriodToolbar({
  range,
  onChange,
  onOpenReport,
  printAction,
  onExportExcel,
  onExportDocx,
  onExportCsv,
  exportBusy = "",
  variant = "toolbar",
}) {
  const { t, formatPeriodLabel, formatNumber, lang } = useI18n();
  const current = range || defaultRange();
  const now = new Date();
  const years = [];
  for (let year = now.getFullYear(); year >= now.getFullYear() - 8; year -= 1) years.push(year);
  const customStart = dateInputValue(current.start);
  const customEnd = dateInputValue(current.end);
  const hasExportGroups =
    variant === "report" && Boolean(onExportExcel || onExportDocx || onExportCsv || printAction);

  const presets = [
    ["today", t("periods.today")],
    ["yesterday", t("periods.yesterday")],
    ["last7", t("periods.last7")],
    ["last30", t("periods.last30")],
    ["month", t("periods.thisMonth")],
    ["lastMonth", t("periods.lastMonth")],
    ["year", t("periods.thisYear")],
    ["all", t("periods.allTime")],
    ["custom", t("periods.customRange")],
  ];

  const handlePreset = (type) => {
    if (type === "today") onChange(todayRange());
    else if (type === "yesterday") onChange(yesterdayRange());
    else if (type === "last7") onChange(lastDaysRange(7));
    else if (type === "last30") onChange(lastDaysRange(30));
    else if (type === "month") onChange(monthRange(now.getFullYear(), now.getMonth()));
    else if (type === "lastMonth") onChange(lastMonthRange());
    else if (type === "year") onChange(yearRange(now.getFullYear()));
    else if (type === "all") onChange(allTimeRange());
    else {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      onChange(customRange(start, now));
    }
  };

  return (
    <article className="panel period-toolbar no-print">
      <div className="period-toolbar-top">
        <div className="period-toolbar-title">
          <span className="period-calendar-icon">
            <Calendar size={18} />
          </span>
          <div>
            <p>{t("periods.eyebrow")}</p>
            <h2>{formatPeriodLabel(current)}</h2>
          </div>
        </div>
        <div className="period-toolbar-actions">
          {variant !== "report" && printAction ? (
            <button type="button" className="primary-button period-print-btn" onClick={printAction}>
              <Printer size={15} /> {t("report.printPdf")}
            </button>
          ) : onOpenReport && variant !== "report" ? (
            <button type="button" className="primary-button period-print-btn" onClick={() => onOpenReport()}>
              <FileText size={15} /> {t("dashboard.fullReports")}
            </button>
          ) : null}
        </div>
      </div>

      {hasExportGroups ? (
        <div className="report-export-groups">
          <div className="report-export-group">
            <span className="report-export-group-label">{t("report.downloadReport")}</span>
            <div className="report-export-group-actions">
              {printAction ? (
                <button type="button" className="secondary-button period-export-btn" onClick={printAction}>
                  <Printer size={15} /> {t("report.printPdf")}
                </button>
              ) : null}
              {onExportExcel ? (
                <button
                  type="button"
                  className="secondary-button period-export-btn"
                  disabled={Boolean(exportBusy)}
                  onClick={onExportExcel}
                >
                  {exportBusy === "excel" ? <Loader2 size={15} className="spin" /> : <FileSpreadsheet size={15} />}
                  {exportBusy === "excel" ? t("report.exporting") : t("report.excel")}
                </button>
              ) : null}
              {onExportDocx ? (
                <button
                  type="button"
                  className="secondary-button period-export-btn"
                  disabled={Boolean(exportBusy)}
                  onClick={onExportDocx}
                >
                  {exportBusy === "docx" ? <Loader2 size={15} className="spin" /> : <FileText size={15} />}
                  {exportBusy === "docx" ? t("report.exporting") : t("report.docx")}
                </button>
              ) : null}
              {onExportCsv ? (
                <button
                  type="button"
                  className="secondary-button period-export-btn"
                  disabled={Boolean(exportBusy)}
                  onClick={onExportCsv}
                >
                  {exportBusy === "csv" ? <Loader2 size={15} className="spin" /> : <FileSpreadsheet size={15} />}
                  {exportBusy === "csv" ? t("report.exporting") : t("report.csv")}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <div className="period-preset-row" role="tablist" aria-label={t("periods.eyebrow")}>
        {presets.map(([type, label]) => (
          <button
            key={type}
            type="button"
            role="tab"
            aria-selected={current.type === type}
            className={`period-chip ${current.type === type ? "active" : ""}`}
            onClick={() => handlePreset(type)}
          >
            {label}
          </button>
        ))}
      </div>

      {(current.type === "month" || current.type === "lastMonth") && (
        <div className="period-controls">
          <button
            type="button"
            className="period-nav-btn"
            onClick={() => onChange(shiftMonth(current, -1))}
            aria-label={t("periods.prevMonth")}
            title={t("periods.prevMonth")}
          >
            <ChevronLeft size={18} />
          </button>
          <label>
            {t("periods.month")}
            <select
              value={current.month}
              onChange={(event) => onChange(monthRange(current.year, Number(event.target.value)))}
            >
              {Array.from({ length: 12 }, (_, index) => (
                <option key={index} value={index}>
                  {new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-US", { month: "long" }).format(
                    new Date(2000, index, 1),
                  )}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("periods.year")}
            <select
              value={current.year}
              onChange={(event) => onChange(monthRange(Number(event.target.value), current.month))}
            >
              {years.map((year) => (
                <option key={year} value={year}>
                  {formatNumber(year, { useGrouping: false })}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="period-nav-btn"
            onClick={() => onChange(shiftMonth(current, 1))}
            aria-label={t("periods.nextMonth")}
            title={t("periods.nextMonth")}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}

      {current.type === "year" && (
        <div className="period-controls">
          <label>
            {t("periods.year")}
            <select value={current.year} onChange={(event) => onChange(yearRange(Number(event.target.value)))}>
              {years.map((year) => (
                <option key={year} value={year}>
                  {formatNumber(year, { useGrouping: false })}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {current.type === "custom" && (
        <div className="period-controls">
          <label>
            {t("periods.startDate")}
            <input
              type="date"
              value={customStart}
              onChange={(event) => {
                const s = event.target.value;
                onChange(customRange(s, customEnd || s));
              }}
            />
          </label>
          <label>
            {t("periods.endDate")}
            <input
              type="date"
              value={customEnd}
              onChange={(event) => {
                const e = event.target.value;
                onChange(customRange(customStart || e, e));
              }}
            />
          </label>
        </div>
      )}
    </article>
  );
}

export function MiniStat({ label, value, note, tip, Icon, tone = "green" }) {
  return (
    <article className={`analytics-stat ${tone}`}>
      <div className="analytics-stat-header">
        <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
          {label}
          {tip ? <InfoTip text={tip} /> : null}
        </span>
        {Icon ? (
          <span className="analytics-stat-icon">
            <Icon size={16} />
          </span>
        ) : null}
      </div>
      <strong>{value}</strong>
      {note ? <small>{note}</small> : null}
    </article>
  );
}

export function ProductThumb({ src, alt = "", Icon = ShoppingBag, className = "" }) {
  const [failed, setFailed] = useState(false);
  const classes = ["product-thumb", className].filter(Boolean).join(" ");
  if (!src || failed) {
    return (
      <span className={`${classes} placeholder`} aria-hidden="true">
        <Icon size={16} />
      </span>
    );
  }
    return (
      <span className={classes}>
        <img src={src} alt={alt} loading="eager" decoding="async" onError={() => setFailed(true)} />
      </span>
    );
}

export function ProductSpotlight({
  label,
  product,
  emptyText = "No data yet",
  Icon,
  tone = "green",
  metric,
  submetric,
  actionLabel,
  onAction,
}) {
  const name = product?.productName || emptyText;
  return (
    <article className={`analytics-stat product-spotlight ${tone}`}>
      <div className="analytics-stat-header">
        <span>{label}</span>
        {Icon ? (
          <span className="analytics-stat-icon">
            <Icon size={16} />
          </span>
        ) : null}
      </div>
      {product ? (
        <div className="spotlight-body">
          <ProductThumb src={product.productImageUrl} Icon={Icon || ShoppingBag} className="spotlight-media" />
          <div className="spotlight-copy">
            <strong className="spotlight-name" title={name}>
              {name}
            </strong>
            {metric ? <small className="spotlight-metric">{metric}</small> : null}
            {submetric ? <small className="spotlight-submetric">{submetric}</small> : null}
          </div>
        </div>
      ) : (
        <strong className="spotlight-empty">{emptyText}</strong>
      )}
      {onAction ? (
        <button type="button" className="spotlight-action" onClick={onAction}>
          {actionLabel} <ChevronRight size={13} />
        </button>
      ) : null}
    </article>
  );
}

const PERFORMANCE_TOP_OPTIONS = [5, 10, 20, 50, "all"];
const PERFORMANCE_ALL_CAP = 2000;
const PERFORMANCE_TABLE_PAGE_SIZES = [10, 20, 50];
const PERFORMANCE_POSITIVE = "#059669";
const PERFORMANCE_NEGATIVE = "#dc2626";
const PERFORMANCE_OTHERS = "#94a3b8";

let performanceEchartsPromise = null;
function loadPerformanceEcharts() {
  if (!performanceEchartsPromise) {
    performanceEchartsPromise = Promise.all([
      import("echarts/core"),
      import("echarts/charts"),
      import("echarts/components"),
      import("echarts/renderers"),
    ]).then(([core, charts, components, renderers]) => {
      core.use([
        charts.BarChart,
        components.GridComponent,
        components.TooltipComponent,
        components.DataZoomComponent,
        renderers.CanvasRenderer,
      ]);
      return core;
    });
  }
  return performanceEchartsPromise;
}

function escapeChartText(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function compactNumber(value) {
  const number = Number(value || 0);
  const abs = Math.abs(number);
  const sign = number < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return `${sign}${Math.round(abs)}`;
}

function formatAxisTick(value) {
  const number = Number(value || 0);
  if (!number) return "0";
  const magnitude = Math.floor(Math.log10(Math.abs(number)));
  const step = Math.pow(10, magnitude - 1);
  const rounded = Math.round(number / step) * step;
  return compactNumber(Number.isFinite(rounded) ? rounded : number);
}

function PerformanceSkeleton({ isMobile }) {
  const count = isMobile ? 6 : 8;
  return (
    <div className="performance-skeleton" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div className="performance-skeleton-row" key={index}>
          <span className="performance-skeleton-label" />
          <span className="performance-skeleton-bar" style={{ width: `${88 - index * 9}%` }} />
        </div>
      ))}
    </div>
  );
}

function PerformanceMiniBar({ value, maxAbs }) {
  const number = Number(value || 0);
  const width = maxAbs > 0 ? Math.min(100, (Math.abs(number) / maxAbs) * 100) : 0;
  const tone = number < 0 ? "is-negative" : "is-positive";
  return (
    <span className="performance-mini" aria-hidden="true">
      <span className={`performance-mini-fill ${tone}`} style={{ width: `${width}%` }} />
    </span>
  );
}

function PerformanceTable({ range, metric, metricLabel, query, hasRevenue, isMobile }) {
  const { t, formatMoney, formatNumber } = useI18n();
  const [sort, setSort] = useState(metric);
  const [dir, setDir] = useState("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [retryToken, setRetryToken] = useState(0);
  const [status, setStatus] = useState("loading");
  const [items, setItems] = useState([]);
  const [totals, setTotals] = useState(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const requestSeq = useRef(0);
  const { fromDate, toDate } = useMemo(() => rangeDateBounds(range), [range]);

  useEffect(() => {
    setSort(metric);
  }, [metric]);

  useEffect(() => {
    setPage(1);
  }, [metric, query, fromDate, toDate, pageSize]);

  useEffect(() => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setStatus("loading");
    let cancelled = false;
    api
      .productPerformance({
        fromDate,
        toDate,
        search: query.trim() || undefined,
        sort,
        dir,
        page,
        pageSize,
      })
      .then((response) => {
        if (cancelled || requestSeq.current !== seq) return;
        setItems(Array.isArray(response?.items) ? response.items : []);
        setTotals(response?.totals || null);
        setTotal(Number(response?.total || 0));
        setTotalPages(Number(response?.totalPages || 1));
        setStatus("ready");
      })
      .catch(() => {
        if (cancelled || requestSeq.current !== seq) return;
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [fromDate, toDate, query, sort, dir, page, pageSize, retryToken]);

  const numericFields = useMemo(
    () => (hasRevenue ? ["units", "profit", "returns", "revenue"] : ["units", "profit", "returns"]),
    [hasRevenue],
  );

  const maxima = useMemo(() => {
    const result = {};
    numericFields.forEach((field) => {
      result[field] = Math.max(1, ...items.map((item) => Math.abs(Number(item[field] || 0))));
    });
    return result;
  }, [items, numericFields]);

  const handleSort = (column) => {
    if (sort === column) {
      setDir((current) => (current === "desc" ? "asc" : "desc"));
    } else {
      setSort(column);
      setDir(column === "name" ? "asc" : "desc");
    }
    setPage(1);
  };

  const sortHeader = (column, label, align = "right") => {
    const active = sort === column;
    return (
      <th
        className={`performance-th ${align === "right" ? "is-right" : ""} ${active ? "is-sorted" : ""}`}
        aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      >
        <button type="button" className="performance-sort" onClick={() => handleSort(column)}>
          {label}
          <ArrowUpDown size={13} className={active ? "is-active" : ""} />
        </button>
      </th>
    );
  };

  const shareOf = (item) => {
    const totalValue = totals ? Number(totals[metric] || 0) : 0;
    if (!totalValue) return null;
    return (Number(item[metric] || 0) / totalValue) * 100;
  };

  if (status === "error" && !items.length) {
    return (
      <div className="analytics-empty-state error">
        <AlertCircle size={20} />
        <p>{t("errors.generic")}</p>
        <button type="button" className="secondary-button" onClick={() => setRetryToken((v) => v + 1)}>
          <RotateCcw size={15} /> {t("common.retry")}
        </button>
      </div>
    );
  }

  if (status === "loading" && !items.length) {
    return <PerformanceSkeleton isMobile={isMobile} />;
  }

  if (!items.length) {
    return (
      <div className="analytics-empty-state">
        <p>{t("dashboard.trendEmpty")}</p>
      </div>
    );
  }

  return (
    <div className="performance-table-region">
      <div className="performance-table-wrap">
        <table className="performance-table">
          <thead>
            <tr>
              <th className="performance-th is-rank" aria-label="Rank">#</th>
              {sortHeader("name", t("report.colProduct"), "left")}
              {sortHeader("units", t("common.units"))}
              {sortHeader("profit", t("common.profit"))}
              {sortHeader("returns", t("common.returns"))}
              {hasRevenue ? sortHeader("revenue", t("common.revenue")) : null}
              <th className="performance-th is-right">{metricLabel} %</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const share = shareOf(item);
              return (
                <tr key={item.productKey || item.rank}>
                  <td className="performance-td is-rank" data-label="#">{formatNumber(item.rank)}</td>
                  <td className="performance-td is-product" data-label={t("report.colProduct")}>
                    <span className="performance-product-name">{item.productName}</span>
                    {item.brandName ? <span className="performance-product-brand">{item.brandName}</span> : null}
                  </td>
                  <td className="performance-td is-right" data-label={t("common.units")}>
                    <span className="performance-td-value">{formatNumber(item.units)}</span>
                    <PerformanceMiniBar value={item.units} maxAbs={maxima.units} />
                  </td>
                  <td className="performance-td is-right" data-label={t("common.profit")}>
                    <span className="performance-td-value">{formatMoney(item.profit)}</span>
                    <PerformanceMiniBar value={item.profit} maxAbs={maxima.profit} />
                  </td>
                  <td className="performance-td is-right" data-label={t("common.returns")}>
                    <span className="performance-td-value">{formatNumber(item.returns)}</span>
                    <PerformanceMiniBar value={item.returns} maxAbs={maxima.returns} />
                  </td>
                  {hasRevenue ? (
                    <td className="performance-td is-right" data-label={t("common.revenue")}>
                      <span className="performance-td-value">{formatMoney(item.revenue)}</span>
                      <PerformanceMiniBar value={item.revenue} maxAbs={maxima.revenue} />
                    </td>
                  ) : null}
                  <td className="performance-td is-right" data-label={`${metricLabel} %`}>
                    {share == null ? "—" : `${formatNumber(share, { maximumFractionDigits: 1 })}%`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="performance-table-footer">
        <span className="performance-table-summary">
          {t("common.pageOf", { page: formatNumber(page), totalPages: formatNumber(totalPages) })} ·{" "}
          {formatNumber(total)}
        </span>
        <div className="performance-pager">
          <label className="performance-page-size">
            <span>{t("common.rows")}</span>
            <select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
              {PERFORMANCE_TABLE_PAGE_SIZES.map((value) => (
                <option key={value} value={value}>{formatNumber(value)}</option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => setPage((v) => Math.max(1, v - 1))} disabled={page <= 1} aria-label={t("common.prev")}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" onClick={() => setPage((v) => Math.min(totalPages, v + 1))} disabled={page >= totalPages} aria-label={t("common.next")}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function PerformanceChart({ rows = [], range, rangeLabel: periodLabel }) {
  const { t, lang, formatMoney, formatNumber } = useI18n();
  const [metric, setMetric] = useState("units");
  const [topN, setTopN] = useState(10);
  const [view, setView] = useState("chart");
  const [scale, setScale] = useState("linear");
  const [query, setQuery] = useState("");
  const [retryToken, setRetryToken] = useState(0);
  const debouncedQuery = useDebouncedValue(query, 300);

  const metricsList = useMemo(
    () => [
      { id: "units", label: t("common.units"), kind: "count" },
      { id: "profit", label: t("common.profit"), kind: "money" },
      { id: "revenue", label: t("common.revenue"), kind: "money" },
      { id: "returns", label: t("common.returns"), kind: "count" },
    ],
    [t],
  );

  const hasRevenue = useMemo(
    () => (Array.isArray(rows) && rows.length > 0 ? rows.some((row) => Number(row.revenue || 0) > 0) : true),
    [rows],
  );
  const availableMetrics = useMemo(
    () => metricsList.filter((item) => item.id !== "revenue" || hasRevenue),
    [metricsList, hasRevenue],
  );

  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.innerWidth <= 640,
  );
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(max-width: 640px)");
    const handler = (event) => setIsMobile(event.matches);
    setIsMobile(mql.matches);
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, []);

  const { fromDate, toDate } = useMemo(() => rangeDateBounds(range), [range]);

  useEffect(() => {
    if (availableMetrics.some((item) => item.id === metric)) return;
    setMetric(availableMetrics[0]?.id || "units");
  }, [availableMetrics, metric]);

  const [status, setStatus] = useState("loading");
  const [items, setItems] = useState([]);
  const [totals, setTotals] = useState(null);
  const [total, setTotal] = useState(0);
  const requestSeq = useRef(0);

  useEffect(() => {
    if (view !== "chart") return undefined;
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setStatus("loading");
    const pageSize = topN === "all" ? PERFORMANCE_ALL_CAP : topN;
    let cancelled = false;
    api
      .productPerformance({
        fromDate,
        toDate,
        search: debouncedQuery.trim() || undefined,
        sort: metric,
        dir: "desc",
        page: 1,
        pageSize,
      })
      .then((response) => {
        if (cancelled || requestSeq.current !== seq) return;
        setItems(Array.isArray(response?.items) ? response.items : []);
        setTotals(response?.totals || null);
        setTotal(Number(response?.total || 0));
        setStatus("ready");
      })
      .catch(() => {
        if (cancelled || requestSeq.current !== seq) return;
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [view, metric, topN, debouncedQuery, fromDate, toDate, retryToken]);

  const metricDef = useMemo(
    () => metricsList.find((item) => item.id === metric) || metricsList[0],
    [metricsList, metric],
  );

  const grandTotalValue = useMemo(() => {
    if (totals) return Number(totals[metric] || 0);
    return items.reduce((sum, item) => sum + Number(item[metric] || 0), 0);
  }, [totals, items, metric]);

  const othersCount = Math.max(0, Number(total || 0) - items.length);
  const shownValue = items.reduce((sum, item) => sum + Number(item[metric] || 0), 0);
  const othersValue = grandTotalValue - shownValue;
  const showOthers = othersCount > 0 && Math.abs(othersValue) > 0.0001;

  const chartModel = useMemo(() => {
    const kind = metricDef.kind;
    const formatChartVal = (val) => (kind === "money" ? formatMoney(val, { compact: true }) : formatNumber(val));
    const seriesRows = items.map((item) => ({
      name: item.productName || "Product",
      brand: item.brandName || "",
      units: Number(item.units || 0),
      profit: Number(item.profit || 0),
      revenue: Number(item.revenue || 0),
      returns: Number(item.returns || 0),
      value: Number(item[metric] || 0),
      isOthers: false,
    }));
    if (showOthers) {
      seriesRows.push({
        name: lang === "bn" ? `অন্যান্য (${formatNumber(othersCount)}টি)` : `Others (${othersCount})`,
        brand: "",
        units: 0,
        profit: 0,
        revenue: 0,
        returns: 0,
        value: othersValue,
        isOthers: true,
      });
    }
    const forward = (value) => (scale === "log" ? Math.sign(value) * Math.log10(1 + Math.abs(value)) : value);
    const inverse = (value) => (scale === "log" ? Math.sign(value) * (Math.pow(10, Math.abs(value)) - 1) : value);
    const data = seriesRows.map((row) => {
      const positive = row.value >= 0;
      return {
        value: forward(row.value),
        raw: row,
        itemStyle: {
          color: row.isOthers ? PERFORMANCE_OTHERS : positive ? PERFORMANCE_POSITIVE : PERFORMANCE_NEGATIVE,
          borderRadius: positive ? [0, 6, 6, 0] : [6, 0, 0, 6],
        },
        label: {
          show: true,
          position: positive ? "right" : "left",
          formatter: () => formatChartVal(row.value),
          color: "#334155",
          fontSize: isMobile ? 11 : 12,
          fontWeight: 600,
        },
      };
    });
    const showZoom = seriesRows.length > (isMobile ? 12 : 16);
    const rowHeight = isMobile ? 32 : 26;
    const chartHeight = showZoom
      ? isMobile ? 360 : 440
      : Math.max(isMobile ? 220 : 260, seriesRows.length * rowHeight + 56);
    const visibleRows = isMobile ? 8 : 14;
    const option = {
      animation: false,
      grid: {
        left: 4,
        right: showZoom ? (isMobile ? 28 : 44) : isMobile ? 42 : 68,
        top: 10,
        bottom: 6,
        containLabel: true,
      },
      tooltip: {
        trigger: "item",
        confine: true,
        backgroundColor: "rgba(15,23,42,0.96)",
        borderWidth: 0,
        padding: [10, 12],
        textStyle: { color: "#f8fafc", fontSize: 12 },
        formatter: (params) => {
          const raw = params?.data?.raw;
          if (!raw) return "";
          const share = grandTotalValue ? (raw.value / grandTotalValue) * 100 : 0;
          const rowsHtml = [
            [t("common.units"), formatNumber(raw.units)],
            [t("common.profit"), formatMoney(raw.profit)],
            [t("common.returns"), formatNumber(raw.returns)],
            ...(hasRevenue ? [[t("common.revenue"), formatMoney(raw.revenue)]] : []),
            [`${metricDef.label} %`, `${share.toFixed(1)}%`],
          ]
            .map(
              ([label, value]) =>
                `<div style="display:flex;justify-content:space-between;gap:16px;line-height:1.6;"><span style="opacity:.7;">${escapeChartText(label)}</span><span style="font-weight:600;">${escapeChartText(value)}</span></div>`,
            )
            .join("");
          return `<div style="font-weight:700;margin-bottom:2px;white-space:normal;max-width:240px;">${escapeChartText(raw.name)}</div>${rowsHtml}`;
        },
      },
      xAxis: {
        type: "value",
        min: ({ min, max }) => (min < 0 ? min - Math.max((max - min) * 0.14, 1) : 0),
        max: ({ min, max }) => max + Math.max((max - min) * 0.08, 1),
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
        axisLabel: {
          color: "#94a3b8",
          fontSize: isMobile ? 11 : 12,
          hideOverlap: true,
          formatter: (tick) => formatAxisTick(inverse(Number(tick))),
        },
      },
      yAxis: {
        type: "category",
        data: seriesRows.map((row) => row.name),
        inverse: true,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: "#334155",
          fontSize: isMobile ? 10.5 : 12,
          width: isMobile ? 84 : 170,
          overflow: "truncate",
          ellipsis: "…",
        },
      },
      series: [
        {
          type: "bar",
          data,
          barMaxWidth: isMobile ? 20 : 26,
          emphasis: { focus: "self" },
        },
      ],
    };
    if (showZoom) {
      option.dataZoom = [
        {
          type: "inside",
          yAxisIndex: 0,
          orient: "vertical",
          zoomLock: true,
          startValue: 0,
          endValue: Math.min(seriesRows.length - 1, visibleRows - 1),
          moveOnMouseWheel: true,
        },
        {
          type: "slider",
          yAxisIndex: 0,
          orient: "vertical",
          right: 2,
          width: 12,
          showDetail: false,
          brushSelect: false,
          zoomLock: true,
          startValue: 0,
          endValue: Math.min(seriesRows.length - 1, visibleRows - 1),
        },
      ];
    }
    return { option, chartHeight };
  }, [items, metric, metricDef, scale, isMobile, showOthers, othersCount, othersValue, grandTotalValue, hasRevenue, lang, t, formatMoney, formatNumber]);

  const chartElRef = useRef(null);
  const echartsRef = useRef(null);
  const chartInstanceRef = useRef(null);
  const chartModelRef = useRef(chartModel);
  const [echartsReady, setEchartsReady] = useState(false);

  useEffect(() => {
    chartModelRef.current = chartModel;
  }, [chartModel]);

  useEffect(() => {
    let alive = true;
    loadPerformanceEcharts()
      .then((echarts) => {
        if (!alive) return;
        echartsRef.current = echarts;
        setEchartsReady(true);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (view !== "chart" || !echartsReady) return undefined;
    const el = chartElRef.current;
    const echarts = echartsRef.current;
    if (!el || !echarts) return undefined;
    let chart = null;
    const ensureChart = () => {
      if (!el.clientWidth || !el.clientHeight) return;
      if (!chart) {
        chart = echarts.init(el, null, { renderer: "canvas" });
        chartInstanceRef.current = chart;
      }
      chart.setOption(chartModelRef.current.option, true);
    };
    ensureChart();
    const raf = window.requestAnimationFrame(ensureChart);
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            ensureChart();
            if (chart) chart.resize();
          })
        : null;
    if (observer) observer.observe(el);
    const handleWindowResize = () => {
      if (chart) chart.resize();
    };
    window.addEventListener("resize", handleWindowResize);
    return () => {
      window.cancelAnimationFrame(raf);
      if (observer) observer.disconnect();
      window.removeEventListener("resize", handleWindowResize);
      chartInstanceRef.current = null;
      if (chart) chart.dispose();
    };
  }, [view, echartsReady, items.length]);

  useEffect(() => {
    const chart = chartInstanceRef.current;
    if (chart) {
      chart.setOption(chartModel.option, true);
      chart.resize();
    }
  }, [chartModel]);

  const hasData = items.length > 0;

  return (
    <article className="panel analytics-panel analytics-performance-panel">
      <div className="panel-heading performance-heading">
        <div>
          <p>{t("report.tabs.productsStickers")}</p>
          <h2>{metricDef.label} ({periodLabel})</h2>
        </div>
        <div className="performance-view-toggle" role="group">
          <button type="button" className={view === "chart" ? "is-active" : ""} onClick={() => setView("chart")}>
            <BarChart3 size={15} /> {lang === "bn" ? "চার্ট" : "Chart"}
          </button>
          <button type="button" className={view === "table" ? "is-active" : ""} onClick={() => setView("table")}>
            <Table2 size={15} /> {lang === "bn" ? "টেবিল" : "Table"}
          </button>
        </div>
      </div>

      <div className="performance-toolbar">
        <SearchBar
          className="performance-search"
          fieldClass=""
          value={query}
          onChange={setQuery}
          label={t("dashboard.searchCatalog")}
          placeholder={t("dashboard.searchCatalog")}
        />

        <div className="performance-metric-group" role="group">
          <span className="performance-control-label">{t("dashboard.sortLabel")}</span>
          <div className="performance-metric-scroll">
            {availableMetrics.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === metric ? "is-active" : ""}
                onClick={() => setMetric(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <DataToolbarSelect
          label={lang === "bn" ? "দেখান" : "Show"}
          value={String(topN)}
          onChange={(next) => setTopN(next === "all" ? "all" : Number(next))}
          options={PERFORMANCE_TOP_OPTIONS.map((v) => [
            String(v),
            v === "all" ? t("common.all") : (lang === "bn" ? `শীর্ষ ${formatNumber(v)}` : `Top ${v}`),
          ])}
        />

        <div className="performance-scale" role="group">
          <button type="button" className={scale === "linear" ? "is-active" : ""} onClick={() => setScale("linear")}>Linear</button>
          <button type="button" className={scale === "log" ? "is-active" : ""} onClick={() => setScale("log")}>Log</button>
        </div>
      </div>

      {view === "chart" ? (
        <div className="performance-chart-region">
          {status === "error" && !hasData ? (
            <div className="analytics-empty-state error">
              <AlertCircle size={20} />
              <p>{t("errors.generic")}</p>
              <button type="button" className="secondary-button" onClick={() => setRetryToken((v) => v + 1)}>
                <RotateCcw size={15} /> {t("common.retry")}
              </button>
            </div>
          ) : status === "loading" && !hasData ? (
            <PerformanceSkeleton isMobile={isMobile} />
          ) : !hasData ? (
            <div className="analytics-empty-state">
              <p>{t("dashboard.trendEmpty")}</p>
            </div>
          ) : (
            <div className="performance-chart-wrap" style={{ height: chartModel.chartHeight }}>
              {status === "loading" ? <Loader2 size={18} className="performance-chart-spinner" /> : null}
              <div
                ref={chartElRef}
                className="performance-chart"
                style={{ width: "100%", height: "100%" }}
                role="img"
                aria-label={`${metricDef.label} (${periodLabel})`}
              />
            </div>
          )}
        </div>
      ) : (
        <PerformanceTable
          range={range}
          metric={metric}
          metricLabel={metricDef.label}
          query={debouncedQuery}
          hasRevenue={hasRevenue}
          isMobile={isMobile}
        />
      )}
    </article>
  );
}

export function CategoryPerformanceTable({ rows }) {
  const { t, formatMoney, formatNumber, formatCategory } = useI18n();
  const [openGroups, setOpenGroups] = useState(() => new Set());

  const grouped = useMemo(() => {
    const map = new Map();
    for (const row of rows || []) {
      const groupKey = categoryGroup(row.category);
      const entry = map.get(groupKey) || { key: groupKey, name: groupLabel(groupKey), units: 0, revenue: 0, profit: 0, categories: [] };
      entry.units += Number(row.units || 0);
      entry.revenue += Number(row.revenue || 0);
      entry.profit += Number(row.profit || 0);
      entry.categories.push(row);
      map.set(groupKey, entry);
    }
    const configOrder = new Map(CATEGORY_GROUPS.map((group, index) => [group.key, index]));
    return [...map.values()]
      .map((entry) => ({
        ...entry,
        categories: [...entry.categories].sort((a, b) => Number(b.revenue || 0) - Number(a.revenue || 0) || String(a.category).localeCompare(String(b.category))),
      }))
      .sort((a, b) => b.revenue - a.revenue || b.units - a.units || (configOrder.get(a.key) ?? 99) - (configOrder.get(b.key) ?? 99));
  }, [rows]);

  const toggleGroup = (key) => {
    setOpenGroups((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (!grouped.length) {
    return (
      <div className="analytics-empty-state">
        <p>{t("report.noCategoryData")}</p>
      </div>
    );
  }

  return (
    <div className="analytics-table-wrap">
      <table className="analytics-table category-performance-table">
        <thead>
          <tr>
            <th>{t("report.colCategory")}</th>
            <th className="num">{t("common.units")}</th>
            <th className="num">{t("common.revenue")}</th>
            <th className="num">{t("common.profit")}</th>
          </tr>
        </thead>
        <tbody>
          {grouped.map((group) => {
            const open = openGroups.has(group.key);
            return (
              <React.Fragment key={group.key}>
                <tr className="category-group-row">
                  <td>
                    <button type="button" className="category-row-toggle" onClick={() => toggleGroup(group.key)} aria-expanded={open}>
                      <ChevronRight size={14} className={`category-row-chevron${open ? " is-open" : ""}`} aria-hidden="true" />
                      <strong>{group.name}</strong>
                      <span className="category-row-count">{formatNumber(group.categories.length)}</span>
                    </button>
                  </td>
                  <td className="num">{formatNumber(group.units)}</td>
                  <td className="num">{formatMoney(group.revenue)}</td>
                  <td className="num">{formatMoney(group.profit)}</td>
                </tr>
                {open
                  ? group.categories.map((row) => (
                      <tr key={`${group.key}-${row.category}`} className="category-child-row">
                        <td className="category-child-cell">
                          <span className="category-child-icon" aria-hidden="true"><CategoryIcon category={row.category} size={14} /></span>
                          {formatCategory(row.category) || sharedCategoryLabel(row.category)}
                        </td>
                        <td className="num">{formatNumber(row.units)}</td>
                        <td className="num">{formatMoney(row.revenue)}</td>
                        <td className="num">{formatMoney(row.profit)}</td>
                      </tr>
                    ))
                  : null}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function DataTable({ columns, rows, empty, rowClassName, pageSize }) {
  const { t, formatNumber } = useI18n();
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [rows]);
  const total = rows?.length || 0;
  const pageCount = pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * (pageSize || 0);
  const visible = pageSize ? rows.slice(start, start + pageSize) : rows;
  if (!total) {
    return (
      <div className="analytics-empty-state">
        <p>{empty}</p>
      </div>
    );
  }
  return (
    <>
      <div className="analytics-table-wrap">
        <table className="analytics-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} className={column.align === "right" ? "num" : undefined}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, index) => (
              <tr key={row.key || row.code || row.id || index} className={rowClassName?.(row, index) || undefined}>
                {columns.map((column) => (
                  <td key={column.key} data-label={column.label} className={column.align === "right" ? "num" : undefined}>
                    {column.render ? column.render(row) : row[column.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pageSize && pageCount > 1 ? (
        <nav className="analytics-table-pager">
          <span>
            {t("common.showingRange", {
              from: formatNumber(start + 1),
              to: formatNumber(Math.min(total, start + pageSize)),
              total: formatNumber(total),
            })}
          </span>
          <div>
            <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} aria-label={t("common.prev")}>
              <ChevronLeft size={14} />
            </button>
            <strong>{formatNumber(safePage)} / {formatNumber(pageCount)}</strong>
            <button type="button" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)} aria-label={t("common.next")}>
              <ChevronRight size={14} />
            </button>
          </div>
        </nav>
      ) : null}
    </>
  );
}

/* Kept for backwards compatibility with any direct callers */
export function AnalyticsPanels({ report, compact = false, onViewRankings }) {
  const { t, formatMoney, formatNumber } = useI18n();
  const bestSeller = report?.bestSellers?.[0] || null;
  const topReturned = report?.mostReturned?.[0] || null;
  return (
    <div className="analytics-panels">
      <div className="analytics-stat-grid">
        <MiniStat label={t("dashboard.totalSales")} value={formatNumber(report?.totals?.units || 0)} Icon={ShoppingBag} tone="green" />
        <MiniStat label={t("dashboard.totalRevenue")} value={formatMoney(report?.totals?.revenue || 0)} Icon={TrendingUp} tone="blue" />
        <MiniStat label={t("dashboard.netProfit")} value={formatMoney(report?.totals?.profit || 0)} Icon={CircleDollarSign} tone="purple" />
        <MiniStat label={t("dashboard.activeWarranties")} value={formatNumber(report?.warrantyTotals?.active || 0)} Icon={BadgeCheck} tone="green" />
      </div>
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
          product={topReturned}
          emptyText={t("dashboard.noReturnsYet")}
          Icon={RotateCcw}
          tone="orange"
          metric={topReturned ? t("dashboard.returnedCountText", { count: formatNumber(topReturned.returns) }) : ""}
          submetric={topReturned ? t("dashboard.returnRateText", { rate: formatNumber(topReturned.returnRate) }) : ""}
          actionLabel={t("dashboard.viewMostReturned")}
          onAction={onViewRankings ? () => onViewRankings("returns") : undefined}
        />
      </div>
      {!compact && <PerformanceChart rows={report?.products || []} range={report?.range} rangeLabel={report?.label} />}
    </div>
  );
}

function ServerCustomerTable({ fromDate, toDate }) {
  const { t, formatMoney, formatNumber, formatDate } = useI18n();
  const [segment, setSegment] = useState("all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const [sort, setSort] = useState("purchases");
  const [dir, setDir] = useState("desc");
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ loading: true, error: "", items: [], total: 0, totalPages: 1 });
  const reqSeq = useRef(0);

  useEffect(() => { setPage(1); }, [fromDate, toDate, segment, debouncedSearch, sort, dir]);

  const load = useCallback(() => {
    const seq = ++reqSeq.current;
    setState((s) => ({ ...s, loading: true, error: "" }));
    api
      .analyticsCustomers({
        fromDate,
        toDate,
        segment,
        search: debouncedSearch.trim() || undefined,
        sort,
        dir,
        page,
        pageSize: 10,
      })
      .then((res) => {
        if (seq !== reqSeq.current) return;
        setState({
          loading: false,
          error: "",
          items: res?.items || [],
          total: Number(res?.total || 0),
          totalPages: Number(res?.totalPages || 1),
        });
      })
      .catch((err) => {
        if (seq !== reqSeq.current) return;
        setState((s) => ({ ...s, loading: false, error: err?.message || t("errors.generic") }));
      });
  }, [fromDate, toDate, segment, debouncedSearch, sort, dir, page, t]);

  useEffect(() => { load(); }, [load]);

  const canSegment = Boolean(fromDate && toDate);

  return (
    <article className="panel analytics-panel customer-purchase-panel">
      <div className="panel-heading">
        <div>
          <p>{t("report.customerSectionTitle")}</p>
          <h2>{t("report.customerSectionTitle")} ({formatNumber(state.total)})</h2>
        </div>
      </div>

      <div className="report-toolbar-row">
        <SearchBar
          className="performance-search"
          fieldClass=""
          value={search}
          onChange={setSearch}
          label={t("report.searchCustomers")}
          placeholder={t("report.searchCustomers")}
        />

        {canSegment ? (
          <div className="report-segment-pills">
            {[
              ["all", t("report.customerSegmentAll")],
              ["new", t("report.customerSegmentNew")],
              ["returning", t("report.customerSegmentReturning")],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`report-segment-pill ${segment === id ? "active" : ""}`}
                onClick={() => setSegment(id)}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}

        <DataToolbarSelect
          label={t("dashboard.sortLabel")}
          value={`${sort}:${dir}`}
          onChange={(next) => {
            const [s, d] = String(next).split(":");
            setSort(s);
            setDir(d || "desc");
          }}
          options={[
            ["purchases:desc", t("report.colPurchases")],
            ["revenue:desc", t("report.colTotalSpent")],
            ["profit:desc", t("report.colTotalProfit")],
            ["recent:desc", t("report.colLastPurchase")],
          ]}
        />
      </div>

      {state.error ? (
        <div className="analytics-empty-state error">
          <AlertCircle size={18} />
          <p>{state.error}</p>
          <button type="button" className="secondary-button" onClick={load}>{t("common.retry")}</button>
        </div>
      ) : state.loading && !state.items.length ? (
        <PerformanceSkeleton isMobile={false} />
      ) : !state.items.length ? (
        <div className="analytics-empty-state"><p>{t("report.noCustomers")}</p></div>
      ) : (
        <>
          <div className="analytics-table-wrap customer-purchase-table-wrap">
            <table className="analytics-table customer-purchase-table">
              <thead>
                <tr>
                  <th>{t("report.colCustomer")}</th>
                  <th>{t("report.colTopProduct")}</th>
                  <th className="num">{t("report.colPurchases")}</th>
                  <th className="num">{t("report.colTotalSpent")}</th>
                  <th className="num">{t("report.colTotalProfit")}</th>
                  <th className="num">{t("report.colLastPurchase")}</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((c) => (
                  <tr key={c.key} className="customer-purchase-row">
                    <td data-label={t("report.colCustomer")}>
                      <span className="customer-cell">
                        <span className="customer-avatar">{String(c.name || c.phone || "?").slice(0, 1).toUpperCase()}</span>
                        <span className="customer-cell-main">
                          <strong style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            {c.name || t("common.notRecorded")}
                            {canSegment ? (
                              <span className={`pill ${c.isReturning ? "primary" : "success"}`} style={{ fontSize: 10, padding: "2px 6px" }}>
                                {c.isReturning ? t("report.returningBadge") : t("report.newBadge")}
                              </span>
                            ) : null}
                          </strong>
                          {c.phone ? <a className="customer-phone-link" href={`tel:${c.phone}`}>{c.phone}</a> : null}
                          {c.address ? <small className="customer-address">{c.address}</small> : null}
                        </span>
                      </span>
                    </td>
                    <td data-label={t("report.colTopProduct")}>
                      <span className="product-cell">
                        <strong>{c.topProduct || "—"}</strong>
                        {c.topModel ? <small className="product-brand-sub">{c.topModel}</small> : null}
                        {c.distinctProducts > 1 ? (
                          <small className="product-brand-sub">+{formatNumber(c.distinctProducts - 1)} {t("common.view")}</small>
                        ) : null}
                      </span>
                    </td>
                    <td className="num" data-label={t("report.colPurchases")}><strong>{formatNumber(c.purchases)}</strong></td>
                    <td className="num" data-label={t("report.colTotalSpent")}>{formatMoney(c.revenue)}</td>
                    <td className="num" data-label={t("report.colTotalProfit")}>{formatMoney(c.profit)}</td>
                    <td className="num" data-label={t("report.colLastPurchase")}>{formatDate(c.lastPurchaseAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.totalPages > 1 ? (
            <nav className="analytics-table-pager">
              <span>{t("common.pageOf", { page: formatNumber(page), totalPages: formatNumber(state.totalPages) })} · {formatNumber(state.total)}</span>
              <div>
                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  <ChevronLeft size={14} />
                </button>
                <strong>{formatNumber(page)} / {formatNumber(state.totalPages)}</strong>
                <button type="button" disabled={page >= state.totalPages} onClick={() => setPage((p) => Math.min(state.totalPages, p + 1))}>
                  <ChevronRight size={14} />
                </button>
              </div>
            </nav>
          ) : null}
        </>
      )}
    </article>
  );
}

function ServerWarrantyTable({ fromDate, toDate, id, initialStatus = "all" }) {
  const { t, formatNumber, formatDateTime } = useI18n();
  const [statusFilter, setStatusFilter] = useState(initialStatus || "all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ loading: true, error: "", items: [], total: 0, totalPages: 1 });
  const reqSeq = useRef(0);

  // Deep links can request a specific status (e.g. "expiring_soon"); apply it
  // when the requested filter changes without clobbering a manual selection.
  useEffect(() => {
    if (initialStatus) setStatusFilter(initialStatus);
  }, [initialStatus]);

  useEffect(() => { setPage(1); }, [fromDate, toDate, statusFilter, debouncedSearch]);

  const load = useCallback(() => {
    const seq = ++reqSeq.current;
    setState((s) => ({ ...s, loading: true, error: "" }));
    api
      .analyticsWarranties({
        fromDate,
        toDate,
        status: statusFilter,
        search: debouncedSearch.trim() || undefined,
        page,
        pageSize: 12,
      })
      .then((res) => {
        if (seq !== reqSeq.current) return;
        setState({
          loading: false,
          error: "",
          items: res?.items || [],
          total: Number(res?.total || 0),
          totalPages: Number(res?.totalPages || 1),
        });
      })
      .catch((err) => {
        if (seq !== reqSeq.current) return;
        setState((s) => ({ ...s, loading: false, error: err?.message || t("errors.generic") }));
      });
  }, [fromDate, toDate, statusFilter, debouncedSearch, page, t]);

  useEffect(() => { load(); }, [load]);

  const statusLabel = (st) => {
    if (st === "active") return t("common.active");
    if (st === "expired") return t("common.expired");
    if (st === "voided") return t("common.voided");
    if (st === "no_warranty") return t("common.noWarranty");
    return t("common.pending");
  };

  return (
    <article className="panel analytics-panel warranty-coverage-panel" id={id}>
      <div className="panel-heading">
        <div>
          <p>{t("report.warrantySectionTitle")}</p>
          <h2>{t("report.warrantySummaryTitle")} <span className="warranty-count-tag">({formatNumber(state.total)})</span></h2>
        </div>
      </div>

      <div className="report-toolbar-row">
        <SearchBar
          className="performance-search"
          fieldClass=""
          value={search}
          onChange={setSearch}
          label={t("report.searchWarranties")}
          placeholder={t("report.searchWarranties")}
        />

        <div className="report-segment-pills">
          {[
            ["all", t("report.warrantyFilterAll")],
            ["active", t("report.warrantyFilterActive")],
            ["expiring_soon", t("report.warrantyFilterExpiring")],
            ["expired", t("report.warrantyFilterExpired")],
            ["voided", t("report.warrantyFilterVoided")],
            ["no_warranty", t("report.warrantyFilterNone")],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`report-segment-pill ${statusFilter === id ? "active" : ""}`}
              onClick={() => setStatusFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {state.error ? (
        <div className="analytics-empty-state error">
          <AlertCircle size={18} />
          <p>{state.error}</p>
          <button type="button" className="secondary-button" onClick={load}>{t("common.retry")}</button>
        </div>
      ) : state.loading && !state.items.length ? (
        <PerformanceSkeleton isMobile={false} />
      ) : !state.items.length ? (
        <div className="analytics-empty-state"><p>{t("common.noDataYet")}</p></div>
      ) : (
        <>
          <div className="analytics-table-wrap warranty-coverage-table-wrap">
            <table className="analytics-table warranty-coverage-table">
              <thead>
                <tr>
                  <th>{t("report.colProduct")}</th>
                  <th>{t("report.colQrCode")}</th>
                  <th>{t("report.colActivatedAt")}</th>
                  <th>{t("report.colExpiresAt")}</th>
                  <th>{t("common.status")}</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((row) => (
                  <tr key={row.id || row.code}>
                    <td data-label={t("report.colProduct")}>
                      <strong>{row.productName}</strong>
                      {row.customerName ? <small className="product-brand-sub">{row.customerName}{row.customerPhone ? ` · ${row.customerPhone}` : ""}</small> : null}
                    </td>
                    <td data-label={t("report.colQrCode")}><CopyableQrCode code={row.code} className="qr-code-chip-copy" /></td>
                    <td data-label={t("report.colActivatedAt")}>{formatDateTime(row.activatedAt)}</td>
                    <td data-label={t("report.colExpiresAt")}>{formatDateTime(row.warrantyExpiresAt)}</td>
                    <td data-label={t("common.status")}>
                      <span className={`pill ${WARRANTY_PILL[row.status] || "neutral"}`}>
                        {statusLabel(row.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.totalPages > 1 ? (
            <nav className="analytics-table-pager">
              <span>{t("common.pageOf", { page: formatNumber(page), totalPages: formatNumber(state.totalPages) })} · {formatNumber(state.total)}</span>
              <div>
                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  <ChevronLeft size={14} />
                </button>
                <strong>{formatNumber(page)} / {formatNumber(state.totalPages)}</strong>
                <button type="button" disabled={page >= state.totalPages} onClick={() => setPage((p) => Math.min(state.totalPages, p + 1))}>
                  <ChevronRight size={14} />
                </button>
              </div>
            </nav>
          ) : null}
        </>
      )}
    </article>
  );
}

export function ReportPage({ data, range, onChangeRange, onBack, onViewRankings, section = "" }) {
  const {
    t,
    formatMoney,
    formatNumber,
    formatDateTime,
    formatMonthKey,
    formatPeriodLabel,
    formatCategory,
    formatError,
  } = useI18n();
  const currentRange = range || defaultRange();
  const { fromDate, toDate, periodType } = useMemo(() => rangeDateBounds(currentRange), [currentRange]);
  const sectionConfig = REPORT_SECTIONS[section] || null;
  // Seed the active tab from the deep link so the target section is already
  // rendered on the first paint (avoids scrolling to a block that later moves).
  const [activeTab, setActiveTab] = useState(() => sectionConfig?.tab || "overview");
  const [reportState, setReportState] = useState({ loading: true, error: "", payload: null });
  const [exportBusy, setExportBusy] = useState("");
  const [exportErr, setExportErr] = useState("");
  const reqSeq = useRef(0);

  useEffect(() => {
    const cfg = REPORT_SECTIONS[section];
    if (cfg?.tab) setActiveTab(cfg.tab);
  }, [section]);

  // Reveal the requested section once it has rendered (and re-reveal on
  // back/forward or a fresh deep link).
  useSectionScroll(sectionConfig?.anchor || "");

  const loadReport = useCallback(() => {
    const seq = ++reqSeq.current;
    setReportState((s) => ({ ...s, loading: true, error: "" }));
    api
      .analyticsReport({ fromDate, toDate, periodType })
      .then((res) => {
        if (seq !== reqSeq.current) return;
        setReportState({ loading: false, error: "", payload: res });
      })
      .catch((err) => {
        if (seq !== reqSeq.current) return;
        setReportState((s) => ({ ...s, loading: false, error: formatError(err) }));
      });
  }, [fromDate, toDate, periodType, formatError]);

  useEffect(() => { loadReport(); }, [loadReport]);

  const shopName = data?.user?.shopName || data?.user?.name || "WarQ Merchant";
  const periodLabel = formatPeriodLabel(currentRange);
  const payload = reportState.payload;
  const period = payload?.period || {};
  const totals = period.totals || {};
  const custTotals = period.customers || {};
  const warrTotals = period.warrantyTotals || {};
  const comparisons = period.comparisons || {};
  const compareRange = comparisons.previousPeriod || null;
  const stats = payload?.stats || data?.stats || {};
  const stickerOrders = payload?.stickerOrders || {};

  const warrantyPie = useMemo(
    () => [
      { name: t("common.active"), value: warrTotals.active || 0 },
      { name: t("common.expired"), value: warrTotals.expired || 0 },
      { name: t("common.voided"), value: warrTotals.voided || 0 },
      { name: t("common.noWarranty"), value: warrTotals.noWarranty || 0 },
    ],
    [warrTotals, t],
  );

  const runExport = async (format) => {
    if (exportBusy) return;
    setExportBusy(format);
    setExportErr("");
    try {
      const records = await api.analyticsExportData({ fromDate, toDate });
      const canonical = buildReport(records?.sales || [], records?.qrs || [], currentRange);
      await exportProfessionalCompleteReport({
        format,
        report: {
          ...canonical,
          shopName,
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      setExportErr(formatError(err) || t("report.exportError"));
    } finally {
      setExportBusy("");
    }
  };

  const insightBullets = useMemo(() => {
    if (!payload) return [];
    const bullets = [];
    const revCmp = comparisons.revenue;
    const currRev = formatMoney(totals.revenue || 0);
    if (revCmp?.comparable && revCmp.pct != null) {
      const prevRev = formatMoney(revCmp.previous || 0);
      if (revCmp.pct > 0) {
        bullets.push(t("report.insightRevenueUp", { pct: formatNumber(Math.abs(revCmp.pct)), prev: prevRev, curr: currRev }));
      } else if (revCmp.pct < 0) {
        bullets.push(t("report.insightRevenueDown", { pct: formatNumber(Math.abs(revCmp.pct)), prev: prevRev, curr: currRev }));
      } else {
        bullets.push(t("report.insightRevenueFlat", { curr: currRev }));
      }
    } else if ((totals.units || 0) > 0) {
      bullets.push(t("report.insightRevenueNoBase", { units: formatNumber(totals.units || 0), curr: currRev }));
    }
    if ((totals.revenue || 0) > 0) {
      bullets.push(
        t("report.insightMargin", {
          margin: formatNumber(totals.profitMarginPct || 0, { maximumFractionDigits: 1 }),
          atv: formatMoney(totals.avgOrderValue || 0),
        }),
      );
    }
    if ((custTotals.activeCustomers || 0) > 0 && !period.isAllTime) {
      bullets.push(
        t("report.insightRepeatCustomers", {
          returning: formatNumber(custTotals.returningCustomers || 0),
          active: formatNumber(custTotals.activeCustomers || 0),
          share: formatNumber(custTotals.repeatSharePct || 0, { maximumFractionDigits: 1 }),
        }),
      );
    }
    if ((stats.expiringSoonWarranties || 0) > 0) {
      bullets.push(t("report.insightWarrantyAlert", { count: formatNumber(stats.expiringSoonWarranties) }));
    }
    return bullets;
  }, [payload, comparisons, totals, custTotals, period.isAllTime, stats, t, formatMoney, formatNumber]);

  const tabs = [
    ["overview", t("report.tabs.overview"), BarChart3],
    ["performance", t("report.tabs.performance"), TrendingUp],
    ["customers", t("report.tabs.customers"), Users],
    ["warranties", t("report.tabs.warranties"), ShieldCheck],
    ["productsStickers", t("report.tabs.productsStickers"), Package],
    ["financials", t("report.tabs.financials"), CircleDollarSign],
  ];

  const showSection = (id) => activeTab === "overview" || activeTab === id;

  return (
    <section className="page report-page" aria-busy={reportState.loading ? "true" : "false"}>
      <div className="page-title row-title no-print">
        <div>
          <span className="eyebrow">{t("report.eyebrow")}</span>
          <h1>{periodLabel}</h1>
          <p>{t("report.subtitle")}</p>
        </div>
        <div className="period-toolbar-actions">
          <button type="button" className="secondary-button" onClick={onBack}>
            {t("common.backToDashboard")}
          </button>
        </div>
      </div>

      <PeriodToolbar
        range={currentRange}
        onChange={onChangeRange}
        variant="report"
        printAction={() => window.print()}
        exportBusy={exportBusy}
        onExportCsv={() => runExport("csv")}
        onExportExcel={() => runExport("excel")}
        onExportDocx={() => runExport("docx")}
      />

      {exportErr ? (
        <div className="toast error no-print" style={{ position: "static", transform: "none", margin: "12px 0" }}>
          <span>{exportErr}</span>
          <button type="button" onClick={() => setExportErr("")}><X size={15} /></button>
        </div>
      ) : null}

      <article className="panel report-letterhead">
        <div className="report-letterhead-copy">
          <span className="brand-mark"><FileText size={22} /></span>
          <div>
            <p className="letterhead-sub">{t("report.letterheadSub")}</p>
            <h2 className="letterhead-shop-name">{shopName}</h2>
            <p className="letterhead-meta">
              {t("report.generatedOn", { period: periodLabel, date: formatDateTime(new Date()) })}
            </p>
          </div>
        </div>
        <div className="report-letterhead-badge">
          <span className="pill success">{t("report.verifiedReport")}</span>
        </div>
      </article>

      <nav className="report-category-tabs no-print" role="tablist" aria-label={t("report.eyebrow")}>
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`report-tab-btn ${activeTab === id ? "active" : ""}`}
            onClick={() => setActiveTab(id)}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <p className="report-date-clarification">{t("report.dateNote")}</p>

      {reportState.error && !payload ? (
        <div className="analytics-empty-state error panel">
          <AlertCircle size={22} />
          <p>{reportState.error}</p>
          <button type="button" className="secondary-button" onClick={loadReport}>
            <RotateCcw size={15} /> {t("common.retry")}
          </button>
        </div>
      ) : reportState.loading && !payload ? (
        <div className="dashboard-skeleton">
          <div className="dashboard-skeleton-kpis">
            {[0, 1, 2, 3].map((i) => (
              <div className="dashboard-skeleton-card" key={i}>
                <div className="warq-skel" style={{ height: 14, width: "55%" }} />
                <div className="warq-skel" style={{ height: 28, width: "75%" }} />
                <div className="warq-skel" style={{ height: 12, width: "45%" }} />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="analytics-panels">
          {insightBullets.length > 0 && showSection("performance") && (
            <article className="panel report-insights-banner">
              <h3 className="report-insights-title">
                <Sparkles size={16} /> {t("report.insightHeading")}
              </h3>
              <ul className="report-insights-bullets">
                {insightBullets.map((line, i) => <li key={i}>{line}</li>)}
              </ul>
            </article>
          )}

          {/* Business Performance */}
          {showSection("performance") && (
            <>
              <div className="analytics-stat-grid is-six" id="report-performance">
                <MiniStat
                  label={t("dashboard.totalRevenue")}
                  tip={t("dashboard.totalRevenueTip")}
                  value={formatMoney(totals.revenue || 0)}
                  note={<DeltaBadge comparison={comparisons.revenue} isAllTime={period.isAllTime} compareRange={compareRange} periodLabel={periodLabel} currentValue={totals.revenue || 0} valueKind="money" />}
                  Icon={TrendingUp}
                  tone="blue"
                />
                <MiniStat
                  label={t("dashboard.netProfit")}
                  tip={t("dashboard.netProfitTip")}
                  value={formatMoney(totals.profit || 0)}
                  note={t("dashboard.netProfitNote", { margin: formatNumber(totals.profitMarginPct || 0, { maximumFractionDigits: 1 }) })}
                  Icon={CircleDollarSign}
                  tone="purple"
                />
                <MiniStat
                  label={t("dashboard.totalSales")}
                  tip={t("dashboard.totalSalesTip")}
                  value={formatNumber(totals.units || 0)}
                  note={<DeltaBadge comparison={comparisons.units} isAllTime={period.isAllTime} compareRange={compareRange} periodLabel={periodLabel} currentValue={totals.units || 0} />}
                  Icon={ShoppingBag}
                  tone="green"
                />
                <MiniStat
                  label={t("report.avgTransactionValue")}
                  tip={t("report.avgTransactionValueTip")}
                  value={formatMoney(totals.avgOrderValue || 0)}
                  note={`${formatNumber(totals.transactions || 0)} ${t("report.salesTransactions")}`}
                  Icon={Layers}
                  tone="blue"
                />
                <MiniStat
                  label={t("report.returnsRecorded")}
                  value={formatNumber(totals.returns || 0)}
                  note={t("report.returnsRecordedNote", { rate: formatNumber(totals.returnRate || 0) })}
                  Icon={RotateCcw}
                  tone="orange"
                />
                <MiniStat
                  label={t("report.profitMargin")}
                  tip={t("report.profitMarginTip")}
                  value={`${formatNumber(totals.profitMarginPct || 0, { maximumFractionDigits: 1 })}%`}
                  note={`${t("report.totalCost")}: ${formatMoney(totals.cost || 0)}`}
                  Icon={BadgeCheck}
                  tone="green"
                />
              </div>

              <div className="report-two-col">
                <article className="panel analytics-panel">
                  <div className="panel-heading">
                    <div>
                      <p>{t("dashboard.trendEyebrow")}</p>
                      <h2>{t("report.revenueTrendTitle")}</h2>
                    </div>
                  </div>
                  <RevenueTrendChart series={period.trend || []} granularity={period.granularity || "day"} />
                </article>
                <article className="panel analytics-panel">
                  <div className="panel-heading">
                    <div>
                      <p>{t("report.tabs.performance")}</p>
                      <h2>{t("report.salesTrendTitle")}</h2>
                    </div>
                  </div>
                  <SalesVolumeChart series={period.trend || []} granularity={period.granularity || "day"} />
                </article>
              </div>
            </>
          )}

          {/* Customer Analytics */}
          {showSection("customers") && (
            <>
              <div className="analytics-stat-grid is-four" id="report-customers">
                <MiniStat
                  label={t("report.totalRegisteredCustomers")}
                  tip={t("dashboard.registeredCustomersTip")}
                  value={formatNumber(stats.totalCustomers || 0)}
                  Icon={Users}
                  tone="blue"
                />
                <MiniStat
                  label={t("report.activePeriodCustomers")}
                  value={formatNumber(custTotals.activeCustomers || 0)}
                  note={<DeltaBadge comparison={comparisons.customers} isAllTime={period.isAllTime} compareRange={compareRange} periodLabel={periodLabel} currentValue={custTotals.activeCustomers || 0} />}
                  Icon={Users}
                  tone="green"
                />
                <MiniStat
                  label={t("report.newCustomers")}
                  tip={t("report.newCustomersTip")}
                  value={formatNumber(custTotals.newCustomers || 0)}
                  note={<DeltaBadge comparison={comparisons.newCustomers} isAllTime={period.isAllTime} compareRange={compareRange} periodLabel={periodLabel} currentValue={custTotals.newCustomers || 0} />}
                  Icon={BadgeCheck}
                  tone="green"
                />
                <MiniStat
                  label={t("report.returningCustomers")}
                  tip={t("report.returningCustomersTip")}
                  value={formatNumber(custTotals.returningCustomers || 0)}
                  note={`${t("report.repeatShare")}: ${formatNumber(custTotals.repeatSharePct || 0)}%`}
                  Icon={TrendingUp}
                  tone="purple"
                />
              </div>
              {custTotals.salesWithoutCustomer > 0 ? (
                <p className="analytics-footnote" style={{ marginTop: -8 }}>
                  {t("report.withoutPhoneNote", { count: formatNumber(custTotals.salesWithoutCustomer) })}
                </p>
              ) : null}
              <ServerCustomerTable fromDate={fromDate} toDate={toDate} />
            </>
          )}

          {/* Warranty Analytics */}
          {showSection("warranties") && (
            <>
              <div className="analytics-stat-grid is-four is-compact-four" id="report-warranties">
                <MiniStat label={t("dashboard.activeWarranties")} value={formatNumber(warrTotals.active || 0)} Icon={BadgeCheck} tone="green" />
                <MiniStat label={t("common.expired")} value={formatNumber(warrTotals.expired || 0)} Icon={Clock} tone="orange" />
                <MiniStat label={t("common.voided")} value={formatNumber(warrTotals.voided || 0)} Icon={ShieldAlert} tone="red" />
                <MiniStat label={t("report.warrantyFilterExpiring")} value={formatNumber(stats.expiringSoonWarranties || 0)} Icon={AlertCircle} tone="orange" />
              </div>

              <div className="chart-grid dashboard-chart-grid warranty-analytics-grid">
                <article className="panel warranty-chart analytics-panel">
                  <div className="panel-heading">
                    <div>
                      <p>{t("report.warrantySectionTitle")}</p>
                      <h2>{t("report.warrantyDistributionTitle")}</h2>
                    </div>
                  </div>
                  {warrantyPie.some((item) => item.value > 0) ? (
                    <>
                      <div className="analytics-chart-container" style={{ width: "100%", height: 190, minWidth: 0 }}>
                        <ResponsiveContainer width="99%" height="100%" debounce={100} minWidth={0} minHeight={0}>
                          <PieChart>
                            <Pie data={warrantyPie} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={2} isAnimationActive={false}>
                              {warrantyPie.map((_, index) => <Cell key={index} fill={WARRANTY_COLORS[index]} />)}
                            </Pie>
                            <Tooltip />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="legend">
                        {warrantyPie.map((item, index) => (
                          <span key={item.name}>
                            <i style={{ background: WARRANTY_COLORS[index] }} />
                            {item.name} <b>{formatNumber(item.value)}</b>
                          </span>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="analytics-empty-state"><p>{t("common.noDataYet")}</p></div>
                  )}
                </article>

                <article className="panel analytics-panel">
                  <div className="panel-heading">
                    <div>
                      <p>{t("report.warrantySectionTitle")}</p>
                      <h2>{t("report.expiringSoonTitle")}</h2>
                    </div>
                  </div>
                  {(payload?.expiringSoon || []).length ? (
                    <ul className="warranty-total-list is-expiring-list">
                      {(payload.expiringSoon || []).slice(0, 6).map((w) => (
                        <li key={w.id} className="expired">
                          <span>
                            <strong>{w.productName}</strong>{" "}
                            <CopyableQrCode code={w.code} className="expiring-qr-copy" />
                          </span>
                          <b>{formatDateTime(w.warrantyExpiresAt)}</b>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="analytics-empty-state"><p>{t("report.noExpiringSoon")}</p></div>
                  )}
                </article>
              </div>

              <ServerWarrantyTable
                fromDate={fromDate}
                toDate={toDate}
                id="report-warranty-coverage"
                initialStatus={sectionConfig?.warrantyFilter || ""}
              />
            </>
          )}

          {/* Product & Sticker Analytics */}
          {showSection("productsStickers") && (
            <>
              <div className="analytics-stat-grid is-four" id="report-products-stickers">
                <MiniStat label={t("report.totalStickerOrders")} value={formatNumber(stickerOrders.totalOrders || 0)} Icon={Package} tone="blue" />
                <MiniStat label={t("report.totalStickersGenerated")} value={formatNumber(stickerOrders.totalStickersOrdered || 0)} Icon={Layers} tone="green" />
                <MiniStat
                  label={t("report.digitalOrders")}
                  value={formatNumber(stickerOrders.digitalOrders || 0)}
                  note={`${t("report.physicalOrders")}: ${formatNumber(stickerOrders.physicalOrders || 0)}`}
                  Icon={ShoppingBag}
                  tone="purple"
                />
                <MiniStat
                  label={t("report.pendingStickerDeliveries")}
                  value={formatNumber(stickerOrders.pendingStickerOrders || 0)}
                  note={`${t("report.stickerSpend")}: ${formatMoney(stickerOrders.paidStickerSpend || 0)}`}
                  Icon={Clock}
                  tone="orange"
                />
              </div>

              <div className="analytics-stat-grid spotlight-grid">
                <ProductSpotlight
                  label={t("dashboard.bestSellerLabel")}
                  product={period.bestSeller}
                  emptyText={t("common.noDataYet")}
                  Icon={BadgeCheck}
                  tone="green"
                  metric={period.bestSeller ? t("dashboard.unitsSoldText", { count: formatNumber(period.bestSeller.units) }) : ""}
                  submetric={period.bestSeller ? formatMoney(period.bestSeller.revenue) : ""}
                  actionLabel={t("dashboard.viewTopProducts")}
                  onAction={onViewRankings ? () => onViewRankings("units") : undefined}
                />
                <ProductSpotlight
                  label={t("dashboard.mostReturnedLabel")}
                  product={period.mostReturned}
                  emptyText={t("dashboard.noReturnsYet")}
                  Icon={RotateCcw}
                  tone="orange"
                  metric={period.mostReturned ? t("dashboard.returnedCountText", { count: formatNumber(period.mostReturned.returns) }) : ""}
                  submetric={period.mostReturned ? t("dashboard.returnRateText", { rate: formatNumber(period.mostReturned.returnRate) }) : ""}
                  actionLabel={t("dashboard.viewMostReturned")}
                  onAction={onViewRankings ? () => onViewRankings("returns") : undefined}
                />
              </div>

              <PerformanceChart rows={payload?.products || []} range={currentRange} rangeLabel={periodLabel} />

              <article className="panel analytics-panel">
                <div className="panel-heading">
                  <div>
                    <p>{t("report.tabs.productsStickers")}</p>
                    <h2>{t("report.categoryPerformanceTitle")}</h2>
                  </div>
                </div>
                <CategoryPerformanceTable rows={payload?.categories || []} />
              </article>
            </>
          )}

          {/* Financial Overview */}
          {showSection("financials") && (
            <>
              <div className="analytics-stat-grid is-six" id="report-financials">
                <MiniStat label={t("report.grossRevenue")} value={formatMoney(totals.revenue || 0)} Icon={TrendingUp} tone="blue" />
                <MiniStat label={t("report.totalCost")} value={formatMoney(totals.cost || 0)} Icon={Layers} tone="slate" />
                <MiniStat label={t("dashboard.netProfit")} value={formatMoney(totals.profit || 0)} Icon={CircleDollarSign} tone="purple" />
                <MiniStat label={t("report.returnedValue")} value={formatMoney(totals.returnedValue || 0)} Icon={RotateCcw} tone="orange" />
                <MiniStat
                  label={t("report.bestMonth")}
                  value={payload?.bestMonth ? formatMonthKey(payload.bestMonth.key) : t("common.noDataYet")}
                  note={payload?.bestMonth ? formatMoney(payload.bestMonth.revenue) : ""}
                  Icon={TrendingUp}
                  tone="green"
                />
                <MiniStat
                  label={t("report.lowestMonth")}
                  value={payload?.lowestMonth ? formatMonthKey(payload.lowestMonth.key) : t("common.noDataYet")}
                  note={payload?.lowestMonth ? formatMoney(payload.lowestMonth.revenue) : ""}
                  Icon={Calendar}
                  tone="orange"
                />
              </div>

              <article className="panel analytics-panel">
                <div className="panel-heading">
                  <div>
                    <p>{t("report.tabs.financials")}</p>
                    <h2>{t("report.monthlyComparisonTitle")}</h2>
                  </div>
                </div>
                <DataTable
                  empty={t("common.noDataYet")}
                  columns={[
                    { key: "key", label: t("report.colMonth"), render: (r) => formatMonthKey(r.key) },
                    { key: "units", label: t("report.colNetUnits"), align: "right", render: (r) => formatNumber(r.units) },
                    { key: "revenue", label: t("report.colNetRevenue"), align: "right", render: (r) => formatMoney(r.revenue) },
                    { key: "cost", label: t("report.colCost"), align: "right", render: (r) => formatMoney(r.cost) },
                    { key: "profit", label: t("report.colNetProfit"), align: "right", render: (r) => formatMoney(r.profit) },
                    { key: "returns", label: t("common.returns"), align: "right", render: (r) => formatNumber(r.returns) },
                  ]}
                  rows={payload?.monthly || []}
                />
              </article>
            </>
          )}
        </div>
      )}
    </section>
  );
}
