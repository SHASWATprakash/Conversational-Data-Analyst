import { afterEach, describe, expect, it } from "vitest";
import { createDatabase } from "../db.js";
import { seedDatabase } from "../../db/seed.js";
import type Database from "better-sqlite3";

describe("banking database seed", () => {
  let database: Database.Database | undefined;

  afterEach(() => {
    database?.close();
    database = undefined;
  });

  it("creates the expected schema and includes both customer segments", () => {
    database = createDatabase(":memory:");
    seedDatabase(database);

    const tableNames = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => (row as { name: string }).name);
    expect(tableNames).toEqual([
      "branches",
      "customers",
      "onboarding_applications",
      "transactions",
    ]);

    const segments = database
      .prepare("SELECT DISTINCT segment FROM customers ORDER BY segment")
      .all()
      .map((row) => (row as { segment: string }).segment);
    expect(segments).toEqual(["retail", "sme"]);
  });

  it("can be re-seeded without duplicating rows", () => {
    database = createDatabase(":memory:");
    seedDatabase(database);
    const countsBefore = getRowCounts(database);

    seedDatabase(database);

    expect(getRowCounts(database)).toEqual(countsBefore);
    expect(countsBefore).toEqual({
      branches: 6,
      customers: 12,
      onboarding_applications: 96,
      transactions: 288,
    });
  });
});

function getRowCounts(database: Database.Database): Record<string, number> {
  const tables = ["branches", "customers", "onboarding_applications", "transactions"];
  return Object.fromEntries(
    tables.map((table) => {
      const row = database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as {
        count: number;
      };
      return [table, row.count];
    }),
  );
}
