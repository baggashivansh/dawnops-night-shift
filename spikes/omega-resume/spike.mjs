// M0 crash/resume spike. AUTHORSHIP: Cursor-authored throwaway probe (not product code, not Tirion output).
//
// Question: does Omega 1.3.0 checkpoint + resume give us "start -> checkpoint -> SIGKILL -> restart -> resume"
// with completed steps NOT re-run? (Pattern from Omega cookbook recipe 39; uses no model.)
//
// Workflow (all tool steps, one per superstep):
//   plan -> dispatch_worker (stand-in for a non-idempotent Tirion dispatch) -> verify (killed in flight) -> report
// Every tool call appends a line to effects.jsonl so calls can be counted from outside the process.
//
// Usage: node spike.mjs [scratchDir]           orchestrator (spawns children, kills one, resumes, asserts)
//        node spike.mjs --child run|resume DIR internal
import { spawn } from "node:child_process";
import {
  appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, writeSync, writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AgentWorkflowRunner, OmegaRuntime, ToolRegistry, defineWorkflow, inputStep, outputStep, tool, toolStep
} from "@future-agi/omega-core";

const SELF = fileURLToPath(import.meta.url);
const effectsFile = (dir) => join(dir, "effects.jsonl");
const checkpointFile = (dir) => join(dir, "checkpoint.json");
const readJsonl = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

function recordEffect(dir, step, extra = {}) {
  appendFileSync(effectsFile(dir), JSON.stringify({ at: new Date().toISOString(), pid: process.pid, step, ...extra }) + "\n");
}

function buildTools(dir, hangInVerify) {
  const registry = new ToolRegistry();
  const mk = (name, onCall) =>
    registry.register(
      tool({
        name,
        description: `spike step ${name}`,
        inputSchema: { runKey: "string" },
        execute: async ({ runKey }) => onCall(runKey)
      })
    );
  mk("plan", (runKey) => { recordEffect(dir, "plan", { runKey }); return { planned: true }; });
  mk("dispatch_worker", (runKey) => { recordEffect(dir, "dispatch_worker", { runKey, idempotencyKey: `dispatch-${runKey}` }); return { dispatched: true }; });
  mk("verify", async (runKey) => {
    recordEffect(dir, "verify", { runKey, idempotencyKey: `verify-${runKey}` });
    if (hangInVerify) await new Promise(() => setInterval(() => {}, 1000)); // never returns; parent SIGKILLs us
    return { verified: true };
  });
  mk("report", (runKey) => { recordEffect(dir, "report", { runKey }); return { reported: true }; });
  return registry;
}

function workflow() {
  const args = { runKey: "{{input.runKey}}" };
  return defineWorkflow({
    id: "dawnops-m0-resume-spike",
    name: "DawnOps M0 resume spike",
    steps: [
      inputStep(),
      toolStep("plan", "plan", { arguments: args }),
      toolStep("dispatch_worker", "dispatch_worker", { arguments: args }),
      toolStep("verify", "verify", { arguments: args }),
      toolStep("report", "report", { arguments: args }),
      outputStep("final", { inputFrom: "nodes.report.content" })
    ]
  }).workflow;
}

// Write-through checkpoint saver: awaited by the runner before the next superstep starts.
// temp file + fsync + atomic rename, so a kill mid-write leaves the previous checkpoint intact.
function checkpointSaver(dir) {
  return (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    const tmp = `${checkpointFile(dir)}.tmp`;
    const fd = openSync(tmp, "w", 0o600);
    writeSync(fd, JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
    fsyncSync(fd);
    closeSync(fd);
    renameSync(tmp, checkpointFile(dir));
    appendFileSync(join(dir, "checkpoints.jsonl"), JSON.stringify({
      at: new Date().toISOString(), phase: event.checkpoint.phase, superstep: event.checkpoint.superstep,
      next: event.checkpoint.nextNodeIds, completed: event.checkpoint.completedNodeIds
    }) + "\n");
  };
}

function runner(dir, hang) {
  const runtime = new OmegaRuntime({ tools: buildTools(dir, hang) });
  return new AgentWorkflowRunner({ runtime, onEvent: checkpointSaver(dir) });
}

async function childMain(mode, dir) {
  const input = { runKey: "run-m0-001" };
  if (mode === "run") {
    // Hangs in `verify`; the parent kills this process.
    const out = await runner(dir, true).run(workflow(), { input });
    writeFileSync(join(dir, "run-result.json"), JSON.stringify({ status: out.status })); // unreachable in the crash scenario
    return;
  }
  const saved = JSON.parse(readFileSync(checkpointFile(dir), "utf8"));
  if (process.env.SPIKE_NEGATIVE_CONTROL === "fresh-run") {
    // Negative control: ignore the checkpoint and start over. The orchestrator's checks MUST report FAIL.
    const fresh = await runner(dir, false).run(workflow(), { input });
    writeFileSync(join(dir, "resume-result.json"), JSON.stringify({ pid: process.pid, status: fresh.status, supersteps: fresh.supersteps }));
    return;
  }
  const out = await runner(dir, false).resume(workflow(), { input: saved.checkpoint.state.input }, { checkpoint: saved.checkpoint });
  writeFileSync(join(dir, "resume-result.json"), JSON.stringify({
    pid: process.pid, status: out.status, supersteps: out.supersteps, resumedFromCheckpointPhase: saved.checkpoint.phase,
    resumedFromSuperstep: saved.checkpoint.superstep, output: out.output,
    checkpointsInResumedRun: out.checkpoints.map((c) => ({ phase: c.phase, superstep: c.superstep, next: c.nextNodeIds }))
  }, null, 2));
}

function spawnChild(mode, dir) {
  const child = spawn(process.execPath, [SELF, "--child", mode, dir], { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, NODE_NO_WARNINGS: "1" } });
  const stderr = [];
  child.stderr.on("data", (d) => stderr.push(d));
  const exited = new Promise((res) => child.once("exit", (code, signal) => res({ code, signal, stderr: Buffer.concat(stderr).toString("utf8").slice(0, 2000) })));
  return { child, exited };
}

