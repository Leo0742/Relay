import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { performance } from "node:perf_hooks";
import { parseBenchmarkArchive } from "../src/engine/benchmark-import.js";

const METHOD = "relay-native-v2-explicit";
const fields = [
  "case_id",
  "difficulty",
  "period",
  "method",
  "status",
  "complete",
  "unmet_target",
  "target_coverage",
  "makespan_minutes",
  "distance_km",
  "vehicle_minutes",
  "reroute_count",
  "replan_count",
  "runtime_ms",
  "input_file",
  "solution_file",
  "error",
];
const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const positiveInteger = (value, name) => {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw Error(`${name} must be a positive integer.`);
  return value;
};
export function benchmarkV2Options(args = []) {
  const options = { iterations: 650, seed: 14, workers: 4 };
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i]?.replace(/^--/, "");
    if (
      !Object.hasOwn(options, name) ||
      !args[i]?.startsWith("--") ||
      args[i + 1] === undefined
    ) {
      throw Error(`Unknown or incomplete benchmark option: ${args[i]}`);
    }
    const value = Number(args[i + 1]);
    if (name === "seed") {
      if (!Number.isSafeInteger(value) || value < 0)
        throw Error("seed must be a nonnegative integer.");
      options.seed = value;
    } else options[name] = positiveInteger(value, name);
  }
  return options;
}

// Enforce the common explicit-path submission contract before writing a solution.
export function validateExplicitV2Solution(solution) {
  if (
    !solution ||
    Object.keys(solution).join() !== "routes" ||
    !Array.isArray(solution.routes)
  ) {
    throw Error("Solution must contain only a routes array.");
  }
  const trucks = new Set();
  for (const route of solution.routes) {
    if (
      !route ||
      Object.keys(route).some((key) => !["truck_id", "stops"].includes(key)) ||
      typeof route.truck_id !== "string" ||
      !Array.isArray(route.stops) ||
      trucks.has(route.truck_id)
    ) {
      throw Error(
        "Each solution route must contain a unique truck_id and stops array only.",
      );
    }
    trucks.add(route.truck_id);
    for (const stop of route.stops) {
      if (
        !stop ||
        Object.keys(stop).some(
          (key) => !["station_id", "pickup", "drop", "edge_ids"].includes(key),
        ) ||
        typeof stop.station_id !== "string" ||
        !Array.isArray(stop.edge_ids) ||
        stop.edge_ids.some((id) => typeof id !== "string")
      ) {
        throw Error(
          "Every solution stop must contain station_id and explicit edge_ids, including [] for a same-node stop.",
        );
      }
      for (const action of ["pickup", "drop"]) {
        if (
          Object.hasOwn(stop, action) &&
          (!Number.isSafeInteger(stop[action]) || stop[action] < 0)
        ) {
          throw Error(`Solution ${action} must be a nonnegative integer.`);
        }
      }
    }
  }
  return solution;
}

async function solveCase(input, options) {
  const started = performance.now();
  try {
    const { runBenchmarkV2Case } = await import("../src/engine/benchmark-v2.js");
    const result = await runBenchmarkV2Case(input, {
      iterations: options.iterations,
      seed: options.seed,
    });
    validateExplicitV2Solution(result.solution);
    const metrics = result.metrics;
    if (
      !metrics ||
      typeof metrics.complete !== "boolean" ||
      !Number.isFinite(metrics.distance_km) ||
      !Number.isFinite(metrics.makespan_minutes)
    ) {
      throw Error("Native v2 solver returned invalid metrics.");
    }
    return {
      metrics,
      solution: result.solution,
      runtime_ms: performance.now() - started,
    };
  } catch (error) {
    return {
      error: error.message ?? String(error),
      runtime_ms: performance.now() - started,
    };
  }
}

if (!isMainThread && workerData?.benchmarkV2) {
  parentPort.on("message", async ({ index, input, options }) => {
    parentPort.postMessage({ index, result: await solveCase(input, options) });
  });
}

async function solveAll(cases, options, progress) {
  if (options.workers === 1 || cases.length === 1) {
    const results = [];
    for (const c of cases) {
      results.push(await solveCase(c.input, options));
      progress(results.length);
    }
    return results;
  }
  const results = new Array(cases.length);
  let next = 0;
  let finished = 0;
  const workerCount = Math.min(options.workers, cases.length);
  await Promise.all(
    Array.from(
      { length: workerCount },
      () =>
        new Promise((accept) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: { benchmarkV2: true },
          });
          let active = null;
          let closed = false;
          const dispatch = () => {
            if (next === cases.length) {
              closed = true;
              void worker.terminate();
              accept();
              return;
            }
            active = next++;
            worker.postMessage({ index: active, input: cases[active].input, options });
          };
          const failure = (error) => {
            if (closed) return;
            closed = true;
            if (active !== null && !results[active]) {
              results[active] = {
                error: `Worker failed: ${error.message ?? error}`,
                runtime_ms: 0,
              };
              progress(++finished);
            }
            // A dead worker must not silently discard inputs queued behind it.
            void worker.terminate();
            accept();
          };
          worker.on("message", ({ index, result }) => {
            results[index] = result;
            active = null;
            progress(++finished);
            dispatch();
          });
          worker.on("error", failure);
          worker.on("exit", (code) => {
            if (!closed) failure(Error(`exit ${code}`));
          });
          dispatch();
        }),
    ),
  );
  // If every worker crashed, classify remaining inputs rather than dropping them.
  for (let i = 0; i < cases.length; i++) {
    results[i] ??= {
      error: "No worker remained available to process this case.",
      runtime_ms: 0,
    };
  }
  return results;
}

