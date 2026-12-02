import test from "node:test";
import assert from "node:assert/strict";
import { createScenario } from "../src/engine/scenario.js";
import { optimize, validatePlan } from "../src/engine/planner.js";
import { shortestPath } from "../src/engine/graph.js";
function example(deadline = 180) {
  const s = createScenario({ scooterTotal: 150, vanCount: 2 });
  s.deadline = deadline;
  s.nodes = [
    { id: "A", x: 0, y: 0 },
    { id: "B", x: 100, y: 0 },
    { id: "C", x: 50, y: 50 },
  ];
  s.edges = [
    { id: "fast", a: "A", b: "B", km: 10, minutes: 1, traffic: 1 },
    { id: "short1", a: "A", b: "C", km: 1, minutes: 2, traffic: 1 },
    { id: "short2", a: "C", b: "B", km: 1, minutes: 2, traffic: 1 },
  ];
  s.zones = [
    { id: "s", name: "Surplus", node: "A", stock: 80, target: 70 },
    { id: "d", name: "Demand", node: "B", stock: 70, target: 80 },
  ];
  s.vans = s.vans.map((v) => ({ ...v, node: "A" }));
  return s;
}
test("fleet objective chooses 2 km on-time path instead of faster 10 km path", () => {
  const s = example();
  const p = optimize(s, { iterations: 80 });
  assert.equal(p.totalKm, 2);
  assert.equal(p.onTime, true);
  assert.equal(p.feasible, true);
  assert.equal(validatePlan(s, p).valid, true);
});
test("tight deadline keeps fast route when shorter road would miss it", () => {
  const s = example(5);
  const p = optimize(s, { iterations: 80 });
  assert.equal(p.totalKm, 10);
  assert.equal(p.onTime, true);
  assert.equal(p.feasible, true);
});
test("distance A* and time A* select their own exact objectives", () => {
  const s = example();
  assert.equal(shortestPath(s, "A", "B").km, 10);
  assert.equal(shortestPath(s, "A", "B", undefined, 0).km, 2);
  const blocked = { ...s, blocked: ["short1"] };
  assert.equal(shortestPath(blocked, "A", "B", undefined, 0).km, 10);
});
test("independent route validation rejects forged time and missing vans", () => {
  const s = example();
  const p = optimize(s, { iterations: 5 });
  for (const change of [
    (q) => q.makespan++,
    (q) => q.deadline++,
    (q) => q.routes.pop(),
    (q) => q.routes.find((r) => r.stops.length).stops.at(-1).arrival++,
  ]) {
    const q = structuredClone(p);
    change(q);
    assert.equal(validatePlan(s, q).valid, false);
  }
});

test("replanning preserves a custom mission deadline instead of granting a fresh slot", async () => {
  const { createSimulation, advance, replanSnapshot } =
    await import("../src/engine/simulation.js");
  const s = example(5);
  const p = optimize(s, { iterations: 5 });
  const sim = advance(createSimulation(s, p), 1);
  assert.equal(replanSnapshot(s, sim).deadline, 4);
});
