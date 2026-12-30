// Runs once when the server starts, before it takes requests.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  if (process.env.RUN_MIGRATIONS === "true") {
    const { runMigrations } = await import("@/lib/db/run-migrations");
    await runMigrations(process.env.DATABASE_URL!);
    console.log("[startup] database migrations applied");
  }
}
