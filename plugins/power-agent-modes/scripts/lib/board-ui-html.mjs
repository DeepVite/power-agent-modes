export function renderBoardHtml(defaultSwarmId) {
  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Swarm UI · Power Agent Modes</title>
<style>
  :root, [data-theme="dark"] {
    color-scheme: dark;
    --bg-app: #0a0a0c;
    --bg-topbar: rgba(10, 10, 12, 0.88);
    --bg-surface: #111114;
    --bg-subtle: #18181c;
    --bg-hover: #1f1f24;
    --bg-code: #151519;
    --bg-backdrop: rgba(0, 0, 0, 0.6);
    --border: #232329;
    --border-strong: #32323b;
    --text-1: #ededf0;
    --text-2: #a0a0ab;
    --text-3: #6b6b76;
    --accent: #7c85ff;
    --accent-solid: #5b63d3;
    --accent-subtle: rgba(124, 133, 255, 0.10);
    --green: #22c55e;
    --amber: #f59e0b;
    --red: #ef4444;
    --edge-idle: rgba(160, 160, 171, 0.28);
    --node-fill: #141418;
    --node-top-fill: #191a24;
    --shadow-sm: none;
    --shadow-drawer: -16px 0 40px rgba(0, 0, 0, 0.55);
  }

  [data-theme="light"] {
    color-scheme: light;
    --bg-app: #f7f7f8;
    --bg-topbar: rgba(255, 255, 255, 0.92);
    --bg-surface: #ffffff;
    --bg-subtle: #f2f2f5;
    --bg-hover: #eaecef;
    --bg-code: #f3f4f6;
    --bg-backdrop: rgba(15, 23, 42, 0.28);
    --border: #e5e5ea;
    --border-strong: #cfd0d8;
    --text-1: #16161a;
    --text-2: #55555e;
    --text-3: #8a8a96;
    --accent: #4f46e5;
    --accent-solid: #4f46e5;
    --accent-subtle: rgba(79, 70, 229, 0.07);
    --green: #16a34a;
    --amber: #d97706;
    --red: #dc2626;
    --edge-idle: rgba(100, 105, 120, 0.28);
    --node-fill: #ffffff;
    --node-top-fill: #f5f5ff;
    --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.03);
    --shadow-drawer: -12px 0 32px rgba(15, 23, 42, 0.10);
  }

  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; min-height: 100vh; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    background: var(--bg-app);
    color: var(--text-1);
    font-size: 13.5px;
    line-height: 1.58;
    -webkit-font-smoothing: antialiased;
  }
  code, pre, .mono {
    font-family: "JetBrains Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace;
  }
  button, input { font: inherit; color: inherit; }

  ::-webkit-scrollbar { width: 6px; height: 6px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: 999px; }

  /* ==================== MINIMALIST TOPBAR ==================== */
  .topbar {
    position: sticky; top: 0; z-index: 40;
    height: 48px;
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
    padding: 0 24px;
    background: var(--bg-topbar);
    backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
  }
  .top-left { display: flex; align-items: center; gap: 22px; min-width: 0; height: 100%; }
  .brand { display: flex; align-items: center; gap: 9px; min-width: 0; }
  .live-dot {
    width: 7px; height: 7px; border-radius: 50%; background: var(--green); flex-shrink: 0;
  }
  .swarm-title {
    font-size: 13.5px; font-weight: 600; color: var(--text-1);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 340px;
  }

  /* Clean Underline Tabs (No outer boxes, no clutter icons) */
  .nav-tabs { display: flex; align-items: center; gap: 4px; height: 100%; }
  .nav-tab {
    position: relative; height: 100%;
    display: inline-flex; align-items: center; gap: 6px;
    border: none; background: transparent; color: var(--text-2);
    padding: 0 12px; font-size: 13px; font-weight: 500;
    cursor: pointer; transition: color .14s;
  }
  .nav-tab:hover { color: var(--text-1); }
  .nav-tab.active { color: var(--text-1); font-weight: 600; }
  .nav-tab.active::after {
    content: ""; position: absolute; left: 10px; right: 10px; bottom: -1px;
    height: 2px; background: var(--text-1); border-radius: 2px 2px 0 0;
  }
  .tab-num { font-size: 11.5px; color: var(--text-3); font-weight: 500; }
  .nav-tab.active .tab-num { color: var(--text-2); }

  .top-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
  .action-btn {
    display: inline-flex; align-items: center; gap: 5px;
    background: transparent; color: var(--text-2);
    border: 1px solid transparent; border-radius: 6px;
    padding: 4px 9px; font-size: 12.5px; font-weight: 500;
    cursor: pointer; text-decoration: none; transition: background .12s, color .12s, border-color .12s;
  }
  .action-btn:hover { background: var(--bg-subtle); color: var(--text-1); border-color: var(--border); }
  .btn-solid {
    display: inline-flex; align-items: center; gap: 5px;
    background: var(--text-1); color: var(--bg-surface);
    border: none; border-radius: 6px; padding: 6px 13px;
    font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .btn-solid:hover { opacity: 0.9; }
  .icon-svg { width: 14px; height: 14px; stroke-width: 1.75; flex-shrink: 0; }

  /* ==================== MAIN SHELL ==================== */
  .shell { max-width: 1280px; margin: 0 auto; padding: 20px 24px 56px; }
  .hidden { display: none !important; }

  .surface {
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: var(--shadow-sm);
  }

  /* ==================== CALM TYPOGRAPHIC MENTIONS (@后端(@backend)) ==================== */
  /* Zero rainbow boxes! Clean typographic hierarchy that reads effortlessly */
  .mention-ref {
    display: inline-flex; align-items: baseline; gap: 2px;
    color: var(--text-1); font-weight: 600;
    border-radius: 4px; padding: 0 3px; margin: 0 -1px;
    cursor: pointer; white-space: nowrap;
    transition: background .12s, color .12s;
  }
  .mention-ref:hover { background: var(--bg-hover); color: var(--accent); }
  .mention-ref .m-id {
    font-size: 11.5px; font-weight: 400; color: var(--text-3);
    font-family: "JetBrains Mono", Consolas, monospace;
  }
  /* Inline body mentions get a whisper-quiet neutral tint so they stand out gently from prose */
  .md-body .mention-ref, .md-excerpt .mention-ref {
    background: var(--bg-subtle);
    padding: 0 5px;
    font-weight: 550;
  }
  .md-body .mention-ref:hover, .md-excerpt .mention-ref:hover {
    background: var(--accent-subtle); color: var(--accent);
  }

  /* Quiet Status Indicators (Dot + Text, zero heavy pill backgrounds) */
  .st-inline {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 12px; color: var(--text-2); white-space: nowrap;
  }
  .st-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: var(--text-3); }
  .st-inline.is-working { color: var(--amber); font-weight: 550; }
  .st-inline.is-working .st-dot { background: var(--amber); animation: pulse 1.5s ease-in-out infinite; }
  .st-inline.is-waiting .st-dot { background: var(--green); opacity: 0.75; }
  .st-inline.is-killed { color: var(--red); }
  .st-inline.is-killed .st-dot { background: var(--red); }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }

  .meta-tag {
    font-size: 11.5px; color: var(--text-3);
    font-family: "JetBrains Mono", Consolas, monospace;
    white-space: nowrap;
  }

  /* ==================== SWARM 2.0: SENTINEL, CHANNELS, #SEQ & NARRATOR ==================== */
  .stall-banner {
    margin-bottom: 14px; padding: 11px 16px;
    border-left: 3px solid var(--amber);
    display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap;
  }
  .stall-head {
    display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; color: var(--amber);
    margin-bottom: 4px;
  }
  .stall-list { display: flex; flex-direction: column; gap: 4px; }
  .stall-row {
    font-size: 12.5px; color: var(--text-2); display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap;
  }

  .seq-ref {
    display: inline-flex; align-items: center;
    border: 1px solid var(--border); background: var(--bg-subtle); color: var(--text-2);
    border-radius: 4px; padding: 0 5px; font-size: 11.5px; font-weight: 550; line-height: 1.45;
    cursor: pointer; transition: border-color .12s, color .12s, background .12s;
  }
  .seq-ref:hover { border-color: var(--accent); color: var(--accent); background: var(--accent-subtle); }

  .channel-ref, .channel-tag {
    display: inline-flex; align-items: center;
    color: var(--text-2); background: var(--bg-subtle); border: 1px solid var(--border);
    border-radius: 4px; padding: 0 5px; font-size: 11.5px; font-weight: 500;
    font-family: "JetBrains Mono", Consolas, monospace; cursor: pointer; white-space: nowrap;
    transition: border-color .12s, color .12s;
  }
  .channel-ref:hover, .channel-tag:hover { border-color: var(--border-strong); color: var(--text-1); }

  .channel-bar {
    display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
    padding: 0 0 10px; margin-bottom: 10px; border-bottom: 1px solid var(--border);
  }
  .channel-bar-label { font-size: 11.5px; color: var(--text-3); margin-right: 4px; }

  .feed-item.flash-focus {
    background: var(--accent-subtle);
    transition: background .45s ease-out;
  }

  .ov-block { margin-bottom: 16px; }
  .ov-goal-title { font-size: 14.5px; font-weight: 600; color: var(--text-1); margin: 0 0 3px; }
  .ov-running-note { font-size: 12px; color: var(--text-3); margin-top: 4px; }

  .att-row {
    display: flex; align-items: flex-start; justify-content: space-between; gap: 14px;
    padding: 11px 16px; border-bottom: 1px solid var(--border); flex-wrap: wrap;
  }
  .att-row:last-child { border-bottom: none; }
  .att-main { display: flex; align-items: flex-start; gap: 9px; flex: 1; min-width: 240px; }
  .att-dot { width: 7px; height: 7px; border-radius: 50%; margin-top: 6px; flex-shrink: 0; background: var(--amber); }
  .att-dot.sev-high { background: var(--red); }
  .att-dot.sev-low { background: var(--text-3); }
  .att-title { font-size: 13px; font-weight: 600; color: var(--text-1); }
  .att-line { font-size: 12.5px; color: var(--text-2); margin-top: 2px; }
  .att-right { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

  .prog-wrap { display: inline-flex; align-items: center; gap: 7px; }
  .prog-track {
    width: 64px; height: 5px; border-radius: 999px; background: var(--border-strong); overflow: hidden;
  }
  .prog-fill { height: 100%; background: var(--accent); border-radius: 999px; }
  .prog-fill.is-done { background: var(--green); }

  .reel-shell { padding: 14px 16px; }
  .reel-head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding-bottom: 10px; margin-bottom: 12px; border-bottom: 1px solid var(--border); flex-wrap: wrap;
  }
  .reel-stage {
    display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 16px; align-items: start;
  }
  .reel-viewport {
    background: var(--bg-subtle); border: 1px solid var(--border); border-radius: 8px;
    padding: 10px; display: flex; align-items: center; justify-content: center; min-height: 210px;
    cursor: zoom-in; overflow: hidden;
  }
  .reel-viewport img {
    max-width: 100%; max-height: 310px; object-fit: contain; border-radius: 5px; display: block;
  }
  .reel-thumbs {
    display: flex; flex-direction: column; gap: 6px; max-height: 330px; overflow-y: auto;
  }
  .reel-thumb-item {
    display: flex; align-items: center; gap: 9px; padding: 7px 9px;
    border: 1px solid var(--border); border-radius: 7px; background: var(--bg-surface);
    cursor: pointer; text-align: left; transition: border-color .12s, background .12s;
  }
  .reel-thumb-item:hover { background: var(--bg-subtle); }
  .reel-thumb-item.active { border-color: var(--accent); background: var(--accent-subtle); }
  .reel-thumb-img {
    width: 48px; height: 32px; object-fit: cover; border-radius: 4px; border: 1px solid var(--border); flex-shrink: 0;
  }
  .reel-thumb-cap {
    font-size: 12px; color: var(--text-1); line-height: 1.35;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  @media (max-width: 900px) { .reel-stage { grid-template-columns: 1fr; } }

  /* ==================== TAB 1: OVERVIEW (Flat Table, No KPI Wall) ==================== */
  .ov-summary-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 20px;
    flex-wrap: wrap; padding: 14px 18px; margin-bottom: 16px;
  }
  .ov-goal-text { font-size: 13.5px; color: var(--text-2); margin: 0; flex: 1; min-width: 260px; }
  .ov-stats-inline {
    display: flex; align-items: center; gap: 18px; flex-wrap: wrap;
    font-size: 12.5px; color: var(--text-2);
  }
  .ov-stat-item b { color: var(--text-1); font-weight: 600; margin-right: 3px; }

  .section-label {
    font-size: 12px; font-weight: 600; color: var(--text-3);
    margin: 0 0 8px 2px; display: flex; justify-content: space-between; align-items: center;
  }

  .flat-table { width: 100%; border-collapse: collapse; }
  .flat-table th {
    text-align: left; font-size: 11.5px; font-weight: 500; color: var(--text-3);
    padding: 10px 16px; border-bottom: 1px solid var(--border);
  }
  .flat-table td {
    padding: 12px 16px; border-bottom: 1px solid var(--border); vertical-align: middle;
  }
  .flat-table tr:last-child td { border-bottom: none; }
  .flat-table tbody tr { cursor: pointer; transition: background .12s; }
  .flat-table tbody tr:hover { background: var(--bg-subtle); }

  /* ==================== TAB 2: BOARD (Clean Stream + Quiet Roster) ==================== */
  .board-grid {
    display: grid; grid-template-columns: minmax(0, 1fr) 264px; gap: 22px; align-items: start;
  }
  .board-toolbar {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    flex-wrap: wrap; margin-bottom: 12px;
  }
  .filter-pills { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  .f-pill {
    border: 1px solid transparent; background: transparent; color: var(--text-2);
    padding: 4px 10px; border-radius: 6px; font-size: 12.5px; font-weight: 500;
    cursor: pointer; transition: all .12s;
  }
  .f-pill:hover { color: var(--text-1); background: var(--bg-subtle); }
  .f-pill.active {
    background: var(--bg-surface); color: var(--text-1);
    border-color: var(--border-strong); font-weight: 600;
  }

  .toolbar-right { display: flex; align-items: center; gap: 10px; }
  .slim-search {
    background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-1);
    padding: 4px 10px; border-radius: 6px; width: 196px; font-size: 12.5px; outline: none;
  }
  .slim-search:focus { border-color: var(--border-strong); }

  /* Unified Clean Feed List (1px dividers, zero floating card clutter) */
  .feed-item {
    display: flex; gap: 13px; padding: 16px 18px;
    border-bottom: 1px solid var(--border);
  }
  .feed-item:last-child { border-bottom: none; }
  .avatar {
    width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0;
    background: var(--bg-subtle); border: 1px solid var(--border);
    color: var(--text-2); font-size: 12px; font-weight: 600;
    display: flex; align-items: center; justify-content: center; margin-top: 1px;
  }
  .feed-content { flex: 1; min-width: 0; }
  .feed-head {
    display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
    margin-bottom: 6px; flex-wrap: wrap;
  }
  .feed-route { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; font-size: 13px; }
  .arrow-sep { color: var(--text-3); font-size: 12px; }
  .feed-meta {
    display: flex; align-items: center; gap: 8px;
    font-size: 11.5px; color: var(--text-3); flex-shrink: 0;
  }
  .seq-link {
    cursor: pointer; color: var(--text-3); text-decoration: none;
  }
  .seq-link:hover { color: var(--text-1); text-decoration: underline; }

  /* Neutral Crisp Markdown */
  .md-body { color: var(--text-1); font-size: 13.5px; line-height: 1.65; overflow-wrap: anywhere; }
  .md-body p { margin: 0 0 6px; }
  .md-body p:last-child { margin-bottom: 0; }
  .md-body ul, .md-body ol { margin: 4px 0 8px; padding-left: 1.4em; }
  .md-body li { margin: 2px 0; }
  .md-body code.inline-code, .md-excerpt code.inline-code {
    background: var(--bg-code); border: 1px solid var(--border);
    padding: 1px 5px; border-radius: 4px; font-size: 12px; color: var(--text-1);
  }
  .md-body pre.code-block {
    background: var(--bg-code); border: 1px solid var(--border);
    border-radius: 7px; padding: 10px 12px; margin: 8px 0; overflow-x: auto;
    font-size: 12px; line-height: 1.5; color: var(--text-1);
  }
  .drawer .md-body pre.code-block { white-space: pre-wrap; word-break: break-word; }
  .section-tag {
    font-weight: 600; color: var(--text-1); margin-right: 4px;
  }

  /* Minimalist Right Roster Rail */
  .roster-rail { position: sticky; top: 68px; }
  .rail-box { padding: 12px 14px; }
  .rail-head {
    font-size: 11.5px; font-weight: 600; color: var(--text-3);
    padding-bottom: 8px; margin-bottom: 6px; border-bottom: 1px solid var(--border);
    display: flex; justify-content: space-between;
  }
  .rail-row {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 6px 6px; margin: 0 -6px; border-radius: 6px; cursor: pointer;
    transition: background .12s;
  }
  .rail-row:hover { background: var(--bg-subtle); }
  .rail-left { display: flex; align-items: center; gap: 7px; min-width: 0; }

  /* ==================== TAB 3: MEMBERS ==================== */
  .members-grid {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px;
  }
  .m-card {
    padding: 16px 18px; cursor: pointer; transition: border-color .14s;
    display: flex; flex-direction: column; justify-content: space-between; gap: 12px;
  }
  .m-card:hover { border-color: var(--border-strong); }
  .m-card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .m-brief {
    font-size: 12.5px; color: var(--text-2);
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .m-card-foot {
    display: flex; justify-content: space-between; align-items: center;
    padding-top: 10px; border-top: 1px solid var(--border);
    font-size: 11.5px; color: var(--text-3);
  }

  /* ==================== TAB 4: TOPOLOGY GRAPH ==================== */
  .graph-grid {
    display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 18px; align-items: start;
  }
  .graph-box { padding: 14px 16px; }
  .graph-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    flex-wrap: wrap; padding-bottom: 12px; margin-bottom: 8px; border-bottom: 1px solid var(--border);
  }
  .seg-group {
    display: inline-flex; background: var(--bg-subtle); border: 1px solid var(--border);
    padding: 2px; border-radius: 7px;
  }
  .seg-btn {
    border: none; background: transparent; color: var(--text-2);
    padding: 4px 11px; border-radius: 5px; font-size: 12px; font-weight: 500; cursor: pointer;
  }
  .seg-btn.active {
    background: var(--bg-surface); color: var(--text-1); font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
  .replay-ctrl { display: flex; align-items: center; gap: 7px; flex: 1; max-width: 340px; }
  .mini-btn {
    width: 26px; height: 26px; border-radius: 6px; border: 1px solid var(--border);
    background: var(--bg-surface); color: var(--text-2);
    display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
  }
  .mini-btn:hover { color: var(--text-1); border-color: var(--border-strong); }
  input[type="range"].scrubber { flex: 1; accent-color: var(--text-1); cursor: pointer; }
  .g-node { cursor: pointer; }
  .g-node:hover rect, .g-node:hover polygon { stroke: var(--text-1); }

  /* ==================== FIXED PORTAL DRAWERS ==================== */
  .drawer-backdrop {
    position: fixed; inset: 0; z-index: 90;
    background: var(--bg-backdrop);
    opacity: 0; pointer-events: none; transition: opacity .16s;
  }
  .drawer-backdrop.open { opacity: 1; pointer-events: auto; }
  .drawer {
    position: fixed; top: 0; right: 0; bottom: 0; width: min(440px, 94vw); z-index: 100;
    background: var(--bg-surface); border-left: 1px solid var(--border);
    box-shadow: var(--shadow-drawer); display: flex; flex-direction: column;
    transform: translateX(103%); transition: transform .18s cubic-bezier(.16,1,.3,1);
  }
  .drawer.open { transform: translateX(0); }
  .drawer-head {
    padding: 13px 18px; border-bottom: 1px solid var(--border);
    display: flex; align-items: center; justify-content: space-between;
  }
  .drawer-body { padding: 16px 18px; overflow-y: auto; flex: 1; }
  .drawer-foot {
    padding: 12px 18px; border-top: 1px solid var(--border);
    display: flex; align-items: center; justify-content: space-between;
  }
  .g-row {
    display: grid; grid-template-columns: 120px 1fr auto; gap: 8px; align-items: center;
    margin-bottom: 8px;
  }
  .g-input {
    background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text-1);
    padding: 5px 9px; border-radius: 6px; font-size: 12.5px; width: 100%; outline: none;
  }
  .g-input:focus { border-color: var(--border-strong); background: var(--bg-surface); }

  .toast {
    position: fixed; bottom: 20px; right: 22px; z-index: 130;
    background: var(--text-1); color: var(--bg-surface);
    padding: 7px 14px; border-radius: 7px; font-size: 12.5px; font-weight: 550;
    opacity: 0; transform: translateY(8px); pointer-events: none; transition: all .16s;
  }
  .toast.show { opacity: 1; transform: translateY(0); }

  @media (max-width: 1080px) {
    .board-grid, .graph-grid { grid-template-columns: 1fr; }
    .roster-rail { position: static; }
  }
  @media (max-width: 720px) {
    .topbar { height: auto; padding: 8px 14px; flex-wrap: wrap; }
    .swarm-title { max-width: 200px; }
  }
