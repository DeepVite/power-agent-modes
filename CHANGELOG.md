# Changelog — power-agent-modes

## [0.1.0] - 2026-12-13
- Initial dual-harness release for **Claude Code** (`v2.1+`) and **Codex** (`v0.144+`) (also compatible with ZCode).
- Added zero-dependency Node.js (`v22.5+` built-in `node:sqlite`) MCP orchestration engine (`server/mcp-server.mjs`) with automatic JSONL / `Content-Length` stdio framing detection.
- Added unified headless CLI `WorkerDriver` (`claude -p` & `codex exec`) with full `stdin` pipe delivery, session resumption, live model hot-swapping, OS read-only sandboxing, and optional cross-harness verification (`crossVerify: true`).
- Implemented `/boost` adversarial challenge-and-fix deep reasoning loop.
- Implemented `/swarm` SQLite WAL shared message board, `@mention` reactive 0-token idle dispatcher, isolated Git worktree support, zero-token `@monitor` stall watchdog, and live local Web Dashboard (`Board` / `Members` / `@mention Graph`).
- Implemented `/teamwork` two-phase contract workflow with per-milestone fresh `Project Orchestrator` session rotation, exclusive file ownership enforcement, 3 integrity modes (`development` / `demo` / `benchmark`), and 4 adversarial verification gates (`Critic` → `Challenger` → `Auditor` → `Success Auditor`).
