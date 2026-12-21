import { NextRequest, NextResponse } from "next/server";

// Simple per-instance sliding-window firewall for /api/* routes.
// For multi-region serverless production, pair with Vercel WAF / Cloud Armor + Upstash Redis.
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 12;

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

function clientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || req.ip || "local";
}

function isAllowedOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin / server-to-server CLI
  try {
    const originHost = new URL(origin).host;
    const reqHost = req.headers.get("host") || req.nextUrl.host;
    return originHost === reqHost;
  } catch {
    return false;
  }
}

export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) {
    // Block cross-origin CSRF POSTs to clinic API routes
    if (req.method !== "GET" && req.method !== "HEAD" && !isAllowedOrigin(req)) {
      return NextResponse.json(
        { error: "Blocked by origin policy." },
        { status: 403 }
      );
    }

    const key = `${clientKey(req)}:${req.nextUrl.pathname}`;
    const now = Date.now();
    const bucket = buckets.get(key);

    if (!bucket || now > bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    } else if (bucket.count >= MAX_REQUESTS_PER_WINDOW) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      return NextResponse.json(
        { error: "Too many requests. Please wait a moment and try again." },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfter) },
        }
      );
    } else {
      bucket.count += 1;
    }

    // Light cleanup so memory stays bounded
    if (buckets.size > 500) {
      buckets.forEach((b, k) => {
        if (now > b.resetAt) buckets.delete(k);
      });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
