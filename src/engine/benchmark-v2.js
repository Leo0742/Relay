import { validateScenario, SLOTS } from "./scenario.js";
import { optimize } from "./planner.js";
import { createSimulation, advance, replanSnapshot, attachPlan } from "./simulation.js";

export const isBenchmarkV2 = (input) =>
  input?.version === 2 && input?.distance_model === "weighted_graph";

export function importBenchmarkV2(input) {
  if (
    !isBenchmarkV2(input) ||
    input.day_type !== "weekday" ||
    !Object.hasOwn(SLOTS, input.period)
  ) {
    throw Error("Choose a version 2 weekday graph benchmark.");
  }
  if (
    !["nodes", "edges", "stations", "trucks", "events"].every((key) =>
      Array.isArray(input[key]),
    )
  ) {
    throw Error("The benchmark needs nodes, roads, stations, vans and events.");
  }
  if (
    !Number.isFinite(input.deadline_minutes) ||
    input.deadline_minutes <= 0 ||
    input.deadline_minutes > SLOTS[input.period].deadline
  ) {
    throw Error("The benchmark deadline must fit the selected time period.");
  }
  if (typeof input.id !== "string" || !input.id || input.id.length > 160) {
    throw Error("The benchmark needs a case ID.");
  }
  if (input.events.some((e) => !e || e.at_minute >= input.deadline_minutes)) {
    throw Error("A road event must happen before the deadline.");
  }
  const hasCoordinates = input.nodes.every(
    (n) => Number.isFinite(n?.x_km) && Number.isFinite(n?.y_km),
  );
  const rawNodes = input.nodes.map((n, i) => ({
    id: n?.id,
    x: Number.isFinite(n?.x_km) ? n.x_km : i % 8,
    y: Number.isFinite(n?.y_km) ? n.y_km : Math.floor(i / 8),
  }));
  const maxX = Math.max(1, ...rawNodes.map((n) => n.x));
  const maxY = Math.max(1, ...rawNodes.map((n) => n.y));
  const scenario = {
    name: input.id,
    slot: input.period,
    traffic: "normal",
    deadline: input.deadline_minutes,
    scooterTotal: input.stations.reduce(
      (sum, station) => sum + (station?.available ?? NaN),
      0,
    ),
    nodes: hasCoordinates
      ? rawNodes.map((n) => ({
          id: n.id,
          x: 55 + (n.x / maxX) * 890,
          y: 55 + (n.y / maxY) * 590,
        }))
      : rawNodes.map((n, i) => ({
          id: n.id,
          x: 500 + 330 * Math.cos(-Math.PI / 2 + (2 * Math.PI * i) / rawNodes.length),
          y: 350 + 230 * Math.sin(-Math.PI / 2 + (2 * Math.PI * i) / rawNodes.length),
        })),
    edges: input.edges.map((edge) => ({
      id: edge?.id,
      a: edge?.from,
      b: edge?.to,
      km: edge?.distance_km,
      minutes: edge?.travel_minutes?.[input.period],
      travelMinutes: structuredClone(edge?.travel_minutes),
      directed: true,
      name: `${edge?.from} → ${edge?.to}`,
    })),
    zones: input.stations.map((station) => ({
      id: station?.id,
      name: station?.id,
      node: station?.node_id,
      type: typeof station?.kind === "string" ? station.kind : "Zone",
      stock: station?.available,
      target: station?.target,
    })),
    vans: input.trucks.map((van, i) => ({
      id: van?.id,
      name: `Van ${String(i + 1).padStart(2, "0")}`,
      node: van?.start_node_id,
      capacity: van?.capacity,
      load: van?.initial_load,
      color: ["#008b83", "#9571dc", "#ef8a44", "#3f89cd", "#d36196"][i],
    })),
    blocked: [],
    events: structuredClone(input.events),
    serviceMinutesPerStop: 0,
    serviceMinutesPerScooter: 0,
    benchmark: { version: 2, id: input.id, input: structuredClone(input) },
  };
  const validation = validateScenario(scenario, { initial: true });
  if (!validation.valid) throw Error(validation.errors.join(" "));
  return scenario;
}

export function normalizeScenario(input) {
  return isBenchmarkV2(input) ? importBenchmarkV2(input) : input;
}

function recordedSolution(sim) {
  return {
    routes: sim.vans.map((van) => ({
      truck_id: van.id,
      stops: van.history.map((stop) => ({
        station_id: stop.zoneId,
        ...(stop.quantity
          ? { [stop.action === "pickup" ? "pickup" : "drop"]: stop.quantity }
          : {}),
        edge_ids: [...stop.edgeIds],
      })),
    })),
  };
}

export function benchmarkSolution(sim) {
  if (!sim?.benchmark || sim.status !== "completed") {
    throw Error("Finish the benchmark simulation before exporting its solution.");
  }
  if (sim.vans.some((van) => van.legEdges.length)) {
    throw Error("A van has not reached its last recorded stop yet.");
  }
  return recordedSolution(sim);
}

// The browser stops at the same event and sends this snapshot to its worker.
export function runBenchmarkV2Case(input, options = {}) {
  const scenario = importBenchmarkV2(input);
  let current = scenario;
  let plan = optimize(current, { iterations: 650, seed: 14, ...options });
  let simulation = createSimulation(scenario, plan);
  let replans = 0;
  for (let i = 0; i < 150; i++) {
    simulation = advance(simulation, 100000);
    if (simulation.status !== "replan") break;
    current = replanSnapshot(scenario, simulation, simulation.blocked);
    plan = optimize(current, { iterations: 650, seed: 14, ...options });
    simulation = attachPlan(simulation, plan, current);
    replans++;
  }
  const total = scenario.zones.reduce((sum, z) => sum + z.target, 0);
  const unmet = simulation.inventory.reduce(
    (sum, stock, i) => sum + Math.max(0, scenario.zones[i].target - stock),
    0,
  );
  const metrics = {
    complete: simulation.status === "completed",
    unmet_target: unmet,
    target_coverage: 1 - unmet / total,
    makespan_minutes: Math.max(
      0,
      ...simulation.vans.map((v) => v.finishedAt ?? simulation.elapsed),
    ),
    distance_km: simulation.vans.reduce((sum, v) => sum + v.km, 0),
    vehicle_minutes: simulation.vans.reduce(
      (sum, v) => sum + (v.finishedAt ?? simulation.elapsed),
      0,
    ),
    final_stock: Object.fromEntries(
      scenario.zones.map((zone, i) => [zone.id, simulation.inventory[i]]),
    ),
    replan_count: replans,
  };
  return {
    scenario,
    plan,
    simulation,
    solution: metrics.complete
      ? benchmarkSolution(simulation)
      : recordedSolution(simulation),
    metrics,
    replans,
  };
}
