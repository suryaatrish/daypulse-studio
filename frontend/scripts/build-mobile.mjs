import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd());
const apiDir = path.join(root, "src", "app", "api");
const parkedApiDir = path.join(root, ".api_route_backup");

// Next.js `output: "export"` cannot include dynamic server Route Handlers (/api/[...path]).
// Temporarily park src/app/api during the Capacitor static export and always restore it afterward.
const hadApiDir = fs.existsSync(apiDir);

try {
  if (hadApiDir) {
    if (fs.existsSync(parkedApiDir)) fs.rmSync(parkedApiDir, { recursive: true, force: true });
    fs.renameSync(apiDir, parkedApiDir);
  }

  console.log("[build-mobile] Running Next.js static export for Capacitor Android...");
  execSync("npx next build", {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, CAPACITOR_BUILD: "1" },
  });
} finally {
  if (hadApiDir && fs.existsSync(parkedApiDir)) {
    fs.renameSync(parkedApiDir, apiDir);
  }
}
