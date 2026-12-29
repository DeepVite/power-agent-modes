import { spawn, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CLI_CACHE = new Map();

/**
 * Resolve executable invocation for `claude` or `codex` without unsafe shell argument splitting.
 * On Windows, locates underlying Node JS entrypoints in npm global node_modules when possible
 * so `process.execPath` can invoke them directly with `shell: false`.
 */
export function resolveCliRuntime(driver) {
  if (CLI_CACHE.has(driver)) return CLI_CACHE.get(driver);

  const isWin = process.platform === "win32";
  if (isWin) {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    if (driver === "codex") {
      if (process.env.CODEX_CLI_PATH && fs.existsSync(process.env.CODEX_CLI_PATH)) {
        const res = { command: process.env.CODEX_CLI_PATH, prefixArgs: [], shell: false };
        CLI_CACHE.set(driver, res);
        return res;
      }
      const pkgPath = path.join(appData, "npm", "node_modules", "@openai", "codex", "package.json");
      if (fs.existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
          const relBin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.codex;
          if (relBin) {
            const entry = path.resolve(path.dirname(pkgPath), relBin);
            if (fs.existsSync(entry)) {
              const isJs = /\.(?:m|c)?js$/i.test(entry);
              const res = isJs
                ? { command: process.execPath, prefixArgs: [entry], shell: false }
                : { command: entry, prefixArgs: [], shell: false };
              CLI_CACHE.set(driver, res);
              return res;
            }
          }
        } catch {
          // fall through to where.exe lookup
        }
      }
    }

    if (driver === "claude") {
      const pkgPath = path.join(appData, "npm", "node_modules", "@anthropic-ai", "claude-code", "package.json");
      if (fs.existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
          const relBin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.claude;
          if (relBin) {
            const entry = path.resolve(path.dirname(pkgPath), relBin);
            if (fs.existsSync(entry)) {
              const isJs = /\.(?:m|c)?js$/i.test(entry);
              const res = isJs
                ? { command: process.execPath, prefixArgs: [entry], shell: false }
                : { command: entry, prefixArgs: [], shell: false };
              CLI_CACHE.set(driver, res);
              return res;
            }
          }
        } catch {
          // fall through
        }
      }
    }

    try {
      const lines = execFileSync("where.exe", [driver], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
        .trim()
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const exe = lines.find((p) => p.toLowerCase().endsWith(".exe"));
      if (exe) {
        const res = { command: exe, prefixArgs: [], shell: false };
        CLI_CACHE.set(driver, res);
        return res;
      }
      const cmd = lines.find((p) => p.toLowerCase().endsWith(".cmd") || p.toLowerCase().endsWith(".bat"));
      if (cmd) {
        const res = { command: cmd, prefixArgs: [], shell: true };
        CLI_CACHE.set(driver, res);
        return res;
      }
    } catch {
      return null;
    }
  } else {
    try {
      const bin = execFileSync("which", [driver], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
      if (bin) {
        const res = { command: bin, prefixArgs: [], shell: false };
        CLI_CACHE.set(driver, res);
        return res;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function isDriverAvailable(driver) {
  return Boolean(resolveCliRuntime(driver));
}

/**
 * Detect active host harness (Decision 3A: follow current host by default).
 */
export function detectHostDriver(env = process.env) {
  const forced = env.PAM_DEFAULT_DRIVER?.toLowerCase();
  if (forced === "claude" || forced === "codex") return forced;

  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT || env.CLAUDE_PLUGIN_ROOT) {
    if (isDriverAvailable("claude")) return "claude";
  }
  if (env.CODEX_HOME || env.CODEX_CLI_PATH || env.CODEX_SANDBOX || env.CODEX_THREAD_ID) {
    if (isDriverAvailable("codex")) return "codex";
  }
  if (isDriverAvailable("claude")) return "claude";
  if (isDriverAvailable("codex")) return "codex";
  throw new Error("Neither `claude` nor `codex` CLI was found on PATH.");
}

export function pickVerifierDriver({ primaryDriver, explicitDriver, crossVerify = false }) {
  if (explicitDriver === "claude" || explicitDriver === "codex") {
    if (!isDriverAvailable(explicitDriver)) {
      throw new Error(`Requested driver '${explicitDriver}' is not installed on PATH.`);
    }
    return explicitDriver;
  }
  if (crossVerify) {
    const opposite = primaryDriver === "claude" ? "codex" : "claude";
    if (isDriverAvailable(opposite)) return opposite;
  }
  return primaryDriver;
}

const HEAVY_ROLES = new Set([
  "challenger",
  "verifier",
  "critic",
  "auditor",
  "success-auditor",
  "orchestrator",
  "investigator",
]);

export function resolveModelForRole({ role = "worker", explicitModel, env = process.env }) {
  if (explicitModel) return explicitModel;
  const isHeavy = HEAVY_ROLES.has(role);
  if (isHeavy && env.PAM_HEAVY_MODEL) return env.PAM_HEAVY_MODEL;
  if (!isHeavy && env.PAM_FAST_MODEL) return env.PAM_FAST_MODEL;

  const usingDeepSeek =
    Boolean(env.DEEPSEEK_API_KEY) ||
    (env.ANTHROPIC_BASE_URL && env.ANTHROPIC_BASE_URL.includes("deepseek.com"));

  if (usingDeepSeek) {
    return isHeavy
      ? env.PAM_DEEPSEEK_HEAVY_MODEL || "deepseek-reasoner"
      : env.PAM_DEEPSEEK_FAST_MODEL || "deepseek-chat";
  }
  return undefined;
}

function isLikelyJsonSchemaEcho(obj) {
  return Boolean(
    obj &&
      typeof obj === "object" &&
      !Array.isArray(obj) &&
      obj.type === "object" &&
      obj.properties &&
      typeof obj.properties === "object" &&
      !("verdict" in obj)
  );
}

export function extractJsonFromText(text) {
  if (!text || typeof text !== "string") return null;
  const trimmed = text.trim();
  try {
    const direct = JSON.parse(trimmed);
    if (!isLikelyJsonSchemaEcho(direct)) return direct;
  } catch {
    // Try fenced ```json ... ``` blocks from LAST to FIRST
  }
  const fenceMatches = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].reverse();
  for (const m of fenceMatches) {
    try {
      const candidate = JSON.parse(m[1].trim());
      if (!isLikelyJsonSchemaEcho(candidate)) return candidate;
    } catch {
      // keep scanning earlier fences
    }
  }

  // Scan balanced {...} top-level candidates from end of text backwards
  const closingIndices = [];
  for (let i = trimmed.length - 1; i >= 0; i--) {
    if (trimmed[i] === "}") closingIndices.push(i);
  }
  for (const endIdx of closingIndices.slice(0, 12)) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = endIdx; i >= 0; i--) {
      const ch = trimmed[i];
      if (inStr) {
        if (ch === '"' && (i === 0 || trimmed[i - 1] !== "\\")) inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        continue;
      }
      if (ch === "}") depth++;
      else if (ch === "{") {
        depth--;
        if (depth === 0) {
          try {
            const candidate = JSON.parse(trimmed.slice(i, endIdx + 1));
            if (!isLikelyJsonSchemaEcho(candidate)) return candidate;
          } catch {
            // keep scanning
          }
          break;
        }
      }
    }
  }
  return null;
}

function buildChildEnv(driver, extraEnv = {}) {
  const childEnv = { ...process.env, ...extraEnv };
  // Prevent nested Claude Code session guard rejections
  delete childEnv.CLAUDECODE;
  delete childEnv.CLAUDE_CODE_ENTRYPOINT;

  if (childEnv.DEEPSEEK_API_KEY) {
    if (driver === "claude") {
      childEnv.ANTHROPIC_BASE_URL = childEnv.ANTHROPIC_BASE_URL || "https://api.deepseek.com/anthropic";
      childEnv.ANTHROPIC_API_KEY = childEnv.ANTHROPIC_API_KEY || childEnv.DEEPSEEK_API_KEY;
    } else if (driver === "codex") {
      childEnv.OPENAI_API_KEY = childEnv.OPENAI_API_KEY || childEnv.DEEPSEEK_API_KEY;
    }
  }
  return childEnv;
}

function quoteCmdArgForWindowsShell(arg) {
  if (!/[\s"&|<>^()]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
}

/**
 * Execute one non-interactive worker turn against `claude` or `codex`, delivering the full prompt
 * over `stdin` so large diffs never hit Windows 8191-char limits or shell word-splitting bugs.
 *
 * @param {object} opts
 * @param {"claude"|"codex"} [opts.driver]
 * @param {string} opts.prompt
 * @param {string} opts.cwd
 * @param {"read-only"|"verify"|"write"} [opts.accessMode="write"]
 * @param {string} [opts.role="worker"]
 * @param {string} [opts.model]
 * @param {string} [opts.sessionId] - Resume an existing persistent worker conversation
 * @param {boolean} [opts.ephemeral=false] - Skip saving session when one-shot
 * @param {object} [opts.jsonSchema] - Optional JSON Schema for structured response
 * @param {object} [opts.extraEnv]
 * @param {number} [opts.timeoutMs=300000]
 */
export async function runWorkerTurn(opts) {
  const driver = opts.driver || (opts.dryRun ? "claude" : detectHostDriver());
  const detectedRuntime = resolveCliRuntime(driver);
  if (!detectedRuntime && !opts.dryRun) {
    throw new Error(`CLI executable for driver '${driver}' not found.`);
  }
  const runtime = detectedRuntime || { command: driver, prefixArgs: [], shell: false };

  const cwd = path.resolve(opts.cwd || process.cwd());
  const accessMode = opts.accessMode || (opts.readOnly ? "read-only" : "write");
  const childEnv = buildChildEnv(driver, opts.extraEnv);
  const model = resolveModelForRole({
    role: opts.role || "worker",
    explicitModel: opts.model,
    env: childEnv,
  });
  const timeoutMs = opts.timeoutMs ?? 300_000;
  const startedAt = Date.now();

  let promptPayload = opts.prompt;
  if (opts.jsonSchema) {
    const requiredKeys = Array.isArray(opts.jsonSchema.required)
      ? opts.jsonSchema.required.join(", ")
      : Object.keys(opts.jsonSchema.properties || {}).join(", ");
    promptPayload +=
      `\n\nIMPORTANT: Return your final answer strictly as a single valid JSON instance object with keys [${requiredKeys}] (do NOT echo the JSON Schema definition itself, and include no prose outside JSON). Schema reference:\n` +
      JSON.stringify(opts.jsonSchema);
  }

  const args = [...runtime.prefixArgs];
  let tempSchemaFile = null;
  let assignedSessionId = opts.sessionId || null;

  try {
    if (driver === "claude") {
      args.push("-p", "--output-format", "json");
      // Only enable --bare when ANTHROPIC_API_KEY is explicitly available (preserves OAuth keychain otherwise)
      const useBare =
        opts.lean !== false &&
        Boolean(childEnv.ANTHROPIC_API_KEY) &&
        childEnv.PAM_CLAUDE_BARE !== "0";
      if (useBare) args.push("--bare");

      if (opts.sessionId) {
        args.push("--resume", opts.sessionId);
      } else if (opts.ephemeral) {
        args.push("--no-session-persistence");
      } else {
        assignedSessionId = crypto.randomUUID();
        args.push("--session-id", assignedSessionId);
      }

      if (model) args.push("--model", model);

      if (accessMode === "read-only") {
        args.push(
          "--tools",
          "Read,Grep,Glob",
          "--disallowedTools",
          "Write,Edit,Bash",
          "--permission-prompts",
          "none"
        );
      } else if (accessMode === "verify") {
        args.push(
          "--tools",
          "Read,Grep,Glob,Bash",
          "--disallowedTools",
          "Write,Edit",
          "--allowedTools",
          "Read,Grep,Glob,Bash",
          "--permission-mode",
          "bypassPermissions"
        );
      } else {
        args.push(
          "--permission-mode",
          "bypassPermissions",
          "--allowedTools",
          "Read,Write,Edit,Grep,Glob,Bash"
        );
      }
    } else if (driver === "codex") {
      args.push("exec");
      if (opts.sessionId) {
        args.push("resume");
      }
      args.push("--skip-git-repo-check", "--json");

      if (!opts.sessionId) {
        args.push("-C", cwd);
        const sandbox = accessMode === "write" ? "workspace-write" : "read-only";
        args.push("-s", sandbox);
      }

      if (opts.ephemeral && !opts.sessionId) {
        args.push("--ephemeral");
      }

      if (childEnv.DEEPSEEK_API_KEY || childEnv.PAM_CODEX_PROVIDER === "deepseek") {
        args.push(
          "-c",
          'model_provider="deepseek"',
          "-c",
          'model_providers.deepseek.name="DeepSeek"',
          "-c",
          `model_providers.deepseek.base_url="${childEnv.PAM_DEEPSEEK_BASE_URL || "https://api.deepseek.com"}"`,
          "-c",
          'model_providers.deepseek.env_key="OPENAI_API_KEY"',
          "-c",
          'model_providers.deepseek.wire_api="responses"'
        );
      }

      if (model) args.push("-m", model);

      if (opts.jsonSchema && opts.useNativeCodexSchema) {
        tempSchemaFile = path.join(os.tmpdir(), `pam-schema-${crypto.randomUUID()}.json`);
        fs.writeFileSync(tempSchemaFile, JSON.stringify(opts.jsonSchema), "utf8");
        args.push("--output-schema", tempSchemaFile);
      }

      if (opts.sessionId) {
        args.push(opts.sessionId);
      }
      // Read prompt from stdin
      args.push("-");
    }

    const spawnArgs = runtime.shell ? args.map(quoteCmdArgForWindowsShell) : args;

    if (opts.dryRun) {
      return {
        ok: true,
        dryRun: true,
        driver,
        accessMode,
        model: model || "default",
        sessionId: assignedSessionId,
        foundOnPath: Boolean(detectedRuntime),
        command: runtime.command,
        args: spawnArgs,
        cwd,
      };
    }

    const rawResult = await new Promise((resolve, reject) => {
      const child = spawn(runtime.command, spawnArgs, {
        cwd,
        env: childEnv,
        shell: runtime.shell,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });

      const outChunks = [];
      const errChunks = [];
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        if (process.platform === "win32" && child.pid) {
          try {
            execFileSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], {
              stdio: "ignore",
              windowsHide: true,
            });
          } catch {
            child.kill("SIGTERM");
          }
        } else {
          child.kill("SIGTERM");
          setTimeout(() => {
            try {
              child.kill("SIGKILL");
            } catch {
              // already exited
            }
          }, 2000).unref();
        }
      }, timeoutMs);

      child.stdout.on("data", (chunk) => outChunks.push(chunk));
      child.stderr.on("data", (chunk) => errChunks.push(chunk));
      child.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({
          exitCode: code ?? (timedOut ? 124 : 1),
          timedOut,
          stdout: Buffer.concat(outChunks).toString("utf8"),
          stderr: Buffer.concat(errChunks).toString("utf8"),
        });
      });

      child.stdin.on("error", () => {
        // Ignore EPIPE if child exits early
      });
      child.stdin.end(promptPayload, "utf8");
    });

    const durationMs = Date.now() - startedAt;

    if (driver === "claude") {
      const parsed = extractJsonFromText(rawResult.stdout);
      const text =
        typeof parsed?.result === "string"
          ? parsed.result
          : parsed?.structured_output
            ? JSON.stringify(parsed.structured_output)
            : rawResult.stdout.trim();
      const sessionId = parsed?.session_id || assignedSessionId;
      const structured =
        parsed?.structured_output || (opts.jsonSchema ? extractJsonFromText(text) : null);
      return {
        driver,
        model: model || "default",
        sessionId,
        text,
        structured,
        isError: Boolean(parsed?.is_error) || (rawResult.exitCode !== 0 && !text),
        exitCode: rawResult.exitCode,
        timedOut: rawResult.timedOut,
        durationMs,
        usage: parsed?.usage || null,
        stderr: rawResult.stderr.slice(0, 2000),
      };
    }

    // Parse Codex JSONL event stream
    let threadId = assignedSessionId;
    const messages = [];
    let usage = null;
    for (const line of rawResult.stdout.split(/\r?\n/)) {
      const s = line.trim();
      if (!s.startsWith("{")) continue;
      try {
        const evt = JSON.parse(s);
        if (evt.type === "thread.started" && evt.thread_id) {
          threadId = evt.thread_id;
        } else if (evt.type === "item.completed" && evt.item?.type === "agent_message") {
          if (typeof evt.item.text === "string") messages.push(evt.item.text);
        } else if (evt.type === "turn.completed" && evt.usage) {
          usage = evt.usage;
        }
      } catch {
        // skip malformed line
      }
    }

    const text = messages.length > 0 ? messages[messages.length - 1] : rawResult.stdout.trim();
    const structured = opts.jsonSchema ? extractJsonFromText(text) : null;
    return {
      driver,
      model: model || "default",
      sessionId: threadId,
      text,
      structured,
      isError: rawResult.exitCode !== 0 && messages.length === 0,
      exitCode: rawResult.exitCode,
      timedOut: rawResult.timedOut,
      durationMs,
      usage,
      stderr: rawResult.stderr.slice(0, 2000),
    };
  } finally {
    if (tempSchemaFile && fs.existsSync(tempSchemaFile)) {
      try {
        fs.unlinkSync(tempSchemaFile);
      } catch {
        // ignore cleanup failure
      }
    }
  }
}
