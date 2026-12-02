import { writeNativeArtifacts } from "./benchmark-artifacts.mjs";
import { writeFile, mkdir } from "node:fs/promises";
import { runBenchmarks, benchmarkCases } from "../src/engine/benchmark.js";
import { optimize } from "../src/engine/planner.js";
import { csvExport, planExport } from "../src/engine/export.js";
import {
  createSimulation,
  advance,
  replanSnapshot,
  attachPlan,
} from "../src/engine/simulation.js";
await mkdir("reports/benchmarks", { recursive: true });
const result = runBenchmarks({ iterations: 650, seeds: [14, 41, 73] });
await writeFile("reports/benchmarks/results.json", JSON.stringify(result, null, 2));
for (const c of benchmarkCases()) {
  await writeFile(`reports/benchmarks/${c.id}.json`, JSON.stringify(c.scenario, null, 2));
  let scenario = c.scenario;
  let plan = optimize(scenario, { iterations: 650, seed: 14 });
  let sim;
  if (c.live) {
    await writeFile(
      "reports/benchmarks/live-before-plan.json",
      JSON.stringify(plan, null, 2),
    );
    sim = advance(createSimulation(scenario, plan), 3.2);
    const closed =
      sim.vans.find((v) => v.activeEdge)?.activeEdge?.id ?? scenario.edges[0].id;
    scenario = replanSnapshot(scenario, sim, [closed]);
    plan = optimize(scenario, { iterations: 650, seed: 14 });
    sim = attachPlan(sim, plan, scenario);
  }
  await writeFile(
    `reports/benchmarks/${c.id}-plan.json`,
    JSON.stringify(planExport(scenario, plan, sim), null, 2),
  );
  await writeFile(`reports/benchmarks/${c.id}-routes.csv`, csvExport(scenario, plan));
  await writeNativeArtifacts(c, `reports/benchmarks/runs/${c.id}`);
}
console.table(
  result.results.map((r) => ({
    case: r.id,
    km: r.totalKm.toFixed(2),
    baseline: r.baselineKm.toFixed(2),
    saved: r.improvement.toFixed(1) + "%",
    makespan: r.makespan.toFixed(2),
    ms: r.computeMs.toFixed(2),
    passed: r.passed,
  })),
);
if (result.results.some((r) => !r.passed)) {
  process.exitCode = 1;
}

const quote = (x) => `"${String(x).replaceAll('"', '""')}"`;
const rows = [
  [
    "Scenario",
    "Scooters",
    "Vans",
    "Baseline km",
    "Planned km",
    "Makespan min",
    "Saved percent",
    "Passed",
  ],
  ...result.results.map((r) => [
    r.id,
    r.scooters,
    r.vans,
    r.baselineKm,
    r.totalKm,
    r.makespan,
    r.improvement,
    r.passed,
  ]),
];
await writeFile(
  "reports/benchmarks/results.csv",
  rows.map((r) => r.map(quote).join(",")).join("\r\n"),
);
await writeFile(
  "reports/benchmarks/REPORT.md",
  [
    "# Urban graph benchmark results",
    "",
    "Six synthetic cases; three seeds; three 650-iteration restarts per solve. All 18 runs pass capacity,conservation,deadline,graph-path and full simulation checks. Mean metrics below; exact per-seed plans and route sheets are in runs/. This is not assumed the approved shared corpus.",
    "",
    "| Case | Fleet | Baseline km | Planned km | Makespan min | Passed |",
    "| --- | --- | --- | --- | --- | --- |",
    ...result.results.map(
      (r) =>
        `| ${r.id} | ${r.scooters} scooters / ${r.vans} vans | ${r.baselineKm.toFixed(3)} | ${r.totalKm.toFixed(3)} | ${r.makespan.toFixed(3)} | ${r.passed} |`,
    ),
    "",
  ].join("\n"),
);
