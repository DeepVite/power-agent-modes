---
name: boost
description: Activate multi-agent adversarial deep reasoning (/boost from power-agent-modes) for hard bugs, race conditions, algorithmic optimization, tightly coupled refactors, and deep root-cause investigations. Uses the current harness's built-in native subagents by default (no external CLI login or MCP server required), with optional scripts/pam.mjs SHA-256 guards and opt-in external CLI cross-review.
license: MIT
metadata:
  version: "0.2.0"
---

# Boost — Adversarial Deep Reasoning & Bug-Hunting (`/boost`)

Use this skill whenever the user invokes `/boost` or faces a stubborn defect, subtle concurrency bug, tricky algorithmic edge case, or tightly coupled refactor that requires independent red-blue adversarial verification.

## Execution Policy (Strict Priority)

1. **Always use the current harness's built-in native subagents by default** (ZCode `Agent` + `SendMessage`, Claude Code `Agent`/`Task` + `resume`, Codex `spawn_agent` + `send_input`, etc.) — zero external CLI auth or MCP server needed.
2. **Never invoke external `claude` or `codex` CLI processes unless the user explicitly asks** for cross-CLI adversarial challenge (e.g., "let Codex challenge Claude"). When explicitly requested, invoke `node "<PAM>" cross-run --driver claude|codex ...` directly via shell.
3. **True Fresh-Context Adversarial Isolation**: Every Challenger pass MUST run in a **brand-new native subagent** (or prebuilt `pam-challenger` agent where available) that never saw DeepCoder's private reasoning chain — only the problem statement, workspace files/diff, and test commands.

## Step 0: Detect Optional CLI Helper (`PAM`)

`PAM = <skill_dir>/../../scripts/pam.mjs` (two directories above this `SKILL.md`).
- If `<PAM>` exists and `node -v` is **Node 18+**, use `pam.mjs guard snapshot|enforce|scan` for deterministic file-boundary and integrity checks.
- If `node` is unavailable, skip `pam.mjs` seamlessly and run the exact same native red-blue loop with standard tools.

---

## Standard Workflow (Native Red-Blue Loop)

### 1. Pass 1 — DeepCoder Native Subagent (Red Team · Root Cause & Fix)
- Optional baseline snapshot: `node "<PAM>" guard snapshot --cwd "<workspace>" --out "<workspace>/.power-agent-modes/snapshots/boost-base.json"`.
- Launch a **built-in native subagent** (DeepCoder) and note its `agentId`:
  1. Diagnose the true root cause in code (no symptom-masking band-aids).
  2. Implement the fix/refactor cleanly and add targeted regression + stress tests.
  3. Run the verification test suite and return modified files + exact command output.

### 2. Pass 2 — Fresh Isolated Challenger Native Subagent (Blue Team · Break It!)
- Launch a **completely separate, fresh built-in native subagent** (never resume DeepCoder for Challenger, and do NOT paste DeepCoder's self-justifications). Instruct it NOT to modify production source files and to actively try to **break** Pass 1:
  - Boundary inputs (`0`, negative, empty, `NaN`, `Infinity`, `Number.MAX_SAFE_INTEGER`, clock skew, unicode, null/undefined).
  - Concurrency races, lock ordering, re-entrancy, resource leaks, error swallowing, silent truncation.
  - Weak assertions or mocked-away logic.
- Challenger must return **`CLEAN`** or **`ISSUES_FOUND`** with concrete reproducer inputs / failing test cases.

### 3. Pass 3 — Resume DeepCoder for Targeted Repair & Re-Verify (Up to 2 Rounds)
- If Challenger returns **`ISSUES_FOUND`**:
  - Resume the sleeping Pass 1 DeepCoder subagent via its `agentId` (`SendMessage` in ZCode, `Agent` `resume` in Claude Code, `send_input` in Codex; or spawn a targeted repair subagent if resume is unsupported) with Challenger's exact reproducers.
  - Permanently add those reproducers to the regression test suite and re-run tests until green.
  - Dispatch a fresh Challenger spot-check to confirm **`CLEAN`**.
- Optional integrity scan: `node "<PAM>" guard scan --cwd "<workspace>" --mode development`.

### 4. Final Independent Spot-Check (Main Agent)
- Inspect `git diff` yourself, run the verification command directly in the workspace to confirm exit code `0`, and report: root cause, flaws Challenger exposed and hardened, and verified test output.

---

## Opt-In External Cross-CLI Challenge (Only When User Explicitly Requests)

Only if the user explicitly asks to challenge with an external CLI (`codex` or `claude`), pipe the prompt via `--stdin` (or `--prompt-file`) to avoid shell quote/backtick mangling:
```bash
node "<PAM>" cross-run --driver codex --cwd "<workspace>" --role challenger --access verify --stdin <<'EOF'
Try to break the current implementation and run verification tests without editing source files. Return CLEAN or ISSUES_FOUND with exact reproducers.
EOF
```
Feed any concrete reproducers back into Pass 3 and re-verify locally.
