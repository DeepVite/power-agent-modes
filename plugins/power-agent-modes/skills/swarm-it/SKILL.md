---
name: swarm-it
description: High-compute multi-agent parallel sprint protocol with heterogeneous model routing and auto-mounted /one-bot human-attention protection (/swarm-it from power-agent-modes). Trades heavy token budget and saturated parallelism for extreme R&D speed across design, parallel coding, dual-model code review, and real-browser verification, while maintaining session-memory.md and surfacing only 1–2 items per turn. Auto-adapts to Antigravity native /swarm or sibling /swarm on Claude Code, Codex, and ZCode (高算力蜂群冲刺 / 多角色异构分工 / 全速并跑).
license: MIT
metadata:
  version: "0.3.0"
---

# Swarm-It — High-Compute Parallel Sprint + Attention Shield (`/swarm-it`)

Use this skill whenever the user invokes `/swarm-it` or wants to trade heavy token budget and saturated multi-agent parallelism for extreme engineering speed — without drowning in multi-window chaos.

`/swarm-it` pairs two complementary layers:
1. **Machine Layer (Full-Throttle Parallelism)**: A heterogeneous pool of specialized agents (architect, parallel coders, dual cross-vendor code reviewers, real-browser QA) executing disjoint workstreams simultaneously.
2. **Human Layer (Auto-Mounted `/one-bot`)**: One calm main window backed by `session-memory.md`, filtering out board noise and presenting only **1–2 cooked deliverables or decisions per turn**.

---

## Step 0: High-Compute Sprint Contract & Ownership Rules

Before spawning the worker pool, confirm these three operating rules (if the user already stated them in the kickoff prompt, proceed immediately):

1. **Explicit High-Compute Consent**: `/swarm-it` intentionally spends significantly more tokens than a single chat (running parallel feature lanes, independent dual-model reviews, and closed-loop browser QA) in exchange for dramatic wall-clock speed and thoroughness.
2. **Orthogonal File Ownership (Zero Write Collisions)**: Every writing worker owns an **exclusive set of files or directories**. Never let two active writers edit the same file concurrently. When edits overlap, isolate workers with Git worktrees (`workspace: "share"` / `"branch"` in Antigravity native `/swarm`, or `--workspace worktree` in `scripts/pam.mjs`).
3. **Dedicated Coordinator (Never Writes Production Code)**: The main conversation acts strictly as Project Manager & Attention Funnel — decomposing tasks, maintaining `session-memory.md`, dispatching/unblocking workers, gating reviews, and talking to the user.

---

## Step 1: Auto-Mount `/one-bot` Attention Protection

Immediately load and apply sibling `../one-bot/SKILL.md`:
1. **Initialize or incrementally update `session-memory.md`** at the project root (never overwrite prior history). Record:
   - Human-Attention Agreement (1–2 items/turn)
   - Current Foreground Focus (max 1–2 items)
   - Running in Background (each spawned role + its exclusive files)
   - Backlog Queue (waiting items)
   - Completed Milestones (verified outcomes + clickable artifact links; no code dumps)
   - Resolved Decisions & Pitfalls
2. **Enforce the 1–2 Item Funnel**: Digest all peer handoffs, review cycles, bugfix iterations, and browser retries silently in the background. Only surface verified deliverables or genuine product/architecture forks to the user, capped at **1–2 items per turn**.

---

## Step 2: Cross-Harness Dual-Engine Routing (Auto-Detect)

Select the underlying swarm runtime automatically based on the active harness:

