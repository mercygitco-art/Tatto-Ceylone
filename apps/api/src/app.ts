import cors from "cors";
import express from "express";
import helmet from "helmet";
import galleryRoutes from "./gallery-routes.js";
import { getGalleryStore } from "./gallery-store.js";
import { createRateLimit, logRequest } from "./security-middleware.js";

const allowedOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const app = express();
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
  throw new Error("TRUST_PROXY_HOPS must be an integer between 0 and 5.");
}

app.disable("x-powered-by");
app.set("trust proxy", trustProxyHops);
app.use(logRequest);
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
}));
app.use((_request, response, next) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error("Origin is not allowed."));
  },
  credentials: true,
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Cf-Access-Jwt-Assertion"],
}));
app.use(express.json({ limit: "1mb" }));
app.use("/api", createRateLimit({ windowMs: 60_000, limit: 120, name: "public" }));
app.use("/api/admin", createRateLimit({ windowMs: 60_000, limit: 30, name: "admin" }));

app.get("/api/health", async (_request, response) => {
  try {
    await getGalleryStore().list(1);
    response.json({ status: "ok", service: "tattoo-ceylon-api" });
  } catch (error) {
    console.error("API health check could not read gallery storage.", error);
    response.status(503).json({ status: "unavailable", service: "tattoo-ceylon-api" });
  }
});

app.use("/api", galleryRoutes);

app.use((_request, response) => {
  response.status(404).json({ error: "Not found" });
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error instanceof Error && error.message === "Origin is not allowed.") {
    response.status(403).json({ error: "Origin is not allowed." });
    return;
  }
  console.error("API request failed.", error);
  response.status(500).json({ error: "The request could not be completed." });
});
