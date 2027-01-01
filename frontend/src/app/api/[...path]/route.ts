import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

function corsHeaders(req: NextRequest): Headers {
  const origin = req.headers.get("origin") || "*";
  const h = new Headers();
  h.set("access-control-allow-origin", origin);
  h.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  h.set("access-control-allow-headers", "Content-Type, Authorization, Accept, X-Studio-Passcode");
  h.set("access-control-allow-credentials", "true");
  h.set("vary", "Origin");
  return h;
}

export async function OPTIONS(req: NextRequest) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

async function proxyRequest(
  req: NextRequest,
  context: { params: { path: string[] } }
): Promise<Response> {
  const backendBase =
    process.env.BACKEND_URL || process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
  const subPath = (context.params.path || []).join("/");
  const search = req.nextUrl.search || "";
  const targetUrl = `${backendBase}/api/${subPath}${search}`;

  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const accept = req.headers.get("accept");
  if (accept) headers.set("accept", accept);
  const passcode = req.headers.get("x-studio-passcode");
  if (passcode) headers.set("x-studio-passcode", passcode);

  const method = req.method;
  const init: RequestInit = {
    method,
    headers,
    cache: "no-store",
  };

  if (method !== "GET" && method !== "HEAD") {
    init.body = await req.arrayBuffer();
  }

  const respHeaders = corsHeaders(req);

  try {
    const upstream = await fetch(targetUrl, init);
    const upContentType = upstream.headers.get("content-type");
    if (upContentType) respHeaders.set("content-type", upContentType);
    const upCache = upstream.headers.get("cache-control");
    if (upCache) respHeaders.set("cache-control", upCache);

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: respHeaders,
    });
  } catch {
    respHeaders.set("content-type", "application/json");
    return new Response(
      JSON.stringify({ detail: "Local backend offline", offline: true }),
      { status: 503, headers: respHeaders }
    );
  }
}

export async function GET(req: NextRequest, ctx: { params: { path: string[] } }) {
  return proxyRequest(req, ctx);
}
export async function POST(req: NextRequest, ctx: { params: { path: string[] } }) {
  return proxyRequest(req, ctx);
}
export async function PUT(req: NextRequest, ctx: { params: { path: string[] } }) {
  return proxyRequest(req, ctx);
}
export async function PATCH(req: NextRequest, ctx: { params: { path: string[] } }) {
  return proxyRequest(req, ctx);
}
export async function DELETE(req: NextRequest, ctx: { params: { path: string[] } }) {
  return proxyRequest(req, ctx);
}
