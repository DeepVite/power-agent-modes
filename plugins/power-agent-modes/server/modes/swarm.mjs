import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureBoardWebServer } from "../board-ui.mjs";
import {
  appendBoardPost,
  ensureSwarmDirectories,
  extractMentionsFromText,
  listMembers,
  listPosts,
  readMember,
  readSwarmMeta,
  readSwarmStoreSnapshot,
  syncBoardSummaryCsv,
  updateMember,
  writeMember,
  writeSwarmMeta,
} from "../file-store.mjs";
import {
  detectHostDriver,
  pickVerifierDriver,
  resolveModelForRole,
  runWorkerTurn,
} from "../worker-driver.mjs";
import {
  createIsolatedWorktree,
  landAndRemoveWorktree,
  removeWorktreeOnly,
} from "../worktree-manager.mjs";

const MCP_SERVER_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "mcp-server.mjs");

/** Active in-memory dispatchers keyed by swarmId */
const ACTIVE_SWARMS = new Map();

export { extractMentionsFromText as extractMentions, appendBoardPost, readSwarmStoreSnapshot };

function getUnreadMentionsForMember(posts, member) {
  return posts.filter(
    (p) => p.id > Number(member.last_read_post_id || 0) && (p.mentions || []).includes(member.name)
  );
}

function countPendingWork(storeDir) {
  const members = listMembers(storeDir).filter((m) => m.name !== "coordinator" && m.state !== "killed");
  const activeNames = listMembers(storeDir)
    .filter((m) => m.state !== "killed")
    .map((m) => m.name);
  const posts = listPosts(storeDir, activeNames);

  let working = 0;
  let queued = 0;
  for (const m of members) {
    if (m.state === "working") working++;
    else if (m.state === "waiting" && getUnreadMentionsForMember(posts, m).length > 0) queued++;
  }
  return { working, queued, posts };
}

class SwarmController {
  constructor({ swarmId, storeDir, cwd, maxTurnsPerMember = 8 }) {
    this.swarmId = swarmId;
    this.storeDir = storeDir;
    this.cwd = cwd;
    this.maxTurnsPerMember = maxTurnsPerMember;
    this.bus = new EventEmitter();
    this.pumping = false;
    this.monitorTimer = setInterval(() => this.checkStall(), 20_000);
    this.monitorTimer.unref();
  }

