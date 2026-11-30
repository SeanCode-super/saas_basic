import { fileURLToPath, URL } from "node:url";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig, type Plugin } from "vite";
import uni from "@dcloudio/vite-plugin-uni";
import { referenceRegions } from "../shared/real-estate/reference-regions";

// Keep the official stylesheet unscoped and usable from both an H5 document and an offline App WebView.
function leafletAssets(): Plugin {
  const distribution = new URL("./node_modules/leaflet/dist/", import.meta.url);
  const prefix = "static/estate-map/";
  const names = ["leaflet.css", ...readdirSync(new URL("images/", distribution)).map(name=>"images/"+name)];
  const mapAssets = new Map<string,URL>(referenceRegions.map(region=>[region.file,new URL("../web/public/maps/"+region.file,import.meta.url)]));
  const pinStyles = new URL("./src/components/real-estate/project-map-pins.css", import.meta.url);
  const mapStyles = Buffer.concat([readFileSync(pinStyles), readFileSync(new URL("../shared/real-estate/reference-labels.css", import.meta.url))]);
  const pinStyleName = "project-pins." + createHash("sha256").update(mapStyles).digest("hex").slice(0,12) + ".css";
  return {
    name:"estate-mobile-map-assets",
    config(){return {define:{__ESTATE_MAP_PIN_CSS__:JSON.stringify(pinStyleName)}};},
    generateBundle(){
      for(const name of names)this.emitFile({type:"asset",fileName:prefix+name,source:readFileSync(new URL(name,distribution))});
      for(const [file,url] of mapAssets)this.emitFile({type:"asset",fileName:prefix+file,source:readFileSync(url)});
      // Previously published WebViews can still request the original filename.
      for(const path of [pinStyleName,"project-pins.css"])this.emitFile({type:"asset",fileName:prefix+path,source:mapStyles});
    },
    configureServer(server){
      server.middlewares.use((req,res,next)=>{
        const path=(req.url || "").split("?")[0], name=path.slice(1+prefix.length);
        if(name===pinStyleName || name==="project-pins.css"){
          if(!path.startsWith("/"+prefix))return next();
          res.setHeader("Cache-Control","no-cache");res.setHeader("Content-Type","text/css");res.end(mapStyles);return;
        }
        const regionalMap=path.startsWith("/"+prefix) && mapAssets.get(name);
        if(regionalMap){
          res.setHeader("Content-Type","application/geo+json");res.end(readFileSync(regionalMap));return;
        }
        if(!path.startsWith("/"+prefix) || !names.includes(name))return next();
        res.setHeader("Content-Type",name.endsWith(".css")?"text/css":"image/png");
        res.end(readFileSync(new URL(name,distribution)));
      });
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  publicDir: "public",
  plugins: [
    uni(),
    leafletAssets(),
    {
      name: "favicon-fallback",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === "/favicon.ico") {
            req.url = "/static/favicon.ico";
          }
          next();
        });
      }
    }
  ],
  server: {
    fs: { allow: [".", fileURLToPath(new URL("../shared/real-estate", import.meta.url)),
      ...["real-estate-project-fields.json","real-estate-navigation.json"].map(file=>
        fileURLToPath(new URL("../server/saas-basics-module-real-estate/src/main/resources/"+file, import.meta.url)))] },
    port: 5173,
    host: "0.0.0.0",
    proxy: {
      "/api": {
        target: process.env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8080",
        changeOrigin: true
      }
    }
  }
});
