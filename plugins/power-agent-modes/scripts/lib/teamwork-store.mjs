import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  readJsonFileSync,
  syncTeamworkProgressCsv,
  writeFileAtomicSync,
} from "./file-store.mjs";
import {
  enforceFileOwnership,
  loadSnapshotFromFile,
  runVerifyCommand,
  saveSnapshotToFile,
  snapshotDirectoryHashes,
} from "./worktree-manager.mjs";

const NODE_BUILTINS = new Set([
  "assert", "async_hooks", "buffer", "child_process", "cluster", "console", "constants",
  "crypto", "dgram", "diagnostics_channel", "dns", "domain", "events", "fs", "http",
  "http2", "https", "inspector", "module", "net", "os", "path", "perf_hooks", "process",
  "punycode", "querystring", "readline", "repl", "stream", "string_decoder", "sys",
  "timers", "tls", "trace_events", "tty", "url", "util", "v8", "vm", "wasi",
  "worker_threads", "zlib",
]);

function slugify(input) {
  return (
    String(input || "project")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "project"
  );
}

export function teamworkMetaDir(workspaceDir) {
  return path.join(path.resolve(workspaceDir), ".teamwork");
}

function writeJsonAtomic(filePath, obj) {
  writeFileAtomicSync(filePath, JSON.stringify(obj, null, 2));
}

