import { existsSync, readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
const bengaluruModelsDirectory = "public/models/bengaluru";
const bengaluruModels = existsSync(bengaluruModelsDirectory)
  ? readdirSync(bengaluruModelsDirectory).filter((file) =>
      file.endsWith(".glb"),
    )
  : [];
const pbrManifest = "public/textures/pbr/manifest.json";
function installedAssets() {
  try {
    const { files } = JSON.parse(readFileSync(pbrManifest, "utf8"));
    return Object.keys(files).filter((path) => existsSync("public/" + path));
  } catch {
    return [];
  }
}
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.endsWith("/three/build/three.core.js")) return "three-core";
          if (id.endsWith("/three/build/three.module.js"))
            return "three-renderer";
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id))
            return "react";
        },
      },
    },
  },
  plugins: [react(), tailwindcss()],
  define: {
    __PBR_FILES__: JSON.stringify(installedAssets()),
    __CAR_FILES__: JSON.stringify(
      existsSync("public/models/cars") ? readdirSync("public/models/cars") : [],
    ),
    __PLAYER_CAR__: JSON.stringify(
      existsSync("public/models/cars/player-car.glb"),
    ),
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
