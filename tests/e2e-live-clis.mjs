import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runBoostPipeline } from "../plugins/power-agent-modes/server/modes/boost.mjs";
import {
  swarmAddMember,
  swarmInit,
  swarmPost,
  swarmSwitchModel,
  swarmWait,
} from "../plugins/power-agent-modes/server/modes/swarm.mjs";
import {
  teamworkInitContract,
  teamworkRun,
} from "../plugins/power-agent-modes/server/modes/teamwork.mjs";
import { resolveCliRuntime } from "../plugins/power-agent-modes/server/worker-driver.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_ROOT = path.join(REPO_ROOT, "plugins", "power-agent-modes");

function initTempGitRepo(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  execFileSync("git", ["init", "-b", "main"], { cwd: dir, stdio: "ignore" });
  execFileSync("git", ["config", "user.name", "PAM Test"], { cwd: dir, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "pam-test@example.com"], { cwd: dir, stdio: "ignore" });
  return dir;
}

function safeRm(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  } catch {
    // Windows background virus scanner / child cwd handle best-effort cleanup
  }
}

async function testDualHostPluginMounting() {
  console.log("\n=== [E2E 1/4] Testing Plugin Mounting in Claude Code & Codex CLI ===");

  // 1a. Claude Code `--plugin-dir` live MCP & skill mounting check
  const claudeRt = resolveCliRuntime("claude");
  assert(claudeRt, "Claude CLI must be installed");
  const childEnv = { ...process.env };
  delete childEnv.CLAUDECODE;
  delete childEnv.CLAUDE_CODE_ENTRYPOINT;
  if (childEnv.DEEPSEEK_API_KEY) {
    childEnv.ANTHROPIC_BASE_URL = childEnv.ANTHROPIC_BASE_URL || "https://api.deepseek.com/anthropic";
    childEnv.ANTHROPIC_API_KEY = childEnv.ANTHROPIC_API_KEY || childEnv.DEEPSEEK_API_KEY;
  }

  const tmpClaudeDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-mount-claude-"));
  try {
    const claudeOut = execFileSync(
      claudeRt.command,
      [
        ...claudeRt.prefixArgs,
        "-p",
        "--no-session-persistence",
        "--plugin-dir",
        PLUGIN_ROOT,
        "--model",
        childEnv.DEEPSEEK_API_KEY ? "deepseek-flash" : "sonnet",
        "--output-format",
        "json",
        "List the exact MCP tool names starting with boost_, swarm_, or teamwork_ available to you, comma-separated, no extra words.",
      ],
      {
        cwd: tmpClaudeDir,
        env: childEnv,
        encoding: "utf8",
        input: "",
        timeout: 90_000,
      }
    );
    const parsed = JSON.parse(claudeOut);
    console.log("   Claude --plugin-dir reply:", parsed.result);
    assert(
      parsed.result.includes("boost_run") &&
        parsed.result.includes("swarm_init") &&
        parsed.result.includes("teamwork_init_contract"),
      `Claude did not see power-agent-modes MCP tools: ${parsed.result}`
    );
  } finally {
    fs.rmSync(tmpClaudeDir, { recursive: true, force: true });
  }

  // 1b. Codex isolated CODEX_HOME marketplace add + plugin install + cache self-locating MCP test
  const codexRt = resolveCliRuntime("codex");
  assert(codexRt, "Codex CLI must be installed");
  const isolatedCodexHome = fs.mkdtempSync(path.join(os.tmpdir(), "pam-codex-home-"));
  try {
    const realAuth = path.join(os.homedir(), ".codex", "auth.json");
    if (fs.existsSync(realAuth)) {
      fs.copyFileSync(realAuth, path.join(isolatedCodexHome, "auth.json"));
    }
    const codexEnv = {
      ...process.env,
      CODEX_HOME: isolatedCodexHome,
      OPENAI_API_KEY: process.env.OPENAI_API_KEY || process.env.DEEPSEEK_API_KEY || "",
    };

    const mktOut = execFileSync(
      codexRt.command,
      [...codexRt.prefixArgs, "plugin", "marketplace", "add", REPO_ROOT],
      { env: codexEnv, encoding: "utf8", timeout: 30_000 }
    );
    console.log("   Codex marketplace add:", mktOut.trim());

    const listOut = execFileSync(
      codexRt.command,
      [...codexRt.prefixArgs, "plugin", "list"],
      { env: codexEnv, encoding: "utf8", timeout: 30_000 }
    );
    console.log("   Codex plugin list:", listOut.trim());
    assert(listOut.includes("power-agent-modes"), `Codex plugin list missing power-agent-modes: ${listOut}`);

    const addOut = execFileSync(
      codexRt.command,
      [...codexRt.prefixArgs, "plugin", "add", "power-agent-modes@power-agent-modes"],
      { env: codexEnv, encoding: "utf8", timeout: 30_000 }
    );
    console.log("   Codex plugin add:", addOut.trim());
  } finally {
    fs.rmSync(isolatedCodexHome, { recursive: true, force: true });
  }
  console.log("   PASS [E2E 1/4]: Both Claude Code and Codex CLI mounted power-agent-modes cleanly.");
}

