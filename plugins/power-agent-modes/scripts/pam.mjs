#!/usr/bin/env node
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  areAllRegisteredBoardsCompleted,
  ensureBoardWebServer,
  getLastBoardHttpActivityAt,
} from "./lib/board-ui.mjs";
import {
  appendBoardPost,
  appendReelFrame,
  diagnoseSwarmHealth,
  ensureSwarmDirectories,
  listChannels,
  listMembers,
  listPosts,
  readJsonFileSync,
  readMember,
  readSwarmMeta,
  readSwarmStoreSnapshot,
  sanitizeChannelName,
  syncBoardSummaryCsv,
  updateMember,
  upsertChannel,
  writeFileAtomicSync,
  writeMember,
  writeSwarmMeta,
  writeSwarmView,
} from "./lib/file-store.mjs";
import {
  checkLearnConflicts,
  detectLearnTargets,
  listLessons,
  recordLesson,
} from "./lib/learn-store.mjs";
import {
  scanIntegrityViolations,
  teamworkBeginMilestone,
  teamworkCheckMilestone,
  teamworkInitContract,
  teamworkRecordGate,
  teamworkStatus,
} from "./lib/teamwork-store.mjs";
import {
  workflowAggregate,
  workflowInit,
  workflowNextBatch,
  workflowRunExternal,
  workflowStatus,
  workflowSubmitResult,
} from "./lib/workflow-store.mjs";
import { resolveModelForRole, runWorkerTurn } from "./lib/worker-driver.mjs";
import {
  createIsolatedWorktree,
  enforceFileOwnership,
  landAndRemoveWorktree,
  loadSnapshotFromFile,
  removeWorktreeOnly,
  saveSnapshotToFile,
  snapshotDirectoryHashes,
} from "./lib/worktree-manager.mjs";

const SELF_PATH = fileURLToPath(import.meta.url);

function printHelp() {
  console.log(`power-agent-modes CLI (Zero-MCP · Native-First)

Usage:
  node pam.mjs <group> <command> [options]

Groups & Commands:
  swarm init      --cwd <dir> --title <title> [--no-board] [--port <n>] [--idle-timeout-sec <n>]
  swarm add       --cwd <dir> --swarm <id> --name <name> [--role worker|verifier|monitor]
                  [--driver native|claude|codex] [--model <m>] [--session <agentId>]
                  [--channels "backend,api"] [--n <count> | --tasks-json <json> | --tasks-file <f>]
                  [--workspace inherit|worktree] [--state working|waiting]
                  [--brief <text> | --brief-file <f> | --stdin]
  swarm post      --cwd <dir> --swarm <id> --sender <name> [--channel <ch>]
                  (--body <text> | --body-file <f> | --stdin) [--session <agentId>] [--keep-working]
  swarm channel   [create|list|subscribe|unsubscribe|archive] --cwd <dir> --swarm <id>
                  [--channel <name>] [--topic <text>] [--name <member>]
  swarm doctor    --cwd <dir> --swarm <id> [--grace-sec <0>]
  swarm view      --cwd <dir> --swarm <id> (--file <view.json> | --stdin)
  swarm reel-add  --cwd <dir> --swarm <id> --image <path> --caption <text> [--seq <n>]
  swarm state     --cwd <dir> --swarm <id> --name <name> --state working|waiting|killed
                  [--session <agentId>] [--model <m>] [--driver <d>] [--error <e>]
  swarm status    --cwd <dir> --swarm <id> [--since <postId>] [--channel <ch>]
  swarm merge     --cwd <dir> --swarm <id> --name <name> [--discard]

  board start     --cwd <dir> --swarm <id> [--port <n>] [--idle-timeout-sec <n>] (or --store <dir> --id <id>)
  board stop      --cwd <dir> --swarm <id>                (or --store <dir>)
  board status    --cwd <dir> --swarm <id>                (or --store <dir>)

  guard snapshot  --cwd <dir> --out <snapshot.json>
  guard enforce   --cwd <dir> --snapshot <snapshot.json> --allow "a.mjs,b.mjs"
  guard scan      --cwd <dir> --mode development|demo|benchmark

  teamwork init   --cwd <dir> (--config-file <json> | --stdin | --name <n> --goal <g> [--mode development|demo|benchmark] [--verify <cmd>])
  teamwork begin  --cwd <dir> --milestone <M1> [--session <id>]
  teamwork check  --cwd <dir> --milestone <M1>
  teamwork gate   --cwd <dir> [--milestone <M1>] --gate Critic|Challenger|Auditor|SuccessAuditor --verdict PASS|REVISE|FAIL [--summary <text>]
  teamwork status --cwd <dir>

  learn detect    --cwd <dir>
  learn check     --cwd <dir> [--file <rel>] [--slug <slug>] --keywords "k1,k2"
  learn record    --cwd <dir> --target <file> --title <title> [--slug <slug>] [--trigger <when>]
                  (--rule <text> | --rule-file <f> | --stdin) [--why <reason>] [--heading <h2Text>] [--dry-run]
  learn list      --cwd <dir>

  workflow init      --cwd <dir> (--spec-file <json> | --stdin)
  workflow next      --cwd <dir> --workflow <id> [--batch <4>]
  workflow submit    --cwd <dir> --workflow <id> --item <itemId> (--json <json> | --file <f> | --stdin)
                     [--status done|failed] [--error <msg>] [--session <agentId>]
  workflow aggregate --cwd <dir> --workflow <id>
  workflow status    --cwd <dir> --workflow <id>
  workflow run       --cwd <dir> --workflow <id> --driver claude|codex [--concurrency <4>]
                     [--model <m>] [--access read-only|verify|write] [--timeout-sec <180>] [--dry-run]

  cross-run       --driver claude|codex --cwd <dir> (--prompt <text> | --prompt-file <f> | --stdin)
                  [--model <m>] [--role worker|challenger|verifier|critic|auditor]
                  [--access read-only|verify|write] [--readonly]
                  [--resume <sessionId> | --session-id <id>] [--timeout-sec <n>] [--dry-run]
`);
}

