import path from "path";
import { defineConfig } from "@tarojs/cli";

export default defineConfig(async (merge) => {
  const taroEnv = process.env.TARO_ENV || "h5";
  const outputRoot = process.env.MOBILE_OUTPUT_ROOT || `dist/${taroEnv}`;
  const h5PublicPath = process.env.MOBILE_PUBLIC_PATH || "/";

  const baseConfig = {
    projectName: "saas-basics-mobile-react",
    date: "2026-12-18",
    designWidth: 375,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      375: 2,
      828: 1.81 / 2
    },
    sourceRoot: "src",
    outputRoot,
    plugins: [],
    defineConstants: {},
    copy: {
      patterns: [
        { from: "src/static/", to: `${outputRoot}/static/` },
        { from: "src/static/floor-plans/", to: `${outputRoot}/floor-plans/` }
      ],
      options: {}
    },
    framework: "react",
    compiler: "vite",
    alias: {
      "@": path.resolve(__dirname, "..", "src")
    },
    mini: {
      postcss: {
        pxtransform: { enable: true, config: {} },
        cssModules: { enable: false }
      }
    },
    h5: {
      publicPath: h5PublicPath,
      staticDirectory: "static",
      devServer: {
        host: "127.0.0.1",
        port: 5175,
        proxy: {
          "/api": {
            target: process.env.VITE_PROXY_TARGET || "http://127.0.0.1:18082",
            changeOrigin: true
          }
        }
      },
      router: {
        mode: "hash"
      },
      postcss: {
        pxtransform: { enable: false, config: {} },
        autoprefixer: { enable: true, config: {} },
        cssModules: { enable: false }
      }
    }
  };

  return merge({}, baseConfig);
});
