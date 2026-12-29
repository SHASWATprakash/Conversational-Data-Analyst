import { describe, expect, it } from "vitest";
import { planQuestion } from "../pipeline/planner.js";
import { validateQuery } from "../pipeline/validator.js";

describe("GuardrailValidator", () => {
  const routedTables = ["onboarding_applications"];

  it.each([
    ["DROP", "DROP TABLE branches"],
    ["DELETE", "DELETE FROM branches WHERE id = 1"],
    ["stacked statements", "SELECT * FROM onboarding_applications LIMIT 5; SELECT 1"],
    ["disallowed tables", "SELECT * FROM secrets LIMIT 5"],
    ["disallowed joined tables", "SELECT a.id FROM onboarding_applications AS a JOIN secrets AS s ON 1 = 1 LIMIT 5"],
  ])("blocks %s", (_label, sql) => {
    expect(validateQuery({ sql, routedTables })).toMatchObject({ valid: false });
  });

  it("validates CTE sources without treating table aliases as CTE names", () => {
    expect(validateQuery({
      sql: "WITH recent AS (SELECT * FROM onboarding_applications LIMIT 5) SELECT * FROM recent LIMIT 5",
      routedTables,
    })).toMatchObject({ valid: true });
    expect(validateQuery({
      sql: "WITH recent AS (SELECT * FROM secrets LIMIT 5) SELECT * FROM recent LIMIT 5",
      routedTables,
    })).toMatchObject({ valid: false });
  });

  it("accepts a planner-generated bounded banking query", () => {
    const questions = [
      "Show monthly onboarding applications by customer segment",
      "Which branches have the highest rejection rate?",
      "Compare retail and SME onboarding volumes",
      "Show the top five customers by transaction value",
    ];
    for (const question of questions) {
      const planning = planQuestion({ question });
      expect(planning.status).toBe("planned");
      if (planning.status !== "planned") continue;
      expect(validateQuery({
        sql: planning.plan.sql,
        routedTables: planning.plan.tables,
      })).toMatchObject({ valid: true });
    }
  });

  it("rejects missing and excessive limits", () => {
    expect(validateQuery({
      sql: "SELECT * FROM onboarding_applications",
      routedTables,
    })).toMatchObject({ valid: false });
    expect(validateQuery({
      sql: "SELECT * FROM onboarding_applications LIMIT 1000",
      routedTables,
    })).toMatchObject({ valid: false });
  });
});
