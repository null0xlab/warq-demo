import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { en } from "./en";
import { bn } from "./bn";
import { categoryLabel, normalizeCategory } from "../../shared/categories.js";

const DICTIONARIES = { en, bn };
const STORAGE_KEY = "warq_lang";

function getStoredLang(uid = "") {
  try {
    if (uid) {
      const scoped = window.localStorage.getItem(`${STORAGE_KEY}_${uid}`);
      if (scoped === "bn" || scoped === "en") return scoped;
    }
    const global = window.localStorage.getItem(STORAGE_KEY);
    if (global === "bn" || global === "en") return global;
  } catch {}
  return "en";
}

function storeLang(lang, uid = "") {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
    if (uid) window.localStorage.setItem(`${STORAGE_KEY}_${uid}`, lang);
  } catch {}
}

function lookup(dict, path) {
  const parts = String(path || "").split(".");
  let node = dict;
  for (const part of parts) {
    if (!node || typeof node !== "object") return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
}

function interpolate(template, vars = {}) {
  if (!vars || typeof template !== "string") return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : "",
  );
}

const I18nContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => getStoredLang());

  const setLang = useCallback((next, uid = "") => {
    const normalized = next === "bn" ? "bn" : "en";
    setLangState(normalized);
    storeLang(normalized, uid);
    if (typeof document !== "undefined") {
      document.documentElement.lang = normalized;
    }
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const locale = lang === "bn" ? "bn-BD" : "en-BD";

  const t = useCallback(
    (key, vars = {}) => {
      const primary = lookup(DICTIONARIES[lang] || en, key);
      const fallback = primary ?? lookup(en, key) ?? key;
      return interpolate(fallback, vars);
    },
    [lang],
  );

  const formatNumber = useCallback(
    (value, opts = {}) => {
      const num = Number(value || 0);
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 2, ...opts }).format(
        Number.isFinite(num) ? num : 0,
      );
    },
    [locale],
  );

  const formatMoney = useCallback(
    (value, { withCurrency = true, compact = false } = {}) => {
      const num = Number(value || 0);
      const safe = Number.isFinite(num) ? num : 0;
      const formatted = compact && Math.abs(safe) >= 1000
        ? new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(safe)
        : new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(safe);
      if (!withCurrency) return formatted;
      return lang === "bn" ? `৳${formatted}` : `BDT ${formatted}`;
    },
    [lang, locale],
  );

  const formatDate = useCallback(
    (value, opts = { dateStyle: "medium" }) => {
      if (!value) return "—";
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return "—";
      try {
        return new Intl.DateTimeFormat(locale, opts).format(d);
      } catch {
        return String(value);
      }
    },
    [locale],
  );

  const formatDateTime = useCallback(
    (value) => {
      if (!value) return "—";
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return "—";
      try {
        return new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(d);
      } catch {
        return String(value);
      }
    },
    [locale],
  );

  const formatDateWithDay = useCallback(
    (value) => {
      if (!value) return "—";
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return "—";
      try {
        return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-US", {
          weekday: "long",
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }).format(d);
      } catch {
        return formatDateTime(value);
      }
    },
    [lang, formatDateTime],
  );

  const formatMonthKey = useCallback(
    (key) => {
      const [y, m] = String(key || "").split("-").map(Number);
      if (!y || !m) return key;
      return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-US", {
        month: "long",
        year: "numeric",
      }).format(new Date(y, m - 1, 1));
    },
    [lang],
  );

  const formatPeriodLabel = useCallback(
    (range) => {
      if (!range || range.type === "all" || (!range.start && !range.end)) {
        return t("periods.allTimeLabel");
      }
      if (range.type === "today") return t("periods.today");
      if (range.type === "yesterday") return t("periods.yesterday");
      if (range.type === "last7") return t("periods.last7");
      if (range.type === "last30") return t("periods.last30");
      if (range.type === "month" || range.type === "lastMonth") {
        return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-US", {
          month: "long",
          year: "numeric",
        }).format(new Date(range.year, range.month, 1));
      }
      if (range.type === "year") return t("periods.yearLabel", { year: formatNumber(range.year, { useGrouping: false }) });
      const s = range.start ? new Date(range.start) : null;
      const e = range.end ? new Date(range.end) : null;
      if (s && e && !Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
        const fmt = (d) => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(d);
        return `${fmt(s)} – ${fmt(e)}`;
      }
      return t("periods.customRange");
    },
    [lang, locale, t, formatNumber],
  );

  const formatDuration = useCallback(
    (duration) => {
      if (!duration) return t("duration.none");
      const fields = [
        ["months", "month", "months"],
        ["days", "day", "days"],
        ["hours", "hour", "hours"],
        ["minutes", "minute", "minutes"],
        ["seconds", "second", "seconds"],
      ];
      const parts = [];
      for (const [key, single, plural] of fields) {
        const val = Number(duration[key] || 0);
        if (val > 0) {
          parts.push(`${formatNumber(val)} ${t(`duration.${val === 1 ? single : plural}`)}`);
        }
      }
      return parts.join(" ") || `0 ${t("duration.seconds")}`;
    },
    [t, formatNumber],
  );

  const formatCategory = useCallback(
    (category) => {
      const key = normalizeCategory(category);
      const dictKey = `categories.${key}`;
      const translated = t(dictKey);
      if (translated && translated !== dictKey) return translated;
      return categoryLabel(key);
    },
    [t],
  );

  const formatError = useCallback(
    (error) => {
      const codeMap = {
        "server/connection-failed": t("errors.connectionFailed"),
        "server/not-configured": t("errors.notConfigured"),
        "server/timeout": t("errors.timeout"),
        "resource-exhausted": error?.message || t("errors.busy"),
        unauthenticated: t("errors.unauthenticated"),
        "permission-denied": error?.message || t("errors.permissionDenied"),
        "failed-precondition": error?.message,
        "auth/invalid-credential": t("errors.invalidCredential"),
        "auth/email-already-in-use": t("errors.emailInUse"),
        "auth/weak-password": t("errors.weakPassword"),
      };
      if (error?.code && codeMap[error.code]) return codeMap[error.code];
      if (error?.message === "Failed to fetch") return t("errors.connectionFailed");
      return error?.message || t("errors.generic");
    },
    [t],
  );

  const value = useMemo(
    () => ({
      lang,
      locale,
      setLang,
      t,
      formatNumber,
      formatMoney,
      formatDate,
      formatDateTime,
      formatDateWithDay,
      formatMonthKey,
      formatPeriodLabel,
      formatDuration,
      formatCategory,
      formatError,
    }),
    [
      lang,
      locale,
      setLang,
      t,
      formatNumber,
      formatMoney,
      formatDate,
      formatDateTime,
      formatDateWithDay,
      formatMonthKey,
      formatPeriodLabel,
      formatDuration,
      formatCategory,
      formatError,
    ],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    // Safe fallback if a component renders outside LanguageProvider (e.g. unit tests)
    return {
      lang: "en",
      locale: "en-BD",
      setLang: () => {},
      t: (key, vars = {}) => interpolate(lookup(en, key) ?? key, vars),
      formatNumber: (v) => new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(Number(v || 0)),
      formatMoney: (v, { withCurrency = true } = {}) => {
        const f = new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(Number(v || 0));
        return withCurrency ? `BDT ${f}` : f;
      },
      formatDate: (v) => (v ? new Intl.DateTimeFormat("en-BD", { dateStyle: "medium" }).format(new Date(v)) : "—"),
      formatDateTime: (v) => (v ? new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short" }).format(new Date(v)) : "—"),
      formatDateWithDay: (v) => (v ? new Date(v).toLocaleString() : "—"),
      formatMonthKey: (k) => k,
      formatPeriodLabel: (r) => r?.type || "Period",
      formatDuration: () => "No duration",
      formatCategory: (c) => categoryLabel(c),
      formatError: (e) => e?.message || "Please try again.",
    };
  }
  return ctx;
}
