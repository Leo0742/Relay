export function planExport(s, plan, sim) {
  return {
    application: "Relay",
    version: 1,
    exportedAt: new Date().toISOString(),
    scenario: s,
    mission: {
      totalKm: (sim?.baseKm ?? 0) + plan.totalKm,
      makespan: (sim?.epoch ?? 0) + plan.makespan,
      remainingPlanKm: plan.totalKm,
      remainingPlanMinutes: plan.makespan,
      alreadyTravelledAtReplanKm: sim?.baseKm ?? 0,
      elapsedAtReplanMinutes: sim?.epoch ?? 0,
    },
    plan,
    execution: sim
      ? {
          elapsed: sim.elapsed,
          epoch: sim.epoch ?? 0,
          baseKm: sim.baseKm ?? 0,
          status: sim.status,
          inventory: sim.inventory,
          vans: sim.vans.map((v) => ({
            id: v.id,
            node: v.node,
            load: v.load,
            km: v.km,
            activeEdge: v.activeEdge,
            completedStops: v.completedStops,
          })),
        }
      : null,
    notes:
      "Heuristic fleet solution; A* evaluates distance, mixed distance/time and fastest path policies with traffic-adjusted travel times. Distances are in km; times are in minutes. An already-entered edge may be completed after its closure.",
  };
}
export function csvExport(s, p) {
  const quote = (x) => `"${String(x).replaceAll('"', '""')}"`;
  const rows = [
    [
      "Van",
      "Stop",
      "Zone",
      "Action",
      "Scooters",
      "Load after stop",
      "Leg km",
      "Leg minutes",
      "Arrival min",
      "Departure min",
      "Path nodes",
      "Road IDs",
    ],
  ];
  for (const r of p.routes) {
    r.stops.forEach((st, i) =>
      rows.push([
        r.name,
        i + 1,
        st.name,
        st.action,
        st.quantity,
        st.load,
        st.path.km.toFixed(3),
        st.path.minutes.toFixed(3),
        st.arrival.toFixed(3),
        st.departure.toFixed(3),
        st.path.nodes.join(" > "),
        st.path.edges.join(" > "),
      ]),
    );
  }
  return rows.map((r) => r.map(quote).join(",")).join("\r\n");
}
export function download(name, content, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
