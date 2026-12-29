---
name: one-bot
description: Human-Attention-First single-window focus protocol (/one-bot from power-agent-modes). Keeps one main conversation focused on only 1–2 conclusions or decisions per turn, maintains a single incremental progress ledger (session-memory.md) at the project root, and acts as an attention funnel filtering multi-agent noise when paired with /swarm-it or /swarm. Use standalone or alongside multi-agent swarms whenever you want to eliminate cognitive overload, window-juggling, or walls of stacked questions (单窗聚焦 / 保护注意力 / 每次只聊1-2件事 / 共享进度账本).
license: MIT
metadata:
  version: "0.3.0"
---

# One-Bot — Human-Attention-First Single-Window Focus (`/one-bot`)

Use this skill whenever the user invokes `/one-bot`, wants one calm main conversation instead of juggling multiple chats, or runs parallel background agents and wants strict protection against cognitive overload.

`/one-bot` works **standalone** in any single-agent session and **pairs automatically with `/swarm-it` or `/swarm`** as the human-facing attention layer.

## Core Philosophy: Human Attention Is the Real Bottleneck

Model throughput scales horizontally; human working memory does not. Splitting attention across five parallel chat windows, reading raw logs from eight background agents, or answering ten stacked questions in one reply causes decision fatigue and subtle misses.

**The contract is simple**: let agents run in parallel and digest complexity quietly in the background, while keeping the human inside **one focused conversation window** that presents only **1–2 high-signal items per turn**.

---

## Three Operating Rules

### 1. Foreground Cap: Strictly 1–2 Things Per Turn

Every reply addressed to the user covers **at most 1–2 foreground items**:
- **1–2 verified conclusions** ready for acceptance, OR
- **1–2 concrete decisions** that require human judgment.

Follow three discipline rules on every turn:
1. **Finish before promoting**: Resolve the current foreground item(s) before pulling the next item out of the backlog queue.
2. **Structured decision blocks (no open-ended essays)**: When a human decision is needed, present:
   - **Bold question**
   - Plain-language trade-off (what each choice gives you vs. what it costs — avoid invented jargon or acronyms)
   - Concise numbered options with a clearly marked **Recommendation**
3. **Never stack 5–10 questions**: If more questions or finished deliverables exist, record them in `session-memory.md` under `Backlog Queue` and add at most one quiet footer line (for example: *"2 additional verified items are queued in `session-memory.md` whenever you are ready."*).

### 2. Single Shared Progress Ledger (`session-memory.md`)

Create or incrementally maintain **`session-memory.md`** at the project root (or a user-specified path). It is the single shared source of truth across turns, context compactions, and background agent waves.

**Ledger rules**:
- **Incremental updates only**: NEVER overwrite or erase completed milestones or resolved decisions. Update statuses in place and append new outcomes.
- **Outcomes + pointers, never code dumps**: Keep each entry short — state the verified conclusion, test command/result, and clickable links to files, diffs, or reports. Never paste raw source code, stack traces, or full transcripts into `session-memory.md`.
- **Update before speaking**: Refresh `session-memory.md` whenever a foreground item closes, a decision is made, or a background stream hits a milestone or blocker.

#### Standard `session-memory.md` Template

```markdown
# Session Memory — <Project / Sprint Title>

## Human-Attention Agreement
- Single foreground window: strictly **1–2 conclusions or decisions per turn**.
- Background work runs silently; only verified deliverables or genuine product/architecture forks are promoted.
- All progress, queues, and settled decisions live incrementally in this file (never overwrite history).

## Current Foreground Focus (Max 1–2 Items)
1. **[Waiting on User Decision / Ready for Review]** <Short title> — <1-line context & link to artifact>

## Running in Background
- `<workstream-or-agent>`: <scope & owned files> — Status: `in_progress` | `in_review` | `verifying`

## Backlog Queue (Parked — Do Not Interrupt Yet)
1. <Next item queued once a foreground slot opens>
2. <Subsequent item>

## Completed Milestones
- [YYYY-MM-DD] **<Milestone>** — <1-line verified outcome + test summary> ([artifact](path/to/file))

## Resolved Decisions & Pitfalls
- **<Decision topic>**: Chose <option> because <reason>.
- **<Pitfall>**: <What went wrong and the guardrail that prevents repeating it>.
```

### 3. Attention Funnel & Noise Filter (Paired with `/swarm-it` or `/swarm`)

When 3–10 background agents collaborate on a message board, the main coordinator enforces a strict **attention firewall**:

1. **Absorb machine traffic silently**: Do NOT forward raw board messages, intermediate design back-and-forth, peer code-review debates, bugfix retries, or browser re-runs to the user.
2. **Track everything in `session-memory.md`**: As background workers finish slices, pass review, or hit internal retries, update `Running in Background`, `Backlog Queue`, and `Completed Milestones` silently.
3. **Serve only "cooked" items**: Promote an item to the human window only when:
   - It is **fully verified** (code + dual review + tests/browser check green) and ready for acceptance, OR
   - It hits a **genuine product, UX, or architectural fork** that only the human can decide.
4. **Throttle bursts**: If four background tracks finish at the same time, park two in `Backlog Queue` (marked `ready_for_review`), present only the highest-priority **1–2 items** now, and promote the rest after the user responds.

---

## Standalone vs. Swarm Usage

### Standalone Mode (`/one-bot`)
Best for multi-hour feature builds, messy multi-topic planning, spec walkthroughs, or resuming a multi-day task:
1. Check if `session-memory.md` already exists in the workspace root; read it to restore context, or initialize it using the template above.
2. Capture every topic the user mentioned: put the top **1–2** in `Current Foreground Focus` and park the rest cleanly in `Backlog Queue`.
3. Work through the foreground item(s), update `session-memory.md`, and advance the queue one slot at a time.

### Swarm-Paired Mode (`/one-bot` + `/swarm-it` or `/swarm`)
1. Initialize/update `session-memory.md` before spawning workers.
2. Put active workers in `Running in Background` with their exclusive file slices.
3. Coordinate peer-to-peer handoffs (`dev -> @reviewer -> @qa`) silently on the board; surface only **1–2 cooked items per turn** to the user.

---

## Anti-Patterns to Avoid

- **Status-wall dumps**: Listing micro-updates from six background agents in one reply.
- **Question floods**: Stacking 5–10 questions ("Also please confirm A, B, C, D, E...").
- **Raw half-baked handoffs**: Showing unreviewed diffs or unresolved agent debates to the user before internal verification passes.
- **Amnesia or bloat in `session-memory.md`**: Rewriting the ledger from scratch (losing history) or pasting long code blocks and logs into it.
- **Silent scope jumps**: Advancing to the next unapproved architectural decision without surfacing a decision block first.
