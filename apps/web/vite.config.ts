import {readdirSync} from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __BENGALURU_MODELS__: JSON.stringify(readdirSync("public/models/bengaluru").filter(file=>file.endsWith(".glb")))
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: process.env.TUNNEL_HOST ? [process.env.TUNNEL_HOST] : [],
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:" + (process.env.PORT || 4000),
        changeOrigin: false,
      },
      "/ws": {
        target: "ws://127.0.0.1:" + (process.env.PORT || 4000),
        ws: true,
        changeOrigin: false,
      },
    },
  },
});
