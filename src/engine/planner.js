import { validateScenario, SLOTS, handlingTime } from "./scenario.js";
import { graphIndex, shortestPath, edgeTime } from "./graph.js";
export function random(seed) {
  let x = seed >>> 0;
  return () => {
    x += 0x6d2b79f5;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const PATH_WEIGHTS = [0, 0.03, 0.1, 0.3, 1, 3, Infinity];
function better(a, b) {
  if (a.unresolved !== b.unresolved) {
    return a.unresolved < b.unresolved;
  }
  const lateA = Math.max(0, a.makespan - a.deadline);
  const lateB = Math.max(0, b.makespan - b.deadline);
  if (Math.abs(lateA - lateB) > 1e-8) {
    return lateA < lateB;
  }
  if (Math.abs(a.totalKm - b.totalKm) > 1e-8) {
    return a.totalKm < b.totalKm;
  }
  return a.makespan < b.makespan - 1e-8;
}
function decoder(
  s,
  priorities,
  ties,
  path,
  consolidatePickups = false,
  fullTrips = false,
) {
  const inventory = s.zones.map((z) => z.stock);
  const routes = s.vans.map((v) => ({
    vanId: v.id,
    name: v.name,
    color: v.color,
    start: v.node,
    initialLoad: v.load,
    startDelay: v.availableAt ?? 0,
    load: v.load,
    node: v.node,
    stops: [],
    km: v.pendingKm ?? 0,
    minutes: v.availableAt ?? 0,
    maxLoad: v.load,
  }));
  const filling = fullTrips ? routes.map((r) => r.load === 0) : null;
  const target = s.zones.map((z) => z.target);
  let attempts = 0;
  while (attempts++ < 2000) {
    let choice = null;
    for (let vi = 0; vi < routes.length; vi++) {
      const v = routes[vi];
      if (s.vans[vi].retired) continue;
      for (let zi = 0; zi < s.zones.length; zi++) {
        const delta = inventory[zi] - target[zi];
        const pickup = delta > 0;
        if (fullTrips) {
          if (filling[vi] && (v.load >= 10 || !inventory.some((n, i) => n > target[i])))
            filling[vi] = false;
          if (!filling[vi] && v.load === 0) filling[vi] = true;
        }
        if (
          fullTrips
            ? delta === 0 || pickup !== filling[vi]
            : consolidatePickups
              ? delta === 0 || (pickup ? v.load >= 10 : v.load === 0)
              : v.load > 0
                ? delta >= 0
                : delta <= 0
        ) {
          continue;
        }
        const amount = pickup ? Math.min(10 - v.load, delta) : Math.min(v.load, -delta);
        const p = path(v.node, s.zones[zi].node);
        if (!p) {
          continue;
        }
        const rank = fullTrips
          ? ((p.minutes + handlingTime(s, amount)) * priorities[zi]) / Math.sqrt(amount) +
            v.minutes * ties[vi]
          : ((p.km + 0.12) * priorities[zi]) / Math.sqrt(amount) +
            v.minutes * 0.035 * ties[vi];
        if (!choice || rank < choice.rank) {
          choice = { vi, zi, p, amount, rank, pickup };
        }
      }
    }
    if (!choice) {
      break;
    }
    const { vi, zi, p, amount, pickup } = choice;
    const v = routes[vi];
    const signed = pickup ? amount : -amount;
    inventory[zi] -= signed;
    v.load += signed;
    v.maxLoad = Math.max(v.maxLoad, v.load);
    v.km += p.km;
    const service = handlingTime(s, amount);
    const arrival = v.minutes + p.minutes;
    v.minutes = arrival + service;
    v.node = s.zones[zi].node;
    v.stops.push({
      zoneId: s.zones[zi].id,
      zoneIndex: zi,
      name: s.zones[zi].name,
      node: v.node,
      action: pickup ? "pickup" : "dropoff",
      quantity: amount,
      load: v.load,
      path: p,
      arrival,
      departure: v.minutes,
      service,
    });
    if (inventory.every((x, i) => x === target[i]) && routes.every((r) => r.load === 0)) {
      break;
    }
  }
  // A van already on a road must finish that road, even if its work was reassigned.
  if (s.benchmark) {
    routes.forEach((v, vi) => {
      if (
        v.stops.length ||
        v.load ||
        !(s.vans[vi].pendingKm > 0 || s.vans[vi].needsParking)
      )
        return;
      let nearest = null;
      s.zones.forEach((zone, zi) => {
        const p = path(v.node, zone.node);
        if (p && (!nearest || p.km < nearest.p.km)) nearest = { zone, zi, p };
      });
      if (!nearest) return;
      const { zone, zi, p } = nearest;
      const arrival = v.minutes + p.minutes;
      v.stops.push({
        zoneId: zone.id,
        zoneIndex: zi,
        name: zone.name,
        node: zone.node,
        action: "dropoff",
        quantity: 0,
        parking: true,
        load: 0,
        path: p,
        arrival,
        departure: arrival,
        service: 0,
      });
      v.node = zone.node;
      v.km += p.km;
      v.minutes = arrival;
    });
  }
  const unresolved =
    inventory.reduce((a, n, i) => a + Math.abs(n - target[i]), 0) +
    routes.reduce((a, v) => a + v.load, 0);
  const totalKm = routes.reduce((a, v) => a + v.km, 0);
  const makespan = Math.max(...routes.map((v) => v.minutes), 0);
  const deadline = s.deadline ?? SLOTS[s.slot].deadline;
  const feasible = unresolved === 0;
  const onTime = makespan <= deadline;
  return {
    routes,
    finalInventory: inventory,
    unresolved,
    feasible,
    onTime,
    totalKm,
    makespan,
    deadline,
    score:
      unresolved * 1e6 +
      Math.max(0, makespan - deadline) * 1e4 +
      totalKm +
      0.0001 * makespan,
    moved: routes.reduce(
      (a, r) =>
        a +
        r.stops.filter((x) => x.action === "dropoff").reduce((a, x) => a + x.quantity, 0),
      0,
    ),
  };
}
// Try another search using the fastest paths.
function fastestRestart(
  s,
  path,
  iterations,
  seed,
  consolidatePickups = false,
  fullTrips = false,
) {
  let priorities = s.zones.map(() => 1);
  let ties = s.vans.map(() => 1);
  let current = decoder(s, priorities, ties, path, consolidatePickups, fullTrips);
  let best = current;
  const rand = random(seed);
  for (let i = 0; i < iterations; i++) {
    const nextP = [...priorities];
    const nextT = [...ties];
    if (rand() < 0.85) {
      const j = Math.floor(rand() * nextP.length);
      nextP[j] = Math.max(0.18, Math.min(5, nextP[j] * Math.exp((rand() - 0.5) * 1.6)));
    } else {
      const j = Math.floor(rand() * nextT.length);
      nextT[j] = Math.max(0.15, Math.min(5, nextT[j] * Math.exp((rand() - 0.5) * 1.4)));
    }
    const candidate = decoder(s, nextP, nextT, path, consolidatePickups, fullTrips);
    // Accept some worse moves early to avoid getting stuck.
    const temperature = 1.8 * Math.pow(0.015, i / Math.max(iterations, 1));
    if (
      candidate.score < current.score ||
      rand() < Math.exp(-(candidate.score - current.score) / temperature)
    ) {
      current = candidate;
      priorities = nextP;
      ties = nextT;
    }
    if (better(candidate, best)) {
      best = candidate;
    }
  }
  return best;
}
export function optimize(s, { iterations = 450, seed = 14, baselineOnly = false } = {}) {
  const started = performance.now();
  const validation = validateScenario(s);
  if (!validation.valid) {
    throw new Error(validation.errors.join(" "));
  }
  const index = graphIndex(s);
  const cache = new Map();
  const path = (policy) => (a, b) => {
    const key = JSON.stringify([a, b, policy]);
    if (!cache.has(key)) {
      cache.set(key, shortestPath(s, a, b, index, PATH_WEIGHTS[policy]));
    }
    return cache.get(key);
  };
  let priorities = s.zones.map(() => 1);
  let ties = s.vans.map(() => 1);
  let policy = 0;
  // Try distance and time costs before choosing the starting plan.
  let baseline = decoder(s, priorities, ties, path(0));
  for (let i = 1; i < PATH_WEIGHTS.length; i++) {
    const candidate = decoder(s, priorities, ties, path(i));
    if (better(candidate, baseline)) {
      baseline = candidate;
      policy = i;
    }
  }
  const baselinePolicy = policy;
  let current = baseline;
  let best = baseline;
  const rand = random(seed);
  const history = [{ iteration: 0, km: best.totalKm }];
  const count = baselineOnly ? 0 : Math.max(0, Math.min(iterations, 3000));
  for (let i = 0; i < count; i++) {
    const nextP = [...priorities];
    const nextT = [...ties];
    let nextPolicy = policy;
    const move = rand();
    if (move < 0.72) {
      const j = Math.floor(rand() * nextP.length);
      nextP[j] = Math.max(0.18, Math.min(5, nextP[j] * Math.exp((rand() - 0.5) * 1.6)));
    } else if (move < 0.92) {
      const j = Math.floor(rand() * nextT.length);
      nextT[j] = Math.max(0.15, Math.min(5, nextT[j] * Math.exp((rand() - 0.5) * 1.4)));
    } else {
      nextPolicy = Math.floor(rand() * PATH_WEIGHTS.length);
    }
    const candidate = decoder(s, nextP, nextT, path(nextPolicy));
    const temperature = 1.8 * Math.pow(0.015, i / Math.max(count, 1));
    const delta = candidate.score - current.score;
    if (better(candidate, current) || rand() < Math.exp(-delta / temperature)) {
      current = candidate;
      priorities = nextP;
      ties = nextT;
      policy = nextPolicy;
    }
    if (better(candidate, best)) {
      best = candidate;
      history.push({ iteration: i + 1, km: best.totalKm });
    }
  }
  if (count) {
    const preserved = fastestRestart(s, path(PATH_WEIGHTS.length - 1), count, seed);
    if (better(preserved, best)) {
      best = preserved;
      history.push({ iteration: count * 2, km: best.totalKm });
    }
    // Try combining small pickups without replacing a better plan.
    const consolidated = fastestRestart(
      s,
      path(PATH_WEIGHTS.length - 1),
      count,
      seed,
      true,
    );
    if (better(consolidated, best)) {
      best = consolidated;
      history.push({ iteration: count * 3, km: best.totalKm });
    }
  }
  // Shared v2 and already-on-time city missions keep their exact existing search.
  let recoveryRestarts = 0;
  if (count && !s.benchmark && !best.onTime) {
    const recovered = fastestRestart(
      s,
      path(PATH_WEIGHTS.length - 1),
      count,
      seed,
      false,
      true,
    );
    recoveryRestarts++;
    if (better(recovered, best)) {
      best = recovered;
      history.push({ iteration: count * 4, km: best.totalKm });
    }
  }
  return {
    ...best,
    baselineKm: baseline.totalKm,
    baselinePathPolicy:
      PATH_WEIGHTS[baselinePolicy] === Infinity ? "time" : PATH_WEIGHTS[baselinePolicy],
    baselineMakespan: baseline.makespan,
    improvement: baseline.totalKm
      ? Math.max(0, ((baseline.totalKm - best.totalKm) / baseline.totalKm) * 100)
      : 0,
    computeMs: performance.now() - started,
    iterations: count,
    restarts: count ? 3 + recoveryRestarts : 0,
    totalIterations: count * (3 + recoveryRestarts),
    seed,
    history,
    algorithm: "A* + simulated annealing",
    generatedAt: new Date().toISOString(),
  };
}
export function validatePlan(s, p) {
  const errors = [];
  const inventory = s.zones.map((z) => z.stock);
  let km = 0;
  const close = (a, b) =>
    Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-6;
  if (
    p.routes.length !== s.vans.length ||
    new Set(p.routes.map((r) => r.vanId)).size !== s.vans.length
  ) {
    errors.push("Every van must have exactly one route.");
  }
  const closed = new Set(s.blocked);
  const es = new Map(s.edges.map((e) => [e.id, e]));
  const zs = new Map(s.zones.map((z, i) => [z.id, i]));
  for (const r of p.routes) {
    const van = s.vans.find((v) => v.id === r.vanId);
    if (!van) {
      errors.push("Unknown van.");
      continue;
    }
    let load = van.load;
    let node = van.node;
    let minutes = van.availableAt ?? 0;
    let routeKm = van.pendingKm ?? 0;
    let maxLoad = load;
    km += van.pendingKm ?? 0;
    for (const stop of r.stops) {
      const zi = zs.get(stop.zoneId);
      if (zi === undefined) {
        errors.push("Unknown zone.");
        continue;
      }
      let at = node;
      let legTime = 0;
      let legKm = 0;
      for (const seg of stop.path.segments) {
        const e = es.get(seg.id);
        if (
          !e ||
          closed.has(seg.id) ||
          seg.from !== at ||
          !(
            (e.a === seg.from && e.b === seg.to) ||
            (!e.directed && e.b === seg.from && e.a === seg.to)
          )
        ) {
          errors.push("Invalid or blocked path.");
          break;
        }
        at = seg.to;
        const travel = edgeTime(e, s.slot, s.traffic);
        if (!close(seg.km, e.km) || !close(seg.minutes, travel)) {
          errors.push("Incorrect edge metrics.");
        }
        km += e.km;
        routeKm += e.km;
        legKm += e.km;
        legTime += travel;
      }
      if (at !== stop.node || stop.node !== s.zones[zi].node) {
        errors.push("Path does not reach its zone.");
      }
      const service = stop.parking ? 0 : handlingTime(s, stop.quantity);
      if (
        !close(stop.path.km, legKm) ||
        !close(stop.path.minutes, legTime) ||
        !close(stop.arrival, minutes + legTime) ||
        !close(stop.service, service) ||
        !close(stop.departure, minutes + legTime + service)
      ) {
        errors.push("Incorrect stop times or path metrics.");
      }
      minutes += legTime + service;
      if (!["pickup", "dropoff"].includes(stop.action)) {
        errors.push("Unknown stop action.");
      }
      const change = stop.action === "pickup" ? stop.quantity : -stop.quantity;
      load += change;
      maxLoad = Math.max(maxLoad, load);
      inventory[zi] -= change;
      if (
        load < 0 ||
        load > 10 ||
        inventory[zi] < 0 ||
        !Number.isInteger(stop.quantity) ||
        (stop.quantity <= 0 && !(stop.parking && stop.quantity === 0))
      ) {
        errors.push("Capacity or inventory violation.");
      }
      if (load !== stop.load) {
        errors.push("Incorrect recorded load.");
      }
      node = stop.node;
    }
    if (!close(r.km, routeKm) || !close(r.minutes, minutes) || r.maxLoad !== maxLoad) {
      errors.push("Incorrect route metrics.");
    }
    if (load !== 0 && p.feasible) {
      errors.push("Van finishes with scooters.");
    }
  }
  if (p.feasible && inventory.some((n, i) => n !== s.zones[i].target)) {
    errors.push("Unresolved inventory.");
  }
  if (!close(km, p.totalKm)) {
    errors.push("Distance mismatch.");
  }
  if (!close(Math.max(0, ...p.routes.map((r) => r.minutes)), p.makespan)) {
    errors.push("Completion time mismatch.");
  }
  const deadline = s.deadline ?? SLOTS[s.slot].deadline;
  if (!close(p.deadline, deadline) || p.onTime !== p.makespan <= deadline) {
    errors.push("Incorrect deadline status.");
  }
  return { valid: errors.length === 0, errors };
}
