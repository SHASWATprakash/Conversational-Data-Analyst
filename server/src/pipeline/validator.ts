import type { QueryPlan } from "./planner.js";

const ALLOWED_TABLES = new Set([
  "branches",
  "customers",
  "onboarding_applications",
  "transactions",
]);
const FORBIDDEN_KEYWORDS = new Set([
  "alter",
  "attach",
  "delete",
  "detach",
  "drop",
  "insert",
  "pragma",
  "replace",
  "update",
  "vacuum",
]);
const LIMIT_CAP = 100;
const CLAUSE_END = new Set([
  "except",
  "group",
  "having",
  "intersect",
  "limit",
  "order",
  "union",
  "where",
]);

type Token = { kind: "word" | "number" | "symbol"; value: string };

export interface ValidatorInput {
  sql: string;
  routedTables: readonly string[];
}

export type ValidatorOutput =
  | { valid: true; sql: string }
  | { valid: false; reason: string };

export const GuardrailValidator = {
  role: "Guardrail validator",
  goal: "Allow only bounded, single-statement, read-only queries against approved banking tables.",
  input: "Generated SQL and the planner's routed table names.",
  output: "Validated SQL, or a guardrail rejection reason.",
} as const;

export function validateQuery({ sql, routedTables }: ValidatorInput): ValidatorOutput {
  const tokens = tokenize(sql);
  const firstToken = tokens[0]?.value.toLocaleLowerCase("en-US");
  if (firstToken !== "select" && firstToken !== "with") {
    return rejected("Only SELECT or WITH queries are allowed.");
  }
  if (tokens.some((token) => token.value === ";")) {
    return rejected("Multiple or terminated SQL statements are not allowed.");
  }

  const cteResult = firstToken === "with" ? parseCteNames(tokens) : { names: new Set<string>() };
  if ("reason" in cteResult) return rejected(cteResult.reason);

  const words = tokens
    .filter((token) => token.kind === "word")
    .map((token) => token.value.toLocaleLowerCase("en-US"));
  if (words.some((word) => FORBIDDEN_KEYWORDS.has(word))) {
    return rejected("The query contains a prohibited SQL operation.");
  }

  if (routedTables.length === 0 || routedTables.some((table) => !ALLOWED_TABLES.has(table))) {
    return rejected("The plan references a table outside the approved banking dataset.");
  }

  const sourceResult = validateSources(tokens, routedTables, cteResult.names);
  if (sourceResult !== null) {
    return rejected(sourceResult);
  }

  const limits = tokens
    .flatMap((token, index) =>
      token.kind === "word" && token.value.toLocaleLowerCase("en-US") === "limit"
        ? [tokens[index + 1]]
        : [],
    );
  if (
    limits.length === 0 ||
    limits.some(
      (limit) =>
        limit?.kind !== "number" ||
        !/^\d+$/.test(limit.value) ||
        Number(limit.value) < 1 ||
        Number(limit.value) > LIMIT_CAP,
    )
  ) {
    return rejected(`Every query must use an integer LIMIT between 1 and ${LIMIT_CAP}.`);
  }

  return { valid: true, sql: sql.trim() };
}

function validateSources(
  tokens: Token[],
  routedTables: readonly string[],
  cteNames: ReadonlySet<string>,
): string | null {
  const routed = new Set(routedTables);

  const actualTables = new Set<string>();
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (
      token?.kind !== "word" ||
      !["from", "join"].includes(token.value.toLocaleLowerCase("en-US"))
    ) {
      continue;
    }

    const source = tokens[index + 1];
    if (source?.kind !== "word") {
      return "Derived or table-valued sources are not allowed.";
    }
    const table = source.value.toLocaleLowerCase("en-US");
    if (ALLOWED_TABLES.has(table)) {
      actualTables.add(table);
      if (!routed.has(table)) {
        return "The query reads a table not declared by the planner.";
      }
    } else if (!cteNames.has(table)) {
      return `The query references a disallowed table: ${source.value}.`;
    }
  }

  for (let index = 0; index < tokens.length; index += 1) {
    if (tokens[index]?.kind !== "word" || tokens[index]?.value.toLocaleLowerCase("en-US") !== "from") {
      continue;
    }
    let depth = 0;
    for (let cursor = index + 1; cursor < tokens.length; cursor += 1) {
      const token = tokens[cursor];
      if (!token) continue;
      if (token.value === "(") depth += 1;
      if (token.value === ")") {
        if (depth === 0) break;
        depth -= 1;
      }
      if (depth !== 0) continue;
      if (token.kind === "word" && CLAUSE_END.has(token.value.toLocaleLowerCase("en-US"))) break;
      if (token.value === ",") {
        const nextSource = tokens[cursor + 1];
        if (
          nextSource?.kind !== "word" ||
          (!ALLOWED_TABLES.has(nextSource.value.toLocaleLowerCase("en-US")) &&
            !cteNames.has(nextSource.value.toLocaleLowerCase("en-US")))
        ) {
          return "Comma-separated sources must use approved banking tables.";
        }
      }
    }
  }

  if (actualTables.size === 0) {
    return "The query must read at least one approved banking table.";
  }
  return null;
}

