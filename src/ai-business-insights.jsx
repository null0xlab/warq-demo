import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  LoaderCircle,
  RefreshCcw,
  Sparkles,
  TrendingDown,
  TrendingUp,
  WalletCards,
} from "lucide-react";
import { api } from "./api";
import { rangeDateBounds } from "./report-analytics";
import { useI18n } from "./i18n";
import { useLatestRequest } from "./use-search";
import "./ai-business-insights.css";

const money = (value) =>
  `BDT ${new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(Number(value || 0))}`;

function formatValue(entry) {
  if (entry.unit === "BDT") return money(entry.value);
  if (entry.unit === "percent") return `${Number(entry.value || 0)}%`;
  return new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(Number(entry.value || 0));
}

function comparisonTone(value) {
  if (value == null) return "neutral";
  if (Number(value) > 0) return "up";
  if (Number(value) < 0) return "down";
  return "neutral";
}

function Delta({ entry }) {
  const value = entry.value;
  const tone = comparisonTone(value);
  const Icon = tone === "down" ? TrendingDown : TrendingUp;
  return (
    <div className={`abi-delta ${tone}`}>
      <span>
        <Icon size={14} /> {entry.label.replace(" vs previous equal period", "")}
      </span>
      <strong>{value == null ? "Not comparable" : `${Number(value) > 0 ? "+" : ""}${value}%`}</strong>
    </div>
  );
}

function FactCard({ entry }) {
  return (
    <div className="abi-fact">
      <span>{entry.label}</span>
      <strong>{formatValue(entry)}</strong>
    </div>
  );
}

function reportText(report) {
  const lines = [report.title, "", report.summary, "", "Highlights:"];
  for (const entry of report.highlights) lines.push(`- ${entry.text}`);
  lines.push("", "Recommendations:");
  for (const entry of report.recommendations) lines.push(`- ${entry.text} (${entry.confidence} confidence)`);
  lines.push("", `Period: ${report.periodLabel}. Figures are WarQ backend values.`);
  return lines.join("\n");
}

