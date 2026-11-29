import React, { useState } from "react";
import { Search, ArrowRight, Loader2, X, ClipboardPaste } from "lucide-react";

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
        <div className="space-y-2.5 max-w-2xl">
          <p className="font-mono text-xs text-[#62605B] dark:text-[#9A9891] tracking-wide">
            Key-Free YouTube InnerTube · No API Key
          </p>
          <h1
            className="font-display text-3xl sm:text-[42px] font-medium leading-[1.12] tracking-tight text-[#141413] dark:text-[#F4F3EF]"
            style={{ textWrap: "balance" }}
          >
            Inspect any channel or video in one clean dossier.
          </h1>
          <p className="text-sm sm:text-[15px] text-[#62605B] dark:text-[#9A9891] leading-relaxed">
            Paste a channel handle, channel URL, or video link to read upload schedules in IST, consecutive gap timelines, durations, captions, playlists, and tags.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="w-full">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-1.5 rounded-xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] focus-within:border-[#141413] dark:focus-within:border-[#F4F3EF] transition-colors">
          <div className="flex flex-1 items-center min-w-0 px-2.5">
            <Search className="w-4 h-4 text-[#62605B] dark:text-[#9A9891] shrink-0 mr-2.5" />
            <input
              id="youtube-url-input"
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Paste YouTube channel (@handle, URL, UC...) or video link"
              className="w-full bg-transparent py-2.5 text-sm sm:text-[15px] text-[#141413] dark:text-[#F4F3EF] placeholder-[#8A8881] dark:placeholder-[#6B6964] focus:outline-none min-w-0"
              disabled={isLoading}
              autoComplete="off"
              spellCheck="false"
            />

            {isChannelHint && (
              <span className="hidden sm:inline-block font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] shrink-0 mr-2">
                Channel
              </span>
            )}

            {inputValue && (
              <button
                type="button"
                onClick={() => setInputValue("")}
                className="p-2 text-[#62605B] hover:text-[#141413] dark:text-[#9A9891] dark:hover:text-[#F4F3EF] transition-colors shrink-0 cursor-pointer"
                aria-label="Clear input"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handlePaste}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF] transition-colors shrink-0 cursor-pointer"
              title="Paste from clipboard"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste</span>
            </button>
          </div>

          <button
            id="extract-video-btn"
            type="submit"
            disabled={isLoading || !trimmed || cooldownSeconds > 0}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#141413] hover:bg-[#2A2A28] dark:bg-[#F4F3EF] dark:hover:bg-[#E2E0D8] text-white dark:text-[#141413] disabled:opacity-45 font-semibold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading</span>
              </>
            ) : cooldownSeconds > 0 ? (
              <span className="font-mono tabular-nums">Wait {cooldownSeconds}s</span>
            ) : (
              <>
                <span>Analyze</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-[#D92D20]/30 bg-[#FEF3F2] dark:bg-[#2A1215] text-[#B42318] dark:text-[#FCA5A5] text-xs sm:text-sm leading-relaxed animate-fadeIn"
        >
          <span className="font-semibold">Request paused: </span>
          <span>{error}</span>
        </div>
      )}

      {/* Unboxed editorial sample links */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#62605B] dark:text-[#9A9891]">
        <span>Examples:</span>
        {QUICK_EXAMPLES.map((s, idx) => (
          <React.Fragment key={s.id}>
            <button
              type="button"
              onClick={() => handleSampleClick(s.id)}
              disabled={isLoading}
              className="font-mono text-[#141413] dark:text-[#F4F3EF] underline decoration-[#E6E4DD] dark:decoration-[#2E2E35] underline-offset-4 hover:decoration-[#D92D20] dark:hover:decoration-[#EF4444] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              {s.label}
            </button>
            {idx < QUICK_EXAMPLES.length - 1 && (
              <span aria-hidden="true" className="text-[#C7C4BC] dark:text-[#3A3A42]">·</span>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
