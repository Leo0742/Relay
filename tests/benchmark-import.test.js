import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { parseBenchmarkArchive } from "../src/engine/benchmark-import.js";
import {
  validatePortableCase,
  evaluatePortable,
  solvePortable,
  runPortableCase,
} from "../src/engine/portable-benchmark.js";
import { createScenario } from "../src/engine/scenario.js";
const fixture = () => ({
  version: 1,
  id: "transfer",
  difficulty: "edge",
  period: "morning",
  distance_model: "euclidean_km",
  speed_kmh: 30,
  service_minutes_per_scooter: 0.5,
  weights: { unmet_target: 100, uncollected: 50, distance_km: 1 },
  depot: { x_km: 0, y_km: 0 },
  stations: [
    {
      id: "a",
      kind: "residential",
      x_km: 1,
      y_km: 0,
      available: 3,
      low_battery: 2,
      target: 0,
      collection_required: 2,
    },
    {
      id: "b",
      kind: "business",
      x_km: 2,
      y_km: 0,
      available: 0,
      low_battery: 0,
      target: 3,
      collection_required: 0,
    },
  ],
  trucks: [{ id: "v0", capacity: 3, shift_minutes: 120, max_distance_km: 40 }],
});
const zip = (entries) =>
  zipSync(
    Object.fromEntries(
      Object.entries(entries).map(([name, x]) => [
        name,
        strToU8(typeof x === "string" ? x : JSON.stringify(x)),
      ]),
    ),
  );
test("ZIP loads only inputs, preserves portable capacities and ignores scripts/results", async () => {
  const c = fixture();
  const parsed = await parseBenchmarkArchive(
    zip({
      "benchmarks/cases/test.json": c,
      "benchmarks/benchmark.py": 'raise Exception("must never execute")',
      "benchmarks/results/old.json": { routes: [] },
    }),
  );
  assert.equal(parsed.cases.length, 1);
  assert.equal(parsed.cases[0].format, "portable-v1");
  assert.equal(parsed.cases[0].input.trucks[0].capacity, 3);
});
test("ZIP accepts Relay exported inputs as well as raw scenario files", async () => {
  const c = createScenario();
  for (const input of [c, [{ id: "sample", label: "Sample", scenario: c }]]) {
    const parsed = await parseBenchmarkArchive(zip({ "nested/inputs.json": input }));
    assert.equal(parsed.cases.length, 1);
    assert.equal(parsed.cases[0].format, "relay");
    assert.equal(parsed.cases[0].scenario.scooterTotal, 180);
  }
});
test("manifest verifies original file SHA-256 and rejects missing or altered cases", async () => {
  const raw = JSON.stringify(fixture());
  const bytes = strToU8(raw);
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
  const manifest = {
    version: 1,
    total_cases: 1,
    cases: [{ id: "transfer", file: "cases/test.json", sha256: digest }],
  };
  const valid = { "set/manifest.json": manifest, "set/cases/test.json": raw };
  assert.equal((await parseBenchmarkArchive(zip(valid))).cases.length, 1);
  await assert.rejects(
    () => parseBenchmarkArchive(zip({ ...valid, "set/cases/test.json": raw + " " })),
    /checksum/i,
  );
  await assert.rejects(
    () => parseBenchmarkArchive(zip({ "set/manifest.json": manifest })),
    /missing/i,
  );
});
test("bad archive, invalid cases, duplicate IDs and unsafe paths report a useful error", async () => {
  await assert.rejects(() => parseBenchmarkArchive(strToU8("not a zip")), /ZIP/i);
  await assert.rejects(
    () => parseBenchmarkArchive(zip({ "nothing.txt": "hello" })),
    /no.*scenario|no.*case/i,
  );
  await assert.rejects(
    () => parseBenchmarkArchive(zip({ "a.json": fixture(), "b.json": fixture() })),
    /duplicate/i,
  );
  await assert.rejects(
    () => parseBenchmarkArchive(zip({ "../a.json": fixture() })),
    /path/i,
  );
  const c = fixture();
  c.trucks[0].capacity = 0;
  await assert.rejects(
    () => parseBenchmarkArchive(zip({ "cases/bad.json": c })),
    /capacity/i,
  );
});
test("portable evaluation includes depot return, charged/low loads and handling", () => {
  const c = fixture();
  const solution = {
    routes: [
      {
        truck_id: "v0",
        stops: [
          { station_id: "a", pickup: 3 },
          { station_id: "b", drop: 3 },
          { station_id: "a", collect: 2 },
        ],
      },
    ],
  };
  const m = evaluatePortable(c, solution);
  assert.equal(m.distance_km, 4);
  assert.equal(m.vehicle_minutes, 13);
  assert.equal(m.unmet_target, 0);
  assert.equal(m.uncollected, 0);
  assert.equal(m.score, 4);
  assert.equal(m.conserved, true);
});
test("portable evaluation rejects overload, stock overdraft, repeats and shift/route budget violations", () => {
  const c = fixture();
  for (const solution of [
    {
      routes: [{ truck_id: "v0", stops: [{ station_id: "a", pickup: 3, collect: 2 }] }],
    },
    { routes: [{ truck_id: "v0", stops: [{ station_id: "a", pickup: 4 }] }] },
    {
      routes: [{ truck_id: "v0", stops: [{ station_id: "depot", pickup: 1 }] }],
    },
    { routes: [{ truck_id: "missing", stops: [] }] },
  ]) {
    assert.throws(() => evaluatePortable(c, solution));
  }
  const short = fixture();
  short.trucks[0].shift_minutes = 0;
  assert.throws(
    () =>
      evaluatePortable(short, {
        routes: [{ truck_id: "v0", stops: [{ station_id: "a" }] }],
      }),
    /shift/i,
  );
});
test("zero vans and inadequate supply are valid partial outcomes", () => {
  const c = fixture();
  c.trucks = [];
  assert.equal(validatePortableCase(c).valid, true);
  const r = runPortableCase(c, { iterations: 8 });
  assert.equal(r.valid, true);
  assert.equal(r.unmet, 3);
  assert.equal(r.uncollected, 2);
  assert.equal(r.complete, false);
  assert.equal(r.totalKm, 0);
});
test("portable solver preserves exact input rules, is seeded and cannot worsen weighted score", () => {
  const c = fixture();
  const a = solvePortable(c, { iterations: 12, seed: 14 });
  const b = solvePortable(c, { iterations: 12, seed: 14 });
  assert.deepEqual(a.solution, b.solution);
  assert.ok(a.metrics.score <= a.baselineMetrics.score);
  assert.equal(a.metrics.unmet_target, 0);
  assert.equal(a.metrics.uncollected, 0);
  assert.equal(evaluatePortable(c, a.solution).conserved, true);
});

test("explicit null actions are invalid and partial results never export passed true", () => {
  const c = fixture();
  for (const key of ["pickup", "drop", "collect"]) {
    assert.throws(
      () =>
        evaluatePortable(c, {
          routes: [{ truck_id: "v0", stops: [{ station_id: "a", [key]: null }] }],
        }),
      /integer/i,
    );
  }
  c.trucks = [];
  const r = runPortableCase(c, { iterations: 1 });
  assert.equal(r.valid, true);
  assert.equal(r.complete, false);
  assert.notEqual(r.passed, true);
});
