export default {
  preview: {
    proxy: {
      "/api": { target: "http://127.0.0.1:18082", changeOrigin: true }
    }
  }
}
