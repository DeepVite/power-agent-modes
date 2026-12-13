#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

let raw = "";
try {
  raw = fs.readFileSync(0, "utf8");
} catch {
  process.exit(0);
}

let payload = {};
try {
  payload = raw ? JSON.parse(raw) : {};
} catch {
  process.exit(0);
}

// Never re-trigger if stop_hook_active is already true
if (payload.stop_hook_active) {
  process.exit(0);
}

const cwd = payload.cwd || process.cwd();
const swarmsDir = path.join(cwd, ".power-agent-modes", "swarms");
if (!fs.existsSync(swarmsDir)) {
  process.exit(0);
}

try {
  const entries = fs.readdirSync(swarmsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dbPath = path.join(swarmsDir, entry.name, "board.db");
    if (!fs.existsSync(dbPath)) continue;
    const db = new DatabaseSync(dbPath, { open: true });
    try {
      const statusRow = db.prepare("SELECT value FROM swarm_meta WHERE key = 'status'").get();
      if (statusRow?.value === "completed") continue;
      const working = db
        .prepare("SELECT name FROM members WHERE state = 'working' AND name != 'coordinator'")
        .all();
      if (working.length > 0) {
        const names = working.map((w) => `@${w.name}`).join(", ");
        console.log(
          JSON.stringify({
            decision: "block",
            reason: `Swarm '${entry.name}' still has active workers (${names}). Call swarm_wait to collect their board reports before ending the coordinator turn.`,
          })
        );
        process.exit(0);
      }
    } finally {
      db.close();
    }
  }
} catch {
  // Never disrupt normal user turns on unexpected errors
}
process.exit(0);
