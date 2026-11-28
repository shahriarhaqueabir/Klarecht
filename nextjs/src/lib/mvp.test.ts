import { describe, expect, it } from "vitest";
import { MVP_FLAGS, isMvpFeatureEnabled, assertMvpFeatureEnabled } from "./mvp";

describe("MVP flags", () => {
  it("disables chat and guidance in the showcase build", () => {
    expect(MVP_FLAGS).toEqual({ chat: false, guidance: false } as const);
    expect(isMvpFeatureEnabled("chat")).toBe(false);
    expect(isMvpFeatureEnabled("guidance")).toBe(false);
  });

  it("throws for a disabled feature", () => {
    expect(() => assertMvpFeatureEnabled("chat")).toThrow(
      "chat is disabled in the MVP showcase",
    );
  });
});
