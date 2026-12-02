import { createScenario, SLOTS } from "./scenario.js";
import { optimize, validatePlan } from "./planner.js";
import { createSimulation, advance, replanSnapshot, attachPlan } from "./simulation.js";
export function benchmarkCases() {
  return [
    {
      id: "easy",
      label: "Easy · local redistribution",
      scenario: createScenario({ difficulty: "easy", scooterTotal: 150 }),
    },
    {
      id: "medium",
      label: "Medium · morning commute",
      scenario: createScenario({ difficulty: "medium", scooterTotal: 180 }),
    },
    {
      id: "hard",
      label: "Hard · evening + 3 closures",
      scenario: createScenario({
        difficulty: "hard",
        slot: "evening",
        scooterTotal: 200,
      }),
    },
    {
      id: "daytime",
      label: "Daytime · business demand",
      scenario: createScenario({ slot: "daytime" }),
    },
    {
      id: "night",
      label: "Night · prepare for morning",
      scenario: createScenario({ slot: "night" }),
    },
    {
      id: "live",
      label: "Live incident · mid-route closure",
      scenario: createScenario(),
      live: true,
    },
  ];
}
export function runBenchmarks({
  iterations = 450,
  seeds = [14, 41, 73],
  cases = benchmarkCases(),
} = {}) {
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    algorithm: "A* + seeded simulated annealing",
    iterations,
    seeds,
    notes:
      "Local synthetic benchmark, not an instructor-approved shared benchmark. Travel times include handling (0.25 + 0.12 min per scooter per stop). Live incident totals include completed work and the entered edge.",
    results: cases.map((c) => {
      const scooterTotal =
        c.scenario.scooterTotal ??
        c.scenario.zones.reduce((sum, zone) => sum + zone.stock, 0) +
          c.scenario.vans.reduce((sum, van) => sum + van.load, 0);
      const runs = seeds.map((seed) => {
        let scenario = c.scenario;
        let plan = optimize(scenario, { iterations, seed });
        let sim;
        let replanMs = null;
        let totalKm = plan.totalKm;
        let makespan = plan.makespan;
        let valid = validatePlan(scenario, plan).valid;
        let baselineKm = plan.baselineKm;
        let baselineMakespan = plan.baselineMakespan;
        if (c.live) {
          sim = advance(createSimulation(scenario, plan), 3.2);
          const e =
            sim.vans.find((v) => v.activeEdge)?.activeEdge?.id ?? scenario.edges[0].id;
          const snap = replanSnapshot(scenario, sim, [e]);
          plan = optimize(snap, { iterations, seed });
          replanMs = plan.computeMs;
          const baseline = optimize(snap, { baselineOnly: true });
          const spent = sim.vans.reduce((a, v) => a + v.km, 0);
          totalKm = spent + plan.totalKm;
          makespan = sim.elapsed + plan.makespan;
          baselineKm = spent + baseline.totalKm;
          baselineMakespan = sim.elapsed + baseline.makespan;
          valid &&= validatePlan(snap, plan).valid;
          sim = advance(attachPlan(sim, plan, snap), 10000);
        } else {
          sim = advance(createSimulation(scenario, plan), 10000);
        }
        return {
          seed,
          totalKm,
          makespan,
          baselineKm,
          baselineMakespan,
          computeMs: plan.computeMs,
          replanMs,
          feasible: plan.feasible,
          unresolved: plan.unresolved,
          capacityValid: plan.routes.every((r) => r.maxLoad <= 10),
          planValid: valid,
          simulationComplete: sim.status === "completed",
          conserved:
            sim.inventory.reduce((a, x) => a + x, 0) +
              sim.vans.reduce((a, v) => a + v.load, 0) ===
            scooterTotal,
          onTime: makespan <= (scenario.deadline ?? SLOTS[scenario.slot].deadline),
        };
      });
      const avg = (k) => runs.reduce((a, r) => a + r[k], 0) / runs.length;
      return {
        id: c.id,
        label: c.label,
        scooters: scooterTotal,
        vans: c.scenario.vans.length,
        zones: c.scenario.zones.length,
        roads: c.scenario.edges.length,
        slot: c.scenario.slot,
        totalKm: avg("totalKm"),
        makespan: avg("makespan"),
        baselineKm: avg("baselineKm"),
        computeMs: avg("computeMs"),
        improvement:
          (100 * (avg("baselineKm") - avg("totalKm"))) / (avg("baselineKm") || 1),
        passed: runs.every(
          (r) =>
            r.feasible &&
            r.unresolved === 0 &&
            r.capacityValid &&
            r.planValid &&
            r.simulationComplete &&
            r.conserved &&
            r.onTime,
        ),
        runs,
      };
    }),
  };
}
