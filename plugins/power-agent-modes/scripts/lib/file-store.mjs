import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const UTF8_BOM = "\uFEFF";

function padId(n) {
  return String(n).padStart(4, "0");
}

function sanitizeFileToken(s) {
  return String(s || "unknown")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .slice(0, 32) || "unknown";
}

/**
 * Windows-resilient atomic file write (`tmp` + `renameSync` with brief retry on transient AV/reader locks).
 */
export function writeFileAtomicSync(targetPath, content) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const suffix = `${process.pid}-${crypto.randomBytes(3).toString("hex")}`;
  const tmpPath = `${targetPath}.tmp-${suffix}`;
  fs.writeFileSync(tmpPath, content, "utf8");

  let lastErr = null;
  for (let i = 0; i < 6; i++) {
    try {
      fs.renameSync(tmpPath, targetPath);
      return;
    } catch (err) {
      lastErr = err;
      if (err.code === "EPERM" || err.code === "EACCES" || err.code === "EBUSY") {
        const waitUntil = Date.now() + 15 * (i + 1);
        while (Date.now() < waitUntil) {
          // tiny spin wait (<90ms max) for Windows file indexer release
        }
        continue;
      }
      break;
    }
  }
  try {
    fs.copyFileSync(tmpPath, targetPath);
    fs.unlinkSync(tmpPath);
    return;
  } catch {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    throw lastErr;
  }
}

