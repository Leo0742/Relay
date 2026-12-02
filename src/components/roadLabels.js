export function roadName(edge, scenario) {
  return (
    edge.name?.trim() || `Road ${scenario.edges.findIndex((e) => e.id === edge.id) + 1}`
  );
}
export function roadEndpoints(edge, scenario) {
  const endpoint = (id) =>
    scenario.zones.find((z) => z.node === id)?.name?.trim() ||
    `Junction ${scenario.nodes.findIndex((n) => n.id === id) + 1}`;
  return `${endpoint(edge.a)} ${edge.directed ? "→" : "–"} ${endpoint(edge.b)}`;
}
export function roadLabel(edge, scenario) {
  return `${roadName(edge, scenario)} · ${roadEndpoints(edge, scenario)}`;
}
