---
name: teamwork
description: Launch a two-phase autonomous engineering team (/teamwork from power-agent-modes) for multi-milestone builds, migrations, and benchmark implementations. Uses the current harness's built-in native subagents by default (fresh orchestrator subagent per milestone + read-only Critic/Challenger/Auditor/SuccessAuditor gates), pairs with scripts/pam.mjs for SHA-256 ownership rollback, benchmark anti-cheat scanning, and Excel CSV progress tracking, and keeps external CLIs strictly opt-in.
license: MIT
metadata:
  version: "0.2.0"
---

# Teamwork — Contract-Driven Multi-Milestone Engineering (`/teamwork`)

Use this skill whenever the user invokes `/teamwork` or asks for a disciplined, multi-milestone engineering project with formal acceptance criteria, per-milestone context rotation, file ownership guardrails, and four independent audit gates.

## Execution Policy (Strict Priority)

1. **Always use the current harness's built-in native subagents by default** (ZCode `Agent` + `SendMessage`, Claude Code `Agent`/`Task`, Codex `spawn_agent`, etc.) — zero external CLI auth or MCP server required.
2. **Fresh Subagent Per Milestone (Anti-Context-Rot)**: Every milestone MUST start in a **brand-new built-in native subagent** reading `.teamwork/contract.json` and `.teamwork/PROGRESS.md` fresh (you may resume that milestone's own `agentId` for in-milestone gate repairs, then rotate to a brand-new subagent on the next milestone).
3. **Independent Read-Only Audit Gates**: Every `Critic`, `Challenger`, `Auditor`, and `SuccessAuditor` gate MUST run in a **fresh native read-only subagent** (use `pam-critic`, `pam-challenger`, `pam-auditor` where available).
4. **Never invoke external `claude` or `codex` CLIs unless the user explicitly requests** cross-CLI execution via `node "<PAM>" cross-run --driver claude|codex ...`.

## Step 0: Detect Pro CLI Mode vs Lite Mode

`PAM = <skill_dir>/../../scripts/pam.mjs` (two directories above this `SKILL.md`).
- **Pro CLI Mode (`Node >= 18` + `<PAM>`)**: Use `pam.mjs teamwork init|begin|check|gate|status` for 1ms SHA-256 unauthorized-edit rollback, `benchmark` static anti-cheat scanning, and UTF-8 BOM `progress-summary.csv`.
- **Lite Zero-Dependency Mode (no Node)**: Maintain `.teamwork/contract.json`, `PROGRESS.md`, and UTF-8 BOM `progress-summary.csv` directly with standard file tools and native subagents.

---

## Phase 1: Scoping Interview & Contract Signing (Mandatory)

Follow **"Specify WHAT and HOW TO VERIFY, not HOW TO CODE"**:
1. Ask concise clarifying questions only for genuinely ambiguous points:
   - Core deliverable & measurable acceptance criteria
   - Target workspace directory
   - Integrity mode: `development` (default) | `demo` | `benchmark` (stdlib-only, zero mocks, zero skipped tests)
   - Milestone breakdown (`M1`, `M2`, ...) with `exclusiveFiles` patterns and `verifyCommand` per milestone
2. Present the contract summary and **wait for explicit user approval** before writing code.
3. Persist the signed contract (pipe JSON via `--stdin` or `--config-file` for cross-shell safety):
   ```bash
   node "<PAM>" teamwork init --cwd "<workspace>" --config-file "<contract-input.json>"
   ```
   This initializes `.teamwork/contract.json`, `.teamwork/PROGRESS.md`, and Excel-ready `.teamwork/progress-summary.csv` (UTF-8 BOM).

---

## Phase 2: Milestone Execution & 4 Independent Audit Gates

For each milestone `M_k` in `.teamwork/contract.json`:

1. **Snapshot Baseline & Begin Milestone** (records SHA-256 baseline hashes):
   ```bash
   node "<PAM>" teamwork begin --cwd "<workspace>" --milestone "M1"
   ```
2. **Spawn a Brand-New Native Milestone Subagent**:
   Launch a **fresh built-in native subagent** scoped strictly to `M_k`'s objectives and `exclusiveFiles` (note its `agentId`, and record it via `--session "<agentId>"` if desired). Instruct it NOT to touch files outside `exclusiveFiles` and to make `verifyCommand` pass.
3. **Enforce Ownership + Anti-Cheat Scan + Run Verification**:
   ```bash
   node "<PAM>" teamwork check --cwd "<workspace>" --milestone "M1"
   ```
   This deterministically reverts any unauthorized file modifications/creations/deletions back to exact SHA-256 baseline bytes, runs `development` / `demo` / `benchmark` static anti-cheat checks, and executes `verifyCommand`. If `ok: false`, resume `M_k`'s native subagent (or spawn a targeted repair subagent) to fix violations and re-run `teamwork check` until green.
4. **Run 3 Independent Fresh Read-Only Audit Subagents (`Critic → Challenger → Auditor`)**:
   Each gate returns **`PASS`**, **`REVISE`**, or **`FAIL`**:
   - **Critic** (fresh read-only subagent): Checks contract completeness, interface conformance, and design soundness.
   - **Challenger** (fresh adversarial subagent): Hunts boundary inputs, concurrency hazards, and missing assertions.
   - **Auditor** (fresh ground-truth subagent): Verifies real command execution outputs and zero mocks/skips/shortcuts.
   Record each verdict immediately (use `--summary-file` or `--stdin` if summary contains quotes/backticks):
   ```bash
   node "<PAM>" teamwork gate --cwd "<workspace>" --milestone "M1" --gate Critic --verdict PASS --summary "<concise finding>"
   node "<PAM>" teamwork gate --cwd "<workspace>" --milestone "M1" --gate Challenger --verdict PASS --summary "<concise finding>"
   node "<PAM>" teamwork gate --cwd "<workspace>" --milestone "M1" --gate Auditor --verdict PASS --summary "<concise finding>"
   ```
   If any gate returns `REVISE` or `FAIL`, resume `M_k`'s subagent to address the finding, re-run `teamwork check`, and re-run the failed gate(s) in a fresh audit subagent.
5. **Final Gate — Fresh Native `SuccessAuditor` Subagent**:
   After all milestones pass, run a fresh read-only `SuccessAuditor` subagent against `finalVerifyCommand` and all contract acceptance criteria, then record:
   ```bash
   node "<PAM>" teamwork gate --cwd "<workspace>" --gate SuccessAuditor --verdict PASS --summary "<final verdict>"
   ```
6. Report completion to the user with links to `.teamwork/PROGRESS.md` and `.teamwork/progress-summary.csv`.
