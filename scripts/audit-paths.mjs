import { mkdir, writeFile } from "node:fs/promises";
import { createScenario, SLOTS } from "../src/engine/scenario.js";
import { shortestPath, edgeTime } from "../src/engine/graph.js";
let comparisons = 0;
const failures = [];
for (const slot of Object.keys(SLOTS)) {
  for (const traffic of ["light", "normal", "heavy"]) {
    for (const weight of [0, 0.03, 0.1, 0.3, 1, 3, Infinity]) {
      const s = createScenario({ slot, traffic });
      s.blocked = ["r8-9", "r16-22"];
      const ids = s.nodes.map((n) => n.id);
      const n = ids.length;
      const distance = Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)),
      );
      for (const edge of s.edges) {
        if (s.blocked.includes(edge.id)) {
          continue;
        }
        const a = ids.indexOf(edge.a);
        const b = ids.indexOf(edge.b);
        const cost =
          weight === Infinity
            ? edgeTime(edge, slot, traffic)
            : edge.km + weight * edgeTime(edge, slot, traffic);
        distance[a][b] = distance[b][a] = Math.min(distance[a][b], cost);
      }
      for (let k = 0; k < n; k++) {
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            distance[i][j] = Math.min(distance[i][j], distance[i][k] + distance[k][j]);
          }
        }
      }
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const path = shortestPath(s, ids[i], ids[j], undefined, weight);
          const actual = path
            ? weight === Infinity
              ? path.minutes
              : path.km + weight * path.minutes
            : Infinity;
          comparisons++;
          if (!(actual === distance[i][j] || Math.abs(actual - distance[i][j]) < 1e-7)) {
            failures.push({
              slot,
              traffic,
              weight: String(weight),
              from: ids[i],
              to: ids[j],
              expected: distance[i][j],
              actual,
            });
          }
        }
      }
    }
  }
}
const result = {
  generatedAt: new Date().toISOString(),
  comparisons,
  passed: comparisons - failures.length,
  slots: 4,
  trafficLevels: 3,
  pathPolicies: 7,
  failures,
};
await mkdir(new URL("../reports/compliance/", import.meta.url), { recursive: true });
await writeFile(
  new URL("../reports/compliance/path-results.json", import.meta.url),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result));
if (failures.length) {
  process.exitCode = 1;
}
