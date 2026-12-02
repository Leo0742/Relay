import { random } from "./planner.js";

const periods = ["morning", "daytime", "evening", "night"];
const finite = (n, min = 0) =>
  typeof n === "number" && Number.isFinite(n) && n >= min && n <= 1e9;
const integer = (n, min = 0) => Number.isSafeInteger(n) && n >= min && n <= 1e6;
const id = (x) => typeof x === "string" && x.length > 0 && x.length <= 160;
const exactKeys = (x, keys) =>
  x &&
  typeof x === "object" &&
  !Array.isArray(x) &&
  Object.keys(x).length === keys.length &&
  keys.every((k) => Object.hasOwn(x, k));
export function validatePortableCase(c) {
  const errors = [];
  if (!c || typeof c !== "object") {
    return { valid: false, errors: ["Case must be a JSON object."] };
  }
  if (c.version !== 1 || c.distance_model !== "euclidean_km") {
    errors.push("Use portable benchmark version 1 with euclidean_km distances.");
  }
  if (!id(c.id)) {
    errors.push("Case id must be a nonempty string.");
  }
  if (!periods.includes(c.period)) {
    errors.push("Unknown time period.");
  }
  if (!finite(c.speed_kmh, 0.001) || !finite(c.service_minutes_per_scooter)) {
    errors.push("Speed and service time must be valid nonnegative numbers.");
  }
  if (
    !["unmet_target", "uncollected", "distance_km"].every((k) => finite(c.weights?.[k]))
  ) {
    errors.push("Score weights must be finite and nonnegative.");
  }
  if (
    !Array.isArray(c.stations) ||
    c.stations.length > 128 ||
    !Array.isArray(c.trucks) ||
    c.trucks.length > 32
  ) {
    return {
      valid: false,
      errors: [...errors, "Use at most 128 stations and 32 trucks."],
    };
  }
  const points = [c.depot, ...c.stations];
  if (points.some((p) => !p || !finite(p.x_km) || !finite(p.y_km))) {
    errors.push("All coordinates must be finite and nonnegative.");
  }
  const stations = new Set();
  const trucks = new Set();
  for (const s of c.stations) {
    if (!s || !id(s.id) || s.id === "depot" || stations.has(s.id)) {
      errors.push("Invalid or duplicate station id.");
      continue;
    }
    stations.add(s.id);
    if (
      !["available", "low_battery", "target", "collection_required"].every((k) =>
        integer(s[k]),
      )
    ) {
      errors.push(`Station ${s.id}: stock and demand must be nonnegative integers.`);
    }
    if (s.collection_required > s.low_battery) {
      errors.push(`Station ${s.id}: collection exceeds low-battery stock.`);
    }
    if (s.kind !== undefined && typeof s.kind !== "string") {
      errors.push("Station kinds must be text.");
    }
  }
  for (const t of c.trucks) {
    if (!t || !id(t.id) || trucks.has(t.id)) {
      errors.push("Invalid or duplicate truck id.");
      continue;
    }
    trucks.add(t.id);
    if (!integer(t.capacity, 1)) {
      errors.push(`Truck ${t.id}: capacity must be a positive integer.`);
    }
    if (!finite(t.shift_minutes) || !finite(t.max_distance_km)) {
      errors.push(`Truck ${t.id}: shift and distance budgets must be nonnegative.`);
    }
  }
  if (c.difficulty !== undefined && typeof c.difficulty !== "string") {
    errors.push("Difficulty must be text.");
  }
  return { valid: errors.length === 0, errors };
}
const distance = (a, b) => Math.hypot(a.x_km - b.x_km, a.y_km - b.y_km);

