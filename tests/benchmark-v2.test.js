import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSimulation, advance, replanSnapshot } from "../src/engine/simulation.js";
import { optimize } from "../src/engine/planner.js";
import {
  importBenchmarkV2,
  runBenchmarkV2Case,
  benchmarkSolution,
} from "../src/engine/benchmark-v2.js";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`fixtures/v2/${name}.json`, import.meta.url)));

test("a shared hard input retains all 52 stations and directed road weights", () => {
  const s = importBenchmarkV2(fixture("hard_daytime_s11"));
  assert.equal(s.zones.length, 52);
  assert.equal(s.nodes.length, 64);
  assert.equal(s.blocked.length, 0);
  assert.equal(s.serviceMinutesPerScooter, 0);
  assert.ok(s.edges.every((e) => e.directed));
});

test("playback stops at the scheduled closure before entering another edge", () => {
  const s = importBenchmarkV2(fixture("edge_closure_detour"));
  const p = optimize(s, { iterations: 20 });
  const sim = advance(createSimulation(s, p), 100);
  assert.equal(sim.elapsed, 1);
  assert.equal(sim.status, "replan");
  assert.deepEqual(new Set(sim.blocked), new Set(["X_D", "D_X"]));
  assert.equal(sim.nextEvent, 1);
  assert.equal(replanSnapshot(s, sim, sim.blocked).deadline, 179);
});

test("online replanning reproduces the hand-checked 8 minute, 4.9 km mission", () => {
  const run = runBenchmarkV2Case(fixture("edge_closure_detour"), { iterations: 100 });
  assert.equal(run.metrics.complete, true);
  assert.equal(run.metrics.makespan_minutes, 8);
  assert.ok(Math.abs(run.metrics.distance_km - 4.9) < 1e-8);
  assert.equal(run.simulation.nextEvent, 1);
  const v0 = run.solution.routes.find((r) => r.truck_id === "v0");
  assert.deepEqual(v0.stops[0].edge_ids, []);
  assert.deepEqual(v0.stops.at(-1).edge_ids, ["A_X", "X_C", "C_D"]);
  assert.deepEqual(benchmarkSolution(run.simulation), run.solution);
});

test("a road already entered may finish after its closure", () => {
  const run = runBenchmarkV2Case(fixture("edge_closure_during_traversal"), {
    iterations: 50,
  });
  assert.equal(run.metrics.complete, true);
  assert.ok(
    run.solution.routes.every((r) => r.stops.every((s) => Array.isArray(s.edge_ids))),
  );
});

test("malformed shared events and target totals are rejected before planning", () => {
  const input = fixture("edge_closure_detour");
  input.events[0].edge_ids = ["missing-road"];
  assert.throws(() => importBenchmarkV2(input), /road|edge/i);
  const totals = fixture("edge_closure_detour");
  totals.stations[0].target++;
  assert.throws(() => importBenchmarkV2(totals), /total|target/i);
});

test("a benchmark without coordinates still has a readable two-dimensional map", () => {
  const scenario = importBenchmarkV2(fixture("edge_closure_detour"));
  assert.ok(new Set(scenario.nodes.map((n) => Math.round(n.y))).size > 1);
  assert.ok(
    scenario.nodes.every((n) => n.x >= 50 && n.x <= 950 && n.y >= 50 && n.y <= 650),
  );
});

test("a van with no remaining delivery still finishes an entered road at a recorded stop", () => {
  const run = runBenchmarkV2Case(fixture("hard_evening_s36"), { iterations: 3 });
  assert.equal(run.metrics.complete, true);
  assert.ok(run.simulation.vans.every((van) => van.legEdges.length === 0));
  assert.ok(run.solution.routes.length === 5);
});
