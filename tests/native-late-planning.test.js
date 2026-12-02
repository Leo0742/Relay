import test from "node:test";
import assert from "node:assert/strict";
import { createScenario } from "../src/engine/scenario.js";
import { optimize, validatePlan } from "../src/engine/planner.js";
import { createSimulation, advance } from "../src/engine/simulation.js";

// A distance-ranked stop decoder previously returned 185.54 min even though a
// three-van schedule can meet the unchanged 180-minute morning deadline.
test("deadline recovery completes the hard morning mission with three vans in heavy traffic", () => {
  const scenario = createScenario({
    difficulty: "hard",
    slot: "morning",
    scooterTotal: 180,
    vanCount: 3,
    traffic: "heavy",
  });
  const plan = optimize(scenario, { iterations: 650, seed: 14 });
  assert.equal(plan.feasible, true);
  assert.equal(plan.onTime, true, `Makespan ${plan.makespan} exceeds ${plan.deadline}`);
  assert.equal(validatePlan(scenario, plan).valid, true);
  const simulation = advance(createSimulation(scenario, plan), 10000);
  assert.equal(simulation.status, "completed");
  assert.ok(simulation.elapsed <= 180);
  assert.deepEqual(
    simulation.inventory,
    scenario.zones.map((zone) => zone.target),
  );
  assert.ok(simulation.vans.every((van) => van.load === 0));
});
