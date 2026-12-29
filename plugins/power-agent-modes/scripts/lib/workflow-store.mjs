import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  readJsonFileSync,
  writeCsvWithBomSync,
  writeFileAtomicSync,
} from "./file-store.mjs";
import { extractJsonFromText, resolveModelForRole, runWorkerTurn } from "./worker-driver.mjs";

export function workflowDir(workspaceDir, wfId) {
  const cleanId = String(wfId || "").trim();
  if (!cleanId || /[/\\]|\.\./.test(cleanId)) {
    throw new Error(`Invalid workflow id '${wfId}'.`);
  }
  return path.join(path.resolve(workspaceDir), ".power-agent-modes", "workflows", cleanId);
}

function sanitizeItemId(raw, fallbackIdx) {
  const cleaned = String(raw || `item-${fallbackIdx + 1}`)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 64);
  return cleaned || `item-${fallbackIdx + 1}`;
}

/**
 * Zero-dependency recursive JSON Schema subset validator (covers object, array, string,
 * number, integer, boolean, null, required, properties, items, enum, minLength, minimum, maximum,
 * additionalProperties: false). Gives native subagents strict Antigravity finish(schema) guarantees.
 */
export function validateAgainstSchema(value, schema, atPath = "$") {
  if (!schema || typeof schema !== "object") return [];
  const errors = [];

  if (schema.enum && Array.isArray(schema.enum)) {
    const matched = schema.enum.some((opt) => JSON.stringify(opt) === JSON.stringify(value));
    if (!matched) {
      errors.push(`${atPath}: value ${JSON.stringify(value)} must be one of ${JSON.stringify(schema.enum)}.`);
      return errors;
    }
  }

  if (schema.type) {
    const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
    const matchesOne = allowedTypes.some((t) => {
      if (t === "null") return value === null;
      if (t === "array") return Array.isArray(value);
      if (t === "object") return value !== null && typeof value === "object" && !Array.isArray(value);
      if (t === "integer") return typeof value === "number" && Number.isInteger(value);
      if (t === "number") return typeof value === "number" && Number.isFinite(value);
      if (t === "string") return typeof value === "string";
      if (t === "boolean") return typeof value === "boolean";
      return true;
    });
    if (!matchesOne) {
      errors.push(`${atPath}: expected type ${allowedTypes.join("|")}, got ${value === null ? "null" : Array.isArray(value) ? "array" : typeof value}.`);
      return errors;
    }
  }

  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      errors.push(`${atPath}: string length ${value.length} < minLength ${schema.minLength}.`);
    }
  }

  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      errors.push(`${atPath}: value ${value} < minimum ${schema.minimum}.`);
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      errors.push(`${atPath}: value ${value} > maximum ${schema.maximum}.`);
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      errors.push(`${atPath}: array length ${value.length} < minItems ${schema.minItems}.`);
    }
    if (schema.items && typeof schema.items === "object") {
      for (let i = 0; i < value.length; i++) {
        errors.push(...validateAgainstSchema(value[i], schema.items, `${atPath}[${i}]`));
      }
    }
  }

  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!(reqKey in value) || value[reqKey] === undefined) {
          errors.push(`${atPath}: missing required property '${reqKey}'.`);
        }
      }
    }
    if (schema.properties && typeof schema.properties === "object") {
      for (const [k, subSchema] of Object.entries(schema.properties)) {
        if (k in value && value[k] !== undefined) {
          errors.push(...validateAgainstSchema(value[k], subSchema, `${atPath}.${k}`));
        }
      }
      if (schema.additionalProperties === false) {
        for (const k of Object.keys(value)) {
          if (!(k in schema.properties)) {
            errors.push(`${atPath}: unexpected property '${k}' (additionalProperties is false).`);
          }
        }
      }
    }
  }

  return errors;
}

function interpolateTemplate(template, item) {
  const base = String(template || "Process item {{id}}: {{input}}");
  return base
    .replace(/\{\{\s*id\s*\}\}/g, String(item.id))
    .replace(/\{\{\s*phase\s*\}\}/g, String(item.phase || "default"))
    .replace(/\{\{\s*role\s*\}\}/g, String(item.role || "worker"))
    .replace(/\{\{\s*input\s*\}\}/g, typeof item.input === "string" ? item.input : JSON.stringify(item.input));
}

