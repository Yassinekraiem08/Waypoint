# Waypoint street graphs

[Six compressed graphs](../public/data) contain 142,788 vertices and 157,769 undirected edges. These snapshots cover city centers. A route must stay inside its window, even if a shorter path crosses the boundary.

| Area | Source PBF | Vertices | Edges | Gzip bytes |
| --- | --- | ---: | ---: | ---: |
| New York | [BBBike](https://download.bbbike.org/osm/bbbike/NewYork/NewYork.osm.pbf) | 23,238 | 25,416 | 260,412 |
| London | [BBBike](https://download.bbbike.org/osm/bbbike/London/London.osm.pbf) | 22,363 | 23,602 | 251,660 |
| Paris | [BBBike](https://download.bbbike.org/osm/bbbike/Paris/Paris.osm.pbf) | 25,398 | 27,818 | 291,244 |
| Tokyo | [BBBike](https://download.bbbike.org/osm/bbbike/Tokyo/Tokyo.osm.pbf) | 21,418 | 24,977 | 231,842 |
| San Francisco | [BBBike](https://download.bbbike.org/osm/bbbike/SanFrancisco/SanFrancisco.osm.pbf) | 22,127 | 24,174 | 242,937 |
| Tunis | [Geofabrik](https://download.geofabrik.de/africa/tunisia-latest.osm.pbf) | 28,244 | 31,782 | 308,751 |

The BBBike inputs carry a replication timestamp of 2026-12-12 00:00 UTC. Geofabrik’s Tunisia extract carries 2026-12-17 21:20:51 UTC.

## What the graph represents

The [extractor](../scripts/extract_graphs.py) reads selected OpenStreetMap road classes, from motorway to living street, skipping areas and ways marked `access=no` or `access=private`. It joins consecutive nodes of a way by their OSM IDs, so streets that cross at different elevations stay separate. It retains points along bends as well as intersections. A count of visited vertices therefore includes road geometry.

The extractor clips each way to its source window, rounds coordinates, then applies the final study window. A gap at a crop boundary breaks the way. Within each window, the extractor deduplicates unordered edge pairs and keeps the largest connected component. Each edge works in both directions. Results ignore one-way rules, turn restrictions, traffic and speed limits. These simulations are unsuitable for turn-by-turn navigation.

After decompression, each JSON file stores a `bbox` in west, south, east, north order, a `nodes` array of longitude and latitude pairs rounded to six decimals, and `edges` with pairs of zero-based vertex indices. For edge `i`, the label is `names[labels[i]]` when `labels[i]` is nonnegative. A value of −1 means the name was missing. The extractor prefers `name:en` and falls back to `name`. Two different vertices can share rounded coordinates.

## Refresh the snapshots

Use the checked-in graph files to reproduce a benchmark. The source links above track newer data, so refreshing may change graph sizes, vertex indices and routes. For a refresh, place the five BBBike files in the same directory and save the Geofabrik file there as `tunisia.osm.pbf`. From the repository root, use Python 3.12 or later.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install osmium==4.4.0
python scripts/extract_graphs.py /path/to/pbf-files --out /tmp/waypoint-graphs
```

Use `--cities nyc london` for a subset. Compare the outputs, check the example endpoints and rerun the benchmark whenever you replace a graph. The extractor prints each input’s SHA-256 checksum. These are the original inputs.

```text
d128278787dc1de8f9abfad52d2768b3051c610d1239236b9059a5c18e7ae7f1  NewYork.osm.pbf
7f80decd80d5455c18c536ced8d4e0facbb12c71f54f3a2a262a803649c72475  London.osm.pbf
92141b9760933e5ee0008a7f0bdc1a8efc9cb061b07512cee9791393e245b7da  Paris.osm.pbf
d42d5bfd2bd957789ed8aee883842f8b8078ec368e302e157c8a8df78c390044  Tokyo.osm.pbf
1f8bceb78b5d9c0ef7c1ce9053f0b87a886675cd47041b2a83cb22974e3aedfd  SanFrancisco.osm.pbf
f766edbb468f21f620c753c84fa714d8d0c6ec81abd88ea996f6c26e55c56c8d  tunisia.osm.pbf
```

## Data license

Street data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived graph databases in [public/data](../public/data) are distributed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The repository’s MIT license covers code.
