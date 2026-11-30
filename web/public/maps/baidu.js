/* Each sandboxed frame owns one tenant's browser SDK and is discarded on a key change. */
(() => {
  const parentOrigin = document.referrer && new URL(document.referrer).origin;
  if (!parentOrigin) return;
  const status = document.getElementById("state");
  let model, map, timer, loading = false, lastFocus, lastCamera, lastSatellite, lastZoom, frame;
  const icons = new Map();
  function applyTheme(colors) {
    const root = document.documentElement;
    let changed = false;
    for (const name of ["paper","text","edge","primary","ink","adverse"]) {
      const color = colors?.[name];
      const property = "--map-" + name;
      if (typeof color !== "string" || !CSS.supports("color", color) || root.style.getPropertyValue(property) === color) continue;
      root.style.setProperty(property, color);
      changed = true;
    }
    if (changed) {
      icons.clear();
      if (map && model && !model.cityMode) draw();
    }
  }
  function markerIcon(B, entry) {
    const variant = entry.poi ? (entry.adverse ? "adverse" : "poi") : (entry.focus ? "selected" : "project");
    if (icons.has(variant)) return icons.get(variant);
    const style = getComputedStyle(document.documentElement);
    const color = name => style.getPropertyValue("--map-" + name).trim();
    const width = 22, height = entry.poi ? 22 : 29;
    const canvas = document.createElement("canvas");
    canvas.width = width * 2; canvas.height = height * 2;
    const ctx = canvas.getContext("2d");
    ctx.scale(2, 2);
    const accent = color(entry.adverse ? "adverse" : "primary");
    ctx.beginPath();
    if (entry.poi) ctx.arc(11, 11, 6, 0, Math.PI * 2);
    else {
      ctx.moveTo(11, 27);
      ctx.bezierCurveTo(9, 23, 2, 16, 2, 10);
      ctx.arc(11, 10, 9, Math.PI, 2 * Math.PI);
      ctx.bezierCurveTo(20, 16, 13, 23, 11, 27);
    }
    ctx.closePath();
    ctx.fillStyle = entry.focus || entry.poi ? accent : color("paper");
    ctx.strokeStyle = entry.poi ? color("paper") : accent;
    ctx.lineWidth = 2;
    ctx.fill(); ctx.stroke();
    if (!entry.poi) {
      ctx.beginPath(); ctx.arc(11, 10, 3.3, 0, Math.PI * 2);
      ctx.fillStyle = entry.focus ? color("ink") : accent;
      ctx.fill();
    }
    const size = new B.Size(width, height);
    const icon = new B.Icon(canvas.toDataURL("image/png"), size, {imageSize:size,anchor:new B.Size(11,entry.poi ? 11 : 27)});
    icons.set(variant, icon);
    return icon;
  }
  function publish(type, value) { parent.postMessage({app:"re-baidu",type,value},parentOrigin); }
  function project() {
    if (frame || !model?.cityMode || !map) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      const zoom = map.getZoom();
      if (zoom !== lastZoom) { lastZoom=zoom; publish("zoom-level",zoom); }
      const viewport=map.getBounds(), visible=[];
      for (const entry of model.points) {
        const position=new window.BMapGL.Point(entry.lng,entry.lat);
        if (!viewport.containsPoint(position)) continue;
        const point=map.pointToPixel(position);
        visible.push({id:entry.id,x:point.x,y:point.y});
      }
      publish("positions",visible);
    });
  }
  function drawCity(B) {
    const camera=model.camera;
    if (camera && lastCamera!==model.cameraNumber) {
      lastCamera=model.cameraNumber;
      if (camera.type === "view" && camera.center) map.centerAndZoom(new B.Point(camera.center.lng,camera.center.lat),camera.zoom);
      if (camera.type === "bounds" && camera.points?.length) {
        const points=camera.points.map(p=>new B.Point(p.lng,p.lat));
        const view=map.getViewport(points,{margins:[68,75,55,75]});
        map.centerAndZoom(view.center,Math.min(camera.maxZoom??15,view.zoom));
      }
      if (camera.type === "zoom") map.setZoom(Math.max(3,Math.min(19,map.getZoom()+camera.amount)));
    }
    project();
  }
  function draw() {
    if (!map) return;
    const B = window.BMapGL;
    if (lastSatellite !== model.satellite) {
      map.setMapType(model.satellite ? window.BMAP_SATELLITE_MAP : window.BMAP_NORMAL_MAP);
      lastSatellite=model.satellite;
    }
    if (model.cityMode) {drawCity(B); return;}
    map.clearOverlays();
    const points = [];
    for (const entry of model.points) {
      const point = new B.Point(entry.lng,entry.lat);
      const marker = new B.Marker(point, {icon:markerIcon(B, entry)});
      map.addOverlay(marker);
      marker.setTitle(entry.label);
      marker.addEventListener("click", () => publish("selected",entry.id));
      points.push(point);
      if (entry.focus) {
        const span = document.createElement("span");
        span.textContent = entry.label;
        const label = new B.Label(span.outerHTML, {position:point, offset:new B.Size(8,-22)});
        label.setStyle({color:"var(--map-ink)",backgroundColor:"var(--map-primary)",border:"1px solid var(--map-primary)",
          borderRadius:"6px",padding:"3px 7px",fontSize:"12px",lineHeight:"18px",fontFamily:"system-ui, sans-serif"});
        label.addEventListener("click", () => publish("selected",entry.id));
        map.addOverlay(label);
      }
    }
    const focus = model.points.find(p=>p.focus);
    const next = focus ? [focus.id,focus.lng,focus.lat].join("/") : points.length ? "all" : [model.center.lng,model.center.lat,model.zoom].join("/");
    if (next !== lastFocus) {
      if (focus) map.centerAndZoom(new B.Point(focus.lng,focus.lat),15);
      else if (points.length) map.setViewport(points);
      else map.centerAndZoom(new B.Point(model.center.lng,model.center.lat),model.zoom);
      lastFocus = next;
    }
  }
  function failure(message) {
    status.textContent=model?.cityMode ? "" : message;
    publish("map-state","error");
  }
  window.realEstateBaiduReady = () => {
    clearTimeout(timer);
    const B = window.BMapGL;
    try {
      map = new B.Map(document.getElementById("map"));
      map.centerAndZoom(new B.Point(model.center.lng,model.center.lat),model.zoom);
      map.enableScrollWheelZoom(true);
      for (const name of ["moving","moveend","zoomend","resize"]) map.addEventListener(name,project);
      for (const name of ["pointerdown","wheel","keydown"]) document.addEventListener(name,()=>publish("gesture"),{passive:true});
      map.addEventListener("click", event => {
        if (model.picking && event.latlng) publish("picked",{lng:event.latlng.lng,lat:event.latlng.lat});
      });
      status.textContent = "";
      draw();
      publish("map-state","ready");
    } catch { failure("百度地图未能加载，请核对浏览器地图密钥及授权域名。"); }
  };
  window.addEventListener("message", event => {
    if (event.source !== parent || event.origin !== parentOrigin) return;
    if (event.data?.app === "re-baidu-theme") { applyTheme(event.data.colors); return; }
    if (event.data?.app !== "re-baidu-model") return;
    model = event.data.model;
    if (!model.key) { failure("请在地图设置中填写百度浏览器端密钥。"); return; }
    if (map) { draw(); return; }
    if (loading) return;
    loading = true;
    const sdk = document.createElement("script");
    sdk.src = "https://api.map.baidu.com/api?v=1.0&type=webgl&callback=realEstateBaiduReady&ak=" + encodeURIComponent(model.key);
    const failed = () => { failure("百度地图暂时不可用，请核对网络及密钥的授权域名。"); };
    sdk.onerror = failed;
    timer = setTimeout(failed,12000);
    document.head.appendChild(sdk);
  });
  publish("ready");
})();