  stopMonitor() {
    if (this.monitorTimer) {
      clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
  }

  notifyChange() {
    this.bus.emit("change");
    queueMicrotask(() => this.pump());
  }

  checkStall() {
    if (!fs.existsSync(path.join(this.storeDir, "meta.json"))) {
      this.stopMonitor();
      return;
    }
    const meta = readSwarmMeta(this.storeDir);
    if (meta.status === "completed") {
      this.stopMonitor();
      return;
    }
    const { working, queued, posts } = countPendingWork(this.storeDir);
    if (working > 0 || queued > 0 || posts.length === 0) return;

    const lastPost = posts[posts.length - 1];
    const idleMs = Date.now() - lastPost.createdAt;
    if (idleMs >= 25_000 && !(lastPost.mentions || []).includes("coordinator") && lastPost.sender !== "monitor") {
      appendBoardPost(this.storeDir, {
        sender: "monitor",
        body: `@coordinator All swarm workers are currently idle ('waiting') and the last post (#${lastPost.id} by @${lastPost.sender}) did not mention @coordinator. Review the board and steer or close out.`,
      });
      this.bus.emit("change");
    }
  }

  async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      const toLaunch = [];
      const members = listMembers(this.storeDir);
      const activeNames = members.filter((m) => m.state !== "killed").map((m) => m.name);
      const posts = listPosts(this.storeDir, activeNames);
      const waitingMembers = members.filter((m) => m.name !== "coordinator" && m.state === "waiting");

      for (const m of waitingMembers) {
        const unread = getUnreadMentionsForMember(posts, m);
        if (unread.length === 0) continue;

        const latestId = unread[unread.length - 1].id;
        if (m.turn_count >= this.maxTurnsPerMember) {
          updateMember(this.storeDir, m.name, () => ({ last_read_post_id: latestId }));
          appendBoardPost(this.storeDir, {
            sender: "monitor",
            body: `@coordinator Worker @${m.name} reached max automatic wakeup limit (${this.maxTurnsPerMember} turns). Inspect and steer manually if more turns are needed.`,
          });
          continue;
        }

        const updated = updateMember(this.storeDir, m.name, (prev) => ({
          state: "working",
          last_read_post_id: latestId,
          turn_count: (prev.turn_count || 0) + 1,
        }));
        syncBoardSummaryCsv(this.storeDir);
        toLaunch.push({ member: updated, unread });
      }

      if (toLaunch.length > 0) {
        this.bus.emit("change");
        for (const job of toLaunch) {
          this.executeMemberTurn(job.member, job.unread).catch(() => {});
        }
      }
    } finally {
      this.pumping = false;
    }
  }

  async executeMemberTurn(member, unreadPosts) {
    const prePosts = listPosts(this.storeDir);
    const preMaxPostId = prePosts.length > 0 ? prePosts[prePosts.length - 1].id : 0;
    const peers = listMembers(this.storeDir).filter((m) => m.state !== "killed");
    const rosterSummary = peers.map((p) => `@${p.name} (${p.role})`).join(", ");

    const workDir = member.worktree_path || this.cwd;
    const formattedPosts = unreadPosts
      .map((p) => `[Post #${p.id} from @${p.sender} · ${p.markdownFile}]:\n${p.body}`)
      .join("\n\n---\n\n");

    const cliPostHint = `node "${MCP_SERVER_PATH}" --cli swarm-post --store "${this.storeDir}" --sender "${member.name}" --message "<your post with @mentions>"`;

    const prompt = member.session_id
      ? [
          `New shared message board posts mentioning @${member.name} (Swarm roster: ${rosterSummary}):`,
          "",
          formattedPosts,
          "",
          "Carry out your action, then respond with your board post starting with explicit `@name` mentions (e.g. `@verifier ...` or `@coordinator ...`).",
          member.access_mode !== "read-only"
            ? `Optional: you can also post mid-turn via CLI: \`${cliPostHint}\`.`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      : [
          `You are swarm worker @${member.name} (role: ${member.role}) in a collaborative multi-agent /swarm session.`,
          `Active swarm roster: ${rosterSummary}`,
          `Working directory: ${workDir}`,
          "",
          "## Your Public Assignment Brief",
          member.brief,
          "",
          "## Unread Board Posts Mentioning You",
          formattedPosts,
          "",
          "## Swarm Communication Rules",
          "1. Stay strictly within the files/scope assigned in your brief. Do NOT edit files owned by other workers.",
          "2. When finished (or blocked), write a clear board update addressing the appropriate peer with `@mention` (for example `@verifier` when ready for review/tests, or `@coordinator` if there is no verifier or you are reporting final verification).",
          member.access_mode !== "read-only"
            ? `3. Your final message is automatically saved to \`posts/\` and \`board-summary.csv\` as @${member.name} (or you may post mid-turn via \`${cliPostHint}\`).`
            : `3. Your final message is automatically saved to \`posts/\` and \`board-summary.csv\` as @${member.name}.`,
        ].join("\n");

    const turnRes = await runWorkerTurn({
      driver: member.driver,
      role: member.role,
      model: member.model || undefined,
      accessMode: member.access_mode || "write",
      cwd: workDir,
      sessionId: member.session_id || undefined,
      prompt,
      timeoutMs: 300_000,
    });

    const postTurnPosts = listPosts(this.storeDir);
    const selfPosted = postTurnPosts.some((p) => p.id > preMaxPostId && p.sender === member.name);

    if (!selfPosted) {
      const hasVerifier = listMembers(this.storeDir).some(
        (m) => m.name === "verifier" && m.state !== "killed"
      );
      const defaultTarget =
        member.name !== "verifier" && hasVerifier && !turnRes.isError ? "verifier" : "coordinator";
      const bodyText = turnRes.text?.trim()
        ? turnRes.text.trim()
        : turnRes.isError
          ? `@coordinator Worker @${member.name} encountered an execution error (exit ${turnRes.exitCode}): ${turnRes.stderr.slice(0, 500)}`
          : `@${defaultTarget} Completed turn with no text output.`;
      appendBoardPost(this.storeDir, {
        sender: member.name,
        body: bodyText,
        defaultMentionIfNone: defaultTarget,
      });
    }

    const latestPosts = listPosts(this.storeDir);
    const currentMember = readMember(this.storeDir, member.name);
    if (currentMember) {
      let nextCursor = currentMember.last_read_post_id;
      for (const p of latestPosts) {
        if (p.id <= nextCursor) continue;
        if (p.sender === member.name || !(p.mentions || []).includes(member.name)) {
          nextCursor = p.id;
        } else {
          break;
        }
      }
      updateMember(this.storeDir, member.name, (prev) => ({
        session_id: turnRes.sessionId || prev.session_id,
        state: prev.state === "killed" ? "killed" : "waiting",
        last_read_post_id: nextCursor,
        last_error: turnRes.isError ? turnRes.stderr.slice(0, 500) : null,
      }));
      syncBoardSummaryCsv(this.storeDir);
    }

    this.notifyChange();
  }
}

