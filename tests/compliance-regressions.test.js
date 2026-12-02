import test from "node:test";
import assert from "node:assert/strict";
import { createScenario, validateScenario } from "../src/engine/scenario.js";
import { optimize, validatePlan } from "../src/engine/planner.js";
import { createSimulation, advance } from "../src/engine/simulation.js";

test("imported node IDs with separators cannot alias cached graph paths", () => {
  const s = createScenario({ scooterTotal: 150, vanCount: 2 });
  s.nodes = [
    { id: "a|b", x: 10, y: 10 },
    { id: "c", x: 20, y: 10 },
    { id: "a", x: 10, y: 20 },
    { id: "b|c", x: 20, y: 20 },
  ];
  s.edges = [];
  for (let a = 0; a < 4; a++) {
    for (let b = a + 1; b < 4; b++) {
      s.edges.push({
        id: `e${a}-${b}`,
        a: s.nodes[a].id,
        b: s.nodes[b].id,
        km: a === 0 && b === 1 ? 1 : 2,
        minutes: 2,
        traffic: 1,
      });
    }
  }
  s.zones = s.nodes.map((n, i) => ({
    id: `z${i}`,
    node: n.id,
    name: n.id,
    stock: [50, 20, 50, 30][i],
    target: [40, 30, 40, 40][i],
  }));
  s.vans = s.vans.map((v, i) => ({ ...v, node: s.nodes[i * 2].id }));
  assert.equal(validateScenario(s, { initial: true }).valid, true);
  const p = optimize(s, { iterations: 80 });
  assert.equal(validatePlan(s, p).valid, true);
  const final = advance(createSimulation(s, p), 10000);
  assert.equal(final.status, "completed");
  assert.deepEqual(
    final.inventory,
    s.zones.map((z) => z.target),
  );
});

test("hard morning with two vans can consolidate pickups and finish within the slot", () => {
  const s = createScenario({
    difficulty: "hard",
    slot: "morning",
    scooterTotal: 150,
    vanCount: 2,
    traffic: "normal",
  });
  const p = optimize(s, { iterations: 650, seed: 14 });
  assert.equal(p.feasible, true);
  assert.equal(p.onTime, true);
  assert.equal(validatePlan(s, p).valid, true);
  const final = advance(createSimulation(s, p), 10000);
  assert.equal(final.status, "completed");
  assert.ok(final.elapsed <= 180);
  assert.ok(final.vans.every((v) => v.load === 0));
});
