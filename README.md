# Map Pathfinding Visualizer

[**Open the live map**](https://map-pathfinding-visualizer.vercel.app/) · [Try a comparison](#try-a-comparison) · [Run locally](#run-locally)

Pick two points on a city map and watch a search unfold, street by street. The green lines show where the algorithm looked. The red line traces the route it found.

![A search from Manhattan to Brooklyn. Green streets fan out across Manhattan, while the red route crosses the East River.](public/metaimg.png)

*New York City · Map tiles by [CARTO](https://carto.com/attributions), data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).*

## Try a comparison

A river makes a useful test. The destination may be close in a straight line, but only a few streets lead to a bridge.

1. Open **Settings → Locations → New York** and stay in **2D Map** mode.
2. Left-click a street in Lower Manhattan. Wait for the road network to load, then right-click a street in Brooklyn inside the circle.
3. Press **Space** to run A\*. When it finishes, drag the playback slider to see which streets the search explored first.
4. Keep both endpoints, switch **Settings → Algorithm** to **Greedy**, and run again. Watch how long each search follows the waterfront before turning toward a crossing.

To see the same search against aerial imagery, choose **Map Style → Satellite**. Switch **View Mode → 3D Globe** to inspect the route as arcs. You can also change the search radius from 2 to 20 km, adjust the animation speed, or customize the colors.

## What changes between searches?

| Mode | How it picks the next street |
| --- | --- |
| [A\*](src/models/algorithms/AStar.js) | Combines distance traveled with estimated distance to the destination. |
| [Greedy](src/models/algorithms/Greedy.js) | Favors the point closest to the destination, regardless of distance already traveled. |
| [Bidirectional](src/models/algorithms/BidirectionalSearch.js) | Expands from both endpoints and looks for a meeting point. |
| [Dijkstra](src/models/algorithms/Dijkstra.js) | The current implementation takes nodes in queue order. It illustrates an expanding search but does not guarantee a minimum-distance route on weighted roads. |

## How it works

- **Road data.** The [map service](src/services/MapService.js) snaps clicks to nearby road nodes and requests OpenStreetMap ways from the [Overpass API](src/api.js). It connects consecutive nodes into an undirected graph in the browser.
- **Search and playback.** Each [search step](src/models/PathfindingState.js) returns updated nodes. The [map component](src/components/Map.jsx) turns them into timestamped segments so you can replay the search without downloading the roads again.
- **Rendering.** MapLibre and deck.gl draw the 2D map and animated paths. The [globe view](src/components/Globe.jsx) uses react-globe.gl to draw those same segments in 3D.

The graph uses coordinate distances and treats roads as two-way connections. It omits traffic, turn restrictions and travel times. The visualizer is designed for studying search behavior.

## Run locally

Install Node.js and npm, then start the Vite development server.

```bash
git clone https://github.com/Yassinekraiem08/Map-pathfinding-visualizer.git
cd Map-pathfinding-visualizer
npm ci
npm run dev
```

Open the local URL printed by Vite. The map needs an internet connection for tiles and road data. If a dense area loads slowly, reduce the radius and try again.

Run `npm run build` to create the production bundle and `npm run preview` to serve it locally.

## Credits

I extended [Jan Pánek’s Pathfinding](https://github.com/honzaap/Pathfinding) with a [satellite basemap](public/satellite_style.json) and an interactive [3D globe](src/components/Globe.jsx). The graph search implementations come from the original project.

[MIT license](LICENSE) · Satellite imagery from [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) and its contributors.
