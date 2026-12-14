import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { handleAiRequest } from "./server/aiHandler.js";
import { handleMediaCleanup, handleMediaUrls, readProjectServiceKey, serviceKeyKind } from "./server/mediaCleanup.js";

async function proxyMediaApi(origin, apiPath, req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const headers = { "content-type": req.headers["content-type"] || "application/json" };
  if (req.headers.authorization) headers.authorization = req.headers.authorization;
  const upstream = await fetch(new URL(apiPath, origin), {
    method: req.method,
    headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks),
  });
  res.statusCode = upstream.status;
  const type = upstream.headers.get("content-type");
  if (type) res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-store");
  res.end(Buffer.from(await upstream.arrayBuffer()));
}

function usableSecret(value) {
  const text = String(value || "").trim();
  return text && text !== "undefined" && text !== "null" ? text : "";
}

function aiDevApi() {
  return {
    name: "ai-dev-api",
    configureServer(server) {
      // 개발 서버에서만 동작합니다. 운영 빌드와 Vercel 함수에는 포함되지 않습니다.
      const serviceKey = readProjectServiceKey(process.cwd());
      process.env.SUPABASE_SERVICE_ROLE_KEY = serviceKey;
      const origin = process.env.MEDIA_API_ORIGIN || "https://gachon-g-archive.vercel.app";
      const localAiKey = usableSecret(process.env.OPENAI_API_KEY);
      console.info("[media-urls]", serviceKey ? "local-file" : "proxy", serviceKeyKind(serviceKey));
      console.info("[ai]", localAiKey ? "local-key" : "proxy");
      server.middlewares.use("/api/ai", (req, res, next) => {
        if (!localAiKey) return proxyMediaApi(origin, "/api/ai", req, res).catch(next);
        if (req.method === "OPTIONS") {
          res.statusCode = 204;
          res.end();
          return;
        }
        handleAiRequest(req, res).catch((err) => next(err));
      });
      server.middlewares.use("/api/media-cleanup", (req, res, next) => {
        if (!serviceKey) return proxyMediaApi(origin, "/api/media-cleanup", req, res).catch(next);
        handleMediaCleanup(req, res).catch((err) => next(err));
      });
      server.middlewares.use("/api/media-urls", (req, res, next) => {
        if (!serviceKey) return proxyMediaApi(origin, "/api/media-urls", req, res).catch(next);
        handleMediaUrls(req, res).catch((err) => next(err));
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const openaiKey = usableSecret(process.env.OPENAI_API_KEY) || usableSecret(env.OPENAI_API_KEY);
  if (openaiKey) process.env.OPENAI_API_KEY = openaiKey;
  else delete process.env.OPENAI_API_KEY;
  const openaiModel = usableSecret(process.env.OPENAI_MODEL) || usableSecret(env.OPENAI_MODEL);
  if (openaiModel) process.env.OPENAI_MODEL = openaiModel;
  process.env.VITE_SUPABASE_URL = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY =
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = readProjectServiceKey(process.cwd());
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
