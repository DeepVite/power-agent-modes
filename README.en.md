# power-agent-modes

**English** | [简体中文](./README.md)

> Packages seven high-leverage agent modes — **`/swarm`** (Swarm 2.0 parallel collaboration), **`/boost`** (red-vs-blue adversarial deep reasoning), **`/teamwork`** (contract-driven multi-milestone engineering), **`/workflow`** (structured fan-out/pipeline with JSON Schema aggregation), **`/learn`** (session-to-rule distillation), **`/one-bot`** (human-attention-first single-window focus + shared `session-memory.md` ledger), and **`/swarm-it`** (high-compute heterogeneous parallel sprint with auto-mounted `/one-bot` protection) — into one **Zero-MCP, Native-Subagent-First Agent Plugin** for **Claude Code**, **Codex**, **ZCode**, **Google Antigravity**, and other Agent-Plugin-compatible harnesses.
>
> **Native Subagents First · Zero MCP Server Overhead · Adaptive Dual-Mode**: Run **Lite Mode** with zero external dependencies, or pair with **Node.js (18+)** to automatically unlock the **`scripts/pam.mjs` CLI toolkit** (detached minimalist Live Web Board with Dark/Light themes, customizable role glossary, and Matrix/Hive/Orbit topology replay; Git worktrees; 1ms SHA-256 unauthorized edit rollback; `benchmark` anti-cheat scanning; and opt-in external CLI cross-review).

---

## Core Architecture Principles

1. **Always Uses Your Harness's Built-In Subagents by Default (with 0-Token Sleep & Resume)**: Runs on ZCode's `Agent` + `SendMessage`, Claude Code's `Agent`/`Task` + `resume`, and Codex's `spawn_agent` + `send_input`—inheriting your active model, API credentials, permissions, and native UI with **zero external CLI login required**, sleeping at 0 tokens when `waiting` and waking in place by `agentId` when revisions are needed.
2. **Zero MCP Server**: No background handshake daemon, no 12-tool schema token tax on every turn, and no 30-second client MCP timeouts. All ledger, live Web Board, and guardrail operations run as `<50ms` on-demand CLI commands via `node scripts/pam.mjs` (detached Web Boards stay live while viewed and auto-exit after 30 minutes of post-completion inactivity).
3. **External CLIs (`claude` / `codex`) Are Strictly Opt-In**: Only invoked directly via shell (`node scripts/pam.mjs cross-run --driver codex|claude`) when you explicitly ask for cross-tool heterogeneous verification.

---

## Seven Power Agent Modes

- **`/swarm`**: Parallel native subagents + 0-token sleep-resume, Swarm 2.0 live Web Board (0-Token Stall Sentinel, Narrator Overview + UI Progress Reel, Channels, Sharded Pools, Matrix/Hive/Orbit topology), and `@verifier`.
- **`/boost`**: Red-vs-blue adversarial bug-hunting with a fresh isolated Challenger subagent.
- **`/teamwork`**: Contract-driven multi-milestone execution with per-milestone context rotation, 1ms SHA-256 unauthorized edit rollback, `benchmark` anti-cheat scanning, and 4 independent audit gates.
- **`/workflow`**: Modeled on Antigravity `run_workflow` — parallel wave fan-out or sequential pipelines across many files/items with zero-dependency JSON Schema validation and automated `report.md` + UTF-8 BOM `results-summary.csv` aggregation.
- **`/learn`**: Distills user corrections and debugging pitfalls into `AGENTS.md` / `CLAUDE.md` / project memory with conflict scanning, idempotent slug markers, and `lessons-log.csv` tracking.
- **`/one-bot`**: **Human-Attention-First** single-window focus protocol — caps foreground interaction to **1–2 conclusions or decisions per turn**, incrementally maintains a single shared **`session-memory.md`** progress ledger at the project root (never overwriting history or dumping code), and filters background multi-agent chatter into "cooked" deliverables when paired with `/swarm-it` or `/swarm`.
- **`/swarm-it`**: **High-Compute Heterogeneous Parallel Sprint** — trades heavy token budget and saturated parallelism for extreme R&D velocity using an overridable role-to-model matrix (top reasoning coordinator/architect/test-suite designer, dual cross-vendor code reviewers, high-throughput parallel coders, and real-browser QA running closed-loop fix-and-reverify). Auto-adapts to Antigravity native `/swarm` or sibling `/swarm` (Claude Code / Codex / ZCode) and auto-mounts `/one-bot` on start.

