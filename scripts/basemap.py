"""Build compact, offline background maps from OSM extracts and OpenFreeMap tiles."""

import argparse
import gzip
import json
import math
import time
import urllib.request
from collections import defaultdict
from pathlib import Path

import mapbox_vector_tile
import mercantile
import numpy as np
import osmium
import shapely as sh
from extract_graphs import CITIES
from shapely.geometry import shape

ROOT = "https://tiles.openfreemap.org/planet"
ZOOM = 12
CENTERS = {
    "nyc": (-73.995, 40.708),
    "london": (-0.113, 51.5),
    "paris": (2.345, 48.86),
    "tokyo": (139.773, 35.684),
    "sf": (-122.426, 37.775),
    "tunis": (10.17, 36.8),
}
PLACES = {
    "city",
    "town",
    "village",
    "suburb",
    "borough",
    "quarter",
    "neighbourhood",
    "island",
    "district",
}
PARKS = {
    "park",
    "garden",
    "playground",
    "golf_course",
    "recreation_ground",
    "nature_reserve",
    "pitch",
}


def bounds_for(city):
    """The basemap extends beyond the smaller routing graph."""
    x, y = CENTERS[city]
    dx = 12 / 111.32 / math.cos(math.radians(y))
    dy = 10 / 111.32
    return [x - dx, y - dy, x + dx, y + dy]


def read_osm(source, bounds):
    """Restore small parks and local names absent at tile zoom 12."""
    w, s, e, n = bounds
    boundary = sh.box(*bounds)
    min_area = 900 / (111320**2 * math.cos(math.radians((n + s) * 0.5)))
    parks, labels = [], []
    features = (
        osmium.FileProcessor(source)
        .with_locations("flex_mem")
        .with_areas()
        .with_filter(osmium.filter.EntityFilter(osmium.osm.AREA | osmium.osm.NODE))
        .with_filter(osmium.filter.KeyFilter("place", "leisure", "landuse", "natural"))
    )
    factory = osmium.geom.WKBFactory()
    for obj in features:
        if obj.is_node():
            kind = obj.tags.get("place")
            if kind not in PLACES or not obj.location.valid():
                continue
            name = obj.tags.get("name") or obj.tags.get("name:en")
            if name and w < obj.location.lon < e and s < obj.location.lat < n:
                labels.append([obj.location.lon, obj.location.lat, name, kind])
            continue
        if not (
            obj.tags.get("leisure") in PARKS
            or obj.tags.get("landuse")
            in (
                "forest",
                "village_green",
                "cemetery",
                "recreation_ground",
                "grass",
                "meadow",
            )
            or obj.tags.get("natural") in ("wood", "grassland")
        ):
            continue
        try:
            area = sh.from_wkb(factory.create_multipolygon(obj))
            if not area.is_valid:
                area = area.buffer(0)
            if not area.intersects(boundary):
                continue
            area = area.intersection(boundary)
        except (RuntimeError, sh.errors.GEOSException):
            # Partial rings at the edge of an OSM extract cannot form polygons.
            continue
        if area.area < min_area:
            continue
        if (
            obj.tags.get("leisure") == "park"
            and area.area > 0.000004
            and obj.tags.get("name")
        ):
            p = area.representative_point()
            labels.append([p.x, p.y, obj.tags.get("name"), "park"])
        parks.append(area)
    return parks, labels


def layer_for(layer, props):
    kind = props.get("class")
    if layer == "water" and kind != "swimming_pool":
        return "water"
    if layer == "transportation":
        if kind in ("rail", "transit"):
            return "rail" if props.get("brunnel") != "tunnel" else None
        if kind not in (
            "minor",
            "service",
            "primary",
            "secondary",
            "tertiary",
            "trunk",
            "motorway",
        ):
            return None
        if props.get("brunnel") == "tunnel":
            return "tunnels"
        if kind in ("minor", "service"):
            return "streets"
        if kind in ("primary", "secondary", "tertiary"):
            return "roads"
        return "highways"
    if layer == "landuse" and kind in (
        "industrial",
        "university",
        "commercial",
        "school",
        "hospital",
        "retail",
        "stadium",
        "aerodrome",
    ):
        return "blocks"
    if (layer == "landcover" and kind in ("wood", "grass")) or (
        layer == "landuse" and kind in ("cemetery", "pitch")
    ):
        return "parks"
    return None


def read_tile(data, tile, tile_bytes):
    # mapbox-vector-tile decodes to local Cartesian coordinates with Y increasing north.
    x, y, z = tile
    for name, layer in mapbox_vector_tile.decode(tile_bytes).items():
        if name not in ("water", "transportation", "landuse", "landcover"):
            continue
        extent = layer["extent"]
        result = defaultdict(list)
        for obj in layer["features"]:
            key = layer_for(name, obj["properties"])
            if key:
                result[key].append(shape(obj["geometry"]))

        def unproject(xy, extent=extent):
            xx, yy = xy[:, 0] / extent, xy[:, 1] / extent
            lon = 360 * (x + xx) / (2**z) - 180
            lat = np.degrees(
                np.arctan(np.sinh(np.pi * (1 - 2 * (y + 1 - yy) / (2**z))))
            )
            return np.column_stack((lon, lat))

        for key, values in result.items():
            # Remove tile buffer overlaps before assembling the mosaic.
            vals = np.array(values, dtype=object)
            bad = ~sh.is_valid(vals)
            if np.any(bad):
                vals[bad] = sh.make_valid(vals[bad])
            vals = sh.intersection(vals, sh.box(0, 0, extent, extent))
            vals = sh.transform(vals, unproject)
            data[key].extend(vals[~sh.is_empty(vals)])


