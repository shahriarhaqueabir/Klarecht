import { describe, expect, it } from "vitest";
import { disabledFeatureResponse, isDisabledApiFeature } from "./mvp-route";

describe("dormant API gate", () => {
  it("returns a 404-shaped error for a disabled feature", () => {
    const response = disabledFeatureResponse("chat");
    expect(response.status).toBe(404);
  });

  it("recognises only dormant features", () => {
    expect(isDisabledApiFeature("/api/chat")).toBe(true);
    expect(isDisabledApiFeature("/api/guidance")).toBe(true);
    expect(isDisabledApiFeature("/api/search")).toBe(false);
    expect(isDisabledApiFeature("/api/translate")).toBe(false);
  });
});
