"""Independently verify every native v2 submission in a Relay batch report.

v2-evaluator.py is an unmodified, locally reviewed copy of benchmark.py from
benchmarks_v2.zip supplied by the user (371 lines). No code from an input ZIP is
executed by either this script or the native CLI. This wrapper adds the agreed
mandatory edge_ids rule; the official evaluator otherwise permits implicit paths.
"""
import argparse
import csv
import hashlib
import importlib.util
import json
import math
from pathlib import Path
from urllib.parse import quote
from zipfile import ZipFile
import time

EVALUATOR = Path(__file__).with_name("v2-evaluator.py")
SPEC = importlib.util.spec_from_file_location("reviewed_v2_evaluator", EVALUATOR)
official = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(official)
FIELDS = ["case_id", "method", "status", "valid", "on_time", "complete", "unmet_target", "target_coverage",
          "makespan_minutes", "distance_km", "vehicle_minutes", "reroute_count", "runtime_ms", "error"]


def explicit(solution):
    if not isinstance(solution, dict) or not isinstance(solution.get("routes"), list):
        raise ValueError("Expected a routes list")
    for route in solution["routes"]:
        for stop in route.get("stops", []):
            if "edge_ids" not in stop or not isinstance(stop["edge_ids"], list):
                raise ValueError("Every stop must contain explicit edge_ids, including [] at the current node")


def report_path(root, relative):
    path = (root / relative).resolve()
    if not path.is_relative_to(root):
        raise ValueError("Report file path leaves the report directory")
    return path


def materialize_baseline(case, saved):
    """Preserve the saved stop plan and freeze its own automatic replay paths."""
    implicit_metrics = official.evaluate(case, saved)
    replayed = {route["truck_id"]: route for route in implicit_metrics["routes"]}
    output = {"routes": []}
    for route in saved["routes"]:
        actual = replayed[route["truck_id"]]
        if len(actual["visits"]) != len(route["stops"]):
            raise ValueError("Saved baseline has unserved stops; cannot materialize a full submission")
        stops = []
        previous = 0
        for stop, visit in zip(route["stops"], actual["visits"]):
            if (stop["station_id"] != visit["station_id"] or
                    stop.get("pickup", 0) != visit["pickup"] or stop.get("drop", 0) != visit["drop"]):
                raise ValueError("Baseline replay changed the saved stop actions")
            end = visit["edges_traversed"]
            stops.append(dict(stop, edge_ids=actual["edge_ids"][previous:end]))
            previous = end
        output["routes"].append({"truck_id": route["truck_id"], "stops": stops})
    explicit(output)
    metrics = official.evaluate(case, output)
    for field in ("distance_km", "makespan_minutes", "unmet_target", "vehicle_minutes"):
        if not math.isclose(metrics[field], implicit_metrics[field], rel_tol=1e-8, abs_tol=1e-7):
            raise ValueError(f"Materialized baseline changed its own {field}")
    if metrics["complete"] is not implicit_metrics["complete"]:
        raise ValueError("Materialized baseline changed its own complete result")
    official.RoadGraph.path.cache_clear()
    return output, metrics


