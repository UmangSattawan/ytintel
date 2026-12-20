import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Sun,
  Moon,
  Copy,
  Check,
  X,
  Code2,
  Compass,
  Search,
  Layers,
  Play,
} from "lucide-react";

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

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://ytintel-api.vercel.app";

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
      cmd: `curl -X POST "${origin}/api/extract" -H "Content-Type: application/json" -d '{"url":"https://www.youtube.com/watch?v=tg2MwT5FPdY"}'`,
    },
    {
      id: "comments",
      label: "Live Video Comments",
      method: "POST",
      url: `${origin}/api/comments`,
      cmd: `curl -X POST "${origin}/api/comments" -H "Content-Type: application/json" -d '{"videoId":"tg2MwT5FPdY"}'`,
    },
    {
      id: "analyze",
      label: "Creator SEO & Hook Analysis",
      method: "POST",
      url: `${origin}/api/analyze-video`,
      cmd: `curl -X POST "${origin}/api/analyze-video" -H "Content-Type: application/json" -d '{"title":"My Video Title","description":"...","tags":["tech"],"views":10000,"likes":500}'`,
    },
    {
      id: "playlists",
      label: "Channel Playlists",
      method: "GET",
      url: `${origin}/api/yt/playlists?channelId=UCj22tfcQrWG7EMEKS0qLeEg`,
      cmd: `curl "${origin}/api/yt/playlists?channelId=UCj22tfcQrWG7EMEKS0qLeEg"`,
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

  const navItems: Array<{
    id: AppSection;
    label: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: "dossier", label: "Dossier", icon: Compass },
    { id: "search", label: "Search", icon: Search },
    { id: "endpoints", label: "API", icon: Layers },
  ];

  return (
    <>
      {/* Material 3 Top App Bar */}
      <header className="sticky top-0 z-40 w-full border-b border-[var(--hairline)] bg-[var(--canvas)]/95 backdrop-blur-md shrink-0 select-none">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* App Brand Mark */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={onResetHome}
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="inline-flex size-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow-sm">
              <Play className="size-4 fill-current ml-0.5" />
            </span>
            <span className="font-display text-xl font-semibold text-[var(--ink)]">
              YTIntel
            </span>
          </motion.button>

          {/* Desktop Material 3 Segmented Pill Nav */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-1 rounded-full bg-[var(--surface-container-low)] p-1 border border-[var(--hairline)]"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onSelectSection(item.id)}
                  className={`relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    isActive
                      ? "text-[var(--ink)]"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="m3-desktop-nav-pill"
                      transition={{ duration: 0.2, ease: "easeOut" }}
                      className="absolute inset-0 rounded-full bg-[var(--surface)] shadow-sm border border-[var(--hairline)]"
                    />
                  )}
                  <Icon
                    className={`relative z-10 size-4 ${
                      isActive ? "text-[var(--accent)]" : ""
                    }`}
                  />
                  <span className="relative z-10">
                    {item.id === "endpoints" ? "API Directory" : item.label}
                  </span>
                </motion.button>
              );
            })}
          </nav>

          {/* Trailing Actions: Quick API Copy Pill + Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setShowApiModal(true)}
              aria-label="Copy API endpoints"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--accent-container)] px-3.5 text-xs font-semibold text-[var(--accent)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Code2 className="size-4" />
              <span>Copy API</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onToggleTheme}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="inline-flex size-10 items-center justify-center rounded-full bg-[var(--surface-container-low)] border border-[var(--hairline)] text-[var(--ink)] hover:bg-[var(--surface-container)] transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </motion.button>
          </div>
        </div>
      </header>

      {/* Mobile Material 3 Bottom Navigation Bar (Native Android Feel) */}
      <nav
        aria-label="Bottom Navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[var(--hairline)] bg-[var(--surface-container-low)]/95 backdrop-blur-md m3-safe-bottom select-none"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 px-2 pt-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => onSelectSection(item.id)}
                className="flex flex-col items-center justify-center gap-1 py-1 cursor-pointer"
              >
                <span className="relative flex h-8 w-16 items-center justify-center rounded-full">
                  {isActive && (
                    <motion.span
                      layoutId="m3-bottom-nav-pill"
                      transition={{ duration: 0.2, ease: "easeOut" }}
                      className="absolute inset-0 rounded-full bg-[var(--accent-container)]"
                    />
                  )}
                  <Icon
                    className={`relative z-10 size-5 transition-colors ${
                      isActive ? "text-[var(--accent)]" : "text-[var(--muted)]"
                    }`}
                  />
                </span>
                <span
                  className={`text-[11px] font-medium transition-colors ${
                    isActive
                      ? "font-semibold text-[var(--ink)]"
                      : "text-[var(--muted)]"
                  }`}
                >
                  {item.label}
                </span>
              </motion.button>
            );
          })}
        </div>
      </nav>

      {/* Material 3 API Copy Bottom Sheet (Mobile) / Modal Dialog (Desktop) */}
      <AnimatePresence>
        {showApiModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
            onClick={() => setShowApiModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="w-full max-w-xl max-h-[86dvh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] border border-[var(--hairline)] bg-[var(--canvas)] p-5 sm:p-6 shadow-xl space-y-4 m3-safe-bottom"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Drag Handle (Mobile) */}
              <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-[var(--hairline)] sm:hidden" />

              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[var(--ink)] text-balance">
                    No-API Endpoints
                  </h2>
                  <p className="text-xs text-[var(--muted)] mt-0.5 text-pretty">
                    100% live YouTube data · Zero cache · Copy any URL or cURL command.
                  </p>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setShowApiModal(false)}
                  aria-label="Close API dialog"
                  className="inline-flex size-9 items-center justify-center rounded-full bg-[var(--surface-container-low)] border border-[var(--hairline)] text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer shrink-0"
                >
                  <X className="size-4" />
                </motion.button>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--surface-container-low)] border border-[var(--hairline)] px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase text-[var(--muted)]">
                    Base URL
                  </p>
                  <p className="font-mono text-xs text-[var(--ink)] truncate">
                    {origin}
                  </p>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => handleCopy("base", origin)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--surface)] border border-[var(--hairline)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-container)] cursor-pointer"
                >
                  {copiedId === "base" ? (
                    <Check className="size-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  <span>{copiedId === "base" ? "Copied" : "Copy"}</span>
                </motion.button>
              </div>

              <div className="space-y-2.5">
                {apiExamples.map((ex) => (
                  <div
                    key={ex.id}
                    className="rounded-2xl bg-[var(--surface)] border border-[var(--hairline)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                            ex.method === "POST"
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                              : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          }`}
                        >
                          {ex.method}
                        </span>
                        <span className="text-xs font-semibold text-[var(--ink)] truncate">
                          {ex.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopy(`${ex.id}-url`, ex.url)}
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-container-low)] border border-[var(--hairline)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          {copiedId === `${ex.id}-url` ? (
                            <Check className="size-3 text-emerald-600" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                          <span>URL</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(`${ex.id}-cmd`, ex.cmd)}
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-container)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink)] hover:opacity-85 cursor-pointer"
                        >
                          {copiedId === `${ex.id}-cmd` ? (
                            <Check className="size-3 text-emerald-600" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                          <span>cURL</span>
                        </button>
                      </div>
                    </div>
                    <p className="font-mono text-[11px] text-[var(--muted)] break-all">
                      {ex.cmd}
                    </p>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
