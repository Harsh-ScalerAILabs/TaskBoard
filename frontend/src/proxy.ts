import { NextRequest, NextResponse } from "next/server";
import { sessionCookie } from "@/lib/auth";

export function proxy(request: NextRequest) {
  // A navigation hint only: the API checks the session and the account's
  // access on every request.
  const response = request.cookies.get(sessionCookie)?.value
    ? NextResponse.next({ request })
    : NextResponse.redirect(new URL("/", request.nextUrl));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/admin/:path*", "/access"] };