export function renderProgressMarkdown(contract, progress) {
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
      `- **Orchestrator Session**: \`${ms.orchestratorSessionId || "pending"}\` _(fresh subagent per milestone)_`,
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

export function scanIntegrityViolations({ workspaceDir, integrityMode = "development", snapshot = null }) {
  const violations = [];
  const activeSnapshot = snapshot || snapshotDirectoryHashes(workspaceDir);

  for (const [rel, info] of activeSnapshot.entries()) {
    if (rel.startsWith(".teamwork/") || !info.buf) continue;
    if (info.buf.subarray(0, 1024).includes(0)) continue; // skip binary assets
    const text = info.buf.toString("utf8");

    if (/\b(?:it|test|describe)\.(?:skip|todo|only)\s*\(/.test(text) || /@unittest\.skip/.test(text)) {
      violations.push(`${rel}: contains skipped/todo/only test markers.`);
    }
    if (/throw\s+new\s+Error\(\s*["'`](?:TODO|Not implemented|NotImplemented)/i.test(text)) {
      violations.push(`${rel}: contains unimplemented stub/facade error.`);
    }

    if (integrityMode === "demo" || integrityMode === "benchmark") {
      if (text.includes(".teamwork/contract.json")) {
        violations.push(`${rel}: reads internal .teamwork/contract.json rubric (${integrityMode} mode).`);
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
          // ignore invalid json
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

  const rawMilestones =
    Array.isArray(params.milestones) && params.milestones.length > 0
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

  const milestones = rawMilestones.map((m, idx) => {
    const cleanId = String(m.id || `M${idx + 1}`).trim();
    if (!cleanId || /[/\\]|\.\./.test(cleanId)) {
      throw new Error(`Invalid milestone id '${cleanId}'. Use simple identifiers like M1, M2.`);
    }
    return {
      id: cleanId,
      title: String(m.title || `Milestone ${idx + 1}`),
      objectives: Array.isArray(m.objectives) ? m.objectives.map(String) : [String(m.objectives || goal)],
      exclusiveFiles:
        Array.isArray(m.exclusiveFiles) && m.exclusiveFiles.length > 0
          ? m.exclusiveFiles.map(String)
          : ["**"],
      verifyCommand: String(m.verifyCommand || params.finalVerifyCommand || ""),
      maxRetries: Math.max(1, Math.min(4, Number(m.maxRetries ?? 2))),
    };
  });

  fs.mkdirSync(workspaceDir, { recursive: true });
  const metaDir = teamworkMetaDir(workspaceDir);
  fs.mkdirSync(path.join(metaDir, "snapshots"), { recursive: true });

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
    successAudit: null,
    updatedAt: Date.now(),
  };

  writeJsonAtomic(path.join(metaDir, "contract.json"), contract);
  writeJsonAtomic(path.join(metaDir, "plan.json"), { milestones });
  writeJsonAtomic(path.join(metaDir, "progress.json"), progress);
  writeFileAtomicSync(path.join(metaDir, "PROGRESS.md"), renderProgressMarkdown(contract, progress));
  syncTeamworkProgressCsv(metaDir, progress);

  return {
    ok: true,
    workspaceDir,
    contractPath: path.join(metaDir, "contract.json"),
    progressPath: path.join(metaDir, "PROGRESS.md"),
    csvPath: path.join(metaDir, "progress-summary.csv"),
    integrityMode,
    milestoneCount: milestones.length,
  };
}

function loadTeamworkState(workspaceDir) {
  const metaDir = teamworkMetaDir(workspaceDir);
  const contract = readJsonFileSync(path.join(metaDir, "contract.json"));
  const progress = readJsonFileSync(path.join(metaDir, "progress.json"));
  if (!contract || !progress) {
    throw new Error(`No Teamwork contract found in ${metaDir}. Run 'pam.mjs teamwork init' first.`);
  }
  return { metaDir, contract, progress };
}

function persistTeamworkProgress(metaDir, contract, progress) {
  progress.updatedAt = Date.now();
  writeJsonAtomic(path.join(metaDir, "progress.json"), progress);
  writeFileAtomicSync(path.join(metaDir, "PROGRESS.md"), renderProgressMarkdown(contract, progress));
  syncTeamworkProgressCsv(metaDir, progress);
}

export function teamworkBeginMilestone({ workspaceDir, milestoneId, sessionId = null }) {
  const { metaDir, contract, progress } = loadTeamworkState(workspaceDir);
  const ms = progress.milestones.find((m) => m.id === milestoneId);
  if (!ms) throw new Error(`Unknown milestone '${milestoneId}'.`);

  const snapPath = path.join(metaDir, "snapshots", `${milestoneId}.json`);
  const snap = snapshotDirectoryHashes(contract.workspaceDir);
  saveSnapshotToFile(snap, snapPath);

  ms.status = "in_progress";
  ms.attempts = (ms.attempts || 0) + 1;
  ms.orchestratorSessionId = sessionId || `native-${milestoneId}-${Date.now().toString(36)}`;
  progress.status = "running";
  progress.currentMilestoneId = milestoneId;
  progress.orchestratorHistory.push({
    milestoneId,
    attempt: ms.attempts,
    sessionId: ms.orchestratorSessionId,
    startedAt: Date.now(),
  });

  persistTeamworkProgress(metaDir, contract, progress);
  return {
    ok: true,
    milestoneId,
    attempt: ms.attempts,
    orchestratorSessionId: ms.orchestratorSessionId,
    exclusiveFiles: ms.exclusiveFiles,
    snapshotPath: snapPath,
    integrityMode: contract.integrityMode,
  };
}

export async function teamworkCheckMilestone({ workspaceDir, milestoneId }) {
  const { metaDir, contract, progress } = loadTeamworkState(workspaceDir);
  const ms = progress.milestones.find((m) => m.id === milestoneId);
  if (!ms) throw new Error(`Unknown milestone '${milestoneId}'.`);

  const snapPath = path.join(metaDir, "snapshots", `${milestoneId}.json`);
  let ownership = { ok: true, changedFiles: [], revertedFiles: [] };
  let postSnapshot = null;
  if (fs.existsSync(snapPath)) {
    const preSnapshot = loadSnapshotFromFile(snapPath);
    const allowed = [...(ms.exclusiveFiles || ["**"]), ".teamwork/**"];
    const enforced = enforceFileOwnership({
      rootDir: contract.workspaceDir,
      preSnapshot,
      allowedPatterns: allowed,
    });
    postSnapshot = enforced.revertedViolations?.length ? null : enforced.postSnapshot;
    ownership = {
      ok: enforced.ok,
      changedFiles: enforced.changedFiles,
      revertedViolations: enforced.revertedViolations,
    };
    ms.changedFiles = ownership.changedFiles.filter((f) => !f.startsWith(".teamwork/"));
  }

  const violations = scanIntegrityViolations({
    workspaceDir: contract.workspaceDir,
    integrityMode: contract.integrityMode,
    snapshot: postSnapshot,
  });

  let verifyResult = { exitCode: 0, stdout: "", stderr: "", skipped: true };
  if (ms.verifyCommand) {
    verifyResult = await runVerifyCommand(ms.verifyCommand, contract.workspaceDir);
  }

  persistTeamworkProgress(metaDir, contract, progress);
  return {
    ok: ownership.ok && violations.length === 0 && verifyResult.exitCode === 0,
    milestoneId,
    ownership,
    violations,
    verifyResult,
  };
}

export function teamworkRecordGate({ workspaceDir, milestoneId, gate, verdict, summary = "" }) {
  const { metaDir, contract, progress } = loadTeamworkState(workspaceDir);
  const rawVerdict = String(verdict || "").trim().toUpperCase();
  const normVerdict = rawVerdict === "REJECT" || rawVerdict === "REJECTED" ? "FAIL" : rawVerdict;
  if (!["PASS", "FAIL", "REVISE"].includes(normVerdict)) {
    throw new Error(`Invalid verdict '${verdict}'. Expected PASS, REVISE, or FAIL (REJECT is accepted as FAIL).`);
  }

  const cleanGate = String(gate || "").trim();
  if (cleanGate === "SuccessAuditor" || cleanGate === "Success Auditor") {
    progress.successAudit = { verdict: normVerdict, summary: String(summary || ""), recordedAt: Date.now() };
    progress.status = normVerdict === "PASS" ? "completed" : "failed";
    persistTeamworkProgress(metaDir, contract, progress);
    return { ok: true, gate: "SuccessAuditor", verdict: normVerdict, projectStatus: progress.status };
  }

  const ms = progress.milestones.find((m) => m.id === milestoneId);
  if (!ms) throw new Error(`Unknown milestone '${milestoneId}'.`);
  ms.gates = ms.gates || {};
  ms.gates[cleanGate] = { verdict: normVerdict, summary: String(summary || ""), recordedAt: Date.now() };

  const requiredGates = ["Critic", "Challenger", "Auditor"];
  if (normVerdict !== "PASS") {
    ms.status = "needs_revision";
  } else if (requiredGates.every((g) => ms.gates[g]?.verdict === "PASS")) {
    ms.status = "completed";
  }

  persistTeamworkProgress(metaDir, contract, progress);
  return {
    ok: true,
    milestoneId,
    gate: cleanGate,
    verdict: normVerdict,
    milestoneStatus: ms.status,
    csvPath: path.join(metaDir, "progress-summary.csv"),
  };
}

export function teamworkStatus({ workspaceDir }) {
  const { metaDir, contract, progress } = loadTeamworkState(workspaceDir);
  return {
    ok: true,
    projectName: contract.projectName,
    integrityMode: contract.integrityMode,
    status: progress.status,
    currentMilestoneId: progress.currentMilestoneId,
    progressPath: path.join(metaDir, "PROGRESS.md"),
    csvPath: path.join(metaDir, "progress-summary.csv"),
    milestones: progress.milestones,
    successAudit: progress.successAudit,
  };
}
