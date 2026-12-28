export default {
  plugins: [{
    name: "local-real-estate-guest-pages",
    configurePreviewServer(server) {
      // The H5 staff app and browser guest pages use separate origins in the local preview.
      server.middlewares.use((req, res, next) => {
        if (!/^\/public\/re-(share|studio|floor-plan)\//.test(req.url || "")) return next();
        res.writeHead(302, {
          "Cache-Control": "no-store",
          Location: "http://127.0.0.1:9528" + req.url
        });
        res.end();
      });
    }
  }],
  preview: {
    proxy: {
      "/api": { target: "http://127.0.0.1:18082", changeOrigin: true }
    }
  }
}
