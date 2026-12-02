import { writeFile, mkdir } from "node:fs/promises";
import { createScenario, SLOTS, validateScenario } from "../src/engine/scenario.js";
import { optimize, validatePlan, random } from "../src/engine/planner.js";
import {
  createSimulation,
  advance,
  replanSnapshot,
  attachPlan,
} from "../src/engine/simulation.js";
await mkdir(new URL("../reports/compliance/", import.meta.url), { recursive: true });
const rows = [];
const failures = [];
const rand = random(42026);
for (let trial = 0; trial < 60; trial++) {
  const s = createScenario({
    slot: Object.keys(SLOTS)[trial % 4],
    difficulty: ["easy", "medium", "hard"][trial % 3],
    scooterTotal: [150, 180, 200][trial % 3],
    vanCount: 2 + (trial % 4),
    traffic: ["normal", "heavy", "light"][trial % 3],
  });
  let p = optimize(s, { iterations: 650, seed: 14 });
  let sim = createSimulation(s, p);
  let blocked = [...s.blocked];
  const events = [];
  try {
    for (let event = 0; event < 5 && sim.status !== "completed"; event++) {
      sim = advance(sim, 0.3 + rand() * 5);
      const before = structuredClone(sim);
      const id =
        sim.vans.find((v) => v.activeEdge)?.activeEdge?.id ??
        s.edges[event % s.edges.length].id;
      if (event === 2) {
        blocked = s.edges.map((e) => e.id);
      } else if (event === 3) {
        blocked = [];
      } else {
        blocked = [...new Set([...blocked, id])];
      }
      const snapshot = replanSnapshot(s, sim, blocked);
      if (!validateScenario(snapshot).valid) {
        throw Error("Invalid snapshot");
      }
      p = optimize(snapshot, { iterations: 650, seed: 14 });
      const validation = validatePlan(snapshot, p);
      if (!validation.valid) {
        throw Error(validation.errors.join("|"));
      }
      sim = attachPlan(sim, p, snapshot);
      if (
        sim.elapsed !== before.elapsed ||
        JSON.stringify(sim.inventory) !== JSON.stringify(before.inventory) ||
        sim.vans.some(
          (v, i) =>
            v.km !== before.vans[i].km ||
            v.load !== before.vans[i].load ||
            v.completedStops !== before.vans[i].completedStops ||
            JSON.stringify(
              v.activeEdge && { id: v.activeEdge.id, remaining: v.activeEdge.remaining },
            ) !==
              JSON.stringify(
                before.vans[i].activeEdge && {
                  id: before.vans[i].activeEdge.id,
                  remaining: before.vans[i].activeEdge.remaining,
                },
              ),
        )
      ) {
        throw Error("Replan changed physical state");
      }
      if (
        sim.inventory.reduce((a, n) => a + n, 0) +
          sim.vans.reduce((a, v) => a + v.load, 0) !==
        s.scooterTotal
      ) {
        throw Error("Conservation violation");
      }
      events.push({
        closed: blocked.length,
        feasible: p.feasible,
        computeMs: p.computeMs,
      });
    }
    const snapshot = replanSnapshot(s, sim, []);
    p = optimize(snapshot, { iterations: 650, seed: 14 });
    const baseTime = sim.elapsed;
    const baseKm = sim.vans.reduce((a, v) => a + v.km, 0);
    sim = attachPlan(sim, p, snapshot);
    for (
      let i = 0;
      i < 3000 && (sim.status === "ready" || sim.status === "running");
      i++
    ) {
      sim = advance(sim, 0.47);
      if (
        sim.inventory.some((n) => n < 0) ||
        sim.vans.some((v) => v.load < 0 || v.load > 10) ||
        sim.inventory.reduce((a, n) => a + n, 0) +
          sim.vans.reduce((a, v) => a + v.load, 0) !==
          s.scooterTotal
      ) {
        throw Error("Invalid replay state");
      }
    }
    if (
      sim.status !== "completed" ||
      Math.abs(sim.elapsed - baseTime - p.makespan) > 1e-6 ||
      Math.abs(sim.vans.reduce((a, v) => a + v.km, 0) - baseKm - p.totalKm) > 1e-6
    ) {
      throw Error("Final state or mission metrics mismatch");
    }
    rows.push({ trial, pass: true, events });
  } catch (error) {
    failures.push({ trial, error: error.message, events });
    rows.push({ trial, pass: false, events });
  }
}
const result = {
  cases: rows.length,
  passed: rows.filter((r) => r.pass).length,
  incidents: rows.flatMap((r) => r.events).length,
  maxReplanMs: Math.max(...rows.flatMap((r) => r.events.map((e) => e.computeMs))),
  failures,
  rows,
};
await writeFile(
  new URL("../reports/compliance/incident-results.json", import.meta.url),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify({ ...result, rows: undefined }));
if (failures.length) {
  process.exitCode = 1;
}