// Replay the route using the portable benchmark rules.
export function evaluatePortable(c, solution) {
  const check = validatePortableCase(c);
  if (!check.valid) {
    throw Error(check.errors.join(" "));
  }
  if (!exactKeys(solution, ["routes"]) || !Array.isArray(solution.routes)) {
    throw Error("Solution must contain only a routes array.");
  }
  const stations = new Map(c.stations.map((s) => [s.id, { ...s }]));
  const trucks = new Map(c.trucks.map((t) => [t.id, t]));
  const collected = new Map(c.stations.map((s) => [s.id, 0]));
  const used = new Set();
  let depotReady = 0;
  let depotLow = 0;
  let totalKm = 0;
  let totalMinutes = 0;
  const routes = [];
  for (const route of solution.routes) {
    if (
      !exactKeys(route, ["truck_id", "stops"]) ||
      !Array.isArray(route.stops) ||
      route.stops.length > 10000
    ) {
      throw Error("Route needs truck_id and a bounded stops array.");
    }
    const truck = trucks.get(route.truck_id);
    if (!truck || used.has(route.truck_id)) {
      throw Error("Unknown or repeated truck.");
    }
    used.add(route.truck_id);
    let ready = 0;
    let low = 0;
    let handled = 0;
    let km = 0;
    let position = c.depot;
    let maxLoad = 0;
    for (const stop of route.stops) {
      if (!stop || typeof stop !== "object" || !Object.hasOwn(stop, "station_id")) {
        throw Error("Stop requires station_id.");
      }
      if (stop.station_id === "depot") {
        if (!exactKeys(stop, ["station_id"])) {
          throw Error("Depot stop has no actions.");
        }
        km += distance(position, c.depot);
        position = c.depot;
        depotReady += ready;
        depotLow += low;
        handled += ready + low;
        ready = low = 0;
        continue;
      }
      const station = stations.get(stop.station_id);
      if (!station) {
        throw Error("Unknown station.");
      }
      if (
        Object.keys(stop).some(
          (k) => !["station_id", "pickup", "drop", "collect"].includes(k),
        )
      ) {
        throw Error("Unknown stop field.");
      }
      const pickup = Object.hasOwn(stop, "pickup") ? stop.pickup : 0;
      const drop = Object.hasOwn(stop, "drop") ? stop.drop : 0;
      const collect = Object.hasOwn(stop, "collect") ? stop.collect : 0;
      if (![pickup, drop, collect].every((x) => integer(x))) {
        throw Error("Actions must be nonnegative integers.");
      }
      km += distance(position, station);
      position = station;
      if (drop > ready) {
        throw Error("Drop exceeds charged load.");
      }
      ready -= drop;
      station.available += drop;
      if (pickup > station.available || collect > station.low_battery) {
        throw Error("Pickup exceeds station stock.");
      }
      ready += pickup;
      low += collect;
      station.available -= pickup;
      station.low_battery -= collect;
      collected.set(station.id, collected.get(station.id) + collect);
      handled += pickup + drop + collect;
      maxLoad = Math.max(maxLoad, ready + low);
      if (ready + low > truck.capacity) {
        throw Error("Truck capacity exceeded.");
      }
    }
    km += distance(position, c.depot);
    depotReady += ready;
    depotLow += low;
    handled += ready + low;
    const minutes = (km / c.speed_kmh) * 60 + handled * c.service_minutes_per_scooter;
    if (km > truck.max_distance_km + 1e-9) {
      throw Error("Truck distance budget exceeded.");
    }
    if (minutes > truck.shift_minutes + 1e-9) {
      throw Error("Truck shift exceeded.");
    }
    totalKm += km;
    totalMinutes += minutes;
    routes.push({ truck_id: truck.id, distance_km: km, minutes, maxLoad });
  }
  const unmet = [...stations.values()].reduce(
    (a, s) => a + Math.max(0, s.target - s.available),
    0,
  );
  const uncollected = [...stations.values()].reduce(
    (a, s) => a + Math.max(0, s.collection_required - collected.get(s.id)),
    0,
  );
  const totalTarget = c.stations.reduce((a, s) => a + s.target, 0);
  const required = c.stations.reduce((a, s) => a + s.collection_required, 0);
  const readyBefore = c.stations.reduce((a, s) => a + s.available, 0);
  const lowBefore = c.stations.reduce((a, s) => a + s.low_battery, 0);
  const conserved =
    [...stations.values()].reduce((a, s) => a + s.available, 0) + depotReady ===
      readyBefore &&
    [...stations.values()].reduce((a, s) => a + s.low_battery, 0) + depotLow ===
      lowBefore;
  if (!conserved) {
    throw Error("Scooter conservation failed.");
  }
  return {
    unmet_target: unmet,
    uncollected,
    target_coverage: totalTarget ? 1 - unmet / totalTarget : 1,
    collection_coverage: required ? 1 - uncollected / required : 1,
    distance_km: totalKm,
    vehicle_minutes: totalMinutes,
    score:
      unmet * c.weights.unmet_target +
      uncollected * c.weights.uncollected +
      totalKm * c.weights.distance_km,
    routes,
    makespan: Math.max(0, ...routes.map((r) => r.minutes)),
    conserved,
  };
}

