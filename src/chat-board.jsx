import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import {
  ArrowDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  ImagePlus,
  LoaderCircle,
  MessageCircle,
  MoreVertical,
  Pencil,
  Reply,
  Send,
  Shield,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { adminApi, api } from "./api";
import { bindRealtimeSync } from "./realtime";
import { formatBdPhoneNumber } from "./bd-locations";
import { useI18n } from "./i18n";
import { SearchBar } from "./search-bar";
import { buildHaystack, matchesQuery } from "./search-utils";
import "./chat-board.css";

const SHOP_STARTERS = [
  "Give me a complete business summary for the entire year.",
  "Which products generated the highest profit?",
  "Which customers generated the most profit for my business? Include names and phone numbers.",
  "Based on seasonal sales trends, which products should I stock more of next?",
  "এই মাসে আমার সবচেয়ে বেশি বিক্রি হওয়া পণ্য ও লাভ কত?",
];

const MAX_SHOP_HISTORY = 6;
const REPORT_PAGE_LIMIT = 50;

function formatFactValue(fact) {
  if (fact.unit === "BDT") {
    return new Intl.NumberFormat("en-BD", {
      style: "currency",
      currency: "BDT",
      maximumFractionDigits: 2,
    }).format(Number(fact.value || 0));
  }
  if (fact.unit === "percent") return `${Number(fact.value || 0).toFixed(2)}%`;
  if (fact.unit === "text" || fact.unit === "datetime" || fact.unit === "date") {
    return String(fact.value ?? "");
  }
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number(fact.value || 0));
}

function formatTableValue(value, format) {
  if (value == null || value === "") return "-";
  if (format === "currency") {
    const number = Number(value);
    if (!Number.isFinite(number)) return String(value);
    return new Intl.NumberFormat("en-BD", {
      style: "currency",
      currency: "BDT",
      maximumFractionDigits: 2,
    }).format(number);
  }
  if (format === "percent") {
    const number = Number(value);
    if (!Number.isFinite(number)) return String(value);
    return `${number.toFixed(2)}%`;
  }
  if (format === "number") {
    const number = Number(value);
    if (!Number.isFinite(number)) return String(value);
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(number);
  }
  return String(value);
}

function columnCellClass(column) {
  const fmt = column?.format;
  if (fmt === "currency" || fmt === "number" || fmt === "percent") return "is-num";
  if (column?.key === "phone") return "is-phone";
  return "";
}