export function readJsonFileSync(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

/**
 * RFC-4180 single-line CSV cell formatter (folds internal newlines so long messages never break Excel rows).
 */
export function escapeCsvCell(val) {
  if (val === null || val === undefined) return "";
  const singleLine = String(val)
    .replace(/\r?\n+/g, " ⏎ ")
    .replace(/\s+/g, " ")
    .trim();
  if (/[",;\r\n]/.test(singleLine) || singleLine !== String(val).trim()) {
    return `"${singleLine.replace(/"/g, '""')}"`;
  }
  return singleLine;
}

export function writeCsvWithBomSync(csvPath, headers, rows) {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  // UTF-8 BOM + CRLF ensures Microsoft Excel on Windows opens Chinese text cleanly without garbling
  writeFileAtomicSync(csvPath, UTF8_BOM + lines.join("\r\n") + "\r\n");
}

export function sanitizeChannelName(ch) {
  return String(ch || "main")
    .trim()
    .replace(/^#/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "main";
}

export function extractPostRefsFromText(body) {
  const withoutFences = String(body || "").replace(/```[\s\S]*?```/g, " ");
  const withoutInline = withoutFences.replace(/`[^`]+`/g, " ");
  const found = new Set();
  const re = /(?:^|[^a-zA-Z0-9_/#])#(\d{1,4})\b/g;
  let m;
  while ((m = re.exec(withoutInline)) !== null) {
    const n = Number.parseInt(m[1], 10);
    if (Number.isFinite(n) && n > 0) found.add(n);
  }
  return [...found].sort((a, b) => a - b);
}

/**
 * Resolve @mentions supporting:
 * - @all (broadcast to all active members)
 * - @#channel (wake all active members subscribed to #channel; @#main is ignored per Swarm channel rule)
 * - @group (sharded pool prefix: matches members with member.group === group or name matching `<group>-<digits>`)
 * - @member (direct member name)
 * Backward-compatible: `membersOrNames` accepts either `string[]` or member record objects.
 */
export function extractMentionsFromText(body, membersOrNames, channelsMeta = []) {
  const members = (membersOrNames || []).map((item) =>
    typeof item === "string"
      ? { name: item.toLowerCase(), channels: ["main"], group: null }
      : {
          name: String(item.name || "").toLowerCase(),
          channels: Array.isArray(item.channels) && item.channels.length ? item.channels.map(sanitizeChannelName) : ["main"],
          group: item.group ? String(item.group).toLowerCase() : null,
        }
  );
  const known = new Set(members.map((m) => m.name));
  const archivedChannels = new Set(
    (channelsMeta || []).filter((c) => c && c.archived).map((c) => sanitizeChannelName(c.name))
  );

  const withoutFences = String(body || "").replace(/```[\s\S]*?```/g, " ");
  const withoutInline = withoutFences.replace(/`[^`]+`/g, " ");
  const found = new Set();

  // 1. @#channel cross-area mentions
  const chRegex = /(?:^|[^a-zA-Z0-9._-])@#([a-z0-9][a-z0-9_-]{0,31})/gi;
  let chMatch;
  while ((chMatch = chRegex.exec(withoutInline)) !== null) {
    const ch = sanitizeChannelName(chMatch[1]);
    if (ch === "main" || archivedChannels.has(ch)) continue;
    for (const m of members) {
      if (m.channels.includes(ch)) found.add(m.name);
    }
  }

  // 2. @member, @group, and @all mentions
  const regex = /(?:^|[^a-zA-Z0-9._-])@([a-z0-9][a-z0-9_-]{0,31})/gi;
  let match;
  while ((match = regex.exec(withoutInline)) !== null) {
    const tag = match[1].toLowerCase();
    if (tag === "all") {
      for (const m of known) found.add(m);
    } else if (known.has(tag)) {
      found.add(tag);
    } else {
      // Sharded group addressing: @worker matches worker-1, worker-2, ... or member.group === "worker"
      const prefixRe = new RegExp(`^${tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-\\d+$`);
      for (const m of members) {
        if (m.group === tag || prefixRe.test(m.name)) {
          found.add(m.name);
        }
      }
    }
  }
  return [...found];
}

export function ensureSwarmDirectories(storeDir) {
  fs.mkdirSync(path.join(storeDir, "members"), { recursive: true });
  fs.mkdirSync(path.join(storeDir, "posts", ".seq"), { recursive: true });
}

export function readSwarmMeta(storeDir) {
  return readJsonFileSync(path.join(storeDir, "meta.json"), {});
}

export function writeSwarmMeta(storeDir, patch) {
  ensureSwarmDirectories(storeDir);
  const current = readSwarmMeta(storeDir);
  const next = { ...current, ...patch };
  writeFileAtomicSync(path.join(storeDir, "meta.json"), JSON.stringify(next, null, 2));
  return next;
}

export function listChannels(storeDir) {
  const meta = readSwarmMeta(storeDir);
  const raw = Array.isArray(meta.channels) ? meta.channels : [];
  const byName = new Map();
  byName.set("main", { name: "main", topic: "跨区协调与全局决策主频道", archived: false, createdAt: meta.createdAt || 0 });
  for (const ch of raw) {
    if (!ch || !ch.name) continue;
    const name = sanitizeChannelName(ch.name);
    byName.set(name, {
      name,
      topic: String(ch.topic || ""),
      archived: Boolean(ch.archived),
      createdAt: Number(ch.createdAt || Date.now()),
    });
  }
  return [...byName.values()];
}

export function upsertChannel(storeDir, { name, topic = "", archived = false }) {
  const clean = sanitizeChannelName(name);
  const existing = listChannels(storeDir);
  const idx = existing.findIndex((c) => c.name === clean);
  const entry = {
    name: clean,
    topic: topic || existing[idx]?.topic || "",
    archived: clean === "main" ? false : Boolean(archived),
    createdAt: existing[idx]?.createdAt || Date.now(),
  };
  if (idx >= 0) existing[idx] = entry;
  else existing.push(entry);
  writeSwarmMeta(storeDir, { channels: existing });
  return entry;
}

export function readSwarmView(storeDir) {
  return readJsonFileSync(path.join(storeDir, "view.json"), null);
}

export function writeSwarmView(storeDir, viewObj) {
  ensureSwarmDirectories(storeDir);
  const posts = listPosts(storeDir);
  const headSeq = posts.length ? posts[posts.length - 1].id : 0;
  const normalized = {
    version: 1,
    as_of_seq: Number(viewObj.as_of_seq ?? headSeq),
    updated_at: new Date().toISOString(),
    ...viewObj,
  };
  writeFileAtomicSync(path.join(storeDir, "view.json"), JSON.stringify(normalized, null, 2));
  return normalized;
}

export function appendReelFrame(storeDir, { imagePath, caption = "", seq = null }) {
  const src = path.resolve(String(imagePath || ""));
  if (!fs.existsSync(src)) throw new Error(`Reel image not found: ${src}`);
  const ext = path.extname(src).toLowerCase();
  if (![".png", ".jpg", ".jpeg", ".webp", ".svg"].includes(ext)) {
    throw new Error(`Unsupported reel image format '${ext}'. Expected .png, .jpg, .jpeg, .webp, or .svg.`);
  }
  const reelDir = path.join(storeDir, "reel");
  fs.mkdirSync(reelDir, { recursive: true });
  const existingView = readSwarmView(storeDir) || {};
  const frames = Array.isArray(existingView.reel?.frames) ? [...existingView.reel.frames] : [];
  const nextIdx = frames.length + 1;
  const baseSlug = path
    .basename(src, ext)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .slice(0, 32) || "frame";
  const fileName = `${padId(nextIdx)}-${baseSlug}${ext}`;
  const dst = path.join(reelDir, fileName);
  fs.copyFileSync(src, dst);

  const posts = listPosts(storeDir);
  const resolvedSeq = seq !== null && seq !== undefined ? Number(seq) : (posts.length ? posts[posts.length - 1].id : 0);
  const frame = {
    path: `reel/${fileName}`,
    seq: resolvedSeq,
    caption: String(caption || baseSlug).trim().slice(0, 140),
    added_at: new Date().toISOString(),
  };
  frames.push(frame);
  const updated = writeSwarmView(storeDir, {
    ...existingView,
    reel: { frames: frames.slice(-24) },
  });
  return { frame, totalFrames: updated.reel.frames.length, viewPath: path.join(storeDir, "view.json") };
}

export function memberFilePath(storeDir, name) {
  return path.join(storeDir, "members", `${sanitizeFileToken(name)}.json`);
}

export function readMember(storeDir, name) {
  return readJsonFileSync(memberFilePath(storeDir, name), null);
}

export function writeMember(storeDir, memberObj) {
  ensureSwarmDirectories(storeDir);
  const cleanName = String(memberObj.name).toLowerCase();
  const rawChannels = Array.isArray(memberObj.channels) ? memberObj.channels.map(sanitizeChannelName) : [];
  const channels = ["main", ...rawChannels.filter((c) => c && c !== "main")];
  const dedupChannels = [...new Set(channels)];
  const record = {
    name: cleanName,
    role: memberObj.role || "worker",
    group: memberObj.group ? String(memberObj.group).toLowerCase() : null,
    channels: dedupChannels,
    driver: memberObj.driver || "default",
    model: memberObj.model ?? null,
    access_mode: memberObj.access_mode || "write",
    brief: memberObj.brief || "",
    session_id: memberObj.session_id ?? null,
    workspace_mode: memberObj.workspace_mode || "inherit",
    worktree_path: memberObj.worktree_path ?? null,
    branch_name: memberObj.branch_name ?? null,
    state: memberObj.state || "waiting",
    last_read_post_id: Number(memberObj.last_read_post_id ?? 0),
    turn_count: Number(memberObj.turn_count ?? 0),
    created_order: Number(memberObj.created_order ?? Date.now()),
    last_error: memberObj.last_error ?? null,
    updated_at: Number(memberObj.updated_at ?? Date.now()),
  };
  writeFileAtomicSync(memberFilePath(storeDir, cleanName), JSON.stringify(record, null, 2));
  return record;
}

export function updateMember(storeDir, name, mutator) {
  const existing = readMember(storeDir, name);
  if (!existing) throw new Error(`Member '${name}' does not exist in ${storeDir}`);
  const updated = mutator({ ...existing });
  return writeMember(storeDir, { ...existing, ...updated, name: existing.name, updated_at: Date.now() });
}

export function listMembers(storeDir) {
  const dir = path.join(storeDir, "members");
  if (!fs.existsSync(dir)) return [];
  const members = [];
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".json") || file.includes(".tmp-")) continue;
    const data = readJsonFileSync(path.join(dir, file));
    if (data && data.name) members.push(data);
  }
  members.sort((a, b) => {
    if (a.name === "coordinator") return -1;
    if (b.name === "coordinator") return 1;
    return (a.created_order || 0) - (b.created_order || 0);
  });
  return members;
}

