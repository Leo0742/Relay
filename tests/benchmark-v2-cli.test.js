import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, readdir, access, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { zipSync, strToU8 } from "fflate";

const root = resolve(import.meta.dirname, "..");
const run = (script, args) =>
  new Promise((accept, reject) => {
    const child = spawn(process.execPath, [script, ...args], { cwd: root });
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => accept({ code, stdout, stderr }));
  });
// A 52-station directed ring catches the old 50-zone import limit and Euclidean routing.
const fixture = (id = "hard_52", balanced = false) => ({
  version: 2,
  id,
  difficulty: "hard",
  period: "daytime",
  day_type: "weekday",
  distance_model: "weighted_graph",
  deadline_minutes: 420,
  nodes: Array.from({ length: 52 }, (_, i) => ({ id: `n${i}`, x_km: i, y_km: 0 })),
  edges: Array.from({ length: 52 }, (_, i) => ({
    id: `e${i}`,
    from: `n${i}`,
    to: `n${(i + 1) % 52}`,
    distance_km: 1,
    travel_minutes: { morning: 1, daytime: 1, evening: 1, night: 1 },
  })),
  stations: [
    { id: "a", node_id: "n0", available: 80, target: balanced ? 80 : 75 },
    { id: "b", node_id: "n1", available: 70, target: balanced ? 70 : 75 },
    ...Array.from({ length: 50 }, (_, i) => ({
      id: `idle${i}`,
      node_id: `n${i + 2}`,
      available: 0,
      target: 0,
    })),
  ],
  trucks: ["v0", "v1"].map((id) => ({
    id,
    start_node_id: "n0",
    capacity: 10,
    initial_load: 0,
  })),
  events: [],
});
async function archive(directory, cases) {
  const entries = {};
  const manifest = { version: 2, total_cases: cases.length, cases: [] };
  for (const input of cases) {
    const file = `cases/${input.id}.json`;
    const bytes = strToU8(JSON.stringify(input));
    const digest = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString(
      "hex",
    );
    entries[`benchmarks/${file}`] = bytes;
    manifest.cases.push({ id: input.id, file, sha256: digest });
  }
  entries["benchmarks/manifest.json"] = strToU8(JSON.stringify(manifest));
  entries["benchmarks/benchmark.py"] = strToU8(
    "raise Exception('archive code must not run')",
  );
  const path = join(directory, "cases.zip");
  await writeFile(path, zipSync(entries));
  return path;
}
async function workspace(t) {
  const directory = await mkdtemp(join(tmpdir(), "relay-v2-cli-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test(
  "v2 CLI solves a 52-station archive using strict explicit paths and saves exact input",
  { timeout: 120000 },
  async (t) => {
    const directory = await workspace(t);
    const input = fixture();
    const path = await archive(directory, [input]);
    const destination = join(directory, "output");
    const result = await run("scripts/benchmark-v2.mjs", [
      path,
      destination,
      "--iterations",
      "1",
      "--workers",
      "2",
    ]);
    assert.equal(result.code, 0, result.stderr);
    const summary = JSON.parse(await readFile(join(destination, "summary.json"), "utf8"));
    assert.equal(summary.caseCount, 1);
    assert.equal(summary.complete, 1);
    assert.equal(summary.incomplete, 0);
    assert.equal(summary.errors, 0);
    assert.equal(summary.manifestChecksumsVerified, true);
    const row = summary.results[0];
    assert.equal(row.case_id, "hard_52");
    assert.equal(row.distance_km, 1);
    assert.equal(row.makespan_minutes, 1);
    const solution = JSON.parse(
      await readFile(join(destination, row.solution_file), "utf8"),
    );
    assert.deepEqual(Object.keys(solution), ["routes"]);
    const stops = solution.routes.flatMap((route) => route.stops);
    assert.ok(stops.length >= 2);
    assert.ok(stops.every((stop) => Array.isArray(stop.edge_ids)));
    assert.ok(
      stops.some((stop) => stop.station_id === "a" && stop.edge_ids.length === 0),
    );
    assert.ok(
      stops.some((stop) => stop.station_id === "b" && stop.edge_ids.join() === "e0"),
    );
    assert.deepEqual(
      JSON.parse(await readFile(join(destination, row.input_file), "utf8")),
      input,
    );
    assert.match(await readFile(join(destination, "results.csv"), "utf8"), /distance_km/);
  },
);

test(
  "batch keeps valid partial cases and deterministic input order across workers",
  { timeout: 120000 },
  async (t) => {
    const directory = await workspace(t);
    const disconnected = fixture("unreachable");
    disconnected.edges = disconnected.edges.filter((edge) => edge.id !== "e0");
    const path = await archive(directory, [fixture("balanced", true), disconnected]);
    const summaries = [];
    for (const workers of [1, 2]) {
      const destination = join(directory, `output-${workers}`);
      const result = await run("scripts/benchmark-v2.mjs", [
        path,
        destination,
        "--iterations",
        "1",
        "--workers",
        String(workers),
      ]);
      assert.equal(result.code, 1, result.stderr);
      const summary = JSON.parse(
        await readFile(join(destination, "summary.json"), "utf8"),
      );
      assert.equal(summary.caseCount, 2);
      assert.equal(summary.complete, 1);
      assert.equal(summary.incomplete, 1);
      assert.equal(summary.errors, 0);
      assert.deepEqual(
        summary.results.map((row) => row.case_id),
        ["balanced", "unreachable"],
      );
      assert.equal(summary.results[1].status, "incomplete");
      assert.equal(summary.results[1].unmet_target, 5);
      summaries.push(summary);
      assert.equal((await readdir(join(destination, "inputs"))).length, 2);
      assert.equal((await readdir(join(destination, "solutions"))).length, 2);
    }
    assert.deepEqual(
      summaries[0].results.map(({ runtime_ms, ...row }) => row),
      summaries[1].results.map(({ runtime_ms, ...row }) => row),
    );
  },
);

test(
  "benchmark:zip dispatches graph-v2 archives to native v2 runner",
  { timeout: 120000 },
  async (t) => {
    const directory = await workspace(t);
    const path = await archive(directory, [fixture("balanced", true)]);
    const destination = join(directory, "output");
    const result = await run("scripts/benchmark-archive.mjs", [
      path,
      destination,
      "--iterations",
      "1",
    ]);
    assert.equal(result.code, 0, result.stderr);
    await access(join(destination, "summary.json"));
    const summary = JSON.parse(await readFile(join(destination, "summary.json"), "utf8"));
    assert.equal(summary.method, "relay-native-v2-explicit");
    assert.equal(summary.complete, 1);
  },
);

test("v2 CLI rejects zero worker count with a useful error", async (t) => {
  const directory = await workspace(t);
  const path = await archive(directory, [fixture("balanced", true)]);
  const result = await run("scripts/benchmark-v2.mjs", [
    path,
    join(directory, "output"),
    "--workers",
    "0",
  ]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /workers.*positive integer/i);
});

test(
  "batch classifies a solver exception without dropping neighboring inputs",
  { timeout: 120000 },
  async (t) => {
    const directory = await workspace(t);
    const { runBenchmarkV2Archive } = await import("../scripts/benchmark-v2.mjs");
    const report = await runBenchmarkV2Archive(
      {
        verified: false,
        cases: [
          { id: "bad", format: "graph-v2", input: { ...fixture("bad"), nodes: [] } },
          { id: "good", format: "graph-v2", input: fixture("good", true) },
        ],
      },
      join(directory, "output"),
      { iterations: 1, workers: 2 },
    );
    assert.equal(report.caseCount, 2);
    assert.equal(report.errors, 1);
    assert.equal(report.complete, 1);
    assert.equal(report.results[0].status, "error");
    assert.ok(report.results[0].error);
    assert.equal(report.results[0].solution_file, null);
    assert.equal(report.results[1].status, "complete");
  },
);

test("explicit solution contract rejects an omitted edge list", async () => {
  const { validateExplicitV2Solution } = await import("../scripts/benchmark-v2.mjs");
  assert.throws(
    () =>
      validateExplicitV2Solution({
        routes: [{ truck_id: "v0", stops: [{ station_id: "a", pickup: 5 }] }],
      }),
    /explicit edge_ids/i,
  );
  assert.doesNotThrow(() =>
    validateExplicitV2Solution({
      routes: [{ truck_id: "v0", stops: [{ station_id: "a", pickup: 5, edge_ids: [] }] }],
    }),
  );
});

test(
  "independent checker rejects implicit paths and retains every case",
  { timeout: 120000 },
  async (t) => {
    const directory = await workspace(t);
    const valid = {
      routes: [
        {
          truck_id: "v0",
          stops: [
            { station_id: "a", pickup: 5, edge_ids: [] },
            { station_id: "b", drop: 5, edge_ids: ["e0"] },
          ],
        },
      ],
    };
    const implicit = structuredClone(valid);
    delete implicit.routes[0].stops[0].edge_ids;
    await writeFile(join(directory, "input.json"), JSON.stringify(fixture("strict")));
    await writeFile(join(directory, "valid.json"), JSON.stringify(valid));
    await writeFile(join(directory, "implicit.json"), JSON.stringify(implicit));
    await writeFile(
      join(directory, "summary.json"),
      JSON.stringify({
        results: [
          {
            case_id: "strict",
            input_file: "input.json",
            solution_file: "valid.json",
            complete: true,
            distance_km: 1,
            makespan_minutes: 1,
            unmet_target: 0,
          },
          {
            case_id: "implicit",
            input_file: "input.json",
            solution_file: "implicit.json",
            complete: true,
            distance_km: 1,
            makespan_minutes: 1,
            unmet_target: 0,
          },
        ],
      }),
    );
    const result = await new Promise((accept, reject) => {
      const child = spawn("python3", ["scripts/evaluate-benchmark-v2.py", directory], {
        cwd: root,
      });
      let stderr = "";
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("error", reject);
      child.on("close", (code) => accept({ code, stderr }));
    });
    assert.equal(result.code, 1, result.stderr);
    const report = JSON.parse(
      await readFile(join(directory, "evaluation-summary.json"), "utf8"),
    );
    assert.equal(report.caseCount, 2);
    assert.equal(report.complete, 1);
    assert.equal(report.valid, 1);
    assert.equal(report.onTime, 1);
    assert.equal(report.errors, 1);
    assert.equal(report.results[0].distance_km, 1);
    assert.match(report.results[1].error, /edge_ids/);
  },
);

test(
  "benchmark:zip preserves portable v1 output and solution ZIP",
  { timeout: 120000 },
  async (t) => {
    const directory = await workspace(t);
    const input = {
      version: 1,
      id: "portable",
      difficulty: "easy",
      period: "morning",
      distance_model: "euclidean_km",
      speed_kmh: 30,
      service_minutes_per_scooter: 0,
      weights: { unmet_target: 100, uncollected: 50, distance_km: 1 },
      depot: { x_km: 0, y_km: 0 },
      stations: [
        {
          id: "a",
          kind: "residential",
          x_km: 1,
          y_km: 0,
          available: 0,
          low_battery: 0,
          target: 0,
          collection_required: 0,
        },
      ],
      trucks: [{ id: "v0", capacity: 3, shift_minutes: 120, max_distance_km: 40 }],
    };
    const path = join(directory, "portable.zip");
    await writeFile(
      path,
      zipSync({ "cases/portable.json": strToU8(JSON.stringify(input)) }),
    );
    const destination = join(directory, "output");
    const result = await run("scripts/benchmark-archive.mjs", [path, destination]);
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(await readFile(join(destination, "results.json"), "utf8"));
    assert.deepEqual(report.formats, ["portable-v1"]);
    assert.equal(report.caseCount, 1);
    assert.equal(report.valid, 1);
    assert.equal(report.complete, 1);
    await access(join(destination, "solutions.zip"));
  },
);

test(
  "baseline comparison materializes the saved baseline's own evaluated paths",
  { timeout: 120000 },
  async (t) => {
    const directory = await workspace(t);
    const solution = {
      routes: [
        {
          truck_id: "v0",
          stops: [
            { station_id: "a", pickup: 5, edge_ids: [] },
            { station_id: "b", drop: 5, edge_ids: ["e0"] },
          ],
        },
      ],
    };
    // The saved baseline makes two transfers; its 53-km route must never be replaced
    // by Relay's 1-km route during materialization.
    const baseline = {
      routes: [
        {
          truck_id: "v0",
          stops: [
            { station_id: "a", pickup: 2 },
            { station_id: "b", drop: 2 },
            { station_id: "a", pickup: 3 },
            { station_id: "b", drop: 3 },
          ],
        },
      ],
    };
    await writeFile(join(directory, "input.json"), JSON.stringify(fixture("strict")));
    await writeFile(join(directory, "solution.json"), JSON.stringify(solution));
    await writeFile(
      join(directory, "summary.json"),
      JSON.stringify({
        results: [
          {
            case_id: "strict",
            input_file: "input.json",
            solution_file: "solution.json",
            complete: true,
            distance_km: 1,
            makespan_minutes: 1,
            unmet_target: 0,
          },
        ],
      }),
    );
    const baselineArchive = join(directory, "baseline.zip");
    await writeFile(
      baselineArchive,
      zipSync({
        "benchmarks/results/solutions/strict.greedy.json": strToU8(
          JSON.stringify(baseline),
        ),
        "benchmarks/benchmark.py": strToU8("raise Exception('must not execute')"),
      }),
    );
    const result = await new Promise((accept, reject) => {
      const child = spawn(
        "python3",
        [
          "scripts/evaluate-benchmark-v2.py",
          directory,
          "--baseline-archive",
          baselineArchive,
        ],
        { cwd: root },
      );
      let stderr = "";
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("error", reject);
      child.on("close", (code) => accept({ code, stderr }));
    });
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(
      await readFile(join(directory, "comparison-summary.json"), "utf8"),
    );
    assert.equal(report.pairedComplete, 1);
    assert.equal(report.distance_better, 1);
    assert.equal(report.baseline_mean_distance_km, 53);
    assert.equal(report.native_mean_distance_km, 1);
    assert.equal(report.baseline_complete, 1);
    assert.equal(report.errors, 0);
    const paths = await readdir(join(directory, "baseline-explicit"));
    const explicit = JSON.parse(
      await readFile(join(directory, "baseline-explicit", paths[0]), "utf8"),
    );
    assert.deepEqual(explicit.routes[0].stops, [
      { station_id: "a", pickup: 2, edge_ids: [] },
      { station_id: "b", drop: 2, edge_ids: ["e0"] },
      {
        station_id: "a",
        pickup: 3,
        edge_ids: Array.from({ length: 51 }, (_, i) => `e${i + 1}`),
      },
      { station_id: "b", drop: 3, edge_ids: ["e0"] },
    ]);
  },
);
