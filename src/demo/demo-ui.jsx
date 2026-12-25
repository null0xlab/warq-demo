import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ADMIN_ID,
  ADMIN_PASSWORD,
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  ensureSeeded,
  reseedEverything,
} from "./seed.js";
import {
  auth,
  adminAuth,
  onAuthStateChanged,
  onDemoAuthEvent,
  signInAdminWithPassword,
  signInDemoUid,
  signOutAdmin,
  signOutUser,
} from "./auth.js";
import { getProgress, livePercent, subscribeProgress } from "./progress.js";
import { installImageFallbacks } from "./image-fallbacks.js";

const STARTED_KEY = "warq.demo.judge.started.v1";
const STEPS_KEY = "warq.demo.judge.steps.v1";
const EVENTS_KEY = "warq.demo.judge.events.v1";

const ROLE_LABELS = {
  admin: "Administrator",
  shopkeeper: "Shopkeeper",
  customer: "Customer",
};

const JUDGE_STEPS = [
  {
    id: "role",
    title: "Start as a shopkeeper",
    detail: "Pick a shopkeeper from the role switcher and land on the dashboard.",
    match: route => route.view === "dashboard" && route.role === "shopkeeper",
  },
  {
    id: "create",
    title: "Create a QR warranty",
    detail: "Requests tab: add a product, customer and warranty, then generate the QR folder.",
    match: route => route.view === "requests" || route.view === "qrs",
  },
  {
    id: "public",
    title: "Open the public warranty page",
    detail: "Scan or open a code: the customer page needs no account and shows the live countdown.",
    match: route => route.scan || route.publicScan,
  },
  {
    id: "claim",
    title: "Submit a warranty claim",
    detail: "Customer portal: scan a code or type it, then submit a claim.",
    match: route => route.view === "claims" || route.claimSubmitted,
  },
  {
    id: "review",
    title: "Review the claim as the shop",
    detail: "Sales / Claims panel or the admin Claims tab: approve, reject or resolve.",
    match: route => route.view === "sales" || route.view === "claims",
  },
  {
    id: "chat",
    title: "Try the Chat Board",
    detail: "Ask the WarQ assistant a warranty question, then open Chat with Admin.",
    match: route => route.view === "chat",
  },
  {
    id: "billing",
    title: "Run the sandbox payment",
    detail: "Subscription tab: choose a plan, pay with a test card. No real money moves.",
    match: route => route.view === "subscription" || route.sandbox,
  },
  {
    id: "admin",
    title: "Check the admin console",
    detail: "Admin: users, orders, pricing, claims, support queue and platform analytics.",
    match: route => route.admin,
  },
];

const TRANSPARENCY_ROWS = [
  ["Sign in / register / logout", "Firebase Auth + email links", "Real forms and validation over PBKDF2-SHA256 account records kept in this browser. Verification and reset codes are generated locally and shown on screen."],
  ["Shop, QR, sales and warranty data", "Express server + PostgreSQL", "The same PostgreSQL schema runs inside the browser on PGlite (Postgres 18 compiled to WebAssembly) and persists to IndexedDB."],
  ["Warranty QR scanning", "Server-issued code looked up in PostgreSQL", "Works two ways: the code is looked up in the local database, and every printed QR also carries a compressed warranty payload plus checksum so the page renders even with no database at all."],
  ["Chat Board assistant", "OpenRouter via the server", "Calls an optional AI proxy when one is configured; otherwise a deterministic local assistant answers from your own data. The reply is labelled with its source."],
  ["Support chat / admin queue", "Server + PostgreSQL polling", "Same conversation model in the local database, refreshed across tabs with a BroadcastChannel instead of long polling."],
  ["Subscriptions, invoices and limits", "bKash / Nagad merchants", "Real plans, limits and invoice history with a sandbox checkout and test cards. Every payment is labelled 'Sandbox – no real payment'."],
  ["Notifications", "Server fan-out", "Same notification records and read state, created locally."],
  ["Report exports (Excel, DOCX, PDF, CSV)", "Server-side Python generators", "Generated in the browser with JSZip and pdf-lib using the same report layout."],
  ["Admin analytics", "Server aggregation", "Computed in the browser from the same seeded dataset."],
];

const SUGGESTED_FIRST = "shopkeeper-1";

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    void 0;
  }
}

