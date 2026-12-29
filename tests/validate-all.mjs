import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  appendBoardPost,
  ensureSwarmDirectories,
  extractMentionsFromText,
  listPosts,
  writeMember,
} from "../plugins/power-agent-modes/scripts/lib/file-store.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_ROOT = path.join(REPO_ROOT, "plugins", "power-agent-modes");
const PAM_CLI = path.join(PLUGIN_ROOT, "scripts", "pam.mjs");

function runPam(args, input = null, extraEnv = null) {
  const out = execFileSync(process.execPath, [PAM_CLI, ...args], {
    encoding: "utf8",
    input: input ?? undefined,
    env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
    timeout: 20_000,
  });
  return JSON.parse(out.trim());
}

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

function parseSkillFrontmatter(content, relPath) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  assert(match, `Missing YAML frontmatter in ${relPath}`);
  const lines = match[1].split(/\r?\n/);
  const topKeys = new Set();
  const fields = {};
  const metadata = {};
  let currentKey = null;
  let inMetadata = false;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const topMatch = line.match(/^([a-zA-Z0-9_-]+):(.*)$/);
    if (topMatch) {
      const key = topMatch[1];
      const rawVal = topMatch[2].trim();
      topKeys.add(key);
      inMetadata = key === "metadata";
      currentKey = key;
      if (!inMetadata) {
        fields[key] = rawVal.replace(/^["']|["']$/g, "");
      }
      continue;
    }
    if (inMetadata) {
      const metaMatch = line.match(/^\s+([a-zA-Z0-9_-]+):\s*(.*)$/);
      if (metaMatch) {
        metadata[metaMatch[1]] = metaMatch[2].trim().replace(/^["']|["']$/g, "");
      }
    } else if (currentKey && /^\s+/.test(line)) {
      fields[currentKey] = `${fields[currentKey] ? `${fields[currentKey]} ` : ""}${line.trim()}`;
    }
  }
  return { topKeys, fields, metadata };
}

function parseOpenAiYaml(content, relPath) {
  assert(/^interface:\s*$/m.test(content), `Missing 'interface:' root in ${relPath}`);
  const fields = {};
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^\s+([a-z0-9_]+):\s*(.+)$/);
    if (m) {
      fields[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
  }
  return fields;
}

async function testHygieneZeroSqliteZeroMcpAndSchemas() {
  console.log("1. Checking repository hygiene, zero-SQLite, zero-MCP, skill frontmatter/openai.yaml, and manifest consistency...");
  const files = walkFiles(REPO_ROOT);
  assert(files.length >= 20, `Expected at least 20 repo files, found ${files.length}`);
  assert(!fs.existsSync(path.join(PLUGIN_ROOT, ".mcp.json")), ".mcp.json must not exist in Zero-MCP architecture");
  assert(!fs.existsSync(path.join(PLUGIN_ROOT, "server")), "legacy server/ directory must be removed");

  const secretPatterns = [
    /sk-[a-zA-Z0-9]{20,}/,
    /ghp_[a-zA-Z0-9]{20,}/,
    /github_pat_[a-zA-Z0-9_]{20,}/,
    /C:\\Users\\/i,
    /C:\/Users\//i,
    /[A-Za-z]:\\(?:Dev|GoogleDrive|OneDrive)\\/i,
    /[A-Za-z]:\/(?:Dev|GoogleDrive|OneDrive)\//i,
    /\[TODO:/,
  ];

  for (const file of files) {
    const base = path.basename(file);
    if (file.endsWith(".png") || base === "validate-all.mjs") continue;
    const text = fs.readFileSync(file, "utf8");
    for (const pat of secretPatterns) {
      assert(!pat.test(text), `Hygiene violation (${pat}) in ${path.relative(REPO_ROOT, file)}`);
    }
    if (file.endsWith(".mjs") || file.endsWith(".js")) {
      assert(
        !text.includes("node:sqlite") && !text.includes("DatabaseSync"),
        `Forbidden SQLite reference found in ${path.relative(REPO_ROOT, file)}`
      );
    }
  }

  const EXPECTED_SKILLS = ["boost", "learn", "one-bot", "swarm", "swarm-it", "teamwork", "workflow"];
  const SAFE_FRONTMATTER_KEYS = new Set(["name", "description", "license", "allowed-tools", "metadata"]);

  const actualSkillDirs = fs
    .readdirSync(path.join(PLUGIN_ROOT, "skills"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  assert.deepEqual(actualSkillDirs, EXPECTED_SKILLS, `Skill directories mismatch: ${actualSkillDirs.join(", ")}`);

  for (const skillName of EXPECTED_SKILLS) {
    const skillMdRel = `plugins/power-agent-modes/skills/${skillName}/SKILL.md`;
    const skillMdPath = path.join(REPO_ROOT, skillMdRel);
    assert(fs.existsSync(skillMdPath), `Missing ${skillMdRel}`);
    const fm = parseSkillFrontmatter(fs.readFileSync(skillMdPath, "utf8"), skillMdRel);
    assert.equal(fm.fields.name, skillName, `${skillMdRel} frontmatter name must match folder '${skillName}'`);
    assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fm.fields.name), `${skillMdRel} name must be lowercase kebab-case`);
    assert(fm.fields.description && fm.fields.description.length > 20, `${skillMdRel} must provide a meaningful description`);
    assert(fm.fields.description.length <= 1024, `${skillMdRel} description exceeds 1024 chars (${fm.fields.description.length})`);
    assert.equal(fm.fields.license, "MIT", `${skillMdRel} must declare license: MIT`);
    assert(fm.metadata.version && /^\d+\.\d+\.\d+$/.test(fm.metadata.version), `${skillMdRel} must declare semver metadata.version`);
    for (const key of fm.topKeys) {
      assert(SAFE_FRONTMATTER_KEYS.has(key), `${skillMdRel} uses non-portable frontmatter key '${key}'`);
    }

    const yamlRel = `plugins/power-agent-modes/skills/${skillName}/agents/openai.yaml`;
    const yamlPath = path.join(REPO_ROOT, yamlRel);
    assert(fs.existsSync(yamlPath), `Missing ${yamlRel}`);
    const y = parseOpenAiYaml(fs.readFileSync(yamlPath, "utf8"), yamlRel);
    assert(y.display_name && y.display_name.length >= 3, `${yamlRel} missing display_name`);
    assert(y.short_description && y.short_description.length >= 10, `${yamlRel} missing short_description`);
    assert(/^#[0-9A-Fa-f]{6}$/.test(y.brand_color || ""), `${yamlRel} invalid brand_color: ${y.brand_color}`);
    assert(
      (y.default_prompt || "").startsWith(`/${skillName} `),
      `${yamlRel} default_prompt must start with '/${skillName} '`
    );
  }

  const manifests = {};
  for (const relJson of [
    ".claude-plugin/marketplace.json",
    ".agents/plugins/marketplace.json",
    "plugins/power-agent-modes/.claude-plugin/plugin.json",
    "plugins/power-agent-modes/.codex-plugin/plugin.json",
    "plugins/power-agent-modes/.zcode-plugin/plugin.json",
  ]) {
    const parsed = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, relJson), "utf8"));
    assert(typeof parsed === "object" && parsed !== null, `Invalid JSON object in ${relJson}`);
    assert(!("mcpServers" in parsed), `Manifest ${relJson} must not register mcpServers`);
    manifests[relJson] = parsed;
  }

  const claudeMkt = manifests[".claude-plugin/marketplace.json"];
  const codexMkt = manifests[".agents/plugins/marketplace.json"];
  const claudePlug = manifests["plugins/power-agent-modes/.claude-plugin/plugin.json"];
  const codexPlug = manifests["plugins/power-agent-modes/.codex-plugin/plugin.json"];
  const zcodePlug = manifests["plugins/power-agent-modes/.zcode-plugin/plugin.json"];

  assert(!("metadata" in claudeMkt && claudeMkt.metadata && "pluginRoot" in claudeMkt.metadata), "marketplace.json must not use metadata.pluginRoot");
  assert.equal(claudeMkt.plugins[0].source, "./plugins/power-agent-modes");
  assert.equal(codexMkt.plugins[0].source.path, "./plugins/power-agent-modes");

  const expectedVersion = claudePlug.version;
  assert(/^\d+\.\d+\.\d+$/.test(expectedVersion), `Invalid plugin version: ${expectedVersion}`);
  assert.equal(claudeMkt.version, expectedVersion, "marketplace.json version mismatch");
  assert.equal(codexPlug.version, expectedVersion, ".codex-plugin/plugin.json version mismatch");
  assert.equal(zcodePlug.version, expectedVersion, ".zcode-plugin/plugin.json version mismatch");

  assert.equal(codexPlug.skills, "./skills/", ".codex-plugin/plugin.json must declare skills: './skills/'");
  assert(!("hooks" in codexPlug) && !("agents" in codexPlug), ".codex-plugin/plugin.json must not declare hooks or agents");
  assert(
    Array.isArray(codexPlug.interface?.defaultPrompt) && codexPlug.interface.defaultPrompt.length === EXPECTED_SKILLS.length,
    `.codex-plugin/plugin.json interface.defaultPrompt must list all ${EXPECTED_SKILLS.length} skills`
  );
  for (const skillName of EXPECTED_SKILLS) {
    assert(
      codexPlug.interface.defaultPrompt.some((p) => typeof p === "string" && p.startsWith(`/${skillName} `)),
      `.codex-plugin/plugin.json interface.defaultPrompt missing '/${skillName} ' entry`
    );
  }
  assert.equal(zcodePlug.skills, "./skills", ".zcode-plugin/plugin.json must declare skills: './skills'");
  assert.equal(zcodePlug.agents, "./agents", ".zcode-plugin/plugin.json must declare agents: './agents'");

  for (const [label, obj] of [
    [".claude-plugin/marketplace.json plugins[0]", claudeMkt.plugins[0]],
    [".claude-plugin/plugin.json", claudePlug],
    [".codex-plugin/plugin.json", codexPlug],
    [".zcode-plugin/plugin.json", zcodePlug],
  ]) {
    assert(Array.isArray(obj.keywords), `${label} must define keywords array`);
    for (const skillName of EXPECTED_SKILLS) {
      assert(obj.keywords.includes(skillName), `${label} keywords missing '${skillName}'`);
      assert((obj.description || "").includes(`/${skillName}`), `${label} description must reference '/${skillName}'`);
    }
  }

  for (const docRel of ["README.md", "README.en.md", "CHANGELOG.md"]) {
    const docText = fs.readFileSync(path.join(REPO_ROOT, docRel), "utf8");
    assert(docText.includes("/one-bot") && docText.includes("/swarm-it"), `${docRel} must document /one-bot and /swarm-it`);
  }
  const changelogText = fs.readFileSync(path.join(REPO_ROOT, "CHANGELOG.md"), "utf8");
  assert(changelogText.includes(`## [${expectedVersion}]`), `CHANGELOG.md missing heading for [${expectedVersion}]`);

  for (const agentMd of ["pam-auditor.md", "pam-challenger.md", "pam-critic.md"]) {
    const content = fs.readFileSync(path.join(PLUGIN_ROOT, "agents", agentMd), "utf8");
    assert(!content.includes("`PASS` or `REJECT`"), `${agentMd} must use aligned PASS/REVISE/FAIL verdicts`);
    assert(content.includes("`PASS`, `REVISE`, or `FAIL`"), `${agentMd} must declare PASS, REVISE, or FAIL`);
    assert(/^---\r?\nname:\s+[a-z0-9-]+\r?\ndescription:\s*\|\r?\n  /m.test(content), `${agentMd} must use indented YAML block scalar for multi-line description`);
  }
  console.log("   PASS: Zero SQLite, zero MCP servers, 7-skill frontmatter/openai.yaml & 3-platform manifest consistency verified.");
}

async function testPamCliSwarmAndDetachedWebBoard() {
  console.log("2. Testing scripts/pam.mjs native Swarm CLI, detached Live Web Board, Glossary, Matrix View & CSV...");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-cli-swarm-"));
  let swarmId = null;
  try {
    const init = runPam(["swarm", "init", "--cwd", tmpDir, "--title", "Native Subagent Swarm Test"]);
    assert.equal(init.ok, true);
    swarmId = init.swarmId;
    assert(init.webBoardUrl && init.webBoardUrl.startsWith("http://127.0.0.1:"), "Detached Web Board URL expected");
    assert(fs.existsSync(init.csvPath), "board-summary.csv must exist");

    // Verify default native driver on swarm add
    const added = runPam([
      "swarm", "add", "--cwd", tmpDir, "--swarm", swarmId,
      "--name", "backend", "--role", "worker",
      "--brief", "Own src/api.mjs and report @verifier",
    ]);
    assert.equal(added.member.driver, "native");
    assert.equal(added.member.state, "working");

    runPam([
      "swarm", "add", "--cwd", tmpDir, "--swarm", swarmId,
      "--name", "verifier", "--role", "verifier",
      "--brief", "Verify diffs and tests",
    ]);

    // Post via --stdin (PowerShell-safe) and record native subagent session_id for 0-token sleep-resume
    const posted = runPam(
      [
        "swarm", "post", "--cwd", tmpDir, "--swarm", swarmId,
        "--sender", "backend", "--session", "agent_native_backend_01", "--stdin",
      ],
      "@verifier @coordinator Implemented `src/api.mjs`, 12/12 tests green."
    );
    assert.equal(posted.ok, true);
    assert.deepEqual(posted.post.mentions.sort(), ["coordinator", "verifier"]);

    // Verify worker transitioned to 0-token waiting state with recorded session_id, and wakes cleanly
    const afterPostStatus = runPam(["swarm", "status", "--cwd", tmpDir, "--swarm", swarmId]);
    const backendMember = afterPostStatus.members.find((m) => m.name === "backend");
    assert.equal(backendMember.state, "waiting");
    assert.equal(backendMember.session_id, "agent_native_backend_01");

    const woken = runPam(["swarm", "state", "--cwd", tmpDir, "--swarm", swarmId, "--name", "backend", "--state", "working"]);
    assert.equal(woken.member.state, "working");
    assert.equal(woken.member.session_id, "agent_native_backend_01");
    runPam(["swarm", "state", "--cwd", tmpDir, "--swarm", swarmId, "--name", "backend", "--state", "waiting"]);

    // Verify Live Web Board HTTP endpoints
    const htmlRes = await (await fetch(init.webBoardUrl)).text();
    assert(htmlRes.includes('data-theme="dark"'), "Board HTML must default to dark theme");
    assert(htmlRes.includes("BUILTIN_EXACT") && htmlRes.includes("btn-glossary"), "Board HTML must include glossary");
    assert(htmlRes.includes('data-glayout="matrix"') && htmlRes.includes("矩阵视图"), "Board HTML must include Matrix View");

    const glBadCt = await fetch(new URL(`/api/glossary?id=${encodeURIComponent(swarmId)}`, init.webBoardUrl), {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ glossary: { backend: "CSRF" } }),
    });
    assert.equal(glBadCt.status, 415, "Non-JSON simple POST must be rejected with 415");

    const healthJson = await (await fetch(new URL("/api/health", init.webBoardUrl))).json();
    assert.equal(healthJson.service, "pam-board");
    assert.equal(healthJson.pid, init.boardPid);

    const glSave = await fetch(new URL(`/api/glossary?id=${encodeURIComponent(swarmId)}`, init.webBoardUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ glossary: { backend: "网关后端" }, displayMode: "both" }),
    });
    assert.equal(glSave.status, 200);

    const apiJson = await (await fetch(new URL(`/api/swarm?id=${encodeURIComponent(swarmId)}`, init.webBoardUrl))).json();
    assert.equal(apiJson.meta.glossary.backend, "网关后端");
    assert(apiJson.posts.length >= 3);

    const rawRes = await fetch(
      new URL(`/api/post-raw?id=${encodeURIComponent(swarmId)}&file=${encodeURIComponent(posted.post.markdownFile)}`, init.webBoardUrl)
    );
    assert.equal(rawRes.status, 200);
    assert((await rawRes.text()).includes("src/api.mjs"));

    const badTraversal = await fetch(
      new URL(`/api/post-raw?id=${encodeURIComponent(swarmId)}&file=../meta.json`, init.webBoardUrl)
    );
    assert.equal(badTraversal.status, 400);

    const csvRes = await fetch(new URL(`/api/swarm.csv?id=${encodeURIComponent(swarmId)}`, init.webBoardUrl));
    const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
    assert(csvBytes[0] === 0xef && csvBytes[1] === 0xbb && csvBytes[2] === 0xbf, "Exported CSV bytes must start with UTF-8 BOM");
    const dlCsv = Buffer.from(csvBytes).toString("utf8");
    assert(dlCsv.includes("backend"));

    // Close swarm and stop detached board cleanly
    runPam(["swarm", "post", "--cwd", tmpDir, "--swarm", swarmId, "--sender", "coordinator", "--body", "@all SWARM_DONE"]);
    const st = runPam(["swarm", "status", "--cwd", tmpDir, "--swarm", swarmId]);
    assert.equal(st.meta.status, "completed");

    const stopped = runPam(["board", "stop", "--cwd", tmpDir, "--swarm", swarmId]);
    assert.equal(stopped.ok, true);
    assert.equal(stopped.stopped, true);
    const bStatus = runPam(["board", "status", "--cwd", tmpDir, "--swarm", swarmId]);
    assert.equal(bStatus.running, false);
    console.log(`   PASS: Native Swarm CLI, detached Web Board (${init.webBoardUrl}), Glossary, Matrix View & clean stop verified.`);
  } finally {
    if (swarmId) {
      try { runPam(["board", "stop", "--cwd", tmpDir, "--swarm", swarmId]); } catch {}
    }
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
  }
}