</style>
</head>
<body>

<header class="topbar">
  <div class="top-left">
    <div class="brand">
      <span class="live-dot" id="live-dot" title="实时同步中 (1.5s)"></span>
      <span class="swarm-title" id="swarm-title">Swarm</span>
    </div>

    <nav class="nav-tabs" aria-label="Swarm Views">
      <button class="nav-tab" data-tab="overview">概览</button>
      <button class="nav-tab active" data-tab="board">看板 <span class="tab-num" id="cnt-posts">0</span></button>
      <button class="nav-tab" data-tab="members">成员 <span class="tab-num" id="cnt-members">0</span></button>
      <button class="nav-tab" data-tab="graph">拓扑</button>
    </nav>
  </div>

  <div class="top-actions">
    <button class="action-btn" id="btn-doctor" title="0 Token 僵局哨兵体检">
      <span class="st-dot" id="doctor-top-dot" style="background:var(--green)"></span>
      <span id="doctor-top-label">哨兵</span>
    </button>
    <button class="action-btn" id="btn-glossary" title="角色中文词表与显示格式">词表</button>
    <a class="action-btn" id="csv-btn" href="#" title="导出 UTF-8 BOM CSV">导出 CSV</a>
    <button class="action-btn" id="btn-theme" title="切换黑夜 / 白天主题">
      <svg class="icon-svg" id="icon-theme" viewBox="0 0 24 24" fill="none" stroke="currentColor"></svg>
      <span id="label-theme">黑夜</span>
    </button>
  </div>
