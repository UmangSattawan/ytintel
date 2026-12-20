import React, { useState } from "react";
import { motion } from "motion/react";
import { Search, ArrowRight, Loader2, X, ClipboardPaste, Radio } from "lucide-react";

interface UrlInputBarProps {
  onExtract: (url: string) => void;
  isLoading: boolean;
  error: string | null;
  cooldownSeconds?: number;
  compact?: boolean;
}

const QUICK_EXAMPLES = [
  { id: "@MrBeast", label: "@MrBeast" },
  { id: "@CarryMinati", label: "@CarryMinati" },
  { id: "tg2MwT5FPdY", label: "CarryMinati Video" },
  { id: "dQw4w9WgXcQ", label: "Sample Video" },
];

export const UrlInputBar: React.FC<UrlInputBarProps> = ({
  onExtract,
  isLoading,
  error,
  cooldownSeconds = 0,
  compact = false,
}) => {
  const [inputValue, setInputValue] = useState("");

  const trimmed = inputValue.trim();
  const isChannelHint =
    trimmed.startsWith("@") ||
    trimmed.toLowerCase().includes("/@") ||
    trimmed.toLowerCase().includes("/channel/") ||
    trimmed.toLowerCase().includes("/c/") ||
    trimmed.toLowerCase().includes("/user/") ||
    /^UC[a-zA-Z0-9_-]{22}$/.test(trimmed);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (trimmed) {
      onExtract(trimmed);
    }
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setInputValue(text.trim());
        onExtract(text.trim());
      }
    } catch {
      // Clipboard permission declined
    }
  };

  const handleSampleClick = (id: string) => {
    setInputValue(id);
    onExtract(id);
  };

  return (
    <div className="w-full space-y-4">
      {!compact && (
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-container)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
            <Radio className="size-3.5" />
            <span>100% Live · Zero API Key · Zero Cache</span>
          </div>
          <h1
            className="font-display text-3xl sm:text-[44px] font-semibold leading-[1.1] text-[var(--ink)]"
            style={{ textWrap: "balance" }}
          >
            Inspect any channel or video in one clean dossier.
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--muted)] leading-relaxed text-pretty">
            Paste a channel handle, channel URL, or video link to read live upload schedules in IST, gap timelines, comments, playlists, captions, and SEO audits.
          </p>
        </div>
      )}

      {/* Material 3 Rounded Search Bar */}
      <form onSubmit={handleSubmit} className="w-full">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 rounded-[28px] bg-[var(--surface)] border border-[var(--hairline)] shadow-sm focus-within:border-[var(--accent)] transition-colors">
          <div className="flex flex-1 items-center min-w-0 px-2.5">
            <Search className="size-5 text-[var(--muted)] shrink-0 mr-3" />
            <input
              id="youtube-url-input"
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Paste @handle, channel URL, or video link"
              className="w-full bg-transparent py-2.5 text-sm sm:text-[15px] text-[var(--ink)] placeholder-[var(--muted)]/70 focus:outline-none min-w-0"
              disabled={isLoading}
              autoComplete="off"
              spellCheck="false"
            />

            {isChannelHint && (
              <span className="hidden sm:inline-block rounded-full bg-[var(--surface-container-low)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--muted)] shrink-0 mr-2">
                Channel
              </span>
            )}

            {inputValue && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => setInputValue("")}
                className="inline-flex size-8 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-container-low)] hover:text-[var(--ink)] transition-colors shrink-0 cursor-pointer"
                aria-label="Clear input"
              >
                <X className="size-4" />
              </motion.button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={handlePaste}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-container-low)] hover:text-[var(--ink)] transition-colors shrink-0 cursor-pointer"
              title="Paste from clipboard"
              aria-label="Paste from clipboard"
            >
              <ClipboardPaste className="size-4" />
              <span className="hidden sm:inline">Paste</span>
            </motion.button>
          </div>

          <motion.button
            id="extract-video-btn"
            type="submit"
            whileTap={{ scale: 0.98 }}
            disabled={isLoading || !trimmed || cooldownSeconds > 0}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] bg-[var(--ink)] hover:opacity-90 text-[var(--canvas)] disabled:opacity-40 font-semibold text-sm rounded-full transition-opacity whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Loading</span>
              </>
            ) : cooldownSeconds > 0 ? (
              <span className="font-mono tabular-nums">Wait {cooldownSeconds}s</span>
            ) : (
              <>
                <span>Analyze</span>
                <ArrowRight className="size-4" />
              </>
            )}
          </motion.button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-2xl border border-[#D92D20]/30 bg-[#FEF3F2] dark:bg-[#2A1215] text-[#B42318] dark:text-[#FCA5A5] text-xs sm:text-sm leading-relaxed animate-fadeIn"
        >
          <span className="font-semibold">Error: </span>
          <span>{error}</span>
        </div>
      )}

      {/* Material 3 Tonal Assist Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-[var(--muted)] mr-0.5">Try:</span>
        {QUICK_EXAMPLES.map((s) => (
          <motion.button
            key={s.id}
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => handleSampleClick(s.id)}
            disabled={isLoading}
            className="inline-flex items-center rounded-full bg-[var(--surface-container-low)] hover:bg-[var(--surface-container)] border border-[var(--hairline)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
          >
            {s.label}
          </motion.button>
        ))}
      </div>
    </div>
  );
};