export function AiBusinessInsights({ range, features = {} }) {
  const { t, lang: appLang } = useI18n();
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [disabled, setDisabled] = useState(false);
  const [report, setReport] = useState(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");
  const [language, setLanguage] = useState(appLang === "bn" ? "bn" : "en");
  const [copied, setCopied] = useState(false);
  const requestRef = useLatestRequest();
  const reportRequestRef = useLatestRequest();

  useEffect(() => {
    setLanguage(appLang === "bn" ? "bn" : "en");
  }, [appLang]);

  const fromDate = useMemo(() => rangeDateBounds(range).fromDate || "", [range]);
  const toDate = useMemo(() => rangeDateBounds(range).toDate || "", [range]);

  const load = async () => {
    const token = requestRef.begin();
    setLoading(true);
    setError("");
    setReportError("");
    try {
      const query = fromDate && toDate ? { fromDate, toDate } : {};
      const value = await api.businessInsights(query);
      if (!requestRef.isCurrent(token)) return;
      setInsights(value);
      setDisabled(false);
    } catch (err) {
      if (!requestRef.isCurrent(token)) return;
      if (err?.code === "permission-denied" || err?.code === "http/403") {
        setDisabled(true);
      } else {
        setError(err?.message || "Insights could not be loaded.");
      }
    } finally {
      if (requestRef.isCurrent(token)) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setReport(null);
  }, [fromDate, toDate]);

  if (disabled) return null;

  const factMap = new Map((insights?.facts || []).map((entry) => [entry.id, entry]));
  const salesFacts = ["sales.units", "sales.revenue", "sales.profit", "sales.returnRate", "sales.returnedUnits", "sales.cost"]
    .map((id) => factMap.get(id))
    .filter(Boolean);
  const customerFacts = ["customers.newBuyers", "customers.repeatBuyers", "customers.repeatShare", "customers.withoutPhone"]
    .map((id) => factMap.get(id))
    .filter(Boolean);
  const warrantyFacts = ["warranty.active", "warranty.expiringSoon"]
    .map((id) => factMap.get(id))
    .filter(Boolean);
  const deltas = (insights?.facts || []).filter((entry) => entry.id.startsWith("compare."));
  const topProducts = insights?.topProducts || [];

  const writeReport = async () => {
    const token = reportRequestRef.begin();
    setReportBusy(true);
    setReportError("");
    try {
      const value = await api.businessReport({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        language,
      });
      if (!reportRequestRef.isCurrent(token)) return;
      setReport(value);
    } catch (err) {
      if (!reportRequestRef.isCurrent(token)) return;
      setReportError(err?.message || "The AI report is unavailable. Deterministic insights are unchanged.");
    } finally {
      if (reportRequestRef.isCurrent(token)) setReportBusy(false);
    }
  };

  const copyReport = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(reportText(report));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const downloadReport = () => {
    if (!report) return;
    const blob = new Blob([reportText(report)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `warq-insights-${report.fromDate}-to-${report.toDate}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="panel abi-panel">
      <div className="abi-head">
        <div>
          <span className="abi-eyebrow">
            <Sparkles size={14} /> BUSINESS INSIGHTS
          </span>
          <h2>{insights?.periodLabel ? `What changed in ${insights.periodLabel}` : "Your period at a glance"}</h2>
          <p>Every figure is calculated by WarQ from your own records. AI never computes numbers.</p>
        </div>
        <button type="button" className="secondary-button abi-refresh" onClick={load} disabled={loading}>
          {loading ? <LoaderCircle className="spin" size={15} /> : <RefreshCcw size={15} />} {t("support.refreshBtn")}
        </button>
      </div>

      {loading && !insights ? (
        <div className="abi-skeleton-grid" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((key) => (
            <div className="abi-skeleton" key={key} />
          ))}
        </div>
      ) : error ? (
        <div className="abi-error">
          <AlertTriangle size={18} />
          <p>{error}</p>
          <button type="button" className="secondary-button" onClick={load}>
            {t("common.retry")}
          </button>
        </div>
      ) : insights ? (
        <>
          <div className="abi-summary">
            <div className="abi-facts">
              {salesFacts.map((entry) => <FactCard key={entry.id} entry={entry} />)}
            </div>
            {deltas.length > 0 && (
              <div className="abi-deltas">
                {deltas.map((entry) => <Delta key={entry.id} entry={entry} />)}
              </div>
            )}
          </div>

          <div className="abi-columns">
            <div className="abi-block">
              <h3>Customers</h3>
              <div className="abi-facts compact">
                {customerFacts.map((entry) => <FactCard key={entry.id} entry={entry} />)}
              </div>
            </div>
            <div className="abi-block">
              <h3>Warranties</h3>
              <div className="abi-facts compact">
                {warrantyFacts.map((entry) => <FactCard key={entry.id} entry={entry} />)}
              </div>
            </div>
            <div className="abi-block">
              <h3>Subscription</h3>
              <dl className="abi-subscription">
                <div>
                  <dt>Status</dt>
                  <dd className="capitalize">{insights.subscription?.status || "inactive"}</dd>
                </div>
                <div>
                  <dt>Plan</dt>
                  <dd>{insights.subscription?.plan || "No active plan"}</dd>
                </div>
                <div>
                  <dt>Access ends</dt>
                  <dd>{insights.subscription?.endsAt ? new Date(insights.subscription.endsAt).toLocaleDateString() : "—"}</dd>
                </div>
              </dl>
            </div>
          </div>

          {topProducts.length > 0 && (
            <div className="abi-block">
              <h3>Top products this period</h3>
              <div className="abi-table-wrap">
                <table className="abi-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Units</th>
                      <th>Revenue</th>
                      <th>Returns</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topProducts.map((product, index) => (
                      <tr key={`${product.productName}-${index}`}>
                        <td>{product.productName}{product.productModel ? ` · ${product.productModel}` : ""}</td>
                        <td>{product.units}</td>
                        <td>{money(product.revenue)}</td>
                        <td>{product.returns}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="abi-block">
            <h3>
              <CalendarClock size={15} /> Warranty expiry alerts
            </h3>
            {insights.alerts?.length ? (
              <ul className="abi-alerts">
                {insights.alerts.map((alert) => (
                  <li key={alert.id}>
                    <span className="abi-alert-dot" />
                    <div>
                      <strong>{alert.title}</strong>
                      <em>{alert.qrCount} product{alert.qrCount === 1 ? "" : "s"} · no customer contact is sent</em>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="abi-muted">No active warranties expire within the alert window.</p>
            )}
          </div>

          {features.reportAi && (
            <div className="abi-report">
              <div className="abi-report-head">
                <div>
                  <h3>
                    <Sparkles size={15} /> AI-written report
                  </h3>
                  <p>Grounded in the facts above. Optional; the cards remain available if the provider is down.</p>
                </div>
                <div className="abi-report-controls">
                  <select value={language} onChange={(event) => setLanguage(event.target.value)} aria-label="Report language">
                    <option value="en">English</option>
                    <option value="bn">বাংলা</option>
                    <option value="banglish">Banglish</option>
                  </select>
                  <button type="button" className="primary-button" onClick={writeReport} disabled={reportBusy}>
                    {reportBusy ? <LoaderCircle className="spin" size={15} /> : <Sparkles size={15} />}
                    {reportBusy ? "Writing…" : report ? "Rewrite report" : "Write report"}
                  </button>
                </div>
              </div>

              {reportError && <p className="abi-inline-error">{reportError}</p>}

              {report && (
                <article className="abi-report-card">
                  <div className="abi-report-title">
                    <h4>{report.title}</h4>
                    <div className="abi-report-actions">
                      <button type="button" className="text-button" onClick={copyReport}>
                        {copied ? <CheckCircle2 size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
                      </button>
                      <button type="button" className="text-button" onClick={downloadReport}>
                        <Download size={14} /> Export
                      </button>
                    </div>
                  </div>
                  <p className="abi-report-summary">{report.summary}</p>
                  {report.highlights?.length > 0 && (
                    <>
                      <h5>Highlights</h5>
                      <ul className="abi-report-list">
                        {report.highlights.map((entry, index) => (
                          <li key={`highlight-${index}`}>{entry.text}</li>
                        ))}
                      </ul>
                    </>
                  )}
                  {report.recommendations?.length > 0 && (
                    <>
                      <h5>Recommendations</h5>
                      <ul className="abi-report-list recommendations">
                        {report.recommendations.map((entry, index) => (
                          <li key={`recommendation-${index}`}>
                            {entry.text}
                            <em>{entry.confidence} confidence</em>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <p className="abi-report-note">
                    <WalletCards size={13} /> AI narrative cites backend fact IDs. It cannot decide warranty,
                    return, pricing or customer-contact actions.
                  </p>
                </article>
              )}
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
