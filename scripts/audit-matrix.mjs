import { writeFile, mkdir } from "node:fs/promises";
import { createScenario, SLOTS, validateScenario } from "../src/engine/scenario.js";
import { optimize, validatePlan } from "../src/engine/planner.js";
import { createSimulation, advance } from "../src/engine/simulation.js";
await mkdir(new URL("../reports/compliance/", import.meta.url), { recursive: true });
const rows = [];
const failures = [];
const late = [];
let ordinal = 0;
for (const difficulty of ["easy", "medium", "hard"]) {
  for (const slot of Object.keys(SLOTS)) {
    for (const scooterTotal of [150, 160, 170, 180, 190, 200]) {
      for (const vanCount of [2, 3, 4, 5]) {
        for (const traffic of ["light", "normal", "heavy"]) {
          const s = createScenario({ difficulty, slot, scooterTotal, vanCount, traffic });
          const key = { difficulty, slot, scooterTotal, vanCount, traffic };
          const p = optimize(s, { iterations: 650, seed: 14 });
          const validation = validatePlan(s, p);
          let sim = createSimulation(s, p);
          let peak = 0;
          let minStock = Infinity;
          let invariants = true;
          let steps = 0;
          while (
            sim.status !== "completed" &&
            sim.status !== "infeasible" &&
            steps++ < 2000
          ) {
            sim = advance(sim, 0.73);
            peak = Math.max(peak, ...sim.vans.map((v) => v.load));
            minStock = Math.min(minStock, ...sim.inventory);
            invariants &&=
              sim.inventory.every(Number.isInteger) &&
              sim.inventory.every((n) => n >= 0) &&
              sim.vans.every(
                (v) => Number.isInteger(v.load) && v.load >= 0 && v.load <= 10,
              ) &&
              sim.inventory.reduce((a, b) => a + b, 0) +
                sim.vans.reduce((a, v) => a + v.load, 0) ===
                scooterTotal;
          }
          const km = sim.vans.reduce((sum, v) => sum + v.km, 0);
          const correct =
            validateScenario(s, { initial: true }).valid &&
            validation.valid &&
            p.feasible &&
            p.unresolved === 0 &&
            sim.status === "completed" &&
            invariants &&
            Math.abs(sim.elapsed - p.makespan) < 1e-6 &&
            Math.abs(km - p.totalKm) < 1e-6;
          const row = {
            ...key,
            correct,
            feasible: p.feasible,
            onTime: p.onTime,
            makespan: p.makespan,
            km: p.totalKm,
            computeMs: p.computeMs,
            peak,
            minStock,
            simulation: sim.status,
            invariants,
          };
          rows.push(row);
          if (!correct) {
            failures.push({ ...row, validation });
          }
          if (!p.onTime) {
            late.push(row);
          }
          if (++ordinal % 100 === 0) {
            console.log(`${ordinal}/864`);
          }
        }
      }
    }
  }
}
const result = {
  generatedAt: new Date().toISOString(),
  cases: rows.length,
  correct: rows.filter((r) => r.correct).length,
  onTime: rows.filter((r) => r.onTime).length,
  failures,
  late,
  maxComputeMs: Math.max(...rows.map((r) => r.computeMs)),
  rows,
};
await writeFile(
  new URL("../reports/compliance/matrix-results.json", import.meta.url),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify({ ...result, rows: undefined, late: late.slice(0, 12) }));
if (failures.length) {
  process.exitCode = 1;
}
