export type VisualizationType = "text" | "kpi" | "table" | "bar" | "line";

export type TerminationReason =
  | "executed"
  | "blocked_by_guardrail"
  | "invalid_question";

export interface AuditTrace {
  routedTables: string[];
  validatedSql: string | null;
  retryCount: number;
  terminationReason: TerminationReason;
  executionTimeMs: number;
}

export interface ProposedAction {
  description: string;
  executed: false;
  confirmationRequired: true;
}

export interface ChatSuccess {
  answer: string;
  visualizationType: VisualizationType;
  data: Array<Record<string, unknown>>;
  audit: AuditTrace;
  proposedAction?: ProposedAction;
}

export interface ApiFailure {
  code: string;
  message: string;
  audit?: AuditTrace;
}
