# Conversational Data Analyst

A full-stack TypeScript application where users ask natural-language banking questions and receive structured answers, KPI cards, tables, bar/line charts, and a transparent SQL audit trace—backed by a local SQLite database with strict read-only guardrails.

## Architecture

```text
React + Vite UI (client/)
        │
        │  /api/chat  /api/schema  /api/health
        ▼
Express API (server/src/app.ts)
        │  (Zod validation, CORS, bounded JSON body)
        ▼
┌─────────────────────────────────────────────────────┐
│  3-Stage Guarded NL-to-SQL Pipeline                 │
│                                                     │
│  1. PlannerAgent      (server/src/pipeline/planner.ts)
│     Question → routed tables, query plan, SQL,      │
│     visualizationType                               │
│                                                     │
│  2. GuardrailValidator (server/src/pipeline/validator.ts)
│     Enforces SELECT/WITH only, table allowlist,     │
│     blocks DDL/DML/stacked queries, enforces LIMIT  │
│                                                     │
│  3. ExplainerAgent    (server/src/pipeline/explainer.ts)
│     Runs validated SQL, formats INR (₹) summary,    │
│     emits audit trace & non-executed proposedAction │
└─────────────────────────────────────────────────────┘
        │
        ▼
## Agent Responsibilities & Workflow

Each stage in `server/src/pipeline/` implements a typed contract (`contracts.ts`) with a defined role, goal, input, and output:

| Stage | File | Goal | Output |
| :--- | :--- | :--- | :--- |
| **PlannerAgent** | `server/src/pipeline/planner.ts` | Classify natural-language intent, select relevant tables, generate a deterministic read-only SQL template, and choose the visualization (`text`, `kpi`, `table`, `bar`, or `line`). | Typed query plan, SQL string, routed tables, `visualizationType` |
| **GuardrailValidator** | `server/src/pipeline/validator.ts` | Validate SQL before execution: allow only `SELECT`/`WITH`, enforce table allowlists (`branches`, `customers`, `onboarding_applications`, `transactions`), block `DROP`/`DELETE`/`UPDATE`/`INSERT`/`ALTER`/`PRAGMA`/stacked `;`, and cap `LIMIT`. | Validation result, sanitized SQL, `terminationReason`, `retryCount` |
| **ExplainerAgent** | `server/src/pipeline/explainer.ts` | Execute validated SQL safely, build a plain-English INR (₹) summary, attach the audit trace, and emit optional follow-up suggestions as non-executed proposals. | `answer`, `data`, `audit`, optional `proposedAction` |

### Termination Conditions, Guardrails & Action Boundary

- **Termination conditions**: Pipeline exits cleanly as `executed`, `blocked_by_guardrail`, or `invalid_question` (bounded retry tracking with no unbounded loops).
- **No unrestricted AI SQL**: Raw generated SQL is never executed directly; every query must pass `GuardrailValidator`.
- **Recommendations vs. executable actions**: Follow-up workflow suggestions are returned strictly as non-executed `proposedAction` payloads requiring explicit human confirmation.

## Setup & Commands

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example .env
   ```

3. **Seed the SQLite database**
   ```bash
   npm run seed
   ```
   Seeds deterministic synthetic banking data (January–August 2026):
   - 6 branches
   - 12 customers (`retail` and `sme` segments)
   - 96 onboarding applications
   - 288 transactions

4. **Run the app**
   ```bash
   npm run dev
   ```

5. **Verify (typecheck, build, and automated tests)**
   ```bash
   npm run typecheck
   npm run build
   npm test
   ```
   Includes 13 automated tests across:
   - `server/src/__tests__/seed.test.ts` (schema creation, idempotent re-seeding, segments)
   - `server/src/__tests__/validator.test.ts` (blocking `DROP`, `DELETE`, stacked statements, disallowed tables)
   - `server/src/__tests__/chat.test.ts` (end-to-end API response, audit trace, graceful invalid-question handling)

## Completed Functionality

- Chat UI with 4 suggested banking prompt chips:
  - *Show monthly onboarding applications by customer segment.*
  - *Which branches have the highest rejection rate?*
  - *Compare retail and SME onboarding volumes.*
  - *Show the top five customers by transaction value.*
- Multi-modal result rendering (`text`, `kpi`, `table`, `bar`, `line` charts via Recharts).
- One-click copy controls for answers and tabular/chart data.
- Collapsible **Audit & SQL Trace** panel showing routed tables, validated SQL, `retryCount`, `terminationReason`, and execution time.
- Graceful error handling for invalid/off-topic questions, guardrail rejections, and API errors.

## Assumptions & Known Limitations

- **Deterministic planner**: Uses fixed, parameterized SQL templates rather than a live external LLM API key for predictable, zero-latency execution during a 60-minute screening session.
- **Synthetic dataset**: All branch, customer, application, and transaction records (Jan–Aug 2026, INR) are synthetic.
- **Local database**: SQLite is used for zero-daemon local setup and is not intended for concurrent multi-node writes.

## How This Would Be Productionised

- **Database**: Migrate from SQLite to PostgreSQL with a dedicated read-only analytics replica and query timeouts.
- **LLM Integration**: Plug a structured-output LLM behind `PlannerAgent` while keeping `GuardrailValidator` strictly enforced, paired with an automated NL-to-SQL evaluation suite.
- **Security & Governance**: Add SSO/RBAC, row-level security (RLS) per branch/region, rate limiting, and centralized immutable audit logging.
- **Observability**: Track query latency, guardrail block rates, and unknown-intent rates with OpenTelemetry.

## AI Tooling Disclosure & Personal Decisions

- **AI tools used**: GitHub Copilot (scaffolding, initial React/Express implementation, and unit test generation).
- **Personal architectural decisions**:
  - Used a lean two-folder (`client/` + `server/`) TypeScript layout instead of a heavy monorepo workspace setup.
  - Selected SQLite + a deterministic `PlannerAgent` to guarantee zero-key reliability and clear separation between recommendations (`proposedAction`) and executable actions.
  - Enforced manual Git checkpoints and verified `typecheck`, `build`, and all 13 tests after each stage.