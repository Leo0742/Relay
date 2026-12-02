import test from "node:test";
import assert from "node:assert/strict";
import { createScenario, validateScenario, SLOTS } from "../src/engine/scenario.js";
import { shortestPath, edgeTime } from "../src/engine/graph.js";
import { optimize, validatePlan } from "../src/engine/planner.js";
import {
  createSimulation,
  advance,
  replanSnapshot,
  attachPlan,
} from "../src/engine/simulation.js";
const toy = {
  nodes: [
    { id: "a", x: 0, y: 0 },
    { id: "b", x: 100, y: 0 },
    { id: "c", x: 50, y: 50 },
  ],
  edges: [
    { id: "ab", a: "a", b: "b", km: 2, minutes: 10, traffic: 1 },
    { id: "ac", a: "a", b: "c", km: 1, minutes: 2, traffic: 1 },
    { id: "cb", a: "c", b: "b", km: 1, minutes: 2, traffic: 1 },
  ],
  slot: "daytime",
  blocked: [],
};
test("A* finds minimum-time path, real distance and avoids closures", () => {
  assert.deepEqual(shortestPath(toy, "a", "b").nodes, ["a", "c", "b"]);
  assert.equal(shortestPath(toy, "a", "b").minutes, 4);
  assert.equal(shortestPath(toy, "a", "b").km, 2);
  assert.deepEqual(shortestPath({ ...toy, blocked: ["ac"] }, "a", "b").nodes, ["a", "b"]);
  assert.equal(shortestPath({ ...toy, blocked: ["ac", "ab"] }, "a", "b"), null);
});
test("traffic varies by weekday time period", () => {
  const s = createScenario();
  const e = s.edges.find((e) => e.arterial);
  assert.notEqual(edgeTime(e, "morning"), edgeTime(e, "night"));
});
for (const slot of Object.keys(SLOTS)) {
  for (const vanCount of [2, 3, 5]) {
    test(`feasible conserved plan: ${slot}, ${vanCount} vans`, () => {
      const s = createScenario({ slot, vanCount });
      const p = optimize(s, { iterations: 80, seed: 14 });
      assert.equal(p.feasible, true);
      assert.equal(p.unresolved, 0);
      assert.equal(
        p.finalInventory.reduce((a, b) => a + b, 0),
        180,
      );
      assert.deepEqual(
        p.finalInventory,
        s.zones.map((z) => z.target),
      );
      assert.ok(p.routes.every((r) => r.stops.every((x) => x.load >= 0 && x.load <= 10)));
      assert.ok(p.totalKm <= p.baselineKm + 1e-8);
      assert.equal(validatePlan(s, p).valid, true);
      const sim = advance(createSimulation(s, p), 10000);
      assert.equal(sim.status, "completed");
      assert.deepEqual(
        sim.inventory,
        s.zones.map((z) => z.target),
      );
      assert.equal(
        sim.vans.reduce((a, v) => a + v.load, 0),
        0,
      );
      assert.ok(Math.abs(sim.vans.reduce((a, v) => a + v.km, 0) - p.totalKm) < 1e-6);
    });
  }
}
test("seeded optimizer is reproducible; balanced input needs no travel", () => {
  const s = createScenario();
  assert.equal(
    optimize(s, { iterations: 70, seed: 2 }).totalKm,
    optimize(s, { iterations: 70, seed: 2 }).totalKm,
  );
  s.zones.forEach((z) => (z.stock = z.target));
  const p = optimize(s);
  assert.equal(p.totalKm, 0);
  assert.equal(p.feasible, true);
});
test("disconnected graph reports infeasible without inventing travel", () => {
  const s = createScenario();
  s.blocked = s.edges.map((e) => e.id);
  const p = optimize(s, { iterations: 10 });
  assert.equal(p.feasible, false);
  assert.ok(p.unresolved > 0);
  assert.equal(p.totalKm, 0);
});
test("scenario validation rejects bad totals, counts, references and numeric values", () => {
  const s = createScenario();
  assert.equal(validateScenario(s).valid, true);
  for (const bad of [
    { ...s, vans: [] },
    { ...s, zones: s.zones.map((z, i) => ({ ...z, stock: i ? z.stock : -1 })) },
    { ...s, edges: [{ ...s.edges[0], km: NaN }] },
    { ...s, blocked: ["missing-road"] },
    { ...s, slot: "weekend" },
    { ...s, vans: s.vans.map((v) => ({ ...v, capacity: 11 })) },
  ]) {
    assert.equal(validateScenario(bad).valid, false);
  }
});
test("mid-edge closure and replan preserve actual work, carried loads and inventory", () => {
  const s = createScenario();
  const p = optimize(s, { iterations: 40 });
  const sim = advance(createSimulation(s, p), 3.2);
  const carried = sim.vans.reduce((a, v) => a + v.load, 0);
  assert.equal(sim.inventory.reduce((a, b) => a + b, 0) + carried, 180);
  const closed = sim.vans.find((v) => v.activeEdge)?.activeEdge?.id ?? s.edges[0].id;
  const snap = replanSnapshot(s, sim, [closed]);
  const next = optimize(snap, { iterations: 60 });
  assert.equal(next.feasible, true);
  assert.ok(
    next.routes.every((r) => r.stops.every((st) => !st.path.edges.includes(closed))),
  );
  const resumed = attachPlan(sim, next, snap);
  const final = advance(resumed, 10000);
  assert.equal(final.status, "completed");
  assert.deepEqual(
    final.inventory,
    s.zones.map((z) => z.target),
  );
  assert.ok(final.elapsed >= sim.elapsed);
  assert.ok(
    final.vans.reduce((a, v) => a + v.km, 0) >= sim.vans.reduce((a, v) => a + v.km, 0),
  );
});
test("benchmark sizes use 150–200 scooters and 2–5 empty vans", () => {
  for (const difficulty of ["easy", "medium", "hard"]) {
    const s = createScenario({ difficulty });
    const n = s.zones.reduce((a, z) => a + z.stock, 0);
    assert.ok(n >= 150 && n <= 200);
    assert.ok(s.vans.length >= 2 && s.vans.length <= 5);
    assert.ok(s.vans.every((v) => v.load === 0 && v.capacity === 10));
  }
});

