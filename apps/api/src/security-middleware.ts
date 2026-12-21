import type { NextFunction, Request, Response } from "express";

type RateBucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, RateBucket>();
const maxBuckets = 10_000;
let requestCount = 0;

export function createRateLimit(options: { windowMs: number; limit: number; name: string }) {
  return (request: Request, response: Response, next: NextFunction) => {
    const now = Date.now();
    const key = `${options.name}:${request.ip || request.socket.remoteAddress || "unknown"}`;
    const current = buckets.get(key);
    requestCount += 1;
    if (requestCount % 256 === 0) {
      for (const [bucketKey, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(bucketKey);
      }
    }

    if (!current || current.resetAt <= now) {
      if (buckets.size >= maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (current.count >= options.limit) {
      response.setHeader("Retry-After", Math.ceil((current.resetAt - now) / 1000));
      response.status(429).json({ error: "Too many requests. Please try again later." });
      return;
    }

    current.count += 1;
    next();
  };
}

export function createConcurrencyLimit(limit: number) {
  let activeRequests = 0;

  return (_request: Request, response: Response, next: NextFunction) => {
    if (activeRequests >= limit) {
      response.setHeader("Retry-After", "5");
      response.status(503).json({ error: "Image processing is busy. Please try again shortly." });
      return;
    }

    activeRequests += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      activeRequests -= 1;
    };
    response.once("finish", release);
    response.once("close", release);
    next();
  };
}

export function logRequest(request: Request, response: Response, next: NextFunction) {
  const startedAt = process.hrtime.bigint();
  response.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    console.info(JSON.stringify({
      event: "http_request",
      method: request.method,
      path: request.path,
      status: response.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      ip: request.ip,
      timestamp: new Date().toISOString(),
    }));
  });
  next();
}