function loadWorkflowState(workspaceDir, wfId) {
  const dir = workflowDir(workspaceDir, wfId);
  const spec = readJsonFileSync(path.join(dir, "spec.json"), null);
  const state = readJsonFileSync(path.join(dir, "state.json"), null);
  if (!spec || !state) {
    throw new Error(`Workflow '${wfId}' not found at ${dir}. Run 'pam.mjs workflow init' first.`);
  }
  // Reconcile per-item atomic files (`items/<id>.json`) as SSOT so concurrent multi-process
  // `workflow submit` calls never suffer lost updates on `state.json`.
  for (const stItem of state.items) {
    const saved = readJsonFileSync(path.join(dir, "items", `${stItem.id}.json`), null);
    if (saved) {
      if (saved.status) stItem.status = saved.status;
      if (typeof saved.attempts === "number") stItem.attempts = Math.max(stItem.attempts || 0, saved.attempts);
      if (saved.sessionId) stItem.sessionId = saved.sessionId;
      stItem.error = saved.error ?? null;
      if (saved.updatedAt) stItem.updatedAt = saved.updatedAt;
    }
  }
  const allResolved =
    state.items.length > 0 && state.items.every((x) => x.status === "done" || x.status === "failed");
  state.status = allResolved
    ? state.items.some((x) => x.status === "failed")
      ? "completed_with_errors"
      : "completed"
    : "running";
  return { dir, spec, state };
}

function persistWorkflowState(dir, state) {
  state.updatedAt = Date.now();
  writeFileAtomicSync(path.join(dir, "state.json"), JSON.stringify(state, null, 2));
}

