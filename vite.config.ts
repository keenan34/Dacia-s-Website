/// <reference types="vitest/config" />
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function localApiDevPlugin(): Plugin {
  return {
    name: "local-nba-api-dev",
    configureServer(server) {
      server.middlewares.use("/api/nba/slate", async (req, res) => {
        try {
          const mod = (await server.ssrLoadModule("/api/nba/slate.ts")) as {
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
