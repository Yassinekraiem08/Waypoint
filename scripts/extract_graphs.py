"""Extract Waypoint's six small, undirected street graphs from local OSM PBFs."""

import argparse
import gzip
import hashlib
import json
from collections import defaultdict
from pathlib import Path

import osmium

# Each city has a source window and a tighter study window selected for size.
# Source clipping uses raw OSM coordinates. Study windows use the stored six
# decimal places. Each window is west, south, east and north in WGS84.
CITIES = {
    "nyc": ("NewYork", [-74.023, 40.681, -73.963, 40.765], [-74.023, 40.681, -73.963, 40.765]),
    "london": ("London", [-0.175, 51.470, -0.045, 51.541], [-0.147, 51.489, -0.077, 51.523]),
    "paris": ("Paris", [2.276, 48.829, 2.404, 48.897], [2.289, 48.833, 2.382, 48.883]),
    "tokyo": ("Tokyo", [139.710, 35.648, 139.830, 35.734], [139.746, 35.664, 139.804, 35.703]),
    "sf": ("SanFrancisco", [-122.492, 37.722, -122.375, 37.810], [-122.448, 37.75, -122.392, 37.802]),
    "tunis": ("tunisia", [10.105, 36.750, 10.238, 36.879], [10.133, 36.772, 10.215, 36.84]),
}
ROADS = {
    "motorway", "trunk", "primary", "secondary", "tertiary",
    "motorway_link", "trunk_link", "primary_link", "secondary_link",
    "tertiary_link", "unclassified", "residential", "living_street", "road",
}


def read_streets(source, bounds):
    """Keep consecutive OSM nodes inside the box. A clipped gap breaks a way."""
    west, south, east, north = bounds
    ways = (osmium.FileProcessor(source).with_locations("flex_mem")
            .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
            .with_filter(osmium.filter.KeyFilter("highway")))
    nodes, edges = {}, {}
    for way in ways:
        if way.tags.get("highway") not in ROADS or way.tags.get("area") == "yes":
            continue
        if way.tags.get("access") in ("no", "private"):
            continue
        prev = None
        name = way.tags.get("name:en") or way.tags.get("name")
        for node in way.nodes:
            loc = node.location
            if not loc.valid() or not (west <= loc.lon <= east and south <= loc.lat <= north):
                prev = None
                continue
            lon, lat = round(loc.lon, 6), round(loc.lat, 6)
            ref = node.ref
            nodes[ref] = (lon, lat)
            if prev is not None and prev != ref:
                edge = (prev, ref) if prev < ref else (ref, prev)
                edges[edge] = name or edges.get(edge)
            prev = ref
    return nodes, edges


def largest_component(edges):
    adjacent = defaultdict(set)
    for a, b in edges:
        adjacent[a].add(b)
        adjacent[b].add(a)
    unseen = set(adjacent)
    largest = set()
    while unseen:
        seed = unseen.pop()
        component = {seed}
        stack = [seed]
        while stack:
            more = adjacent[stack.pop()] & unseen
            unseen.difference_update(more)
            component.update(more)
            stack.extend(more)
        if len(component) > len(largest):
            largest = component
    return largest


def pack(nodes, edges, bounds):
    """Assign dense IDs in input order and store street names only once."""
    west, south, east, north = bounds
    inside = {node for node, (lon, lat) in nodes.items()
              if west <= lon <= east and south <= lat <= north}
    edges = {(a, b): name for (a, b), name in edges.items() if a in inside and b in inside}
    keep = largest_component(edges)
    if not keep:
        raise ValueError(f"No usable roads in {bounds}. Check the input extract.")
    index, names = {}, {}
    links, labels = [], []
    for (a, b), name in edges.items():
        if a in keep and b in keep:
            links.append([index.setdefault(a, len(index)), index.setdefault(b, len(index))])
            labels.append(names.setdefault(name, len(names)) if name else -1)
    return dict(bbox=bounds, nodes=[nodes[ref] for ref in index],
                edges=links, names=list(names), labels=labels)


def extract(source, window, bounds, destination):
    with source.open("rb") as stream:
        print(source.name, hashlib.file_digest(stream, "sha256").hexdigest(), flush=True)
    streets = read_streets(source, window)
    graph = pack(*streets, bounds)
    encoded = json.dumps(graph, separators=(",", ":"), ensure_ascii=False).encode()
    data = gzip.compress(encoded, compresslevel=9, mtime=0)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(data)
    print(f"{destination.name}: {len(graph['nodes']):,} vertices, "
          f"{len(graph['edges']):,} edges, {len(data):,} bytes", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path, help="Directory with .osm.pbf files")
    parser.add_argument("--out", type=Path, default=Path("public/data"))
    parser.add_argument("--cities", nargs="+", choices=list(CITIES), default=list(CITIES))
    args = parser.parse_args()
    for city in args.cities:
        stem, window, bounds = CITIES[city]
        extract(args.sources / f"{stem}.osm.pbf", window, bounds, args.out / f"{city}.json.gz")


if __name__ == "__main__":
    main()
