#!/usr/bin/env python3
"""Build one redistributable city gazetteer from an OpenStreetMap PBF."""

import argparse
import collections
import gzip
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlparse

import osmium
from shapely import from_wkb
from shapely.geometry import Point, Polygon
from shapely.prepared import prep


def parse():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("pbf", type=Path)
    p.add_argument("--city-relation", required=True, type=int)
    p.add_argument("--source-url", required=True)
    p.add_argument("--sha256", required=True)
    p.add_argument("--output", type=Path, required=True)
    return p.parse_args()


def polygons(pbf, relation_id):
    name = None
    city_aliases = []
    parent = None
    region_ids = set()
    for relation in osmium.FileProcessor(pbf, osmium.osm.RELATION).with_filter(
        osmium.filter.TagFilter(("boundary", "administrative"))
    ):
        if relation.id == relation_id:
            name, city_aliases = names_of(relation.tags, "")
            region_ids = {
                m.ref for m in relation.members if m.type == "r" and m.role == "subarea"
            } | {relation_id}
        elif relation.tags.get("admin_level") == "4" and any(
            m.type == "r" and m.role == "subarea" and m.ref == relation_id
            for m in relation.members
        ):
            parent = names_of(relation.tags, "")[0]
    if name is None:
        raise ValueError(
            "The specified city must be an administrative boundary relation."
        )
    if len(region_ids) < 2:
        raise ValueError(
            "This city has no explicit OSM subarea relations; verify the administrative boundaries before exporting."
        )
    factory = osmium.geom.WKBFactory()
    geometries = {}
    fp = osmium.FileProcessor(pbf).with_areas(osmium.filter.IdFilter(region_ids))
    for area in fp.with_filter(osmium.filter.EntityFilter(osmium.osm.AREA)).with_filter(
        osmium.filter.TagFilter(("boundary", "administrative"))
    ):
        if area.from_way() or area.orig_id() not in region_ids:
            continue
        label = (
            area.tags.get("name:zh-Hans")
            or area.tags.get("name:zh")
            or area.tags["name"]
        )
        geom = from_wkb(bytes.fromhex(factory.create_multipolygon(area)))
        if geom.is_empty or not geom.is_valid:
            raise ValueError(
                f"Boundary {area.orig_id()} is incomplete or invalid in this extract."
            )
        geometries[area.orig_id()] = (label, geom)
    if region_ids != geometries.keys():
        raise ValueError(
            f"Incomplete city or district relations: {sorted(region_ids - geometries.keys())}"
        )
    return name, city_aliases, parent, geometries


def feature_type(t):
    highway = t.get("highway")
    if t.get("landuse") == "residential" or t.get("building") in (
        "apartments",
        "residential",
        "dormitory",
    ):
        return "住宅区"
    if (
        highway == "bus_stop"
        or t.get("public_transport") in ("station", "platform", "stop_position")
        or t.get("railway") in ("station", "halt", "tram_stop", "subway_entrance")
    ):
        return "交通设施"
    if highway and highway not in (
        "proposed",
        "construction",
        "raceway",
        "street_lamp",
        "crossing",
        "traffic_signals",
    ):
        return "道路"
    if t.get("amenity") in ("university", "college", "school", "kindergarten"):
        return "学校"
    if t.get("amenity") in ("hospital", "clinic", "doctors", "pharmacy"):
        return "医疗设施"
    if t.get("leisure") or t.get("tourism") or t.get("historic"):
        return "公园与地标"
    if t.get("shop") or t.get("office") or t.get("landuse") in ("commercial", "retail"):
        return "商业设施"
    if t.get("amenity"):
        return "公共设施"
    if t.get("place"):
        return "地名"
    if t.get("building") and t.get("building") != "no":
        return "建筑"
    if t.get("natural") or t.get("waterway"):
        return "自然地物"
    if t.get("addr:street") and t.get("addr:housenumber"):
        return "门牌"
    return None


def address_of(tags):
    value = tags.get("addr:full")
    if value:
        return value
    street = tags.get("addr:street") or tags.get("addr:place") or ""
    number = tags.get("addr:housenumber") or ""
    if street and number:
        return street + number + ("号" if re.fullmatch(r"\d+(?:-\d+)?", number) else "")
    return street


def names_of(tags, address):
    primary = (
        tags.get("name:zh-Hans")
        or tags.get("name:zh")
        or tags.get("name")
        or tags.get("official_name")
    )
    if not primary and tags.get("addr:housenumber") and address:
        primary = address
    if not primary or not primary.strip():
        return None, []
    aliases = set()
    for key in (
        "name",
        "name:zh",
        "name:zh-Hans",
        "name:zh-Hant",
        "name:en",
        "alt_name",
        "official_name",
        "short_name",
        "loc_name",
    ):
        for word in (tags.get(key) or "").split(";"):
            if word.strip() and word.strip() != primary.strip():
                aliases.add(word.strip())
    return primary.strip(), sorted(aliases)


