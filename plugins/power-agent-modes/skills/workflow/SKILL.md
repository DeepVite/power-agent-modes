---
name: workflow
description: Run code-orchestrated batch fan-out and staged multi-agent pipelines (/workflow from power-agent-modes, modeled on Antigravity run_workflow). Fan out across many files, modules, PRs, bugs, or review angles in parallel waves or sequential pipelines using built-in native subagents by default, enforce deterministic JSON Schema validation on every item output, and aggregate into Markdown + Excel BOM CSV reports via scripts/pam.mjs (with Lite fallback and opt-in external CLI batch execution).
license: MIT
metadata:
  version: "0.2.0"
---

# Workflow — Structured Fan-Out, Pipeline & Schema Aggregation (`/workflow`)

Use this skill whenever the user invokes `/workflow` or has a task that fans out cleanly across **many independent or staged items** (e.g., 10–50 files, modules, API routes, bugs, PRs, or review angles) and requires **strictly structured JSON outputs** aggregated into a single Markdown + CSV report.

*(Use `/swarm` when 2–6 named peers need open-ended conversation and iterative handoffs; use `/workflow` when the orchestration is a structured map-reduce fan-out or staged pipeline over a list.)*

## Execution Policy (Strict Priority)

1. **Built-In Native Subagents First**: By default, dispatch your harness's **built-in native subagents** in bounded parallel waves (e.g. 4–6 concurrent subagents per wave for `parallel`, or 1-by-1 for `pipeline`) — inheriting your active model, credentials, permissions, and UI with zero MCP server or external CLI login required.
2. **Strict Schema Enforcement**: Define an `outputSchema` upfront and validate every subagent result through `pam.mjs workflow submit` (built-in deterministic JSON Schema checker) before accepting it. Reject/retry malformed items instead of letting broken data pollute the final report.
3. **Never Invoke External `claude`/`codex` CLIs Unless Explicitly Requested**: Only use `pam.mjs workflow run --driver claude|codex` when the user explicitly asks to execute the batch pipeline via an external CLI.

## Step 0: Detect Pro CLI Mode vs Lite Mode

`PAM = <skill_dir>/../../scripts/pam.mjs` (two directories above this `SKILL.md`).
- **Pro CLI Mode (`Node >= 18` + `<PAM>`)**: Follow **Track A** for deterministic batch scheduling, JSON Schema validation, and automated Markdown + UTF-8 BOM CSV aggregation.
- **Lite Zero-Dependency Mode (no Node)**: Follow **Track B** maintaining `.power-agent-modes/workflows/<wf-id>/` directly with standard file tools.

---

## Track A: Native Subagent Map-Reduce + Schema Validator (`scripts/pam.mjs`)

1. **Phase 1 — Discover Items & Initialize Workflow Spec**:
   Enumerate the exact target list (`items`: files, modules, endpoints, or review angles), choose `mode` (`"parallel"` or `"pipeline"`), and define a crisp `outputSchema`. Initialize via `--stdin` or `--spec-file`:
   ```bash
   node "<PAM>" workflow init --cwd "<workspace>" --stdin <<'EOF'
   {
     "title": "API Security & Error-Handling Audit",
     "mode": "parallel",
     "concurrency": 4,
     "promptTemplate": "Audit {{input}} for input validation, auth checks, and swallowed errors. Return strictly valid JSON matching the schema.",
     "outputSchema": {
       "type": "object",
       "required": ["file", "risk", "issues", "summary"],
       "properties": {
         "file": { "type": "string" },
         "risk": { "type": "string", "enum": ["low", "medium", "high"] },
         "issues": { "type": "array", "items": { "type": "string" } },
         "summary": { "type": "string", "minLength": 1 }
       }
     },
     "items": ["src/routes/auth.ts", "src/routes/orders.ts", "src/routes/billing.ts"]
   }
   EOF
   ```
2. **Phase 2 — Pull Waves & Dispatch Native Subagents**:
   Fetch the next batch of pending items (`batch` defaults to `concurrency`, or `1` in `pipeline` mode):
   ```bash
   node "<PAM>" workflow next --cwd "<workspace>" --workflow "<wf-id>"
   ```
   Launch one **built-in native subagent** per item in the batch (in parallel for `parallel` mode; sequentially for `pipeline` mode, passing prior phase outputs into the next item's context when needed). Give each subagent its `prompt` and `outputSchema` and instruct it to return strictly valid JSON.
3. **Validate & Submit Each Item Result**:
   Pipe each returned JSON payload via `--stdin` (PowerShell-safe) into `workflow submit`:
   ```bash
   node "<PAM>" workflow submit --cwd "<workspace>" --workflow "<wf-id>" --item "<itemId>" --session "<agentId>" --stdin <<'EOF'
   {"file":"src/routes/auth.ts","risk":"low","issues":[],"summary":"Validation and error paths verified."}
   EOF
   ```
   - If `accepted: false`, inspect `schemaErrors`, fix/retry that item once (resuming its native `agentId` if supported), or record `--status failed --error "<reason>"` if genuinely unrecoverable.
   - Repeat Steps 2–3 until `remainingPending === 0`.
4. **Phase 3 — Deterministic Aggregation & Delivery**:
   ```bash
   node "<PAM>" workflow aggregate --cwd "<workspace>" --workflow "<wf-id>"
   ```
   Generates three files under `.power-agent-modes/workflows/<wf-id>/`:
   - `report.md` (grouped by phase with structured Markdown tables + failed items list)
   - `results-summary.csv` (UTF-8 BOM Excel-ready flattened table derived from schema properties)
   - `results.json` (full structured JSON array)
   Present the executive summary and clickable links to `report.md` and `results-summary.csv`.

### Opt-In Headless External CLI Execution (Only When User Explicitly Requests)
Only if the user explicitly asks to execute the batch workflow via external `claude` or `codex` CLI:
```bash
node "<PAM>" workflow run --cwd "<workspace>" --workflow "<wf-id>" --driver codex --concurrency 4 --access read-only
```
*(Add `--dry-run` first to preview exact per-item model/sandbox routing.)*

---

## Track B: Lite Zero-Dependency Mode (No Node.js Required)

1. Write `.power-agent-modes/workflows/<wf-id>/spec.json` with your `mode`, `outputSchema`, and `items` list.
2. Dispatch built-in native subagents in waves of 3–5 (`parallel`) or 1-by-1 (`pipeline`), verifying each JSON response includes every required field before saving `items/<itemId>.json`.
3. Synthesize `report.md` and UTF-8 BOM `results-summary.csv` directly with standard file tools.
