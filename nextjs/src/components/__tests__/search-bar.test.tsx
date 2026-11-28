import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockPush = vi.fn();
const mockFetch = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
}));

import SearchBar from "../search-bar";

beforeEach(() => {
  mockPush.mockClear();
  mockFetch.mockReset();
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({ semantic: { available: false } }),
  } as never);
  vi.stubGlobal("fetch", mockFetch);
});

describe("SearchBar", () => {
  it("renders search input with aria-label", () => {
    render(<SearchBar />);
    const input = screen.getByLabelText(/Search laws/i);
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue("");
  });

  it("submitting with query navigates to /search?q=... in search mode", async () => {
    const user = userEvent.setup();
    render(<SearchBar />);

    const input = screen.getByLabelText(/Search laws/i);
    await user.type(input, "BGB § 823");
    await user.type(input, "{Enter}");

    expect(mockPush).toHaveBeenCalledWith(
      "/search?q=" + encodeURIComponent("BGB § 823"),
    );
  });

  it("submitting with query navigates to /chat?q=... in analyze mode", async () => {
    const user = userEvent.setup();
    render(<SearchBar />);

    // Switch to AI Analysis mode
    const analyzeBtn = screen.getByText(/AI Analysis/i);
    await user.click(analyzeBtn);

    const input = screen.getByLabelText(/Search laws/i);
    await user.type(input, "Kündigung");
    await user.type(input, "{Enter}");

    expect(mockPush).toHaveBeenCalledWith(
      "/chat?q=" + encodeURIComponent("Kündigung"),
    );
  });

  it("submitting with empty query does not navigate", async () => {
    const user = userEvent.setup();
    render(<SearchBar />);

    const input = screen.getByLabelText(/Search laws/i);
    // Submit without typing anything
    await user.type(input, "{Enter}");

    expect(mockPush).not.toHaveBeenCalled();
  });

  it("input value updates onChange", async () => {
    const user = userEvent.setup();
    render(<SearchBar />);

    const input = screen.getByLabelText(/Search laws/i);
    await user.type(input, "Mietrecht");

    expect(input).toHaveValue("Mietrecht");
  });

  it("renders with initial value", () => {
    render(<SearchBar initialValue="StGB" />);
    const input = screen.getByLabelText(/Search laws/i);
    expect(input).toHaveValue("StGB");
  });

  it("renders a visible semantic search toggle", () => {
    render(<SearchBar />);
    expect(screen.getByLabelText("Semantic search (vector)")).toBeInTheDocument();
  });

  it("shows the exact disabled note when semantic search is on without the embedding GGUF", async () => {
    const user = userEvent.setup();
    render(<SearchBar />);
    await user.click(screen.getByLabelText("Semantic search (vector)"));
    expect(screen.getByText("install nomic-embed GGUF to enable")).toBeInTheDocument();
  });

  it("does not show the disabled note when the embedding GGUF is available", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ semantic: { available: true } }),
    } as never);
    const user = userEvent.setup();
    render(<SearchBar />);
    await user.click(screen.getByLabelText("Semantic search (vector)"));
    expect(screen.queryByText("install nomic-embed GGUF to enable")).toBeNull();
  });

  it("adds semantic=true to the search URL when the toggle is on", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ semantic: { available: true } }),
    } as never);
    const user = userEvent.setup();
    render(<SearchBar />);
    await user.click(screen.getByLabelText("Semantic search (vector)"));
    const input = screen.getByLabelText(/Search laws/i);
    await user.type(input, "Mietrecht");
    await user.type(input, "{Enter}");
    expect(mockPush).toHaveBeenCalledWith(
      "/search?q=" + encodeURIComponent("Mietrecht") + "&semantic=true",
    );
  });
});
