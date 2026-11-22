import { NextRequest, NextResponse } from "next/server";
import {
  allowedOrigin,
  backendOrigin,
  publicOrigin,
  sessionToken,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

// Routes reached without a session. Their cookies are passed through, and
// whatever the API sets (session, OAuth state) and redirects to comes back.
const publicRoutes: Record<string, string> = {
  "auth/google": "GET",
  "auth/google/callback": "GET",
  login: "POST",
  logout: "POST",
  health: "GET",
};

async function handle(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const route = path.join("/");
  const fail = (error: string, status: number) =>
    NextResponse.json(
      { error },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  if (path.some((part) => !/^[a-zA-Z0-9_-]+$/.test(part)))
    return fail("Not found", 404);
  // Writes must come from this site: the configured origin, or the address
  // the visitor is actually using (127.0.0.1 and localhost both work locally).
  const origin = request.headers.get("origin");
  const sameSite = (value: string | null) =>
    allowedOrigin(value) || value === request.nextUrl.origin;
  if (origin && !sameSite(origin))
    return fail("Request origin is not allowed.", 403);
  if (!["GET", "HEAD"].includes(request.method) && !sameSite(origin))
    return fail("Request origin is not allowed.", 403);
  const publicMethod = publicRoutes[route];
  if (publicMethod && request.method !== publicMethod)
    return fail("Method not allowed", 405);

  const token = sessionToken(request.cookies);
  if (!publicMethod && !token) return fail("Sign in to continue", 401);
  const headers = new Headers({ Origin: publicOrigin });
  // The backend validates the opaque session against the database every time.
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (publicMethod) headers.set("Cookie", request.headers.get("cookie") ?? "");
  for (const name of ["content-type", "cache-control", "pragma"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const hasBody = !["GET", "HEAD"].includes(request.method);
  let response: Response;
  try {
    response = await fetch(
      `${backendOrigin}/api/v1/${route}${request.nextUrl.search}`,
      {
        method: request.method,
        headers,
        body: hasBody ? await request.arrayBuffer() : undefined,
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(30000),
      },
    );
  } catch {
    return fail("The TaskBoard API is unavailable. Please try again.", 503);
  }
  const outgoing = new NextResponse(response.body, {
    status: response.status,
    headers: {
      "Content-Type":
        response.headers.get("content-type") ?? "application/json",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
  const location = response.headers.get("location");
  if (location) outgoing.headers.set("Location", location);
  for (const cookie of response.headers.getSetCookie())
    outgoing.headers.append("Set-Cookie", cookie);
  return outgoing;
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