function parseArgs(argv) {
  const positionals = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        opts[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) {
          opts[key] = true;
        } else {
          opts[key] = next;
          i++;
        }
      }
    } else if (token === "-h") {
      opts.help = true;
    } else {
      positionals.push(token);
    }
  }
  return { positionals, opts };
}

async function readStdinAll() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function resolveTextOption(opts, inlineKey, fileKey) {
  if (typeof opts[inlineKey] === "string") return opts[inlineKey];
  if (typeof opts[fileKey] === "string") return fs.readFileSync(path.resolve(opts[fileKey]), "utf8");
  if (opts.stdin) return await readStdinAll();
  return "";
}

function swarmStoreDir(cwd, swarmId) {
  const cleanId = String(swarmId || "").trim();
  if (!cleanId || /[/\\]|\.\./.test(cleanId)) {
    throw new Error(`Invalid swarm id '${swarmId}'.`);
  }
  return path.join(path.resolve(cwd || process.cwd()), ".power-agent-modes", "swarms", cleanId);
}

function resolveBoardTarget(opts) {
  if (opts.store) {
    const storeDir = path.resolve(String(opts.store));
    const meta = readSwarmMeta(storeDir);
    return { storeDir, swarmId: String(opts.id || opts.swarm || meta.swarmId || path.basename(storeDir)) };
  }
  const swarmId = String(opts.swarm || opts.id || "");
  if (!swarmId) throw new Error("Either --swarm <id> (with --cwd) or --store <dir> is required.");
  return { storeDir: swarmStoreDir(opts.cwd, swarmId), swarmId };
}

function isPidAlive(pid) {
  if (!Number.isFinite(Number(pid)) || Number(pid) <= 0) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch {
    return false;
  }
}

