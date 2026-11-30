"""Pre-index OSM street detail in z15 Web Mercator cells for offline zooming."""

import math
from collections import defaultdict

import osmium
from shapely import clip_by_rect, from_wkb
from shapely.geometry import box
from shapely.geometry.polygon import orient

TILE_ZOOM = 15
EXTENT = 4096
TILES = 2**TILE_ZOOM
LOCAL_STREETS = {"residential", "unclassified", "living_street", "pedestrian"}
FOOTWAYS = {"footway", "path", "steps", "cycleway", "bridleway"}


def tile_position(lng, lat):
    return ((lng + 180) / 360 * TILES,
            (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * TILES)


def cell_key(x, y):
    return f"{x}/{y}"


def tile_latitude(y):
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / TILES))))


def encode(value):
    value = value << 1 if value >= 0 else ((-value) << 1) - 1
    result = []
    while value >= 32:
        result.append(chr(95 + (value & 31)))
        value >>= 5
    result.append(chr(63 + value))
    return "".join(result)


def pack_path(coords, origin_x, origin_y):
    last_x, last_y = origin_x, origin_y
    result = []
    for x, y in coords:
        result.extend((encode(x - last_x), encode(y - last_y)))
        last_x, last_y = x, y
    return "".join(result)


def place_kind(tags):
    place, amenity = tags.get("place"), tags.get("amenity")
    railway = tags.get("railway")
    if place in {"town", "suburb", "quarter", "neighbourhood", "village"}:
        return "neighbourhood"
    if railway in {"station", "halt", "tram_stop"} or tags.get("public_transport") == "station":
        return "station"
    if amenity in {"university", "college", "school", "kindergarten"}:
        return "school"
    if amenity in {"hospital", "clinic", "doctors", "pharmacy"}:
        return "health"
    if tags.get("landuse") == "residential":
        return "neighbourhood"
    if tags.get("leisure") == "park" or tags.get("tourism") in {"museum", "attraction", "gallery"} or tags.get("historic"):
        return "landmark"
    if tags.get("highway") == "bus_stop" or railway == "subway_entrance" or tags.get("public_transport") == "platform":
        return "stop"
    if tags.get("shop") or amenity in {"marketplace", "restaurant", "cafe", "bank", "library", "community_centre"}:
        return "service"
    if tags.get("building") and tags.get("building") != "no":
        return "building_name"
    return None


def build_street_detail(pbf, extent):
    factory = osmium.geom.WKBFactory()
    tiles = defaultdict(dict)
    point_keys = set()
    xmin, ymin, xmax, ymax = extent.bounds

    def add_place(kind, name, lng, lat):
        if not (xmin <= lng <= xmax and ymin <= lat <= ymax):
            return
        lng, lat = round(lng, 5), round(lat, 5)
        if (kind, name, lng, lat) in point_keys:
            return
        point_keys.add((kind, name, lng, lat))
        tx, ty = tile_position(lng, lat)
        tiles[cell_key(int(tx), int(ty))].setdefault("places", []).append((kind, name, lng, lat))

    def add_shape(kind, shape):
        rings = [shape.coords] if kind != "building" else [shape.exterior.coords, *(ring.coords for ring in shape.interiors)]
        paths = []
        for ring in rings:
            projected = [tile_position(lng, lat) for lng, lat in ring]
            paths.append([(round(x * EXTENT), round(y * EXTENT)) for x, y in projected])
        # Include the original shape in every cell it touches. The canvas clips to its
        # tile at render time, so building outlines have no artificial edges or seams.
        left, bottom, right, top = shape.bounds
        west, north = tile_position(left, top)
        east, south = tile_position(right, bottom)
        for x in range(int(west), int(east) + 1):
            for y in range(int(north), int(south) + 1):
                tile_paths = paths
                if int(east) - int(west) > 1 or int(south) - int(north) > 1:
                    # Clip long roads/trails with a gutter so each cell only carries nearby vertices.
                    bounds = (x / TILES * 360 - 180 - 0.00008, tile_latitude(y + 1) - 0.00008,
                              (x + 1) / TILES * 360 - 180 + 0.00008, tile_latitude(y) + 0.00008)
                    if kind == "building":
                        if not shape.intersects(box(*bounds)):
                            continue
                    else:
                        clipped = clip_by_rect(shape, *bounds)
                        tile_paths = [[(round(tx * EXTENT), round(ty * EXTENT))
                                       for tx, ty in (tile_position(*p) for p in line.coords)]
                                      for line in getattr(clipped, "geoms", [clipped])
                                      if line.geom_type == "LineString" and not line.is_empty]
                        if not tile_paths:
                            continue
                packed = tiles[cell_key(x, y)].setdefault(kind, [])
                packed.extend(pack_path(path, x * EXTENT, y * EXTENT) for path in tile_paths)

    keys = ("highway", "railway", "public_transport", "place", "building", "amenity", "shop",
            "historic", "leisure", "tourism", "landuse", "addr:housenumber")
    objects = osmium.FileProcessor(pbf).with_areas(osmium.filter.KeyFilter(*keys))
    for obj in objects.with_filter(osmium.filter.KeyFilter(*keys)):
        if obj.is_relation():
            continue
        tags = obj.tags
        name = tags.get("name:zh-Hans") or tags.get("name:zh") or tags.get("name")
        kind = place_kind(tags) if name else None
        house = tags.get("addr:housenumber")
        if obj.is_node():
            if kind or house:
                lng, lat = obj.location.lon, obj.location.lat
                if kind:
                    add_place(kind, name, lng, lat)
                if house:
                    add_place("address", house, lng, lat)
            continue
        if obj.is_area():
            shape_kind = "building" if tags.get("building") not in {None, "no"} else None
            if not (shape_kind or kind or house):
                continue
        else:
            road = tags.get("highway")
            if road in FOOTWAYS:
                shape_kind = "path"
            elif road in {"service", "track"} or (road in LOCAL_STREETS and not name):
                shape_kind = "lane"
            else:
                continue
            if tags.get("area") == "yes":
                continue
        try:
            raw = factory.create_multipolygon(obj) if obj.is_area() else factory.create_linestring(obj)
            shape = from_wkb(bytes.fromhex(raw))
        except (ValueError, RuntimeError):
            continue
        if shape.is_empty or not shape.is_valid:
            continue
        left, bottom, right, top = shape.bounds
        if right < xmin or left > xmax or top < ymin or bottom > ymax:
            continue
        if not (xmin <= left and right <= xmax and ymin <= bottom and top <= ymax):
            shape = shape.intersection(extent)
        if shape.is_empty:
            continue
        if obj.is_area() and (kind or house):
            point = shape.representative_point()
            if kind:
                add_place(kind, name, point.x, point.y)
            if house:
                add_place("address", house, point.x, point.y)
        if shape_kind:
            simple = shape.simplify(0.000009, preserve_topology=True)
            for part in getattr(simple, "geoms", [simple]):
                if shape_kind == "building" and part.geom_type == "Polygon":
                    add_shape(shape_kind, orient(part))
                elif shape_kind != "building" and part.geom_type == "LineString":
                    add_shape(shape_kind, part)
    for cell in tiles.values():
        for kind in ("lane", "building", "path"):
            if kind in cell:
                cell[kind] = ";".join(cell[kind])
    return {"tileZoom": TILE_ZOOM, "extent": EXTENT, "tiles": dict(tiles)}
