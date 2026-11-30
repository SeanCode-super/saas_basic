#!/usr/bin/env python3
"""Export a small WGS84 offline overview from the same ODbL extract as place search."""

import argparse
import hashlib
import json
from collections import defaultdict
from pathlib import Path

import osmium
from shapely import from_wkb
from shapely.geometry import box, mapping
from shapely.ops import linemerge, polygonize, unary_union
from shapely.prepared import prep

from build_osm_index import polygons
from street_detail import build_street_detail


def geometry_class(tags, named_streets=False):
    if tags.get("natural") == "coastline":
        return "coast"
    if tags.get("waterway") == "river":
        return "river"
    road = tags.get("highway")
    if road in {"motorway", "trunk", "primary", "secondary", "tertiary"}:
        return road
    if named_streets and road in {"residential", "pedestrian", "living_street", "unclassified"} and tags.get("name"):
        return "street"
    if tags.get("railway") == "rail" and not tags.get("service"):
        return "rail"
    if tags.get("natural") == "water" or tags.get("water") == "reservoir":
        return "water"
    if tags.get("leisure") == "park" or tags.get("landuse") in {
        "forest",
        "recreation_ground",
    }:
        return "park"
    return None


def extract_districts(pbf, relation):
    """Draw the boundary ways actually supplied in a city extract, including partial relations."""
    districts = {}
    for r in osmium.FileProcessor(pbf, osmium.osm.RELATION):
        if r.id == relation:
            city = r.tags["name"]
            ids = {m.ref for m in r.members if m.type == "r" and m.role == "subarea"}
            break
    else:
        raise ValueError("City relation not found")
    members = defaultdict(list)
    for r in osmium.FileProcessor(pbf, osmium.osm.RELATION):
        if r.id in ids:
            districts[r.id] = r.tags["name"]
            for m in r.members:
                if m.type == "w" and m.role in {"outer", "inner", ""}:
                    members[m.ref].append(r.id)
    if not ids or districts.keys() != ids:
        raise ValueError("District relations missing")
    segments = defaultdict(list)
    factory = osmium.geom.WKBFactory()
    for way in osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)):
        if way.id in members:
            line = from_wkb(bytes.fromhex(factory.create_linestring(way)))
            for district in members[way.id]:
                segments[district].append(line)
    result = []
    for district, name in districts.items():
        lines = unary_union(segments[district])
        # A clipped exclave need not form a polygon. Only a closed face can supply a label.
        face = max(polygonize(lines), key=lambda poly: poly.area)
        result.append((name, lines, face.representative_point()))
    with osmium.io.Reader(str(pbf)) as reader:
        bounds = reader.header().box()
        extent = box(bounds.bottom_left.lon, bounds.bottom_left.lat, bounds.top_right.lon, bounds.top_right.lat)
    return city, extent, result