function parseCteNames(tokens: Token[]):
  | { names: Set<string> }
  | { reason: string } {
  const names = new Set<string>();
  let cursor = 1;
  if (tokens[cursor]?.value.toLocaleLowerCase("en-US") === "recursive") cursor += 1;

  while (cursor < tokens.length) {
    const name = tokens[cursor];
    if (name?.kind !== "word") return { reason: "The WITH clause is malformed." };
    names.add(name.value.toLocaleLowerCase("en-US"));
    cursor += 1;

    if (tokens[cursor]?.value === "(") {
      const next = afterParenthesized(tokens, cursor);
      if (next === null) return { reason: "The WITH clause is malformed." };
      cursor = next;
    }
    if (tokens[cursor]?.value.toLocaleLowerCase("en-US") !== "as") {
      return { reason: "The WITH clause is malformed." };
    }
    cursor += 1;
    if (
      tokens[cursor]?.value.toLocaleLowerCase("en-US") === "not" &&
      tokens[cursor + 1]?.value.toLocaleLowerCase("en-US") === "materialized"
    ) {
      cursor += 2;
    } else if (tokens[cursor]?.value.toLocaleLowerCase("en-US") === "materialized") {
      cursor += 1;
    }
    if (tokens[cursor]?.value !== "(") return { reason: "The WITH clause is malformed." };
    const afterQuery = afterParenthesized(tokens, cursor);
    if (afterQuery === null) return { reason: "The WITH clause is malformed." };
    cursor = afterQuery;

    if (tokens[cursor]?.value === ",") {
      cursor += 1;
      continue;
    }
    if (tokens[cursor]?.value.toLocaleLowerCase("en-US") !== "select") {
      return { reason: "WITH queries must end with a SELECT statement." };
    }
    return { names };
  }
  return { reason: "The WITH clause is malformed." };
}

function afterParenthesized(tokens: Token[], start: number): number | null {
  let depth = 0;
  for (let index = start; index < tokens.length; index += 1) {
    if (tokens[index]?.value === "(") depth += 1;
    if (tokens[index]?.value === ")") {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }
  return null;
}

function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < sql.length) {
    const character = sql[index] ?? "";
    if (/\s/.test(character)) {
      index += 1;
      continue;
    }
    if (sql.startsWith("--", index)) {
      const end = sql.indexOf("\n", index + 2);
      index = end === -1 ? sql.length : end + 1;
      continue;
    }
    if (sql.startsWith("/*", index)) {
      const end = sql.indexOf("*/", index + 2);
      if (end === -1) return [{ kind: "symbol", value: "/*" }];
      index = end + 2;
      continue;
    }
    if (character === "'" || character === '"' || character === "`" || character === "[") {
      const closing = character === "[" ? "]" : character;
      index += 1;
      let identifier = "";
      while (index < sql.length) {
        if (sql[index] === closing) {
          if (sql[index + 1] === closing && closing !== "]") {
            identifier += closing;
            index += 2;
            continue;
          }
          index += 1;
          break;
        }
        if (character !== "'") identifier += sql[index];
        index += 1;
      }
      if (character !== "'") tokens.push({ kind: "word", value: identifier });
      continue;
    }
    if (/[A-Za-z_]/.test(character)) {
      const start = index;
      index += 1;
      while (index < sql.length && /[A-Za-z0-9_$]/.test(sql[index] ?? "")) index += 1;
      tokens.push({ kind: "word", value: sql.slice(start, index) });
      continue;
    }
    if (/\d/.test(character)) {
      const start = index;
      index += 1;
      while (index < sql.length && /[\d.]/.test(sql[index] ?? "")) index += 1;
      tokens.push({ kind: "number", value: sql.slice(start, index) });
      continue;
    }
    tokens.push({ kind: "symbol", value: character });
    index += 1;
  }
  return tokens;
}

function rejected(reason: string): ValidatorOutput {
  return { valid: false, reason };
}