### Engine A — Google Antigravity (`agy` Native `/swarm`)
Use when native swarm tools (`swarm`, `post_message`, `read_board`, `swarm_wait`) are available:
1. Call `swarm{action:"models"}` once to map each role tier below to exact available model IDs (or honor explicit user overrides).
2. Name the sprint with `swarm{action:"title", title:"..."}` and spawn specialized workers via `swarm{action:"add", name, model, workspace, brief}`.
3. Enforce native board hygiene:
   - **0-token `waiting` sleep**: Workers park on `swarm_wait` between turns at zero token cost.
   - **Doorbell rule**: `@mention` only the next peer who must act (e.g., `dev -> @reviewer-a @reviewer-b`, `qa -> @dev`); tag `@coordinator` only on final `[done]` delivery or real blockers.
   - **Cite `#seq`**: Reference earlier posts by `#seq` instead of paraphrasing.
   - **Land before killing**: Merge/verify worker changes before `swarm{action:"kill", name}`.

### Engine B — Claude Code / Codex / ZCode (Sibling `swarm` Skill)
Use when Antigravity native swarm tools are not present:
1. Load and follow sibling `../swarm/SKILL.md` (Zero-MCP, built-in native subagents with 0-token sleep-resume via recorded `agentId`, plus `scripts/pam.mjs` Swarm 2.0 live Web Board, Channels, 0-token Stall Sentinel `swarm doctor`, and `--workspace worktree` when Node 18+ is available; automatic Lite plain-file+CSV fallback without Node).
2. **Heterogeneous Cross-Vendor Review Option**: When the user permits external CLI cross-review and another CLI is configured, pair a native subagent reviewer with `node "<PAM>" cross-run --driver codex|claude --role verifier --access read-only --prompt-file "<review-brief.md>"` (or pipe via `--stdin`) to preserve true cross-vendor diversity. Otherwise, run two fresh isolated native subagents with distinct review checklists (e.g., correctness/concurrency vs. security/UX-contract).

---

## Step 3: Standard Heterogeneous Role-to-Model Matrix (Overridable)

Match each role to the model tier best suited for its cognitive profile. **Any row can be overridden by the user**; if the current harness only exposes one model family, preserve the exact **role boundaries and fresh-context isolation** across agents.

| Role | Scope & Deliverable | Recommended Tier (Examples — User Overridable) | Workspace / Access |
| :--- | :--- | :--- | :--- |
| **Project Manager / Coordinator** *(Main Chat)* | Decompose work, enforce file ownership, maintain `session-memory.md`, unblock board, present 1–2 items/turn; **never codes production files** | Top Reasoning Model *(e.g. Carbon High / Opus High)* | Main workspace (ledger & coordination) |
| **Architect / Deep Designer / Test Architect** | Requirements sharpening, product/UX design, architecture specs, technical reviews, exhaustive single-turn & long-horizon multi-step test suite design | Top Reasoning Model *(e.g. Carbon High / Opus High)* | Read-only or dedicated `docs/` & `test-suite` files |
| **Dual Heterogeneous Code Reviewers** (`reviewer-a` + `reviewer-b`) | Independent parallel reviews from **two distinct model families** to eliminate blind spots; report P0/P1/P2 findings with exact `file:line` | Two Cross-Vendor Reasoning Models *(e.g. Carbon High + Sonnet High)* | Read-only (`inherit`) |
| **Implementation / Bugfix / Fast Research Workers** | Parallel feature coding, unit/integration tests, fast edge-case bugfixing, focused library/API research spikes | High-Throughput Coding Model *(e.g. Neon XHigh)* | Exclusive file slice or isolated worktree (`share` / `worktree`) |
| **Real-Browser QA & Edge-Case Hunter** | Drive a real browser against the live app, walk through end-to-end journeys, hunt layout/state/console/network edge cases, hand repros directly to coding workers for fix + re-verify | Browser-Capable Testing Model *(e.g. Helium XHigh)* | Read-only + live browser against dev server |

---

## Step 4: Closed-Loop Parallel Sprint Execution

1. **Wave 1 — Parallel Build, Test Spec & Research**:
   Launch independent lanes simultaneously:
   - Core feature implementation workers (disjoint file slices)
   - Exhaustive test-suite architect (single-turn + long-horizon multi-step scenarios)
   - Optional read-only research worker(s) writing findings to `docs/`
   Every brief states: exact owned files, forbidden files, required verification commands, and who to `@mention` next.