def export(pbf, relation, checksum, url, dest, city_extract=False, named_streets=False):
    with pbf.open("rb") as data:
        if hashlib.file_digest(data, "sha256").hexdigest() != checksum:
            raise ValueError("Unexpected PBF checksum")
    if city_extract:
        city, extent, districts = extract_districts(pbf, relation)
    else:
        city, _, _, boundaries = polygons(pbf, relation)
        geometry = boundaries.pop(relation)[1]
        extent = box(*geometry.buffer(0.035).bounds)
        districts = [(name, geom.boundary, geom.representative_point()) for name, geom in boundaries.values()]
    prepared = prep(extent)
    factory = osmium.geom.WKBFactory()
    linear = defaultdict(list)
    surfaces = []
    coast = []
    for feature in osmium.FileProcessor(pbf).with_areas(
        osmium.filter.KeyFilter("water", "natural", "landuse", "leisure")
    ):
        kind = geometry_class(feature.tags, named_streets)
        if not kind or not (feature.is_way() or feature.is_area()):
            continue
        polygon = kind in {"water", "park"}
        if feature.is_area() != polygon:
            continue
        try:
            coordinates = (
                factory.create_multipolygon(feature)
                if polygon
                else factory.create_linestring(feature)
            )
            shape = from_wkb(bytes.fromhex(coordinates))
        except (RuntimeError, ValueError):
            continue
        if not shape.is_valid or not prepared.intersects(shape):
            continue
        shape = shape.intersection(extent)
        name = (
            feature.tags.get("name:zh-Hans")
            or feature.tags.get("name:zh")
            or feature.tags.get("name", "")
        )
        if kind == "coast":
            coast.extend(getattr(shape, "geoms", [shape]))
        elif polygon:
            if shape.area > 0.00014:
                surfaces.append(
                    (kind, "", shape.simplify(0.00030, preserve_topology=True))
                )
        elif shape.length > 0:
            linear[(kind, name)].append(shape)

    features = []

    def add(kind, title, shape):
        if not shape.is_empty:
            feature = {
                "type": "Feature",
                "properties": {"kind": kind},
                "geometry": mapping(shape),
            }
            if title:
                feature["properties"]["name"] = title
            features.append(feature)

    # OSM coastline nodes run with land on their left. Classify each closed face on its right.
    if coast:
        coast_shape = unary_union(coast)
        joined = (
            linemerge(coast_shape)
            if coast_shape.geom_type == "MultiLineString"
            else coast_shape
        )
        mainland = max(getattr(joined, "geoms", [joined]), key=lambda line: line.length)
        # A provincial extract may stop at the neighbouring province. Fill the sea only
        # as far as the published coast extends instead of extending the shore ourselves.
        limits = list(extent.bounds)
        for x, y in (mainland.coords[0], mainland.coords[-1]):
            distances = [x - limits[0], y - limits[1], limits[2] - x, limits[3] - y]
            edge = distances.index(min(distances))
            limits[edge] = (x, y, x, y)[edge]
        water_extent = box(*limits)
        faces = polygonize(
            unary_union([water_extent.boundary, coast_shape.intersection(water_extent)])
        )
        for face in faces:
            point = face.representative_point()
            nearest = min(coast, key=point.distance)
            along = nearest.project(point)
            before = nearest.interpolate(max(0, along - 0.00002))
            after = nearest.interpolate(min(nearest.length, along + 0.00002))
            side = (after.x - before.x) * (point.y - before.y) - (
                after.y - before.y
            ) * (point.x - before.x)
            if side < 0:
                add("sea", "", face.simplify(0.00015))
        add("coast", "", coast_shape.simplify(0.00015))

    for kind, title, shape in surfaces:
        add(kind, title, shape)
    for (kind, name), segments in sorted(linear.items()):
        merged = unary_union(segments)
        if merged.geom_type == "MultiLineString":
            merged = linemerge(merged)
        if kind == "tertiary" and merged.length < 0.004:
            continue
        add(kind, name, merged.simplify(0.00027))
    for name, boundary, label in districts:
        add("district", name, boundary.simplify(0.0010))
        add("district_label", name, label)

    def rounded(value):
        if isinstance(value, float):
            return round(value, 5)
        if isinstance(value, dict):
            return {k: rounded(v) for k, v in value.items()}
        if isinstance(value, (tuple, list)):
            return [rounded(v) for v in value]
        return value

    with osmium.io.Reader(str(pbf)) as reader:
        date = reader.header().get("osmosis_replication_timestamp")
    payload = {
        "type": "FeatureCollection",
        "name": city,
        "bbox": extent.bounds,
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
        "licenseUrl": "https://opendatacommons.org/licenses/odbl/1-0/",
        "source": url,
        "sourceSha256": checksum,
        "asOf": date,
        "coordinateSystem": "WGS84",
        "features": features,
    }
    payload = rounded(payload)
    if named_streets:
        payload["streetDetail"] = build_street_detail(pbf, extent)
    dest.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"{city}: {len(features)} geographic features, {dest.stat().st_size} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("--city-relation", required=True, type=int)
    parser.add_argument("--source-url", required=True)
    parser.add_argument("--sha256", required=True)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--city-extract", action="store_true", help="Use a city PBF's own published extent")
    parser.add_argument("--named-streets", action="store_true", help="Include local streets, footpaths, buildings and named places for closer zoom levels")
    args = parser.parse_args()
    export(args.pbf, args.city_relation, args.sha256, args.source_url, args.output, args.city_extract, args.named_streets)