### Pairing `/swarm-it` + `/one-bot`

- **Parallel compute for machines, calm focus for humans**: 5–10 background roles design, code, cross-review, and browser-test concurrently across disjoint files while the user stays in one quiet chat receiving only **1–2 verified items or decisions per turn**.
- **Cross-harness dual-engine adapter**: Uses native `/swarm` automatically inside Google Antigravity, and falls seamlessly onto sibling `/swarm` + `scripts/pam.mjs` in Claude Code, Codex, and ZCode.
- **Ready-to-use kickoff template**: `plugins/power-agent-modes/skills/swarm-it/SKILL.md` includes a copy-pasteable generic sprint kickoff prompt.

---

## Adaptive Dual-Mode in One Plugin

| Capability | Lite Mode (Zero-Dependency Fallback) | Pro CLI Mode (Auto-enabled with `Node >= 18`) |
| :--- | :--- | :--- |
| **External Runtime** | **None** (no Node.js, no MCP, no SQLite) | **`Node >= 18.0` only** (zero npm packages, zero MCP, zero SQLite) |
| **Execution Engine** | **Host built-in native subagents** | **Host built-in native subagents** (+ opt-in `cross-run` for external `claude`/`codex` CLIs) |
| **Disk Storage** | `members/*.json` + `posts/*.md` + `board-summary.csv` | **Exact same plain-file + Excel UTF-8 BOM CSV ledger** (kernel-atomic `wx` post IDs) |
| **Live Visualization** | Read `posts/*.md` or open `.csv` in Excel | **Detached minimalist localhost Web Board** (0-Token Stall Sentinel alerts, Narrator Overview with Goals/Threads/Attention/**UI Progress Reel**, Channel filtering & clickable `#seq` jumps, **Matrix, Hive & Orbit views**, Dark/Light switch, customizable glossary, CSV export) |
| **Safety Guardrails** | Independent read-only audit subagents | **1ms SHA-256 unauthorized edit rollback** + Git worktrees + `benchmark` stdlib-only static anti-cheat scanner |

---

## Installation

### 1. ZCode

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
zcode plugins marketplace add ./power-agent-modes
zcode plugins install power-agent-modes@power-agent-modes
```

### 2. Claude Code

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
cd power-agent-modes
claude plugin marketplace add ./
claude plugin install power-agent-modes@power-agent-modes

# Or mount for a single session:
claude --plugin-dir ./plugins/power-agent-modes
```

### 3. Codex

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
codex plugin marketplace add ./power-agent-modes
codex plugin add power-agent-modes@power-agent-modes
```

---

## Usage Examples

```text
# Single-window focus + shared session-memory.md ledger (standalone)
/one-bot Initialize session-memory.md for our Q2 roadmap and walk me through only 1–2 decisions per turn.

# Full-throttle heterogeneous parallel sprint with automatic /one-bot attention shield
/swarm-it Parallelize order/inventory modules, top Debug Ops Bar vs. user prompt library separation, exhaustive multi-step tests, and background voice-duplex research with dual-model review and real-browser QA.
```

## Validation

```bash
# Zero-MCP & zero-SQLite checks, 25-way concurrent post stress test, detached Web Board, Glossary/Matrix UI, SHA-256 rollback & Teamwork gates
node tests/validate-all.mjs

# Multi-host plugin validation & optional live `cross-run` test
node tests/e2e-live-clis.mjs
```

## License

[MIT](./LICENSE) © DeepVite
