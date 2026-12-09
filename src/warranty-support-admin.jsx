import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ClipboardList,
  Clock3,
  LoaderCircle,
  Minus,
  Pencil,
  Phone,
  Plus,
  RefreshCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { api } from "./api";
import { useI18n } from "./i18n";
import "./warranty-support-admin.css";

const WEEKDAYS = [
  { value: 1, label: "Monday", short: "Mon" },
  { value: 2, label: "Tuesday", short: "Tue" },
  { value: 3, label: "Wednesday", short: "Wed" },
  { value: 4, label: "Thursday", short: "Thu" },
  { value: 5, label: "Friday", short: "Fri" },
  { value: 6, label: "Saturday", short: "Sat" },
  { value: 7, label: "Sunday", short: "Sun" },
];

const FILTERS = [
  { value: "booked", label: "Booked" },
  { value: "review", label: "Review needed" },
  { value: "resolved", label: "Resolved" },
  { value: "returned", label: "Returned" },
  { value: "expired", label: "Expired" },
  { value: "all", label: "All" },
];

const WARRANTY_LABELS = {
  active: "Active warranty",
  expired: "Warranty expired",
  voided: "Warranty voided",
  none: "No warranty",
  unknown: "Warranty status unknown",
};

const RISK_STATE_LABELS = {
  unreviewed: "Review needed",
  dismissed: "Dismissed",
  confirmed: "Confirmed by shopkeeper",
};

function errorText(error) {
  return error?.message || "Something went wrong. Please try again.";
}

// Keep a typed value inside the shop's allowed range. Returns null when the
// value is not a usable whole number so callers can fall back to the saved one.
function clampInteger(value, min, max) {
  if (value === "" || value == null) return null;
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed)) return null;
  return Math.min(max, Math.max(min, parsed));
}

