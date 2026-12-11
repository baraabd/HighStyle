import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const supportedLocales = ["en", "es", "fr", "pt", "ar", "sv"];
export function proxy(request: NextRequest) {
  const { pathname, search, origin } = request.nextUrl;
  // API and image rewrites are infrastructure, not localized HTML pages.
  if (/^\/(?:api|uploads|assets|public|i18n|_next)(?:\/|$)/.test(pathname) || pathname === "/favicon.ico") return NextResponse.next();
  const locale = pathname.split("/")[1];
  if (!supportedLocales.includes(locale)) return NextResponse.redirect(`${origin}/en${pathname}${search}`);
  return NextResponse.next();
}
export const config = {
  matcher: ["/((?!api(?:/|$)|uploads(?:/|$)|assets(?:/|$)|public(?:/|$)|i18n(?:/|$)|_next(?:/|$)|favicon.ico$).*)"],
};
