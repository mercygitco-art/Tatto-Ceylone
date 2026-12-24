import { NextRequest, NextResponse } from "next/server";

async function proxyAdminRequest(request: NextRequest) {
  const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
  if (!apiUrl) {
    return NextResponse.json(
      { error: "The gallery admin API is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const upstreamPath = request.nextUrl.pathname.replace(/^\/admin\/api/, "/api/admin");
  const target = new URL(`${upstreamPath}${request.nextUrl.search}`, apiUrl);
  const headers = new Headers();
  for (const name of ["accept", "cf-access-jwt-assertion", "content-type", "origin"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  let body: ArrayBuffer | undefined;
  if (request.method !== "GET" && request.method !== "HEAD") {
    body = await request.arrayBuffer();
  }

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
    });
    const responseHeaders = new Headers({
      "Cache-Control": "no-store",
    });
    const contentType = upstream.headers.get("content-type");
    if (contentType) responseHeaders.set("Content-Type", contentType);

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error("Could not reach the gallery admin API.", error);
    return NextResponse.json(
      { error: "The gallery admin API is unavailable." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export const GET = proxyAdminRequest;
export const POST = proxyAdminRequest;
export const DELETE = proxyAdminRequest;
