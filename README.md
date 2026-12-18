# Waypoint

[Open the map](https://map-pathfinding-visualizer.vercel.app/) · [Explore the benchmark](https://map-pathfinding-visualizer.vercel.app/#benchmarks) · [Run locally](#run-locally)

How much of New York do you need to search to find a route across the East River? Waypoint lets you run eight algorithms on the same streets and see which intersections and bends each one explores.

[![Waypoint showing a 3.03 km route from City Hall to Brooklyn Heights over the Brooklyn Bridge](public/waypoint.webp)](https://map-pathfinding-visualizer.vercel.app/)

## Close the Brooklyn Bridge

1. Open the map and select **Close Brooklyn Bridge**. The shortest route in this example grows from **3.03 km to 4.50 km**.
2. Watch A\* start over from City Hall while D\* Lite updates its previous search from the destination. Both find a detour across the Manhattan Bridge.
3. Pause and move the slider. Each step represents one node expansion. Open **Details** for elapsed search time, peak frontier size and the share of the network explored.

<details>
<summary>Watch the two searches side by side</summary>

![A replay of A* and D* Lite finding a new route after the Brooklyn Bridge closes](docs/closure.gif)

</details>

Drag either marker, tap twice to pick a new route, or search for a street. **Compare** runs up to four algorithms together. The six included maps cover parts of New York, London, Paris, Tokyo, San Francisco and Tunis. Their street networks and backgrounds load directly from the app. For places outside the six maps, the [optional lookup service](api/map.js) uses [Photon](https://photon.komoot.io/) and [Overpass](https://overpass.private.coffee/). If the road query fails, Waypoint can infer an **approximate** graph from OpenFreeMap tiles. Shared tile coordinates can miss junctions or connect unrelated roads. These approximations never enter the benchmark.

## When is it worth keeping a previous search?

I sampled **1,000 routes** on six street graphs containing 142,788 vertices and 157,769 edges. I ran all eight algorithms on each route and checked the results against [independent distance and hop-count calculations](scripts/benchmark-reference.mjs).

- **A\*** expanded fewer nodes than Dijkstra on all 1,000 routes, with a median reduction of **81.1%**. Both matched the shortest distance every time.
- **Breadth-first search** minimized the number of edges on every route. Only 40 of those routes also minimized distance.
- **D\* Lite** updated a route faster than a fresh A\* search in **173 of 250** single-edge closure trials. Including the initial plan, it won **124 of 250**. For one disruption, the extra setup often canceled out the savings.

The bridge demo closes every segment labeled Brooklyn Bridge. Each benchmark trial closes one randomly chosen segment on the original path. Both planners correctly identified the three cases where the closure cut off the destination.

[See all eight algorithms, timings and limitations](benchmarks/README.md) · [Raw results](benchmarks/runs.json.gz) · [Summary](public/benchmark.json)

## How it works

- A [web worker](src/search.worker.js) runs the [search engine](src/engine/index.js). Weighted searches use an indexed minimum heap and great-circle distances in meters. [D\* Lite](src/engine/dstar.js) retains a reverse search tree between road edits.
- React controls the map and timeline. [Canvas layers](src/cartography.js) separate the street map from the search trace. Playback uses the recorded expansion order. Changing playback speed leaves the measurements unchanged.
- The browser reports local search time including trace capture. The benchmark runs under Node.js with tracing off. Neither timing includes animation.

The graphs treat roads as two-way connections. They omit one-way rules, turn restrictions, traffic and roads outside the study area. These are simulations and should never be used for navigation.

## Run locally

Use Node.js 24. The included maps need no API key or database.

```sh
npm ci
npm run dev
```

For the checks, run these commands from the repository root.

```sh
npm run lint
npm test
npm run verify
npm run build
npx playwright install chromium --only-shell
npm run smoke
```

`npm run verify` replays the archived cases without replacing timings. `npm run benchmark` measures a fresh run and replaces the local result files.

## Credits

This project began as an extension of [Jan Pánek’s Pathfinding](https://github.com/honzaap/Pathfinding). I rebuilt the routing engine, 2D map, comparison interface and benchmark for Waypoint. The [earlier version](https://github.com/Yassinekraiem08/Map-pathfinding-visualizer/tree/d10a51c29c95bed46142daf1fc54beef5b8468e9) includes the satellite view and 3D globe.

[MIT code license](LICENSE) · [Street graph sources](docs/data.md) · [Basemap sources](docs/maps.md)

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Basemaps use [OpenFreeMap](https://openfreemap.org/) and © [OpenMapTiles](https://openmaptiles.org/).
