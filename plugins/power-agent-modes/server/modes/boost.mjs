import path from "node:path";
import { detectHostDriver, pickVerifierDriver, runWorkerTurn } from "../worker-driver.mjs";
import {
  captureGitDiff,
  enforceFileOwnership,
  runVerifyCommand,
  snapshotDirectoryHashes,
} from "../worktree-manager.mjs";

const CHALLENGER_SCHEMA = {
  type: "object",
  properties: {
    verdict: {
      type: "string",
      enum: ["SOLID", "FIXED_ISSUES", "NEEDS_MORE_WORK"],
      description:
        "SOLID if no real bug/gap remains and all checks pass; FIXED_ISSUES if you found and fixed flaws; NEEDS_MORE_WORK if blocked or still failing.",
    },
    issuesFound: {
      type: "array",
      items: { type: "string" },
      description: "Concrete bugs, race conditions, edge cases, or missing tests uncovered in this round.",
    },
    fixesApplied: {
      type: "array",
      items: { type: "string" },
      description: "Changes or new tests applied during this round.",
    },
    summary: {
      type: "string",
      description: "Concise technical summary of verification and remaining risks.",
    },
  },
  required: ["verdict", "issuesFound", "fixesApplied", "summary"],
};

/**
 * Run `/boost` multi-agent adversarial deep reasoning loop:
 * Round 0 (Initial Worker: DeepCoder / DeepInvestigator) ->
 * Round 1..N (Fresh Challenger workers try to break prior attempt, fix flaws, and re-verify) ->
 * Return full dossier + real test evidence for Primary Orchestrator spot-check.
 */