export async function runBenchmarkV2Archive(
  parsed,
  destination,
  options = {},
  source = "archive.zip",
) {
  const config = { iterations: 650, seed: 14, workers: 4, ...options };
  for (const name of ["iterations", "workers"]) positiveInteger(config[name], name);
  if (!Number.isSafeInteger(config.seed) || config.seed < 0)
    throw Error("seed must be a nonnegative integer.");
  if (!parsed.cases.length || parsed.cases.some((c) => c.format !== "graph-v2")) {
    throw Error(
      "benchmark:v2 accepts only native version 2 weighted-graph cases. Use benchmark:zip for v1 inputs.",
    );
  }
  destination = resolve(destination);
  await Promise.all(
    ["inputs", "solutions"].map((folder) =>
      mkdir(join(destination, folder), { recursive: true }),
    ),
  );
  const started = performance.now();
  const solved = await solveAll(parsed.cases, config, (done) => {
    if (done % 25 === 0 || done === parsed.cases.length)
      console.log(`${done}/${parsed.cases.length}`);
  });
  const results = [];
  for (const [i, c] of parsed.cases.entries()) {
    const slug = `${String(i + 1).padStart(4, "0")}-${encodeURIComponent(c.id)}`;
    const input_file = `inputs/${slug}.json`;
    const result = solved[i];
    await writeFile(
      join(destination, input_file),
      JSON.stringify(c.input, null, 2) + "\n",
    );
    const row = {
      case_id: c.id,
      difficulty: c.input.difficulty,
      period: c.input.period,
      method: METHOD,
      status: result.error
        ? "error"
        : result.metrics.complete
          ? "complete"
          : "incomplete",
      complete: result.metrics?.complete ?? false,
      ...result.metrics,
      runtime_ms: result.runtime_ms,
      input_file,
      solution_file: null,
      error: result.error ?? "",
    };
    // Route replay details belong in solutions; summary rows stay small enough for 1,000 cases.
    delete row.routes;
    delete row.final_stock;
    if (result.solution) {
      row.solution_file = `solutions/${slug}.json`;
      await writeFile(
        join(destination, row.solution_file),
        JSON.stringify(result.solution, null, 2) + "\n",
      );
    }
    results.push(row);
  }
  const summary = {
    version: 2,
    method: METHOD,
    source: basename(source),
    generatedAt: new Date().toISOString(),
    manifestChecksumsVerified: parsed.verified,
    config,
    caseCount: results.length,
    complete: results.filter((r) => r.status === "complete").length,
    incomplete: results.filter((r) => r.status === "incomplete").length,
    errors: results.filter((r) => r.status === "error").length,
    runtime_ms: performance.now() - started,
    notes:
      "Relay native planner; true online simulation; every submitted stop contains explicit edge_ids. All inputs are classified. Incomplete routes are not counted as complete or as improvements. Independent evaluator verification is a separate check.",
    results,
  };
  await writeFile(
    join(destination, "summary.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  await writeFile(
    join(destination, "results.csv"),
    [fields, ...results.map((r) => fields.map((key) => r[key]))]
      .map((row) => row.map(quote).join(","))
      .join("\r\n") + "\r\n",
  );
  console.log(
    `Saved ${summary.caseCount} cases: ${summary.complete} complete, ${summary.incomplete} incomplete, ${summary.errors} errors. ${destination}`,
  );
  return summary;
}

export async function benchmarkV2Main(args = process.argv.slice(2)) {
  const [input, ...rest] = args;
  if (!input)
    throw Error(
      "Usage: npm run benchmark:v2 -- /path/to/benchmarks_v2.zip [output-directory] [--iterations 650] [--seed 14] [--workers 4]",
    );
  const destination =
    rest[0] && !rest[0].startsWith("--") ? rest.shift() : "reports/benchmark-v2";
  const options = benchmarkV2Options(rest);
  const parsed = await parseBenchmarkArchive(await readFile(resolve(input)));
  const summary = await runBenchmarkV2Archive(parsed, destination, options, input);
  return summary.errors || summary.incomplete ? 1 : 0;
}
if (
  isMainThread &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    process.exitCode = await benchmarkV2Main();
  } catch (error) {
    console.error(error.message ?? error);
    process.exitCode = 1;
  }
}
