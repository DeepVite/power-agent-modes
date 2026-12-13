#!/usr/bin/env node
import path from "node:path";
import { appendBoardPost } from "./file-store.mjs";
import { runBoostPipeline } from "./modes/boost.mjs";
import {
  swarmAddMember,
  swarmInit,
  swarmKillMember,
  swarmPost,
  swarmStatus,
  swarmSwitchModel,
  swarmWait,
} from "./modes/swarm.mjs";
import {
  executeTeamworkSentinel,
  teamworkInitContract,
  teamworkRun,
  teamworkStatus,
  teamworkSteer,
} from "./modes/teamwork.mjs";

const SERVER_INFO = {
  name: "power-agent-modes",
  version: "0.1.0",
};

const TOOLS = [
  {
    name: "boost_run",
    description:
      "Run /boost multi-agent adversarial deep-reasoning loop: Pass 1 implements or traces root cause, then fresh Challenger worker(s) try to break it, add edge-case tests, fix flaws, and re-run verification before returning the diff & test dossier for spot-check.",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string", description: "Verbatim engineering or root-cause investigation task." },
        cwd: { type: "string", description: "Absolute workspace path (defaults to current working directory)." },
        mode: {
          type: "string",
          enum: ["code", "investigate"],
          description: "'code' (default) to implement/fix + test, or 'investigate' for strictly read-only root-cause tracing.",
        },
        verifyCommand: {
          type: "string",
          description: "Shell command to objectively verify the solution (e.g. 'node --test', 'npm test', 'pytest').",
        },
        maxRounds: {
          type: "integer",
          description: "Maximum adversarial challenge rounds (1-4, default 2).",
        },
        crossVerify: {
          type: "boolean",
          description: "If true, use the opposite installed CLI harness (Claude vs Codex) for the Challenger role.",
        },
        workerDriver: { type: "string", enum: ["claude", "codex"] },
        challengerDriver: { type: "string", enum: ["claude", "codex"] },
        workerModel: { type: "string" },
        challengerModel: { type: "string" },
      },
      required: ["task"],
    },
  },
  {
    name: "swarm_init",
    description:
      "Initialize a /swarm plain-file + Excel CSV shared message board (posts/*.md + members/*.json + board-summary.csv) and start the live local Web UI dashboard. Your current conversation acts as the Coordinator.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short descriptive title for the swarm." },
        cwd: { type: "string", description: "Absolute workspace root directory." },
        startWebBoard: { type: "boolean", description: "Start live local Web Board UI (default true)." },
      },
      required: ["title"],
    },
  },
  {
    name: "swarm_add",
    description:
      "Spawn a named worker or @verifier on the swarm board, post its public assignment brief, and wake it asynchronously.",
    inputSchema: {
      type: "object",
      properties: {
        swarmId: { type: "string" },
        cwd: { type: "string" },
        name: {
          type: "string",
          description: "Lowercase worker handle (e.g. 'auth-api', 'ui-tests', 'verifier').",
        },
        role: {
          type: "string",
          enum: ["worker", "verifier", "investigator", "critic"],
          description: "Member role; use 'verifier' for independent diff review & test execution.",
        },
        brief: {
          type: "string",
          description: "Public assignment brief: owned files, forbidden files, verification command, and whom to @mention when done.",
        },
        workspace: {
          type: "string",
          enum: ["inherit", "worktree"],
          description: "'inherit' (default, non-overlapping files) or 'worktree' (isolated git worktree).",
        },
        crossVerify: {
          type: "boolean",
          description: "For verifier role: automatically select the opposite CLI harness if installed.",
        },
        driver: { type: "string", enum: ["claude", "codex"] },
        model: { type: "string" },
      },
      required: ["swarmId", "name", "brief"],
    },
  },
  {
    name: "swarm_post",
    description:
      "Post a message to the shared swarm board with @name or @all mentions. Any waiting member mentioned is automatically woken with preserved conversation history.",
    inputSchema: {
      type: "object",
      properties: {
        swarmId: { type: "string" },
        cwd: { type: "string" },
        sender: { type: "string", description: "Defaults to 'coordinator'." },
        message: { type: "string", description: "Message text containing @worker / @verifier / @all mentions." },
      },
      required: ["swarmId", "message"],
    },
  },
  {
    name: "swarm_wait",
    description:
      "Wait reactively (0 idle tokens) until a swarm worker or @verifier posts an @coordinator update or all workers become idle.",
    inputSchema: {
      type: "object",
      properties: {
        swarmId: { type: "string" },
        cwd: { type: "string" },
        sincePostId: { type: "integer", description: "Return posts newer than this post ID." },
        timeoutSec: { type: "integer", description: "Max wait seconds (default 180)." },
        waitForIdle: {
          type: "boolean",
          description: "If true, wait until every worker finishes its active turn and returns to 'waiting'.",
        },
      },
      required: ["swarmId"],
    },
  },
  {
    name: "swarm_status",
    description: "Inspect live swarm member states (working / waiting / killed), recent board posts, and Web Board URL.",
    inputSchema: {
      type: "object",
      properties: {
        swarmId: { type: "string" },
        cwd: { type: "string" },
      },
      required: ["swarmId"],
    },
  },
  {
    name: "swarm_switch_model",
    description: "Hot-swap a waiting swarm worker's model while keeping its existing conversation history.",
    inputSchema: {
      type: "object",
      properties: {
        swarmId: { type: "string" },
        cwd: { type: "string" },
        name: { type: "string" },
        model: { type: "string" },
      },
      required: ["swarmId", "name", "model"],
    },
  },
  {
    name: "swarm_kill",
    description: "Retire a swarm worker permanently and optionally merge & clean up its isolated git worktree.",
    inputSchema: {
      type: "object",
      properties: {
        swarmId: { type: "string" },
        cwd: { type: "string" },
        name: { type: "string" },
        mergeWorktree: { type: "boolean", description: "Merge worker's worktree branch before removal (default true)." },
      },
      required: ["swarmId", "name"],
    },
  },
  {
    name: "teamwork_init_contract",
    description:
      "Save the user-approved Phase 1 /teamwork scoping contract, integrity mode (development/demo/benchmark), and milestone plan with exclusive file ownership rules.",
    inputSchema: {
      type: "object",
      properties: {
        projectName: { type: "string" },
        goal: { type: "string" },
        workspaceDir: {
          type: "string",
          description: "Dedicated project directory (defaults to ~/teamwork_projects/<slug>).",
        },
        integrityMode: {
          type: "string",
          enum: ["development", "demo", "benchmark"],
        },
        executionPath: {
          type: "string",
          enum: ["general", "iterative", "document-review", "math-proof", "math-proof-large"],
        },
        requirements: { type: "array", items: { type: "string" } },
        acceptanceCriteria: { type: "array", items: { type: "string" } },
        finalVerifyCommand: { type: "string" },
        crossVerify: { type: "boolean" },
        workerDriver: { type: "string", enum: ["claude", "codex"] },
        auditorDriver: { type: "string", enum: ["claude", "codex"] },
        milestones: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              title: { type: "string" },
              objectives: { type: "array", items: { type: "string" } },
              exclusiveFiles: {
                type: "array",
                items: { type: "string" },
                description: "Glob/path allowlist for this milestone's Worker (e.g. ['src/parser/**', 'tests/**']).",
              },
              verifyCommand: { type: "string" },
              maxRetries: { type: "integer" },
            },
            required: ["title", "objectives"],
          },
        },
      },
      required: ["projectName", "goal"],
    },
  },
  {
    name: "teamwork_run",
    description:
      "Execute Phase 2 autonomous /teamwork Sentinel: rotates a fresh Project Orchestrator per milestone, enforces exclusive file ownership, and passes Critic -> Challenger -> Auditor -> Success Auditor gates.",
    inputSchema: {
      type: "object",
      properties: {
        workspaceDir: { type: "string" },
        background: {
          type: "boolean",
          description: "Set true for multi-hour detached daemon execution; false (default) to await completion.",
        },
      },
      required: ["workspaceDir"],
    },
  },
  {
    name: "teamwork_status",
    description: "Read live /teamwork milestone progress, orchestrator session rotation history, and audit gate verdicts.",
    inputSchema: {
      type: "object",
      properties: {
        workspaceDir: { type: "string" },
      },
      required: ["workspaceDir"],
    },
  },
  {
    name: "teamwork_steer",
    description: "Queue a client steering instruction into an active /teamwork project.",
    inputSchema: {
      type: "object",
      properties: {
        workspaceDir: { type: "string" },
        message: { type: "string" },
      },
      required: ["workspaceDir", "message"],
    },
  },
];

