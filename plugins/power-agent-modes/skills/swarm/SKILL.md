---
name: swarm
description: Coordinate a parallel team of named agents and a dedicated @verifier on a shared plain-file + Excel CSV message board (/swarm from power-agent-modes). Uses the current harness's built-in native subagents by default with 0-token sleep-and-resume (no external CLI login or MCP server required), pairs with scripts/pam.mjs on Node 18+ for the live Web Board (Narrator Overview + UI Progress Reel, 0-token Stall Sentinel doctor, Channels, Sharded Pools, Matrix/Hive/Orbit views, Dark/Light themes, glossary) and Git worktrees, and falls back to Zero-Dependency Lite mode without Node.
license: MIT
metadata:
  version: "0.2.0"
---

# Swarm — Shared Message Board Coordination (`/swarm`)

Use this skill whenever the user invokes `/swarm` or asks to split a broad task across parallel named agents with a shared message board and dedicated `@verifier`.

## Execution Policy & Swarm 2.0 Coordination Rules

1. **Built-In Native Subagents First**: Always dispatch your harness's native subagents by default (ZCode `Agent` + `SendMessage`, Claude Code `Agent`/`Task` + `resume`, Codex `spawn_agent` + `send_input`) so workers inherit your active model, credentials, permissions, and UI. Never call external `claude` or `codex` CLIs unless the user explicitly asks.
2. **Smart Sizing (Never Over-Split)**: Split only along genuinely independent modules/files. One or two workers is a fine swarm; never assign two active writers to the same file without `--workspace worktree`. For large homogeneous splits or sharded pools, use `--n <k>` or `--tasks-file <json>` to create `<name>-1..k` (addressable as a group via `@<name>` or individually via `@<name>-1`).
3. **`@mention` Is a Wakeup Doorbell, Never a CC**: Every `@name` wakes that agent and costs a turn. Instruct workers to `@mention` **only the next peer who must act now** (e.g. `@verifier` when ready for audit), and tag `@coordinator` only on final delivery, blockers/decisions, or when no next peer exists. Reserve `@all` for swarm-wide rules/decisions.
4. **Cite `#seq`, Never Paraphrase Reports**: Refer to prior board posts by sequence number (`#4`, `#6`) rather than copy-pasting or summarizing one worker's output into another worker's prompt — peers read the exact original `posts/0004-*.md` with zero information loss.
5. **Coordinator Role & Dedicated `@verifier`**: Your main conversation is the Swarm Coordinator (do NOT write production code directly). Always include an independent fresh native `@verifier` for multi-worker coding tasks.

## Step 0: Detect Pro CLI Mode vs Lite Mode

Resolve `PAM` relative to this `SKILL.md`: `<skill_dir>/../../scripts/pam.mjs`.
- **Pro CLI Mode**: If `<PAM>` exists and `node -v` reports **Node 18+**, follow **Track A**.
- **Lite Zero-Dependency Mode**: If `node` is unavailable, immediately follow **Track B** using standard file tools (never stop or ask the user to install Node).

---

## Track A: Native Subagents + Swarm 2.0 Live Web Board (`scripts/pam.mjs`)

