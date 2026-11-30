#!/usr/bin/env python3
"""Build public city camera positions from GeoNames country and alternative-name exports."""

import argparse
import collections
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[2]
CODES = ("CN", "HK", "MO", "TW")
SEATS = ("PPLC", "PPLA", "PPLA2", "PPLA3")
SETTLEMENTS = (*SEATS, "PPL")
LANGUAGES = {"zh", "zh-CN", "zh-TW", "zh-Hans", "zh-Hant", "yue"}
PUBLIC = "https://download.geonames.org/export/dump/"


def records(path, member):
    with zipfile.ZipFile(path) as archive, archive.open(member) as stream:
        for line in io.TextIOWrapper(stream, encoding="utf-8"):
            yield line.rstrip("\r\n").split("\t")


def short(value):
    return value.removesuffix("市")


def names_at(entries):
    return {short(name) for name in entries}


def city_names(labels):
    return {
        n
        for n in labels
        if len(n) > 1
        and not n.endswith(("乡", "鄉", "镇", "鎮", "街道", "区", "區", "县", "縣"))
    }


def converted(centres):
    # Use the same coordinate converter as the map API, including its rounding rules.
    converter = next(
        (ROOT / "server/saas-basics-module-real-estate/src/main/java").rglob(
            "GeoCoordConverter.java"
        )
    )
    tool = """import com.saasbasics.platform.modules.real_estate.service.GeoCoordConverter;
import java.math.BigDecimal;
import java.io.*;
public class CityCoordinates {
  public static void main(String[] args) throws Exception {
    var reader = new BufferedReader(new InputStreamReader(System.in));
    for (String line; (line = reader.readLine()) != null;) {
      var parts = line.split(" ");
      var x = new BigDecimal(parts[0]); var y = new BigDecimal(parts[1]);
      var gcj = GeoCoordConverter.toGcj02(x,y,"WGS84");
      var bd = GeoCoordConverter.toBd09(x,y,"WGS84");
      System.out.println(gcj.lng()+" "+gcj.lat()+" "+bd.lng()+" "+bd.lat());
    }
  }
}"""
    with tempfile.TemporaryDirectory() as work:
        path = Path(work) / "CityCoordinates.java"
        path.write_text(tool)
        jdk = str(ROOT / "bin/with-jdk")
        subprocess.run(
            [jdk, "javac", "-d", work, str(converter), str(path)], check=True
        )
        pairs = "".join(f"{row[3]} {row[4]}\n" for row in centres)
        projected = subprocess.run(
            [jdk, "java", "-cp", work, "CityCoordinates"],
            input=pairs,
            text=True,
            capture_output=True,
            check=True,
        )
        for row, result in zip(centres, projected.stdout.splitlines(), strict=True):
            row[5:5] = [float(n) for n in result.split()]


def export(root, output):
    provinces, files, centres = {}, {}, []
    for cc in CODES:
        member = cc + ".txt"
        places_path, names_path = (
            root / (cc + "-places.zip"),
            root / (cc + "-names.zip"),
        )
        for path, url in (
            (places_path, PUBLIC + cc + ".zip"),
            (names_path, PUBLIC + "alternatenames/" + cc + ".zip"),
        ):
            with zipfile.ZipFile(path) as archive, path.open("rb") as data:
                date = archive.getinfo(member).date_time
                files[url] = {
                    "date": f"{date[0]:04}-{date[1]:02}-{date[2]:02}",
                    "sha256": hashlib.file_digest(data, "sha256").hexdigest(),
                }
        rows = {
            r[0]: r
            for r in records(places_path, member)
            if r[7] in (*SEATS, "ADM1", "ADM2", "ADM3")
            or (r[7] == "PPL" and int(r[14] or 0) >= 10000)
        }
        labels = collections.defaultdict(set)
        for alias in records(names_path, member):
            # GeoNames flags distinguish historic and colloquial labels, and may specify an end date.
            if (
                alias[1] in rows
                and alias[2] in LANGUAGES
                and not alias[6]
                and not alias[7]
                and (len(alias) < 10 or not alias[9])
            ):
                name = alias[3].strip()
                if len(name) > 1 and all(
                    "\u3400" <= ch <= "\u9fff" or ch in "·・" for ch in name
                ):
                    labels[alias[1]].add(name)
        by_area = collections.defaultdict(list)
        by_province = collections.defaultdict(list)
        for r in rows.values():
            if r[7] in SETTLEMENTS:
                by_area[tuple(r[10:12])].append(r)
                by_province[r[10]].append(r)
            if r[7] == "ADM1":
                provinces[cc + r[10]] = sorted(labels[r[0]])
        selected = collections.defaultdict(set)
        for r in rows.values():
            code, names = r[7], labels[r[0]]
            if code in SEATS:
                if code == "PPLA3" and not any(n.endswith("市") for n in names):
                    continue
                selected[r[0]].update(city_names(names))
            elif code in {"ADM2", "ADM3"}:
                if code == "ADM3" and not any(n.endswith("市") for n in names):
                    continue
                useful = city_names(names)
                if not useful:
                    continue
                local = by_area[tuple(r[10:12])]
                same = [s for s in local if names_at(useful) & names_at(labels[s[0]])]
                if not same:
                    same = [
                        s
                        for s in by_province[r[10]]
                        if not s[11] and names_at(useful) & names_at(labels[s[0]])
                    ]
                primary = [s for s in local if s[7] in SEATS[:3]]
                # An autonomous prefecture may have a differently named seat. An ambiguous
                # multi-seat division retains its own published administrative point.
                match = (
                    min(
                        same,
                        key=lambda s: (
                            SETTLEMENTS.index(s[7]),
                            -int(s[14] or 0),
                            int(s[0]),
                        ),
                    )
                    if same
                    else None
                )
                if match is None and code == "ADM2" and len(primary) == 1:
                    match = primary[0]
                if match is None and code == "ADM3" and r[12]:
                    county_seats = [
                        s for s in local if s[7] == "PPLA3" and s[12] == r[12]
                    ]
                    if len(county_seats) == 1:
                        match = county_seats[0]
                selected[(match or r)[0]].update(useful)
        for feature, names in selected.items():
            if not names:
                continue
            r = rows[feature]
            centres.append(
                [
                    int(feature),
                    cc + r[10],
                    r[7],
                    float(r[5]),
                    float(r[4]),
                    sorted(names),
                ]
            )
    centres.sort(key=lambda row: row[0])
    converted(centres)
    payload = {
        "attribution": "GeoNames",
        "license": "CC BY 4.0",
        "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
        "readme": PUBLIC + "readme.txt",
        "files": files,
        "provinces": provinces,
        "fields": [
            "geonameId",
            "area",
            "featureCode",
            "wgs84Lng",
            "wgs84Lat",
            "gcj02Lng",
            "gcj02Lat",
            "bd09Lng",
            "bd09Lat",
            "names",
        ],
        "cities": centres,
    }
    output.write_text(
        json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + "\n",
        encoding="utf8",
    )
    print(f"{len(centres)} GeoNames centres, {output.stat().st_size} bytes")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archives", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    export(args.archives, args.output)
