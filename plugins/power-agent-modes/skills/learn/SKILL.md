---
name: learn
description: Distill user corrections, hard-won debugging insights, and recurring setup rules into durable project rules or memory files (/learn from power-agent-modes). Auto-detects AGENTS.md, CLAUDE.md, project-memory/MEMORY.md, or local skills, scans for duplicate or conflicting rules before writing, records idempotent slug-marked entries + Excel BOM CSV audit logs via scripts/pam.mjs on Node 18+, and falls back cleanly to Zero-Dependency Lite mode without Node.
license: MIT
metadata:
  version: "0.2.0"
---

# Learn — Session-to-Rule Distillation (`/learn`)

Use this skill whenever the user invokes `/learn`, corrects the agent ("don't do X again", "always use Y"), or finishes resolving a non-obvious environment/engineering pitfall and wants future sessions to remember the rule automatically.

## Core Principles

1. **Distill, Never Dump**: Turn the conversation lesson into a sharp **1–3 bullet durable rule** (`When <trigger/symptom> → Do <exact action / avoid anti-pattern> + Why`). Never paste chat logs, transient task progress, secrets, API keys, or machine-specific temp paths.
2. **Route to the Repo's Real Rule Home**: Detect existing `AGENTS.md`, `CLAUDE.md`, `project-memory/MEMORY.md`, `.github/copilot-instructions.md`, or local skills first instead of spawning duplicate rule files. (If the repo uses `project-memory/MEMORY.md` with its own memory protocol, respect that workflow instead of duplicating into `AGENTS.md`.)
3. **Update Conflicts Instead of Appending Contradictions**: Always scan existing rules for overlapping keywords before writing. Replace or tighten stale rules in place.
4. **Confirm Before Mutating Shared Rule Files**: Present the distilled rule, target file, and any detected overlap, and wait for user approval before writing—unless the user already explicitly specified the rule and target file and asked to write immediately.

## Step 0: Detect Pro CLI Mode vs Lite Mode

`PAM = <skill_dir>/../../scripts/pam.mjs` (two directories above this `SKILL.md`).
- **Pro CLI Mode (`Node >= 18` + `<PAM>`)**: Follow **Track A** for deterministic target detection, conflict scanning, idempotent slug upsert (`<!-- pam-learn:<slug>:start/end -->`), and UTF-8 BOM `.power-agent-modes/lessons/lessons-log.csv`.
- **Lite Zero-Dependency Mode (no Node)**: Follow **Track B** with standard file tools.

---

## Track A: Pro CLI Mode (`scripts/pam.mjs`)

1. **Detect Existing Rule & Skill Targets**:
   ```bash
   node "<PAM>" learn detect --cwd "<workspace>"
   ```
   Review `existingTargets`, `localSkills`, and `recommendedTarget`.
2. **Check for Duplicates or Conflicting Rules**:
   ```bash
   node "<PAM>" learn check --cwd "<workspace>" --slug "<short-slug>" --keywords "keyword1,keyword2"
   ```
   Inspect any matching lines in `matches` so you know whether to update an existing rule or add a fresh entry.
3. **Draft & Confirm with the User**:
   Show a compact preview (target file + `When` / `Rule` / `Why`). You can run `--dry-run` first if helpful.
4. **Persist Idempotently (Shell-Safe via `--stdin` or `--rule-file`)**:
   ```bash
   node "<PAM>" learn record --cwd "<workspace>" --target "AGENTS.md" --slug "powershell-no-and-and" --title "Windows PowerShell 5.1 command chaining" --trigger "Running multi-step commands in Windows PowerShell 5.1" --why "PowerShell 5.1 rejects bash && syntax" --stdin <<'EOF'
   Use `;` with `$ErrorActionPreference = 'Stop'` or check `$LASTEXITCODE` instead of `&&`.
   EOF
   ```
   - Re-running with the same `--slug` updates the existing `<!-- pam-learn:<slug>:start/end -->` block cleanly in place instead of duplicating it.
   - Automatically records a companion Markdown copy under `.power-agent-modes/lessons/<slug>.md` and refreshes `.power-agent-modes/lessons/lessons-log.csv` (UTF-8 BOM).
5. **Audit Recorded Lessons Anytime**:
   ```bash
   node "<PAM>" learn list --cwd "<workspace>"
   ```

---

## Track B: Lite Zero-Dependency Mode (No Node.js Required)

1. Check whether `AGENTS.md`, `CLAUDE.md`, or `project-memory/MEMORY.md` already exists in the workspace using standard file search/read tools.
2. Search the target file for related keywords to avoid duplicating or contradicting existing guidance.
3. Present your distilled 1–3 bullet rule (`When` / `Rule` / `Why`) and target file to the user for approval.
4. Insert or update the rule cleanly under `## Learned Rules` using standard file editing tools.
