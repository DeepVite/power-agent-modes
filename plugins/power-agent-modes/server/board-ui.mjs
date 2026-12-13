import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { URL } from "node:url";
import { readSwarmStoreSnapshot, syncBoardSummaryCsv } from "./file-store.mjs";

const REGISTERED_BOARDS = new Map();
let serverInstance = null;
let serverPort = null;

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

function renderHtml(defaultSwarmId) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Power Agent Modes · Live Swarm Board</title>
<style>
  :root {
    --bg: #0b0f19; --panel: #131a2a; --panel-2: #1a2338; --border: #273452;
    --text: #e5ecff; --muted: #8ea0c8; --accent: #6366f1; --green: #10b981;
    --amber: #f59e0b; --red: #ef4444;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif; background: var(--bg); color: var(--text); }
  header { display: flex; align-items: center; justify-content: space-between; padding: 14px 22px; background: var(--panel); border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 10; flex-wrap: wrap; gap: 10px; }
  .title-wrap { display: flex; align-items: center; gap: 12px; }
  .live-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: rgba(16,185,129,.15); color: var(--green); border: 1px solid rgba(16,185,129,.35); }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--green); animation: pulse 1.6s infinite; }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
  .tabs { display: flex; gap: 8px; align-items: center; }
  .tab, .csv-link { background: transparent; color: var(--muted); border: 1px solid var(--border); padding: 6px 14px; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 13px; text-decoration: none; }
  .tab.active { background: var(--accent); color: #fff; border-color: var(--accent); }
  .csv-link:hover { color: var(--text); border-color: var(--accent); }
  main { max-width: 1120px; margin: 18px auto; padding: 0 18px; }
  .toolbar { display: flex; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; align-items: center; }
  input[type="search"] { background: var(--panel); border: 1px solid var(--border); color: var(--text); padding: 7px 12px; border-radius: 8px; min-width: 240px; }
  .post { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 13px 16px; margin-bottom: 10px; }
  .post-head { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); margin-bottom: 8px; }
  .sender { font-weight: 700; color: #a5b4fc; font-size: 13px; }
  .mention { background: rgba(99,102,241,.2); color: #c7d2fe; padding: 1px 6px; border-radius: 5px; font-weight: 600; }
  .post-body { white-space: pre-wrap; line-height: 1.55; font-size: 13.5px; overflow-wrap: anywhere; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 12px; }
  .card { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 14px; }
  .badge { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; }
  .state-working { background: rgba(245,158,11,.18); color: var(--amber); }
  .state-waiting { background: rgba(16,185,129,.16); color: var(--green); }
  .state-killed { background: rgba(239,68,68,.16); color: var(--red); }
  .meta-line { font-size: 12px; color: var(--muted); margin-top: 6px; }
  #graph-box { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 16px; text-align: center; }
  .hidden { display: none; }
</style>
</head>
<body>
<header>
  <div class="title-wrap">
    <span class="live-pill"><span class="dot"></span>LIVE · FILE+CSV</span>
    <strong id="swarm-title">Swarm Board</strong>
    <span id="post-count" style="font-size:12px;color:var(--muted)"></span>
  </div>
  <div class="tabs">
    <button class="tab active" data-tab="board">Board</button>
    <button class="tab" data-tab="members">Members</button>
    <button class="tab" data-tab="graph">Graph</button>
    <a class="csv-link" id="csv-btn" href="#">Export CSV</a>
  </div>
</header>
<main>
  <section id="view-board">
    <div class="toolbar">
      <input type="search" id="filter-q" placeholder="Filter by @member or keyword..." />
      <label style="font-size:12px;color:var(--muted)"><input type="checkbox" id="auto-follow" checked /> Auto-follow</label>
    </div>
    <div id="posts-list"></div>
  </section>
  <section id="view-members" class="hidden">
    <div class="grid" id="members-grid"></div>
  </section>
  <section id="view-graph" class="hidden">
    <div class="toolbar">
      <label style="font-size:13px;color:var(--muted)">Replay timeline: <input type="range" id="replay-slider" min="0" max="0" value="0" style="vertical-align:middle;width:240px" /> <span id="replay-label">Live</span></label>
    </div>
    <div id="graph-box"><svg id="graph-svg" width="760" height="460" viewBox="0 0 760 460"></svg></div>
  </section>
</main>
<script>
  const params = new URLSearchParams(location.search);
  const swarmId = params.get("id") || ${JSON.stringify(defaultSwarmId)};
  document.getElementById("csv-btn").href = "/api/swarm.csv?id=" + encodeURIComponent(swarmId);
  let snapshot = { meta: {}, members: [], posts: [], edges: [] };
  let activeTab = "board";
  let lastCount = 0;

  document.querySelectorAll(".tab").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      activeTab = btn.dataset.tab;
      ["board", "members", "graph"].forEach(t => {
        document.getElementById("view-" + t).classList.toggle("hidden", t !== activeTab);
      });
      render();
    });
  });

  document.getElementById("filter-q").addEventListener("input", render);
  document.getElementById("replay-slider").addEventListener("input", renderGraph);

  function esc(s) {
    return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  }
  function highlightMentions(s) {
    return esc(s).replace(/@([a-z0-9][a-z0-9_-]{0,31})/gi, '<span class="mention">@$1</span>');
  }

  function render() {
    document.getElementById("swarm-title").textContent = snapshot.meta.title || swarmId;
    document.getElementById("post-count").textContent =
      snapshot.posts.length + " posts · " + snapshot.members.length + " members";

    const q = document.getElementById("filter-q").value.trim().toLowerCase();
    const filtered = snapshot.posts.filter(p =>
      !q || p.sender.includes(q) || p.body.toLowerCase().includes(q) || (p.mentions || []).some(m => m.includes(q))
    );
    document.getElementById("posts-list").innerHTML = filtered.map(p => \`
      <article class="post">
        <div class="post-head">
          <span><span class="sender">@\${esc(p.sender)}</span> → \${(p.mentions||[]).map(m=>'<span class="mention">@'+esc(m)+'</span>').join(" ") || "board"}</span>
          <span>#\${p.id} · \${esc(p.markdownFile || "")} · \${new Date(p.createdAt).toLocaleTimeString()}</span>
        </div>
        <div class="post-body">\${highlightMentions(p.body)}</div>
      </article>
    \`).join("");

    document.getElementById("members-grid").innerHTML = snapshot.members.map(m => \`
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>@\${esc(m.name)}</strong>
          <span class="badge state-\${esc(m.state)}">\${esc(m.state === "waiting" ? "waiting (0 tok)" : m.state)}</span>
        </div>
        <div class="meta-line">Role: <b>\${esc(m.role)}</b> · Driver: <b>\${esc(m.driver)}</b> · Model: <b>\${esc(m.model || "default")}</b></div>
        <div class="meta-line">Turns: \${m.turn_count} · Read cursor: #\${m.last_read_post_id} · Workspace: \${esc(m.workspace_mode)}</div>
        \${m.last_error ? '<div class="meta-line" style="color:var(--red)">Error: '+esc(m.last_error)+'</div>' : ''}
      </div>
    \`).join("");

    const slider = document.getElementById("replay-slider");
    const wasAtMax = Number(slider.value) >= Number(slider.max);
    slider.max = String(snapshot.posts.length);
    if (wasAtMax) slider.value = String(snapshot.posts.length);
    if (activeTab === "graph") renderGraph();

    if (snapshot.posts.length > lastCount && document.getElementById("auto-follow").checked && activeTab === "board") {
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    }
    lastCount = snapshot.posts.length;
  }

  function renderGraph() {
    const svg = document.getElementById("graph-svg");
    const slider = document.getElementById("replay-slider");
    const upto = Number(slider.value || snapshot.posts.length);
    document.getElementById("replay-label").textContent =
      upto >= snapshot.posts.length ? "Live (" + upto + ")" : "Post #" + upto + " / " + snapshot.posts.length;

    const nodes = snapshot.members.map(m => m.name);
    if (nodes.length === 0) { svg.innerHTML = ""; return; }
    const cx = 380, cy = 230, r = 165;
    const pos = {};
    nodes.forEach((n, idx) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * idx) / nodes.length;
      pos[n] = { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };
    });

    const edgeCounts = {};
    snapshot.posts.slice(0, upto).forEach(p => {
      (p.mentions || []).forEach(t => {
        if (pos[p.sender] && pos[t]) {
          const k = p.sender + "->" + t;
          edgeCounts[k] = (edgeCounts[k] || 0) + 1;
        }
      });
    });

    let html = '<defs><marker id="arrow" viewBox="0 0 10 10" refX="26" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#818cf8"/></marker></defs>';
    for (const [k, cnt] of Object.entries(edgeCounts)) {
      const [from, to] = k.split("->");
      const p1 = pos[from], p2 = pos[to];
      const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      const w = Math.min(5, 1.4 + cnt * 0.6);
      html += \`<line x1="\${p1.x}" y1="\${p1.y}" x2="\${p2.x}" y2="\${p2.y}" stroke="#6366f1" stroke-opacity="0.75" stroke-width="\${w}" marker-end="url(#arrow)" />\`;
      html += \`<text x="\${mx}" y="\${my - 6}" fill="#c7d2fe" font-size="11" text-anchor="middle">\${cnt}</text>\`;
    }
    snapshot.members.forEach(m => {
      const p = pos[m.name];
      const fill = m.state === "working" ? "#f59e0b" : m.state === "killed" ? "#ef4444" : "#4f46e5";
      html += \`<circle cx="\${p.x}" cy="\${p.y}" r="22" fill="\${fill}" stroke="#e0e7ff" stroke-width="2"/>\`;
      html += \`<text x="\${p.x}" y="\${p.y + 38}" fill="#e5ecff" font-size="12" font-weight="700" text-anchor="middle">@\${esc(m.name)}</text>\`;
    });
    svg.innerHTML = html;
  }

  async function poll() {
    try {
      const res = await fetch("/api/swarm?id=" + encodeURIComponent(swarmId));
      if (res.ok) { snapshot = await res.json(); render(); }
    } catch {}
  }
  poll();
  setInterval(poll, 1500);
</script>
</body>
</html>`;
}

export async function ensureBoardWebServer({ swarmId, storeDir }) {
  REGISTERED_BOARDS.set(swarmId, storeDir);

  if (serverInstance && serverPort) {
    return `http://127.0.0.1:${serverPort}/?id=${encodeURIComponent(swarmId)}`;
  }

  serverInstance = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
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
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify({ ...snap, edges: buildGraphEdges(snap.posts) }));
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
    res.end(renderHtml(id));
  });

  serverInstance.unref();

  await new Promise((resolve, reject) => {
    serverInstance.once("error", reject);
    serverInstance.listen(0, "127.0.0.1", () => {
      serverPort = serverInstance.address().port;
      resolve();
    });
  });

  return `http://127.0.0.1:${serverPort}/?id=${encodeURIComponent(swarmId)}`;
}
