import React, { useEffect, useRef, useState } from "react";
import { Calendar, ChevronDown, Coins } from "lucide-react";
import { useI18n } from "./i18n";
import {
  allTimeRange,
  customRange,
  dateInputValue,
  lastDaysRange,
  lastMonthRange,
  monthRange,
  todayRange,
  yearRange,
  yesterdayRange,
} from "./report-analytics.js";

const PRESETS = [
  ["today", "periods.today", (now) => todayRange(now)],
  ["yesterday", "periods.yesterday", (now) => yesterdayRange(now)],
  ["last7", "periods.last7", (now) => lastDaysRange(7, now)],
  ["last30", "periods.last30", (now) => lastDaysRange(30, now)],
  ["month", "periods.thisMonth", (now) => monthRange(now.getFullYear(), now.getMonth())],
  ["lastMonth", "periods.lastMonth", (now) => lastMonthRange(now)],
  ["year", "periods.thisYear", (now) => yearRange(now.getFullYear())],
  ["all", "periods.allTime", () => allTimeRange()],
];

function useOutsideClose(open, onClose, ref) {
  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (event) => {
      if (ref.current && !ref.current.contains(event.target)) onClose();
    };
    const handleKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose, ref]);
}

export function DateRangeFilter({ value, onChange, className = "", label }) {
  const { t, formatPeriodLabel } = useI18n();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const containerRef = useRef(null);

  useOutsideClose(open, () => setOpen(false), containerRef);

  useEffect(() => {
    if (!open) return;
    setStart(dateInputValue(value?.start) || "");
    setEnd(dateInputValue(value?.end) || "");
  }, [open, value]);

  const isActive = Boolean(value) && value.type !== "all";
  const resolvedLabel = label || t("searchFilters.dateRange");
  const summary = formatPeriodLabel(value);

  return (
    <div className={`data-toolbar-select-wrap date-range ${className}`.trim()} ref={containerRef}>
      <button
        type="button"
        className={`data-toolbar-select-btn ${isActive ? "is-active" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${resolvedLabel}: ${summary}`}
      >
        <span className="data-toolbar-select-left">
          <span className="data-toolbar-select-label">
            <Calendar size={13} aria-hidden="true" /> {resolvedLabel}
          </span>
          <span className="data-toolbar-select-value" title={summary}>{summary}</span>
        </span>
        <ChevronDown size={15} className={`data-toolbar-select-chevron ${open ? "is-open" : ""}`} aria-hidden="true" />
      </button>
      {open ? (
        <div className="data-toolbar-dropdown date-range-dropdown" role="dialog" aria-label={resolvedLabel}>
          <div className="date-range-presets">
            {PRESETS.map(([key, textKey, build]) => (
              <button
                key={key}
                type="button"
                className={`date-range-preset ${value?.type === key ? "is-active" : ""}`}
                onClick={() => {
                  onChange(build(new Date()));
                  setOpen(false);
                }}
              >
                {t(textKey)}
              </button>
            ))}
          </div>
          <div className="date-range-custom">
            <label className="date-range-field">
              <span>{t("searchFilters.from")}</span>
              <input type="date" value={start} max={end || undefined} onChange={(event) => setStart(event.target.value)} />
            </label>
            <label className="date-range-field">
              <span>{t("searchFilters.to")}</span>
              <input type="date" value={end} min={start || undefined} onChange={(event) => setEnd(event.target.value)} />
            </label>
            <button
              type="button"
              className="primary-button date-range-apply"
              disabled={!start || !end}
              onClick={() => {
                onChange(customRange(start, end));
                setOpen(false);
              }}
            >
              {t("searchFilters.apply")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function NumberRangeFilter({ value, onChange, className = "", label, minPlaceholder = "0", maxPlaceholder = "0" }) {
  const { t, formatNumber } = useI18n();
  const [open, setOpen] = useState(false);
  const [minDraft, setMinDraft] = useState("");
  const [maxDraft, setMaxDraft] = useState("");
  const containerRef = useRef(null);

  useOutsideClose(open, () => setOpen(false), containerRef);

  useEffect(() => {
    if (!open) return;
    setMinDraft(value?.min != null && value.min !== "" ? String(value.min) : "");
    setMaxDraft(value?.max != null && value.max !== "" ? String(value.max) : "");
  }, [open, value]);

  const hasValue = Boolean(value && (value.min !== "" && value.min != null || value.max !== "" && value.max != null));
  const resolvedLabel = label || t("searchFilters.amount");
  const summary = hasValue
    ? `${value.min !== "" && value.min != null ? formatNumber(value.min) : "0"} – ${value.max !== "" && value.max != null ? formatNumber(value.max) : "∞"}`
    : t("common.all");

  const commit = () => {
    onChange({ min: minDraft.trim(), max: maxDraft.trim() });
    setOpen(false);
  };

  return (
    <div className={`data-toolbar-select-wrap number-range ${className}`.trim()} ref={containerRef}>
      <button
        type="button"
        className={`data-toolbar-select-btn ${hasValue ? "is-active" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${resolvedLabel}: ${summary}`}
      >
        <span className="data-toolbar-select-left">
          <span className="data-toolbar-select-label">
            <Coins size={13} aria-hidden="true" /> {resolvedLabel}
          </span>
          <span className="data-toolbar-select-value" title={summary}>{summary}</span>
        </span>
        <ChevronDown size={15} className={`data-toolbar-select-chevron ${open ? "is-open" : ""}`} aria-hidden="true" />
      </button>
      {open ? (
        <div className="data-toolbar-dropdown number-range-dropdown" role="dialog" aria-label={resolvedLabel}>
          <div className="number-range-fields">
            <label className="number-range-field">
              <span>{t("searchFilters.min")}</span>
              <input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                placeholder={minPlaceholder}
                value={minDraft}
                onChange={(event) => setMinDraft(event.target.value)}
              />
            </label>
            <label className="number-range-field">
              <span>{t("searchFilters.max")}</span>
              <input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                placeholder={maxPlaceholder}
                value={maxDraft}
                onChange={(event) => setMaxDraft(event.target.value)}
              />
            </label>
          </div>
          <div className="number-range-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => { onChange({ min: "", max: "" }); setOpen(false); }}
            >
              {t("searchFilters.reset")}
            </button>
            <button type="button" className="primary-button" onClick={commit}>
              {t("searchFilters.apply")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
