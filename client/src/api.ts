import type { ApiFailure, AuditTrace, ChatSuccess, VisualizationType } from "./types";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "";
const visualizations = new Set<VisualizationType>(["text", "kpi", "table", "bar", "line"]);
const terminationReasons = new Set([
  "executed",
  "blocked_by_guardrail",
  "invalid_question",
]);

export class ChatRequestError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly audit?: AuditTrace,
  ) {
    super(message);
    this.name = "ChatRequestError";
  }
}

export async function sendQuestion(question: string): Promise<ChatSuccess> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
  } catch {
    throw new ChatRequestError(
      "Could not reach the analytics service. Check that the server is running and try again.",
      "NETWORK_ERROR",
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ChatRequestError("The analytics service returned an unreadable response.", "INVALID_RESPONSE");
  }

  if (!response.ok) {
    const failure = readApiFailure(body);
    throw new ChatRequestError(
      failure?.message ?? "The analytics request could not be completed.",
      failure?.code ?? `HTTP_${response.status}`,
      failure?.audit,
    );
  }
  if (!isChatSuccess(body)) {
    throw new ChatRequestError("The analytics service returned an unexpected response.", "INVALID_RESPONSE");
  }
  return body;
}

function readApiFailure(value: unknown): ApiFailure | undefined {
  if (!isRecord(value) || !isRecord(value.error)) return undefined;
  const { code, message, audit } = value.error;
  if (typeof code !== "string" || typeof message !== "string") return undefined;
  return {
    code,
    message,
    ...(isAuditTrace(audit) ? { audit } : {}),
  };
}

function isChatSuccess(value: unknown): value is ChatSuccess {
  if (
    !isRecord(value) ||
    typeof value.answer !== "string" ||
    typeof value.visualizationType !== "string" ||
    !visualizations.has(value.visualizationType as VisualizationType) ||
    !Array.isArray(value.data) ||
    !value.data.every(isRecord) ||
    !isAuditTrace(value.audit)
  ) {
    return false;
  }
  if (value.proposedAction === undefined) return true;
  return (
    isRecord(value.proposedAction) &&
    typeof value.proposedAction.description === "string" &&
    value.proposedAction.executed === false &&
    value.proposedAction.confirmationRequired === true
  );
}

function isAuditTrace(value: unknown): value is AuditTrace {
  return (
    isRecord(value) &&
    Array.isArray(value.routedTables) &&
    value.routedTables.every((table) => typeof table === "string") &&
    (typeof value.validatedSql === "string" || value.validatedSql === null) &&
    typeof value.retryCount === "number" &&
    terminationReasons.has(String(value.terminationReason)) &&
    typeof value.executionTimeMs === "number"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
