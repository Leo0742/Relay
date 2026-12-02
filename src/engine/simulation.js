import { SLOTS } from "./scenario.js";
function vanState(v, route) {
  return {
    ...v,
    km: 0,
    stopIndex: 0,
    segmentIndex: 0,
    activeEdge: null,
    wait: 0,
    route,
    completedStops: 0,
  };
}
export function createSimulation(s, plan) {
  return {
    elapsed: 0,
    slot: s.slot,
    inventory: s.zones.map((z) => z.stock),
    targets: s.zones.map((z) => z.target),
    vans: s.vans.map((v) =>
      vanState(
        v,
        plan.routes.find((r) => r.vanId === v.id),
      ),
    ),
    status: plan.feasible ? "ready" : "infeasible",
    log: [],
    epoch: 0,
  };
}
export function advance(state, minutes) {
  if (state.status === "infeasible" || state.status === "completed") {
    return state;
  }
  const next = structuredClone(state);
  next.elapsed += minutes;
  next.status = "running";
  for (const v of next.vans) {
    let remaining = minutes;
    let guard = 0;
    while (remaining > 1e-10 && guard++ < 3000) {
      if (v.activeEdge) {
        const e = v.activeEdge;
        const dt = Math.min(remaining, e.remaining);
        v.km += (e.km * dt) / e.minutes;
        e.remaining -= dt;
        remaining -= dt;
        if (e.remaining <= 1e-9) {
          v.node = e.to;
          v.activeEdge = null;
          if (!e.carry) {
            v.segmentIndex++;
          }
        } else {
          break;
        }
        continue;
      }
      if (v.wait > 0) {
        const dt = Math.min(remaining, v.wait);
        v.wait -= dt;
        remaining -= dt;
        if (v.wait > 1e-9) {
          break;
        }
        continue;
      }
      const stop = v.route?.stops[v.stopIndex];
      if (!stop) {
        break;
      }
      if (v.segmentIndex < stop.path.segments.length) {
        const e = stop.path.segments[v.segmentIndex];
        v.activeEdge = { ...e, remaining: e.minutes };
        continue;
      }
      const delta = stop.action === "pickup" ? stop.quantity : -stop.quantity;
      v.load += delta;
      next.inventory[stop.zoneIndex] -= delta;
      v.completedStops++;
      v.node = stop.node;
      v.stopIndex++;
      v.segmentIndex = 0;
      v.wait = stop.service;
      next.log.unshift({
        time: next.elapsed - remaining,
        van: v.name,
        message: `${stop.action === "pickup" ? "Picked up" : "Dropped off"} ${stop.quantity} at ${stop.name}`,
      });
    }
  }
  next.log = next.log.slice(0, 100);
  if (
    next.vans.every(
      (v) =>
        !v.activeEdge && v.wait < 1e-8 && v.stopIndex >= (v.route?.stops.length ?? 0),
    )
  ) {
    const resolved =
      next.inventory.every((x, i) => x === next.targets[i]) &&
      next.vans.every((v) => v.load === 0);
    next.status = resolved ? "completed" : "infeasible";
    next.elapsed = Math.min(
      next.elapsed,
      next.epoch + Math.max(0, ...next.vans.map((v) => v.route?.minutes ?? 0)),
    );
  }
  return next;
}
// Start the new plan at the next junction if a van is already on a road.
export function replanSnapshot(s, sim, blocked = s.blocked) {
  return {
    ...structuredClone(s),
    blocked: [...blocked],
    deadline: Math.max(0, (s.deadline ?? SLOTS[s.slot].deadline) - sim.elapsed),
    zones: s.zones.map((z, i) => ({ ...z, stock: sim.inventory[i] })),
    vans: sim.vans.map((v) => ({
      ...s.vans.find((x) => x.id === v.id),
      node: v.activeEdge?.to ?? v.node,
      load: v.load,
      availableAt: v.activeEdge?.remaining ?? v.wait,
      pendingKm: v.activeEdge
        ? (v.activeEdge.km * v.activeEdge.remaining) / v.activeEdge.minutes
        : 0,
    })),
  };
}
// Replace the remaining route without changing completed work.
export function attachPlan(sim, plan, snapshot) {
  const next = structuredClone(sim);
  next.epoch = sim.elapsed;
  next.baseKm = sim.vans.reduce((a, v) => a + v.km, 0);
  next.status = plan.feasible ? "ready" : "infeasible";
  next.vans = sim.vans.map((v) => ({
    ...structuredClone(v),
    route: plan.routes.find((r) => r.vanId === v.id),
    stopIndex: 0,
    segmentIndex: 0,
    activeEdge: v.activeEdge ? { ...v.activeEdge, carry: true } : null,
  }));
  next.log.unshift({
    time: sim.elapsed,
    van: "Dispatch",
    message: `Routes replanned around ${snapshot.blocked.length} closed road${snapshot.blocked.length === 1 ? "" : "s"}.`,
  });
  return next;
}
export function vanPosition(v, nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (!v.activeEdge) {
    return byId.get(v.node) ?? nodes[0];
  }
  const e = v.activeEdge;
  const a = byId.get(e.from);
  const b = byId.get(e.to);
  const t = 1 - e.remaining / e.minutes;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