async function testLiveBoostCrossCli() {
  console.log("\n=== [E2E 2/4] Testing Live /boost Cross-CLI Adversarial Pipeline (Codex Worker + Claude Challenger) ===");
  const repo = initTempGitRepo("pam-e2e-boost-");
  try {
    // Seed a buggy bounded counter/divider module where negative/zero step or empty array edge case crashes
    fs.writeFileSync(
      path.join(repo, "stats.mjs"),
      [
        "export function safeAverage(nums) {",
        "  let sum = 0;",
        "  for (const n of nums) sum += n;",
        "  return sum / nums.length;",
        "}",
        "",
      ].join("\n"),
      "utf8"
    );
    fs.writeFileSync(
      path.join(repo, "stats.test.mjs"),
      [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { safeAverage } from "./stats.mjs";',
        "",
        'test("basic average", () => {',
        "  assert.equal(safeAverage([2, 4, 6]), 4);",
        "});",
        "",
      ].join("\n"),
      "utf8"
    );
    execFileSync("git", ["add", "-A"], { cwd: repo });
    execFileSync("git", ["commit", "-m", "seed initial stats"], { cwd: repo });

    const res = await runBoostPipeline({
      cwd: repo,
      mode: "code",
      workerDriver: "codex",
      challengerDriver: "claude",
      crossVerify: true,
      maxRounds: 1,
      verifyCommand: "node --test",
      task: "Update safeAverage(nums) in stats.mjs so it returns 0 for empty arrays, ignores NaN/non-finite numbers (returning 0 if no finite numbers remain), throws TypeError if input is not an Array, and add thorough edge-case unit tests in stats.test.mjs.",
    });

    console.log("   Boost rounds:", res.rounds.map((r) => `${r.actor}(${r.driver}/${r.model}) -> ${r.verdict || "done"}`));
    assert.equal(res.verifyResult.exitCode, 0, `Tests failed: ${res.verifyResult.stderr}`);

    // Independently probe edge cases from Node!
    const mod = await import(`file:///${path.join(repo, "stats.mjs").replace(/\\/g, "/")}?t=${Date.now()}`);
    assert.equal(mod.safeAverage([]), 0);
    assert.equal(mod.safeAverage([NaN, Infinity, 10, 20]), 15);
    assert.equal(mod.safeAverage([NaN]), 0);
    assert.throws(() => mod.safeAverage("not-array"), TypeError);
    console.log("   PASS [E2E 2/4]: Cross-CLI /boost fixed all boundary hazards and passed independent assertions.");
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
}

async function testLiveSwarmSharedBoard() {
  console.log("\n=== [E2E 3/4] Testing Live /swarm File+CSV Shared Board (Claude + Codex Parallel Workers + @verifier + Session Resume) ===");
  const repo = initTempGitRepo("pam-e2e-swarm-");
  try {
    fs.writeFileSync(path.join(repo, "math-mod.mjs"), "// implement clamp(val, min, max)\nexport function clamp() { return 0; }\n");
    fs.writeFileSync(path.join(repo, "str-mod.mjs"), "// implement toSlug(str)\nexport function toSlug() { return ''; }\n");
    fs.writeFileSync(
      path.join(repo, "all.test.mjs"),
      [
        'import test from "node:test";',
        'import assert from "node:assert/strict";',
        'import { clamp } from "./math-mod.mjs";',
        'import { toSlug } from "./str-mod.mjs";',
        "",
        'test("clamp works", () => {',
        "  assert.equal(clamp(5, 1, 10), 5);",
        "  assert.equal(clamp(-3, 0, 10), 0);",
        "  assert.equal(clamp(99, 0, 10), 10);",
        "});",
        'test("toSlug works", () => {',
        '  assert.equal(toSlug("  Hello, World! 2026  "), "hello-world-2026");',
        "});",
        "",
      ].join("\n")
    );
    execFileSync("git", ["add", "-A"], { cwd: repo });
    execFileSync("git", ["commit", "-m", "seed swarm modules"], { cwd: repo });

    const init = await swarmInit({ title: "Dual-CLI Module Build", cwd: repo, startWebBoard: true });
    console.log("   Swarm Web Board:", init.webBoardUrl);

    await swarmAddMember({
      swarmId: init.swarmId,
      cwd: repo,
      name: "verifier",
      role: "verifier",
      driver: "claude",
      brief:
        "You are @verifier. When workers mention @verifier, run `node --test`. If tests fail because the other module isn't ready yet or has a bug, mention the responsible worker (`@math-dev` or `@str-dev`) or wait; once `node --test` exits 0, post `@coordinator VERIFIED_PASS` with test output.",
    });

    await swarmAddMember({
      swarmId: init.swarmId,
      cwd: repo,
      name: "math-dev",
      role: "worker",
      driver: "claude",
      brief:
        "You own ONLY `math-mod.mjs` (never touch `str-mod.mjs` or `all.test.mjs`). Implement `clamp(val, min, max)` so `all.test.mjs` clamp assertions pass, then report `@verifier math-mod ready`.",
    });

    await swarmAddMember({
      swarmId: init.swarmId,
      cwd: repo,
      name: "str-dev",
      role: "worker",
      driver: "codex",
      brief:
        "You own ONLY `str-mod.mjs` (never touch `math-mod.mjs` or `all.test.mjs`). Implement `toSlug(str)` (trim, lowercase, replace non-alphanumeric runs with single `-`, strip leading/trailing `-`) so `all.test.mjs` toSlug assertions pass, then report `@verifier str-mod ready`.",
    });

    // Wait until parallel workers and @verifier finish their active turns
    let waitRes = await swarmWait({
      swarmId: init.swarmId,
      cwd: repo,
      sincePostId: 0,
      timeoutSec: 180,
      waitForIdle: true,
    });
    const checkTests = () => {
      try {
        execFileSync("node", ["--test"], { cwd: repo, stdio: "ignore" });
        return true;
      } catch {
        return false;
      }
    };

    if (!checkTests()) {
      swarmPost({
        swarmId: init.swarmId,
        cwd: repo,
        message: "@math-dev @str-dev @verifier Ensure both modules are saved and re-run `node --test`, then report @coordinator.",
      });
      waitRes = await swarmWait({
        swarmId: init.swarmId,
        cwd: repo,
        sincePostId: waitRes.totalPosts,
        timeoutSec: 180,
        waitForIdle: true,
      });
    }

    assert(checkTests(), "Swarm workspace `node --test` must pass!");

    // Ensure all workers have settled to 'waiting' before hot-swapping model
    waitRes = await swarmWait({
      swarmId: init.swarmId,
      cwd: repo,
      sincePostId: waitRes.totalPosts,
      timeoutSec: 90,
      waitForIdle: true,
    });

    // Test model hot-swap + preserved session resume on @math-dev!
    swarmSwitchModel({
      swarmId: init.swarmId,
      cwd: repo,
      name: "math-dev",
      model: process.env.DEEPSEEK_API_KEY ? "deepseek-v4-pro" : "default",
    });
    const beforeResumeCount = waitRes.totalPosts;
    swarmPost({
      swarmId: init.swarmId,
      cwd: repo,
      message: "@math-dev Confirm which file you edited earlier and reply to @coordinator in one short sentence.",
    });
    const resumeWait = await swarmWait({
      swarmId: init.swarmId,
      cwd: repo,
      sincePostId: beforeResumeCount,
      timeoutSec: 90,
    });
    const mathReply = resumeWait.newPosts.find((p) => p.sender === "math-dev");
    assert(mathReply && mathReply.body.includes("math-mod"), `Expected resumed @math-dev memory of math-mod.mjs, got: ${JSON.stringify(resumeWait.newPosts)}`);

    const boardJson = await (await fetch(new URL(`/api/swarm?id=${init.swarmId}`, init.webBoardUrl))).json();
    assert(fs.existsSync(init.csvPath), "board-summary.csv must exist on disk");
    assert(fs.readFileSync(init.csvPath, "utf8").startsWith("\uFEFF"), "board-summary.csv must include UTF-8 BOM");
    const mdFiles = fs.readdirSync(init.postsDir).filter((f) => f.endsWith(".md"));
    assert(mdFiles.length === boardJson.posts.length, "Every board post must exist as an individual .md file");
    swarmPost({ swarmId: init.swarmId, cwd: repo, message: "@all SWARM_DONE" });
    console.log(`   PASS [E2E 3/4]: Swarm completed (${boardJson.posts.length} .md posts, board-summary.csv verified, ${boardJson.edges.length} graph edges, session resume verified).`);
  } finally {
    safeRm(repo);
  }
}

async function testLiveTeamworkBenchmarkGates() {
  console.log("\n=== [E2E 4/4] Testing Live /teamwork 2-Milestone Benchmark Mode + Orchestrator Rotation + 4 Gates ===");
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-e2e-teamwork-"));
  try {
    teamworkInitContract({
      projectName: "Stdlib Ring Buffer",
      workspaceDir: projectDir,
      integrityMode: "benchmark",
      goal: "Build a zero-dependency ES module `ring-buffer.mjs` exporting `RingBuffer` class (`push`, `shift`, `size`, `capacity`, `toArray` with oldest-item overwrite when full) and a thorough `node:test` suite `ring-buffer.test.mjs`.",
      requirements: [
        "RingBuffer(capacity) throws RangeError if capacity < 1 or non-integer.",
        "push(item) overwrites oldest item when full; shift() removes and returns oldest item (or undefined when empty).",
        "size getter and toArray() reflect current items in FIFO order.",
      ],
      acceptanceCriteria: [
        "Zero external dependencies (Node stdlib only).",
        "`node --test` passes all assertions with exit code 0.",
      ],
      finalVerifyCommand: "node --test",
      crossVerify: true,
      milestones: [
        {
          id: "M1",
          title: "Implement RingBuffer class",
          objectives: [
            "Create `ring-buffer.mjs` exporting `class RingBuffer` with `constructor(capacity)`, `push(item)`, `shift()`, `get size()`, `get capacity()`, and `toArray()`.",
          ],
          exclusiveFiles: ["ring-buffer.mjs"],
          verifyCommand: "node -e \"import('./ring-buffer.mjs').then(m => { const b = new m.RingBuffer(2); b.push(1); b.push(2); b.push(3); if (b.shift() !== 2) process.exit(1); })\"",
        },
        {
          id: "M2",
          title: "Build comprehensive node:test verification suite",
          objectives: [
            "Create `ring-buffer.test.mjs` using `node:test` and `node:assert/strict` covering capacity validation, FIFO order, full-buffer overwrite wrap-around, and empty shift.",
          ],
          exclusiveFiles: ["ring-buffer.test.mjs"],
          verifyCommand: "node --test",
        },
      ],
    });

    const result = await teamworkRun({ workspaceDir: projectDir, background: false });
    console.log("   Teamwork status:", result.status);
    console.log("   Orchestrator rotation:", result.orchestratorHistory);

    assert.equal(result.ok, true, `Teamwork failed: ${JSON.stringify(result.progress, null, 2)}`);
    assert.equal(result.orchestratorHistory.length, 2);
    assert.notEqual(
      result.orchestratorHistory[0].orchestratorSessionId,
      result.orchestratorHistory[1].orchestratorSessionId,
      "Each milestone MUST rotate to a fresh Project Orchestrator sessionId!"
    );
    for (const ms of result.progress.milestones) {
      assert.equal(ms.gates.Critic.verdict, "PASS");
      assert.equal(ms.gates.Challenger.verdict, "PASS");
      assert.equal(ms.gates.Auditor.verdict, "PASS");
    }
    assert.equal(result.successAudit.verdict, "PASS");
    assert(fs.existsSync(path.join(projectDir, ".teamwork", "PROGRESS.md")));
    assert(fs.existsSync(path.join(projectDir, ".teamwork", "progress-summary.csv")));
    console.log("   PASS [E2E 4/4]: Teamwork passed 2 milestones with rotated Orchestrators + 4 adversarial benchmark gates + CSV ledger!");
  } finally {
    safeRm(projectDir);
  }
}

const suiteArg = process.argv.find((a) => a.startsWith("--suite="))?.split("=")[1];
if (!suiteArg || suiteArg === "1") await testDualHostPluginMounting();
if (!suiteArg || suiteArg === "2") await testLiveBoostCrossCli();
if (!suiteArg || suiteArg === "3") await testLiveSwarmSharedBoard();
if (!suiteArg || suiteArg === "4") await testLiveTeamworkBenchmarkGates();
console.log("\nSELECTED LIVE DUAL-CLI END-TO-END SUITES PASSED.");
