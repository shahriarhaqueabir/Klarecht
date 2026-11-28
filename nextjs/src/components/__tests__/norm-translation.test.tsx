import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { NormTranslation } from "../norm-translation";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

describe("NormTranslation", () => {
  it("is collapsed by default and only fetches on demand", () => {
    render(<NormTranslation text="§ 823 BGB" sourceLang="de" />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /translate/i })).toBeTruthy();
  });

  it("shows original and translation side by side after success", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ translation: "Section 823 BGB", source: "node-llama-cpp" }),
    });
    render(<NormTranslation text="§ 823 BGB" sourceLang="de" />);
    fireEvent.click(screen.getByRole("button", { name: /translate/i }));
    await waitFor(() => expect(screen.getByText("Section 823 BGB")).toBeTruthy());
    expect(screen.getByText("§ 823 BGB")).toBeTruthy();
  });

  it("shows the original plus a clear error when translation is unavailable", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ translation: "§ 823 BGB", available: false, error: "translation timed out" }),
    });
    render(<NormTranslation text="§ 823 BGB" sourceLang="de" />);
    fireEvent.click(screen.getByRole("button", { name: /translate/i }));
    await waitFor(() => expect(screen.getByText(/translation timed out/)).toBeTruthy());
    expect(screen.getByText("§ 823 BGB")).toBeTruthy();
  });
});