def parts(geos, kind):
    for g in geos:
        if g.is_empty:
            continue
        if g.geom_type == kind:
            yield g
        elif hasattr(g, "geoms"):
            yield from parts(g.geoms, kind)


def points(line, precision=5):
    return [[round(x, precision), round(y, precision)] for x, y in line.coords]


def polygons(features, mask, center, water):
    geos = list(parts(features, "Polygon"))
    merged = sh.union_all(geos, grid_size=1e-7).intersection(mask)
    result = []
    for g in parts([merged], "Polygon"):
        detailed = center.intersects(g)
        if g.area < (1.2e-7 if detailed else 1.7e-6):
            continue
        tol = (0.000019 if water else 0.000033) if detailed else 0.00014
        # Snap before serialization to keep very thin polygons topologically valid.
        g = sh.set_precision(g.simplify(tol), 1e-5)
        for poly in parts([g], "Polygon"):
            result.append([points(poly.exterior), *[points(h) for h in poly.interiors]])
    return result


def lines(features, mask, center, key, dense):
    geos = list(parts(features, "LineString"))
    if not geos:
        return []
    merged = sh.line_merge(sh.multilinestrings(geos))
    geos = sh.intersection(list(parts([merged], "LineString")), mask)
    result = []
    for g in parts(geos, "LineString"):
        detailed = center.intersects(g)
        minor = key == "streets"
        # Omit very short lines far outside the route area in dense cities.
        minimum = 0.00092 if dense and minor else 0.00035
        if g.length < (0.00004 if detailed else minimum):
            continue
        g = g.simplify(0.000025 if detailed else 0.00014)
        path = points(g, 4 if minor and not detailed else 5)
        if len(path) > 2 or path[0] != path[-1]:
            result.append(path)
    return result


def pack(city, data, parks, labels):
    bounds = bounds_for(city)
    cx, cy = CENTERS[city]
    mask = sh.box(*bounds)
    data["parks"].extend(parks)
    dense = city in ("tokyo", "london")
    dx, dy = (0.058, 0.044) if dense else (0.075, 0.06)
    center = sh.box(cx - dx, cy - dy, cx + dx, cy + dy)
    out = {"bbox": bounds}
    for key in ["water", "blocks", "parks"]:
        out[key] = polygons(data[key], mask, center, key == "water")
    for key in ["rail", "streets", "roads", "highways", "tunnels"]:
        out[key] = lines(data[key], mask, center, key, dense)
    out["labels"] = [[round(x, 5), round(y, 5), s, k] for x, y, s, k in labels]
    encoded = json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode()
    return gzip.compress(encoded, compresslevel=9, mtime=0)


def get_tile(cache, template, tile):
    x, y, z = tile
    path = cache / f"{z}_{x}_{y}.pbf"
    if not path.exists():
        time.sleep(0.3)
        url = template.format(x=x, y=y, z=z)
        with urllib.request.urlopen(url, timeout=30) as response:
            content = response.read()
        if content.startswith(b"\x1f\x8b"):
            content = gzip.decompress(content)
        path.write_bytes(content)
    return path.read_bytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "sources", type=Path, help="Directory of OSM extracts used by extract_graphs.py"
    )
    parser.add_argument(
        "--cache",
        type=Path,
        required=True,
        help="Directory for raw tiles per OpenFreeMap release",
    )
    parser.add_argument("--out", type=Path, default=Path("public/maps"))
    parser.add_argument(
        "--cities", nargs="+", choices=list(CENTERS), default=list(CENTERS)
    )
    parser.add_argument(
        "--release", help="OpenFreeMap planet release folder, defaults to latest"
    )
    args = parser.parse_args()
    release = args.release
    if not release:
        with urllib.request.urlopen(ROOT, timeout=30) as response:
            source = json.load(response)["tiles"][0]
        release = source.removeprefix(f"{ROOT}/").split("/")[0]
    template = f"{ROOT}/{release}/{{z}}/{{x}}/{{y}}.pbf"
    cache = args.cache / release
    cache.mkdir(exist_ok=True, parents=True)
    args.out.mkdir(exist_ok=True, parents=True)
    print(f"OpenFreeMap release {release}", flush=True)
    for city in args.cities:
        data = defaultdict(list)
        for tile in mercantile.tiles(*bounds_for(city), [ZOOM]):
            read_tile(data, tile, get_tile(cache, template, tile))
        source = args.sources / f"{CITIES[city][0]}.osm.pbf"
        parks, labels = read_osm(source, bounds_for(city))
        payload = pack(city, data, parks, labels)
        (args.out / f"{city}.json.gz").write_bytes(payload)
        print(f"{city} {len(payload):,} bytes", flush=True)


if __name__ == "__main__":
    main()
