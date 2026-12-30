import { existsSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
const bengaluruModelsDirectory = "public/models/bengaluru";
const bengaluruModels = existsSync(bengaluruModelsDirectory)
  ? readdirSync(bengaluruModelsDirectory).filter((file) => file.endsWith(".glb"))
  : [];
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __PLAYER_CAR__:JSON.stringify(existsSync("public/models/cars/player-car.glb")),
    __BENGALURU_MODELS__: JSON.stringify(bengaluruModels),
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