/**
 * Kernel-atomic (`O_CREAT | O_EXCL` via `flag: "wx"`) post sequence allocator.
 * Safe across multiple OS worker processes writing in the same millisecond without SQLite or lockfiles.
 */
function claimNextPostId(storeDir, sender) {
  const seqDir = path.join(storeDir, "posts", ".seq");
  fs.mkdirSync(seqDir, { recursive: true });

  let maxSeen = 0;
  for (const f of fs.readdirSync(seqDir)) {
    const n = Number.parseInt(f, 10);
    if (Number.isFinite(n) && n > maxSeen) maxSeen = n;
  }
  // Also scan posts/*.md in case Lite-mode subagents created markdown posts without .seq slots
  const postsDir = path.join(storeDir, "posts");
  for (const f of fs.readdirSync(postsDir)) {
    const m = f.match(/^(\d+)-/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeen) maxSeen = n;
    }
  }

  let candidate = maxSeen + 1;
  while (true) {
    const slotFile = path.join(seqDir, padId(candidate));
    try {
      fs.writeFileSync(slotFile, `${sender}:${Date.now()}\n`, { flag: "wx", encoding: "utf8" });
      return candidate;
    } catch (err) {
      if (err.code === "EEXIST") {
        candidate++;
        continue;
      }
      throw err;
    }
  }
}

