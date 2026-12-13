import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { ensureBoardWebServer } from "../board-ui.mjs";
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

export function openSwarmDb(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS swarm_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS members (
      name TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      driver TEXT NOT NULL,
      model TEXT,
      access_mode TEXT NOT NULL DEFAULT 'write',
      brief TEXT NOT NULL DEFAULT '',
      session_id TEXT,
      workspace_mode TEXT NOT NULL DEFAULT 'inherit',
      worktree_path TEXT,
      branch_name TEXT,
      state TEXT NOT NULL DEFAULT 'waiting',
      last_read_post_id INTEGER NOT NULL DEFAULT 0,
      turn_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      mentions_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);
  return db;
}

function getMetaMap(db) {
  const rows = db.prepare("SELECT key, value FROM swarm_meta").all();
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

function setMeta(db, key, value) {
  db.prepare(
    "INSERT INTO swarm_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(key, String(value));
}

export function extractMentions(body, memberNames) {
  const known = new Set(memberNames.map((n) => n.toLowerCase()));
  const found = new Set();
  const regex = /(?:^|[^a-zA-Z0-9._-])@([a-z0-9][a-z0-9_-]{0,31})/gi;
  let match;
  while ((match = regex.exec(body)) !== null) {
    const tag = match[1].toLowerCase();
    if (tag === "all") {
      for (const m of known) found.add(m);
    } else if (known.has(tag)) {
      found.add(tag);
    }
  }
  return [...found];
}

export function insertBoardPost(db, { sender, body, defaultMentionIfNone = null }) {
  const members = db.prepare("SELECT name FROM members WHERE state != 'killed'").all().map((r) => r.name);
  let mentions = extractMentions(body, members).filter((m) => m !== sender.toLowerCase());
  if (mentions.length === 0 && defaultMentionIfNone && members.includes(defaultMentionIfNone)) {
    mentions = [defaultMentionIfNone];
  }
  const now = Date.now();
  const info = db
    .prepare("INSERT INTO posts (sender, body, mentions_json, created_at) VALUES (?, ?, ?, ?)")
    .run(sender.toLowerCase(), body, JSON.stringify(mentions), now);
  return {
    id: Number(info.lastInsertRowid),
    sender: sender.toLowerCase(),
    body,
    mentions,
    createdAt: now,
  };
}

export function readSwarmSnapshot(dbPath) {
  const db = openSwarmDb(dbPath);
  try {
    const meta = getMetaMap(db);
    const members = db.prepare("SELECT * FROM members ORDER BY rowid ASC").all();
    const posts = db
      .prepare("SELECT id, sender, body, mentions_json, created_at FROM posts ORDER BY id ASC")
      .all()
      .map((p) => ({
        id: p.id,
        sender: p.sender,
        body: p.body,
        mentions: JSON.parse(p.mentions_json || "[]"),
        createdAt: p.created_at,
      }));
    return { meta, members, posts };
  } finally {
    db.close();
  }
}

function hasUnreadMentionsForMember(db, member) {
  const rows = db
    .prepare("SELECT id, sender, body, mentions_json, created_at FROM posts WHERE id > ? ORDER BY id ASC")
    .all(member.last_read_post_id);
  const unread = [];
  for (const r of rows) {
    const mentions = JSON.parse(r.mentions_json || "[]");
    if (mentions.includes(member.name)) {
      unread.push({
        id: r.id,
        sender: r.sender,
        body: r.body,
        mentions,
        createdAt: r.created_at,
      });
    }
  }
  return unread;
}

function countPendingWork(db) {
  const members = db.prepare("SELECT * FROM members WHERE name != 'coordinator' AND state != 'killed'").all();
  let working = 0;
  let queued = 0;
  for (const m of members) {
    if (m.state === "working") working++;
    else if (m.state === "waiting" && hasUnreadMentionsForMember(db, m).length > 0) queued++;
  }
  return { working, queued };
}

class SwarmController {
  constructor({ swarmId, dbPath, cwd, maxTurnsPerMember = 8 }) {
    this.swarmId = swarmId;
    this.dbPath = dbPath;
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
    if (!fs.existsSync(this.dbPath)) {
      this.stopMonitor();
      return;
    }
    const db = openSwarmDb(this.dbPath);
    try {
      const meta = getMetaMap(db);
      if (meta.status === "completed") {
        this.stopMonitor();
        return;
      }
      const { working, queued } = countPendingWork(db);
      if (working > 0 || queued > 0) return;

      const lastPost = db.prepare("SELECT * FROM posts ORDER BY id DESC LIMIT 1").get();
      if (!lastPost) return;
      const idleMs = Date.now() - lastPost.created_at;
      const mentions = JSON.parse(lastPost.mentions_json || "[]");
      if (idleMs >= 25_000 && !mentions.includes("coordinator") && lastPost.sender !== "monitor") {
        insertBoardPost(db, {
          sender: "monitor",
          body: `@coordinator All swarm workers are currently idle ('waiting') and the last post (#${lastPost.id} by @${lastPost.sender}) did not mention @coordinator. Review the board and steer or close out.`,
        });
        this.bus.emit("change");
      }
    } finally {
      db.close();
    }
  }

  async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      const toLaunch = [];
      const db = openSwarmDb(this.dbPath);
      try {
        const waitingMembers = db
          .prepare("SELECT * FROM members WHERE name != 'coordinator' AND state = 'waiting'")
          .all();

        for (const m of waitingMembers) {
          const unread = hasUnreadMentionsForMember(db, m);
          if (unread.length === 0) continue;

          const latestId = unread[unread.length - 1].id;
          if (m.turn_count >= this.maxTurnsPerMember) {
            db.prepare("UPDATE members SET last_read_post_id = ?, updated_at = ? WHERE name = ?").run(
              latestId,
              Date.now(),
              m.name
            );
            insertBoardPost(db, {
              sender: "monitor",
              body: `@coordinator Worker @${m.name} reached max automatic wakeup limit (${this.maxTurnsPerMember} turns). Inspect and steer manually if more turns are needed.`,
            });
            continue;
          }

          db.prepare(
            "UPDATE members SET state = 'working', last_read_post_id = ?, turn_count = turn_count + 1, updated_at = ? WHERE name = ?"
          ).run(latestId, Date.now(), m.name);
          toLaunch.push({ member: { ...m, last_read_post_id: latestId }, unread });
        }
      } finally {
        db.close();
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
    const dbBefore = openSwarmDb(this.dbPath);
    let preMaxPostId = 0;
    let rosterSummary = "";
    try {
      preMaxPostId = dbBefore.prepare("SELECT COALESCE(MAX(id), 0) AS m FROM posts").get().m;
      const peers = dbBefore
        .prepare("SELECT name, role, state FROM members WHERE state != 'killed'")
        .all();
      rosterSummary = peers.map((p) => `@${p.name} (${p.role})`).join(", ");
    } finally {
      dbBefore.close();
    }

    const workDir = member.worktree_path || this.cwd;
    const formattedPosts = unreadPosts
      .map((p) => `[Post #${p.id} from @${p.sender}]:\n${p.body}`)
      .join("\n\n---\n\n");

    const cliPostHint = `node "${MCP_SERVER_PATH}" --cli swarm-post --db "${this.dbPath}" --sender "${member.name}" --message "<your post with @mentions>"`;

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
            ? `3. Your final message is automatically posted to the shared board as @${member.name} (or you may post mid-turn via \`${cliPostHint}\`).`
            : `3. Your final message is automatically posted to the shared board as @${member.name}.`,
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

    const dbAfter = openSwarmDb(this.dbPath);
    try {
      // Check if worker already posted via --cli during this turn
      const selfPosted = dbAfter
        .prepare("SELECT COUNT(*) AS c FROM posts WHERE id > ? AND sender = ?")
        .get(preMaxPostId, member.name).c;

      if (selfPosted === 0) {
        const hasVerifier = Boolean(
          dbAfter
            .prepare("SELECT 1 FROM members WHERE name = 'verifier' AND state != 'killed'")
            .get()
        );
        const defaultTarget =
          member.name !== "verifier" && hasVerifier && !turnRes.isError ? "verifier" : "coordinator";
        const bodyText = turnRes.text?.trim()
          ? turnRes.text.trim()
          : turnRes.isError
            ? `@coordinator Worker @${member.name} encountered an execution error (exit ${turnRes.exitCode}): ${turnRes.stderr.slice(0, 500)}`
            : `@${defaultTarget} Completed turn with no text output.`;
        insertBoardPost(dbAfter, {
          sender: member.name,
          body: bodyText,
          defaultMentionIfNone: defaultTarget,
        });
      }

      // Advance member's own cursor past its own post ONLY if no new peer mention arrived meanwhile
      const currentMember = dbAfter.prepare("SELECT * FROM members WHERE name = ?").get(member.name);
      let nextCursor = currentMember.last_read_post_id;
      const newerPosts = dbAfter
        .prepare("SELECT id, sender, mentions_json FROM posts WHERE id > ? ORDER BY id ASC")
        .all(nextCursor);
      for (const p of newerPosts) {
        const mentions = JSON.parse(p.mentions_json || "[]");
        if (p.sender === member.name || !mentions.includes(member.name)) {
          nextCursor = p.id;
        } else {
          break;
        }
      }

      const nextState = currentMember.state === "killed" ? "killed" : "waiting";
      dbAfter
        .prepare(
          "UPDATE members SET session_id = COALESCE(?, session_id), state = ?, last_read_post_id = ?, last_error = ?, updated_at = ? WHERE name = ?"
        )
        .run(
          turnRes.sessionId || null,
          nextState,
          nextCursor,
          turnRes.isError ? turnRes.stderr.slice(0, 500) : null,
          Date.now(),
          member.name
        );
    } finally {
      dbAfter.close();
    }

    this.notifyChange();
  }
}

function getOrCreateController(swarmId, cwd) {
  const dbPath = path.join(path.resolve(cwd), ".power-agent-modes", "swarms", swarmId, "board.db");
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Swarm '${swarmId}' not found at ${dbPath}`);
  }
  if (!ACTIVE_SWARMS.has(swarmId)) {
    ACTIVE_SWARMS.set(swarmId, new SwarmController({ swarmId, dbPath, cwd: path.resolve(cwd) }));
  }
  return ACTIVE_SWARMS.get(swarmId);
}

export async function swarmInit({ title = "Untitled Swarm", cwd = process.cwd(), startWebBoard = true }) {
  const rootDir = path.resolve(cwd);
  const swarmId = `swarm-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
  const dbPath = path.join(rootDir, ".power-agent-modes", "swarms", swarmId, "board.db");
  const hostDriver = detectHostDriver();

  const db = openSwarmDb(dbPath);
  let webBoardUrl = null;
  try {
    setMeta(db, "id", swarmId);
    setMeta(db, "title", title);
    setMeta(db, "cwd", rootDir);
    setMeta(db, "status", "active");
    setMeta(db, "created_at", String(Date.now()));

    db.prepare(
      `INSERT INTO members (name, role, driver, model, access_mode, brief, state, updated_at)
       VALUES ('coordinator', 'coordinator', ?, 'host', 'read-only', 'Swarm Coordinator (main session)', 'waiting', ?)`
    ).run(hostDriver, Date.now());

    if (startWebBoard) {
      webBoardUrl = await ensureBoardWebServer({ swarmId, dbPath });
      setMeta(db, "web_url", webBoardUrl);
    }
  } finally {
    db.close();
  }

  getOrCreateController(swarmId, rootDir);
  return {
    swarmId,
    title,
    dbPath,
    webBoardUrl,
    message: webBoardUrl
      ? `Swarm '${title}' initialized. Live Web Board: ${webBoardUrl}`
      : `Swarm '${title}' initialized.`,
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
    accessMode || (role === "investigator" || role === "explorer" ? "read-only" : isVerifierRole ? "verify" : "write");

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

  const db = openSwarmDb(ctrl.dbPath);
  let post;
  try {
    const maxId = db.prepare("SELECT COALESCE(MAX(id), 0) AS m FROM posts").get().m;
    db.prepare(
      `INSERT INTO members (
         name, role, driver, model, access_mode, brief, workspace_mode, worktree_path, branch_name, state, last_read_post_id, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?)
       ON CONFLICT(name) DO UPDATE SET
         role = excluded.role, driver = excluded.driver, model = excluded.model,
         access_mode = excluded.access_mode, brief = excluded.brief, state = 'waiting', updated_at = excluded.updated_at`
    ).run(
      cleanName,
      role,
      resolvedDriver,
      resolvedModel || null,
      resolvedAccess,
      String(brief).trim(),
      workspace,
      worktreePath,
      branchName,
      maxId,
      Date.now()
    );

    post = insertBoardPost(db, {
      sender: "coordinator",
      body: `@${cleanName} [Assignment Brief · role=${role} · driver=${resolvedDriver}${resolvedModel ? ` · model=${resolvedModel}` : ""}]\n${String(brief).trim()}`,
    });
  } finally {
    db.close();
  }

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
  };
}

export function swarmPost({ swarmId, cwd = process.cwd(), dbPath, sender = "coordinator", message }) {
  if (!message || !String(message).trim()) {
    throw new Error("`message` cannot be empty.");
  }
  const targetDbPath =
    dbPath || path.join(path.resolve(cwd), ".power-agent-modes", "swarms", swarmId, "board.db");
  const isDoneSignal =
    sender.toLowerCase() === "coordinator" && /\bSWARM_DONE\b/i.test(message);
  const db = openSwarmDb(targetDbPath);
  let post;
  try {
    post = insertBoardPost(db, { sender, body: String(message).trim() });
    if (isDoneSignal) {
      setMeta(db, "status", "completed");
    }
  } finally {
    db.close();
  }

  if (isDoneSignal && swarmId && ACTIVE_SWARMS.has(swarmId)) {
    ACTIVE_SWARMS.get(swarmId).stopMonitor();
    ACTIVE_SWARMS.delete(swarmId);
    return post;
  }

  if (swarmId && ACTIVE_SWARMS.has(swarmId)) {
    ACTIVE_SWARMS.get(swarmId).notifyChange();
  } else if (swarmId && fs.existsSync(targetDbPath) && !isDoneSignal) {
    getOrCreateController(swarmId, cwd).notifyChange();
  }
  return post;
}

export async function swarmWait({ swarmId, cwd = process.cwd(), sincePostId = 0, timeoutSec = 180 }) {
  const ctrl = getOrCreateController(swarmId, cwd);
  await ctrl.pump();

  const deadline = Date.now() + Math.max(5, Math.min(600, Number(timeoutSec))) * 1000;

  const checkReady = () => {
    const db = openSwarmDb(ctrl.dbPath);
    try {
      const coord = db.prepare("SELECT last_read_post_id FROM members WHERE name = 'coordinator'").get();
      const baseline = Math.max(Number(sincePostId || 0), coord?.last_read_post_id || 0);
      const newPosts = db
        .prepare("SELECT id, sender, body, mentions_json, created_at FROM posts WHERE id > ? ORDER BY id ASC")
        .all(baseline)
        .map((p) => ({
          id: p.id,
          sender: p.sender,
          body: p.body,
          mentions: JSON.parse(p.mentions_json || "[]"),
          createdAt: p.created_at,
        }));

      const mentionsCoord = newPosts.some((p) => p.mentions.includes("coordinator"));
      const { working, queued } = countPendingWork(db);
      const allIdle = working === 0 && queued === 0;

      if (mentionsCoord || allIdle) {
        const latestId = db.prepare("SELECT COALESCE(MAX(id), 0) AS m FROM posts").get().m;
        db.prepare("UPDATE members SET last_read_post_id = ?, updated_at = ? WHERE name = 'coordinator'").run(
          latestId,
          Date.now()
        );
        return { ready: true, reason: mentionsCoord ? "coordinator_mentioned" : "all_workers_idle", latestId };
      }
      return { ready: false };
    } finally {
      db.close();
    }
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

  const snapshot = readSwarmSnapshot(ctrl.dbPath);
  const recentPosts = snapshot.posts.filter((p) => p.id > Number(sincePostId || 0));
  return {
    swarmId,
    wakeReason: state.ready ? state.reason : "timeout",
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
  const snapshot = readSwarmSnapshot(ctrl.dbPath);
  return {
    swarmId,
    title: snapshot.meta.title,
    status: snapshot.meta.status,
    webBoardUrl: snapshot.meta.web_url || null,
    members: snapshot.members,
    recentPosts: snapshot.posts.slice(-20),
    totalPosts: snapshot.posts.length,
  };
}

export function swarmSwitchModel({ swarmId, cwd = process.cwd(), name, model }) {
  const ctrl = getOrCreateController(swarmId, cwd);
  const cleanName = String(name || "").toLowerCase();
  const db = openSwarmDb(ctrl.dbPath);
  try {
    const member = db.prepare("SELECT * FROM members WHERE name = ?").get(cleanName);
    if (!member) throw new Error(`Member '${cleanName}' does not exist.`);
    if (member.state === "working") {
      throw new Error(`Member '${cleanName}' is currently 'working'; wait until it is 'waiting' before switching models.`);
    }
    db.prepare("UPDATE members SET model = ?, updated_at = ? WHERE name = ?").run(model, Date.now(), cleanName);
    insertBoardPost(db, {
      sender: "coordinator",
      body: `[model-switch] Switched @${cleanName} to model \`${model}\` (conversation history preserved).`,
    });
  } finally {
    db.close();
  }
  ctrl.notifyChange();
  return { swarmId, member: cleanName, newModel: model };
}

export function swarmKillMember({ swarmId, cwd = process.cwd(), name, mergeWorktree = true }) {
  const ctrl = getOrCreateController(swarmId, cwd);
  const cleanName = String(name || "").toLowerCase();
  let worktreeReport = null;

  const db = openSwarmDb(ctrl.dbPath);
  try {
    const member = db.prepare("SELECT * FROM members WHERE name = ?").get(cleanName);
    if (!member) throw new Error(`Member '${cleanName}' does not exist.`);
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
    db.prepare("UPDATE members SET state = 'killed', updated_at = ? WHERE name = ?").run(Date.now(), cleanName);
  } finally {
    db.close();
  }
  ctrl.notifyChange();
  return { swarmId, killed: cleanName, worktreeReport };
}