async function probeBoardServerHealth(info) {
  if (!info || !info.port || !isPidAlive(info.pid)) return false;
  try {
    const res = await fetch(`http://127.0.0.1:${Number(info.port)}/api/health`, {
      signal: AbortSignal.timeout(800),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data && data.service === "pam-board" && Number(data.pid) === Number(info.pid);
  } catch {
    return false;
  }
}

async function startDetachedBoard({ storeDir, swarmId, port = 0, idleTimeoutSec = 1800 }) {
  const infoPath = path.join(storeDir, "board-server.json");
  const existing = readJsonFileSync(infoPath, null);
  if (existing && existing.url && (await probeBoardServerHealth(existing))) {
    return existing;
  }

  try {
    fs.unlinkSync(infoPath);
  } catch {
    // ignore
  }

  const childArgs = [SELF_PATH, "board", "serve", "--store", storeDir, "--id", swarmId];
  if (Number(port) > 0) childArgs.push("--port", String(port));
  if (Number.isFinite(Number(idleTimeoutSec)) && Number(idleTimeoutSec) > 0) {
    childArgs.push("--idle-timeout-sec", String(idleTimeoutSec));
  }

  const child = spawn(process.execPath, childArgs, {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();

  const deadline = Date.now() + 4500;
  while (Date.now() < deadline) {
    const info = readJsonFileSync(infoPath, null);
    if (info && info.url && info.pid) {
      return info;
    }
    await new Promise((r) => setTimeout(r, 35));
  }
  throw new Error("Timed out waiting for detached Live Web Board to bind a local port.");
}

async function stopDetachedBoard({ storeDir }) {
  const infoPath = path.join(storeDir, "board-server.json");
  const info = readJsonFileSync(infoPath, null);
  let stopped = false;
  if (info && (await probeBoardServerHealth(info))) {
    try {
      process.kill(Number(info.pid));
      stopped = true;
    } catch {
      // ignore
    }
  }
  try {
    fs.unlinkSync(infoPath);
  } catch {
    // ignore
  }
  return { ok: true, stopped, pid: info?.pid || null };
}

async function handleSwarm(cmd, opts, subCmd = null) {
  const cwd = path.resolve(String(opts.cwd || process.cwd()));

  if (cmd === "init") {
    const swarmId = String(opts.swarm || `swarm-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`);
    const title = String(opts.title || swarmId).trim();
    const storeDir = swarmStoreDir(cwd, swarmId);
    ensureSwarmDirectories(storeDir);

    writeSwarmMeta(storeDir, {
      swarmId,
      title,
      cwd,
      status: "active",
      executionMode: "native-first",
      createdAt: Date.now(),
    });

    writeMember(storeDir, {
      name: "coordinator",
      role: "coordinator",
      driver: String(opts.driver || "native"),
      model: opts.model ? String(opts.model) : "host",
      workspace_mode: "inherit",
      brief: `Coordinator for swarm '${title}'.`,
      state: "waiting",
      created_order: 0,
    });
    syncBoardSummaryCsv(storeDir);

    let boardInfo = null;
    if (!opts["no-board"]) {
      boardInfo = await startDetachedBoard({
        storeDir,
        swarmId,
        port: Number(opts.port || 0),
        idleTimeoutSec: Number(opts["idle-timeout-sec"] || 1800),
      });
    }

    return {
      ok: true,
      swarmId,
      title,
      storeDir,
      csvPath: path.join(storeDir, "board-summary.csv"),
      webBoardUrl: boardInfo?.url || null,
      boardPid: boardInfo?.pid || null,
    };
  }

  const swarmId = String(opts.swarm || "");
  if (!swarmId) throw new Error("`--swarm <id>` is required.");
  const storeDir = swarmStoreDir(cwd, swarmId);
  if (!fs.existsSync(path.join(storeDir, "meta.json"))) {
    throw new Error(`Swarm '${swarmId}' not found at ${storeDir}`);
  }

  if (cmd === "add") {
    const cleanName = String(opts.name || "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,23}$/.test(cleanName) || ["all", "coordinator", "monitor"].includes(cleanName)) {
      throw new Error(`Invalid worker name '${opts.name}'. Use lowercase a-z, 0-9, -, _.`);
    }
    const role = String(opts.role || (cleanName === "verifier" ? "verifier" : "worker"));
    const driver = String(opts.driver || "native");
    const model = opts.model
      ? String(opts.model)
      : driver === "native"
        ? "host"
        : resolveModelForRole({ role }) || "default";
    const sessionId = opts.session || opts["session-id"] ? String(opts.session || opts["session-id"]) : null;
    const workspaceMode = opts.workspace === "worktree" || opts.workspace === "share" ? "worktree" : "inherit";
    const brief = (await resolveTextOption(opts, "brief", "brief-file")).trim();
    const initialState = opts.state
      ? String(opts.state)
      : role === "verifier" || role === "monitor"
        ? "waiting"
        : "working";

    const rawChannels = String(opts.channels || opts.channel || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(sanitizeChannelName);
    const memberChannels = ["main", ...rawChannels.filter((c) => c !== "main")];
    for (const ch of memberChannels) {
      if (ch !== "main") upsertChannel(storeDir, { name: ch });
    }
    const primaryChannel = memberChannels.find((c) => c !== "main") || "main";

    // Optional sharded pool (--n <count> or --tasks-json / --tasks-file)
    let shardTasks = null;
    if (opts["tasks-file"]) {
      shardTasks = JSON.parse(fs.readFileSync(path.resolve(String(opts["tasks-file"])), "utf8"));
    } else if (opts["tasks-json"]) {
      shardTasks = JSON.parse(String(opts["tasks-json"]));
    }
    const countN = shardTasks ? shardTasks.length : Math.max(1, Number(opts.n || 1));
    const isSharded = Boolean(shardTasks) || Number(opts.n || 1) > 1;
    if (shardTasks && (!Array.isArray(shardTasks) || shardTasks.length === 0)) {
      throw new Error("`--tasks-json` / `--tasks-file` must be a non-empty JSON array of slice tasks.");
    }

    const createdMembers = [];
    const createdPosts = [];
    const existingCount = listMembers(storeDir).length;

    for (let idx = 0; idx < countN; idx++) {
      const targetName = isSharded ? `${cleanName}-${idx + 1}` : cleanName;
      if (targetName.length > 24) {
        throw new Error(`Sharded worker name '${targetName}' exceeds 24-character limit.`);
      }
      const sliceBrief = shardTasks
        ? [brief, `Slice (${idx + 1}/${countN}): ${String(shardTasks[idx])}`].filter(Boolean).join("\n")
        : brief;

      let worktreePath = null;
      let branchName = null;
      if (workspaceMode === "worktree") {
        const wt = createIsolatedWorktree({
          repoDir: cwd,
          namespaceId: swarmId,
          workerName: targetName,
        });
        worktreePath = wt.worktreePath;
        branchName = wt.branchName;
      }

      const member = writeMember(storeDir, {
        name: targetName,
        role,
        group: isSharded ? cleanName : null,
        channels: memberChannels,
        driver,
        model,
        session_id: !isSharded ? sessionId : null,
        access_mode: role === "verifier" ? "read-only" : "write",
        brief: sliceBrief,
        workspace_mode: workspaceMode === "worktree" ? "worktree" : "inherit",
        worktree_path: worktreePath,
        branch_name: branchName,
        state: initialState,
        created_order: existingCount + idx + 1,
      });
      createdMembers.push(member);

      if (sliceBrief) {
        const body = sliceBrief.includes(`@${targetName}`) ? sliceBrief : `@${targetName} ${sliceBrief}`;
        const post = appendBoardPost(storeDir, {
          sender: "coordinator",
          channel: primaryChannel,
          body,
          defaultMentionIfNone: targetName,
        });
        createdPosts.push(post);
        if (initialState === "waiting") {
          const synced = updateMember(storeDir, targetName, () => ({ last_read_post_id: post.id }));
          createdMembers[createdMembers.length - 1] = synced;
        }
      }
    }

    if (createdPosts.length === 0) {
      syncBoardSummaryCsv(storeDir);
    }

    if (isSharded) {
      return {
        ok: true,
        swarmId,
        group: cleanName,
        channels: memberChannels,
        members: createdMembers,
        posts: createdPosts,
      };
    }

    const only = createdMembers[0];
    return {
      ok: true,
      swarmId,
      member: only,
      worktreePath: only.worktree_path,
      branchName: only.branch_name,
      post: createdPosts[0] || null,
    };
  }

  if (cmd === "channel") {
    const op = String(subCmd || opts.op || "list").trim().toLowerCase();
    if (op === "list") {
      const channels = listChannels(storeDir);
      const members = listMembers(storeDir);
      return {
        ok: true,
        swarmId,
        channels: channels.map((c) => ({
          ...c,
          subscribers: members
            .filter((m) => m.state !== "killed" && (m.channels || ["main"]).includes(c.name))
            .map((m) => m.name),
        })),
      };
    }
    const chName = sanitizeChannelName(opts.channel || opts.name || "");
    if (!opts.channel && op !== "list") {
      throw new Error("`--channel <name>` is required.");
    }
    if (op === "create") {
      if (chName === "main") throw new Error("Channel 'main' already exists by default.");
      const entry = upsertChannel(storeDir, { name: chName, topic: String(opts.topic || ""), archived: false });
      return { ok: true, swarmId, channel: entry };
    }
    if (op === "archive") {
      if (chName === "main") throw new Error("Cannot archive the 'main' channel.");
      const entry = upsertChannel(storeDir, { name: chName, archived: true });
      return { ok: true, swarmId, channel: entry };
    }
    if (op === "subscribe" || op === "unsubscribe") {
      const memberName = String(opts.name || opts.member || "").trim().toLowerCase();
      if (!memberName) throw new Error("`--name <member>` is required for subscribe/unsubscribe.");
      if (op === "subscribe" && chName !== "main") upsertChannel(storeDir, { name: chName });
      const updated = updateMember(storeDir, memberName, (prev) => {
        const cur = new Set(prev.channels || ["main"]);
        if (op === "subscribe") cur.add(chName);
        else if (chName !== "main") cur.delete(chName);
        cur.add("main");
        return { channels: [...cur] };
      });
      return { ok: true, swarmId, op, channel: chName, member: updated };
    }
    throw new Error(`Unknown channel operation '${op}'. Expected create, list, subscribe, unsubscribe, or archive.`);
  }

  if (cmd === "doctor") {
    const graceSec = opts["grace-sec"] !== undefined ? Number(opts["grace-sec"]) : 0;
    return {
      swarmId,
      ...diagnoseSwarmHealth(storeDir, { graceSec: Number.isFinite(graceSec) ? graceSec : 0 }),
    };
  }

  if (cmd === "view") {
    const raw = (await resolveTextOption(opts, "json", "file")).trim();
    if (!raw) throw new Error("Provide `--file <view.json>` or `--stdin`.");
    const parsed = JSON.parse(raw);
    const updated = writeSwarmView(storeDir, parsed);
    return { ok: true, swarmId, viewPath: path.join(storeDir, "view.json"), view: updated };
  }

  if (cmd === "reel-add") {
    if (!opts.image) throw new Error("`--image <path>` is required.");
    const res = appendReelFrame(storeDir, {
      imagePath: String(opts.image),
      caption: String(opts.caption || ""),
      seq: opts.seq !== undefined ? Number(opts.seq) : null,
    });
    return { ok: true, swarmId, ...res };
  }

  if (cmd === "post") {
    const sender = String(opts.sender || "coordinator").trim().toLowerCase();
    const body = (await resolveTextOption(opts, "body", "body-file")).trim();
    if (!body) throw new Error("Post body is empty. Provide --body, --body-file, or --stdin.");

    const post = appendBoardPost(storeDir, {
      sender,
      body,
      channel: opts.channel ? String(opts.channel) : null,
    });

    const sessionOpt = opts.session || opts["session-id"] ? String(opts.session || opts["session-id"]) : null;
    if (readMember(storeDir, sender)) {
      updateMember(storeDir, sender, (prev) => ({
        state: opts["keep-working"] ? "working" : "waiting",
        session_id: sessionOpt || prev.session_id,
        last_read_post_id: Math.max(prev.last_read_post_id || 0, post.id),
        turn_count: (prev.turn_count || 0) + 1,
      }));
    }

    if (/\bSWARM_DONE\b/.test(body)) {
      writeSwarmMeta(storeDir, { status: "completed", completedAt: Date.now() });
      for (const m of listMembers(storeDir)) {
        if (m.state === "working") {
          updateMember(storeDir, m.name, () => ({ state: "waiting", last_read_post_id: post.id }));
        }
      }
    }

    syncBoardSummaryCsv(storeDir);
    return { ok: true, swarmId, post, csvPath: path.join(storeDir, "board-summary.csv") };
  }

  if (cmd === "state") {
    const name = String(opts.name || "").trim().toLowerCase();
    const state = String(opts.state || "").trim().toLowerCase();
    if (!["working", "waiting", "killed"].includes(state)) {
      throw new Error(`Invalid state '${state}'. Expected working, waiting, or killed.`);
    }
    const posts = listPosts(storeDir);
    const maxId = posts.length ? posts[posts.length - 1].id : 0;
    const sessionOpt = opts.session || opts["session-id"] ? String(opts.session || opts["session-id"]) : null;
    const updated = updateMember(storeDir, name, (prev) => ({
      state,
      session_id: sessionOpt || prev.session_id,
      model: opts.model ? String(opts.model) : prev.model,
      driver: opts.driver ? String(opts.driver) : prev.driver,
      last_error: opts.error !== undefined ? String(opts.error) : prev.last_error,
      last_read_post_id: Math.max(prev.last_read_post_id || 0, maxId),
    }));
    syncBoardSummaryCsv(storeDir);
    return { ok: true, swarmId, member: updated };
  }

  if (cmd === "status") {
    const snap = readSwarmStoreSnapshot(storeDir, {
      graceSec: opts["grace-sec"] !== undefined ? Number(opts["grace-sec"]) : 0,
    });
    const since = Number(opts.since || 0);
    const chFilter = opts.channel ? sanitizeChannelName(opts.channel) : null;
    const boardInfo = readJsonFileSync(path.join(storeDir, "board-server.json"), null);
    const boardAlive = Boolean(boardInfo && (await probeBoardServerHealth(boardInfo)));
    let filteredPosts = since > 0 ? snap.posts.filter((p) => p.id > since) : snap.posts;
    if (chFilter && chFilter !== "*") {
      filteredPosts = filteredPosts.filter((p) => (p.channel || "main") === chFilter);
    }
    return {
      ok: true,
      swarmId,
      meta: snap.meta,
      channels: snap.channels,
      view: snap.view,
      doctor: snap.doctor,
      webBoardUrl: boardAlive ? boardInfo.url : snap.meta.webBoardUrl || null,
      boardRunning: boardAlive,
      csvPath: path.join(storeDir, "board-summary.csv"),
      members: snap.members,
      totalPosts: snap.posts.length,
      posts: filteredPosts,
    };
  }

  if (cmd === "merge") {
    const name = String(opts.name || "").trim().toLowerCase();
    const member = readMember(storeDir, name);
    if (!member) throw new Error(`Member '${name}' not found.`);
    let mergeResult = { merged: false, skipped: true };
    if (member.worktree_path && member.branch_name) {
      if (opts.discard) {
        removeWorktreeOnly({ repoDir: cwd, worktreePath: member.worktree_path, branchName: member.branch_name });
        mergeResult = { merged: false, discarded: true, branchName: member.branch_name };
      } else {
        mergeResult = landAndRemoveWorktree({
          repoDir: cwd,
          worktreePath: member.worktree_path,
          branchName: member.branch_name,
        });
        if (mergeResult.error) {
          throw new Error(
            `Failed to merge worktree for '${name}' (merge aborted cleanly; worktree preserved at ${member.worktree_path}): ${mergeResult.error}`
          );
        }
      }
    }
    updateMember(storeDir, name, () => ({ state: "killed", worktree_path: null }));
    syncBoardSummaryCsv(storeDir);
    return { ok: true, swarmId, name, mergeResult };
  }

  throw new Error(`Unknown swarm subcommand '${cmd}'.`);
}

async function handleBoard(cmd, opts) {
  const { storeDir, swarmId } = resolveBoardTarget(opts);

  if (cmd === "serve") {
    const url = await ensureBoardWebServer({
      swarmId,
      storeDir,
      port: Number(opts.port || 0),
      unref: false,
    });
    const idleTimeoutMs = Math.max(1, Number(opts["idle-timeout-sec"] || 1800)) * 1000;
    const maxUnconditionalIdleMs = Math.max(idleTimeoutMs * 4, 2 * 60 * 60 * 1000);
    const parsedUrl = new URL(url);
    const info = {
      pid: process.pid,
      port: Number(parsedUrl.port),
      swarmId,
      url,
      idleTimeoutSec: Math.round(idleTimeoutMs / 1000),
      startedAt: Date.now(),
    };
    writeFileAtomicSync(path.join(storeDir, "board-server.json"), JSON.stringify(info, null, 2));
    writeSwarmMeta(storeDir, { webBoardUrl: url, boardPid: process.pid });
    process.stdout.write(`BOARD_URL=${url}\n`);

    const cleanup = () => {
      try {
        const cur = readJsonFileSync(path.join(storeDir, "board-server.json"), null);
        if (cur && cur.pid === process.pid) fs.unlinkSync(path.join(storeDir, "board-server.json"));
      } catch {
        // ignore
      }
      process.exit(0);
    };
    process.on("SIGINT", cleanup);
    process.on("SIGTERM", cleanup);

    const checkIntervalMs = Math.min(15_000, Math.max(200, Math.floor(idleTimeoutMs / 2)));
    setInterval(() => {
      const idleMs = Date.now() - getLastBoardHttpActivityAt();
      if ((areAllRegisteredBoardsCompleted() && idleMs >= idleTimeoutMs) || idleMs >= maxUnconditionalIdleMs) {
        cleanup();
      }
    }, checkIntervalMs).unref();
    return null; // keep daemon running
  }

  if (cmd === "start") {
    const info = await startDetachedBoard({
      storeDir,
      swarmId,
      port: Number(opts.port || 0),
      idleTimeoutSec: Number(opts["idle-timeout-sec"] || 1800),
    });
    return { ok: true, ...info };
  }

  if (cmd === "stop") {
    return await stopDetachedBoard({ storeDir });
  }

  if (cmd === "status") {
    const info = readJsonFileSync(path.join(storeDir, "board-server.json"), null);
    const running = Boolean(info && (await probeBoardServerHealth(info)));
    return { ok: true, running, ...(info || {}) };
  }

  throw new Error(`Unknown board subcommand '${cmd}'.`);
}

async function handleGuard(cmd, opts) {
  const cwd = path.resolve(String(opts.cwd || process.cwd()));

  if (cmd === "snapshot") {
    const outPath = path.resolve(
      String(opts.out || path.join(cwd, ".power-agent-modes", "snapshots", `snap-${Date.now()}.json`))
    );
    const snap = snapshotDirectoryHashes(cwd);
    saveSnapshotToFile(snap, outPath);
    return { ok: true, snapshotPath: outPath, fileCount: snap.size };
  }

  if (cmd === "enforce") {
    if (!opts.snapshot) throw new Error("`--snapshot <path>` is required.");
    const preSnapshot = loadSnapshotFromFile(path.resolve(String(opts.snapshot)));
    const allowed = String(opts.allow || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = enforceFileOwnership({ rootDir: cwd, preSnapshot, allowedPatterns: allowed });
    return {
      ok: res.ok,
      changedFiles: res.changedFiles,
      revertedViolations: res.revertedViolations,
    };
  }

  if (cmd === "scan") {
    const mode = String(opts.mode || "development");
    const violations = scanIntegrityViolations({ workspaceDir: cwd, integrityMode: mode });
    return { ok: violations.length === 0, mode, violations };
  }

  throw new Error(`Unknown guard subcommand '${cmd}'.`);
}

async function handleTeamwork(cmd, opts) {
  const cwd = path.resolve(String(opts.cwd || process.cwd()));

  if (cmd === "init") {
    let payload = {};
    if (opts["config-file"]) {
      payload = JSON.parse(fs.readFileSync(path.resolve(String(opts["config-file"])), "utf8"));
    } else if (opts.stdin) {
      payload = JSON.parse(await readStdinAll());
    } else {
      payload = {
        projectName: opts.name || path.basename(cwd),
        goal: opts.goal || "",
        integrityMode: opts.mode || "development",
        executionPath: opts.path || "general",
        finalVerifyCommand: opts.verify || "",
      };
    }
    return teamworkInitContract({ ...payload, workspaceDir: payload.workspaceDir || cwd });
  }

  if (cmd === "begin") {
    if (!opts.milestone) throw new Error("`--milestone <id>` is required.");
    return teamworkBeginMilestone({
      workspaceDir: cwd,
      milestoneId: String(opts.milestone),
      sessionId: opts.session ? String(opts.session) : null,
    });
  }

  if (cmd === "check") {
    if (!opts.milestone) throw new Error("`--milestone <id>` is required.");
    return await teamworkCheckMilestone({
      workspaceDir: cwd,
      milestoneId: String(opts.milestone),
    });
  }

  if (cmd === "gate") {
    if (!opts.gate || !opts.verdict) throw new Error("`--gate` and `--verdict` are required.");
    const summary = (await resolveTextOption(opts, "summary", "summary-file")).trim();
    return teamworkRecordGate({
      workspaceDir: cwd,
      milestoneId: opts.milestone ? String(opts.milestone) : null,
      gate: String(opts.gate),
      verdict: String(opts.verdict),
      summary,
    });
  }

  if (cmd === "status") {
    return teamworkStatus({ workspaceDir: cwd });
  }

  throw new Error(`Unknown teamwork subcommand '${cmd}'.`);
}

async function handleLearn(cmd, opts) {
  const cwd = path.resolve(String(opts.cwd || process.cwd()));

  if (cmd === "detect") {
    return detectLearnTargets(cwd);
  }

  if (cmd === "check") {
    return checkLearnConflicts({
      workspaceDir: cwd,
      file: opts.file ? String(opts.file) : null,
      slug: opts.slug ? String(opts.slug) : null,
      keywords: opts.keywords ? String(opts.keywords) : "",
    });
  }

  if (cmd === "record") {
    const rule = (await resolveTextOption(opts, "rule", "rule-file")).trim();
    return recordLesson({
      workspaceDir: cwd,
      target: String(opts.target || "AGENTS.md"),
      slug: opts.slug ? String(opts.slug) : null,
      title: String(opts.title || ""),
      trigger: opts.trigger ? String(opts.trigger) : "",
      rule,
      why: opts.why ? String(opts.why) : "",
      heading: opts.heading ? String(opts.heading) : "## Learned Rules",
      dryRun: Boolean(opts["dry-run"]),
    });
  }

  if (cmd === "list") {
    return listLessons(cwd);
  }

  throw new Error(`Unknown learn subcommand '${cmd}'. Expected detect, check, record, or list.`);
}

async function handleWorkflow(cmd, opts) {
  const cwd = path.resolve(String(opts.cwd || process.cwd()));

  if (cmd === "init") {
    let raw = "";
    if (opts["spec-file"]) raw = fs.readFileSync(path.resolve(String(opts["spec-file"])), "utf8");
    else if (opts.stdin) raw = await readStdinAll();
    else throw new Error("Provide `--spec-file <json>` or `--stdin` for workflow init.");
    const spec = JSON.parse(raw);
    return workflowInit({ workspaceDir: cwd, spec });
  }

  const wfId = String(opts.workflow || opts.id || "");
  if (!wfId) throw new Error("`--workflow <id>` is required.");

  if (cmd === "next") {
    return workflowNextBatch({
      workspaceDir: cwd,
      workflowId: wfId,
      batch: opts.batch ? Number(opts.batch) : null,
    });
  }

  if (cmd === "submit") {
    if (!opts.item) throw new Error("`--item <itemId>` is required.");
    const raw = await resolveTextOption(opts, "json", "file");
    return workflowSubmitResult({
      workspaceDir: cwd,
      workflowId: wfId,
      itemId: String(opts.item),
      rawOutput: raw,
      status: String(opts.status || "done"),
      error: opts.error ? String(opts.error) : null,
      sessionId: opts.session || opts["session-id"] ? String(opts.session || opts["session-id"]) : null,
    });
  }

  if (cmd === "aggregate") {
    return workflowAggregate({ workspaceDir: cwd, workflowId: wfId });
  }

  if (cmd === "status") {
    return workflowStatus({ workspaceDir: cwd, workflowId: wfId });
  }

  if (cmd === "run") {
    const driver = String(opts.driver || "").trim().toLowerCase();
    if (!["claude", "codex"].includes(driver)) {
      throw new Error("`workflow run` requires explicit `--driver claude` or `--driver codex`.");
    }
    const accessMode = opts.access ? String(opts.access).trim().toLowerCase() : "read-only";
    if (!["read-only", "verify", "write"].includes(accessMode)) {
      throw new Error(`Invalid --access '${opts.access}'. Expected read-only, verify, or write.`);
    }
    return await workflowRunExternal({
      workspaceDir: cwd,
      workflowId: wfId,
      driver,
      concurrency: opts.concurrency ? Number(opts.concurrency) : null,
      model: opts.model ? String(opts.model) : null,
      accessMode,
      timeoutSec: Number(opts["timeout-sec"] || 180),
      dryRun: Boolean(opts["dry-run"]),
    });
  }

  throw new Error(`Unknown workflow subcommand '${cmd}'. Expected init, next, submit, aggregate, status, or run.`);
}

async function handleCrossRun(opts) {
  const driver = String(opts.driver || "").trim().toLowerCase();
  if (!["claude", "codex"].includes(driver)) {
    throw new Error("`cross-run` requires explicit `--driver claude` or `--driver codex`.");
  }
  const cwd = path.resolve(String(opts.cwd || process.cwd()));
  const prompt = (await resolveTextOption(opts, "prompt", "prompt-file")).trim();
  if (!prompt) throw new Error("Provide `--prompt`, `--prompt-file`, or `--stdin`.");

  const role = String(opts.role || "worker").trim().toLowerCase();
  let accessMode = "write";
  if (opts.readonly) {
    accessMode = "read-only";
  } else if (typeof opts.access === "string") {
    const a = opts.access.trim().toLowerCase();
    if (!["read-only", "verify", "write"].includes(a)) {
      throw new Error(`Invalid --access '${opts.access}'. Expected read-only, verify, or write.`);
    }
    accessMode = a;
  } else if (role === "critic") {
    accessMode = "read-only";
  } else if (["verifier", "challenger", "auditor", "success-auditor"].includes(role)) {
    accessMode = "verify";
  }

  const resumeSessionId =
    typeof opts.resume === "string"
      ? opts.resume
      : opts["session-id"]
        ? String(opts["session-id"])
        : null;

  const model = resolveModelForRole({
    role,
    explicitModel: opts.model ? String(opts.model) : undefined,
  });

  const res = await runWorkerTurn({
    driver,
    cwd,
    prompt,
    role,
    model,
    accessMode,
    sessionId: resumeSessionId,
    timeoutMs: Number(opts["timeout-sec"] || 300) * 1000,
    dryRun: Boolean(opts["dry-run"]),
  });
  return res;
}

async function main() {
  const { positionals, opts } = parseArgs(process.argv.slice(2));
  if (opts.help || positionals.length === 0) {
    printHelp();
    process.exit(0);
  }

  const [group, cmd, subCmd] = positionals;
  let result = null;
  if (group === "swarm") result = await handleSwarm(cmd, opts, subCmd);
  else if (group === "board") result = await handleBoard(cmd, opts);
  else if (group === "guard") result = await handleGuard(cmd, opts);
  else if (group === "teamwork") result = await handleTeamwork(cmd, opts);
  else if (group === "learn") result = await handleLearn(cmd, opts);
  else if (group === "workflow") result = await handleWorkflow(cmd, opts);
  else if (group === "cross-run") result = await handleCrossRun(opts);
  else throw new Error(`Unknown command group '${group}'. Run with --help.`);

  if (result !== null) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  }
}

main().catch((err) => {
  process.stderr.write(JSON.stringify({ ok: false, error: String(err?.message || err) }) + "\n");
  process.exit(1);
});