function serializePostMarkdown({ id, sender, channel = "main", mentions, refs = [], createdAt, body }) {
  return [
    "---",
    `id: ${id}`,
    `channel: ${sanitizeChannelName(channel)}`,
    `sender: ${sender}`,
    `mentions: ${JSON.stringify(mentions)}`,
    `refs: ${JSON.stringify(refs)}`,
    `created_at: ${new Date(createdAt).toISOString()}`,
    `timestamp_ms: ${createdAt}`,
    "---",
    "",
    body,
    "",
  ].join("\n");
}

/**
 * Parse a numbered post `.md` file. Gracefully supports both Pro frontmatter posts
 * and plain Markdown posts written directly by Lite-mode native subagents.
 */
export function parsePostMarkdownFile(filePath, activeMembers = [], channelsMeta = []) {
  const fileName = path.basename(filePath);
  const nameMatch = fileName.match(/^(\d+)-([a-z0-9_-]+)\.md$/i);
  const fallbackId = nameMatch ? Number.parseInt(nameMatch[1], 10) : 0;
  const fallbackSender = nameMatch ? nameMatch[2].toLowerCase() : "unknown";

  let raw = "";
  let statMtime = Date.now();
  try {
    raw = fs.readFileSync(filePath, "utf8");
    statMtime = Math.round(fs.statSync(filePath).mtimeMs);
  } catch {
    return null;
  }

  if (raw.startsWith("---\n") || raw.startsWith("---\r\n")) {
    const normalized = raw.replace(/\r\n/g, "\n");
    const endIdx = normalized.indexOf("\n---\n", 4);
    if (endIdx !== -1) {
      const header = normalized.slice(4, endIdx);
      const body = normalized.slice(endIdx + 5).trim();
      const meta = {};
      for (const line of header.split("\n")) {
        const colon = line.indexOf(":");
        if (colon === -1) continue;
        const k = line.slice(0, colon).trim();
        const v = line.slice(colon + 1).trim();
        meta[k] = v;
      }
      let mentions = [];
      if (meta.mentions) {
        try {
          mentions = JSON.parse(meta.mentions);
        } catch {
          mentions = extractMentionsFromText(body, activeMembers, channelsMeta);
        }
      } else {
        mentions = extractMentionsFromText(body, activeMembers, channelsMeta);
      }
      let refs = [];
      if (meta.refs) {
        try {
          refs = JSON.parse(meta.refs);
        } catch {
          refs = extractPostRefsFromText(body);
        }
      } else {
        refs = extractPostRefsFromText(body);
      }
      return {
        id: Number(meta.id || fallbackId),
        channel: sanitizeChannelName(meta.channel || "main"),
        sender: String(meta.sender || fallbackSender).toLowerCase(),
        mentions,
        refs,
        createdAt: Number(meta.timestamp_ms || Date.parse(meta.created_at) || statMtime),
        body,
        markdownFile: `posts/${fileName}`,
      };
    }
  }

  // Fallback for plain Markdown files written directly in Lite mode
  const body = raw.trim();
  return {
    id: fallbackId,
    channel: "main",
    sender: fallbackSender,
    mentions: extractMentionsFromText(body, activeMembers, channelsMeta).filter((m) => m !== fallbackSender),
    refs: extractPostRefsFromText(body),
    createdAt: statMtime,
    body,
    markdownFile: `posts/${fileName}`,
  };
}

