import React, { useState } from "react";
import { ChannelGapAnalysis } from "../types";

interface ChannelGapGraphProps {
  gapAnalysis: ChannelGapAnalysis;
  channelTitle: string;
}

export const ChannelGapGraph: React.FC<ChannelGapGraphProps> = ({ gapAnalysis }) => {
  const [hoveredPoint, setHoveredPoint] = useState<any | null>(null);
  const [filterThreshold, setFilterThreshold] = useState<"all" | "breaks">("all");

  const points = gapAnalysis.timelinePoints || [];
  if (points.length < 2) {
    return (
      <div className="p-6 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] text-center text-[#62605B] dark:text-[#9A9891] text-sm">
        Not enough uploads available to plot consecutive interval gaps.
      </div>
    );
  }

  const maxGap = Math.max(...points.map((p) => p.gapDays), 10);
  const chartHeight = 230;
  const paddingX = 42;
  const paddingY = 26;

  const displayPoints =
    filterThreshold === "breaks" ? points.filter((p) => p.gapDays >= 7) : points;

  return (
    <div className="p-5 sm:p-7 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] space-y-6">
      {/* Header & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E6E4DD] dark:border-[#232328]">
        <div className="space-y-1">
          <h3 className="font-display text-xl sm:text-2xl font-medium tracking-tight text-[#141413] dark:text-[#F4F3EF]">
            Upload Gaps & Inactivity Timeline
          </h3>
          <p className="text-xs sm:text-sm text-[#62605B] dark:text-[#9A9891]">
            Exact days elapsed between consecutive video releases
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-[#F3F1EB] dark:bg-[#1B1B20] border border-[#E6E4DD] dark:border-[#232328] self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setFilterThreshold("all")}
            className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filterThreshold === "all"
                ? "bg-white dark:bg-[#2A2A32] text-[#141413] dark:text-[#F4F3EF] shadow-xs"
                : "text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF]"
            }`}
          >
            All Uploads ({points.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterThreshold("breaks")}
            className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filterThreshold === "breaks"
                ? "bg-white dark:bg-[#2A2A32] text-[#141413] dark:text-[#F4F3EF] shadow-xs"
                : "text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF]"
            }`}
          >
            Breaks ≥ 7d ({points.filter((p) => p.gapDays >= 7).length})
          </button>
        </div>
      </div>

      {/* 4 Flat Editorial Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 pb-6 border-b border-[#E6E4DD] dark:border-[#232328]">
        <div className="space-y-1">
          <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Average Gap</span>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF]">
            {gapAnalysis.averageGapDays}
            <span className="text-xs font-normal text-[#62605B] dark:text-[#9A9891] ml-1">days</span>
          </p>
          <p className="text-[11px] text-[#62605B] dark:text-[#9A9891]">
            Every ~{Math.round(gapAnalysis.averageGapDays)} days
          </p>
        </div>

        <div className="space-y-1">
          <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Median Pace</span>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF]">
            {gapAnalysis.medianGapDays}
            <span className="text-xs font-normal text-[#62605B] dark:text-[#9A9891] ml-1">days</span>
          </p>
          <p className="text-[11px] text-[#62605B] dark:text-[#9A9891]">Typical interval</p>
        </div>

        <div className="space-y-1">
          <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Longest Pause</span>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#D92D20] dark:text-[#EF4444]">
            {gapAnalysis.longestHiatus ? gapAnalysis.longestHiatus.days : gapAnalysis.maxGapDays}
            <span className="text-xs font-normal text-[#62605B] dark:text-[#9A9891] ml-1">days</span>
          </p>
          <p className="text-[11px] text-[#62605B] dark:text-[#9A9891] truncate">
            {gapAnalysis.longestHiatus
              ? `${gapAnalysis.longestHiatus.fromDate} – ${gapAnalysis.longestHiatus.toDate}`
              : "Peak inactivity"}
          </p>
        </div>

        <div className="space-y-1">
          <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">Days Since Last</span>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF]">
            {gapAnalysis.currentHiatus.days}
            <span className="text-xs font-normal text-[#62605B] dark:text-[#9A9891] ml-1">days</span>
          </p>
          <p className="text-[11px] text-[#62605B] dark:text-[#9A9891]">
            Last: {gapAnalysis.currentHiatus.lastUploadDate}
          </p>
        </div>
      </div>

      {/* Longest Hiatus Editorial Callout (clean hairline box, no thick left bar) */}
      {gapAnalysis.longestHiatus && (
        <div className="px-4 py-3 rounded-xl bg-[#FAF9F6] dark:bg-[#19191E] border border-[#E6E4DD] dark:border-[#232328] text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#141413] dark:text-[#F4F3EF]">
              Longest recorded hiatus: {gapAnalysis.longestHiatus.days} days
            </span>
            <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
              {gapAnalysis.longestHiatus.fromDate} → {gapAnalysis.longestHiatus.toDate}
            </span>
          </div>
          <p className="text-[#62605B] dark:text-[#9A9891] leading-relaxed">
            Paused after{" "}
            <span className="text-[#141413] dark:text-[#F4F3EF] italic">
              “{gapAnalysis.longestHiatus.beforeVideoTitle.slice(0, 52)}”
            </span>{" "}
            and resumed with{" "}
            <span className="text-[#141413] dark:text-[#F4F3EF] italic">
              “{gapAnalysis.longestHiatus.afterVideoTitle.slice(0, 52)}”
            </span>
            .
          </p>
        </div>
      )}

      {/* Interactive SVG Timeline */}
      <div className="space-y-3">
        <div className="w-full overflow-x-auto pb-1">
          <div className="min-w-[540px] h-[240px] relative">
            <svg
              className="w-full h-full"
              viewBox={`0 0 800 ${chartHeight}`}
              preserveAspectRatio="none"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                const y = paddingY + (chartHeight - paddingY * 2) * (1 - pct);
                const val = Math.round(maxGap * pct);
                return (
                  <g key={i}>
                    <line
                      x1={paddingX}
                      y1={y}
                      x2={800 - paddingX}
                      y2={y}
                      stroke="currentColor"
                      className="text-[#E6E4DD] dark:text-[#232328]"
                      strokeDasharray={pct === 0 ? undefined : "3 3"}
                      strokeWidth="1"
                    />
                    <text
                      x={paddingX - 8}
                      y={y + 3}
                      fill="currentColor"
                      className="text-[#62605B] dark:text-[#9A9891]"
                      fontSize="9"
                      textAnchor="end"
                      fontFamily="var(--font-mono)"
                    >
                      {val}d
                    </text>
                  </g>
                );
              })}

              {maxGap >= 14 && (
                <line
                  x1={paddingX}
                  y1={paddingY + (chartHeight - paddingY * 2) * (1 - 14 / maxGap)}
                  x2={800 - paddingX}
                  y2={paddingY + (chartHeight - paddingY * 2) * (1 - 14 / maxGap)}
                  stroke="#D92D20"
                  strokeOpacity="0.4"
                  strokeDasharray="4 3"
                  strokeWidth="1.2"
                />
              )}

              {displayPoints.map((pt, idx) => {
                const total = displayPoints.length;
                const x = paddingX + (idx / Math.max(total - 1, 1)) * (800 - paddingX * 2);
                const ratio = Math.min(pt.gapDays / maxGap, 1);
                const y = paddingY + (chartHeight - paddingY * 2) * (1 - ratio);
                const baseZeroY = paddingY + (chartHeight - paddingY * 2);

                let color = "#2563EB";
                if (pt.gapDays < 3) color = "#16A34A";
                else if (pt.gapDays >= 14) color = "#D92D20";
                else if (pt.gapDays >= 7) color = "#D97706";

                const isHovered = hoveredPoint?.videoId === pt.videoId;

                return (
                  <g
                    key={pt.videoId || idx}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredPoint(pt)}
                    onMouseLeave={() => setHoveredPoint(null)}
                    onClick={() => setHoveredPoint(pt)}
                  >
                    <line
                      x1={x}
                      y1={baseZeroY}
                      x2={x}
                      y2={y}
                      stroke={color}
                      strokeWidth={isHovered ? 4 : 2.5}
                      strokeOpacity={isHovered ? 1 : 0.78}
                    />
                    <circle
                      cx={x}
                      cy={y}
                      r={isHovered ? 5.5 : pt.gapDays >= 14 ? 4 : 3}
                      fill={color}
                    />
                    {pt.gapDays >= 20 && (
                      <text
                        x={x}
                        y={Math.max(y - 8, 12)}
                        fill="#D92D20"
                        fontSize="9"
                        fontWeight="600"
                        textAnchor="middle"
                        fontFamily="var(--font-mono)"
                      >
                        +{Math.round(pt.gapDays)}d
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Selected / Hovered Bar Detail Strip */}
        {hoveredPoint ? (
          <div className="px-4 py-3 rounded-xl bg-[#FAF9F6] dark:bg-[#19191E] border border-[#E6E4DD] dark:border-[#232328] text-xs space-y-1 animate-fadeIn">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#141413] dark:text-[#F4F3EF] truncate max-w-md">
                {hoveredPoint.title}
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#D92D20] dark:text-[#EF4444]">
                {hoveredPoint.gapDays === 0
                  ? "Same-day upload"
                  : `+${Math.round(hoveredPoint.gapDays)} days after previous`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#62605B] dark:text-[#9A9891] tabular-nums">
              <span>Published {hoveredPoint.date}</span>
              <span aria-hidden="true">·</span>
              <span>Duration {hoveredPoint.durationFormatted}</span>
              {hoveredPoint.views > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{hoveredPoint.views.toLocaleString()} views</span>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#62605B] dark:text-[#9A9891] font-mono">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]" /> 0–2d Fast
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#2563EB]" /> 3–6d Steady
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#D97706]" /> 7–13d Moderate
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#D92D20]" /> 14+d Hiatus
              </span>
            </div>
            <span className="hidden sm:inline">Hover or tap any bar for exact video details</span>
          </div>
        )}
      </div>
    </div>
  );
};