async function testConcurrencyGuardAndNativeTeamwork() {
  console.log("3. Testing 25-way concurrent wx posts, Lite .md compat, CLI SHA-256 rollback & native Teamwork gates...");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-cli-tw-"));
  try {
    // 25 concurrent atomic posts + Lite-mode bare markdown compatibility
    const storeDir = path.join(tmpDir, "swarm-store");
    ensureSwarmDirectories(storeDir);
    writeMember(storeDir, { name: "coordinator", role: "coordinator", driver: "native", state: "waiting", created_order: 0 });
    writeMember(storeDir, { name: "api", role: "worker", driver: "native", state: "waiting", created_order: 1 });
    writeMember(storeDir, { name: "verifier", role: "verifier", driver: "native", state: "waiting", created_order: 2 });

    assert.deepEqual(
      extractMentionsFromText("Hey @api and @verifier check this", ["coordinator", "api", "verifier"]),
      ["api", "verifier"]
    );

    await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        Promise.resolve().then(() =>
          appendBoardPost(storeDir, {
            sender: i % 2 === 0 ? "api" : "coordinator",
            body: `@verifier Post ${i + 1} with commas, "quotes", 中文, and multiline code:\n\`\`\`js\nconst a = "hello, world";\n\`\`\``,
          })
        )
      )
    );
    fs.writeFileSync(path.join(storeDir, "posts", "0026-verifier.md"), "@coordinator Lite plain markdown ok!", "utf8");
    const posts = listPosts(storeDir);
    assert.equal(posts.length, 26);
    assert.deepEqual(posts[25].mentions, ["coordinator"]);
    const csvLines = fs.readFileSync(path.join(storeDir, "board-summary.csv"), "utf8").trim().split("\r\n");
    assert.equal(csvLines.length, 26);

    // Cross-invocation CLI SHA-256 guard + Teamwork milestone lifecycle
    const projDir = path.join(tmpDir, "tw-proj");
    fs.mkdirSync(projDir, { recursive: true });
    fs.writeFileSync(path.join(projDir, "allowed.mjs"), "export const x = 1;\n");
    fs.writeFileSync(path.join(projDir, "protected.mjs"), "export const secret = 42;\n");

    const initTw = runPam(
      ["teamwork", "init", "--cwd", projDir, "--stdin"],
      JSON.stringify({
        projectName: "Native Teamwork Test",
        goal: "Verify native milestone flow with SHA-256 ownership & benchmark scan",
        integrityMode: "benchmark",
        milestones: [
          {
            id: "M1",
            title: "Update allowed.mjs",
            objectives: ["Set x = 2"],
            exclusiveFiles: ["allowed.mjs"],
            verifyCommand: 'node -e "import(\'./allowed.mjs\').then(m => { if (m.x !== 2) process.exit(1); })"',
          },
        ],
      })
    );
    assert.equal(initTw.ok, true);
    assert(fs.readFileSync(initTw.csvPath, "utf8").startsWith("\uFEFF"));

    const beginRes = runPam(["teamwork", "begin", "--cwd", projDir, "--milestone", "M1"]);
    assert.equal(beginRes.ok, true);

    // Simulate worker modifying both allowed and forbidden files + adding bad import
    fs.writeFileSync(path.join(projDir, "allowed.mjs"), 'import lodash from "lodash";\nexport const x = 2;\n');
    fs.writeFileSync(path.join(projDir, "protected.mjs"), "export const secret = 999;\n");

    const checkFail = runPam(["teamwork", "check", "--cwd", projDir, "--milestone", "M1"]);
    assert.equal(checkFail.ok, false);
    assert.equal(checkFail.ownership.ok, false, "Unauthorized edit to protected.mjs must be caught");
    assert.equal(fs.readFileSync(path.join(projDir, "protected.mjs"), "utf8"), "export const secret = 42;\n");
    assert(checkFail.violations.length >= 1, "Benchmark scanner must flag lodash import");

    // Fix allowed.mjs cleanly and re-check
    fs.writeFileSync(path.join(projDir, "allowed.mjs"), "export const x = 2;\n");
    const checkPass = runPam(["teamwork", "check", "--cwd", projDir, "--milestone", "M1"]);
    assert.equal(checkPass.ok, true);

    // Verify REJECT alias gracefully normalizes to FAIL -> needs_revision before retry PASS
    const rejectGate = runPam([
      "teamwork", "gate", "--cwd", projDir, "--milestone", "M1",
      "--gate", "Critic", "--verdict", "REJECT", "--summary", "Initial nit",
    ]);
    assert.equal(rejectGate.verdict, "FAIL");
    assert.equal(rejectGate.milestoneStatus, "needs_revision");

    for (const g of ["Critic", "Challenger", "Auditor"]) {
      runPam(["teamwork", "gate", "--cwd", projDir, "--milestone", "M1", "--gate", g, "--verdict", "PASS", "--summary", `${g} passed`]);
    }
    const finalGate = runPam(["teamwork", "gate", "--cwd", projDir, "--gate", "SuccessAuditor", "--verdict", "PASS", "--summary", "All green"]);
    assert.equal(finalGate.projectStatus, "completed");

    const twStatus = runPam(["teamwork", "status", "--cwd", projDir]);
    assert.equal(twStatus.status, "completed");
    assert.equal(twStatus.milestones[0].status, "completed");

    // Verify .teamwork/snapshots/ does not recursively nest prior snapshots across milestones
    const m1Size = fs.statSync(path.join(projDir, ".teamwork", "snapshots", "M1.json")).size;
    runPam(["teamwork", "begin", "--cwd", projDir, "--milestone", "M1"]);
    const m1RetrySize = fs.statSync(path.join(projDir, ".teamwork", "snapshots", "M1.json")).size;
    assert.equal(m1RetrySize, m1Size, "Teamwork snapshot size must remain O(1) across repeated milestone snapshots");
    console.log("   PASS: 25 concurrent posts, Lite .md compat, O(1) non-nesting snapshots, SHA-256 rollback & Teamwork gates verified.");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
  }
}