export function listPosts(storeDir, activeMembersHint = null, channelFilter = null) {
  const postsDir = path.join(storeDir, "posts");
  if (!fs.existsSync(postsDir)) return [];
  const activeMembers = activeMembersHint || listMembers(storeDir).filter((m) => m.state !== "killed");
  const channelsMeta = listChannels(storeDir);

  const posts = [];
  for (const file of fs.readdirSync(postsDir)) {
    if (!file.endsWith(".md") || file.includes(".tmp-")) continue;
    const parsed = parsePostMarkdownFile(path.join(postsDir, file), activeMembers, channelsMeta);
    if (parsed && parsed.id > 0) {
      if (!channelFilter || channelFilter === "*" || parsed.channel === sanitizeChannelName(channelFilter)) {
        posts.push(parsed);
      }
    }
  }
  posts.sort((a, b) => a.id - b.id);
  return posts;
}

export function syncBoardSummaryCsv(storeDir) {
  const members = listMembers(storeDir);
  const memberMap = new Map(members.map((m) => [m.name, m]));
  const posts = listPosts(
    storeDir,
    members.filter((m) => m.state !== "killed")
  );

  const headers = [
    "post_id",
    "created_at",
    "channel",
    "sender",
    "sender_role",
    "sender_state",
    "mentions",
    "summary",
    "markdown_file",
  ];

  const rows = posts.map((p) => {
    const m = memberMap.get(p.sender);
    const shortSummary = p.body.replace(/\r?\n+/g, " ").trim().slice(0, 140);
    return [
      p.id,
      new Date(p.createdAt).toISOString(),
      p.channel || "main",
      p.sender,
      m?.role || (p.sender === "monitor" ? "monitor" : "worker"),
      m?.state || "waiting",
      (p.mentions || []).map((t) => `@${t}`).join(" "),
      shortSummary,
      p.markdownFile,
    ];
  });

  writeCsvWithBomSync(path.join(storeDir, "board-summary.csv"), headers, rows);
}

export function appendBoardPost(storeDir, { sender, body, channel = null, defaultMentionIfNone = null }) {
  ensureSwarmDirectories(storeDir);
  const cleanSender = sanitizeFileToken(sender);
  const activeMembers = listMembers(storeDir).filter((m) => m.state !== "killed");
  const activeNames = activeMembers.map((m) => m.name);
  const channelsMeta = listChannels(storeDir);

  const senderRec = activeMembers.find((m) => m.name === cleanSender);
  const resolvedChannel = channel
    ? sanitizeChannelName(channel)
    : senderRec?.channels?.find((c) => c !== "main") || "main";

  const chRecord = channelsMeta.find((c) => c.name === resolvedChannel);
  if (chRecord && chRecord.archived) {
    throw new Error(`Channel '#${resolvedChannel}' is archived and no longer accepts new posts.`);
  }
  if (resolvedChannel !== "main" && !chRecord) {
    upsertChannel(storeDir, { name: resolvedChannel });
  }

  let mentions = extractMentionsFromText(body, activeMembers, channelsMeta).filter((m) => m !== cleanSender);
  if (mentions.length === 0 && defaultMentionIfNone && activeNames.includes(defaultMentionIfNone)) {
    mentions = [defaultMentionIfNone];
  }
  const refs = extractPostRefsFromText(body);

  const id = claimNextPostId(storeDir, cleanSender);
  const createdAt = Date.now();
  const fileName = `${padId(id)}-${cleanSender}.md`;
  const filePath = path.join(storeDir, "posts", fileName);

  writeFileAtomicSync(
    filePath,
    serializePostMarkdown({
      id,
      channel: resolvedChannel,
      sender: cleanSender,
      mentions,
      refs,
      createdAt,
      body: String(body || "").trim(),
    })
  );

  try {
    syncBoardSummaryCsv(storeDir);
  } catch {
    // non-fatal under heavy burst; next write refreshes CSV snapshot
  }

  return {
    id,
    channel: resolvedChannel,
    sender: cleanSender,
    body: String(body || "").trim(),
    mentions,
    refs,
    createdAt,
    markdownFile: `posts/${fileName}`,
  };
}

/**
 * Zero-Token deterministic Stall Sentinel (ported from Antigravity's swarm_monitor rules).
 * Detects unanswered @mentions, mutual wait deadlocks, unaddressed worker results,
 * unread coordinator backlog, and silent all-waiting stalls at zero LLM token cost.
 */
