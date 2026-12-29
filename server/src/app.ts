import express, {
  type ErrorRequestHandler,
  type Express,
  type Request,
  type Response,
} from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import type { ApiError, AuditTrace } from "./pipeline/contracts.js";
import { explainQuery } from "./pipeline/explainer.js";
import { planQuestion } from "./pipeline/planner.js";
import { validateQuery } from "./pipeline/validator.js";

const chatRequestSchema = z.object({
  question: z.string().trim().min(3).max(500),
});

const schemaMetadata = [
  {
    name: "branches",
    columns: ["id", "branch_code", "name", "city", "region"],
  },
  {
    name: "customers",
    columns: ["id", "customer_code", "full_name", "branch_id", "segment"],
  },
  {
    name: "onboarding_applications",
    columns: ["id", "branch_id", "segment", "status", "rejection_reason", "submitted_at"],
  },
  {
    name: "transactions",
    columns: ["id", "customer_id", "amount_inr", "txn_type", "status", "occurred_at"],
  },
] as const;

export function createApp(database: Database.Database): Express {
  const app = express();
  const allowedOrigin = process.env.CLIENT_ORIGIN ?? "http://localhost:5173";

  app.use((request, response, next) => {
    if (request.headers.origin === allowedOrigin) {
      response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
      response.setHeader("Vary", "Origin");
    }
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (request.method === "OPTIONS") {
      response.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.json({ limit: "16kb" }));

  app.get("/api/health", (_request, response) => {
    response.json({ status: database.open ? "ok" : "unavailable" });
  });

  app.get("/api/schema", (_request, response) => {
    response.json({ tables: schemaMetadata });
  });

  app.post("/api/chat", (request, response) => {
    const parsed = chatRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({
        error: {
          code: "INVALID_REQUEST",
          message: "Provide a question between 3 and 500 characters.",
        },
      } satisfies ApiError);
      return;
    }

    const planning = planQuestion({ question: parsed.data.question });
    if (planning.status === "invalid_question") {
      const audit = emptyAudit("invalid_question");
      response.status(422).json({
        error: {
          code: "INVALID_QUESTION",
          message: "This question is outside the supported banking analytics queries.",
          audit,
        },
      } satisfies ApiError);
      return;
    }
    if (planning.status === "ambiguous_question") {
      const audit = emptyAudit("invalid_question");
      response.status(422).json({
        error: {
          code: "AMBIGUOUS_QUESTION",
          message: "Please specify one supported banking report, such as monthly onboarding, branch rejection rates, segment volumes, or top transaction customers.",
          audit,
        },
      } satisfies ApiError);
      return;
    }

    const { plan } = planning;
    const validation = validateQuery({ sql: plan.sql, routedTables: plan.tables });
    if (!validation.valid) {
      const audit = emptyAudit("blocked_by_guardrail", plan.tables);
      response.status(400).json({
        error: {
          code: "GUARDRAIL_REJECTION",
          message: "The generated query did not pass the read-only safety checks.",
          audit,
        },
      } satisfies ApiError);
      return;
    }

    try {
      response.json(explainQuery({ database, plan, validatedSql: validation.sql }));
    } catch {
      response.status(500).json({
        error: {
          code: "QUERY_EXECUTION_FAILED",
          message: "The analytics query could not be completed.",
        },
      } satisfies ApiError);
    }
  });

  app.use((_request: Request, response: Response) => {
    response.status(404).json({
      error: { code: "NOT_FOUND", message: "The requested API route was not found." },
    } satisfies ApiError);
  });

  const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
    const requestError = asRequestError(error);
    const tooLarge = requestError.status === 413;
    response.status(tooLarge ? 413 : 400).json({
      error: {
        code: tooLarge ? "REQUEST_TOO_LARGE" : "INVALID_JSON",
        message: tooLarge
          ? "The request body exceeds the 16 KB limit."
          : "The request body must contain valid JSON.",
      },
    } satisfies ApiError);
  };
  app.use(errorHandler);

  return app;
}

function emptyAudit(
  terminationReason: AuditTrace["terminationReason"],
  routedTables: readonly string[] = [],
): AuditTrace {
  return {
    routedTables: [...routedTables],
    validatedSql: null,
    retryCount: 0,
    terminationReason,
    executionTimeMs: 0,
  };
}

function asRequestError(error: unknown): { status?: number } {
  if (typeof error !== "object" || error === null || !("status" in error)) return {};
  const status = error.status;
  return typeof status === "number" ? { status } : {};
}
