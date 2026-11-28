import type { NextResponse } from "next/server";
import { errorResponse } from "./api-utils";
import { isMvpFeatureEnabled, type MvpFeature } from "./mvp";

const DORMANT_PREFIXES: ReadonlyArray<{ prefix: string; feature: MvpFeature }> = [
  { prefix: "/api/chat", feature: "chat" },
  { prefix: "/api/guidance", feature: "guidance" },
  { prefix: "/api/explain", feature: "chat" },
];

export function disabledFeatureResponse(feature: MvpFeature): NextResponse {
  return errorResponse(
    "FEATURE_DISABLED",
    `${feature} is not available in this MVP showcase`,
    404,
  );
}

export function isDisabledApiFeature(pathname: string): boolean {
  return DORMANT_PREFIXES.some(
    ({ prefix, feature }) =>
      pathname.startsWith(prefix) && !isMvpFeatureEnabled(feature),
  );
}

/** Returns a response when the route must be gated, otherwise null. */
export function gateApiFeature(pathname: string): NextResponse | null {
  const match = DORMANT_PREFIXES.find(({ prefix }) => pathname.startsWith(prefix));
  if (!match || isMvpFeatureEnabled(match.feature)) return null;
  return disabledFeatureResponse(match.feature);
}

/** Import this in a route handler that must not be reachable in the MVP. */
export function unusedRouteGuard(feature: MvpFeature): NextResponse | null {
  if (isMvpFeatureEnabled(feature)) return null;
  return disabledFeatureResponse(feature);
}
