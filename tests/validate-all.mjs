import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureBoardWebServer } from "../plugins/power-agent-modes/server/board-ui.mjs";
import {
  appendBoardPost,
  ensureSwarmDirectories,
  extractMentionsFromText,
  listPosts,
  writeMember,
} from "../plugins/power-agent-modes/server/file-store.mjs";
import { scanIntegrityViolations, teamworkInitContract } from "../plugins/power-agent-modes/server/modes/teamwork.mjs";
import {
  enforceFileOwnership,
  snapshotDirectoryHashes,
} from "../plugins/power-agent-modes/server/worktree-manager.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_ROOT = path.join(REPO_ROOT, "plugins", "power-agent-modes");
const MCP_SERVER = path.join(PLUGIN_ROOT, "server", "mcp-server.mjs");

function walkFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === ".power-agent-modes") {
      continue;
    }
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(abs, acc);
    else if (entry.isFile()) acc.push(abs);
  }
  return acc;
}

async function testHygieneZeroSqliteAndSchemas() {
  console.log("1. Checking repository hygiene, zero-SQLite guarantee, and manifest schemas...");
  const files = walkFiles(REPO_ROOT);
  assert(files.length >= 16, `Expected at least 16 repo files, found ${files.length}`);

  const secretPatterns = [
    /sk-[a-zA-Z0-9]{20,}/,
    /ghp_[a-zA-Z0-9]{20,}/,
    /github_pat_[a-zA-Z0-9_]{20,}/,
    /C:\\Users\\/i,
    /C:\/Users\//i,
    /\[TODO:/,
  ];

  for (const file of files) {
    const base = path.basename(file);
    if (file.endsWith(".png") || base === "validate-all.mjs") continue;
    const text = fs.readFileSync(file, "utf8");
    for (const pat of secretPatterns) {
      assert(!pat.test(text), `Hygiene violation (${pat}) in ${path.relative(REPO_ROOT, file)}`);
    }
    // Ensure zero node:sqlite runtime imports remain in any server/plugin code
    if (file.endsWith(".mjs") || file.endsWith(".js")) {
      assert(
        !text.includes("node:sqlite") && !text.includes("DatabaseSync"),
        `Forbidden SQLite reference found in ${path.relative(REPO_ROOT, file)}`
      );
    }
  }

  for (const relJson of [
    ".claude-plugin/marketplace.json",
    ".agents/plugins/marketplace.json",
    "plugins/power-agent-modes/.claude-plugin/plugin.json",
    "plugins/power-agent-modes/.codex-plugin/plugin.json",
    "plugins/power-agent-modes/.zcode-plugin/plugin.json",
    "plugins/power-agent-modes/.mcp.json",
  ]) {
    const parsed = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, relJson), "utf8"));
    assert(typeof parsed === "object" && parsed !== null, `Invalid JSON object in ${relJson}`);
  }
  console.log("   PASS: Zero SQLite imports, clean hygiene, and valid JSON schemas.");
}

async function testMcpDualFraming() {
  console.log("2. Testing MCP stdio server in both JSONL and Content-Length framing modes...");

  const jsonlTools = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MCP_SERVER], { stdio: ["pipe", "pipe", "pipe"] });
    const responses = [];
    let buf = "";
    child.stdout.on("data", (d) => {
      buf += d.toString("utf8");
      let nl;
      while ((nl = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) responses.push(JSON.parse(line));
        if (responses.length >= 2) {
          child.kill();
          resolve(responses);
        }
      }
    });
    child.on("error", reject);
    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
      }) + "\n"
    );
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }) + "\n");
  });

  assert.equal(jsonlTools[0].result.serverInfo.name, "power-agent-modes");
  assert.equal(jsonlTools[0].result.serverInfo.version, "0.1.0");
  assert.equal(jsonlTools[1].result.tools.length, 12);

  const clReply = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MCP_SERVER], { stdio: ["pipe", "pipe", "pipe"] });
    let rawOut = Buffer.alloc(0);
    child.stdout.on("data", (d) => {
      rawOut = Buffer.concat([rawOut, d]);
      const str = rawOut.toString("utf8");
      if (str.toLowerCase().startsWith("content-length:") && str.includes("\r\n\r\n")) {
        const body = str.split("\r\n\r\n")[1];
        if (body && body.includes('"serverInfo"')) {
          child.kill();
          resolve(JSON.parse(body));
        }
      }
    });
    child.on("error", reject);
    const req = JSON.stringify({
      jsonrpc: "2.0",
      id: 99,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "cl-test", version: "1.0" } },
    });
    child.stdin.write(`Content-Length: ${Buffer.byteLength(req)}\r\n\r\n${req}`);
  });
  assert.equal(clReply.id, 99);
  assert.equal(clReply.result.serverInfo.version, "0.1.0");
  console.log("   PASS: Both JSONL and Content-Length MCP stdio framing verified (v0.1.0, 12 tools).");
}

