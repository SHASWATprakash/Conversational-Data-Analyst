export type VisualizationType = "text" | "table" | "kpi" | "bar" | "line";

export type QueryKind =
  | "monthly_onboarding"
  | "branch_rejection_rate"
  | "segment_volumes"
  | "top_customer_transactions";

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

export interface ApiError {
  error: {
    code: string;
    message: string;
    audit?: AuditTrace;
  };
}
