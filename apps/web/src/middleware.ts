import { NextResponse, type NextRequest } from "next/server";

/**
 * ADMIN_PATH rewrite  -  unlisted UI path without relying on obscurity alone.
 * /api/admin/* stays role-gated via requireAdminRequest.
 */
export function middleware(request: NextRequest) {
  const adminPath = normalizeAdminPath(process.env.ADMIN_PATH);
  const { pathname } = request.nextUrl;

  if (adminPath === "/admin") {
    return NextResponse.next();
  }

  // Custom path: rewrite to internal /admin; hide the default URL.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return new NextResponse("Not Found", { status: 404 });
  }

  if (pathname === adminPath || pathname.startsWith(`${adminPath}/`)) {
    const url = request.nextUrl.clone();
    url.pathname = pathname === adminPath ? "/admin" : `/admin${pathname.slice(adminPath.length)}`;
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

function normalizeAdminPath(raw: string | undefined): string {
  const value = (raw ?? "/admin").trim();
  if (!value || value === "/") return "/admin";
  const withSlash = value.startsWith("/") ? value : `/${value}`;
  return withSlash.replace(/\/+$/, "") || "/admin";
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/((?!_next/static|_next/image|favicon.ico|api/).*)"],
};
