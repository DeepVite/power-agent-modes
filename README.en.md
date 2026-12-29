# power-agent-modes

**English** | [简体中文](./README.md)

An Agent Plugin that brings **Google Antigravity**'s multi-agent workflows to **Claude Code**, **Codex**, **ZCode**, **Antigravity**, and other compatible tools. Once installed, you get **7 modes**:

- **`/swarm`**: Split work across several subagents running in parallel, with an optional local web board
- **`/boost`**: One subagent builds a fix, a fresh one tries to break it with edge cases, then results are spot-checked
- **`/teamwork`**: Multi-stage projects with an agreed plan, a fresh subagent per stage, file-change checks, and final reviews
- **`/workflow`**: Run the same task across a batch of files or items, validate each JSON result, and export a summary
- **`/learn`**: Save debugging lessons and corrections into your project rule files (`AGENTS.md`, `CLAUDE.md`, etc.)
- **`/one-bot`**: Stay in one chat window, focus on 1–2 items per turn, and track progress in `session-memory.md`
- **`/swarm-it`**: Run multiple specialized agents in parallel (trading more tokens for speed) with `/one-bot` reporting turned on

---

## How It Works

- **Uses your tool's built-in subagents first**: Runs on native subagents in Claude Code, Codex, and ZCode using your existing model, login, and permissions. Finished agents wait in place and can be resumed if revisions are needed.
- **No MCP, no SQLite, no `npm install`**: Everything is stored in plain `.md`, `.json`, and Excel-friendly `.csv` files. Helper scripts run on demand via `node scripts/pam.mjs` and exit right away—no background daemon or extra per-turn tool tokens.
- **Two modes in one package**: Works without Node.js (plain files only). When **Node.js 18+** is installed, `scripts/pam.mjs` adds a local web board, Git worktree isolation, automatic rollback of unintended file edits, and JSON validation.
- **Optional external CLIs**: Only calls `claude` or `codex` on the command line when you explicitly ask for cross-tool review (`node scripts/pam.mjs cross-run --driver codex|claude`).

---

## What Each Mode Does

| Command | Best For | How It Works |
| :--- | :--- | :--- |
| **`/swarm`** | Parallel work across separate files or modules | The main chat coordinates and reviews without editing app code. Subagents work in parallel via shared files, and a verifier runs tests. With Node.js, a local web board shows overview, messages, members, graphs, stall warnings, channels, and screenshots. |
| **`/boost`** | Tricky concurrency bugs, algorithms, risky edits | A subagent writes the first version, then a fresh subagent writes edge-case tests to find flaws and verify fixes. |
| **`/teamwork`** | Large refactors or multi-step builds | Agrees on scope and acceptance criteria first, rotates to a fresh subagent for each milestone, checks file ownership, and runs independent read-only reviews. |
| **`/workflow`** | Checking 10–50 files, endpoints, PRs, or bugs | Runs items in parallel batches or sequentially, checks each result against a JSON schema (retrying invalid outputs), and generates `report.md`, `results.json`, and `results-summary.csv`. |
| **`/learn`** | Saving a pitfall or correction for future sessions | Finds `AGENTS.md`, `CLAUDE.md`, `project-memory/MEMORY.md`, or local skills, checks for duplicates/conflicts, writes after you confirm, and logs to `.power-agent-modes/lessons/lessons-log.csv`. |
| **`/one-bot`** | Avoiding window sprawl and long lists of questions | Shows only 1–2 finished items or decisions per turn and queues everything else in `session-memory.md` at the project root. Works standalone or alongside `/swarm-it` and `/swarm`. |
| **`/swarm-it`** | Fast parallel sprints when you have spare quota | Runs design, coding, dual code review, and browser testing across separate files at once, while keeping `/one-bot` active so the main chat stays concise. Uses native `/swarm` in Antigravity and this plugin's `/swarm` elsewhere. |

---

## Plain-File Mode vs. Node.js Mode

Both modes use the same local file and CSV layout—no database required.

| Aspect | Without Node.js | With Node.js 18+ |
| :--- | :--- | :--- |
| **Dependencies** | None | Node.js 18+ only (no `npm install`, no MCP, no SQLite) |
| **Execution** | Built-in subagents | Built-in subagents (plus optional `cross-run` for `claude`/`codex` CLI) |
| **Storage** | `members/*.json` + `posts/*.md` + `board-summary.csv` | Same files, with atomic post numbering under concurrency |
| **Progress View** | Open `.md` files or `.csv` in Excel | Local web board with overview, feed, members, graphs, stall warnings, CSV export (auto-exits after 30 min idle post-completion) |
| **Edit Checks** | Independent agent checks `git diff` and tests | Automatic rollback of edits outside allowed files + Git worktree isolation |

---

## Installation

### ZCode

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
zcode plugins marketplace add ./power-agent-modes
zcode plugins install power-agent-modes@power-agent-modes
```

### Claude Code

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
cd power-agent-modes
claude plugin marketplace add ./
claude plugin install power-agent-modes@power-agent-modes

# Or load for a single session without installing:
claude --plugin-dir ./plugins/power-agent-modes
```

### Codex

```bash
git clone https://github.com/DeepVite/power-agent-modes.git
codex plugin marketplace add ./power-agent-modes
codex plugin add power-agent-modes@power-agent-modes
```

### Other Tools Supporting Skills or Plugins

Load `plugins/power-agent-modes/`, or copy `skills/{boost,learn,one-bot,swarm,swarm-it,teamwork,workflow}` into your skills folder. Keep the sibling `scripts/` directory to enable the Node.js features.

---

## Examples

```text
# Single-window focus + shared session-memory.md ledger (standalone)
/one-bot Create session-memory.md for this week's 5 tasks and walk me through 1–2 decisions per turn.

# Parallel sprint across disjoint files with /one-bot reporting
/swarm-it Build the order and inventory modules, add tests, and run dual code review; follow /one-bot and report only 1–2 verified items per turn.
```

## Validation

```bash
# Core checks: zero-MCP/zero-SQLite, concurrent posts, web board, file-edit checks, and all 7 modes
node tests/validate-all.mjs

# Optional: Claude / Codex plugin validation & external CLI checks
node tests/e2e-live-clis.mjs
```

## License

[MIT](./LICENSE) © DeepVite
