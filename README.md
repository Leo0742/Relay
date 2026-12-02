# Relay

Relay moves shared scooters from areas with too many to areas that need more. It plans the van routes. You can watch the vans move and close a road to see the new routes.

![Example city map with zones, van routes and fleet progress](docs/images/city-map.png)

Click any picture to open it at full size.

## Start the app

You need **Node.js 22.12 or newer**. No account, API key or database is needed.

1. Download and extract the project.
2. Open a terminal in the project folder — the folder containing `package.json`.

In that terminal, run:

```sh
npm ci
npm run dev
```

Open the local address printed in the terminal, usually `http://127.0.0.1:5173`.

Keep the terminal open while using the app. Press **Ctrl+C** there to stop it.

## Show the shared benchmark

1. Open **Benchmarks** in the menu.
2. Find **Road closure** and press **Open case**. Relay opens **Operations** with a paused plan at **6×** speed.
3. Press **Start simulation**. At minute 1, the input closes a road. Relay pauses, plans new routes and continues automatically.
4. Choose **600×** to finish. This control case ends with **3/3 zones balanced**, **4.9 km** travelled and **8.0 minutes** elapsed.
5. Press **Export plan**, then **Benchmark solution · JSON**. The file contains the actual road IDs across the whole run.

The menu also has **Easy route** and **Large city**, which has 52 zones. These are shared v2 inputs, not new cases made just for the demo. For another case, use **Scenario setup → Import scenario**. Choose [the shared demo JSON](examples/benchmark-v2/edge_closure_detour.json) or `benchmarks_v2.zip`, select a case and press **Apply changes**.

![Three shared benchmark cases ready to open](docs/images/benchmark-menu.png)

Imported benchmark values are fixed so the case stays comparable. Choose a preset to return to an editable city scenario. You can import the full ZIP and choose any of its 1,000 cases, including the 52-station hard cases.

![Shared v2 case after the scheduled closure and completed deliveries](docs/images/benchmark-v2-demo.png)

![Choosing a shared v2 case from the ZIP](docs/images/benchmark-v2-setup.png)

## Try a custom city scenario

1. Open **Scenario setup**. Select **Standard**, **Morning**, **3 vans**, **180 scooters** and **Normal** traffic. Press **Apply changes**.
2. Open **Operations**. The map and routes appear automatically.
3. Click a van to see its stops: where to pick up scooters, where to drop them off and how many to carry.
4. Press **Start simulation**. Keep the speed at **60×** while trying the road controls. The vans move and the zone stocks change.
5. While the vans are moving, select an open road and press **Close road**. The simulation pauses while new routes are calculated. Press **Start simulation** again to continue.
6. Press **Reopen all roads**, then **Start simulation** again. Choose **600×** to finish quickly. The run is complete when **Zones balanced** reaches **12/12**.

You can also select a road directly on the map using **Choose on map**. Selecting a road only highlights it; the **Close road** or **Reopen road** button applies the change.

## App screenshots

### Operations

View the plan, start the simulation and manage road closures.

![Full Operations page with summary, city map, vans and road controls](docs/images/operations-page.png)

### Scenario setup

Choose the settings and edit the number of scooters in each zone.

![Scenario setup with time, traffic, vans and zone stocks](docs/images/scenario-setup-full.png)

### Van route

See each stop, the action, the arrival time and the load after the stop.

![A van route with pickup and delivery stops](docs/images/van-route-detail.png)

## Map points: n0 to n29

The built-in city has point IDs from `n0` to `n29`. Imported benchmark maps can have other IDs and sizes. Each ID is a point's name. It is not the number of scooters.

- **Green points** are the 12 scooter zones. Vans pick up or drop off scooters there.
- **White points** are road junctions. Vans can travel through them.
- **Lines** are roads between the points. This picture shows all roads open.

For example, `n0` is **North homes**, and `n13` is a road junction. Vans can start at either type of point. These IDs also appear in route exports and the van starting-position list.

![Riverton map with all 30 node IDs, 12 scooter zones and 46 roads](docs/images/node-reference.png)

## What the numbers mean

| Label                             | Meaning                                                                |
| --------------------------------- | ---------------------------------------------------------------------- |
| Current stock                     | Scooters currently in a zone.                                          |
| Target stock                      | Scooters that the zone needs.                                          |
| Surplus / Shortage                | How many scooters should leave or arrive.                              |
| Total scooters                    | All scooters in the scenario, including those that do not need moving. |
| Scooters to move                  | Scooters still needed by zones with a shortage.                        |
| Elapsed time / Distance travelled | Time and distance used so far. Both start at zero.                     |
| Est. finish / Planned distance    | Time and distance expected for the current plan.                       |
| Zones balanced                    | Zones whose current stock equals their target.                         |

**Reset simulation** restores the starting stock and clears progress. In a custom city it keeps the road closures. In a shared v2 case it also restarts the scheduled events. Roads already closed by a benchmark event cannot be reopened; **Reopen manual closures** only removes extra manual closures.

**Export plan** downloads all van routes. The CSV button inside a van's route window downloads that van's route only. Scenario import and export are in **Scenario setup**.

## Benchmarks

A benchmark is a set of test tasks. The shared v2 set and our built-in city tests are separate. Results from the older v1 ZIP are kept below as history.

### 1. Our city tests