function ChatDataTable({ table, period }) {
  const initialRows = Array.isArray(table?.rows) ? table.rows : [];
  const initialColumns = Array.isArray(table?.columns) ? table.columns : [];
  const initialPagination = table?.pagination && typeof table.pagination === "object" ? table.pagination : null;
  const reportKind = initialPagination?.report === "customers" || table?.type === "customers"
    ? "customers"
    : (table?.type === "sales" ? "sales" : null);
  const [rows, setRows] = useState(initialRows);
  const [pagination, setPagination] = useState(initialPagination);
  const [ledger, setLedger] = useState(null);
  const [pageBusy, setPageBusy] = useState(false);
  const [pageError, setPageError] = useState("");

  if (!table || initialRows.length === 0 || initialColumns.length === 0) return null;

  const view = ledger || {
    columns: initialColumns,
    rows,
    title: table.title,
    pagination,
  };
  const columns = Array.isArray(view.columns) ? view.columns : [];
  if (!columns.length || !Array.isArray(view.rows) || view.rows.length === 0) return null;
  const activeReport = ledger ? "sales" : reportKind;
  const activePagination = view.pagination;

  const baseRequest = (source) => {
    const fromDate = source?.fromDate || period?.fromDate || "";
    const toDate = source?.toDate || period?.toDate || "";
    if (!fromDate || !toDate) return null;
    const body = { fromDate, toDate };
    const fromMs = source?.fromMs ?? period?.fromMs;
    const toMs = source?.toMs ?? period?.toMs;
    if (fromMs != null && toMs != null) {
      body.fromMs = fromMs;
      body.toMs = toMs;
    }
    if (source?.status) body.status = source.status;
    if (source?.sortBy) body.sortBy = source.sortBy;
    return body;
  };

  const loadPage = async (offset, limit, report, apply) => {
    const base = baseRequest(activePagination);
    if (!base) return;
    setPageBusy(true);
    setPageError("");
    try {
      const page = await api.aiBusinessReportPage({ report, ...base, offset, limit });
      apply(page.table);
    } catch (err) {
      setPageError(shopErrorMessage(err));
    } finally {
      setPageBusy(false);
    }
  };

  const applySummaryPage = (nextTable) => {
    setRows(Array.isArray(nextTable.rows) ? nextTable.rows : []);
    setPagination(nextTable.pagination || null);
  };

  const applyLedgerPage = (nextTable) => {
    setLedger({
      columns: Array.isArray(nextTable.columns) ? nextTable.columns : [],
      rows: Array.isArray(nextTable.rows) ? nextTable.rows : [],
      title: nextTable.title,
      pagination: nextTable.pagination || null,
    });
  };

  const canPage = Boolean(activeReport && activePagination && activePagination.total > 0);
  const offset = Number(activePagination?.offset) || 0;
  const shownFrom = Number(activePagination?.shownFrom) || 0;
  const shownTo = Number(activePagination?.shownTo) || 0;
  const total = Number(activePagination?.total) || 0;
  const hasMore = Boolean(activePagination?.hasMore);
  const canPrev = offset > 0;

  const goPrev = () => {
    const nextOffset = Math.max(0, offset - REPORT_PAGE_LIMIT);
    if (ledger) loadPage(nextOffset, REPORT_PAGE_LIMIT, "sales", applyLedgerPage);
    else loadPage(nextOffset, REPORT_PAGE_LIMIT, activeReport, applySummaryPage);
  };

  const goNext = () => {
    const nextOffset = offset + view.rows.length;
    if (ledger) loadPage(nextOffset, REPORT_PAGE_LIMIT, "sales", applyLedgerPage);
    else loadPage(nextOffset, REPORT_PAGE_LIMIT, activeReport, applySummaryPage);
  };

  const openLedger = () => {
    loadPage(0, REPORT_PAGE_LIMIT, "sales", applyLedgerPage);
  };

  return (
    <div className="chat-table-wrap">
      {view.title ? <p className="chat-table-title">{view.title}</p> : null}
      <div className="chat-table-scroll">
        <table className="chat-data-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col" className={columnCellClass(column) || undefined}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.rows.map((row, index) => (
              <tr key={row.id || `${table.type || "row"}-${index}`}>
                {columns.map((column) => (
                  <td key={column.key} className={columnCellClass(column) || undefined}>
                    {formatTableValue(row[column.key], column.format)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canPage ? (
        <div className="chat-table-pager" aria-busy={pageBusy}>
          <span className="chat-table-range">
            {total ? `Showing ${shownFrom}–${shownTo} of ${total}` : ""}
          </span>
          <div className="chat-table-pager-actions">
            {ledger ? (
              <button
                type="button"
                className="chat-table-link"
                onClick={() => { setLedger(null); setPageError(""); }}
                disabled={pageBusy}
              >
                Back to summary
              </button>
            ) : null}
            <button
              type="button"
              className="chat-table-page-btn"
              onClick={goPrev}
              disabled={pageBusy || !canPrev}
              aria-label="Previous page"
            >
              <ChevronLeft size={14} aria-hidden />
              <span>Prev</span>
            </button>
            <button
              type="button"
              className="chat-table-page-btn"
              onClick={goNext}
              disabled={pageBusy || !hasMore}
              aria-label="Next page"
            >
              <span>Next</span>
              <ChevronRight size={14} aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
      {!ledger && table.type === "months" && period ? (
        <div className="chat-table-pager">
          <span className="chat-table-range">Monthly summary only</span>
          <div className="chat-table-pager-actions">
            <button
              type="button"
              className="chat-table-page-btn"
              onClick={openLedger}
              disabled={pageBusy}
            >
              <span>View all transactions</span>
              <ChevronRight size={14} aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
      {pageError ? <p className="chat-table-error" role="alert">{pageError}</p> : null}
      {activePagination?.sourceTruncated ? (
        <p className="chat-table-warn" role="status">
          This range reached the server's record limit. Narrow the date range to include older records.
        </p>
      ) : null}
      {pageBusy ? <p className="chat-table-loading" aria-live="polite">Loading records…</p> : null}
    </div>
  );
}

function shopErrorMessage(error) {
  if (error?.code === "resource-exhausted") {
    return "You reached today's request limit. Please try again after midnight Asia/Dhaka time.";
  }
  if (error?.code === "permission-denied") {
    return "An active WarQ subscription is required. Open Subscription to continue.";
  }
  if (error?.code === "unauthenticated") return "Please sign in again to ask a business question.";
  if (error?.code === "server/ai-not-configured") {
    return "The shop assistant is not enabled on this server. Your draft is preserved.";
  }
  if (error?.code === "ai/invalid-output") {
    return "The assistant could not produce a verified answer. Your draft is preserved; please try again.";
  }
  if (error?.code === "server/connection-failed" || error?.name === "TypeError") {
    return "Could not reach the WarQ server. Your draft is preserved.";
  }
  return error?.message || "The shop assistant is temporarily unavailable. Your draft is preserved.";
}

function shopMessageFromHistory(message) {
  return {
    id: message.id,
    role: message.role === "assistant" ? "assistant" : "user",
    content: message.content || "",
    facts: Array.isArray(message.facts) ? message.facts : [],
    tables: Array.isArray(message.tables) ? message.tables : [],
    period: message.period || null,
    clarifyingQuestion: message.clarifyingQuestion || null,
    refusal: Boolean(message.refusal),
    createdAt: message.createdAt || new Date().toISOString(),
  };
}

const WAITING_BANNER =
  "Your support request has been received. Please describe your problem in detail and upload any relevant screenshots or images. The administrator will review your request and respond as soon as they are available.";

const CHAT_RETENTION_DAYS = 7;
const DEFAULT_WHATSAPP = "01815533416";
const CHAT_RETENTION_NOTICE =
  "All messages, images, and conversation history from Admin Support Chat will be automatically and permanently deleted 7 days after each message or item is sent.";
const SHOP_RETENTION_NOTICE =
  "All messages and conversation history from My Shop Chat will be automatically and permanently deleted 7 days after each message is sent.";

const imageUrlCache = new Map();

function whatsappChatUrl(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  let international = digits;
  if (international.startsWith("00")) international = international.slice(2);
  else if (international.startsWith("880")) {
    /* already international */
  } else if (international.startsWith("0")) {
    international = `880${international.slice(1)}`;
  } else if (international.length === 10 && international.startsWith("1")) {
    international = `880${international}`;
  }
  return `https://wa.me/${international}`;
}

function WhatsAppLink({ phone, className = "", children }) {
  const display = String(phone || DEFAULT_WHATSAPP).trim() || DEFAULT_WHATSAPP;
  const href = whatsappChatUrl(display);
  if (!href) return <strong className={className}>{children || display}</strong>;
  return (
    <a
      className={`chat-whatsapp-link ${className}`.trim()}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open WhatsApp chat with ${display}`}
      title="Open WhatsApp chat"
    >
      {children || display}
    </a>
  );
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Turn bare WhatsApp / BD phone numbers into Markdown links for the AI renderer. */
function withWhatsAppMarkdownLinks(content, phone = DEFAULT_WHATSAPP) {
  const raw = String(content || "");
  const href = whatsappChatUrl(phone);
  if (!raw || !href) return raw;

  const candidates = new Set();
  const cleaned = String(phone || "").trim();
  if (cleaned) candidates.add(cleaned);
  const formatted = formatBdPhoneNumber(cleaned);
  if (formatted) candidates.add(formatted);
  const digits = cleaned.replace(/\D/g, "");
  if (digits) {
    candidates.add(digits);
    if (digits.startsWith("0")) candidates.add(digits.slice(1));
    if (digits.startsWith("880")) candidates.add(`0${digits.slice(3)}`);
  }

  let out = raw;
  for (const candidate of candidates) {
    if (!candidate || candidate.length < 8) continue;
    const re = new RegExp(`(?<!\\[|\\()(?<!wa\\.me/)${escapeRegExp(candidate)}(?!\\]\\()`, "g");
    out = out.replace(re, `[${candidate}](${href})`);
  }
  return out;
}

const markdownSanitizeSchema = {
  ...defaultSchema,
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto"],
  },
  attributes: {
    ...defaultSchema.attributes,
    a: [...(defaultSchema.attributes?.a || []), "target", "rel"],
    code: [...(defaultSchema.attributes?.code || []), "className"],
  },
};

function formatStamp(value) {
  if (!value) return "";
  try {
    return new Intl.DateTimeFormat("en-BD", {
      hour: "numeric",
      minute: "2-digit",
      day: "numeric",
      month: "short",
    }).format(new Date(value));
  } catch {
    return "";
  }
}

function fingerprintMessages(messages = []) {
  const last = messages[messages.length - 1];
  const deletedCount = messages.reduce((n, m) => n + (m?.deleted ? 1 : 0), 0);
  const editedCount = messages.reduce((n, m) => n + (m?.edited ? 1 : 0), 0);
  const lastBody = last?.deleted
    ? last.deletedType || "1"
    : `${last?.edited ? "e" : "0"}:${String(last?.text || last?.content || "").slice(0, 48)}`;
  return `${messages.length}:${deletedCount}:${editedCount}:${last?.id || ""}:${last?.createdAt || ""}:${last?.editedAt || ""}:${lastBody}`;
}

function fingerprintThread(thread) {
  if (!thread) return "none";
  return `${thread.id}:${thread.status}:${thread.lastMessageAt || ""}:${thread.unreadByUser || 0}:${thread.queuePosition || ""}:${thread.lastMessagePreview || ""}`;
}

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || "").startsWith("image/")) {
      reject(new Error("Please choose a JPEG, PNG, WebP, or GIF image."));
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      reject(new Error("Images must be 2.5 MB or smaller."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve({ dataUrl: String(reader.result || ""), mimeType: file.type });
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(file);
  });
}

/** Edit/Delete only for Admin Support conversations — never for AI chatbot. */
function canDeleteMessage(msg, mode, viewer) {
  if (mode !== "admin") return false;
  if (!msg?.id || msg.deleted) return false;
  if (msg.senderRole === "system") return false;
  if (viewer === "admin") return msg.senderRole === "admin" || msg.senderRole === "user";
  return msg.senderRole === "user";
}

function canEditMessage(msg, mode, viewer) {
  if (mode !== "admin") return false;
  if (!msg?.id || msg.deleted) return false;
  if (msg.senderRole === "system") return false;
  if (!String(msg.text || "").trim()) return false;
  if (viewer === "admin") return msg.senderRole === "admin";
  return msg.senderRole === "user";
}

function canReplyMessage(msg, mode) {
  if (mode !== "admin") return false;
  if (!msg?.id) return false;
  if (msg.senderRole === "system") return false;
  return true;
}

function replyAuthorLabel(replyTo, viewer) {
  const role = replyTo?.senderRole;
  if (viewer === "admin") {
    if (role === "admin") return "You";
    if (role === "user") return "Merchant";
  } else {
    if (role === "user") return "You";
    if (role === "admin") return "Admin";
  }
  return "Message";
}

function deletedPlaceholderText(msg) {
  return msg?.deletedType === "image" ? "This image was deleted." : "This message was deleted.";
}

function markMessageDeletedLocally(msg, preferImage) {
  const hadImage = Boolean(msg?.imageId) || Boolean(preferImage);
  const deletedType = hadImage ? "image" : "message";
  return {
    ...msg,
    content: "",
    text: "",
    imageId: null,
    deleted: true,
    deletedType,
    deletedAt: new Date().toISOString(),
    edited: false,
  };
}

function markMessageEditedLocally(msg, nextText) {
  return {
    ...msg,
    text: nextText,
    edited: true,
    editedAt: new Date().toISOString(),
  };
}

const AiMarkdown = memo(function AiMarkdown({ content, whatsapp = DEFAULT_WHATSAPP }) {
  const text = withWhatsAppMarkdownLinks(content, whatsapp);
  if (!text.trim()) return null;
  return (
    <div className="chat-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeSanitize, markdownSanitizeSchema]]}
        components={{
          a: ({ node: _node, href, children, ...props }) => {
            const url = String(href || "");
            const isWhatsApp = /wa\.me\/|api\.whatsapp\.com/i.test(url);
            return (
              <a
                {...props}
                href={href}
                className={isWhatsApp ? "chat-whatsapp-link" : undefined}
                target="_blank"
                rel="noopener noreferrer"
                title={isWhatsApp ? "Open WhatsApp chat" : undefined}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});

const ChatRetentionNotice = memo(function ChatRetentionNotice({ compact = false, scope = "admin" }) {
  const notice = scope === "shop" ? SHOP_RETENTION_NOTICE : CHAT_RETENTION_NOTICE;
  return (
    <div
      className={`chat-retention-notice${compact ? " is-compact" : ""}`}
      role="status"
      aria-live="polite"
    >
      <Clock3 size={compact ? 15 : 18} aria-hidden />
      <div className="chat-retention-copy">
        <p>
          <strong>Privacy Notice:</strong> {notice}
        </p>
      </div>
    </div>
  );
});

function DeleteConfirmDialog({ open, title, detail, busy, onCancel, onConfirm }) {
  const [allowDismiss, setAllowDismiss] = useState(false);

  useEffect(() => {
    if (!open) {
      setAllowDismiss(false);
      return undefined;
    }
    setAllowDismiss(false);
    const timer = window.setTimeout(() => setAllowDismiss(true), 350);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!open) return null;

  const dismiss = () => {
    if (!busy && allowDismiss) onCancel?.();
  };

  return (
    <div className="chat-confirm-backdrop" role="presentation" onClick={dismiss}>
      <div
        className="chat-confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-delete-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="chat-delete-title">{title}</h3>
        <p>{detail}</p>
        <div className="chat-confirm-actions">
          <button type="button" className="chat-confirm-cancel" onClick={dismiss} disabled={busy || !allowDismiss}>
            Cancel
          </button>
          <button
            type="button"
            className="chat-confirm-delete"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onConfirm?.();
            }}
            disabled={busy}
          >
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

const SupportImage = memo(function SupportImage({ imageId, clientApi }) {
  const [src, setSrc] = useState(() => imageUrlCache.get(imageId) || "");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!imageId) return undefined;
    const cached = imageUrlCache.get(imageId);
    if (cached) {
      setSrc(cached);
      return undefined;
    }
    let cancelled = false;
    let objectUrl = "";
    (async () => {
      try {
        const blob = await clientApi.fetchSupportImageBlob(imageId);
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        imageUrlCache.set(imageId, objectUrl);
        setSrc(objectUrl);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [imageId, clientApi]);

  if (failed) return <span className="chat-image-failed">Image unavailable</span>;
  if (!src) {
    return (
      <span className="chat-image-loading" aria-hidden>
        <LoaderCircle size={14} className="spin" />
      </span>
    );
  }
  return (
    <a href={src} target="_blank" rel="noreferrer" className="chat-image-link">
      <img src={src} alt="Support attachment" className="chat-image" loading="lazy" decoding="async" />
    </a>
  );
});

const ChatBubble = memo(function ChatBubble({
  msg,
  mode,
  viewer,
  clientApi,
  whatsapp = DEFAULT_WHATSAPP,
  onRequestDelete,
  onRequestEdit,
  onRequestReply,
}) {
  const isShop = mode === "shop";
  const conversational = isShop;
  const role = conversational ? msg.role : msg.senderRole;
  const isSystem = role === "system";
  const isDeleted = Boolean(msg.deleted);
  const deletable = !isDeleted && canDeleteMessage(msg, mode, viewer);
  const editable = !isDeleted && canEditMessage(msg, mode, viewer);
  const replyable = canReplyMessage(msg, mode);
  const hasActions = deletable || editable || replyable;
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const longPressTimer = useRef(null);
  const menuRef = useRef(null);

  let bubbleClass = "assistant";
  let label = "Support";
  if (isSystem) {
    bubbleClass = "system";
    label = "";
  } else if (conversational) {
    const mine = role === "user";
    bubbleClass = mine ? "user" : "assistant";
    label = mine ? "You" : "WarQ Assistant";
  } else if (viewer === "admin") {
    const mine = role === "admin";
    bubbleClass = mine ? "user" : "assistant";
    label = mine ? "You (Admin)" : "Merchant";
  } else {
    const mine = role === "user";
    bubbleClass = mine ? "user" : "assistant";
    label = mine ? "You" : "Admin";
  }
  const text = conversational ? msg.content : msg.text;
  const renderMarkdown = !isDeleted && conversational && role === "assistant";
  const showEdited = !conversational && !isDeleted && Boolean(msg.edited);
  const replyTo = !conversational && msg.replyTo?.id ? msg.replyTo : null;
  const hasFacts = isShop && !isDeleted && Array.isArray(msg.facts) && msg.facts.length > 0;
  const hasTables = isShop && !isDeleted && Array.isArray(msg.tables) && msg.tables.length > 0;

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDoc = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [menuOpen]);

  const clearLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const startLongPress = () => {
    if (!hasActions) return;
    clearLongPress();
    longPressTimer.current = setTimeout(() => {
      setMenuOpen(true);
      longPressTimer.current = null;
    }, 520);
  };

  const requestDelete = (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    setMenuOpen(false);
    onRequestDelete?.(msg);
  };

  const requestEdit = (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    setMenuOpen(false);
    onRequestEdit?.(msg);
  };

  const requestReply = (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    setMenuOpen(false);
    onRequestReply?.(msg);
  };

  const showCopy = isShop && !isDeleted && role === "assistant" && Boolean(text);

  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  const copyAnswer = async () => {
    if (!text) return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok && typeof document !== "undefined") {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) setCopied(true);
  };

  return (
    <div
      className={`chat-bubble-row ${bubbleClass}${isDeleted ? " is-deleted" : ""}`}
      id={!conversational && msg.id ? `chat-msg-${msg.id}` : undefined}
      onTouchStart={startLongPress}
      onTouchEnd={clearLongPress}
      onTouchMove={clearLongPress}
      onTouchCancel={clearLongPress}
      onContextMenu={(e) => {
        if (!hasActions) return;
        e.preventDefault();
        setMenuOpen(true);
      }}
    >
      <div
        className={`chat-bubble ${bubbleClass}${hasActions ? " has-actions" : ""}${isDeleted ? " is-deleted" : ""}${hasFacts ? " has-facts" : ""}${hasTables ? " has-tables" : ""}`}
        ref={menuRef}
      >
        {!isSystem ? (
          <div className="chat-bubble-header">
            <span className="chat-bubble-meta">
              {label}
              {msg.createdAt ? ` · ${formatStamp(msg.createdAt)}` : ""}
              {showEdited ? <span className="chat-edited-tag"> · Edited</span> : null}
            </span>
            {showCopy ? (
              <button
                type="button"
                className={`chat-copy-msg-btn${copied ? " is-copied" : ""}`}
                onClick={copyAnswer}
                aria-label={copied ? "Copied reply" : "Copy reply"}
                title={copied ? "Copied" : "Copy answer"}
              >
                {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            ) : null}
            {hasActions ? (
              <div className="chat-bubble-actions">
                <button
                  type="button"
                  className="chat-msg-menu-btn"
                  aria-label="Message options"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen((v) => !v);
                  }}
                >
                  <MoreVertical size={14} />
                </button>
                {menuOpen ? (
                  <div className="chat-msg-menu" role="menu">
                    {replyable ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="chat-msg-menu-reply"
                        onClick={requestReply}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <Reply size={14} aria-hidden />
                        Reply
                      </button>
                    ) : null}
                    {editable ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="chat-msg-menu-edit"
                        onClick={requestEdit}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <Pencil size={14} aria-hidden />
                        Edit
                      </button>
                    ) : null}
                    {deletable ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="chat-msg-menu-delete"
                        onClick={requestDelete}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <Trash2 size={14} aria-hidden />
                        Delete
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        {isDeleted ? (
          <p className="chat-deleted-placeholder" aria-label={deletedPlaceholderText(msg)}>
            <span className="chat-deleted-icon" aria-hidden>
              <Trash2 size={13} />
            </span>
            <span>{deletedPlaceholderText(msg)}</span>
          </p>
        ) : (
          <>
            {replyTo ? (
              <button
                type="button"
                className="chat-reply-quote"
                onClick={() => {
                  const el = document.getElementById(`chat-msg-${replyTo.id}`);
                  el?.scrollIntoView?.({ behavior: "smooth", block: "center" });
                }}
              >
                <span className="chat-reply-quote-bar" aria-hidden />
                <span className="chat-reply-quote-body">
                  <strong>{replyAuthorLabel(replyTo, viewer)}</strong>
                  <span>{replyTo.deleted ? replyTo.text || "This message was deleted." : replyTo.text || (replyTo.hasImage ? "Photo" : "Message")}</span>
                </span>
              </button>
            ) : null}
            {text ? (
              renderMarkdown ? (
                <AiMarkdown content={text} whatsapp={whatsapp} />
              ) : (
                <p className="chat-bubble-text">{text}</p>
              )
            ) : null}
            {isShop && !isDeleted && msg.refusal && !text ? (
              <p className="chat-bubble-text">I can only answer questions about your own WarQ shop.</p>
            ) : null}
            {isShop && !isDeleted && msg.clarifyingQuestion ? (
              <p className="chat-fact-question">{msg.clarifyingQuestion}</p>
            ) : null}
            {hasFacts ? (
              <div className="chat-fact-grid" aria-label="Verified WarQ data">
                {msg.facts.map((fact) => (
                  <div className="chat-fact-card" key={fact.id || `${fact.label}-${fact.value}`}>
                    <span className="chat-fact-label">{fact.label}</span>
                    <strong className="chat-fact-value">{formatFactValue(fact)}</strong>
                    <span className="chat-fact-meta">{fact.period || msg.period?.label || "WarQ data"}</span>
                  </div>
                ))}
              </div>
            ) : null}
            {hasTables ? (
              <div className="chat-table-list" aria-label="WarQ business records">
                {msg.tables.map((table, index) => (
                  <ChatDataTable key={`${table.type || "table"}-${index}`} table={table} period={msg.period} />
                ))}
              </div>
            ) : null}
            {isShop && !isDeleted && msg.period ? (
              <p className="chat-fact-period">
                Period: {msg.period.label}
                {String(msg.period.label || "").includes("Asia/Dhaka") ? "" : " · Asia/Dhaka"}
              </p>
            ) : null}
            {!conversational && msg.imageId ? <SupportImage imageId={msg.imageId} clientApi={clientApi} /> : null}
          </>
        )}
      </div>
    </div>
  );
});

const SHOP_PHASE_LABELS = {
  thinking: "Thinking…",
  understanding: "Understanding your question…",
  fetching: "Checking your shop records…",
  analyzing: "Calculating totals…",
  composing: "Writing your answer…",
  verifying: "Verifying every number…",
};

function shopPhaseLabel(phase) {
  return SHOP_PHASE_LABELS[phase?.phase] || "Generating response…";
}

const ShopGeneratingBubble = memo(function ShopGeneratingBubble({
  phase,
  streamText = "",
  whatsapp = DEFAULT_WHATSAPP,
}) {
  const label = shopPhaseLabel(phase);
  const hasText = Boolean(streamText);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    setElapsedSec(0);
    const id = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="chat-bubble-row assistant chat-generating-row" role="status" aria-live="polite">
      <div className={`chat-bubble assistant chat-generating${hasText ? " has-stream" : ""}`}>
        <div className="chat-generating-head">
          <Sparkles size={14} aria-hidden />
          <span>WarQ Assistant</span>
          {elapsedSec > 0 ? <span className="chat-generating-timer">{elapsedSec}s</span> : null}
        </div>
        {hasText ? (
          <div className="chat-generating-stream">
            <AiMarkdown content={streamText} whatsapp={whatsapp} />
          </div>
        ) : (
          <>
            <div className="chat-generating-line">
              <span className="chat-typing" aria-hidden>
                <span />
                <span />
                <span />
              </span>
              <span className="chat-generating-label">{label}</span>
            </div>
            <span className="chat-generating-hint">
              Aggregating records from your shop ledger…
            </span>
          </>
        )}
      </div>
    </div>
  );
});

const MessageList = memo(function MessageList({
  messages,
  mode,
  viewer = "user",
  clientApi,
  whatsapp = DEFAULT_WHATSAPP,
  emptyText,
  generating = false,
  generatingPhase = null,
  generatingText = "",
  onRequestDelete,
  onRequestEdit,
  onRequestReply,
}) {
  const scrollerRef = useRef(null);
  const lastIdRef = useRef("");
  const scrollHeightRef = useRef(0);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const checkScrollPosition = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpToLatest(distanceFromBottom > 180);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const lastId = messages?.[messages.length - 1]?.id || "";
    const prevHeight = scrollHeightRef.current;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;

    if (lastId && lastId !== lastIdRef.current) {
      lastIdRef.current = lastId;
      el.scrollTop = el.scrollHeight;
      setShowJumpToLatest(false);
    } else if (prevHeight && el.scrollHeight !== prevHeight && !nearBottom) {
      // Keep viewport stable when a mid-thread message is removed/edited.
      el.scrollTop = Math.max(0, el.scrollTop - (prevHeight - el.scrollHeight));
    }
    scrollHeightRef.current = el.scrollHeight;
  }, [messages, generating]);

  useEffect(() => {
    if (!generating) return;
    const el = scrollerRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (nearBottom) {
      el.scrollTop = el.scrollHeight;
      setShowJumpToLatest(false);
    }
  }, [generating, generatingPhase, generatingText]);

  // When the mobile keyboard resizes the visible area, keep the list pinned
  // to the newest message if the user was already reading from the bottom.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const onResize = () => {
      const el = scrollerRef.current;
      if (!el) return;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) {
        el.scrollTop = el.scrollHeight;
      }
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);

  if (!messages?.length && !generating) {
    return <div className="chat-empty">{emptyText}</div>;
  }

  return (
    <div className="chat-messages-wrap">
      <div className="chat-messages" ref={scrollerRef} onScroll={checkScrollPosition}>
        {messages.map((msg) => (
          <ChatBubble
            key={msg.id}
            msg={msg}
            mode={mode}
            viewer={viewer}
            clientApi={clientApi}
            whatsapp={whatsapp}
            onRequestDelete={onRequestDelete}
            onRequestEdit={onRequestEdit}
            onRequestReply={onRequestReply}
          />
        ))}
        {generating ? (
          <ShopGeneratingBubble
            phase={generatingPhase}
            streamText={generatingText}
            whatsapp={whatsapp}
          />
        ) : null}
      </div>
      {showJumpToLatest ? (
        <button
          type="button"
          className="chat-jump-bottom-btn"
          onClick={() => {
            const el = scrollerRef.current;
            if (!el) return;
            el.scrollTo?.({ top: el.scrollHeight, behavior: "smooth" });
            setShowJumpToLatest(false);
          }}
          aria-label="Jump to latest message"
        >
          <ArrowDown size={14} aria-hidden />
          <span>Latest</span>
        </button>
      ) : null}
    </div>
  );
});

export function ChatBoard({ onBack, businessAssistantEnabled = false }) {
  const { t } = useI18n();
  const [mode, setMode] = useState(businessAssistantEnabled ? "shop" : "admin");
  const [shopMessages, setShopMessages] = useState([]);
  const [support, setSupport] = useState({
    thread: null,
    messages: [],
    waitingBanner: WAITING_BANNER,
    queuePosition: null,
    waitingCount: 0,
    whatsapp: DEFAULT_WHATSAPP,
  });
  const [draft, setDraft] = useState("");
  const [pendingImage, setPendingImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [shopPhase, setShopPhase] = useState(null);
  const [shopStreamText, setShopStreamText] = useState("");
  const [error, setError] = useState("");
  const [adminJoinedNotice, setAdminJoinedNotice] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [editingMessage, setEditingMessage] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const fileRef = useRef(null);
  const composerRef = useRef(null);
  const prevAdminJoined = useRef(false);
  const supportFpRef = useRef("");
  const supportStartRef = useRef(false);
  const shopLoadedRef = useRef(false);
  const busyRef = useRef(false);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  // Restore the My Shop transcript. The server stores each turn for 7 days
  // (the Privacy Notice shown in shop mode), so the conversation survives a
  // reload until its own retention window expires.
  useEffect(() => {
    if (!businessAssistantEnabled || mode !== "shop" || shopLoadedRef.current) return undefined;
    shopLoadedRef.current = true;
    let alive = true;
    (async () => {
      try {
        const data = await api.getShopChat();
        if (!alive) return;
        const history = (data.messages || []).map(shopMessageFromHistory);
        setShopMessages((prev) => (prev.length ? prev : history));
      } catch {
        // History is optional; asking a new question still works.
      }
    })();
    return () => {
      alive = false;
    };
  }, [businessAssistantEnabled, mode]);

  // Lock page scroll while Chat Board is open (only the message pane scrolls).
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevScrollY = window.scrollY || 0;
    // Mobile browsers keep a stale scroll offset once overflow is locked, which
    // pushes the top bar (Back button) above the visible viewport. Reset it.
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.requestAnimationFrame(() => window.scrollTo(0, prevScrollY));
    };
  }, []);

  // Keep the chat pinned to the *visible* viewport. When the mobile keyboard
  // opens it resizes only the visual viewport (not dvh/svh), so the composer
  // would otherwise sit under the keyboard and the browser pans the page.
  // Track visualViewport and size/offset the shell to the real visible area.
  useEffect(() => {
    const shell = document.querySelector(".app-shell.is-chat-fullscreen");
    if (!shell) return undefined;
    const clear = () => {
      shell.style.height = "";
      shell.style.maxHeight = "";
      shell.style.minHeight = "";
      shell.style.transform = "";
    };
    const vv = window.visualViewport;
    if (!vv) {
      const apply = () => {
        const px = `${window.innerHeight}px`;
        shell.style.height = px;
        shell.style.maxHeight = px;
        shell.style.minHeight = px;
      };
      apply();
      window.addEventListener("resize", apply);
      window.addEventListener("orientationchange", apply);
      return () => {
        clear();
        window.removeEventListener("resize", apply);
        window.removeEventListener("orientationchange", apply);
      };
    }
    let frame = 0;
    const apply = () => {
      const px = `${Math.round(vv.height)}px`;
      const top = Math.round(vv.offsetTop);
      shell.style.height = px;
      shell.style.maxHeight = px;
      shell.style.minHeight = px;
      shell.style.transform = top > 0 ? `translateY(${top}px)` : "";
    };
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        apply();
      });
    };
    apply();
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
    window.addEventListener("orientationchange", schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      clear();
      vv.removeEventListener("resize", schedule);
      vv.removeEventListener("scroll", schedule);
      window.removeEventListener("orientationchange", schedule);
    };
  }, []);

  const applySupport = useCallback((data) => {
    const messages = data.messages || [];
    const fp = `${fingerprintThread(data.thread)}|${fingerprintMessages(messages)}|${data.queuePosition || ""}`;
    if (fp === supportFpRef.current) return false;
    supportFpRef.current = fp;
    setSupport((prev) => ({
      ...prev,
      thread: data.thread ?? null,
      messages,
      waitingBanner: data.waitingBanner || WAITING_BANNER,
      queuePosition: data.queuePosition ?? null,
      waitingCount: data.waitingCount ?? prev.waitingCount,
      whatsapp: data.whatsapp || prev.whatsapp,
    }));
    const joined = data.thread?.status === "active";
    if (joined && !prevAdminJoined.current) setAdminJoinedNotice(true);
    prevAdminJoined.current = joined;
    return true;
  }, []);

  const loadSupport = useCallback(async () => {
    if (busyRef.current) return;
    const data = await api.getSupportThread();
    applySupport(data);
  }, [applySupport]);

  // Opening Chat in Admin mode must behave like choosing the Admin tab:
  // create or reuse the support thread once so the composer is ready.
  useEffect(() => {
    if (mode !== "admin" || support.thread || supportStartRef.current) return undefined;
    supportStartRef.current = true;
    let alive = true;
    (async () => {
      try {
        const data = await api.startSupportChat({});
        if (alive) applySupport(data);
      } catch (err) {
        if (alive) setError(err?.message || "Could not start support chat.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [mode, support.thread, applySupport]);

  useEffect(() => {
    if (!businessAssistantEnabled && mode === "shop") setMode("admin");
  }, [businessAssistantEnabled, mode]);

  useEffect(() => {
    if (mode !== "admin") return undefined;
    return bindRealtimeSync({
      onSync: loadSupport,
      intervalMs: 7000,
      minGapMs: 6500,
      syncOnFocus: true,
    });
  }, [mode, loadSupport]);

  const statusBanner = useMemo(() => {
    if (mode !== "admin") return null;
    const thread = support.thread;
    if (!thread) {
      return { tone: "info", text: "Connecting you to admin support…" };
    }
    if (thread.status === "waiting") {
      const pos = support.queuePosition ? ` Queue position: #${support.queuePosition}.` : "";
      return {
        tone: "wait",
        text: `Request received.${pos} You can keep writing and upload screenshots — admin will reply when available.`,
      };
    }
    if (thread.status === "active") {
      return { tone: "live", text: "Admin is in this chat. Messages update automatically." };
    }
    return null;
  }, [mode, support.thread, support.queuePosition]);

  const sendShop = useCallback(
    async (text) => {
      const question = String(text || "").trim();
      if (!question || busyRef.current) return;
      const history = shopMessages
        .filter((message) => message.role === "user" || message.role === "assistant")
        .slice(-MAX_SHOP_HISTORY)
        .map((message) => ({ role: message.role, content: message.content }));
      // Lock synchronously so a double click or a second Enter press cannot
      // start a duplicate request before React re-renders the disabled button.
      busyRef.current = true;
      setBusy(true);
      setShopPhase({ phase: "thinking" });
      setShopStreamText("");
      setError("");
      setDraft("");
      const optimistic = {
        id: `shop-user-${Date.now()}`,
        role: "user",
        content: question,
        createdAt: new Date().toISOString(),
      };
      setShopMessages((prev) => [...prev, optimistic]);
      let streamed = "";
      try {
        const result = await api.aiBusinessAssistantStream(
          { message: question, history },
          {
            onPhase: (info) => setShopPhase(info),
            onDelta: (chunk) => {
              streamed += chunk;
              setShopStreamText(streamed);
            },
          },
        );
        setShopMessages((prev) => [
          ...prev,
          {
            id: `shop-ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            role: "assistant",
            content: result.answer || "",
            clarifyingQuestion: result.clarifyingQuestion || "",
            facts: Array.isArray(result.facts) ? result.facts : [],
            tables: Array.isArray(result.tables) ? result.tables : [],
            period: result.period || null,
            refusal: Boolean(result.refusal),
            createdAt: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        setShopMessages((prev) => prev.filter((message) => message.id !== optimistic.id));
        setDraft(question);
        setError(shopErrorMessage(err));
      } finally {
        busyRef.current = false;
        setBusy(false);
        setShopPhase(null);
        setShopStreamText("");
      }
    },
    [shopMessages],
  );

  const sendSupport = useCallback(async () => {
    const message = draft.trim();
    if ((!message && !pendingImage) || busyRef.current) return;
    if (editingMessage) return;
    setBusy(true);
    setError("");
    try {
      if (!support.thread || (support.thread.status !== "waiting" && support.thread.status !== "active")) {
        const started = await api.startSupportChat({});
        applySupport(started);
      }
      const payload = { message };
      if (pendingImage) {
        payload.imageDataUrl = pendingImage.dataUrl;
        payload.mimeType = pendingImage.mimeType;
      }
      if (replyingTo?.id) payload.replyToId = replyingTo.id;
      const data = await api.sendSupportMessage(payload);
      applySupport(data);
      setDraft("");
      setPendingImage(null);
      setReplyingTo(null);
    } catch (err) {
      setError(err?.message || "Could not send message.");
    } finally {
      setBusy(false);
    }
  }, [applySupport, draft, editingMessage, pendingImage, replyingTo, support.thread]);

  const cancelEdit = useCallback(() => {
    setEditingMessage(null);
    setDraft("");
  }, []);

  const cancelReply = useCallback(() => {
    setReplyingTo(null);
  }, []);

  const startEditMessage = useCallback((msg) => {
    if (!canEditMessage(msg, "admin", "user")) return;
    setReplyingTo(null);
    setPendingImage(null);
    setEditingMessage({ id: msg.id, originalText: String(msg.text || "") });
    setDraft(String(msg.text || ""));
    setError("");
    window.setTimeout(() => {
      const el = composerRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      try {
        el.setSelectionRange(len, len);
      } catch {
        // ignore
      }
    }, 40);
  }, []);

  const startReplyMessage = useCallback((msg) => {
    if (!canReplyMessage(msg, "admin")) return;
    setEditingMessage(null);
    setReplyingTo({
      id: msg.id,
      senderRole: msg.senderRole,
      text: msg.deleted
        ? deletedPlaceholderText(msg)
        : String(msg.text || "").trim() || (msg.imageId ? "Photo" : "Message"),
      hasImage: Boolean(msg.imageId) && !msg.deleted,
      deleted: Boolean(msg.deleted),
    });
    setError("");
    window.setTimeout(() => composerRef.current?.focus?.(), 40);
  }, []);

  const saveEditMessage = useCallback(async () => {
    const target = editingMessage;
    const nextText = draft.trim();
    if (!target?.id || !nextText || busyRef.current) return;
    if (nextText === String(target.originalText || "").trim()) {
      cancelEdit();
      return;
    }
    setBusy(true);
    setError("");
    setSupport((prev) => {
      const messages = (prev.messages || []).map((m) =>
        m.id === target.id ? markMessageEditedLocally(m, nextText) : m,
      );
      supportFpRef.current = `${fingerprintThread(prev.thread)}|${fingerprintMessages(messages)}|${prev.queuePosition || ""}`;
      return { ...prev, messages };
    });
    setEditingMessage(null);
    setDraft("");
    try {
      const data = await api.editSupportMessage(target.id, nextText);
      setSupport((prev) => {
        const messages = data.messages || [];
        supportFpRef.current = `${fingerprintThread(data.thread)}|${fingerprintMessages(messages)}|${prev.queuePosition || ""}`;
        return {
          ...prev,
          thread: data.thread ?? prev.thread,
          messages,
        };
      });
    } catch (err) {
      setError(err?.message || "Could not save edited message.");
      try {
        const data = await api.getSupportThread();
        supportFpRef.current = "";
        applySupport(data);
      } catch {
        // Keep optimistic edit if reload fails.
      }
    } finally {
      setBusy(false);
    }
  }, [editingMessage, draft, cancelEdit, applySupport]);

  const onPickImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (editingMessage) cancelEdit();
    try {
      setPendingImage(await readImageAsDataUrl(file));
      setError("");
    } catch (err) {
      setError(err?.message || "Could not attach image.");
    }
  };

  const clearShop = useCallback(async () => {
    if (busyRef.current) return;
    setBusy(true);
    setError("");
    try {
      await api.clearShopChat();
      setShopMessages([]);
    } catch (err) {
      setError(err?.message || "Could not clear shop chat.");
    } finally {
      setBusy(false);
    }
  }, []);

  const requestDeleteMessage = useCallback((msg) => {
    if (mode !== "admin" || !msg?.id || msg.deleted) return;
    const hasImage = Boolean(msg.imageId);
    if (editingMessage?.id === msg.id) cancelEdit();
    if (replyingTo?.id === msg.id) cancelReply();
    setPendingDelete({
      id: msg.id,
      imageId: msg.imageId || null,
      hasImage,
      label: hasImage ? "this image" : "this message",
    });
  }, [mode, editingMessage, replyingTo, cancelEdit, cancelReply]);

  const confirmDeleteMessage = useCallback(async () => {
    const target = pendingDelete;
    if (!target?.id || deleting || mode !== "admin") return;
    setDeleting(true);
    setError("");

    setSupport((prev) => {
      const messages = (prev.messages || []).map((m) =>
        m.id === target.id ? markMessageDeletedLocally(m, target.hasImage) : m,
      );
      supportFpRef.current = `${fingerprintThread(prev.thread)}|${fingerprintMessages(messages)}|${prev.queuePosition || ""}`;
      return { ...prev, messages };
    });
    if (target.imageId && imageUrlCache.has(target.imageId)) {
      const url = imageUrlCache.get(target.imageId);
      imageUrlCache.delete(target.imageId);
      if (url?.startsWith?.("blob:")) URL.revokeObjectURL(url);
    }
    setPendingDelete(null);

    try {
      const data = await api.deleteSupportMessage(target.id);
      setSupport((prev) => {
        const messages = data.messages || [];
        supportFpRef.current = `${fingerprintThread(data.thread)}|${fingerprintMessages(messages)}|${prev.queuePosition || ""}`;
        return {
          ...prev,
          thread: data.thread ?? prev.thread,
          messages,
        };
      });
    } catch (err) {
      setError(err?.message || "Could not delete message.");
      try {
        await loadSupport();
      } catch {
        // Keep the optimistic deleted placeholder if reload also fails.
      }
    } finally {
      setDeleting(false);
    }
  }, [pendingDelete, deleting, mode, loadSupport]);

  const switchMode = (next) => {
    if (next === mode) return;
    setMode(next);
    setError("");
    setDraft("");
    setPendingImage(null);
    setEditingMessage(null);
    setReplyingTo(null);
    setAdminJoinedNotice(false);
  };

  const onSubmit = (event) => {
    event.preventDefault();
    if (mode === "shop") sendShop(draft);
    else if (editingMessage) saveEditMessage();
    else sendSupport();
  };

  const activeMessages = mode === "shop" ? shopMessages : support.messages;
  const isEditing = mode === "admin" && Boolean(editingMessage);
  const isReplying = mode === "admin" && Boolean(replyingTo) && !isEditing;
  const whatsappNumber = support.whatsapp || DEFAULT_WHATSAPP;

  return (
    <section className="chat-board-page" aria-label="Chat Board">
      <header className="chat-board-topbar">
        <div className="chat-board-topbar-leading">
          <button
            type="button"
            className="chat-back-btn"
            onClick={() => (typeof onBack === "function" ? onBack() : window.history.back())}
            aria-label={t("common.backToDashboard")}
          >
            <ChevronLeft size={22} aria-hidden />
            <span>{t("common.back")}</span>
          </button>
          <div className="chat-board-topbar-title">
            <strong>{t("nav.chat")}</strong>
            <small>{t("chat.subtitle")}</small>
          </div>
        </div>
        {businessAssistantEnabled ? (
          <div className="chat-mode-switch" role="tablist" aria-label="Chat mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "shop"}
              className={mode === "shop" ? "active" : ""}
              onClick={() => switchMode("shop")}
            >
              <Sparkles size={15} aria-hidden />
              <span>My Shop</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "admin"}
              className={mode === "admin" ? "active" : ""}
              onClick={() => switchMode("admin")}
            >
              <Shield size={15} aria-hidden />
              <span>Admin</span>
            </button>
          </div>
        ) : null}
      </header>

      {error ? (
        <div className="chat-alert error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ) : null}

      {adminJoinedNotice && mode === "admin" && support.thread?.status === "active" ? (
        <div className="chat-alert live" role="status">
          <MessageCircle size={16} aria-hidden />
          <span>Admin joined the conversation.</span>
          <button type="button" onClick={() => setAdminJoinedNotice(false)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ) : null}

      {statusBanner ? (
        <div className={`chat-alert ${statusBanner.tone}`} role="status">
          <MessageCircle size={16} aria-hidden />
          <span>{statusBanner.text}</span>
        </div>
      ) : null}

      <div className={`chat-shell mode-${mode}`}>
        <div className="chat-main">
          <ChatRetentionNotice scope={mode} />
          <MessageList
            mode={mode}
            messages={activeMessages}
            clientApi={api}
            whatsapp={whatsappNumber}
            generating={mode === "shop" && Boolean(shopPhase)}
            generatingPhase={shopPhase}
            generatingText={mode === "shop" ? shopStreamText : ""}
            onRequestDelete={mode === "admin" ? requestDeleteMessage : undefined}
            onRequestEdit={mode === "admin" ? startEditMessage : undefined}
            onRequestReply={mode === "admin" ? startReplyMessage : undefined}
            emptyText={
              mode === "shop" ? (
                <div className="chat-shop-empty">
                  <Sparkles size={26} aria-hidden />
                  <strong>Ask about your shop</strong>
                  <span>
                    Sales, revenue, products, returns, warranties or your subscription — in Bengali, English or
                    Banglish. Every number comes from your WarQ records.
                  </span>
                  <div className="chat-shop-starters">
                    {SHOP_STARTERS.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => sendShop(starter)}
                        disabled={busy}
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                "Describe your issue and upload screenshots if needed."
              )
            }
          />
        </div>

        <div className="chat-footer">
          {pendingImage && !isEditing ? (
            <div className="chat-pending-image">
              <img src={pendingImage.dataUrl} alt="Pending upload preview" />
              <button type="button" onClick={() => setPendingImage(null)} aria-label="Remove image">
                <X size={14} />
              </button>
            </div>
          ) : null}

          {isEditing ? (
            <div className="chat-edit-banner" role="status">
              <Pencil size={14} aria-hidden />
              <span>Editing message</span>
              <button type="button" onClick={cancelEdit} disabled={busy} aria-label="Cancel edit">
                Cancel
              </button>
            </div>
          ) : null}

          {isReplying ? (
            <div className="chat-reply-banner" role="status">
              <Reply size={14} aria-hidden />
              <div className="chat-reply-banner-copy">
                <strong>Replying to {replyAuthorLabel(replyingTo, "user")}</strong>
                <span>{replyingTo.text}</span>
              </div>
              <button type="button" onClick={cancelReply} disabled={busy} aria-label="Cancel reply">
                <X size={14} />
              </button>
            </div>
          ) : null}

          {mode === "shop" && !busy && !isEditing && !isReplying && shopMessages.length > 0 ? (
            <div className="chat-quick-prompts" role="region" aria-label="Quick business prompts">
              {SHOP_STARTERS.slice(0, 4).map((starter) => (
                <button
                  key={starter}
                  type="button"
                  className="chat-quick-prompt-chip"
                  onClick={() => sendShop(starter)}
                  disabled={busy}
                >
                  {starter}
                </button>
              ))}
            </div>
          ) : null}

          <form
            className={`chat-composer ${mode === "admin" ? "admin-mode" : "shop-mode"}${isEditing ? " is-editing" : ""}`}
            onSubmit={onSubmit}
          >
            {mode === "admin" && !isEditing ? (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  hidden
                  onChange={onPickImage}
                />
                <button
                  type="button"
                  className="chat-icon-btn"
                  onClick={() => fileRef.current?.click()}
                  disabled={busy}
                  aria-label="Upload image"
                  title="Upload screenshot or image"
                >
                  <ImagePlus size={18} />
                </button>
              </>
            ) : null}

            <textarea
              ref={composerRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                isEditing
                  ? "Edit your message…"
                  : isReplying
                    ? "Write a reply…"
                    : mode === "shop"
                      ? "Ask about your shop…"
                      : "Describe your problem…"
              }
              rows={1}
              aria-label={isEditing ? "Edit message" : "Write a message"}
              onKeyDown={(e) => {
                if (e.key === "Escape" && isEditing) {
                  e.preventDefault();
                  cancelEdit();
                  return;
                }
                if (e.key === "Escape" && isReplying) {
                  e.preventDefault();
                  cancelReply();
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  if (e.nativeEvent?.isComposing || e.isComposing) return;
                  e.preventDefault();
                  onSubmit(e);
                }
              }}
            />

            {mode === "shop" ? (
              <button
                type="button"
                className="chat-icon-btn"
                onClick={clearShop}
                disabled={busy || !shopMessages.length}
                aria-label="Clear shop chat"
                title="Clear conversation"
              >
                <Trash2 size={16} />
              </button>
            ) : null}

            <button
              type="submit"
              className="chat-send-btn"
              disabled={busy || (!draft.trim() && !pendingImage) || (isEditing && !draft.trim())}
              aria-busy={busy || undefined}
              aria-label={isEditing ? "Save edited message" : "Send message"}
              title={busy ? "Please wait for the current answer" : undefined}
            >
              {busy && mode === "admin" ? (
                <LoaderCircle size={18} className="spin" />
              ) : isEditing ? (
                <Pencil size={18} />
              ) : (
                <Send size={18} />
              )}
              <span>{isEditing ? "Save" : "Send"}</span>
            </button>
          </form>

          <p className="chat-footnote">
            WhatsApp: <WhatsAppLink phone={whatsappNumber} />
            {mode === "shop"
              ? " · Answers from your shop data"
              : " · Images enabled"}
            {` · Each item auto-deletes after ${CHAT_RETENTION_DAYS} days`}
          </p>
        </div>
      </div>

      <DeleteConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete message?"
        detail={`This will permanently remove ${pendingDelete?.label || "this message"} from the conversation. This cannot be undone.`}
        busy={deleting}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={confirmDeleteMessage}
      />
    </section>
  );
}

const QueueCard = memo(function QueueCard({ item, onOpen, activeId }) {
  const user = item.user || {};
  return (
    <button
      type="button"
      className={`support-queue-card ${activeId === item.id ? "active" : ""}`}
      onClick={() => onOpen(item.id)}
    >
      <div className="support-queue-card-top">
        <strong>{user.name || item.userName || "Merchant"}</strong>
        <span className={`pill ${item.status === "waiting" ? "warning" : "success"}`}>
          {item.status}
        </span>
      </div>
      <span className="support-queue-meta">
        {user.shopName || item.userShopName || "No shop"} · {user.email || item.userEmail || "No email"}
      </span>
      <small>
        {item.lastMessagePreview || "Support request"} · {formatStamp(item.lastMessageAt || item.createdAt)}
      </small>
      {item.unreadByAdmin > 0 ? <span className="support-unread">{item.unreadByAdmin} new</span> : null}
    </button>
  );
});

export function AdminSupportPanel({ busy: parentBusy }) {
  const [queue, setQueue] = useState({
    waiting: [],
    active: [],
    recent: [],
    waitingCount: 0,
    activeCount: 0,
  });
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState("");
  const [pendingImage, setPendingImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [queueQuery, setQueueQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [editingMessage, setEditingMessage] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const fileRef = useRef(null);
  const composerRef = useRef(null);
  const waitingRef = useRef(0);
  const selectedIdRef = useRef("");
  const queueFpRef = useRef("");
  const selectedFpRef = useRef("");
  const busyRef = useRef(false);

  useEffect(() => {
    selectedIdRef.current = selected?.thread?.id || "";
  }, [selected?.thread?.id]);

  useEffect(() => {
    busyRef.current = busy || parentBusy;
  }, [busy, parentBusy]);

  // On phones an open conversation becomes a fixed full-screen chat; keep it
  // pinned to the visual viewport while the keyboard is open (iOS Safari and
  // older Android do not resize the layout viewport for the keyboard).
  useEffect(() => {
    const panel = document.querySelector(".admin-support-chat");
    if (!panel) return undefined;
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const clear = () => {
      panel.style.top = "";
      panel.style.height = "";
      panel.style.maxHeight = "";
    };
    let frame = 0;
    const apply = () => {
      frame = 0;
      const mobile = window.matchMedia("(max-width: 720px)").matches;
      const conversationOpen = Boolean(panel.querySelector(".admin-support-profile"));
      if (!mobile || !conversationOpen) {
        clear();
        return;
      }
      const px = `${Math.round(vv.height)}px`;
      panel.style.top = `${Math.round(vv.offsetTop)}px`;
      panel.style.height = px;
      panel.style.maxHeight = px;
    };
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(apply);
    };
    apply();
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
    window.addEventListener("orientationchange", schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      clear();
      vv.removeEventListener("resize", schedule);
      vv.removeEventListener("scroll", schedule);
      window.removeEventListener("orientationchange", schedule);
    };
  }, [selected?.thread?.id]);

  const refreshQueue = useCallback(async () => {
    const data = await adminApi.adminSupportQueue();
    const fp = `${data.waitingCount}:${data.activeCount}:${(data.waiting || [])
      .map((t) => `${t.id}:${t.lastMessageAt}:${t.unreadByAdmin}`)
      .join(",")}:${(data.active || []).map((t) => `${t.id}:${t.lastMessageAt}`).join(",")}`;
    if (fp !== queueFpRef.current) {
      queueFpRef.current = fp;
      setQueue(data);
    }
    if (data.waitingCount > waitingRef.current) {
      setNotice(`New support request waiting (${data.waitingCount} in queue).`);
    }
    waitingRef.current = data.waitingCount;
    return data;
  }, []);

  useEffect(() => {
    refreshQueue().catch((err) => setError(err?.message || "Could not load support queue."));
    return bindRealtimeSync({
      onSync: async () => {
        if (busyRef.current) return;
        await refreshQueue();
        const threadId = selectedIdRef.current;
        if (!threadId) return;
        const data = await adminApi.adminGetSupportMessages(threadId);
        const fp = `${fingerprintThread(data.thread)}|${fingerprintMessages(data.messages || [])}`;
        if (fp === selectedFpRef.current) return;
        selectedFpRef.current = fp;
        setSelected(data);
      },
      intervalMs: 8000,
      minGapMs: 7500,
      syncOnFocus: true,
    });
  }, [refreshQueue]);

  const openThread = async (threadId) => {
    setBusy(true);
    setError("");
    setEditingMessage(null);
    setReplyingTo(null);
    setDraft("");
    setPendingImage(null);
    try {
      const data = await adminApi.adminOpenSupport(threadId ? { threadId } : {});
      selectedFpRef.current = `${fingerprintThread(data.thread)}|${fingerprintMessages(data.messages || [])}`;
      setSelected(data);
      await refreshQueue();
      setNotice(data.thread?.status === "active" ? "Conversation opened." : "");
    } catch (err) {
      setError(err?.message || "Could not open support chat.");
    } finally {
      setBusy(false);
    }
  };

  const cancelReply = useCallback(() => {
    setReplyingTo(null);
  }, []);

  const startReplyMessage = useCallback((msg) => {
    if (!canReplyMessage(msg, "admin")) return;
    setEditingMessage(null);
    setReplyingTo({
      id: msg.id,
      senderRole: msg.senderRole,
      text: msg.deleted
        ? deletedPlaceholderText(msg)
        : String(msg.text || "").trim() || (msg.imageId ? "Photo" : "Message"),
      hasImage: Boolean(msg.imageId) && !msg.deleted,
      deleted: Boolean(msg.deleted),
    });
    setError("");
    window.setTimeout(() => composerRef.current?.focus?.(), 40);
  }, []);

  const send = async (event) => {
    event?.preventDefault?.();
    if (!selected?.thread?.id || busyRef.current) return;
    if (editingMessage) {
      await saveEditMessage();
      return;
    }
    const message = draft.trim();
    if (!message && !pendingImage) return;
    setBusy(true);
    setError("");
    try {
      const payload = { threadId: selected.thread.id, message };
      if (pendingImage) {
        payload.imageDataUrl = pendingImage.dataUrl;
        payload.mimeType = pendingImage.mimeType;
      }
      if (replyingTo?.id) payload.replyToId = replyingTo.id;
      const data = await adminApi.adminSendSupportMessage(payload);
      selectedFpRef.current = `${fingerprintThread(data.thread)}|${fingerprintMessages(data.messages || [])}`;
      setSelected((prev) => ({ ...prev, thread: data.thread, messages: data.messages }));
      setDraft("");
      setPendingImage(null);
      setReplyingTo(null);
      await refreshQueue();
    } catch (err) {
      setError(err?.message || "Could not send message.");
    } finally {
      setBusy(false);
    }
  };

  const cancelEdit = useCallback(() => {
    setEditingMessage(null);
    setDraft("");
  }, []);

  const startEditMessage = useCallback((msg) => {
    if (!canEditMessage(msg, "admin", "admin")) return;
    setReplyingTo(null);
    setPendingImage(null);
    setEditingMessage({ id: msg.id, originalText: String(msg.text || "") });
    setDraft(String(msg.text || ""));
    setError("");
    window.setTimeout(() => {
      const el = composerRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      try {
        el.setSelectionRange(len, len);
      } catch {
        // ignore
      }
    }, 40);
  }, []);

  const saveEditMessage = useCallback(async () => {
    const target = editingMessage;
    const nextText = draft.trim();
    if (!target?.id || !nextText || busyRef.current) return;
    if (nextText === String(target.originalText || "").trim()) {
      cancelEdit();
      return;
    }
    setBusy(true);
    setError("");
    setSelected((prev) => {
      if (!prev) return prev;
      const messages = (prev.messages || []).map((m) =>
        m.id === target.id ? markMessageEditedLocally(m, nextText) : m,
      );
      selectedFpRef.current = `${fingerprintThread(prev.thread)}|${fingerprintMessages(messages)}`;
      return { ...prev, messages };
    });
    setEditingMessage(null);
    setDraft("");
    try {
      const data = await adminApi.adminEditSupportMessage(target.id, nextText);
      selectedFpRef.current = `${fingerprintThread(data.thread)}|${fingerprintMessages(data.messages || [])}`;
      setSelected((prev) => ({
        ...prev,
        thread: data.thread,
        user: data.user || prev?.user,
        messages: data.messages || [],
      }));
      await refreshQueue().catch(() => {});
    } catch (err) {
      setError(err?.message || "Could not save edited message.");
      try {
        const threadId = selectedIdRef.current;
        if (threadId) {
          const data = await adminApi.adminGetSupportMessages(threadId);
          selectedFpRef.current = `${fingerprintThread(data.thread)}|${fingerprintMessages(data.messages || [])}`;
          setSelected(data);
        }
      } catch {
        // Keep optimistic edit if reload fails.
      }
    } finally {
      setBusy(false);
    }
  }, [editingMessage, draft, cancelEdit, refreshQueue]);

  const resolve = async (openNext) => {
    if (!selected?.thread?.id) return;
    setBusy(true);
    setError("");
    try {
      const data = await adminApi.adminResolveSupport({
        threadId: selected.thread.id,
        openNext: Boolean(openNext),
      });
      setQueue((prev) => ({
        ...prev,
        waiting: data.waiting || [],
        active: data.active || [],
        waitingCount: data.waitingCount || 0,
        activeCount: data.activeCount || 0,
      }));
      if (data.next) {
        selectedFpRef.current = `${fingerprintThread(data.next.thread)}|${fingerprintMessages(data.next.messages || [])}`;
        setSelected(data.next);
        setNotice("Moved to the next waiting user.");
      } else {
        selectedFpRef.current = "";
        setSelected(null);
        setNotice("Conversation resolved and closed.");
      }
      setDraft("");
      setPendingImage(null);
      setEditingMessage(null);
      setReplyingTo(null);
    } catch (err) {
      setError(err?.message || "Could not resolve conversation.");
    } finally {
      setBusy(false);
    }
  };

  const onPickImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (editingMessage) cancelEdit();
    try {
      setPendingImage(await readImageAsDataUrl(file));
    } catch (err) {
      setError(err?.message || "Could not attach image.");
    }
  };

  const requestDeleteMessage = useCallback((msg) => {
    if (!msg?.id || msg.deleted) return;
    const hasImage = Boolean(msg.imageId);
    if (editingMessage?.id === msg.id) cancelEdit();
    if (replyingTo?.id === msg.id) cancelReply();
    setPendingDelete({
      id: msg.id,
      imageId: msg.imageId || null,
      hasImage,
      label: hasImage ? "this image" : "this message",
    });
  }, [editingMessage, replyingTo, cancelEdit, cancelReply]);

  const confirmDeleteMessage = useCallback(async () => {
    const target = pendingDelete;
    if (!target?.id || deleting) return;
    setDeleting(true);
    setError("");

    setSelected((prev) => {
      if (!prev) return prev;
      const messages = (prev.messages || []).map((m) =>
        m.id === target.id ? markMessageDeletedLocally(m, target.hasImage) : m,
      );
      selectedFpRef.current = `${fingerprintThread(prev.thread)}|${fingerprintMessages(messages)}`;
      return { ...prev, messages };
    });
    if (target.imageId && imageUrlCache.has(target.imageId)) {
      const url = imageUrlCache.get(target.imageId);
      imageUrlCache.delete(target.imageId);
      if (url?.startsWith?.("blob:")) URL.revokeObjectURL(url);
    }
    setPendingDelete(null);

    try {
      const data = await adminApi.adminDeleteSupportMessage(target.id);
      selectedFpRef.current = `${fingerprintThread(data.thread)}|${fingerprintMessages(data.messages || [])}`;
      setSelected((prev) => ({
        ...prev,
        thread: data.thread,
        user: data.user || prev?.user,
        messages: data.messages || [],
      }));
      await refreshQueue().catch(() => {});
    } catch (err) {
      setError(err?.message || "Could not delete message.");
      try {
        const threadId = selectedIdRef.current;
        if (threadId) {
          const data = await adminApi.adminGetSupportMessages(threadId);
          selectedFpRef.current = `${fingerprintThread(data.thread)}|${fingerprintMessages(data.messages || [])}`;
          setSelected(data);
        }
      } catch {
        // Keep optimistic deleted placeholder if reload fails.
      }
    } finally {
      setDeleting(false);
    }
  }, [pendingDelete, deleting, refreshQueue]);

  const user = selected?.user;
  const isEditing = Boolean(editingMessage);
  const isReplying = Boolean(replyingTo) && !isEditing;

  const matchesQueueItem = (item) => {
    const account = item.user || {};
    return matchesQuery(
      buildHaystack([
        account.name,
        account.shopName,
        account.email,
        account.mobile,
        item.userName,
        item.userShopName,
        item.userEmail,
        item.lastMessagePreview,
      ]),
      queueQuery,
    );
  };
  const queueFiltering = Boolean(queueQuery.trim());
  const waitingList = useMemo(
    () => (queueFiltering ? (queue.waiting || []).filter(matchesQueueItem) : (queue.waiting || [])),
    [queue.waiting, queueQuery],
  );
  const activeList = useMemo(
    () => (queueFiltering ? (queue.active || []).filter(matchesQueueItem) : (queue.active || [])),
    [queue.active, queueQuery],
  );
  const visibleQueueCount = waitingList.length + activeList.length;

  return (
    <div className="admin-support-layout">
      <aside className="admin-support-queue panel">
        <div className="panel-heading">
          <div>
            <p>LIVE SUPPORT</p>
            <h2>Support queue</h2>
          </div>
          <button type="button" className="secondary-button" onClick={() => refreshQueue()} disabled={busy}>
            Refresh
          </button>
        </div>
        {(queue.waitingCount > 0 || queue.activeCount > 0) && (
          <div className="support-queue-summary">
            <span className="pill warning">{queue.waitingCount} waiting</span>
            <span className="pill success">{queue.activeCount} active</span>
          </div>
        )}
        <SearchBar
          className="support-queue-search"
          fieldClass=""
          value={queueQuery}
          onChange={setQueueQuery}
          placeholder="Search queue by name, shop, email or phone…"
          label="Search support queue"
          resultsText={queueFiltering ? `${visibleQueueCount} match${visibleQueueCount === 1 ? "" : "es"}` : ""}
        />
        {notice ? <div className="chat-alert live">{notice}</div> : null}
        {error ? <div className="chat-alert error">{error}</div> : null}

        <div className="support-queue-body">
          <h3 className="support-section-title">Waiting</h3>
          {waitingList.length ? (
            waitingList.map((item) => (
              <QueueCard key={item.id} item={item} onOpen={openThread} activeId={selected?.thread?.id} />
            ))
          ) : (
            <p className="support-empty">
              {queueFiltering ? "No waiting users match your search." : "No users waiting."}
            </p>
          )}

          <h3 className="support-section-title">Active</h3>
          {activeList.length ? (
            activeList.map((item) => (
              <QueueCard key={item.id} item={item} onOpen={openThread} activeId={selected?.thread?.id} />
            ))
          ) : (
            <p className="support-empty">
              {queueFiltering ? "No active conversations match your search." : "No active conversations."}
            </p>
          )}
        </div>

        <div className="support-queue-actions">
          <button
            type="button"
            className="primary-button"
            disabled={busy || !queue.waiting?.length}
            onClick={() => openThread()}
          >
            Open next waiting user
          </button>
        </div>
      </aside>

      <section className="admin-support-chat panel">
        <ChatRetentionNotice compact />
        {!selected ? (
          <div className="chat-empty">
            <UserRound size={28} />
            Select a waiting user to view their profile and start chatting.
          </div>
        ) : (
          <>
            <div className="admin-support-profile">
              <div>
                <strong>{user?.name || "Merchant"}</strong>
                <span>{user?.shopName || "No shop name"}</span>
                <small>
                  {user?.email || "No email"}
                  {user?.mobile ? (
                    <>
                      {" · "}
                      <WhatsAppLink phone={user.mobile}>{formatBdPhoneNumber(user.mobile) || user.mobile}</WhatsAppLink>
                    </>
                  ) : (
                    ""
                  )}
                </small>
                <small>
                  {[user?.upazila, user?.district].filter(Boolean).join(", ") || "Location not set"}
                  {user?.subscriptionStatus ? ` · ${user.subscriptionStatus}` : ""}
                </small>
              </div>
              <div className="admin-support-actions">
                <button
                  type="button"
                  className="secondary-button admin-chat-close"
                  disabled={busy}
                  onClick={() => setSelected(null)}
                  aria-label="Back to support queue"
                >
                  Back
                </button>
                <button type="button" className="secondary-button" disabled={busy} onClick={() => resolve(false)}>
                  Resolve &amp; Close
                </button>
                <button type="button" className="primary-button" disabled={busy} onClick={() => resolve(true)}>
                  Next User
                </button>
              </div>
            </div>

            <MessageList
              mode="admin"
              viewer="admin"
              messages={selected.messages || []}
              clientApi={adminApi}
              onRequestDelete={requestDeleteMessage}
              onRequestEdit={startEditMessage}
              onRequestReply={startReplyMessage}
              emptyText="No messages yet."
            />

            {pendingImage && !isEditing ? (
              <div className="chat-pending-image">
                <img src={pendingImage.dataUrl} alt="Pending upload preview" />
                <button type="button" onClick={() => setPendingImage(null)} aria-label="Remove image">
                  <X size={14} />
                </button>
              </div>
            ) : null}

            {isEditing ? (
              <div className="chat-edit-banner" role="status">
                <Pencil size={14} aria-hidden />
                <span>Editing message</span>
                <button type="button" onClick={cancelEdit} disabled={busy} aria-label="Cancel edit">
                  Cancel
                </button>
              </div>
            ) : null}

            {isReplying ? (
              <div className="chat-reply-banner" role="status">
                <Reply size={14} aria-hidden />
                <div className="chat-reply-banner-copy">
                  <strong>Replying to {replyAuthorLabel(replyingTo, "admin")}</strong>
                  <span>{replyingTo.text}</span>
                </div>
                <button type="button" onClick={cancelReply} disabled={busy} aria-label="Cancel reply">
                  <X size={14} />
                </button>
              </div>
            ) : null}

            <form className={`chat-composer admin-mode${isEditing ? " is-editing" : ""}`} onSubmit={send}>
              {!isEditing ? (
                <>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    hidden
                    onChange={onPickImage}
                  />
                  <button
                    type="button"
                    className="chat-icon-btn"
                    onClick={() => fileRef.current?.click()}
                    disabled={busy}
                    aria-label="Upload image"
                  >
                    <ImagePlus size={18} />
                  </button>
                </>
              ) : null}
              <textarea
                ref={composerRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  isEditing ? "Edit your message…" : isReplying ? "Write a reply…" : "Reply to the merchant…"
                }
                rows={1}
                aria-label={isEditing ? "Edit message" : "Reply to the merchant"}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && isEditing) {
                    e.preventDefault();
                    cancelEdit();
                    return;
                  }
                  if (e.key === "Escape" && isReplying) {
                    e.preventDefault();
                    cancelReply();
                    return;
                  }
                  if (e.key === "Enter" && !e.shiftKey) {
                    if (e.nativeEvent?.isComposing || e.isComposing) return;
                    e.preventDefault();
                    send(e);
                  }
                }}
              />
              <button
                type="submit"
                className="chat-send-btn"
                disabled={busy || (!draft.trim() && !pendingImage) || (isEditing && !draft.trim())}
                aria-label={isEditing ? "Save edited message" : "Send message"}
              >
                {busy ? (
                  <LoaderCircle size={18} className="spin" />
                ) : isEditing ? (
                  <Pencil size={18} />
                ) : (
                  <Send size={18} />
                )}
                <span>{isEditing ? "Save" : "Send"}</span>
              </button>
            </form>
          </>
        )}
      </section>

      <DeleteConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete message?"
        detail={`This will permanently remove ${pendingDelete?.label || "this message"} for both you and the merchant. This cannot be undone.`}
        busy={deleting}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={confirmDeleteMessage}
      />
    </div>
  );
}