const count = (effects, step) => effects.filter((e) => e.step === step).length;

async function orchestrate(baseDir) {
  const dir = baseDir ?? mkdtempSync(join(tmpdir(), "dawnops-resume-"));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const timeline = [];
  const mark = (event, extra = {}) => timeline.push({ at: new Date().toISOString(), event, ...extra });

  // 1. start child #1 (hangs in verify)
  const first = spawnChild("run", dir);
  mark("child1_started", { pid: first.child.pid });
  for (const t0 = Date.now(); count(readJsonl(effectsFile(dir)), "verify") === 0; ) {
    if (first.child.exitCode !== null || Date.now() - t0 > 30000) throw new Error("child never reached verify");
    await new Promise((r) => setTimeout(r, 20));
  }
  // 2. interrupt: SIGKILL while `verify` is in flight
  first.child.kill("SIGKILL");
  const killed = await first.exited;
  mark("child1_killed", { pid: first.child.pid, signal: killed.signal, code: killed.code });
  const effectsAfterCrash = readJsonl(effectsFile(dir));
  const checkpointsAfterCrash = readJsonl(join(dir, "checkpoints.jsonl"));
  const lastCheckpoint = JSON.parse(readFileSync(checkpointFile(dir), "utf8")).checkpoint;

  // 3. restart in a NEW process and resume from the saved checkpoint
  const second = spawnChild("resume", dir);
  mark("child2_started", { pid: second.child.pid });
  const resumed = await second.exited;
  mark("child2_exited", { code: resumed.code, signal: resumed.signal });
  const effectsFinal = readJsonl(effectsFile(dir));
  const resumeResult = existsSync(join(dir, "resume-result.json")) ? JSON.parse(readFileSync(join(dir, "resume-result.json"), "utf8")) : null;

  const verifyEffects = effectsFinal.filter((e) => e.step === "verify");
  const checks = {
    child1_died_by_SIGKILL: killed.signal === "SIGKILL",
    checkpoint_after_dispatch_saved: lastCheckpoint.phase === "after_superstep"
      && lastCheckpoint.completedNodeIds.includes("plan") && lastCheckpoint.completedNodeIds.includes("dispatch_worker")
      && lastCheckpoint.nextNodeIds.includes("verify"),
    effects_before_resume: ["plan", "dispatch_worker", "verify", "report"].map((s) => `${s}=${count(effectsAfterCrash, s)}`).join(","),
    before_resume_as_expected: count(effectsAfterCrash, "plan") === 1 && count(effectsAfterCrash, "dispatch_worker") === 1
      && count(effectsAfterCrash, "verify") === 1 && count(effectsAfterCrash, "report") === 0,
    resumed_in_new_process: Boolean(resumeResult) && resumeResult.pid !== first.child.pid && second.child.pid !== first.child.pid,
    resume_exit_code_0: resumed.code === 0,
    resumed_run_succeeded: resumeResult?.status === "succeeded",
    completed_steps_not_rerun: count(effectsFinal, "plan") === 1 && count(effectsFinal, "dispatch_worker") === 1,
    in_flight_step_reran_once_more: count(effectsFinal, "verify") === 2,
    in_flight_reruns_share_idempotency_key: new Set(verifyEffects.map((e) => e.idempotencyKey)).size === 1,
    remaining_step_ran_once: count(effectsFinal, "report") === 1,
    effects_final: ["plan", "dispatch_worker", "verify", "report"].map((s) => `${s}=${count(effectsFinal, s)}`).join(",")
  };
  const boolChecks = Object.entries(checks).filter(([, v]) => typeof v === "boolean");
  const pass = boolChecks.every(([, v]) => v);
  const result = {
    spike: "omega-checkpoint-resume", result: pass ? "PASS" : "FAIL", node: process.version, dir,
    checks, checkpointsAfterCrash, lastCheckpointBeforeResume: { phase: lastCheckpoint.phase, superstep: lastCheckpoint.superstep, completed: lastCheckpoint.completedNodeIds, next: lastCheckpoint.nextNodeIds },
    resumeResult, timeline, childStderrSample: { killed: killed.stderr.slice(0, 500), resumed: resumed.stderr.slice(0, 500) }
  };
  writeFileSync(join(dir, "spike-result.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ result: result.result, checks }, null, 2));
  return pass ? 0 : 1;
}

if (process.argv[2] === "--child") {
  await childMain(process.argv[3], process.argv[4]);
} else {
  process.exitCode = await orchestrate(process.argv[2]);
}