test("validation rejects malformed items and nonpositive traffic without throwing", () => {
  const s = createScenario();
  for (const bad of [
    { ...s, nodes: [null, null] },
    { ...s, edges: [null] },
    { ...s, zones: [null, null] },
    { ...s, vans: [null, null] },
    { ...s, slot: "__proto__" },
    ...[-1, 0, NaN].map((traffic) => ({
      ...s,
      edges: s.edges.map((e) => ({ ...e, traffic })),
    })),
    ...["pendingKm", "availableAt"].map((k) => ({
      ...s,
      vans: s.vans.map((v) => ({ ...v, [k]: -1000 })),
    })),
    { ...s, scooterTotal: 999 },
  ]) {
    assert.doesNotThrow(() => validateScenario(bad));
    assert.equal(validateScenario(bad).valid, false);
  }
});

test("A* equals independent Floyd-Warshall distances for every node pair and traffic slot", () => {
  for (const slot of Object.keys(SLOTS)) {
    const s = createScenario({ slot });
    s.blocked = ["r8-9", "r16-22"];
    const ids = s.nodes.map((n) => n.id);
    const n = ids.length;
    const d = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)),
    );
    for (const e of s.edges) {
      if (s.blocked.includes(e.id)) {
        continue;
      }
      const a = ids.indexOf(e.a);
      const b = ids.indexOf(e.b);
      d[a][b] = Math.min(d[a][b], edgeTime(e, slot));
      d[b][a] = d[a][b];
    }
    for (let k = 0; k < n; k++) {
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
        }
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        assert.ok(Math.abs(shortestPath(s, ids[i], ids[j]).minutes - d[i][j]) < 1e-7);
      }
    }
  }
});

test("exported full-mission metrics include work before a replan", async () => {
  const { planExport } = await import("../src/engine/export.js");
  const s = createScenario();
  const p = optimize(s, { iterations: 80 });
  const sim = advance(createSimulation(s, p), 11);
  const snapshot = replanSnapshot(s, sim, ["r0-1"]);
  const next = optimize(snapshot, { iterations: 80 });
  const resumed = attachPlan(sim, next, snapshot);
  const exported = planExport(snapshot, next, resumed);
  assert.equal(
    exported.mission.totalKm,
    sim.vans.reduce((a, v) => a + v.km, 0) + next.totalKm,
  );
  assert.equal(exported.mission.makespan, sim.elapsed + next.makespan);
  assert.equal(exported.execution.epoch, sim.elapsed);
  assert.equal(exported.mission.remainingPlanKm, next.totalKm);
});

test("custom inventory and graph survive traffic and van count changes", async () => {
  const { updateScenario } = await import("../src/engine/scenario.js");
  const s = createScenario();
  s.zones[0].stock += 10;
  s.zones[0].target += 10;
  s.scooterTotal = 190;
  for (const changes of [{ traffic: "heavy" }, { vanCount: 5 }]) {
    const next = updateScenario(s, changes);
    assert.deepEqual(next.zones, s.zones);
    assert.deepEqual(next.edges, s.edges);
    assert.equal(next.scooterTotal, 190);
    assert.equal(validateScenario(next).valid, true);
  }
});

test("untrusted display fields and initial execution offsets are rejected", () => {
  const s = createScenario();
  for (const bad of [
    {
      ...s,
      zones: s.zones.map((z, i) => (i ? z : { ...z, type: { bad: 1 } })),
    },
    {
      ...s,
      edges: s.edges.map((e, i) => (i ? e : { ...e, name: { bad: 1 } })),
    },
    { ...s, vans: s.vans.map((v) => ({ ...v, availableAt: 100 })) },
  ]) {
    assert.equal(validateScenario(bad, { initial: true }).valid, false);
  }
});
