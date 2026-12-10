import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  Clock3,
  LoaderCircle,
  MessageCircleQuestion,
  Phone,
  ShieldAlert,
  Sparkles,
  Wrench,
} from "lucide-react";
import { api } from "./api";
import "./public-warranty-support.css";

const PHONE_PATTERN = /^(?:\+?8801|01)[3-9]\d{8}$/;

function newIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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

function shortDateKey(value) {
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return { weekday: "—", day: "—", month: "—" };
  return {
    weekday: new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(date),
    day: new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: "UTC" }).format(date),
    month: new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(date),
  };
}

function errorText(error) {
  return error?.message || "Something went wrong. Please try again.";
}

function isSessionError(error) {
  const code = String(error?.code || "");
  return (
    code === "unauthenticated" ||
    code === "permission-denied" ||
    code === "http/401" ||
    code === "http/403"
  );
}

function fallbackTriage() {
  return {
    issueSummary: null,
    issueCategory: "other",
    possibleCauses: [],
    followUpQuestion: null,
    customerReply:
      "The AI assistant is unavailable right now. You can still choose a visit date and the shop will inspect the product. This chat does not decide warranty or return eligibility.",
    safetyFlag: false,
    troubleshootingSteps: [],
    troubleshooting: {
      status: "none",
      appointmentRequired: false,
      currentStep: null,
      total: 0,
      index: 0,
      steps: [],
    },
    aiGenerated: false,
    aiStatus: "fallback",
    language: "en",
  };
}

function TurnstileChallenge({ siteKey, onToken }) {
  const containerRef = useRef(null);
  const widgetRef = useRef(null);
  const tokenCallback = useRef(onToken);
  const [failed, setFailed] = useState(false);

  tokenCallback.current = onToken;

  useEffect(() => {
    if (!siteKey) {
      tokenCallback.current("");
      return undefined;
    }
    let cancelled = false;
    const mount = () => {
      if (cancelled || !containerRef.current || !window.turnstile || widgetRef.current != null) return;
      try {
        widgetRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          callback: (value) => {
            tokenCallback.current(value || "");
            setFailed(false);
          },
          "expired-callback": () => tokenCallback.current(""),
          "error-callback": () => setFailed(true),
        });
      } catch {
        setFailed(true);
      }
    };
    if (window.turnstile) {
      mount();
      return () => {
        cancelled = true;
      };
    }
    let script = document.querySelector("script[data-warq-turnstile]");
    if (!script) {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.dataset.warqTurnstile = "true";
      document.head.appendChild(script);
    }
    script.addEventListener("load", mount);
    return () => {
      cancelled = true;
      script.removeEventListener("load", mount);
    };
  }, [siteKey]);

  return (
    <div className="pws-challenge">
      <span className="pws-challenge-label">Quick verification</span>
      <div ref={containerRef} className="pws-challenge-widget" />
      {failed && (
        <p className="pws-inline-error">
          The verification challenge could not load. Check your connection and refresh the page.
        </p>
      )}
    </div>
  );
}

function StepBadge({ active, done, label }) {
  return (
    <span className={`pws-step ${active ? "active" : ""} ${done ? "done" : ""}`}>
      {done ? <CheckCircle2 size={12} /> : null}
      {label}
    </span>
  );
}

