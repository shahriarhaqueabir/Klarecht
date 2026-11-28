"use client";

import { useState, useEffect, useCallback } from "react";
import { useChat } from "../components/chat-context";

//  Types

export interface ServiceStatus {
  label: string;
  status: "ok" | "warn" | "error" | "unknown";
  message: string;
}

export interface SystemStatus {
  /** Overall worst status across all services */
  overall: "ok" | "warn" | "error" | "unknown";
  /** Per-service statuses */
  services: ServiceStatus[];
  /** Current mode */
  mode: string;
  /** Timestamp of last check */
  lastChecked: string;
}

interface Capabilities {
  search?: { available?: boolean };
  translation?: { available?: boolean };
  semantic?: { available?: boolean };
}

//  Hook

export function useSystemStatus(): SystemStatus {
  const { mode } = useChat();

  const [lastChecked, setLastChecked] = useState<string>(
    new Date().toISOString(),
  );
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [dbStatus, setDbStatus] = useState<{
    laws: number;
    norms: number;
    embeddings: number;
  } | null>(null);

  const checkCapabilities = useCallback(async () => {
    try {
      const res = await fetch("/api/capabilities", {
        signal: AbortSignal.timeout(3000),
      });
      setCapabilities(res.ok ? await res.json() : null);
    } catch {
      setCapabilities(null);
    }
  }, []);

  const checkDb = useCallback(async () => {
    try {
      const res = await fetch("/api/diagnostics", {
        signal: AbortSignal.timeout(5000),
      });
      const data = await res.json();
      setDbStatus(data.db || null);
    } catch {
      setDbStatus(null);
    }
  }, []);

  const runChecks = useCallback(() => {
    checkCapabilities();
    checkDb();
    setLastChecked(new Date().toISOString());
  }, [checkCapabilities, checkDb]);

  // Initial check + poll every 30s
  useEffect(() => {
    runChecks();
    const interval = setInterval(runChecks, 30000);
    return () => clearInterval(interval);
  }, [runChecks]);

  //  Build status object
  const services: ServiceStatus[] = [];

  // 1. SQLite Database
  services.push({
    label: "Database (SQLite)",
    status: dbStatus ? "ok" : "unknown",
    message: dbStatus
      ? `${dbStatus.laws} laws, ${dbStatus.norms} norms`
      : "Not checked",
  });

  // 2. Full-text search is always available offline
  services.push({
    label: "Search (FTS)",
    status: capabilities?.search?.available === false ? "error" : "ok",
    message: "Full-text index ready",
  });

  // 3. Semantic search needs a manually placed embedding model
  const semanticAvailable = capabilities?.semantic?.available === true;
  services.push({
    label: "Semantic",
    status:
      capabilities === null
        ? "unknown"
        : semanticAvailable
          ? "ok"
          : "warn",
    message: semanticAvailable
      ? "Vector search on"
      : "install nomic-embed GGUF to enable",
  });

  // 4. Translation needs a manually placed Hy-MT3 model
  const translationAvailable = capabilities?.translation?.available === true;
  services.push({
    label: "Translation",
    status:
      capabilities === null
        ? "unknown"
        : translationAvailable
          ? "ok"
          : "warn",
    message: translationAvailable
      ? "Hy-MT3 ready"
      : "Place Hy-MT3 GGUF to enable translation",
  });

  // Overall status = worst case
  const priority: Record<string, number> = {
    error: 0,
    warn: 1,
    unknown: 2,
    ok: 3,
  };
  const worst = services.reduce(
    (worst, s) =>
      (priority[s.status] || 0) < (priority[worst] || 3) ? s.status : worst,
    "ok" as ServiceStatus["status"],
  );

  return {
    overall: worst,
    services,
    mode,
    lastChecked,
  };
}
