# power-agent-modes

**English** | [简体中文](./README.md)

> Packages Google Antigravity's **`/swarm`**, **`/boost`**, and **`/teamwork`** multi-agent orchestration modes into a universal **Agent Plugin**, allowing **Claude Code**, **Codex**, **ZCode**, and other Agent-Plugin-compatible coding harnesses to install and invoke them natively.
>
> **Single-Package Adaptive Dual-Mode · 100% SQLite-Free · Zero `npm install` Dependencies**:
> Backed entirely by human-readable Markdown posts (`posts/0001-xxx.md`), per-worker atomic JSON cards (`members/*.json`), and Excel-ready UTF-8 BOM CSV summary ledgers (`board-summary.csv` / `progress-summary.csv`). Runs anywhere in **Zero-Dependency Lite Mode** (no Node.js needed), and automatically unlocks the **Node 18+ Pro MCP Engine** (live Web UI, 0-token idle wakeup, `--resume` session continuity, cross-CLI adversarial checks, and SHA-256 file rollback) whenever Node `>= 18` is available.

---

## Adaptive Dual-Mode in One Plugin

| Capability | Lite Mode (Zero-Dependency Fallback) | Pro Mode (Auto-enabled with `Node >= 18`) |
| :--- | :--- | :--- |
| **External Runtime** | **None** (no Node.js, Python, or SQLite needed) | **`Node >= 18.0` only** (zero npm packages, zero SQLite) |
| **Disk Storage** | `members/*.json` + `posts/*.md` + `board-summary.csv` | **Exact same plain-file + Excel CSV ledger** |
| **Worker Continuity** | Host built-in ephemeral subagents coordinated by main chat | Reactive `@mention` wakeup (0 idle tokens), preserved `sessionId` `--resume`, and hot model swap |
| **Live Visualization** | Inspect `posts/*.md` directly or open `.csv` in Excel | **Live localhost Web Dashboard** (`Board` / `Members` / `@mention Graph` + 1-click CSV export) |
| **Safety & Cross-CLI** | Post-turn audit subagent checks | **1ms SHA-256 unauthorized edit rollback** + `benchmark` static anti-cheat scanner + **Claude × Codex cross-verification** |

---

## Installation

### 1. Claude Code

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
cd power-agent-modes
claude plugin marketplace add ./
claude plugin install power-agent-modes@power-agent-modes

# Or mount for a single session:
claude --plugin-dir ./plugins/power-agent-modes
```

### 2. Codex

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
codex plugin marketplace add ./power-agent-modes
codex plugin add power-agent-modes@power-agent-modes
```

### 3. ZCode & Compatible Harnesses

- **ZCode**: Open **Discover / Plugins**, click `+`, and add `https://github.com/DeepVite/power-agent-modes` (or local folder). ZCode automatically detects `.zcode-plugin/plugin.json`.
- **Other Harnesses**: Load `plugins/power-agent-modes/` (`skills/` + `.mcp.json`).

---

## Validation & End-to-End Tests

```bash
# Schema checks, zero-SQLite check, 25-way concurrent post stress test, CSV BOM test, and MCP framing checks (Node 18+)
node tests/validate-all.mjs

# Live dual-CLI E2E suite (Boost + Swarm + Teamwork across claude & codex)
node tests/e2e-live-clis.mjs
```

## License

[MIT](./LICENSE) © DeepVite
