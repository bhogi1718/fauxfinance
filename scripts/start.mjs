// Production start for a non-Docker host: run the same standalone server the image runs.
import "dotenv/config";
import { cpSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, ".next", "standalone");
if (!existsSync(path.join(out, "server.js"))) {
  console.error("No build found. Run `npm run build` first.");
  process.exit(1);
}
cpSync(path.join(root, ".next", "static"), path.join(out, ".next", "static"), { recursive: true });
cpSync(path.join(root, "public"), path.join(out, "public"), { recursive: true });
cpSync(path.join(root, "drizzle"), path.join(out, "drizzle"), { recursive: true });
// Many Linux shells set HOSTNAME to the machine name, which would bind only that interface.
process.env.HOSTNAME = process.env.BIND_HOST || "0.0.0.0";
await import(pathToFileURL(path.join(out, "server.js")).href);
