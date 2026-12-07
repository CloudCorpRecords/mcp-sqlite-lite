import { DatabaseSync } from "node:sqlite";

export interface ColumnInfo {
  name: string;
  type: string;
  notNull: boolean;
  primaryKey: boolean;
}

export interface QueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
}

const MAX_ROWS = 200;

/** A query is read-only when its first keyword is SELECT, WITH...SELECT, EXPLAIN, or PRAGMA (read forms only). */
export function isReadOnlyQuery(sql: string): boolean {
  const cleaned = sql.replace(/^\s*(--[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/g, "").trim();
  if (!cleaned) return false;
  if (/;[\s\S]*\S/.test(cleaned.replace(/;\s*$/, ""))) return false; // stacked statements are never allowed
  const first = cleaned.split(/\s+/)[0].toUpperCase();
  if (first === "SELECT" || first === "EXPLAIN") return true;
  if (first === "WITH") {
    // SQLite allows DML inside a CTE (WITH x AS (DELETE ... RETURNING *) SELECT ...):
    // any write keyword anywhere in the statement disqualifies it.
    if (/\b(INSERT|UPDATE|DELETE|REPLACE|DROP|ALTER|CREATE|VACUUM|ATTACH)\b/i.test(cleaned)) return false;
    return /\)\s*SELECT\b/i.test(cleaned);
  }
  if (first === "PRAGMA") {
    return !/=/.test(cleaned) && !/\bPRAGMA\s+(?:journal_mode|user_version|application_id|synchronous|foreign_keys|writable_schema)\b/i.test(cleaned);
  }
  return false;
}

export function openDatabase(path: string, readOnly = true): DatabaseSync {
  return new DatabaseSync(path, { readOnly });
}

export function listTables(db: DatabaseSync): string[] {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as unknown as { name: string }[];
  return rows.map((r) => r.name);
}

export function describeTable(db: DatabaseSync, table: string): ColumnInfo[] {
  const safe = table.replace(/"/g, '""');
  const rows = db.prepare(`PRAGMA table_info("${safe}")`).all() as unknown as {
    name: string;
    type: string;
    notnull: number;
    pk: number;
  }[];
  if (rows.length === 0) throw new Error(`no such table: ${table}`);
  return rows.map((r) => ({ name: r.name, type: r.type, notNull: r.notnull === 1, primaryKey: r.pk > 0 }));
}

export function runQuery(db: DatabaseSync, sql: string, allowWrite = false): QueryResult {
  if (!allowWrite && !isReadOnlyQuery(sql)) {
    throw new Error("refused: only read-only queries (SELECT / WITH...SELECT / EXPLAIN / read PRAGMA) are allowed. Start the server with --allow-write to change this.");
  }
  const stmt = db.prepare(sql);
  const rawRows = stmt.all() as unknown as Record<string, unknown>[];
  const columns = rawRows.length > 0 ? Object.keys(rawRows[0]) : stmt.columns().map((c) => c.name ?? "");
  const truncated = rawRows.length > MAX_ROWS;
  return { columns, rows: rawRows.slice(0, MAX_ROWS), rowCount: rawRows.length, truncated };
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const TOOLS: ToolDef[] = [
  {
    name: "list_tables",
    description: "List the tables and views in the database.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "describe_table",
    description: "Show the columns, types and keys of one table.",
    inputSchema: {
      type: "object",
      properties: { table: { type: "string", description: "Table name." } },
      required: ["table"],
      additionalProperties: false,
    },
  },
  {
    name: "query",
    description: "Run a read-only SQL query (SELECT, WITH...SELECT, EXPLAIN or read PRAGMA) and return up to 200 rows as JSON.",
    inputSchema: {
      type: "object",
      properties: { sql: { type: "string", description: "The SQL query to run." } },
      required: ["sql"],
      additionalProperties: false,
    },
  },
];

export function callTool(db: DatabaseSync, name: string, args: Record<string, unknown>, allowWrite = false): string {
  if (name === "list_tables") {
    return JSON.stringify({ tables: listTables(db) }, null, 2);
  }
  if (name === "describe_table") {
    const table = String(args.table ?? "");
    return JSON.stringify({ table, columns: describeTable(db, table) }, null, 2);
  }
  if (name === "query") {
    const result = runQuery(db, String(args.sql ?? ""), allowWrite);
    return JSON.stringify(result, null, 2);
  }
  throw new Error(`unknown tool: ${name}`);
}
