# mcp-sqlite-lite

**Give your agent read-only eyes on a SQLite database, in one command.** The archived official SQLite MCP server still pulls tens of thousands of downloads a week, and the maintained replacements are mostly Python or heavyweight. mcp-sqlite-lite is a single zero-dependency Node package built on the built-in `node:sqlite`: three small tools (`list_tables`, `describe_table`, `query`), read-only enforced twice (the file is opened read-only AND every statement passes a guard that refuses writes, stacked statements and mutating pragmas).

```bash
npx -y @reneturcios/mcp-sqlite-lite /path/to/your.db
```

## Quickstart

Add it to any MCP client (Claude Code, Cursor, Codex):

```json
{
  "mcpServers": {
    "sqlite": {
      "command": "npx",
      "args": ["-y", "@reneturcios/mcp-sqlite-lite", "/path/to/your.db"]
    }
  }
}
```

Or use it as a plain CLI:

```bash
npx -y @reneturcios/mcp-sqlite-lite app.db tables
npx -y @reneturcios/mcp-sqlite-lite app.db describe users
npx -y @reneturcios/mcp-sqlite-lite app.db query "SELECT COUNT(*) FROM users"
```

## Safety model

- The database file is opened with SQLite's read-only flag, so even a guard bug cannot write.
- The statement guard accepts only `SELECT`, `WITH ... SELECT`, `EXPLAIN` and read-form `PRAGMA`. Stacked statements (`SELECT 1; DROP ...`) are refused outright.
- Results are capped at 200 rows and say so when truncated.
- Writes require the explicit `--allow-write` flag, which also opens the file read-write. Off by default, always.

## Requirements

Node 22 or newer (for the built-in `node:sqlite` module). Zero runtime dependencies, now and permanently: if a feature needs a dependency, it does not ship.

Tool definitions are deliberately terse (the three tools together are under 1,600 characters of JSON) because every tool your agent loads costs context. Audit the rest of your server stack with [mcp-token-audit](https://www.npmjs.com/package/@reneturcios/mcp-token-audit).

## License

MIT © Rene Turcios
