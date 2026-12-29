import type { ChatSuccess } from "../types";
import { DataTable, ResultView } from "./ResultView";

interface AssistantMessageProps {
  answer: string;
  result?: ChatSuccess;
  error?: string;
  errorCode?: string;
  audit?: ChatSuccess["audit"];
  loading?: boolean;
  copiedControl?: string;
  copyError?: string;
  onCopy: (kind: "answer" | "csv" | "json") => void;
}

export function AssistantMessage({
  answer,
  result,
  error,
  errorCode,
  audit,
  loading,
  copiedControl,
  copyError,
  onCopy,
}: AssistantMessageProps) {
  return (
    <article className="message assistant-message">
      <div className="assistant-avatar" aria-hidden="true">A</div>
      <div className="message-content">
        {loading ? (
          <div className="loading-answer" role="status" aria-label="Analyzing question">
            <span />
            <span />
            <span />
            <span className="loading-label">Checking banking data…</span>
          </div>
        ) : (
          <>
            {error ? (
              <div className="error-banner" role="alert">
                <span className="error-mark" aria-hidden="true">!</span>
                <div>
                  <strong>{friendlyErrorTitle(errorCode)}</strong>
                  <p>{error}</p>
                </div>
              </div>
            ) : (
              <p className="answer-text">{answer}</p>
            )}
            {result && (
              <>
                {result.visualizationType !== "text" && (
                  <section className="result-panel" aria-label="Query results">
                    <div className="result-panel-heading">
                      <span>Results</span>
                      <span className="result-count">{result.data.length} rows</span>
                    </div>
                    <ResultView result={result} />
                  </section>
                )}
                {result.proposedAction && (
                  <aside className="proposed-action">
                    <div className="proposal-icon" aria-hidden="true">i</div>
                    <div>
                      <strong>Suggested follow-up · not executed</strong>
                      <p>{result.proposedAction.description}</p>
                      <small>Requires your explicit confirmation before any action.</small>
                    </div>
                  </aside>
                )}
              </>
            )}
            {error && audit && <AuditPanel audit={audit} />}
            {result && (
              <>
                <div className="copy-controls" aria-label="Copy result">
                  <CopyButton kind="answer" label="Copy answer" copiedControl={copiedControl} onCopy={onCopy} />
                  <CopyButton kind="csv" label="Copy CSV" copiedControl={copiedControl} onCopy={onCopy} />
                  <CopyButton kind="json" label="Copy JSON" copiedControl={copiedControl} onCopy={onCopy} />
                </div>
                {copyError && <p className="copy-error" role="status">{copyError}</p>}
                <AuditPanel audit={result.audit} />
              </>
            )}
          </>
        )}
      </div>
    </article>
  );
}

function CopyButton({
  kind,
  label,
  copiedControl,
  onCopy,
}: {
  kind: "answer" | "csv" | "json";
  label: string;
  copiedControl?: string;
  onCopy: (kind: "answer" | "csv" | "json") => void;
}) {
  return (
    <button className="copy-button" type="button" onClick={() => onCopy(kind)}>
      <CopyIcon />
      {copiedControl === kind ? "Copied!" : label}
    </button>
  );
}

function AuditPanel({ audit }: { audit: ChatSuccess["audit"] }) {
  return (
    <details className="audit-panel">
      <summary>
        <span className="audit-icon" aria-hidden="true">⌁</span>
        Audit &amp; SQL Trace
        <span className={`audit-status audit-status-${audit.terminationReason}`}>
          {audit.terminationReason.replaceAll("_", " ")}
        </span>
      </summary>
      <div className="audit-content">
        <div className="audit-facts">
          <div>
            <span>Routed tables</span>
            <strong>{audit.routedTables.length > 0 ? audit.routedTables.join(", ") : "None"}</strong>
          </div>
          <div>
            <span>Retries</span>
            <strong>{audit.retryCount}</strong>
          </div>
          <div>
            <span>Execution time</span>
            <strong>{audit.executionTimeMs.toFixed(2)} ms</strong>
          </div>
        </div>
        <div className="sql-block">
          <span>Validated SQL</span>
          <pre>{audit.validatedSql ?? "No query was executed."}</pre>
        </div>
      </div>
    </details>
  );
}

function friendlyErrorTitle(code?: string): string {
  switch (code) {
    case "INVALID_QUESTION":
    case "AMBIGUOUS_QUESTION":
      return "Try a supported banking question";
    case "GUARDRAIL_REJECTION":
      return "Query blocked by safety checks";
    case "NETWORK_ERROR":
      return "Analytics service unavailable";
    default:
      return "We couldn't complete that request";
  }
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="5.25" y="2.25" width="8" height="10" rx="1.5" />
      <path d="M10.75 13.75h-6a1.5 1.5 0 0 1-1.5-1.5v-8" />
    </svg>
  );
}
