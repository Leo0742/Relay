import test from "node:test";
import assert from "node:assert/strict";
import { shortestPath, edgeTime } from "../src/engine/graph.js";
import { validateScenario } from "../src/engine/scenario.js";
import { optimize } from "../src/engine/planner.js";

const small = () => ({
  slot: "morning",
  traffic: "normal",
  scooterTotal: 150,
  blocked: [],
  nodes: [
    { id: "A", x: 10, y: 10 },
    { id: "B", x: 100, y: 10 },
  ],
  edges: [{ id: "AB", a: "A", b: "B", km: 1, minutes: 2, traffic: 1, directed: true }],
  zones: [
    { id: "a", name: "A", node: "A", stock: 150, target: 144 },
    { id: "b", name: "B", node: "B", stock: 0, target: 6 },
  ],
  vans: [
    { id: "v0", name: "First", node: "A", capacity: 10, load: 0 },
    { id: "v1", name: "Second", node: "B", capacity: 10, load: 0 },
  ],
});

test("a directed road cannot be travelled backwards", () => {
  const s = small();
  assert.equal(shortestPath(s, "B", "A"), null);
  assert.deepEqual(shortestPath(s, "A", "B").edges, ["AB"]);
});

test("imported per-period road times are used without a second traffic multiplier", () => {
  const edge = {
    ...small().edges[0],
    travelMinutes: { morning: 2, daytime: 3, evening: 5, night: 1 },
  };
  assert.equal(edgeTime(edge, "evening", "heavy"), 5);
});

test("a valid map can contain all 52 benchmark stations", () => {
  const s = small();
  s.nodes = Array.from({ length: 52 }, (_, i) => ({ id: `n${i}`, x: i * 10, y: 10 }));
  s.edges = s.nodes
    .slice(1)
    .map((n, i) => ({ id: `e${i}`, a: `n${i}`, b: n.id, km: 1, minutes: 1 }));
  s.zones = s.nodes.map((n, i) => ({
    id: `s${i}`,
    name: `Zone ${i}`,
    node: n.id,
    stock: 3,
    target: 3,
  }));
  s.vans = s.vans.map((v) => ({ ...v, node: "n0" }));
  s.scooterTotal = 156;
  assert.deepEqual(validateScenario(s, { initial: true }).errors, []);
});

test("instant handling leaves only the two-minute drive in the plan", () => {
  const s = { ...small(), serviceMinutesPerStop: 0, serviceMinutesPerScooter: 0 };
  const plan = optimize(s, { baselineOnly: true });
  assert.equal(plan.feasible, true);
  assert.equal(plan.makespan, 2);
  assert.equal(plan.totalKm, 1);
});

test("malformed benchmark labels are rejected before the interface renders them", () => {
  const scenario = { ...small(), benchmark: { version: 2, id: { bad: true } } };
  assert.equal(validateScenario(scenario, { initial: true }).valid, false);
});
