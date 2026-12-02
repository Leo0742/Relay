import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { optimize, validatePlan } from "../src/engine/planner.js";
import {
  createSimulation,
  advance,
  replanSnapshot,
  attachPlan,
} from "../src/engine/simulation.js";
import { csvExport, planExport } from "../src/engine/export.js";
export async function writeNativeArtifacts(entry, directory, seeds = [14, 41, 73]) {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "input.json"), JSON.stringify(entry.scenario, null, 2));
  for (const seed of seeds) {
    let scenario = entry.scenario;
    let plan = optimize(scenario, { iterations: 650, seed });
    let sim = createSimulation(scenario, plan);
    if (entry.live) {
      await writeFile(
        join(directory, `seed-${seed}-before-closure.json`),
        JSON.stringify(planExport(scenario, plan, sim), null, 2),
      );
      sim = advance(sim, 3.2);
      const closed =
        sim.vans.find((v) => v.activeEdge)?.activeEdge?.id ?? scenario.edges[0].id;
      scenario = replanSnapshot(scenario, sim, [closed]);
      plan = optimize(scenario, { iterations: 650, seed });
      sim = attachPlan(sim, plan, scenario);
    }
    if (!validatePlan(scenario, plan).valid) {
      throw Error(`Invalid native plan: ${entry.id}, seed ${seed}`);
    }
    const final = advance(sim, 10000);
    await writeFile(
      join(directory, `seed-${seed}-plan.json`),
      JSON.stringify(
        {
          ...planExport(scenario, plan, sim),
          finalState: { status: final.status, inventory: final.inventory },
        },
        null,
        2,
      ),
    );
    await writeFile(
      join(directory, `seed-${seed}-routes.csv`),
      csvExport(scenario, plan),
    );
  }
}
