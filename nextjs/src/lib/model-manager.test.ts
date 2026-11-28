import { describe, expect, it } from "vitest";
import {
  EXPECTED_MODELS,
  findExpectedModel,
  validateModelFile,
} from "./model-manager";

const HY_MT3 = EXPECTED_MODELS.find((m) => m.id === "hy-mt3")!;
const NOMIC = EXPECTED_MODELS.find((m) => m.id === "nomic-embed")!;

describe("MVP model catalog", () => {
  it("contains exactly the two MVP models", () => {
    expect(EXPECTED_MODELS.map((m) => m.id)).toEqual(["hy-mt3", "nomic-embed"]);
  });

  it("uses the verified Hy-MT3 filename, size, and sha256", () => {
    expect(HY_MT3.filename).toBe("Hy-MT3-1.8B-Q4_K_M.gguf");
    expect(HY_MT3.sizeBytes).toBe(1348432160);
    expect(HY_MT3.sha256).toBe(
      "bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942",
    );
    expect(HY_MT3.role).toBe("translate");
  });

  it("uses the verified nomic filename, size, and sha256", () => {
    expect(NOMIC.filename).toBe("nomic-embed-text-v1.5.Q4_K_M.gguf");
    expect(NOMIC.sizeBytes).toBe(84106624);
    expect(NOMIC.sha256).toBe(
      "d4e388894e09cf3816e8b0896d81d265b55e7a9fff9ab03fe8bf4ef5e11295ac",
    );
    expect(NOMIC.role).toBe("embed");
  });

  it("accepts a matching file and rejects size and hash mismatches", () => {
    expect(
      validateModelFile(HY_MT3, HY_MT3.sizeBytes, HY_MT3.sha256),
    ).toEqual({ ok: true });
    expect(validateModelFile(HY_MT3, 123, HY_MT3.sha256)).toEqual({
      ok: false,
      reason: "size",
    });
    expect(validateModelFile(HY_MT3, HY_MT3.sizeBytes, "bad")).toEqual({
      ok: false,
      reason: "sha256",
    });
  });

  it("finds a model by filename case-insensitively", () => {
    expect(findExpectedModel("hy-mt3-1.8b-q4_k_m.gguf")?.id).toBe("hy-mt3");
  });
});
