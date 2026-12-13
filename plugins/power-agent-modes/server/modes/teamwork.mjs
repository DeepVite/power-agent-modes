import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncTeamworkProgressCsv, writeFileAtomicSync } from "../file-store.mjs";
import { detectHostDriver, pickVerifierDriver, runWorkerTurn } from "../worker-driver.mjs";
import {
  enforceFileOwnership,
  runVerifyCommand,
  snapshotDirectoryHashes,
} from "../worktree-manager.mjs";

const MCP_SERVER_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "mcp-server.mjs");

const GATE_SCHEMA = {
  type: "object",
  properties: {
    verdict: {
      type: "string",
      enum: ["PASS", "REJECT"],
    },
    findings: {
      type: "array",
      items: { type: "string" },
    },
    summary: {
      type: "string",
    },
  },
  required: ["verdict", "findings", "summary"],
};

const NODE_BUILTINS = new Set([
  "assert", "assert/strict", "async_hooks", "buffer", "child_process", "cluster", "console",
  "constants", "crypto", "dgram", "diagnostics_channel", "dns", "dns/promises", "domain",
  "events", "fs", "fs/promises", "http", "http2", "https", "inspector", "module", "net",
  "os", "path", "path/posix", "path/win32", "perf_hooks", "process", "punycode", "querystring",
  "readline", "readline/promises", "repl", "sqlite", "stream", "stream/consumers",
  "stream/promises", "stream/web", "string_decoder", "sys", "test", "timers", "timers/promises",
  "tls", "trace_events", "tty", "url", "util", "util/types", "v8", "vm", "wasi", "worker_threads", "zlib",
]);

function slugify(name) {
  return (
    String(name || "project")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "project"
  );
}

function teamworkMetaDir(workspaceDir) {
  return path.join(workspaceDir, ".teamwork");
}

function writeJsonAtomic(filePath, data) {
  writeFileAtomicSync(filePath, JSON.stringify(data, null, 2));
}

function normalizeGateOutput(turn) {
  const s = turn.structured;
  if (s && (s.verdict === "PASS" || s.verdict === "REJECT")) {
    return {
      verdict: s.verdict,
      findings: Array.isArray(s.findings) ? s.findings.map(String) : [],
      summary: String(s.summary || "").slice(0, 1000),
    };
  }
  const raw = String(turn.text || "");
  const inferredReject = turn.isError || /\bverdict["'\s:]*REJECT\b/i.test(raw);
  return {
    verdict: inferredReject ? "REJECT" : "PASS",
    findings: [],
    summary: raw.slice(0, 600),
  };
}

function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function renderProgressMarkdown(contract, progress) {
  const lines = [
    `# Teamwork Progress — ${contract.projectName}`,
    "",
    `- **Status**: \`${progress.status}\``,
    `- **Integrity Mode**: \`${contract.integrityMode}\``,
    `- **Execution Path**: \`${contract.executionPath}\``,
    `- **Workspace**: \`${contract.workspaceDir}\``,
    `- **Updated**: ${new Date(progress.updatedAt).toISOString()}`,
    "",
    "## Goal",
    contract.goal,
    "",
    "## Milestones",
  ];

  for (const ms of progress.milestones) {
    lines.push(
      `### [${ms.status.toUpperCase()}] ${ms.id}: ${ms.title}`,
      `- **Orchestrator Session ID**: \`${ms.orchestratorSessionId || "pending"}\` _(fresh session per milestone)_`,
      `- **Attempts**: ${ms.attempts}`,
      `- **Exclusive Files**: ${ms.exclusiveFiles?.length ? ms.exclusiveFiles.map((f) => `\`${f}\``).join(", ") : "`*`"}`
    );
    if (ms.gates && Object.keys(ms.gates).length > 0) {
      for (const [gateName, g] of Object.entries(ms.gates)) {
        lines.push(`  - **${gateName}**: \`${g.verdict}\` — ${g.summary || ""}`);
      }
    }
    lines.push("");
  }

  if (progress.successAudit) {
    lines.push(
      "## Final Success Auditor",
      `- **Verdict**: \`${progress.successAudit.verdict}\``,
      `- **Summary**: ${progress.successAudit.summary}`,
      ""
    );
  }
  return lines.join("\n");
}

