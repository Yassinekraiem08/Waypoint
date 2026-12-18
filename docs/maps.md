# Basemap snapshots

Each of the [six maps](../public/maps) covers roughly 24 × 20 km around a city center. The [routing graph](data.md) occupies a smaller window inside it. The extra area gives the map context when you pan or zoom out. The browser can draw each snapshot from one file without a tile server.

## How the layers fit together

[The generator](../scripts/basemap.py) clips vector tiles at their boundaries, converts local tile coordinates to longitude and latitude, joins adjacent linework and merges polygons. It adds local place names and smaller green spaces from the same OpenStreetMap extracts as the routing graphs. Away from the center, the generator simplifies outlines and drops short street segments to limit the download size. Different source dates, road filters and simplification can cause small differences between a drawn road and the route over it.

After gzip decompression each file contains JSON. Coordinates use longitude first, latitude second.

| Field | Geometry |
| --- | --- |
| `bbox` | West, south, east and north in degrees |
| `water`, `parks`, `blocks` | Polygons with an exterior ring followed by zero or more holes. Blocks include campuses, commercial sites and industrial land. |
| `rail`, `streets`, `roads`, `highways`, `tunnels` | Lines of coordinate pairs, separated by transport class |
| `labels` | Longitude, latitude, local name and place type |

## Build a fresh snapshot

Use Python 3.12 and the [PBF inputs](data.md#refresh-the-snapshots). Run these commands from the repository root. The example builds only New York in a temporary directory. Omit `--cities nyc` for all six. The cache keeps source tiles separate by release.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install osmium==4.4.0 shapely==2.2.0 numpy==2.3.5 mercantile==1.2.1 mapbox-vector-tile==2.3.0
python scripts/basemap.py /path/to/pbf-files --cache /tmp/waypoint-tiles --out /tmp/waypoint-maps --cities nyc
```

The committed backgrounds use 104 zoom-12 tiles from OpenFreeMap release `20261214_190122_pt`. Pass `--release 20261214_190122_pt` to select that release if the tiles are still available or cached. By default, the script uses the [current release](https://tiles.openfreemap.org/planet). Source updates can change the map.

## Attribution

[OpenFreeMap](https://openfreemap.org/) · © [OpenMapTiles](https://www.openmaptiles.org/) · Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

The derived map data in `public/maps` is distributed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [street graph sources](data.md) for the original city extracts from BBBike and Geofabrik.
