import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function git(cwd, args, opts = {}) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    ...opts,
  }).trim();
}

export function isGitRepository(cwd) {
  try {
    return git(cwd, ["rev-parse", "--is-inside-work-tree"]) === "true";
  } catch {
    return false;
  }
}

export function hasGitHead(cwd) {
  try {
    git(cwd, ["rev-parse", "--verify", "HEAD"]);
    return true;
  } catch {
    return false;
  }
}

export function captureGitDiff(cwd) {
  if (!isGitRepository(cwd)) return "";
  try {
    if (hasGitHead(cwd)) {
      const tracked = git(cwd, ["diff", "HEAD"]);
      const untracked = git(cwd, ["ls-files", "--others", "--exclude-standard"]);
      return untracked ? `${tracked}\n\n# Untracked files:\n${untracked}`.trim() : tracked;
    }
    return git(cwd, ["status", "--short"]);
  } catch {
    return "";
  }
}

/**
 * Create an isolated git worktree for a parallel Swarm or Teamwork worker.
 */
export function createIsolatedWorktree({ repoDir, namespaceId, workerName }) {
  if (!isGitRepository(repoDir) || !hasGitHead(repoDir)) {
    throw new Error(`Cannot create git worktree: '${repoDir}' is not a git repository with at least one commit.`);
  }
  const safeWorker = workerName.replace(/[^a-zA-Z0-9._-]/g, "-");
  const safeNs = namespaceId.replace(/[^a-zA-Z0-9._-]/g, "-");
  const branchName = `pam/${safeNs}/${safeWorker}`;
  const worktreePath = path.join(repoDir, ".power-agent-modes", "worktrees", safeNs, safeWorker);

  fs.mkdirSync(path.dirname(worktreePath), { recursive: true });
  if (fs.existsSync(worktreePath)) {
    try {
      git(repoDir, ["worktree", "remove", "--force", worktreePath]);
    } catch {
      fs.rmSync(worktreePath, { recursive: true, force: true });
    }
  }
  git(repoDir, ["worktree", "add", "-B", branchName, worktreePath, "HEAD"]);
  return { branchName, worktreePath };
}

/**
 * Commit any pending edits inside a worker's worktree, merge back into parent repo, and remove worktree.
 */
export function landAndRemoveWorktree({ repoDir, branchName, worktreePath, commitMessage }) {
  const report = { committed: false, merged: false, removed: false, error: null };
  try {
    if (fs.existsSync(worktreePath)) {
      const status = git(worktreePath, ["status", "--porcelain"]);
      if (status) {
        git(worktreePath, ["add", "-A"]);
        git(worktreePath, ["commit", "-m", commitMessage || `chore(pam): land changes from ${branchName}`]);
        report.committed = true;
      }
      const ahead = git(repoDir, ["rev-list", "--count", `HEAD..${branchName}`]);
      if (Number(ahead) > 0) {
        git(repoDir, ["merge", "--no-ff", "-m", `Merge ${branchName}`, branchName]);
        report.merged = true;
      }
      git(repoDir, ["worktree", "remove", "--force", worktreePath]);
      report.removed = true;
    }
    try {
      git(repoDir, ["branch", "-D", branchName]);
    } catch {
      // branch might already be gone
    }
  } catch (err) {
    report.error = err.message;
  }
  return report;
}

export function removeWorktreeOnly({ repoDir, branchName, worktreePath }) {
  try {
    if (worktreePath && fs.existsSync(worktreePath)) {
      git(repoDir, ["worktree", "remove", "--force", worktreePath]);
    }
    if (branchName) {
      git(repoDir, ["branch", "-D", branchName]);
    }
  } catch {
    // best-effort cleanup
  }
}

const IGNORED_DIRS = new Set([".git", "node_modules", ".power-agent-modes", "__pycache__", ".venv"]);

/**
 * Snapshot all workspace file hashes (works both with and without git) so we can detect
 * unauthorized edits in Teamwork `exclusiveFiles` or verify-only Auditor turns.
 */