These tests use the same city graph as the app: 12 zones and 46 roads. They check van capacity, scooter counts, travel time, traffic and road closures.

There are six cases. We run each case three times, with random seeds 14, 41 and 73. A seed makes the random search repeatable. **All 18 runs follow the rules and finish on time.**

The table shows the average of three runs. The **simple plan** is the first greedy plan, before the search tries to improve it. Lower distance is better. Finish time shows when the last van finishes. Times are simulation minutes.

| Case         | Simple plan (km) | Relay plan (km) | Finish time (min) |
| ------------ | ---------------: | --------------: | ----------------: |
| Easy         |            22.41 |           14.43 |             31.74 |
| Morning      |            66.04 |           53.16 |             80.45 |
| Closed roads |            75.52 |           55.98 |             64.28 |
| Daytime      |            66.08 |           52.29 |             84.58 |
| Night        |            33.46 |           19.27 |             31.42 |
| Live closure |            81.15 |           68.97 |            107.07 |

![Average distance of the simple plan and the Relay plan in six city tests](docs/images/city-benchmarks.png)

Run the city tests:

```sh
npm run benchmark
```

New results go to `reports/benchmarks/`. [Saved city results (CSV)](docs/benchmarks/city-results.csv) are also included here.

### 2. Shared benchmarks v2

This set has **1,000 weekday graph cases**. It uses directed roads, period travel times and closures at stated times. Loading is instant, each van starts empty and carries at most 10 scooters. There are 150–200 scooters and 2–5 vans. A return to a depot is not required.

Relay runs the same planner and simulation in the app and in the batch tool. It receives each closure when simulation time reaches that event. Future closures are not blocked in advance.

| Group         | Cases | Complete, valid and on time |
| ------------- | ----: | --------------------------: |
| Easy          |   331 |                         331 |
| Medium        |   330 |                         330 |
| Hard          |   330 |                         330 |
| Control cases |     9 |                           9 |
| Total         | 1,000 |                       1,000 |

All 1,000 solutions were replayed by the supplied v2 evaluator. Every stop contains explicit `edge_ids`, including an empty list for a stop at the current node. The check also compares the app's distance and finish-time values with the evaluator. These results do not prove a global minimum.

Put the shared ZIP in the project folder and run:

```sh
npm run benchmark:v2 -- benchmarks_v2.zip
npm run benchmark:v2:evaluate -- reports/benchmark-v2
```

The first command saves each input, solution and result in `reports/benchmark-v2/`. The second independently checks all exported paths. It uses a reviewed copy of the supplied evaluator, not code loaded from the ZIP.

For an optional comparison with the supplied greedy baseline:

```sh
npm run benchmark:v2:evaluate -- reports/benchmark-v2 --baseline-archive benchmarks_v2.zip
```

The baseline's own paths are saved and checked in the same explicit mode. They are never used as Relay solutions. Greedy is a baseline, not a proven optimum.

| Average over 1,000 cases   | Relay | Supplied greedy |
| -------------------------- | ----: | --------------: |
| Total distance (km)        | 31.62 |          101.24 |
| Last van finish time (min) | 33.05 |           65.71 |

Relay uses 68.77% less distance on average. Its distance is lower in 991 cases, equal in 8 and higher in 1. Its finish time is lower in 973, equal in 8 and higher in 19. Both methods complete all cases on time. [The case comparison (CSV)](docs/benchmarks/v2-comparison.csv) shows these differences.

[Saved v2 results (CSV)](docs/benchmarks/v2-results.csv) and [summary (JSON)](docs/benchmarks/v2-summary.json) are included. The static replay checks route legality. The live app demo separately shows when Relay receives a closure and calculates a new plan.

### 3. Older v1 ZIP results

The old `benchmarks.zip` uses straight-line distances, different van limits and battery collection rules. It is not the current graph v2 test. Its saved result was **1,000 valid routes, 386 complete and 614 partial**. A partial result is not a full pass.

```sh
npm run benchmark:zip -- benchmarks.zip
```

[Historical v1 results (CSV)](docs/benchmarks/external-results.csv) remain available. Do not report these numbers as v2 results or compare their distances directly with graph tests.

### Other checks

| Command                      | What it checks                                                          |
| ---------------------------- | ----------------------------------------------------------------------- |
| `npm run test:browser:v2`    | Shared case import, scheduled closures, reset and benchmark export.     |
| `npm test`                   | Planning, simulation, data checks and imports.                          |
| `npm run audit:requirements` | All 864 built-in settings combinations, road events and shortest paths. |

The 864-case check is wider than the six city benchmarks above. All 864 cases finish with the right scooter counts, but **12 finish late**. The app shows a warning. The search does not guarantee the best possible plan.

The saved results were checked on **3 December 2026**. See [verification notes](docs/verification.md) for browser tests and other limits. [Summary data](docs/benchmarks/summary.json) is included with the charts.

## Code

| Folder            | Contents                                    |
| ----------------- | ------------------------------------------- |
| `src/components/` | App screens, map and controls.              |
| `src/engine/`     | Route planning, simulation and data checks. |
| `tests/`          | Automated tests.                            |
| `scripts/`        | Benchmark and browser test commands.        |

The app uses React and Vite. A* finds paths through the road graph. Simulated annealing tries changes to improve the van plans. [Algorithm notes](docs/algorithms.md) explain the steps in more detail.
