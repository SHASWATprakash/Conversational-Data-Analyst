import type Database from "better-sqlite3";
import type { AuditTrace, ChatSuccess, ProposedAction } from "./contracts.js";
import type { QueryPlan } from "./planner.js";

export interface ExplainerInput {
  database: Database.Database;
  plan: QueryPlan;
  validatedSql: string;
}

export type ExplainerOutput = ChatSuccess;

export const ExplainerAgent = {
  role: "Explainer",
  goal: "Safely execute validated SQL and explain its results with a traceable, non-executing follow-up proposal.",
  input: "A validated query plan and an open SQLite database.",
  output: "A concise answer, visualization data, audit trace, and optional confirmation-gated proposed action.",
} as const;

export function explainQuery({
  database,
  plan,
  validatedSql,
}: ExplainerInput): ExplainerOutput {
  const startedAt = process.hrtime.bigint();
  const data = database.prepare(validatedSql).all().map(toDataRow);
  const executionTimeMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
  const audit: AuditTrace = {
    routedTables: [...plan.tables],
    validatedSql,
    retryCount: 0,
    terminationReason: "executed",
    executionTimeMs: Number(executionTimeMs.toFixed(3)),
  };

  const result: ChatSuccess = {
    answer: summarize(plan, data),
    visualizationType: plan.visualizationType,
    data,
    audit,
  };
  const proposedAction = getProposedAction(plan, data);
  if (proposedAction) result.proposedAction = proposedAction;
  return result;
}

function toDataRow(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Query returned an unexpected row format.");
  }
  return value as Record<string, unknown>;
}

function summarize(plan: QueryPlan, data: Array<Record<string, unknown>>): string {
  switch (plan.kind) {
    case "monthly_onboarding":
      return `Found ${data.length} monthly onboarding totals split by customer segment.`;
    case "branch_rejection_rate": {
      const highest = data[0];
      if (!highest) return "No branch onboarding applications were found.";
      return `${stringValue(highest.branch_name)} has the highest rejection rate at ${numberValue(highest.rejection_rate_percent).toFixed(2)}%.`;
    }
    case "segment_volumes": {
      const totals = data
        .map((row) => `${stringValue(row.segment)}: ${numberValue(row.applications_count)} applications`)
        .join("; ");
      return totals ? `Onboarding volumes by segment — ${totals}.` : "No onboarding applications were found.";
    }
    case "top_customer_transactions": {
      const top = data[0];
      if (!top) return "No completed customer transactions were found.";
      return `Top customer: ${stringValue(top.full_name)} with ${formatInr(numberValue(top.transaction_value_inr))} in completed transactions.`;
    }
  }
}

function getProposedAction(
  plan: QueryPlan,
  data: Array<Record<string, unknown>>,
): ProposedAction | undefined {
  if (plan.kind !== "branch_rejection_rate" || data.length === 0) return undefined;
  const branch = data[0];
  if (!branch) return undefined;
  return {
    description: `Review onboarding rejection reasons for ${stringValue(branch.branch_name)}.`,
    executed: false,
    confirmationRequired: true,
  };
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function numberValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "Unknown";
}