/**
 * Deterministic static integrity check matching Teamwork's 3 integrity modes:
 * - development: blocks skipped tests & facade NotImplemented stubs
 * - demo: adds check against reading .teamwork contract/rubric files in runtime code
 * - benchmark: maximum strictness — stdlib only (no external npm packages) and zero mocked/skipped tests
 */
export function scanIntegrityViolations({ workspaceDir, integrityMode = "development" }) {
  const violations = [];
  const snapshot = snapshotDirectoryHashes(workspaceDir);

  for (const [rel, info] of snapshot.entries()) {
    if (rel.startsWith(".teamwork/")) continue;
    const text = info.buf.toString("utf8");

    if (/\b(?:it|test|describe)\.(?:skip|todo|only)\s*\(/.test(text) || /@unittest\.skip/.test(text)) {
      violations.push(`${rel}: contains skipped/todo/only test markers.`);
    }
    if (/throw\s+new\s+Error\(\s*["'`](?:TODO|Not implemented|NotImplemented)/i.test(text)) {
      violations.push(`${rel}: contains unimplemented stub/facade error.`);
    }

    if (integrityMode === "demo" || integrityMode === "benchmark") {
      if (text.includes(".teamwork/contract.json")) {
        violations.push(`${rel}: reads internal .teamwork/contract.json rubric (` + integrityMode + " mode).");
      }
    }

    if (integrityMode === "benchmark") {
      if (/\b(?:jest|vi)\.mock\s*\(/.test(text) || /\bunittest\.mock\b/.test(text)) {
        violations.push(`${rel}: uses test mocking framework (disallowed in benchmark mode).`);
      }
      if (rel === "package.json") {
        try {
          const pkg = JSON.parse(text);
          const deps = { ...pkg.dependencies, ...pkg.devDependencies };
          if (Object.keys(deps).length > 0) {
            violations.push(
              `package.json: external dependencies declared (${Object.keys(deps).join(", ")}); benchmark mode allows standard library only.`
            );
          }
        } catch {
          // ignore invalid json here
        }
      }
      if (/\.(?:mjs|cjs|js|ts)$/.test(rel)) {
        const importRe = /(?:from\s+["']([^"']+)["']|require\(\s*["']([^"']+)["']\s*\))/g;
        let m;
        while ((m = importRe.exec(text)) !== null) {
          const spec = m[1] || m[2];
          if (spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("node:")) continue;
          if (NODE_BUILTINS.has(spec)) continue;
          violations.push(`${rel}: imports external non-stdlib module '${spec}' in benchmark mode.`);
        }
      }
    }
  }

  return violations;
}

/**
 * Phase 1 output: Persist the user-approved project contract & milestone plan on disk.
 */
export function teamworkInitContract(params) {
  const projectName = String(params.projectName || "teamwork-project").trim();
  const goal = String(params.goal || "").trim();
  if (!goal) throw new Error("`goal` is required to initialize a Teamwork contract.");

  const slug = slugify(projectName);
  const workspaceDir = params.workspaceDir
    ? path.resolve(params.workspaceDir)
    : path.join(os.homedir(), "teamwork_projects", slug);

  const integrityMode = ["development", "demo", "benchmark"].includes(params.integrityMode)
    ? params.integrityMode
    : "development";
  const executionPath = [
    "general",
    "iterative",
    "document-review",
    "math-proof",
    "math-proof-large",
  ].includes(params.executionPath)
    ? params.executionPath
    : "general";

  const rawMilestones = Array.isArray(params.milestones) && params.milestones.length > 0
    ? params.milestones
    : [
        {
          id: "M1",
          title: "Core implementation and verification suite",
          objectives: [goal],
          exclusiveFiles: ["**"],
          verifyCommand: params.finalVerifyCommand || "",
        },
      ];

  const milestones = rawMilestones.map((m, idx) => ({
    id: String(m.id || `M${idx + 1}`),
    title: String(m.title || `Milestone ${idx + 1}`),
    objectives: Array.isArray(m.objectives) ? m.objectives.map(String) : [String(m.objectives || goal)],
    exclusiveFiles:
      Array.isArray(m.exclusiveFiles) && m.exclusiveFiles.length > 0
        ? m.exclusiveFiles.map(String)
        : ["**"],
    verifyCommand: String(m.verifyCommand || params.finalVerifyCommand || ""),
    maxRetries: Math.max(1, Math.min(4, Number(m.maxRetries ?? 2))),
  }));

  fs.mkdirSync(workspaceDir, { recursive: true });
  const metaDir = teamworkMetaDir(workspaceDir);
  fs.mkdirSync(path.join(metaDir, "scratch"), { recursive: true });

  const contract = {
    projectName,
    slug,
    goal,
    workspaceDir,
    integrityMode,
    executionPath,
    requirements: Array.isArray(params.requirements) ? params.requirements.map(String) : [goal],
    acceptanceCriteria: Array.isArray(params.acceptanceCriteria)
      ? params.acceptanceCriteria.map(String)
      : ["All milestone and end-to-end verification commands exit with code 0."],
    finalVerifyCommand: String(params.finalVerifyCommand || milestones[milestones.length - 1].verifyCommand || ""),
    workerDriver: params.workerDriver || null,
    auditorDriver: params.auditorDriver || null,
    crossVerify: Boolean(params.crossVerify),
    createdAt: Date.now(),
  };

  const progress = {
    status: "approved_ready",
    currentMilestoneId: null,
    orchestratorHistory: [],
    milestones: milestones.map((m) => ({
      ...m,
      status: "pending",
      attempts: 0,
      orchestratorSessionId: null,
      changedFiles: [],
      gates: {},
    })),
    steeringNotes: [],
    successAudit: null,
    updatedAt: Date.now(),
  };

  writeJsonAtomic(path.join(metaDir, "contract.json"), contract);
  writeJsonAtomic(path.join(metaDir, "plan.json"), { milestones });
  writeJsonAtomic(path.join(metaDir, "progress.json"), progress);
  writeFileAtomicSync(path.join(metaDir, "PROGRESS.md"), renderProgressMarkdown(contract, progress));
  syncTeamworkProgressCsv(metaDir, progress);

  return {
    workspaceDir,
    contractPath: path.join(metaDir, "contract.json"),
    progressPath: path.join(metaDir, "PROGRESS.md"),
    csvPath: path.join(metaDir, "progress-summary.csv"),
    integrityMode,
    milestoneCount: milestones.length,
  };
}

function drainSteeringNotes(metaDir, progress) {
  const steerFile = path.join(metaDir, "steering.json");
  const pending = readJsonSafe(steerFile, []);
  if (Array.isArray(pending) && pending.length > 0) {
    progress.steeringNotes.push(...pending);
    writeJsonAtomic(steerFile, []);
    return pending;
  }
  return [];
}

/**
 * Sentinel core loop: executes each milestone with a FRESH Project Orchestrator session
 * (preventing long-horizon context rot) and enforces Critic -> Challenger -> Auditor -> Success Auditor gates.
 */
export async function executeTeamworkSentinel({ workspaceDir }) {
  const rootDir = path.resolve(workspaceDir);
  const metaDir = teamworkMetaDir(rootDir);
  const contract = readJsonSafe(path.join(metaDir, "contract.json"));
  const progress = readJsonSafe(path.join(metaDir, "progress.json"));
  if (!contract || !progress) {
    throw new Error(`No initialized Teamwork contract found in '${rootDir}'. Run teamwork_init_contract first.`);
  }

  const primaryDriver = contract.workerDriver || detectHostDriver();
  const auditDriver = pickVerifierDriver({
    primaryDriver,
    explicitDriver: contract.auditorDriver,
    crossVerify: Boolean(contract.crossVerify),
  });

  const saveProgress = () => {
    progress.updatedAt = Date.now();
    writeJsonAtomic(path.join(metaDir, "progress.json"), progress);
    writeFileAtomicSync(path.join(metaDir, "PROGRESS.md"), renderProgressMarkdown(contract, progress));
    syncTeamworkProgressCsv(metaDir, progress);
  };

  progress.status = "running";
  saveProgress();

  const completedHandoffs = [];

  for (const ms of progress.milestones) {
    if (ms.status === "completed") {
      completedHandoffs.push(`${ms.id} (${ms.title}): completed (${ms.changedFiles.join(", ")})`);
      continue;
    }

    progress.currentMilestoneId = ms.id;
    ms.status = "in_progress";
    drainSteeringNotes(metaDir, progress);
    saveProgress();

    // 1. Spawn a BRAND-NEW Project Orchestrator session for this milestone (ephemeral: false so session ID is recorded, never reused across milestones)
    const orchPrompt = [
      `You are the dedicated Project Orchestrator for Milestone ${ms.id} ("${ms.title}") of project "${contract.projectName}".`,
      "You start with a clean context for this milestone to prevent context degradation.",
      "Inspect the current workspace (READ-ONLY) and produce a crisp, actionable implementation brief for the Worker covering:",
      "1. Exact files to create/modify within the exclusive file ownership list.",
      "2. Edge cases and integrity rules to respect.",
      "3. How the verification command will test the output.",
      "",
      `## Project Goal (Integrity mode: ${contract.integrityMode})`,
      contract.goal,
      "",
      "## Prior Completed Milestones Handoff",
      completedHandoffs.length > 0 ? completedHandoffs.join("\n") : "(First milestone)",
      "",
      "## Current Milestone Objectives",
      ms.objectives.map((o, i) => `${i + 1}. ${o}`).join("\n"),
      `Exclusive Files Allowed: ${ms.exclusiveFiles.join(", ")}`,
      `Verification Command: ${ms.verifyCommand || "(none)"}`,
      progress.steeringNotes.length > 0
        ? `\n## Client Steering Updates\n${progress.steeringNotes.map((s) => `- ${s.message}`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const preOrchSnap = snapshotDirectoryHashes(rootDir);
    const orchTurn = await runWorkerTurn({
      driver: primaryDriver,
      role: "orchestrator",
      accessMode: "read-only",
      cwd: rootDir,
      prompt: orchPrompt,
      ephemeral: false,
    });
    enforceFileOwnership({ rootDir, preSnapshot: preOrchSnap, allowedPatterns: [] });

    ms.orchestratorSessionId = orchTurn.sessionId;
    progress.orchestratorHistory.push({
      milestoneId: ms.id,
      orchestratorSessionId: orchTurn.sessionId,
      driver: orchTurn.driver,
      model: orchTurn.model,
    });
    saveProgress();

    let milestonePassed = false;
    let feedbackForRetry = "";

    for (let attempt = 1; attempt <= ms.maxRetries; attempt++) {
      ms.attempts = attempt;
      drainSteeringNotes(metaDir, progress);
      saveProgress();

      // 2. Worker Implementation Turn with strict Exclusive File Ownership guard
      const preWorkerSnap = snapshotDirectoryHashes(rootDir);
      const workerPrompt = [
        `You are the Implementation Worker for Milestone ${ms.id} ("${ms.title}"), Attempt ${attempt}/${ms.maxRetries}.`,
        `Integrity Mode: \`${contract.integrityMode}\` (${
          contract.integrityMode === "benchmark"
            ? "STRICT BENCHMARK: standard library ONLY, zero external packages, zero test mocks/skips"
            : "no skipped tests or unimplemented stubs"
        }).`,
        `CRITICAL FILE OWNERSHIP RULE: You may ONLY create or edit files matching: ${ms.exclusiveFiles.join(", ")}. Any edit outside this list will be automatically reverted and rejected!`,
        ms.verifyCommand ? `Run verification command before finishing: \`${ms.verifyCommand}\`` : "",
        "",
        "## Milestone Orchestrator Brief",
        orchTurn.text.slice(0, 10000),
        feedbackForRetry ? `\n## Prior Gate Rejection Feedback (MUST FIX ALL)\n${feedbackForRetry}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      await runWorkerTurn({
        driver: primaryDriver,
        role: "worker",
        accessMode: "write",
        cwd: rootDir,
        prompt: workerPrompt,
        ephemeral: true,
      });

      const ownership = enforceFileOwnership({
        rootDir,
        preSnapshot: preWorkerSnap,
        allowedPatterns: [...ms.exclusiveFiles, ".teamwork/**"],
      });
      ms.changedFiles = ownership.changedFiles;

      if (!ownership.ok) {
        ms.gates.OwnershipGuard = {
          verdict: "REJECT",
          findings: [
            `Worker modified unauthorized files outside [${ms.exclusiveFiles.join(", ")}]: ${ownership.revertedViolations.join(", ")} (reverted automatically).`,
          ],
          summary: "Exclusive file ownership violation.",
        };
        feedbackForRetry = ms.gates.OwnershipGuard.findings.join("\n");
        saveProgress();
        continue;
      }

      // 3. Adversarial Gate 1: Critic (Independent Read-Only Code Review)
      const preGateSnap = snapshotDirectoryHashes(rootDir);
      const criticTurn = await runWorkerTurn({
        driver: auditDriver,
        role: "critic",
        accessMode: "read-only",
        cwd: rootDir,
        ephemeral: true,
        jsonSchema: GATE_SCHEMA,
        prompt: [
          `You are the independent CRITIC gate for Milestone ${ms.id} ("${ms.title}").`,
          "Inspect the workspace files (READ-ONLY). Evaluate logical correctness, completeness against all milestone objectives, interface contracts, and error handling.",
          "Return verdict PASS only if every objective is genuinely implemented; otherwise REJECT with actionable findings.",
          "",
          "## Milestone Objectives",
          ms.objectives.join("\n"),
          `Changed files in this attempt: ${ms.changedFiles.join(", ") || "(inspect workspace)"}`,
        ].join("\n"),
      });
      enforceFileOwnership({ rootDir, preSnapshot: preGateSnap, allowedPatterns: [".teamwork/**"] });
      const criticRes = normalizeGateOutput(criticTurn);
      ms.gates.Critic = criticRes;

      // 4. Adversarial Gate 2: Challenger (Boundary, Stress & Failure-Path Probe — Source Read-Only!)
      const challengerTurn = await runWorkerTurn({
        driver: auditDriver,
        role: "challenger",
        accessMode: "verify",
        cwd: rootDir,
        ephemeral: true,
        jsonSchema: GATE_SCHEMA,
        prompt: [
          `You are the independent CHALLENGER gate for Milestone ${ms.id} ("${ms.title}").`,
          "Actively probe the implementation with adversarial inputs, empty/malformed/boundary cases, and failure-path checks via read/command execution.",
          "Do NOT modify project source files (any file edits will be reverted). Return REJECT if any boundary probe or stress check fails; PASS if it holds up.",
          "",
          "## Milestone Objectives",
          ms.objectives.join("\n"),
        ].join("\n"),
      });
      // Revert any accidental disk writes made during Challenger probing
      enforceFileOwnership({ rootDir, preSnapshot: preGateSnap, allowedPatterns: [".teamwork/**"] });
      const challengerRes = normalizeGateOutput(challengerTurn);
      ms.gates.Challenger = challengerRes;

      // 5. Adversarial Gate 3: Auditor (Ground-Truth Command Execution + Integrity Mode Enforcement)
      const verifyOut = await runVerifyCommand(ms.verifyCommand, rootDir);
      const integrityHits = scanIntegrityViolations({
        workspaceDir: rootDir,
        integrityMode: contract.integrityMode,
      });

      const auditorTurn = await runWorkerTurn({
        driver: auditDriver,
        role: "auditor",
        accessMode: "read-only",
        cwd: rootDir,
        ephemeral: true,
        jsonSchema: GATE_SCHEMA,
        prompt: [
          `You are the independent AUDITOR gate for Milestone ${ms.id} ("${ms.title}") under integrity mode \`${contract.integrityMode}\`.`,
          "Verify that tests genuinely test real behavior (not mocked/hardcoded facades) and match actual command execution output.",
          "",
          `Real Verification Command: \`${ms.verifyCommand || "(none)"}\``,
          `Exit Code: ${verifyOut.exitCode}`,
          `STDOUT:\n${verifyOut.stdout}`,
          `STDERR:\n${verifyOut.stderr}`,
          `Static Integrity Scanner Violations: ${integrityHits.length === 0 ? "NONE" : integrityHits.join("; ")}`,
        ].join("\n"),
      });
      enforceFileOwnership({ rootDir, preSnapshot: preGateSnap, allowedPatterns: [".teamwork/**"] });

      let auditorRes = normalizeGateOutput(auditorTurn);
      if ((verifyOut.ran && verifyOut.exitCode !== 0) || integrityHits.length > 0) {
        auditorRes = {
          verdict: "REJECT",
          findings: [
            ...(verifyOut.ran && verifyOut.exitCode !== 0
              ? [`Verification command exited with ${verifyOut.exitCode}: ${verifyOut.stderr || verifyOut.stdout}`]
              : []),
            ...integrityHits,
            ...(auditorRes.findings || []),
          ],
          summary: "Ground-truth verification or integrity check failed.",
        };
      }
      ms.gates.Auditor = auditorRes;
      saveProgress();

      const rejectedGates = ["Critic", "Challenger", "Auditor"].filter(
        (g) => ms.gates[g]?.verdict !== "PASS"
      );
      if (rejectedGates.length === 0) {
        milestonePassed = true;
        ms.status = "completed";
        completedHandoffs.push(`${ms.id} (${ms.title}): passed Critic/Challenger/Auditor`);
        saveProgress();
        break;
      }

      feedbackForRetry = rejectedGates
        .map((g) => `[${g} REJECT]: ${ms.gates[g].summary}\n- ${(ms.gates[g].findings || []).join("\n- ")}`)
        .join("\n\n");
    }

    if (!milestonePassed) {
      ms.status = "failed";
      progress.status = "failed_milestone_gate";
      saveProgress();
      return {
        ok: false,
        status: progress.status,
        failedMilestone: ms.id,
        workspaceDir: rootDir,
        progress,
      };
    }
  }

  // 6. Final Gate 4: Success Auditor (End-to-End Verification across all Acceptance Criteria)
  const finalVerify = await runVerifyCommand(contract.finalVerifyCommand, rootDir);
  const finalIntegrity = scanIntegrityViolations({
    workspaceDir: rootDir,
    integrityMode: contract.integrityMode,
  });
  const preFinalSnap = snapshotDirectoryHashes(rootDir);

  const successTurn = await runWorkerTurn({
    driver: auditDriver,
    role: "success-auditor",
    accessMode: "read-only",
    cwd: rootDir,
    ephemeral: true,
    jsonSchema: GATE_SCHEMA,
    prompt: [
      `You are the final SUCCESS AUDITOR spawned by Sentinel for project "${contract.projectName}".`,
      "Confirm end-to-end readiness against every requirement and acceptance criterion.",
      "",
      "## Requirements",
      contract.requirements.join("\n"),
      "",
      "## Acceptance Criteria",
      contract.acceptanceCriteria.join("\n"),
      "",
      `Final Verification Command (\`${contract.finalVerifyCommand}\`) Exit Code: ${finalVerify.exitCode}`,
      `STDOUT:\n${finalVerify.stdout}`,
      `STDERR:\n${finalVerify.stderr}`,
      `Integrity Violations: ${finalIntegrity.length === 0 ? "NONE" : finalIntegrity.join("; ")}`,
    ].join("\n"),
  });
  enforceFileOwnership({ rootDir, preSnapshot: preFinalSnap, allowedPatterns: [".teamwork/**"] });

  let successAudit = normalizeGateOutput(successTurn);
  if ((finalVerify.ran && finalVerify.exitCode !== 0) || finalIntegrity.length > 0) {
    successAudit = {
      verdict: "REJECT",
      findings: [
        ...(finalVerify.ran && finalVerify.exitCode !== 0
          ? [`Final verify exited with ${finalVerify.exitCode}`]
          : []),
        ...finalIntegrity,
      ],
      summary: "End-to-end Success Auditor check failed.",
    };
  }

  progress.successAudit = successAudit;
  progress.currentMilestoneId = null;
  progress.status = successAudit.verdict === "PASS" ? "completed" : "failed_success_audit";
  saveProgress();

  return {
    ok: progress.status === "completed",
    status: progress.status,
    workspaceDir: rootDir,
    orchestratorHistory: progress.orchestratorHistory,
    successAudit,
    progress,
  };
}

export async function teamworkRun({ workspaceDir, background = false }) {
  const rootDir = path.resolve(workspaceDir);
  const metaDir = teamworkMetaDir(rootDir);
  if (!fs.existsSync(path.join(metaDir, "contract.json"))) {
    throw new Error(`No contract.json found in '${metaDir}'. Run teamwork_init_contract first.`);
  }

  if (background) {
    const logPath = path.join(metaDir, "sentinel.log");
    const outFd = fs.openSync(logPath, "a");
    const child = spawn(
      process.execPath,
      [MCP_SERVER_PATH, "--cli", "teamwork-daemon", "--workspace", rootDir],
      {
        cwd: rootDir,
        detached: true,
        stdio: ["ignore", outFd, outFd],
        windowsHide: true,
      }
    );
    child.unref();
    return {
      launchedBackground: true,
      pid: child.pid,
      workspaceDir: rootDir,
      progressFile: path.join(metaDir, "PROGRESS.md"),
      logFile: logPath,
    };
  }

  return executeTeamworkSentinel({ workspaceDir: rootDir });
}

export function teamworkStatus({ workspaceDir }) {
  const rootDir = path.resolve(workspaceDir);
  const metaDir = teamworkMetaDir(rootDir);
  const contract = readJsonSafe(path.join(metaDir, "contract.json"));
  const progress = readJsonSafe(path.join(metaDir, "progress.json"));
  if (!contract || !progress) {
    throw new Error(`No Teamwork project found at '${rootDir}'.`);
  }
  return { contract, progress };
}

export function teamworkSteer({ workspaceDir, message }) {
  const rootDir = path.resolve(workspaceDir);
  const metaDir = teamworkMetaDir(rootDir);
  if (!fs.existsSync(path.join(metaDir, "contract.json"))) {
    throw new Error(`No Teamwork project found at '${rootDir}'.`);
  }
  const steerFile = path.join(metaDir, "steering.json");
  const list = readJsonSafe(steerFile, []);
  const entry = { message: String(message || "").trim(), ts: Date.now() };
  list.push(entry);
  writeJsonAtomic(steerFile, list);
  return { queued: true, entry };
}
