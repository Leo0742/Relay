# How the planner works

## City and demand

The city is an undirected graph with 30 points and 46 roads. Twelve points are scooter zones; the other points are junctions. Each road has a length and a travel time.

Morning, daytime, evening and night have different target stocks and traffic multipliers. Traffic stays fixed during one run. Customer trips and charging are not simulated.

## A* paths

`graph.js` finds a path between two points. Closed roads are skipped. A path can be chosen by distance, time or a weighted combination of both.

The heuristic uses straight-line distance multiplied by a lower bound on edge cost. It never overestimates the remaining cost. A* is exact for the selected edge cost, which does not mean the whole fleet plan is globally optimal.

## Pickup and delivery plans

`planner.js` starts with a greedy plan. It chooses a legal pickup or delivery, records the path and updates the reserved inventory and van load. Each van carries at most ten scooters. Deliveries go only to zones with a shortage.

Simulated annealing changes zone priorities, van preferences and path costs. Early in the search it can accept a worse candidate; this becomes less likely as the temperature falls. The best candidate is kept separately.

The app runs three searches of 650 iterations: mixed distance/time paths, fastest paths, and fastest paths with small pickups combined when capacity remains. Plans are compared by unresolved inventory, lateness, distance and finally completion time. A fixed random seed makes runs repeatable.

## Simulation and closures

`simulation.js` moves vans along their planned edges and applies each pickup or delivery. Handling takes 0.25 minutes plus 0.12 minutes per scooter.

When a road closes, the planner takes a snapshot of the current stock, loads and positions. A van already on an edge finishes that edge before following the new route. Completed work, elapsed time and travelled distance are kept.

Makespan is the latest van finish time. Total distance is the sum of the distances travelled by all vans.

## Validation

`validatePlan` replays the plan independently. It checks roads, travel times, quantities, capacity, inventory and totals. Tests also compare A* against Floyd–Warshall and replay the simulation after road events.
