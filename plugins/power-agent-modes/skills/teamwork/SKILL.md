---
name: teamwork
description: Launch a two-phase autonomous engineering team (/teamwork) for multi-milestone builds, migrations, and formal research. Phase 1 signs a scoping contract; Phase 2 executes milestones with fresh orchestrator handoffs, exclusive file ownership, 4 audit gates (Critic, Challenger, Auditor, Success Auditor), and an Excel-ready progress-summary.csv in Pro (Node 18+ MCP) or Zero-Dependency Lite mode.
license: MIT
metadata:
  version: "0.1.0"
---

# Teamwork — Contract-Driven Multi-Milestone Engineering (`/teamwork`)

Use this skill whenever the user invokes `/teamwork` or requests a disciplined, multi-milestone team with formal audit gates.

## Phase 1: Scoping Interview & Contract Signing (Mandatory in Both Modes)

Follow **"Specify WHAT and HOW TO VERIFY, not HOW TO CODE"**:
1. Unless already specified in the prompt, align with the user on concise recommended defaults:
   - **Deliverables & Acceptance Criteria**
   - **Objective Verification Command** (`finalVerifyCommand`)
   - **Integrity Mode**: `development` (default), `demo`, or `benchmark` (stdlib only, zero third-party packages, zero mocks/skips)
   - **Dedicated Workspace Directory**: Defaults to `~/teamwork_projects/<project-slug>`
   - **Milestones & Exclusive File Ownership**: 2–6 milestones with `exclusiveFiles` patterns and `verifyCommand`
2. Persist the contract and **PAUSE for explicit user approval** before starting Phase 2 (unless user explicitly instructed auto-approve).

## Step 0 (Phase 2): Automatic Pro vs. Lite Runtime Detection

- **Pro Engine Mode** (default when `teamwork_init_contract` & `teamwork_run` MCP tools are available): Follow **Track A**.
- **Lite Zero-Dependency Mode** (automatic fallback when MCP tools are unavailable — zero Node.js required): Follow **Track B**.

---

## Track A: Pro Engine Mode (`teamwork_*` MCP)

1. In Phase 1, call `teamwork_init_contract` to generate `.teamwork/contract.json`, `.teamwork/PROGRESS.md`, and Excel-ready `.teamwork/progress-summary.csv`.
2. After user approval, call `teamwork_run({ workspaceDir, background })` (`background: true` for multi-hour detached daemon runs, `false` for in-session completion).
3. Steer mid-run via `teamwork_steer` and inspect via `teamwork_status`. Deliver only when `Success Auditor` records `PASS`.

---

## Track B: Lite Zero-Dependency Mode (Native Subagents + `.teamwork/` Files & CSV)

1. In Phase 1, write `.teamwork/contract.json`, `.teamwork/PROGRESS.md`, and UTF-8 BOM `.teamwork/progress-summary.csv` (`milestone_id,title,status,attempts,orchestrator_session_id,exclusive_files,critic_verdict,challenger_verdict,auditor_verdict,success_auditor_verdict,updated_at`).
2. After user approval, iterate through each milestone `M1..Mk` using **fresh native subagents** (preventing context bloat):
   - **Implementation Worker Subagent**: Receives only `contract.json`, prior milestone summaries, and current milestone `exclusiveFiles` + `verifyCommand`. Check `git status` afterward and revert any file outside `exclusiveFiles`.
   - **3 Independent Gate Subagents** (read-only / test-only):
     1. `Critic`: Reviews logical completeness and interface contracts (`PASS` / `REJECT`).
     2. `Challenger`: Runs adversarial boundary and malformed-input probes (`PASS` / `REJECT`).
     3. `Auditor`: Runs the real `verifyCommand` and verifies `integrityMode` rules (`benchmark` = zero external packages and zero skipped/mocked tests).
   - Update `.teamwork/PROGRESS.md` and `.teamwork/progress-summary.csv` after every gate; retry Worker if any gate rejects.
3. After all milestones pass, dispatch a final **Success Auditor** subagent to run `finalVerifyCommand` end-to-end before reporting completion.
