import Database from "better-sqlite3";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const schemaPath = fileURLToPath(new URL("../db/schema.sql", import.meta.url));

export function createDatabase(dbPath: string): Database.Database {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  }

  const database = new Database(dbPath);
  database.pragma("foreign_keys = ON");
  database.exec(readFileSync(schemaPath, "utf8"));
  return database;
}

export function getDatabase(): Database.Database {
  const dbPath = process.env.DB_PATH ?? "./data/banking.sqlite";
  return createDatabase(dbPath);
}
