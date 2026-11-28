"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useLanguage } from "../hooks/useLanguage";
import { NormTranslation } from "./norm-translation";

interface NormViewerProps {
  normId: string;
  lawKey: string;
  title: string;
  content: string;
}

export default function NormViewer({ normId, title, content }: NormViewerProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="premium-card overflow-hidden mb-6 group/norm border-white/5 bg-zinc-950/20 edge-glow-electric">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-8 text-left hover:bg-white/[0.01] transition-all duration-500 relative"
      >
        <div className="flex-1">
          <span className="text-accent-gold-body font-black mr-6 text-xs tracking-[0.3em] uppercase opacity-60">
            {t("norm.section", { id: normId })}
          </span>
          <span className="font-serif font-bold text-white text-xl tracking-tight">
            {title}
          </span>
        </div>
        <div className="flex items-center gap-6">
          <div
            className={`p-2 transition-transform duration-500 ${expanded ? "rotate-180" : ""}`}
          >
            <ChevronDown className="w-5 h-5 text-zinc-700 group-hover/norm:text-accent-gold-bright transition-colors" />
          </div>
        </div>
      </button>

      {expanded && (
        <div className="p-8 pt-0 animate-in slide-in-from-top-4 duration-500">
          <div className="h-px w-full bg-white/5 mb-8" />
          <div className="legal-text whitespace-pre-wrap bg-white/[0.01] p-10 border border-white/5 relative">
            <p className="mb-6 text-xs font-black uppercase tracking-widest text-zinc-600">
              {t("norm.german_original")}
            </p>
            <p className="text-zinc-500 font-serif italic leading-relaxed">
              {content}
            </p>
          </div>
          <NormTranslation
            text={content}
            sourceLang="de"
            label="Translate paragraph"
          />
        </div>
      )}
    </div>
  );
}