export function diagnoseSwarmHealth(storeDir, { graceSec = 0, now = Date.now() } = {}) {
  const meta = readSwarmMeta(storeDir);
  const members = listMembers(storeDir);
  const activeMembers = members.filter((m) => m.state !== "killed");
  const posts = listPosts(storeDir, activeMembers);

  const liveActors = activeMembers.filter((m) => m.name !== "monitor" && m.name !== "narrator" && m.role !== "monitor");
  const workingMembers = liveActors.filter((m) => m.state === "working");
  const waitingMembers = liveActors.filter((m) => m.state !== "working");
  const lastPost = posts.length ? posts[posts.length - 1] : null;
  const idleSeconds = lastPost ? Math.max(0, Math.round((now - lastPost.createdAt) / 1000)) : 0;

  const base = {
    ok: true,
    swarmStatus: meta.status || "active",
    workingCount: workingMembers.length,
    waitingCount: waitingMembers.length,
    totalPosts: posts.length,
    idleSeconds,
    stalled: false,
    healthy: true,
    issues: [],
  };

  if (meta.status === "completed") {
    return { ...base, status: "completed" };
  }
  if (workingMembers.length > 0) {
    return {
      ...base,
      status: "working",
      workingMembers: workingMembers.map((m) => m.name),
    };
  }
  if (liveActors.length === 0 || posts.length === 0) {
    return { ...base, status: "healthy" };
  }
  if (graceSec > 0 && idleSeconds < graceSec) {
    return { ...base, status: "healthy" };
  }

  // Build per-member latest post id & unanswered incoming mentions
  const lastPostIdByMember = new Map();
  for (const p of posts) {
    lastPostIdByMember.set(p.sender, Math.max(lastPostIdByMember.get(p.sender) || 0, p.id));
  }

  const pendingFor = new Map(); // memberName -> [{ seq, sender, channel }]
  for (const m of waitingMembers) {
    const myLastId = Math.max(lastPostIdByMember.get(m.name) || 0, Number(m.last_read_post_id || 0));
    const unanswered = posts.filter((p) => p.id > myLastId && (p.mentions || []).includes(m.name));
    if (unanswered.length > 0) {
      pendingFor.set(
        m.name,
        unanswered.map((p) => ({ seq: p.id, sender: p.sender, channel: p.channel || "main" }))
      );
    }
  }

  const issues = [];
  const handledMembers = new Set();

  // 1. Mutual wait cycle detection (ping-pong A<->B deadlock or 3+ node wait cycle among waiting non-coordinators)
  const latestPostByMember = new Map();
  for (const p of posts) latestPostByMember.set(p.sender, p);
  const waitingNonCoord = new Set(waitingMembers.filter((m) => m.name !== "coordinator").map((m) => m.name));
  const isDonePost = (p) => /\[done\]|\bVERIFIED_PASS\b|\bSWARM_DONE\b/i.test(p?.body || "");
  const visitedPairs = new Set();

  for (const a of waitingNonCoord) {
    const postA = latestPostByMember.get(a);
    if (!postA || isDonePost(postA)) continue;
    for (const b of postA.mentions || []) {
      if (!waitingNonCoord.has(b) || b === a) continue;
      const postB = latestPostByMember.get(b);
      if (!postB || isDonePost(postB) || !(postB.mentions || []).includes(a)) continue;
      const pairKey = [a, b].sort().join("<->");
      if (visitedPairs.has(pairKey)) continue;
      // Count recent back-and-forth non-done exchanges between a and b after coordinator's last post
      const coordLast = lastPostIdByMember.get("coordinator") || 0;
      const pairTurns = posts.filter(
        (p) =>
          p.id > coordLast &&
          !isDonePost(p) &&
          ((p.sender === a && (p.mentions || []).includes(b)) ||
            (p.sender === b && (p.mentions || []).includes(a)))
      );
      if (pairTurns.length >= 3) {
        visitedPairs.add(pairKey);
        handledMembers.add(a);
        handledMembers.add(b);
        const seqs = [Math.min(postA.id, postB.id), Math.max(postA.id, postB.id)];
        issues.push({
          kind: "mutual_wait_cycle",
          severity: "high",
          target: "coordinator",
          seqs,
          channel: postB.channel || postA.channel || "main",
          title: `@${a} 与 @${b} 双向互等死锁（已拉锯 ${pairTurns.length} 轮）`,
          recommendation: `建议唤醒 @coordinator 裁决 #${seqs[0]} 与 #${seqs[1]} 的依赖顺序。`,
        });
      }
    }
  }

  // 2. Unanswered direct @mentions
  for (const [memberName, items] of pendingFor.entries()) {
    if (handledMembers.has(memberName)) continue;
    const latest = items[items.length - 1];
    const seqs = items.map((i) => i.seq);
    issues.push({
      kind: "unanswered_mention",
      severity: "high",
      target: memberName,
      seqs,
      channel: latest.channel,
      title: `@${memberName} 尚未响应 #${latest.seq} 的唤醒`,
      recommendation: `建议唤醒 @${memberName}（携带 #${latest.seq} 原文上下文继续执行）。`,
    });
  }

  // 3. Unaddressed worker results (posted without mentioning anyone, or in a sub-channel without @coordinator)
  const coord = members.find((m) => m.name === "coordinator");
  const coordCursor = Math.max(coord?.last_read_post_id || 0, lastPostIdByMember.get("coordinator") || 0);
  const unaddressed = posts.filter(
    (p) =>
      p.sender !== "coordinator" &&
      p.id > coordCursor &&
      (!p.mentions || p.mentions.length === 0)
  );
  if (unaddressed.length > 0) {
    const seqs = unaddressed.map((p) => p.id);
    const lastU = unaddressed[unaddressed.length - 1];
    issues.push({
      kind: "unaddressed_result",
      severity: "high",
      target: "coordinator",
      seqs,
      channel: lastU.channel || "main",
      title: `#${seqs.join(", #")} 的汇报未 @ 任何接收人`,
      recommendation: `结果无人认领，建议唤醒 @coordinator 查阅 #${lastU.id} 并决定下一步。`,
    });
  }

  // 4. Coordinator ended turn with unread posts when no other issue caught it
  if (issues.length === 0 && coord && lastPost.id > coordCursor && lastPost.sender !== "coordinator") {
    issues.push({
      kind: "coordinator_unread",
      severity: "med",
      target: "coordinator",
      seqs: [lastPost.id],
      channel: lastPost.channel || "main",
      title: `@coordinator 尚有未读新帖 #${lastPost.id}`,
      recommendation: `全员处于休眠态，建议唤醒 @coordinator 审阅 #${lastPost.id} 后继续派活或发 SWARM_DONE 收口。`,
    });
  }

  // 5. Everyone waiting silently without SWARM_DONE
  if (issues.length === 0) {
    issues.push({
      kind: "idle_all_waiting",
      severity: "med",
      target: "coordinator",
      seqs: [lastPost.id],
      channel: lastPost.channel || "main",
      title: `全员均处于休眠态且任务未完结（最新 #${lastPost.id}）`,
      recommendation: `建议唤醒 @coordinator 分派下一轮任务，或确认完成后发送 @all SWARM_DONE。`,
    });
  }

  return {
    ...base,
    status: "stalled",
    stalled: true,
    healthy: false,
    issues,
  };
}