async function testWorktreeCrossRunGuardsAndIdleBoardExit() {
  console.log("4. Testing Git worktree add/merge, cross-run accessMode/model routing, and post-completion board auto-sleep...");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-cli-wt-"));
  let idleSwarmId = null;
  try {
    // 4a. Git worktree creation & merge through pam.mjs swarm add --workspace worktree / swarm merge
    const repoDir = path.join(tmpDir, "git-repo");
    fs.mkdirSync(repoDir, { recursive: true });
    execFileSync("git", ["init"], { cwd: repoDir, stdio: "ignore" });
    execFileSync("git", ["config", "user.email", "pam-test@example.com"], { cwd: repoDir, stdio: "ignore" });
    execFileSync("git", ["config", "user.name", "PAM Test"], { cwd: repoDir, stdio: "ignore" });
    fs.writeFileSync(path.join(repoDir, "README.md"), "# test\n", "utf8");
    execFileSync("git", ["add", "-A"], { cwd: repoDir, stdio: "ignore" });
    execFileSync("git", ["commit", "-m", "init"], { cwd: repoDir, stdio: "ignore" });

    const sw = runPam(["swarm", "init", "--cwd", repoDir, "--title", "Worktree Test", "--no-board"]);
    const wtWorker = runPam([
      "swarm", "add", "--cwd", repoDir, "--swarm", sw.swarmId,
      "--name", "api", "--workspace", "worktree", "--brief", "Create api.mjs in isolated worktree",
    ]);
    assert(wtWorker.worktreePath && fs.existsSync(wtWorker.worktreePath), "Worktree directory must exist");
    fs.writeFileSync(path.join(wtWorker.worktreePath, "api.mjs"), "export const ok = true;\n", "utf8");

    const merged = runPam(["swarm", "merge", "--cwd", repoDir, "--swarm", sw.swarmId, "--name", "api"]);
    assert.equal(merged.ok, true);
    assert.equal(merged.mergeResult.merged, true);
    assert(fs.existsSync(path.join(repoDir, "api.mjs")), "Merged worktree file must land in parent repo");
    assert(!fs.existsSync(wtWorker.worktreePath), "Worktree directory must be removed after merge");

    // Conflicting worktree merge must abort cleanly, exit non-zero, and preserve worktree_path for --discard
    const wtConflict = runPam([
      "swarm", "add", "--cwd", repoDir, "--swarm", sw.swarmId,
      "--name", "conflict-w", "--workspace", "worktree", "--brief", "Conflicting edit test",
    ]);
    fs.writeFileSync(path.join(repoDir, "README.md"), "# main branch line\n", "utf8");
    execFileSync("git", ["add", "README.md"], { cwd: repoDir, stdio: "ignore" });
    execFileSync("git", ["commit", "-m", "main edit"], { cwd: repoDir, stdio: "ignore" });
    fs.writeFileSync(path.join(wtConflict.worktreePath, "README.md"), "# conflicting worker line\n", "utf8");
    let conflictCaught = false;
    try {
      runPam(["swarm", "merge", "--cwd", repoDir, "--swarm", sw.swarmId, "--name", "conflict-w"]);
    } catch {
      conflictCaught = true;
    }
    assert.equal(conflictCaught, true, "Conflicting worktree merge must exit non-zero");
    assert(!fs.existsSync(path.join(repoDir, ".git", "MERGE_HEAD")), "Failed merge must abort cleanly without leaving MERGE_HEAD");
    const discarded = runPam(["swarm", "merge", "--cwd", repoDir, "--swarm", sw.swarmId, "--name", "conflict-w", "--discard"]);
    assert.equal(discarded.mergeResult.discarded, true);
    assert(!fs.existsSync(wtConflict.worktreePath), "Preserved worktree_path must allow clean --discard");

    // 4b. cross-run --dry-run accessMode, heavy-role model selection, and --resume wiring
    const modelEnv = { PAM_HEAVY_MODEL: "heavy-pro-test", PAM_FAST_MODEL: "fast-worker-test" };

    const claudeRo = runPam(
      ["cross-run", "--driver", "claude", "--cwd", repoDir, "--role", "verifier", "--readonly", "--dry-run", "--prompt", "audit"],
      null,
      modelEnv
    );
    assert.equal(claudeRo.accessMode, "read-only");
    assert.equal(claudeRo.model, "heavy-pro-test");
    assert(claudeRo.args.includes("Write,Edit,Bash"), "Claude read-only must disallow Write,Edit,Bash");

    const claudeVerify = runPam(
      ["cross-run", "--driver", "claude", "--cwd", repoDir, "--role", "challenger", "--dry-run", "--prompt", "challenge"],
      null,
      modelEnv
    );
    assert.equal(claudeVerify.accessMode, "verify");
    assert.equal(claudeVerify.model, "heavy-pro-test");
    assert(claudeVerify.args.includes("Write,Edit"), "Claude verify mode must disallow Write,Edit while keeping Bash");

    const codexVerify = runPam(
      ["cross-run", "--driver", "codex", "--cwd", repoDir, "--role", "verifier", "--dry-run", "--prompt", "verify"],
      null,
      modelEnv
    );
    assert.equal(codexVerify.accessMode, "verify");
    assert.equal(codexVerify.model, "heavy-pro-test");
    const sIdx = codexVerify.args.indexOf("-s");
    assert(sIdx !== -1 && codexVerify.args[sIdx + 1] === "read-only", "Codex verify mode must enforce -s read-only sandbox");

    const codexWorkerResume = runPam(
      ["cross-run", "--driver", "codex", "--cwd", repoDir, "--role", "worker", "--resume", "thread_12345", "--dry-run", "--prompt", "continue"],
      null,
      modelEnv
    );
    assert.equal(codexWorkerResume.accessMode, "write");
    assert.equal(codexWorkerResume.model, "fast-worker-test");
    assert.equal(codexWorkerResume.sessionId, "thread_12345");
    assert(codexWorkerResume.args.includes("resume") && codexWorkerResume.args.includes("thread_12345"));

    // 4c. Detached Web Board auto-exits after post-completion idle timeout
    const idleDir = path.join(tmpDir, "idle-board");
    fs.mkdirSync(idleDir, { recursive: true });
    const idleSwarm = runPam([
      "swarm", "init", "--cwd", idleDir, "--title", "Idle Auto-Exit Test", "--idle-timeout-sec", "1",
    ]);
    idleSwarmId = idleSwarm.swarmId;
    assert.equal(runPam(["board", "status", "--cwd", idleDir, "--swarm", idleSwarmId]).running, true);

    runPam(["swarm", "post", "--cwd", idleDir, "--swarm", idleSwarmId, "--sender", "coordinator", "--body", "@all SWARM_DONE"]);
    await new Promise((r) => setTimeout(r, 1700));
    const afterIdle = runPam(["board", "status", "--cwd", idleDir, "--swarm", idleSwarmId]);
    assert.equal(afterIdle.running, false, "Completed detached Web Board must auto-exit after idle timeout");
    console.log("   PASS: Git worktree add/merge, cross-run sandboxing & model routing, and idle board auto-exit verified.");
  } finally {
    if (idleSwarmId) {
      try { runPam(["board", "stop", "--cwd", path.join(tmpDir, "idle-board"), "--swarm", idleSwarmId]); } catch {}
    }
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
  }
}

