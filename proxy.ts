import { NextResponse } from "next/server";
import { auth } from "@/server/auth/auth";

/**
 * Sends signed-out visitors to /login. Convenience only, not authorization:
 * every Server Action and Route Handler still calls requireRole()/requireSelfOrRole().
 */
export default auth((req) => {
  const onLogin = req.nextUrl.pathname === "/login";
  if (!req.auth && !onLogin) return NextResponse.redirect(new URL("/login", req.nextUrl));
  if (req.auth && onLogin) return NextResponse.redirect(new URL("/", req.nextUrl));
});

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|webp)$).*)"],
};
