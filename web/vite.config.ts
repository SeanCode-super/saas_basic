import { fileURLToPath, URL } from "node:url";
import { env } from "node:process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const proxyTarget = env.VITE_API_PROXY_TARGET ?? "http://127.0.0.1:18082";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url))
    }
  },
  build: {
    chunkSizeWarningLimit: 850,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("echarts")) return "echarts";
          if (id.includes("@xyflow")) return "react-flow";
          if (id.includes("lucide-react")) return "lucide-icons";
          if (id.includes("axios") || id.includes("@noble") || id.includes("zod")) {
            return "core-utils";
          }
          return undefined;
        }
      }
    }
  },
  server: {
    port: 9529,
    host: "127.0.0.1",
    strictPort: true,
    allowedHosts: true,
    proxy: {
      "/api": { target: proxyTarget, changeOrigin: true, xfwd: true },
      "/open": { target: proxyTarget, changeOrigin: true, xfwd: true },
      "/scim": { target: proxyTarget, changeOrigin: true, xfwd: true },
      "/doc.html": { target: proxyTarget, changeOrigin: true },
      "/v3/api-docs": { target: proxyTarget, changeOrigin: true },
      "/swagger-ui": { target: proxyTarget, changeOrigin: true }
    }
  }
});
