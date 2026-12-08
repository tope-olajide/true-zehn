import { getDatabase } from "@netlify/database";
import { drizzle } from "drizzle-orm/netlify-db";

// Clients are created once per server instance and lazily, so importing this module
// never touches the database (cost firewall) or throws while Next.js collects pages at build time.
// A client per request would exhaust connections.
//
// Drizzle is given the @netlify/database client so it uses the same driver Netlify picks for
// the runtime (node-postgres locally and on servers, Neon serverless in functions).
type Raw = ReturnType<typeof getDatabase>;

let _raw: Raw | undefined;
let _db: ReturnType<typeof createDb> | undefined;

function createDb(raw: Raw) {
  return drizzle({ client: raw });
}

/** Raw client: tagged-template `sql`, plus `pool` for transactions. */
export function getRawDb(): Raw {
  return (_raw ??= getDatabase());
}

/** Drizzle query builder. Schema columns are named explicitly in snake_case. */
export function getDb() {
  return (_db ??= createDb(getRawDb()));
}
