import type * as Leaflet from "leaflet";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cityBasemap, type BasemapStatus } from "../../../../../shared/real-estate/city-basemap";
import { cityReferenceLayer, noReference, type ReferenceLoad } from "../../../../../shared/real-estate/regional-reference";
import { referenceForView } from "../../../../../shared/real-estate/reference-regions";

vi.mock("../../../../../shared/real-estate/regional-reference", async importOriginal => ({
  ...await importOriginal<typeof import("../../../../../shared/real-estate/regional-reference")>(),
  cityReferenceLayer: vi.fn(),
}));

function fixture() {
  let bounds: [number,number,number,number] = [116.3,39.8,116.5,40.0];
  const map = {getZoom:()=>12, getBounds:()=>({
    getWest:()=>bounds[0], getSouth:()=>bounds[1], getEast:()=>bounds[2], getNorth:()=>bounds[3],
  })} as Leaflet.Map;
  let update!: (value: ReferenceLoad) => void;
  let file = "";
  vi.mocked(cityReferenceLayer).mockImplementation((_L,_map,_base,display) => {
    update = display;
    return {clear:()=>display(noReference), sync:async(city = "", enabled = true, retry = false)=>{
      const region = enabled ? referenceForView(...bounds, city) : undefined;
      if (file === region?.file && !retry) return;
      file = region?.file ?? "";
      display(region ? {phase:"download", name:region.name} : noReference);
    }};
  });
  const publish = vi.fn<(status: BasemapStatus)=>void>();
  const handlers = new Map<string, ()=>void>();
  const createTiles = vi.fn(()=>[{
    addTo:()=>handlers.get("loading")?.(), remove:vi.fn(), off:()=>handlers.clear(),
    on:(event:string, fn:()=>void)=>handlers.set(event,fn),
  } as unknown as Leaflet.TileLayer]);
  const basemap = cityBasemap({} as typeof Leaflet, map, "/", publish);
  return {basemap, createTiles, emit:(event:string)=>handlers.get(event)?.(), setState:update,
    view:(value:typeof bounds)=>{bounds=value;basemap.sync();}, status:()=>publish.mock.lastCall?.[0]};
}

afterEach(()=>vi.useRealTimers());

describe("在售项目底图来源与重试", ()=>{
  it("城市底图可见时仍加载标准瓦片，瓦片失败后保留底图并暂停重复请求", async ()=>{
    vi.useFakeTimers();
    const f=fixture();
    f.basemap.configure(f.createTiles,"prefer-city","北京市");
    expect(f.createTiles).toHaveBeenCalledOnce();
    expect(f.status()?.progress?.label).toBe("正在下载北京底图");
    f.setState({phase:"ready",name:"北京"});
    f.emit("tileerror"); f.emit("load");
    await Promise.resolve();
    f.basemap.sync();
    expect(f.status()?.warning).toBeUndefined();
    expect(f.createTiles).toHaveBeenCalledOnce();
    f.view([114,39,117,41]);
    expect(f.createTiles).toHaveBeenCalledTimes(2);
    f.emit("tileerror"); f.emit("load");
    expect(f.status()?.warning).toBeTruthy();
    f.view([116.3,39.8,116.5,40.0]);
    expect(f.status()?.warning).toBeUndefined();
    vi.advanceTimersByTime(61000); f.basemap.sync();
    expect(f.createTiles).toHaveBeenCalledTimes(3);
    f.basemap.dispose();
  });

  it("已加载的在线街道图在本地包完成和后续缩放时保留", ()=>{
    const f=fixture();
    f.basemap.configure(f.createTiles,"prefer-city","北京市");
    f.emit("tileload"); f.emit("load");
    expect(f.status()?.progress?.label).toBe("正在下载北京底图");
    f.setState({phase:"ready",name:"北京"});
    f.view([116.35,39.85,116.45,39.95]);
    expect(f.createTiles).toHaveBeenCalledOnce();
    f.emit("loading"); f.emit("tileload"); f.emit("load");
    expect(f.status()).toEqual({});
    f.basemap.dispose();
  });

  it("在线瓦片较慢时保持城市底图，并接收随后返回的街道瓦片", async ()=>{
    vi.useFakeTimers();
    const f=fixture();
    f.basemap.configure(f.createTiles,"prefer-city","北京市");
    f.setState({phase:"ready",name:"北京"});
    vi.advanceTimersByTime(20000);
    await Promise.resolve();
    expect(f.status()).toEqual({});
    f.emit("tileload"); f.emit("load");
    f.view([114,39,117,41]);
    expect(f.createTiles).toHaveBeenCalledOnce();
    expect(f.status()).toEqual({});
    f.basemap.dispose();
  });

  it("城市包失败时启用在线地图，两者都失败后可以重新读取城市包", ()=>{
    const f=fixture();
    f.basemap.configure(f.createTiles,"prefer-city","北京市");
    f.setState({phase:"error",name:"北京"});
    expect(f.createTiles).toHaveBeenCalledOnce();
    f.emit("tileerror"); f.emit("load");
    expect(f.status()?.warning).toContain("北京城市底图读取失败");
    f.basemap.sync("北京市",true);
    f.setState({phase:"ready",name:"北京"});
    expect(f.createTiles).toHaveBeenCalledTimes(2);
    expect(f.status()?.warning).toBeUndefined();
    f.basemap.dispose();
  });

  it("城市包失败但在线地图成功时正常显示，选用的卫星或其他专用图源仍会加载", ()=>{
    const f=fixture();
    f.basemap.configure(f.createTiles,"prefer-city","北京市");
    f.setState({phase:"error",name:"北京"});
    f.emit("tileload"); f.emit("load");
    expect(f.status()).toEqual({});
    f.basemap.configure(f.createTiles,"provider-only","北京市");
    expect(f.createTiles).toHaveBeenCalledTimes(2);
    f.emit("tileload"); f.emit("load"); expect(f.status()).toEqual({});
    f.basemap.dispose();
  });
});