function buildProblem(c) {
  const n = c.stations.length;
  const points = [...c.stations, c.depot];
  const dist = points.map((a) => points.map((b) => distance(a, b)));
  const options = [];
  for (let i = 0; i < n; i++) {
    if (c.stations[i].available > c.stations[i].target) {
      for (let j = 0; j < n; j++) {
        if (c.stations[j].target > c.stations[j].available) {
          options.push({
            i,
            j,
            km: dist[n][i] + dist[i][j] + dist[j][n],
            kind: "move",
          });
        }
      }
    }
    if (c.stations[i].collection_required > 0) {
      options.push({ i, j: -1, km: dist[n][i] * 2, kind: "collect" });
    }
  }
  return { n, options };
}
function decodePortable(c, problem, priorities, order, weighted = true) {
  const available = c.stations.map((s) => s.available);
  const required = c.stations.map((s) => s.collection_required);
  const routes = [];
  const service = c.service_minutes_per_scooter;
  for (const ti of order) {
    const truck = c.trucks[ti];
    const stops = [];
    let kmUsed = 0;
    let minutesUsed = 0;
    let guard = 0;
    while (guard++ < 2000) {
      let best = null;
      for (const o of problem.options) {
        let count =
          o.kind === "move"
            ? Math.min(
                available[o.i] - c.stations[o.i].target,
                c.stations[o.j].target - available[o.j],
                truck.capacity,
              )
            : Math.min(required[o.i], truck.capacity);
        if (count <= 0 || kmUsed + o.km > truck.max_distance_km + 1e-9) {
          continue;
        }
        const room = truck.shift_minutes - minutesUsed - (o.km / c.speed_kmh) * 60;
        if (service) {
          count = Math.min(count, Math.max(0, Math.floor((room + 1e-9) / (2 * service))));
        }
        if (!count || room < -1e-9) {
          continue;
        }
        const reward =
          count * c.weights[o.kind === "move" ? "unmet_target" : "uncollected"] -
          o.km * c.weights.distance_km;
        if (weighted && reward <= 0) {
          continue;
        }
        const rank =
          (o.km / count) *
          (priorities[o.i] ?? 1) *
          (o.j >= 0 ? Math.sqrt(priorities[o.j] ?? 1) : 1);
        // Use the same tie-break order as the supplied baseline.
        const tie = c.stations[o.i].id + "\u0000" + (o.j >= 0 ? c.stations[o.j].id : "");
        if (
          !best ||
          rank < best.rank - 1e-12 ||
          (Math.abs(rank - best.rank) < 1e-12 && tie < best.tie)
        ) {
          best = { ...o, count, rank, tie };
        }
      }
      if (!best) {
        break;
      }
      const { i, j, count, kind, km } = best;
      if (kind === "move") {
        stops.push(
          { station_id: c.stations[i].id, pickup: count },
          { station_id: c.stations[j].id, drop: count },
        );
        available[i] -= count;
        available[j] += count;
      } else {
        stops.push({ station_id: c.stations[i].id, collect: count });
        required[i] -= count;
      }
      stops.push({ station_id: "depot" });
      kmUsed += km;
      minutesUsed += (km / c.speed_kmh) * 60 + 2 * count * service;
    }
    if (stops.length) {
      routes.push({ truck_id: truck.id, stops });
    }
  }
  return { routes };
}
export function solvePortable(c, { iterations = 32, seed = 14 } = {}) {
  const v = validatePortableCase(c);
  if (!v.valid) {
    throw Error(v.errors.join(" "));
  }
  const problem = buildProblem(c);
  const rand = random(seed);
  const order = c.trucks.map((_, i) => i);
  let priorities = c.stations.map(() => 1);
  const baseline = decodePortable(c, problem, priorities, order, false);
  const baselineMetrics = evaluatePortable(c, baseline);
  const noop = { routes: [] };
  let solution = baseline;
  let metrics = baselineMetrics;
  const noMetrics = evaluatePortable(c, noop);
  if (noMetrics.score < metrics.score) {
    solution = noop;
    metrics = noMetrics;
  }
  let current = metrics.score;
  let currentOrder = [...order];
  let best = solution;
  let bestMetrics = metrics;
  for (let i = 0; i < Math.min(100, Math.max(0, iterations)); i++) {
    const next = [...priorities];
    const nextOrder = [...currentOrder];
    if (next.length) {
      const j = Math.floor(rand() * next.length);
      next[j] = Math.max(0.2, Math.min(5, next[j] * Math.exp((rand() - 0.5) * 2)));
    }
    if (nextOrder.length > 1 && rand() < 0.3) {
      const a = Math.floor(rand() * nextOrder.length);
      const b = Math.floor(rand() * nextOrder.length);
      [nextOrder[a], nextOrder[b]] = [nextOrder[b], nextOrder[a]];
    }
    const candidate = decodePortable(c, problem, next, nextOrder);
    const m = evaluatePortable(c, candidate);
    const delta = m.score - current;
    const T = 20 * Math.pow(0.02, i / Math.max(1, iterations));
    if (delta <= 0 || rand() < Math.exp(-delta / T)) {
      priorities = next;
      currentOrder = nextOrder;
      current = m.score;
    }
    if (m.score < bestMetrics.score) {
      best = candidate;
      bestMetrics = m;
    }
  }
  return {
    solution: best,
    metrics: bestMetrics,
    baselineMetrics,
    iterations,
    seed,
  };
}
export function runPortableCase(c, options = {}) {
  const start = performance.now();
  const result = solvePortable(c, options);
  const m = result.metrics;
  return {
    id: c.id,
    label: c.id,
    format: "portable-v1",
    scooters: c.stations.reduce((a, s) => a + s.available + s.low_battery, 0),
    vans: c.trucks.length,
    zones: c.stations.length,
    slot: c.period,
    difficulty: c.difficulty ?? "custom",
    totalKm: m.distance_km,
    makespan: m.makespan,
    vehicleMinutes: m.vehicle_minutes,
    baselineKm: result.baselineMetrics.distance_km,
    baselineScore: result.baselineMetrics.score,
    score: m.score,
    unmet: m.unmet_target,
    uncollected: m.uncollected,
    targetCoverage: m.target_coverage,
    collectionCoverage: m.collection_coverage,
    valid: true,
    complete: m.unmet_target === 0 && m.uncollected === 0,
    passed: m.unmet_target === 0 && m.uncollected === 0,
    computeMs: performance.now() - start,
    solution: result.solution,
    metrics: m,
    iterations: result.iterations,
    algorithmSeed: result.seed,
    inputSeed: c.seed ?? null,
  };
}
