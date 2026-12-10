import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { QRCode, createQrScanner, createZip } from "./demo/lazy-libs.js";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Bell,
  Boxes,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Clock,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  HelpCircle,
  ImagePlus,
  Info,
  KeyRound,
  LoaderCircle,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  PackagePlus,
  Percent,
  Phone,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCcw,
  RotateCcw,
  ScanLine,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Store,
  Timer,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserRound,
  Users,
  WalletCards,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import {
  adminAuth,
  auth,
  onAuthStateChanged,
  registerWithEmail,
  reloadUser,
  signInAdminWithToken,
  signInWithEmail,
  signOutAdmin,
  signOutUser,
  sendClientPasswordResetEmail,
  sendClientVerificationEmail,
  applyEmailVerificationCode,
} from "./firebase";
import { adminApi, api } from "./api";
import {
  BD_DISTRICTS,
  getUpazilasForDistrict,
  isValidBdPhoneNumber,
  formatBdPhoneNumber,
} from "./bd-locations";
import "./demo/demo-fonts.css";
import "./styles.css";
import "./improvements.css";
import "./responsive.css";
import "./ui-polish.css";
import "./redesign-polish.css";
import "./search-ui.css";
import "./product-details.css";
import "./demo/demo-styles.css";
import "./demo/demo-polish.css";
import {
  AdminAnnouncementComposer,
  AdminProfileView,
  AdminSentNotificationsList,
  DataToolbarSelect,
  GlobalBusyOverlay,
  HeaderMenu,
  LoadingButton,
  LocationPicker,
  PaymentProviderPicker,
  PaymentBrandLogo,
} from "./ui-enhancements";
import { bindRealtimeSync } from "./realtime";
import { buildReport, dateInputValue, defaultRange, qrProductKey, allTimeRange, customRange, lastDaysRange, lastMonthRange, monthRange, rangeDateBounds, todayRange, yearRange, yesterdayRange } from "./report-analytics";
// Demo seam: view modules are code-split. The start screen renders without
// waiting for charts, markdown, the scanner or the report exporter, and each
// view pulls its own chunk the first time it is opened.
const Dashboard = lazy(() => import("./dashboard-ui").then((module) => ({ default: module.Dashboard })));
const ReportPage = lazy(() => import("./report-ui").then((module) => ({ default: module.ReportPage })));
const TopProductsView = lazy(() => import("./report-top-products").then((module) => ({ default: module.TopProductsView })));
const ChatBoard = lazy(() => import("./chat-board").then((module) => ({ default: module.ChatBoard })));
const AdminSupportPanel = lazy(() => import("./chat-board").then((module) => ({ default: module.AdminSupportPanel })));
const WarrantySupportAdmin = lazy(() => import("./warranty-support-admin").then((module) => ({ default: module.WarrantySupportAdmin })));
import { LanguageProvider, useI18n } from "./i18n";
import { compressProfileImage } from "./image-upload";
import {
  remainingSecondsUntil,
  serverNow,
  splitCountdownParts,
  useWallClockNow,
} from "./wall-clock";
import { PublicCustomerWarranty } from "./public-warranty";
// Demo-only seams. These modules never exist in the production project.
const CustomerPortal = lazy(() => import("./customer-portal"));
const SandboxCheckout = lazy(() => import("./sandbox-checkout"));
const AiPreviewModule = lazy(() => import("./ai-preview"));
import { mountDemoUi } from "./demo/demo-ui.jsx";
import { registerQrRecords, qrScanUrl } from "./demo/qr-payload.js";
import { ensureSeeded } from "./demo/seed.js";
import { BASE_PATH } from "./demo/config.js";
import { CategoryPicker } from "./category-picker";
import { CategoryFilter } from "./category-filter";
import { CategoryBadge } from "./category-badge";
import { ActiveFilterChips, FilterBar, SearchBar } from "./search-bar";
import { DateRangeFilter, NumberRangeFilter } from "./date-range-filter";
import { useDebouncedValue, useHashFilters, useLatestRequest } from "./use-search";
import { buildHaystack, buildPhoneHaystack, highlightSegments, matchesAllTokens, tokenize } from "./search-utils";
import {
  computeProductMetrics,
  hasWarranty,
  isActivatedUnit,
  isInStockUnit,
  isReturnedUnit,
  isSoldUnit,
  productEarliestCreatedAt,
  resolveUnitCost,
  saleQuantityOf,
  saleRevenueOf,
  salesForProduct,
  salesProfitBreakdown,
  unitsForProduct,
  warrantyDurationOf,
  warrantyExpiryOf,
  warrantyStateOf,
} from "./product-metrics";
import { categoryGroup, categoryLabel, categorySearchText, groupLabel, normalizeCategory } from "../shared/categories.js";

const PLANS = [
  { id: "monthly", name: "1 Month", price: 50, badge: null, desc: "Flexible starter access for quick needs", save: null },
  { id: "halfYearly", name: "6 Months", price: 200, badge: "Most Popular", desc: "Best balance of flexibility & savings", save: "Save 33%" },
  { id: "yearly", name: "1 Year", price: 350, badge: "Best Value", desc: "Full year of uninterrupted warranty management", save: "Save 42%" },
];

const colors = ["#22c55e", "#f59e0b", "#465e80", "#7c5ce0"];
const money = (value) =>
  new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(
    Number(value || 0),
  );
const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat("en-BD", {
        dateStyle: "medium",
        timeStyle: "medium",
      }).format(new Date(value))
    : "—";

const dateTimeWithDay = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(d);
    const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(d);
    return `${weekday}, ${formatted}`;
  } catch {
    return dateTime(value);
  }
};

const dateWithDay = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
    const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(d);
    return `${formatted} (${weekday})`;
  } catch {
    return date(value);
  }
};

const timeWithAmPm = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(d);
  } catch {
    return "—";
  }
};

const date = (value) =>
  value
    ? new Intl.DateTimeFormat("en-BD", { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";

function formatDurationObject(duration) {
  if (!duration) return "No duration";
  const parts = [];
  if (duration.months) parts.push(`${duration.months} Month${duration.months === 1 ? "" : "s"}`);
  if (duration.days) parts.push(`${duration.days} Day${duration.days === 1 ? "" : "s"}`);
  if (duration.hours) parts.push(`${duration.hours} Hour${duration.hours === 1 ? "" : "s"}`);
  if (duration.minutes) parts.push(`${duration.minutes} Minute${duration.minutes === 1 ? "" : "s"}`);
  if (duration.seconds) parts.push(`${duration.seconds} Second${duration.seconds === 1 ? "" : "s"}`);
  return parts.join(" ") || "0 Seconds";
}

const activeAccess = (user) =>
  Boolean(
    !user?.disabled &&
      !user?.banned &&
      (user?.unlimitedAccess ||
        (user?.subscriptionEndsAt &&
          new Date(user.subscriptionEndsAt).getTime() > Date.now())),
  );

const profileComplete = (user) =>
  Boolean(
    user?.name?.trim() &&
      user?.shopName?.trim() &&
      user?.mobile?.trim() &&
      isValidBdPhoneNumber(user.mobile) &&
      user?.shopAddress?.trim() &&
      user?.deliveryAddress?.trim() &&
      user?.district?.trim() &&
      user?.upazila?.trim(),
  );

const WARQ_CONNECTION_HELP =
  typeof import.meta.env.VITE_CONNECTION_HELP === "string" && import.meta.env.VITE_CONNECTION_HELP.trim()
    ? import.meta.env.VITE_CONNECTION_HELP.trim()
    : "Could not connect to the WarQ server. Please make sure it is running, then try again (locally: Start-WarQ.bat or npm run dev).";

const errorText = (error) =>
  ({
    "server/connection-failed": WARQ_CONNECTION_HELP,
    "server/not-configured":
      "The trusted WarQ server is not configured yet. Set server/.env and restart it.",
    "server/timeout":
      "The WarQ server did not respond. Check that it is running.",
    "resource-exhausted":
      error?.message ||
      "WarQ is temporarily busy. Please wait a moment and try again.",
    unauthenticated: "Please sign in again.",
    "permission-denied": error?.message || "You do not have permission to perform this action.",
    "failed-precondition": error?.message,
    "auth/invalid-credential": "Invalid email or password.",
    "auth/email-already-in-use": "An account already uses this email address.",
    "auth/weak-password": "Use a password with at least 8 characters.",
  })[error?.code] ||
  (error?.message === "Failed to fetch"
    ? WARQ_CONNECTION_HELP
    : error?.message) ||
  "Please try again.";

function SessionBootError({ message, busy, onRetry, onLogout }) {
  const { t } = useI18n();
  return (
    <main className="loading-screen">
      <section className="panel session-error">
        <div className="brand-mark">
          <AlertCircle />
        </div>
        <h1>{t("auth.sessionErrTitle")}</h1>
        <p>{message || t("auth.sessionErrDefault")}</p>
        <div className="session-error-actions">
          <button className="primary-button" onClick={onRetry} disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={16} /> : <RefreshCcw size={16} />}
            {t("auth.retryBtn")}
          </button>
          <button className="secondary-button" onClick={onLogout} disabled={busy}>
            {t("auth.signOutBtn")}
          </button>
        </div>
      </section>
    </main>
  );
}

function scanCode() {
  const pathMatch = window.location.pathname.match(/\/scan\/([^/?#]+)/i);
  if (pathMatch) return decodeURIComponent(pathMatch[1]);
  const match = window.location.hash.match(/^#\/scan\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}
function scannedWarqCode(value) {
  const raw = String(value || "").trim();
  const pathMatch = raw.match(/\/scan\/([^/?#]+)/i);
  if (pathMatch) return decodeURIComponent(pathMatch[1]);
  const hashMatch = raw.match(/#\/scan\/([^/?#]+)/);
  if (hashMatch) return decodeURIComponent(hashMatch[1]);
  return /^WQ-[A-Z0-9-]+$/i.test(raw) ? raw.toUpperCase() : "";
}
/** Path-based URL so Google Lens / camera / third-party scanners open the public page. */
function qrUrl(code) {
  // Demo seam: GitHub Pages hosts the app under /warq-demo/ and the QR payload
  // module owns the canonical scan URL (including the offline payload token).
  return qrScanUrl(code);
}

const APP_VIEWS = new Set([
  "dashboard",
  "subscription",
  "requests",
  "qrs",
  "sales",
  "report",
  "products",
  "profile",
  "scanner",
  "chat",
  "notifications",
  "ai",
  "support",
]);

/** Reads the `section` deep-link slug from an in-app hash route. */
function sectionFromHash(hash) {
  const queryIndex = String(hash || "").indexOf("?");
  if (queryIndex === -1) return "";
  try {
    return new URLSearchParams(hash.slice(queryIndex + 1)).get("section") || "";
  } catch {
    return "";
  }
}

function parseAppRoute(hash = window.location.hash) {
  const pathScan = window.location.pathname.match(/\/scan\/([^/?#]+)/i);
  if (pathScan) {
    return {
      view: "dashboard",
      product: false,
      scan: decodeURIComponent(pathScan[1]),
      admin: false,
      sandbox: "",
      section: "",
    };
  }
  if (!hash || hash === "#" || hash === "#/") {
    return { view: "dashboard", product: false, scan: "", admin: false, sandbox: "", section: "" };
  }
  if (hash === "#/admin" || hash.startsWith("#/admin/")) {
    return { view: "dashboard", product: false, scan: "", admin: true, sandbox: "", section: "" };
  }
  // Demo seam: the sandbox checkout is a demo-only route.
  const sandboxMatch = hash.match(/^#\/sandbox\/([^/?#]+)/);
  if (sandboxMatch) {
    return {
      view: "subscription",
      product: false,
      scan: "",
      admin: false,
      sandbox: decodeURIComponent(sandboxMatch[1]),
      section: "",
    };
  }
  const scanMatch = hash.match(/^#\/scan\/([^/?#]+)/);
  if (scanMatch) {
    return {
      view: "dashboard",
      product: false,
      scan: decodeURIComponent(scanMatch[1]),
      admin: false,
      sandbox: "",
      section: "",
    };
  }
  const appMatch = hash.match(/^#\/app\/([a-z]+)(\/product)?(\?[^#]*)?/);
  if (appMatch && APP_VIEWS.has(appMatch[1])) {
    return {
      view: appMatch[1],
      product: Boolean(appMatch[2]),
      scan: "",
      admin: false,
      sandbox: "",
      section: sectionFromHash(hash),
    };
  }
  return { view: "dashboard", product: false, scan: "", admin: false, sandbox: "", section: "" };
}

function appHash(view, withProduct = false, section = "") {
  const safe = APP_VIEWS.has(view) ? view : "dashboard";
  const base = withProduct ? `#/app/${safe}/product` : `#/app/${safe}`;
  return section ? `${base}?section=${encodeURIComponent(section)}` : base;
}

function pushAppRoute(view, withProduct = false, section = "") {
  const next = appHash(view, withProduct, section);
  if (window.location.hash === next) return;
  window.history.pushState(
    { warq: true, view, product: withProduct, section: section || "" },
    "",
    next,
  );
}

function replaceAppRoute(view, withProduct = false, section = "") {
  const next = appHash(view, withProduct, section);
  window.history.replaceState(
    { warq: true, view, product: withProduct, section: section || "" },
    "",
    next,
  );
}

function warrantyText(duration, formatDurationFn = null) {
  if (typeof formatDurationFn === "function") return formatDurationFn(duration);
  if (!duration) return "No Warranty";
  const labels = [
    ["months", "Month"],
    ["days", "Day"],
    ["hours", "Hour"],
    ["minutes", "Minute"],
    ["seconds", "Second"],
  ];
  const parts = labels
    .filter(([key]) => duration[key])
    .map(
      ([key, label]) =>
        `${duration[key]} ${label}${duration[key] === 1 ? "" : "s"}`,
    );
  return parts.length ? `${parts.join(" ")} Warranty` : "No Warranty";
}

function remaining(end, nowMs = serverNow()) {
  const seconds = remainingSecondsUntil(end, nowMs);
  if (seconds <= 0) return "00:00:00";
  const { days, hours, minutes, seconds: secs } = splitCountdownParts(seconds);

  if (days > 0) return `${days}d ${hours}h ${minutes}m ${secs}s`;
  if (hours > 0) return `${hours}h ${minutes}m ${secs}s`;
  return `${String(minutes).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

function LiveAccessCountdown({ endsAt, onExpire, compact = false }) {
  const { t, formatNumber } = useI18n();
  // Timestamp-based: remaining = endsAt - wall clock (offline time still elapses).
  const nowTime = useWallClockNow();
  const expireNotifiedRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  const diffSec = endsAt ? remainingSecondsUntil(endsAt, nowTime) : 0;

  useEffect(() => {
    expireNotifiedRef.current = false;
  }, [endsAt]);

  useEffect(() => {
    if (!endsAt) return;
    if (diffSec <= 0 && !expireNotifiedRef.current) {
      expireNotifiedRef.current = true;
      onExpireRef.current?.();
    }
  }, [endsAt, diffSec]);

  if (!endsAt) return <span className="pill neutral">{t("live.noExpiration")}</span>;

  if (diffSec <= 0) {
    return (
      <span className="live-countdown-badge expired">
        <Clock size={compact ? 12 : 14} /> {t("live.expiredZero")}
      </span>
    );
  }

  const { days, hours, minutes, seconds: secs } = splitCountdownParts(diffSec);
  const pad2 = (n) => formatNumber(n, { minimumIntegerDigits: 2, useGrouping: false });
  const parts = [];
  if (days > 0) parts.push(`${formatNumber(days, { useGrouping: false })}d`);
  if (days > 0 || hours > 0) parts.push(`${pad2(hours)}h`);
  parts.push(`${pad2(minutes)}m`);
  parts.push(`${pad2(secs)}s`);

  return (
    <span className={`live-countdown-badge active ${diffSec < 300 ? "urgent" : ""}`}>
      <Clock size={compact ? 12 : 14} className="spin-slow" />
      <strong>{parts.join(" ")}</strong> {t("live.remainingSuffix")}
    </span>
  );
}

function LiveWarrantyTimer({ expiresAt, duration, status, compact = false }) {
  const { t, formatNumber } = useI18n();
  // Timestamp-based against qr.warrantyExpiresAt — downtime never extends coverage.
  const nowTime = useWallClockNow();

  if (status === "returned") return <span className="pill danger"><RotateCcw size={compact ? 11 : 13} /> {t("live.warrantyVoided")}</span>;
  if (!duration) return <span className="pill neutral">{t("common.noWarranty")}</span>;
  const isActivated = status === "activated";
  if (!isActivated) return <span className="pill warning"><Clock size={compact ? 11 : 13} /> {t("live.awaitingActivation")}</span>;
  if (!expiresAt) return <span className="pill neutral">{t("live.noExpiryDate")}</span>;

  const diffSec = remainingSecondsUntil(expiresAt, nowTime);

  if (diffSec <= 0) {
    return <span className="pill danger"><AlertTriangle size={compact ? 11 : 13} /> {t("live.warrantyExpired")}</span>;
  }

  const { days, hours, minutes, seconds: secs } = splitCountdownParts(diffSec);
  const num = (n) => formatNumber(n, { useGrouping: false });
  const pad2 = (n) => formatNumber(n, { minimumIntegerDigits: 2, useGrouping: false });

  let timeString = "";
  if (days > 0) {
    timeString = `${num(days)}d ${num(hours)}h ${num(minutes)}m ${num(secs)}s`;
  } else if (hours > 0) {
    timeString = `${num(hours)}h ${num(minutes)}m ${num(secs)}s`;
  } else {
    timeString = `${pad2(minutes)}m ${pad2(secs)}s`;
  }

  return (
    <span className={`pill success live-warranty-badge ${diffSec < 60 ? "urgent" : ""}`}>
      <Clock size={compact ? 11 : 13} className="spin-slow" /> <strong>{timeString}</strong> {t("live.remainingSuffix")}
    </span>
  );
}

function LiveWarrantyCountdownBlock({ expiresAt, duration, status, isActivated }) {
  // Absolute expiry timestamp vs wall clock — refresh/offline cannot add time.
  const nowTime = useWallClockNow();

  if (status === "returned") {
    return (
      <div className="countdown-display-card expired">
        <div className="countdown-card-header">
          <RotateCcw size={18} />
          <span>Warranty Voided</span>
        </div>
        <p className="countdown-subtext">This product was returned, so its warranty is no longer valid.</p>
      </div>
    );
  }

  if (!duration) {
    return (
      <div className="countdown-display-card neutral">
        <div className="countdown-card-header">
          <Info size={18} />
          <span>No Warranty Coverage</span>
        </div>
        <p className="countdown-subtext">This product does not have active warranty coverage.</p>
      </div>
    );
  }

  const activated = isActivated || status === "activated";
  if (!activated) {
    return (
      <div className="countdown-display-card pending">
        <div className="countdown-card-header">
          <Clock size={18} />
          <span>Warranty Awaiting Activation</span>
        </div>
        <p className="countdown-subtext">Coverage duration: {warrantyText(duration)}. Warranty starts immediately upon activation.</p>
      </div>
    );
  }

  const diffSec = remainingSecondsUntil(expiresAt, nowTime);
  const isExpired = diffSec <= 0;
  const { days, hours, minutes, seconds } = splitCountdownParts(diffSec);

  return (
    <div className={`countdown-display-card ${isExpired ? "expired" : "active"}`}>
      <div className="countdown-card-header">
        {isExpired ? <AlertTriangle size={20} /> : <Timer size={20} className="spin-slow" />}
        <span>{isExpired ? "Warranty Period Expired" : "Live Remaining Warranty Countdown"}</span>
      </div>

      <div className="countdown-digits-grid">
        <div className="countdown-box">
          <span className="digit-value">{String(days).padStart(2, "0")}</span>
          <span className="digit-label">Days</span>
        </div>
        <div className="countdown-separator">:</div>
        <div className="countdown-box">
          <span className="digit-value">{String(hours).padStart(2, "0")}</span>
          <span className="digit-label">Hours</span>
        </div>
        <div className="countdown-separator">:</div>
        <div className="countdown-box">
          <span className="digit-value">{String(minutes).padStart(2, "0")}</span>
          <span className="digit-label">Minutes</span>
        </div>
        <div className="countdown-separator">:</div>
        <div className="countdown-box">
          <span className="digit-value">{String(seconds).padStart(2, "0")}</span>
          <span className="digit-label">Seconds</span>
        </div>
      </div>

      <p className="countdown-subtext">
        {isExpired
          ? (expiresAt ? `Warranty coverage expired on ${dateTimeWithDay(expiresAt)}` : "Warranty coverage has expired.")
          : (expiresAt ? `Valid until ${dateTimeWithDay(expiresAt)}` : "Active warranty coverage.")}
      </p>
    </div>
  );
}

function Lifetime({ qr, compact = false }) {
  const status = qr?.status || (qr?.activatedAt ? "activated" : "pending_activation");
  return (
    <LiveWarrantyTimer
      expiresAt={qr?.warrantyExpiresAt}
      duration={qr?.warrantyDuration}
      status={status}
      compact={compact}
    />
  );
}
function Loading() {
  const { t } = useI18n();
  return (
    <main className="loading-screen">
      <div className="brand-mark">
        <QrCode />
      </div>
      <LoaderCircle className="spin" />
      <p>{t("common.loadingSecurely")}</p>
    </main>
  );
}
function Header({
  user,
  onLogout,
  onProfile,
  onNotifications,
  unreadCount = 0,
  admin = false,
  view = "dashboard",
  navigate,
  onScan,
  features = {},
  supportActiveCount = 0,
}) {
  const { t, formatNumber } = useI18n();
  return (
    <header className="app-header">
      <div
        className="brand compact"
        onClick={() => navigate?.("dashboard")}
        role={navigate ? "button" : undefined}
        tabIndex={navigate ? 0 : undefined}
        style={navigate ? { cursor: "pointer" } : undefined}
        title="WarQ Home"
      >
        <span className="brand-mark">
          <QrCode size={21} />
        </span>
        <span>
          War<span>Q</span>
        </span>
      </div>

      {!admin && navigate && (
        <nav className="header-nav" aria-label="Main navigation">
          {[
            ["dashboard", ShoppingBag, t("nav.dashboard")],
            ["requests", PackagePlus, t("nav.requests")],
            ["qrs", QrCode, t("nav.qrs")],
            ["sales", CircleDollarSign, t("nav.sales")],
            ["report", TrendingUp, t("nav.analytics")],
            ["chat", MessageCircle, t("nav.chat")],
            ...(features.supportRequests ? [["support", ClipboardList, t("nav.support")]] : []),
          ].map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              className={`header-nav-link ${view === id ? "active" : ""}`}
              onClick={() => navigate(id)}
            >
              <Icon size={15} />
              <span>{label}</span>
              {id === "support" && supportActiveCount > 0 && (
                <span className="header-support-badge">
                  {supportActiveCount > 99 ? "99+" : formatNumber(supportActiveCount)}
                </span>
              )}
            </button>
          ))}
        </nav>
      )}

      <div className="header-actions">
        {!admin && onScan && (
          <button
            type="button"
            className="header-scan-button"
            onClick={onScan}
            title={t("nav.scanQr")}
          >
            <ScanLine size={15} />
            <span>{t("nav.scanQr")}</span>
          </button>
        )}
        {!admin && navigate && features.supportRequests && (
          <button
            type="button"
            className={`header-support-button ${view === "support" ? "active" : ""}`}
            onClick={() => navigate("support")}
            title={t("nav.support")}
            aria-label={t("nav.support")}
          >
            <ClipboardList size={17} />
            <span>{t("nav.support")}</span>
            {supportActiveCount > 0 && (
              <span className="header-support-badge">
                {supportActiveCount > 99 ? "99+" : formatNumber(supportActiveCount)}
              </span>
            )}
          </button>
        )}
        {!admin && onNotifications && (
          <button
            type="button"
            className={`header-bell-button ${view === "notifications" ? "active" : ""}`}
            onClick={onNotifications}
            title={unreadCount > 0 ? `${t("nav.notifications")} (${formatNumber(unreadCount)})` : t("nav.notifications")}
            aria-label={t("nav.notifications")}
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span className="header-bell-badge">
                {unreadCount > 99 ? "99+" : formatNumber(unreadCount)}
              </span>
            )}
          </button>
        )}
        {admin && (
          <span className="admin-tag">
            <ShieldCheck size={14} /> Admin
          </span>
        )}
        <HeaderMenu
          user={user}
          admin={admin}
          onProfile={onProfile}
          onNotifications={onNotifications}
          unreadCount={unreadCount}
          onLogout={onLogout}
        />
      </div>
    </header>
  );
}
function Card({ label, value, Icon, color = "green", note }) {
  return (
    <article className={`stat-card ${color}`}>
      <div className="stat-icon">
        <Icon size={19} />
      </div>
      <p>{label}</p>
      <h3>{value}</h3>
      {note && <small>{note}</small>}
    </article>
  );
}
function Empty({ Icon = QrCode, title, text, actionLabel, onAction }) {
  return (
    <div className="empty">
      <span>
        <Icon size={25} />
      </span>
      <strong>{title}</strong>
      <p>{text}</p>
      {actionLabel && onAction && (
        <button type="button" className="secondary-button empty-action-btn" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/* ---- Shared data-browsing primitives (search / filter / pagination) ---- */

const CATALOG_PAGE_SIZE = 12;
const SALES_PAGE_SIZE = 8;
const FOLDER_PAGE_SIZE = 8;
const FOLDER_QR_PAGE_SIZE = 12;

function usePagedList(items, pageSize) {
  const [page, setPage] = useState(1);
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  useEffect(() => {
    setPage(1);
  }, [items]);
  const start = (safePage - 1) * pageSize;
  return {
    page: safePage,
    pageCount,
    total,
    setPage,
    slice: items.slice(start, start + pageSize),
    start,
  };
}

function Pagination({ page, pageCount, total, pageSize, start, onPage, itemLabel = "" }) {
  const { t, lang, formatNumber } = useI18n();
  const displayLabel = lang === "en" ? itemLabel : "";
  if (pageCount <= 1) {
    return total ? (
      <nav className="pagination-bar" aria-label="Pagination">
        <p className="pagination-summary">
          {t("common.showingAll", { total: formatNumber(total), label: displayLabel })}
        </p>
      </nav>
    ) : null;
  }
  const from = total === 0 ? 0 : start + 1;
  const to = Math.min(total, start + pageSize);
  const marks = [];
  for (let p = 1; p <= pageCount; p += 1) {
    if (p === 1 || p === pageCount || Math.abs(p - page) <= 1) marks.push(p);
  }
  const items = [];
  let previous = 0;
  for (const p of marks) {
    if (p - previous > 1) items.push("gap");
    items.push(p);
    previous = p;
  }
  return (
    <nav className="pagination-bar" aria-label="Pagination">
      <p className="pagination-summary">
        {t("common.showingRange", {
          from: formatNumber(from),
          to: formatNumber(to),
          total: formatNumber(total),
        })}
        {displayLabel ? ` ${displayLabel}` : ""}
      </p>
      <div className="pagination-controls">
        <button
          type="button"
          className="pagination-btn"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          aria-label={t("common.prev")}
        >
          <ChevronLeft size={15} />
        </button>
        {items.map((item, index) =>
          item === "gap" ? (
            <span key={`gap-${index}`} className="pagination-gap">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              className={`pagination-btn pagination-page${item === page ? " active" : ""}`}
              aria-current={item === page ? "page" : undefined}
              onClick={() => onPage(item)}
            >
              {formatNumber(item)}
            </button>
          ),
        )}
        <button
          type="button"
          className="pagination-btn"
          disabled={page >= pageCount}
          onClick={() => onPage(page + 1)}
          aria-label={t("common.next")}
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </nav>
  );
}
/* Password field with an inline visibility toggle (eye icon).
   Keeps the native label + input markup so existing validation,
   autocomplete, and form submission behavior stay untouched. */
function PasswordInput({ value, onChange, id, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-field">
      <input
        type={visible ? "text" : "password"}
        value={value}
        onChange={onChange}
        id={id}
        {...props}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        tabIndex={0}
      >
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </span>
  );
}
function Landing({ onLogin, onRegister, onForgot, busy, message, scan }) {
  const { t } = useI18n();
  const [mode, setMode] = useState("login"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [localError, setLocalError] = useState("");
  const register = mode === "register";
  const submit = (event) => {
    event.preventDefault();
    if (busy) return;
    setLocalError("");
    if (register && password.length < 8)
      return setLocalError(t("auth.passwordMinError"));
    if (register && password !== confirm)
      return setLocalError(t("auth.passwordMismatchError"));
    (register ? onRegister : onLogin)({ email, password });
  };
  return (
    <main className="landing">
      <section className="landing-copy">
        <div className="brand">
          <span className="brand-mark">
            <QrCode size={25} />
          </span>
          <span>
            War<span>Q</span>
          </span>
        </div>
        <span className="eyebrow">
          <ShieldCheck size={14} /> {t("auth.eyebrow")}
        </span>
        <h1>
          {scan ? (
            t("auth.headlineScan")
          ) : (
            <>
              {t("auth.headlineStart")}
              <br />
              <i>{t("auth.headlineItalic")}</i>
            </>
          )}
        </h1>
        <p>
          {scan ? t("auth.subtextScan") : t("auth.subtext")}
        </p>
        <form className="auth-form" onSubmit={submit}>
          <div className="auth-mode">
            <button
              type="button"
              className={!register ? "active" : ""}
              onClick={() => setMode("login")}
            >
              {t("auth.signIn")}
            </button>
            <button
              type="button"
              className={register ? "active" : ""}
              onClick={() => setMode("register")}
            >
              {t("auth.createAccount")}
            </button>
          </div>
          <label>
            {t("auth.email")}
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            {t("auth.password")}
            <PasswordInput
              required
              autoComplete={register ? "new-password" : "current-password"}
              minLength={register ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {register && (
            <label>
              {t("auth.confirmPassword")}
              <PasswordInput
                required
                autoComplete="new-password"
                minLength="8"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
          )}
          <LoadingButton
            type="submit"
            className="primary-button auth-submit"
            busy={busy}
            keepLabel
          >
            {busy ? null : <KeyRound size={18} />}
            <span className="auth-submit-label">
              {register ? t("auth.signUpBtn") : t("auth.signInBtn")}
            </span>
          </LoadingButton>
          <div className="auth-links">
            <button
              type="button"
              className="text-button"
              onClick={() =>
                email
                  ? onForgot(email)
                  : setLocalError(t("auth.enterEmailFirst"))
              }
            >
              {t("auth.forgotPassword")}
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setMode(register ? "login" : "register")}
            >
              {register ? t("auth.alreadyRegistered") : t("auth.newToWarq")}
            </button>
          </div>
        </form>
        {(message || localError) && (
          <p
            className={
              typeof message === "object"
                ? message.type === "success"
                  ? "form-notice"
                  : "form-error"
                : String(message || localError).toLowerCase().includes("sent") ||
                  String(message || localError).toLowerCase().includes("success") ||
                  String(message || localError).toLowerCase().includes("verified")
                ? "form-notice"
                : "form-error"
            }
          >
            {typeof message === "object" ? message.message : message || localError}
          </p>
        )}
        <small className="auth-verify-hint">
          {t("auth.verifyHint")}
        </small>
      </section>
      <section className="landing-visual">
        <div className="hero-card">
          <div className="fake-qr">
            <QrCode size={70} />
          </div>
          <h3>{t("auth.smartWarrantyCard")}</h3>
          <p>{t("auth.scanToVerify")}</p>
        </div>
      </section>
    </main>
  );
}
function Verify({ user, busy, message, onResend, onCheck, onLogout }) {
  const { t } = useI18n();
  return (
    <main className="loading-screen">
      <section className="panel session-error">
        <div className="brand-mark">
          <ShieldCheck />
        </div>
        <h1>{t("auth.verifyEmailTitle")}</h1>
        <p>
          {t("auth.verifyEmailSentTo")} <strong>{user.email}</strong>.
        </p>
        <p style={{ fontSize: '13px', margin: '4px 0 16px', color: '#64748b' }}>
          {t("auth.verifySpamHint")}
        </p>
        <div className="session-error-actions">
          <button className="primary-button" onClick={onCheck} disabled={busy}>
            <CheckCircle2 /> {t("auth.iVerifiedBtn")}
          </button>
          <button
            className="secondary-button"
            onClick={onResend}
            disabled={busy}
          >
            {t("auth.resendEmailBtn")}
          </button>
          <button className="text-button" onClick={onLogout}>
            {t("auth.signOutBtn")}
          </button>
        </div>
        {message && (
          <p
            className={
              typeof message === "object"
                ? message.type === "success"
                  ? "form-notice"
                  : "form-error"
                : String(message).toLowerCase().includes("sent") ||
                  String(message).toLowerCase().includes("success") ||
                  String(message).toLowerCase().includes("verified")
                ? "form-notice"
                : "form-error"
            }
          >
            {typeof message === "object" ? message.message : message}
          </p>
        )}
      </section>
    </main>
  );
}
function UserAccessBadge({ user, detailed = false }) {
  if (user?.disabled) {
    return (
      <span className="access-badge danger">
        <XCircle size={14} />
        <span>{detailed ? "Account Disabled" : "Disabled"}</span>
      </span>
    );
  }
  if (user?.unlimitedAccess) {
    return (
      <span className="access-badge success">
        <Crown size={14} />
        <span>{detailed ? "Lifetime Unlimited Access" : "Unlimited"}</span>
      </span>
    );
  }
  if (user?.subscriptionEndsAt && new Date(user.subscriptionEndsAt).getTime() > Date.now()) {
    return (
      <span className="access-badge success">
        <CheckCircle2 size={14} />
        <span>{detailed ? `Active until ${dateTime(user.subscriptionEndsAt)}` : "Active"}</span>
      </span>
    );
  }
  return (
    <span className="access-badge warning">
      <XCircle size={14} />
      <span>{detailed ? "No Active Access" : "Inactive"}</span>
    </span>
  );
}

function UserAccessStatusCard({ user, onSubscribe, onRequestAccess, accessRequest, busy }) {
  const { t, formatDateWithDay, formatDuration } = useI18n();
  const isUnlimited = Boolean(user?.unlimitedAccess);
  const [liveExpired, setLiveExpired] = useState(false);
  const endsAt = user?.subscriptionEndsAt;

  const handleExpire = useCallback(() => {
    setLiveExpired(true);
  }, []);

  useEffect(() => {
    setLiveExpired(false);
  }, [endsAt, user?.subscriptionStatus]);

  const isActive = activeAccess(user) && !liveExpired;
  const isExpired = !isUnlimited && endsAt && (new Date(endsAt).getTime() <= Date.now() || liveExpired);

  let planTitle = t("access.noPlanTitle");
  if (isUnlimited) planTitle = t("access.unlimitedTitle");
  else if (user?.subscriptionPlanName) planTitle = user.subscriptionPlanName;
  else if (user?.subscriptionStatus === "active") planTitle = t("access.activeTitle");
  else if (user?.subscriptionStatus === "admin_granted") planTitle = t("access.adminGrantedTitle");

  return (
    <article className={`panel user-access-card ${isActive ? "active-access" : "expired-access"}`}>
      <div className="user-access-header">
        <div className="access-title-wrap">
          <span className={`access-icon-badge ${isActive ? "active" : "inactive"}`}>
            {isUnlimited || isActive ? <Crown size={22} /> : <AlertTriangle size={22} />}
          </span>
          <div>
            <span className="eyebrow">{t("access.eyebrow")}</span>
            <h2>{planTitle}</h2>
          </div>
        </div>
        <div className="access-status-indicator">
          {isActive ? (
            <span className="access-badge-live">
              <span className="pulse-dot"></span> {t("access.activeAccess")}
            </span>
          ) : isExpired ? (
            <span className="access-badge-expired">
              <AlertCircle size={14} /> {t("access.accessExpired")}
            </span>
          ) : (
            <span className="access-badge-inactive">{t("access.noActiveAccess")}</span>
          )}
        </div>
      </div>

      <div className="access-details-grid">
        <div className="access-detail-item">
          <span>{t("access.currentPlan")}</span>
          <strong>{planTitle}</strong>
        </div>

        <div className="access-detail-item">
          <span>{t("access.freeGranted")}</span>
          <strong>
            {user?.grantedFreeAccessDuration
              ? formatDuration(user.grantedFreeAccessDuration)
              : user?.accessDuration
                ? formatDuration(user.accessDuration)
                : t("access.nonePaidInactive")}
          </strong>
        </div>

        <div className="access-detail-item">
          <span>{t("access.grantedAt")}</span>
          <strong>{user?.accessStartAt ? formatDateWithDay(user.accessStartAt) : "—"}</strong>
        </div>

        <div className="access-detail-item">
          <span>{t("access.purchasedAt")}</span>
          <strong>{user?.subscriptionPurchasedAt ? formatDateWithDay(user.subscriptionPurchasedAt) : "—"}</strong>
        </div>

        <div className="access-detail-item">
          <span>{t("access.expiration")}</span>
          <strong>
            {isUnlimited
              ? t("access.neverExpires")
              : user?.subscriptionEndsAt
                ? formatDateWithDay(user.subscriptionEndsAt)
                : t("access.notSubscribed")}
          </strong>
        </div>

        <div className="access-detail-item countdown-item">
          <span>{t("access.remainingTime")}</span>
          <div className="countdown-value-wrap">
            {isUnlimited ? (
              <span className="pill success">{t("access.lifetimeUnlimited")}</span>
            ) : endsAt ? (
              <LiveAccessCountdown
                endsAt={endsAt}
                onExpire={handleExpire}
              />
            ) : (
              <span className="pill neutral">00:00:00</span>
            )}
          </div>
        </div>
      </div>

      {!isActive && (
        <div className="access-action-footer">
          <div className="access-notice">
            <p>{t("access.expiredNotice")}</p>
          </div>
          <div className="access-buttons">
            {onSubscribe && (
              <button type="button" className="primary-button" onClick={onSubscribe}>
                <Crown size={16} /> {t("access.choosePlan")}
              </button>
            )}
            {onRequestAccess && (
              <button
                type="button"
                className="secondary-button"
                disabled={busy || accessRequest?.status === "pending"}
                onClick={onRequestAccess}
              >
                {accessRequest?.status === "pending" ? t("access.freeAccessPending") : t("access.requestFreeAccess")}
              </button>
            )}
          </div>
          {onRequestAccess && (
            <div className={`access-request-note${accessRequest?.status ? ` is-${accessRequest.status}` : ""}`}>
              <Info size={15} />
              <p>
                {t("access.freeAccessHelp")}
                {accessRequest?.status === "pending" && ` ${t("access.freeAccessPendingNote")}`}
                {accessRequest?.status === "rejected" && ` ${t("access.freeAccessRejectedNote")}`}
              </p>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function Subscription({ user, accessRequest, onPay, onRequestAccess, busy }) {
  const [plan, setPlan] = useState("halfYearly");
  const [provider, setProvider] = useState("bkash");
  const selectedPlan = PLANS.find((p) => p.id === plan) || PLANS[1];

  return (
    <section className="page subscription-page">
      <div className="subscription-hero">
        <span className="eyebrow">
          <Crown size={15} /> WARQ ACCESS & SUBSCRIPTION
        </span>
        <h1>
          Run your warranties
          <br />
          <i>without paperwork.</i>
        </h1>
        <p>
          Subscribe to generate, download, print, activate, and manage smart QR warranty codes.
        </p>
      </div>

      <UserAccessStatusCard
        user={user}
        accessRequest={accessRequest}
        onRequestAccess={onRequestAccess}
        busy={busy}
      />

      <div className="pricing-grid">
        {PLANS.map((item) => {
          const isSelected = plan === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`price-card${isSelected ? " selected" : ""}${item.badge ? " has-plan-badge" : ""}`}
              onClick={() => setPlan(item.id)}
            >
              {item.badge ? (
                <span
                  className={`popular-badge${item.id === "yearly" ? " best-value" : ""}`}
                >
                  {item.badge}
                </span>
              ) : null}
              <div className="price-card-header">
                <span className="plan-name">{item.name}</span>
                {item.save && <span className="save-badge">{item.save}</span>}
              </div>
              <div className="price-amount">
                <span className="currency">BDT</span>
                <h2>{item.price}</h2>
              </div>
              <p className="plan-desc">{item.desc || "Full access to all QR & warranty tools"}</p>
              <div className="plan-check">
                <div className={`custom-radio ${isSelected ? "checked" : ""}`}>
                  {isSelected && <CheckCircle2 size={15} />}
                </div>
                <span>{isSelected ? "Selected Plan" : "Select Plan"}</span>
              </div>
            </button>
          );
        })}
      </div>

      <article className="panel payment-panel">
        <div className="payment-panel-header">
          <div>
            <h2>Payment Method</h2>
            <p>Select your payment wallet for instant account activation</p>
          </div>
          <span className="secure-badge">
            <ShieldCheck size={15} /> 256-bit Secure
          </span>
        </div>

        <PaymentProviderPicker provider={provider} onChange={setProvider} showGuide />

        <div className="order-summary-box">
          <div className="summary-row">
            <span>Selected Subscription</span>
            <strong>{selectedPlan.name} Access</strong>
          </div>
          <div className="summary-row">
            <span>Payment Method</span>
            <strong className="summary-provider-tag summary-provider-logo">
              <PaymentBrandLogo provider={provider} compact />
            </strong>
          </div>
          <div className="summary-divider"></div>
          <div className="summary-row total-row">
            <span>Total Payable Amount</span>
            <strong className="total-amount">BDT {selectedPlan.price}</strong>
          </div>
        </div>

        <LoadingButton
          className="primary-button payment-submit-button full"
          busy={busy}
          loadingText="Processing payment…"
          onClick={() => onPay({ packageId: plan, provider })}
        >
          <WalletCards size={18} />
          <span>Pay BDT {selectedPlan.price} with {provider === "bkash" ? "bKash" : "Nagad"}</span>
        </LoadingButton>

        <div className="payment-security-footer">
          <div className="security-item">
            <Zap size={13} />
            <span>Instant Auto-Activation</span>
          </div>
          <div className="security-dot">·</div>
          <div className="security-item">
            <ShieldCheck size={13} />
            <span>Official Gateway</span>
          </div>
          <div className="security-dot">·</div>
          <div className="security-item">
            <BadgeCheck size={13} />
            <span>Encrypted &amp; Safe</span>
          </div>
        </div>
      </article>
    </section>
  );
}

function ReturnSaleControls({ sale, onReturnSale, compact = false, actionClass }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const canReturn = sale?.status === "activated" && typeof onReturnSale === "function";
  if (sale?.status === "returned") return null;
  if (!canReturn) return null;
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await onReturnSale({ saleId: sale.id || sale.saleId, code: sale.code, reason: reason.trim() });
      setOpen(false);
      setReason("");
    } finally {
      setBusy(false);
    }
  };
  if (!open) {
    return (
      <div className={`return-sale-actions no-print${compact ? " return-sale-inline" : ""}`}>
        <button type="button" className={actionClass || "small-action danger-action"} onClick={() => setOpen(true)}>
          <RotateCcw size={12} /> {t("sales.markReturned")}
        </button>
      </div>
    );
  }
  return (
    <form className={`return-sale-panel no-print${compact ? " return-sale-panel-inline" : ""}`} onSubmit={submit}>
      <p>{t("sales.returnConfirmMsg")}</p>
      <label>
        {t("sales.returnReasonLabel")}
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={t("sales.returnPlaceholder")}
          maxLength={1000}
        />
      </label>
      <div className="return-sale-buttons">
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setOpen(false)}>
          {t("common.cancel")}
        </button>
        <button type="submit" className="primary-button" disabled={busy}>
          {busy ? t("sales.returning") : t("sales.confirmReturn")}
        </button>
      </div>
    </form>
  );
}

function saleStatusPill(sale, t = null) {
  const tr = t || ((k) => k);
  const isReturnedSale = sale.status === "returned";
  const isActivated = !isReturnedSale && (sale.status === "activated" || Boolean(sale.activatedAt));
  const isExpired = isActivated && sale.warrantyExpiresAt && new Date(sale.warrantyExpiresAt).getTime() <= Date.now();
  const hasWarranty = Boolean(sale.warrantyDuration);
  if (isReturnedSale) {
    return (
      <span className="pill danger">
        <RotateCcw size={12} /> {t ? tr("sales.warrantyVoidedPill") : "Returned · Warranty Voided"}
      </span>
    );
  }
  if (!isActivated) {
    return (
      <span className="pill warning">
        <Clock size={12} /> {t ? tr("sales.awaitingActivationPill") : "Awaiting Activation"}
      </span>
    );
  }
  if (!hasWarranty) return <span className="pill neutral">{t ? tr("common.noWarranty") : "No Warranty"}</span>;
  return isExpired ? (
    <span className="pill danger">
      <AlertTriangle size={12} /> {t ? tr("sales.warrantyExpiredPill") : "Warranty Expired"}
    </span>
  ) : (
    <span className="pill success">
      <CheckCircle2 size={12} /> {t ? tr("sales.activeWarrantyPill") : "Active Warranty"}
    </span>
  );
}

function Highlighted({ text, query, className }) {
  const segments = highlightSegments(text, query);
  return (
    <span className={className}>
      {segments.map((segment, index) =>
        segment.match ? (
          <mark className="search-hit" key={index}>{segment.text}</mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </span>
  );
}

function SaleRow({ sale, onReturnSale, query = "" }) {
  const { t, formatMoney, formatDateWithDay, formatDuration } = useI18n();
  const [copied, setCopied] = useState(false);
  const isReturnedSale = sale.status === "returned";
  const isActivated = !isReturnedSale && (sale.status === "activated" || Boolean(sale.activatedAt));
  const hasWarranty = Boolean(sale.warrantyDuration);

  const handleCopyCode = (e) => {
    e.stopPropagation();
    if (!sale.code) return;
    navigator.clipboard?.writeText(sale.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="sale-card-enhanced">
      <div className="sale-card-top">
        <div className="sale-qr-preview" title={`${sale.code || ""}`}>
          <QrImage code={sale.code} size={76} />
          <span>{t("sales.productQr")}</span>
        </div>
        <div className="sale-title-wrap">
          <div className="sale-title-row">
            <h3 className="sale-product-name"><Highlighted text={sale.productName} query={query} /></h3>
            <span className="sale-price-badge">
              {formatMoney(sale.actualPrice ?? sale.defaultPrice)}
            </span>
          </div>
          <div className="sale-meta-subrow">
            <button
              type="button"
              className={`sale-qr-id-copy-btn ${copied ? "is-copied" : ""}`}
              onClick={handleCopyCode}
              title={t("sales.copyQrTitle")}
            >
              <span>{sale.code}</span>
              {copied ? <Check size={11} color="#059669" /> : <Copy size={11} />}
            </button>
            {sale.serial ? <span className="sale-serial-badge">#{sale.serial}</span> : null}
            {saleStatusPill(sale, t)}
            <CategoryBadge category={sale.category} />
            {sale.customerName && (
              <span className="sale-customer-badge" title={t("sales.customerLabel")}>
                <UserRound size={12} /> <Highlighted text={sale.customerName} query={query} />
                {sale.customerPhone ? (
                  <a
                    href={`tel:${sale.customerPhone}`}
                    className="customer-phone-link"
                    onClick={(e) => e.stopPropagation()}
                    title={`${sale.customerPhone}`}
                  >
                    · {sale.customerPhone}
                  </a>
                ) : null}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="sale-details-grid">
        {sale.customerName && (
          <div className="sale-detail-col sale-detail-customer">
            <span className="detail-col-label">{t("sales.customerDetails")}</span>
            <strong className="detail-col-value">
              <Highlighted text={sale.customerName} query={query} />
              {sale.customerPhone ? (
                <a
                  href={`tel:${sale.customerPhone}`}
                  className="customer-phone-link"
                  title={`${sale.customerPhone}`}
                >
                  {" "}({sale.customerPhone})
                </a>
              ) : null}
            </strong>
          </div>
        )}

        <div className="sale-detail-col">
          <span className="detail-col-label">{t("sales.soldAt")}</span>
          <strong className="detail-col-value">{formatDateWithDay(sale.saleDate || sale.soldAt)}</strong>
        </div>

        <div className="sale-detail-col">
          <span className="detail-col-label">{t("sales.activationStatus")}</span>
          <strong className="detail-col-value">
            {isReturnedSale ? (
              <span className="status-highlight pending">
                <RotateCcw size={13} /> {t("common.returned")}
              </span>
            ) : isActivated ? (
              <span className="status-highlight active">
                <Check size={13} /> {t("sales.activated")}
              </span>
            ) : (
              <span className="status-highlight pending">
                <Clock size={13} /> {t("sales.awaiting")}
              </span>
            )}
          </strong>
        </div>

        <div className="sale-detail-col">
          <span className="detail-col-label">{t("sales.activatedAt")}</span>
          <strong className="detail-col-value">
            {sale.activatedAt ? formatDateWithDay(sale.activatedAt) : t("sales.notActivatedYet")}
          </strong>
        </div>

        <div className="sale-detail-col">
          <span className="detail-col-label">{t("sales.warrantyDuration")}</span>
          <strong className="detail-col-value">{formatDuration(sale.warrantyDuration)}</strong>
        </div>

        <div className="sale-detail-col">
          <span className="detail-col-label">{t("sales.expirationAt")}</span>
          <strong className="detail-col-value">
            {hasWarranty
              ? (sale.warrantyExpiresAt ? formatDateWithDay(sale.warrantyExpiresAt) : t("sales.startsOnActivation"))
              : t("common.noWarranty")}
          </strong>
        </div>

        <div className="sale-detail-col countdown-detail-col">
          <span className="detail-col-label">{t("sales.remainingWarranty")}</span>
          <div className="detail-col-timer">
            <LiveWarrantyTimer
              expiresAt={sale.warrantyExpiresAt}
              duration={sale.warrantyDuration}
              status={sale.status || (sale.activatedAt ? "activated" : "pending_activation")}
            />
          </div>
        </div>
        {isReturnedSale && (
          <div className="sale-detail-col sale-detail-returned">
            <span className="detail-col-label">{t("common.returned")}</span>
            <strong className="detail-col-value">
              {formatDateWithDay(sale.returnedAt)}
              {sale.returnReason ? ` · ${sale.returnReason}` : ""}
            </strong>
          </div>
        )}
      </div>
      <ReturnSaleControls sale={sale} onReturnSale={onReturnSale} />
    </div>
  );
}
function productQrStatus(unit, t) {
  if (isReturnedUnit(unit)) return { key: "returned", label: t("product.statusReturned"), cls: "returned" };
  if (isActivatedUnit(unit)) return { key: "activated", label: t("product.statusActivated"), cls: "activated" };
  if (isSoldUnit(unit)) return { key: "sold", label: t("product.statusSold"), cls: "sold" };
  return { key: "in-stock", label: t("product.statusInStock"), cls: "in-stock" };
}

function productSaleStatusKey(sale) {
  const state = warrantyStateOf(sale);
  if (state === "voided") return "returned";
  if (state === "active") return "active";
  if (state === "pending_activation") return "awaiting";
  if (state === "expired") return "expired";
  return "no_warranty";
}

function productMatchesQrStatus(unit, filter, t) {
  if (filter === "all") return true;
  const meta = productQrStatus(unit, t);
  if (filter === "in-stock") return meta.key === "in-stock";
  if (filter === "sold") return meta.key === "sold" || meta.key === "activated";
  if (filter === "active") return warrantyStateOf(unit) === "active";
  if (filter === "returned") return meta.key === "returned";
  return true;
}

function normalizeSpecifications(input) {
  let source = input;
  if (typeof source === "string") {
    const trimmed = source.trim();
    if (!trimmed || trimmed === "{}") return [];
    try {
      source = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!source || typeof source !== "object") return [];
  return Object.entries(source)
    .map(([label, value]) => [label, value == null ? "" : String(value).trim()])
    .filter(([, value]) => value && value !== "{}" && value !== "[object Object]");
}

function ProductAvatar({ src, name }) {
  const [failed, setFailed] = useState(false);
  const initial = String(name || "P").trim().charAt(0).toUpperCase() || "P";
  if (src && !failed) {
    return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
  }
  return <span className="pd-thumb-initial" aria-hidden="true">{initial}</span>;
}

function ProductDetailSkeleton({ lines = 5 }) {
  return (
    <div className="pd-skeleton" aria-hidden="true">
      {Array.from({ length: lines }).map((_, index) => (
        <div
          key={index}
          className={`pd-skeleton-line${index % 3 === 1 ? " medium" : index % 3 === 2 ? " short" : ""}`}
        />
      ))}
    </div>
  );
}

function EnrichedProductDetail({
  product,
  data,
  focusQrCode,
  onClose,
  onPrintSheets,
  onPrintSingle,
  onDownloadQrs,
  onDownloadSingle,
  onReturnSale,
  onOpenSales,
  loadingWorkspace = false,
  workspaceError = "",
  onRetryWorkspace,
}) {
  const { t, formatMoney, formatNumber, formatDate, formatDuration, formatCategory } = useI18n();

  const [qrQuery, setQrQuery] = useState("");
  const [qrStatusFilter, setQrStatusFilter] = useState("all");
  const [qrSort, setQrSort] = useState("serial");
  const [saleQuery, setSaleQuery] = useState("");
  const [saleStatusFilter, setSaleStatusFilter] = useState("all");
  const [saleSort, setSaleSort] = useState("newest");
  const [saleRange, setSaleRange] = useState(() => allTimeRange());
  const [copiedCode, setCopiedCode] = useState("");
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");

  const debouncedQrQuery = useDebouncedValue(qrQuery);
  const debouncedSaleQuery = useDebouncedValue(saleQuery);

  const overviewRef = useRef(null);
  const qrRef = useRef(null);
  const salesRef = useRef(null);
  const breakdownRef = useRef(null);

  const rawQrs = data?.qrs || [];
  const rawSales = data?.sales || [];

  const units = useMemo(() => unitsForProduct(rawQrs, product.id), [rawQrs, product.id]);
  const sales = useMemo(() => salesForProduct(rawSales, rawQrs, product.id), [rawSales, rawQrs, product.id]);
  const metrics = useMemo(() => computeProductMetrics({ product, units, sales }), [product, units, sales]);
  const breakdown = useMemo(() => salesProfitBreakdown(metrics), [metrics]);
  const hasUnitData = units.length > 0 || sales.length > 0;

  const focusedQr = useMemo(
    () =>
      focusQrCode
        ? units.find((qr) => qr.code === focusQrCode) || rawQrs.find((qr) => qr.code === focusQrCode) || null
        : null,
    [focusQrCode, units, rawQrs],
  );

  const loadingData = loadingWorkspace && !hasUnitData;
  const loadFailed = Boolean(workspaceError) && !hasUnitData;

  const kpi = hasUnitData
    ? metrics
    : {
        quantity: Number(product.quantity) || 0,
        sold: Number(product.sold) || 0,
        returned: Number(product.returned) || 0,
        inStock: Number(
          product.inStock != null
            ? product.inStock
            : Math.max(0, (Number(product.quantity) || 0) - (Number(product.sold) || 0) - (Number(product.returned) || 0)),
        ),
        activeWarranties: Number(product.activeWarranties) || 0,
        noWarranty: Number(product.noWarranty) || 0,
        revenue: Number(product.revenue) || 0,
        profit: Number(product.profit) || 0,
        netMargin: Number(product.revenue)
          ? Math.round(((Number(product.profit) || 0) / Number(product.revenue)) * 10000) / 100
          : 0,
      };

  const totalUnits = Math.max(0, Number(kpi.quantity) || 0);
  const soldUnits = Math.max(0, Number(kpi.sold) || 0);
  const returnedUnits = Math.max(0, Number(kpi.returned) || 0);
  const inStockUnits = Math.max(0, Number(kpi.inStock) || 0);
  const noWarrantyUnits = Math.max(0, Number(kpi.noWarranty) || 0);
  const activeWarrantyUnits = Math.max(0, Number(kpi.activeWarranties) || 0);
  const revenueValue = Number(kpi.revenue) || 0;
  const profitValue = Number(kpi.profit) || 0;
  const marginValue = Number(kpi.netMargin) || 0;
  const soldPct = totalUnits ? Math.min(100, Math.round((soldUnits / totalUnits) * 100)) : 0;

  const details = focusedQr || units[0] || product;
  const productIdLabel = product.productId || details?.productId || product.id || "—";
  const specifications = useMemo(() => normalizeSpecifications(details?.specifications || product.specifications), [details, product.specifications]);
  const productWarrantyDuration = warrantyDurationOf(product) || (units[0] ? warrantyDurationOf(units[0]) : null);
  const productWarrantyLabel = productWarrantyDuration ? formatDuration(productWarrantyDuration) : t("common.noWarranty");
  const productImage = product.productImageUrl || details?.productImageUrl || "";

  const qrStatusCounts = useMemo(() => {
    const counts = { all: units.length, "in-stock": 0, sold: 0, active: 0, returned: 0 };
    for (const unit of units) {
      const meta = productQrStatus(unit, t);
      if (meta.key === "in-stock") counts["in-stock"] += 1;
      if (meta.key === "sold" || meta.key === "activated") counts.sold += 1;
      if (meta.key === "returned") counts.returned += 1;
      else if (warrantyStateOf(unit) === "active") counts.active += 1;
    }
    return counts;
  }, [units, t]);

  const filteredQrs = useMemo(() => {
    const tokens = tokenize(debouncedQrQuery);
    let list = units.filter((unit) => productMatchesQrStatus(unit, qrStatusFilter, t));
    if (tokens.length) {
      list = list.filter((unit) =>
        matchesAllTokens(
          `${buildHaystack([unit.code, unit.serial, unit.customerName])} ${buildPhoneHaystack([unit.customerPhone])}`.trim(),
          tokens,
        ),
      );
    }
    const sorted = [...list];
    if (qrSort === "newest") {
      sorted.sort((a, b) => new Date(b.soldAt || b.activatedAt || 0) - new Date(a.soldAt || a.activatedAt || 0));
    } else if (qrSort === "oldest") {
      sorted.sort((a, b) => new Date(a.soldAt || a.activatedAt || 0) - new Date(b.soldAt || b.activatedAt || 0));
    } else if (qrSort === "status") {
      sorted.sort((a, b) => productQrStatus(a, t).label.localeCompare(productQrStatus(b, t).label));
    } else {
      sorted.sort((a, b) => (Number(a.serial) || 0) - (Number(b.serial) || 0) || String(a.code).localeCompare(String(b.code)));
    }
    return sorted;
  }, [units, debouncedQrQuery, qrStatusFilter, qrSort, t]);

  const pagedQrs = usePagedList(filteredQrs, 20);

  const saleBounds = useMemo(() => rangeDateBounds(saleRange), [saleRange]);
  const filteredSales = useMemo(() => {
    const tokens = tokenize(debouncedSaleQuery);
    const list = sales.filter((sale) => {
      if (saleStatusFilter !== "all" && productSaleStatusKey(sale) !== saleStatusFilter) return false;
      if (saleBounds.fromDate || saleBounds.toDate) {
        const day = dateInputValue(sale.saleDate || sale.soldAt);
        if (!day) return false;
        if (saleBounds.fromDate && day < saleBounds.fromDate) return false;
        if (saleBounds.toDate && day > saleBounds.toDate) return false;
      }
      if (tokens.length) {
        const text = buildHaystack([sale.code, sale.serial, sale.productName, sale.customerName, sale.status, sale.returnReason]);
        const phones = buildPhoneHaystack([sale.customerPhone]);
        if (!matchesAllTokens(`${text} ${phones}`.trim(), tokens)) return false;
      }
      return true;
    });
    const sorted = [...list];
    if (saleSort === "oldest") {
      sorted.sort((a, b) => new Date(a.saleDate || a.soldAt || 0) - new Date(b.saleDate || b.soldAt || 0));
    } else if (saleSort === "priceDesc") {
      sorted.sort((a, b) => saleRevenueOf(b) - saleRevenueOf(a));
    } else if (saleSort === "priceAsc") {
      sorted.sort((a, b) => saleRevenueOf(a) - saleRevenueOf(b));
    } else {
      sorted.sort((a, b) => new Date(b.saleDate || b.soldAt || 0) - new Date(a.saleDate || a.soldAt || 0));
    }
    return sorted;
  }, [sales, debouncedSaleQuery, saleStatusFilter, saleSort, saleBounds.fromDate, saleBounds.toDate]);

  const pagedSales = usePagedList(filteredSales, 10);
  const filteredSaleRevenue = useMemo(
    () => filteredSales.reduce((sum, sale) => sum + (isReturnedUnit(sale) ? 0 : saleRevenueOf(sale)), 0),
    [filteredSales],
  );
  const salesFiltered = Boolean(debouncedSaleQuery.trim() || saleStatusFilter !== "all" || saleRange.type !== "all");

  const copyQrCode = (code) => {
    if (!code) return;
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(""), 2000);
  };

  const scrollToSection = (key) => {
    const ref = key === "qr" ? qrRef : key === "sales" ? salesRef : overviewRef;
    setActiveSection(key);
    ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    if (!showBreakdown) return undefined;
    const handleClick = (event) => {
      if (breakdownRef.current && !breakdownRef.current.contains(event.target)) setShowBreakdown(false);
    };
    const handleKey = (event) => {
      if (event.key === "Escape") setShowBreakdown(false);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [showBreakdown]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const targets = [
      [overviewRef, "overview"],
      [qrRef, "qr"],
      [salesRef, "sales"],
    ].filter(([ref]) => ref.current);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.dataset?.pdSection) setActiveSection(visible[0].target.dataset.pdSection);
      },
      { rootMargin: "-84px 0px -55% 0px", threshold: [0.01, 0.2, 0.5] },
    );
    targets.forEach(([ref]) => observer.observe(ref.current));
    return () => observer.disconnect();
  }, [product.id, units.length, sales.length]);

  const defaultPrice = product.defaultPrice ?? details?.defaultPrice ?? null;
  const unitCost = resolveUnitCost({ product, units });
  const shopName = details?.shopName || product.shopName || "";
  const shopAddress = details?.shopAddress || product.shopAddress || "";
  const notes = details?.notes || product.notes || "";
  const qrSortOptions = [
    ["serial", "Serial"],
    ["newest", t("product.sortNewest")],
    ["oldest", t("product.sortOldest")],
    ["status", t("product.qrStatus")],
  ];
  const saleSortOptions = [
    ["newest", t("product.sortNewest")],
    ["oldest", t("product.sortOldest")],
    ["priceDesc", t("product.sortPriceHigh")],
    ["priceAsc", t("product.sortPriceLow")],
  ];
  const saleStatusOptions = [
    ["all", t("product.allStatuses")],
    ["active", t("sales.activeWarranty")],
    ["awaiting", t("sales.awaitingActivation")],
    ["expired", t("sales.warrantyExpired")],
    ["returned", t("sales.returnedOnly")],
    ["no_warranty", t("sales.noWarranty")],
  ];

  const infoItem = (label, value, { wide = false, mono = false } = {}) => (
    <div className={`pd-info-item${wide ? " wide" : ""}`} key={label}>
      <span className="pd-info-label">{label}</span>
      {value ? (
        <span className={`pd-info-value${mono ? " mono" : ""}`}>{value}</span>
      ) : (
        <span className="pd-info-value is-empty">—</span>
      )}
    </div>
  );

  return (
    <section className="page product-details-page">
      <header className="pd-header">
        <button type="button" className="pd-back" onClick={onClose}>
          <ArrowLeft size={16} /> {t("product.back")}
        </button>
        <div className="pd-header-main">
          <span className="pd-thumb">
            <ProductAvatar src={productImage} name={product.productName} />
          </span>
          <div className="pd-header-info">
            <h1 className="pd-title">{product.productName || t("product.infoName")}</h1>
            <p className="pd-subtitle">
              {[product.brandName, product.productModel].filter(Boolean).join(" · ") || categoryLabel(normalizeCategory(product.category))}
            </p>
            <div className="pd-badges">
              <CategoryBadge category={product.category} showGroup />
              <span className="pd-badge">
                <ShieldCheck size={12} /> {productWarrantyLabel}
              </span>
              <span className="pd-badge">{productIdLabel}</span>
            </div>
          </div>
        </div>
        <div className="pd-header-actions">
          {units.length > 0 ? (
            <>
              <button
                type="button"
                className="secondary-button"
                onClick={() =>
                  onPrintSheets
                    ? onPrintSheets(units, `WarQ Stickers - ${product.productName}`)
                    : printStickerSheets(units, `WarQ Stickers - ${product.productName}`)
                }
              >
                <Printer size={15} /> {t("product.printStickers")} ({formatNumber(units.length)})
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() =>
                  onDownloadQrs
                    ? onDownloadQrs(units, `WarQ_Stickers_${product.productName}`)
                    : downloadAllQrs(units, `WarQ_Stickers_${product.productName}`)
                }
              >
                <Download size={15} /> {t("product.downloadAll")} ({formatNumber(units.length)})
              </button>
            </>
          ) : null}
        </div>
      </header>

      {loadFailed ? (
        <article className="pd-card">
          <Empty
            Icon={AlertCircle}
            title={t("product.loadError")}
            text={workspaceError || t("product.loadErrorText")}
            actionLabel={t("product.retry")}
            onAction={onRetryWorkspace}
          />
        </article>
      ) : (
        <>
          <nav className="pd-nav" aria-label={t("product.eyebrow")}>
            <div className="pd-nav-inner">
              {[
                ["overview", t("product.navOverview"), Info],
                ["qr", t("product.navQr"), QrCode],
                ["sales", t("product.navSales"), Receipt],
              ].map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  className={`pd-nav-btn${activeSection === key ? " is-active" : ""}`}
                  aria-current={activeSection === key ? "true" : undefined}
                  onClick={() => scrollToSection(key)}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
          </nav>

          <section className="pd-section" ref={overviewRef} data-pd-section="overview" aria-labelledby="pd-overview-title">
            <h2 className="pd-section-title" id="pd-overview-title">{t("product.navOverview")}</h2>
            <div className="pd-kpi-grid">
              <article className="pd-kpi">
                <div className="pd-kpi-head">
                  <span className="pd-kpi-icon"><TrendingUp size={15} /></span>
                  <span className="pd-kpi-label">{t("product.revenue")}</span>
                </div>
                <div className="pd-kpi-value">{formatMoney(revenueValue)}</div>
              </article>
              <article className="pd-kpi">
                <div className="pd-kpi-head">
                  <span className="pd-kpi-icon"><CircleDollarSign size={15} /></span>
                  <span className="pd-kpi-label">{t("product.profit")}</span>
                </div>
                <div className={`pd-kpi-value${profitValue < 0 ? " is-negative" : ""}`}>{formatMoney(profitValue)}</div>
                <div className="pd-kpi-note">
                  <span className="pd-breakdown-wrap" ref={breakdownRef}>
                    <button
                      type="button"
                      className="pd-profit-toggle"
                      onClick={() => setShowBreakdown((value) => !value)}
                      aria-expanded={showBreakdown}
                    >
                      <Percent size={12} /> {t("product.marginNote", { margin: formatNumber(marginValue, { maximumFractionDigits: 1 }) })}
                    </button>
                    {showBreakdown ? (
                      <div className="pd-breakdown" role="dialog" aria-label={t("product.profitBreakdown")}>
                        <p className="pd-breakdown-title">{t("product.profitBreakdown")}</p>
                        <div className="pd-breakdown-row"><span>{t("product.bdRevenue")}</span><strong>{formatMoney(breakdown.revenue)}</strong></div>
                        <div className="pd-breakdown-row"><span>{t("product.bdGoodsCost")}</span><strong>− {formatMoney(breakdown.goodsCost)}</strong></div>
                        <div className="pd-breakdown-row"><span>{t("product.bdOperatingCost")}</span><strong>− {formatMoney(breakdown.operatingCost)}</strong></div>
                        <div className="pd-breakdown-row is-total"><span>{t("product.bdNetProfit")}</span><strong>{formatMoney(breakdown.netProfit)}</strong></div>
                        <div className="pd-breakdown-row is-muted"><span>{t("product.bdGrossProfit")}</span><strong>{formatMoney(breakdown.grossProfit)}</strong></div>
                        <div className="pd-breakdown-row is-muted"><span>{t("product.bdNetMargin")}</span><strong>{formatNumber(breakdown.netMargin, { maximumFractionDigits: 1 })}%</strong></div>
                        <div className="pd-breakdown-row is-muted"><span>{t("product.bdDiscounts")}</span><strong>− {formatMoney(breakdown.discounts)}</strong></div>
                        <div className="pd-breakdown-row is-muted"><span>{t("product.bdRefunds")}</span><strong>− {formatMoney(breakdown.refunds)}</strong></div>
                        <div className="pd-breakdown-row is-muted"><span>{t("product.bdUnitsSold")}</span><strong>{formatNumber(breakdown.unitsSold)}</strong></div>
                        <div className="pd-breakdown-row is-muted"><span>{t("product.bdReturns")}</span><strong>{formatNumber(breakdown.returnsCount)}</strong></div>
                        <p className="pd-breakdown-note">{t("product.bdNote")}</p>
                      </div>
                    ) : null}
                  </span>
                </div>
              </article>
              <article className="pd-kpi">
                <div className="pd-kpi-head">
                  <span className="pd-kpi-icon"><ShoppingBag size={15} /></span>
                  <span className="pd-kpi-label">{t("product.sold")}</span>
                </div>
                <div className="pd-kpi-value">{formatNumber(soldUnits)}</div>
              </article>
              <article className="pd-kpi">
                <div className="pd-kpi-head">
                  <span className="pd-kpi-icon"><Boxes size={15} /></span>
                  <span className="pd-kpi-label">{t("product.inStock")}</span>
                </div>
                <div className="pd-kpi-value">{formatNumber(inStockUnits)}</div>
              </article>
              <article className="pd-kpi">
                <div className="pd-kpi-head">
                  <span className="pd-kpi-icon"><BadgeCheck size={15} /></span>
                  <span className="pd-kpi-label">{t("product.activeWarranties")}</span>
                </div>
                <div className="pd-kpi-value">{formatNumber(activeWarrantyUnits)}</div>
              </article>
              <article className="pd-kpi">
                <div className="pd-kpi-head">
                  <span className="pd-kpi-icon"><RotateCcw size={15} /></span>
                  <span className="pd-kpi-label">{t("product.returned")}</span>
                </div>
                <div className="pd-kpi-value">{formatNumber(returnedUnits)}</div>
              </article>
              <article className="pd-kpi">
                <div className="pd-kpi-head">
                  <span className="pd-kpi-icon"><QrCode size={15} /></span>
                  <span className="pd-kpi-label">{t("product.noWarranty")}</span>
                </div>
                <div className="pd-kpi-value">{formatNumber(noWarrantyUnits)}</div>
              </article>
            </div>

            <article className="pd-stock">
              <div className="pd-stock-head">
                <strong>{t("product.stockTitle")}</strong>
                <span>{t("product.stockSubtitle", { available: formatNumber(inStockUnits), total: formatNumber(totalUnits) })}</span>
              </div>
              <div className="pd-stock-bar" role="img" aria-label={t("product.stockSubtitle", { available: inStockUnits, total: totalUnits })}>
                <span style={{ width: `${soldPct}%` }} />
              </div>
              <div className="pd-stock-legend">
                <span className="pd-stock-item"><span className="pd-dot stock" aria-hidden="true" /> {t("product.stockLegendInStock")} <strong>{formatNumber(inStockUnits)}</strong></span>
                <span className="pd-stock-item"><span className="pd-dot sold" aria-hidden="true" /> {t("product.stockLegendSold")} <strong>{formatNumber(soldUnits)}</strong></span>
                <span className="pd-stock-item"><span className="pd-dot returned" aria-hidden="true" /> {t("product.stockLegendReturned")} <strong>{formatNumber(returnedUnits)}</strong></span>
              </div>
            </article>

            <article className="pd-card">
              <div className="pd-card-head">
                <div>
                  <span className="pd-section-title">{t("product.infoTitle")}</span>
                  <h2>{product.productName || t("product.infoName")}</h2>
                  <small>{t("product.infoSubtitle")}</small>
                </div>
              </div>
              <div className="pd-info-grid">
                {infoItem(t("product.infoProductId"), productIdLabel, { mono: true })}
                {infoItem(t("product.infoName"), product.productName)}
                {infoItem(t("product.infoBrand"), product.brandName)}
                {infoItem(t("product.infoModel"), product.productModel)}
                {infoItem(t("product.infoCategory"), formatCategory(normalizeCategory(product.category)))}
                {infoItem(t("product.infoShop"), shopName)}
                {infoItem(t("product.infoShopAddress"), shopAddress, { wide: true })}
                {infoItem(t("product.infoPrice"), defaultPrice != null ? formatMoney(defaultPrice) : "")}
                {infoItem(t("product.infoCost"), unitCost != null ? formatMoney(unitCost) : "")}
                {infoItem(t("product.infoWarranty"), productWarrantyDuration ? productWarrantyLabel : "")}
                {infoItem(t("product.infoNotes"), notes, { wide: true })}
              </div>
              {specifications.length ? (
                <div className="pd-spec-list">
                  {specifications.map(([label, value]) => (
                    <span className="pd-spec" key={label}><b>{label}</b> {value}</span>
                  ))}
                </div>
              ) : null}
            </article>
          </section>

          <section className="pd-section" ref={qrRef} data-pd-section="qr" aria-labelledby="pd-qr-title">
            <h2 className="pd-section-title" id="pd-qr-title">{t("product.qrTitle")}</h2>
            <article className="pd-card">
              <div className="pd-card-head">
                <div>
                  <h2>{product.productName || t("product.qrTitle")}</h2>
                  <small>{t("product.qrSubtitle", { count: formatNumber(units.length) })}</small>
                </div>
              </div>

              {units.length > 0 ? (
                <>
                  <div className="pd-toolbar">
                    <SearchBar
                      value={qrQuery}
                      onChange={setQrQuery}
                      placeholder={t("product.qrSearch")}
                      label={t("product.qrTitle")}
                      fieldClass=""
                    />
                    <div className="pd-toolbar-filters">
                      {[
                        ["all", `${t("common.all")} (${formatNumber(qrStatusCounts.all)})`],
                        ["in-stock", `${t("product.statusInStock")} (${formatNumber(qrStatusCounts["in-stock"])})`],
                        ["sold", `${t("product.sold")} (${formatNumber(qrStatusCounts.sold)})`],
                        ["active", `${t("sales.activeWarranty")} (${formatNumber(qrStatusCounts.active)})`],
                        ["returned", `${t("product.statusReturned")} (${formatNumber(qrStatusCounts.returned)})`],
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={`pd-chip${qrStatusFilter === key ? " is-active" : ""}`}
                          aria-pressed={qrStatusFilter === key}
                          onClick={() => setQrStatusFilter(key)}
                        >
                          {label}
                        </button>
                      ))}
                      <DataToolbarSelect
                        label={t("product.sortLabel")}
                        value={qrSort}
                        onChange={setQrSort}
                        options={qrSortOptions}
                      />
                    </div>
                  </div>

                  {loadingData ? (
                    <ProductDetailSkeleton lines={5} />
                  ) : pagedQrs.slice.length ? (
                    <>
                      <div className="pd-qr-list" role="list">
                        {pagedQrs.slice.map((qr) => {
                          const status = productQrStatus(qr, t);
                          const expiry = warrantyExpiryOf(qr);
                          const soldDate = qr.soldAt || qr.activatedAt || qr.saleDate;
                          return (
                            <div
                              className={`pd-qr-row${focusedQr?.code === qr.code ? " is-focused" : ""}`}
                              key={qr.id || qr.code}
                              role="listitem"
                            >
                              <span className="pd-qr-thumb">
                                <QrImage code={qr.code} size={44} />
                              </span>
                              <span className="pd-qr-main">
                                <span className="pd-qr-code-row">
                                  <span className="pd-qr-code">{qr.code}</span>
                                  <button
                                    type="button"
                                    className="pd-icon-btn"
                                    onClick={() => copyQrCode(qr.code)}
                                    title={t("product.qrCopy")}
                                    aria-label={t("product.qrCopy")}
                                  >
                                    {copiedCode === qr.code ? <Check size={12} color="#0f9d76" /> : <Copy size={12} />}
                                  </button>
                                </span>
                                <span className="pd-qr-sub">
                                  {qr.serial ? `#${qr.serial}` : "—"} · {warrantyDurationOf(qr) ? formatDuration(warrantyDurationOf(qr)) : t("common.noWarranty")}
                                </span>
                                <span className={`pd-status-pill ${status.cls}`}>{status.label}</span>
                              </span>
                              <span className="pd-qr-customer">
                                <strong>{qr.customerName || "—"}</strong>
                                {qr.customerPhone ? (
                                  <a href={`tel:${qr.customerPhone}`} onClick={(event) => event.stopPropagation()}>{qr.customerPhone}</a>
                                ) : (
                                  <span>—</span>
                                )}
                              </span>
                              <span className="pd-qr-dates">
                                <span><b>{t("product.qrSoldDate")}</b> {soldDate ? formatDate(soldDate) : "—"}</span>
                                <span><b>{t("product.qrExpiry")}</b> {expiry ? formatDate(expiry) : "—"}</span>
                              </span>
                              <span className="pd-qr-actions">
                                <button
                                  type="button"
                                  className="pd-icon-btn"
                                  onClick={() => (onPrintSingle ? onPrintSingle(qr) : printSingleQr(qr))}
                                  title={t("product.qrPrint")}
                                  aria-label={t("product.qrPrint")}
                                >
                                  <Printer size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="pd-icon-btn"
                                  onClick={() => (onDownloadSingle ? onDownloadSingle(qr) : downloadQr(qr.code, qr.productName, qr.serial))}
                                  title={t("product.qrDownload")}
                                  aria-label={t("product.qrDownload")}
                                >
                                  <Download size={13} />
                                </button>
                                <ReturnSaleControls
                                  compact
                                  sale={{ id: qr.saleId, code: qr.code, status: qr.status }}
                                  onReturnSale={onReturnSale}
                                />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <Pagination
                        page={pagedQrs.page}
                        pageCount={pagedQrs.pageCount}
                        total={pagedQrs.total}
                        pageSize={20}
                        start={pagedQrs.start}
                        onPage={pagedQrs.setPage}
                        itemLabel={t("product.qrTitle")}
                      />
                    </>
                  ) : (
                    <Empty
                      Icon={Search}
                      title={t("product.qrNoMatch")}
                      text={t("product.qrNoMatchText")}
                    />
                  )}
                </>
              ) : loadingData ? (
                <ProductDetailSkeleton lines={4} />
              ) : (
                <Empty
                  Icon={QrCode}
                  title={t("product.qrEmpty")}
                  text={t("product.qrEmptyText")}
                />
              )}
            </article>
          </section>

          <section className="pd-section" ref={salesRef} data-pd-section="sales" aria-labelledby="pd-sales-title">
            <h2 className="pd-section-title" id="pd-sales-title">{t("product.salesTitle")}</h2>
            <article className="pd-card">
              <div className="pd-card-head">
                <div>
                  <h2>{t("product.salesTitle")}</h2>
                  <small>
                    {t("product.salesSubtitle", {
                      count: formatNumber(sales.length),
                      revenue: formatMoney(metrics.revenue || Number(product.revenue) || 0),
                    })}
                  </small>
                </div>
                {onOpenSales ? (
                  <button type="button" className="text-button" onClick={() => onOpenSales(product.productName)}>
                    {t("product.salesOpen")} →
                  </button>
                ) : null}
              </div>

              {sales.length > 0 ? (
                <>
                  <div className="pd-toolbar">
                    <SearchBar
                      value={saleQuery}
                      onChange={setSaleQuery}
                      placeholder={t("product.salesSearch")}
                      label={t("product.salesTitle")}
                      fieldClass=""
                    />
                    <div className="pd-toolbar-filters">
                      <DataToolbarSelect
                        label={t("product.statusLabel")}
                        value={saleStatusFilter}
                        onChange={setSaleStatusFilter}
                        options={saleStatusOptions}
                      />
                      <DateRangeFilter value={saleRange} onChange={setSaleRange} label={t("searchFilters.dateRange")} />
                      <DataToolbarSelect
                        label={t("product.sortLabel")}
                        value={saleSort}
                        onChange={setSaleSort}
                        options={saleSortOptions}
                      />
                    </div>
                  </div>
                  {salesFiltered ? (
                    <p className="pd-filtered-total" aria-live="polite">
                      {t("product.showingFiltered", {
                        count: formatNumber(filteredSales.length),
                        revenue: formatMoney(filteredSaleRevenue),
                      })}
                    </p>
                  ) : null}

                  {loadingData ? (
                    <ProductDetailSkeleton lines={5} />
                  ) : filteredSales.length ? (
                    <>
                      <div className="pd-sale-list">
                        {pagedSales.slice.map((sale) => (
                          <div className="pd-sale-item" key={sale.id}>
                            <SaleRow sale={sale} onReturnSale={onReturnSale} query={debouncedSaleQuery} />
                          </div>
                        ))}
                      </div>
                      <Pagination
                        page={pagedSales.page}
                        pageCount={pagedSales.pageCount}
                        total={pagedSales.total}
                        pageSize={10}
                        start={pagedSales.start}
                        onPage={pagedSales.setPage}
                        itemLabel={t("product.salesTitle")}
                      />
                    </>
                  ) : (
                    <Empty
                      Icon={Search}
                      title={t("product.salesNoMatch")}
                      text={t("product.salesNoMatchText")}
                    />
                  )}
                </>
              ) : loadingData ? (
                <ProductDetailSkeleton lines={4} />
              ) : (
                <Empty
                  Icon={ShoppingBag}
                  title={t("product.salesEmpty")}
                  text={t("product.salesEmptyText")}
                />
              )}
            </article>
          </section>
        </>
      )}
    </section>
  );
}

function readProductImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error("Choose an image file first."));
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      return reject(new Error("Upload a PNG, JPEG or WebP image."));
    }
    if (file.size > 6 * 1024 * 1024) {
      return reject(new Error("The image is too large. Choose an image under 6 MB."));
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("The image could not be read. Please try another file."));
    reader.readAsDataURL(file);
  });
}

function RequestForm({ data, onCreate, busy }) {
  const fresh = () => ({
    productName: "",
    productModel: "",
    brandName: "",
    category: "general_retail",
    productDescription: "",
    productImageDataUrl: "",
    productImageUrl: "",
    quantity: 1,
    defaultPrice: "",
    costPrice: "",
    notes: "",
    warrantyDuration: {
      months: "",
      days: "",
      hours: "",
      minutes: "",
      seconds: "",
    },
  });
  const [shopName, setShopName] = useState(data.user?.shopName || ""),
    [shopAddress, setShopAddress] = useState(data.user?.shopAddress || ""),
    [items, setItems] = useState([fresh()]);
  const [fulfillment, setFulfillment] = useState('digital');
  const [imageError, setImageError] = useState("");
  const rate = data.pricing?.perStickerPrice || 50 / 300;
  const count = items.reduce(
    (sum, item) => sum + Math.max(0, Number(item.quantity || 0)),
    0,
  );
  const stickerSubtotal = count * rate;
  const deliveryChargeRate = Math.max(0, Number(data.pricing?.deliveryCharge) || 0);
  const deliveryCharge = fulfillment === 'physical' ? deliveryChargeRate : 0;
  const total = stickerSubtotal + deliveryCharge;
  const update = (index, updateValue) =>
    setItems(
      items.map((item, i) =>
        i === index ? { ...item, ...updateValue } : item,
      ),
    );
  const applyImageFile = async (index, file) => {
    if (!file) return;
    try {
      const dataUrl = await readProductImageFile(file);
      update(index, { productImageDataUrl: dataUrl, productImageUrl: "" });
      setImageError("");
    } catch (error) {
      setImageError(error.message);
    }
  };
  const submit = async (event) => {
    event.preventDefault();
    const first = items[0] || {};
    await onCreate({
      shopName,
      shopAddress,
      products: items,
      fulfillment,
      ...(first.productImageDataUrl ? { productImageDataUrl: first.productImageDataUrl } : {}),
      ...(!first.productImageDataUrl && first.productImageUrl ? { productImageUrl: first.productImageUrl } : {}),
    });
    setShopName("");
    setShopAddress("");
    setItems([fresh()]);
    setFulfillment('digital');
    setImageError("");
  };
  return (
    <form className="panel request-form" onSubmit={submit}>
      <div className="form-heading">
        <PackagePlus />
        <div>
          <h2>Product-model QR request</h2>
          <p>Product name, model, and company/brand are required. The model becomes the folder name.</p>
        </div>
      </div>
      <div className="form-grid">
        <label>
          Shop name *
          <input
            required
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
          />
        </label>
        <label>
          Shop address *
          <input
            required
            value={shopAddress}
            onChange={(e) => setShopAddress(e.target.value)}
          />
        </label>
      </div>
      <fieldset className='fulfillment-picker'>
        <legend>How would you like to receive the QR stickers?</legend>
        <label className={fulfillment === 'digital' ? 'selected' : ''}>
          <input type='radio' name='fulfillment' checked={fulfillment === 'digital'} onChange={() => setFulfillment('digital')} />
          <span><Download /> Digital sheets</span>
          <small>Generate now, then download or print your QR sticker sheets.</small>
        </label>
        <label className={fulfillment === 'physical' ? 'selected' : ''}>
          <input type='radio' name='fulfillment' checked={fulfillment === 'physical'} onChange={() => setFulfillment('physical')} />
          <span><PackagePlus /> Physical sticker delivery</span>
          <small>Pay for stickers plus the fixed BDT {money(deliveryChargeRate)} delivery charge.</small>
        </label>
      </fieldset>
      {items.map((item, index) => (
        <fieldset className="product-editor" key={index}>
          <legend>Product {index + 1}</legend>
          <div className="form-grid">
            <label>
              Product name *
              <input
                required
                value={item.productName}
                onChange={(e) => update(index, { productName: e.target.value })}
              />
            </label>
            <label>
              Product model *
              <input required placeholder="e.g. USB 2.0" value={item.productModel} onChange={(e) => update(index, { productModel: e.target.value })} />
            </label>
            <label>
              Company / brand name *
              <input required placeholder="e.g. Xiaomi" value={item.brandName} onChange={(e) => update(index, { brandName: e.target.value })} />
            </label>
            <div className="wide category-picker">
              <div className="category-picker-head">
                <span className="preset-label">Product category</span>
                <small>Used for reports, stock suggestions and the customer scan page.</small>
              </div>
              <CategoryPicker
                value={item.category}
                onChange={(category) => update(index, { category })}
                description={item.productDescription || ""}
                onDescriptionChange={(productDescription) => update(index, { productDescription })}
              />
            </div>
            <div className="wide product-image-picker">
              <div className="product-image-picker-head">
                <span className="preset-label">
                  Product image <span className="optional-badge">Optional</span>
                </span>
                <small>Shown as the folder thumbnail and on the customer scan page.</small>
              </div>
              {(item.productImageDataUrl || item.productImageUrl) ? (
                <div className="product-image-card">
                  <div className="product-image-card-media">
                    <img src={item.productImageDataUrl || item.productImageUrl} alt={`${item.productName || "Product"} preview`} />
                  </div>
                  <div className="product-image-card-body">
                    <div className="product-image-card-copy">
                      <strong>Image selected</strong>
                      <p>This photo stays linked to the product folder and every QR code inside it.</p>
                    </div>
                    <div className="product-image-card-actions">
                      <label className="upload-action upload-action-primary">
                        <RefreshCcw size={14} /> Replace photo
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          hidden
                          onChange={async (event) => {
                            await applyImageFile(index, event.target.files?.[0]);
                            event.target.value = "";
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className="upload-action upload-action-ghost"
                        onClick={() => update(index, { productImageDataUrl: "", productImageUrl: "" })}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <label
                  className="product-image-dropzone"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={async (event) => {
                    event.preventDefault();
                    await applyImageFile(index, event.dataTransfer.files?.[0]);
                  }}
                >
                  <span className="product-image-dropzone-icon"><ImagePlus size={24} /></span>
                  <span className="product-image-dropzone-text">
                    <strong>Upload a product photo</strong>
                    <small>Drag and drop here, or browse. PNG, JPG or WebP up to 6 MB.</small>
                  </span>
                  <span className="upload-action upload-action-primary">Choose image</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={async (event) => {
                      await applyImageFile(index, event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
              )}
              <small className="product-image-note">
                No photo? WarQ tries to find the official product image automatically, then falls back to a neutral folder icon.
              </small>
              {imageError && <small className="field-error">{imageError}</small>}
            </div>
            <label>
              QR quantity *
              <input
                required
                type="number"
                min="1"
                value={item.quantity}
                onChange={(e) => update(index, { quantity: e.target.value })}
              />
            </label>
            <label>
              Sale price (optional)
              <input
                type="number"
                min="0"
                value={item.defaultPrice}
                onChange={(e) =>
                  update(index, { defaultPrice: e.target.value })
                }
              />
            </label>
            <label>
              Unit cost (optional, for profit)
              <input
                type="number"
                min="0"
                value={item.costPrice}
                onChange={(e) => update(index, { costPrice: e.target.value })}
              />
            </label>
            <div className="wide warranty-preset-row">
              <span className="preset-label">Quick Warranty Presets:</span>
              <div className="preset-chips">
                {[
                  ["No Warranty", { months: "", days: "", hours: "", minutes: "", seconds: "" }],
                  ["1 Month", { months: "1", days: "", hours: "", minutes: "", seconds: "" }],
                  ["3 Months", { months: "3", days: "", hours: "", minutes: "", seconds: "" }],
                  ["6 Months", { months: "6", days: "", hours: "", minutes: "", seconds: "" }],
                  ["1 Year", { months: "12", days: "", hours: "", minutes: "", seconds: "" }],
                  ["2 Years", { months: "24", days: "", hours: "", minutes: "", seconds: "" }],
                ].map(([presetLabel, presetVal]) => (
                  <button
                    key={presetLabel}
                    type="button"
                    className="warranty-preset-chip"
                    onClick={() => update(index, { warrantyDuration: presetVal })}
                  >
                    {presetLabel}
                  </button>
                ))}
              </div>
            </div>
            {Object.keys(item.warrantyDuration).map((key) => (
              <label key={key}>
                Warranty {key}
                <input
                  type="number"
                  min="0"
                  value={item.warrantyDuration[key]}
                  onChange={(e) =>
                    update(index, {
                      warrantyDuration: {
                        ...item.warrantyDuration,
                        [key]: e.target.value,
                      },
                    })
                  }
                />
              </label>
            ))}
            <label className="wide">
              Product notes (optional)
              <textarea
                value={item.notes}
                onChange={(e) => update(index, { notes: e.target.value })}
              />
            </label>
          </div>
          {items.length > 1 && (
            <button
              type="button"
              className="text-button"
              onClick={() => setItems(items.filter((_, i) => i !== index))}
            >
              Remove product
            </button>
          )}
        </fieldset>
      ))}
      <div className="request-total">
        <div>
          <span>
            {count} QR codes · folder: {items[0]?.productModel || "Product model"}
          </span>
          {fulfillment === "physical" ? (
            <>
              <strong>BDT {money(total)}</strong>
              <small>Stickers: BDT {money(stickerSubtotal)} / Delivery: BDT {money(deliveryCharge)}</small>
            </>
          ) : (
            <small className="request-digital-note">
              Digital delivery — no payment required. Your printable sheets are generated automatically.
            </small>
          )}
        </div>
        <LoadingButton type="submit" busy={busy} loadingText="Submitting request…">
          Submit request
        </LoadingButton>
      </div>
    </form>
  );
}
function Requests({ data, onCreate, onPay, onUpgrade, onPrintSheets, onDownloadQrs, onDelete, busy, loadingWorkspace = false }) {
  const { t, formatMoney, formatNumber, formatDuration } = useI18n();
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState('bkash');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [requestQuery, setRequestQuery] = useState("");
  const [requestStatus, setRequestStatus] = useState("all");
  const rate = data.pricing?.perStickerPrice || 50 / 300;
  const packSize = Math.max(1, Number(data.pricing?.stickerPackSize) || 300);
  const packPrice = Math.max(0, Number(data.pricing?.stickerPackPrice) || 0);
  const deliveryCharge = Math.max(0, Number(data.pricing?.deliveryCharge) || 0);
  const requests = data.requests || [];
  const requestStatusOptions = useMemo(() => {
    const seen = new Set();
    for (const item of requests) if (item.status) seen.add(String(item.status));
    return [
      ["all", t("sales.allStatuses")],
      ...[...seen].sort().map((status) => [status, status]),
    ];
  }, [requests, t]);
  const visibleRequests = useMemo(() => {
    const tokens = tokenize(requestQuery);
    return requests.filter((item) => {
      if (requestStatus !== "all" && String(item.status) !== requestStatus) return false;
      if (!tokens.length) return true;
      const products = (item.products || []).map((product) => product.productName);
      return matchesAllTokens(
        buildHaystack([
          item.id,
          item.shopName,
          item.shopAddress,
          item.status,
          item.paymentStatus,
          item.deliveryStatus,
          item.fulfillment,
          products,
        ]),
        tokens,
      );
    });
  }, [requests, requestQuery, requestStatus]);
  const hasRequestFilters = Boolean(requestQuery.trim()) || requestStatus !== "all";
  return (
    <section className="page">
      <div className="page-title row-title">
        <div>
          <span className="eyebrow">{t("requests.eyebrow")}</span>
          <h1>{t("requests.title")}</h1>
          <p>{t("requests.subtitle")}</p>
        </div>
        <button className="primary-button" onClick={() => setOpen(!open)}>
          <PackagePlus /> {t("requests.newRequest")}
        </button>
      </div>
      {open && (
        <RequestForm
          data={data}
          onCreate={async (form) => {
            await onCreate(form);
            setOpen(false);
          }}
          busy={busy}
        />
      )}
      {requests.length > 0 && (
        <FilterBar className="request-toolbar">
          <SearchBar
            value={requestQuery}
            onChange={setRequestQuery}
            placeholder={t("requests.searchPlaceholder")}
            label={t("common.search")}
            resultsText={hasRequestFilters ? t("searchFilters.matchesCount", { count: formatNumber(visibleRequests.length) }) : ""}
          />
          <DataToolbarSelect
            label={t("sales.statusLabel")}
            value={requestStatus}
            onChange={setRequestStatus}
            options={requestStatusOptions}
          />
        </FilterBar>
      )}
      <div className="request-list">
        {loadingWorkspace && !requests.length ? (
          <article className="panel" style={{ padding: "28px", textAlign: "center" }}>
            <LoaderCircle className="spin" size={24} style={{ color: "#0f766e" }} />
            <p style={{ margin: "10px 0 0", color: "#64748b" }}>{t("common.loadingWorkspace")}</p>
          </article>
        ) : visibleRequests.length ? (
          visibleRequests.map((item) => (
            <article className="panel request-card" key={item.id}>
              <div className="request-icon">
                <QrCode />
              </div>
              <div>
                <h2>
                  {formatNumber(item.productCount)} · {formatNumber(item.totalQrCodes)} QR
                </h2>
                <p>
                  {item.shopName} · {item.shopAddress}
                </p>
                <small>
                  {item.products
                    ?.map(
                      (product) =>
                        `${product.productName} (${formatDuration(product.warrantyDuration)})`,
                    )
                    .join(" · ")}
                </small>
                {(() => {
                  const keys = [...new Set((item.products || []).map((product) => normalizeCategory(product?.category)))];
                  if (!keys.length) return null;
                  return (
                    <div className="request-category-badges">
                      {keys.map((key) => (
                        <CategoryBadge key={key} category={key} />
                      ))}
                    </div>
                  );
                })()}
                {(() => {
                  const itemQrs = data.qrs?.filter((q) => String(q.requestId) === String(item.id)) || [];
                  if (!itemQrs.length) {
                    if (item.status === 'generating') {
                      return (
                        <div style={{ marginTop: "10px" }}>
                          <span className="pill warning"><LoaderCircle className="spin" size={12} /> {t("common.processing")}</span>
                        </div>
                      );
                    }
                    return null;
                  }
                  return (
                    <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="small-action"
                        onClick={() => onPrintSheets ? onPrintSheets(itemQrs, `WarQ Stickers - ${item.shopName || "Order"}`) : printStickerSheets(itemQrs, `WarQ Stickers - ${item.shopName || "Order"}`)}
                      >
                        <Printer size={13} /> {t("requests.printSheet", { count: formatNumber(itemQrs.length) })}
                      </button>
                    </div>
                  );
                })()}
              </div>
              <div className="request-side">
                <span className="pill neutral">{item.status}</span>
                <span className="pill warning">
                  {item.paymentStatus} / {item.deliveryStatus}
                </span>
                <strong>{formatMoney(item.totalPrice)}</strong>
                {item.paymentStatus !== 'paid' && (
                  <button
                    type="button"
                    className="small-action danger-action request-delete-btn"
                    onClick={() => setConfirmDelete(item)}
                  >
                    <Trash2 size={13} /> {t("requests.deleteRequest")}
                  </button>
                )}
              </div>
              {item.fulfillment === 'digital' && item.status === 'generated' && (
                <div className="sticker-upgrade-panel">
                  <div>
                    <strong>{t("requests.upgradeTitle")}</strong>
                    <small>
                      {formatMoney(rate)} / QR ({formatNumber(packSize)} = {formatMoney(packPrice)}) + {formatMoney(deliveryCharge)}
                    </small>
                  </div>
                  <LoadingButton
                    type="button"
                    className="secondary-button sticker-upgrade-btn"
                    busy={busy}
                    loadingText={t("common.processing")}
                    onClick={() => onUpgrade(item.id)}
                  >
                    <PackagePlus size={15} />
                    <span>{t("requests.orderPhysical", { count: formatNumber(item.totalQrCodes) })}</span>
                  </LoadingButton>
                </div>
              )}
              {item.fulfillment === 'physical' && item.paymentStatus !== 'paid' && (
                <div className='request-checkout'>
                  <div className='request-checkout-info'>
                    <strong>{t("requests.physicalPayTitle")}</strong>
                    <small>{formatMoney(item.stickerSubtotal)} + {formatMoney(item.deliveryCharge || 120)}</small>
                  </div>
                  <PaymentProviderPicker provider={provider} onChange={setProvider} compact />
                  <LoadingButton
                    type='button'
                    className='primary-button checkout-pay-btn'
                    busy={busy || item.paymentStatus === 'pending'}
                    loadingText={item.paymentStatus === 'pending' ? t("requests.paymentPending") : t("common.processing")}
                    disabled={item.paymentStatus === 'pending'}
                    onClick={() => onPay({ stickerRequestId: item.id, provider })}
                  >
                    <WalletCards size={16} />
                    <span>{item.paymentStatus === 'pending' ? t("requests.paymentPending") : t("requests.payAmount", { amount: formatMoney(item.totalPrice) })}</span>
                  </LoadingButton>
                </div>
              )}
            </article>
          ))
        ) : hasRequestFilters ? (
          <Empty
            Icon={Search}
            title={t("requests.noMatch")}
            text={t("requests.noMatchText")}
          />
        ) : (
          <Empty
            Icon={PackagePlus}
            title={t("requests.noRequests")}
            text={t("requests.noRequestsText")}
          />
        )}
      </div>
      {confirmDelete && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => !busy && setConfirmDelete(null)}
        >
          <div
            className="detail-modal request-delete-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={t("requests.confirmDeleteTitle")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 6px", fontSize: "18px" }}>{t("requests.confirmDeleteTitle")}</h3>
            <p style={{ margin: "0", color: "#64748b", lineHeight: "1.5", fontSize: "14px" }}>
              {t("requests.confirmDeleteBody")}
            </p>
            <div className="request-delete-dialog-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setConfirmDelete(null)}
                disabled={busy}
              >
                {t("common.cancel")}
              </button>
              <LoadingButton
                type="button"
                className="small-action danger-action"
                busy={busy}
                loadingText={t("requests.deleting")}
                onClick={async () => {
                  if (!onDelete) return;
                  await onDelete(confirmDelete.id);
                  setConfirmDelete(null);
                }}
              >
                <Trash2 size={14} /> {t("common.delete")}
              </LoadingButton>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
function QrImage({ code, size = 100 }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(qrUrl(code), {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
    }).then(setSrc);
  }, [code, size]);
  return src ? (
    <img className="qr-image" src={src} alt={`QR ${code}`} />
  ) : (
    <div className="qr-placeholder">
      <LoaderCircle className="spin" />
    </div>
  );
}
function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(";base64,");
  const contentType = parts[0].split(":")[1] || "image/png";
  const byteCharacters = atob(parts[1]);
  const byteArrays = [];
  for (let offset = 0; offset < byteCharacters.length; offset += 512) {
    const slice = byteCharacters.slice(offset, offset + 512);
    const byteNumbers = new Array(slice.length);
    for (let i = 0; i < slice.length; i++) {
      byteNumbers[i] = slice.charCodeAt(i);
    }
    byteArrays.push(new Uint8Array(byteNumbers));
  }
  return new Blob(byteArrays, { type: contentType });
}

function saveBlobAsFile(blob, filename) {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.style.display = "none";
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (document.body.contains(link)) document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  }, 500);
}

function downloadQr(code, productName = "WarQ-QR", serial = "") {
  return QRCode.toDataURL(qrUrl(code), {
    width: 1024,
    margin: 2,
    errorCorrectionLevel: "M",
  })
    .then((dataUrl) => {
      const blob = dataUrlToBlob(dataUrl);
      const safeName = String(productName || "WarQ").replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, "_");
      const serialPart = serial ? `_#${serial}` : "";
      const filename = `${safeName}${serialPart}_${code}.png`;
      saveBlobAsFile(blob, filename);
    })
    .catch((err) => {
      console.error("QR download failed:", err);
      alert("Could not download QR code: " + (err?.message || "unknown error"));
    });
}

async function downloadAllQrs(qrs, zipName = "WarQ-QR-Codes") {
  if (!qrs || !qrs.length) {
    alert("No QR codes to download.");
    return;
  }
  try {
    const zip = await createZip();
    const folder = zip.folder("qr-codes");
    const ordered = [...qrs].sort(
      (a, b) =>
        String(a.requestId).localeCompare(String(b.requestId)) ||
        Number(a.serial) - Number(b.serial)
    );

    for (let i = 0; i < ordered.length; i++) {
      const qr = ordered[i];
      const dataUrl = await QRCode.toDataURL(qrUrl(qr.code), {
        width: 1024,
        margin: 2,
        errorCorrectionLevel: "M",
      });
      const base64Data = dataUrl.replace(/^data:image\/png;base64,/, "");
      const safeProduct = String(qr.productName || "WarQ").replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, "_");
      const indexStr = String(i + 1).padStart(3, "0");
      const filename = `${indexStr}_${safeProduct}_#${qr.serial || i + 1}_${qr.code}.png`;
      folder.file(filename, base64Data, { base64: true });
    }

    const manifestLines = ordered.map(
      (qr, i) =>
        `[#${i + 1}] Product: ${qr.productName || "N/A"} | Serial: #${qr.serial || i + 1} | Code: ${qr.code} | Scan URL: ${qrUrl(qr.code)} | Status: ${qr.status || "generated"}`
    );
    zip.file(
      "QR_LIST_MANIFEST.txt",
      `WarQ Smart Warranty System - QR Export\nExport Date: ${new Date().toLocaleString()}\nTotal QR Codes: ${ordered.length}\n========================================\n\n${manifestLines.join("\n")}`
    );

    const safeZipName = String(zipName || "WarQ-QR-Codes").replace(/[^a-zA-Z0-9_\-\u0980-\u09FF]/g, "_");
    const zipBlob = await zip.generateAsync({ type: "blob" });
    saveBlobAsFile(zipBlob, `${safeZipName}.zip`);
  } catch (err) {
    console.error("Batch QR download error:", err);
    alert("Could not generate QR zip download: " + (err?.message || "unknown error"));
  }
}

function printWithIframe(html) {
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.left = "-9999px";
  frame.style.top = "-9999px";
  frame.style.width = "1000px";
  frame.style.height = "1000px";
  frame.style.border = "none";
  frame.style.opacity = "0";
  document.body.appendChild(frame);

  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  const doPrint = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch (e) {
      console.error("Iframe print error:", e);
    }
  };

  const imgs = Array.from(doc.images || []);
  if (imgs.length) {
    Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve;
        });
      })
    ).then(() => {
      setTimeout(doPrint, 250);
    });
  } else {
    setTimeout(doPrint, 350);
  }

  const cleanup = () => {
    try {
      if (document.body.contains(frame)) document.body.removeChild(frame);
    } catch {}
  };
  frame.contentWindow.onafterprint = cleanup;
  setTimeout(cleanup, 120000);
}

function printSingleQr(qr) {
  if (!qr) return;
  QRCode.toDataURL(qrUrl(qr.code), {
    width: 450,
    margin: 2,
    errorCorrectionLevel: "M",
  })
    .then((imgUrl) => {
      const escape = (v) =>
        String(v ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
      const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Print QR - ${escape(qr.productName)}</title>
  <style>
    @page { size: auto; margin: 8mm; }
    body { margin: 0; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; display: flex; flex-direction: column; justify-content: center; align-items: center; min-height: 90vh; background: #fff; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .card { border: 2px dashed #0d9488; border-radius: 16px; padding: 28px; text-align: center; max-width: 320px; box-sizing: border-box; }
    .card img { width: 220px; height: 220px; object-fit: contain; display: block; margin: 0 auto; }
    .card h2 { margin: 14px 0 4px; font-size: 19px; color: #0f172a; }
    .card p { margin: 0 0 6px; font-size: 14px; color: #0d9488; font-weight: 700; }
    .card small { font-size: 12px; color: #64748b; font-family: monospace; background: #f1f5f9; padding: 3px 8px; border-radius: 4px; display: inline-block; margin-bottom: 12px; }
    .actions { margin-top: 16px; display: flex; justify-content: center; gap: 10px; }
    .btn { background: #0d9488; color: #fff; border: none; padding: 9px 18px; border-radius: 6px; font-size: 13px; font-weight: bold; cursor: pointer; }
    @media print { .actions { display: none !important; } .card { border: 1.5px dashed #333; } }
  </style>
</head>
<body>
  <div class="card">
    <div style="font-size: 12px; font-weight: 800; color: #0d9488; margin-bottom: 12px;">WARQ SMART WARRANTY</div>
    <img src="${imgUrl}" alt="QR">
    <h2>${escape(qr.productName)}</h2>
    <p>Serial #${escape(qr.serial)}</p>
    <small>${escape(qr.code)}</small>
    <div style="font-size: 10px; color: #94a3b8;">Scan with phone camera or WarQ to verify</div>
    <div class="actions">
      <button class="btn" onclick="window.print()">🖨️ Print Sticker</button>
      <button class="btn" style="background:#64748b;" onclick="window.close()">✕ Close</button>
    </div>
  </div>
  <script>
    window.addEventListener('load', () => {
      setTimeout(() => { try { window.print(); } catch {} }, 400);
    });
  <\/script>
</body>
</html>`;
      printWithIframe(html);
    })
    .catch((err) => {
      console.error("Print single QR error:", err);
    });
}

function printStickerSheets(qrs, title = "WarQ Printable QR Sticker Sheets") {
  if (!qrs || !qrs.length) {
    alert("No QR codes available to print.");
    return;
  }

  const escape = (value) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const ordered = [...qrs].sort(
    (a, b) =>
      String(a.requestId).localeCompare(String(b.requestId)) ||
      Number(a.serial) - Number(b.serial)
  );

  const sheets = Array.from(
    { length: Math.ceil(ordered.length / 30) },
    (_, index) => ordered.slice(index * 30, index * 30 + 30)
  );

  Promise.all(
    ordered.map((qr) =>
      QRCode.toDataURL(qrUrl(qr.code), {
        width: 360,
        margin: 1,
        errorCorrectionLevel: "M",
      })
    )
  )
    .then((images) => {
      const imageFor = new Map(ordered.map((qr, index) => [qr.id || qr.code, images[index]]));

      const pages = sheets
        .map(
          (sheet, sheetIndex) => `
        <section class="sheet">
          <header class="sheet-header">
            <div class="header-left">
              <strong>WarQ Smart Warranty Stickers</strong>
              <span>• Official Authenticated QR Codes</span>
            </div>
            <span>Sheet ${sheetIndex + 1} of ${sheets.length} (${ordered.length} total)</span>
          </header>
          <div class="sheet-grid">
            ${sheet
              .map(
                (qr) => `
              <article class="sheet-sticker">
                <div class="sticker-header">${escape(qr.productName)}</div>
                <img src="${imageFor.get(qr.id || qr.code)}" alt="QR" class="sticker-qr-img">
                <div class="sticker-footer">
                  <b>#${escape(qr.serial)}</b>
                  <small>${escape(qr.code)}</small>
                </div>
              </article>
            `
              )
              .join("")}
          </div>
          <footer class="sheet-footer">
            <span>WarQ Smart Warranty System • Scan QR code to verify authenticity</span>
          </footer>
        </section>
      `
        )
        .join("");

      const css = `
        <style>
          @page {
            size: A4 portrait;
            margin: 6mm;
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif;
            color: #0f172a;
            background: #ffffff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .toolbar {
            position: sticky;
            top: 0;
            background: #0f172a;
            color: #ffffff;
            padding: 12px 20px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            z-index: 1000;
            box-shadow: 0 2px 10px rgba(0,0,0,0.2);
          }
          .toolbar button {
            background: #0d9488;
            color: #ffffff;
            border: none;
            padding: 8px 18px;
            border-radius: 6px;
            font-size: 14px;
            font-weight: bold;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 6px;
          }
          .toolbar button:hover { background: #0f766e; }
          .sheet {
            min-height: 284mm;
            padding: 2mm 0;
            display: flex;
            flex-direction: column;
            break-after: page;
            page-break-after: always;
          }
          .sheet:last-child {
            break-after: auto;
            page-break-after: auto;
          }
          .sheet-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            color: #0d9488;
            font-size: 8.5pt;
            padding: 0 2mm 2mm;
            border-bottom: 0.5pt solid #cbd5e1;
            margin-bottom: 2mm;
          }
          .header-left {
            display: flex;
            align-items: center;
            gap: 6px;
          }
          .header-left span { color: #64748b; font-size: 7.5pt; }
          .sheet-header > span { color: #64748b; font-size: 7.5pt; font-weight: bold; }
          .sheet-grid {
            display: grid;
            grid-template-columns: repeat(5, 1fr);
            grid-template-rows: repeat(6, 1fr);
            gap: 2.2mm;
            flex-grow: 1;
          }
          .sheet-sticker {
            min-width: 0;
            height: 42.5mm;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: space-between;
            padding: 1.8mm 1mm;
            border: 0.3mm dashed #94a3b8;
            border-radius: 2mm;
            text-align: center;
            background: #ffffff;
            overflow: hidden;
            box-sizing: border-box;
          }
          .sheet-sticker .sticker-header {
            font-size: 6.5pt;
            font-weight: bold;
            line-height: 1.15;
            max-height: 13pt;
            overflow: hidden;
            color: #0f172a;
            width: 100%;
            white-space: nowrap;
            text-overflow: ellipsis;
          }
          .sheet-sticker .sticker-qr-img {
            width: 24.5mm;
            height: 24.5mm;
            object-fit: contain;
            display: block;
            margin: auto 0;
          }
          .sheet-sticker .sticker-footer {
            display: flex;
            flex-direction: column;
            align-items: center;
            line-height: 1.1;
            width: 100%;
          }
          .sheet-sticker .sticker-footer b {
            font-size: 6.5pt;
            color: #0d9488;
          }
          .sheet-sticker .sticker-footer small {
            font-size: 5pt;
            color: #64748b;
            font-family: monospace;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            max-width: 100%;
          }
          .sheet-footer {
            border-top: 0.5pt solid #cbd5e1;
            padding-top: 2mm;
            margin-top: 2mm;
            font-size: 6.5pt;
            color: #94a3b8;
            text-align: center;
          }
          @media print {
            .toolbar { display: none !important; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .sheet { min-height: auto; }
            .sheet-sticker { border: 0.25mm dashed #475569; }
          }
        </style>
      `;

      const fullHtml = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escape(title)}</title>
  ${css}
</head>
<body>
  <div class="toolbar">
    <div>
      <strong>WarQ QR Print Preview</strong> — ${ordered.length} stickers (${sheets.length} page${sheets.length === 1 ? "" : "s"})
    </div>
    <div style="display:flex;gap:10px;">
      <button onclick="window.print()">🖨️ Print Now</button>
      <button style="background:#475569;" onclick="window.close()">✕ Close</button>
    </div>
  </div>
  ${pages}
  <script>
    window.addEventListener('load', () => {
      setTimeout(() => {
        try { window.print(); } catch {}
      }, 500);
    });
  <\/script>
</body>
</html>`;

      printWithIframe(fullHtml);
    })
    .catch((err) => {
      console.error("Print sticker sheets error:", err);
      alert("Could not generate printable sticker sheets: " + (err?.message || "unknown error"));
    });
}

function PrintStudioModal({ printData, onClose, onDownloadZip, onDownloadSingle }) {
  const { qrs = [], title = "WarQ QR Sticker Sheets", single = false } = printData || {};
  const [images, setImages] = useState({});
  const [loading, setLoading] = useState(true);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const ordered = useMemo(() => {
    return [...qrs].sort(
      (a, b) =>
        String(a.requestId).localeCompare(String(b.requestId)) ||
        Number(a.serial) - Number(b.serial)
    );
  }, [qrs]);

  const sheets = useMemo(() => {
    if (single) return [ordered.slice(0, 1)];
    const chunks = [];
    for (let i = 0; i < ordered.length; i += 30) {
      chunks.push(ordered.slice(i, i + 30));
    }
    return chunks;
  }, [ordered, single]);

  useEffect(() => {
    let isCurrent = true;
    setLoading(true);
    Promise.all(
      ordered.map((qr) =>
        QRCode.toDataURL(qrUrl(qr.code), {
          width: single ? 450 : 360,
          margin: 1,
          errorCorrectionLevel: "M",
        }).then((url) => [qr.id || qr.code, url])
      )
    )
      .then((entries) => {
        if (!isCurrent) return;
        setImages(Object.fromEntries(entries));
        setLoading(false);
      })
      .catch((err) => {
        console.error("Print Studio image generation failed:", err);
        if (isCurrent) setLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [ordered, single]);

  const handlePrint = () => {
    window.print();
  };

  const handleZipDownload = async () => {
    setDownloadingZip(true);
    try {
      if (onDownloadZip) {
        await onDownloadZip(ordered, title);
      } else {
        await downloadAllQrs(ordered, title);
      }
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleSingleDownload = () => {
    if (ordered[0]) {
      if (onDownloadSingle) {
        onDownloadSingle(ordered[0]);
      } else {
        downloadQr(ordered[0].code, ordered[0].productName, ordered[0].serial);
      }
    }
  };

  return (
    <div className="print-studio-modal">
      <div className="print-studio-toolbar no-print">
        <div className="print-studio-title-group">
          <div className="icon-box">
            <Printer size={22} />
          </div>
          <div>
            <h2>{title}</h2>
            <p>
              {single
                ? "Single Sticker Card Preview"
                : `${ordered.length} Sticker${ordered.length === 1 ? "" : "s"} · ${sheets.length} A4 Page${sheets.length === 1 ? "" : "s"} (30 stickers/page)`}
            </p>
          </div>
        </div>
        <div className="print-studio-actions">
          <button
            type="button"
            className="print-btn-primary"
            onClick={handlePrint}
            disabled={loading}
          >
            <Printer size={16} /> Print Now
          </button>
          {!single && (
            <button
              type="button"
              className="print-btn-secondary"
              onClick={handleZipDownload}
              disabled={loading || downloadingZip}
            >
              {downloadingZip ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <Download size={16} />
              )}
              {downloadingZip ? "Creating ZIP…" : "Download All (ZIP)"}
            </button>
          )}
          {single && (
            <button
              type="button"
              className="print-btn-secondary"
              onClick={handleSingleDownload}
              disabled={loading}
            >
              <Download size={16} /> Download PNG
            </button>
          )}
          <button
            type="button"
            className="print-btn-close"
            onClick={onClose}
          >
            <X size={16} /> Close
          </button>
        </div>
      </div>
      <div className="print-studio-tip no-print">
        <span>💡 <strong>Print Recommendation:</strong> In your browser print settings, choose <strong>A4 Paper</strong>, set Margins to <strong>None/Minimum</strong>, and turn ON <strong>"Background graphics"</strong> for crisp sticker cuts.</span>
      </div>
      <div className="print-studio-scroll">
        {loading ? (
          <div className="print-studio-loading">
            <LoaderCircle className="spin" size={36} color="#0d9488" />
            <h3>Preparing high-resolution QR stickers…</h3>
            <p>Formatting {ordered.length} QR codes for clean printing.</p>
          </div>
        ) : (
          <div id="warq-print-area">
            {single ? (
              <div className="single-card-wrap">
                <div className="single-sticker-card">
                  <div className="single-card-header">
                    <span className="brand-title">WarQ Smart Warranty</span>
                    <span className="brand-badge">Official QR Code</span>
                  </div>
                  <div className="single-card-body">
                    {images[ordered[0]?.id || ordered[0]?.code] ? (
                      <img
                        src={images[ordered[0]?.id || ordered[0]?.code]}
                        alt="QR Code"
                        className="single-qr-img"
                      />
                    ) : (
                      <LoaderCircle className="spin" />
                    )}
                    <h2 className="single-product-name">
                      {ordered[0]?.productName || "Product"}
                    </h2>
                    <p className="single-serial">
                      Serial #{ordered[0]?.serial}
                    </p>
                    <code className="single-code">{ordered[0]?.code}</code>
                    <div className="single-scan-hint">
                      Scan with camera or WarQ scanner to verify warranty
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              sheets.map((sheet, sheetIndex) => (
                <section className="sheet" key={sheetIndex}>
                  <header className="sheet-header">
                    <div className="header-left">
                      <strong>WarQ Smart Warranty Stickers</strong>
                      <span>• Official Authenticated QR Codes</span>
                    </div>
                    <span>
                      Sheet {sheetIndex + 1} of {sheets.length} ({ordered.length} total)
                    </span>
                  </header>
                  <div className="sheet-grid">
                    {sheet.map((qr) => (
                      <article className="sheet-sticker" key={qr.id || qr.code}>
                        <div className="sticker-header" title={qr.productName}>
                          {qr.productName}
                        </div>
                        {images[qr.id || qr.code] ? (
                          <img
                            src={images[qr.id || qr.code]}
                            alt="QR"
                            className="sticker-qr-img"
                          />
                        ) : (
                          <div className="sticker-qr-placeholder">
                            <LoaderCircle className="spin" size={16} />
                          </div>
                        )}
                        <div className="sticker-footer">
                          <b>#{qr.serial}</b>
                          <small>{qr.code}</small>
                        </div>
                      </article>
                    ))}
                  </div>
                  <footer className="sheet-footer">
                    <span>WarQ Smart Warranty System • Scan QR to verify and activate warranty</span>
                  </footer>
                </section>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
function Inventory({ data, onSell, onPrintSheets, onPrintSingle, onDownloadQrs, onDownloadSingle, busy }) {
  const [selected, setSelected] = useState(null),
    [price, setPrice] = useState("");
  const qrs = data.qrs;
  return (
    <section className="page">
      <div className="page-title row-title">
        <div>
          <span className="eyebrow">QR INVENTORY</span>
          <h1>Generated QR codes</h1>
          <p>Serial order is permanent. A sale never starts the warranty.</p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            className="secondary-button"
            disabled={!qrs.length}
            onClick={() => onPrintSheets ? onPrintSheets(qrs, "WarQ Inventory Stickers") : printStickerSheets(qrs, "WarQ Inventory Stickers")}
          >
            <Printer size={15} /> Print all ({qrs.length})
          </button>
          <button
            className="secondary-button"
            disabled={!qrs.length}
            onClick={() => onDownloadQrs ? onDownloadQrs(qrs, "WarQ_Inventory_Stickers") : downloadAllQrs(qrs, "WarQ_Inventory_Stickers")}
          >
            <Download size={15} /> Download all
          </button>
        </div>
      </div>
      <div className="qr-grid">
        {qrs.map((qr) => (
          <article className="panel qr-card" key={qr.id}>
            <QrImage code={qr.code} />
            <div className="qr-card-info">
              <Lifetime qr={qr} />
              <h2>{qr.productName}</h2>
              <p>
                #{qr.serial} · {qr.status}
              </p>
              <small>{qr.code}</small>
              <div className="card-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => onPrintSingle ? onPrintSingle(qr) : printSingleQr(qr)}
                >
                  <Printer size={12} /> Print
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => onDownloadSingle ? onDownloadSingle(qr) : downloadQr(qr.code, qr.productName, qr.serial)}
                >
                  <Download size={12} /> Download
                </button>
                {qr.status === "generated" && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setSelected(qr);
                      setPrice(qr.defaultPrice ?? "");
                    }}
                  >
                    Record sale
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
      {!qrs.length && (
        <Empty
          title="No QR codes yet"
          text="Approved, generated requests will appear here."
        />
      )}
      {selected && (
        <div className="modal-backdrop">
          <form
            className="detail-modal"
            onSubmit={async (event) => {
              event.preventDefault();
              await onSell(selected.code, price);
              setSelected(null);
            }}
          >
            <button
              type="button"
              className="close-button"
              onClick={() => setSelected(null)}
            >
              <X />
            </button>
            <h2>Record product sale</h2>
            <p>
              This records the sale date/time only. The customer’s authenticated
              scan starts the warranty later.
            </p>
            <label>
              Actual sale price (optional)
              <input
                type="number"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            <button className="primary-button full" disabled={busy}>
              Record sale
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
/* Folder-scoped product names, resolved the same way the server groups them
   (a folder can contain several product names). Kept at module scope so the
   QR-folder search index memo stays stable across renders. */
const groupProductNames = (group) =>
  [...new Set((Array.isArray(group.productNames) && group.productNames.length
    ? group.productNames
    : String(group.productName || "").split(",")).map((name) => name.trim()).filter(Boolean))];

function InventoryFolders({ data, onSell, onAddToFolder, onUpdateImage, onDeleteQr, onDeleteQrs, onDeleteGroup, onPrintSheets, onPrintSingle, onDownloadQrs, onDownloadSingle, onReturnSale, busy, loadingWorkspace = false }) {
  const { t, formatMoney, formatNumber, formatDuration } = useI18n();
  const [selected, setSelected] = useState(null),
    [saleForm, setSaleForm] = useState({ price: "", quantity: 1, customerName: "", customerPhone: "", customerAddress: "", customerNotes: "" }),
    [phoneErr, setPhoneErr] = useState(""),
    [priceErr, setPriceErr] = useState(""),
    [imageBusyGroup, setImageBusyGroup] = useState(null),
    [expanded, setExpanded] = useState(null),
    [selectedCodes, setSelectedCodes] = useState({}),
    [folderSearch, setFolderSearch] = useState(""),
    [folderWarranty, setFolderWarranty] = useState("all"),
    [folderCategory, setFolderCategory] = useState([]),
    [folderBrand, setFolderBrand] = useState("all"),
    [folderStatus, setFolderStatus] = useState("all"),
    [folderQrSearch, setFolderQrSearch] = useState(""),
    [folderQrStatus, setFolderQrStatus] = useState("all"),
    [folderQrPage, setFolderQrPage] = useState(1),
    [addingGroup, setAddingGroup] = useState(null),
    [addition, setAddition] = useState({ quantity: 100 }),
    [copiedCode, setCopiedCode] = useState("");
  const qrs = data.qrs;
  const groupIdFor = (qr) => qr.groupId || `${qr.requestId}_${String(qr.productId || qr.productName).replace(/[^A-Za-z0-9_-]/g, "_")}`;
  const isUnusedQr = (qr) => ["generated", "inactive"].includes(qr.status);

  const qrsByGroup = useMemo(() => {
    const map = new Map();
    for (const qr of qrs) {
      const id = groupIdFor(qr);
      const list = map.get(id);
      if (list) list.push(qr);
      else map.set(id, [qr]);
    }
    return map;
  }, [qrs]);

  const groups = useMemo(
    () =>
      data.groups?.length
        ? data.groups
        : [...new Map(qrs.map((qr) => [groupIdFor(qr), { id: groupIdFor(qr), requestId: qr.requestId, folderName: qr.productModel || qr.folderName || `QR folder ${qr.requestId}`, productName: qr.productName, productModel: qr.productModel || "", brandName: qr.brandName || "", category: qr.category || "general_retail", productImageUrl: qr.productImageUrl || null, hasWarranty: Boolean(qr.warrantyDuration), productNames: [qr.productName], warrantyDuration: qr.warrantyDuration || null, defaultPrice: qr.defaultPrice ?? null, createdAt: qr.createdAt ? new Date(qr.createdAt).getTime() : null, lastAddedAt: qr.createdAt ? new Date(qr.createdAt).getTime() : null, totalQrs: (qrsByGroup.get(groupIdFor(qr)) || []).length }])).values()],
    [data.groups, qrs, qrsByGroup],
  );
  const qrsForGroup = (group) => qrsByGroup.get(group.id) || [];
  const batchesForGroup = (group) => {
    const qrs = qrsForGroup(group);
    const byRequest = new Map();
    for (const qr of qrs) {
      const bid = qr.requestId || group.id;
      const entry = byRequest.get(bid) || { id: bid, qrs: [], minCreatedAt: null };
      entry.qrs.push(qr);
      const t = qr.createdAt ? new Date(qr.createdAt).getTime() : null;
      if (t && (!entry.minCreatedAt || t < entry.minCreatedAt)) entry.minCreatedAt = t;
      byRequest.set(bid, entry);
    }
    const requestById = new Map((data.requests || []).map((req) => [req.id, req]));
    const batches = [];
    for (const [bid, entry] of byRequest) {
      const req = requestById.get(bid);
      let createdAt = null;
      if (req?.generatedAt) createdAt = new Date(req.generatedAt).getTime();
      else if (req?.createdAt) createdAt = new Date(req.createdAt).getTime();
      else createdAt = entry.minCreatedAt;
      batches.push({
        id: bid,
        qrs: entry.qrs,
        quantity: Number(req?.totalQrCodes) || entry.qrs.length,
        createdAt,
        status: req?.status || 'generated',
        generatedBy: req?.generatedBy || 'system',
      });
    }
    return batches.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  };
  const batchStatusClass = (s) =>
    s === 'generated' ? "success" : s === 'generating' || s === 'pending' ? "warning" : s === 'generation_failed' ? "danger" : "neutral";
  const debouncedFolderSearch = useDebouncedValue(folderSearch);
  const folderSearchTokens = useMemo(() => tokenize(debouncedFolderSearch), [debouncedFolderSearch]);
  const folderQrTokens = useMemo(() => tokenize(folderQrSearch), [folderQrSearch]);

  // Build the folder search index once per data change: a lower-cased haystack
  // (product / brand / folder / model / price / warranty text / QR code, serial
  // and id) plus the set of QR statuses the folder contains. Filtering then runs
  // as O(folders) membership tests, so a very large catalog stays responsive
  // without re-scanning every QR code on each keystroke.
  const folderIndex = useMemo(() => {
    const index = new Map();
    for (const group of groups) {
      const groupQrs = qrsByGroup.get(group.id) || [];
      const statuses = new Set();
      const brands = new Set();
      const codes = [];
      const pushBrand = (raw) => {
        const brand = String(raw || "").trim().toLowerCase();
        if (brand) brands.add(brand);
      };
      pushBrand(group.brandName);
      for (const qr of groupQrs) {
        if (qr.status) statuses.add(qr.status);
        if (qr.status === "generated" || qr.status === "inactive") statuses.add("unused");
        pushBrand(qr.brandName);
        if (qr.code) codes.push(qr.code);
        if (qr.id) codes.push(qr.id);
        if (qr.serial != null) codes.push(String(qr.serial));
      }
      const text = buildHaystack([
        group.folderName,
        group.productName,
        group.productModel,
        group.brandName,
        group.requestId,
        group.id,
        group.warrantyDuration ? warrantyText(group.warrantyDuration) : "",
        group.defaultPrice != null ? String(group.defaultPrice) : "",
        categorySearchText(group.category),
        ...groupProductNames(group),
        ...codes,
      ]);
      index.set(group.id, {
        text,
        statuses,
        brands,
        hasWarranty: Boolean(group.hasWarranty),
        category: group.category || "general_retail",
      });
    }
    return index;
  }, [groups, qrsByGroup]);

  const folderCategoryCounts = useMemo(() => {
    const counts = {};
    for (const group of groups) {
      const key = normalizeCategory(group.category);
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [groups]);

  // Brand options are derived live from the product records the dashboard
  // already ships (folders, products and QR codes), so a brand introduced with a
  // new product or QR folder shows up here on the next data refresh with no
  // separate brand list to maintain. Matching ignores case, and duplicate
  // spellings ("Nike" vs "nike") collapse to the first-seen label.
  const brandCatalog = useMemo(() => {
    const seen = new Map(); // lower-cased key -> first-seen display label
    const add = (raw) => {
      const label = String(raw || "").trim();
      if (!label) return;
      const key = label.toLowerCase();
      if (!seen.has(key)) seen.set(key, label);
    };
    for (const group of groups) add(group.brandName);
    for (const product of data.products || []) add(product.brandName);
    for (const qr of qrs) add(qr.brandName);
    return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [groups, data.products, qrs]);

  // Folders whose product has no brand recorded get an explicit "No brand"
  // choice instead of silently disappearing from the brand filter.
  const hasUnknownBrandFolder = useMemo(
    () => groups.some((group) => !folderIndex.get(group.id)?.brands.size),
    [groups, folderIndex],
  );

  const warrantyFilterOptions = [
    ["all", t("qrs.warrantyAny")],
    ["warranty", t("qrs.warrantyOnly")],
    ["no_warranty", t("qrs.warrantyNone")],
  ];
  const brandFilterOptions = [
    ["all", t("qrs.brandAny")],
    ...brandCatalog.map((brand) => [brand, brand]),
    ...(hasUnknownBrandFolder ? [["__none__", t("qrs.brandNone")]] : []),
  ];
  const statusFilterOptions = [
    ["all", t("qrs.statusAny")],
    ["unused", t("qrs.statusUnused")],
    ["sold", t("qrs.statusSold")],
    ["activated", t("qrs.statusActivated")],
    ["returned", t("qrs.statusReturned")],
  ];

  const hasActiveFolderFilters = Boolean(folderSearch.trim())
    || folderWarranty !== "all"
    || folderCategory.length > 0
    || folderBrand !== "all"
    || folderStatus !== "all";
  const resetFolderFilters = () => {
    setFolderSearch("");
    setFolderWarranty("all");
    setFolderCategory([]);
    setFolderBrand("all");
    setFolderStatus("all");
  };

  const visibleGroups = useMemo(() => {
    const tokens = folderSearchTokens;
    const passThrough = !tokens.length
      && folderWarranty === "all"
      && folderCategory.length === 0
      && folderBrand === "all"
      && folderStatus === "all";
    if (passThrough) return groups;
    const brandFilter = folderBrand.toLowerCase();
    return groups.filter((group) => {
      const entry = folderIndex.get(group.id);
      if (!entry) return false;
      if (tokens.length && !matchesAllTokens(entry.text, tokens)) return false;
      if (folderWarranty === "warranty" && !entry.hasWarranty) return false;
      if (folderWarranty === "no_warranty" && entry.hasWarranty) return false;
      if (folderCategory.length) {
        const entryKey = normalizeCategory(entry.category);
        const entryGroup = categoryGroup(entry.category);
        if (!folderCategory.includes(entryKey) && !folderCategory.includes(entryGroup)) return false;
      }
      if (folderBrand === "__none__") {
        if (entry.brands.size) return false;
      } else if (folderBrand !== "all" && !entry.brands.has(brandFilter)) {
        return false;
      }
      if (folderStatus !== "all" && !entry.statuses.has(folderStatus)) return false;
      return true;
    });
  }, [groups, folderIndex, folderSearchTokens, folderWarranty, folderCategory, folderBrand, folderStatus]);

  const folderPage = usePagedList(visibleGroups, FOLDER_PAGE_SIZE);

  useEffect(() => {
    setFolderQrSearch("");
    setFolderQrStatus("all");
    setFolderQrPage(1);
  }, [expanded]);

  const openAddModal = (group) => { setAddition({ quantity: 100 }); setAddingGroup(group); };
  const selectedForGroup = (groupId) => selectedCodes[groupId] || [];

  const toggleQrSelection = (groupId, code) => {
    setSelectedCodes((current) => {
      const selectedInFolder = current[groupId] || [];
      const next = selectedInFolder.includes(code)
        ? selectedInFolder.filter((item) => item !== code)
        : [...selectedInFolder, code];
      return { ...current, [groupId]: next };
    });
  };

  const selectAllUnused = (groupId, unusedQrs, shouldSelect) => {
    setSelectedCodes((current) => ({
      ...current,
      [groupId]: shouldSelect ? unusedQrs.map((qr) => qr.code) : []
    }));
  };

  const copyFolderQrCode = (e, code) => {
    e.stopPropagation();
    if (!code) return;
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(""), 2000);
  };

  const deleteSelectedQrs = async (groupId) => {
    const codes = selectedForGroup(groupId);
    if (!codes.length) return;
    await onDeleteQrs(codes);
    setSelectedCodes((current) => ({ ...current, [groupId]: [] }));
  };

  const openSellModal = (qr) => {
    setSelected(qr);
    setSaleForm({
      price: qr.defaultPrice ?? "",
      quantity: 1,
      customerName: "",
      customerPhone: "",
      customerAddress: "",
      customerNotes: ""
    });
    setPhoneErr("");
    setPriceErr("");
  };

  const handleSaleSubmit = async (e) => {
    e.preventDefault();
    if (saleForm.customerPhone.trim() && !isValidBdPhoneNumber(saleForm.customerPhone)) {
      setPhoneErr("Please enter a valid 11-digit Bangladeshi mobile number.");
      return;
    }
    const priceInput = String(saleForm.price ?? "").trim();
    const numericPrice = Number(priceInput);
    if (priceInput !== "" && (!Number.isFinite(numericPrice) || numericPrice < 0)) {
      setPriceErr("Enter a valid sale price amount.");
      return;
    }
    setPriceErr("");
    const quantity = Math.max(1, Math.floor(Number(saleForm.quantity) || 1));
    await onSell(selected.code, {
      actualPrice: priceInput === "" ? undefined : Math.round(numericPrice * quantity * 100) / 100,
      quantity,
      customerName: saleForm.customerName.trim(),
      customerPhone: formatBdPhoneNumber(saleForm.customerPhone),
      customerAddress: saleForm.customerAddress.trim(),
      customerNotes: saleForm.customerNotes.trim()
    });
    setSelected(null);
  };

  return (
    <section className="page">
      <div className="page-title row-title">
        <div>
          <span className="eyebrow">{t("qrs.eyebrow")}</span>
          <h1>{t("qrs.title")}</h1>
          <p>{t("qrs.subtitle")}</p>
        </div>
        <div className="qr-folder-header-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button className="secondary-button" disabled={!qrs.length} onClick={() => onPrintSheets ? onPrintSheets(qrs, "WarQ Inventory Stickers") : printStickerSheets(qrs, "WarQ Inventory Stickers")}>
            <Printer size={15} /> {t("qrs.printAll")}
          </button>
        </div>
      </div>
      <div className="qr-folder-filters">
        <SearchBar
          className="qr-folder-filters-search"
          value={folderSearch}
          onChange={setFolderSearch}
          placeholder={t("qrs.searchPlaceholder")}
          label={t("qrs.searchPlaceholder")}
          iconSize={17}
          resultsText={hasActiveFolderFilters ? t("qrs.resultsCount", { count: formatNumber(visibleGroups.length) }) : ""}
        />
        <DataToolbarSelect
          className="qr-folder-filter"
          label={t("qrs.filterWarranty")}
          value={folderWarranty}
          onChange={setFolderWarranty}
          options={warrantyFilterOptions}
        />
        <CategoryFilter
          className="qr-folder-filter"
          label={t("qrs.filterCategory")}
          value={folderCategory}
          onChange={setFolderCategory}
          counts={folderCategoryCounts}
          placeholder={t("categoryFilter.all")}
        />
        <DataToolbarSelect
          className="qr-folder-filter"
          label={t("qrs.filterBrand")}
          value={folderBrand}
          onChange={setFolderBrand}
          options={brandFilterOptions}
          searchable
          searchPlaceholder={t("qrs.searchBrandPlaceholder")}
          emptyText={t("qrs.noBrandMatches")}
        />
        <DataToolbarSelect
          className="qr-folder-filter"
          label={t("qrs.filterStatus")}
          value={folderStatus}
          onChange={setFolderStatus}
          options={statusFilterOptions}
        />
        {hasActiveFolderFilters && (
          <button
            type="button"
            className="secondary-button qr-folder-filters-reset"
            onClick={resetFolderFilters}
          >
            <RotateCcw size={14} /> {t("qrs.resetFilters")}
          </button>
        )}
      </div>
      <div className="qr-folder-list">
        {folderPage.slice.map((group) => {
          const groupQrs = qrsForGroup(group), isOpen = expanded === group.id;
          const unusedQrs = groupQrs.filter(isUnusedQr);
          const selectedInFolder = selectedForGroup(group.id);
          const selectedUnusedCount = selectedInFolder.filter((code) => unusedQrs.some((qr) => qr.code === code)).length;
          const allUnusedSelected = unusedQrs.length > 0 && unusedQrs.every((qr) => selectedInFolder.includes(qr.code));
          const hasProtectedQrs = groupQrs.some((qr) => !isUnusedQr(qr));
          const available = group.available ?? groupQrs.filter((qr) => ["generated", "inactive"].includes(qr.status)).length;
          const activated = group.activated ?? groupQrs.filter((qr) => qr.status === "activated").length;
          const qrSearchTokens = isOpen ? folderQrTokens : [];
          const visibleFolderQrs = isOpen
            ? groupQrs.filter((qr) => {
                if (folderQrStatus === "unused" && !isUnusedQr(qr)) return false;
                if (folderQrStatus === "activated" && qr.status !== "activated") return false;
                if (folderQrStatus === "sold" && qr.status !== "sold") return false;
                if (folderQrStatus === "returned" && qr.status !== "returned") return false;
                if (qrSearchTokens.length) {
                  return matchesAllTokens(
                    buildHaystack([qr.code, qr.serial, qr.productName, qr.status]),
                    qrSearchTokens,
                  );
                }
                return true;
              })
            : groupQrs;
          const folderQrTotal = visibleFolderQrs.length;
          const folderQrPageCount = Math.max(1, Math.ceil(folderQrTotal / FOLDER_QR_PAGE_SIZE));
          const safeFolderQrPage = Math.min(folderQrPage, folderQrPageCount);
          const folderQrStart = (safeFolderQrPage - 1) * FOLDER_QR_PAGE_SIZE;
          const folderQrSlice = visibleFolderQrs.slice(folderQrStart, folderQrStart + FOLDER_QR_PAGE_SIZE);
          const batches = batchesForGroup(group);
          return (
            <article className="panel qr-folder" key={group.id}>
              <div className="qr-folder-heading">
                {group.productImageUrl ? (
                  <img className="qr-folder-thumb" src={group.productImageUrl} alt={group.productName || group.folderName || "Product"} loading="lazy" />
                ) : (
                  <span className="qr-folder-thumb is-placeholder" aria-hidden="true"><FolderOpen size={24} /></span>
                )}
                <div className="qr-folder-info">
                  <div className="qr-folder-title-row">
                    <h2>{group.folderName || `QR folder ${group.requestId}`}</h2>
                  </div>
                  <div className="qr-folder-meta">
                    <div className="qr-folder-chips">
                      <span className="qr-folder-chip qr-folder-product-chip" title="Product and Brand">
                        <strong className="qr-folder-product-name">{group.productName || "Product"}</strong>
                        {group.brandName ? <span className="qr-folder-brand-name"> · {group.brandName}</span> : null}
                      </span>
                      <CategoryBadge category={group.category} />
                      <span className="qr-folder-chip qr-folder-chip-total">
                        {t("qrs.totalCodesChip", { count: formatNumber(group.totalQrs) })}
                      </span>
                      <span className="qr-folder-chip qr-folder-chip-unused">
                        {t("qrs.unusedChip", { count: formatNumber(available) })}
                      </span>
                      <span className="qr-folder-chip qr-folder-chip-activated">
                        {t("qrs.activatedChip", { count: formatNumber(activated) })}
                      </span>
                      <span className={`qr-folder-chip ${group.hasWarranty ? "qr-folder-chip-warranty" : "qr-folder-chip-no-warranty"}`}>
                        <ShieldCheck size={12} /> {group.hasWarranty ? `${t("qrs.warrantyIncluded")}${group.warrantyDuration ? ` · ${formatDuration(group.warrantyDuration)}` : ""}` : t("common.noWarranty")}
                      </span>
                      {group.defaultPrice != null ? (
                        <span className="qr-folder-chip qr-folder-chip-price">
                          {formatMoney(group.defaultPrice)}
                        </span>
                      ) : null}
                    </div>
                    <div className="qr-folder-submeta">
                      {group.createdAt ? (
                        <span className="qr-folder-submeta-item">
                          Created {dateTime(group.createdAt)}
                        </span>
                      ) : null}
                      {group.lastAddedAt && group.createdAt && group.lastAddedAt !== group.createdAt ? (
                        <span className="qr-folder-submeta-item">
                          Last added {dateTime(group.lastAddedAt)}
                        </span>
                      ) : null}
                      <span className="qr-folder-id-tag">
                        Folder <code>{group.id}</code>
                      </span>
                    </div>
                  </div>
                </div>
                <div className="folder-actions">
                  <div className="folder-actions-buttons">
                    <button className="small-action" onClick={() => onPrintSheets ? onPrintSheets(groupQrs, `WarQ Stickers - ${group.productName}`) : printStickerSheets(groupQrs, `WarQ Stickers - ${group.productName}`)}>
                      <Printer size={12} /> {t("qrs.printFolder", { count: formatNumber(groupQrs.length) })}
                    </button>
                    <button className="small-action" disabled={busy} onClick={() => openAddModal(group)}><Plus size={12} /> {t("qrs.addQrsBtn")}</button>
                    <label className={`small-action ${imageBusyGroup === group.id ? "is-busy" : ""}`}>
                      <ImagePlus size={12} /> {imageBusyGroup === group.id ? t("common.processing") : group.productImageUrl ? t("qrs.changePhotoBtn") : t("qrs.addPhotoBtn")}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        disabled={busy || imageBusyGroup === group.id}
                        onChange={async (event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (!file) return;
                          try {
                            const dataUrl = await readProductImageFile(file);
                            setImageBusyGroup(group.id);
                            await onUpdateImage?.(group.id, { productImageDataUrl: dataUrl });
                          } catch (error) {
                            window.alert(error.message);
                          } finally {
                            setImageBusyGroup(null);
                          }
                        }}
                      />
                    </label>
                    <button className="small-action" onClick={() => setExpanded(isOpen ? null : group.id)}>{isOpen ? "Hide QRs" : "View QRs"}</button>
                    {!hasProtectedQrs && (
                      <button className="small-action danger-action" onClick={() => window.confirm(`Delete the ${group.productName} folder and all ${unusedQrs.length} unused QR codes? This cannot be undone.`) && onDeleteGroup(group.id)}><Trash2 /> Delete folder</button>
                    )}
                  </div>
                  {hasProtectedQrs && (
                    <span className="folder-protection-note">Sold and activated QR codes are protected. Open the folder to remove only unused codes.</span>
                  )}
                </div>
              </div>
              {isOpen && (
                <>
                  {batches.length > 0 && (
                    <div className="qr-folder-batch-history">
                      <div className="qr-folder-batch-history-title">
                        <Clock size={14} />
                        <strong>QR Generation History</strong>
                        <span>{batches.length} batches</span>
                      </div>
                      <div className="qr-folder-batch-list">
                        {batches.map((batch, index) => (
                          <div className="qr-folder-batch-item" key={batch.id}>
                            <div className="qr-folder-batch-info">
                              <span className="qr-folder-batch-label">Batch {index + 1}</span>
                              <span className="qr-folder-batch-meta">
                                {batch.createdAt ? (
                                  <>
                                    <strong>{dateWithDay(batch.createdAt)}</strong>
                                    <span>· {timeWithAmPm(batch.createdAt)}</span>
                                  </>
                                ) : (
                                  <strong>Date not recorded</strong>
                                )}
                              </span>
                              <span className="qr-folder-batch-qty">
                                {batch.qrs.length} QR code{batch.qrs.length === 1 ? "" : "s"}
                              </span>
                              <span className={`pill ${batchStatusClass(batch.status)} qr-folder-batch-pill`}>
                                {String(batch.status).replace("_", " ")}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="small-action"
                              disabled={busy || !batch.qrs.length}
                              onClick={() => onPrintSheets ? onPrintSheets(batch.qrs, `WarQ Stickers - ${group.productName} (Batch ${index + 1})`) : printStickerSheets(batch.qrs, `WarQ Stickers - ${group.productName} (Batch ${index + 1})`)}
                            >
                              <Printer size={12} /> Print batch ({batch.qrs.length})
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="folder-selection-bar">
                    <label className="folder-select-all">
                      <input
                        type="checkbox"
                        checked={allUnusedSelected}
                        disabled={!unusedQrs.length || busy}
                        onChange={(event) => selectAllUnused(group.id, unusedQrs, event.target.checked)}
                      />
                      Select all unused ({unusedQrs.length})
                    </label>
                    <span>{selectedUnusedCount ? `${selectedUnusedCount} QR code${selectedUnusedCount === 1 ? "" : "s"} selected` : "Sold and activated QR codes are always protected"}</span>
                    <button
                      type="button"
                      className="small-action danger-action"
                      disabled={!selectedUnusedCount || busy}
                      onClick={() => window.confirm(`Delete ${selectedUnusedCount} selected unused QR code${selectedUnusedCount === 1 ? "" : "s"}? Activated QR codes will never be deleted.`) && deleteSelectedQrs(group.id)}
                    >
                      <Trash2 size={12} /> Delete selected ({selectedUnusedCount})
                    </button>
                  </div>
                  <div className="data-toolbar data-toolbar-compact">
                    <SearchBar
                      value={folderQrSearch}
                      onChange={(value) => { setFolderQrSearch(value); setFolderQrPage(1); }}
                      placeholder={`Search QR codes in ${group.folderName || "this folder"}`}
                      label="Search QR codes in folder"
                    />
                    <DataToolbarSelect
                      label="Status"
                      value={folderQrStatus}
                      onChange={(value) => { setFolderQrStatus(value); setFolderQrPage(1); }}
                      options={[
                        ["all", "All QRs"],
                        ["unused", "Unused"],
                        ["sold", "Sold (awaiting activation)"],
                        ["activated", "Activated"],
                        ["returned", "Returned"],
                      ]}
                    />
                  </div>
                  <div className="qr-grid folder-qr-grid">
                  {folderQrSlice.map((qr) => {
                    const canDelete = isUnusedQr(qr);
                    const isSelectedForDeletion = selectedInFolder.includes(qr.code);
                    return (
                    <article className={`qr-card ${isSelectedForDeletion ? "selected-for-deletion" : ""}`} key={qr.id}>
                      <QrImage code={qr.code} />
                      <div className="qr-card-info">
                        <Lifetime qr={qr} />
                        <h2>{qr.productName}</h2>
                        <p>Serial #{qr.serial} · {qr.status === "returned" ? "returned" : qr.status}</p>
                        <p className="qr-card-id-line">QR ID: <code>{qr.id}</code></p>
                        <button
                          type="button"
                          className={`sale-qr-id-copy-btn ${copiedCode === qr.code ? "is-copied" : ""}`}
                          onClick={(e) => copyFolderQrCode(e, qr.code)}
                          title="Click to copy QR code"
                        >
                          <span>{qr.code}</span>
                          {copiedCode === qr.code ? <Check size={11} color="#059669" /> : <Copy size={11} />}
                        </button>
                        <label className="qr-select-control">
                          <input
                            type="checkbox"
                            checked={isSelectedForDeletion}
                            disabled={!canDelete || busy}
                            onChange={() => toggleQrSelection(group.id, qr.code)}
                          />
                          {canDelete ? "Select for deletion" : qr.status === "returned" ? "Returned QR — protected" : "Activated QR — protected"}
                        </label>
                        <div className="card-actions">
                          <button type="button" className="text-button" onClick={() => onPrintSingle ? onPrintSingle(qr) : printSingleQr(qr)}>
                            <Printer size={12} /> Print
                          </button>
                          <button type="button" className="text-button" onClick={() => onDownloadSingle ? onDownloadSingle(qr) : downloadQr(qr.code, qr.productName, qr.serial)}>
                            <Download size={12} /> Download
                          </button>
                          <ReturnSaleControls
                            compact
                            sale={{ id: qr.saleId, code: qr.code, status: qr.status }}
                            onReturnSale={onReturnSale}
                            actionClass="text-button delete-text-button"
                          />
                          {isUnusedQr(qr) && <button className="text-button" onClick={() => openSellModal(qr)}>Activate sale</button>}
                          {["generated", "inactive"].includes(qr.status) && <button className="text-button delete-text-button" onClick={() => window.confirm(`Delete QR ${qr.code}?`) && onDeleteQr(qr.code)}>Delete</button>}
                        </div>
                      </div>
                    </article>
                  )})}
                  </div>
                  {folderQrTotal ? (
                    <Pagination
                      page={safeFolderQrPage}
                      pageCount={folderQrPageCount}
                      total={folderQrTotal}
                      pageSize={FOLDER_QR_PAGE_SIZE}
                      start={folderQrStart}
                      onPage={setFolderQrPage}
                      itemLabel="QR codes"
                    />
                  ) : (
                    <Empty
                      Icon={Search}
                      title="No matching QR codes"
                      text="Try a different search term or status filter."
                    />
                  )}
                </>
              )}
            </article>
          );
        })}
      </div>
      {loadingWorkspace && !qrs.length ? (
        <article className="panel" style={{ padding: "28px", textAlign: "center" }}>
          <LoaderCircle className="spin" size={24} style={{ color: "#0f766e" }} />
          <p style={{ margin: "10px 0 0", color: "#64748b" }}>{t("qrs.loadingFolders")}</p>
        </article>
      ) : !qrs.length ? (
        <Empty title={t("qrs.noQrsTitle")} text={t("qrs.noQrsText")} />
      ) : !visibleGroups.length ? (
        <Empty title={t("qrs.noMatchingFoldersTitle")} text={t("qrs.noMatchingFoldersText")} />
      ) : (
        folderPage.pageCount > 1 && (
          <Pagination
            page={folderPage.page}
            pageCount={folderPage.pageCount}
            total={folderPage.total}
            pageSize={FOLDER_PAGE_SIZE}
            start={folderPage.start}
            onPage={folderPage.setPage}
            itemLabel="folders"
          />
        )
      )}
      {selected && (
        <div className="modal-backdrop">
          <form className="detail-modal" onSubmit={handleSaleSubmit}>
            <button type="button" className="close-button" onClick={() => setSelected(null)}><X /></button>
            <h2>Activate Product Sale &amp; Warranty</h2>
            <p>This records the sale, activates the QR code, and immediately starts its warranty countdown.</p>
            
            <div className="product-summary-mini" style={{ background: "#f8fafc", padding: "10px 12px", borderRadius: "10px", margin: "10px 0 14px", border: "1px solid #e2e8f0" }}>
              <strong style={{ display: "block", color: "#0f172a" }}>{selected.productName} (Serial #{selected.serial})</strong>
              <small style={{ color: "#64748b" }}>Code: {selected.code} · Duration: {warrantyText(selected.warrantyDuration)}</small>
              {selected.defaultPrice != null && (
                <small style={{ display: "block", color: "#166534", marginTop: "2px", fontWeight: 600 }}>
                  Product Price: BDT {money(selected.defaultPrice)}
                </small>
              )}
            </div>

            <div className="form-grid">
              <label>
                Customer Name (Optional)
                <input
                  placeholder="e.g. Rahim Chowdhury"
                  value={saleForm.customerName}
                  onChange={(e) => setSaleForm({ ...saleForm, customerName: e.target.value })}
                />
              </label>

              <label>
                Customer Phone (Optional)
                <input
                  inputMode="tel"
                  placeholder="017XXXXXXXX"
                  value={saleForm.customerPhone}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSaleForm({ ...saleForm, customerPhone: v });
                    if (v.trim() && !isValidBdPhoneNumber(v)) {
                      setPhoneErr("Invalid BD mobile number");
                    } else {
                      setPhoneErr("");
                    }
                  }}
                />
                {phoneErr && <small style={{ color: "#ef4444" }}>{phoneErr}</small>}
              </label>
            </div>

            <div className="form-grid" style={{ marginTop: "10px" }}>
              <label>
                Actual Sale Price per unit (BDT)
                <input
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  placeholder={selected.defaultPrice != null ? `Default: ${money(selected.defaultPrice)}` : "0"}
                  value={saleForm.price}
                  onChange={(e) => {
                    setSaleForm({ ...saleForm, price: e.target.value });
                    if (priceErr) setPriceErr("");
                  }}
                />
                {priceErr && <small style={{ color: "#ef4444" }}>{priceErr}</small>}
              </label>

              <label>
                Quantity
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={saleForm.quantity}
                  onChange={(e) => setSaleForm({ ...saleForm, quantity: e.target.value })}
                />
                <small>Total: BDT {money((Number(saleForm.price) || 0) * (Math.max(1, Math.floor(Number(saleForm.quantity) || 1))))}</small>
              </label>

              <label>
                Customer Notes / Address (Optional)
                <input
                  placeholder="Customer address or invoice #"
                  value={saleForm.customerNotes}
                  onChange={(e) => setSaleForm({ ...saleForm, customerNotes: e.target.value })}
                />
              </label>
            </div>

            <button className="primary-button full" disabled={busy} style={{ marginTop: "18px" }}>
              {busy ? <LoaderCircle className="spin" size={16} /> : <CheckCircle2 size={16} />}
              Activate Warranty &amp; Record Sale
            </button>
          </form>
        </div>
      )}
      {addingGroup && (
        <div className="modal-backdrop">
          <form className="detail-modal" onSubmit={async (event) => { event.preventDefault(); await onAddToFolder(addingGroup, addition); setAddingGroup(null); }}>
            <button type="button" className="close-button" onClick={() => setAddingGroup(null)}><X /></button>
            <h2>Add QR codes</h2>
            <p>Add more QR codes for an existing product in <strong>{addingGroup.folderName || `QR folder ${addingGroup.requestId}`}</strong>.</p>
            <div className="form-grid">
              <label>Additional QR quantity<input required type="number" min="1" max="50000" value={addition.quantity} onChange={(event) => setAddition({ ...addition, quantity: event.target.value })} /></label>
            </div>
            <button className="primary-button full" disabled={busy} style={{ marginTop: "18px" }}>{busy ? <LoaderCircle className="spin" size={16} /> : <Plus size={16} />} Add QR codes to folder</button>
          </form>
        </div>
      )}
    </section>
  );
}
function saleRangeFromParams(type, from, to) {
  if (!type || type === "all") return allTimeRange();
  if (type === "custom") return from && to ? customRange(from, to) : allTimeRange();
  const now = new Date();
  if (type === "today") return todayRange(now);
  if (type === "yesterday") return yesterdayRange(now);
  if (type === "last7") return lastDaysRange(7, now);
  if (type === "last30") return lastDaysRange(30, now);
  if (type === "month") return monthRange(now.getFullYear(), now.getMonth());
  if (type === "lastMonth") return lastMonthRange(now);
  if (type === "year") return yearRange(now.getFullYear());
  return allTimeRange();
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadTextFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function printSalesTable(title, headers, rows) {
  const win = window.open("", "_blank", "width=980,height=720");
  if (!win) return;
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
  const body = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
    .join("");
  win.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
      `<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:24px;color:#0f172a}` +
      `h1{font-size:18px;margin:0 0 14px}table{border-collapse:collapse;width:100%;font-size:12px}` +
      `th,td{border:1px solid #dbe4ee;padding:6px 8px;text-align:left}th{background:#f1f5f9}</style>` +
      `</head><body><h1>${escapeHtml(title)}</h1><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`,
  );
  win.document.close();
  win.focus();
  win.print();
}

function Sales({ data, onReturnSale, reloadToken = 0 }) {
  const { t, formatMoney, formatNumber, formatError, formatCategory, formatPeriodLabel, formatDate } = useI18n();
  const [filters, setFilters] = useHashFilters([
    "q", "status", "sort", "range", "from", "to", "cats", "brands", "min", "max", "page",
  ]);
  const query = filters.q || "";
  const statusFilter = filters.status || "all";
  const sort = filters.sort || "newest";
  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const categoryKeys = useMemo(
    () => String(filters.cats || "").split(",").map((entry) => entry.trim()).filter(Boolean),
    [filters.cats],
  );
  const brand = filters.brands || "all";
  const minAmount = filters.min || "";
  const maxAmount = filters.max || "";
  const dateRange = useMemo(
    () => saleRangeFromParams(filters.range, filters.from, filters.to),
    [filters.range, filters.from, filters.to],
  );
  const bounds = rangeDateBounds(dateRange);

  const [result, setResult] = useState(() => ({ items: [], total: 0, page: 1, totalPages: 1, totals: null, facets: null }));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retrySeq, setRetrySeq] = useState(0);
  const [exportBusy, setExportBusy] = useState(false);
  const requestRef = useLatestRequest();

  useEffect(() => {
    const token = requestRef.begin();
    setLoading(true);
    setError("");
    api
      .analyticsSales({
        search: query.trim(),
        status: statusFilter,
        sort,
        categories: categoryKeys.join(","),
        brands: brand === "all" ? "" : brand,
        minAmount,
        maxAmount,
        fromDate: bounds.fromDate,
        toDate: bounds.toDate,
        page,
        pageSize: SALES_PAGE_SIZE,
      })
      .then((res) => {
        if (!requestRef.isCurrent(token)) return;
        setResult(res || { items: [], total: 0, page: 1, totalPages: 1, totals: null, facets: null });
      })
      .catch((err) => {
        if (!requestRef.isCurrent(token)) return;
        setError(formatError(err));
      })
      .finally(() => {
        if (requestRef.isCurrent(token)) setLoading(false);
      });
  }, [query, statusFilter, sort, categoryKeys, brand, minAmount, maxAmount, bounds.fromDate, bounds.toDate, page, reloadToken, retrySeq, formatError, requestRef]);

  const statusOptions = [
    ["all", t("sales.allStatuses")],
    ["active", t("sales.activeWarranty")],
    ["awaiting", t("sales.awaitingActivation")],
    ["expired", t("sales.warrantyExpired")],
    ["returned", t("sales.returnedOnly")],
    ["no_warranty", t("sales.noWarranty")],
  ];
  const sortOptions = [
    ["newest", t("sales.newestFirst")],
    ["oldest", t("sales.oldestFirst")],
    ["priceDesc", t("sales.priceHighLow")],
    ["priceAsc", t("sales.priceLowHigh")],
    ["name", t("sales.customerNameAsc")],
    ["brand", t("sales.brandAsc")],
  ];
  const brandOptions = [
    ["all", t("qrs.brandAny")],
    ...((result.facets?.brands) || []).map((entry) => [
      entry.value,
      entry.count
        ? `${entry.label || t("qrs.brandNone")} (${formatNumber(entry.count)})`
        : (entry.label || t("qrs.brandNone")),
    ]),
  ];
  const labelFor = (options, value) => {
    const found = options.find((option) => option[0] === value);
    return found ? found[1] : value;
  };

  const commitSearch = (next) => setFilters({ q: next, page: "" });
  const changeStatus = (value) => setFilters({ status: value === "all" ? "" : value, page: "" }, { replace: false });
  const changeSort = (value) => setFilters({ sort: value === "newest" ? "" : value, page: "" }, { replace: false });
  const changeCategory = (keys) => setFilters({ cats: keys.join(","), page: "" }, { replace: false });
  const changeBrand = (value) => setFilters({ brands: value === "all" ? "" : value, page: "" }, { replace: false });
  const changeAmount = ({ min, max }) => setFilters({ min, max, page: "" }, { replace: false });
  const changeRange = (range) => {
    if (!range || range.type === "all") {
      setFilters({ range: "", from: "", to: "", page: "" }, { replace: false });
      return;
    }
    if (range.type === "custom") {
      setFilters({ range: "custom", from: dateInputValue(range.start) || "", to: dateInputValue(range.end) || "", page: "" }, { replace: false });
      return;
    }
    setFilters({ range: range.type, from: "", to: "", page: "" }, { replace: false });
  };
  const changePage = (next) => setFilters({ page: String(next) }, { replace: false });
  const clearAll = () => setFilters({ q: "", status: "", range: "", from: "", to: "", cats: "", brands: "", min: "", max: "", page: "" }, { replace: false });

  const chips = [];
  if (query.trim()) {
    chips.push({ key: "q", label: `${t("common.search")}: ${query.trim()}`, onRemove: () => setFilters({ q: "", page: "" }) });
  }
  if (dateRange.type !== "all") {
    chips.push({ key: "range", label: formatPeriodLabel(dateRange), onRemove: () => setFilters({ range: "", from: "", to: "", page: "" }, { replace: false }) });
  }
  if (statusFilter !== "all") {
    chips.push({ key: "status", label: labelFor(statusOptions, statusFilter), onRemove: () => setFilters({ status: "", page: "" }, { replace: false }) });
  }
  for (const key of categoryKeys) {
    chips.push({
      key: `cat-${key}`,
      label: formatCategory(key),
      onRemove: () => setFilters({ cats: categoryKeys.filter((entry) => entry !== key).join(","), page: "" }, { replace: false }),
    });
  }
  if (brand !== "all") {
    chips.push({ key: "brand", label: labelFor(brandOptions, brand), onRemove: () => setFilters({ brands: "", page: "" }, { replace: false }) });
  }
  if (minAmount || maxAmount) {
    chips.push({
      key: "amount",
      label: `${t("searchFilters.amount")}: ${minAmount ? formatNumber(minAmount) : "0"}–${maxAmount ? formatNumber(maxAmount) : "∞"}`,
      onRemove: () => setFilters({ min: "", max: "", page: "" }, { replace: false }),
    });
  }
  const hasActiveFilters = chips.length > 0;

  const stats = data.stats || {};
  const filteredTotals = hasActiveFilters ? result.totals : null;
  const totalTx = filteredTotals ? Number(filteredTotals.count || 0) : Math.max(0, Number(stats.totalSales || 0) + Number(stats.totalReturns || 0));
  const netRevenue = filteredTotals ? Number(filteredTotals.amount || 0) : Number(stats.totalAmount || 0);
  const activeWarranties = filteredTotals ? Number(filteredTotals.active || 0) : Number(stats.activeWarranties || 0);
  const totalReturns = filteredTotals ? Number(filteredTotals.returns || 0) : Number(stats.totalReturns || 0);
  const hasAnySales = totalTx > 0 || result.total > 0 || (data.sales?.length || 0) > 0;
  const safePage = Math.max(1, Math.min(result.page || page, result.totalPages || 1));
  const startOffset = (safePage - 1) * SALES_PAGE_SIZE;

  const saleStatusText = (sale) =>
    sale.status === "returned"
      ? t("common.returned")
      : (sale.activatedAt || sale.status === "activated")
        ? t("sales.activated")
        : t("sales.awaiting");

  const exportHeaders = [
    t("sales.soldAt"),
    t("common.code"),
    t("common.product"),
    t("common.brand"),
    t("qrs.filterCategory"),
    t("common.quantity"),
    t("common.amount"),
    t("common.customer"),
    t("common.phone"),
    t("common.status"),
    t("common.warranty"),
    t("sales.expirationAt"),
  ];
  const exportRow = (sale) => [
    formatDate(sale.saleDate || sale.soldAt),
    sale.code || "",
    sale.productName || "",
    sale.brandName || "",
    formatCategory(sale.category),
    Number(sale.quantity || 1),
    formatMoney(sale.actualPrice ?? sale.defaultPrice, { withCurrency: false }),
    sale.customerName || "",
    sale.customerPhone || "",
    saleStatusText(sale),
    sale.warrantyStatus ? t(`common.${sale.warrantyStatus}`) || sale.warrantyStatus : t("common.noWarranty"),
    sale.warrantyExpiresAt ? formatDate(sale.warrantyExpiresAt) : "",
  ];

  const fetchFilteredRows = () => api.analyticsSalesExport({
    search: query.trim(),
    status: statusFilter,
    sort,
    categories: categoryKeys.join(","),
    brands: brand === "all" ? "" : brand,
    minAmount,
    maxAmount,
    fromDate: bounds.fromDate,
    toDate: bounds.toDate,
  });

  const handleExport = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    setNotice("");
    try {
      const res = await fetchFilteredRows();
      const items = res?.items || [];
      if (!items.length) {
        setNotice(t("sales.exportEmpty"));
        return;
      }
      const lines = [exportHeaders.map(csvCell).join(",")];
      for (const sale of items) lines.push(exportRow(sale).map(csvCell).join(","));
      const stamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(`warq-sales-${stamp}.csv`, `\ufeff${lines.join("\r\n")}`, "text/csv;charset=utf-8");
    } catch (err) {
      setError(formatError(err));
    } finally {
      setExportBusy(false);
    }
  };

  const handlePrint = async () => {
    setNotice("");
    try {
      const res = await fetchFilteredRows();
      const items = res?.items || [];
      if (!items.length) {
        setNotice(t("sales.exportEmpty"));
        return;
      }
      printSalesTable(t("sales.title"), exportHeaders, items.map(exportRow));
    } catch (err) {
      setError(formatError(err));
    }
  };

  return (
    <section className="page">
      <div className="page-title">
        <span className="eyebrow">{t("sales.eyebrow")}</span>
        <h1>{t("sales.title")}</h1>
        <p>{t("sales.subtitle")}</p>
      </div>
      {hasAnySales && (
        <div className="sales-summary-grid">
          <div className="sales-summary-stat">
            <span className="sales-stat-icon green"><ShoppingBag size={18} /></span>
            <div>
              <small>{t("sales.totalTx")}</small>
              <strong>{formatNumber(totalTx)}</strong>
            </div>
          </div>
          <div className="sales-summary-stat">
            <span className="sales-stat-icon blue"><CircleDollarSign size={18} /></span>
            <div>
              <small>{t("sales.realizedRev")}</small>
              <strong>{formatMoney(netRevenue)}</strong>
            </div>
          </div>
          <div className="sales-summary-stat">
            <span className="sales-stat-icon teal"><ShieldCheck size={18} /></span>
            <div>
              <small>{t("sales.activeWarr")}</small>
              <strong>{formatNumber(activeWarranties)}</strong>
            </div>
          </div>
          <div className="sales-summary-stat">
            <span className="sales-stat-icon orange"><RotateCcw size={18} /></span>
            <div>
              <small>{t("sales.returnsRec")}</small>
              <strong>{formatNumber(totalReturns)}</strong>
            </div>
          </div>
        </div>
      )}
      <article className="panel recent-sales">
        <FilterBar className="sales-filter-bar">
          <SearchBar
            value={query}
            onSearch={commitSearch}
            placeholder={t("sales.searchPlaceholder")}
            label={t("common.search")}
            loading={loading}
            resultsText={hasActiveFilters ? t("sales.resultsFor", { count: formatNumber(result.total || 0) }) : ""}
          />
          <DateRangeFilter value={dateRange} onChange={changeRange} label={t("searchFilters.dateRange")} />
          <CategoryFilter
            label={t("qrs.filterCategory")}
            value={categoryKeys}
            onChange={changeCategory}
            counts={result.facets?.categories || null}
            placeholder={t("categoryFilter.all")}
          />
          <DataToolbarSelect
            label={t("qrs.filterBrand")}
            value={brand}
            onChange={changeBrand}
            options={brandOptions}
            searchable
            searchPlaceholder={t("qrs.searchBrandPlaceholder")}
            emptyText={t("qrs.noBrandMatches")}
          />
          <DataToolbarSelect
            label={t("sales.statusLabel")}
            value={statusFilter}
            onChange={changeStatus}
            options={statusOptions}
          />
          <NumberRangeFilter
            value={{ min: minAmount, max: maxAmount }}
            onChange={changeAmount}
            label={t("searchFilters.amount")}
          />
          <DataToolbarSelect
            label={t("sales.sortLabel")}
            value={sort}
            onChange={changeSort}
            options={sortOptions}
          />
          <div className="sales-toolbar-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={handleExport}
              disabled={exportBusy || !result.total}
            >
              {exportBusy ? <LoaderCircle className="spin" size={14} /> : <Download size={14} />}
              {exportBusy ? t("sales.exporting") : t("sales.exportCsv")}
            </button>
            <button type="button" className="secondary-button" onClick={handlePrint} disabled={!result.total}>
              <Printer size={14} /> {t("sales.printList")}
            </button>
          </div>
        </FilterBar>
        <ActiveFilterChips filters={chips} onClearAll={clearAll} clearLabel={t("common.clearAll")} />
        {notice ? <p className="sales-filter-note" role="status">{notice}</p> : null}
        {hasActiveFilters ? (
          <p className="sales-filter-note" aria-live="polite">
            {t("sales.filteredTotals")}: {formatNumber(result.total || 0)}
            {result.totals ? ` · ${formatMoney(result.totals.amount || 0)} · ${formatNumber(result.totals.returns || 0)} ${t("common.returns")}` : ""}
          </p>
        ) : null}
        {error ? (
          <Empty
            Icon={AlertCircle}
            title={t("sales.loadError")}
            text={error}
            actionLabel={t("common.retry")}
            onAction={() => setRetrySeq((s) => s + 1)}
          />
        ) : loading && !result.items.length ? (
          <div style={{ padding: "26px", textAlign: "center" }}>
            <LoaderCircle className="spin" size={24} style={{ color: "#0f766e" }} />
            <p style={{ margin: "8px 0 0", color: "#64748b" }}>{t("sales.loadingSales")}</p>
          </div>
        ) : result.items.length ? (
          <>
            {result.items.map((sale) => (
              <SaleRow key={sale.id} sale={sale} onReturnSale={onReturnSale} query={query} />
            ))}
            <Pagination
              page={safePage}
              pageCount={Math.max(1, result.totalPages || 1)}
              total={result.total || 0}
              pageSize={SALES_PAGE_SIZE}
              start={startOffset}
              onPage={changePage}
            />
          </>
        ) : hasActiveFilters ? (
          <Empty
            Icon={Search}
            title={t("sales.noMatching")}
            text={t("sales.noMatchingText")}
          />
        ) : (
          <Empty
            Icon={ShoppingBag}
            title={t("sales.noSales")}
            text={t("sales.noSalesText")}
          />
        )}
      </article>
    </section>
  );
}
function addressesAreSame(shopAddress, deliveryAddress) {
  const shop = String(shopAddress || "").trim();
  const delivery = String(deliveryAddress || "").trim();
  return Boolean(shop) && shop === delivery;
}

function normalizeLocationFields(district, upazila) {
  const districtName = String(district || "").trim();
  const match = BD_DISTRICTS.find(
    (item) => item.name.toLowerCase() === districtName.toLowerCase(),
  );
  const resolvedDistrict = match?.name || districtName;
  const upazilas = getUpazilasForDistrict(resolvedDistrict);
  const upazilaName = String(upazila || "").trim();
  const resolvedUpazila =
    upazilas.find((name) => name.toLowerCase() === upazilaName.toLowerCase()) || "";
  return { district: resolvedDistrict, upazila: resolvedUpazila };
}

function Profile({
  data,
  onSave,
  onPhotoSave,
  onPhotoRemove,
  onLanguageChange,
  onRead,
  onDeleteNotification,
  onClearNotifications,
  busy,
  required = false,
}) {
  const { t, lang, formatMoney, formatNumber, formatDateWithDay, formatError } = useI18n();
  const buildForm = (user) => {
    const location = normalizeLocationFields(user?.district, user?.upazila);
    return {
      name: user?.name || "",
      shopName: user?.shopName || "",
      email: user?.email || auth?.currentUser?.email || "",
      mobile: user?.mobile || "",
      shopAddress: user?.shopAddress || "",
      deliveryAddress: user?.deliveryAddress || "",
      district: location.district,
      upazila: location.upazila,
      bio: user?.bio || "",
    };
  };
  const [form, setForm] = useState(() => buildForm(data.user));
  const [phoneError, setPhoneError] = useState("");
  const [sameAddress, setSameAddress] = useState(() =>
    addressesAreSame(data.user?.shopAddress, data.user?.deliveryAddress),
  );
  // Optional profile picture with client-side optimization + live upload progress + retry
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoPhase, setPhotoPhase] = useState("");
  const [uploadPct, setUploadPct] = useState(0);
  const [photoError, setPhotoError] = useState("");
  const [failedPhotoFile, setFailedPhotoFile] = useState(null);
  const [langBusy, setLangBusy] = useState(false);
  const savedPhotoUrl = data.user?.photoUrl || "";
  const photoSrc = photoPreview || savedPhotoUrl;
  const photoInitials = (data.user?.name || data.user?.shopName || "U")
    .trim()
    .slice(0, 1)
    .toUpperCase();
  const unreadCount = (data.notifications || []).filter((note) => !note.readAt).length;

  useEffect(() => {
    if (!data.user) return;
    setForm(buildForm(data.user));
    setSameAddress(
      addressesAreSame(data.user.shopAddress, data.user.deliveryAddress),
    );
  }, [data.user?.uid, data.user?.email]);

  // Clear the local preview once the saved picture matches what we uploaded.
  useEffect(() => {
    if (photoPreview && savedPhotoUrl) setPhotoPreview("");
  }, [savedPhotoUrl]);

  const applyPhotoFile = async (file) => {
    if (!file || photoBusy) return;
    setPhotoError("");
    setFailedPhotoFile(null);
    setPhotoBusy(true);
    setPhotoPhase("compressing");
    setUploadPct(0);
    let compressed;
    try {
      compressed = await compressProfileImage(file, {
        maxDimension: 512,
        targetMaxBytes: 160 * 1024,
      });
    } catch (error) {
      setPhotoError(error?.message || t("errors.generic"));
      setPhotoBusy(false);
      setPhotoPhase("");
      return;
    }
    setPhotoPreview(compressed.dataUrl);
    setPhotoPhase("uploading");
    setUploadPct(5);
    try {
      await onPhotoSave?.(compressed.dataUrl, (pct) => {
        setUploadPct(Math.max(5, Math.min(100, Number(pct) || 0)));
      });
      setFailedPhotoFile(null);
    } catch (error) {
      setPhotoError(formatError(error));
      setFailedPhotoFile(file);
      setPhotoPreview("");
    } finally {
      setPhotoBusy(false);
      setPhotoPhase("");
      setUploadPct(0);
    }
  };

  const removePhoto = async () => {
    if (photoBusy || !photoSrc) return;
    setPhotoError("");
    setFailedPhotoFile(null);
    setPhotoBusy(true);
    setPhotoPhase("saving");
    try {
      await onPhotoRemove?.();
      setPhotoPreview("");
    } catch (error) {
      setPhotoError(formatError(error));
    } finally {
      setPhotoBusy(false);
      setPhotoPhase("");
    }
  };

  useEffect(() => {
    if (!data.user) return;
    setSameAddress(
      addressesAreSame(data.user.shopAddress, data.user.deliveryAddress),
    );
  }, [data.user?.shopAddress, data.user?.deliveryAddress, data.user?.sameAsShopAddress]);

  const handleDistrictChange = (nextDistrict) => {
    const location = normalizeLocationFields(nextDistrict, "");
    setForm((prev) => ({
      ...prev,
      district: location.district,
      upazila: "",
    }));
  };

  const handleUpazilaChange = (nextUpazila) => {
    setForm((prev) => {
      const location = normalizeLocationFields(prev.district, nextUpazila);
      return {
        ...prev,
        district: location.district,
        upazila: location.upazila,
      };
    });
  };

  const handlePhoneChange = (e) => {
    const val = e.target.value;
    setForm((prev) => ({ ...prev, mobile: val }));
    if (val.trim() && !isValidBdPhoneNumber(val)) {
      setPhoneError(t("profile.invalidBdNumber"));
    } else {
      setPhoneError("");
    }
  };

  const handleShopAddressChange = (e) => {
    const addr = e.target.value;
    setForm((prev) => {
      const deliveryAddress = sameAddress ? addr : prev.deliveryAddress;
      if (!sameAddress) {
        setSameAddress(addressesAreSame(addr, prev.deliveryAddress));
      }
      return {
        ...prev,
        shopAddress: addr,
        deliveryAddress,
      };
    });
  };

  const handleDeliveryAddressChange = (e) => {
    const value = e.target.value;
    setForm((prev) => {
      setSameAddress(addressesAreSame(prev.shopAddress, value));
      return { ...prev, deliveryAddress: value };
    });
  };

  const handleToggleSameAddress = (checked) => {
    setSameAddress(checked);
    if (checked) {
      setForm((prev) => ({ ...prev, deliveryAddress: prev.shopAddress }));
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const location = normalizeLocationFields(form.district, form.upazila);
    const shopAddress = form.shopAddress.trim();
    const deliveryAddress = sameAddress
      ? shopAddress
      : form.deliveryAddress.trim();
    const sameAsShopAddress = addressesAreSame(shopAddress, deliveryAddress);
    if (
      !form.name.trim() ||
      !form.shopName.trim() ||
      !shopAddress ||
      !deliveryAddress ||
      !location.district ||
      !location.upazila
    ) {
      alert(t("profile.fillMandatory"));
      return;
    }
    if (!isValidBdPhoneNumber(form.mobile)) {
      setPhoneError(t("profile.validPhoneRequired"));
      return;
    }
    onSave({
      ...form,
      name: form.name.trim(),
      shopName: form.shopName.trim(),
      email: (form.email || data.user?.email || auth?.currentUser?.email || "").trim().toLowerCase(),
      shopAddress,
      deliveryAddress,
      sameAsShopAddress,
      district: location.district,
      upazila: location.upazila,
      bio: form.bio ? form.bio.trim() : "",
      mobile: formatBdPhoneNumber(form.mobile),
    });
  };

  const handleSelectLanguage = async (nextLang) => {
    if (langBusy || nextLang === lang) return;
    setLangBusy(true);
    try {
      await onLanguageChange?.(nextLang);
    } finally {
      setLangBusy(false);
    }
  };

  const photoButtonLabel =
    photoPhase === "compressing"
      ? t("profile.compressingPhoto")
      : photoPhase === "uploading"
        ? t("profile.uploadingPhoto", { pct: formatNumber(uploadPct) })
        : photoBusy
          ? t("profile.savingPhoto")
          : photoSrc
            ? t("profile.replacePhoto")
            : t("profile.uploadPhoto");

  return (
    <section className="page narrow-page profile-onboarding-page">
      <div className="page-title profile-page-header">
        <span className="eyebrow">
          <Store size={14} /> {required ? t("profile.stepEyebrow") : t("profile.eyebrow")}
        </span>
        <h1>{required ? t("profile.setupTitle") : t("profile.title")}</h1>
        <p>{required ? t("profile.setupDesc") : t("profile.desc")}</p>
      </div>

      <form className="profile-enhanced-form" onSubmit={handleSubmit}>
        {/* App Language Preference */}
        <div className="profile-form-section">
          <div className="profile-section-header">
            <span className="profile-section-icon"><Globe size={16} /></span>
            <div>
              <h3>{t("profile.languageTitle")}</h3>
              <p>{t("profile.languageDesc")}</p>
            </div>
          </div>
          <div className="language-switcher-grid" role="group" aria-label={t("common.language")}>
            <button
              type="button"
              className={`language-option-btn ${lang === "en" ? "active" : ""}`}
              disabled={langBusy}
              onClick={() => handleSelectLanguage("en")}
              data-testid="lang-option-en"
            >
              <div>
                <strong>English</strong>
                <small>English interface &amp; formatting</small>
              </div>
              {lang === "en" ? <CheckCircle2 size={18} color="#159f70" /> : null}
            </button>
            <button
              type="button"
              className={`language-option-btn ${lang === "bn" ? "active" : ""}`}
              disabled={langBusy}
              onClick={() => handleSelectLanguage("bn")}
              data-testid="lang-option-bn"
            >
              <div>
                <strong>বাংলা (Bengali)</strong>
                <small>বাংলা ইন্টারফেস, সংখ্যা ও টাকা (৳)</small>
              </div>
              {lang === "bn" ? <CheckCircle2 size={18} color="#159f70" /> : null}
            </button>
          </div>
        </div>

        {/* Optional profile picture */}
        <div className="profile-form-section">
          <div className="profile-section-header">
            <span className="profile-section-icon"><ImagePlus size={16} /></span>
            <div>
              <h3>{t("profile.photoTitle")}</h3>
              <p>{t("profile.photoDesc")}</p>
            </div>
          </div>

          <div className="profile-photo-row">
            <div className="profile-photo-preview">
              {photoSrc ? (
                <img src={photoSrc} alt={t("profile.photoTitle")} />
              ) : (
                <span className="profile-photo-initials">{photoInitials}</span>
              )}
            </div>
            <div className="profile-photo-controls">
              <div className="profile-photo-actions">
                <label className={`upload-action upload-action-primary ${photoBusy ? "is-busy" : ""}`}>
                  {photoBusy ? <LoaderCircle className="spin" size={14} /> : <ImagePlus size={14} />}
                  {photoButtonLabel}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    disabled={photoBusy}
                    onChange={async (event) => {
                      await applyPhotoFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
                {photoSrc && (
                  <button
                    type="button"
                    className="upload-action upload-action-ghost"
                    disabled={photoBusy}
                    onClick={removePhoto}
                  >
                    <Trash2 size={14} /> {t("profile.removePhoto")}
                  </button>
                )}
              </div>
              {photoBusy && (photoPhase === "compressing" || photoPhase === "uploading") ? (
                <div className="upload-progress-wrap" role="progressbar" aria-valuenow={uploadPct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="upload-progress-track">
                    <div className="upload-progress-fill" style={{ width: `${photoPhase === "compressing" ? 20 : uploadPct}%` }} />
                  </div>
                  <span className="upload-progress-text">
                    {photoPhase === "compressing"
                      ? t("profile.compressingPhoto")
                      : t("profile.uploadingPhoto", { pct: formatNumber(uploadPct) })}
                  </span>
                </div>
              ) : null}
              <small className="field-hint">{t("profile.photoHint")}</small>
              {photoError && (
                <div className="photo-error-row">
                  <small className="field-error">{photoError}</small>
                  {failedPhotoFile ? (
                    <button
                      type="button"
                      className="small-action"
                      onClick={() => applyPhotoFile(failedPhotoFile)}
                    >
                      <RefreshCcw size={12} /> {t("profile.retryUpload")}
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Store Identity */}
        <div className="profile-form-section">
          <div className="profile-section-header">
            <span className="profile-section-icon"><Store size={16} /></span>
            <div>
              <h3>{t("profile.storeTitle")}</h3>
              <p>{t("profile.storeDesc")}</p>
            </div>
          </div>

          <div className="form-grid">
            <label>
              {t("profile.fullName")}
              <input
                required
                placeholder="e.g. Sujon Ahmed"
                value={form.name}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) => ({ ...prev, name: val }));
                }}
              />
            </label>
            <label>
              {t("profile.shopName")}
              <input
                required
                placeholder="e.g. TechZone Electronics"
                value={form.shopName}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) => ({ ...prev, shopName: val }));
                }}
              />
            </label>
          </div>
        </div>

        {/* Contact Details */}
        <div className="profile-form-section">
          <div className="profile-section-header">
            <span className="profile-section-icon"><Phone size={16} /></span>
            <div>
              <h3>{t("profile.contactTitle")}</h3>
              <p>{t("profile.contactDesc")}</p>
            </div>
          </div>

          <div className="form-grid">
            <label>
              {t("profile.emailLabel")}
              <input
                type="email"
                value={form.email || data.user?.email || auth?.currentUser?.email || ""}
                readOnly
                disabled
                className="profile-email-readonly"
                placeholder="user@example.com"
              />
              <small className="field-hint">{t("profile.emailAutoSaved")}</small>
            </label>

            <label>
              {t("profile.mobileLabel")}
              <input
                required
                inputMode="tel"
                placeholder="017XXXXXXXX or +88017XXXXXXXX"
                value={form.mobile}
                onChange={handlePhoneChange}
              />
              {form.mobile.trim() ? (
                isValidBdPhoneNumber(form.mobile) ? (
                  <span className="phone-validation-indicator valid">
                    <CheckCircle2 size={13} /> {t("profile.validBdNumber", { num: formatBdPhoneNumber(form.mobile) })}
                  </span>
                ) : (
                  <span className="phone-validation-indicator invalid">
                    <AlertCircle size={13} /> {phoneError || t("profile.invalidBdNumber")}
                  </span>
                )
              ) : (
                <small className="field-hint">{t("profile.mobileHint")}</small>
              )}
            </label>
          </div>
        </div>

        {/* Location */}
        <div className="profile-form-section">
          <div className="profile-section-header">
            <span className="profile-section-icon"><MapPin size={16} /></span>
            <div>
              <h3>{t("profile.locationTitle")}</h3>
              <p>{t("profile.locationDesc")}</p>
            </div>
          </div>

          <LocationPicker
            district={form.district}
            upazila={form.upazila}
            onDistrictChange={handleDistrictChange}
            onUpazilaChange={handleUpazilaChange}
          />
        </div>

        {/* Physical & Delivery Addresses */}
        <div className="profile-form-section">
          <div className="profile-section-header">
            <span className="profile-section-icon"><MapPin size={16} /></span>
            <div>
              <h3>{t("profile.addressesTitle")}</h3>
              <p>{t("profile.addressesDesc")}</p>
            </div>
          </div>

          <label>
            {t("profile.shopAddress")}
            <textarea
              required
              rows={2}
              placeholder="e.g. Shop #14, Level 2, Eastern Plaza, Hatirpool, Dhaka"
              value={form.shopAddress}
              onChange={handleShopAddressChange}
            />
          </label>

          <div className="profile-address-block">
            <div className="profile-delivery-header">
              <span className="profile-field-label">{t("profile.deliveryAddress")}</span>
              <label className="profile-same-address">
                <input
                  type="checkbox"
                  checked={sameAddress}
                  onChange={(e) => handleToggleSameAddress(e.target.checked)}
                />
                {t("profile.sameAsShop")}
              </label>
            </div>
            <textarea
              required
              rows={2}
              value={form.deliveryAddress}
              disabled={sameAddress}
              onChange={handleDeliveryAddressChange}
            />
          </div>
        </div>

        {/* Bio / Notes */}
        <div className="profile-form-section">
          <div className="profile-section-header">
            <span className="profile-section-icon"><Info size={16} /></span>
            <div>
              <h3>{t("profile.bioTitle")}</h3>
              <p>{t("profile.bioDesc")}</p>
            </div>
          </div>

          <textarea
            rows={2}
            value={form.bio}
            onChange={(e) => {
              const val = e.target.value;
              setForm((prev) => ({ ...prev, bio: val }));
            }}
          />
        </div>

        <LoadingButton
          type="submit"
          className="primary-button full profile-submit-btn"
          busy={busy}
          loadingText={t("profile.savingProfile")}
        >
          {!busy && <CheckCircle2 size={18} />}
          {required ? t("profile.saveLaunch") : t("profile.updateProfile")}
        </LoadingButton>
      </form>

      {!required && (
        <article className="panel" style={{ padding: "22px 24px", marginTop: "24px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
            <h2 style={{ margin: 0, fontSize: "17px", display: "flex", alignItems: "center", gap: "8px" }}>
              <TrendingUp size={18} color="#0d9488" /> {t("profile.statsTitle")}
            </h2>
            <span className="pill success" style={{ fontSize: "11px" }}>{t("profile.liveOverview")}</span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "12px" }}>
            <div style={{ background: "#f0fdf4", padding: "12px 14px", borderRadius: "10px", border: "1px solid #bbf7d0" }}>
              <span style={{ fontSize: "11px", color: "#15803d", display: "block", fontWeight: "600" }}>{t("profile.statNetProfit")}</span>
              <strong style={{ fontSize: "17px", color: "#15803d" }}>{formatMoney(data.stats?.totalProfit || 0)}</strong>
            </div>

            <div style={{ background: "#eff6ff", padding: "12px 14px", borderRadius: "10px", border: "1px solid #bfdbfe" }}>
              <span style={{ fontSize: "11px", color: "#1d4ed8", display: "block", fontWeight: "600" }}>{t("profile.statRevenue")}</span>
              <strong style={{ fontSize: "17px", color: "#1d4ed8" }}>{formatMoney(data.stats?.totalAmount || 0)}</strong>
            </div>

            <div style={{ background: "#f8fafc", padding: "12px 14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
              <span style={{ fontSize: "11px", color: "#64748b", display: "block", fontWeight: "600" }}>{t("profile.statProducts")}</span>
              <strong style={{ fontSize: "17px", color: "#0f172a" }}>{formatNumber(data.stats?.totalProducts || 0)}</strong>
            </div>

            <div style={{ background: "#f8fafc", padding: "12px 14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
              <span style={{ fontSize: "11px", color: "#64748b", display: "block", fontWeight: "600" }}>{t("profile.statSold")}</span>
              <strong style={{ fontSize: "17px", color: "#0f172a" }}>{formatNumber(data.stats?.totalSales || 0)}</strong>
            </div>

            <div style={{ background: "#f8fafc", padding: "12px 14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
              <span style={{ fontSize: "11px", color: "#64748b", display: "block", fontWeight: "600" }}>{t("profile.statQrsGen")}</span>
              <strong style={{ fontSize: "17px", color: "#0f172a" }}>{formatNumber(data.stats?.totalQrs || 0)}</strong>
            </div>

            <div style={{ background: "#faf5ff", padding: "12px 14px", borderRadius: "10px", border: "1px solid #e9d5ff" }}>
              <span style={{ fontSize: "11px", color: "#7e22ce", display: "block", fontWeight: "600" }}>{t("profile.statQrsAct")}</span>
              <strong style={{ fontSize: "17px", color: "#7e22ce" }}>{formatNumber(data.stats?.activatedQrs || 0)}</strong>
            </div>

            <div style={{ background: "#fff7ed", padding: "12px 14px", borderRadius: "10px", border: "1px solid #fed7aa" }}>
              <span style={{ fontSize: "11px", color: "#c2410c", display: "block", fontWeight: "600" }}>{t("profile.statQrsExp")}</span>
              <strong style={{ fontSize: "17px", color: "#c2410c" }}>{formatNumber(data.stats?.expiredWarranties || data.stats?.expiredQrs || 0)}</strong>
            </div>

            <div style={{ background: "#fff7ed", padding: "12px 14px", borderRadius: "10px", border: "1px solid #fed7aa" }}>
              <span style={{ fontSize: "11px", color: "#c2410c", display: "block", fontWeight: "600" }}>{t("profile.statReturns")}</span>
              <strong style={{ fontSize: "17px", color: "#c2410c" }}>{formatNumber(data.stats?.totalReturns || 0)}</strong>
            </div>

            <div style={{ background: "#f8fafc", padding: "12px 14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
              <span style={{ fontSize: "11px", color: "#64748b", display: "block", fontWeight: "600" }}>{t("profile.statQrsAvail")}</span>
              <strong style={{ fontSize: "17px", color: "#0f172a" }}>{formatNumber(data.stats?.availableQr || 0)}</strong>
            </div>

            <div style={{ background: "#f0fdf4", padding: "12px 14px", borderRadius: "10px", border: "1px solid #bbf7d0" }}>
              <span style={{ fontSize: "11px", color: "#15803d", display: "block", fontWeight: "600" }}>{t("profile.statActiveWarr")}</span>
              <strong style={{ fontSize: "17px", color: "#15803d" }}>{formatNumber(data.stats?.activeWarranties || 0)}</strong>
            </div>

            <div style={{ background: "#fff7ed", padding: "12px 14px", borderRadius: "10px", border: "1px solid #fed7aa" }}>
              <span style={{ fontSize: "11px", color: "#c2410c", display: "block", fontWeight: "600" }}>{t("profile.statExpiredWarr")}</span>
              <strong style={{ fontSize: "17px", color: "#c2410c" }}>{formatNumber(data.stats?.expiredWarranties || 0)}</strong>
            </div>
          </div>
        </article>
      )}

      <article className="panel" style={{ padding: "22px 24px", marginTop: "24px" }}>
        <div className="notifications-header-wrap">
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <h2 style={{ margin: 0, fontSize: "17px", display: "flex", alignItems: "center", gap: "8px" }}>
              <Bell size={18} color="#0d9488" /> {t("profile.messagesTitle")}
            </h2>
            {unreadCount > 0 && (
              <span className="notifications-count-badge">{t("profile.unreadBadge", { count: formatNumber(unreadCount) })}</span>
            )}
          </div>
          {data.notifications?.length > 0 && onClearNotifications && (
            <button
              type="button"
              className="clear-all-notif-btn"
              onClick={onClearNotifications}
              title={t("profile.clearAllTitle")}
            >
              <Trash2 size={12} /> {t("common.clearAll")}
            </button>
          )}
        </div>

        {data.notifications?.length ? (
          <div className="notifications-list">
            {data.notifications.map((note) => (
              <div
                className={`notification-card ${!note.readAt ? "unread" : ""}`}
                key={note.id}
                onClick={() => !note.readAt && onRead?.(note.id)}
                style={{ cursor: !note.readAt ? "pointer" : "default" }}
              >
                <div className="notification-card-top">
                  <h3 className="notification-card-title">
                    {!note.readAt && <span className="pulse-dot" style={{ flexShrink: 0 }}></span>}
                    {note.title || t("profile.notificationFallbackTitle")}
                  </h3>
                  {onDeleteNotification && (
                    <button
                      type="button"
                      className="notification-del-btn"
                      title={t("profile.deleteNotification")}
                      aria-label={t("profile.deleteNotification")}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteNotification(note.id);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                <p className="notification-card-body">{note.message}</p>
                <div className="notification-card-footer">
                  <span>{formatDateWithDay(note.createdAt)}</span>
                  <span className={note.readAt ? "pill neutral" : "pill success"} style={{ fontSize: "10px", padding: "2px 8px" }}>
                    {note.readAt ? t("profile.read") : t("profile.newBadge")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            Icon={Bell}
            title={t("profile.noNotifications")}
            text={t("profile.noNotificationsText")}
          />
        )}
      </article>
    </section>
  );
}

function NotificationsView({
  data,
  onBack,
  onRead,
  onDeleteNotification,
  onClearNotifications,
  busy,
}) {
  const { t, formatNumber, formatDateWithDay } = useI18n();
  const [filter, setFilter] = useState("all");
  const notifications = useMemo(() => data?.notifications || [], [data?.notifications]);
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.readAt).length,
    [notifications],
  );
  const readCount = notifications.length - unreadCount;

  const filteredNotifications = useMemo(() => {
    if (filter === "unread") return notifications.filter((n) => !n.readAt);
    if (filter === "read") return notifications.filter((n) => Boolean(n.readAt));
    return notifications;
  }, [notifications, filter]);

  return (
    <section className="page notifications-page">
      <div className="page-title row-title">
        <div>
          <span className="eyebrow">{t("notifications.eyebrow")}</span>
          <h1 style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span>{t("notifications.title")}</span>
            {unreadCount > 0 && (
              <span className="notifications-count-badge">{t("profile.unreadBadge", { count: formatNumber(unreadCount) })}</span>
            )}
          </h1>
          <p>{t("notifications.subtitle")}</p>
        </div>
        <div className="row-actions" style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          {onBack && (
            <button type="button" className="secondary-button" onClick={onBack}>
              {t("common.backToDashboard")}
            </button>
          )}
        </div>
      </div>

      <article className="panel notifications-panel" style={{ padding: "22px 24px" }}>
        {notifications.length > 0 && (
          <div className="notifications-filter-bar">
            <button
              type="button"
              className={`filter-pill ${filter === "all" ? "active" : ""}`}
              onClick={() => setFilter("all")}
            >
              {t("common.all")} <span className="pill-count">{formatNumber(notifications.length)}</span>
            </button>
            <button
              type="button"
              className={`filter-pill ${filter === "unread" ? "active" : ""}`}
              onClick={() => setFilter("unread")}
            >
              {t("notifications.unread")} <span className="pill-count">{formatNumber(unreadCount)}</span>
            </button>
            <button
              type="button"
              className={`filter-pill ${filter === "read" ? "active" : ""}`}
              onClick={() => setFilter("read")}
            >
              {t("profile.read")} <span className="pill-count">{formatNumber(readCount)}</span>
            </button>
            {onClearNotifications && (
              <button
                type="button"
                className="clear-all-notif-btn"
                onClick={() => {
                  if (window.confirm(t("notifications.confirmClear"))) {
                    onClearNotifications();
                  }
                }}
                title={t("profile.clearAllTitle")}
              >
                <Trash2 size={13} />
                <span>{t("common.clearAll")}</span>
              </button>
            )}
          </div>
        )}

        {filteredNotifications.length > 0 ? (
          <div className="notifications-list">
            {filteredNotifications.map((note) => (
              <div
                key={note.id}
                className={`notification-card ${!note.readAt ? "unread" : ""}`}
                onClick={() => !note.readAt && onRead?.(note.id)}
                style={{ cursor: !note.readAt ? "pointer" : "default" }}
                title={!note.readAt ? t("notifications.markRead") : undefined}
              >
                <div className="notification-card-top">
                  <h3 className="notification-card-title">
                    {!note.readAt && <span className="pulse-dot" style={{ flexShrink: 0 }}></span>}
                    <span>{note.title || t("profile.notificationFallbackTitle")}</span>
                  </h3>
                  <div className="notification-card-actions">
                    {!note.readAt && onRead && (
                      <button
                        type="button"
                        className="mark-read-inline-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRead(note.id);
                        }}
                        title={t("notifications.markRead")}
                      >
                        <Check size={13} />
                        <span>{t("notifications.markRead")}</span>
                      </button>
                    )}
                    {onDeleteNotification && (
                      <button
                        type="button"
                        className="notification-del-btn"
                        title={t("profile.deleteNotification")}
                        aria-label={t("profile.deleteNotification")}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteNotification(note.id);
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <p className="notification-card-body">{note.message}</p>
                <div className="notification-card-footer">
                  <span>{formatDateWithDay(note.createdAt)}</span>
                  <span
                    className={note.readAt ? "pill neutral" : "pill success"}
                    style={{ fontSize: "10px", padding: "2px 8px" }}
                  >
                    {note.readAt ? t("profile.read") : t("profile.newBadge")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            Icon={filter === "unread" ? CheckCircle2 : Bell}
            title={
              filter === "unread"
                ? t("notifications.noUnreadTitle")
                : filter === "read"
                  ? t("notifications.noReadTitle")
                  : t("profile.noNotifications")
            }
            text={
              filter === "unread"
                ? t("notifications.noUnreadText")
                : filter === "read"
                  ? t("notifications.noReadText")
                  : t("profile.noNotificationsText")
            }
          />
        )}
      </article>
    </section>
  );
}

function QrScanner({ onClose, onOpenInventory }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [processing, setProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState("");
  const scanHandler = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let reader = null;
    let resolving = false;

    const handleScan = async (decodedText) => {
      if (cancelled || resolving) return;
      resolving = true;
      setError("");
      setProcessing(true);
      setProcessingStatus("Verifying QR code…");
      try {
        if (reader?.isScanning) await reader.stop().catch(() => {});
        const code = scannedWarqCode(decodedText);
        if (!code) {
          const invalid = new Error("This is not a valid WarQ QR code.");
          invalid.code = "invalid-argument";
          throw invalid;
        }
        setProcessingStatus("Loading QR details…");
        const response = await api.getQr(code);
        if (!cancelled) setResult(response.qr);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
        resolving = false;
      } finally {
        if (!cancelled) {
          setProcessing(false);
          setProcessingStatus("");
        }
      }
    };

    scanHandler.current = handleScan;

    const startCamera = async () => {
      try {
        reader = await createQrScanner("warq-qr-reader", { verbose: false });
        await reader.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 230, height: 230 }, aspectRatio: 1 },
          handleScan,
          () => {},
        );
      } catch (err) {
        if (!cancelled)
          setError(
            "Camera access is unavailable. Allow camera access, or enter the QR ID below.",
          );
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      scanHandler.current = null;
      if (reader?.isScanning) reader.stop().catch(() => {});
    };
  }, [attempt]);

  const restart = () => {
    setResult(null);
    setError("");
    setManualCode("");
    setProcessing(false);
    setProcessingStatus("");
    setAttempt((value) => value + 1);
  };

  const submitManualCode = (event) => {
    event.preventDefault();
    if (processing || !manualCode.trim()) return;
    scanHandler.current?.(manualCode);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Scan a WarQ QR code"
    >
      <section className="scanner-modal">
        <button
          type="button"
          className="close-button"
          onClick={onClose}
          disabled={processing}
          aria-label="Close QR scanner"
        >
          <X />
        </button>
        <div className="scanner-title">
          <span className="scan-icon">
            <ScanLine />
          </span>
          <div>
            <span className="eyebrow">MOBILE QR SCANNER</span>
            <h2>Scan your product QR</h2>
          </div>
        </div>
        {processing ? (
          <div className="scanner-processing" aria-live="polite" role="status">
            <div className="scanner-processing-visual">
              <div className="scanner-laser-box">
                <QrCode size={42} className="scanner-pulse-icon" />
                <div className="scanner-laser-line"></div>
              </div>
            </div>
            <div className="scanner-processing-info">
              <div className="scanner-processing-heading">
                <LoaderCircle className="spin" size={18} />
                <h3>Processing QR Code…</h3>
              </div>
              <p className="scanner-processing-status">
                {processingStatus || "Verifying QR code…"}
              </p>
            </div>
            <div className="scanner-processing-bar-wrap">
              <div className="scanner-processing-bar"></div>
            </div>
            <p className="scanner-processing-hint">Please wait a moment while WarQ connects to the server.</p>
          </div>
        ) : result ? (
          <div className="scanner-result">
            <span className="scan-icon">
              <CheckCircle2 />
            </span>
            <h3>QR verified</h3>
            <p>This QR code belongs to your signed-in WarQ account.</p>
            <dl>
              <div>
                <dt>Product</dt>
                <dd>{result.productName}</dd>
              </div>
              <div>
                <dt>QR ID</dt>
                <dd>{result.code}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{result.status}</dd>
              </div>
            </dl>
            <div className="scanner-result-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={onOpenInventory}
              >
                <QrCode /> QR inventory
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={restart}
              >
                <ScanLine /> Scan another
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="scanner-helper">
              Scan a WarQ product code with your camera. For security, only QR
              codes owned by your signed-in account can be opened here.
            </p>
            <div id="warq-qr-reader" className="reader" />
            {error && (
              <div className="camera-error-box">
                <p className="camera-error">{error}</p>
                <button
                  type="button"
                  className="secondary-button"
                  style={{ marginTop: "8px", width: "100%", justifyContent: "center", display: "inline-flex", alignItems: "center", gap: "6px" }}
                  onClick={restart}
                >
                  <RefreshCcw size={14} /> Restart Camera / Try Again
                </button>
              </div>
            )}
            <form className="manual-scan" onSubmit={submitManualCode}>
              <span>Camera not available? Enter the QR ID instead.</span>
              <div>
                <input
                  value={manualCode}
                  onChange={(event) => setManualCode(event.target.value)}
                  placeholder="WQ-..."
                  aria-label="QR ID"
                  disabled={processing}
                />
                <button
                  type="submit"
                  className="primary-button"
                  disabled={!manualCode.trim() || processing}
                >
                  {processing ? <LoaderCircle className="spin" size={16} /> : <ScanLine size={16} />} Check
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}

function EnrichedQrScanner({
  onClose,
  onOpenInventory,
  onVerified,
  onOpenProduct,
  onRecordSale,
  onReturnSale,
}) {
const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [processing, setProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState("");
  const [pending, setPending] = useState(null);
  const [salePrice, setSalePrice] = useState("");
  const [salePriceErr, setSalePriceErr] = useState("");
  const [saleCustomer, setSaleCustomer] = useState({ name: "", phone: "", address: "", notes: "" });
  const [salePhoneErr, setSalePhoneErr] = useState("");
  const scanHandler = useRef(null);
  const aliveRef = useRef(true);
  useEffect(() => () => { aliveRef.current = false; }, []);
  useEffect(() => {
    let cancelled = false;
    let reader = null;
    let resolving = false;
    const handleScan = async (decodedText) => {
      if (cancelled || resolving) return;
      resolving = true;
      setError("");
      setProcessing(true);
      setProcessingStatus("Verifying QR code...");
      try {
        if (reader?.isScanning) await reader.stop().catch(() => {});
        const code = scannedWarqCode(decodedText);
        if (!code) {
          const invalid = new Error("This is not a valid WarQ QR code.");
          invalid.code = "invalid-argument";
          throw invalid;
        }
        setProcessingStatus("Loading QR records...");
        const response = await api.getQr(code);
        const qr = response.qr;
        if (qr.status === "returned") {
          if (!cancelled) setResult({ qr, product: null, stats: null, saleRecorded: false });
        } else if (qr.status === "generated" || qr.status === "inactive" || qr.status === "sold") {
          // Pause for confirmation so the shopkeeper can enter the actual
          // sale price paid by the customer before the warranty is activated.
          if (!cancelled) {
            setSalePrice(
              qr.actualPrice != null
                ? String(qr.actualPrice)
                : qr.defaultPrice != null
                  ? String(qr.defaultPrice)
                  : "",
            );
            setSaleCustomer({
              name: qr.customerName || "",
              phone: qr.customerPhone || "",
              address: qr.customerAddress || "",
              notes: qr.customerNotes || "",
            });
            setSalePriceErr("");
            setSalePhoneErr("");
            setResult(null);
            setPending(qr);
          }
        } else {
          setProcessingStatus("Synchronizing dashboard & analytics...");
          const dashboard = await onVerified(qr);
          if (!cancelled)
            setResult({
              qr,
              product: dashboard?.product || null,
              stats: dashboard?.stats || null,
              saleRecorded: false,
            });
        }
      } catch (err) {
        if (!cancelled) setError(errorText(err));
        resolving = false;
      } finally {
        if (!cancelled) {
          setProcessing(false);
          setProcessingStatus("");
        }
      }
    };
    scanHandler.current = handleScan;
    const startCamera = async () => {
      try {
        reader = await createQrScanner("warq-qr-reader", { verbose: false });
        await reader.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 230, height: 230 }, aspectRatio: 1 },
          handleScan,
          () => {},
        );
      } catch (err) {
        if (!cancelled)
          setError(
            "Camera access is unavailable. Allow camera access, or enter the QR ID below.",
          );
      }
    };
    startCamera();
    return () => {
      cancelled = true;
      scanHandler.current = null;
      if (reader?.isScanning) reader.stop().catch(() => {});
    };
  }, [attempt]);
  const restart = () => {
    setResult(null);
    setError("");
    setManualCode("");
    setProcessing(false);
    setProcessingStatus("");
    setPending(null);
    setSalePrice("");
    setSalePriceErr("");
    setSaleCustomer({ name: "", phone: "", address: "", notes: "" });
    setSalePhoneErr("");
    setAttempt((value) => value + 1);
  };
  const submitManualCode = (event) => {
    event.preventDefault();
    if (processing || !manualCode.trim()) return;
    scanHandler.current?.(manualCode);
  };
  const confirmSale = async (event) => {
    if (event) event.preventDefault();
    if (!pending) return;
    const priceInput = String(salePrice ?? "").trim();
    const hasPrice = priceInput !== "";
    const numeric = Number(priceInput);
    if (hasPrice && (!Number.isFinite(numeric) || numeric < 0)) {
      setSalePriceErr("Enter a valid sale price amount.");
      return;
    }
    if (saleCustomer.phone.trim() && !isValidBdPhoneNumber(saleCustomer.phone)) {
      setSalePhoneErr("Please enter a valid 11-digit Bangladeshi mobile number.");
      return;
    }
    setSalePriceErr("");
    setSalePhoneErr("");
    setProcessing(true);
    setProcessingStatus(
      pending.status === "sold"
        ? "Activating warranty..."
        : "Registering sale and activating warranty...",
    );
    try {
      let finalQr;
      if (pending.status === "sold") {
        const activation = await api.activateQr({
          code: pending.code,
          ...(hasPrice ? { actualPrice: numeric } : {}),
          ...(saleCustomer.name.trim() || saleCustomer.phone.trim() || saleCustomer.address.trim()
            ? {
                customerName: saleCustomer.name.trim(),
                customerPhone: formatBdPhoneNumber(saleCustomer.phone),
                customerAddress: saleCustomer.address.trim(),
                customerNotes: saleCustomer.notes.trim(),
              }
            : {}),
        });
        finalQr = activation.qr;
      } else {
        setProcessingStatus("Updating QR status...");
        const recorded = await onRecordSale(pending, {
          ...(hasPrice ? { actualPrice: numeric } : {}),
          customerName: saleCustomer.name.trim(),
          customerPhone: formatBdPhoneNumber(saleCustomer.phone),
          customerAddress: saleCustomer.address.trim(),
          customerNotes: saleCustomer.notes.trim(),
        });
        finalQr = recorded?.qr;
        if (!finalQr || finalQr.status === "sold") {
          const latest = await api.getQr(pending.code);
          finalQr = latest.qr;
        }
      }
      setProcessingStatus("Synchronizing dashboard & analytics...");
      const dashboard = await onVerified(finalQr);
      if (aliveRef.current) {
        setPending(null);
        setSalePrice("");
        setSaleCustomer({ name: "", phone: "", address: "", notes: "" });
        setResult({
          qr: finalQr,
          product: dashboard?.product || null,
          stats: dashboard?.stats || null,
          saleRecorded: true,
        });
      }
    } catch (err) {
      if (aliveRef.current) setError(errorText(err));
    } finally {
      if (aliveRef.current) {
        setProcessing(false);
        setProcessingStatus("");
      }
    }
  };
  const qr = result?.qr;
  const stats = result?.stats;
  const defaultPrice = pending
    ? pending.actualPrice != null
      ? pending.actualPrice
      : pending.defaultPrice
    : null;
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Scan a WarQ QR code"
    >
      <section className="scanner-modal">
        <button
          type="button"
          className="close-button"
          onClick={onClose}
          disabled={processing}
          aria-label="Close QR scanner"
        >
          <X />
        </button>
        <div className="scanner-title">
          <span className="scan-icon">
            <ScanLine />
          </span>
          <div>
            <span className="eyebrow">MOBILE QR SCANNER</span>
            <h2>Scan your product QR</h2>
          </div>
        </div>
        {processing ? (
          <div className="scanner-processing" aria-live="polite" role="status">
            <div className="scanner-processing-visual">
              <div className="scanner-laser-box">
                <QrCode size={42} className="scanner-pulse-icon" />
                <div className="scanner-laser-line"></div>
              </div>
            </div>
            <div className="scanner-processing-info">
              <div className="scanner-processing-heading">
                <LoaderCircle className="spin" size={18} />
                <h3>Processing QR Code…</h3>
              </div>
              <p className="scanner-processing-status">
                {processingStatus || "Verifying and updating warranty records…"}
              </p>
            </div>
            <div className="scanner-processing-bar-wrap">
              <div className="scanner-processing-bar"></div>
            </div>
            <p className="scanner-processing-hint">Please wait a moment while WarQ synchronizes with the server.</p>
          </div>
        ) : pending ? (
          <div className="scanner-result scanner-result-enriched" aria-live="polite">
            <div className="warranty-hero-banner neutral">
              <div className="status-hero-icon">
                <ShoppingBag size={24} />
              </div>
              <div className="status-hero-text">
                <h3>Confirm Sale &amp; Warranty Activation</h3>
                <p>This QR has not been activated yet. Confirm the actual sale price before starting the warranty.</p>
              </div>
            </div>
            <div className="scanner-sale-confirm">
              <form onSubmit={confirmSale}>
                {pending.defaultPrice != null && (
                  <div className="scanner-price-compare">
                    <span>
                      Product Price
                      <strong>BDT {money(pending.defaultPrice)}</strong>
                    </span>
                    {pending.costPrice != null && (
                      <span>
                        Unit Cost
                        <strong>BDT {money(pending.costPrice)}</strong>
                      </span>
                    )}
                  </div>
                )}
                {error && (
                  <div className="camera-error-box">
                    <p className="camera-error">{error}</p>
                  </div>
                )}
                <label className="scanner-sale-price-field">
                  <span>Actual Sale Price (BDT)</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    placeholder={defaultPrice != null ? `Default: ${money(defaultPrice)}` : "0"}
                    value={salePrice}
                    onChange={(e) => {
                      setSalePrice(e.target.value);
                      if (salePriceErr) setSalePriceErr("");
                    }}
                  />
                  {salePriceErr && <small className="scanner-form-error">{salePriceErr}</small>}
                </label>

                <div className="scanner-customer-grid">
                  <label>
                    Customer Name (Optional)
                    <input
                      value={saleCustomer.name}
                      onChange={(e) => setSaleCustomer({ ...saleCustomer, name: e.target.value })}
                      placeholder="e.g. Rahim Chowdhury"
                    />
                  </label>
                  <label>
                    Customer Phone (Optional)
                    <input
                      inputMode="tel"
                      value={saleCustomer.phone}
                      onChange={(e) => {
                        const v = e.target.value;
                        setSaleCustomer({ ...saleCustomer, phone: v });
                        if (v.trim() && !isValidBdPhoneNumber(v)) {
                          setSalePhoneErr("Invalid BD mobile number");
                        } else {
                          setSalePhoneErr("");
                        }
                      }}
                      placeholder="017XXXXXXXX"
                    />
                    {salePhoneErr && <small className="scanner-form-error">{salePhoneErr}</small>}
                  </label>
                </div>

                <label>
                  Customer Address / Notes (Optional)
                  <input
                    value={saleCustomer.address}
                    onChange={(e) => setSaleCustomer({ ...saleCustomer, address: e.target.value })}
                    placeholder="Customer address or invoice #"
                  />
                </label>

                <div className="scanner-confirm-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={restart}
                    disabled={processing}
                  >
                    Scan another
                  </button>
                  <button type="submit" className="primary-button" disabled={processing}>
                    {processing ? <LoaderCircle className="spin" size={16} /> : <CheckCircle2 size={16} />}
                    {pending.status === "sold" ? "Activate Warranty" : "Activate Warranty &amp; Record Sale"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : qr ? (
          <div className="scanner-result scanner-result-enriched" aria-live="polite">
            {qr.status === "returned" ? (
              <div className="warranty-hero-banner expired">
                <div className="status-hero-icon">
                  <RotateCcw size={24} />
                </div>
                <div className="status-hero-text">
                  <h3>Returned · Warranty Voided</h3>
                  <p>This QR was returned and cannot be activated or sold again.</p>
                </div>
              </div>
            ) : qr.warrantyDuration ? (
              (qr.status === "activated" || Boolean(qr.activatedAt)) ? null : (
                <div className="warranty-hero-banner neutral">
                  <div className="status-hero-icon">
                    <Clock size={24} />
                  </div>
                  <div className="status-hero-text">
                    <h3>Awaiting Activation</h3>
                    <p>Coverage begins immediately upon sale activation.</p>
                  </div>
                </div>
              )
            ) : (
              <div className="warranty-hero-banner neutral">
                <div className="status-hero-icon">
                  <Info size={24} />
                </div>
                <div className="status-hero-text">
                  <h3>No Warranty</h3>
                  <p>No warranty coverage configured.</p>
                </div>
              </div>
            )}

            <div className="scanner-countdown-wrap">
              <LiveWarrantyCountdownBlock
                expiresAt={qr.warrantyExpiresAt}
                duration={qr.warrantyDuration}
                status={qr.status}
                isActivated={qr.status === "activated" || Boolean(qr.activatedAt)}
              />
            </div>

            <dl className="scanner-details">
              <div>
                <dt>Product</dt>
                <dd>{qr.productName}</dd>
              </div>
              <div>
                <dt>Unit ID / Product ID</dt>
                <dd>{qr.productId || "Not recorded"}</dd>
              </div>
              <div>
                <dt>Unique Code</dt>
                <dd className="code-font">{qr.code}</dd>
              </div>
              <div>
                <dt>Serial</dt>
                <dd>#{qr.serial}</dd>
              </div>
              {qr.customerName && (
                <div>
                  <dt>Customer Name</dt>
                  <dd>{qr.customerName}</dd>
                </div>
              )}
              {qr.customerPhone && (
                <div>
                  <dt>Customer Mobile</dt>
                  <dd>{qr.customerPhone}</dd>
                </div>
              )}
              {qr.customerAddress && (
                <div>
                  <dt>Customer Address</dt>
                  <dd>{qr.customerAddress}</dd>
                </div>
              )}
              <div>
                <dt>Status</dt>
                <dd>{qr.status === "returned" ? "Returned (warranty voided)" : qr.status}</dd>
              </div>
              {qr.returnedAt && (
                <div>
                  <dt>Returned At</dt>
                  <dd>{dateTimeWithDay(qr.returnedAt)}</dd>
                </div>
              )}
              {qr.returnReason ? (
                <div className="scanner-note">
                  <dt>Return reason</dt>
                  <dd>{qr.returnReason}</dd>
                </div>
              ) : null}
              <div>
                <dt>Shop</dt>
                <dd>{qr.shopName || "Not recorded"}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>{qr.shopAddress || "Not recorded"}</dd>
              </div>
              <div>
                <dt>Sale price</dt>
                <dd>
                  {qr.actualPrice == null
                    ? qr.defaultPrice == null
                      ? "Not recorded"
                      : "BDT " + money(qr.defaultPrice)
                    : "BDT " + money(qr.actualPrice)}
                </dd>
              </div>
              <div>
                <dt>Unit cost</dt>
                <dd>
                  {qr.costPrice == null
                    ? "Not recorded"
                    : "BDT " + money(qr.costPrice)}
                </dd>
              </div>
              <div>
                <dt>Warranty</dt>
                <dd>{warrantyText(qr.warrantyDuration)}</dd>
              </div>
              <div>
                <dt>Activated At</dt>
                <dd>{qr.activationDate || qr.activatedAt ? dateTimeWithDay(qr.activationDate || qr.activatedAt) : "Awaiting activation"}</dd>
              </div>
              <div>
                <dt>Expires At</dt>
                <dd>{qr.warrantyDuration ? (qr.warrantyExpiresAt ? dateTimeWithDay(qr.warrantyExpiresAt) : "Starts on activation") : "No Warranty"}</dd>
              </div>
              {qr.notes && (
                <div className="scanner-note">
                  <dt>Notes</dt>
                  <dd>{qr.notes}</dd>
                </div>
              )}
              {qr.customerNotes && (
                <div className="scanner-note">
                  <dt>Customer Notes</dt>
                  <dd>{qr.customerNotes}</dd>
                </div>
              )}
            </dl>
            {stats && (
              <section
                className="scanner-dashboard-summary"
                aria-label="Updated dashboard statistics"
              >
                <h4>Updated dashboard</h4>
                <div>
                  <span>
                    Revenue<strong>BDT {money(stats.totalAmount)}</strong>
                  </span>
                  <span>
                    Products sold<strong>{stats.totalSales}</strong>
                  </span>
                  <span>
                    Profit<strong>BDT {money(stats.totalProfit)}</strong>
                  </span>
                  <span>
                    Active warranties<strong>{stats.activeWarranties}</strong>
                  </span>
                  <span>
                    Expired warranties<strong>{stats.expiredWarranties}</strong>
                  </span>
                  <span>
                    No warranty<strong>{stats.noWarrantyProducts}</strong>
                  </span>
                  <span>
                    Activated QRs<strong>{stats.activatedQrs}</strong>
                  </span>
                  <span>
                    Returns<strong>{stats.totalReturns || 0}</strong>
                  </span>
                </div>
                <p>
                  Dashboard totals refresh immediately after the QR is activated.
                </p>
              </section>
            )}
            {qr.status === "activated" && onReturnSale ? (
              <ReturnSaleControls
                sale={{
                  id: qr.saleId,
                  code: qr.code,
                  status: qr.status,
                  activatedAt: qr.activatedAt,
                }}
                onReturnSale={async (payload) => {
                  await onReturnSale(payload);
                  const latest = await api.getQr(qr.code);
                  const dashboard = await onVerified(latest.qr);
                  setResult({
                    qr: latest.qr,
                    product: dashboard?.product || result?.product || null,
                    stats: dashboard?.stats || result?.stats || null,
                    saleRecorded: false,
                  });
                }}
              />
            ) : null}
            <div className="scanner-result-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={onOpenInventory}
              >
                <QrCode /> QR inventory
              </button>
              {result.product && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => onOpenProduct(result.product, qr)}
                >
                  <ShoppingBag /> Product details
                </button>
              )}
              <button
                type="button"
                className="primary-button"
                onClick={restart}
              >
                <ScanLine /> Scan another
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="scanner-helper">
              Scan a WarQ product code with your camera. After scanning, confirm
              the actual sale price before the warranty is activated.
            </p>
            <div id="warq-qr-reader" className="reader" />
            {error && (
              <div className="camera-error-box">
                <p className="camera-error">{error}</p>
                <button
                  type="button"
                  className="secondary-button"
                  style={{ marginTop: "8px", width: "100%", justifyContent: "center", display: "inline-flex", alignItems: "center", gap: "6px" }}
                  onClick={restart}
                >
                  <RefreshCcw size={14} /> Restart Camera / Try Again
                </button>
              </div>
            )}
            <form className="manual-scan" onSubmit={submitManualCode}>
              <span>Camera not available? Enter the QR ID instead.</span>
              <div>
                <input
                  value={manualCode}
                  onChange={(event) => setManualCode(event.target.value)}
                  placeholder="WQ-..."
                  aria-label="QR ID"
                  disabled={processing}
                />
                <button
                  type="submit"
                  className="primary-button"
                  disabled={!manualCode.trim() || processing}
                >
                  {processing ? <LoaderCircle className="spin" size={16} /> : <ScanLine size={16} />} Check
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
function CustomerWarranty({ code, onBack, onActivated }) {
  const [qr, setQr] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [usePublicView, setUsePublicView] = useState(false),
    [custForm, setCustForm] = useState({ name: "", phone: "", address: "", notes: "", price: "" }),
    [salePriceErr, setSalePriceErr] = useState(""),
    [phoneErr, setPhoneErr] = useState("");
  const started = useRef(false);

  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await api.getQr(code);
      setUsePublicView(false);
      setQr(result.qr);
      const existingCustomer =
        result.qr?.customerName || result.qr?.customerPhone;
      setCustForm({
        name: result.qr.customerName || "",
        phone: result.qr.customerPhone || "",
        address: result.qr.customerAddress || "",
        notes: result.qr.customerNotes || "",
        price: result.qr?.actualPrice != null
          ? String(result.qr.actualPrice)
          : result.qr?.defaultPrice != null
            ? String(result.qr.defaultPrice)
            : ""
      });
      if (existingCustomer) setPhoneErr("");
    } catch (err) {
      const belongsToOther =
        err?.code === "permission-denied" &&
        /another WarQ account|another account/i.test(err?.message || "");
      if (belongsToOther) {
        setUsePublicView(true);
        setError("");
        return;
      }
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePhoneInput = (val) => {
    setCustForm((prev) => ({ ...prev, phone: val }));
    if (val.trim() && !isValidBdPhoneNumber(val)) {
      setPhoneErr("Enter a valid 11-digit Bangladeshi mobile number (e.g. 017XXXXXXXX).");
    } else {
      setPhoneErr("");
    }
  };

  const handleActivateSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!custForm.name.trim()) {
      setError("Please enter the customer's name.");
      return;
    }
    if (!isValidBdPhoneNumber(custForm.phone)) {
      setPhoneErr("A valid 11-digit Bangladeshi mobile number is required.");
      return;
    }
    const priceInput = String(custForm.price ?? "").trim();
    const numericPrice = Number(priceInput);
    if (priceInput !== "" && (!Number.isFinite(numericPrice) || numericPrice < 0)) {
      setSalePriceErr("Enter a valid sale price amount.");
      return;
    }
    setSalePriceErr("");
    setBusy(true);
    setError("");
    try {
      const activation = await api.recordSale({
        code,
        ...(priceInput !== "" ? { actualPrice: numericPrice } : {}),
        customerName: custForm.name.trim(),
        customerPhone: formatBdPhoneNumber(custForm.phone),
        customerAddress: custForm.address.trim(),
        customerNotes: custForm.notes.trim(),
      });
      setQr(activation.qr);
      await onActivated?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    load();
  }, [code]);

  if (usePublicView) {
    return <PublicCustomerWarranty code={code} onShopkeeperLogin={onBack} />;
  }

  if (busy && !qr) return <Loading />;
  if (error)
    return (
      <main className="loading-screen">
        <section className="panel session-error">
          <div className="brand-mark">
            <QrCode />
          </div>
          <h1>QR status unavailable</h1>
          <p>{error}</p>
          <p style={{ fontSize: "13px", color: "#64748b", marginTop: "8px" }}>
            Only the WarQ account that generated this QR code can open the shopkeeper activation view. Customers can still view warranty details when the seller subscription is active.
          </p>
          <div className="session-error-actions">
            <button className="primary-button" onClick={load}>
              Retry
            </button>
            <button className="secondary-button" onClick={onBack}>
              Back to WarQ
            </button>
          </div>
        </section>
      </main>
    );
  if (!qr) return null;

  const isActivated = qr.status === "activated" || Boolean(qr.activatedAt);
  const hasWarranty = Boolean(qr.warrantyDuration);
  const isExpired =
    hasWarranty &&
    isActivated &&
    qr.warrantyExpiresAt &&
    new Date(qr.warrantyExpiresAt).getTime() <= Date.now();

  return (
    <main className="customer-warranty">
      <section className="panel warranty-card enhanced-warranty-card">
        <div className="warranty-card-header-brand">
          <div className="brand compact">
            <span className="brand-mark">
              <QrCode />
            </span>
            <span>
              War<span>Q</span>
            </span>
          </div>
          <span className="eyebrow">
            <ShieldCheck size={14} /> OWNER QR ACCESS
          </span>
        </div>

        {isActivated ? (
          <>
            {/* Prominent Status Banner */}
            {hasWarranty ? (
              isExpired ? (
                <div className="warranty-hero-banner expired">
                  <div className="status-hero-icon">
                    <AlertTriangle size={32} />
                  </div>
                  <div className="status-hero-text">
                    <h2>Warranty Expired</h2>
                    <p>This product <strong>no longer has a valid warranty</strong>.</p>
                  </div>
                </div>
              ) : (
                <div className="warranty-hero-banner active">
                  <div className="status-hero-icon">
                    <CheckCircle2 size={32} />
                  </div>
                  <div className="status-hero-text">
                    <h2>Active Warranty</h2>
                    <p>This product <strong>has an active warranty</strong>.</p>
                  </div>
                </div>
              )
            ) : (
              <div className="warranty-hero-banner neutral">
                <div className="status-hero-icon">
                  <Info size={32} />
                </div>
                <div className="status-hero-text">
                  <h2>No Warranty Coverage</h2>
                  <p>This product does not have active warranty coverage.</p>
                </div>
              </div>
            )}

            {/* Live Remaining Countdown Widget */}
            <LiveWarrantyCountdownBlock
              expiresAt={qr.warrantyExpiresAt}
              duration={qr.warrantyDuration}
              status={qr.status}
              isActivated={isActivated}
            />

            {/* Customer Details Card (if recorded) */}
            {(qr.customerName || qr.customerPhone) && (
              <div className="warranty-section-box">
                <h3 className="section-box-title">
                  <UserRound size={16} /> Customer Information
                </h3>
                <div className="warranty-meta-grid">
                  <div>
                    <span>Customer Name</span>
                    <strong>{qr.customerName || "N/A"}</strong>
                  </div>
                  <div>
                    <span>Contact Number</span>
                    <strong>{qr.customerPhone || "N/A"}</strong>
                  </div>
                  {qr.customerAddress && (
                    <div className="wide">
                      <span>Customer Address</span>
                      <strong>{qr.customerAddress}</strong>
                    </div>
                  )}
                  {qr.customerNotes && (
                    <div className="wide">
                      <span>Customer Notes</span>
                      <strong>{qr.customerNotes}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Complete Product Details */}
            <div className="warranty-section-box">
              <h3 className="section-box-title">
                <ShoppingBag size={16} /> Product Information
              </h3>
              <div className="warranty-meta-grid">
                <div>
                  <span>Unit ID / Product ID</span>
                  <strong>{qr.productId || "Not recorded"}</strong>
                </div>
                <div>
                  <span>Unique Code</span>
                  <strong className="code-font">{qr.code}</strong>
                </div>
                <div>
                  <span>Product Name</span>
                  <strong>{qr.productName}</strong>
                </div>
                <div>
                  <span>Serial Number</span>
                  <strong>#{qr.serial}</strong>
                </div>
                <div>
                  <span>Sale Price</span>
                  <strong>
                    {qr.actualPrice == null && qr.defaultPrice == null
                      ? "Not recorded"
                      : `BDT ${money(qr.actualPrice ?? qr.defaultPrice)}`}
                  </strong>
                </div>
                <div>
                  <span>Store Name</span>
                  <strong>{qr.shopName || "WarQ Partner Shop"}</strong>
                </div>
                <div className="wide">
                  <span>Store Address</span>
                  <strong>{qr.shopAddress || "Authorized Merchant"}</strong>
                </div>
              </div>
            </div>

            {/* Warranty & Timeline Details */}
            <div className="warranty-section-box">
              <h3 className="section-box-title">
                <Calendar size={16} /> Warranty Timeline &amp; Dates
              </h3>
              <div className="warranty-meta-grid">
                <div>
                  <span>Total Duration</span>
                  <strong>{warrantyText(qr.warrantyDuration)}</strong>
                </div>
                <div>
                  <span>Activation Date &amp; Time</span>
                  <strong>
                    {qr.activationDate || qr.activatedAt
                      ? dateTimeWithDay(qr.activationDate || qr.activatedAt)
                      : "Not activated"}
                  </strong>
                </div>
                <div>
                  <span>Expiration Date &amp; Time</span>
                  <strong>
                    {hasWarranty
                      ? (qr.warrantyExpiresAt ? dateTimeWithDay(qr.warrantyExpiresAt) : "Starts on activation")
                      : "No Warranty"}
                  </strong>
                </div>
                <div>
                  <span>Sold Date</span>
                  <strong>
                    {qr.saleDate || qr.soldAt ? dateTimeWithDay(qr.saleDate || qr.soldAt) : "Recorded on activation"}
                  </strong>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Unactivated State: Display Product Summary & Activation Form */}
            <div className="unactivated-product-hero">
              <div className="product-initial-badge large">
                {qr.productName?.slice(0, 1) || "P"}
              </div>
              <div>
                <h2>{qr.productName}</h2>
                <p>{qr.shopName} · Serial #{qr.serial}</p>
                <p className="unactivated-ids">
                  <span>ID: {qr.productId || "N/A"}</span>
                  <span>Code: {qr.code}</span>
                </p>
                <div className="unactivated-pills">
                  <span className="pill warning">
                    <Clock size={12} /> Awaiting Activation
                  </span>
                  <span className="pill success">
                    <ShieldCheck size={12} /> {warrantyText(qr.warrantyDuration)}
                  </span>
                </div>
              </div>
            </div>

            <form className="customer-activation-form" onSubmit={handleActivateSubmit}>
              <div className="activation-form-header">
                <h3>
                  <CheckCircle2 size={18} color="#0d9488" /> Activate Product Warranty
                </h3>
                <p>Register customer information to start official warranty coverage and countdown.</p>
              </div>

              <div className="form-grid">
                <label>
                  Customer Full Name *
                  <input
                    required
                    placeholder="e.g. Mohammad Ali"
                    value={custForm.name}
                    onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                  />
                </label>

                <label>
                  Bangladeshi Mobile Phone *
                  <input
                    required
                    inputMode="tel"
                    placeholder="017XXXXXXXX or +88017XXXXXXXX"
                    value={custForm.phone}
                    onChange={(e) => handlePhoneInput(e.target.value)}
                  />
                  {custForm.phone.trim() ? (
                    isValidBdPhoneNumber(custForm.phone) ? (
                      <span className="phone-validation-indicator valid">
                        <CheckCircle2 size={12} /> Valid ({formatBdPhoneNumber(custForm.phone)})
                      </span>
                    ) : (
                      <span className="phone-validation-indicator invalid">
                        <AlertCircle size={12} /> {phoneErr || "11-digit BD number starting with 013-019"}
                      </span>
                    )
                  ) : null}
                </label>
              </div>

              <label>
                Customer Address (Optional)
                <input
                  placeholder="Customer address or city"
                  value={custForm.address}
                  onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
                />
              </label>

              <label>
                Notes / Invoice Number (Optional)
                <input
                  placeholder="e.g. Invoice #1042 or store remarks"
                  value={custForm.notes}
                  onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })}
                />
              </label>

              <div className="customer-sale-price-box">
                {qr.defaultPrice != null && (
                  <div className="customer-original-price">
                    <span>Product Price</span>
                    <strong>BDT {money(qr.defaultPrice)}</strong>
                  </div>
                )}
                <label className="customer-sale-price-field">
                  <span>Actual Sale Price (BDT)</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={custForm.price}
                    onChange={(e) => {
                      setCustForm({ ...custForm, price: e.target.value });
                      if (salePriceErr) setSalePriceErr("");
                    }}
                    placeholder={qr.defaultPrice != null ? `Default: ${money(qr.defaultPrice)}` : "0"}
                  />
                  {salePriceErr && <small className="scanner-form-error">{salePriceErr}</small>}
                </label>
              </div>

              <button className="primary-button full activate-submit-btn" disabled={busy}>
                {busy ? <LoaderCircle className="spin" size={18} /> : <CheckCircle2 size={18} />}
                Activate Warranty &amp; Start Coverage
              </button>
            </form>
          </>
        )}

        <div className="warranty-card-footer">
          <p className="qr-code-line">QR ID: {qr.code}</p>
          <button className="secondary-button" onClick={onBack}>
            Back to WarQ
          </button>
        </div>
      </section>
    </main>
  );
}
/* Paginated + scrollable sticker order history for the Manage Users panel.
   Handles thousands of records: debounced search, fixed page size with a
   capped scroll viewport, and the shared Pagination control. */
const STICKER_HISTORY_PAGE_SIZE = 10;

function StickerHistoryBox({ history = [] }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const debouncedQuery = useDebouncedValue(query, 220);

  const statusOf = (entry) => `${entry.fulfillment === "physical" ? "Physical" : "Digital"} ${entry.paymentStatus} ${entry.deliveryStatus}`;

  const filtered = useMemo(() => {
    const needle = debouncedQuery.trim().toLowerCase();
    if (!needle) return history;
    return history.filter((entry) =>
      `${entry.totalQrCodes} stickers ${statusOf(entry)} ${dateTime(entry.createdAt)} BDT ${money(entry.totalPrice || 0)}`
        .toLowerCase()
        .includes(needle),
    );
  }, [history, debouncedQuery]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / STICKER_HISTORY_PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * STICKER_HISTORY_PAGE_SIZE;
  const visible = filtered.slice(start, start + STICKER_HISTORY_PAGE_SIZE);

return (
    <div className="manage-sub-box manage-history-box">
      <strong className="manage-sub-box-title">Sticker order history</strong>
      {history.length > 10 ? (
        <div className="data-toolbar data-toolbar-compact manage-history-toolbar">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="Search orders (status, date, amount...)"
            label="Search sticker order history"
          />
        </div>
      ) : null}
      <div className="manage-history-rows manage-history-scroll">
        {visible.map((entry) => (
          <div key={entry.id} className="manage-history-row">
            <span className="manage-history-row-main">
              <span className="manage-history-stickers">
                <strong>{entry.totalQrCodes}</strong> stickers
              </span>
              <span className={`history-badge fulfillment-${entry.fulfillment === "physical" ? "physical" : "digital"}`}>
                {entry.fulfillment === "physical" ? "Physical" : "Digital"}
              </span>
              <span className={`history-badge payment-${String(entry.paymentStatus || "").toLowerCase().replace(/\s+/g, "-")}`}>
                {entry.paymentStatus || "Unknown"}
              </span>
              <span className={`history-badge delivery-${String(entry.deliveryStatus || "").toLowerCase().replace(/\s+/g, "-")}`}>
                {entry.deliveryStatus || "Unknown"}
              </span>
            </span>
            <span className="manage-history-meta">
              <span className="manage-history-date">{dateTime(entry.createdAt)}</span>
              <strong className="manage-history-amount">BDT {money(entry.totalPrice || 0)}</strong>
            </span>
          </div>
        ))}
        {!visible.length ? <p className="manage-history-empty">No matching orders.</p> : null}
      </div>
      <Pagination
        page={safePage}
        pageCount={pageCount}
        total={filtered.length}
        pageSize={STICKER_HISTORY_PAGE_SIZE}
        start={start}
        onPage={setPage}
        itemLabel="orders"
      />
    </div>
  );
}
function AdminLogin({ onLogin, busy, error }) {
  const [adminId, setAdminId] = useState(""),
    [password, setPassword] = useState("");
  return (
    <main className="loading-screen">
      <form
        className="panel session-error admin-login"
        onSubmit={(event) => {
          event.preventDefault();
          onLogin({ adminId, password });
        }}
      >
        <div className="brand-mark">
          <ShieldCheck />
        </div>
        <h1>Admin sign in</h1>
        <label>
          Admin ID
          <input
            required
            value={adminId}
            onChange={(e) => setAdminId(e.target.value)}
          />
        </label>
        <label>
          Password
          <PasswordInput
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <LoadingButton type="submit" className="primary-button" busy={busy} loadingText="Signing in…">
          Sign in
        </LoadingButton>
        {error && <p className="form-error">{error}</p>}
      </form>
    </main>
  );
}
function Admin({ data, run, refresh, onPrintSheets, onDownloadQrs, busy, tab, setTab, supportWaitingCount = 0 }) {
  const [orderFilter, setOrderFilter] = useState("all"),
    [user, setUser] = useState(null),
    [duration, setDuration] = useState({
      days: 1,
      hours: 0,
      minutes: 0,
      seconds: 0,
    }),
    [unlimited, setUnlimited] = useState(false),
    [userSearch, setUserSearch] = useState(""),
    [userFilter, setUserFilter] = useState("all");
  const [price, setPrice] = useState(data.pricing?.stickerPackPrice || 50),
    [pack, setPack] = useState(data.pricing?.stickerPackSize || 300),
    [delivery, setDelivery] = useState(data.pricing?.deliveryCharge ?? 120);

  useEffect(() => {
    setPrice(data.pricing?.stickerPackPrice ?? 50);
    setPack(data.pricing?.stickerPackSize ?? 300);
    setDelivery(data.pricing?.deliveryCharge ?? 120);
  }, [data.pricing?.stickerPackPrice, data.pricing?.stickerPackSize, data.pricing?.deliveryCharge]);

  const validUsers = useMemo(() => {
    return (data.users || []).filter(
      (item) => item && item.role !== "admin_console" && !item.banned && item.status !== "banned"
    );
  }, [data.users]);

  const validUserIds = useMemo(() => {
    return new Set(validUsers.map((u) => u.id));
  }, [validUsers]);

  const filteredUsers = useMemo(() => {
    let list = validUsers;
    if (userFilter === "active") {
      list = list.filter(
        (u) =>
          !u.disabled &&
          (u.unlimitedAccess ||
            (u.subscriptionEndsAt &&
              new Date(u.subscriptionEndsAt).getTime() > Date.now()))
      );
    } else if (userFilter === "unlimited") {
      list = list.filter((u) => !u.disabled && u.unlimitedAccess);
    } else if (userFilter === "disabled") {
      list = list.filter((u) => u.disabled);
    } else if (userFilter === "inactive") {
      list = list.filter(
        (u) =>
          !u.unlimitedAccess &&
          (!u.subscriptionEndsAt ||
            new Date(u.subscriptionEndsAt).getTime() <= Date.now())
      );
    }

    const q = userSearch.trim().toLowerCase();
    if (!q) return list;

    return list.filter((u) => {
      const name = (u.name || "").toLowerCase();
      const email = (u.email || "").toLowerCase();
      const shopName = (u.shopName || "").toLowerCase();
      const mobile = (u.mobile || "").toLowerCase();
      const shopAddress = (u.shopAddress || "").toLowerCase();
      const deliveryAddress = (u.deliveryAddress || "").toLowerCase();
      const district = (u.district || "").toLowerCase();
      const upazila = (u.upazila || "").toLowerCase();
      const id = (u.id || "").toLowerCase();
      const bio = (u.bio || "").toLowerCase();
      return (
        name.includes(q) ||
        email.includes(q) ||
        shopName.includes(q) ||
        mobile.includes(q) ||
        shopAddress.includes(q) ||
        deliveryAddress.includes(q) ||
        district.includes(q) ||
        upazila.includes(q) ||
        id.includes(q) ||
        bio.includes(q)
      );
    });
  }, [validUsers, userSearch, userFilter]);

  const validRequests = useMemo(() => {
    return (data.requests || []).filter(
      (order) => order && validUserIds.has(order.ownerId || order.userId || order.uid)
    );
  }, [data.requests, validUserIds]);

  const filteredOrders = useMemo(() => {
    if (orderFilter === "physical") {
      return validRequests.filter((order) => order.fulfillment === "physical");
    }
    if (orderFilter === "digital") {
      return validRequests.filter((order) => order.fulfillment !== "physical");
    }
    if (orderFilter === "pending_delivery") {
      return validRequests.filter(
        (order) =>
          order.fulfillment === "physical" &&
          order.paymentStatus === "paid" &&
          order.deliveryStatus !== "delivered",
      );
    }
    if (orderFilter === "delivered") {
      return validRequests.filter((order) => order.deliveryStatus === "delivered");
    }
    return validRequests;
  }, [validRequests, orderFilter]);

  const validAccessRequests = useMemo(() => {
    return (data.accessRequests || []).filter(
      (req) => req && validUserIds.has(req.ownerId || req.userId || req.uid)
    );
  }, [data.accessRequests, validUserIds]);

  const validQrs = useMemo(() => {
    return (data.qrs || []).filter(
      (q) => q && validUserIds.has(q.ownerId || q.userId || q.uid)
    );
  }, [data.qrs, validUserIds]);

  // Demo seam: the production console hands claims to the server-side support
  // queue. The static demo keeps its own claim list and review actions.
  const adminClaims = useMemo(() => {
    const list = Array.isArray(data.claims) ? data.claims : [];
    return [...list].sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || "")),
    );
  }, [data.claims]);

  const updateClaim = (claimId, status, resolutionNote) =>
    run(async () => {
      await adminApi.updateClaimStatus({ claimId, status, resolutionNote });
      await refresh();
    });

  const updateOrder = (requestId, update) =>
    run(async () => {
      await adminApi.updateStickerRequest({ requestId, ...update });
      await refresh();
    });

  return (
    <section className="page admin-page">
      <div className="page-title row-title">
        <div>
          <span className="eyebrow">
            <ShieldCheck /> ADMINISTRATOR
          </span>
          <h1>WarQ control center</h1>
          <p>Orders, sticker prices, access, and customer notifications.</p>
        </div>
        <button className="secondary-button" onClick={refresh} disabled={busy}>
          <RefreshCcw /> Refresh
        </button>
      </div>
      <div className="admin-stats">
        <Card label="Users" value={validUsers.length} Icon={Users} />
        <Card
          label="Orders"
          value={validRequests.length}
          Icon={ClipboardList}
          color="orange"
        />
        <Card
          label="Generated QRs"
          value={validQrs.length}
          Icon={QrCode}
          color="purple"
        />
        <Card label="Activated QRs" value={data.globalStats?.activatedQrs || 0} Icon={Zap} />
        <Card label="Active warranties" value={data.globalStats?.activeWarranties || 0} Icon={BadgeCheck} color="purple" />
        <Card label="Expired warranties" value={data.globalStats?.expiredWarranties || 0} Icon={ShieldCheck} color="orange" />
        <Card label="Subscription Revenue" value={`BDT ${money(data.globalStats?.subscriptionRevenue ?? data.globalStats?.totalRevenue ?? 0)}`} Icon={WalletCards} color="blue" />
        <Card label="Access requests" value={data.globalStats?.pendingAccessRequests || 0} Icon={KeyRound} color="orange" />
      </div>
      <div className="admin-tabs">
        {[
          ["orders", `Orders (${validRequests.length})`],
          ["users", `Users (${validUsers.length})`],
          ["access", `Access requests (${validAccessRequests.filter(r => r.status === 'pending').length})`],
          ["claims", `Claims (${adminClaims.filter((claim) => claim.status === "submitted" || claim.status === "reviewing" || !claim.status).length})`],
          ["support", "Support"],
          ["pricing", "Pricing & delivery"],
          ["messages", "Notifications"],
          ["profile", "Profile"],
        ].map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
          >
            {label}
            {id === "support" && supportWaitingCount > 0 ? (
              <span className="admin-tab-badge">{supportWaitingCount > 99 ? "99+" : supportWaitingCount}</span>
            ) : null}
          </button>
        ))}
      </div>
      {tab === "orders" && (
        <article className="panel admin-list admin-orders-list">
          <div className="admin-order-filters">
            {[
              ["all", `All (${validRequests.length})`],
              ["physical", `Physical (${validRequests.filter(o => o.fulfillment === "physical").length})`],
              ["digital", `Digital (${validRequests.filter(o => o.fulfillment !== "physical").length})`],
              ["pending_delivery", `Awaiting delivery (${validRequests.filter(o => o.fulfillment === "physical" && o.paymentStatus === "paid" && o.deliveryStatus !== "delivered").length})`],
              ["delivered", `Delivered (${validRequests.filter(o => o.deliveryStatus === "delivered").length})`],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={orderFilter === id ? "active" : ""}
                onClick={() => setOrderFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {filteredOrders.length ? (
            filteredOrders.map((order) => {
              const orderOwner = validUsers.find((item) => item.id === (order.ownerId || order.userId || order.uid));
              return (
              <div className="admin-row admin-order-row" key={order.id}>
                <div className="row-icon">
                  <PackagePlus />
                </div>
                <div className="admin-order-main">
                  <strong>
                    {order.productCount} products · {order.totalQrCodes} stickers
                    · BDT {money(order.totalPrice)}
                  </strong>
                  <span>
                    {orderOwner?.name || orderOwner?.shopName || "Merchant"} · {order.shopName} · {order.shopAddress}
                  </span>
                  <small>
                    {order.fulfillment === "physical" ? "Physical delivery" : "Digital self-print"} · Payment: {order.paymentStatus} · Delivery: {order.deliveryStatus} · {dateTime(order.createdAt)}
                  </small>
                  <small>
                    {order.products
                      ?.map(
                        (product) =>
                          `${product.productName} (${warrantyText(product.warrantyDuration)})`,
                      )
                      .join(" · ")}
                  </small>
                  {(() => {
                    const orderQrs = (data.qrs || []).filter((q) => String(q.requestId) === String(order.id));
                    if (!orderQrs.length) return null;
                    return (
                      <div className="admin-order-qr-actions">
                        <button
                          type="button"
                          className="small-action"
                          onClick={() => onPrintSheets ? onPrintSheets(orderQrs, `WarQ Stickers - ${order.shopName || "Order"}`) : printStickerSheets(orderQrs, `WarQ Stickers - ${order.shopName || "Order"}`)}
                        >
                          <Printer size={12} /> Print stickers ({orderQrs.length})
                        </button>
                        <button
                          type="button"
                          className="small-action"
                          onClick={() => onDownloadQrs ? onDownloadQrs(orderQrs, `WarQ_Stickers_${order.shopName || "Order"}`) : downloadAllQrs(orderQrs, `WarQ_Stickers_${order.shopName || "Order"}`)}
                        >
                          <Download size={12} /> Download all ({orderQrs.length})
                        </button>
                      </div>
                    );
                  })()}
                </div>
                <div className="admin-row-aside">
                  <span className="pill neutral">{order.status}</span>
                  <div className="admin-actions">
                    {order.fulfillment === "physical" &&
                      order.paymentStatus === "paid" &&
                      order.deliveryStatus !== "delivered" && (
                        <LoadingButton
                          type="button"
                          className="small-action"
                          busy={busy}
                          loadingText="Updating…"
                          onClick={() => updateOrder(order.id, { deliveryStatus: "delivered" })}
                        >
                          <CheckCircle2 size={12} /> Mark delivered
                        </LoadingButton>
                      )}
                    {order.fulfillment === "physical" && order.deliveryStatus === "delivered" && (
                      <span className="pill success">Delivered</span>
                    )}
                    <LoadingButton
                      type="button"
                      className="small-action danger-action"
                      busy={busy}
                      loadingText="Deleting…"
                      onClick={() => {
                        if (!window.confirm("Delete this sticker order from the admin panel? QR codes will remain in the merchant account.")) return;
                        run(async () => {
                          await adminApi.deleteStickerRequest(order.id);
                          await refresh();
                        });
                      }}
                    >
                      <Trash2 size={12} /> Delete order
                    </LoadingButton>
                  </div>
                </div>
              </div>
            );
            })
          ) : (
            <Empty
              Icon={ClipboardList}
              title="No orders"
              text="New QR requests will appear here."
            />
          )}
        </article>
      )}
      {tab === "users" && (
        <article className="panel admin-list admin-users-list">
          <div className="admin-search-container">
            <div className="admin-search-bar">
              <Search className="search-icon" size={18} />
              <input
                type="text"
                placeholder="Search users by name, email, shop name, phone number, district, address, user ID..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
              {userSearch && (
                <button
                  type="button"
                  className="admin-search-clear-btn"
                  onClick={() => setUserSearch("")}
                  title="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="admin-search-meta">
              <div className="admin-filter-pills">
                {[
                  ["all", `All (${validUsers.length})`],
                  ["active", `Active Access (${validUsers.filter(u => !u.disabled && (u.unlimitedAccess || (u.subscriptionEndsAt && new Date(u.subscriptionEndsAt).getTime() > Date.now()))).length})`],
                  ["unlimited", `Unlimited (${validUsers.filter(u => !u.disabled && u.unlimitedAccess).length})`],
                  ["disabled", `Disabled (${validUsers.filter(u => u.disabled).length})`],
                  ["inactive", `Inactive (${validUsers.filter(u => !u.unlimitedAccess && (!u.subscriptionEndsAt || new Date(u.subscriptionEndsAt).getTime() <= Date.now())).length})`],
                ].map(([fId, fLabel]) => (
                  <button
                    key={fId}
                    type="button"
                    className={`admin-filter-pill ${userFilter === fId ? "active" : ""}`}
                    onClick={() => setUserFilter(fId)}
                  >
                    {fLabel}
                  </button>
                ))}
              </div>

              <span className="admin-search-count">
                Showing <strong>{filteredUsers.length}</strong> of {validUsers.length} users
                {userSearch && (
                  <button
                    type="button"
                    className="admin-search-reset"
                    onClick={() => setUserSearch("")}
                  >
                    Reset
                  </button>
                )}
              </span>
            </div>
          </div>

          {filteredUsers.length ? (
            filteredUsers.map((item) => (
              <div className="admin-row admin-user-row" key={item.id}>
                <div className="avatar small">
                  {(item.name || item.shopName || "U").slice(0, 1).toUpperCase()}
                </div>
                <div className="admin-user-main">
                  <div className="admin-user-title-row">
                    <strong className="admin-user-name">{item.name || "Unnamed user"}</strong>
                    {item.shopName && (
                      <span className="pill neutral admin-user-shop-pill">
                        <Store size={11} /> {item.shopName}
                      </span>
                    )}
                    <UserAccessBadge user={item} />
                  </div>

                  <div className="admin-user-contact-row">
                    <span>
                      <Mail size={12} /> {item.email || "No email"}
                    </span>
                    {item.mobile && (
                      <span>
                        <Phone size={12} /> {formatBdPhoneNumber(item.mobile)}
                      </span>
                    )}
                    {(item.district || item.upazila) && (
                      <span>
                        <MapPin size={12} /> {[item.upazila, item.district].filter(Boolean).join(", ")}
                      </span>
                    )}
                  </div>

                  <div className="admin-user-metrics-chips">
                    <span className="admin-metric-chip profit" title="Total Net Profit">
                      Profit: BDT {money(item.analytics?.totalProfit || 0)}
                    </span>
                    <span className="admin-metric-chip sales" title="Total Products Sold / Activated">
                      Sales: {item.analytics?.totalSales || 0}
                    </span>
                    <span className="admin-metric-chip" title="Generated QRs">
                      QRs: {item.analytics?.generatedQrCount || item.analytics?.totalQrs || 0}
                    </span>
                    <span className="admin-metric-chip activated" title="Activated QRs">
                      Activated: {item.analytics?.activatedQrCount || item.analytics?.activatedQrs || 0}
                    </span>
                    <span className="admin-metric-chip active-w" title="Active Warranties">
                      Active: {item.analytics?.activeWarrantyCount || item.analytics?.activeWarranties || 0}
                    </span>
                    <span className="admin-metric-chip expired-w" title="Expired Warranties / QRs">
                      Expired: {item.analytics?.expiredWarrantyCount || item.analytics?.expiredWarranties || 0}
                    </span>
                  </div>
                </div>

                <div className="admin-actions">
                  <button
                    className="small-action admin-manage-btn"
                    onClick={() => {
                      setUser(item);
                      setUnlimited(item.unlimitedAccess || false);
                    }}
                  >
                    View Details &amp; Manage
                  </button>
                </div>
              </div>
            ))
          ) : (
            <Empty
              Icon={userSearch ? Search : Users}
              title={userSearch ? "No matching users" : "No users"}
              text={userSearch ? `No users found matching "${userSearch}". Try adjusting your search query.` : "Registered merchant accounts will appear here."}
            />
          )}
        </article>
      )}
      {tab === "access" && (
        <article className="panel admin-list admin-access-list">
          {validAccessRequests.length ? (
            validAccessRequests.map((request) => {
              const requester = validUsers.find((item) => item.id === request.ownerId || item.id === request.userId);
              const pending = request.status === "pending";
              return (
                <div className="access-request-card" key={request.id}>
                  <div className="access-request-card-main">
                    <div className="access-request-avatar">
                      {(requester?.name || requester?.email || "?").slice(0, 1).toUpperCase()}
                    </div>
                    <div className="access-request-id">
                      <strong>{requester?.name || requester?.email || "Unknown user"}</strong>
                      <span>{requester?.shopName || "Merchant account"}</span>
                    </div>
                    <span className={`pill ${pending ? "warning" : request.status === "approved" ? "success" : "danger"}`}>
                      {pending ? "Waiting" : request.status}
                    </span>
                  </div>
                  <div className="access-request-details">
                    <span><Mail size={13} /> {requester?.email || request.ownerId || "No email"}</span>
                    {requester?.mobile ? (
                      <span><Phone size={13} /> {requester.mobile}</span>
                    ) : null}
                    <span><Clock size={13} /> Requested {dateTime(request.createdAt)}</span>
                  </div>
                  {request.message ? (
                    <div className="access-request-message">
                      <small>Message from merchant</small>
                      <p>{request.message}</p>
                    </div>
                  ) : null}
                  {pending && (
                    <div className="access-request-actions">
                      <button className="small-action" onClick={() => run(async () => { await adminApi.resolveAccessRequest({ requestId: request.id, decision: "approved", duration: { days: 30, hours: 0, minutes: 0, seconds: 0 } }); await refresh(); })}>Approve 30 days</button>
                      <button className="small-action" onClick={() => run(async () => { await adminApi.resolveAccessRequest({ requestId: request.id, decision: "approved", unlimited: true }); await refresh(); })}>Approve unlimited</button>
                      <button className="small-action danger-action" onClick={() => run(async () => { await adminApi.resolveAccessRequest({ requestId: request.id, decision: "rejected" }); await refresh(); })}>Reject</button>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <Empty Icon={KeyRound} title="No access requests" text="Free-access requests from users will appear here." />
          )}
        </article>
      )}
      {tab === "support" && <AdminSupportPanel busy={busy} />}
      {tab === "claims" && (
        <article className="panel admin-list admin-claims-list">
          {adminClaims.length ? (
            adminClaims.map((claim) => (
              <div className="admin-row admin-claim-row" key={claim.id}>
                <div className="admin-row-main">
                  <div className="admin-row-title">
                    <strong>{claim.qrCode || claim.code || "Claim"}</strong>
                    <span className={`claim-status-pill claim-status-${claim.status || "submitted"}`}>
                      {claim.status || "submitted"}
                    </span>
                  </div>
                  <div className="access-request-details">
                    <span><UserRound size={13} /> {claim.customerName || "Customer"} {claim.customerPhone ? `\u00b7 ${claim.customerPhone}` : ""}</span>
                    {claim.customerEmail ? <span><Mail size={13} /> {claim.customerEmail}</span> : null}
                    <span><Clock size={13} /> Raised {dateTime(claim.createdAt)}</span>
                    <span><ClipboardList size={13} /> {claim.category || "repair"}</span>
                  </div>
                  {claim.description ? (
                    <div className="access-request-message">
                      <small>Customer description</small>
                      <p>{claim.description}</p>
                    </div>
                  ) : null}
                  {claim.resolutionNote ? (
                    <div className="access-request-message">
                      <small>Resolution note</small>
                      <p>{claim.resolutionNote}</p>
                    </div>
                  ) : null}
                  <div className="access-request-actions">
                    <button className="small-action" onClick={() => updateClaim(claim.id, "reviewing", claim.resolutionNote)}>
                      Mark reviewing
                    </button>
                    <button className="small-action" onClick={() => updateClaim(claim.id, "approved", claim.resolutionNote)}>
                      Approve
                    </button>
                    <button className="small-action danger-action" onClick={() => updateClaim(claim.id, "rejected", claim.resolutionNote)}>
                      Reject
                    </button>
                    <button className="small-action" onClick={() => updateClaim(claim.id, "resolved", claim.resolutionNote)}>
                      Mark resolved
                    </button>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <Empty Icon={ShieldCheck} title="No warranty claims" text="Customer warranty claims will appear here for review." />
          )}
        </article>
      )}
      {tab === "pricing" && (
        <div className="admin-pricing-grid">
          <article className="panel form-panel">
            <h2>Sticker pricing</h2>
            <p>
              Current request totals use this rate: {pack} stickers = BDT{" "}
              {money(price)}.
            </p>
            <label>
              Stickers per pack
              <input
                type="number"
                min="1"
                value={pack}
                onChange={(e) => setPack(e.target.value)}
              />
            </label>
            <label>
              Pack price (BDT)
              <input
                type="number"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            <button
              className="primary-button"
              onClick={() =>
                run(async () => {
                  await adminApi.setStickerPricing({
                    stickerPackSize: Number(pack) || 1,
                    stickerPackPrice: Math.max(0, Number(price) || 0),
                    deliveryCharge: Math.max(0, Number(delivery) || 0),
                  });
                  await refresh();
                })
              }
            >
              Save price
            </button>
          </article>
          <article className="panel form-panel">
            <h2>Delivery charge</h2>
            <p>Added to every physical sticker delivery order.</p>
            <div className="delivery-current">
              <span className="delivery-current-label">Current charge</span>
              <strong className="delivery-current-value">BDT {money(delivery)}</strong>
            </div>
            <div className="delivery-stepper">
              <button
                type="button"
                className="delivery-step-btn"
                onClick={() => setDelivery((value) => Math.max(0, (Number(value) || 0) - 10))}
              >
                − BDT 10
              </button>
              <button
                type="button"
                className="delivery-step-btn"
                onClick={() => setDelivery((value) => Math.max(0, (Number(value) || 0) + 10))}
              >
                + BDT 10
              </button>
            </div>
            <label>
              Delivery charge (BDT)
              <input
                type="number"
                min="0"
                value={delivery}
                onChange={(e) => setDelivery(e.target.value)}
              />
            </label>
            <button
              className="primary-button"
              onClick={() =>
                run(async () => {
                  await adminApi.setStickerPricing({
                    stickerPackSize: Number(pack) || 1,
                    stickerPackPrice: Math.max(0, Number(price) || 0),
                    deliveryCharge: Math.max(0, Number(delivery) || 0),
                  });
                  await refresh();
                })
              }
            >
              Save delivery charge
            </button>
          </article>
        </div>
      )}
      {tab === "messages" && (
        <>
          <AdminAnnouncementComposer
            users={validUsers}
            busy={busy}
            onSend={(payload) =>
              run(async () => {
                await adminApi.sendNotification(payload);
                await refresh();
              })
            }
          />
          <AdminSentNotificationsList
            notifications={data.notifications || []}
            users={validUsers}
            busy={busy}
            onDelete={(notificationId) =>
              run(async () => {
                await adminApi.deleteNotification(notificationId);
                await refresh();
              })
            }
          />
        </>
      )}
      {tab === "profile" && (
        <AdminProfileView
          data={{ ...data, users: validUsers }}
          onLogout={() => run(() => signOutAdmin())}
        />
      )}
      {user && tab === "users" && (
        <div className="modal-backdrop">
          <section className="manage-user">
            <button className="close-button" onClick={() => setUser(null)}>
              <X />
            </button>
            <div className="manage-user-header">
              <span className="eyebrow">
                <KeyRound size={13} /> USER PROFILE &amp; DETAILED BUSINESS STATISTICS
              </span>
              <div className="manage-user-head-row">
                <h2>{user.name || user.shopName || "Merchant Details"}</h2>
                <UserAccessBadge user={user} detailed />
              </div>
              <small className="manage-user-id-line">
                User ID: <code>{user.id}</code> · Registered {dateTime(user.createdAt)}
              </small>
            </div>

            <div className="manage-user-body">

            {/* Merchant Business Details */}
            <div className="user-profile-details-box">
              <h3 className="manage-section-title">
                <Store size={14} color="#0d9488" /> Shop &amp; Contact Information
              </h3>
              <dl className="user-profile-details-grid">
                <div>
                  <dt>Shop Name</dt>
                  <dd>{user.shopName || "Not specified"}</dd>
                </div>
                <div>
                  <dt>Contact Person</dt>
                  <dd>{user.name || "Not specified"}</dd>
                </div>
                <div>
                  <dt>Email Address</dt>
                  <dd>{user.email || "No email"}</dd>
                </div>
                <div>
                  <dt>Phone Number</dt>
                  <dd>{user.mobile ? formatBdPhoneNumber(user.mobile) : "No phone"}</dd>
                </div>
                <div>
                  <dt>District &amp; Upazila</dt>
                  <dd>{[user.upazila, user.district].filter(Boolean).join(", ") || "Not specified"}</dd>
                </div>
                <div>
                  <dt>Shop Physical Address</dt>
                  <dd>{user.shopAddress || "Not specified"}</dd>
                </div>
                <div>
                  <dt>Delivery Address</dt>
                  <dd>{user.deliveryAddress || "Not specified"}</dd>
                </div>
                {user.bio && (
                  <div style={{ gridColumn: "1 / -1" }}>
                    <dt>Bio / Notes</dt>
                    <dd>{user.bio}</dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Detailed Business Statistics Grid */}
            <div className="manage-stats-section">
              <h3 className="manage-section-title">
                <TrendingUp size={14} color="#0d9488" /> User Business Statistics &amp; Analytics
              </h3>
              <div className="user-stat-grid">
                <div className="user-stat-card highlight-green">
                  <span className="stat-label"><CircleDollarSign size={13} /> Total Net Profit</span>
                  <span className="stat-value">BDT {money(user.analytics?.totalProfit || 0)}</span>
                </div>
                <div className="user-stat-card highlight-blue">
                  <span className="stat-label"><WalletCards size={13} /> Product Sales (Revenue)</span>
                  <span className="stat-value">BDT {money(user.analytics?.totalRevenue || 0)}</span>
                </div>
                <div className="user-stat-card">
                  <span className="stat-label"><ShoppingBag size={13} /> Products Created/Added</span>
                  <span className="stat-value">{user.analytics?.totalProducts || 0}</span>
                </div>
                <div className="user-stat-card">
                  <span className="stat-label"><CheckCircle2 size={13} /> Products Sold / Activated</span>
                  <span className="stat-value">{user.analytics?.totalSales || 0}</span>
                </div>
                <div className="user-stat-card">
                  <span className="stat-label"><QrCode size={13} /> Total QRs Generated</span>
                  <span className="stat-value">{user.analytics?.generatedQrCount || user.analytics?.totalQrs || 0}</span>
                </div>
                <div className="user-stat-card highlight-purple">
                  <span className="stat-label"><Zap size={13} /> QR Codes Activated</span>
                  <span className="stat-value">{user.analytics?.activatedQrCount || user.analytics?.activatedQrs || 0}</span>
                </div>
                <div className="user-stat-card highlight-orange">
                  <span className="stat-label"><Clock size={13} /> QR Codes Expired</span>
                  <span className="stat-value">{user.analytics?.expiredWarrantyCount || user.analytics?.expiredWarranties || 0}</span>
                </div>
                <div className="user-stat-card highlight-green">
                  <span className="stat-label"><BadgeCheck size={13} /> Active Warranties</span>
                  <span className="stat-value">{user.analytics?.activeWarrantyCount || user.analytics?.activeWarranties || 0}</span>
                </div>
                <div className="user-stat-card highlight-orange">
                  <span className="stat-label"><ShieldCheck size={13} /> Expired Warranties</span>
                  <span className="stat-value">{user.analytics?.expiredWarrantyCount || user.analytics?.expiredWarranties || 0}</span>
                </div>
                <div className="user-stat-card">
                  <span className="stat-label"><PackagePlus size={13} /> Available (Unused) QRs</span>
                  <span className="stat-value">{user.analytics?.availableQrCount || user.analytics?.availableQr || 0}</span>
                </div>
                <div className="user-stat-card highlight-blue">
                  <span className="stat-label"><PackagePlus size={13} /> Sticker Orders (Paid)</span>
                  <span className="stat-value">{user.analytics?.paidStickerOrders || 0}</span>
                </div>
                <div className="user-stat-card highlight-green">
                  <span className="stat-label"><CheckCircle2 size={13} /> Stickers Delivered</span>
                  <span className="stat-value">{user.analytics?.totalStickersOrdered || 0}</span>
                </div>
              </div>

              {(user.analytics?.stickerOrderHistory?.length > 0) && (
                <StickerHistoryBox history={user.analytics.stickerOrderHistory} />
              )}

              {/* Warranty products breakdown */}
              {((user.analytics?.activeWarrantyProducts?.length > 0) || (user.analytics?.expiredWarrantyProducts?.length > 0)) && (
                <div className="manage-sub-box">
                  {user.analytics?.activeWarrantyProducts?.length > 0 && (
                    <div className="manage-warranty-group">
                      <strong className="manage-warranty-title active">
                        <BadgeCheck size={13} /> Active Warranty Products ({user.analytics.activeWarrantyProducts.length}):
                      </strong>
                      <div className="product-tag-list">
                        {user.analytics.activeWarrantyProducts.map((pName, i) => (
                          <span key={i} className="product-tag" style={{ background: "#f0fdf4", borderColor: "#bbf7d0", color: "#15803d" }}>
                            {pName}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {user.analytics?.expiredWarrantyProducts?.length > 0 && (
                    <div className="manage-warranty-group">
                      <strong className="manage-warranty-title expired">
                        <ShieldCheck size={13} /> Expired Warranty Products ({user.analytics.expiredWarrantyProducts.length}):
                      </strong>
                      <div className="product-tag-list">
                        {user.analytics.expiredWarrantyProducts.map((pName, i) => (
                          <span key={i} className="product-tag" style={{ background: "#fff7ed", borderColor: "#fed7aa", color: "#c2410c" }}>
                            {pName}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Access Controls & Account Actions */}
            <div className="admin-access-panel">
              <h3 className="admin-access-title">
                <KeyRound size={14} color="#0d9488" /> Grant or Adjust Access Duration
              </h3>
              <label className="admin-access-toggle">
                <input
                  type="checkbox"
                  checked={unlimited}
                  onChange={(e) => setUnlimited(e.target.checked)}
                />
                <span className="admin-access-toggle-text">
                  <strong>Grant Lifetime Unlimited Access</strong>
                  <small>Access never expires — duration settings below are skipped.</small>
                </span>
              </label>

              {!unlimited && (
                <div className="admin-access-body">
                  <span className="admin-access-section-label">Quick duration presets</span>
                  <div className="admin-preset-grid">
                    <button
                      type="button"
                      className={`admin-preset-btn ${duration.minutes === 20 && duration.days === 0 && duration.hours === 0 ? "active" : ""}`}
                      onClick={() => setDuration({ days: 0, hours: 0, minutes: 20, seconds: 0 })}
                    >
                      ⚡ 20 Minutes
                    </button>
                    <button
                      type="button"
                      className={`admin-preset-btn ${duration.hours === 1 && duration.days === 0 && duration.minutes === 0 ? "active" : ""}`}
                      onClick={() => setDuration({ days: 0, hours: 1, minutes: 0, seconds: 0 })}
                    >
                      1 Hour
                    </button>
                    <button
                      type="button"
                      className={`admin-preset-btn ${duration.days === 1 && duration.hours === 0 && duration.minutes === 0 ? "active" : ""}`}
                      onClick={() => setDuration({ days: 1, hours: 0, minutes: 0, seconds: 0 })}
                    >
                      24 Hours (1 Day)
                    </button>
                    <button
                      type="button"
                      className={`admin-preset-btn ${duration.days === 7 && duration.hours === 0 && duration.minutes === 0 ? "active" : ""}`}
                      onClick={() => setDuration({ days: 7, hours: 0, minutes: 0, seconds: 0 })}
                    >
                      7 Days
                    </button>
                    <button
                      type="button"
                      className={`admin-preset-btn ${duration.days === 30 && duration.hours === 0 && duration.minutes === 0 ? "active" : ""}`}
                      onClick={() => setDuration({ days: 30, hours: 0, minutes: 0, seconds: 0 })}
                    >
                      30 Days
                    </button>
                    <button
                      type="button"
                      className={`admin-preset-btn ${duration.days === 365 ? "active" : ""}`}
                      onClick={() => setDuration({ days: 365, hours: 0, minutes: 0, seconds: 0 })}
                    >
                      1 Year
                    </button>
                  </div>

                  <span className="admin-access-section-label">Custom duration input</span>
                  <div className="admin-duration-grid">
                    {Object.keys(duration).map((key) => (
                      <label key={key} className="admin-duration-field">
                        <span className="admin-duration-name">{key}</span>
                        <input
                          type="number"
                          min="0"
                          value={duration[key]}
                          onChange={(e) =>
                            setDuration({ ...duration, [key]: Math.max(0, parseInt(e.target.value, 10) || 0) })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="admin-access-actions">
              <button
                className="primary-button full"
                onClick={() =>
                  run(async () => {
                    await adminApi.setUserAccess({
                      uid: user.id,
                      unlimited,
                      duration,
                    });
                    await refresh();
                    setUser(null);
                  })
                }
              >
                <Zap size={16} /> Grant Access
              </button>

              <button
                className="secondary-button full"
                onClick={() =>
                  run(async () => {
                    await adminApi.revokeUserAccess(user.id);
                    await refresh();
                    setUser(null);
                  })
                }
              >
                Revoke Access Immediately
              </button>

              {!user.banned && (
                <button
                  className="secondary-button full"
                  onClick={() =>
                    run(async () => {
                      await adminApi.setUserStatus({
                        uid: user.id,
                        mode: user.disabled ? "restore" : "disable",
                      });
                      await refresh();
                      setUser(null);
                    })
                  }
                >
                  {user.disabled ? "Restore Disabled User" : "Temporarily Disable Account"}
                </button>
              )}

              {!user.banned && (
                <button
                  className="danger-button full"
                  style={{ marginTop: "6px" }}
                  onClick={() => {
                    const confirmed = window.confirm(
                      `⚠️ PERMANENT BAN & COMPLETE DATA PURGE\n\nAre you sure you want to permanently ban "${user.name || user.email}"?\n\nThis action will PERMANENTLY DELETE:\n- User account\n- All QR codes & batches\n- All sales & warranty history\n- All sticker requests & payments\n- All notifications & access records\n\nAll Admin Dashboard statistics and revenue will immediately update. This action is irreversible.`
                    );
                    if (confirmed) {
                      run(async () => {
                        await adminApi.setUserStatus({ uid: user.id, mode: "ban" });
                        await refresh();
                        setUser(null);
                      });
                    }
                  }}
                >
                  <Trash2 size={15} /> Permanently Ban &amp; Delete All Data
                </button>
              )}
            </div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
function useDisableNumberWheel() {
  useEffect(() => {
    const stopNumberWheel = (event) => {
      const target = event.target;
      if (target && target.tagName === "INPUT" && target.type === "number" && document.activeElement === target) {
        target.blur();
      }
    };
    window.addEventListener("wheel", stopNumberWheel, { passive: true, capture: true });
    return () => window.removeEventListener("wheel", stopNumberWheel, { capture: true });
  }, []);
}

function App() {
  const { t, setLang, formatError } = useI18n();
  const initialRoute = parseAppRoute();
  const [user, setUser] = useState(undefined),
    [data, setData] = useState(null),
    [view, setView] = useState(initialRoute.view),
    [routeSection, setRouteSection] = useState(initialRoute.section || ""),
    [busy, setBusy] = useState(false),
    [toast, setToast] = useState(null),
    [product, setProduct] = useState(null),
    [focusQrCode, setFocusQrCode] = useState(""),
    [code, setCode] = useState(scanCode()),
    [sandboxId, setSandboxId] = useState(initialRoute.sandbox || ""),
    [scannerOpen, setScannerOpen] = useState(false),
    [printData, setPrintData] = useState(null),
    [reportRange, setReportRange] = useState(() => defaultRange()),
    [rankingsSort, setRankingsSort] = useState("units"),
    [sessionError, setSessionError] = useState(""),
    [booting, setBooting] = useState(false),
    [loadingWorkspace, setLoadingWorkspace] = useState(false),
    [workspaceError, setWorkspaceError] = useState(""),
    [catalogState, setCatalogState] = useState(() => ({ query: "", sort: "revenue", cats: [] })),
    [loadingPeriod, setLoadingPeriod] = useState(false),
    [salesReloadToken, setSalesReloadToken] = useState(0),
    [supportActiveCount, setSupportActiveCount] = useState(0);
  const unreadCount = useMemo(
    () => (data?.notifications || []).filter((note) => !note.readAt).length,
    [data?.notifications],
  );
  const refreshRef = useRef(null);
  const navReadyRef = useRef(false);
  const bootRequestRef = useRef(0);
  const periodRequestRef = useRef(0);
  const bootedUidRef = useRef("");
  const workspaceHydratedRef = useRef(false);
  const workspacePromiseRef = useRef(null);
  const dashboardScrollRef = useRef(0);
  const pendingScrollRestoreRef = useRef(null);
  const dataRef = useRef(null);
  dataRef.current = data;
  const reportRangeRef = useRef(reportRange);
  reportRangeRef.current = reportRange;

  const mergeSummaryData = (prev, summary) => ({
    ...(prev || {}),
    ...summary,
    qrs: prev?.qrs || [],
    sales: prev?.sales || [],
    requests: prev?.requests || [],
    groups: prev?.groups || [],
    summaryOnly: prev ? prev.summaryOnly !== false : true,
  });

  const syncUserLanguage = (u) => {
    if (u?.language === "bn" || u?.language === "en") {
      setLang(u.language, u.uid || "");
    }
  };

  const refresh = async ({ fresh = true, forceFull = false } = {}) => {
    const periodBounds = rangeDateBounds(reportRangeRef.current);
    const needFull = forceFull || workspaceHydratedRef.current;
    if (!needFull) {
      const summary = await api.dashboardSummary({ ...periodBounds, fresh });
      syncUserLanguage(summary?.user);
      let combined;
      setData((prev) => {
        combined = mergeSummaryData(prev, summary);
        return combined;
      });
      setSessionError("");
      return combined || summary;
    }
    const [full, summary] = await Promise.all([
      api.dashboard(fresh ? { fresh: true } : {}),
      api.dashboardSummary({ ...periodBounds, fresh }),
    ]);
    syncUserLanguage(full?.user || summary?.user);
    const combined = {
      ...full,
      ...summary,
      qrs: full?.qrs || [],
      sales: full?.sales || [],
      requests: full?.requests || [],
      groups: full?.groups || [],
      summaryOnly: false,
    };
    workspaceHydratedRef.current = true;
    setData(combined);
    setSessionError("");
    return combined;
  };
  refreshRef.current = () => refresh({ fresh: false });

  const ensureWorkspaceData = async () => {
    if (workspaceHydratedRef.current || !dataRef.current?.summaryOnly) {
      return dataRef.current;
    }
    if (workspacePromiseRef.current) return workspacePromiseRef.current;
    setLoadingWorkspace(true);
    setWorkspaceError("");
    const work = refresh({ fresh: false, forceFull: true })
      .catch((error) => {
        setWorkspaceError(formatError(error) || errorText(error));
        return null;
      })
      .finally(() => {
        workspacePromiseRef.current = null;
        setLoadingWorkspace(false);
      });
    workspacePromiseRef.current = work;
    return work;
  };

  useEffect(() => {
    if (!data?.summaryOnly) return;
    if (view === "qrs" || view === "requests" || Boolean(product) || scannerOpen) {
      void ensureWorkspaceData();
    }
  }, [data?.summaryOnly, view, Boolean(product), scannerOpen]);

  useEffect(() => {
    if (product) return undefined;
    const target = pendingScrollRestoreRef.current;
    if (target == null) return undefined;
    pendingScrollRestoreRef.current = null;
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: target, behavior: "auto" });
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [product]);

  const handleReportRangeChange = async (nextRange, { forceSummary = false } = {}) => {
    setReportRange(nextRange);
    reportRangeRef.current = nextRange;
    if (!dataRef.current?.user) return;
    if (!forceSummary && view !== "dashboard") return;
    const reqId = ++periodRequestRef.current;
    setLoadingPeriod(true);
    try {
      const summary = await api.dashboardSummary({
        ...rangeDateBounds(nextRange),
        fresh: false,
      });
      if (reqId !== periodRequestRef.current) return;
      setData((prev) => (prev ? mergeSummaryData(prev, summary) : prev));
    } catch (error) {
      if (reqId === periodRequestRef.current) {
        setToast({ message: formatError(error) || errorText(error), type: "error" });
      }
    } finally {
      if (reqId === periodRequestRef.current) {
        setLoadingPeriod(false);
      }
    }
  };

  const handleLanguageChange = async (nextLang) => {
    const normalized = nextLang === "bn" ? "bn" : "en";
    const uid = dataRef.current?.user?.uid || "";
    setLang(normalized, uid);
    setData((prev) =>
      prev?.user ? { ...prev, user: { ...prev.user, language: normalized } } : prev,
    );
    try {
      const res = await api.updateLanguage(normalized);
      if (res?.user) {
        setData((prev) => (prev ? { ...prev, user: res.user } : prev));
      }
      setToast({
        message: normalized === "bn" ? "ভাষা পরিবর্তন সংরক্ষণ করা হয়েছে।" : "Language updated.",
        type: "success",
      });
    } catch (error) {
      setToast({ message: formatError(error) || errorText(error), type: "error" });
    }
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useDisableNumberWheel();

  useEffect(() => {
    const applyRoute = () => {
      const route = parseAppRoute();
      if (route.admin) return;
      // Demo seam: the sandbox checkout is a demo-only route.
      if (route.sandbox) {
        setSandboxId(route.sandbox);
        return;
      }
      setSandboxId("");
      if (window.history.state?.warqScanner) {
        setScannerOpen(true);
      } else {
        setScannerOpen(false);
      }
      if (route.scan) {
        setCode(route.scan);
        return;
      }
      setCode("");
      setView(route.view);
      setRouteSection(route.section || "");
      if (!route.product) {
        setProduct(null);
        setFocusQrCode("");
      }
    };
    const onPopState = () => applyRoute();
    const onHashChange = () => {
      const route = parseAppRoute();
      if (route.sandbox) setSandboxId(route.sandbox);
      else if (route.scan) setCode(route.scan);
      else if (!route.admin) applyRoute();
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  // Demo seam: keep the printed QR payloads in step with the local database so
  // a scan still resolves after the in-browser database has been reset.
  useEffect(() => {
    const rows = data?.qrs;
    if (!Array.isArray(rows) || !rows.length) return;
    registerQrRecords(rows);
  }, [data?.qrs]);

  useEffect(() => {
    if (!user || !data?.user || !profileComplete(data.user)) return;
    if (scanCode()) return;
    const route = parseAppRoute();
    if (route.admin || route.scan || route.sandbox) return;
    if (!navReadyRef.current) {
      replaceAppRoute(view || "dashboard", Boolean(product), routeSection);
      navReadyRef.current = true;
    }
  }, [user?.uid, data?.user?.uid, view, Boolean(product), routeSection]);

  const handlePrintSheets = (qrs, title) => {
    if (!qrs || !qrs.length) {
      alert("No QR codes available to print.");
      return;
    }
    setPrintData({ qrs, title: title || "WarQ QR Sticker Sheets", single: false });
  };
  const handlePrintSingle = (qr) => {
    if (!qr) return;
    setPrintData({ qrs: [qr], title: `WarQ Sticker - ${qr.productName || qr.code}`, single: true });
  };
  const handleDownloadQrs = (qrs, name) => {
    downloadAllQrs(qrs, name);
  };
  const handleDownloadSingle = (qr) => {
    downloadQr(qr.code, qr.productName, qr.serial);
  };

  const handleReturnSale = (payload) =>
    run(async () => {
      await api.returnSale(payload);
      await refresh();
      setSalesReloadToken((x) => x + 1);
    }, t("sales.saleReturnedToast"));
  const syncScannedQr = async (qr) => {
    const latest = await refresh();
    const key = qrProductKey(qr);
    return {
      product: latest.products.find((product) => product.id === key) || null,
      stats: latest.stats,
    };
  };
  const run = async (work, notice = "") => {
    setBusy(true);
    setToast(null);
    try {
      const result = await work();
      if (notice) setToast({ message: notice, type: "success" });
      return result;
    } catch (error) {
      setToast({ message: formatError(error) || errorText(error), type: "error" });
    } finally {
      setBusy(false);
    }
  };
  // Optional profile picture with progress & direct state sync (no extra full refresh needed)
  const saveProfileImage = async (profileImageDataUrl, onProgress) => {
    setToast(null);
    try {
      const res = await api.updateProfileImage({ profileImageDataUrl }, { onProgress });
      const updatedUser = res?.user || { ...(dataRef.current?.user || {}), photoUrl: profileImageDataUrl };
      setData((prev) => (prev ? { ...prev, user: updatedUser } : prev));
      setToast({ message: t("profile.photoUpdated"), type: "success" });
    } catch (error) {
      setToast({ message: formatError(error) || errorText(error), type: "error" });
      throw error;
    }
  };
  const removeProfileImage = async () => {
    setToast(null);
    try {
      const res = await api.updateProfileImage({ remove: true });
      const updatedUser = res?.user || { ...(dataRef.current?.user || {}), photoUrl: "" };
      setData((prev) => (prev ? { ...prev, user: updatedUser } : prev));
      setToast({ message: t("profile.photoRemoved"), type: "success" });
    } catch (error) {
      setToast({ message: formatError(error) || errorText(error), type: "error" });
      throw error;
    }
  };
  const startRegistration = async ({ email, password }) => {
    try {
      await registerWithEmail(email, password);
    } catch (error) {
      if (error?.code !== "auth/email-already-in-use") throw error;
      try {
        const existing = await signInWithEmail(email, password);
        if (existing.user.emailVerified) {
          const issue = new Error("This email already belongs to a verified account. You have been signed in instead.");
          issue.code = "auth/verified-account-exists";
          throw issue;
        }
      } catch (resumeError) {
        if (resumeError?.code !== "auth/invalid-credential") throw resumeError;
        await sendClientPasswordResetEmail(email);
        const issue = new Error("An unfinished registration already uses this email. A secure password-reset email was sent; set a new password, sign in, then verify your email.");
        issue.code = "auth/unverified-account-recovery-sent";
        throw issue;
      }
    }
    await sendClientVerificationEmail();
  };
  const initialize = async (current, { force = false } = {}) => {
    if (!current?.emailVerified) return;
    if (!force && bootedUidRef.current === current.uid && dataRef.current?.user) {
      return;
    }
    const requestId = ++bootRequestRef.current;
    setBooting(true);
    setSessionError("");
    let lastError = null;
    try {
      const periodBounds = rangeDateBounds(reportRangeRef.current);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const summary = await api.dashboardSummary({
            ...periodBounds,
            fresh: Boolean(force && attempt === 0),
          });
          if (requestId !== bootRequestRef.current) return;
          bootedUidRef.current = current.uid;
          syncUserLanguage(summary?.user);
          setData((prev) => mergeSummaryData(force ? null : prev, summary));
          setSessionError("");
          lastError = null;
          break;
        } catch (error) {
          lastError = error;
          if (
            attempt === 0 &&
            (error?.code === "unauthenticated" || error?.code === "failed-precondition")
          ) {
            try {
              await reloadUser(current);
              const refreshed = auth.currentUser || current;
              if (!refreshed?.emailVerified) return;
              await refreshed.getIdToken(true);
              continue;
            } catch {}
          }
          const retryable =
            error?.code === "server/connection-failed" ||
            error?.code === "resource-exhausted" ||
            error?.code === "server/timeout" ||
            /quota exceeded|temporarily unavailable|Failed to fetch/i.test(String(error?.message || ""));
          if (!retryable || attempt === 2) break;
          await new Promise((resolve) => window.setTimeout(resolve, 900 * (attempt + 1)));
        }
      }
      if (lastError) {
        if (requestId !== bootRequestRef.current) return;
        const message = formatError(lastError) || errorText(lastError);
        setSessionError(message);
        setToast({ message, type: "error" });
        if (force) setData(null);
      }
    } catch (error) {
      if (requestId !== bootRequestRef.current) return;
      const message = formatError(error) || errorText(error);
      setSessionError(message);
      setToast({ message, type: "error" });
      if (force) setData(null);
    } finally {
      if (requestId === bootRequestRef.current) setBooting(false);
    }
  };
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (current) => {
      setUser(current);
      if (!current) {
        bootRequestRef.current += 1;
        bootedUidRef.current = "";
        navReadyRef.current = false;
        workspaceHydratedRef.current = false;
        workspacePromiseRef.current = null;
        setData(null);
        setSessionError("");
        setBooting(false);
        setProduct(null);
        setFocusQrCode("");
        if (!scanCode()) {
          setView("dashboard");
        }
        return;
      }
      if (!current.emailVerified) {
        bootedUidRef.current = "";
        workspaceHydratedRef.current = false;
        setData(null);
        setSessionError("");
        setBooting(false);
        return;
      }
      initialize(current, { force: false });
    });
    const hash = () => setCode(scanCode());
    window.addEventListener("hashchange", hash);

    try {
      const searchParams = new URLSearchParams(window.location.search);
      const mode = searchParams.get("mode");
      const oobCode = searchParams.get("oobCode");
      const emailAction = searchParams.get("emailAction");
      const verificationToken = searchParams.get("verificationToken");

      if (verificationToken) {
        api.confirmEmailVerification(verificationToken)
          .then(async () => {
            setToast({ message: "Your email has been verified successfully. You can now complete your business profile.", type: "success" });
            if (auth.currentUser) {
              await reloadUser();
              if (auth.currentUser.emailVerified) {
                setUser(auth.currentUser);
                await initialize(auth.currentUser);
              }
            }
          })
          .catch((err) => {
            setToast({ message: errorText(err), type: "error" });
          })
          .finally(() => {
            if (window.history?.replaceState) {
              window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
            }
          });
      } else if (mode === "verifyEmail" && oobCode) {
        applyEmailVerificationCode(oobCode)
          .then(async () => {
            setToast({
              message: "Your email has been verified successfully! You can now complete your business profile.",
              type: "success",
            });
            if (auth.currentUser) {
              await reloadUser();
              setUser(auth.currentUser);
              if (auth.currentUser.emailVerified) {
                await initialize(auth.currentUser);
              }
            }
          })
          .catch((err) => {
            setToast({ message: errorText(err), type: "error" });
          })
          .finally(() => {
            if (window.history?.replaceState) {
              window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
            }
          });
      } else if (emailAction === "verified") {
        setToast({ message: "Your email has been verified. Complete your business profile to continue.", type: "success" });
        if (auth.currentUser) {
          reloadUser()
            .then(() => {
              if (auth.currentUser?.emailVerified) {
                setUser(auth.currentUser);
                initialize(auth.currentUser);
              }
            })
            .catch(() => {
              setToast({ message: "Your email was verified. Please sign in to continue.", type: "success" });
            });
        }
        if (window.history?.replaceState) {
          window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
        }
      }
    } catch {}

    return () => {
      unsub();
      window.removeEventListener("hashchange", hash);
    };
  }, []);
  useEffect(() => {
    if (!user?.uid || !data?.user) return undefined;
    return bindRealtimeSync({
      onSync: () => refreshRef.current?.(),
      intervalMs: 90000,
      syncOnFocus: true,
    });
  }, [user?.uid, data?.user?.uid]);

  useEffect(() => {
    if (!user?.uid || !data?.user || !data?.features?.supportRequests) {
      setSupportActiveCount(0);
      return undefined;
    }
    let cancelled = false;
    const pollSupportBadge = async () => {
      try {
        const value = await api.supportSummary();
        if (!cancelled) setSupportActiveCount(Math.max(0, Number(value?.activeAppointmentCount || 0)));
      } catch {
        // Keep the last known badge; the Support page still shows the live list.
      }
    };
    const onChanged = () => {
      void pollSupportBadge();
    };
    pollSupportBadge();
    window.addEventListener("warq:support-changed", onChanged);
    const unsubscribe = bindRealtimeSync({
      onSync: pollSupportBadge,
      intervalMs: 30000,
      minGapMs: 15000,
      syncOnFocus: true,
    });
    return () => {
      cancelled = true;
      window.removeEventListener("warq:support-changed", onChanged);
      unsubscribe?.();
    };
  }, [user?.uid, data?.user?.uid, data?.features?.supportRequests]);

  // Authenticated sessions must not keep /scan/... open — that route is public-only.
  // Clear it so shopkeepers land in the normal app instead of CustomerWarranty.
  useEffect(() => {
    // Demo seam: keep the public scan route open for signed-in sessions too.
    if (!user || !code) return;
    if (
      /\/scan\//i.test(window.location.pathname) ||
      /^#\/scan\//.test(window.location.hash)
    ) {
      return;
    }
    setCode("");
    setProduct(null);
    setFocusQrCode("");
    const onScanPath =
      /\/scan\//i.test(window.location.pathname) ||
      /^#\/scan\//.test(window.location.hash);
    if (onScanPath) {
      window.history.replaceState(
        { warq: true, view: "dashboard", product: false },
        "",
        `${BASE_PATH}#/app/dashboard`,
      );
      setView("dashboard");
    }
  }, [user, code]);

  if (user === undefined) return <Loading />;
  if (!user) {
    if (code) {
      return (
        <PublicCustomerWarranty
          code={code}
          onShopkeeperLogin={() => {
            // Leave the public scan URL entirely and open the normal login page.
            setCode("");
            window.history.replaceState({}, document.title, BASE_PATH);
          }}
        />
      );
    }
    return (
      <Landing
        scan={false}
        busy={busy}
        message={toast}
        onLogin={({ email, password }) =>
          run(() => signInWithEmail(email, password))
        }
        onRegister={({ email, password }) =>
          run(
            () => startRegistration({ email, password }),
            "Verification email sent. Please check your inbox or Spam folder.",
          )
        }
        onForgot={(email) =>
          run(() => sendClientPasswordResetEmail(email), "Password reset email sent. Please check your inbox or Spam folder.")
        }
      />
    );
  }
  if (!user.emailVerified)
    return (
      <Verify
        user={user}
        busy={busy}
        message={toast}
        onResend={() =>
          run(() => sendClientVerificationEmail(), "Verification email sent. Please check your inbox or Spam folder.")
        }
        onCheck={() =>
          run(async () => {
            await reloadUser();
            if (!auth.currentUser.emailVerified)
              throw new Error("This email is not verified yet. Please check your inbox or Spam folder, click the verification link, then click here.");
            await auth.currentUser.getIdToken(true);
            await initialize(auth.currentUser, { force: true });
          })
        }
        onLogout={() => run(() => signOutUser())}
      />
    );
  if (!data) {
    if (sessionError) {
      return (
        <SessionBootError
          message={sessionError}
          busy={booting || busy}
          onRetry={() => initialize(user, { force: true })}
          onLogout={() =>
            run(async () => {
              await signOutUser();
              if (!scanCode()) {
                window.history.replaceState({}, document.title, BASE_PATH);
              }
            })
          }
        />
      );
    }
    return (
      <main className="app-shell">
        <Header
          user={{ name: user?.displayName || user?.email?.split("@")?.[0] || "", email: user?.email || "" }}
          view={view}
          navigate={() => {}}
          onScan={() => {}}
          onProfile={() => {}}
          onNotifications={() => {}}
          unreadCount={0}
          features={{}}
          onLogout={() =>
            run(async () => {
              await signOutUser();
              if (!scanCode()) {
                window.history.replaceState({}, document.title, BASE_PATH);
              }
            })
          }
        />
        <div className="app-content">
          <Loading />
        </div>
      </main>
    );
  }
  // Demo seam: a scanned code always opens the customer-facing warranty page,
  // even when a shopkeeper session is already active in this browser.
  if (code) {
    return <PublicCustomerWarranty code={code} />;
  }
  // Demo seam: sandbox checkout and the customer-portal role are demo-only flows.
  if (sandboxId) {
    return (
      <Suspense fallback={<Loading />}>
      <main className="app-shell no-bottom-nav">
        <SandboxCheckout
          paymentId={sandboxId}
          onComplete={() => {
            setSandboxId("");
            setView("subscription");
            replaceAppRoute("subscription");
            refresh().catch(() => {});
          }}
          onCancel={() => {
            setSandboxId("");
            setView("subscription");
            replaceAppRoute("subscription");
          }}
        />
      </main>
      </Suspense>
    );
  }
  if (data.user.role === "customer") {
    return (
      <Suspense fallback={<Loading />}>
        <CustomerPortal user={data.user} onLogout={() => run(() => signOutUser())} />
      </Suspense>
    );
  }
  if (!profileComplete(data.user))
    return (
      <main className="app-shell no-bottom-nav">
        <Header
          user={data.user}
          onProfile={() => {
            setView("profile");
            setProduct(null);
            setFocusQrCode("");
          }}
          onNotifications={() => {
            setView("notifications");
            setProduct(null);
            setFocusQrCode("");
          }}
          unreadCount={unreadCount}
          onLogout={() =>
            run(async () => {
              await signOutUser();
              if (!scanCode()) {
                window.history.replaceState({}, document.title, BASE_PATH);
              }
            })
          }
        />
        <div className="app-content">
          {toast && (
            <div className={`toast ${toast.type === "error" ? "error" : "success"}`}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                {toast.type === "error" ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
                <span>{toast.message}</span>
              </div>
              <button onClick={() => setToast(null)} aria-label="Close notification">
                <X size={16} />
              </button>
            </div>
          )}
          <Profile
            data={data}
            required
            busy={busy}
            onLanguageChange={handleLanguageChange}
            onSave={(form) =>
              run(async () => {
                const res = await api.updateProfile(form);
                const updatedUser = res?.user || {
                  ...(data?.user || {}),
                  ...form,
                  updatedAt: new Date().toISOString(),
                };
                setData((prev) => (prev ? { ...prev, user: updatedUser } : { user: updatedUser, pricing: null, qrs: [], sales: [], requests: [], notifications: [], accessRequests: [], stats: {} }));
                const latest = await refresh();
                if (latest?.user) {
                  setData(latest);
                }
                setView("dashboard");
                setProduct(null);
                setFocusQrCode("");
                replaceAppRoute("dashboard");
              }, t("profile.profileSaved"))
            }
            onPhotoSave={saveProfileImage}
            onPhotoRemove={removeProfileImage}
            onRead={(id) => run(async () => { await api.markNotificationRead(id); await refresh(); })}
            onDeleteNotification={(id) => run(async () => { await api.deleteNotification(id); await refresh(); }, t("notifications.deletedToast"))}
            onClearNotifications={() => run(async () => { await api.clearNotifications(); await refresh(); }, t("notifications.clearedToast"))}
          />
        </div>
      </main>
    );
  const navigation = (target, section = "") => {
    setScannerOpen(false);
    setProduct(null);
    setFocusQrCode("");
    setRouteSection(section || "");
    setView(target);
    pushAppRoute(target, false, section || "");
    if (target === "qrs" || target === "requests") {
      void ensureWorkspaceData();
    } else if (target === "dashboard" && dataRef.current?.user) {
      const bounds = rangeDateBounds(reportRangeRef.current);
      const curr = dataRef.current?.period || {};
      if ((bounds.fromDate || null) !== (curr.fromDate || null) || (bounds.toDate || null) !== (curr.toDate || null)) {
        void handleReportRangeChange(reportRangeRef.current, { forceSummary: true });
      }
    }
  };
  const openProduct = (nextProduct, scannedCode = "") => {
    dashboardScrollRef.current = window.scrollY || window.pageYOffset || 0;
    setScannerOpen(false);
    setProduct(nextProduct);
    setFocusQrCode(scannedCode || "");
    pushAppRoute(view || "dashboard", true);
    void ensureWorkspaceData();
  };
  const openSalesForProduct = (searchText = "") => {
    setScannerOpen(false);
    setProduct(null);
    setFocusQrCode("");
    setView("sales");
    const base = "#/app/sales";
    const target = searchText ? `${base}?q=${encodeURIComponent(searchText)}` : base;
    window.history.pushState({ warq: true, view: "sales", product: false }, "", target);
    window.dispatchEvent(new Event("warq:hash-filters"));
  };
  const openRankings = (sort = "units") => {
    setRankingsSort(sort);
    navigation("products", sort === "returns" ? "products-most-returned" : "products-best-selling");
  };
  const closeProduct = () => {
    pendingScrollRestoreRef.current = dashboardScrollRef.current;
    setProduct(null);
    setFocusQrCode("");
    replaceAppRoute(view || "dashboard", false);
  };
  const page = product ? (
    <EnrichedProductDetail
      key={product.id}
      product={product}
      data={data}
      focusQrCode={focusQrCode}
      loadingWorkspace={loadingWorkspace}
      workspaceError={workspaceError}
      onRetryWorkspace={() => void ensureWorkspaceData()}
      onClose={closeProduct}
      onOpenSales={openSalesForProduct}
      onPrintSheets={handlePrintSheets}
      onPrintSingle={handlePrintSingle}
      onDownloadQrs={handleDownloadQrs}
      onDownloadSingle={handleDownloadSingle}
      onReturnSale={handleReturnSale}
    />
  ) : view === "subscription" ? (
    <Subscription
      user={data.user}
      accessRequest={data.accessRequests?.[0]}
      onPay={(payment) =>
        run(async () => {
          const result = await api.startPayment(payment);
          window.location.assign(result.redirectUrl);
        })
      }
      onRequestAccess={() =>
        run(async () => {
          await api.requestAccess({});
          await refresh();
        }, "Free-access request sent to the administrator.")
      }
      busy={busy}
    />
  ) : view === "requests" ? (
    activeAccess(data.user) ? (
      <Requests
        data={data}
        loadingWorkspace={loadingWorkspace}
        onCreate={(form) =>
          run(async () => {
            await api.createRequest(form);
            await refresh({ fresh: true, forceFull: true });
          }, "QR request submitted.")
        }
        onPay={(payment) =>
          run(async () => {
            const result = await api.startStickerPayment(payment);
            window.location.assign(result.redirectUrl);
          })
        }
        onUpgrade={(requestId) =>
          run(async () => {
            await api.upgradeStickerRequest(requestId);
            await refresh();
          }, "Physical sticker order prepared. Complete payment to receive delivery.")
        }
        onPrintSheets={handlePrintSheets}
        onDownloadQrs={handleDownloadQrs}
        onDelete={(requestId) =>
          run(async () => {
            await api.deleteStickerRequest(requestId);
            await refresh();
          }, "Request deleted.")
        }
        busy={busy}
      />
    ) : (
      <Subscription
        user={data.user}
        accessRequest={data.accessRequests?.[0]}
        onPay={(payment) =>
          run(async () => {
            const result = await api.startPayment(payment);
            window.location.assign(result.redirectUrl);
          })
        }
        onRequestAccess={() =>
          run(async () => {
            await api.requestAccess({});
            await refresh();
          }, "Free-access request sent to the administrator.")
        }
        busy={busy}
      />
    )
  ) : view === "qrs" ? (
    <InventoryFolders
      data={data}
      busy={busy}
      loadingWorkspace={loadingWorkspace}
      onSell={(qrCode, saleDetails) =>
        run(async () => {
          await api.recordSale({ code: qrCode, ...saleDetails });
          await refresh();
          setSalesReloadToken((x) => x + 1);
        }, "Sale recorded, QR activated, and warranty countdown started.")
      }
      onAddToFolder={(group, addition) =>
        run(async () => {
          const groupIdForQr = (qr) => (qr.groupId || `${qr.requestId}_${String(qr.productId || qr.productName).replace(/[^A-Za-z0-9_-]/g, "_")}`);
          const groupQrs = data.qrs.filter((qr) => groupIdForQr(qr) === group.id);
          const productNames = [...new Set(groupQrs.map((qr) => qr.productName).filter(Boolean))];
          const source = groupQrs.find((qr) => qr.productName === productNames[0]) || groupQrs[0];
          if (!source) throw new Error("The selected product is no longer available in this folder.");
          await api.createRequest({ targetGroupId: group.id, shopName: group.shopName || source.shopName || data.user.shopName, shopAddress: group.shopAddress || source.shopAddress || data.user.shopAddress, products: [{ productName: source.productName, productModel: source.productModel || group.productModel || "", brandName: source.brandName || group.brandName || "", category: source.category || group.category || "general_retail", productImageUrl: source.productImageUrl || group.productImageUrl || "", warrantyTerms: source.warrantyTerms || group.warrantyTerms || "", quantity: addition.quantity, defaultPrice: source.defaultPrice ?? "", costPrice: source.costPrice ?? "", warrantyDuration: source.warrantyDuration || {}, notes: source.notes || "" }], fulfillment: "digital" });
          await refresh();
        }, "Additional QR codes are being generated in this folder.")
      }
      onUpdateImage={(groupId, payload) =>
        run(async () => {
          await api.updateProductImage({ groupId, ...payload });
          await refresh();
        }, "Product photo updated for every QR in this folder.")
      }
      onDeleteQr={(qrCode) =>
        run(async () => {
          await api.deleteQr(qrCode);
          await refresh();
        }, "Unused QR code deleted.")
      }
      onDeleteQrs={(qrCodes) =>
        run(async () => {
          await api.deleteQrs(qrCodes);
          await refresh();
        }, "Selected unused QR codes deleted.")
      }
      onDeleteGroup={(groupId) =>
        run(async () => {
          await api.deleteQrGroup(groupId);
          await refresh();
        }, "Unused QR folder deleted.")
      }
      onPrintSheets={handlePrintSheets}
      onPrintSingle={handlePrintSingle}
      onDownloadQrs={handleDownloadQrs}
      onDownloadSingle={handleDownloadSingle}
      onReturnSale={handleReturnSale}
    />
  ) : view === "sales" ? (
    <Sales
      data={data}
      onReturnSale={handleReturnSale}
      reloadToken={salesReloadToken}
    />
  ) : view === "report" ? (
    <ReportPage
      data={data}
      range={reportRange}
      section={routeSection}
      onChangeRange={handleReportRangeChange}
      onBack={() => navigation("dashboard")}
      onViewRankings={openRankings}
    />
  ) : view === "products" ? (
    <TopProductsView
      range={reportRange}
      section={routeSection}
      onChangeRange={setReportRange}
      onBack={() => navigation("dashboard")}
      initialSort={rankingsSort}
    />
  ) : view === "chat" ? (
    <ChatBoard
      businessAssistantEnabled={Boolean(data?.features?.businessAssistant)}
      onBack={() => navigation("dashboard")}
    />
  ) : view === "ai" ? (
    <ChatBoard
      businessAssistantEnabled={Boolean(data?.features?.businessAssistant)}
      onBack={() => navigation("dashboard")}
    />
  ) : view === "support" ? (
    <WarrantySupportAdmin
      onBack={() => navigation("dashboard")}
      riskFlagsEnabled={Boolean(data?.features?.riskFlags)}
    />
  ) : view === "notifications" ? (
    <NotificationsView
      data={data}
      busy={busy}
      onBack={() => navigation("dashboard")}
      onRead={(id) =>
        run(async () => {
          await api.markNotificationRead(id);
          await refresh();
        })
      }
      onDeleteNotification={(id) =>
        run(async () => {
          await api.deleteNotification(id);
          await refresh();
        }, t("notifications.deletedToast"))
      }
      onClearNotifications={() =>
        run(async () => {
          await api.clearNotifications();
          await refresh();
        }, t("notifications.clearedToast"))
      }
    />
  ) : view === "profile" ? (
    <Profile
      data={data}
      busy={busy}
      onLanguageChange={handleLanguageChange}
      onSave={(form) =>
        run(async () => {
          const res = await api.updateProfile(form);
          const updatedUser = res?.user || {
            ...(data?.user || {}),
            ...form,
            updatedAt: new Date().toISOString(),
          };
          setData((prev) => (prev ? { ...prev, user: updatedUser } : { user: updatedUser, pricing: null, qrs: [], sales: [], requests: [], notifications: [], accessRequests: [], stats: {} }));
          const latest = await refresh();
          if (latest?.user) {
            setData(latest);
          }
          navigation("dashboard");
        }, t("profile.profileSaved"))
      }
      onPhotoSave={saveProfileImage}
      onPhotoRemove={removeProfileImage}
      onRead={(id) =>
        run(async () => {
          await api.markNotificationRead(id);
          await refresh();
        })
      }
      onDeleteNotification={(id) =>
        run(async () => {
          await api.deleteNotification(id);
          await refresh();
        }, t("notifications.deletedToast"))
      }
      onClearNotifications={() =>
        run(async () => {
          await api.clearNotifications();
          await refresh();
        }, t("notifications.clearedToast"))
      }
    />
  ) : (
    <Dashboard
      data={data}
      navigate={navigation}
      onOpenProduct={openProduct}
      reportRange={reportRange}
      onReportRangeChange={handleReportRangeChange}
      loadingPeriod={loadingPeriod}
      onOpenReport={(section) => navigation("report", section || "")}
      onViewRankings={openRankings}
      onReturnSale={handleReturnSale}
      catalogState={catalogState}
      onCatalogStateChange={setCatalogState}
      primitives={{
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
      }}
    />
  );
  return (
    <main className={`app-shell ${view === "chat" ? "is-chat-fullscreen" : ""}`}>
      <GlobalBusyOverlay busy={busy} label={t("common.processing")} />
      {view !== "chat" ? (
        <Header
          user={data.user}
          view={view}
          navigate={navigation}
          onScan={() => {
            setScannerOpen(true);
            window.history.pushState(
              { warq: true, warqScanner: true, view },
              "",
              window.location.hash || appHash(view || "dashboard"),
            );
          }}
          onProfile={() => navigation("profile")}
          onNotifications={() => navigation("notifications")}
          unreadCount={unreadCount}
          features={data.features || {}}
          supportActiveCount={supportActiveCount}
          onLogout={() =>
            run(async () => {
              await signOutUser();
              if (!scanCode()) {
                window.history.replaceState({}, document.title, BASE_PATH);
              }
            })
          }
        />
      ) : null}
      <div className={`app-content ${view === "chat" ? "is-chat-fullscreen" : ""}`}>
        {toast && (
          <div className={`toast ${toast.type === "error" ? "error" : "success"}`}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              {toast.type === "error" ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
              <span>{toast.message}</span>
            </div>
            <button onClick={() => setToast(null)} aria-label="Close notification">
              <X size={16} />
            </button>
          </div>
        )}
        <Suspense fallback={<Loading />}>
          {page}
          {view === "dashboard" && !product ? <AiPreviewModule /> : null}
        </Suspense>
      </div>
      {printData && (
        <PrintStudioModal
          printData={printData}
          onClose={() => setPrintData(null)}
          onDownloadZip={downloadAllQrs}
          onDownloadSingle={(qr) => downloadQr(qr.code, qr.productName, qr.serial)}
        />
      )}
      {scannerOpen && (
        <EnrichedQrScanner
          onClose={() => {
            setScannerOpen(false);
            if (window.history.state?.warqScanner) {
              window.history.back();
            }
          }}
          onOpenInventory={() => {
            setScannerOpen(false);
            navigation("qrs");
          }}
          onVerified={syncScannedQr}
          onRecordSale={(qr, saleDetails = {}) =>
            api.recordSale({
              code: qr.code,
              actualPrice: saleDetails.actualPrice,
              ...(saleDetails.customerName ? { customerName: saleDetails.customerName } : {}),
              ...(saleDetails.customerPhone ? { customerPhone: saleDetails.customerPhone } : {}),
              ...(saleDetails.customerAddress ? { customerAddress: saleDetails.customerAddress } : {}),
              ...(saleDetails.customerNotes ? { customerNotes: saleDetails.customerNotes } : {}),
            })
          }
          onReturnSale={handleReturnSale}
          onOpenProduct={(scannedProduct, scannedQr) => {
            setScannerOpen(false);
            setView("dashboard");
            setProduct(scannedProduct);
            setFocusQrCode(scannedQr?.code || "");
            pushAppRoute("dashboard", true);
          }}
        />
      )}
      {view !== "chat" ? (
      <nav className="bottom-nav">
        {[
          ["dashboard", ShoppingBag, t("nav.home")],
          ["requests", PackagePlus, t("nav.requests")],
          ["scanner", ScanLine, t("nav.scan")],
          ["qrs", QrCode, t("nav.qrs")],
          ["profile", UserRound, t("nav.profile")],
        ].map(([id, Icon, label]) => (
          <button
            key={id}
            className={
              id === "scanner"
                ? "scan-nav"
                : view === id || (id === "dashboard" && product)
                  ? "active"
                  : ""
            }
            onClick={() => {
              if (id === "scanner") {
                setScannerOpen(true);
                window.history.pushState(
                  { warq: true, warqScanner: true, view },
                  "",
                  window.location.hash || appHash(view || "dashboard"),
                );
                return;
              }
              navigation(id);
            }}
            aria-label={id === "scanner" ? "Scan a QR code" : label}
          >
            <span>
              <Icon />
            </span>
            <small>{label}</small>
          </button>
        ))}
      </nav>
      ) : null}
    </main>
  );
}
function AdminApp() {
  // Demo seam: the production admin console is a separate bundle that provides
  // the translator; this shared module needs the hook explicitly.
  const { t } = useI18n();
  const [user, setUser] = useState(undefined),
    [data, setData] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [printData, setPrintData] = useState(null),
    [tab, setTab] = useState("orders"),
    [booting, setBooting] = useState(false),
    [supportWaitingCount, setSupportWaitingCount] = useState(0);
  const refreshRef = useRef(null);
  const bootRequestRef = useRef(0);
  const supportAlertRef = useRef(0);
  const refresh = async () => {
    const next = await adminApi.adminSummary();
    setData(next);
    setError("");
    return next;
  };
  refreshRef.current = refresh;

  const handlePrintSheets = (qrs, title) => {
    if (!qrs || !qrs.length) {
      alert("No QR codes available to print.");
      return;
    }
    setPrintData({ qrs, title: title || "WarQ QR Sticker Sheets", single: false });
  };
  const handleDownloadQrs = (qrs, name) => {
    downloadAllQrs(qrs, name);
  };

  const initializeAdmin = async (current) => {
    if (!current) return;
    const requestId = ++bootRequestRef.current;
    setBooting(true);
    setError("");
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const next = await adminApi.adminSummary();
        if (requestId !== bootRequestRef.current) return;
        setData(next);
        setError("");
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        const retryable =
          err?.code === "server/connection-failed" ||
          err?.code === "resource-exhausted" ||
          err?.code === "server/timeout" ||
          /quota exceeded|temporarily unavailable|Failed to fetch/i.test(String(err?.message || ""));
        if (!retryable || attempt === 2) break;
        await new Promise((resolve) => window.setTimeout(resolve, 1000 * (attempt + 1)));
      }
    }
    if (lastError) {
      if (requestId !== bootRequestRef.current) return;
      setError(errorText(lastError));
    }
    if (requestId === bootRequestRef.current) setBooting(false);
  };

  useEffect(
    () =>
      onAuthStateChanged(adminAuth, (current) => {
        setUser(current);
        if (!current) {
          bootRequestRef.current += 1;
          setData(null);
          setError("");
          setBooting(false);
          return;
        }
        initializeAdmin(current);
      }),
    [],
  );
  useDisableNumberWheel();
  useEffect(() => {
    if (!user?.uid || !data) return undefined;
    return bindRealtimeSync({
      onSync: () => refreshRef.current?.(),
      intervalMs: 90000,
      syncOnFocus: true,
    });
  }, [user?.uid, Boolean(data)]);

  useEffect(() => {
    if (!user?.uid || !data) return undefined;
    const pollSupport = async () => {
      try {
        // When Support tab is open, AdminSupportPanel owns the detailed polling.
        if (tab === "support") return;
        const queue = await adminApi.adminSupportQueue();
        const count = Number(queue.waitingCount || 0);
        if (count !== supportAlertRef.current) {
          if (count > supportAlertRef.current) {
            setError(`Support: ${count} user${count === 1 ? "" : "s"} waiting for admin chat.`);
          }
          supportAlertRef.current = count;
          setSupportWaitingCount(count);
        }
      } catch {
        // Keep admin panel usable if support poll fails.
      }
    };
    pollSupport();
    return bindRealtimeSync({
      onSync: pollSupport,
      intervalMs: 12000,
      minGapMs: 10000,
      syncOnFocus: true,
    });
  }, [user?.uid, Boolean(data), tab]);
  const run = async (work) => {
    setBusy(true);
    setError("");
    try {
      return await work();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  if (user === undefined) return <Loading />;
  if (!user)
    return (
      <AdminLogin
        busy={busy}
        error={error}
        onLogin={(credentials) =>
          run(async () => {
            const result = await adminApi.adminPasswordLogin(credentials);
            await signInAdminWithToken(result.customToken);
          })
        }
      />
    );
  if (!data) {
    if (error) {
      return (
        <SessionBootError
          message={error}
          busy={booting || busy}
          onRetry={() => initializeAdmin(user)}
          onLogout={() => run(() => signOutAdmin())}
        />
      );
    }
    return <Loading />;
  }
  return (
    <main className="app-shell no-bottom-nav">
      <GlobalBusyOverlay busy={busy} label={t("common.processing")} />
      <Header
        user={{ name: "Administrator" }}
        admin
        onProfile={() => setTab("profile")}
        onLogout={() => run(() => signOutAdmin())}
      />
      <div className="app-content">
        {error && (
          <div className="toast error">
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
            <button onClick={() => setError("")} aria-label="Close notification">
              <X size={16} />
            </button>
          </div>
        )}
        <Suspense fallback={<Loading />}>
          <Admin
            data={data}
            run={run}
            refresh={() => run(refresh)}
            onPrintSheets={handlePrintSheets}
            onDownloadQrs={handleDownloadQrs}
            busy={busy}
            tab={tab}
            setTab={setTab}
            supportWaitingCount={supportWaitingCount}
          />
        </Suspense>
      </div>
      {printData && (
        <PrintStudioModal
          printData={printData}
          onClose={() => setPrintData(null)}
          onDownloadZip={downloadAllQrs}
          onDownloadSingle={(qr) => downloadQr(qr.code, qr.productName, qr.serial)}
        />
      )}
    </main>
  );
}
function Root() {
  const [admin, setAdmin] = useState(() => parseAppRoute().admin);
  useEffect(() => {
    const sync = () => setAdmin(parseAppRoute().admin);
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);
  return (
    <LanguageProvider>
      {admin ? <AdminApp /> : <App />}
    </LanguageProvider>
  );
}
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    console.error("WarQ interface error", error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="loading-screen">
        <section className="panel session-error">
          <div className="brand-mark"><AlertCircle /></div>
          <h1>WarQ could not load this page</h1>
          <p>Please reload the page. If the problem continues, sign in again from the WarQ home page.</p>
          <button className="primary-button" onClick={() => window.location.reload()}>Reload WarQ</button>
        </section>
      </main>
    );
  }
}
createRoot(document.getElementById("root")).render(<AppErrorBoundary><Root /></AppErrorBoundary>);
// Demo seam: mount the judge guide/progress shell and prepare the in-browser DB.
mountDemoUi();
ensureSeeded().catch((error) => {
  console.error("WarQ demo data could not be prepared.", error);
});
