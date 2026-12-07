import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { callTool, describeTable, isReadOnlyQuery, listTables, runQuery, TOOLS } from "../src/core.js";

function fixtureDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, age INTEGER)");
  db.exec("INSERT INTO users (name, age) VALUES ('Ada', 36), ('Grace', 85)");
  return db;
}

test("guard accepts read-only statements", () => {
  assert.equal(isReadOnlyQuery("SELECT * FROM users"), true);
  assert.equal(isReadOnlyQuery("  -- comment\n SELECT 1"), true);
  assert.equal(isReadOnlyQuery("WITH x AS (SELECT 1) SELECT * FROM x"), true);
  assert.equal(isReadOnlyQuery("EXPLAIN SELECT 1"), true);
  assert.equal(isReadOnlyQuery("PRAGMA table_info(users)"), true);
});

test("guard refuses writes and stacked statements", () => {
  assert.equal(isReadOnlyQuery("INSERT INTO users VALUES (1, 'x', 1)"), false);
  assert.equal(isReadOnlyQuery("UPDATE users SET age = 1"), false);
  assert.equal(isReadOnlyQuery("DELETE FROM users"), false);
  assert.equal(isReadOnlyQuery("DROP TABLE users"), false);
  assert.equal(isReadOnlyQuery("SELECT 1; DROP TABLE users"), false);
  assert.equal(isReadOnlyQuery("WITH x AS (DELETE FROM users RETURNING *) SELECT * FROM x"), false);
  assert.equal(isReadOnlyQuery("PRAGMA journal_mode = WAL"), false);
  assert.equal(isReadOnlyQuery(""), false);
});

test("list and describe work on a fixture database", () => {
  const db = fixtureDb();
  assert.deepEqual(listTables(db), ["users"]);
  const cols = describeTable(db, "users");
  assert.equal(cols.length, 3);
  assert.equal(cols[0].name, "id");
  assert.equal(cols[0].primaryKey, true);
  assert.equal(cols[1].notNull, true);
  db.close();
});

test("query returns rows and refuses writes", () => {
  const db = fixtureDb();
  const r = runQuery(db, "SELECT name FROM users ORDER BY age DESC");
  assert.equal(r.rowCount, 2);
  assert.equal(r.rows[0].name, "Grace");
  assert.throws(() => runQuery(db, "DELETE FROM users"), /read-only/);
  db.close();
});

test("callTool dispatches and errors on unknown tools", () => {
  const db = fixtureDb();
  const out = JSON.parse(callTool(db, "query", { sql: "SELECT COUNT(*) AS n FROM users" }));
  assert.equal(out.rows[0].n, 2);
  assert.throws(() => callTool(db, "nope", {}), /unknown tool/);
  db.close();
});

test("tool definitions stay inside the token budget", () => {
  const chars = JSON.stringify(TOOLS).length;
  assert.ok(chars < 1600, `tool definitions are ${chars} chars; keep them lean`);
  assert.equal(TOOLS.length, 3);
});
