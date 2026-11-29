import React, { useState } from "react";
import { ChannelUploadSchedule, ChannelVideoItem } from "../types";

interface ChannelScheduleWidgetProps {
  schedule: ChannelUploadSchedule;
  videos: ChannelVideoItem[];
  channelTitle: string;
}

export const ChannelScheduleWidget: React.FC<ChannelScheduleWidgetProps> = ({
  schedule,
  videos,
  channelTitle,
}) => {
  const [selectedTz, setSelectedTz] = useState<"IST" | "LOCAL">("IST");
  const localTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const localHourCounts = new Array(24).fill(0);
  const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const localDayCounts: Record<string, number> = {
    Sunday: 0,
    Monday: 0,
    Tuesday: 0,
    Wednesday: 0,
    Thursday: 0,
    Friday: 0,
    Saturday: 0,
  };

  let localMorning = 0;
  let localAfternoon = 0;
  let localEvening = 0;
  let localNight = 0;

  videos.forEach((v) => {
    const d = new Date(v.publishedAt);
    const h = d.getHours();
    const day = DAY_NAMES[d.getDay()];

    localHourCounts[h] = (localHourCounts[h] || 0) + 1;
    localDayCounts[day] = (localDayCounts[day] || 0) + 1;

    if (h >= 6 && h < 12) localMorning++;
    else if (h >= 12 && h < 17) localAfternoon++;
    else if (h >= 17 && h < 22) localEvening++;
    else localNight++;
  });

  let peakLocalHour = 0;
  let peakLocalCount = -1;
  localHourCounts.forEach((cnt, h) => {
    if (cnt > peakLocalCount) {
      peakLocalCount = cnt;
      peakLocalHour = h;
    }
  });

  const localPeriod = peakLocalHour >= 12 ? "PM" : "AM";
  const localH12 = peakLocalHour % 12 === 0 ? 12 : peakLocalHour % 12;
  const peakUploadTimeLocalFormatted = `${localH12}:00 ${localPeriod} (${peakLocalHour.toString().padStart(2, "0")}:00 hrs)`;

  const totalVids = videos.length || 1;
  const activeBreakdown =
    selectedTz === "IST"
      ? schedule.timeSlotBreakdownIST
      : {
          morning: { count: localMorning, percentage: Math.round((localMorning / totalVids) * 100) },
          afternoon: { count: localAfternoon, percentage: Math.round((localAfternoon / totalVids) * 100) },
          evening: { count: localEvening, percentage: Math.round((localEvening / totalVids) * 100) },
          night: { count: localNight, percentage: Math.round((localNight / totalVids) * 100) },
        };

  const activeHourly =
    selectedTz === "IST"
      ? schedule.hourlyDistributionIST
      : localHourCounts.map((count, hour) => {
          const p = hour >= 12 ? "PM" : "AM";
          const h12 = hour % 12 === 0 ? 12 : hour % 12;
          return { hour, label: `${h12}${p}`, count };
        });

  const maxHourCount = Math.max(...activeHourly.map((h) => h.count), 1);
  const peakDisplayTime =
    selectedTz === "IST" ? schedule.peakUploadTimeISTFormatted : peakUploadTimeLocalFormatted;

  const slots = [
    { label: "Morning", range: "06:00–12:00", data: activeBreakdown.morning },
    { label: "Afternoon", range: "12:00–17:00", data: activeBreakdown.afternoon },
    { label: "Evening", range: "17:00–22:00", data: activeBreakdown.evening },
    { label: "Night", range: "22:00–06:00", data: activeBreakdown.night },
  ];

  return (
    <div className="p-5 sm:p-7 rounded-2xl bg-white dark:bg-[#131316] border border-[#E6E4DD] dark:border-[#232328] space-y-6">
      {/* Header + Timezone Segmented Control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E6E4DD] dark:border-[#232328]">
        <div className="space-y-1">
          <h3 className="font-display text-xl sm:text-2xl font-medium tracking-tight text-[#141413] dark:text-[#F4F3EF]">
            Publishing Schedule
          </h3>
          <p className="text-xs sm:text-sm text-[#62605B] dark:text-[#9A9891]">
            Observed upload timestamps for {channelTitle} ({selectedTz === "IST" ? "India · UTC+5:30" : localTimezone})
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-[#F3F1EB] dark:bg-[#1B1B20] border border-[#E6E4DD] dark:border-[#232328] self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setSelectedTz("IST")}
            className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              selectedTz === "IST"
                ? "bg-white dark:bg-[#2A2A32] text-[#141413] dark:text-[#F4F3EF] shadow-xs"
                : "text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF]"
            }`}
          >
            Indian Time (IST)
          </button>
          <button
            type="button"
            onClick={() => setSelectedTz("LOCAL")}
            className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              selectedTz === "LOCAL"
                ? "bg-white dark:bg-[#2A2A32] text-[#141413] dark:text-[#F4F3EF] shadow-xs"
                : "text-[#62605B] dark:text-[#9A9891] hover:text-[#141413] dark:hover:text-[#F4F3EF]"
            }`}
          >
            Local Time
          </button>
        </div>
      </div>

      {/* Peak Time + Peak Weekdays Strip */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pb-6 border-b border-[#E6E4DD] dark:border-[#232328]">
        <div className="md:col-span-7 space-y-1">
          <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
            Peak Publishing Window
          </span>
          <p className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F3EF] tabular-nums">
            {peakDisplayTime}
          </p>
          <p className="text-xs text-[#62605B] dark:text-[#9A9891]">
            Computed across {videos.length} analyzed uploads
          </p>
        </div>

        <div className="md:col-span-5 md:border-l md:border-[#E6E4DD] md:dark:border-[#232328] md:pl-6 space-y-1">
          <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
            Most Frequent Days
          </span>
          <p className="font-display text-xl sm:text-2xl font-medium text-[#141413] dark:text-[#F4F3EF]">
            {schedule.peakUploadDays.join(" · ") || "Varied Schedule"}
          </p>
          <p className="text-xs text-[#62605B] dark:text-[#9A9891]">
            Highest release density by weekday
          </p>
        </div>
      </div>

      {/* 4 Time-of-Day Progress Columns (no nested cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        {slots.map((slot) => (
          <div key={slot.label} className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-[#141413] dark:text-[#F4F3EF]">
                {slot.label}
              </span>
              <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
                {slot.range}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F3EF]">
                {slot.data.percentage}%
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#62605B] dark:text-[#9A9891]">
                {slot.data.count} videos
              </span>
            </div>
            <div className="w-full h-1.5 bg-[#EFECE4] dark:bg-[#1F1F26] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#141413] dark:bg-[#F4F3EF] rounded-full transition-all duration-300"
                style={{ width: `${slot.data.percentage}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* 24-Hour Distribution Histogram */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#141413] dark:text-[#F4F3EF]">
            24-Hour Distribution
          </span>
          <span className="font-mono text-[11px] text-[#62605B] dark:text-[#9A9891]">
            00:00 – 23:00 ({selectedTz === "IST" ? "IST" : localTimezone})
          </span>
        </div>

        <div className="w-full overflow-x-auto pb-1">
          <div className="min-w-[520px] flex items-end gap-1.5 h-32 pt-6 pb-1 border-b border-[#E6E4DD] dark:border-[#232328]">
            {activeHourly.map((item) => {
              const heightPct = Math.max(Math.round((item.count / maxHourCount) * 100), item.count > 0 ? 10 : 3);
              const isPeak = item.count === maxHourCount && item.count > 0;

              return (
                <div key={item.hour} className="flex-1 flex flex-col items-center gap-1.5 group relative">
                  <div className="absolute -top-6 hidden group-hover:flex items-center px-2 py-0.5 rounded bg-[#141413] dark:bg-[#F4F3EF] text-[10px] text-white dark:text-[#141413] font-mono tabular-nums whitespace-nowrap z-10">
                    {item.count} at {item.hour.toString().padStart(2, "0")}:00
                  </div>

                  <div className="w-full flex items-end justify-center h-20">
                    <div
                      className={`w-full max-w-[16px] rounded-t-xs transition-colors ${
                        isPeak
                          ? "bg-[#D92D20] dark:bg-[#EF4444]"
                          : item.count > 0
                          ? "bg-[#141413]/65 dark:bg-[#F4F3EF]/60 group-hover:bg-[#141413] dark:group-hover:bg-[#F4F3EF]"
                          : "bg-[#EAE8E1] dark:bg-[#222228]"
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>

                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      isPeak
                        ? "text-[#D92D20] dark:text-[#EF4444] font-semibold"
                        : "text-[#62605B] dark:text-[#9A9891]"
                    }`}
                  >
                    {item.hour % 3 === 0 ? `${item.hour}h` : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