def clipped_point(geom, area, prepared, is_area):
    if geom.is_empty or not prepared.intersects(geom):
        return None
    if not prepared.covers(geom):
        geom = geom.intersection(area)
    if geom.is_empty:
        return None
    if is_area:
        return geom.representative_point(), "地物范围内参考点", geom.area
    if geom.geom_type == "Point":
        return geom, "地物点位", 0
    lines = [
        part
        for part in getattr(geom, "geoms", [geom])
        if part.geom_type in ("LineString", "LinearRing")
    ]
    if not lines:
        return None
    longest = max(lines, key=lambda line: line.length)
    return longest.interpolate(0.5, normalized=True), "线段参考点", longest.length


def export(pbf, city_id, source, expected, output):
    with pbf.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != expected.lower():
            raise ValueError("Source checksum mismatch.")
    if urlparse(source).scheme != "https":
        raise ValueError("A public HTTPS extract URL is required.")
    city, city_aliases, province, boundaries = polygons(pbf, city_id)
    city_area = boundaries.pop(city_id)[1]
    boundary = prep(city_area)
    districts = [(name, prep(shape)) for name, shape in boundaries.values()]
    xmin, ymin, xmax, ymax = city_area.bounds
    factory = osmium.geom.WKBFactory()
    features = {}
    fp = osmium.FileProcessor(pbf).with_areas(
        osmium.filter.KeyFilter("name", "name:zh", "name:zh-Hans", "official_name")
    )
    skipped = collections.Counter()
    for obj in fp.with_filter(
        osmium.filter.KeyFilter(
            "name", "name:zh", "name:zh-Hans", "official_name", "addr:housenumber"
        )
    ):
        kind = feature_type(obj.tags)
        if (
            not kind
            or obj.is_relation()
            or obj.tags.get("boundary") == "administrative"
        ):
            continue
        addr = address_of(obj.tags)
        name, aliases = names_of(obj.tags, addr)
        if not name:
            continue
        is_area = False
        try:
            if obj.is_node():
                x, y = obj.location.lon, obj.location.lat
                if not (xmin <= x <= xmax and ymin <= y <= ymax):
                    continue
                geom = Point(x, y)
                ref = f"node/{obj.id}"
            elif obj.is_way():
                line = from_wkb(bytes.fromhex(factory.create_linestring(obj)))
                ref = f"way/{obj.id}"
                geom = line
                # Area objects below retain the polygon rings and holes. Closed highways
                # and lines with area=no keep their actual linear geometry.
                if (
                    line.is_ring
                    and kind != "道路"
                    and obj.tags.get("area") != "no"
                    and not obj.tags.get("waterway")
                ):
                    geom = Polygon(line)
                    if not geom.is_valid:
                        skipped["invalid closed way"] += 1
                        continue
                    is_area = True
            elif obj.is_area():
                if obj.from_way():
                    continue
                ref = f"relation/{obj.orig_id()}"
                geom = from_wkb(bytes.fromhex(factory.create_multipolygon(obj)))
                is_area = True
                if not geom.is_valid:
                    skipped["invalid multipolygon"] += 1
                    continue
            else:
                continue
        except (osmium.InvalidLocationError, RuntimeError, ValueError):
            skipped["incomplete geometry"] += 1
            continue
        location = clipped_point(geom, city_area, boundary, is_area)
        if not location:
            continue
        point, precision, size = location
        district = next((n for n, shape in districts if shape.covers(point)), "")
        row = [
            ref,
            name,
            district,
            kind,
            addr,
            round(point.x, 7),
            round(point.y, 7),
            aliases,
            precision,
        ]
        # Repeated segments of the same street share one search result per district.
        key = ("road", district, name) if kind == "道路" else ("osm", ref)
        previous = features.get(key)
        if (
            previous is None
            or size > previous[0]
            or (size == previous[0] and ref < previous[1][0])
        ):
            features[key] = (size, row)
    rows = sorted((v[1] for v in features.values()), key=lambda x: (x[2], x[1], x[0]))
    reader = osmium.io.Reader(str(pbf))
    timestamp = reader.header().get("osmosis_replication_timestamp")
    reader.close()
    if not rows or not timestamp:
        raise ValueError("Empty or undated extract.")
    payload = {
        "version": 1,
        "city": city,
        "cityAliases": city_aliases,
        "province": province,
        "cityRelation": city_id,
        "districtRelations": {k: v[0] for k, v in sorted(boundaries.items())},
        "asOf": timestamp,
        "coordinateSystem": "WGS84",
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
        "sourceUrl": source,
        "sourceSha256": expected.lower(),
        "fields": [
            "object",
            "name",
            "district",
            "type",
            "address",
            "longitude",
            "latitude",
            "aliases",
            "precision",
        ],
        "places": rows,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    with (
        output.open("wb") as dest,
        gzip.GzipFile(
            filename="", fileobj=dest, mode="wb", mtime=0, compresslevel=9
        ) as packed,
    ):
        packed.write(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode(
                "utf-8"
            )
        )
    print(
        f"{city}: {len(rows)} places, {len(districts)} districts, {output.stat().st_size} bytes, {timestamp}; skipped {dict(skipped)}"
    )


if __name__ == "__main__":
    a = parse()
    export(a.pbf, a.city_relation, a.source_url, a.sha256, a.output)