export function PublicWarrantySupport({ qr }) {
  const [config, setConfig] = useState(null);
  const [step, setStep] = useState("closed");
  const [session, setSession] = useState(null);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [problem, setProblem] = useState("");
  const [language, setLanguage] = useState("auto");
  const [triage, setTriage] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [answerDraft, setAnswerDraft] = useState("");
  const [triageBusy, setTriageBusy] = useState(false);
  const [triageError, setTriageError] = useState("");
  const [turnsUsed, setTurnsUsed] = useState(0);
  const [decision, setDecision] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [serviceDate, setServiceDate] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const [sessionChallenge, setSessionChallenge] = useState("");
  const [submitChallenge, setSubmitChallenge] = useState("");
  const [sessionChallengeKey, setSessionChallengeKey] = useState(0);
  const [submitChallengeKey, setSubmitChallengeKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .publicSupportConfig()
      .then((value) => {
        if (!cancelled) setConfig(value);
      })
      .catch(() => {
        if (!cancelled) setConfig({ enabled: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const helpful = useMemo(() => Boolean(triage && triage.aiGenerated), [triage]);
  const troubleshooting = triage?.troubleshooting || null;
  const stepInProgress = troubleshooting?.status === "in_progress";
  const troubleshootingResolved = troubleshooting?.status === "resolved";
  const appointmentRequired = troubleshooting?.appointmentRequired === true;
  const maxTurns = Number(config?.maxAiTurnsPerSession || 6);
  const turnsLeft = Math.max(0, maxTurns - turnsUsed);
  const problemLimit = Number(config?.maxProblemLength || 2000);
  const needsChallenge = Boolean(config?.turnstileSiteKey);

  if (!config || !config.enabled) return null;

  const resetFlow = () => {
    setStep("closed");
    setSession(null);
    setSessionError("");
    setSessionExpired(false);
    setProblem("");
    setLanguage("auto");
    setTriage(null);
    setAnswers([]);
    setAnswerDraft("");
    setTriageError("");
    setTurnsUsed(0);
    setDecision(null);
    setAvailability(null);
    setAvailabilityError("");
    setServiceDate("");
    setPhone("");
    setPhoneError("");
    setSubmitError("");
    setReceipt(null);
    setIdempotencyKey(newIdempotencyKey());
    setSessionChallenge("");
    setSubmitChallenge("");
    setSessionChallengeKey((value) => value + 1);
    setSubmitChallengeKey((value) => value + 1);
  };

  const openSupport = async () => {
    if (needsChallenge && !sessionChallenge) {
      setSessionError("Complete the quick verification challenge first.");
      return;
    }
    setSessionBusy(true);
    setSessionError("");
    setSubmitError("");
    setSessionExpired(false);
    try {
      const result = await api.publicSupportSession({
        code: qr?.code,
        turnstileToken: sessionChallenge || null,
      });
      setSession(result);
      setStep("problem");
      setTurnsUsed(0);
      setTriage(null);
      setAnswers([]);
      setDecision(null);
      setIdempotencyKey(newIdempotencyKey());
      setSessionChallenge("");
    } catch (error) {
      setSessionError(errorText(error));
      setSessionChallenge("");
      setSessionChallengeKey((value) => value + 1);
    } finally {
      setSessionBusy(false);
    }
  };

  const handleExpired = () => {
    setSession(null);
    setSessionExpired(true);
    setTriageBusy(false);
    setAvailabilityBusy(false);
    setSubmitBusy(false);
  };

  const runTriage = async (followUps, extra = {}) => {
    if (!problem.trim()) {
      setTriageError("Describe the problem first.");
      return;
    }
    if (!config.aiEnabled) {
      setTriage({ ...fallbackTriage(), customerReply: "AI suggestions are turned off for this shop. Choose a visit date below and the shop will inspect the product. This chat does not decide warranty or return eligibility." });
      setStep("triage");
      return;
    }
    setTriageBusy(true);
    setTriageError("");
    try {
      const result = await api.publicSupportTriage({
        sessionToken: session.sessionToken,
        problemText: problem,
        language: language === "auto" ? undefined : language,
        followUpAnswers: followUps || [],
        ...extra,
      });
      setTriage(result);
      if (!extra.stepOutcome) setTurnsUsed((value) => value + 1);
      setStep("triage");
    } catch (error) {
      if (isSessionError(error)) {
        handleExpired();
        return;
      }
      if (error?.code === "resource-exhausted" || error?.code === "http/429") {
        setTriage({ ...fallbackTriage(), aiStatus: "limit" });
        setTriageError("This chat reached its AI question limit or the shop's daily AI budget. You can still choose a visit date.");
        setStep("triage");
      } else {
        setTriage(fallbackTriage());
        setTriageError(`${errorText(error)} You can still book a visit.`);
        setStep("triage");
      }
    } finally {
      setTriageBusy(false);
    }
  };

  const sendStepOutcome = async (outcome) => {
    await runTriage(answers, {
      stepOutcome: outcome,
      stepIndex: triage?.troubleshooting?.index ?? 0,
    });
  };

  const sendAnswer = async (event) => {
    event.preventDefault();
    const answer = answerDraft.trim();
    if (!answer) return;
    const next = [...answers, answer].slice(0, Math.max(1, maxTurns - 1));
    setAnswers(next);
    setAnswerDraft("");
    await runTriage(next);
  };

  const loadAvailability = async () => {
    setAvailabilityBusy(true);
    setAvailabilityError("");
    try {
      const value = await api.publicSupportAvailability({
        sessionToken: session.sessionToken,
        dateExpression: "",
      });
      setAvailability(value);
    } catch (error) {
      if (isSessionError(error)) {
        handleExpired();
        return;
      }
      setAvailabilityError(errorText(error));
    } finally {
      setAvailabilityBusy(false);
    }
  };

  const goToDates = async () => {
    setStep("date");
    if (!availability) await loadAvailability();
  };

  const chooseDate = (key) => {
    setServiceDate(key);
    setPhoneError("");
    setSubmitError("");
    setStep("phone");
  };

  const submitBooking = async (event) => {
    event.preventDefault();
    const digits = phone.replace(/[\s\-()]/g, "");
    if (!PHONE_PATTERN.test(digits)) {
      setPhoneError("Enter a valid Bangladeshi mobile number, for example 01712345678.");
      return;
    }
    if (needsChallenge && !submitChallenge) {
      setSubmitError("Complete the quick verification challenge first.");
      return;
    }
    setSubmitBusy(true);
    setSubmitError("");
    try {
      const result = await api.publicSupportSubmit({
        sessionToken: session.sessionToken,
        customerPhone: phone,
        problemText: problem,
        serviceDate,
        idempotencyKey,
        turnstileToken: submitChallenge || null,
      });
      setReceipt(result);
      setStep("booked");
      setSubmitChallenge("");
    } catch (error) {
      if (isSessionError(error)) {
        handleExpired();
        return;
      }
      setSubmitError(errorText(error));
      setSubmitChallenge("");
      setSubmitChallengeKey((value) => value + 1);
    } finally {
      setSubmitBusy(false);
    }
  };

  const startAgain = () => {
    setSession(null);
    setSessionExpired(false);
    setStep("closed");
    setProblem("");
    setTriage(null);
    setAnswers([]);
    setAnswerDraft("");
    setTriageError("");
    setTurnsUsed(0);
    setDecision(null);
    setAvailability(null);
    setServiceDate("");
    setPhone("");
    setPhoneError("");
    setSubmitError("");
    setReceipt(null);
    setIdempotencyKey(newIdempotencyKey());
    setSessionChallenge("");
    setSubmitChallenge("");
    setSessionChallengeKey((value) => value + 1);
    setSubmitChallengeKey((value) => value + 1);
  };

  const renderSessionChallenge = () =>
    needsChallenge ? (
      <TurnstileChallenge
        key={`session-${sessionChallengeKey}`}
        siteKey={config.turnstileSiteKey}
        onToken={setSessionChallenge}
      />
    ) : null;

  const renderSubmitChallenge = () =>
    needsChallenge ? (
      <TurnstileChallenge
        key={`submit-${submitChallengeKey}`}
        siteKey={config.turnstileSiteKey}
        onToken={setSubmitChallenge}
      />
    ) : null;

  const renderSteps = () => {
    const steps = [
      { key: "problem", label: "Problem" },
      { key: "date", label: "Visit date" },
      { key: "phone", label: "Contact" },
    ];
    const order = { problem: 0, triage: 0, date: 1, phone: 2, booked: 3 };
    const activeIndex = order[step] ?? 0;
    return (
      <div className="pws-steps" aria-hidden="true">
        {steps.map((entry, index) => (
          <StepBadge
            key={entry.key}
            label={entry.label}
            active={index === activeIndex}
            done={index < activeIndex}
          />
        ))}
      </div>
    );
  };

  if (step === "closed") {
    return (
      <section className="panel pws-panel pws-panel-closed">
        <div className="pws-intro">
          <span className="pws-eyebrow">
            <Wrench size={14} /> PRODUCT SUPPORT
          </span>
          <h3>Having a problem with this product?</h3>
          <p>
            Describe the issue and book a date to bring it to the shop. No account, no OTP and no
            time slot needed — you may arrive any time on the day you choose.
          </p>
        </div>
        {renderSessionChallenge()}
        <button
          type="button"
          className="primary-button pws-cta"
          onClick={openSupport}
          disabled={sessionBusy || (needsChallenge && !sessionChallenge)}
        >
          {sessionBusy ? <LoaderCircle className="spin" size={18} /> : <MessageCircleQuestion size={18} />}
          {sessionBusy ? "Opening support…" : "Report a problem & book a visit"}
        </button>
        {sessionError && <p className="pws-inline-error">{sessionError}</p>}
        <p className="pws-note">
          Your phone number is shared only with this shop, is marked as unverified, and is never
          used to look up other records. No OTP or SMS is sent.
        </p>
      </section>
    );
  }

  if (sessionExpired) {
    return (
      <section className="panel pws-panel">
        <div className="pws-banner expired">
          <Clock3 size={20} />
          <div>
            <strong>Your support session expired</strong>
            <p>The typed problem is kept. Start a fresh session to continue.</p>
          </div>
        </div>
        <div className="pws-actions-row">
          <button
            type="button"
            className="primary-button"
            onClick={openSupport}
            disabled={sessionBusy || (needsChallenge && !sessionChallenge)}
          >
            {sessionBusy ? <LoaderCircle className="spin" size={16} /> : null} Restart support session
          </button>
          <button type="button" className="secondary-button" onClick={resetFlow}>
            Start over
          </button>
        </div>
        {renderSessionChallenge()}
        {sessionError && <p className="pws-inline-error">{sessionError}</p>}
      </section>
    );
  }

  if (step === "booked" && receipt) {
    return (
      <section className="panel pws-panel">
        <div className="pws-success">
          <span className="pws-success-icon">
            <CheckCircle2 size={28} />
          </span>
          <h3>Visit booked</h3>
          <p className="pws-success-date">{formatDateKey(receipt.serviceDate)}</p>
          <p className="pws-success-copy">You may arrive any time that day.</p>
        </div>
        <div className="pws-receipt">
          <div>
            <span>Product</span>
            <strong>{qr?.productName || "—"}</strong>
          </div>
          <div>
            <span>Shop</span>
            <strong>{qr?.shopName || "—"}</strong>
          </div>
          <div>
            <span>Contact number (unverified)</span>
            <strong>{receipt.maskedPhone || "***"}</strong>
          </div>
          <div>
            <span>Status</span>
            <strong className="pws-status-booked">Booked</strong>
          </div>
        </div>
        <p className="pws-note">
          The shop sees your number only in its own dashboard. No OTP or SMS was sent. The shop
          inspects the product on arrival; this chat never decides warranty, return or repair
          outcomes.
        </p>
        <div className="pws-actions-row">
          <button type="button" className="secondary-button" onClick={startAgain}>
            Start another request
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel pws-panel">
      <div className="pws-head">
        <div>
          <span className="pws-eyebrow">
            <Wrench size={14} /> PRODUCT SUPPORT
          </span>
          <h3>{step === "problem" ? "Describe the problem" : step === "triage" ? "Support assistant" : step === "date" ? "Choose a visit date" : "Your contact number"}</h3>
        </div>
        <button type="button" className="pws-close" onClick={resetFlow} aria-label="Close support">
          ×
        </button>
      </div>
      {renderSteps()}

      {(step === "problem" || step === "triage") && (
        <div className="pws-product-strip">
          <Sparkles size={16} />
          <span>
            {qr?.productName || "This product"}
            {qr?.productModel ? ` · ${qr.productModel}` : ""}
          </span>
        </div>
      )}

      {step === "problem" && (
        <div className="pws-body">
          <label className="pws-field">
            <span>What is wrong with the product?</span>
            <textarea
              value={problem}
              onChange={(event) => setProblem(event.target.value.slice(0, problemLimit))}
              placeholder="For example: the fan makes a loud noise and stops after a few minutes."
              rows={5}
              maxLength={problemLimit}
            />
          </label>
          <div className="pws-field-row">
            <label className="pws-field">
              <span>Language</span>
              <select value={language} onChange={(event) => setLanguage(event.target.value)}>
                <option value="auto">Detect automatically</option>
                <option value="bn">বাংলা</option>
                <option value="en">English</option>
                <option value="banglish">Banglish</option>
              </select>
            </label>
            <span className="pws-counter">{problem.trim().length} / {problemLimit}</span>
          </div>
          {!config.aiEnabled && (
            <p className="pws-inline-note">
              AI suggestions are currently turned off. You can still book a visit date.
            </p>
          )}
          {triageError && <p className="pws-inline-error">{triageError}</p>}
          <div className="pws-actions-row">
            <button type="button" className="primary-button" onClick={() => runTriage([])} disabled={triageBusy}>
              {triageBusy ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}
              {triageBusy ? "Checking the problem…" : "Get step-by-step help"}
            </button>
            <button type="button" className="text-button" onClick={goToDates} disabled={triageBusy}>
              Skip to visit date
            </button>
          </div>
        </div>
      )}

      {step === "triage" && triage && (
        <div className="pws-body">
          <div className="pws-transcript" aria-live="polite">
            <div className="pws-bubble customer">
              <span className="pws-bubble-label">You</span>
              {problem}
            </div>
            {(answers.length ? answers : []).map((answer, index) => (
              <div className="pws-bubble customer" key={`${index}-${answer.slice(0, 24)}`}>
                <span className="pws-bubble-label">You</span>
                {answer}
              </div>
            ))}
            <div className={`pws-bubble assistant ${helpful ? "" : "fallback"}`}>
              <span className="pws-bubble-label">
                {helpful ? "AI support" : triage.aiStatus === "disabled" ? "Support (AI off)" : "Support"}
              </span>
              {triage.customerReply}
            </div>
          </div>

          {stepInProgress && troubleshooting?.currentStep && (
            <div className="pws-step-card">
              <div className="pws-step-card-head">
                <span>
                  Step {troubleshooting.currentStep.index + 1} of {troubleshooting.currentStep.total}
                </span>
                <strong>{troubleshooting.currentStep.title}</strong>
              </div>
              <p>{troubleshooting.currentStep.action}</p>
              <div className="pws-actions-row">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => sendStepOutcome("resolved")}
                  disabled={triageBusy}
                >
                  {triageBusy ? <LoaderCircle className="spin" size={16} /> : <CheckCircle2 size={16} />}
                  Yes, it solved it
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => sendStepOutcome("not_resolved")}
                  disabled={triageBusy}
                >
                  No, still not working
                </button>
              </div>
              <p className="pws-step-note">
                Stop if you smell smoke or see sparks. Do not open the product or touch mains wiring.
              </p>
            </div>
          )}

          {troubleshootingResolved && (
            <div className="pws-banner success">
              <CheckCircle2 size={20} />
              <div>
                <strong>Problem resolved</strong>
                <p>
                  No appointment is needed. If the same problem returns, start a new support chat from
                  this page.
                </p>
              </div>
            </div>
          )}

          {troubleshooting?.status === "exhausted" && (
            <div className="pws-banner neutral">
              <Wrench size={20} />
              <div>
                <strong>Safe checks completed</strong>
                <p>
                  The suggested steps did not fix the problem. Choose a visit date below and the shop
                  will inspect the product.
                </p>
              </div>
            </div>
          )}

          {triage.safetyFlag && (
            <div className="pws-banner danger">
              <ShieldAlert size={20} />
              <div>
                <strong>Safety first</strong>
                <p>
                  Stop using the product and unplug it. If there is smoke, sparks, a swollen battery
                  or any electric-shock risk, seek professional inspection immediately.
                </p>
              </div>
            </div>
          )}

          {triage.possibleCauses?.length > 0 && (
            <div className="pws-causes">
              <div className="pws-causes-head">
                <strong>Possible causes</strong>
                <span>AI-generated hypotheses; not a diagnosis or warranty decision.</span>
              </div>
              <ul>
                {triage.possibleCauses.map((cause, index) => (
                  <li key={`${cause.text}-${index}`}>
                    <span>{cause.text}</span>
                    <em>{cause.confidence} confidence</em>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="pws-disclaimer">
            This chat does not decide warranty, return, refund or repair eligibility. The shop
            inspects the product when you visit.
          </p>

          {!stepInProgress && !troubleshootingResolved && (
            <div className="pws-decision">
              <strong>
                {troubleshooting?.status === "exhausted" || appointmentRequired
                  ? "The safe checks did not fix it. Would you like to bring this product to the shop?"
                  : "Would you like to bring this product to the shop for an inspection?"}
              </strong>
              {decision === "no" ? (
                <div className="pws-decision-no">
                  <p>
                    No appointment was created. You can keep describing the problem below, or choose a
                    visit date whenever you are ready.
                  </p>
                  <button type="button" className="primary-button" onClick={goToDates} disabled={triageBusy}>
                    <CalendarDays size={16} /> Choose a visit date
                  </button>
                </div>
              ) : (
                <div className="pws-actions-row">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => {
                      setDecision("yes");
                      goToDates();
                    }}
                    disabled={triageBusy}
                  >
                    <CalendarDays size={16} /> Yes, book a visit
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setDecision("no")}
                    disabled={triageBusy}
                  >
                    No, keep helping me
                  </button>
                </div>
              )}
            </div>
          )}

          {!stepInProgress && !troubleshootingResolved && turnsLeft > 0 && (
            <form className="pws-followup" onSubmit={sendAnswer}>
              <label className="pws-field">
                <span>{triage.followUpQuestion || "Anything else about the problem?"}</span>
                <input
                  value={answerDraft}
                  onChange={(event) => setAnswerDraft(event.target.value.slice(0, 500))}
                  placeholder="Type your answer or ask a question"
                  maxLength={500}
                />
              </label>
              <button type="submit" className="secondary-button" disabled={triageBusy || !answerDraft.trim()}>
                {triageBusy ? <LoaderCircle className="spin" size={16} /> : null} Send answer
              </button>
              <span className="pws-turns">{turnsLeft} AI question{turnsLeft === 1 ? "" : "s"} left</span>
            </form>
          )}

          {triageError && <p className="pws-inline-error">{triageError}</p>}

          <div className="pws-actions-row">
            <button type="button" className="text-button" onClick={() => setStep("problem")} disabled={triageBusy}>
              <ChevronLeft size={14} /> Edit problem
            </button>
          </div>
        </div>
      )}

      {step === "date" && (
        <div className="pws-body">
          {availabilityBusy && (
            <div className="pws-loading">
              <LoaderCircle className="spin" size={22} />
              <span>Checking available dates…</span>
            </div>
          )}
          {!availabilityBusy && availabilityError && (
            <div className="pws-banner neutral">
              <AlertTriangle size={20} />
              <div>
                <strong>Could not load dates</strong>
                <p>{availabilityError}</p>
              </div>
            </div>
          )}
          {!availabilityBusy && !availabilityError && availability && (
            <>
              {availability.previousExpiredAppointment && (
                <div className="pws-banner expired">
                  <Clock3 size={20} />
                  <div>
                    <strong>Your previous appointment expired</strong>
                    <p>
                      The visit on {formatDateKey(availability.previousExpiredAppointment.serviceDate)} was
                      not attended on that day, so it expired. You can choose a new date and book again.
                    </p>
                  </div>
                </div>
              )}
              {!availability.scheduleConfigured && (
                <div className="pws-banner neutral">
                  <Clock3 size={20} />
                  <div>
                    <strong>Online booking is not open yet</strong>
                    <p>
                      This shop has not published appointment days. Please contact the shop
                      directly.
                    </p>
                  </div>
                </div>
              )}
              {availability.scheduleConfigured && availability.availableDates.length === 0 && (
                <div className="pws-banner neutral">
                  <CalendarDays size={20} />
                  <div>
                    <strong>No appointment slots available</strong>
                    <p>
                      Every open date in the next {config.horizonDays || 60} days is either fully
                      booked or closed. Walk-in return is still available at the shop.
                    </p>
                  </div>
                </div>
              )}
              {availability.scheduleConfigured && availability.availableDates.length > 0 && (
                <>
                  <div className="pws-date-head">
                    <span>Pick a day — you may arrive any time.</span>
                    <strong>
                      Up to {availability.dailyAppointmentLimit || 30} appointments per day
                    </strong>
                  </div>
                  <div className="pws-dates">
                    {availability.availableDates.map((key) => {
                      const parts = shortDateKey(key);
                      const slot = (availability.dateAvailability || []).find((entry) => entry.date === key);
                      return (
                        <button
                          key={key}
                          type="button"
                          className="pws-date-chip"
                          onClick={() => chooseDate(key)}
                          aria-label={`${formatDateKey(key)}${slot ? `, ${slot.remaining} slots left` : ""}`}
                        >
                          <span>{parts.weekday}</span>
                          <strong>{parts.day}</strong>
                          <em>{parts.month}</em>
                          {slot && (
                            <small className="pws-date-slots">
                              {slot.remaining} slot{slot.remaining === 1 ? "" : "s"} left
                            </small>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}
          <div className="pws-actions-row">
            <button
              type="button"
              className="secondary-button"
              onClick={loadAvailability}
              disabled={availabilityBusy}
            >
              Refresh dates
            </button>
            <button type="button" className="text-button" onClick={() => setStep("problem")}>
              <ChevronLeft size={14} /> Back to problem
            </button>
          </div>
        </div>
      )}

      {step === "phone" && (
        <div className="pws-body">
          <div className="pws-selected-date">
            <CalendarDays size={18} />
            <div>
              <span>Visit date</span>
              <strong>{formatDateKey(serviceDate)}</strong>
            </div>
            <button type="button" className="text-button" onClick={goToDates}>
              Change
            </button>
          </div>
          <form className="pws-phone-form" onSubmit={submitBooking}>
            <label className="pws-field">
              <span>
                <Phone size={14} /> Mobile number for this shop
              </span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="01712345678"
                inputMode="tel"
                autoComplete="tel"
                maxLength={20}
              />
            </label>
            <p className="pws-field-hint">
              This number is not verified and no OTP is sent. It is visible only to this shop and
              is never linked to saved customer records.
            </p>
            {phoneError && <p className="pws-inline-error">{phoneError}</p>}
            {submitError && <p className="pws-inline-error">{submitError}</p>}
            {renderSubmitChallenge()}
            <div className="pws-actions-row">
              <button
                type="submit"
                className="primary-button"
                disabled={submitBusy || (needsChallenge && !submitChallenge)}
              >
                {submitBusy ? <LoaderCircle className="spin" size={16} /> : <CheckCircle2 size={16} />}
                {submitBusy ? "Booking…" : "Confirm visit"}
              </button>
              <button type="button" className="text-button" onClick={goToDates} disabled={submitBusy}>
                <ChevronLeft size={14} /> Change date
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