async function dispatchToolCall(name, args = {}) {
  switch (name) {
    case "boost_run":
      return runBoostPipeline(args);
    case "swarm_init":
      return swarmInit(args);
    case "swarm_add":
      return swarmAddMember(args);
    case "swarm_post":
      return swarmPost(args);
    case "swarm_wait":
      return swarmWait(args);
    case "swarm_status":
      return swarmStatus(args);
    case "swarm_switch_model":
      return swarmSwitchModel(args);
    case "swarm_kill":
      return swarmKillMember(args);
    case "teamwork_init_contract":
      return teamworkInitContract(args);
    case "teamwork_run":
      return teamworkRun(args);
    case "teamwork_status":
      return teamworkStatus(args);
    case "teamwork_steer":
      return teamworkSteer(args);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function parseCliFlag(argv, flag) {
  const idx = argv.indexOf(flag);
  return idx !== -1 && idx + 1 < argv.length ? argv[idx + 1] : null;
}

async function runCliMode(argv) {
  const sub = argv[0];
  if (sub === "swarm-post") {
    const storeArg = parseCliFlag(argv, "--store");
    const legacyDbArg = parseCliFlag(argv, "--db");
    const storeDir = storeArg || (legacyDbArg ? path.dirname(legacyDbArg) : null);
    const sender = parseCliFlag(argv, "--sender") || "worker";
    const message = parseCliFlag(argv, "--message");
    if (!storeDir || !message) {
      console.error("Usage: --cli swarm-post --store <swarmDir> --sender <name> --message <text>");
      process.exit(2);
    }
    const post = appendBoardPost(storeDir, { sender, body: message });
    console.log(JSON.stringify(post));
    return;
  }

  if (sub === "teamwork-daemon") {
    const workspaceDir = parseCliFlag(argv, "--workspace");
    if (!workspaceDir) {
      console.error("Usage: --cli teamwork-daemon --workspace <dir>");
      process.exit(2);
    }
    const res = await executeTeamworkSentinel({ workspaceDir });
    console.log(JSON.stringify(res));
    process.exit(res.ok ? 0 : 1);
  }

  console.error(`Unknown --cli subcommand: ${sub}`);
  process.exit(2);
}

/**
 * Dual-framing MCP JSON-RPC 2.0 stdio transport:
 * Auto-detects newline-delimited JSON (MCP 2024-11-05+) vs Content-Length headers
 * from the host's first frame and replies in the exact same framing mode.
 */
function startMcpStdioServer() {
  let framingMode = null; // "jsonl" | "content-length"
  let buffer = Buffer.alloc(0);

  function sendMessage(payload) {
    const json = JSON.stringify(payload);
    if (framingMode === "content-length") {
      const len = Buffer.byteLength(json, "utf8");
      process.stdout.write(`Content-Length: ${len}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  }

  async function handleRpc(msg) {
    if (!msg || typeof msg !== "object") return;
    const isNotification = msg.id === undefined || msg.id === null;

    if (msg.method === "initialize") {
      const clientProto = msg.params?.protocolVersion || "2024-11-05";
      sendMessage({
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion: clientProto,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }

    if (isNotification) {
      return;
    }

    if (msg.method === "ping") {
      sendMessage({ jsonrpc: "2.0", id: msg.id, result: {} });
      return;
    }

    if (msg.method === "tools/list") {
      sendMessage({
        jsonrpc: "2.0",
        id: msg.id,
        result: { tools: TOOLS },
      });
      return;
    }

    if (msg.method === "tools/call") {
      const toolName = msg.params?.name;
      const toolArgs = msg.params?.arguments || {};
      try {
        const out = await dispatchToolCall(toolName, toolArgs);
        sendMessage({
          jsonrpc: "2.0",
          id: msg.id,
          result: {
            content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
            isError: false,
          },
        });
      } catch (err) {
        sendMessage({
          jsonrpc: "2.0",
          id: msg.id,
          result: {
            content: [{ type: "text", text: `Error: ${err.message}` }],
            isError: true,
          },
        });
      }
      return;
    }

    sendMessage({
      jsonrpc: "2.0",
      id: msg.id,
      error: { code: -32601, message: `Method not found: ${msg.method}` },
    });
  }

  function drainBuffer() {
    while (buffer.length > 0) {
      // Strip leading CR/LF whitespace between frames
      let lead = 0;
      while (lead < buffer.length && (buffer[lead] === 10 || buffer[lead] === 13 || buffer[lead] === 32)) {
        lead++;
      }
      if (lead > 0) buffer = buffer.subarray(lead);
      if (buffer.length === 0) return;

      const headPreview = buffer.subarray(0, Math.min(32, buffer.length)).toString("ascii");
      if (/^content-length:/i.test(headPreview)) {
        if (!framingMode) framingMode = "content-length";
        let sepIdx = buffer.indexOf("\r\n\r\n");
        let sepLen = 4;
        if (sepIdx === -1) {
          sepIdx = buffer.indexOf("\n\n");
          sepLen = 2;
        }
        if (sepIdx === -1) return;

        const headerStr = buffer.subarray(0, sepIdx).toString("ascii");
        const m = headerStr.match(/content-length:\s*(\d+)/i);
        if (!m) {
          buffer = buffer.subarray(sepIdx + sepLen);
          continue;
        }
        const bodyLen = Number(m[1]);
        const bodyStart = sepIdx + sepLen;
        if (buffer.length < bodyStart + bodyLen) return;

        const jsonStr = buffer.subarray(bodyStart, bodyStart + bodyLen).toString("utf8");
        buffer = buffer.subarray(bodyStart + bodyLen);
        try {
          handleRpc(JSON.parse(jsonStr));
        } catch {
          // ignore malformed packet
        }
      } else {
        if (!framingMode) framingMode = "jsonl";
        const nlIdx = buffer.indexOf(10); // '\n'
        if (nlIdx === -1) return;
        const line = buffer.subarray(0, nlIdx).toString("utf8").trim();
        buffer = buffer.subarray(nlIdx + 1);
        if (!line) continue;
        try {
          handleRpc(JSON.parse(line));
        } catch {
          // ignore malformed line
        }
      }
    }
  }

  process.stdin.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    drainBuffer();
  });
}

const cliIdx = process.argv.indexOf("--cli");
if (cliIdx !== -1) {
  runCliMode(process.argv.slice(cliIdx + 1)).catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  startMcpStdioServer();
}
