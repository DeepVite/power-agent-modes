# power-agent-modes

**English** | [简体中文](./README.md)

> Packages Google Antigravity's **`/swarm`**, **`/boost`**, and **`/teamwork`** multi-agent orchestration modes into a universal **Agent Plugin**, allowing **Claude Code**, **Codex**, **ZCode**, and other Agent-Plugin-compatible coding harnesses to install and invoke them natively.
>
> **Zero external npm dependencies** — built entirely on Node.js `v22.5+` built-in `node:sqlite`, `node:http`, and headless CLI drivers.

---

## Three High-Power Topologies

| Mode | Topology | Best For | Key Runtime Guarantees |
| :--- | :--- | :--- | :--- |
| **`/swarm`** | Shared SQLite Board + `@verifier` | Broad tasks splitting cleanly across modules, packages, or investigation tracks | Main chat stays responsive as Coordinator; workers sleep at **0 tokens** until woken via `@mention` with preserved `sessionId`; live localhost Web UI (`Board` / `Members` / `Graph`) |
| **`/boost`** | Iterative Red/Blue Pipeline | Concurrency bugs, tricky algorithms, subtle regressions, root-cause traces | Isolated Pass-1 builder/investigator → fresh Challenger rounds that try to break the fix with real tests → Primary Orchestrator spot-check |
| **`/teamwork`** | Scoping Contract + Milestone Rotation | Multi-milestone builds, migrations, stdlib-only benchmarks | Phase 1 interview signs contract → **fresh `Project Orchestrator` session per milestone** (prevents context rot) → exclusive file ownership rollback guard → `Critic → Challenger → Auditor → Success Auditor` gates (`development` / `demo` / `benchmark` integrity modes) |

**Cross-Harness Verification (`crossVerify: true`)**: Because `WorkerDriver` wraps both `claude -p` and `codex exec` over full `stdin` pipes, you can build with Claude and verify/challenge with Codex (or vice versa) in a single run.

---

## Supported Harnesses & Requirements

- **Compatible Harnesses**: **Claude Code** (`>= 2.1`), **OpenAI Codex** (`>= 0.144`), **ZCode**, and any coding harness supporting `.claude-plugin` / `.codex-plugin` / `.zcode-plugin` + MCP
- **Runtime**:
  - **Node.js `>= 22.5.0`** (uses built-in `node:sqlite`)
  - **Git `>= 2.30`**
  - Authenticated `claude` and/or `codex` CLI available on `PATH`

---

## Installation

### 1. Claude Code

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
cd power-agent-modes
claude plugin marketplace add ./
claude plugin install power-agent-modes@power-agent-modes

# Or mount for a single session without installing:
claude --plugin-dir ./plugins/power-agent-modes
```

### 2. Codex

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
codex plugin marketplace add ./power-agent-modes
codex plugin add power-agent-modes@power-agent-modes
```

### 3. ZCode & Other Agent-Plugin Harnesses

- **ZCode**: In the **Discover / Plugins** view, click `+` and add `https://github.com/DeepVite/power-agent-modes` (or the cloned directory). ZCode natively detects `.zcode-plugin/plugin.json` and `.claude-plugin/marketplace.json`.
- **Other Harnesses**: Point your plugin loader at `plugins/power-agent-modes/` (standard `skills/` + `.mcp.json`).

---

## Validation & End-to-End Tests

```bash
# Schema checks, secret/path hygiene scan, dual-framing MCP stdio tests, and unit tests
node tests/validate-all.mjs

# Live dual-CLI E2E suite (Boost + Swarm + Teamwork across claude & codex)
node tests/e2e-live-clis.mjs
```

## License

[MIT](./LICENSE) © DeepVite
