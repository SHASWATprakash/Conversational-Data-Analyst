import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createDatabase } from "../db.js";
import { seedDatabase } from "../../db/seed.js";

describe("POST /api/chat", () => {
  let database: Database.Database;
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    database = createDatabase(":memory:");
    seedDatabase(database);
    server = createApp(database).listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    database.close();
  });

  it("returns data and an audit trace for a supported banking question", async () => {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Show monthly onboarding applications by customer segment" }),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      visualizationType: "line",
      audit: {
        routedTables: ["onboarding_applications"],
        retryCount: 0,
        terminationReason: "executed",
      },
    });
    expect(body).toHaveProperty("answer");
    expect(body).toHaveProperty("data");
    const audit = (body as { audit: { validatedSql: unknown; executionTimeMs: unknown } }).audit;
    expect(audit.validatedSql).toContain("LIMIT 100");
    expect(typeof audit.executionTimeMs).toBe("number");
    expect((body as { data: unknown[] }).data.length).toBeGreaterThan(0);
  });

  it("returns a safe structured error for an unsupported question", async () => {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "What is the weather in Mumbai?" }),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(422);
    expect(body).toMatchObject({
      error: {
        code: "INVALID_QUESTION",
        audit: {
          routedTables: [],
          validatedSql: null,
          retryCount: 0,
          terminationReason: "invalid_question",
        },
      },
    });
    expect(JSON.stringify(body)).not.toContain("stack");
  });

  it("returns a structured error for an incomplete banking question", async () => {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Show onboarding applications" }),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(422);
    expect(body).toMatchObject({
      error: {
        code: "AMBIGUOUS_QUESTION",
        audit: { terminationReason: "invalid_question" },
      },
    });
  });
});
