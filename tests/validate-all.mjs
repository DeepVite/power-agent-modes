import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureBoardWebServer } from "../plugins/power-agent-modes/server/board-ui.mjs";
import {
  extractMentions,
  insertBoardPost,
  openSwarmDb,
} from "../plugins/power-agent-modes/server/modes/swarm.mjs";
import { scanIntegrityViolations } from "../plugins/power-agent-modes/server/modes/teamwork.mjs";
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

async function testHygieneAndSchemas() {
  console.log("1. Checking repository secret/path hygiene and manifest schemas...");
  const files = walkFiles(REPO_ROOT);
  assert(files.length >= 18, `Expected at least 18 repo files, found ${files.length}`);

  const secretPatterns = [
    /sk-[a-zA-Z0-9]{20,}/,
    /ghp_[a-zA-Z0-9]{20,}/,
    /github_pat_[a-zA-Z0-9_]{20,}/,
    /C:\\Users\\/i,
    /C:\/Users\//i,
    /\[TODO:/,
  ];

  for (const file of files) {
    if (file.endsWith(".png") || path.basename(file) === "validate-all.mjs") continue;
    const text = fs.readFileSync(file, "utf8");
    for (const pat of secretPatterns) {
      assert(!pat.test(text), `Hygiene violation (${pat}) in ${path.relative(REPO_ROOT, file)}`);
    }
  }

  for (const relJson of [
    ".claude-plugin/marketplace.json",
    ".agents/plugins/marketplace.json",
    "plugins/power-agent-modes/.claude-plugin/plugin.json",
    "plugins/power-agent-modes/.codex-plugin/plugin.json",
    "plugins/power-agent-modes/.zcode-plugin/plugin.json",
    "plugins/power-agent-modes/.mcp.json",
    "plugins/power-agent-modes/hooks/hooks.json",
  ]) {
    const parsed = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, relJson), "utf8"));
    assert(typeof parsed === "object" && parsed !== null, `Invalid JSON object in ${relJson}`);
  }
  console.log("   PASS: Hygiene & JSON schemas clean.");
}

async function testMcpDualFraming() {
  console.log("2. Testing MCP stdio server in both JSONL and Content-Length framing modes...");

  // Mode A: JSONL framing (Claude Code / modern MCP stdio)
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
  assert.equal(jsonlTools[1].result.tools.length, 12);

  // Mode B: Content-Length framing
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
  console.log("   PASS: Both JSONL and Content-Length MCP stdio framing verified (12 tools exposed).");
}

async function testOwnershipAndIntegrityAndBoard() {
  console.log("3. Testing exclusive file ownership rollback, benchmark integrity scanner, and SQLite Web Board...");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-unit-"));
  try {
    fs.writeFileSync(path.join(tmpDir, "allowed.mjs"), "export const x = 1;\n");
    fs.writeFileSync(path.join(tmpDir, "protected.mjs"), "export const secret = 42;\n");
    const pre = snapshotDirectoryHashes(tmpDir);

    fs.writeFileSync(path.join(tmpDir, "allowed.mjs"), "export const x = 2;\n");
    fs.writeFileSync(path.join(tmpDir, "protected.mjs"), "export const secret = 999;\n");
    fs.writeFileSync(path.join(tmpDir, "rogue.mjs"), "export const rogue = true;\n");

    const res = enforceFileOwnership({
      rootDir: tmpDir,
      preSnapshot: pre,
      allowedPatterns: ["allowed.mjs"],
    });
    assert.equal(res.ok, false);
    assert.deepEqual(res.changedFiles, ["allowed.mjs"]);
    assert.deepEqual(res.revertedViolations.sort(), ["protected.mjs", "rogue.mjs"]);
    assert.equal(fs.readFileSync(path.join(tmpDir, "protected.mjs"), "utf8"), "export const secret = 42;\n");
    assert.equal(fs.existsSync(path.join(tmpDir, "rogue.mjs")), false);

    // Benchmark integrity scanner test
    assert.deepEqual(scanIntegrityViolations({ workspaceDir: tmpDir, integrityMode: "benchmark" }), []);
    fs.writeFileSync(path.join(tmpDir, "bad.test.mjs"), 'import lodash from "lodash";\ntest.skip("x", () => {});\n');
    const hits = scanIntegrityViolations({ workspaceDir: tmpDir, integrityMode: "benchmark" });
    assert(hits.length >= 2, `Expected >=2 benchmark violations, got ${hits.join("; ")}`);

    // SQLite Board & Live HTTP Dashboard test
    const dbPath = path.join(tmpDir, "board.db");
    const db = openSwarmDb(dbPath);
    db.prepare(
      "INSERT INTO members (name, role, driver, access_mode, brief, state, updated_at) VALUES ('coordinator','coordinator','claude','read-only','','waiting',?), ('api','worker','codex','write','','waiting',?), ('verifier','verifier','claude','verify','','waiting',?)"
    ).run(Date.now(), Date.now(), Date.now());
    assert.deepEqual(extractMentions("Hey @api and @verifier please check", ["coordinator", "api", "verifier"]), [
      "api",
      "verifier",
    ]);
    insertBoardPost(db, { sender: "coordinator", body: "@api build endpoint" });
    insertBoardPost(db, { sender: "api", body: "@verifier ready for tests" });
    db.close();

    const url = await ensureBoardWebServer({ swarmId: "unit-swarm", dbPath });
    const apiUrl = new URL("/api/swarm?id=unit-swarm", url).toString();
    const apiJson = await (await fetch(apiUrl)).json();
    assert.equal(apiJson.posts.length, 2);
    assert.equal(apiJson.edges.length, 2);
    const html = await (await fetch(url)).text();
    assert(html.includes("Live Swarm Board"));
    console.log(`   PASS: File ownership guard, benchmark scanner, and Web Board (${url}) verified.`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

await testHygieneAndSchemas();
await testMcpDualFraming();
await testOwnershipAndIntegrityAndBoard();
console.log("\nALL STATIC & UNIT VALIDATIONS PASSED.");
