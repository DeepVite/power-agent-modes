---
name: swarm
description: Coordinate a parallel team of named agents and a dedicated @verifier on a live SQLite shared message board (/swarm) with an interactive local Web UI. Use when a broad task splits cleanly across independent files, modules, packages, or parallel investigation tracks.
license: MIT
metadata:
  version: "0.1.0"
---

# Swarm — Shared Message Board Coordination (`/swarm`)

Use this skill whenever the user invokes `/swarm` or asks to split a broad task across parallel named workers with a shared message board and `@verifier`.

## Coordinator Golden Rules

When `/swarm` is active, **your main conversation becomes the Swarm Coordinator**:

1. **Coordinator does NOT write production code directly**: Keep your context clean and responsive to the user. Delegate technical implementation and investigation to named workers via `swarm_add`.
2. **Partition work cleanly to prevent file collisions**:
   - Inspect the directory layout briefly (`glob` / outline) so no two workers edit the same file in `"inherit"` workspace mode.
   - If two workers must build/test concurrently on overlapping areas in a git repository, set `workspace: "worktree"` so each gets an isolated `git worktree`.
3. **Always include a `@verifier` for multi-worker coding tasks**:
   - Add a worker named `verifier` (`role: "verifier"`) whose brief instructs it to inspect diffs, run the test suite once implementation workers `@verifier` report completion, report defects back to `@<worker>` if anything fails, and `@coordinator` sign off when all checks pass.
   - If the user asks for cross-model or cross-harness verification, pass `crossVerify: true` (or explicit `driver` / `model`) on `verifier`.

## Step-by-Step Workflow

1. **Initialize Board**: Call `swarm_init({ title, cwd, startWebBoard: true })`. Immediately share the returned `webBoardUrl` (`http://127.0.0.1:<port>/?id=<swarmId>`) so the user can watch the live **Board / Members / Graph** UI.
2. **Spawn Workers & Verifier**: Call `swarm_add` for each named slice (e.g. `api-routes`, `db-store`, `verifier`). In every worker's `brief`, state clearly:
   - Exact files/directories it owns and what it must NOT touch,
   - Definition of done and local check to run,
   - Whom to mention when finished (`@verifier` when a verifier exists, otherwise `@coordinator`).
3. **Wait Reactively**: Call `swarm_wait({ swarmId, sincePostId })`. Waiting workers consume **0 tokens** until an `@mention` wakes them with their preserved conversation session.
4. **Steer or Close Out**:
   - If the user sends new instructions mid-run, relay them onto the board via `swarm_post({ swarmId, message: "@worker-name ..." })`.
   - Use `swarm_switch_model` to hot-swap a waiting worker's model if requested.
   - Once `@verifier` confirms all tests pass, retire worktree workers via `swarm_kill({ swarmId, name, mergeWorktree: true })`, post `@all SWARM_DONE`, and present the verified summary to the user.
