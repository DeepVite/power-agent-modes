import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { URL } from "node:url";
import { renderBoardHtml } from "./board-ui-html.mjs";
import {
  diagnoseSwarmHealth,
  readJsonFileSync,
  readSwarmStoreSnapshot,
  syncBoardSummaryCsv,
  writeSwarmMeta,
  writeSwarmView,
} from "./file-store.mjs";

const REGISTERED_BOARDS = new Map();
let serverInstance = null;
let serverPort = null;
let lastHttpActivityAt = Date.now();

export function getLastBoardHttpActivityAt() {
  return lastHttpActivityAt;
}

export function areAllRegisteredBoardsCompleted() {
  if (REGISTERED_BOARDS.size === 0) return false;
  for (const dir of REGISTERED_BOARDS.values()) {
    const meta = readJsonFileSync(path.join(dir, "meta.json"), null);
    if (!meta || meta.status !== "completed") return false;
  }
  return true;
}

function buildGraphEdges(posts) {
  const counts = new Map();
  for (const p of posts) {
    for (const target of p.mentions || []) {
      const key = `${p.sender}->${target}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  return [...counts.entries()].map(([k, count]) => {
    const [from, to] = k.split("->");
    return { from, to, count };
  });
}

function readRequestBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export async function ensureBoardWebServer({ swarmId, storeDir, port = 0, unref = true }) {
  REGISTERED_BOARDS.set(swarmId, storeDir);

  if (serverInstance && serverPort) {
    return `http://127.0.0.1:${serverPort}/?id=${encodeURIComponent(swarmId)}`;
  }

  serverInstance = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname === "/api/health") {
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify({ ok: true, service: "pam-board", pid: process.pid }));
      return;
    }

    lastHttpActivityAt = Date.now();
    const fallbackId = [...REGISTERED_BOARDS.keys()].pop() || "";
    const id = url.searchParams.get("id") || fallbackId;
    const targetDir = REGISTERED_BOARDS.get(id);

    if (url.pathname === "/api/swarm") {
      if (!targetDir) {
        res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: `Unknown swarm '${id}'` }));
        return;
      }
      const snap = readSwarmStoreSnapshot(targetDir);
      const plan = readJsonFileSync(path.join(targetDir, "plan.json"), null);
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify({ ...snap, edges: buildGraphEdges(snap.posts), plan }));
      return;
    }

    if (url.pathname === "/api/glossary" && req.method === "POST") {
      if (!String(req.headers["content-type"] || "").toLowerCase().includes("application/json")) {
        res.writeHead(415, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Expected Content-Type: application/json" }));
        return;
      }
      if (!targetDir) {
        res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: `Unknown swarm '${id}'` }));
        return;
      }
      try {
        const raw = await readRequestBody(req);
        const parsed = JSON.parse(raw || "{}");
        const cleanGlossary = {};
        if (parsed.glossary && typeof parsed.glossary === "object") {
          for (const [k, v] of Object.entries(parsed.glossary)) {
            const cleanKey = String(k || "").trim().toLowerCase().slice(0, 48);
            const cleanVal = String(v || "").trim().slice(0, 48);
            if (cleanKey && cleanVal) cleanGlossary[cleanKey] = cleanVal;
          }
        }
        const allowedModes = new Set(["both", "zh", "id"]);
        const glossaryDisplayMode = allowedModes.has(parsed.displayMode) ? parsed.displayMode : "both";
        const updatedMeta = writeSwarmMeta(targetDir, {
          glossary: cleanGlossary,
          glossaryDisplayMode,
        });
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, glossary: updatedMeta.glossary, glossaryDisplayMode }));
      } catch (err) {
        res.writeHead(400, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: String(err.message || err) }));
      }
      return;
    }

    if (url.pathname === "/api/doctor") {
      if (!targetDir) {
        res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: `Unknown swarm '${id}'` }));
        return;
      }
      const graceParam = url.searchParams.get("grace");
      const graceSec = graceParam !== null ? Number(graceParam) : 0;
      const report = diagnoseSwarmHealth(targetDir, { graceSec: Number.isFinite(graceSec) ? graceSec : 0 });
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify(report));
      return;
    }

    if (url.pathname === "/api/view" && req.method === "POST") {
      if (!String(req.headers["content-type"] || "").toLowerCase().includes("application/json")) {
        res.writeHead(415, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Expected Content-Type: application/json" }));
        return;
      }
      if (!targetDir) {
        res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: `Unknown swarm '${id}'` }));
        return;
      }
      try {
        const raw = await readRequestBody(req, 128 * 1024);
        const parsed = JSON.parse(raw || "{}");
        const updated = writeSwarmView(targetDir, parsed);
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, view: updated }));
      } catch (err) {
        res.writeHead(400, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: String(err.message || err) }));
      }
      return;
    }

    if (url.pathname === "/api/asset") {
      if (!targetDir) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Unknown swarm");
        return;
      }
      const rel = String(url.searchParams.get("file") || "").replace(/\\/g, "/");
      if (!/^(?:reel|assets)\/[a-z0-9._-]+\.(?:png|jpg|jpeg|webp|svg)$/i.test(rel)) {
        res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
        res.end("Invalid asset file path");
        return;
      }
      const rootAbs = path.resolve(targetDir);
      const fullPath = path.resolve(targetDir, rel);
      if (!fullPath.startsWith(rootAbs + path.sep) || !fs.existsSync(fullPath)) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Asset not found");
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      const mimeMap = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".svg": "image/svg+xml; charset=utf-8",
      };
      const headers = {
        "content-type": mimeMap[ext] || "application/octet-stream",
        "cache-control": "private, max-age=60",
        "x-content-type-options": "nosniff",
      };
      if (ext === ".svg") {
        headers["content-security-policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
      }
      res.writeHead(200, headers);
      res.end(fs.readFileSync(fullPath));
      return;
    }

    if (url.pathname === "/api/post-raw") {
      if (!targetDir) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Unknown swarm");
        return;
      }
      const rel = String(url.searchParams.get("file") || "").replace(/\\/g, "/");
      if (!/^posts\/\d+-[a-z0-9_-]+\.md$/i.test(rel)) {
        res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
        res.end("Invalid post file path");
        return;
      }
      const fullPath = path.join(targetDir, rel);
      if (!fs.existsSync(fullPath)) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Post file not found");
        return;
      }
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(fullPath, "utf8"));
      return;
    }

    if (url.pathname === "/api/swarm.csv") {
      if (!targetDir) {
        res.writeHead(404);
        res.end("Unknown swarm");
        return;
      }
      syncBoardSummaryCsv(targetDir);
      const csvFile = path.join(targetDir, "board-summary.csv");
      res.writeHead(200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${id}-board-summary.csv"`,
      });
      res.end(fs.existsSync(csvFile) ? fs.readFileSync(csvFile) : "");
      return;
    }

    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(renderBoardHtml(id));
  });

  if (unref) serverInstance.unref();

  await new Promise((resolve, reject) => {
    serverInstance.once("error", reject);
    serverInstance.listen(port, "127.0.0.1", () => {
      serverPort = serverInstance.address().port;
      resolve();
    });
  });

  return `http://127.0.0.1:${serverPort}/?id=${encodeURIComponent(swarmId)}`;
}
