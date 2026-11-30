import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const adapter = readFileSync(new URL("../../../../public/maps/baidu.js", import.meta.url), "utf8");

describe("百度隔离框主题", () => {
  it("仅接收父窗口的主题颜色，切换主题时保留已聚焦的城市相机", () => {
    const parent = { postMessage: vi.fn() };
    const origin = "https://console.test";
    const colors = new Map<string, string>();
    const move = vi.fn();
    const styles = {
      setProperty: (key: string, value: string) => colors.set(key, value),
      getPropertyValue: (key: string) => colors.get(key) || ""
    };
    const document = {
      referrer: origin + "/apps/real_estate/projects/list",
      documentElement: { style: styles },
      head: { appendChild: vi.fn() },
      createElement: () => ({}),
      getElementById: () => ({textContent: ""}),
      addEventListener: vi.fn()
    };
    let receive!: (event: {source: unknown; origin: string; data: unknown}) => void;
    const window = {
      addEventListener: (_name: string, handler: typeof receive) => { receive = handler; },
      realEstateBaiduReady: () => {},
      BMapGL: {
        Point: class {}, Map: class {
          centerAndZoom = move;
          enableScrollWheelZoom() {}
          addEventListener() {}
          setMapType() {}
        }
      }
    };
    runInNewContext(adapter, { URL, document, parent, window, CSS: { supports: (_key: string, color: string) => /^#[\da-f]{6}$/i.test(color) },
      requestAnimationFrame: () => 1, setTimeout: vi.fn(), clearTimeout: vi.fn() });
    const palette = {app:"re-baidu-theme",colors:{primary:"#4f46e5",ink:"#ffffff",adverse:"url(invalid)",other:"#ffffff"}};
    receive({source:{},origin,data:palette});
    receive({source:parent,origin:"https://other.test",data:palette});
    expect(colors.size).toBe(0);
    receive({source:parent,origin,data:palette});
    expect(Object.fromEntries(colors)).toEqual({"--map-primary":"#4f46e5","--map-ink":"#ffffff"});
    receive({source:parent,origin,data:{app:"re-baidu-model",model:{ key:"test", cityMode:true, points:[], center:{lng:119,lat:39},
      zoom:12, camera:{type:"view",center:{lng:119.55,lat:39.95},zoom:15}, cameraNumber:1 }}});
    window.realEstateBaiduReady();
    expect(move).toHaveBeenCalledTimes(2);
    receive({source:parent,origin,data:{app:"re-baidu-theme",colors:{primary:"#f59e0b",ink:"#111827"}}});
    expect(Object.fromEntries(colors)).toEqual({"--map-primary":"#f59e0b","--map-ink":"#111827"});
    expect(move).toHaveBeenCalledTimes(2);
    expect(document.head.appendChild).toHaveBeenCalledTimes(1);
  });
});
