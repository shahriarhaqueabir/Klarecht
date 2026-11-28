import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ getSequenceCalls: 0 }));

vi.mock("./model-manager", () => ({
  loadConfig: () => ({
    chatModelPath: null,
    embedModelPath: null,
    translateModelPath: process.cwd() + "/vitest.config.ts",
    modelsDir: process.cwd(),
    firstRunComplete: true,
  }),
  saveConfig: () => {},
}));

vi.mock("node-llama-cpp", () => ({
  getLlama: async () => ({
    loadModel: async () => ({
      createContext: async () => ({
        getSequence: () => {
          state.getSequenceCalls += 1;
          if (state.getSequenceCalls > 1) {
            throw new Error("No sequences left");
          }
          return { id: 1 };
        },
        dispose: async () => {},
      }),
      dispose: async () => {},
    }),
  }),
  LlamaChatSession: class {
    async prompt() {
      return "translated";
    }
  },
}));

import { translateWithLocalModel } from "./llm";

describe("sequential local translation", () => {
  it("reuses the single context sequence across translations", async () => {
    const first = await translateWithLocalModel("§ 1 BGB", "English");
    const second = await translateWithLocalModel("Art. 1 GG", "English");

    expect(first).toBe("translated");
    expect(second).toBe("translated");
    expect(state.getSequenceCalls).toBe(1);
  });
});