export function snapshotDirectoryHashes(rootDir) {
  const map = new Map();
  function walk(current) {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const abs = path.join(current, entry.name);
      const rel = path.relative(rootDir, abs).replace(/\\/g, "/");
      if (entry.isDirectory()) {
        walk(abs);
      } else if (entry.isFile()) {
        try {
          const buf = fs.readFileSync(abs);
          const hash = crypto.createHash("sha256").update(buf).digest("hex");
          map.set(rel, { hash, buf });
        } catch {
          // ignore unreadable file
        }
      }
    }
  }
  walk(rootDir);
  return map;
}

function matchesPattern(relPath, pattern) {
  const norm = pattern.replace(/\\/g, "/").replace(/^\.\//, "");
  if (norm === "*" || norm === "**" || norm === "**/*") return true;
  if (norm.endsWith("/**")) {
    const prefix = norm.slice(0, -3);
    return relPath === prefix || relPath.startsWith(`${prefix}/`);
  }
  if (norm.endsWith("/*")) {
    const prefix = norm.slice(0, -2);
    return relPath.startsWith(`${prefix}/`) && !relPath.slice(prefix.length + 1).includes("/");
  }
  if (norm.endsWith("/")) {
    return relPath.startsWith(norm);
  }
  return relPath === norm;
}

/**
 * Compare current workspace against preSnapshot, revert any file outside `allowedPatterns`,
 * and return the list of modified and reverted files.
 */
export function enforceFileOwnership({ rootDir, preSnapshot, allowedPatterns = [] }) {
  const postSnapshot = snapshotDirectoryHashes(rootDir);
  const changed = [];
  const violations = [];

  const isAllowed = (rel) => allowedPatterns.some((p) => matchesPattern(rel, p));

  for (const [rel, postInfo] of postSnapshot.entries()) {
    const preInfo = preSnapshot.get(rel);
    if (!preInfo || preInfo.hash !== postInfo.hash) {
      changed.push(rel);
      if (!isAllowed(rel)) {
        violations.push(rel);
        const abs = path.join(rootDir, rel);
        if (!preInfo) {
          fs.rmSync(abs, { force: true });
        } else {
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          fs.writeFileSync(abs, preInfo.buf);
        }
      }
    }
  }

  for (const [rel, preInfo] of preSnapshot.entries()) {
    if (!postSnapshot.has(rel)) {
      changed.push(rel);
      if (!isAllowed(rel)) {
        violations.push(rel);
        const abs = path.join(rootDir, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, preInfo.buf);
      }
    }
  }

  return {
    ok: violations.length === 0,
    changedFiles: changed.filter((f) => !violations.includes(f)),
    revertedViolations: violations,
  };
}

/**
 * Execute a real shell verification command (unit tests, linter, benchmark) and capture exit code + logs.
 */
export async function runVerifyCommand(command, cwd, timeoutMs = 120_000) {
  if (!command || !command.trim()) {
    return { ran: false, exitCode: 0, stdout: "", stderr: "", durationMs: 0 };
  }
  const startedAt = Date.now();
  const isWin = process.platform === "win32";
  const shellCmd = isWin ? process.env.ComSpec || "cmd.exe" : "/bin/sh";
  const shellArgs = isWin ? ["/d", "/s", "/c", `"${command}"`] : ["-c", command];

  return new Promise((resolve) => {
    const child = spawn(shellCmd, shellArgs, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      windowsVerbatimArguments: isWin,
    });
    const out = [];
    const err = [];
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeoutMs);

    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => err.push(d));
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({
        ran: true,
        exitCode: 1,
        timedOut: false,
        stdout: "",
        stderr: e.message,
        durationMs: Date.now() - startedAt,
      });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        ran: true,
        exitCode: code ?? (timedOut ? 124 : 1),
        timedOut,
        stdout: Buffer.concat(out).toString("utf8").slice(-8000),
        stderr: Buffer.concat(err).toString("utf8").slice(-8000),
        durationMs: Date.now() - startedAt,
      });
    });
  });
}
