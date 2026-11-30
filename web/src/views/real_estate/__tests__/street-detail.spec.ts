import { readFileSync } from "node:fs";
import type * as Leaflet from "leaflet";
import { afterEach, describe, expect, it, vi } from "vitest";
import { streetDetailLayer, type StreetDetail } from "../../../../../shared/real-estate/street-detail";

class RecordedPath {
  lines = 0;
  rings = 0;
  moveTo() {}
  lineTo() { this.lines++; }
  closePath() { this.rings++; }
}

afterEach(() => vi.unstubAllGlobals());

describe("离线城市地图缩放", () => {
  it.each(["beijing", "qinhuangdao"])("%s 同一街区逐级绘制支路、建筑和步行道，缩回后收起近景", city => {
    const file = new URL("../../../../public/maps/" + city + "-base.json", import.meta.url);
    const detail: StreetDetail = JSON.parse(readFileSync(file, "utf8")).streetDetail;
    const cell = Object.entries(detail.tiles).find(([, value]) => value.building && value.lane && value.path && value.places?.length);
    expect(cell, "发布的城市包须包含实际街区数据").toBeDefined();
    const [x, y] = cell![0].split("/").map(Number);
    const fill = vi.fn(), stroke = vi.fn(), setLineDash = vi.fn();
    const context = { fill, stroke, setLineDash, setTransform: vi.fn() };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
    vi.stubGlobal("window", { devicePixelRatio: 1 });
    vi.stubGlobal("Path2D", RecordedPath);
    const L = { GridLayer: class { on() { return this; } } } as unknown as typeof Leaflet;
    const layer = streetDetailLayer(L, detail);

    function draw(zoom: number) {
      fill.mockClear(); stroke.mockClear(); setLineDash.mockClear();
      const factor = 2 ** (zoom - detail.tileZoom);
      layer["createTile"]({ x: x * factor, y: y * factor, z: zoom } as Leaflet.Coords);
    }
    for (const zoom of [15, 17, 18, 15]) {
      draw(zoom);
      expect(stroke.mock.calls.some(([path]) => path.lines > 0)).toBe(true);
      expect(fill.mock.calls.some(([path]) => path.rings > 0)).toBe(zoom >= 17);
      expect(setLineDash).toHaveBeenCalledTimes(zoom >= 18 ? 1 : 0);
    }
  });
});
