/// <reference types="vitest/config" />
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function localApiDevPlugin(): Plugin {
  return {
    name: "local-nba-api-dev",
    configureServer(server) {
      for (const route of [
        { path: "/api/nba/slate", modPath: "/api/nba/slate.ts" },
        { path: "/api/nba/defense", modPath: "/api/nba/defense.ts" },
        { path: "/api/nba/h2h", modPath: "/api/nba/h2h.ts" },
        { path: "/api/nba/snapshot", modPath: "/api/nba/snapshot.ts" },
        { path: "/api/nba/recap", modPath: "/api/nba/recap.ts" },
      ]) {
        server.middlewares.use(route.path, async (req, res) => {
          try {
            const mod = (await server.ssrLoadModule(route.modPath)) as {
              default: (r: typeof req, s: typeof res) => Promise<void>;
            };
            await mod.default(req, res);
          } catch (err) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                error:
                  err instanceof Error ? err.message : "Local NBA API failed",
              }),
            );
          }
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApiDevPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
  },
});
