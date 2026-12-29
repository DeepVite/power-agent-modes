import fs from "node:fs";
import path from "node:path";
import {
  readJsonFileSync,
  writeCsvWithBomSync,
  writeFileAtomicSync,
} from "./file-store.mjs";

const CANDIDATE_RULE_FILES = [
  { rel: "AGENTS.md", kind: "agents-rules", scope: "project", priority: 1 },
  { rel: "CLAUDE.md", kind: "claude-rules", scope: "project", priority: 2 },
  { rel: "project-memory/MEMORY.md", kind: "memory-index", scope: "project-memory", priority: 3 },
  { rel: ".github/copilot-instructions.md", kind: "copilot-rules", scope: "project", priority: 4 },
  { rel: ".cursorrules", kind: "cursor-rules", scope: "project", priority: 5 },
  { rel: ".power-agent-modes/lessons.md", kind: "pam-lessons", scope: "plugin-local", priority: 6 },
];

export function sanitizeLessonSlug(input) {
  return (
    String(input || "lesson")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "lesson"
  );
}

export function lessonsRootDir(workspaceDir) {
  return path.join(path.resolve(workspaceDir), ".power-agent-modes", "lessons");
}

function findLocalSkills(workspaceDir) {
  const found = [];
  for (const baseRel of [".agents/skills", ".claude/skills", ".zcode/skills"]) {
    const dir = path.join(workspaceDir, baseRel);
    if (!fs.existsSync(dir)) continue;
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const skillMd = path.join(dir, entry.name, "SKILL.md");
        if (fs.existsSync(skillMd)) {
          found.push({
            rel: path.relative(workspaceDir, skillMd).replace(/\\/g, "/"),
            kind: "local-skill",
            name: entry.name,
          });
        }
      }
    } catch {
      // ignore unreadable dirs
    }
  }
  return found;
}

/**
 * Inspect workspace for existing rule/memory/skill targets so `/learn` routes rules
 * into the repo's real conventions instead of inventing duplicate files.
 */
export function detectLearnTargets(workspaceDir) {
  const root = path.resolve(workspaceDir);
  const existing = [];
  for (const cand of CANDIDATE_RULE_FILES) {
    const abs = path.join(root, cand.rel);
    if (fs.existsSync(abs)) {
      const stat = fs.statSync(abs);
      existing.push({ ...cand, path: abs, bytes: stat.size });
    }
  }
  const localSkills = findLocalSkills(root);
  const recommendedTarget =
    existing.find((e) => e.kind === "agents-rules" || e.kind === "claude-rules")?.rel ||
    existing.find((e) => e.kind !== "memory-index")?.rel ||
    "AGENTS.md";

  return {
    ok: true,
    workspaceDir: root,
    existingTargets: existing,
    localSkills,
    recommendedTarget,
    fallbackIfNone: "AGENTS.md",
  };
}

/**
 * Scan candidate or specified rule files for overlapping keywords / existing pam-learn markers
 * to prevent contradictory or duplicated learned rules.
 */
export function checkLearnConflicts({ workspaceDir, file = null, slug = null, keywords = [] }) {
  const root = path.resolve(workspaceDir);
  const cleanKeywords = (Array.isArray(keywords) ? keywords : String(keywords || "").split(","))
    .map((k) => String(k || "").trim().toLowerCase())
    .filter((k) => k.length >= 2);
  const cleanSlug = slug ? sanitizeLessonSlug(slug) : null;

  const filesToScan = [];
  if (file) {
    const abs = path.resolve(root, file);
    if (fs.existsSync(abs)) {
      filesToScan.push({ rel: path.relative(root, abs).replace(/\\/g, "/"), abs });
    }
  } else {
    const detected = detectLearnTargets(root);
    for (const t of detected.existingTargets) {
      filesToScan.push({ rel: t.rel, abs: t.path });
    }
  }

  const matches = [];
  for (const item of filesToScan) {
    let text = "";
    try {
      text = fs.readFileSync(item.abs, "utf8");
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/);
    const hitLines = [];
    let slugExists = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lower = line.toLowerCase();
      if (cleanSlug && lower.includes(`pam-learn:${cleanSlug}`)) {
        slugExists = true;
      }
      const matchedKw = cleanKeywords.filter((kw) => lower.includes(kw));
      if (matchedKw.length > 0) {
        hitLines.push({
          lineNumber: i + 1,
          keywords: matchedKw,
          text: line.trim().slice(0, 160),
        });
      }
    }

    if (slugExists || hitLines.length > 0) {
      matches.push({
        file: item.rel,
        slugExists,
        matchCount: hitLines.length,
        hits: hitLines.slice(0, 12),
      });
    }
  }

  return {
    ok: true,
    workspaceDir: root,
    keywords: cleanKeywords,
    slug: cleanSlug,
    hasPotentialOverlap: matches.length > 0,
    matches,
  };
}