async function testSwarm20SentinelNarratorChannelsAndShards() {
  console.log("5. Testing Swarm 2.0: 0-Token Stall Sentinel, Channels/@#channel, Sharded Pools/@group, #seq refs, Narrator view & UI Reel...");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-swarm20-"));
  let swarmId = null;
  try {
    const sw = runPam(["swarm", "init", "--cwd", tmpDir, "--title", "Swarm 2.0 Parity Test"]);
    swarmId = sw.swarmId;

    // 5a. Channels create / list / subscribe / archive
    const chBe = runPam(["swarm", "channel", "create", "--cwd", tmpDir, "--swarm", swarmId, "--channel", "backend", "--topic", "API work"]);
    assert.equal(chBe.channel.name, "backend");
    runPam(["swarm", "channel", "create", "--cwd", tmpDir, "--swarm", swarmId, "--channel", "ui", "--topic", "Frontend UI"]);

    // 5b. Sharded pool creation (--tasks-json) + @group & @#channel mention resolution
    const pool = runPam([
      "swarm", "add", "--cwd", tmpDir, "--swarm", swarmId,
      "--name", "scanner", "--channels", "backend", "--state", "waiting",
      "--tasks-json", '["src/auth.mjs","src/pay.mjs"]',
      "--brief", "Audit assigned module.",
    ]);
    assert.equal(pool.group, "scanner");
    assert.equal(pool.members.length, 2);
    assert.deepEqual(pool.members.map((m) => m.name), ["scanner-1", "scanner-2"]);

    runPam(["swarm", "add", "--cwd", tmpDir, "--swarm", swarmId, "--name", "designer", "--channels", "ui", "--state", "waiting", "--brief", "Own UI layout"]);

    // Pre-registered sleeping @verifier with onboarding brief must NOT trigger false unanswered_mention stall
    runPam(["swarm", "add", "--cwd", tmpDir, "--swarm", swarmId, "--name", "verifier", "--role", "verifier", "--state", "waiting", "--brief", "Audit diffs when pinged"]);
    const docPreWake = runPam(["swarm", "doctor", "--cwd", tmpDir, "--swarm", swarmId]);
    assert(!docPreWake.issues.some((i) => i.target === "verifier"), "Pre-registered waiting @verifier must not trigger false unanswered_mention");

    // @scanner expands to scanner-1 + scanner-2; #1 extracted as ref while `#99` inside inline code is ignored
    const groupPost = runPam([
      "swarm", "post", "--cwd", tmpDir, "--swarm", swarmId,
      "--sender", "coordinator", "--channel", "main",
      "--body", "@scanner please reconcile #1 (ignore `#99` in code)",
    ]);
    assert.deepEqual(groupPost.post.mentions.sort(), ["scanner-1", "scanner-2"]);
    assert.deepEqual(groupPost.post.refs, [1]);

    // @#ui wakes channel subscribers (designer) without waking backend scanners
    const chMentionPost = runPam([
      "swarm", "post", "--cwd", tmpDir, "--swarm", swarmId,
      "--sender", "coordinator", "--channel", "main",
      "--body", "@#ui confirm button alignment against #2",
    ]);
    assert.deepEqual(chMentionPost.post.mentions, ["designer"]);
    assert.deepEqual(chMentionPost.post.refs, [2]);

    // 5c. Zero-Token Stall Sentinel: unanswered mentions detected while everyone is waiting
    const docUnanswered = runPam(["swarm", "doctor", "--cwd", tmpDir, "--swarm", swarmId]);
    assert.equal(docUnanswered.stalled, true);
    assert(docUnanswered.issues.some((i) => i.kind === "unanswered_mention" && i.target === "designer"));

    // Simulate real ping-pong mutual-wait cycle between scanner-1 and scanner-2 (3+ back-and-forth turns)
    runPam(["swarm", "post", "--cwd", tmpDir, "--swarm", swarmId, "--sender", "designer", "--channel", "ui", "--body", "@coordinator [done] UI aligned"]);
    runPam(["swarm", "post", "--cwd", tmpDir, "--swarm", swarmId, "--sender", "scanner-1", "--channel", "backend", "--body", "@scanner-2 waiting for your schema"]);
    runPam(["swarm", "post", "--cwd", tmpDir, "--swarm", swarmId, "--sender", "scanner-2", "--channel", "backend", "--body", "@scanner-1 waiting for your token"]);
    runPam(["swarm", "post", "--cwd", tmpDir, "--swarm", swarmId, "--sender", "scanner-1", "--channel", "backend", "--body", "@scanner-2 still blocked on schema"]);
    const docCycle = runPam(["swarm", "doctor", "--cwd", tmpDir, "--swarm", swarmId]);
    assert.equal(docCycle.stalled, true);
    assert(docCycle.issues.some((i) => i.kind === "mutual_wait_cycle" && i.target === "coordinator"), "Must detect mutual_wait_cycle deadlock");

    // Active working member clears stall immediately
    runPam(["swarm", "state", "--cwd", tmpDir, "--swarm", swarmId, "--name", "scanner-1", "--state", "working"]);
    const docWorking = runPam(["swarm", "doctor", "--cwd", tmpDir, "--swarm", swarmId]);
    assert.equal(docWorking.stalled, false);
    assert.equal(docWorking.status, "working");
    runPam(["swarm", "state", "--cwd", tmpDir, "--swarm", swarmId, "--name", "scanner-1", "--state", "waiting"]);

    // Unaddressed worker result (no @mention)
    const unaddr = runPam(["swarm", "post", "--cwd", tmpDir, "--swarm", swarmId, "--sender", "scanner-1", "--channel", "backend", "--body", "Finished scan with no mention"]);
    assert.equal(unaddr.post.mentions.length, 0);
    const docUnaddr = runPam(["swarm", "doctor", "--cwd", tmpDir, "--swarm", swarmId]);
    assert.equal(docUnaddr.stalled, true);
    assert(docUnaddr.issues.some((i) => i.kind === "unaddressed_result" && i.target === "coordinator"));

    // Archive #ui and confirm posting to archived channel fails cleanly
    runPam(["swarm", "channel", "archive", "--cwd", tmpDir, "--swarm", swarmId, "--channel", "ui"]);
    let archiveBlocked = false;
    try {
      runPam(["swarm", "post", "--cwd", tmpDir, "--swarm", swarmId, "--sender", "designer", "--channel", "ui", "--body", "late post"]);
    } catch {
      archiveBlocked = true;
    }
    assert.equal(archiveBlocked, true, "Archived channel must reject new posts");

    // 5d. Narrator view.json & UI Progress Reel + Web Board HTTP endpoints
    const viewRes = runPam(
      ["swarm", "view", "--cwd", tmpDir, "--swarm", swarmId, "--stdin"],
      JSON.stringify({
        goal: { title: "Swarm 2.0 验收", line: "测试叙事总览与进度胶片" },
        running_summary: "验证中",
        threads: [
          { id: "t-be", title: "后端审计", goal: "扫描核心模块", state: "active", now: "处理分片中", owners: ["scanner-1", "scanner-2"], channel: "backend", progress: { done: 1, total: 2 }, refs: [1, 2] },
        ],
        attention: [
          { id: "att-1", kind: "decision", severity: "high", title: "确认接口字段", line: "见 #1 讨论", target: "coordinator", refs: [1] },
        ],
      })
    );
    assert.equal(viewRes.ok, true);

    const sampleSvg = path.join(tmpDir, "frame-1.svg");
    fs.writeFileSync(sampleSvg, '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120"><rect width="320" height="120" fill="#111114"/><text x="20" y="64" fill="#ededf0">Frame 1</text></svg>', "utf8");
    const reelRes = runPam([
      "swarm", "reel-add", "--cwd", tmpDir, "--swarm", swarmId,
      "--image", sampleSvg, "--seq", "2", "--caption", "Baseline UI frame",
    ]);
    assert.equal(reelRes.ok, true);
    assert.equal(reelRes.totalFrames, 1);

    // Check Web Board HTTP endpoints for Swarm 2.0
    const apiSnap = await (await fetch(new URL(`/api/swarm?id=${encodeURIComponent(swarmId)}`, sw.webBoardUrl))).json();
    assert(apiSnap.channels.length >= 3, "API snapshot must include channels");
    assert.equal(apiSnap.view.goal.title, "Swarm 2.0 验收");
    assert.equal(apiSnap.view.reel.frames.length, 1);

    const docHttp = await (await fetch(new URL(`/api/doctor?id=${encodeURIComponent(swarmId)}&grace=0`, sw.webBoardUrl))).json();
    assert.equal(docHttp.stalled, true);

    const assetOk = await fetch(new URL(`/api/asset?id=${encodeURIComponent(swarmId)}&file=${encodeURIComponent(reelRes.frame.path)}`, sw.webBoardUrl));
    assert.equal(assetOk.status, 200);
    assert((assetOk.headers.get("content-type") || "").includes("image/svg+xml"));
    assert((assetOk.headers.get("content-security-policy") || "").includes("sandbox"), "SVG asset must enforce CSP sandbox");

    const assetBad = await fetch(new URL(`/api/asset?id=${encodeURIComponent(swarmId)}&file=../meta.json`, sw.webBoardUrl));
    assert.equal(assetBad.status, 400);

    const html = await (await fetch(sw.webBoardUrl)).text();
    assert(html.includes("stall-banner") && html.includes("ov-reel-wrap") && html.includes("channel-bar"), "Board HTML must include Swarm 2.0 UI blocks");

    runPam(["board", "stop", "--cwd", tmpDir, "--swarm", swarmId]);
    console.log("   PASS: Swarm 2.0 0-Token Stall Sentinel, Channels, Sharded Pools, #seq refs, Narrator View & UI Progress Reel verified.");
  } finally {
    if (swarmId) {
      try { runPam(["board", "stop", "--cwd", tmpDir, "--swarm", swarmId]); } catch {}
    }
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
  }
}

