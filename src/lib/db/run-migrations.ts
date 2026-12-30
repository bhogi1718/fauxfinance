import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const LOCK_ID = 727_274;

// An advisory lock makes this safe when several instances start at once.
export async function runMigrations(url: string) {
  const client = postgres(url, { max: 1, connection: { TimeZone: "UTC" }, onnotice: () => {} });
  try {
    await client`select pg_advisory_lock(${LOCK_ID})`;
    await migrate(drizzle(client), { migrationsFolder: "./drizzle/migrations" });
  } finally {
    await client.end(); // closing the session releases the lock
  }
}