</header>

<main class="shell">
  <!-- ZERO-TOKEN STALL SENTINEL BANNER (Auto-appears only when stalled) -->
  <div id="stall-banner" class="surface stall-banner hidden"></div>

  <!-- 1. OVERVIEW TAB (Narrator View: Goal -> Attention -> Threads -> Reel -> Members) -->
  <section id="view-overview" class="hidden">
    <div class="surface ov-summary-bar">
      <div style="flex:1;min-width:260px">
        <div class="ov-goal-title" id="ov-goal-title">—</div>
        <p class="ov-goal-text" id="ov-line">—</p>
        <div class="ov-running-note hidden" id="ov-running"></div>
      </div>
      <div class="ov-stats-inline" id="ov-stats"></div>
    </div>

    <div id="ov-attention-wrap" class="ov-block hidden">
      <div class="section-label">
        <span>待关注与决策</span>
        <span id="ov-att-sub"></span>
      </div>
      <div class="surface" id="ov-attention-list"></div>
    </div>

    <div id="ov-threads-wrap" class="ov-block hidden">
      <div class="section-label">
        <span>业务主题线</span>
        <span id="ov-threads-sub"></span>
      </div>
      <div class="surface" style="overflow-x:auto">
        <table class="flat-table">
          <thead>
            <tr>
              <th style="width:190px">主题</th>
              <th>当前进展</th>
              <th style="width:150px">负责人</th>
              <th style="width:110px">进度</th>
              <th style="width:110px">引用</th>
            </tr>
          </thead>
          <tbody id="ov-threads-tbody"></tbody>
        </table>
      </div>
    </div>

    <div id="ov-reel-wrap" class="ov-block hidden">
      <div class="section-label">
        <span>UI 变化胶片</span>
        <span id="ov-reel-sub"></span>
      </div>
      <div class="surface reel-shell" id="ov-reel-box"></div>
    </div>

    <div class="section-label">
      <span>分工单元与进度</span>
      <span id="ov-sub"></span>
    </div>
    <div class="surface" style="overflow-x:auto">
      <table class="flat-table">
        <thead>
          <tr>
            <th style="width:200px">成员</th>
            <th>职责范围</th>
            <th style="width:170px">引擎 / 模型</th>
            <th style="width:115px">进度</th>
            <th style="width:110px">状态</th>
          </tr>
        </thead>
        <tbody id="ov-tbody"></tbody>
      </table>
    </div>
  </section>

  <!-- 2. BOARD TAB (Channel bar + Clean unified stream + quiet roster rail) -->
  <section id="view-board">
    <div id="channel-bar" class="channel-bar hidden"></div>
    <div class="board-toolbar">
      <div class="filter-pills" id="member-chips"></div>
      <div class="toolbar-right">
        <input type="search" class="slim-search" id="filter-q" placeholder="搜索内容或成员..." />
        <label style="font-size:12px;color:var(--text-3);display:inline-flex;align-items:center;gap:5px;cursor:pointer">
          <input type="checkbox" id="auto-follow" checked /> 跟随最新
        </label>
      </div>
    </div>

    <div class="board-grid">
      <div class="surface" id="posts-list"></div>

      <aside class="roster-rail">
        <div class="surface rail-box">
          <div class="rail-head">
            <span>在线成员</span>
            <span id="rail-summary"></span>
          </div>
          <div id="rail-members"></div>
        </div>
      </aside>
    </div>
  </section>

  <!-- 3. MEMBERS TAB -->
  <section id="view-members" class="hidden">
    <div class="members-grid" id="members-grid"></div>
  </section>

  <!-- 4. TOPOLOGY GRAPH TAB -->
  <section id="view-graph" class="hidden">
    <div class="graph-grid">
      <div class="surface graph-box">
        <div class="graph-bar">
          <div class="seg-group">
            <button class="seg-btn active" data-glayout="hive">蜂巢视图</button>
            <button class="seg-btn" data-glayout="matrix">矩阵视图</button>
            <button class="seg-btn" data-glayout="orbit">环状视图</button>
          </div>
          <div class="replay-ctrl">
            <button class="mini-btn" id="btn-step-prev" title="上一步">
              <svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <button class="mini-btn" id="btn-replay-play" title="自动回放">
              <svg class="icon-svg" id="icon-play" viewBox="0 0 24 24" fill="none" stroke="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
            </button>
            <button class="mini-btn" id="btn-step-next" title="下一步">
              <svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
            <input type="range" class="scrubber" id="replay-slider" min="0" max="0" value="0" />
            <span class="meta-tag" style="min-width:66px;text-align:right" id="replay-label">7 / 7</span>
          </div>
        </div>
        <div style="text-align:center;overflow-x:auto">
          <svg id="graph-svg" width="820" height="500" viewBox="0 0 820 500" style="max-width:100%;height:auto"></svg>
        </div>
      </div>

      <aside class="surface" style="padding:15px 17px" id="graph-inspector">
        <div class="rail-head" style="margin-bottom:10px">
          <span id="gi-title">当前步消息</span>
          <span class="meta-tag" id="gi-seq"></span>
        </div>
        <div id="gi-body"></div>
      </aside>
    </div>
  </section>
</main>

<!-- DRAWERS -->
<div class="drawer-backdrop" id="drawer-backdrop"></div>

<aside class="drawer" id="glossary-drawer" aria-label="角色词表设置">
  <div class="drawer-head">
    <span style="font-weight:600;font-size:13.5px">词表与显示格式</span>
    <button class="mini-btn" data-close-drawer>
      <svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  </div>
  <div class="drawer-body">
    <div style="margin-bottom:16px">
      <div style="font-size:12px;color:var(--text-3);margin-bottom:7px">名称格式</div>
      <div class="seg-group" id="fmt-mode-chips">
        <button class="seg-btn active" data-fmt="both">@后端(@backend)</button>
        <button class="seg-btn" data-fmt="zh">仅 @后端</button>
        <button class="seg-btn" data-fmt="id">仅 @backend</button>
      </div>
    </div>

    <div style="margin-bottom:16px">
      <div style="font-size:12px;color:var(--text-3);margin-bottom:8px">当前成员译名</div>
      <div id="glossary-active-list"></div>
    </div>

    <div style="padding-top:14px;border-top:1px solid var(--border)">
      <div style="font-size:12px;color:var(--text-3);margin-bottom:8px">新增词条</div>
      <div class="g-row">
        <input class="g-input mono" id="new-g-id" placeholder="ID (如 api)" />
        <input class="g-input" id="new-g-zh" placeholder="译名 (如 接口)" />
        <button class="action-btn" style="border-color:var(--border)" id="btn-add-g">添加</button>
      </div>
      <div id="glossary-custom-list" style="margin-top:8px"></div>
    </div>
  </div>
  <div class="drawer-foot">
    <button class="action-btn" id="btn-reset-g">恢复默认</button>
    <button class="btn-solid" id="btn-save-g">保存配置</button>
  </div>
</aside>

<aside class="drawer" id="detail-drawer" aria-label="详情">
  <div class="drawer-head">
    <span style="font-weight:600;font-size:13.5px" id="dd-title">详情</span>
    <button class="mini-btn" data-close-drawer>
      <svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  </div>
  <div class="drawer-body" id="dd-body"></div>
</aside>

<div class="toast" id="toast"></div>

