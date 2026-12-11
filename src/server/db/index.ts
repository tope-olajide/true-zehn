import { getDatabase } from "@netlify/database";
import { drizzle } from "drizzle-orm/netlify-db";
import type { ServerDrizzleClient } from "drizzle-orm/netlify-db";

// Clients are created once per server instance and lazily, so importing this module
// never touches the database (cost firewall) or throws while Next.js collects pages at build time.
// A client per request would exhaust connections.
type Raw = ReturnType<typeof getDatabase>;

let _raw: Raw | undefined;
let _db: ReturnType<typeof createDb> | undefined;

/**
 * Drizzle always runs on the pg-compatible pool from @netlify/database: plain `pg` locally,
 * Neon's WebSocket pool inside Netlify functions. (Drizzle rc.6's Neon-HTTP path calls the
 * Neon 1.x client in a way it no longer accepts; verified in Task 2.) The pool also supports
 * interactive transactions.
 */
function createDb(raw: Raw) {
  const client = {
    driver: "server",
    pool: raw.pool,
    connectionString: raw.connectionString,
  } as unknown as ServerDrizzleClient;
  return drizzle({ client });
}

/** Raw client: tagged-template `sql`, plus `pool` for transactions. */
export function getRawDb(): Raw {
  return (_raw ??= getDatabase());
}

/** Drizzle query builder. Schema columns are named explicitly in snake_case. */
export function getDb() {
  return (_db ??= createDb(getRawDb()));
}
