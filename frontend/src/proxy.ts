import { NextRequest, NextResponse } from "next/server";
import { sessionCookie } from "@/lib/auth";

/** Set on the request (never trusted from the browser) when the home page is
 *  the first page after signing in, so the server renders the intro. */
const INTRO_HEADER = "x-taskboard-intro";

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/") {
    const headers = new Headers(request.headers);
    headers.delete(INTRO_HEADER);
    if (request.nextUrl.searchParams.has("signed_in"))
      headers.set(INTRO_HEADER, "1");
    return NextResponse.next({ request: { headers } });
  }
  // A navigation hint only: the API checks the session and the account's
  // access on every request.
  const response = request.cookies.get(sessionCookie)?.value
    ? NextResponse.next({ request })
    : NextResponse.redirect(new URL("/", request.nextUrl));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/", "/admin/:path*", "/access"] };