<script>
  const params = new URLSearchParams(location.search);
  const swarmId = params.get("id") || ${JSON.stringify(defaultSwarmId)};
  document.getElementById("csv-btn").href = "/api/swarm.csv?id=" + encodeURIComponent(swarmId);

  // ==================== 1. THEME (Default Dark + Clean Light) ====================
  const THEME_KEY = "pam-board-theme";
  function getSavedTheme() {
    return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
  }
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
    const icon = document.getElementById("icon-theme");
    const label = document.getElementById("label-theme");
    if (theme === "dark") {
      icon.innerHTML = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
      label.textContent = "黑夜";
    } else {
      icon.innerHTML = '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>';
      label.textContent = "白天";
    }
  }
  applyTheme(getSavedTheme());
  document.getElementById("btn-theme").addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    applyTheme(cur === "dark" ? "light" : "dark");
    renderAll();
  });

  // ==================== 2. GLOSSARY ENGINE (@后端(@backend)) ====================
  const BUILTIN_EXACT = {
    coordinator: "协调员", orchestrator: "总控", leader: "组长", manager: "经理",
    backend: "后端", frontend: "前端", fullstack: "全栈", verifier: "验收员",
    monitor: "巡检员", auditor: "审计员", critic: "评审员", challenger: "挑战者",
    reviewer: "审查员", architect: "架构师", planner: "规划师", researcher: "调研员",
    explorer: "探索员", tester: "测试", qa: "质检", security: "安全", sec: "安全",
    devops: "运维", infra: "基建", db: "数据库", database: "数据库", data: "数据",
    api: "接口", auth: "鉴权", ui: "界面", ux: "交互", web: "网页端", mobile: "移动端",
    docs: "文档", writer: "文档", perf: "性能", fixer: "修复员", debugger: "排障员",
    builder: "构建员", worker: "执行员", helper: "助手", all: "全体"
  };

  const SUBTOKEN_MAP = {
    math: "算法", str: "字符串", string: "字符串", dev: "开发",
    route: "路由", routes: "路由", user: "用户", users: "用户",
    order: "订单", orders: "订单", pay: "支付", auth: "鉴权",
    api: "接口", ui: "界面", web: "网页", db: "数据库",
    core: "核心", cli: "命令行", mcp: "协议", parser: "解析",
    store: "存储", test: "测试", unit: "单测", e2e: "集成",
    lint: "规范", type: "类型", doc: "文档", docs: "文档",
    fix: "修复", fixer: "修复", worker: "执行员", verifier: "验收",
    backend: "后端", frontend: "前端", cache: "缓存", rate: "限流"
  };

  const GLOSSARY_LS_KEY = "pam-glossary-" + swarmId;
  const FMT_LS_KEY = "pam-glossary-fmt";

  let customGlossary = {};
  try { customGlossary = JSON.parse(localStorage.getItem(GLOSSARY_LS_KEY) || "{}") || {}; } catch { customGlossary = {}; }
  let displayMode = localStorage.getItem(FMT_LS_KEY) || "both";
  let serverGlossaryLoaded = false;

  function resolveZhLabel(rawId) {
    const id = String(rawId || "").toLowerCase().trim();
    if (!id) return "";
    if (Object.prototype.hasOwnProperty.call(customGlossary, id) && customGlossary[id]) return customGlossary[id];
    if (BUILTIN_EXACT[id]) return BUILTIN_EXACT[id];
    const parts = id.split(/[-_]+/).filter(Boolean);
    if (parts.length > 1) {
      let hit = false;
      const mapped = parts.map(p => {
        if (SUBTOKEN_MAP[p]) { hit = true; return SUBTOKEN_MAP[p]; }
        if (/^\\d+$/.test(p)) return p;
        return null;
      });
      if (hit && mapped.every(Boolean)) return mapped.join("");
    }
    return "";
  }

  function esc(s) {
    return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function formatMentionText(rawId) {
    const id = String(rawId || "").toLowerCase();
    const zh = resolveZhLabel(id);
    if (displayMode === "id" || !zh || zh.toLowerCase() === id) return "@" + id;
    if (displayMode === "zh") return "@" + zh;
    return "@" + zh + "(@" + id + ")";
  }

  function shortFilterLabel(rawId) {
    const id = String(rawId || "").toLowerCase();
    const zh = resolveZhLabel(id);
    return (displayMode !== "id" && zh) ? ("@" + zh) : ("@" + id);
  }

  function renderMention(rawId) {
    const id = String(rawId || "").toLowerCase();
    const zh = resolveZhLabel(id);
    let inner = "@" + esc(id);
    if (displayMode === "zh" && zh) {
      inner = "@" + esc(zh);
    } else if (displayMode === "both" && zh && zh.toLowerCase() !== id) {
      inner = "@" + esc(zh) + '<span class="m-id">(@' + esc(id) + ")</span>";
    }
    return '<span class="mention-ref" data-agent="' + esc(id) + '">' + inner + "</span>";
  }

  function renderStatus(state, compact = false) {
    if (state === "working") return '<span class="st-inline is-working"><span class="st-dot"></span>运行中</span>';
    if (state === "killed") return '<span class="st-inline is-killed"><span class="st-dot"></span>已停止</span>';
    return '<span class="st-inline is-waiting"><span class="st-dot"></span>' + (compact ? "休眠" : "休眠 · 0 tok") + "</span>";
  }

  function renderAvatar(name) {
    const zh = resolveZhLabel(name);
    const ch = zh ? zh.slice(0, 1) : String(name || "?").slice(0, 1).toUpperCase();
    return '<div class="avatar">' + esc(ch) + "</div>";
  }

  // ==================== 3. MARKDOWN RENDERER ====================
  function renderInlineMd(line) {
    const codeSlots = [];
    let safe = esc(line).replace(/\`([^\`]+)\`/g, (_, c) => {
      const idx = codeSlots.length;
      codeSlots.push('<code class="inline-code">' + c + "</code>");
      return "%%INLCODE_" + idx + "%%";
    });
    safe = safe.replace(/^【([^】]+)】/, '<span class="section-tag">[$1]</span>');
    safe = safe.replace(/\\*\\*([^*]+)\\*\\*/g, "<strong>$1</strong>");
    safe = safe.replace(/(^|[^a-zA-Z0-9._-])@#([a-z0-9][a-z0-9_-]{0,31})/gi, (full, pre, ch) => {
      return pre + '<span class="channel-ref" data-jump-channel="' + esc(ch.toLowerCase()) + '">@#' + esc(ch.toLowerCase()) + "</span>";
    });
    safe = safe.replace(/(^|[^a-zA-Z0-9._-])@([a-z0-9][a-z0-9_-]{0,31})/gi, (full, pre, tag) => {
      return pre + renderMention(tag);
    });
    safe = safe.replace(/(^|[^a-zA-Z0-9_/#&;])#(\\d{1,4})\\b/g, (full, pre, num) => {
      return pre + '<button type="button" class="seq-ref mono" data-jump-seq="' + Number(num) + '" title="定位到 #' + Number(num) + '">#' + Number(num) + "</button>";
    });
    safe = safe.replace(/%%INLCODE_(\\d+)%%/g, (_, idx) => codeSlots[Number(idx)] || "");
    return safe;
  }

  function renderExcerptHtml(raw, maxLen = 130) {
    const collapsed = String(raw || "")
      .replace(/\`\`\`[\\s\\S]*?\`\`\`/g, " ")
      .replace(/\\s+/g, " ")
      .trim();
    const clipped = collapsed.length > maxLen ? collapsed.slice(0, maxLen) + "…" : collapsed;
    return '<span class="md-excerpt">' + renderInlineMd(clipped) + "</span>";
  }

  function renderMarkdownBody(raw) {
    const text = String(raw || "").replace(/\\r\\n/g, "\\n");
    const fences = [];
    const withPlaceholders = text.replace(/\`\`\`([^\\r\\n]*)\\n([\\s\\S]*?)\`\`\`/g, (_, lang, code) => {
      const idx = fences.length;
      fences.push('<pre class="code-block"><code>' + esc(code.replace(/\\n$/, "")) + "</code></pre>");
      return "\\n%%FENCE_" + idx + "%%\\n";
    });

    const lines = withPlaceholders.split("\\n");
    let html = "";
    let listType = null;
    const closeList = () => { if (listType) { html += "</" + listType + ">"; listType = null; } };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) { closeList(); continue; }
      const fenceMatch = trimmed.match(/^%%FENCE_(\\d+)%%$/);
      if (fenceMatch) { closeList(); html += fences[Number(fenceMatch[1])] || ""; continue; }
      const ulMatch = rawLine.match(/^\\s*[-*]\\s+(.+)$/);
      if (ulMatch) {
        if (listType !== "ul") { closeList(); html += "<ul>"; listType = "ul"; }
        html += "<li>" + renderInlineMd(ulMatch[1]) + "</li>";
        continue;
      }
      const olMatch = rawLine.match(/^\\s*\\d+\\.\\s+(.+)$/);
      if (olMatch) {
        if (listType !== "ol") { closeList(); html += "<ol>"; listType = "ol"; }
        html += "<li>" + renderInlineMd(olMatch[1]) + "</li>";
        continue;
      }
      closeList();
      html += "<p>" + renderInlineMd(rawLine) + "</p>";
    }
    closeList();
    return '<div class="md-body">' + html + "</div>";
  }

  // ==================== 4. STATE & TABS ====================
  let snapshot = { meta: {}, members: [], posts: [], edges: [], channels: [], view: null, doctor: null, plan: null };
  let activeTab = params.get("tab") || "board";
  let selectedMemberFilter = "all";
  let selectedChannelFilter = params.get("channel") || "all";
  let selectedReelIdx = -1;
  let stallBannerDismissedKey = "";
  const GLAYOUT_LS_KEY = "pam-graph-layout";
  let graphLayout = params.get("layout") || localStorage.getItem(GLAYOUT_LS_KEY) || "hive";
  if (!["hive", "matrix", "orbit"].includes(graphLayout)) graphLayout = "hive";
  let selectedGraphNode = null;
  let replayTimer = null;
  let lastCount = 0;
  let lastSnapshotSig = "";

  function computeSnapshotSig(d) {
    if (!d) return "";
    const lastP = d.posts && d.posts.length ? d.posts[d.posts.length - 1].id : 0;
    const mSig = (d.members || []).map(m => m.name + ":" + m.state + ":" + (m.updated_at || 0) + ":" + (m.last_read_post_id || 0)).join("|");
    const chSig = (d.channels || []).map(c => c.name + ":" + (c.archived ? 1 : 0)).join("|");
    const vSig = d.view ? (d.view.updated_at || "") + ":" + ((d.view.reel && d.view.reel.frames && d.view.reel.frames.length) || 0) : "";
    const docSig = d.doctor ? (d.doctor.status + ":" + (d.doctor.issues || []).map(i => i.kind + (i.seqs || []).join(",")).join(";")) : "";
    const gSig = d.meta ? JSON.stringify(d.meta.glossary || {}) + ":" + (d.meta.glossaryDisplayMode || "") + ":" + (d.meta.status || "") : "";
    return [d.posts ? d.posts.length : 0, lastP, mSig, chSig, vSig, docSig, gSig].join("##");
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll(".nav-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    ["overview", "board", "members", "graph"].forEach(t => {
      document.getElementById("view-" + t).classList.toggle("hidden", t !== tab);
    });
    renderAll();
  }
  document.querySelectorAll(".nav-tab").forEach(btn => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));
  document.getElementById("filter-q").addEventListener("input", renderBoard);

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2000);
  }

  // ==================== 5. STALL SENTINEL & NARRATOR OVERVIEW ====================
  function renderStallSentinel() {
    const doc = snapshot.doctor || null;
    const dot = document.getElementById("doctor-top-dot");
    const lbl = document.getElementById("doctor-top-label");
    const banner = document.getElementById("stall-banner");

    if (!doc || doc.status === "completed") {
      dot.style.background = "var(--text-3)";
      lbl.textContent = doc?.status === "completed" ? "已完结" : "哨兵";
      banner.classList.add("hidden");
      return;
    }

    if (doc.stalled && doc.issues && doc.issues.length > 0) {
      dot.style.background = "var(--amber)";
      lbl.textContent = "停滞 " + doc.issues.length;
      const issueKey = doc.issues.map(i => i.kind + ":" + (i.seqs || []).join(",")).join("|");
      if (stallBannerDismissedKey === issueKey) {
        banner.classList.add("hidden");
        return;
      }
      banner.innerHTML = \`
        <div style="flex:1;min-width:260px">
          <div class="stall-head">
            <span class="st-dot" style="background:var(--amber)"></span>
            <span>0 Token 僵局哨兵 · 检测到 \${doc.issues.length} 项协作停滞</span>
          </div>
          <div class="stall-list">
            \${doc.issues.map(iss => \`
              <div class="stall-row">
                <strong style="color:var(--text-1)">\${esc(iss.title)}</strong>
                <span>\${esc(iss.recommendation)}</span>
                \${(iss.seqs || []).map(s => \`<button type="button" class="seq-ref mono" data-jump-seq="\${s}">#\${s}</button>\`).join("")}
                \${iss.target ? renderMention(iss.target) : ""}
              </div>
            \`).join("")}
          </div>
        </div>
        <button class="action-btn" id="btn-dismiss-stall" style="font-size:12px">稍后提醒</button>
      \`;
      banner.classList.remove("hidden");
      const dis = document.getElementById("btn-dismiss-stall");
      if (dis) dis.onclick = () => { stallBannerDismissedKey = issueKey; banner.classList.add("hidden"); };
    } else {
      dot.style.background = doc.status === "working" ? "var(--amber)" : "var(--green)";
      lbl.textContent = doc.status === "working" ? "哨兵 · 运行中" : "哨兵 · 正常";
      banner.classList.add("hidden");
    }
  }

  function renderThreadState(st) {
    if (st === "done") return '<span class="st-inline is-waiting"><span class="st-dot"></span>已完成</span>';
    if (st === "active") return '<span class="st-inline is-working"><span class="st-dot"></span>推进中</span>';
    if (st === "review") return '<span class="st-inline is-working"><span class="st-dot"></span>评审中</span>';
    if (st === "blocked" || st === "failed") return '<span class="st-inline is-killed"><span class="st-dot"></span>阻塞</span>';
    return '<span class="st-inline"><span class="st-dot"></span>排队</span>';
  }

  function renderOverview() {
    const totalPosts = snapshot.posts.length;
    const members = snapshot.members || [];
    const channels = snapshot.channels || [];
    const view = snapshot.view || null;
    const doc = snapshot.doctor || null;
    const workingCnt = members.filter(m => m.state === "working").length;
    const drivers = [...new Set(members.map(m => m.driver).filter(d => d && d !== "system" && d !== "default"))];
    const firstCoordPost = snapshot.posts.find(p => p.sender === "coordinator");
    const planGoal = (view && view.goal) || (snapshot.plan && snapshot.plan.goal);

    document.getElementById("ov-goal-title").textContent =
      (planGoal && planGoal.title) || snapshot.meta.title || swarmId;
    document.getElementById("ov-line").innerHTML = renderExcerptHtml(
      (planGoal && planGoal.line) ||
      (view && view.headline) ||
      (firstCoordPost ? firstCoordPost.body.split("\\n")[0] : "基于纯文件看板与 @mention 唤醒协同推进任务。"),
      200
    );

    const runEl = document.getElementById("ov-running");
    if (view && view.running_summary) {
      runEl.textContent = view.running_summary;
      runEl.classList.remove("hidden");
    } else {
      runEl.classList.add("hidden");
    }

    const healthText = doc?.stalled ? ("停滞 " + (doc.issues?.length || 1)) : doc?.status === "completed" ? "已完结" : doc?.status === "working" ? "运行中" : "健康";
    document.getElementById("ov-stats").innerHTML = [
      \`<span class="ov-stat-item"><b>\${members.length}</b>成员 (\${workingCnt} 运行中)</span>\`,
      \`<span class="ov-stat-item"><b>\${totalPosts}</b>协作帖</span>\`,
      channels.length > 1 ? \`<span class="ov-stat-item"><b>\${channels.length}</b>频道</span>\` : "",
      \`<span class="ov-stat-item"><b>\${esc(drivers.length ? drivers.join(" × ") : "native")}</b>引擎</span>\`,
      \`<span class="ov-stat-item"><b>\${esc(healthText)}</b>哨兵</span>\`
    ].filter(Boolean).join("");

    // Attention Block (view.attention)
    const attWrap = document.getElementById("ov-attention-wrap");
    const attItems = Array.isArray(view?.attention) ? view.attention : [];
    if (attItems.length > 0) {
      attWrap.classList.remove("hidden");
      document.getElementById("ov-att-sub").textContent = attItems.length + " 项需关注";
      document.getElementById("ov-attention-list").innerHTML = attItems.map(a => {
        const title = (a.short && a.short.title) || a.title || "待关注事项";
        const line = (a.short && a.short.line) || a.line || a.why || "";
        const refs = (a.refs || []).map(r => (typeof r === "number" ? r : r && r.seq)).filter(Boolean);
        const sev = a.severity === "high" ? "sev-high" : a.severity === "low" ? "sev-low" : "";
        return \`
          <div class="att-row">
            <div class="att-main">
              <span class="att-dot \${sev}"></span>
              <div>
                <div class="att-title">\${esc(title)}</div>
                \${line ? \`<div class="att-line">\${renderInlineMd(line)}</div>\` : ""}
              </div>
            </div>
            <div class="att-right">
              \${a.target ? renderMention(a.target) : ""}
              \${refs.map(s => \`<button type="button" class="seq-ref mono" data-jump-seq="\${s}">#\${s}</button>\`).join("")}
            </div>
          </div>
        \`;
      }).join("");
    } else {
      attWrap.classList.add("hidden");
    }

    // Threads Block (view.threads)
    const thWrap = document.getElementById("ov-threads-wrap");
    const threads = Array.isArray(view?.threads) ? view.threads : [];
    if (threads.length > 0) {
      thWrap.classList.remove("hidden");
      document.getElementById("ov-threads-sub").textContent = threads.length + " 条业务线";
      document.getElementById("ov-threads-tbody").innerHTML = threads.map(t => {
        const owners = (t.owners || []).map(o => renderMention(o)).join(" ");
        const refs = (t.refs || []).map(r => (typeof r === "number" ? r : r && r.seq)).filter(Boolean);
        const pct = t.progress && t.progress.total > 0 ? Math.min(100, Math.round((t.progress.done / t.progress.total) * 100)) : 0;
        const prog = t.progress && t.progress.total > 0
          ? \`<span class="prog-wrap"><span class="prog-track"><span class="prog-fill \${pct >= 100 ? "is-done" : ""}" style="width:\${pct}%"></span></span><span class="meta-tag">\${t.progress.done}/\${t.progress.total}</span></span>\`
          : renderThreadState(t.state || "active");
        return \`
          <tr>
            <td>
              <div style="font-weight:600;color:var(--text-1)">\${esc(t.title || t.id)}</div>
              <div style="margin-top:3px;display:flex;align-items:center;gap:6px">
                \${renderThreadState(t.state || "active")}
                \${t.channel && t.channel !== "main" ? \`<span class="channel-tag" data-jump-channel="\${esc(t.channel)}">#\${esc(t.channel)}</span>\` : ""}
              </div>
            </td>
            <td>
              <div style="color:var(--text-1);font-size:13px">\${renderInlineMd(t.now || t.goal || "—")}</div>
              \${t.goal && t.now ? \`<div style="color:var(--text-3);font-size:12px;margin-top:2px">\${esc(t.goal)}</div>\` : ""}
            </td>
            <td>\${owners || '<span class="meta-tag">—</span>'}</td>
            <td>\${prog}</td>
            <td>\${refs.map(s => \`<button type="button" class="seq-ref mono" data-jump-seq="\${s}">#\${s}</button>\`).join(" ") || '<span class="meta-tag">—</span>'}</td>
          </tr>
        \`;
      }).join("");
    } else {
      thWrap.classList.add("hidden");
    }

    // UI Progress Reel (view.reel.frames)
    const reelWrap = document.getElementById("ov-reel-wrap");
    const frames = Array.isArray(view?.reel?.frames) ? view.reel.frames : [];
    if (frames.length > 0) {
      reelWrap.classList.remove("hidden");
      if (selectedReelIdx < 0 || selectedReelIdx >= frames.length) selectedReelIdx = frames.length - 1;
      const cur = frames[selectedReelIdx];
      const imgUrl = "/api/asset?id=" + encodeURIComponent(swarmId) + "&file=" + encodeURIComponent(cur.path);
      document.getElementById("ov-reel-sub").textContent = (selectedReelIdx + 1) + " / " + frames.length + " 帧";
      document.getElementById("ov-reel-box").innerHTML = \`
        <div class="reel-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            \${cur.seq ? \`<button type="button" class="seq-ref mono" data-jump-seq="\${cur.seq}">#\${cur.seq}</button>\` : ""}
            <span style="font-size:13px;font-weight:550;color:var(--text-1)">\${esc(cur.caption || cur.path)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <button class="mini-btn" id="btn-reel-prev" title="上一帧">
              <svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <span class="meta-tag">\${selectedReelIdx + 1} / \${frames.length}</span>
            <button class="mini-btn" id="btn-reel-next" title="下一帧">
              <svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
        </div>
        <div class="reel-stage">
          <div class="reel-viewport" id="reel-zoom-btn" title="点击放大查看">
            <img src="\${imgUrl}" alt="\${esc(cur.caption || "UI frame")}" />
          </div>
          <div class="reel-thumbs">
            \${frames.map((f, idx) => {
              const tUrl = "/api/asset?id=" + encodeURIComponent(swarmId) + "&file=" + encodeURIComponent(f.path);
              return \`
                <button type="button" class="reel-thumb-item \${idx === selectedReelIdx ? "active" : ""}" data-reel-idx="\${idx}">
                  <img class="reel-thumb-img" src="\${tUrl}" alt="" />
                  <div style="min-width:0;flex:1">
                    <div class="meta-tag">\${f.seq ? ("#" + f.seq + " · ") : ""}帧 \${idx + 1}</div>
                    <div class="reel-thumb-cap">\${esc(f.caption || f.path)}</div>
                  </div>
                </button>
              \`;
            }).join("")}
          </div>
        </div>
      \`;
      document.getElementById("btn-reel-prev").onclick = () => {
        selectedReelIdx = Math.max(0, selectedReelIdx - 1);
        renderOverview();
      };
      document.getElementById("btn-reel-next").onclick = () => {
        selectedReelIdx = Math.min(frames.length - 1, selectedReelIdx + 1);
        renderOverview();
      };
      document.getElementById("reel-zoom-btn").onclick = () => {
        closeDrawers();
        document.getElementById("dd-title").textContent = (cur.seq ? ("#" + cur.seq + " · ") : "") + (cur.caption || "UI 帧详情");
        document.getElementById("dd-body").innerHTML = \`
          <img src="\${imgUrl}" style="width:100%;border-radius:8px;border:1px solid var(--border);display:block;margin-bottom:12px" />
          <div style="font-size:13px;color:var(--text-1)">\${esc(cur.caption || "")}</div>
          <div class="meta-tag" style="margin-top:6px">\${esc(cur.path)}</div>
        \`;
        backdrop.classList.add("open");
        detailDrawer.classList.add("open");
      };
      document.querySelectorAll("[data-reel-idx]").forEach(btn => {
        btn.onclick = () => { selectedReelIdx = Number(btn.dataset.reelIdx); renderOverview(); };
      });
    } else {
      reelWrap.classList.add("hidden");
    }

    const rows = members.filter(m => m.name !== "monitor");
    document.getElementById("ov-sub").textContent = rows.length + " 个单元";
    document.getElementById("ov-tbody").innerHTML = rows.map(m => {
      const latestPost = [...snapshot.posts].reverse().find(p => p.sender === m.name);
      const taskHint = (snapshot.plan && snapshot.plan.tasks && snapshot.plan.tasks[m.name]) || m.brief || (latestPost ? latestPost.body : "—");
      const subChs = (m.channels || []).filter(c => c !== "main");
      return \`
        <tr data-inspect-member="\${esc(m.name)}">
          <td>
            <div>\${renderMention(m.name)}</div>
            \${subChs.length ? \`<div style="margin-top:3px;display:flex;gap:4px;flex-wrap:wrap">\${subChs.map(c => \`<span class="channel-tag" data-jump-channel="\${esc(c)}">#\${esc(c)}</span>\`).join("")}</div>\` : ""}
          </td>
          <td style="color:var(--text-2);font-size:13px">\${renderExcerptHtml(taskHint, 95)}</td>
          <td><span class="meta-tag">\${esc(m.driver || "default")} · \${esc(m.model || "default")}</span></td>
          <td><span class="meta-tag">\${m.turn_count} 轮 · #\${m.last_read_post_id || 0}/\${totalPosts}</span></td>
          <td>\${renderStatus(m.state, true)}</td>
        </tr>
      \`;
    }).join("");
  }

  // ==================== 6. BOARD (Channels + Clean Stream + Quiet Roster) ====================
  function renderBoard() {
    const members = snapshot.members || [];
    const channels = snapshot.channels || [];
    const chBar = document.getElementById("channel-bar");
    if (channels.length > 1) {
      chBar.classList.remove("hidden");
      chBar.innerHTML = [
        '<span class="channel-bar-label">频道</span>',
        \`<button class="f-pill \${selectedChannelFilter === "all" ? "active" : ""}" data-chfilter="all">全部 (\${snapshot.posts.length})</button>\`,
        ...channels.map(c => {
          const cnt = snapshot.posts.filter(p => (p.channel || "main") === c.name).length;
          return \`<button class="f-pill \${selectedChannelFilter === c.name ? "active" : ""}" data-chfilter="\${esc(c.name)}" title="\${esc(c.topic || "")}">#\${esc(c.name)} \${cnt}\${c.archived ? " (归档)" : ""}</button>\`;
        })
      ].join("");
      document.querySelectorAll("[data-chfilter]").forEach(btn => {
        btn.addEventListener("click", () => {
          selectedChannelFilter = btn.dataset.chfilter;
          renderBoard();
        });
      });
    } else {
      chBar.classList.add("hidden");
    }

    const chipHtml = [
      \`<button class="f-pill \${selectedMemberFilter === "all" ? "active" : ""}" data-mfilter="all">全部 \${snapshot.posts.length}</button>\`,
      ...members.filter(m => m.name !== "monitor").map(m =>
        \`<button class="f-pill \${selectedMemberFilter === m.name ? "active" : ""}" data-mfilter="\${esc(m.name)}" title="\${esc(formatMentionText(m.name))}">\${esc(shortFilterLabel(m.name))}</button>\`
      )
    ].join("");
    document.getElementById("member-chips").innerHTML = chipHtml;
    document.querySelectorAll("[data-mfilter]").forEach(btn => {
      btn.addEventListener("click", () => {
        selectedMemberFilter = btn.dataset.mfilter;
        renderBoard();
      });
    });

    const q = document.getElementById("filter-q").value.trim().toLowerCase();
    const filtered = snapshot.posts.filter(p => {
      if (selectedChannelFilter !== "all" && (p.channel || "main") !== selectedChannelFilter) {
        return false;
      }
      if (selectedMemberFilter !== "all") {
        if (p.sender !== selectedMemberFilter && !(p.mentions || []).includes(selectedMemberFilter)) return false;
      }
      if (!q) return true;
      const senderZh = resolveZhLabel(p.sender).toLowerCase();
      const mentionHit = (p.mentions || []).some(m => m.includes(q) || resolveZhLabel(m).toLowerCase().includes(q));
      return p.sender.includes(q) || senderZh.includes(q) || (p.channel || "").includes(q) || p.body.toLowerCase().includes(q) || mentionHit;
    });

    document.getElementById("posts-list").innerHTML = filtered.map(p => {
      const targets = (p.mentions && p.mentions.length)
        ? p.mentions.map(m => renderMention(m)).join('<span style="color:var(--text-3)">, </span>')
        : '<span style="color:var(--text-3);font-size:12.5px">无 @ 唤醒</span>';
      const timeStr = new Date(p.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
      const seqAttr = p.markdownFile ? \`data-rawfile="\${esc(p.markdownFile)}" title="点击查看原始文件 \${esc(p.markdownFile)}"\` : "";
      const chBadge = p.channel && p.channel !== "main"
        ? \`<span class="channel-tag" data-jump-channel="\${esc(p.channel)}">#\${esc(p.channel)}</span>\`
        : "";
      return \`
        <article class="feed-item" id="post-\${p.id}">
          \${renderAvatar(p.sender)}
          <div class="feed-content">
            <div class="feed-head">
              <div class="feed-route">
                \${renderMention(p.sender)}
                <span class="arrow-sep">→</span>
                \${targets}
              </div>
              <div class="feed-meta">
                \${chBadge}
                <span class="seq-link mono" \${seqAttr}>#\${String(p.id).padStart(2, "0")}</span>
                <span class="mono">\${esc(timeStr)}</span>
              </div>
            </div>
            \${renderMarkdownBody(p.body)}
          </div>
        </article>
      \`;
    }).join("") || '<div style="color:var(--text-3);text-align:center;padding:36px">无匹配消息</div>';

    const workingCnt = members.filter(m => m.state === "working").length;
    document.getElementById("rail-summary").textContent = workingCnt ? (workingCnt + " 运行中") : (members.length + " 待命");
    document.getElementById("rail-members").innerHTML = members.map(m => \`
      <div class="rail-row" data-inspect-member="\${esc(m.name)}">
        <div class="rail-left">
          \${renderStatus(m.state, true).replace(/<span class="st-inline([^"]*)"><span class="st-dot"><\\/span>.*?<\\/span>/, '<span class="st-inline$1"><span class="st-dot"></span></span>')}
          <span style="font-size:12.5px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">\${esc(formatMentionText(m.name))}</span>
        </div>
        <span class="meta-tag">\${esc(m.state === "working" ? "运行中" : (m.driver || m.role))}</span>
      </div>
    \`).join("");
  }

  // ==================== 7. MEMBERS ====================
  function renderMembers() {
    const totalPosts = snapshot.posts.length;
    document.getElementById("members-grid").innerHTML = (snapshot.members || []).map(m => {
      const sentCnt = snapshot.posts.filter(p => p.sender === m.name).length;
      const subChs = (m.channels || []).filter(c => c !== "main");
      return \`
        <div class="surface m-card" data-inspect-member="\${esc(m.name)}">
          <div>
            <div class="m-card-head">
              <div style="display:flex;align-items:center;gap:9px">
                \${renderAvatar(m.name)}
                \${renderMention(m.name)}
              </div>
              \${renderStatus(m.state)}
            </div>
            <div style="margin-top:10px;font-size:12px;color:var(--text-3)" class="mono">
              \${esc(m.driver || "default")} · \${esc(m.model || "default")} · \${esc(m.workspace_mode || "inherit")}\${m.group ? (" · group:@" + esc(m.group)) : ""}
            </div>
            \${subChs.length ? \`<div style="margin-top:7px;display:flex;gap:5px;flex-wrap:wrap">\${subChs.map(c => \`<span class="channel-tag" data-jump-channel="\${esc(c)}">#\${esc(c)}</span>\`).join("")}</div>\` : ""}
            \${m.brief ? \`<div class="m-brief" style="margin-top:8px">\${renderExcerptHtml(m.brief, 120)}</div>\` : ""}
          </div>
          <div class="m-card-foot">
            <span>\${m.turn_count} 轮 · 发帖 \${sentCnt} · 游标 #\${m.last_read_post_id || 0}/\${totalPosts}</span>
            <span style="color:var(--text-2)">轨迹 ›</span>
          </div>
        </div>
      \`;
    }).join("");
  }

  // ==================== 8. TOPOLOGY GRAPH (HIVE / MATRIX / ORBIT) ====================
  function hexPoints(cx, cy, r) {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 180) * (60 * i);
      pts.push((cx + r * Math.cos(ang)).toFixed(1) + "," + (cy + r * Math.sin(ang)).toFixed(1));
    }
    return pts.join(" ");
  }

  function computeNodePositions(members, width, height, mode) {
    const cx = width / 2, cy = height / 2;
    const pos = {};
    if (!members.length) return { pos, svgHeight: height, matrixZone: null };

    if (mode === "matrix") {
      const topMember = members.find(m => m.name === "coordinator") || members[0];
      const others = members.filter(m => m.name !== topMember.name);
      const n = others.length;
      const cols = n <= 1 ? 1 : n === 2 ? 2 : n === 3 ? 3 : n === 4 ? 2 : n <= 9 ? 3 : 4;
      const rows = Math.max(1, Math.ceil(n / cols));
      const topW = 166, topH = 56;
      const cardW = 154, cardH = 56;
      const topY = 64;
      const rowStartY = 232;
      const rowGap = 152;
      const colGap = cols === 1 ? 0 : cols === 2 ? 336 : cols === 3 ? 244 : 192;
      const svgHeight = Math.max(height, n > 0 ? (rowStartY + (rows - 1) * rowGap + 92) : 220);

      pos[topMember.name] = { x: cx, y: topY, isCenter: true, shape: "rect", w: topW, h: topH };

      others.forEach((m, idx) => {
        const rIdx = Math.floor(idx / cols);
        const cIdx = idx % cols;
        const itemsInRow = Math.min(cols, n - rIdx * cols);
        const rowLeftX = cx - ((itemsInRow - 1) * colGap) / 2;
        pos[m.name] = {
          x: rowLeftX + cIdx * colGap,
          y: rowStartY + rIdx * rowGap,
          isCenter: false,
          shape: "rect",
          w: cardW,
          h: cardH
        };
      });

      let matrixZone = null;
      if (n > 0) {
        const halfSpanX = ((cols - 1) * colGap) / 2 + cardW / 2 + 36;
        const zx = Math.max(24, cx - halfSpanX);
        const zw = Math.min(width - 48, halfSpanX * 2);
        const zy = rowStartY - cardH / 2 - 30;
        const zh = (rows - 1) * rowGap + cardH + 56;
        matrixZone = { x: zx, y: zy, w: zw, h: zh, count: n };
      }
      return { pos, svgHeight, matrixZone };
    }

    if (mode === "hive") {
      const centerMember = members.find(m => m.name === "coordinator") || members[0];
      pos[centerMember.name] = { x: cx, y: cy, isCenter: true, shape: "hex" };
      const others = members.filter(m => m.name !== centerMember.name);
      const ringR = Math.min(width, height) * 0.36;
      others.forEach((m, idx) => {
        const ang = -Math.PI / 2 + (2 * Math.PI * idx) / Math.max(1, others.length);
        pos[m.name] = { x: cx + ringR * 1.15 * Math.cos(ang), y: cy + ringR * 0.94 * Math.sin(ang), isCenter: false, shape: "hex" };
      });
    } else {
      const ringR = Math.min(width, height) * 0.36;
      members.forEach((m, idx) => {
        const ang = -Math.PI / 2 + (2 * Math.PI * idx) / members.length;
        pos[m.name] = { x: cx + ringR * 1.12 * Math.cos(ang), y: cy + ringR * 0.92 * Math.sin(ang), isCenter: false, shape: "hex" };
      });
    }
    return { pos, svgHeight: height, matrixZone: null };
  }

  function nodeBoundaryDist(node, dirX, dirY, hexR) {
    if (node.shape === "rect") {
      return Math.min((node.w / 2) / Math.max(0.001, Math.abs(dirX)), (node.h / 2) / Math.max(0.001, Math.abs(dirY)));
    }
    return hexR;
  }

  function renderTopologySvg(svgEl, width, height, uptoPostCount) {
    const members = snapshot.members || [];
    if (!members.length) { svgEl.innerHTML = ""; return; }

    const { pos, svgHeight, matrixZone } = computeNodePositions(members, width, height, graphLayout);
    svgEl.setAttribute("height", String(svgHeight));
    svgEl.setAttribute("viewBox", "0 0 " + width + " " + svgHeight);

    const slice = snapshot.posts.slice(0, uptoPostCount);
    const activePost = slice[slice.length - 1] || null;

    const edgeCounts = {};
    const pairCheck = new Set();
    slice.forEach(p => {
      (p.mentions || []).forEach(t => {
        if (pos[p.sender] && pos[t] && p.sender !== t) {
          const k = p.sender + "->" + t;
          edgeCounts[k] = (edgeCounts[k] || 0) + 1;
          pairCheck.add(k);
        }
      });
    });

    const nodeR = 48;
    let html = \`
      <defs>
        <marker id="arr-idle" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--text-3)" fill-opacity="0.55"/>
        </marker>
        <marker id="arr-act" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)"/>
        </marker>
      </defs>
    \`;

    if (matrixZone) {
      html += \`
        <rect x="\${matrixZone.x.toFixed(1)}" y="\${matrixZone.y.toFixed(1)}" width="\${matrixZone.w.toFixed(1)}" height="\${matrixZone.h.toFixed(1)}" rx="12" fill="none" stroke="var(--border)" stroke-width="1" stroke-dasharray="4 4"/>
        <text x="\${(matrixZone.x + 14).toFixed(1)}" y="\${(matrixZone.y + 18).toFixed(1)}" fill="var(--text-3)" font-size="11" font-weight="500">智能体矩阵 (\${matrixZone.count})</text>
      \`;
    }

    for (const [k, cnt] of Object.entries(edgeCounts)) {
      const [from, to] = k.split("->");
      const p1 = pos[from], p2 = pos[to];
      const hasReverse = pairCheck.has(to + "->" + from);
      const dx = p2.x - p1.x, dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist, uy = dy / dist;
      const nx = -uy, ny = ux;
      let curveOffset = hasReverse ? 22 : 0;

      for (const [otherName, po] of Object.entries(pos)) {
        if (otherName === from || otherName === to) continue;
        const midX = (p1.x + p2.x) / 2 + nx * (curveOffset * 0.5);
        const midY = (p1.y + p2.y) / 2 + ny * (curveOffset * 0.5);
        const padX = (po.shape === "rect" ? po.w / 2 : nodeR) + 20;
        const padY = (po.shape === "rect" ? po.h / 2 : nodeR) + 18;
        if (Math.abs(midX - po.x) < padX && Math.abs(midY - po.y) < padY) {
          const vx = po.x - (p1.x + p2.x) / 2;
          const vy = po.y - (p1.y + p2.y) / 2;
          const awaySign = (vx * nx + vy * ny) >= 0 ? -1 : 1;
          const clearBase = awaySign * 146;
          curveOffset = hasReverse ? (clearBase + (from < to ? 18 : -18)) : clearBase;
          break;
        }
      }

      const dir1X = dx + nx * curveOffset, dir1Y = dy + ny * curveOffset;
      const len1 = Math.hypot(dir1X, dir1Y) || 1;
      const dir2X = dx - nx * curveOffset, dir2Y = dy - ny * curveOffset;
      const len2 = Math.hypot(dir2X, dir2Y) || 1;

      const startPad = nodeBoundaryDist(p1, dir1X / len1, dir1Y / len1, nodeR) + 5;
      const endPad = nodeBoundaryDist(p2, dir2X / len2, dir2Y / len2, nodeR) + 8;

      const sx = p1.x + (dir1X / len1) * startPad;
      const sy = p1.y + (dir1Y / len1) * startPad;
      const ex = p2.x - (dir2X / len2) * endPad;
      const ey = p2.y - (dir2Y / len2) * endPad;
      const cxCtrl = (sx + ex) / 2 + nx * curveOffset;
      const cyCtrl = (sy + ey) / 2 + ny * curveOffset;

      const isFocus = selectedGraphNode
        ? (from === selectedGraphNode || to === selectedGraphNode)
        : (activePost && activePost.sender === from && (activePost.mentions || []).includes(to));

      const strokeColor = isFocus ? "var(--accent)" : "var(--edge-idle)";
      const sw = isFocus ? 1.8 : 1.2;

      html += \`<path d="M \${sx.toFixed(1)} \${sy.toFixed(1)} Q \${cxCtrl.toFixed(1)} \${cyCtrl.toFixed(1)} \${ex.toFixed(1)} \${ey.toFixed(1)}" fill="none" stroke="\${strokeColor}" stroke-width="\${sw}" marker-end="url(#\${isFocus ? "arr-act" : "arr-idle"})"/>\`;

      // Only show count label when count > 1 to eliminate visual badge clutter
      if (cnt > 1) {
        const lx = 0.25 * sx + 0.5 * cxCtrl + 0.25 * ex;
        const ly = 0.25 * sy + 0.5 * cyCtrl + 0.25 * ey;
        html += \`<rect x="\${(lx - 11).toFixed(1)}" y="\${(ly - 7.5).toFixed(1)}" width="22" height="15" rx="7.5" fill="var(--bg-surface)" stroke="var(--border)"/>\`;
        html += \`<text x="\${lx.toFixed(1)}" y="\${(ly + 3.5).toFixed(1)}" fill="var(--text-2)" font-size="10" font-weight="600" text-anchor="middle">×\${cnt}</text>\`;
      }
    }

    members.forEach(m => {
      const p = pos[m.name];
      const zh = resolveZhLabel(m.name);
      const isWorking = m.state === "working";
      const isSelected = selectedGraphNode === m.name;
      const stroke = isSelected ? "var(--accent)" : isWorking ? "var(--amber)" : p.isCenter ? "var(--border-strong)" : "var(--border)";
      const fill = p.isCenter ? "var(--node-top-fill)" : "var(--node-fill)";
      const sw = isSelected || isWorking || p.isCenter ? 1.6 : 1.1;
      const dotColor = isWorking ? "var(--amber)" : m.state === "killed" ? "var(--red)" : "var(--green)";

      html += \`<g class="g-node" data-gnode="\${esc(m.name)}">\`;
      const primary = (displayMode !== "id" && zh) ? ("@" + zh) : ("@" + m.name);
      const sub = (displayMode === "both" && zh && zh.toLowerCase() !== m.name) ? ("@" + m.name) : (m.driver || m.role);

      if (p.shape === "rect") {
        const rx = p.x - p.w / 2, ry = p.y - p.h / 2;
        html += \`<rect x="\${rx.toFixed(1)}" y="\${ry.toFixed(1)}" width="\${p.w}" height="\${p.h}" rx="9" fill="\${fill}" stroke="\${stroke}" stroke-width="\${sw}"/>\`;
        html += \`<circle cx="\${(p.x + p.w / 2 - 12).toFixed(1)}" cy="\${(p.y - p.h / 2 + 12).toFixed(1)}" r="3" fill="\${dotColor}"/>\`;
        html += \`<text x="\${p.x.toFixed(1)}" y="\${(p.y - 2).toFixed(1)}" fill="var(--text-1)" font-size="12.5" font-weight="600" text-anchor="middle">\${esc(primary)}</text>\`;
        html += \`<text x="\${p.x.toFixed(1)}" y="\${(p.y + 14).toFixed(1)}" fill="var(--text-3)" font-size="10.5" class="mono" text-anchor="middle">\${esc(sub)}</text>\`;
      } else {
        html += \`<polygon points="\${hexPoints(p.x, p.y, nodeR)}" fill="\${fill}" stroke="\${stroke}" stroke-width="\${sw}"/>\`;
        html += \`<circle cx="\${p.x.toFixed(1)}" cy="\${(p.y - 24).toFixed(1)}" r="2.8" fill="\${dotColor}"/>\`;
        html += \`<text x="\${p.x.toFixed(1)}" y="\${(p.y - 1).toFixed(1)}" fill="var(--text-1)" font-size="12" font-weight="600" text-anchor="middle">\${esc(primary)}</text>\`;
        html += \`<text x="\${p.x.toFixed(1)}" y="\${(p.y + 14).toFixed(1)}" fill="var(--text-3)" font-size="10" class="mono" text-anchor="middle">\${esc(sub)}</text>\`;
      }
      html += "</g>";
    });

    svgEl.innerHTML = html;
    svgEl.querySelectorAll("[data-gnode]").forEach(g => {
      g.addEventListener("click", () => {
        selectedGraphNode = selectedGraphNode === g.dataset.gnode ? null : g.dataset.gnode;
        renderGraph();
      });
    });
  }

  function renderGraph() {
    const slider = document.getElementById("replay-slider");
    const total = snapshot.posts.length;
    const upto = Math.min(total, Number(slider.value || total));
    document.getElementById("replay-label").textContent = upto + " / " + total;

    renderTopologySvg(document.getElementById("graph-svg"), 820, 500, upto);

    const giTitle = document.getElementById("gi-title");
    const giSeq = document.getElementById("gi-seq");
    const giBody = document.getElementById("gi-body");

    if (selectedGraphNode) {
      const related = snapshot.posts.slice(0, upto).filter(p => p.sender === selectedGraphNode || (p.mentions || []).includes(selectedGraphNode));
      giTitle.textContent = formatMentionText(selectedGraphNode);
      giSeq.innerHTML = '<button class="action-btn" style="padding:1px 6px;font-size:11px" id="btn-clear-gnode">取消选中</button>';
      giBody.innerHTML = related.slice(-4).reverse().map(p => \`
        <div style="padding:10px 0;border-bottom:1px solid var(--border)">
          <div style="font-size:12px;margin-bottom:4px;display:flex;justify-content:space-between">
            <span>\${renderMention(p.sender)}</span>
            <span class="meta-tag">#\${p.id}</span>
          </div>
          \${renderMarkdownBody(p.body)}
        </div>
      \`).join("") || '<div style="color:var(--text-3);font-size:12.5px">暂无交互消息</div>';
      const clr = document.getElementById("btn-clear-gnode");
      if (clr) clr.addEventListener("click", () => { selectedGraphNode = null; renderGraph(); });
      return;
    }

    const stepPost = snapshot.posts[upto - 1];
    giTitle.textContent = upto >= total ? "最新消息" : "步骤回放";
    giSeq.textContent = stepPost ? ("#" + String(stepPost.id).padStart(2, "0")) : "";
    if (!stepPost) {
      giBody.innerHTML = '<div style="color:var(--text-3);font-size:12.5px">暂无消息</div>';
      return;
    }
    giBody.innerHTML = \`
      <div class="feed-route" style="margin-bottom:10px">
        \${renderMention(stepPost.sender)}
        <span class="arrow-sep">→</span>
        \${(stepPost.mentions || []).map(x => renderMention(x)).join(", ") || '<span style="color:var(--text-3)">全体</span>'}
      </div>
      \${renderMarkdownBody(stepPost.body)}
    \`;
  }

  document.getElementById("replay-slider").addEventListener("input", () => { stopReplay(); renderGraph(); });
  document.getElementById("btn-step-prev").addEventListener("click", () => {
    stopReplay();
    const s = document.getElementById("replay-slider");
    s.value = String(Math.max(1, Number(s.value) - 1));
    renderGraph();
  });
  document.getElementById("btn-step-next").addEventListener("click", () => {
    stopReplay();
    const s = document.getElementById("replay-slider");
    s.value = String(Math.min(Number(s.max), Number(s.value) + 1));
    renderGraph();
  });
  function stopReplay() {
    if (replayTimer) {
      clearInterval(replayTimer);
      replayTimer = null;
      document.getElementById("icon-play").innerHTML = '<polygon points="6 4 20 12 6 20 6 4"/>';
    }
  }
  document.getElementById("btn-replay-play").addEventListener("click", () => {
    if (replayTimer) { stopReplay(); return; }
    const s = document.getElementById("replay-slider");
    if (Number(s.value) >= Number(s.max)) s.value = "1";
    document.getElementById("icon-play").innerHTML = '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>';
    renderGraph();
    replayTimer = setInterval(() => {
      const cur = Number(s.value);
      if (cur >= Number(s.max)) { stopReplay(); return; }
      s.value = String(cur + 1);
      renderGraph();
    }, 1150);
  });
  document.querySelectorAll("[data-glayout]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.glayout === graphLayout);
    btn.addEventListener("click", () => {
      graphLayout = btn.dataset.glayout;
      localStorage.setItem(GLAYOUT_LS_KEY, graphLayout);
      document.querySelectorAll("[data-glayout]").forEach(b => b.classList.toggle("active", b === btn));
      renderGraph();
    });
  });

  // ==================== 9. DRAWERS ====================
  const backdrop = document.getElementById("drawer-backdrop");
  const glossaryDrawer = document.getElementById("glossary-drawer");
  const detailDrawer = document.getElementById("detail-drawer");

  function closeDrawers() {
    backdrop.classList.remove("open");
    glossaryDrawer.classList.remove("open");
    detailDrawer.classList.remove("open");
  }
  backdrop.addEventListener("click", closeDrawers);
  document.querySelectorAll("[data-close-drawer]").forEach(b => b.addEventListener("click", closeDrawers));
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeDrawers(); });

  document.getElementById("btn-glossary").addEventListener("click", () => {
    closeDrawers();
    renderGlossaryDrawerContent();
    backdrop.classList.add("open");
    glossaryDrawer.classList.add("open");
  });

  function renderGlossaryDrawerContent() {
    document.querySelectorAll("[data-fmt]").forEach(b => {
      b.classList.toggle("active", b.dataset.fmt === displayMode);
      b.onclick = () => {
        displayMode = b.dataset.fmt;
        localStorage.setItem(FMT_LS_KEY, displayMode);
        renderGlossaryDrawerContent();
        renderAll();
      };
    });

    const activeIds = [...new Set([
      ...(snapshot.members || []).map(m => m.name),
      ...snapshot.posts.flatMap(p => [p.sender, ...(p.mentions || [])])
    ])];

    document.getElementById("glossary-active-list").innerHTML = activeIds.map(id => \`
      <div class="g-row">
        <span class="meta-tag">@\${esc(id)}</span>
        <input class="g-input" data-gid="\${esc(id)}" value="\${esc(resolveZhLabel(id))}" placeholder="中文译名..." />
        <span style="font-size:11.5px;color:var(--text-3)">\${esc(formatMentionText(id))}</span>
      </div>
    \`).join("");

    document.querySelectorAll("[data-gid]").forEach(inp => {
      inp.addEventListener("input", () => {
        const k = inp.dataset.gid;
        const v = inp.value.trim();
        if (v) customGlossary[k] = v; else delete customGlossary[k];
        localStorage.setItem(GLOSSARY_LS_KEY, JSON.stringify(customGlossary));
        inp.nextElementSibling.textContent = formatMentionText(k);
        renderAll();
      });
    });

    const extraKeys = Object.keys(customGlossary).filter(k => !activeIds.includes(k));
    document.getElementById("glossary-custom-list").innerHTML = extraKeys.map(k => \`
      <div class="g-row">
        <span class="meta-tag">@\${esc(k)}</span>
        <span style="font-size:12.5px">\${esc(customGlossary[k])}</span>
        <button class="action-btn" style="padding:2px 7px;font-size:11.5px" data-del-g="\${esc(k)}">移除</button>
      </div>
    \`).join("");
    document.querySelectorAll("[data-del-g]").forEach(btn => {
      btn.addEventListener("click", () => {
        delete customGlossary[btn.dataset.delG];
        localStorage.setItem(GLOSSARY_LS_KEY, JSON.stringify(customGlossary));
        renderGlossaryDrawerContent();
        renderAll();
      });
    });
  }

  document.getElementById("btn-add-g").addEventListener("click", () => {
    const rawId = document.getElementById("new-g-id").value.trim().replace(/^@/, "").toLowerCase();
    const zh = document.getElementById("new-g-zh").value.trim();
    if (!rawId || !zh) return;
    customGlossary[rawId] = zh;
    localStorage.setItem(GLOSSARY_LS_KEY, JSON.stringify(customGlossary));
    document.getElementById("new-g-id").value = "";
    document.getElementById("new-g-zh").value = "";
    renderGlossaryDrawerContent();
    renderAll();
  });

  document.getElementById("btn-reset-g").addEventListener("click", () => {
    customGlossary = {};
    displayMode = "both";
    localStorage.removeItem(GLOSSARY_LS_KEY);
    localStorage.setItem(FMT_LS_KEY, "both");
    renderGlossaryDrawerContent();
    renderAll();
    showToast("已恢复默认词表");
  });

  document.getElementById("btn-save-g").addEventListener("click", async () => {
    localStorage.setItem(GLOSSARY_LS_KEY, JSON.stringify(customGlossary));
    localStorage.setItem(FMT_LS_KEY, displayMode);
    try {
      await fetch("/api/glossary?id=" + encodeURIComponent(swarmId), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ glossary: customGlossary, displayMode })
      });
      showToast("已保存至看板配置");
    } catch { showToast("已保存至本地缓存"); }
    closeDrawers();
  });

  function openMemberInspector(name) {
    const id = String(name || "").toLowerCase();
    const m = (snapshot.members || []).find(x => x.name === id);
    const history = snapshot.posts.filter(p => p.sender === id || (p.mentions || []).includes(id));

    closeDrawers();
    document.getElementById("dd-title").textContent = formatMentionText(id);
    document.getElementById("dd-body").innerHTML = \`
      \${m ? \`
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <span class="meta-tag">\${esc(m.driver || "default")} · \${esc(m.model || "default")} · \${esc(m.workspace_mode || "inherit")}</span>
          \${renderStatus(m.state)}
        </div>
        \${m.brief ? \`<div style="padding:10px 12px;background:var(--bg-subtle);border-radius:7px;margin-bottom:14px">\${renderMarkdownBody(m.brief)}</div>\` : ""}
      \` : ""}
      <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:8px;border-bottom:1px solid var(--border);margin-bottom:4px">
        <span style="font-size:12px;color:var(--text-3)">交互记录 (\${history.length})</span>
        <button class="action-btn" style="padding:2px 8px;font-size:11.5px" id="btn-filter-this-agent">在看板中筛选</button>
      </div>
      \${history.map(p => \`
        <div style="padding:11px 0;border-bottom:1px solid var(--border)">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:5px">
            <span>\${renderMention(p.sender)} <span class="arrow-sep">→</span> \${(p.mentions || []).map(x => renderMention(x)).join(", ") || "全体"}</span>
            <span class="meta-tag">#\${p.id}</span>
          </div>
          \${renderMarkdownBody(p.body)}
        </div>
      \`).join("") || '<div style="color:var(--text-3);padding-top:12px">暂无记录</div>'}
    \`;
    backdrop.classList.add("open");
    detailDrawer.classList.add("open");

    const fBtn = document.getElementById("btn-filter-this-agent");
    if (fBtn) {
      fBtn.onclick = () => { selectedMemberFilter = id; closeDrawers(); switchTab("board"); };
    }
  }

  async function openRawFileInspector(relFile) {
    closeDrawers();
    document.getElementById("dd-title").textContent = relFile;
    document.getElementById("dd-body").innerHTML = '<div style="color:var(--text-3)">读取中...</div>';
    backdrop.classList.add("open");
    detailDrawer.classList.add("open");
    try {
      const res = await fetch("/api/post-raw?id=" + encodeURIComponent(swarmId) + "&file=" + encodeURIComponent(relFile));
      const txt = res.ok ? await res.text() : "无法读取该文件";
      document.getElementById("dd-body").innerHTML = '<pre class="code-block" style="white-space:pre-wrap;font-size:12px">' + esc(txt) + "</pre>";
    } catch {
      document.getElementById("dd-body").innerHTML = '<div style="color:var(--red)">读取失败</div>';
    }
  }

  async function openDoctorDrawer() {
    closeDrawers();
    document.getElementById("dd-title").textContent = "0 Token 僵局哨兵体检";
    document.getElementById("dd-body").innerHTML = '<div style="color:var(--text-3)">正在诊断...</div>';
    backdrop.classList.add("open");
    detailDrawer.classList.add("open");
    try {
      const res = await fetch("/api/doctor?id=" + encodeURIComponent(swarmId) + "&grace=0");
      const doc = await res.json();
      const statusLabel = doc.status === "completed" ? "已完结" : doc.status === "working" ? "成员执行中（正常）" : doc.stalled ? "检测到停滞" : "健康";
      document.getElementById("dd-body").innerHTML = \`
        <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid var(--border)">
          <span style="font-weight:600;color:var(--text-1)">\${esc(statusLabel)}</span>
          <span class="meta-tag">\${doc.workingCount || 0} 运行 · \${doc.waitingCount || 0} 休眠 · 静默 \${doc.idleSeconds || 0}s</span>
        </div>
        \${doc.issues && doc.issues.length ? doc.issues.map(iss => \`
          <div style="padding:10px 12px;background:var(--bg-subtle);border:1px solid var(--border);border-left:3px solid var(--amber);border-radius:7px;margin-bottom:10px">
            <div style="font-weight:600;font-size:13px;color:var(--text-1)">\${esc(iss.title)}</div>
            <div style="font-size:12.5px;color:var(--text-2);margin-top:4px">\${esc(iss.recommendation)}</div>
            <div style="margin-top:8px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              \${iss.target ? renderMention(iss.target) : ""}
              \${(iss.seqs || []).map(s => \`<button type="button" class="seq-ref mono" data-jump-seq="\${s}">#\${s}</button>\`).join("")}
            </div>
          </div>
        \`).join("") : '<div style="color:var(--text-2);font-size:13px">当前无未响应的 @ 唤醒、双向互等死锁或无人认领的汇报。</div>'}
      \`;
    } catch {
      document.getElementById("dd-body").innerHTML = '<div style="color:var(--red)">诊断接口暂不可用</div>';
    }
  }
  document.getElementById("btn-doctor").addEventListener("click", openDoctorDrawer);

  function jumpToPostSeq(seq) {
    closeDrawers();
    selectedMemberFilter = "all";
    selectedChannelFilter = "all";
    document.getElementById("filter-q").value = "";
    switchTab("board");
    requestAnimationFrame(() => {
      const el = document.getElementById("post-" + seq);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("flash-focus");
        setTimeout(() => el.classList.remove("flash-focus"), 1500);
      } else {
        showToast("未找到 #" + seq);
      }
    });
  }

  document.addEventListener("click", e => {
    const seqBtn = e.target.closest("[data-jump-seq]");
    if (seqBtn) { e.stopPropagation(); jumpToPostSeq(Number(seqBtn.dataset.jumpSeq)); return; }
    const chBtn = e.target.closest("[data-jump-channel]");
    if (chBtn) {
      e.stopPropagation();
      closeDrawers();
      selectedChannelFilter = chBtn.dataset.jumpChannel;
      switchTab("board");
      return;
    }
    const rawChip = e.target.closest("[data-rawfile]");
    if (rawChip) { e.stopPropagation(); openRawFileInspector(rawChip.dataset.rawfile); return; }
    const pill = e.target.closest(".mention-ref[data-agent]");
    if (pill) { e.stopPropagation(); openMemberInspector(pill.dataset.agent); return; }
    const card = e.target.closest("[data-inspect-member]");
    if (card) openMemberInspector(card.dataset.inspectMember);
  });

  // ==================== 10. MASTER RENDER & POLL ====================
  function renderAll() {
    document.getElementById("swarm-title").textContent = snapshot.meta.title || swarmId;
    document.getElementById("cnt-posts").textContent = String(snapshot.posts.length);
    document.getElementById("cnt-members").textContent = String((snapshot.members || []).length);
    renderStallSentinel();

    const slider = document.getElementById("replay-slider");
    const wasAtMax = Number(slider.value) >= Number(slider.max);
    slider.max = String(snapshot.posts.length);
    if (wasAtMax || Number(slider.value) === 0) slider.value = String(snapshot.posts.length);

    if (activeTab === "overview") renderOverview();
    else if (activeTab === "board") renderBoard();
    else if (activeTab === "members") renderMembers();
    else if (activeTab === "graph") renderGraph();

    if (snapshot.posts.length > lastCount && document.getElementById("auto-follow").checked && activeTab === "board" && lastCount > 0) {
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    }
    lastCount = snapshot.posts.length;
  }

  async function poll() {
    try {
      const res = await fetch("/api/swarm?id=" + encodeURIComponent(swarmId));
      if (!res.ok) return;
      const data = await res.json();
      snapshot = data;
      if (!serverGlossaryLoaded && data.meta) {
        serverGlossaryLoaded = true;
        if (data.meta.glossary && typeof data.meta.glossary === "object") {
          customGlossary = { ...data.meta.glossary, ...customGlossary };
        }
        if (data.meta.glossaryDisplayMode && !localStorage.getItem(FMT_LS_KEY)) {
          displayMode = data.meta.glossaryDisplayMode;
        }
      }
      document.getElementById("live-dot").style.background = "var(--green)";
      const nextSig = computeSnapshotSig(data);
      if (nextSig !== lastSnapshotSig) {
        lastSnapshotSig = nextSig;
        renderAll();
      }
    } catch {
      document.getElementById("live-dot").style.background = "var(--amber)";
    }
  }

  switchTab(activeTab);
  poll();
  setInterval(poll, 1500);
</script>
</body>
</html>`;
}
