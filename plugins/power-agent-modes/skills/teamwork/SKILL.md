---
name: teamwork
description: Launch a two-phase autonomous engineering team (/teamwork) for multi-milestone builds, repository-scale migrations, simulations, and formal research. Phase 1 runs a structured scoping interview to sign an acceptance contract; Phase 2 rotates a fresh Project Orchestrator per milestone with exclusive file ownership and 4 adversarial audit gates (Critic, Challenger, Auditor, Success Auditor).
license: MIT
metadata:
  version: "0.1.0"
---

# Teamwork — Contract-Driven Multi-Milestone Engineering (`/teamwork`)

Use this skill whenever the user invokes `/teamwork` or requests a disciplined, multi-milestone autonomous team with formal review gates.

## Strict Two-Phase Protocol

### Phase 1: Scoping Interview & Contract Signing (MANDATORY BEFORE EXECUTION)
Follow the principle **"Specify WHAT and HOW TO VERIFY, not HOW TO CODE"**:
1. unless the user's prompt already explicitly answered every item below, conduct a brief, high-signal scoping interview (present recommended defaults so the user can approve in one reply):
   - **Scope & Deliverables**: Concrete outcomes and target audience/purpose.
   - **Objective Verification Command**: Exact test, benchmark, or rubric command (`finalVerifyCommand`) that proves completion.
   - **Integrity Mode**:
     - `development` (default): Libraries/reuse allowed; blocks skipped tests and stub facades.
     - `demo`: Reproducible build; blocks reading rubric internals.
     - `benchmark`: Maximum strictness — standard library only, zero external packages, zero test mocks/skips.
   - **Dedicated Workspace Directory**: Defaults to `~/teamwork_projects/<project-slug>` (or user-specified path) to keep the main repo clean.
   - **Milestone Breakdown & Exclusive File Ownership**: 2–6 logical milestones, each listing `exclusiveFiles` patterns and `verifyCommand`.
2. Call `teamwork_init_contract` to write `.teamwork/contract.json` and `.teamwork/PROGRESS.md`, display a concise contract card to the user, and **STOP to wait for explicit user approval** before running Phase 2. (Only proceed immediately in the same turn if the user explicitly wrote *"skip interview / auto-approve and run now"*).

### Phase 2: Autonomous Sentinel Execution
Once the user approves the contract:
1. Call `teamwork_run({ workspaceDir, background })`:
   - Set `background: false` for compact 1–3 milestone runs you want to finish and report in-session.
   - Set `background: true` for multi-hour campaigns so the detached `Sentinel` daemon continues even if the terminal closes; report the `PROGRESS.md` path and PID, and check progress anytime with `teamwork_status({ workspaceDir })`.
2. If the user sends mid-project course corrections, call `teamwork_steer({ workspaceDir, message })`.
3. Present the completed result only after `Success Auditor` records `verdict: "PASS"`.
