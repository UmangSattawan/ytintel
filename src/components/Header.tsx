import React, { useState } from "react";
import { Sun, Moon, Copy, Check, X, Code2 } from "lucide-react";

export type AppSection = "dossier" | "search" | "endpoints";

interface HeaderProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onResetHome: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeSection,
  onSelectSection,
  isDark,
  onToggleTheme,
  onResetHome,
}) => {
  const [showApiModal, setShowApiModal] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "https://ytintel-api.vercel.app";

  const apiExamples = [
    {
      id: "health",
      label: "Health Check",
      method: "GET",
      url: `${origin}/api/health`,
      cmd: `curl "${origin}/api/health"`,
    },
    {
      id: "channel",
      label: "Channel Analytics (@handle / URL / ID)",
      method: "POST",
      url: `${origin}/api/channel/extract`,
      cmd: `curl -X POST "${origin}/api/channel/extract" -H "Content-Type: application/json" -d '{"input":"@CarryMinati"}'`,
    },
    {
      id: "video",
      label: "Video Full Metadata",
      method: "POST",
      url: `${origin}/api/extract`,
      cmd: `curl -X POST "${origin}/api/extract" -H "Content-Type: application/json" -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}'`,
    },
    {
      id: "trending",
      label: "Trending Videos (IN / US)",
      method: "GET",
      url: `${origin}/api/trending?regionCode=IN`,
      cmd: `curl "${origin}/api/trending?regionCode=IN"`,
    },
    {
      id: "search",
      label: "Search Videos / Channels",
      method: "GET",
      url: `${origin}/api/yt/search?q=CarryMinati&type=video`,
      cmd: `curl "${origin}/api/yt/search?q=CarryMinati&type=video"`,
    },
    {
      id: "captions",
      label: "Video Captions",
      method: "GET",
      url: `${origin}/api/yt/captions?videoId=dQw4w9WgXcQ`,
      cmd: `curl "${origin}/api/yt/captions?videoId=dQw4w9WgXcQ"`,
    },
    {
      id: "comments",
      label: "Video Comments",
      method: "POST",
      url: `${origin}/api/comments`,
      cmd: `curl -X POST "${origin}/api/comments" -H "Content-Type: application/json" -d '{"videoId":"tg2MwT5FPdY"}'`,
    },
    {
      id: "playlists",
      label: "Channel Playlists",
      method: "GET",
      url: `${origin}/api/yt/playlists?channelId=UCj22tfcQrWG7EMEKS0qLeEg`,
      cmd: `curl "${origin}/api/yt/playlists?channelId=UCj22tfcQrWG7EMEKS0qLeEg"`,
    },
    {
      id: "analyze",
      label: "Creator SEO & Hook Analysis",
      method: "POST",
      url: `${origin}/api/analyze-video`,
      cmd: `curl -X POST "${origin}/api/analyze-video" -H "Content-Type: application/json" -d '{"title":"My Video Title","description":"...","tags":["tech"],"views":10000,"likes":500}'`,
    },
  ];

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  const navItems: Array<{ id: AppSection; label: string }> = [
    { id: "dossier", label: "Dossier" },
    { id: "search", label: "Search" },
    { id: "endpoints", label: "API Directory" },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-[#E6E4DD] dark:border-[#232328] bg-[#FAF9F6]/92 dark:bg-[#0B0B0C]/92 backdrop-blur-md shrink-0 select-none">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 sm:gap-6 px-3 sm:px-6">
          {/* Zone 1: Single-line Display Wordmark */}
          <button
            type="button"
            onClick={onResetHome}
            className="font-display text-lg sm:text-[22px] font-semibold tracking-tight text-[#141413] dark:text-[#F4F3EF] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
          >
            YTIntel
          </button>

          {/* Zone 2: Minimal Single-line Navigation */}
          <nav
            aria-label="Primary"
            className="flex items-center gap-3 sm:gap-7 text-xs sm:text-sm font-medium overflow-x-auto no-scrollbar"
          >
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  className={`relative py-4 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? "text-[#141413] dark:text-[#F4F3EF] font-semibold"
                      : "text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF]"
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#D92D20] dark:bg-[#EF4444]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Quick Copy API + Theme Action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowApiModal(true)}
              aria-label="Copy API endpoints"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] px-2.5 sm:px-3 text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:border-[#141413]/30 dark:hover:border-[#F4F3EF]/30 transition-colors cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 text-[#D92D20] dark:text-[#EF4444]" />
              <span>API</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] text-[#141413] dark:text-[#F4F3EF] hover:border-[#141413]/30 dark:hover:border-[#F4F3EF]/30 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Quick API Copy Modal */}
      {showApiModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowApiModal(false)}
        >
          <div
            className="w-full max-w-xl max-h-[85dvh] overflow-y-auto rounded-xl border border-[#E6E4DD] dark:border-[#232328] bg-[#FAF9F6] dark:bg-[#111114] p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F4F3EF]">
                  No-API Endpoints
                </h2>
                <p className="text-xs text-[#62605B] dark:text-[#9A9891] mt-0.5">
                  Copy any URL or cURL command to extract YouTube data with zero API key.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowApiModal(false)}
                aria-label="Close API dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E6E4DD] dark:border-[#232328] text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#17171B] px-3 py-2">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-[#62605B] dark:text-[#9A9891]">Base URL</p>
                <p className="font-mono text-xs text-[#141413] dark:text-[#F4F3EF] truncate">{origin}</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy("base", origin)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E6E4DD] dark:border-[#232328] px-2.5 py-1.5 text-xs font-medium text-[#141413] dark:text-[#F4F3EF] hover:bg-[#F1EFEA] dark:hover:bg-[#232328] cursor-pointer"
              >
                {copiedId === "base" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === "base" ? "Copied" : "Copy"}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {apiExamples.map((ex) => (
                <div
                  key={ex.id}
                  className="rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#17171B] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          ex.method === "POST"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        }`}
                      >
                        {ex.method}
                      </span>
                      <span className="text-xs font-medium text-[#141413] dark:text-[#F4F3EF] truncate">
                        {ex.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(`${ex.id}-url`, ex.url)}
                        className="inline-flex items-center gap-1 rounded border border-[#E6E4DD] dark:border-[#232328] px-2 py-1 text-[11px] text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF] cursor-pointer"
                      >
                        {copiedId === `${ex.id}-url` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>URL</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(`${ex.id}-cmd`, ex.cmd)}
                        className="inline-flex items-center gap-1 rounded border border-[#E6E4DD] dark:border-[#232328] px-2 py-1 text-[11px] text-[#141413] dark:text-[#F4F3EF] hover:bg-[#F1EFEA] dark:hover:bg-[#232328] cursor-pointer"
                      >
                        {copiedId === `${ex.id}-cmd` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>cURL</span>
                      </button>
                    </div>
                  </div>
                  <p className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] break-all">
                    {ex.cmd}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