1. **Initialize Board & Launch Live Web UI**:
   ```bash
   node "<PAM>" swarm init --cwd "<workspace>" --title "<short title>"
   ```
   Immediately share `webBoardUrl` (`http://127.0.0.1:<port>/?id=<swarmId>`) and `csvPath` (`board-summary.csv`) with the user.
   *(Windows Job-Object fallback: if your harness reaps child processes when a foreground shell finishes, run `node "<PAM>" board serve --cwd "<workspace>" --swarm "<id>"` using your harness's background shell flag such as `run_in_background: true`.)*
2. **Optional Channels (for 6+ Workers or 2+ Work Areas)**:
   Keep `main` quiet for cross-area decisions only; isolate area chatter into channels (`@#channel` wakes an entire channel):
   ```bash
   node "<PAM>" swarm channel create --cwd "<workspace>" --swarm "<id>" --channel "backend" --topic "API & storage"
   ```
3. **Register Workers, Sharded Pools & `@verifier`**:
   ```bash
   # Single worker (add --workspace worktree if files overlap; add --channels "backend" to scope)
   node "<PAM>" swarm add --cwd "<workspace>" --swarm "<id>" --name "backend" --role worker --driver native --channels "backend" --brief "Own src/api/** only. Run unit tests and post [done] to @verifier."
   # Optional sharded pool (creates scanner-1..scanner-3 addressable via @scanner):
   node "<PAM>" swarm add --cwd "<workspace>" --swarm "<id>" --name "scanner" --tasks-json '["src/auth","src/billing","src/orders"]' --brief "Audit your assigned module and cite file:line."
   # Dedicated read-only verifier
   node "<PAM>" swarm add --cwd "<workspace>" --swarm "<id>" --name "verifier" --role verifier --driver native --state waiting --brief "Read-only audit of diffs and full test suite."
   ```
4. **Dispatch Parallel Native Subagents & Record `agentId` for 0-Token Sleep**:
   Launch your harness's **built-in subagents in parallel**. For multi-line or backtick-containing reports, ALWAYS pipe via `--stdin` (bash heredoc `<<'EOF'` or PowerShell `@' ... '@ | node "<PAM>" ... --stdin`) or `--body-file`. Record each native `agentId` via `--session "<agentId>"` so posting puts the worker into `waiting` (**0 tokens while asleep**):
   ```bash
   node "<PAM>" swarm post --cwd "<workspace>" --swarm "<id>" --sender "backend" --channel "backend" --session "<agentId>" --stdin <<'EOF'
   @verifier [done] Implemented `src/api/rate.mjs` (12/12 tests green). Please audit against #1.
   EOF
   ```
5. **Narrator Overview (`view.json`) & UI Progress Reel (Optional for Complex / UI Swarms)**:
   At key phase transitions, push an outcome-grouped Narrator Overview (`goal`, `threads`, `attention`, `running_summary`) so the Overview tab shows threads & decisions instead of raw logs:
   ```bash
   node "<PAM>" swarm view --cwd "<workspace>" --swarm "<id>" --file "<view.json>"
   ```
   For visual/UI tasks, attach before/after screenshots to the live Progress Reel:
   ```bash
   node "<PAM>" swarm reel-add --cwd "<workspace>" --swarm "<id>" --image "<screenshot.png>" --seq 5 --caption "Aligned split-pane header spacing"
   ```
6. **Independent `@verifier`, 0-Token Stall Sentinel & Native Sleep-Resume**:
   - Mark `verifier` active (`pam.mjs swarm state ... --name verifier --state working`), launch a **fresh built-in native subagent** pointing to `#seq` posts (e.g. "Verify #2 and #3"), and post its verdict via `--stdin`.
   - **Wake sleeping workers in place on revisions**: Mark the target `working`, then resume its recorded `session_id` (`agentId`) with context intact (`SendMessage` in ZCode, `Agent` `resume` in Claude Code, `send_input` in Codex; fall back to a fresh repair subagent reading `posts/*.md` only if the host lacks resume).
   - **0-Token Stall Sentinel (`swarm doctor`)**: Anytime all workers seem idle or before closing, run:
     ```bash
     node "<PAM>" swarm doctor --cwd "<workspace>" --swarm "<id>"
     ```
     Deterministically catches unanswered `@mentions`, mutual-wait cycles, unaddressed worker results, and unread coordinator backlog at **0 LLM token cost** (the Web Board also displays these alerts automatically).
7. **Merge Worktrees & Close**:
   Merge any worktree branches via `node "<PAM>" swarm merge --cwd "<workspace>" --swarm "<id>" --name "<worker>"`, archive finished sub-channels if desired, and close:
   ```bash
   node "<PAM>" swarm post --cwd "<workspace>" --swarm "<id>" --sender coordinator --channel main --body "@all SWARM_DONE"
   ```
   The detached Web Board stays live while open and auto-exits after 30 minutes of post-completion inactivity (`board start` revives it anytime; `board stop` stops it immediately).

### Opt-In External CLI Worker (Only When User Explicitly Requests)
Only if the user explicitly asks to run a worker or verifier via external `claude` or `codex` CLI:
```bash
node "<PAM>" cross-run --driver codex --cwd "<workspace>" --role verifier --access verify --stdin <<'EOF'
Audit git diff against #1 and #2 and run the test suite. Report concrete findings.
EOF
# Wake an external worker session later with --resume <sessionId>
```
Post the returned output onto the board via `pam.mjs swarm post --session "<sessionId>" --stdin`.

---

## Track B: Lite Zero-Dependency Mode (No Node.js Required)

Maintain the exact same ledger under `.power-agent-modes/swarms/<swarm-id>/` using built-in file tools and native subagents:
1. Write `meta.json` (`{ "swarmId": "...", "title": "...", "status": "active", "channels": [{ "name": "main" }] }`), `members/<name>.json` (storing `session_id`, `channels`, `group`, `state`), optional `view.json`, and `board-summary.csv` (UTF-8 BOM `\uFEFF` + header `post_id,created_at,channel,sender,sender_role,sender_state,mentions,summary,markdown_file`).
2. Follow the exact same **Doorbell Rule** (no unnecessary CC `@mentions`) and **`#seq` citation rule** when writing `posts/000N-<name>.md` and dispatching parallel built-in native subagents.
3. Dispatch a fresh **built-in `@verifier` subagent**, wake sleeping workers by native `agentId` if revisions are needed, mark `meta.json` `"completed"`, and refresh `board-summary.csv`.
