export type ModelRole = "translate" | "embed";

export interface ExpectedModel {
  id: string;
  role: ModelRole;
  name: string;
  filename: string;
  sizeBytes: number;
  sha256: string;
  sourceUrl: string;
  license: string;
}

/**
 * The only two models the MVP understands. Placement is manual and guided;
 * the app never downloads or bundles either file.
 */
export const EXPECTED_MODELS: ExpectedModel[] = [
  {
    id: "hy-mt3",
    role: "translate",
    name: "Hy-MT3 1.8B Q4_K_M",
    filename: "Hy-MT3-1.8B-Q4_K_M.gguf",
    sizeBytes: 1348432160,
    sha256: "bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942",
    sourceUrl: "https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF",
    license: "apache-2.0",
  },
  {
    id: "nomic-embed",
    role: "embed",
    name: "Nomic Embed Text v1.5 Q4_K_M",
    filename: "nomic-embed-text-v1.5.Q4_K_M.gguf",
    sizeBytes: 84106624,
    sha256: "d4e388894e09cf3816e8b0896d81d265b55e7a9fff9ab03fe8bf4ef5e11295ac",
    sourceUrl: "https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF",
    license: "apache-2.0",
  },
];

export function findExpectedModel(filename: string): ExpectedModel | null {
  const lower = filename.toLowerCase();
  return (
    EXPECTED_MODELS.find((model) => model.filename.toLowerCase() === lower) ?? null
  );
}

export function validateModelFile(
  model: ExpectedModel,
  sizeBytes: number,
  sha256: string,
): { ok: true } | { ok: false; reason: "size" | "sha256" } {
  if (sizeBytes !== model.sizeBytes) return { ok: false, reason: "size" };
  if (sha256.toLowerCase() !== model.sha256.toLowerCase()) {
    return { ok: false, reason: "sha256" };
  }
  return { ok: true };
}
