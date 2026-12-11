import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { handleAiRequest } from "./server/aiHandler.js";
import { handleMediaCleanup, handleMediaUrls } from "./server/mediaCleanup.js";

function aiDevApi() {
  return {
    name: "ai-dev-api",
    configureServer(server) {
      server.middlewares.use("/api/ai", (req, res, next) => {
        if (req.method === "OPTIONS") {
          res.statusCode = 204;
          res.end();
          return;
        }
        handleAiRequest(req, res).catch((err) => next(err));
      });
      server.middlewares.use("/api/media-cleanup", (req, res, next) => {
        handleMediaCleanup(req, res).catch((err) => next(err));
      });
      server.middlewares.use("/api/media-urls", (req, res, next) => {
        handleMediaUrls(req, res).catch((err) => next(err));
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || env.OPENAI_API_KEY;
  process.env.OPENAI_MODEL = process.env.OPENAI_MODEL || env.OPENAI_MODEL;
  process.env.VITE_SUPABASE_URL = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY =
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  return {
  plugins: [react(), tailwindcss(), aiDevApi()],
  base: "/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    modulePreload: false,
  },
  server: { port: 5173, open: true },
  preview: { port: 4173 },
};
});
