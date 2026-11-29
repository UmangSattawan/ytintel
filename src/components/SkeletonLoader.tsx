import React from "react";

export const SkeletonLoader: React.FC = () => {
  return (
    <div className="w-full space-y-8 animate-fadeIn py-4">
      <div className="space-y-4 pb-8 border-b border-[#E6E4DD] dark:border-[#232328]">
        <div className="h-3 w-36 rounded bg-[#EAE8E1] dark:bg-[#1E1E24] animate-pulse" />
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-xl bg-[#EAE8E1] dark:bg-[#1E1E24] animate-pulse shrink-0" />
          <div className="space-y-2.5 flex-1">
            <div className="h-7 w-2/3 max-w-sm rounded bg-[#EAE8E1] dark:bg-[#1E1E24] animate-pulse" />
            <div className="h-3.5 w-48 rounded bg-[#EAE8E1]/70 dark:bg-[#1E1E24]/70 animate-pulse" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pb-8 border-b border-[#E6E4DD] dark:border-[#232328]">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-2 animate-pulse">
            <div className="h-3 w-20 bg-[#EAE8E1] dark:bg-[#1E1E24] rounded" />
            <div className="h-7 w-24 bg-[#EAE8E1] dark:bg-[#1E1E24] rounded" />
            <div className="h-3 w-16 bg-[#EAE8E1]/70 dark:bg-[#1E1E24]/70 rounded" />
          </div>
        ))}
      </div>

      <div className="h-52 rounded-xl bg-[#EAE8E1]/60 dark:bg-[#1E1E24]/60 animate-pulse" />
    </div>
  );
};
