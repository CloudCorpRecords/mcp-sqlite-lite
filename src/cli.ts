#!/usr/bin/env node
import { existsSync } from "node:fs";
import { callTool, openDatabase } from "./core.js";
import { serveStdio } from "./server.js";

const VERSION = "1.0.0";

function usage(): string {
  return [
    `mcp-sqlite-lite ${VERSION}`,
    "",
    "A tiny SQLite MCP server (read-only by default), plus a one-shot CLI.",
    "",
    "Usage:",
    "  mcp-sqlite-lite <database.db> [--allow-write]            Start the MCP server on stdio.",
    "  mcp-sqlite-lite <database.db> tables                     List tables.",
    "  mcp-sqlite-lite <database.db> describe <table>           Show a table's columns.",
    "  mcp-sqlite-lite <database.db> query \"<SELECT ...>\"       Run a read-only query.",
    "",
    "Client config (Claude Code, Cursor, Codex):",
    '  { "mcpServers": { "sqlite": { "command": "npx",',
    '      "args": ["-y", "@reneturcios/mcp-sqlite-lite", "/path/to.db"] } } }',
    "",
    "Requires Node 22+ (uses the built-in node:sqlite). Zero dependencies.",
    "Exit codes: 0 = ok, 1 = query refused or failed, 2 = usage error.",
  ].join("\n");
}

function main(argv: string[]): number {
  const args = argv.slice(2);
  if (args.includes("--version") || args.includes("-v")) {
    console.log(VERSION);
    return 0;
  }
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    console.log(usage());
    return args.length === 0 ? 2 : 0;
  }
  const allowWrite = args.includes("--allow-write");
  const positional = args.filter((a) => !a.startsWith("-"));
  const dbPath = positional[0];
  if (!dbPath || !existsSync(dbPath)) {
    console.error(`database file not found: ${dbPath ?? "(none given)"}`);
    return 2;
  }
  const command = positional[1];
  const db = openDatabase(dbPath, !allowWrite);
  if (!command) {
    serveStdio(db, allowWrite, VERSION);
    return 0;
  }
  try {
    if (command === "tables") {
      console.log(callTool(db, "list_tables", {}, allowWrite));
    } else if (command === "describe") {
      if (!positional[2]) {
        console.error(usage());
        return 2;
      }
      console.log(callTool(db, "describe_table", { table: positional[2] }, allowWrite));
    } else if (command === "query") {
      if (!positional[2]) {
        console.error(usage());
        return 2;
      }
      console.log(callTool(db, "query", { sql: positional[2] }, allowWrite));
    } else {
      console.error(usage());
      return 2;
    }
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  } finally {
    db.close();
  }
  return 0;
}

process.exit(main(process.argv));
