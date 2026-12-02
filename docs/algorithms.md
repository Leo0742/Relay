# How the planner works

## Maps and demand

The built-in city has 30 points, 46 roads and 12 scooter zones. Its roads can be used in both directions. Morning, daytime, evening and night have different targets and traffic factors.

Shared benchmark v2 inputs keep their own directed roads, road IDs, period travel times, stations, empty vans and deadlines. The app supports up to 100 nodes and zones, including the 52-station hard cases. Coordinates only place points on the screen; road lengths come from the input.

## A* paths

`graph.js` finds paths through open roads. Each directed road can only be used in its stated direction. A path can be chosen by distance, time or a mix of both.

The heuristic uses a lower bound on road cost. It does not overestimate the remaining cost. A* finds the best path for that cost. This does not prove that the full fleet plan is globally optimal.

## Pickup and delivery plans

`planner.js` starts with a greedy plan. It reserves stock and gives each van legal pickups and deliveries. Loads stay between zero and ten.

Simulated annealing changes zone priorities, van preferences and path costs. Early in the search it may accept a worse candidate. Later, this happens less often. The best plan is kept separately.

The app uses three searches of 650 iterations with seed 14. It first resolves demand, then reduces lateness, then distance, then finish time. One search combines small pickups when there is spare capacity.

If a built-in city plan is still late, one extra search tries filling a van before deliveries and compares stops by travel time. The old plan is kept unless the new one is better. Shared v2 cases use the original three searches.

## Simulation and road closures

The built-in city uses 0.25 minutes per stop plus 0.12 minutes per scooter. Shared v2 inputs use instant loading and unloading, as required by their rules.

For v2, playback stops exactly at the next scheduled closure. The closed road IDs are applied before any new entry at that time. The planner receives the actual stock, loads, positions and time left. The browser uses its worker to calculate a new plan, then resumes. Future closures are not blocked in advance.

A van already on a road finishes that road before changing direction. Completed work and distance are kept. If a van has no more deliveries after reassignment, it finishes at a parking zone without moving extra scooters.

In shared v2 cases, a van that has finished stays parked. The shared solution format has no waiting action, so a finished van is not started again later. This keeps the live run and the exported route times consistent.

Manual road changes also use the actual state. A road closed by the benchmark cannot be reopened during that benchmark run. Reset starts the shared case and its events again.

## Results and checks

Finish time is the latest van finish time. Total distance is the sum for all vans. Shared solution exports record the actual roads and stops across all replans, with `edge_ids` on every leg. A stop at the same node has an empty list.

The batch runner calls the same engine as the app. A separate copy of the supplied v2 evaluator replays all exported paths and checks stock, capacity, road directions, closure entry times, completeness and deadlines. Its source checksum is recorded by the check script. It does not repair our submitted paths.

The supplied greedy baseline is a separate method. Its own routes can be replayed, given explicit road lists and checked again for a fair comparison. Baseline routes are never used as Relay solutions.