function renderLessonBlock({ slug, title, trigger, rule, why, updatedAt }) {
  const startMarker = `<!-- pam-learn:${slug}:start -->`;
  const endMarker = `<!-- pam-learn:${slug}:end -->`;
  const lines = [
    startMarker,
    `### ${title}`,
  ];
  if (trigger) lines.push(`- **When**: ${trigger}`);
  const formattedRule = String(rule || "")
    .replace(/\r?\n/g, "\n")
    .split("\n")
    .map((line, idx) => (idx === 0 ? line : `  ${line}`))
    .join("\n");
  lines.push(`- **Rule**: ${formattedRule}`);
  if (why) lines.push(`- **Why**: ${why}`);
  lines.push(`- _Recorded: ${new Date(updatedAt).toISOString().slice(0, 10)}_`);
  lines.push(endMarker);
  return lines.join("\n");
}

function upsertLessonIntoMarkdown(existingText, { slug, block, heading = "## Learned Rules" }) {
  const startMarker = `<!-- pam-learn:${slug}:start -->`;
  const endMarker = `<!-- pam-learn:${slug}:end -->`;
  const normalized = String(existingText || "").replace(/\r\n/g, "\n");

  const startIdx = normalized.indexOf(startMarker);
  const endIdx = normalized.indexOf(endMarker);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const updated =
      normalized.slice(0, startIdx) +
      block +
      normalized.slice(endIdx + endMarker.length);
    return { text: updated.trimEnd() + "\n", action: "updated" };
  }

  if (!normalized.trim()) {
    return {
      text: `${heading}\n\n${block}\n`,
      action: "created",
    };
  }

  const lines = normalized.split("\n");
  const headingTrim = heading.trim();
  const levelMatch = headingTrim.match(/^(#+)\s+/);
  const targetLevel = levelMatch ? levelMatch[1].length : 2;
  const nextHeadingRe = new RegExp(`^#{1,${targetLevel}}\\s+`);
  let inFence = false;
  let sectionLine = -1;
  let insertBeforeLine = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().startsWith("```")) inFence = !inFence;
    if (inFence) continue;
    if (sectionLine === -1) {
      if (lines[i].trim() === headingTrim) sectionLine = i;
    } else if (nextHeadingRe.test(lines[i])) {
      insertBeforeLine = i;
      break;
    }
  }
  if (sectionLine !== -1) {
    const before = lines.slice(0, insertBeforeLine).join("\n").trimEnd();
    const after = lines.slice(insertBeforeLine).join("\n").trimStart();
    const joined = after ? `${before}\n\n${block}\n\n${after}` : `${before}\n\n${block}`;
    return { text: joined.trimEnd() + "\n", action: "appended" };
  }

  return {
    text: `${normalized.trimEnd()}\n\n${heading}\n\n${block}\n`,
    action: "appended_section",
  };
}

function syncLessonsCsv(rootDir, records) {
  const headers = [
    "lesson_id",
    "recorded_at",
    "slug",
    "target_file",
    "title",
    "trigger",
    "rule",
    "why",
    "markdown_file",
  ];
  const rows = records.map((r, idx) => [
    idx + 1,
    new Date(r.updatedAt).toISOString(),
    r.slug,
    r.targetRel,
    r.title,
    r.trigger || "",
    r.rule,
    r.why || "",
    `lessons/${r.slug}.md`,
  ]);
  writeCsvWithBomSync(path.join(rootDir, "lessons-log.csv"), headers, rows);
}