export function readSwarmStoreSnapshot(storeDir, doctorOpts = {}) {
  const meta = readSwarmMeta(storeDir);
  const members = listMembers(storeDir);
  const activeMembers = members.filter((m) => m.state !== "killed");
  const posts = listPosts(storeDir, activeMembers);
  const channels = listChannels(storeDir);
  const view = readSwarmView(storeDir);
  const doctor = diagnoseSwarmHealth(storeDir, {
    graceSec: doctorOpts.graceSec ?? meta.doctorGraceSec ?? 60,
  });
  return { meta, members, posts, channels, view, doctor };
}

export function syncTeamworkProgressCsv(metaDir, progress) {
  const headers = [
    "milestone_id",
    "title",
    "status",
    "attempts",
    "orchestrator_session_id",
    "exclusive_files",
    "critic_verdict",
    "challenger_verdict",
    "auditor_verdict",
    "success_auditor_verdict",
    "updated_at",
  ];
  const finalVerdict = progress.successAudit?.verdict || "";
  const ts = new Date(progress.updatedAt || Date.now()).toISOString();
  const rows = (progress.milestones || []).map((ms) => [
    ms.id,
    ms.title,
    ms.status,
    ms.attempts,
    ms.orchestratorSessionId || "",
    (ms.exclusiveFiles || []).join("; "),
    ms.gates?.Critic?.verdict || "",
    ms.gates?.Challenger?.verdict || "",
    ms.gates?.Auditor?.verdict || "",
    finalVerdict,
    ts,
  ]);
  writeCsvWithBomSync(path.join(metaDir, "progress-summary.csv"), headers, rows);
}
