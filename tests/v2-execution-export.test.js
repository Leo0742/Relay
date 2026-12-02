import test from "node:test";
import assert from "node:assert/strict";
import { runBenchmarkV2Case } from "../src/engine/benchmark-v2.js";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`fixtures/v2/${name}.json`, import.meta.url)));

test("a closure at an exact junction leaves no travel missing from the export", () => {
  const run = runBenchmarkV2Case(fixture("exact-junction"), { iterations: 3 });
  assert.equal(run.metrics.complete, true);
  assert.ok(run.simulation.vans.every((v) => v.legEdges.length === 0));
});

test("an idle van stays parked so live and explicit replay times agree", () => {
  const input = fixture("idle-reactivation");
  const run = runBenchmarkV2Case(input, { iterations: 3 });
  const code = `import json,sys\nsys.path.insert(0,'scripts')\nfrom importlib.machinery import SourceFileLoader\nm=SourceFileLoader('official','scripts/v2-evaluator.py').load_module()\nx=json.load(sys.stdin)\nprint(json.dumps(m.evaluate(x['input'],x['solution'])))`;
  const replay = JSON.parse(
    execFileSync("python3", ["-c", code], {
      input: JSON.stringify({ input, solution: run.solution }),
      encoding: "utf8",
    }),
  );
  assert.equal(replay.complete, true);
  assert.equal(run.metrics.distance_km, replay.distance_km);
  assert.ok(Math.abs(run.metrics.makespan_minutes - replay.makespan_minutes) < 1e-7);
  assert.ok(Math.abs(run.metrics.vehicle_minutes - replay.vehicle_minutes) < 1e-7);
});

test("one large playback step completes a long valid route", () => {
  const input = fixture("long-cycle");
  const run = runBenchmarkV2Case(input, { iterations: 3 });
  assert.equal(run.metrics.complete, true);
  assert.ok(Math.abs(run.metrics.makespan_minutes - 19.5) < 1e-7);
});
