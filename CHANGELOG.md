# Changelog — power-agent-modes

## [0.1.0] - 2026-12-14
- Initial open-source release packaging Google Antigravity's `/swarm`, `/boost`, and `/teamwork` multi-agent modes as an Agent Plugin for **Claude Code** (`v2.1+`), **Codex** (`v0.144+`), **ZCode**, and compatible harnesses.
- **Single-package adaptive dual-mode (Zero-Dependency Lite + Node 18+ Pro MCP Engine)**: Runs anywhere using native subagents and plain files when Node.js is absent, and automatically unlocks the background MCP engine (live Web UI, 0-token idle wakeup, `--resume` session continuity, hot model switching, SHA-256 file rollback, and cross-CLI verification) when `Node >= 18.0` is available.
- **100% SQLite-free & zero `npm install` dependencies**: Backed by atomic per-member JSON cards (`members/*.json`), kernel-atomic `O_CREAT|O_EXCL` (`wx`) Markdown posts (`posts/0001-<sender>.md`), and Excel-ready UTF-8 BOM CSV ledgers (`board-summary.csv` and `.teamwork/progress-summary.csv`).
- Implemented `/boost` adversarial challenge-and-fix pipeline, `/swarm` shared message board with live localhost Web Dashboard (`Board` / `Members` / `@mention Graph` + CSV export), and `/teamwork` two-phase scoping contract with per-milestone fresh `Project Orchestrator` rotation, 3 integrity modes (`development` / `demo` / `benchmark`), and 4 adversarial audit gates (`Critic` → `Challenger` → `Auditor` → `Success Auditor`).