function resolveSwarmStoreDir(swarmId, cwd) {
  return path.join(path.resolve(cwd), ".power-agent-modes", "swarms", swarmId);
}

function getOrCreateController(swarmId, cwd) {
  const storeDir = resolveSwarmStoreDir(swarmId, cwd);
  if (!fs.existsSync(path.join(storeDir, "meta.json"))) {
    throw new Error(`Swarm '${swarmId}' not found at ${storeDir}`);
  }
  if (!ACTIVE_SWARMS.has(swarmId)) {
    ACTIVE_SWARMS.set(swarmId, new SwarmController({ swarmId, storeDir, cwd: path.resolve(cwd) }));
  }
  return ACTIVE_SWARMS.get(swarmId);
}

export async function swarmInit({ title = "Untitled Swarm", cwd = process.cwd(), startWebBoard = true }) {
  const rootDir = path.resolve(cwd);
  const swarmId = `swarm-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
  const storeDir = resolveSwarmStoreDir(swarmId, rootDir);
  const hostDriver = detectHostDriver();

  ensureSwarmDirectories(storeDir);
  writeSwarmMeta(storeDir, {
    id: swarmId,
    title,
    cwd: rootDir,
    status: "active",
    web_url: null,
    created_at: Date.now(),
  });

  writeMember(storeDir, {
    name: "coordinator",
    role: "coordinator",
    driver: hostDriver,
    model: "host",
    access_mode: "read-only",
    brief: "Swarm Coordinator (main session)",
    state: "waiting",
    created_order: 0,
  });
  syncBoardSummaryCsv(storeDir);

  let webBoardUrl = null;
  if (startWebBoard) {
    webBoardUrl = await ensureBoardWebServer({ swarmId, storeDir });
    writeSwarmMeta(storeDir, { web_url: webBoardUrl });
  }

  getOrCreateController(swarmId, rootDir);
  return {
    swarmId,
    title,
    storeDir,
    postsDir: path.join(storeDir, "posts"),
    csvPath: path.join(storeDir, "board-summary.csv"),
    webBoardUrl,
    message: webBoardUrl
      ? `Swarm '${title}' initialized (plain-file + CSV ledger). Live Web Board: ${webBoardUrl}`
      : `Swarm '${title}' initialized at ${storeDir}.`,
  };
}

export async function swarmAddMember({
  swarmId,
  cwd = process.cwd(),
  name,
  role = "worker",
  brief,
  driver,
  crossVerify = false,
  model,
  accessMode,
  workspace = "inherit",
}) {
  const cleanName = String(name || "")
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,23}$/.test(cleanName) || ["all", "coordinator", "monitor"].includes(cleanName)) {
    throw new Error(
      `Invalid worker name '${name}'. Use lowercase a-z, 0-9, -, _ (max 24 chars; cannot be all/coordinator/monitor).`
    );
  }
  if (!brief || !String(brief).trim()) {
    throw new Error("`brief` is required when adding a swarm worker.");
  }

  const ctrl = getOrCreateController(swarmId, cwd);
  const hostDriver = detectHostDriver();
  const isVerifierRole = cleanName === "verifier" || role === "verifier" || role === "critic";
  const resolvedDriver = isVerifierRole
    ? pickVerifierDriver({ primaryDriver: hostDriver, explicitDriver: driver, crossVerify })
    : driver || hostDriver;
  const resolvedModel =
    resolveModelForRole({ role: isVerifierRole ? "verifier" : role, explicitModel: model }) || "";
  const resolvedAccess =
    accessMode ||
    (role === "investigator" || role === "explorer" ? "read-only" : isVerifierRole ? "verify" : "write");

  let worktreePath = null;
  let branchName = null;
  if (workspace === "worktree") {
    const wt = createIsolatedWorktree({
      repoDir: ctrl.cwd,
      namespaceId: swarmId,
      workerName: cleanName,
    });
    worktreePath = wt.worktreePath;
    branchName = wt.branchName;
  }

  const existingPosts = listPosts(ctrl.storeDir);
  const maxId = existingPosts.length > 0 ? existingPosts[existingPosts.length - 1].id : 0;
  const prev = readMember(ctrl.storeDir, cleanName);

  writeMember(ctrl.storeDir, {
    ...prev,
    name: cleanName,
    role,
    driver: resolvedDriver,
    model: resolvedModel || null,
    access_mode: resolvedAccess,
    brief: String(brief).trim(),
    workspace_mode: workspace,
    worktree_path: worktreePath,
    branch_name: branchName,
    state: "waiting",
    last_read_post_id: maxId,
    created_order: prev?.created_order ?? Date.now(),
  });

  const post = appendBoardPost(ctrl.storeDir, {
    sender: "coordinator",
    body: `@${cleanName} [Assignment Brief · role=${role} · driver=${resolvedDriver}${resolvedModel ? ` · model=${resolvedModel}` : ""}]\n${String(brief).trim()}`,
  });

  ctrl.notifyChange();
  return {
    swarmId,
    member: cleanName,
    role,
    driver: resolvedDriver,
    model: resolvedModel || "default",
    accessMode: resolvedAccess,
    workspace,
    worktreePath,
    briefPostId: post.id,
    markdownFile: post.markdownFile,
  };
}

export function swarmPost({ swarmId, cwd = process.cwd(), storeDir, sender = "coordinator", message }) {
  if (!message || !String(message).trim()) {
    throw new Error("`message` cannot be empty.");
  }
  const targetStoreDir = storeDir || resolveSwarmStoreDir(swarmId, cwd);
  const isDoneSignal = sender.toLowerCase() === "coordinator" && /\bSWARM_DONE\b/i.test(message);

  const post = appendBoardPost(targetStoreDir, {
    sender,
    body: String(message).trim(),
  });
  if (isDoneSignal) {
    writeSwarmMeta(targetStoreDir, { status: "completed" });
  }

  if (isDoneSignal && swarmId && ACTIVE_SWARMS.has(swarmId)) {
    ACTIVE_SWARMS.get(swarmId).stopMonitor();
    ACTIVE_SWARMS.delete(swarmId);
    return post;
  }

  if (swarmId && ACTIVE_SWARMS.has(swarmId)) {
    ACTIVE_SWARMS.get(swarmId).notifyChange();
  } else if (swarmId && fs.existsSync(path.join(targetStoreDir, "meta.json")) && !isDoneSignal) {
    getOrCreateController(swarmId, cwd).notifyChange();
  }
  return post;
}

export async function swarmWait({
  swarmId,
  cwd = process.cwd(),
  sincePostId = 0,
  timeoutSec = 180,
  waitForIdle = false,
}) {
  const ctrl = getOrCreateController(swarmId, cwd);
  await ctrl.pump();

  const deadline = Date.now() + Math.max(5, Math.min(600, Number(timeoutSec))) * 1000;

  const checkReady = () => {
    const coord = readMember(ctrl.storeDir, "coordinator");
    const baseline = Math.max(Number(sincePostId || 0), coord?.last_read_post_id || 0);
    const { working, queued, posts } = countPendingWork(ctrl.storeDir);
    const newPosts = posts.filter((p) => p.id > baseline);
    const mentionsCoord = newPosts.some((p) => (p.mentions || []).includes("coordinator"));
    const allIdle = working === 0 && queued === 0;

    if ((!waitForIdle && mentionsCoord) || allIdle) {
      const latestId = posts.length > 0 ? posts[posts.length - 1].id : 0;
      if (coord) {
        updateMember(ctrl.storeDir, "coordinator", () => ({ last_read_post_id: latestId }));
      }
      return { ready: true, reason: mentionsCoord ? "coordinator_mentioned" : "all_workers_idle", latestId };
    }
    return { ready: false };
  };

  let state = checkReady();
  while (!state.ready && Date.now() < deadline) {
    await new Promise((resolve) => {
      const remaining = Math.max(200, Math.min(2000, deadline - Date.now()));
      const onUpdate = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        ctrl.bus.off("change", onUpdate);
        resolve();
      }, remaining);
      ctrl.bus.once("change", onUpdate);
    });
    state = checkReady();
  }

  const snapshot = readSwarmStoreSnapshot(ctrl.storeDir);
  const recentPosts = snapshot.posts.filter((p) => p.id > Number(sincePostId || 0));
  return {
    swarmId,
    wakeReason: state.ready ? state.reason : "timeout",
    storeDir: ctrl.storeDir,
    csvPath: path.join(ctrl.storeDir, "board-summary.csv"),
    webBoardUrl: snapshot.meta.web_url || null,
    members: snapshot.members.map((m) => ({
      name: m.name,
      role: m.role,
      driver: m.driver,
      model: m.model || "default",
      state: m.state,
      turnCount: m.turn_count,
      workspaceMode: m.workspace_mode,
      lastError: m.last_error,
    })),
    newPosts: recentPosts,
    totalPosts: snapshot.posts.length,
  };
}

export function swarmStatus({ swarmId, cwd = process.cwd() }) {
  const ctrl = getOrCreateController(swarmId, cwd);
  const snapshot = readSwarmStoreSnapshot(ctrl.storeDir);
  return {
    swarmId,
    title: snapshot.meta.title,
    status: snapshot.meta.status,
    storeDir: ctrl.storeDir,
    csvPath: path.join(ctrl.storeDir, "board-summary.csv"),
    webBoardUrl: snapshot.meta.web_url || null,
    members: snapshot.members,
    recentPosts: snapshot.posts.slice(-20),
    totalPosts: snapshot.posts.length,
  };
}

export function swarmSwitchModel({ swarmId, cwd = process.cwd(), name, model }) {
  const ctrl = getOrCreateController(swarmId, cwd);
  const cleanName = String(name || "").toLowerCase();
  const member = readMember(ctrl.storeDir, cleanName);
  if (!member) throw new Error(`Member '${cleanName}' does not exist.`);
  if (member.state === "working") {
    throw new Error(
      `Member '${cleanName}' is currently 'working'; wait until it is 'waiting' before switching models.`
    );
  }
  updateMember(ctrl.storeDir, cleanName, () => ({ model }));
  appendBoardPost(ctrl.storeDir, {
    sender: "coordinator",
    body: `[model-switch] Switched @${cleanName} to model \`${model}\` (conversation history preserved).`,
  });
  ctrl.notifyChange();
  return { swarmId, member: cleanName, newModel: model };
}

export function swarmKillMember({ swarmId, cwd = process.cwd(), name, mergeWorktree = true }) {
  const ctrl = getOrCreateController(swarmId, cwd);
  const cleanName = String(name || "").toLowerCase();
  const member = readMember(ctrl.storeDir, cleanName);
  if (!member) throw new Error(`Member '${cleanName}' does not exist.`);

  let worktreeReport = null;
  if (member.worktree_path && member.branch_name) {
    worktreeReport = mergeWorktree
      ? landAndRemoveWorktree({
          repoDir: ctrl.cwd,
          branchName: member.branch_name,
          worktreePath: member.worktree_path,
          commitMessage: `feat(swarm): land work from @${cleanName}`,
        })
      : (removeWorktreeOnly({
          repoDir: ctrl.cwd,
          branchName: member.branch_name,
          worktreePath: member.worktree_path,
        }),
        { removed: true, merged: false });
  }
  updateMember(ctrl.storeDir, cleanName, () => ({ state: "killed" }));
  syncBoardSummaryCsv(ctrl.storeDir);
  ctrl.notifyChange();
  return { swarmId, killed: cleanName, worktreeReport };
}
