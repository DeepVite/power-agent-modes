---
name: boost
description: Activate multi-agent adversarial deep reasoning (/boost) for hard bugs, race conditions, algorithmic optimization, tightly coupled refactors, and deep root-cause investigations. Runs an isolated Pass-1 builder/investigator followed by fresh Challenger rounds that try to break the solution, add edge-case tests, and re-verify before a final spot-check.
license: MIT
metadata:
  version: "0.1.0"
---

# Boost — Adversarial Deep Reasoning (`/boost`)

Use this skill whenever the user invokes `/boost` or asks for multi-round adversarial verification on a difficult bug, concurrency hazard, tricky algorithm, or root-cause trace.

## Three-Phase Execution Protocol

### Phase 1: Classify Strategy & Verification Command
1. Decide the execution `mode`:
   - `"code"` (default): Task requires implementing code, fixing a bug, refactoring, or adding stress/unit tests.
   - `"investigate"`: User explicitly asked for a read-only root-cause trace without modifying source files.
2. Identify the repository's objective `verifyCommand` (for example `node --test`, `npm test`, `pytest`, `cargo test`, or `go test -race ./...`) by checking `package.json`, `pyproject.toml`, or existing test scripts if not already known.
3. Check whether the user asked for cross-harness adversarial review (for example *"cross-verify"*, *"use the other CLI as challenger"*, or *"异构挑战"*); if so, pass `crossVerify: true` (or explicit `challengerDriver`).

### Phase 2: Delegate to `boost_run`
Call the `boost_run` MCP tool from `power-agent-modes`:
- `task`: Pass the user's full objective and any constraints discovered in the current conversation.
- `cwd`: Absolute path of the active workspace.
- `mode`: `"code"` or `"investigate"`.
- `verifyCommand`: Objective shell test command whenever applicable.
- `maxRounds`: `2` by default (increase to `3` or `4` for severe concurrency or algorithmic puzzles).
- `crossVerify`: `true` if requested, otherwise `false` (follows current host CLI by default).

### Phase 3: Independent Primary Orchestrator Spot-Check
Never blindly echo the pipeline output without checking it yourself:
1. Inspect `finalDiff` (or read the touched files directly) and confirm `verifyResult.exitCode === 0`.
2. Check every explicit requirement in the user's prompt against the actual code and test assertions.
3. If a subtle gap remains, run one follow-up `boost_run` pass with the concrete gap; otherwise present a concise summary of:
   - Root cause / design choice,
   - Flaws caught & fixed during Challenger rounds,
   - Verification command and exit status.
