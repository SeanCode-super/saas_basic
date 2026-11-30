import { describe, expect, it } from "vitest";
import { roomAreaLabel, roomAvailabilityLabel, roomNumberLabel, roomPriceLabel } from "../../../../../shared/real-estate/project-inventory";

describe("地图房源面板", () => {
  it("按服务端的有效房态区分可售、冲突、过期和已锁房", () => {
    expect(roomAvailabilityLabel({ unitStatus: "AVAILABLE", availability: "SALEABLE" })).toBe("可售");
    expect(roomAvailabilityLabel({ unitStatus: "AVAILABLE", availability: "CONFLICT" })).toBe("房态冲突");
    expect(roomAvailabilityLabel({ unitStatus: "AVAILABLE", availability: "STALE" })).toBe("待核验");
    expect(roomAvailabilityLabel({ unitStatus: "AVAILABLE", availability: "PROJECT_NOT_ON_SALE" })).toBe("项目未在售");
    expect(roomAvailabilityLabel({ unitStatus: "HELD", availability: "UNAVAILABLE" })).toBe("已锁房");
  });

  it("保留房号、套内面积、价格小数和原币种，并区分零值与未录", () => {
    expect(roomNumberLabel({ unitLabel: "17栋一单元1203", buildingCode: "17栋", unitNo: "1", roomNo: "1203" })).toBe("17栋一单元1203");
    expect(roomAreaLabel({ areaSqm: 82.4, areaBasis: "INTERIOR" })).toBe("套内 82.4 ㎡");
    expect(roomAreaLabel({ areaSqm: null })).toBe("面积待录");
    expect(roomPriceLabel({ totalPrice: 1836099.5, currency: "CNY" })).toBe("1,836,099.5 元");
    expect(roomPriceLabel({ totalPrice: 88, currency: "HKD" })).toBe("88 HKD");
    expect(roomPriceLabel({ totalPrice: 0, currency: "CNY" })).toBe("待核价");
    expect(roomPriceLabel({ totalPrice: null, currency: "CNY" })).toBe("价格待录");
  });
});
