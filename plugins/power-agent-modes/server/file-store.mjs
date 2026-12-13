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

export function extractMentionsFromText(body, memberNames) {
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

export function memberFilePath(storeDir, name) {
  return path.join(storeDir, "members", `${sanitizeFileToken(name)}.json`);
}

export function readMember(storeDir, name) {
  return readJsonFileSync(memberFilePath(storeDir, name), null);
}

export function writeMember(storeDir, memberObj) {
  ensureSwarmDirectories(storeDir);
  const cleanName = String(memberObj.name).toLowerCase();
  const record = {
    name: cleanName,
    role: memberObj.role || "worker",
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

function serializePostMarkdown({ id, sender, mentions, createdAt, body }) {
  return [
    "---",
    `id: ${id}`,
    `sender: ${sender}`,
    `mentions: ${JSON.stringify(mentions)}`,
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
export function parsePostMarkdownFile(filePath, activeMemberNames = []) {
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
          mentions = extractMentionsFromText(body, activeMemberNames);
        }
      } else {
        mentions = extractMentionsFromText(body, activeMemberNames);
      }
      return {
        id: Number(meta.id || fallbackId),
        sender: String(meta.sender || fallbackSender).toLowerCase(),
        mentions,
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
    sender: fallbackSender,
    mentions: extractMentionsFromText(body, activeMemberNames).filter((m) => m !== fallbackSender),
    createdAt: statMtime,
    body,
    markdownFile: `posts/${fileName}`,
  };
}

export function listPosts(storeDir, memberNamesHint = null) {
  const postsDir = path.join(storeDir, "posts");
  if (!fs.existsSync(postsDir)) return [];
  const activeNames =
    memberNamesHint || listMembers(storeDir).filter((m) => m.state !== "killed").map((m) => m.name);

  const posts = [];
  for (const file of fs.readdirSync(postsDir)) {
    if (!file.endsWith(".md") || file.includes(".tmp-")) continue;
    const parsed = parsePostMarkdownFile(path.join(postsDir, file), activeNames);
    if (parsed && parsed.id > 0) posts.push(parsed);
  }
  posts.sort((a, b) => a.id - b.id);
  return posts;
}

export function syncBoardSummaryCsv(storeDir) {
  const members = listMembers(storeDir);
  const memberMap = new Map(members.map((m) => [m.name, m]));
  const posts = listPosts(
    storeDir,
    members.filter((m) => m.state !== "killed").map((m) => m.name)
  );

  const headers = [
    "post_id",
    "created_at",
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

export function appendBoardPost(storeDir, { sender, body, defaultMentionIfNone = null }) {
  ensureSwarmDirectories(storeDir);
  const cleanSender = sanitizeFileToken(sender);
  const activeNames = listMembers(storeDir)
    .filter((m) => m.state !== "killed")
    .map((m) => m.name);

  let mentions = extractMentionsFromText(body, activeNames).filter((m) => m !== cleanSender);
  if (mentions.length === 0 && defaultMentionIfNone && activeNames.includes(defaultMentionIfNone)) {
    mentions = [defaultMentionIfNone];
  }

  const id = claimNextPostId(storeDir, cleanSender);
  const createdAt = Date.now();
  const fileName = `${padId(id)}-${cleanSender}.md`;
  const filePath = path.join(storeDir, "posts", fileName);

  writeFileAtomicSync(
    filePath,
    serializePostMarkdown({
      id,
      sender: cleanSender,
      mentions,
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
    sender: cleanSender,
    body: String(body || "").trim(),
    mentions,
    createdAt,
    markdownFile: `posts/${fileName}`,
  };
}

export function readSwarmStoreSnapshot(storeDir) {
  const meta = readSwarmMeta(storeDir);
  const members = listMembers(storeDir);
  const posts = listPosts(
    storeDir,
    members.filter((m) => m.state !== "killed").map((m) => m.name)
  );
  return { meta, members, posts };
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