function formatDateKey(value) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatTimestamp(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function categoryLabel(value) {
  const text = String(value || "other").replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function statusTone(status) {
  if (status === "booked") return "booked";
  if (status === "returned") return "returned";
  if (status === "resolved") return "resolved";
  return "expired";
}

export function WarrantySupportAdmin({ onBack, riskFlagsEnabled = false }) {
  const { t, formatNumber } = useI18n();
  const [schedule, setSchedule] = useState(null);
  const [weekdays, setWeekdays] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [dailyLimit, setDailyLimit] = useState(30);
  const [limitDraft, setLimitDraft] = useState("30");
  const [holidayDraft, setHolidayDraft] = useState("");
  const [scheduleBusy, setScheduleBusy] = useState(true);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const [scheduleSaved, setScheduleSaved] = useState("");
  const [affected, setAffected] = useState([]);
  const [editingHoliday, setEditingHoliday] = useState("");

  const [filter, setFilter] = useState("booked");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState([]);
  const [capacity, setCapacity] = useState({
    activeCount: 0,
    remainingCapacity: 0,
    maxActiveAppointments: 30,
    dailyAppointmentLimit: 30,
    todayBookedCount: 0,
    todayRemainingSlots: 30,
    todayServiceDate: "",
  });
  const [listBusy, setListBusy] = useState(true);
  const [listError, setListError] = useState("");

  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [resolveBusy, setResolveBusy] = useState(false);
  const [resolveError, setResolveError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [riskFlags, setRiskFlags] = useState([]);
  const [riskBusy, setRiskBusy] = useState(false);
  const [riskError, setRiskError] = useState("");

  const loadSchedule = async () => {
    setScheduleBusy(true);
    setScheduleError("");
    try {
      const value = await api.appointmentSchedule();
      setSchedule(value);
      setWeekdays(Array.isArray(value.operatingWeekdays) ? value.operatingWeekdays : []);
      setHolidays(Array.isArray(value.holidays) ? value.holidays : []);
      const limit = Number(value.dailyAppointmentLimit) || 30;
      setDailyLimit(limit);
      setLimitDraft(String(limit));
      setAffected(Array.isArray(value.affectedAppointments) ? value.affectedAppointments : []);
    } catch (error) {
      setScheduleError(errorText(error));
    } finally {
      setScheduleBusy(false);
    }
  };

  const loadQueue = async (status = filter, term = search) => {
    setListBusy(true);
    setListError("");
    try {
      const value = await api.supportRequests({ status, search: term || undefined });
      const nextItems = Array.isArray(value.items) ? value.items : [];
      setItems(nextItems);
      setCapacity({
        activeCount: Number(value.activeCount || 0),
        remainingCapacity: Number(value.remainingCapacity || 0),
        maxActiveAppointments: Number(value.maxActiveAppointments || 30),
        dailyAppointmentLimit: Number(value.dailyAppointmentLimit || 30),
        todayBookedCount: Number(value.todayBookedCount || 0),
        todayRemainingSlots: Number(value.todayRemainingSlots || 0),
        todayServiceDate: value.todayServiceDate || "",
      });
      setSelectedId((current) => {
        if (current && nextItems.some((item) => item.id === current)) return current;
        return "";
      });
    } catch (error) {
      setListError(errorText(error));
    } finally {
      setListBusy(false);
    }
  };

  const loadRisk = async (id) => {
    if (!id) return;
    setRiskBusy(true);
    setRiskError("");
    try {
      const value = await api.supportRequestRisk(id);
      setRiskFlags(Array.isArray(value.flags) ? value.flags : []);
    } catch (error) {
      setRiskFlags([]);
      if (error?.code !== 'permission-denied') setRiskError(errorText(error));
    } finally {
      setRiskBusy(false);
    }
  };

  const loadDetail = async (id) => {
    if (!id) return;
    setDetailBusy(true);
    setDetailError("");
    setRiskFlags([]);
    setRiskError("");
    try {
      const value = await api.supportRequest(id);
      setDetail(value);
      if (riskFlagsEnabled) await loadRisk(id);
    } catch (error) {
      setDetail(null);
      setDetailError(errorText(error));
    } finally {
      setDetailBusy(false);
    }
  };

  const reviewFlag = async (flag, reviewState) => {
    if (!selectedId) return;
    setRiskBusy(true);
    setRiskError("");
    try {
      await api.reviewSupportRequestRisk(selectedId, { ruleCode: flag.ruleCode, reviewState });
      await loadRisk(selectedId);
      await loadQueue(filter, search);
    } catch (error) {
      setRiskError(errorText(error));
    } finally {
      setRiskBusy(false);
    }
  };

  useEffect(() => {
    loadSchedule();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchDraft.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);

  useEffect(() => {
    loadQueue(filter, search);
  }, [filter, search]);

  useEffect(() => {
    setDetail(null);
    setSelectedId("");
    setActionNotice("");
  }, [filter]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId]);

  const maxDailyLimit = Number(schedule?.maxDailyAppointments) || 30;

  const toggleWeekday = (value) => {
    setScheduleSaved("");
    setWeekdays((current) =>
      current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value].sort((a, b) => a - b),
    );
  };

  const commitLimit = (value) => {
    const next = clampInteger(value, 1, maxDailyLimit);
    if (next == null) {
      // Empty or unusable input reverts to the last saved value on blur.
      setLimitDraft(String(dailyLimit));
      return null;
    }
    setDailyLimit(next);
    setLimitDraft(String(next));
    setScheduleSaved("");
    return next;
  };

  const bumpLimit = (delta) => {
    const base = clampInteger(limitDraft, 1, maxDailyLimit) ?? dailyLimit;
    commitLimit(base + delta);
  };

  const addHoliday = () => {
    const value = holidayDraft.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(`${value}T00:00:00Z`).getTime())) {
      setScheduleError("Choose a valid holiday date.");
      return;
    }
    setScheduleSaved("");
    setScheduleError("");
    setHolidays((current) => {
      const withoutEdited = editingHoliday ? current.filter((entry) => entry !== editingHoliday) : current;
      return withoutEdited.includes(value) ? withoutEdited.sort() : [...withoutEdited, value].sort();
    });
    setEditingHoliday("");
    setHolidayDraft("");
  };

  const editHoliday = (value) => {
    setScheduleError("");
    setScheduleSaved("");
    setEditingHoliday(value);
    setHolidayDraft(value);
  };

  const cancelHolidayEdit = () => {
    setEditingHoliday("");
    setHolidayDraft("");
    setScheduleError("");
  };

  const removeHoliday = (value) => {
    setScheduleSaved("");
    setHolidays((current) => current.filter((entry) => entry !== value));
    if (editingHoliday === value) cancelHolidayEdit();
  };

  const saveSchedule = async () => {
    if (!weekdays.length) {
      setScheduleError("Select at least one operating weekday.");
      return;
    }
    const limit = clampInteger(limitDraft, 1, maxDailyLimit) ?? dailyLimit;
    setDailyLimit(limit);
    setLimitDraft(String(limit));
    setScheduleSaving(true);
    setScheduleError("");
    setScheduleSaved("");
    setActionNotice("");
    try {
      const value = await api.saveAppointmentSchedule({
        operatingWeekdays: weekdays,
        holidays,
        dailyAppointmentLimit: limit,
      });
      setSchedule(value);
      setWeekdays(Array.isArray(value.operatingWeekdays) ? value.operatingWeekdays : []);
      setHolidays(Array.isArray(value.holidays) ? value.holidays : []);
      const savedLimit = Number(value.dailyAppointmentLimit) || limit;
      setDailyLimit(savedLimit);
      setLimitDraft(String(savedLimit));
      setAffected(Array.isArray(value.affectedAppointments) ? value.affectedAppointments : []);
      setScheduleSaved("Appointment settings saved. Confirmed appointments were kept.");
      setEditingHoliday("");
      setHolidayDraft("");
      window.dispatchEvent(new Event("warq:support-changed"));
      await loadQueue(filter, search);
    } catch (error) {
      setScheduleError(errorText(error));
    } finally {
      setScheduleSaving(false);
    }
  };

  const refreshAll = async () => {
    await Promise.all([loadSchedule(), loadQueue(filter, search), selectedId ? loadDetail(selectedId) : Promise.resolve()]);
  };

  const closeDetail = () => {
    setSelectedId("");
    setDetail(null);
    setDetailError("");
    setResolveError("");
  };

  const resolveSelected = async () => {
    if (!selectedId) return;
    const id = selectedId;
    setResolveBusy(true);
    setResolveError("");
    setActionNotice("");
    try {
      await api.resolveSupportRequest(id);
      setDetail((current) => (current && current.id === id ? { ...current, status: "resolved" } : current));
      setActionNotice("Marked resolved. The appointment left the active Support list; the sale, QR and warranty are unchanged.");
      window.dispatchEvent(new Event("warq:support-changed"));
      await loadQueue(filter, search);
      await loadSchedule();
      if (filter !== "booked") await loadDetail(id);
    } catch (error) {
      setResolveError(errorText(error));
    } finally {
      setResolveBusy(false);
    }
  };

  const renderDetail = () => {
    if (detailBusy && !detail) {
      return (
        <div className="wsa-loading">
          <LoaderCircle className="spin" size={22} />
          <span>Loading request…</span>
        </div>
      );
    }
    if (detailError) {
      return (
        <div className="wsa-banner error">
          <AlertTriangle size={18} />
          <p>{detailError}</p>
        </div>
      );
    }
    if (!detail) {
      return (
        <div className="wsa-empty">
          <ClipboardList size={26} />
          <strong>Select a support request</strong>
          <p>Product, problem and visit date details appear here.</p>
        </div>
      );
    }
    return (
      <div className="wsa-detail">
        <div className="wsa-detail-head">
          <button type="button" className="wsa-back" onClick={closeDetail} aria-label="Close request detail">
            <ChevronLeft size={16} /> Queue
          </button>
          <span className={`wsa-status ${statusTone(detail.status)}`}>{detail.status}</span>
        </div>
        <h4>{detail.productName || "Product"}</h4>
        <p className="wsa-detail-sub">
          {detail.productId ? `ID ${detail.productId}` : "No product ID"}
          {detail.productModel ? ` · ${detail.productModel}` : ""}
        </p>

        <div className="wsa-meta-grid">
          <div>
            <span>Visit date</span>
            <strong>{formatDateKey(detail.serviceDate)}</strong>
          </div>
          <div>
            <span>Arrival</span>
            <strong>Customer may arrive any time on the visit date.</strong>
          </div>
          <div>
            <span>Customer number</span>
            <strong>{detail.customerPhone || detail.maskedPhone || "—"}</strong>
            <em>Unverified, entered by customer</em>
          </div>
          <div>
            <span>Warranty</span>
            <strong>{WARRANTY_LABELS[detail.warrantyStatus] || WARRANTY_LABELS.unknown}</strong>
          </div>
          <div>
            <span>Submitted</span>
            <strong>{formatTimestamp(detail.createdAt)}</strong>
          </div>
          <div>
            <span>Issue category</span>
            <strong>{categoryLabel(detail.issueCategory)}</strong>
          </div>
        </div>

        <div className="wsa-block">
          <h5>Customer problem</h5>
          <p className="wsa-problem">{detail.problemText || "Not provided."}</p>
        </div>

        {(detail.issueSummary || detail.possibleCauses?.length > 0) && (
          <div className="wsa-block wsa-ai">
            <h5>
              <Sparkles size={14} /> AI summary
            </h5>
            {detail.aiGenerated && <span className="wsa-ai-label">AI-generated; verify with the customer</span>}
            {detail.issueSummary && <p className="wsa-problem">{detail.issueSummary}</p>}
            {detail.possibleCauses?.length > 0 && (
              <>
                <p className="wsa-ai-note">Possible causes are hypotheses, not a diagnosis or warranty decision.</p>
                <ul className="wsa-causes">
                  {detail.possibleCauses.map((cause, index) => (
                    <li key={`${cause.text}-${index}`}>
                      <span>{cause.text}</span>
                      <em>{cause.confidence}</em>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {riskFlagsEnabled && (
          <div className="wsa-block wsa-risk">
            <h5>
              <ShieldAlert size={14} /> Review flags
            </h5>
            {riskBusy && !riskFlags.length ? (
              <p className="wsa-hint">
                <LoaderCircle className="spin" size={13} /> Checking for review flags…
              </p>
            ) : riskFlags.length ? (
              <>
                <p className="wsa-ai-note">
                  These are rule-based review hints, not proof of wrongdoing. They never change the
                  appointment status.
                </p>
                <ul className="wsa-risk-list">
                  {riskFlags.map((flag) => (
                    <li key={flag.ruleCode}>
                      <div className="wsa-risk-head">
                        <strong>{flag.ruleCode.replace(/_/g, " ")}</strong>
                        <span className={`wsa-risk-state ${flag.reviewState}`}>
                          {RISK_STATE_LABELS[flag.reviewState] || flag.reviewState}
                        </span>
                      </div>
                      <p>{flag.explanation}</p>
                      {flag.reviewState === "unreviewed" && (
                        <div className="wsa-risk-actions">
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => reviewFlag(flag, "dismissed")}
                            disabled={riskBusy}
                          >
                            Dismiss
                          </button>
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => reviewFlag(flag, "confirmed")}
                            disabled={riskBusy}
                          >
                            Confirm for review
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="wsa-hint">No review flags for this request.</p>
            )}
            {riskError && <p className="wsa-error">{riskError}</p>}
          </div>
        )}

        <div className="wsa-block">
          <h5>Activity</h5>
          <ul className="wsa-events">
            {(detail.events || []).map((event, index) => (
              <li key={`${event.event_type}-${index}`}>
                <span className={`wsa-event-dot ${statusTone(event.to_status)}`} />
                <div>
                  <strong>{event.event_type}</strong>
                  <em>{formatTimestamp(event.created_at)}</em>
                </div>
              </li>
            ))}
            {!detail.events?.length && <li className="wsa-event-empty">No events recorded.</li>}
          </ul>
        </div>

        {detail.status === "booked" && (
          <div className="wsa-resolve">
            <button
              type="button"
              className="primary-button"
              onClick={resolveSelected}
              disabled={resolveBusy}
            >
              {resolveBusy ? <LoaderCircle className="spin" size={15} /> : <CheckCircle2 size={15} />}
              Mark resolved / completed
            </button>
            <p>
              Use this after the visit is handled. It closes only this support request and keeps the
              sale, QR and warranty records unchanged.
            </p>
            {resolveError && <p className="wsa-error">{resolveError}</p>}
          </div>
        )}

        <p className="wsa-detail-note">
          Owner resolution is separate from a customer return. Walk-in returns remain available for
          any product, and resolving a support request never changes warranty or sale status.
        </p>
      </div>
    );
  };

  const capacityFull = capacity.todayBookedCount >= Math.max(1, capacity.dailyAppointmentLimit);
  const capacityPercent = Math.min(
    100,
    Math.round((capacity.todayBookedCount / Math.max(1, capacity.dailyAppointmentLimit)) * 100),
  );

  return (
    <main className="wsa-page">
      <header className="wsa-header">
        <div className="wsa-header-main">
          {onBack && (
            <button type="button" className="wsa-back-link" onClick={onBack}>
              <ChevronLeft size={15} /> {t("nav.dashboard")}
            </button>
          )}
          <h2>
            <ClipboardList size={20} /> {t("support.title")}
          </h2>
          <p>{t("support.subtitle")}</p>
        </div>
        <div className="wsa-header-actions">
          {schedule?.configured ? (
            <span className="wsa-chip active">
              <CheckCircle2 size={12} /> Booking open
            </span>
          ) : (
            <span className="wsa-chip">Not configured</span>
          )}
          <button type="button" className="secondary-button wsa-refresh" onClick={refreshAll} disabled={listBusy || scheduleBusy}>
            {listBusy || scheduleBusy ? <LoaderCircle className="spin" size={15} /> : <RefreshCcw size={15} />}
            {t("support.refreshBtn")}
          </button>
        </div>
      </header>

      <section className="wsa-stats" aria-label="Appointment overview">
        <article className="wsa-stat">
          <span className="wsa-stat-icon">
            <CalendarDays size={17} />
          </span>
          <div>
            <em>Active appointments</em>
            <strong>{formatNumber(capacity.activeCount)}</strong>
          </div>
        </article>
        <article className="wsa-stat">
          <span className="wsa-stat-icon">
            <Clock3 size={17} />
          </span>
          <div>
            <em>Booked today</em>
            <strong>
              {formatNumber(capacity.todayBookedCount)}
              <small> / {formatNumber(capacity.dailyAppointmentLimit)}</small>
            </strong>
          </div>
        </article>
        <article className={`wsa-stat ${capacityFull ? "warn" : ""}`}>
          <span className="wsa-stat-icon">
            <CheckCircle2 size={17} />
          </span>
          <div>
            <em>Slots left today</em>
            <strong>{capacity.todayRemainingSlots}</strong>
          </div>
        </article>
      </section>

      <div className="wsa-grid">
        <section className="panel wsa-schedule">
          <div className="wsa-section-head">
            <h3>
              <CalendarDays size={17} /> Appointment days
            </h3>
            {schedule?.configured ? (
              <span className="wsa-chip">{dailyLimit}/day limit</span>
            ) : (
              <span className="wsa-chip">Not configured</span>
            )}
          </div>
          <p className="wsa-hint">
            Customers pick a date only. The shop sees the submitted year, month and day; no time
            slots are offered. Booking closes automatically after the selected day ends in Dhaka
            time.
          </p>

          {scheduleBusy && !schedule ? (
            <div className="wsa-loading">
              <LoaderCircle className="spin" size={20} />
              <span>Loading schedule…</span>
            </div>
          ) : (
            <>
              <div className="wsa-subsection">
                <div className="wsa-subhead">
                  <span>Operating days</span>
                  <em>{weekdays.length} selected</em>
                </div>
                <div className="wsa-weekdays">
                  {WEEKDAYS.map((day) => {
                    const active = weekdays.includes(day.value);
                    return (
                      <button
                        key={day.value}
                        type="button"
                        className={`wsa-weekday ${active ? "active" : ""}`}
                        onClick={() => toggleWeekday(day.value)}
                        aria-pressed={active}
                        title={day.label}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="wsa-subsection">
                <div className="wsa-subhead">
                  <span>Daily capacity</span>
                  <em>Up to {maxDailyLimit} per day</em>
                </div>
                <label className="wsa-limit-field">
                  <span>Maximum appointments per day</span>
                  <div className="wsa-stepper">
                    <button
                      type="button"
                      className="wsa-step"
                      onClick={() => bumpLimit(-1)}
                      disabled={dailyLimit <= 1}
                      aria-label="Decrease maximum appointments per day"
                    >
                      <Minus size={15} />
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={maxDailyLimit}
                      value={limitDraft}
                      onChange={(event) => setLimitDraft(event.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                      onBlur={() => commitLimit(limitDraft)}
                      aria-label="Maximum appointments per day"
                    />
                    <button
                      type="button"
                      className="wsa-step"
                      onClick={() => bumpLimit(1)}
                      disabled={dailyLimit >= maxDailyLimit}
                      aria-label="Increase maximum appointments per day"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </label>
                <p className="wsa-hint">
                  Type any number between 1 and {maxDailyLimit}. A date disappears from the customer
                  calendar as soon as its daily slots are full, and lowering the limit never cancels
                  appointments that are already confirmed.
                </p>
              </div>

              <div className="wsa-subsection">
                <div className="wsa-subhead">
                  <span>Holidays</span>
                  <em>{holidays.length ? `${holidays.length} saved` : "None yet"}</em>
                </div>
                <div className={`wsa-holidays ${editingHoliday ? "editing" : ""}`}>
                  <label className="wsa-field">
                    <span>{editingHoliday ? "Edit holiday date" : "Holiday date"}</span>
                    <input type="date" value={holidayDraft} onChange={(event) => setHolidayDraft(event.target.value)} />
                  </label>
                  <button type="button" className="secondary-button" onClick={addHoliday} disabled={!holidayDraft}>
                    {editingHoliday ? "Update holiday" : "Add holiday"}
                  </button>
                  {editingHoliday && (
                    <button type="button" className="text-button" onClick={cancelHolidayEdit}>
                      Cancel
                    </button>
                  )}
                </div>
                {holidays.length > 0 && (
                  <div className="wsa-holiday-list">
                    {holidays.map((value) => (
                      <span key={value} className={`wsa-holiday ${editingHoliday === value ? "editing" : ""}`}>
                        {formatDateKey(value)}
                        <button
                          type="button"
                          className="wsa-holiday-edit"
                          onClick={() => editHoliday(value)}
                          aria-label={`Edit ${value}`}
                          title="Edit holiday"
                        >
                          <Pencil size={11} />
                        </button>
                        <button type="button" onClick={() => removeHoliday(value)} aria-label={`Remove ${value}`} title="Remove holiday">
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {affected.length > 0 && (
                <div className="wsa-affected">
                  <div className="wsa-affected-head">
                    <AlertTriangle size={15} />
                    <strong>
                      {affected.length} confirmed appointment{affected.length === 1 ? "" : "s"} now on closed days
                    </strong>
                  </div>
                  <p>
                    These appointments were kept, not deleted. Contact the customer or open a request
                    below and mark it resolved after handling.
                  </p>
                  <ul>
                    {affected.map((entry) => (
                      <li key={entry.requestId}>
                        <button type="button" onClick={() => setSelectedId(entry.requestId)}>
                          <span>
                            <strong>{entry.productName || "Product"}</strong>
                            <em>
                              {formatDateKey(entry.serviceDate)} ·{" "}
                              {entry.reason === "holiday" ? "holiday" : "closed weekday"}
                            </em>
                          </span>
                          <span className="wsa-affected-open">Manage</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {scheduleError && <p className="wsa-error">{scheduleError}</p>}
              {scheduleSaved && <p className="wsa-success">{scheduleSaved}</p>}
              <button type="button" className="primary-button wsa-save" onClick={saveSchedule} disabled={scheduleSaving}>
                {scheduleSaving ? <LoaderCircle className="spin" size={15} /> : null} Save appointment days
              </button>
            </>
          )}
        </section>

        <section className="panel wsa-queue">
          <div className="wsa-section-head">
            <h3>
              <Clock3 size={17} /> Active appointments
            </h3>
            <span className={`wsa-capacity ${capacityFull ? "full" : ""}`}>
              {capacity.todayBookedCount} / {capacity.dailyAppointmentLimit} today
            </span>
          </div>
          <div className="wsa-capacity-bar" aria-hidden="true">
            <span style={{ width: `${capacityPercent}%` }} />
          </div>
          <p className="wsa-hint">
            {capacity.todayRemainingSlots > 0
              ? `${capacity.todayRemainingSlots} slot${capacity.todayRemainingSlots === 1 ? "" : "s"} left today · ${capacity.activeCount} active appointment${capacity.activeCount === 1 ? "" : "s"} overall.`
              : "Today's appointment slots are full. Walk-in return still works."}
          </p>

          <label className="wsa-search">
            <span>Search</span>
            <input
              type="search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && searchDraft) {
                  event.preventDefault();
                  setSearchDraft("");
                }
              }}
              placeholder="Product, brand or customer phone"
              aria-label="Search appointments by product, brand or customer phone"
              maxLength={100}
            />
            {searchDraft && (
              <button type="button" className="wsa-search-clear" onClick={() => setSearchDraft("")} aria-label="Clear search">
                ×
              </button>
            )}
          </label>
          {search && (
            <p className="wsa-search-note" aria-live="polite">
              {listBusy
                ? `Searching for “${search}”…`
                : `${items.length} match${items.length === 1 ? "" : "es"} for “${search}” in ${filter === "all" ? "all statuses" : filter}.`}
            </p>
          )}
          {actionNotice && <p className="wsa-success">{actionNotice}</p>}

          <div className="wsa-filters" role="tablist" aria-label="Appointment status">
            {FILTERS.map((entry) => (
              <button
                key={entry.value}
                type="button"
                role="tab"
                aria-selected={filter === entry.value}
                className={`wsa-filter ${filter === entry.value ? "active" : ""}`}
                onClick={() => setFilter(entry.value)}
              >
                {entry.label}
              </button>
            ))}
          </div>

          {listError && (
            <div className="wsa-banner error">
              <AlertTriangle size={18} />
              <p>{listError}</p>
            </div>
          )}

          <div className="wsa-list-wrap">
            {listBusy && !items.length ? (
              <div className="wsa-loading">
                <LoaderCircle className="spin" size={20} />
                <span>Loading appointments…</span>
              </div>
            ) : items.length === 0 ? (
              search ? (
                <div className="wsa-empty">
                  <Search size={24} />
                  <strong>No matches for “{search}”</strong>
                  <p>Try a different product, brand or phone number, or clear the search.</p>
                </div>
              ) : (
                <div className="wsa-empty">
                  <Wrench size={24} />
                  <strong>No {filter === "all" ? "" : filter} appointments</strong>
                  <p>
                    {filter === "booked"
                      ? "New customer requests appear here after they book a visit date."
                      : "Nothing in this status yet."}
                  </p>
                </div>
              )
            ) : (
              <ul className="wsa-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`wsa-item ${selectedId === item.id ? "active" : ""}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <span className="wsa-item-main">
                        <strong>{item.productName || "Product"}</strong>
                        <em>
                          {formatDateKey(item.serviceDate)} · {categoryLabel(item.issueCategory)}
                        </em>
                        {(item.brandName || item.customerPhone || item.maskedPhone) && (
                          <em className="wsa-item-phone">
                            {item.brandName ? `${item.brandName} · ` : ""}
                            {item.customerPhone || item.maskedPhone || ""}
                          </em>
                        )}
                      </span>
                      <span className="wsa-item-badges">
                        {riskFlagsEnabled && item.riskFlagCount > 0 && (
                          <span className="wsa-risk-badge">
                            <ShieldAlert size={11} /> Review
                          </span>
                        )}
                        <span className={`wsa-status ${statusTone(item.status)}`}>{item.status}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className={`panel wsa-detail-panel ${selectedId ? "open" : ""}`}>{renderDetail()}</section>
      </div>

      <footer className="wsa-footer">
        <p>
          <Phone size={13} /> Numbers are entered by customers without OTP verification. They are
          visible only to your shop and are never matched to saved customer records.
        </p>
        <p>
          <ShieldCheck size={13} /> Warranty and return decisions stay with you. The AI assistant
          only offers possible causes for review.
        </p>
      </footer>
    </main>
  );
}
