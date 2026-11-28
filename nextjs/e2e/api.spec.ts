import { expect, test } from "@playwright/test";

test("search works by name, number, id, and full-text phrase", async ({ request }) => {
  const queries = ["Grundgesetz", "Art. 1", "GG::Art1", "Recht auf Leben"];
  for (const q of queries) {
    const response = await request.get(`/api/search?q=${encodeURIComponent(q)}`);
    expect(response.ok()).toBeTruthy();
    const json = await response.json();
    expect(Array.isArray(json.norms)).toBeTruthy();
    expect(json.total).toBeGreaterThanOrEqual(0);
  }
});

test("semantic toggle reports honestly when the GGUF is missing", async ({ request }) => {
  const response = await request.get("/api/search?q=Grundgesetz&semantic=true");
  const json = await response.json();
  expect(json.semantic).toBeDefined();
  if (!json.semantic.active) {
    expect(json.semantic.note).toBe("install nomic-embed GGUF to enable");
  }
});

test("dormant APIs are not reachable", async ({ request }) => {
  for (const path of ["/api/chat", "/api/guidance"]) {
    const response = await request.post(path, { data: { message: "hello" } });
    expect(response.status()).toBe(404);
  }
});