2. **Wave 2 — Heterogeneous Dual-Model Code Review**:
   Completed coding workers ping `@reviewer-a @reviewer-b` directly (no `@coordinator` CC). Both reviewers inspect diffs independently and post concrete P0/P1/P2 findings or sign-off.
3. **Wave 3 — Closed-Loop Fix & Integration**:
   If either reviewer raises a P0/P1, the coding worker fixes it immediately, re-runs build/typecheck/lint/unit tests, and requests re-verification until **both reviewers approve with zero P0/P1**. Merge worktrees cleanly if used.
4. **Wave 4 — Real-Browser Regression Loop**:
   Launch the browser QA worker against the live dev server to execute user journeys and edge-case probes. Any failure routes directly (`@browser-qa -> @dev -> @browser-qa`) until 100% pass with zero console or runtime errors.
5. **Wave 5 — Ledger Update & `/one-bot` Delivery**:
   Coordinator updates `session-memory.md` (marking milestones complete with exact test counts and links), shuts down finished workers (`kill` or `SWARM_DONE`), and reports only **1–2 cooked items** to the user.

---

## Step 5: Ready-to-Use Generic Kickoff Prompt Template

Copy, adapt the backlog items to your repo, and send in your main chat to launch `/swarm-it` + `/one-bot` immediately:

```text
/swarm-it

Turn on high-compute parallel sprint mode with /one-bot attention protection:

1. Human-Attention Protocol (/one-bot):
   - Keep this main chat as my single window: surface at most 1–2 cooked deliverables or decisions per turn.
   - Create/incrementally update `session-memory.md` at the project root (never overwrite prior history; record concise conclusions + links, no code dumps).
   - Absorb routine board chatter, code-review rounds, bugfixes, and browser retries silently; only wake me when work is verified or a genuine product decision is needed.

2. Heterogeneous Role-to-Model Routing (override if any model is unavailable):
   - Coordinator (you, main chat): Top reasoning model (e.g. Carbon High / Opus High) — decompose, maintain `session-memory.md`, never write production code directly.
   - Product/Tech Design & Exhaustive Test Suite Architect: Top reasoning model (e.g. Carbon High / Opus High).
   - Dual Code Reviewers (`reviewer-a` + `reviewer-b`): Two cross-vendor reasoning models (e.g. Carbon High + Sonnet High) reviewing in parallel.
   - Implementation, Bugfix & Focused Research Workers: High-throughput coding model (e.g. Neon XHigh), strictly partitioned by exclusive files.
   - Real-Browser QA & Edge-Case Hunter: Browser-capable testing model (e.g. Helium XHigh) running closed-loop fix & re-verify directly with coding workers.

3. Parallel Sprint Backlog (enforce disjoint file ownership):
   - Track A (Core Modules): Build order fulfillment and inventory reservation services + browser automation reliability 3-piece kit (strict selector guard, controlled-input retry filler, structured execution receipt).
   - Track B (UI Separation): Build a compact collapsible top Debug Ops Bar (developer test-suite drawer with multi-step step-by-step replay) cleanly separated from the end-user Copilot Prompt Library (recommended workflows + user-saved custom prompts).
   - Track C (Exhaustive Test Suite): Author single-turn and long-horizon multi-step verification scenarios shared by the Debug Ops Bar and automated tests.
   - Track D (Background Research, Read-Only): Investigate low-latency streaming / duplex voice architecture options and write a concise comparison report to `docs/research/voice-duplex-options.md`.

4. Done Criteria Before Presenting to Me:
   - Typecheck, lint, unit tests, and build 100% green.
   - Both cross-vendor code reviewers approve with 0 P0/P1 findings.
   - Real-browser QA verifies all critical flows and edge cases with 0 console/runtime errors.
   - Update `session-memory.md` and present only the top 1–2 ready items first.
```