export function readDemoRoute() {
  const hash = window.location.hash || "";
  const path = window.location.pathname || "";
  const route = {
    hash,
    view: "",
    admin: false,
    sandbox: "",
    publicScan: /\/scan\//i.test(path) || /#\/scan\//i.test(hash),
    scan: /\/scan\//i.test(path) || /#\/scan\//i.test(hash),
    role: "",
  };
  if (hash === "#/admin" || hash.startsWith("#/admin/")) {
    route.admin = true;
  }
  const sandbox = hash.match(/^#\/sandbox\/([^/?#]+)/);
  if (sandbox) route.sandbox = decodeURIComponent(sandbox[1]);
  const app = hash.match(/^#\/app\/([a-z]+)/);
  if (app) route.view = app[1];
  return route;
}

function useDemoRoute() {
  const [route, setRoute] = useState(() => readDemoRoute());
  useEffect(() => {
    const update = () => setRoute(readDemoRoute());
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    window.addEventListener("warq:demo-route", update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
      window.removeEventListener("warq:demo-route", update);
    };
  }, []);
  return route;
}

function useSession() {
  const [state, setState] = useState(() => ({
    user: auth.currentUser,
    admin: adminAuth.currentUser,
  }));
  useEffect(() => {
    const offUser = onAuthStateChanged(auth, user => setState(prev => ({ ...prev, user })));
    const offAdmin = onAuthStateChanged(adminAuth, admin => setState(prev => ({ ...prev, admin })));
    return () => {
      offUser();
      offAdmin();
    };
  }, []);
  return state;
}

function roleOf(session) {
  if (session.admin) return "admin";
  if (!session.user) return "";
  return session.user.uid.startsWith("demo-cust") ? "customer" : "shopkeeper";
}

function currentAccount(session) {
  if (session.admin) return DEMO_ACCOUNTS.find(account => account.role === "admin") || null;
  if (!session.user) return null;
  return DEMO_ACCOUNTS.find(account => account.uid === session.user.uid) || null;
}

function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = String(Math.floor(total / 60)).padStart(2, "0");
  const seconds = String(total % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function remainingLabel(percent, elapsedMs) {
  const fraction = Math.max(0, Math.min(1, percent / 100));
  if (fraction < 0.08) return "Estimating the time remaining…";
  const remainingMs = (elapsedMs * (1 - fraction)) / fraction;
  if (!Number.isFinite(remainingMs) || remainingMs < 1500) return "Almost ready…";
  const seconds = Math.max(2, Math.round(remainingMs / 1000));
  if (seconds < 60) return `About ${seconds} seconds remaining`;
  const minutes = Math.round(seconds / 60);
  return `About ${minutes} minute${minutes === 1 ? "" : "s"} remaining`;
}

function initialsOf(label) {
  const clean = String(label || "").replace(/^(Shopkeeper|Customer|Administrator)\s*·\s*/i, "");
  const parts = clean.split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts[1] ? parts[1][0] : "")).toUpperCase();
}

function usePreparation() {
  const [prep, setPrep] = useState(() => getProgress());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => subscribeProgress(setPrep), []);
  useEffect(() => {
    if (!prep.active) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [prep.active]);
  return { prep, now };
}

function PrepPanel({ prep, now }) {
  const percent = Math.max(0, Math.min(100, Math.round(livePercent(prep, now))));
  const done = prep.done;
  const elapsedMs = Math.max(0, (prep.finishedAt || now) - prep.startedAt);
  const stageLabel = done ? "Demo ready!" : prep.label || "Preparing the demo";
  return (
    <div className={done ? "wq-prep is-done" : "wq-prep"}>
      <div className="wq-prep-head">
        <span className="wq-prep-stage">{stageLabel}</span>
        <span className="wq-prep-percent">{percent}%</span>
      </div>
      <div
        className="wq-prep-track"
        role="progressbar"
        aria-label="Demo preparation progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent} percent, ${stageLabel}`}
      >
        <div className="wq-prep-fill" style={{ width: `${percent}%` }} />
        {done ? null : <span className="wq-prep-shimmer" aria-hidden="true" />}
      </div>
      <div className="wq-prep-meta">
        <span>Elapsed {formatClock(elapsedMs)}</span>
        <span>{done ? "Sample data ready" : remainingLabel(percent, elapsedMs)}</span>
      </div>
      <p className="wq-prep-detail">{prep.detail}</p>
    </div>
  );
}

export function DemoUi() {
  const route = useDemoRoute();
  const session = useSession();
  const role = roleOf(session);
  const account = currentAccount(session);
  const [panelOpen, setPanelOpen] = useState(false);
  const [showIntro, setShowIntro] = useState(() => !readJson(STARTED_KEY, false));
  const [showTransparency, setShowTransparency] = useState(false);
  const { prep, now } = usePreparation();
  const [prepPanelSeen, setPrepPanelSeen] = useState(false);
  const [showReady, setShowReady] = useState(false);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState(null);
  const [events, setEvents] = useState(() => readJson(EVENTS_KEY, []));
  const [done, setDone] = useState(() => readJson(STEPS_KEY, {}));
  const [live, setLive] = useState(null);
  const [copied, setCopied] = useState("");
  const ready = prep.done;

  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env?.BASE_URL || "/";
    fetch(`${base}live.json?v=${Date.now()}`, { cache: "no-store" })
      .then(response => (response.ok ? response.json() : null))
      .then(data => {
        if (cancelled || !data || typeof data !== "object") return;
        const link = String(data.url || "").trim();
        if (!link) return;
        setLive({
          url: link,
          email: String(data.email || "").trim(),
          password: String(data.password ?? ""),
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const copyValue = useCallback(async (key, value) => {
    const text = String(value ?? "");
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const field = document.createElement("textarea");
        field.value = text;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.top = "-1000px";
        document.body.appendChild(field);
        field.select();
        document.execCommand("copy");
        field.remove();
      }
      setCopied(key);
      window.setTimeout(() => setCopied(current => (current === key ? "" : current)), 1800);
    } catch {
      void 0;
    }
  }, []);

  useEffect(() => {
    if (!prep.active) return undefined;
    const age = Date.now() - prep.startedAt;
    if (age >= 600) {
      setPrepPanelSeen(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setPrepPanelSeen(true), 600 - age);
    return () => window.clearTimeout(timer);
  }, [prep.active, prep.startedAt]);

  useEffect(() => {
    if (prep.active) {
      setShowReady(false);
      return undefined;
    }
    const took = prep.finishedAt - prep.startedAt;
    if (!prep.done || !prepPanelSeen || took < 1600) return undefined;
    setShowReady(true);
    const timer = window.setTimeout(() => setShowReady(false), 1500);
    return () => window.clearTimeout(timer);
  }, [prep.active, prep.done, prep.finishedAt, prep.startedAt, prepPanelSeen]);

  const completed = useMemo(() => {
    const next = { ...done };
    JUDGE_STEPS.forEach(step => {
      if (!next[step.id] && step.match({ ...route, role })) next[step.id] = true;
    });
    if (role) next.role = true;
    return next;
  }, [done, route, role]);

  useEffect(() => {
    if (JSON.stringify(completed) !== JSON.stringify(done)) {
      setDone(completed);
      writeJson(STEPS_KEY, completed);
    }
  }, [completed, done]);

  useEffect(() => {
    const off = onDemoAuthEvent(event => {
      if (event?.type === "otp") {
        const entry = {
          at: Date.now(),
          title: `Demo ${event.purpose === "password-reset" ? "reset" : "verification"} code for ${event.email}`,
          message: `Code ${event.code}`,
        };
        setEvents(prev => {
          const next = [entry, ...prev].slice(0, 8);
          writeJson(EVENTS_KEY, next);
          return next;
        });
        setNotice({ tone: "info", ...entry });
      }
      if (event?.type === "notice") {
        const entry = { at: Date.now(), title: event.title, message: event.message };
        setEvents(prev => {
          const next = [entry, ...prev].slice(0, 8);
          writeJson(EVENTS_KEY, next);
          return next;
        });
        setNotice({ tone: event.tone || "info", ...entry });
      }
    });
    return off;
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 9000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const startDemo = useCallback(() => {
    writeJson(STARTED_KEY, true);
    setShowIntro(false);
  }, []);

  const switchTo = useCallback(
    async target => {
      setBusy(target.key);
      try {
        await ensureSeeded();
        if (target.role === "admin") {
          await signOutUser();
          await signInAdminWithPassword(ADMIN_ID, ADMIN_PASSWORD);
          window.location.hash = "#/admin";
        } else {
          await signOutAdmin();
          await signInDemoUid(target.uid);
          window.location.hash = target.entry || "#/app/dashboard";
        }
        window.dispatchEvent(new Event("warq:demo-route"));
      } catch (error) {
        setNotice({ tone: "error", title: "Could not switch role", message: error?.message || "Try resetting the demo data." });
      } finally {
        setBusy("");
      }
    },
    [],
  );

  const resetDemo = useCallback(async () => {
    setBusy("reset");
    try {
      await signOutUser();
      await signOutAdmin();
      await reseedEverything();
      writeJson(STEPS_KEY, {});
      writeJson(EVENTS_KEY, []);
      writeJson(STARTED_KEY, false);
      window.location.hash = "#/";
      window.location.reload();
    } catch (error) {
      setNotice({ tone: "error", title: "Reset failed", message: error?.message || "Could not reset the demo data." });
      setBusy("");
    }
  }, []);

  const total = JUDGE_STEPS.length;
  const doneCount = JUDGE_STEPS.filter(step => completed[step.id]).length;
  const progressPercent = total ? Math.round((doneCount / total) * 100) : 0;
  const nextStep = JUDGE_STEPS.find(step => !completed[step.id]) || null;

  return (
    <>
      <style>{DEMO_UI_CSS}</style>

      {notice && (
        <div className="wq-toast" role="status" data-tone={notice.tone}>
          <strong>{notice.title}</strong>
          <span>{notice.message}</span>
        </div>
      )}

      {/* A scanned warranty URL is customer-facing: never cover it with the
          shopkeeper intro gate, even on a first visit. */}
      {showIntro && !role && !route.publicScan && (
        <div className="wq-gate" role="dialog" aria-modal="true" aria-label="Start the WarQ demo">
          <div className="wq-gate-card">
            <div className="wq-gate-top">
              <span className="wq-gate-mark" aria-hidden="true">WQ</span>
              <p className="wq-kicker">WarQ live demo</p>
            </div>
            <h1>WarQ turns any product into a verifiable digital warranty.</h1>
            <p className="wq-lead">
              Shops issue a QR sticker per product, record the sale in seconds, and customers open the
              warranty page by scanning with no app and no account. This is a fully working demo — every
              record lives in your browser, nothing is charged and no real customer data is used.
            </p>
            <ul className="wq-gate-highlights">
              <li>
                <span className="wq-gate-dot" aria-hidden="true" />
                Issue, activate and void warranties with a live countdown
              </li>
              <li>
                <span className="wq-gate-dot" aria-hidden="true" />
                A scan-to-warranty page that needs no account
              </li>
              <li>
                <span className="wq-gate-dot" aria-hidden="true" />
                Admin console, claims, chat, reports and sandbox billing
              </li>
            </ul>

            {live ? (
              <section className="wq-gate-live" aria-label="Live project">
                <div className="wq-gate-live-head">
                  <span className="wq-gate-live-dot" aria-hidden="true" />
                  <h2 className="wq-gate-live-title">Live project</h2>
                </div>
                <p className="wq-gate-live-lead">
                  The real WarQ app, running on the developer's machine and shared through a Cloudflare
                  tunnel. Open it in a new tab and sign in with the demo account below.
                </p>
                <a
                  className="wq-btn-primary wq-gate-live-open"
                  href={live.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open the live project
                  <span aria-hidden="true">↗</span>
                </a>
                <dl className="wq-live-facts">
                  <div className="wq-live-fact">
                    <dt>URL</dt>
                    <dd>
                      <code className="wq-live-value">{live.url}</code>
                    </dd>
                  </div>
                  {live.email ? (
                    <div className="wq-live-fact">
                      <dt>Email</dt>
                      <dd>
                        <code className="wq-live-value">{live.email}</code>
                        <button
                          type="button"
                          className="wq-copy"
                          aria-label={`Copy email ${live.email}`}
                          onClick={() => copyValue("email", live.email)}
                        >
                          {copied === "email" ? "Copied" : "Copy"}
                        </button>
                      </dd>
                    </div>
                  ) : null}
                  {live.password ? (
                    <div className="wq-live-fact">
                      <dt>Password</dt>
                      <dd>
                        <code className="wq-live-value">{live.password}</code>
                        <button
                          type="button"
                          className="wq-copy"
                          aria-label="Copy password"
                          onClick={() => copyValue("password", live.password)}
                        >
                          {copied === "password" ? "Copied" : "Copy"}
                        </button>
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <p className="wq-gate-live-hint">
                  If the live project is offline, explore the static demo below.
                </p>
              </section>
            ) : null}

            <section className="wq-gate-static" aria-label="Static demo">
              <h2 className="wq-gate-static-title">Static demo</h2>
              <div className="wq-gate-actions">
                {prep.failed ? (
                  <div className="wq-prep-error" role="alert">
                    <strong>Preparation hit a problem.</strong>
                    <p>{prep.error} Reloading starts the preparation again from a clean state.</p>
                    <div>
                      <button className="wq-btn-primary" onClick={() => window.location.reload()}>
                        Try again
                      </button>
                    </div>
                  </div>
                ) : null}

                {(prep.active && prepPanelSeen) || (prep.done && showReady) ? (
                  <PrepPanel prep={prep} now={now} />
                ) : null}

                {DEMO_ACCOUNTS.filter(item => item.key === SUGGESTED_FIRST).map(item => (
                  <button
                    key={item.key}
                    className="wq-btn-primary wq-btn-lg"
                    disabled={Boolean(busy) || !ready}
                    onClick={async () => {
                      await switchTo(item);
                      startDemo();
                    }}
                  >
                    {ready ? "Start demo as a shopkeeper" : "Preparing demo data…"}
                  </button>
                ))}
                <button className="wq-btn-ghost wq-btn-lg" onClick={startDemo} disabled={Boolean(busy) || !ready}>
                  Skip and explore the sign-in page
                </button>
              </div>
              <div className="wq-sr-only" role="status" aria-live="polite">
                {prep.failed
                  ? "Demo preparation failed. Use the try again button to retry."
                  : prep.active
                    ? `${prep.label} in progress.`
                    : prep.done
                      ? "Demo data is ready."
                      : ""}
              </div>
              <p className="wq-fineprint">
                Seeded logins: shopkeeper <code>rahman@warq.demo</code>, customers{" "}
                <code>nusrat@warq.demo</code>, <code>tanvir@warq.demo</code> — password{" "}
                <code>{DEMO_PASSWORD}</code>. Administrator: open the Admin page (<code>#/admin</code>) and
                sign in with Admin ID <code>{ADMIN_ID}</code> — password <code>{ADMIN_PASSWORD}</code>.
              </p>
            </section>
          </div>
        </div>
      )}

      {panelOpen && (
        <div className="wq-scrim" onClick={() => setPanelOpen(false)} aria-hidden="true" />
      )}

      <aside className={panelOpen ? "wq-panel is-open" : "wq-panel"} aria-hidden={!panelOpen}>
        <div className="wq-panel-top">
          <header className="wq-panel-head">
            <div className="wq-panel-titles">
              <p className="wq-kicker">Judge guide</p>
              <h2>{doneCount} of {total} steps done</h2>
            </div>
            <button className="wq-close" onClick={() => setPanelOpen(false)} aria-label="Close judge guide">
              ×
            </button>
          </header>
          <div className="wq-progress" aria-hidden="true">
            <span className="wq-progress-fill" style={{ width: `${progressPercent}%` }} />
          </div>
        </div>

        <div className="wq-panel-body">
          <section className="wq-block">
            <div className="wq-block-head">
              <h3>Current role</h3>
              {nextStep ? (
                <span className="wq-next">Next · {nextStep.title}</span>
              ) : (
                <span className="wq-next is-complete">All steps complete</span>
              )}
            </div>
            <div className={`wq-role-card${account ? ` wq-role-card-${account.role}` : ""}`}>
              <span className="wq-role-avatar" aria-hidden="true">
                {account ? initialsOf(account.label) : "?"}
              </span>
              <div className="wq-role-ident">
                <span className={`wq-chip wq-chip-${account ? account.role : "none"}`}>
                  {account ? ROLE_LABELS[account.role] : "Signed out"}
                </span>
                <strong>{account ? account.label : "Not signed in"}</strong>
              </div>
            </div>
            <p className="wq-hint">
              Switch role instantly — no manual sign-out. Your checklist progress is kept between roles.
            </p>
            <div className="wq-role-grid">
              {DEMO_ACCOUNTS.map(item => {
                const active = account?.key === item.key;
                return (
                  <button
                    key={item.key}
                    className={active ? "wq-role-btn is-active" : "wq-role-btn"}
                    disabled={Boolean(busy) || !ready || active}
                    onClick={() => switchTo(item)}
                    title={item.description}
                    aria-pressed={active}
                  >
                    <span className="wq-role-btn-avatar" aria-hidden="true">{initialsOf(item.label)}</span>
                    <span className="wq-role-btn-text">
                      <strong>{item.label}</strong>
                      <small>{item.description}</small>
                    </span>
                    <span className="wq-role-btn-state" aria-hidden="true">
                      {busy === item.key ? "…" : active ? "✓" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="wq-block">
            <div className="wq-block-head">
              <h3>Demo checklist</h3>
              <span className="wq-count">{doneCount}/{total}</span>
            </div>
            <ol className="wq-steps">
              {JUDGE_STEPS.map((step, index) => {
                const isDone = Boolean(completed[step.id]);
                const isNext = !isDone && nextStep?.id === step.id;
                return (
                  <li key={step.id} className={`${isDone ? "is-done" : ""}${isNext ? " is-next" : ""}`}>
                    <span className="wq-tick" aria-hidden="true">{isDone ? "✓" : index + 1}</span>
                    <div className="wq-step-text">
                      <strong>{step.title}</strong>
                      <small>{step.detail}</small>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="wq-block">
            <h3>Demo controls</h3>
            <div className="wq-actions">
              <button className="wq-btn-ghost" onClick={() => setShowTransparency(true)}>
                Production vs Demo
              </button>
              <button
                className="wq-btn-ghost"
                onClick={() => {
                  writeJson(STEPS_KEY, {});
                  setDone({});
                }}
              >
                Clear checklist
              </button>
              <button className="wq-btn-danger" onClick={resetDemo} disabled={busy === "reset"}>
                {busy === "reset" ? "Resetting…" : "Reset demo data"}
              </button>
            </div>
            <p className="wq-hint">
              Reset rebuilds the seeded shop, customers, warranties, claims and chat history. It never leaves
              your browser.
            </p>
          </section>

          {events.length > 0 && (
            <section className="wq-block">
              <h3>Demo-only messages</h3>
              <ul className="wq-events">
                {events.map((event, index) => (
                  <li key={`${event.at}-${index}`}>
                    <strong>{event.title}</strong>
                    <span>{event.message}</span>
                  </li>
                ))}
              </ul>
              <p className="wq-hint">
                Real WarQ sends these by email or SMS. Here they are surfaced on screen and clearly labelled
                demo-only.
              </p>
            </section>
          )}
        </div>
      </aside>

      <button
        className={panelOpen ? "wq-launcher is-open" : "wq-launcher"}
        onClick={() => setPanelOpen(open => !open)}
        aria-expanded={panelOpen}
        aria-label="Open the judge guide"
      >
        <span className="wq-launcher-count" aria-hidden="true">{doneCount}/{total}</span>
        <span className="wq-launcher-text">
          <strong>Judge guide</strong>
          <span className="wq-launcher-bar" aria-hidden="true">
            <span style={{ width: `${progressPercent}%` }} />
          </span>
        </span>
      </button>

      {showTransparency && (
        <div className="wq-modal" role="dialog" aria-modal="true" aria-label="Production versus demo">
          <div className="wq-modal-card">
            <header>
              <h2>Production vs Demo</h2>
              <button className="wq-close" onClick={() => setShowTransparency(false)} aria-label="Close">
                ×
              </button>
            </header>
            <p className="wq-lead">
              WarQ in production runs an Express API, PostgreSQL and Firebase Auth. This demo keeps the same
              interface, flows and database schema but replaces the server with code that runs entirely in
              your browser. Nothing here is billed and nothing leaves this device.
            </p>
            <div className="wq-table-wrap">
              <table className="wq-table">
                <thead>
                  <tr>
                    <th>Feature</th>
                    <th>Production</th>
                    <th>This demo</th>
                  </tr>
                </thead>
                <tbody>
                  {TRANSPARENCY_ROWS.map(row => (
                    <tr key={row[0]}>
                      <td>{row[0]}</td>
                      <td>{row[1]}</td>
                      <td>{row[2]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer>
              <button className="wq-btn-primary" onClick={() => setShowTransparency(false)}>
                Back to the demo
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}

const DEMO_UI_CSS = `
.wq-launcher{position:fixed;right:16px;bottom:88px;z-index:60;display:inline-flex;align-items:center;gap:10px;padding:9px 14px 9px 10px;border-radius:999px;border:1px solid rgba(21,159,112,.35);background:linear-gradient(110deg,#0f8a60,#27c98d);color:#fff;font:700 14px/1 'DM Sans',system-ui,Segoe UI,Roboto,sans-serif;box-shadow:0 12px 30px rgba(15,138,96,.4);cursor:pointer;transition:transform .16s,filter .16s,box-shadow .16s}
.wq-launcher:hover{transform:translateY(-2px);filter:brightness(1.03);box-shadow:0 16px 36px rgba(15,138,96,.46)}
.wq-launcher.is-open{filter:brightness(.96)}
.wq-launcher-count{display:inline-flex;align-items:center;justify-content:center;min-width:38px;height:24px;border-radius:999px;background:rgba(255,255,255,.22);color:#fff;font-size:12px;padding:0 8px;font-variant-numeric:tabular-nums}
.wq-launcher-text{display:inline-flex;flex-direction:column;gap:4px;align-items:flex-start}
.wq-launcher-text strong{font-size:13px;font-weight:800;letter-spacing:.01em}
.wq-launcher-bar{display:block;width:74px;height:4px;border-radius:999px;background:rgba(255,255,255,.3);overflow:hidden}
.wq-launcher-bar>span{display:block;height:100%;border-radius:999px;background:#fff;transition:width .4s ease}
.wq-panel{position:fixed;top:0;right:0;bottom:0;width:min(440px,100vw);z-index:70;display:flex;flex-direction:column;background:#fff;color:#14233c;border-left:1px solid #e6ecf2;box-shadow:-26px 0 60px rgba(11,23,44,.16);transform:translateX(103%);transition:transform .26s cubic-bezier(.4,0,.2,1);font:400 14px/1.55 'DM Sans',system-ui,Segoe UI,Roboto,'Noto Sans Bengali',sans-serif}
.wq-panel.is-open{transform:none}
.wq-panel-top{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #eef2f7;padding:18px 20px 0}
.wq-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.wq-panel-titles{min-width:0}
.wq-panel h2{margin:4px 0 0;font-size:20px;letter-spacing:-.3px;color:#14233c}
.wq-kicker{margin:0;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.16em;color:#0f9d6e}
.wq-close{flex:0 0 auto;background:#f4f7fb;border:1px solid #e6ecf2;color:#4a5b73;border-radius:10px;width:34px;height:34px;font-size:20px;line-height:1;cursor:pointer;transition:background .16s,border-color .16s,color .16s}
.wq-close:hover{background:#eef7f2;border-color:#bfe9d6;color:#0f8a60}
.wq-progress{height:5px;margin:14px 0 0;border-radius:999px;background:#eef2f7;overflow:hidden}
.wq-progress-fill{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#159f70,#27c98d);transition:width .4s ease}
.wq-panel-body{padding:18px 20px 40px;overflow-y:auto;flex:1 1 auto;-webkit-overflow-scrolling:touch}
.wq-block{margin-top:24px}
.wq-block:first-child{margin-top:4px}
.wq-block-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.wq-panel h3{margin:0 0 12px;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.1em;color:#0f9d6e}
.wq-block-head h3{margin-bottom:12px}
.wq-count{background:#f4f7fb;border:1px solid #e6ecf2;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:800;color:#4a5b73;font-variant-numeric:tabular-nums}
.wq-next{font-size:11px;font-weight:800;color:#0f9d6e;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wq-next.is-complete{color:#159f70}
.wq-role-card{display:flex;align-items:center;gap:12px;padding:14px;border-radius:14px;border:1px solid #e6ecf2;background:linear-gradient(180deg,#fbfdff,#f6f9fc)}
.wq-role-card-shopkeeper{background:linear-gradient(135deg,#f1fbf6,#f8fdfa);border-color:#cdeee0}
.wq-role-card-customer{background:linear-gradient(135deg,#eff8ff,#f8fbff);border-color:#d3ecfb}
.wq-role-card-admin{background:linear-gradient(135deg,#f8f4ff,#fbf9ff);border-color:#e6dbff}
.wq-role-avatar{flex:0 0 auto;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;font-weight:800;font-size:15px;color:#063926;background:linear-gradient(135deg,#8ff0c6,#27c98d);box-shadow:0 6px 16px rgba(39,201,141,.32)}
.wq-role-card-admin .wq-role-avatar{background:linear-gradient(135deg,#d8c4ff,#a855f7);color:#3b0764;box-shadow:0 6px 16px rgba(168,85,247,.28)}
.wq-role-card-customer .wq-role-avatar{background:linear-gradient(135deg,#bfe6ff,#38bdf8);color:#083344;box-shadow:0 6px 16px rgba(56,189,248,.3)}
.wq-role-ident{display:flex;flex-direction:column;gap:5px;min-width:0}
.wq-role-ident strong{font-size:14px;color:#14233c;line-height:1.3}
.wq-chip{display:inline-block;align-self:flex-start;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:.02em;background:#eef2f7;color:#4a5b73;border:1px solid #dde5ee}
.wq-chip-admin{background:#f3e8ff;color:#7e22ce;border-color:#e9d5ff}
.wq-chip-customer{background:#e0f2fe;color:#0369a1;border-color:#bae6fd}
.wq-chip-shopkeeper{background:#dcfce9;color:#0f8a60;border-color:#bbf7d0}
.wq-chip-none{background:#f1f5f9;color:#64748b}
.wq-hint{margin:10px 2px 0;font-size:12px;line-height:1.55;color:#6b7c93}
.wq-role-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;margin-top:12px}
.wq-role-btn{display:flex;align-items:center;gap:11px;width:100%;min-width:0;text-align:left;padding:10px 12px;border-radius:12px;border:1px solid #e6ecf2;background:#fff;color:#14233c;font:inherit;font-size:13px;cursor:pointer;transition:border-color .16s,background .16s,box-shadow .16s,transform .16s}
.wq-role-btn:hover:not(:disabled){border-color:#8fe0be;background:#f6fdfa;transform:translateY(-1px);box-shadow:0 6px 16px rgba(21,159,112,.12)}
.wq-role-btn:disabled{cursor:default}
.wq-role-btn.is-active{border-color:#159f70;background:#f0fdf6;box-shadow:0 0 0 3px rgba(39,201,141,.16)}
.wq-role-btn-avatar{flex:0 0 auto;width:30px;height:30px;border-radius:9px;display:grid;place-items:center;font-size:11px;font-weight:800;background:#eef2f7;color:#4a5b73}
.wq-role-btn.is-active .wq-role-btn-avatar{background:linear-gradient(135deg,#159f70,#27c98d);color:#fff}
.wq-role-btn-text{display:flex;flex-direction:column;min-width:0;gap:2px;flex:1 1 auto}
.wq-role-btn-text strong{font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wq-role-btn-text small{font-size:11px;color:#8a97a9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wq-role-btn-state{flex:0 0 auto;font-weight:800;color:#159f70;font-size:14px;min-width:14px;text-align:center}
.wq-steps{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.wq-steps li{display:flex;gap:11px;align-items:flex-start;padding:12px;border-radius:12px;background:#fff;border:1px solid #e9eef5;transition:border-color .16s,background .16s,box-shadow .16s}
.wq-steps li.is-next{border-color:#8fe0be;background:#f7fdfa;box-shadow:0 4px 14px rgba(21,159,112,.08)}
.wq-steps li.is-done{background:#f0fdf6;border-color:#bbf7d0}
.wq-tick{flex:0 0 24px;width:24px;height:24px;border-radius:8px;border:1px solid #dbe3ec;background:#f6f9fc;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;color:#7b8aa0;font-variant-numeric:tabular-nums}
.wq-steps li.is-next .wq-tick{border-color:#159f70;color:#0f8a60;background:#e8faf1}
.wq-steps li.is-done .wq-tick{border-color:transparent;background:linear-gradient(135deg,#159f70,#27c98d);color:#fff}
.wq-step-text{min-width:0}
.wq-steps strong{display:block;font-size:13px;color:#14233c;line-height:1.35}
.wq-steps small{display:block;color:#6b7c93;font-size:12px;margin-top:3px;line-height:1.45}
.wq-actions{display:flex;flex-wrap:wrap;gap:8px}
.wq-btn-primary,.wq-btn-ghost,.wq-btn-danger{border-radius:11px;padding:10px 14px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;border:1px solid transparent;transition:background .16s,border-color .16s,color .16s,filter .16s,transform .16s,box-shadow .16s}
.wq-btn-primary{background:linear-gradient(110deg,#159f70,#27c98d);color:#fff;box-shadow:0 6px 16px rgba(21,159,112,.28)}
.wq-btn-primary:hover:not(:disabled){filter:brightness(.97);transform:translateY(-1px)}
.wq-btn-primary:disabled{opacity:.6;cursor:default;box-shadow:none;transform:none}
.wq-btn-ghost{background:#fff;border-color:#dbe3ec;color:#334155}
.wq-btn-ghost:hover{border-color:#8fe0be;color:#0f8a60;background:#f6fdfa}
.wq-btn-danger{background:#fff;border-color:#fecaca;color:#b91c1c}
.wq-btn-danger:hover:not(:disabled){background:#fef2f2;border-color:#fca5a5}
.wq-btn-danger:disabled{opacity:.6;cursor:default}
.wq-btn-lg{flex:1 1 240px;padding:12px 18px;font-size:14px}
.wq-events{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.wq-events li{background:#f8fafc;border:1px solid #e9eef5;border-radius:11px;padding:10px 12px;font-size:12px}
.wq-events strong{display:block;color:#0f8a60;font-size:12px;margin-bottom:2px}
.wq-events span{color:#6b7c93}
.wq-scrim{position:fixed;inset:0;background:rgba(11,23,44,.4);z-index:65;animation:wq-fade .2s ease}
@keyframes wq-fade{from{opacity:0}to{opacity:1}}
.wq-toast{position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:90;max-width:min(560px,92vw);background:#fff;color:#14233c;border:1px solid #e6ecf2;border-left:4px solid #0ea5e9;border-radius:12px;padding:11px 15px;display:grid;gap:2px;font:400 13px/1.45 'DM Sans',system-ui,Segoe UI,Roboto,sans-serif;box-shadow:0 14px 40px rgba(11,23,44,.18)}
.wq-toast strong{font-size:13px}
.wq-toast span{color:#6b7c93;font-size:12px}
.wq-toast[data-tone="success"]{border-left-color:#159f70}
.wq-toast[data-tone="error"]{border-left-color:#ef4444}
.wq-toast[data-tone="info"]{border-left-color:#f59e0b}
.wq-gate{position:fixed;inset:0;z-index:80;background:radial-gradient(1100px 620px at 18% -8%,#123a2e 0%,#0b172c 46%,#070f1f 100%);display:flex;align-items:center;justify-content:center;padding:20px;overflow-y:auto}
.wq-gate-card{max-width:780px;width:100%;background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.12);border-radius:22px;padding:30px;color:#eaf6f1;font:400 15px/1.6 'DM Sans',system-ui,Segoe UI,Roboto,'Noto Sans Bengali',sans-serif;box-shadow:0 30px 70px rgba(2,10,22,.6)}
.wq-gate-top{display:flex;align-items:center;gap:12px;margin-bottom:14px}
.wq-gate-mark{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;font-weight:800;font-size:14px;letter-spacing:.5px;color:#063926;background:linear-gradient(135deg,#8ff0c6,#27c98d);box-shadow:0 10px 26px rgba(39,201,141,.4)}
.wq-gate .wq-kicker{color:#5ee0ad}
.wq-gate-card h1{margin:2px 0 12px;font-size:clamp(24px,3.6vw,34px);line-height:1.18;letter-spacing:-.6px;color:#f4fff9}
.wq-gate-card h1 i{font-family:'Playfair Display',Georgia,serif;font-style:italic;color:#52e3ae}
.wq-lead{margin:0 0 16px;color:#c3d6d0;font-size:14.5px}
.wq-gate-highlights{list-style:none;margin:0 0 20px;padding:0;display:grid;gap:9px}
.wq-gate-highlights li{display:flex;align-items:center;gap:10px;font-size:13.5px;color:#d6e6e0}
.wq-gate-dot{flex:0 0 auto;width:8px;height:8px;border-radius:50%;background:#27c98d;box-shadow:0 0 0 4px rgba(39,201,141,.16)}
.wq-gate-actions{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0 4px}
.wq-gate .wq-btn-ghost{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.2);color:#eaf6f1}
.wq-gate .wq-btn-ghost:hover{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.4);color:#fff}
.wq-gate-live{margin:0 0 20px;padding:18px;border-radius:16px;border:1px solid rgba(94,224,173,.34);background:linear-gradient(180deg,rgba(39,201,141,.13),rgba(39,201,141,.03));box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}
.wq-gate-live-head{display:flex;align-items:center;gap:9px;margin-bottom:9px}
.wq-gate-live-dot{flex:0 0 auto;width:9px;height:9px;border-radius:50%;background:#52e3ae;box-shadow:0 0 0 4px rgba(82,227,174,.18);animation:wq-live-pulse 2s ease-in-out infinite}
@keyframes wq-live-pulse{0%,100%{opacity:1}50%{opacity:.4}}
.wq-gate-live-title{margin:0;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.16em;color:#7df0bb}
.wq-gate-live-lead{margin:0 0 14px;font-size:13.5px;line-height:1.6;color:#c3d6d0}
.wq-gate-live-open{display:inline-flex;align-items:center;gap:7px;text-decoration:none;flex:0 0 auto}
.wq-gate-live-open:hover{color:#fff}
.wq-live-facts{margin:16px 0 0;display:grid;gap:8px}
.wq-live-fact{display:grid;grid-template-columns:82px minmax(0,1fr);gap:10px;align-items:center;padding:9px 11px;border-radius:11px;border:1px solid rgba(255,255,255,.1);background:rgba(6,20,17,.42)}
.wq-live-fact dt{font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.12em;color:#8fb3a9}
.wq-live-fact dd{display:flex;align-items:center;gap:8px;margin:0;min-width:0}
.wq-live-value{flex:1 1 auto;min-width:0;overflow-wrap:anywhere;word-break:break-all;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);border-radius:7px;padding:4px 8px;color:#eaf6f1;font-size:12.5px;line-height:1.45}
.wq-copy{flex:0 0 auto;min-width:66px;border:1px solid rgba(94,224,173,.45);background:rgba(94,224,173,.14);color:#a9f3d1;border-radius:8px;padding:6px 11px;font:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:background .16s,border-color .16s,color .16s}
.wq-copy:hover{background:rgba(94,224,173,.26);border-color:#52e3ae;color:#eafff6}
.wq-gate-live-hint{margin:14px 0 0;font-size:12.5px;color:#9fb8b0}
.wq-gate-static{margin-top:2px}
.wq-gate-static-title{margin:0;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.16em;color:#8fb3a9}
.wq-gate-static .wq-gate-actions{margin-top:13px}
.wq-prep,.wq-prep-error{flex:1 1 100%;width:100%}
.wq-prep{padding:16px;border:1px solid rgba(255,255,255,.14);border-radius:16px;background:rgba(6,20,17,.5)}
.wq-prep.is-done{border-color:rgba(39,201,141,.5);background:rgba(12,46,32,.55)}
.wq-prep-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.wq-prep-stage{font-weight:700;font-size:13px;color:#eaf6f1}
.wq-prep-percent{font-variant-numeric:tabular-nums;font-weight:800;font-size:20px;color:#5ee0ad}
.wq-prep.is-done .wq-prep-percent{color:#7df0bb}
.wq-prep-track{position:relative;margin:12px 0 9px;height:8px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden}
.wq-prep-fill{position:absolute;top:0;bottom:0;left:0;border-radius:999px;background:linear-gradient(90deg,#159f70,#27c98d,#5ee0ad);transition:width .35s ease}
.wq-prep.is-done .wq-prep-fill{background:linear-gradient(90deg,#159f70,#52e3ae)}
.wq-prep-shimmer{position:absolute;top:0;bottom:0;left:0;width:100%;background:linear-gradient(90deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.3) 50%,rgba(255,255,255,0) 100%);transform:translateX(-100%);animation:wq-prep-sweep 1.4s linear infinite}
@keyframes wq-prep-sweep{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
.wq-prep-meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 14px;font-size:12px;color:#9fb8b0;font-variant-numeric:tabular-nums}
.wq-prep-detail{margin:9px 0 0;font-size:12px;color:#b9cec7}
.wq-prep-error{padding:16px;border:1px solid rgba(239,68,68,.5);border-left:4px solid #ef4444;border-radius:14px;background:rgba(54,12,18,.5)}
.wq-prep-error strong{display:block;font-size:13px;color:#fecaca}
.wq-prep-error p{margin:5px 0 11px;font-size:12px;color:#f0c9c9}
.wq-prep-error div{display:flex;flex-wrap:wrap;gap:8px}
.wq-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.wq-fineprint{font-size:12px;line-height:1.6;color:#9fb8b0;margin:14px 0 0}
.wq-fineprint code{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:1px 6px;color:#eaf6f1;font-size:11.5px}
.wq-modal{position:fixed;inset:0;z-index:95;background:rgba(11,23,44,.55);display:flex;align-items:center;justify-content:center;padding:18px;overflow-y:auto}
.wq-modal-card{max-width:980px;width:100%;background:#fff;border:1px solid #e6ecf2;border-radius:18px;padding:24px;color:#14233c;font:400 14px/1.55 'DM Sans',system-ui,Segoe UI,Roboto,sans-serif;max-height:90vh;overflow-y:auto;box-shadow:0 30px 70px rgba(11,23,44,.28)}
.wq-modal-card header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:12px;border-bottom:1px solid #eef2f7}
.wq-modal-card h2{margin:0;font-size:20px;letter-spacing:-.3px}
.wq-modal-card .wq-lead{color:#4a5b73;margin:14px 0}
.wq-table-wrap{overflow-x:auto;border:1px solid #e9eef5;border-radius:12px}
.wq-table{width:100%;border-collapse:collapse;font-size:13px;min-width:720px}
.wq-table th,.wq-table td{text-align:left;padding:11px 13px;border-bottom:1px solid #eef2f7;vertical-align:top}
.wq-table th{background:#f6f9fc;color:#6b7c93;text-transform:uppercase;letter-spacing:.06em;font-size:11px;font-weight:800}
.wq-table tr:last-child td{border-bottom:none}
.wq-modal-card footer{margin-top:18px;display:flex;justify-content:flex-end}
@media (max-width:520px){
  .wq-panel{width:100vw}
  .wq-panel-body{padding:16px 16px 36px}
  .wq-launcher{right:12px;bottom:82px;padding:8px 12px}
  .wq-launcher-bar{width:52px}
  .wq-launcher-text strong{font-size:12px}
  .wq-gate{padding:14px;align-items:flex-start}
  .wq-gate-card{padding:20px;border-radius:18px}
  .wq-gate-highlights li{font-size:13px}
  .wq-gate-live{padding:15px;border-radius:14px}
  .wq-gate-live-open{width:100%;justify-content:center}
  .wq-live-fact{grid-template-columns:minmax(0,1fr);gap:6px;align-items:flex-start}
  .wq-live-fact dd{flex-wrap:wrap}
  .wq-live-value{flex:1 1 140px}
  .wq-btn-lg{flex:1 1 100%}
  .wq-prep{padding:13px}
  .wq-prep-percent{font-size:17px}
}
@media (prefers-reduced-motion:reduce){
  .wq-panel,.wq-launcher,.wq-progress-fill,.wq-launcher-bar>span{transition:none}
  .wq-prep-fill{transition:none}
  .wq-prep-shimmer{animation:none;opacity:.45}
  .wq-gate-live-dot{animation:none}
  .wq-scrim{animation:none}
}
`;

let mounted = false;

export function mountDemoUi() {
  if (mounted || typeof document === "undefined") return;
  mounted = true;
  installImageFallbacks();
  const host = document.createElement("div");
  host.id = "warq-demo-ui";
  document.body.appendChild(host);
  createRoot(host).render(<DemoUi />);
}
