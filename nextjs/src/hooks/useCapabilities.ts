"use client";

import { useState, useEffect, useCallback } from "react";

export interface Capability {
  available: boolean;
  reason?: string;
}

export interface Capabilities {
  database: Capability;
  search: Capability;
  embeddings: Capability;
  chat: Capability;
  translation: Capability;
  guidance: Capability;
  models: {
    available: string[];
    chat: string | null;
    embed: string | null;
    translate: string | null;
  };
  overall: "full" | "degraded" | "offline";
}

const DEFAULT_CAPABILITIES: Capabilities = {
  database: { available: false },
  search: { available: false },
  embeddings: { available: false },
  chat: { available: false },
  translation: { available: false },
  guidance: { available: false },
  models: { available: [], chat: null, embed: null, translate: null },
  overall: "offline",
};

export function useCapabilities() {
  const [capabilities, setCapabilities] =
    useState<Capabilities>(DEFAULT_CAPABILITIES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/capabilities", {
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setCapabilities(data);
    } catch (e: any) {
      setError(e?.message || "Failed to check capabilities");
      setCapabilities(DEFAULT_CAPABILITIES);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 30000);
    return () => clearInterval(interval);
  }, [refresh]);

  return { capabilities, loading, error, refresh };
}