async function testLearnAndWorkflowModes() {
  console.log("6. Testing /learn (detect, conflict check, idempotent upsert, BOM CSV) and /workflow (parallel/pipeline, JSON Schema validation, aggregation, dry-run)...");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pam-learn-wf-"));
  try {
    // 6a. /learn detect + check + dry-run + record + section-scoped insert + idempotent update + traversal guard
    fs.writeFileSync(path.join(tmpDir, "AGENTS.md"), "# Repo Rules\n\n- Existing powershell note.\n\n## Learned Rules\n\n## Deployment\n\nKeep deploy clean.\n", "utf8");
    fs.mkdirSync(path.join(tmpDir, ".agents", "skills", "demo-skill"), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, ".agents", "skills", "demo-skill", "SKILL.md"), "---\nname: demo-skill\n---\n", "utf8");

    const det = runPam(["learn", "detect", "--cwd", tmpDir]);
    assert.equal(det.ok, true);
    assert.equal(det.recommendedTarget, "AGENTS.md");
    assert.equal(det.localSkills.length, 1);

    const chk = runPam(["learn", "check", "--cwd", tmpDir, "--keywords", "powershell,nonexistent"]);
    assert.equal(chk.hasPotentialOverlap, true);
    assert.equal(chk.matches[0].file, "AGENTS.md");

    const dry = runPam(
      ["learn", "record", "--cwd", tmpDir, "--target", "AGENTS.md", "--slug", "ps-chain", "--title", "PS 5.1 chaining", "--dry-run", "--stdin"],
      "Use `;` instead of `&&` in Windows PowerShell 5.1."
    );
    assert.equal(dry.dryRun, true);
    assert(!fs.readFileSync(path.join(tmpDir, "AGENTS.md"), "utf8").includes("ps-chain"));

    const rec1 = runPam(
      [
        "learn", "record", "--cwd", tmpDir, "--target", "AGENTS.md",
        "--slug", "ps-chain", "--title", "PS 5.1 chaining",
        "--trigger", "Running shell commands on Windows",
        "--why", "PS 5.1 rejects &&", "--stdin",
      ],
      "Use `;` with `$ErrorActionPreference = 'Stop'` instead of `&&`."
    );
    assert.equal(rec1.ok, true);
    assert.equal(rec1.action, "appended");
    const afterFirstAgents = fs.readFileSync(path.join(tmpDir, "AGENTS.md"), "utf8");
    assert(
      afterFirstAgents.indexOf("pam-learn:ps-chain:start") < afterFirstAgents.indexOf("## Deployment"),
      "Learned rule must be inserted inside ## Learned Rules BEFORE trailing ## Deployment section"
    );
    assert(fs.readFileSync(rec1.csvPath, "utf8").startsWith("\uFEFF"), "lessons-log.csv must start with UTF-8 BOM");

    // Re-recording same slug must update cleanly in place (zero duplicates)
    const rec2 = runPam(
      ["learn", "record", "--cwd", tmpDir, "--target", "AGENTS.md", "--slug", "ps-chain", "--title", "PS 5.1 chaining (updated)", "--stdin"],
      "Use `;` and check `$LASTEXITCODE` instead of `&&`."
    );
    assert.equal(rec2.action, "updated");
    assert.equal(rec2.totalLessons, 1);
    const agentsMd = fs.readFileSync(path.join(tmpDir, "AGENTS.md"), "utf8");
    assert.equal((agentsMd.match(/pam-learn:ps-chain:start/g) || []).length, 1);
    assert(agentsMd.includes("PS 5.1 chaining (updated)"));

    const listed = runPam(["learn", "list", "--cwd", tmpDir]);
    assert.equal(listed.totalLessons, 1);

    let traversalBlocked = false;
    try {
      runPam(["learn", "record", "--cwd", tmpDir, "--target", "../escape.md", "--title", "Bad", "--rule", "No"]);
    } catch {
      traversalBlocked = true;
    }
    assert.equal(traversalBlocked, true, "learn record must block path traversal outside workspace");

    // 6b. /workflow parallel wave scheduling, strict JSON Schema rejection, aggregation (MD + BOM CSV + JSON)
    const wfInit = runPam(
      ["workflow", "init", "--cwd", tmpDir, "--stdin"],
      JSON.stringify({
        title: "API Route Audit",
        mode: "parallel",
        concurrency: 2,
        promptTemplate: "Audit {{input}} and return JSON.",
        outputSchema: {
          type: "object",
          required: ["file", "risk", "issues", "summary"],
          additionalProperties: false,
          properties: {
            file: { type: "string" },
            risk: { type: "string", enum: ["low", "medium", "high"] },
            issues: { type: "array", items: { type: "string" } },
            summary: { type: "string", minLength: 1 },
          },
        },
        items: [
          { id: "auth", phase: "security", input: "src/auth.ts" },
          { id: "orders", phase: "security", input: "src/orders.ts" },
          { id: "billing", phase: "billing", input: "src/billing.ts" },
        ],
      })
    );
    assert.equal(wfInit.ok, true);
    assert.equal(wfInit.totalItems, 3);

    const wave1 = runPam(["workflow", "next", "--cwd", tmpDir, "--workflow", wfInit.workflowId]);
    assert.equal(wave1.batchSize, 2);
    assert.equal(wave1.remainingPending, 3);

    // Invalid payload must be rejected deterministically by schema validator
    const badSubmit = runPam(
      ["workflow", "submit", "--cwd", tmpDir, "--workflow", wfInit.workflowId, "--item", "auth", "--stdin"],
      JSON.stringify({ file: "src/auth.ts", risk: "CRITICAL_INVALID", extra: true })
    );
    assert.equal(badSubmit.ok, false);
    assert.equal(badSubmit.accepted, false);
    assert(badSubmit.schemaErrors.length >= 2, "Must report enum, missing required, and additionalProperties errors");

    // Valid payloads (including fenced JSON output from a native subagent) must be accepted
    const ok1 = runPam(
      ["workflow", "submit", "--cwd", tmpDir, "--workflow", wfInit.workflowId, "--item", "auth", "--session", "agent_wf_1", "--stdin"],
      '```json\n{"file":"src/auth.ts","risk":"low","issues":[],"summary":"Clean auth checks"}\n```'
    );
    assert.equal(ok1.ok, true);
    assert.equal(ok1.accepted, true);

    const ok2 = runPam(
      ["workflow", "submit", "--cwd", tmpDir, "--workflow", wfInit.workflowId, "--item", "orders", "--stdin"],
      JSON.stringify({ file: "src/orders.ts", risk: "high", issues: ["Missing ownership check"], summary: "Needs IDOR guard" })
    );
    assert.equal(ok2.accepted, true);

    const wave2 = runPam(["workflow", "next", "--cwd", tmpDir, "--workflow", wfInit.workflowId]);
    assert.equal(wave2.batchSize, 1);
    assert.equal(wave2.items[0].id, "billing");

    const fail3 = runPam([
      "workflow", "submit", "--cwd", tmpDir, "--workflow", wfInit.workflowId,
      "--item", "billing", "--status", "failed", "--error", "Upstream fixture missing",
    ]);
    assert.equal(fail3.workflowStatus, "completed_with_errors");

    const agg = runPam(["workflow", "aggregate", "--cwd", tmpDir, "--workflow", wfInit.workflowId]);
    assert.equal(agg.ok, true);
    assert.equal(agg.done, 2);
    assert.equal(agg.failed, 1);
    const csvBuf = fs.readFileSync(agg.csvPath);
    assert(csvBuf[0] === 0xef && csvBuf[1] === 0xbb && csvBuf[2] === 0xbf, "results-summary.csv must start with UTF-8 BOM");
    const csvStr = csvBuf.toString("utf8");
    assert(csvStr.includes("file,risk,issues,summary") && csvStr.includes("Missing ownership check"));
    const mdReport = fs.readFileSync(agg.reportPath, "utf8");
    assert(mdReport.includes("## Phase: security") && mdReport.includes("## Failed Items"));

    // 6c. Pipeline mode (1 item per batch) + opt-in workflow run --dry-run
    const pipeInit = runPam(
      ["workflow", "init", "--cwd", tmpDir, "--stdin"],
      JSON.stringify({ title: "Staged Pipeline", mode: "pipeline", items: ["step-a", "step-b"] })
    );
    const pipeNext = runPam(["workflow", "next", "--cwd", tmpDir, "--workflow", pipeInit.workflowId, "--batch", "5"]);
    assert.equal(pipeNext.batchSize, 1, "pipeline mode must dispatch strictly 1 item at a time");

    const runDry = runPam([
      "workflow", "run", "--cwd", tmpDir, "--workflow", pipeInit.workflowId,
      "--driver", "codex", "--access", "read-only", "--dry-run",
    ]);
    assert.equal(runDry.dryRun, true);
    assert.equal(runDry.concurrency, 1);
    assert.equal(runDry.plan.length, 2);

    // 6d. True multi-process concurrent `workflow submit` (4 OS processes running simultaneously -> 0 lost updates)
    const concWf = runPam(
      ["workflow", "init", "--cwd", tmpDir, "--stdin"],
      JSON.stringify({ title: "Concurrent Submit Race Test", mode: "parallel", concurrency: 4, items: ["c1", "c2", "c3", "c4"] })
    );
    await Promise.all(
      ["c1", "c2", "c3", "c4"].map(
        (itemId) =>
          new Promise((resolve, reject) => {
            const child = spawn(
              process.execPath,
              [PAM_CLI, "workflow", "submit", "--cwd", tmpDir, "--workflow", concWf.workflowId, "--item", itemId, "--stdin"],
              { stdio: ["pipe", "pipe", "pipe"], windowsHide: true }
            );
            child.on("error", reject);
            child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
            child.stdin.end(JSON.stringify({ ok: itemId }), "utf8");
          })
      )
    );
    const concStatus = runPam(["workflow", "status", "--cwd", tmpDir, "--workflow", concWf.workflowId]);
    assert.equal(concStatus.done, 4, "All 4 concurrent multi-process workflow submissions must survive without lost updates");
    assert.equal(concStatus.status, "completed");

    console.log("   PASS: /learn distillation/conflict/upsert/BOM CSV and /workflow parallel/pipeline/schema/aggregation verified.");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
  }
}

await testHygieneZeroSqliteZeroMcpAndSchemas();
await testPamCliSwarmAndDetachedWebBoard();
await testConcurrencyGuardAndNativeTeamwork();
await testWorktreeCrossRunGuardsAndIdleBoardExit();
await testSwarm20SentinelNarratorChannelsAndShards();
await testLearnAndWorkflowModes();
console.log("\nALL ZERO-MCP, NATIVE-FIRST, 7-MODE (SWARM 2.0/BOOST/TEAMWORK/WORKFLOW/LEARN/ONE-BOT/SWARM-IT) VALIDATIONS PASSED.");