/**
 * Atomically upsert a distilled lesson into the chosen target rule file (e.g. AGENTS.md or CLAUDE.md)
 * and keep an audit copy + Excel UTF-8 BOM CSV under `.power-agent-modes/lessons/`.
 */
export function recordLesson({
  workspaceDir,
  target = "AGENTS.md",
  slug = null,
  title,
  trigger = "",
  rule,
  why = "",
  heading = "## Learned Rules",
  dryRun = false,
}) {
  const root = path.resolve(workspaceDir);
  const cleanTitle = String(title || "").trim();
  const cleanRule = String(rule || "").trim();
  if (!cleanTitle) throw new Error("`--title` is required to record a lesson.");
  if (!cleanRule) throw new Error("`--rule` (or `--rule-file` / `--stdin`) is required to record a lesson.");

  const cleanSlug = sanitizeLessonSlug(slug || cleanTitle);
  const targetAbs = path.resolve(root, target);
  if (!targetAbs.startsWith(root + path.sep) && targetAbs !== root) {
    throw new Error(`Target file '${target}' must reside inside workspace '${root}'.`);
  }
  const targetRel = path.relative(root, targetAbs).replace(/\\/g, "/");
  const updatedAt = Date.now();
  const block = renderLessonBlock({
    slug: cleanSlug,
    title: cleanTitle,
    trigger: String(trigger || "").trim(),
    rule: cleanRule,
    why: String(why || "").trim(),
    updatedAt,
  });

  const existingText = fs.existsSync(targetAbs) ? fs.readFileSync(targetAbs, "utf8") : "";
  const { text: nextText, action } = upsertLessonIntoMarkdown(existingText, {
    slug: cleanSlug,
    block,
    heading,
  });

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      action,
      slug: cleanSlug,
      targetRel,
      targetPath: targetAbs,
      previewBlock: block,
    };
  }

  writeFileAtomicSync(targetAbs, nextText);

  const lDir = lessonsRootDir(root);
  fs.mkdirSync(lDir, { recursive: true });
  const indexPath = path.join(lDir, "index.json");
  const existingList = readJsonFileSync(indexPath, []);
  const records = Array.isArray(existingList) ? [...existingList] : [];
  const entry = {
    slug: cleanSlug,
    title: cleanTitle,
    trigger: String(trigger || "").trim(),
    rule: cleanRule,
    why: String(why || "").trim(),
    targetRel,
    updatedAt,
  };
  const existingIdx = records.findIndex((r) => r.slug === cleanSlug);
  if (existingIdx >= 0) records[existingIdx] = entry;
  else records.push(entry);

  writeFileAtomicSync(indexPath, JSON.stringify(records, null, 2));
  writeFileAtomicSync(
    path.join(lDir, `${cleanSlug}.md`),
    [
      "---",
      `slug: ${cleanSlug}`,
      `target: ${targetRel}`,
      `updated_at: ${new Date(updatedAt).toISOString()}`,
      "---",
      "",
      block,
      "",
    ].join("\n")
  );
  syncLessonsCsv(lDir, records);

  return {
    ok: true,
    action,
    slug: cleanSlug,
    targetRel,
    targetPath: targetAbs,
    lessonPath: path.join(lDir, `${cleanSlug}.md`),
    csvPath: path.join(lDir, "lessons-log.csv"),
    totalLessons: records.length,
  };
}

export function listLessons(workspaceDir) {
  const root = path.resolve(workspaceDir);
  const lDir = lessonsRootDir(root);
  const records = readJsonFileSync(path.join(lDir, "index.json"), []);
  return {
    ok: true,
    workspaceDir: root,
    csvPath: path.join(lDir, "lessons-log.csv"),
    totalLessons: Array.isArray(records) ? records.length : 0,
    lessons: Array.isArray(records) ? records : [],
  };
}
