import { SLOTS } from "./scenario.js";
export function edgeTime(edge, slot, traffic = "normal") {
  if (edge.travelMinutes) {
    return edge.travelMinutes[slot];
  }
  const period =
    edge.traffic ??
    (edge.arterial
      ? (SLOTS[slot]?.traffic ?? 1)
      : 1 + ((SLOTS[slot]?.traffic ?? 1) - 1) * 0.35);
  return edge.minutes * period * ({ normal: 1, heavy: 1.45, light: 0.8 }[traffic] ?? 1);
}
export function graphIndex(s) {
  const nodes = new Map(s.nodes.map((n) => [n.id, n]));
  const adjacent = new Map(s.nodes.map((n) => [n.id, []]));
  const closed = new Set(s.blocked);
  let ratio = Infinity;
  let distanceRatio = Infinity;
  for (const e of s.edges) {
    if (closed.has(e.id)) {
      continue;
    }
    const minutes = edgeTime(e, s.slot, s.traffic);
    const a = nodes.get(e.a);
    const b = nodes.get(e.b);
    ratio = Math.min(ratio, minutes / (Math.hypot(a.x - b.x, a.y - b.y) || 1));
    distanceRatio = Math.min(
      distanceRatio,
      e.km / (Math.hypot(a.x - b.x, a.y - b.y) || 1),
    );
    adjacent.get(e.a).push({ to: e.b, edge: e, minutes });
    if (!e.directed) {
      adjacent.get(e.b).push({ to: e.a, edge: e, minutes });
    }
  }
  return {
    nodes,
    adjacent,
    ratio: Number.isFinite(ratio) ? ratio : 0,
    distanceRatio: Number.isFinite(distanceRatio) ? distanceRatio : 0,
  };
}
// Use Infinity for the fastest path. Other weights trade distance for time.
export function shortestPath(
  s,
  start,
  end,
  index = graphIndex(s),
  timeWeight = Infinity,
) {
  if (!index.nodes.has(start) || !index.nodes.has(end)) {
    return null;
  }
  if (start === end) {
    return { nodes: [start], edges: [], segments: [], minutes: 0, km: 0 };
  }
  const goal = index.nodes.get(end);
  // A lower bound keeps A* from skipping a cheaper path.
  const heuristic = (id) => {
    const n = index.nodes.get(id);
    return (
      Math.hypot(n.x - goal.x, n.y - goal.y) *
      (timeWeight === Infinity
        ? index.ratio
        : index.distanceRatio + timeWeight * index.ratio)
    );
  };
  const dist = new Map([[start, 0]]);
  const previous = new Map();
  const open = new Set([start]);
  while (open.size) {
    let current = null;
    let best = Infinity;
    for (const id of open) {
      const f = dist.get(id) + heuristic(id);
      if (f < best) {
        best = f;
        current = id;
      }
    }
    if (current === end) {
      const segments = [];
      let at = end;
      while (at !== start) {
        const p = previous.get(at);
        segments.unshift({
          id: p.edge.id,
          from: p.from,
          to: at,
          km: p.edge.km,
          minutes: p.minutes,
        });
        at = p.from;
      }
      return {
        nodes: [start, ...segments.map((x) => x.to)],
        edges: segments.map((x) => x.id),
        segments,
        minutes: segments.reduce((a, x) => a + x.minutes, 0),
        km: segments.reduce((a, x) => a + x.km, 0),
      };
    }
    open.delete(current);
    for (const step of index.adjacent.get(current)) {
      const cost =
        timeWeight === Infinity ? step.minutes : step.edge.km + timeWeight * step.minutes;
      const candidate = dist.get(current) + cost;
      if (candidate < (dist.get(step.to) ?? Infinity) - 1e-10) {
        dist.set(step.to, candidate);
        previous.set(step.to, { from: current, ...step });
        open.add(step.to);
      }
    }
  }
  return null;
}
