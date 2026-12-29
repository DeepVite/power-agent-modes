import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveCliRuntime } from "../plugins/power-agent-modes/scripts/lib/worker-driver.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_ROOT = path.join(REPO_ROOT, "plugins", "power-agent-modes");
const PAM_CLI = path.join(PLUGIN_ROOT, "scripts", "pam.mjs");

function runPam(args, input = null) {
  const out = execFileSync(process.execPath, [PAM_CLI, ...args], {
    encoding: "utf8",
    input: input ?? undefined,
    timeout: 180_000,
  });
  return JSON.parse(out.trim());
}

async function testMultiHostPluginValidation() {
  console.log("=== [E2E 1/2] Validating Zero-MCP Plugin across Claude Code / Codex / ZCode ===");
  const claudeRt = resolveCliRuntime("claude");
  if (claudeRt) {
    const outRoot = execFileSync(claudeRt.command, [...claudeRt.prefixArgs, "plugin", "validate", REPO_ROOT], {
      encoding: "utf8",
      timeout: 30_000,
    });
    console.log("   Claude validate (marketplace):", outRoot.trim());
    const outPlugin = execFileSync(claudeRt.command, [...claudeRt.prefixArgs, "plugin", "validate", PLUGIN_ROOT], {
      encoding: "utf8",
      timeout: 30_000,
    });
    console.log("   Claude validate (plugin & agents):", outPlugin.trim().split(/\r?\n/).slice(-1)[0]);
  }

  const codexRt = resolveCliRuntime("codex");
  if (codexRt) {
    const isolatedCodexHome = fs.mkdtempSync(path.join(os.tmpdir(), "pam-codex-home-"));
    try {
      const env = { ...process.env, CODEX_HOME: isolatedCodexHome };
      execFileSync(codexRt.command, [...codexRt.prefixArgs, "plugin", "marketplace", "add", REPO_ROOT], {
        env,
        encoding: "utf8",
        timeout: 30_000,
      });
      const listOut = execFileSync(codexRt.command, [...codexRt.prefixArgs, "plugin", "list"], {
        env,
        encoding: "utf8",
        timeout: 30_000,
      });
      assert(listOut.includes("power-agent-modes"));
      console.log("   Codex plugin mount OK.");
    } finally {
      fs.rmSync(isolatedCodexHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}

async function testOptInCrossRunCli() {
  console.log("\n=== [E2E 2/2] Testing Opt-In External CLI `pam.mjs cross-run` ===");
  if (!process.env.DEEPSEEK_API_KEY && !process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) {
    console.log("   SKIP: No live API key set in environment; set DEEPSEEK_API_KEY/ANTHROPIC_API_KEY/OPENAI_API_KEY to test opt-in cross-run.");
    return;
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-cross-run-"));
  try {
    const driver = process.env.PAM_TEST_DRIVER || "claude";
    const res = runPam([
      "cross-run",
      "--driver",
      driver,
      "--cwd",
      tmpDir,
      "--readonly",
      "--prompt",
      "Reply with strictly: CROSS_RUN_OK",
    ]);
    assert.equal(res.exitCode, 0);
    assert(res.text.includes("CROSS_RUN_OK"), `Unexpected output: ${res.text}`);
    console.log(`   PASS: Opt-in cross-run (${driver}) returned CROSS_RUN_OK.`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

await testMultiHostPluginValidation();
await testOptInCrossRunCli();
console.log("\nE2E CLI VALIDATION COMPLETED.");
