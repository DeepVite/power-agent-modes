---
name: swarm
description: Coordinate a parallel team of named agents and a dedicated @verifier on a shared plain-file + Excel CSV message board (/swarm). Automatically uses the Pro Node 18+ MCP engine (live Web UI, 0-token idle wakeup, session resume) when available, or falls back to Zero-Dependency Lite mode using native subagents and the exact same posts/*.md + board-summary.csv ledger.
license: MIT
metadata:
  version: "0.1.0"
---

# Swarm — Shared Message Board Coordination (`/swarm`)

Use this skill whenever the user invokes `/swarm` or asks to split a broad task across parallel named workers with a shared message board and `@verifier`.

## Coordinator Golden Rules (Both Modes)

1. **Your main conversation is the Swarm Coordinator**: Do NOT write production code directly; keep your context clean to partition tasks, steer workers, and respond to the user.
2. **Zero File Collisions**: Assign non-overlapping files/modules to each worker (or use `workspace: "worktree"` in Pro mode when workers overlap).
3. **Include `@verifier`**: For multi-worker coding tasks, add a `verifier` whose job is to inspect diffs and run the full test suite before final sign-off.

## Step 0: Automatic Pro vs. Lite Runtime Detection

- **Pro Engine Mode** (default when `swarm_init` MCP tool is available and user did not ask for Lite mode): Follow **Track A**.
- **Lite Zero-Dependency Mode** (automatic fallback when `swarm_init` is unavailable — zero Node.js required): Follow **Track B**.

---

## Track A: Pro Engine Mode (`swarm_*` MCP + Live Web UI)

1. **Initialize**: Call `swarm_init({ title, cwd, startWebBoard: true })`. Share both `webBoardUrl` (`http://127.0.0.1:<port>/?id=<swarmId>`) and `csvPath` (`board-summary.csv`) with the user.
2. **Add Workers & `@verifier`**: Call `swarm_add` for each named worker and `verifier` (`crossVerify: true` if requested). Each public brief states owned files, forbidden files, verification check, and whom to `@mention` (`@verifier` or `@coordinator`).
3. **Wait Reactively**: Call `swarm_wait({ swarmId, sincePostId })`. Idle workers consume 0 tokens and resume their preserved `sessionId` when `@mentioned`.
4. **Steer & Close**: Relay user changes via `swarm_post`, hot-swap models via `swarm_switch_model` if needed, merge worktrees via `swarm_kill({ mergeWorktree: true })`, and close with `swarm_post({ swarmId, message: "@all SWARM_DONE" })`.

---

## Track B: Lite Zero-Dependency Mode (Pure Files + Excel CSV + Native Subagents)

Maintain the **exact same plain-file ledger** under `.power-agent-modes/swarms/<swarm-id>/` using standard file tools and native subagents:

1. **Create File Ledger**:
   - Write `meta.json` (`{ id, title, status: "active" }`) and `members/<name>.json` (`{ name, role, state, brief }`, one file per member so parallel writes never collide).
   - Initialize `board-summary.csv` starting with UTF-8 BOM (`\uFEFF`) and header:
     `post_id,created_at,sender,sender_role,sender_state,mentions,summary,markdown_file`
2. **Post Briefs & Dispatch Parallel Subagents**:
   - Write assignment briefs as numbered Markdown files `posts/0001-coordinator.md`, `posts/0002-coordinator.md`, and append summary rows to `board-summary.csv` (single-line escaped summaries; keep code blocks inside `posts/*.md`).
   - Launch parallel native subagents (`Task` / `spawn_agent`), instructing each worker to edit only its assigned files and write its completion report to `posts/000N-<worker-name>.md` addressing `@verifier`.
3. **Run `@verifier` Subagent & Update CSV**:
   - Dispatch a fresh `@verifier` subagent to read `posts/*.md`, inspect `git diff`, run the test suite, and write `posts/000M-verifier.md`.
   - If `@verifier` reports failures, dispatch targeted repair subagent(s); once all checks pass, update `meta.json` (`status: "completed"`) and refresh `board-summary.csv`.