def compare_baseline(root, source, native_results, archive_path):
    rows = []
    native = {row["case_id"]: row for row in native_results}
    with ZipFile(archive_path) as archive:
        names = archive.namelist()
        for i, original in enumerate(source["results"]):
            row = {"case_id": original["case_id"], "status": "error", "error": ""}
            try:
                suffix = f"/results/solutions/{original['case_id']}.greedy.json"
                matches = [name for name in names if name.endswith(suffix)]
                if len(matches) != 1:
                    raise ValueError("Expected exactly one saved greedy solution in archive")
                case = official.read_json(report_path(root, original["input_file"]))
                saved = json.loads(archive.read(matches[0]).decode("utf-8-sig"))
                solution, metrics = materialize_baseline(case, saved)
                filename = f"baseline-explicit/{i + 1:04d}-{quote(original['case_id'], safe='')}.json"
                official.write_json(root / filename, solution)
                ours = native[original["case_id"]]
                paired = ours["status"] == "complete" and metrics["complete"]
                row.update(status="paired-complete" if paired else "incomplete",
                           baseline_complete=metrics["complete"], native_complete=ours["status"] == "complete",
                           baseline_distance_km=metrics["distance_km"], native_distance_km=ours.get("distance_km"),
                           baseline_makespan_minutes=metrics["makespan_minutes"],
                           native_makespan_minutes=ours.get("makespan_minutes"), baseline_solution_file=filename)
                if paired:
                    row["distance_saved_km"] = metrics["distance_km"] - ours["distance_km"]
                    row["makespan_saved_minutes"] = metrics["makespan_minutes"] - ours["makespan_minutes"]
            except (ValueError, KeyError, TypeError, OSError) as error:
                row["error"] = str(error)
            rows.append(row)
    paired = [row for row in rows if row["status"] == "paired-complete"]
    summary = {
        "baseline_method": "Published saved greedy stop plan, its own official automatic paths materialized and revalidated as explicit edge_ids",
        "relay_method": "Native Relay online simulation; actual traversed paths exported explicitly and independently replayed",
        "source_archive": archive_path.name,
        "source_archive_sha256": hashlib.sha256(archive_path.read_bytes()).hexdigest(),
        "caseCount": len(rows), "pairedComplete": len(paired),
        "baseline_complete": sum(row.get("baseline_complete", False) for row in rows),
        "native_complete": sum(row.get("native_complete", False) for row in rows),
        "errors": sum(row["status"] == "error" for row in rows),
        "notes": "Both columns use explicit paths checked by the same reviewed evaluator. Baseline paths come from its own stop plan, never Relay. No global optimum is claimed. Native replanning and baseline automatic routing remain distinct methods.",
    }
    for label, field in (("distance", "distance_saved_km"), ("makespan", "makespan_saved_minutes")):
        summary[label + "_better"] = sum(row[field] > 1e-7 for row in paired)
        summary[label + "_equal"] = sum(abs(row[field]) <= 1e-7 for row in paired)
        summary[label + "_worse"] = sum(row[field] < -1e-7 for row in paired)
    for field in ("distance_km", "makespan_minutes"):
        for method in ("baseline", "native"):
            summary[f"{method}_mean_{field}"] = (sum(row[f"{method}_{field}"] for row in paired) / len(paired)) if paired else None
        baseline_total = sum(row[f"baseline_{field}"] for row in paired)
        native_total = sum(row[f"native_{field}"] for row in paired)
        summary[f"{field}_reduction_percent"] = (100 * (baseline_total - native_total) / baseline_total) if baseline_total else 0
    summary["results"] = rows
    official.write_json(root / "comparison-summary.json", summary)
    fields = ["case_id", "status", "baseline_complete", "native_complete", "baseline_distance_km",
              "native_distance_km", "distance_saved_km", "baseline_makespan_minutes",
              "native_makespan_minutes", "makespan_saved_minutes", "baseline_solution_file", "error"]
    with (root / "comparison.csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    print(f"Explicit baseline comparison: {len(rows)} cases, {len(paired)} paired complete, {summary['errors']} errors")
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path, nargs="?", default=Path("reports/benchmark-v2"))
    parser.add_argument("--baseline-archive", type=Path, help="Compare saved greedy plans using their own materialized explicit paths")
    args = parser.parse_args()
    root = args.report.resolve()
    source = official.read_json(root / "summary.json")
    results = []
    for original in source["results"]:
        row = {"case_id": original["case_id"], "method": "relay-native-v2-explicit-official-replay"}
        started = time.perf_counter()
        try:
            if not original.get("solution_file"):
                raise ValueError("Native solver produced no solution: " + original.get("error", "unknown error"))
            case = official.read_json(report_path(root, original["input_file"]))
            solution = official.read_json(report_path(root, original["solution_file"]))
            explicit(solution)
            metrics = official.evaluate(case, solution)
            for field in ("distance_km", "makespan_minutes", "unmet_target", "vehicle_minutes"):
                if field in original and not math.isclose(original[field], metrics[field], rel_tol=1e-8, abs_tol=1e-7):
                    raise ValueError(f"Native/replay {field} mismatch: {original[field]} != {metrics[field]}")
            if original.get("complete") is not metrics["complete"]:
                raise ValueError("Native/replay complete mismatch")
            row.update({key: value for key, value in metrics.items() if key not in ("routes", "final_stock")})
            row.update(status="complete" if metrics["complete"] else "incomplete", error="", valid=True,
                       on_time=metrics["makespan_minutes"] <= case["deadline_minutes"] + 1e-9)
        except (ValueError, KeyError, TypeError, OSError) as error:
            row.update(status="error", complete=False, valid=False, on_time=False, error=str(error))
        row["runtime_ms"] = (time.perf_counter() - started) * 1000
        results.append(row)
    summary = {
        "method": "relay-native-v2-explicit-official-replay",
        "evaluator_source": "User-supplied benchmarks_v2.zip / benchmarks/benchmark.py; reviewed and vendored unmodified",
        "evaluator_sha256": hashlib.sha256(EVALUATOR.read_bytes()).hexdigest(),
        "mandatory_explicit_edge_ids": True,
        "caseCount": len(results),
        "valid": sum(row.get("valid", False) for row in results),
        "onTime": sum(row.get("on_time", False) for row in results),
        "complete": sum(row["status"] == "complete" for row in results),
        "incomplete": sum(row["status"] == "incomplete" for row in results),
        "errors": sum(row["status"] == "error" for row in results),
        "results": results,
    }
    official.write_json(root / "evaluation-summary.json", summary)
    with (root / "evaluation.csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(results)
    print(f"Official explicit-path replay: {summary['caseCount']} cases, {summary['complete']} complete, "
          f"{summary['incomplete']} incomplete, {summary['errors']} errors -> {root}")
    comparison = compare_baseline(root, source, results, args.baseline_archive) if args.baseline_archive else None
    return int(bool(summary["errors"] or summary["incomplete"] or (comparison and (comparison["errors"] or comparison["pairedComplete"] != len(results)))))


if __name__ == "__main__":
    raise SystemExit(main())
