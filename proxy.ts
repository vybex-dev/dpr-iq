import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow public paths and tokenized shared report links
  if (
    PUBLIC_PATHS.some((p) => pathname.startsWith(p)) ||
    (pathname.startsWith("/reports/") && request.nextUrl.searchParams.has("token"))
  ) {
    return NextResponse.next();
  }

  // Check for Firebase auth session cookie
  const session = request.cookies.get("__session")?.value;

  if (!session && !pathname.startsWith("/login")) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api).*)"],
};
