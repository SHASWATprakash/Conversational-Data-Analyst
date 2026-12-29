import type { QueryKind, VisualizationType } from "./contracts.js";

const TABLES = {
  applications: "onboarding_applications",
  branches: "branches",
  customers: "customers",
  transactions: "transactions",
} as const;

export interface QueryPlan {
  kind: QueryKind;
  tables: readonly string[];
  sql: string;
  visualizationType: VisualizationType;
}

export interface PlannerInput {
  question: string;
}

export type PlannerOutput =
  | { status: "planned"; plan: QueryPlan }
  | { status: "ambiguous_question" }
  | { status: "invalid_question" };

export const PlannerAgent = {
  role: "Planner",
  goal: "Map banking questions to a fixed, typed, read-only SQL template.",
  input: "A natural-language banking analytics question.",
  output: "A query plan with routed tables, bounded SQL, and a visualization type, or invalid_question.",
} as const;

export function planQuestion({ question }: PlannerInput): PlannerOutput {
  const normalized = question.toLocaleLowerCase("en-IN");
  const has = (pattern: RegExp): boolean => pattern.test(normalized);

  const asksMonthlyOnboarding =
    has(/\b(monthly|month(?:ly)?|monthwise|each month|by month)\b/) &&
    has(/\b(onboard(?:ing)?|application|account opening)\b/);
  const asksBranchRejection =
    has(/\b(branch|branches)\b/) &&
    has(/\b(reject(?:ed|ion)?|declin(?:e|ed|es|ing)|deni(?:ed|al))\b/);
  const asksSegmentVolumes =
    has(/\b(retail|sme|small and medium|small business)\b/) &&
    has(/\b(onboard(?:ing)?|application|volume|compare|comparison|versus|vs)\b/);
  const asksTopCustomerTransactions =
    has(/\b(customer|customers|client|clients)\b/) &&
    has(/\b(transaction|transactions|transacted|transactional|value|amount|spend|spending)\b/) &&
    has(/\b(top|highest|most|rank|ranking|five|5)\b/);
  const matchingIntents = [
    asksMonthlyOnboarding,
    asksBranchRejection,
    asksSegmentVolumes,
    asksTopCustomerTransactions,
  ].filter(Boolean).length;
  if (matchingIntents > 1) return { status: "ambiguous_question" };

  if (asksMonthlyOnboarding) {
    return planned({
      kind: "monthly_onboarding",
      tables: [TABLES.applications],
      visualizationType: "line",
      sql: `SELECT substr(submitted_at, 1, 7) AS month,
                   segment,
                   COUNT(*) AS applications_count
            FROM onboarding_applications
            GROUP BY month, segment
            ORDER BY month, segment
            LIMIT 100`,
    });
  }

  if (asksBranchRejection) {
    return planned({
      kind: "branch_rejection_rate",
      tables: [TABLES.branches, TABLES.applications],
      visualizationType: "bar",
      sql: `SELECT b.branch_code,
                   b.name AS branch_name,
                   b.city,
                   COUNT(a.id) AS applications_count,
                   SUM(CASE WHEN a.status = 'rejected' THEN 1 ELSE 0 END) AS rejected_count,
                   ROUND(
                     100.0 * SUM(CASE WHEN a.status = 'rejected' THEN 1 ELSE 0 END)
                     / NULLIF(COUNT(a.id), 0),
                     2
                   ) AS rejection_rate_percent
            FROM branches AS b
            LEFT JOIN onboarding_applications AS a ON a.branch_id = b.id
            GROUP BY b.id, b.branch_code, b.name, b.city
            ORDER BY rejection_rate_percent DESC, b.branch_code
            LIMIT 100`,
    });
  }

  if (asksSegmentVolumes) {
    return planned({
      kind: "segment_volumes",
      tables: [TABLES.applications],
      visualizationType: "bar",
      sql: `SELECT segment, COUNT(*) AS applications_count
            FROM onboarding_applications
            GROUP BY segment
            ORDER BY segment
            LIMIT 10`,
    });
  }

  if (asksTopCustomerTransactions) {
    return planned({
      kind: "top_customer_transactions",
      tables: [TABLES.customers, TABLES.transactions],
      visualizationType: "table",
      sql: `SELECT c.customer_code,
                   c.full_name,
                   SUM(t.amount_inr) AS transaction_value_inr
            FROM customers AS c
            INNER JOIN transactions AS t ON t.customer_id = c.id
            WHERE t.status = 'completed'
            GROUP BY c.id, c.customer_code, c.full_name
            ORDER BY transaction_value_inr DESC, c.customer_code
            LIMIT 5`,
    });
  }

  if (has(/\b(onboard(?:ing)?|application|branch|branches|retail|sme|customer|transaction)\b/)) {
    return { status: "ambiguous_question" };
  }
  return { status: "invalid_question" };
}

function planned(plan: QueryPlan): PlannerOutput {
  return { status: "planned", plan };
}