export function workflowInit({ workspaceDir, spec }) {
  const root = path.resolve(workspaceDir);
  const wfId = String(spec.workflowId || `wf-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`);
  const title = String(spec.title || wfId).trim();
  const mode = spec.mode === "pipeline" ? "pipeline" : "parallel";
  const concurrency = Math.max(1, Math.min(16, Number(spec.concurrency ?? (mode === "pipeline" ? 1 : 4))));
  const promptTemplate = String(spec.promptTemplate || "Analyze and process: {{input}}");
  const outputSchema = spec.outputSchema && typeof spec.outputSchema === "object" ? spec.outputSchema : null;

  const rawItems = Array.isArray(spec.items) ? spec.items : [];
  if (rawItems.length === 0) {
    throw new Error("Workflow `items` must be a non-empty array (strings or { id, input, phase?, role?, prompt? }).");
  }

  const seenIds = new Set();
  const items = rawItems.map((raw, idx) => {
    const obj = typeof raw === "string" ? { input: raw } : raw && typeof raw === "object" ? raw : { input: String(raw) };
    let id = sanitizeItemId(obj.id || (typeof obj.input === "string" ? path.basename(obj.input) : `item-${idx + 1}`), idx);
    if (seenIds.has(id)) id = `${id}-${idx + 1}`;
    seenIds.add(id);
    const normalized = {
      id,
      index: idx,
      phase: String(obj.phase || spec.defaultPhase || "process"),
      role: String(obj.role || spec.defaultRole || "worker"),
      input: obj.input ?? obj.target ?? id,
      prompt: obj.prompt ? String(obj.prompt) : null,
    };
    normalized.resolvedPrompt = normalized.prompt || interpolateTemplate(promptTemplate, normalized);
    return normalized;
  });

  const dir = workflowDir(root, wfId);
  fs.mkdirSync(path.join(dir, "items"), { recursive: true });

  const cleanSpec = {
    workflowId: wfId,
    title,
    mode,
    concurrency,
    workspaceDir: root,
    promptTemplate,
    outputSchema,
    items,
    createdAt: Date.now(),
  };

  const state = {
    workflowId: wfId,
    title,
    mode,
    status: "running",
    totalItems: items.length,
    items: items.map((it) => ({
      id: it.id,
      phase: it.phase,
      role: it.role,
      status: "pending",
      attempts: 0,
      sessionId: null,
      error: null,
      updatedAt: null,
    })),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  writeFileAtomicSync(path.join(dir, "spec.json"), JSON.stringify(cleanSpec, null, 2));
  persistWorkflowState(dir, state);

  return {
    ok: true,
    workflowId: wfId,
    title,
    mode,
    concurrency,
    totalItems: items.length,
    workflowDir: dir,
    specPath: path.join(dir, "spec.json"),
  };
}

export function workflowNextBatch({ workspaceDir, workflowId, batch = null }) {
  const { spec, state } = loadWorkflowState(workspaceDir, workflowId);
  const limit = spec.mode === "pipeline" ? 1 : Math.max(1, Number(batch || spec.concurrency || 4));
  const pending = state.items.filter((it) => it.status === "pending");
  const slice = pending.slice(0, limit).map((stItem) => {
    const def = spec.items.find((x) => x.id === stItem.id);
    return {
      id: stItem.id,
      phase: stItem.phase,
      role: stItem.role,
      input: def?.input,
      prompt: def?.resolvedPrompt || "",
      outputSchema: spec.outputSchema,
    };
  });

  return {
    ok: true,
    workflowId,
    mode: spec.mode,
    remainingPending: pending.length,
    batchSize: slice.length,
    items: slice,
  };
}

export function workflowSubmitResult({
  workspaceDir,
  workflowId,
  itemId,
  rawOutput,
  status = "done",
  error = null,
  sessionId = null,
}) {
  const { dir, spec, state } = loadWorkflowState(workspaceDir, workflowId);
  const itemState = state.items.find((x) => x.id === itemId);
  if (!itemState) {
    throw new Error(`Unknown item '${itemId}' in workflow '${workflowId}'.`);
  }

  const normStatus = String(status || "done").toLowerCase();
  if (!["done", "failed"].includes(normStatus)) {
    throw new Error(`Invalid item status '${status}'. Expected done or failed.`);
  }

  itemState.attempts = (itemState.attempts || 0) + 1;
  if (sessionId) itemState.sessionId = String(sessionId);

  let parsedOutput = null;
  if (normStatus === "done") {
    if (typeof rawOutput === "string") {
      if (spec.outputSchema) {
        parsedOutput = extractJsonFromText(rawOutput);
        if (parsedOutput === null) {
          try {
            parsedOutput = JSON.parse(rawOutput);
          } catch {
            // keep null -> schema validation will report cleanly
          }
        }
      } else {
        try {
          parsedOutput = JSON.parse(rawOutput);
        } catch {
          parsedOutput = rawOutput;
        }
      }
    } else {
      parsedOutput = rawOutput;
    }

    if (spec.outputSchema) {
      const schemaErrors = validateAgainstSchema(parsedOutput, spec.outputSchema);
      if (schemaErrors.length > 0) {
        itemState.error = `Schema validation failed: ${schemaErrors.join("; ")}`;
        itemState.updatedAt = Date.now();
        writeFileAtomicSync(
          path.join(dir, "items", `${itemId}.json`),
          JSON.stringify(
            {
              id: itemId,
              phase: itemState.phase,
              role: itemState.role,
              status: "pending",
              attempts: itemState.attempts,
              sessionId: itemState.sessionId,
              error: itemState.error,
              output: null,
              updatedAt: itemState.updatedAt,
            },
            null,
            2
          )
        );
        persistWorkflowState(dir, state);
        return {
          ok: false,
          workflowId,
          itemId,
          accepted: false,
          schemaErrors,
          hint: "Fix the JSON output to match spec.outputSchema and re-submit.",
        };
      }
    }
    itemState.status = "done";
    itemState.error = null;
  } else {
    itemState.status = "failed";
    itemState.error = String(error || "Marked failed");
  }

  itemState.updatedAt = Date.now();
  const record = {
    id: itemId,
    phase: itemState.phase,
    role: itemState.role,
    status: itemState.status,
    attempts: itemState.attempts,
    sessionId: itemState.sessionId,
    error: itemState.error,
    output: parsedOutput,
    updatedAt: itemState.updatedAt,
  };
  writeFileAtomicSync(path.join(dir, "items", `${itemId}.json`), JSON.stringify(record, null, 2));

  const allResolved = state.items.every((x) => x.status === "done" || x.status === "failed");
  if (allResolved) {
    state.status = state.items.some((x) => x.status === "failed") ? "completed_with_errors" : "completed";
  }
  persistWorkflowState(dir, state);

  return {
    ok: true,
    workflowId,
    itemId,
    accepted: true,
    status: itemState.status,
    workflowStatus: state.status,
    output: parsedOutput,
  };
}

export function workflowStatus({ workspaceDir, workflowId }) {
  const { dir, spec, state } = loadWorkflowState(workspaceDir, workflowId);
  const done = state.items.filter((x) => x.status === "done").length;
  const failed = state.items.filter((x) => x.status === "failed").length;
  const pending = state.items.filter((x) => x.status === "pending").length;
  return {
    ok: true,
    workflowId,
    title: spec.title,
    mode: spec.mode,
    status: state.status,
    totalItems: state.items.length,
    done,
    failed,
    pending,
    percent: state.items.length ? Math.round(((done + failed) / state.items.length) * 100) : 100,
    reportPath: path.join(dir, "report.md"),
    csvPath: path.join(dir, "results-summary.csv"),
    items: state.items,
  };
}

function stringifyCell(val) {
  if (val === null || val === undefined) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") return String(val);
  return JSON.stringify(val);
}

/**
 * Deterministically aggregate all submitted item outputs into:
 * - results.json (structured array)
 * - results-summary.csv (Excel-ready UTF-8 BOM flattened table)
 * - report.md (human-readable Markdown report grouped by phase)
 */
export function workflowAggregate({ workspaceDir, workflowId }) {
  const { dir, spec, state } = loadWorkflowState(workspaceDir, workflowId);
  const itemRecords = state.items.map((stItem) => {
    const def = spec.items.find((x) => x.id === stItem.id);
    const saved = readJsonFileSync(path.join(dir, "items", `${stItem.id}.json`), null);
    return {
      id: stItem.id,
      phase: stItem.phase,
      role: stItem.role,
      input: def?.input ?? stItem.id,
      status: stItem.status,
      attempts: stItem.attempts,
      error: stItem.error,
      output: saved?.output ?? null,
    };
  });

  // Derive flattened CSV columns from schema properties or observed object keys
  const extraKeysSet = new Set();
  if (spec.outputSchema?.properties && typeof spec.outputSchema.properties === "object") {
    for (const k of Object.keys(spec.outputSchema.properties)) extraKeysSet.add(k);
  }
  for (const r of itemRecords) {
    if (r.output && typeof r.output === "object" && !Array.isArray(r.output)) {
      for (const k of Object.keys(r.output)) extraKeysSet.add(k);
    }
  }
  const extraKeys = [...extraKeysSet];
  const hasObjectOutputs = extraKeys.length > 0;

  const csvHeaders = [
    "item_id",
    "phase",
    "role",
    "status",
    "input",
    ...(hasObjectOutputs ? extraKeys : ["output"]),
    "error",
  ];
  const csvRows = itemRecords.map((r) => [
    r.id,
    r.phase,
    r.role,
    r.status,
    stringifyCell(r.input),
    ...(hasObjectOutputs
      ? extraKeys.map((k) =>
          r.output && typeof r.output === "object" && !Array.isArray(r.output) ? stringifyCell(r.output[k]) : ""
        )
      : [stringifyCell(r.output)]),
    r.error || "",
  ]);

  const csvPath = path.join(dir, "results-summary.csv");
  writeCsvWithBomSync(csvPath, csvHeaders, csvRows);

  const resultsPath = path.join(dir, "results.json");
  writeFileAtomicSync(
    resultsPath,
    JSON.stringify(
      {
        workflowId,
        title: spec.title,
        mode: spec.mode,
        status: state.status,
        generatedAt: new Date().toISOString(),
        summary: {
          total: itemRecords.length,
          done: itemRecords.filter((x) => x.status === "done").length,
          failed: itemRecords.filter((x) => x.status === "failed").length,
          pending: itemRecords.filter((x) => x.status === "pending").length,
        },
        items: itemRecords,
      },
      null,
      2
    )
  );

  // Build Markdown report grouped by phase
  const phases = [...new Set(itemRecords.map((r) => r.phase))];
  const doneCnt = itemRecords.filter((x) => x.status === "done").length;
  const failCnt = itemRecords.filter((x) => x.status === "failed").length;
  const pendCnt = itemRecords.filter((x) => x.status === "pending").length;
  const md = [
    `# Workflow Report — ${spec.title}`,
    "",
    `- **Workflow ID**: \`${workflowId}\``,
    `- **Mode**: \`${spec.mode}\` (concurrency: ${spec.concurrency})`,
    `- **Status**: \`${state.status}\``,
    `- **Progress**: ${doneCnt} done / ${failCnt} failed / ${pendCnt} pending (${itemRecords.length} total)`,
    `- **CSV Export**: \`results-summary.csv\` (UTF-8 BOM)`,
    "",
  ];

  for (const ph of phases) {
    const group = itemRecords.filter((r) => r.phase === ph);
    md.push(`## Phase: ${ph} (${group.filter((x) => x.status === "done").length}/${group.length})`, "");
    const cols = hasObjectOutputs ? ["Item", "Status", ...extraKeys.slice(0, 6)] : ["Item", "Status", "Output"];
    md.push(`| ${cols.join(" | ")} |`, `| ${cols.map(() => ":---").join(" | ")} |`);
    for (const r of group) {
      const vals = hasObjectOutputs
        ? [
            `\`${r.id}\``,
            `\`${r.status}\``,
            ...extraKeys.slice(0, 6).map((k) =>
              r.output && typeof r.output === "object" && !Array.isArray(r.output)
                ? stringifyCell(r.output[k]).replace(/\|/g, "\\|").replace(/\r?\n/g, " ").slice(0, 120)
                : ""
            ),
          ]
        : [
            `\`${r.id}\``,
            `\`${r.status}\``,
            stringifyCell(r.output).replace(/\|/g, "\\|").replace(/\r?\n/g, " ").slice(0, 160),
          ];
      md.push(`| ${vals.join(" | ")} |`);
    }
    md.push("");
  }

  const failedItems = itemRecords.filter((r) => r.status === "failed");
  if (failedItems.length > 0) {
    md.push("## Failed Items", "");
    for (const f of failedItems) {
      md.push(`- \`${f.id}\`: ${f.error || "failed"}`);
    }
    md.push("");
  }

  const reportPath = path.join(dir, "report.md");
  writeFileAtomicSync(reportPath, md.join("\n"));

  return {
    ok: true,
    workflowId,
    status: state.status,
    total: itemRecords.length,
    done: doneCnt,
    failed: failCnt,
    pending: pendCnt,
    reportPath,
    csvPath,
    resultsPath,
  };
}

/**
 * Strictly opt-in headless external CLI runner for `/workflow` (invoked ONLY when the user
 * explicitly requests running the fan-out/pipeline through external `claude` or `codex` CLI).
 */
export async function workflowRunExternal({
  workspaceDir,
  workflowId,
  driver,
  concurrency = null,
  model = null,
  accessMode = "read-only",
  timeoutSec = 180,
  dryRun = false,
}) {
  const { spec, state } = loadWorkflowState(workspaceDir, workflowId);
  const maxConc = spec.mode === "pipeline" ? 1 : Math.max(1, Number(concurrency || spec.concurrency || 4));
  const pendingDefs = state.items
    .filter((st) => st.status === "pending")
    .map((st) => spec.items.find((x) => x.id === st.id))
    .filter(Boolean);

  if (dryRun) {
    const plan = pendingDefs.map((item) => ({
      id: item.id,
      phase: item.phase,
      role: item.role,
      driver,
      accessMode,
      model: resolveModelForRole({ role: item.role, explicitModel: model || undefined }) || "default",
    }));
    return {
      ok: true,
      dryRun: true,
      workflowId,
      mode: spec.mode,
      concurrency: maxConc,
      pendingCount: plan.length,
      plan,
    };
  }

  const queue = [...pendingDefs];
  const workerLoop = async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) break;
      const itemModel = resolveModelForRole({
        role: item.role,
        explicitModel: model || undefined,
      });
      const turn = await runWorkerTurn({
        driver,
        cwd: spec.workspaceDir,
        prompt: item.resolvedPrompt,
        role: item.role,
        model: itemModel,
        accessMode,
        jsonSchema: spec.outputSchema || undefined,
        ephemeral: true,
        timeoutMs: Number(timeoutSec || 180) * 1000,
      });

      if (turn.isError) {
        workflowSubmitResult({
          workspaceDir,
          workflowId,
          itemId: item.id,
          status: "failed",
          error: turn.stderr || `exitCode ${turn.exitCode}`,
          sessionId: turn.sessionId,
        });
      } else {
        const res = workflowSubmitResult({
          workspaceDir,
          workflowId,
          itemId: item.id,
          rawOutput: turn.structured ?? turn.text,
          status: "done",
          sessionId: turn.sessionId,
        });
        if (!res.accepted) {
          workflowSubmitResult({
            workspaceDir,
            workflowId,
            itemId: item.id,
            status: "failed",
            error: (res.schemaErrors || []).join("; "),
            sessionId: turn.sessionId,
          });
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(maxConc, Math.max(1, pendingDefs.length)) }, () => workerLoop()));
  return workflowAggregate({ workspaceDir, workflowId });
}
