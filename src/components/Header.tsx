import React from "react";
import { Sun, Moon } from "lucide-react";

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
  const navItems: Array<{ id: AppSection; label: string }> = [
    { id: "dossier", label: "Dossier" },
    { id: "search", label: "Search" },
    { id: "endpoints", label: "API Directory" },
  ];

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#E6E4DD] dark:border-[#232328] bg-[#FAF9F6]/92 dark:bg-[#0B0B0C]/92 backdrop-blur-md shrink-0 select-none">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6">
        {/* Zone 1: Single-line Display Wordmark */}
        <button
          type="button"
          onClick={onResetHome}
          className="font-display text-xl sm:text-[22px] font-semibold tracking-tight text-[#141413] dark:text-[#F4F3EF] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
        >
          YTIntel
        </button>

        {/* Zone 2: Minimal Single-line Navigation */}
        <nav
          aria-label="Primary"
          className="flex items-center gap-5 sm:gap-7 text-[13px] sm:text-sm font-medium"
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

        {/* Zone 3: Single Clean Theme Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#131316] text-[#141413] dark:text-[#F4F3EF] hover:border-[#141413]/30 dark:hover:border-[#F4F3EF]/30 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};