export async function runBoostPipeline(params) {
  const task = String(params.task || "").trim();
  if (!task) throw new Error("`task` is required for boost_run.");

  const cwd = path.resolve(params.cwd || process.cwd());
  const mode = params.mode === "investigate" ? "investigate" : "code";
  const verifyCommand = params.verifyCommand ? String(params.verifyCommand).trim() : "";
  const maxChallengeRounds = Math.max(1, Math.min(4, Number(params.maxRounds ?? 2)));

  const workerDriver = params.workerDriver || detectHostDriver();
  const challengerDriver = pickVerifierDriver({
    primaryDriver: workerDriver,
    explicitDriver: params.challengerDriver,
    crossVerify: Boolean(params.crossVerify),
  });

  const rounds = [];
  const investigateSnapshot = mode === "investigate" ? snapshotDirectoryHashes(cwd) : null;

  // Phase 1/2a: Initial Implementation or Investigation
  const initialPrompt =
    mode === "investigate"
      ? [
          "You are DeepInvestigator in a /boost deep-reasoning pipeline (READ-ONLY mode).",
          "Trace the exact root cause across the codebase with file and line evidence. Do NOT modify files.",
          "",
          "## User Task",
          task,
        ].join("\n")
      : [
          "You are DeepCoder (Pass 1) in a /boost adversarial engineering pipeline.",
          "Explore the codebase, implement a clean and complete solution, add or update unit/edge-case tests, and run checks.",
          verifyCommand ? `Required verification command: \`${verifyCommand}\`` : "",
          "",
          "## User Task",
          task,
        ]
          .filter(Boolean)
          .join("\n");

  const pass1 = await runWorkerTurn({
    driver: workerDriver,
    role: mode === "investigate" ? "investigator" : "worker",
    model: params.workerModel,
    accessMode: mode === "investigate" ? "read-only" : "write",
    cwd,
    prompt: initialPrompt,
    ephemeral: true,
    timeoutMs: params.timeoutMs ?? 300_000,
  });

  if (mode === "investigate" && investigateSnapshot) {
    enforceFileOwnership({ rootDir: cwd, preSnapshot: investigateSnapshot, allowedPatterns: [] });
  }

  let latestVerify = await runVerifyCommand(verifyCommand, cwd);
  let latestDiff = captureGitDiff(cwd);
  let latestReport = pass1.text;

  rounds.push({
    round: 0,
    actor: mode === "investigate" ? "DeepInvestigator" : "DeepCoder",
    driver: pass1.driver,
    model: pass1.model,
    durationMs: pass1.durationMs,
    verifyExitCode: latestVerify.ran ? latestVerify.exitCode : null,
    summary: pass1.text.slice(0, 3000),
  });

  let finalVerdict = "NEEDS_SPOT_CHECK";

  // Phase 2b: Iterative Adversarial Challenge & Improvement Rounds
  for (let i = 1; i <= maxChallengeRounds; i++) {
    const challengePrompt =
      mode === "investigate"
        ? [
            `You are Adversarial Challenger (Round ${i}) in a /boost root-cause investigation.`,
            "Independently verify every claim below against the actual source files. Try to disprove the hypothesis or find overlooked code paths.",
            "",
            "## Original Task",
            task,
            "",
            "## Prior Investigation Report",
            latestReport.slice(0, 12000),
          ].join("\n")
        : [
            `You are Adversarial Challenger (Round ${i}) in a /boost engineering pipeline.`,
            "Review the original requirements independently and actively try to BREAK the candidate implementation:",
            "1. Hunt for concurrency/race conditions, boundary/null/empty/overflow inputs, regressions, error-handling leaks, or weak tests.",
            "2. If you find any flaw or missing edge-case test, write the test that exposes it, fix the implementation, and run the verification command.",
            "3. Only return verdict `SOLID` if you checked thoroughly, no real flaw remains, and all tests genuinely pass.",
            verifyCommand ? `Verification command: \`${verifyCommand}\`` : "",
            "",
            "## Original Task",
            task,
            "",
            "## Current Workspace Git Diff",
            latestDiff ? latestDiff.slice(0, 20000) : "(no git diff available; inspect workspace files directly)",
            "",
            "## Latest Verification Command Output",
            latestVerify.ran
              ? `Exit code: ${latestVerify.exitCode}\nSTDOUT:\n${latestVerify.stdout}\nSTDERR:\n${latestVerify.stderr}`
              : "(no explicit verifyCommand provided; run the project's native test command if present)",
          ]
            .filter(Boolean)
            .join("\n");

    const challengeTurn = await runWorkerTurn({
      driver: challengerDriver,
      role: "challenger",
      model: params.challengerModel,
      accessMode: mode === "investigate" ? "read-only" : "write",
      cwd,
      prompt: challengePrompt,
      ephemeral: true,
      jsonSchema: CHALLENGER_SCHEMA,
      timeoutMs: params.timeoutMs ?? 300_000,
    });

    if (mode === "investigate" && investigateSnapshot) {
      enforceFileOwnership({ rootDir: cwd, preSnapshot: investigateSnapshot, allowedPatterns: [] });
    }

    latestVerify = await runVerifyCommand(verifyCommand, cwd);
    latestDiff = captureGitDiff(cwd);
    const parsed = challengeTurn.structured || {
      verdict: challengeTurn.isError ? "NEEDS_MORE_WORK" : "SOLID",
      issuesFound: [],
      fixesApplied: [],
      summary: challengeTurn.text.slice(0, 2000),
    };

    if ( parsed.summary ) latestReport = parsed.summary;

    const verifyPassed = !latestVerify.ran || latestVerify.exitCode === 0;
    const effectiveVerdict = !verifyPassed && parsed.verdict === "SOLID" ? "NEEDS_MORE_WORK" : parsed.verdict;
    finalVerdict = effectiveVerdict;

    rounds.push({
      round: i,
      actor: `Challenger#${i}`,
      driver: challengeTurn.driver,
      model: challengeTurn.model,
      durationMs: challengeTurn.durationMs,
      verdict: effectiveVerdict,
      issuesFound: parsed.issuesFound || [],
      fixesApplied: parsed.fixesApplied || [],
      verifyExitCode: latestVerify.ran ? latestVerify.exitCode : null,
      summary: parsed.summary || challengeTurn.text.slice(0, 2000),
    });

    if (effectiveVerdict === "SOLID" && verifyPassed) {
      break;
    }
  }

  return {
    ok: (!latestVerify.ran || latestVerify.exitCode === 0) && finalVerdict !== "NEEDS_MORE_WORK",
    mode,
    task,
    workerDriver,
    challengerDriver,
    roundsExecuted: rounds.length,
    finalVerdict,
    verifyResult: latestVerify,
    finalDiff: latestDiff.slice(0, 25000),
    rounds,
    spotCheckInstruction:
      "Phase 3 (Primary Orchestrator Spot-Check): Independently verify `finalDiff` and `verifyResult` against every requirement in the user's prompt before reporting completion.",
  };
}
