export const SLOTS = {
  morning: {
    label: "Morning",
    range: "07:00–10:00",
    start: 420,
    deadline: 180,
    traffic: 1.65,
  },
  daytime: {
    label: "Daytime",
    range: "10:00–17:00",
    start: 600,
    deadline: 420,
    traffic: 1.2,
  },
  evening: {
    label: "Evening",
    range: "17:00–22:00",
    start: 1020,
    deadline: 300,
    traffic: 1.85,
  },
  night: {
    label: "Night",
    range: "22:00–07:00",
    start: 1320,
    deadline: 540,
    traffic: 0.8,
  },
};
export const COLORS = ["#008b83", "#9571dc", "#ef8a44", "#3f89cd", "#d36196"];
const weights = {
  morning: [10, 12, 24, 8, 26, 18, 10, 22, 10, 18, 10, 12],
  daytime: [8, 12, 14, 10, 18, 22, 8, 24, 10, 26, 10, 18],
  evening: [24, 18, 14, 22, 12, 12, 20, 10, 18, 8, 16, 6],
  night: [26, 22, 8, 18, 9, 10, 24, 6, 22, 8, 19, 8],
};
export function allocate(total, values) {
  const sum = values.reduce((a, b) => a + b, 0);
  const result = values.map((x) => Math.floor((x / sum) * total));
  let rest = total - result.reduce((a, b) => a + b, 0);
  const order = values
    .map((x, i) => ({ i, part: (x / sum) * total - result[i] }))
    .sort((a, b) => b.part - a.part);
  for (let i = 0; i < rest; i++) {
    result[order[i].i]++;
  }
  return result;
}
export function createScenario({
  slot = "morning",
  vanCount,
  difficulty = "medium",
  scooterTotal = 180,
  traffic = "normal",
} = {}) {
  const nodes = [];
  const xs = [85, 245, 410, 585, 750, 915];
  const ys = [80, 220, 355, 490, 625];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 6; c++) {
      nodes.push({
        id: `n${r * 6 + c}`,
        x: xs[c] + (r % 2 ? 12 : 0),
        y: ys[r] + (c % 2 ? 9 : 0),
      });
    }
  }
  const edges = [];
  function add(a, b) {
    const A = nodes[a];
    const B = nodes[b];
    const km = Math.hypot(A.x - B.x, A.y - B.y) * 0.0045;
    edges.push({
      id: `r${a}-${b}`,
      a: A.id,
      b: B.id,
      km: +km.toFixed(3),
      minutes: +(km * 2.2).toFixed(3),
      arterial: a % 6 === 2 || a % 6 === 3 || Math.floor(a / 6) === 1,
      name:
        a % 6 === 2 && b === a + 1
          ? "River bridge"
          : b === a + 1
            ? [
                "North Avenue",
                "Market Street",
                "Central Avenue",
                "Garden Road",
                "South Avenue",
              ][Math.floor(a / 6)]
            : [
                "Oak Street",
                "Elm Street",
                "West Quay",
                "East Quay",
                "Station Road",
                "University Way",
              ][a % 6],
    });
  }
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 6; c++) {
      let n = r * 6 + c;
      if (c < 5 && (c !== 2 || r === 1 || r === 3)) {
        add(n, n + 1);
      }
      if (r < 4) {
        add(n, n + 6);
      }
    }
  }
  const names = [
    "North homes",
    "Oak quarter",
    "Central station",
    "West residences",
    "University",
    "Business district",
    "Riverside homes",
    "Market square",
    "South residences",
    "City park",
    "Garden quarter",
    "Arts district",
  ];
  const ids = [0, 2, 5, 7, 9, 11, 12, 16, 18, 22, 25, 29];
  const types = [
    "Residential",
    "Residential",
    "Transit",
    "Residential",
    "University",
    "Business",
    "Residential",
    "Shopping",
    "Residential",
    "Leisure",
    "Residential",
    "Leisure",
  ];
  const targets = allocate(scooterTotal, weights[slot]);
  const raw =
    difficulty === "easy"
      ? weights[slot].map(
          (x, i) =>
            x + ([0, 1, 6, 8].includes(i) ? 5 : [2, 4, 7, 9].includes(i) ? -5 : 0),
        )
      : difficulty === "hard"
        ? [40, 5, 2, 32, 4, 3, 35, 3, 24, 2, 27, 3]
        : slot === "night"
          ? weights.evening
          : [26, 22, 8, 18, 9, 10, 24, 6, 22, 8, 19, 8];
  const stocks = allocate(scooterTotal, raw);
  const count = vanCount ?? (difficulty === "easy" ? 2 : difficulty === "hard" ? 5 : 3);
  return {
    version: 1,
    name: "Riverton",
    description: "Simplified demo city · weekday network",
    difficulty,
    slot,
    traffic,
    scooterTotal,
    nodes,
    edges,
    zones: names.map((name, i) => ({
      id: `z${i}`,
      node: ids[i] !== undefined ? `n${ids[i]}` : "n0",
      name,
      type: types[i],
      stock: stocks[i],
      target: targets[i],
    })),
    vans: Array.from({ length: count }, (_, i) => ({
      id: `v${i}`,
      name: `Van ${String(i + 1).padStart(2, "0")}`,
      node: `n${[13, 10, 27, 1, 23][i]}`,
      capacity: 10,
      load: 0,
      color: COLORS[i],
    })),
    blocked: difficulty === "hard" ? ["r8-9", "r19-20", "r16-22"] : [],
  };
}
export function validateScenario(s, { initial = false } = {}) {
  const errors = [];
  const list = (x, min, max) => Array.isArray(x) && x.length >= min && x.length <= max;
  const text = (x) => typeof x === "string" && x.length <= 160;
  if (!s || typeof s !== "object") {
    return { valid: false, errors: ["Select a valid scenario JSON file."] };
  }
  if (!Object.hasOwn(SLOTS, s.slot)) {
    errors.push("Choose Morning, Daytime, Evening or Night.");
  }
  if (!["normal", "heavy", "light"].includes(s.traffic ?? "normal")) {
    errors.push("Traffic must be normal, heavy or light.");
  }
  if (
    !list(s.nodes, 2, 100) ||
    !list(s.edges, 1, 300) ||
    !list(s.zones, 2, 100) ||
    !list(s.vans, 2, 5)
  ) {
    return {
      valid: false,
      errors: [...errors, "Use 2–100 nodes, 1–300 roads, 2–100 zones and 2–5 vans."],
    };
  }
  if (
    ![...s.nodes, ...s.edges, ...s.zones, ...s.vans].every(
      (x) => x && typeof x === "object" && !Array.isArray(x),
    )
  ) {
    return {
      valid: false,
      errors: [...errors, "Every graph, zone and van entry must be an object."],
    };
  }
  const unique = (items) =>
    new Set(items.map((x) => x.id)).size === items.length &&
    items.every((x) => typeof x.id === "string" && x.id.length > 0 && x.id.length <= 80);
  if (![s.nodes, s.edges, s.zones, s.vans].every(unique)) {
    errors.push("Every node, road, zone and van needs a unique text ID.");
  }
  const ns = new Set(s.nodes.map((n) => n.id));
  const es = new Set(s.edges.map((e) => e.id));
  if (
    s.nodes.some(
      (n) =>
        !Number.isFinite(n.x) ||
        !Number.isFinite(n.y) ||
        n.x < 0 ||
        n.x > 1000 ||
        n.y < 0 ||
        n.y > 700,
    )
  ) {
    errors.push("Node coordinates must fit the 1000 × 700 city canvas.");
  }
  if (
    s.edges.some(
      (e) =>
        !ns.has(e.a) ||
        !ns.has(e.b) ||
        e.a === e.b ||
        !Number.isFinite(e.km) ||
        e.km <= 0 ||
        !Number.isFinite(e.minutes) ||
        e.minutes <= 0 ||
        (e.traffic !== undefined && (!Number.isFinite(e.traffic) || e.traffic <= 0)) ||
        (e.directed !== undefined && typeof e.directed !== "boolean") ||
        (e.travelMinutes !== undefined &&
          (!e.travelMinutes ||
            typeof e.travelMinutes !== "object" ||
            Object.keys(SLOTS).some(
              (slot) =>
                !Number.isFinite(e.travelMinutes[slot]) || e.travelMinutes[slot] <= 0,
            ))),
    )
  ) {
    errors.push(
      "Roads need valid endpoints and positive, finite distance, travel time and optional traffic multipliers.",
    );
  }
  if (
    s.zones.some(
      (z) =>
        !ns.has(z.node) ||
        !Number.isInteger(z.stock) ||
        z.stock < 0 ||
        !Number.isInteger(z.target) ||
        z.target < 0 ||
        !text(z.name),
    ) ||
    new Set(s.zones.map((z) => z.node)).size !== s.zones.length
  ) {
    errors.push(
      "Zones need separate valid nodes, names and nonnegative integer stock and targets.",
    );
  }
  if (
    s.vans.some(
      (v) =>
        !ns.has(v.node) ||
        v.capacity !== 10 ||
        !Number.isInteger(v.load) ||
        v.load < 0 ||
        v.load > 10 ||
        !text(v.name),
    )
  ) {
    errors.push(
      "Each van needs a name, valid position, capacity 10 and a load from 0 to 10.",
    );
  }
  if (
    s.vans.some((v) =>
      ["availableAt", "pendingKm"].some(
        (k) => v[k] !== undefined && (!Number.isFinite(v[k]) || v[k] < 0),
      ),
    ) ||
    (s.deadline !== undefined && (!Number.isFinite(s.deadline) || s.deadline < 0))
  ) {
    errors.push("Execution offsets and deadlines must be finite, nonnegative numbers.");
  }
  if (
    s.vans.some((v) =>
      ["retired", "needsParking"].some(
        (key) => v[key] !== undefined && typeof v[key] !== "boolean",
      ),
    )
  ) {
    errors.push("Execution flags must be boolean values.");
  }
  if (
    initial &&
    s.vans.some(
      (v) => v.load !== 0 || v.availableAt || v.pendingKm || v.retired || v.needsParking,
    )
  ) {
    errors.push(
      "Imported scenarios must start with empty vans and no execution offsets.",
    );
  }
  const total =
    s.zones.reduce((a, z) => a + z.stock, 0) + s.vans.reduce((a, v) => a + v.load, 0);
  if (!Number.isInteger(total) || total < 150 || total > 200) {
    errors.push("The fleet must contain 150–200 scooters, including scooters in vans.");
  }
  if (s.scooterTotal !== undefined && s.scooterTotal !== total) {
    errors.push("The scooter total must match actual inventory, including van loads.");
  }
  if (s.zones.reduce((a, z) => a + z.target, 0) !== total) {
    errors.push("Total target inventory must equal all scooters in zones and vans.");
  }
  if (!Array.isArray(s.blocked) || s.blocked.some((id) => !es.has(id))) {
    errors.push("Blocked roads must reference existing road IDs.");
  }
  if (
    ["serviceMinutesPerStop", "serviceMinutesPerScooter"].some(
      (key) =>
        s[key] !== undefined && (!Number.isFinite(s[key]) || s[key] < 0 || s[key] > 60),
    )
  ) {
    errors.push("Handling times must be finite numbers from 0 to 60 minutes.");
  }
  if (
    s.benchmark !== undefined &&
    (!s.benchmark ||
      typeof s.benchmark !== "object" ||
      Array.isArray(s.benchmark) ||
      s.benchmark.version !== 2 ||
      !text(s.benchmark.id) ||
      !s.benchmark.id ||
      !s.benchmark.input ||
      typeof s.benchmark.input !== "object" ||
      s.benchmark.input.version !== 2 ||
      s.benchmark.input.distance_model !== "weighted_graph" ||
      s.benchmark.input.id !== s.benchmark.id)
  ) {
    errors.push("Benchmark details need a valid version 2 input and text case ID.");
  }
  if (
    s.events !== undefined &&
    (!Array.isArray(s.events) ||
      s.events.length > 100 ||
      s.events.some(
        (event) =>
          !event ||
          !Number.isFinite(event.at_minute) ||
          event.at_minute <= 0 ||
          event.at_minute >= SLOTS[s.slot]?.deadline ||
          !Array.isArray(event.edge_ids) ||
          !event.edge_ids.length ||
          event.edge_ids.some((id) => !es.has(id)),
      ))
  ) {
    errors.push("Scheduled closures need a valid time and existing road IDs.");
  }
  if (
    s.zones.some((z) => z.type !== undefined && !text(z.type)) ||
    s.edges.some((e) => e.name !== undefined && !text(e.name)) ||
    (s.name !== undefined && !text(s.name)) ||
    (s.difficulty !== undefined && !["easy", "medium", "hard"].includes(s.difficulty)) ||
    s.vans.some(
      (v) =>
        v.color !== undefined &&
        (typeof v.color !== "string" || !/^#[0-9a-f]{6}$/i.test(v.color)),
    )
  ) {
    errors.push(
      "Display names, zone types, scenario difficulty and van colors must have valid text values.",
    );
  }
  return { valid: errors.length === 0, errors };
}

export function handlingTime(s, amount) {
  return (
    (s.serviceMinutesPerStop ?? 0.25) + (s.serviceMinutesPerScooter ?? 0.12) * amount
  );
}

// Keep imported maps and stock when changing traffic or fleet size.
export function updateScenario(s, changes) {
  if (changes.difficulty) {
    return createScenario({
      slot: s.slot,
      vanCount: s.vans.length,
      scooterTotal: s.scooterTotal,
      traffic: s.traffic,
      ...changes,
    });
  }
  const next = structuredClone(s);
  if (changes.traffic) {
    next.traffic = changes.traffic;
  }
  if (changes.slot) {
    next.slot = changes.slot;
    const preset = createScenario({
      slot: changes.slot,
      scooterTotal: s.scooterTotal,
    });
    const expected = preset.zones.map((z) => z.id).join("|");
    const target =
      next.zones.map((z) => z.id).join("|") === expected
        ? preset.zones.map((z) => z.target)
        : allocate(
            s.scooterTotal,
            next.zones.map((z) => {
              const type = z.type ?? "Residential";
              const demand = {
                morning: {
                  Residential: 1,
                  Transit: 3,
                  University: 3,
                  Business: 2,
                  Shopping: 1,
                  Leisure: 1,
                },
                daytime: {
                  Residential: 1,
                  Transit: 2,
                  University: 2,
                  Business: 3,
                  Shopping: 3,
                  Leisure: 2,
                },
                evening: {
                  Residential: 3,
                  Transit: 2,
                  University: 1,
                  Business: 1,
                  Shopping: 2,
                  Leisure: 3,
                },
                night: {
                  Residential: 3,
                  Transit: 1,
                  University: 1,
                  Business: 1,
                  Shopping: 1,
                  Leisure: 1,
                },
              };
              const period = demand[changes.slot];
              return period && Object.hasOwn(period, type) ? period[type] : 1;
            }),
          );
    next.zones.forEach((z, i) => (z.target = target[i]));
  }
  if (changes.scooterTotal) {
    next.scooterTotal = changes.scooterTotal;
    const stocks = allocate(
      next.scooterTotal,
      next.zones.map((z) => z.stock),
    );
    const targets = allocate(
      next.scooterTotal,
      next.zones.map((z) => z.target),
    );
    next.zones.forEach((z, i) => {
      z.stock = stocks[i];
      z.target = targets[i];
    });
  }
  if (changes.vanCount) {
    const usedIds = new Set(next.vans.map((van) => van.id));
    next.vans = Array.from({ length: changes.vanCount }, (_, i) => {
      if (next.vans[i]) {
        return next.vans[i];
      }
      const baseId = `van-extra-${i}`;
      let id = baseId;
      let suffix = 1;
      while (usedIds.has(id)) {
        id = `${baseId}-${suffix++}`;
      }
      usedIds.add(id);
      return {
        id,
        name: `Van ${String(i + 1).padStart(2, "0")}`,
        node: next.nodes[Math.floor((i * next.nodes.length) / changes.vanCount)].id,
        capacity: 10,
        load: 0,
        color: COLORS[i],
      };
    });
  }
  return next;
}
