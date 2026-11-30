package com.saasbasics.platform.modules.real_estate.service;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * 纯开源数学坐标系互转（CGCS2000/WGS84 <-> GCJ02 <-> BD09）与 Haversine 球面距离计算器。
 */
public final class GeoCoordConverter {

    private static final double PI = Math.PI;
    private static final double AXIS = 6378245.0;
    private static final double OFFSET = 0.00669342162296594323;
    private static final double X_PI = PI * 3000.0 / 180.0;
    private static final double EARTH_RADIUS_METERS = 6371000.0;

    private GeoCoordConverter() {
    }

    public record LngLat(BigDecimal lng, BigDecimal lat) {
    }

    public static LngLat toWgs84(BigDecimal lng, BigDecimal lat, String sourceSystem) {
        if (lng == null || lat == null) {
            return new LngLat(null, null);
        }
        String sys = sourceSystem == null ? "GCJ02" : sourceSystem.trim().toUpperCase();
        return switch (sys) {
            case "WGS84", "CGCS2000" -> new LngLat(scale7(lng.doubleValue()), scale7(lat.doubleValue()));
            case "BD09" -> {
                LngLat gcj = bd09ToGcj02(lng.doubleValue(), lat.doubleValue());
                yield gcj02ToWgs84(gcj.lng().doubleValue(), gcj.lat().doubleValue());
            }
            default -> gcj02ToWgs84(lng.doubleValue(), lat.doubleValue());
        };
    }

    public static LngLat toGcj02(BigDecimal lng, BigDecimal lat, String sourceSystem) {
        if (lng == null || lat == null) {
            return new LngLat(null, null);
        }
        String sys = sourceSystem == null ? "GCJ02" : sourceSystem.trim().toUpperCase();
        return switch (sys) {
            case "GCJ02" -> new LngLat(scale7(lng.doubleValue()), scale7(lat.doubleValue()));
            case "BD09" -> bd09ToGcj02(lng.doubleValue(), lat.doubleValue());
            default -> wgs84ToGcj02(lng.doubleValue(), lat.doubleValue());
        };
    }

    public static LngLat toBd09(BigDecimal lng, BigDecimal lat, String sourceSystem) {
        LngLat gcj = toGcj02(lng, lat, sourceSystem);
        if (gcj.lng() == null || gcj.lat() == null) {
            return gcj;
        }
        double x = gcj.lng().doubleValue();
        double y = gcj.lat().doubleValue();
        double z = Math.sqrt(x * x + y * y) + 0.00002 * Math.sin(y * X_PI);
        double theta = Math.atan2(y, x) + 0.000003 * Math.cos(x * X_PI);
        return new LngLat(scale7(z * Math.cos(theta) + 0.0065), scale7(z * Math.sin(theta) + 0.006));
    }

    public static int distanceMeters(LngLat a, LngLat b) {
        if (a == null || b == null || a.lng() == null || b.lng() == null) {
            return 0;
        }
        double lat1 = Math.toRadians(a.lat().doubleValue());
        double lat2 = Math.toRadians(b.lat().doubleValue());
        double dLat = lat2 - lat1;
        double dLng = Math.toRadians(b.lng().doubleValue() - a.lng().doubleValue());
        double h = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return (int) Math.round(2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h)));
    }

    private static LngLat wgs84ToGcj02(double lng, double lat) {
        if (outOfChina(lng, lat)) {
            return new LngLat(scale7(lng), scale7(lat));
        }
        double[] d = delta(lng, lat);
        return new LngLat(scale7(lng + d[0]), scale7(lat + d[1]));
    }

    private static LngLat gcj02ToWgs84(double lng, double lat) {
        if (outOfChina(lng, lat)) {
            return new LngLat(scale7(lng), scale7(lat));
        }
        double[] d = delta(lng, lat);
        return new LngLat(scale7(lng - d[0]), scale7(lat - d[1]));
    }

    private static LngLat bd09ToGcj02(double bdLng, double bdLat) {
        double x = bdLng - 0.0065;
        double y = bdLat - 0.006;
        double z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
        double theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
        return new LngLat(scale7(z * Math.cos(theta)), scale7(z * Math.sin(theta)));
    }

    private static double[] delta(double lng, double lat) {
        double dLat = transformLat(lng - 105.0, lat - 35.0);
        double dLng = transformLng(lng - 105.0, lat - 35.0);
        double radLat = lat / 180.0 * PI;
        double magic = Math.sin(radLat);
        magic = 1 - OFFSET * magic * magic;
        double sqrtMagic = Math.sqrt(magic);
        dLat = (dLat * 180.0) / ((AXIS * (1 - OFFSET)) / (magic * sqrtMagic) * PI);
        dLng = (dLng * 180.0) / (AXIS / sqrtMagic * Math.cos(radLat) * PI);
        return new double[]{dLng, dLat};
    }

    private static double transformLat(double x, double y) {
        double ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
        ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
        ret += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0;
        ret += (160.0 * Math.sin(y / 12.0 * PI) + 320 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0;
        return ret;
    }

    private static double transformLng(double x, double y) {
        double ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
        ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
        ret += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0;
        ret += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0;
        return ret;
    }

    private static boolean outOfChina(double lng, double lat) {
        return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
    }

    private static BigDecimal scale7(double val) {
        return BigDecimal.valueOf(val).setScale(7, RoundingMode.HALF_UP);
    }
}
