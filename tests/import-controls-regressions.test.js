import test from "node:test";
import assert from "node:assert/strict";
import { validateScenario, updateScenario } from "../src/engine/scenario.js";
import { runBenchmarks } from "../src/engine/benchmark.js";

function customScenario() {
  return {
    slot: "morning",
    traffic: "normal",
    scooterTotal: 180,
    nodes: [
      { id: "a", x: 0, y: 0 },
      { id: "b", x: 100, y: 0 },
    ],
    edges: [{ id: "ab", a: "a", b: "b", km: 1, minutes: 1 }],
    zones: [
      {
        id: "home",
        node: "a",
        name: "Home",
        type: "Residential",
        stock: 100,
        target: 90,
      },
      {
        id: "office",
        node: "b",
        name: "Office",
        type: "Business",
        stock: 80,
        target: 90,
      },
    ],
    vans: [
      { id: "van-extra-2", name: "First", node: "a", capacity: 10, load: 0 },
      { id: "van-extra-2-1", name: "Second", node: "b", capacity: 10, load: 0 },
    ],
    blocked: [],
  };
}

test("custom type names inherited from Object use default demand when changing slots", () => {
  for (const type of ["constructor", "__proto__", "toString"]) {
    const scenario = customScenario();
    scenario.zones[0].type = type;
    assert.equal(validateScenario(scenario, { initial: true }).valid, true);
    const updated = updateScenario(scenario, { slot: "daytime" });
    assert.deepEqual(
      updated.zones.map((zone) => zone.target),
      [45, 135],
      type,
    );
    assert.equal(validateScenario(updated, { initial: true }).valid, true);
  }
});

test("adding vans preserves imported IDs and creates unique IDs despite collisions", () => {
  const scenario = customScenario();
  assert.equal(validateScenario(scenario, { initial: true }).valid, true);
  const updated = updateScenario(scenario, { vanCount: 5 });
  assert.deepEqual(updated.vans.slice(0, 2), scenario.vans);
  assert.equal(updated.vans.length, 5);
  assert.equal(new Set(updated.vans.map((van) => van.id)).size, 5);
  assert.equal(validateScenario(updated, { initial: true }).valid, true);
});

test("native benchmarks derive inventory totals when optional scooterTotal is omitted", () => {
  const scenario = customScenario();
  delete scenario.scooterTotal;
  assert.equal(validateScenario(scenario, { initial: true }).valid, true);
  const result = runBenchmarks({
    cases: [{ id: "optional-total", scenario }],
    iterations: 0,
    seeds: [14],
  }).results[0];
  assert.equal(result.scooters, 180);
  assert.equal(result.runs[0].simulationComplete, true);
  assert.equal(result.runs[0].conserved, true);
  assert.equal(result.passed, true);
});