async function testPlainFileStoreConcurrencyAndCsv() {
  console.log("3. Testing 25-way concurrent wx post allocation, Lite-mode plain .md compat, BOM CSV, and Web UI...");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-unit-v2-"));
  try {
    // Ownership guard test
    fs.writeFileSync(path.join(tmpDir, "allowed.mjs"), "export const x = 1;\n");
    fs.writeFileSync(path.join(tmpDir, "protected.mjs"), "export const secret = 42;\n");
    const pre = snapshotDirectoryHashes(tmpDir);
    fs.writeFileSync(path.join(tmpDir, "allowed.mjs"), "export const x = 2;\n");
    fs.writeFileSync(path.join(tmpDir, "protected.mjs"), "export const secret = 999;\n");
    const own = enforceFileOwnership({ rootDir: tmpDir, preSnapshot: pre, allowedPatterns: ["allowed.mjs"] });
    assert.equal(own.ok, false);
    assert.equal(fs.readFileSync(path.join(tmpDir, "protected.mjs"), "utf8"), "export const secret = 42;\n");

    // Benchmark scanner test
    fs.writeFileSync(path.join(tmpDir, "bad.test.mjs"), 'import lodash from "lodash";\ntest.skip("x", () => {});\n');
    assert(scanIntegrityViolations({ workspaceDir: tmpDir, integrityMode: "benchmark" }).length >= 2);

    // Plain-file Swarm store + 25 concurrent posts + multiline code block CSV safety
    const storeDir = path.join(tmpDir, "swarm-store");
    ensureSwarmDirectories(storeDir);
    writeMember(storeDir, { name: "coordinator", role: "coordinator", state: "waiting", created_order: 0 });
    writeMember(storeDir, { name: "api", role: "worker", state: "waiting", created_order: 1 });
    writeMember(storeDir, { name: "verifier", role: "verifier", state: "waiting", created_order: 2 });

    assert.deepEqual(
      extractMentionsFromText("Hey @api and @verifier check this", ["coordinator", "api", "verifier"]),
      ["api", "verifier"]
    );

    const parallelWrites = Array.from({ length: 25 }, (_, i) =>
      Promise.resolve().then(() =>
        appendBoardPost(storeDir, {
          sender: i % 2 === 0 ? "api" : "coordinator",
          body: `@verifier Post ${i + 1} with commas, "quotes", 中文, and multiline code:\n\`\`\`js\nconst a = "hello, world";\n\`\`\``,
        })
      )
    );
    await Promise.all(parallelWrites);

    // Simulate a Lite-mode subagent writing a bare Markdown post without frontmatter
    fs.writeFileSync(
      path.join(storeDir, "posts", "0026-verifier.md"),
      "@coordinator Lite-mode plain markdown post verified!",
      "utf8"
    );

    const posts = listPosts(storeDir);
    assert.equal(posts.length, 26);
    assert.deepEqual(
      posts.map((p) => p.id),
      Array.from({ length: 26 }, (_, i) => i + 1)
    );
    assert.deepEqual(posts[25].mentions, ["coordinator"]);

    const csvRaw = fs.readFileSync(path.join(storeDir, "board-summary.csv"), "utf8");
    assert(csvRaw.startsWith("\uFEFF"), "board-summary.csv must start with UTF-8 BOM for Excel");
    const csvLines = csvRaw.trim().split("\r\n");
    // 1 header + 25 appendBoardPost rows = 26 lines (strictly single-line per post!)
    assert.equal(csvLines.length, 26, `Expected 26 single-line CSV rows, got ${csvLines.length}`);

    // Teamwork CSV check
    const twDir = path.join(tmpDir, "tw-proj");
    const twInit = teamworkInitContract({
      projectName: "CSV Test",
      goal: "Verify Teamwork CSV generation",
      workspaceDir: twDir,
    });
    assert(fs.existsSync(twInit.csvPath));
    assert(fs.readFileSync(twInit.csvPath, "utf8").startsWith("\uFEFF"));

    // Web Board JSON & CSV endpoints check
    const url = await ensureBoardWebServer({ swarmId: "unit-file-swarm", storeDir });
    const apiJson = await (await fetch(new URL("/api/swarm?id=unit-file-swarm", url))).json();
    assert.equal(apiJson.posts.length, 26);
    const dlCsv = await (await fetch(new URL("/api/swarm.csv?id=unit-file-swarm", url))).text();
    assert(dlCsv.includes("0026-verifier.md"));
    console.log(`   PASS: 25 concurrent atomic posts, Lite .md compat, Excel BOM CSV, and Web UI (${url}) verified.`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

await testHygieneZeroSqliteAndSchemas();
await testMcpDualFraming();
await testPlainFileStoreConcurrencyAndCsv();
console.log("\nALL STATIC, ZERO-SQLITE, CONCURRENCY, CSV & UNIT VALIDATIONS PASSED.");
