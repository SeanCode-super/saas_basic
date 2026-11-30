# 更新本地地名

销售人员搜索时直接读取随应用打包的城市索引。已安装的数据集、区县、快照时间、来源和许可可在 `GET /api/public/real-estate/open-data/places` 查询。按照返回的 OSM 城市关系编号，访问 `/api/public/real-estate/open-data/places/{relationId}.json.gz` 可取得同一份完整索引。

## 复建秦皇岛快照

以下命令从仓库根目录执行，要求 Python 3.11 或更新版本。下载约 104 MiB 的源数据，并与 Geofabrik 的校验文件核对。构建程序另外验证 SHA-256。[Geofabrik 河北省下载页](https://download.geofabrik.de/asia/china/hebei.html)

```sh
python3 -m venv /tmp/tianshu-osm-build
/tmp/tianshu-osm-build/bin/pip install osmium==4.3.2 shapely==2.2.0
curl -fL https://download.geofabrik.de/asia/china/hebei-261125.osm.pbf -o /tmp/hebei-261125.osm.pbf
/tmp/tianshu-osm-build/bin/python bin/real-estate-places/build_osm_index.py /tmp/hebei-261125.osm.pbf \
  --city-relation 2989562 \
  --source-url https://download.geofabrik.de/asia/china/hebei-261125.osm.pbf \
  --sha256 df567ef53f1fbd43509d6fda0a9b63feaf3208b1e78786cab260d810e05303cd \
  --output server/saas-basics-module-real-estate/src/main/resources/real-estate-places/qinhuangdao.json.gz
```

源快照为 2026-11-25 21:22:46 UTC，派生文件 SHA-256 为 `0b2ab641eca880f77d2e1c71311ef18453e75fc4236c2d0f79c41a933056c782`。发布新快照时替换原始下载地址和校验值，在数据库许可文件中更新覆盖与日期。Geofabrik 轮换历史日包，长期重建时可将经校验的原始 PBF 单独归档。

## 新增一座城市

选取包含全市的 OSM 省级提取文件和市级行政关系编号。工具依据该关系的 `subarea` 区县成员裁剪；缺少区县关系或边界不完整会报错。将生成的 `*.json.gz` 放入同一资源目录即可随应用发布，也可通过 `saas.real-estate.place-index-directory` 指定单独的公开地名数据目录，重启后生效。该目录中的有效索引均会对外提供完整下载。[OpenStreetMap 版权与许可](https://www.openstreetmap.org/copyright)

点地物沿用源点，面地物选取落在范围内的参考点，道路选取实际线段的中点。同一区县内的同名道路合并，保留最长路段。门牌取自地物自身的地址标签。每条结果带数据源、原对象链接和参考点类型，便于在地图上复核。

## 生成秦皇岛离线参考底图

用与地名索引相同的河北 PBF、校验值和行政区参数运行 `build_city_basemap.py`，加上 `--named-streets --output web/public/maps/qinhuangdao-base.json`。全市图保留海岸、水系和七个区县的边界。放大后可以查看街区、建筑和已有名称的地点。文件附有数据来源、快照日期与 ODbL 1.0 许可。[秦皇岛参考图文件](../../web/public/maps/qinhuangdao-base.json) · [OpenStreetMap 版权与许可](https://www.openstreetmap.org/copyright)

## 生成北京离线参考底图

北京使用 Geofabrik 发布的城区及郊区提取文件，保留文件中实际提供的区界线段。两座城市的 PC 和 H5 地图共用缩放规则。区县和主要道路用于全市概览，13 至 16 级逐步加入社区、车站、学校、医疗设施和支路，17 级开始绘制建筑轮廓，18 级加入步行道和建筑名，19 级显示已采集的门牌。文件中的 `streetDetail` 按第 15 级 Web Mercator 网格索引，客户端在同一份城市数据里读取当前视野。[北京 OSM 数据](https://download.geofabrik.de/asia/china/beijing.html) · [北京参考图文件](../../web/public/maps/beijing-base.json)

默认开放街道图同时读取城市文件和当前视野的在线瓦片，已返回的街道瓦片显示在城市底图上方。公网不可用时，完整覆盖的城区继续显示本地底图。PC 端单独配置的地图服务和卫星影像使用所选图源。

```sh
python bin/real-estate-places/build_city_basemap.py /tmp/beijing-261129.osm.pbf \
  --city-relation 912940 --city-extract --named-streets \
  --source-url https://download.geofabrik.de/asia/china/beijing-261129.osm.pbf \
  --sha256 4da5cdeef2b56ae6126c99c5ef9b7400f7fa1070a2293bd07c620eea43ce60f0 \
  --output web/public/maps/beijing-base.json
```

## 更新城市视野参考点

PC 和移动端共用 `shared/real-estate/city-centres.json`。2026 年 11 月 28 日的 GeoNames 导出整理出 775 个带中文名称的城市驻地、人口点或行政区参考点。每条保留 GeoNames 编号、要素类型和中文名称。源坐标使用 WGS84，高德和百度视野坐标由项目的 `GeoCoordConverter` 生成。GeoNames 提供的数据适用 CC BY 4.0。各来源压缩包的日期与 SHA-256 随 JSON 分发。[GeoNames 导出说明](https://download.geonames.org/export/dump/readme.txt) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

更新时取 GeoNames 的地名及现行中文别名文件。脚本需要 Python 3.11 或更高版本与项目已有 JDK。

```sh
mkdir -p /tmp/tianshu-city-centres
for area in CN HK MO TW; do
  curl -fL "https://download.geonames.org/export/dump/${area}.zip" -o "/tmp/tianshu-city-centres/${area}-places.zip"
  curl -fL "https://download.geonames.org/export/dump/alternatenames/${area}.zip" -o "/tmp/tianshu-city-centres/${area}-names.zip"
done
python3 bin/real-estate-places/build_city_viewports.py /tmp/tianshu-city-centres shared/real-estate/city-centres.json
```

检索优先匹配市区驻地和同名人口点，可用省份区分重名。缺乏唯一对应位置时，应用保留未知状态。城市参考点只负责城市初始视野，楼盘定位使用项目自身的坐标。[秦皇岛记录](https://www.geonames.org/1797595/) · [唐山记录](https://www.geonames.org/1793346/) · [宁波记录](https://www.geonames.org/1799397/)
