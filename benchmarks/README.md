# How much work does a better guess save?

A* and Dijkstra both returned the shortest distance on all 1,000 routes. A* expanded fewer nodes on every route. The median reduction was **81.1%**, computed separately for each pair before taking the median.

[Summary and graph hashes](../public/benchmark.json) · [Raw runs](runs.json.gz) · [Runner](../scripts/benchmark.mjs) · [Independent oracle](../scripts/benchmark-reference.mjs)

## Eight searches on the same routes

Each row summarizes 1,000 fresh searches. The shortest column counts matches to the reference distance. Stretch is the route length divided by that distance, calculated for each pair. Time and expansion counts are medians unless marked p95.

| Algorithm | Shortest | Median stretch | Expansions | Time (ms) | p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| A* | 1,000 | 1.000× | 1,939.5 | 1.037 | 4.760 |
| Dijkstra | 1,000 | 1.000× | 12,217 | 4.297 | 12.364 |
| Bidirectional Dijkstra | 1,000 | 1.000× | 7,719 | 3.141 | 8.718 |
| D* Lite, first plan | 1,000 | 1.000× | 2,004.5 | 1.404 | 6.604 |
| Weighted A* (1.5) | 141 | 1.028× | 302.5 | 0.238 | 1.841 |
| Greedy best-first | 38 | 1.128× | 216.5 | 0.213 | 1.196 |
| Breadth-first | 40 | 1.114× | 12,059.5 | 1.466 | 5.748 |
| Depth-first | 1 | 19.439× | 11,861 | 1.567 | 4.199 |

Breadth-first search used the fewest edges on all 1,000 routes. Only 40 also minimized distance. An edge can be a short bend in a street or a long stretch of road. Counting both as one step explains the difference.

## What happens when a road closes?

For 250 routes, the runner removed one randomly chosen edge from the first D* Lite path, in both directions. It kept the endpoints fixed and compared updating the existing D* Lite plan with running A* again. Both found the shortest detour in 247 cases and correctly reported the other three as disconnected.

| Measurement across all 250 cases | D* Lite | A* |
| --- | ---: | ---: |
| Median expansions after the closure | 877 | 2,269 |
| Median time after the closure | 0.778 ms | 1.361 ms |
| p95 time after the closure | 5.524 ms | 8.318 ms |
| Median total time for the original route and one update | 2.895 ms | 2.723 ms |

D* Lite expanded fewer nodes in 206 cases and finished the update faster in 173. Including the first plan, it took less time in **124 of 250** cases. This experiment measures one disruption on the chosen path. Repeated closures, off-route edits and moving vehicles could give different results.

## Reproduce the comparison

From the repository root with Node.js 24, run the following commands. They use bundled snapshots and built-in Node modules.

```sh
node --test tests/benchmark.test.js
node scripts/benchmark.mjs --check
```

The check reruns every search and verifies the inputs, route metrics, closure decisions and summary. It uses archived timings when rebuilding the summary, since elapsed time changes with machine load. Run `node scripts/benchmark.mjs` without the flag to replace the archive and summary with a new measurement.

To inspect one record, run `gzip -dc benchmarks/runs.json.gz | jq '.rows[0]'`. Vertex IDs index the corresponding [city graph](../public/data). Each row stores the endpoints, reference costs, search metrics and any closed edge. Disconnected distances are null.

## Protocol and limits

- **Sampling.** The [sampler](../scripts/benchmark-stats.mjs) draws distinct ordered pairs of different vertices from each graph’s largest connected component. The xorshift32 seed is 20261218 plus the zero-based city index. New York, London, Paris and Tokyo each contribute 167 pairs and 42 closures. San Francisco and Tunis each contribute 166 pairs and 41 closures. Closures use the first pairs per city and a separate stream seeded 100 higher.
- **Correctness.** The reference builds its own adjacency lists from the snapshots. It computes great-circle lengths from three-dimensional chord distances, then runs queue-based Bellman–Ford and a separate hop-count BFS. Routes must follow existing open edges, have the right endpoints and contain no loops. Costs must agree with the measured path within 0.00001 m. The four exact weighted searches must also match the reference within that tolerance. Weighted A* must stay within 1.5× the optimum.
- **Measurement.** Node.js 24.24.0 on Linux x64, Intel Xeon Platinum 8573C. Three untimed pairs per city warm up the code. Search order rotates by pair and the order of the two closure queries alternates. One timed call per algorithm and pair includes initialization, search and path reconstruction. For D* Lite repairs the call reuses existing state. Timing excludes graph loading, the reference, validation, trace capture and rendering. The p95 uses nearest rank. Expansions count processed nodes, including revisits and work in both directions.
- **Scope.** The 142,788 nodes and 157,769 undirected edges span six bounded street extracts. Sampling vertices favors places where roads have many geometry points. These tests measure distance on those graphs. They omit travel time, direction restrictions and real trip frequencies. Treat timings as observations from one run.
