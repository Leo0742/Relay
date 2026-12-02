import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join, basename } from "node:path";
import { zipSync, strToU8 } from "fflate";
import { parseBenchmarkArchive } from "../src/engine/benchmark-import.js";
import { runPortableCase } from "../src/engine/portable-benchmark.js";
import { runBenchmarks } from "../src/engine/benchmark.js";
import { writeNativeArtifacts } from "./benchmark-artifacts.mjs";
import { runBenchmarkV2Archive, benchmarkV2Options } from "./benchmark-v2.mjs";
const input = process.argv[2];
if (!input) {
  console.error(
    "Usage: npm run benchmark:zip -- /path/to/benchmarks.zip [output-directory]",
  );
  process.exit(1);
}
const optionArgs = process.argv.slice(3);
const output =
  optionArgs[0] && !optionArgs[0].startsWith("--") ? optionArgs.shift() : undefined;
const parsed = await parseBenchmarkArchive(await readFile(resolve(input)));
const destination = resolve(
  output ??
    (parsed.formats.includes("graph-v2") ? "reports/benchmark-v2" : "reports/imported"),
);
if (parsed.formats.includes("graph-v2")) {
  if (parsed.formats.length !== 1) {
    throw Error("Mixed graph-v2 and v1 archives must be run separately.");
  }
  const report = await runBenchmarkV2Archive(
    parsed,
    destination,
    benchmarkV2Options(optionArgs),
    input,
  );
  process.exitCode = report.errors || report.incomplete ? 1 : 0;
} else {
  await mkdir(destination, { recursive: true });
  const results = [];
  const solutions = {};
  const index = [];
  const csv = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  for (const [i, c] of parsed.cases.entries()) {
    const slug = `${String(i + 1).padStart(4, "0")}-${encodeURIComponent(c.id)}`;
    const r =
      c.format === "portable-v1"
        ? runPortableCase(c.input, { iterations: 32, seed: 14 })
        : runBenchmarks({ cases: [c], iterations: 650, seeds: [14, 41, 73] }).results[0];
    results.push(r);
    if (c.format === "portable-v1") {
      const file = `solutions/${slug}.json`;
      solutions[file] = strToU8(JSON.stringify(r.solution, null, 2));
      index.push({
        case_id: c.id,
        file,
        valid: r.valid,
        complete: r.complete,
        score: r.score,
      });
    } else {
      await writeNativeArtifacts(c, join(destination, "native", slug));
    }
    if ((i + 1) % 100 === 0 || i === parsed.cases.length - 1) {
      console.log(`${i + 1}/${parsed.cases.length}`);
    }
  }
  const report = {
    version: 3,
    generatedAt: new Date().toISOString(),
    source: basename(input),
    manifestChecksumsVerified: parsed.verified,
    formats: parsed.formats,
    caseCount: results.length,
    valid: results.filter((r) => r.valid ?? r.passed).length,
    complete: results.filter((r) => r.complete ?? r.passed).length,
    notes:
      "External test corpus, not assumed instructor-approved. Valid partial routes do not count as complete. Portable cases retain their own Euclidean rules; they do not test urban graph replanning.",
    results,
  };
  await writeFile(join(destination, "results.json"), JSON.stringify(report, null, 2));
  const rows = [
    [
      "Case",
      "Format",
      "Valid",
      "Complete",
      "Score",
      "Unmet",
      "Uncollected",
      "Distance km",
      "Makespan min",
    ],
    ...results.map((r, i) => [
      r.id,
      parsed.cases[i].format,
      r.valid ?? r.passed,
      r.complete ?? r.passed,
      r.score,
      r.unmet,
      r.uncollected,
      r.totalKm,
      r.makespan,
    ]),
  ];
  await writeFile(
    join(destination, "results.csv"),
    rows.map((r) => r.map(csv).join(",")).join("\r\n"),
  );
  solutions["index.json"] = strToU8(JSON.stringify(index, null, 2));
  await writeFile(join(destination, "solutions.zip"), zipSync(solutions));
  const md = [
    "# Imported benchmark results",
    "",
    `Source: ${basename(input)}`,
    `Cases: ${report.caseCount}; valid: ${report.valid}; complete: ${report.complete}; partial: ${report.valid - report.complete}.`,
    `Manifest checksums: ${parsed.verified ? "verified" : "not supplied for every case"}.`,
    "",
    report.notes,
    "",
    "Outputs: results.json (all metrics and solutions), results.csv, solutions.zip (evaluator-compatible portable plans), native/ (per-seed urban plans and CSV route sheets).",
    "",
  ];
  await writeFile(join(destination, "REPORT.md"), md.join("\n"));
  console.log(
    `Saved ${results.length} cases: ${report.valid} valid, ${report.complete} complete. ${destination}`,
  );
  if (report.valid !== report.caseCount) {
    process.exitCode = 1;
  }
}
