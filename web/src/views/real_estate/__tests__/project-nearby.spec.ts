import {describe,expect,it} from "vitest";
import {mapPosition,nearbyDistance} from "../../../../../shared/real-estate/project-nearby";
describe("楼盘与周边的地图定位",()=>{
  it("选用对应图源坐标，不能把国测或百度坐标直接画到 WGS84 底图",()=>{
    const place={longitude:119.6,latitude:39.9,coordSystem:"GCJ02",wgs84Lng:119.59,wgs84Lat:39.89,bd09Lng:119.61,bd09Lat:39.91};
    expect(mapPosition(place,"GCJ02")).toEqual({lng:119.6,lat:39.9});expect(mapPosition(place,"BD09")).toEqual({lng:119.61,lat:39.91});
    expect(mapPosition(place,"WGS84")).toEqual({lng:119.59,lat:39.89});
    expect(mapPosition({coordSystem:"BD09",longitude:119.6,latitude:39.9},"WGS84")).toBeUndefined();
  });
  it("无法定位时保留缺失，实际同址允许零米",()=>{
    expect(mapPosition({longitude:0,latitude:0,coordSystem:"WGS84"},"WGS84")).toBeUndefined();
    expect(mapPosition({longitude:119,latitude:91,coordSystem:"WGS84"},"WGS84")).toBeUndefined();
    expect(nearbyDistance(0)).toBe("直线 0 米");expect(nearbyDistance(null)).toBe("距离待核对");
  });
});
