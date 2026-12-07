"use client";

import React, { useState } from "react";
import { Wand2, Sparkles, Copy } from "lucide-react";
import ReportSection from "../ReportSection";
import { generateReportStream } from "../ui/api";
import { useToast } from "../../hooks/useToast";
import { buildExternalLlmPrompt } from "../../lib/llmExport";

interface ReportTabProps {
  chartData: any;
  selectedLanguage: string;
}

export default function ReportTab({ chartData, selectedLanguage }: ReportTabProps) {
  const [aiReport, setAiReport] = useState<string>("");
  const [reportLoading, setReportLoading] = useState(false);
  const { showToast } = useToast();

  const handleGenerateReport = async () => {
    if (!chartData || reportLoading) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      showToast(
        "You are offline. Built-in AI report requires internet — use Copy for Your Own AI instead.",
        "info",
      );
      return;
    }
    setReportLoading(true);
    setAiReport("");
    try {
      await generateReportStream(
        { ...chartData, language: selectedLanguage },
        (chunk) => setAiReport((prev) => prev + chunk),
        () => setReportLoading(false),
        (err) => {
          showToast(err || "Celestial alignment failed. Please try again.", "error");
          setReportLoading(false);
        },
      );
    } catch (e: any) {
      showToast(e?.message || "Celestial alignment failed. Please try again.", "error");
      setReportLoading(false);
    }
  };

  return (
    <div className="animate-fadeIn">
      {!aiReport && !reportLoading ? (
        <div className="text-center py-12 glass-parchment rounded-3xl border-dashed border-2 border-primary/30 max-w-4xl mx-auto">
          <Wand2 className="w-12 h-12 text-primary/40 mx-auto mb-4 animate-pulse" />
          <h3 className="text-2xl font-heading text-primary gold-glow mb-4">
            Deep Cosmic Analysis
          </h3>
          <p className="max-w-md mx-auto text-muted-foreground font-serif italic mb-8 px-4 leading-relaxed text-sm">
            Generate a comprehensive AI-powered report based on Sanatan Jyotish guidelines,
            outlining past life karma, health indications, dasha timings, and deep psychological
            self-awareness.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 px-4">
            <button
              type="button"
              onClick={handleGenerateReport}
              className="px-8 py-4 bg-primary text-primary-foreground font-heading rounded-full shadow-lg hover:shadow-primary/30 hover:scale-[1.03] active:scale-[0.97] transition-all flex items-center gap-3 cursor-pointer text-sm"
            >
              Generate Full Report <Sparkles className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(buildExternalLlmPrompt(chartData));
                  showToast("Full report prompt copied for ChatGPT, Claude, or Gemini.", "success");
                } catch {
                  showToast("Could not copy to clipboard.", "error");
                }
              }}
              className="px-5 py-4 bg-card/60 border border-primary/30 text-primary font-heading rounded-full hover:bg-primary/10 transition-all flex items-center gap-2 cursor-pointer text-xs"
            >
              <Copy className="w-4 h-4" /> Copy for Your Own AI
            </button>
          </div>
        </div>
      ) : (
        <ReportSection report={aiReport} isStreaming={reportLoading} />
      )}
    </div>
  );
}
