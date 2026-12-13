---
name: boost
description: Activate multi-agent adversarial deep reasoning (/boost) for hard bugs, race conditions, algorithmic optimization, tightly coupled refactors, and deep root-cause investigations. Automatically runs on the Pro Node 18+ MCP engine when available, or falls back seamlessly to Zero-Dependency Lite mode using native subagents.
license: MIT
metadata:
  version: "0.1.0"
---

# Boost — Adversarial Deep Reasoning (`/boost`)

Use this skill whenever the user invokes `/boost` or asks for multi-round adversarial verification on a difficult bug, concurrency hazard, tricky algorithm, or root-cause trace.

## Step 0: Automatic Pro vs. Lite Runtime Detection

Check your available toolset in this session:
- **Pro Engine Mode** (default when `boost_run` MCP tool is available and user did not request Lite mode): Follow **Track A**.
- **Lite Zero-Dependency Mode** (automatic fallback when `boost_run` is unavailable — requires zero Node.js or external runtime): Follow **Track B**.

---

## Track A: Pro Engine Mode (`boost_run` MCP)

1. **Classify Mode & Check**:
   - `mode`: `"code"` (default, implement/fix + tests) or `"investigate"` (strictly read-only root-cause trace).
   - `verifyCommand`: Identify the project's objective test command (`node --test`, `npm test`, `pytest`, `cargo test`, `go test -race ./...`).
   - `crossVerify`: Set `true` if the user requested cross-CLI adversarial review (Claude vs. Codex).
2. **Execute Pipeline**: Call `boost_run({ task, cwd, mode, verifyCommand, maxRounds: 2, crossVerify })`.
3. **Phase 3 Spot-Check**: Inspect `finalDiff` and `verifyResult.exitCode === 0` against every requirement in the user's prompt before reporting the verified summary.

---

## Track B: Lite Zero-Dependency Mode (Native Subagents + Plain Files)

Run the exact same three-phase adversarial loop using your host's built-in subagent tool (`Task` / `spawn_agent` / subagents) and plain files under `.power-agent-modes/boost/<run-id>/`:

1. **Pass 1 — Initial Builder / Investigator Subagent**:
   - Dispatch a fresh subagent with the user's task and `verifyCommand`.
   - Save its summary and `git diff` snapshot to `.power-agent-modes/boost/<run-id>/01-pass1.md`.
2. **Pass 2..N — Fresh Adversarial Challenger Subagent (Clean Context)**:
   - Dispatch a **brand-new subagent** (never reuse Pass 1's reasoning trace; feed ONLY the user's original prompt, current `git diff`, and actual test output).
   - Instruct it to assume subtle concurrency, boundary, null/empty, overflow, or regression bugs exist, write tests that expose any flaw, fix the flaw, re-run `verifyCommand`, and record findings in `.power-agent-modes/boost/<run-id>/02-challenger.md`.
   - Repeat up to 2 challenger rounds until no real defect remains and tests exit `0`.
3. **Phase 3 — Primary Orchestrator Spot-Check**:
   - Independently read the final touched files and run `verifyCommand` yourself before delivering the concise summary.
