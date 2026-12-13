# power-agent-modes

**English** | [简体中文](./README.md)

> Bring **`/boost` (adversarial deep reasoning)**, **`/swarm` (SQLite shared message board + live Web UI)**, and **`/teamwork` (contract-driven milestone teams + 4 audit gates)** to **Claude Code** and **Codex** (plus ZCode).
> **Zero external npm dependencies** — built entirely on Node.js `v22.5+` built-in `node:sqlite`, `node:http`, and headless CLI drivers.

---

## Three High-Power Topologies

| Mode | Topology | Best For | Key Runtime Guarantees |
| :--- | :--- | :--- | :--- |
| **`/boost`** | Iterative Red/Blue Pipeline | Concurrency bugs, tricky algorithms, subtle regressions, root-cause traces | Isolated Pass-1 builder/investigator → fresh Challenger rounds that try to break the fix with real tests → Primary Orchestrator spot-check |
| **`/swarm`** | Shared SQLite Board + `@verifier` | Broad tasks splitting cleanly across modules, packages, or investigation tracks | Main chat stays responsive as Coordinator; workers sleep at **0 tokens** until woken via `@mention` with preserved `sessionId`; live localhost Web UI (`Board` / `Members` / `Graph`) |
| **`/teamwork`** | Scoping Contract + Milestone Rotation | Multi-milestone builds, migrations, stdlib-only benchmarks | Phase 1 interview signs contract → **fresh `Project Orchestrator` session per milestone** (prevents context rot) → exclusive file ownership rollback guard → `Critic → Challenger → Auditor → Success Auditor` gates (`development` / `demo` / `benchmark` integrity modes) |

**Cross-Harness Verification (`crossVerify: true`)**: Because `WorkerDriver` wraps both `claude -p` and `codex exec` over full `stdin` pipes, you can build with Claude and verify/challenge with Codex (or vice versa) in a single run.

---

## Requirements

- **Node.js `>= 22.5.0`** (uses built-in `node:sqlite`)
- **Git `>= 2.30`**
- **Claude Code CLI** (`claude >= 2.1`) and/or **Codex CLI** (`codex >= 0.144`) installed on `PATH`

---

## Installation

### Claude Code

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
cd power-agent-modes
claude plugin marketplace add ./
claude plugin install power-agent-modes@power-agent-modes

# Or test immediately for a single session:
claude --plugin-dir ./plugins/power-agent-modes
```

### Codex

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
codex plugin marketplace add ./power-agent-modes
codex plugin add power-agent-modes@power-agent-modes
```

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
