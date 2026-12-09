import { NextResponse } from "next/server";
import { auth } from "@/server/auth/auth";

/**
 * Sends signed-out visitors to /login. Convenience only, not authorization:
 * every Server Action and Route Handler still calls requireRole()/requireSelfOrRole().
 * The reverse redirect (signed in, on /login) lives in the login page, which can check the database:
 * a cookie alone may belong to a former employee.
 */
export default auth((req) => {
  if (!req.auth && req.nextUrl.pathname !== "/login") {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }
});

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:png|svg|ico|webp)$).*)"],
};
