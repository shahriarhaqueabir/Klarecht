import { NextResponse, type NextRequest } from "next/server";
import { isMvpFeatureEnabled, type MvpFeature } from "./lib/mvp";

const DORMANT_PAGE_PREFIXES: ReadonlyArray<{ prefix: string; feature: MvpFeature }> = [
  { prefix: "/chat", feature: "chat" },
  { prefix: "/guidance", feature: "guidance" },
];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const dormant = DORMANT_PAGE_PREFIXES.some(
    ({ prefix, feature }) =>
      (pathname === prefix || pathname.startsWith(`${prefix}/`)) &&
      !isMvpFeatureEnabled(feature),
  );

  if (dormant) {
    return new NextResponse("Not Found", { status: 404 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/chat/:path*", "/guidance/:path*"],
};
