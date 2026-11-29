// Utility functions for human-friendly consumer formatting and calculations

export function formatCompactNumber(val: number | string | undefined | null): string {
  if (val === undefined || val === null || val === '') return '—';
  const num = typeof val === 'string' ? Number(val.replace(/,/g, '')) : val;
  if (isNaN(num)) return String(val);

  if (Math.abs(num) >= 1_000_000_000) {
    return (num / 1_000_000_000).toFixed(2).replace(/\.00$/, '') + 'B';
  }
  if (Math.abs(num) >= 1_000_000) {
    return (num / 1_000_000).toFixed(2).replace(/\.00$/, '') + 'M';
  }
  if (Math.abs(num) >= 1_000) {
    return (num / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  }
  return num.toLocaleString();
}

export function formatSubscribers(val: number | string | undefined | null): string {
  if (val === undefined || val === null || val === '') return '—';
  const num = typeof val === 'string' ? Number(val.replace(/,/g, '')) : val;
  if (isNaN(num)) return String(val);

  return `${formatCompactNumber(num)} subscribers`;
}

export function formatVelocity(viewsPerDay: number | undefined | null): string {
  if (!viewsPerDay || isNaN(viewsPerDay)) return '—';
  return `+${formatCompactNumber(viewsPerDay)}/day`;
}

export function formatLikePercentage(rate: number | undefined | null): string {
  if (rate === undefined || rate === null || isNaN(rate)) return '—';
  return `${rate.toFixed(2)}% of views liked`;
}

export function formatCommentsRatio(per1k: number | undefined | null): string {
  if (per1k === undefined || per1k === null || isNaN(per1k)) return '—';
  return `${per1k.toFixed(1)} comments / 1K views`;
}

export function getEngagementRating(rate: number | undefined | null): {
  label: string;
  description: string;
  badgeClass: string;
} {
  if (rate === undefined || rate === null || isNaN(rate)) {
    return { label: 'Unknown', description: 'No data', badgeClass: 'bg-zinc-800 text-zinc-400' };
  }
  if (rate >= 8.0) {
    return {
      label: 'Exceptional',
      description: 'Well above average creator engagement',
      badgeClass: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60'
    };
  }
  if (rate >= 4.0) {
    return {
      label: 'Strong',
      description: 'Healthy and active audience response',
      badgeClass: 'bg-blue-950/70 text-blue-300 border-blue-800/60'
    };
  }
  if (rate >= 1.5) {
    return {
      label: 'Average',
      description: 'Standard viewer interaction level',
      badgeClass: 'bg-zinc-800 text-zinc-300 border-zinc-700'
    };
  }
  return {
    label: 'Low',
    description: 'Passive or broadcast viewing pattern',
    badgeClass: 'bg-amber-950/60 text-amber-300 border-amber-800/60'
  };
}

export function formatHumanDuration(durationHMS: string | undefined, seconds?: number): string {
  if (!durationHMS && !seconds) return '—';
  if (seconds !== undefined) {
    if (seconds < 60) return `${seconds} sec`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins} min`;
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  }
  return durationHMS || '—';
}

export function formatAge(days: number | undefined | null): string {
  if (days === undefined || days === null || isNaN(days)) return '—';
  if (days === 0) return 'Uploaded today';
  if (days === 1) return '1 day old';
  if (days < 30) return `${days} days`;
  if (days < 365) {
    const months = Math.floor(days / 30);
    return `${months} ${months === 1 ? 'month' : 'months'} ago (${days}d)`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `${years} ${years === '1' ? 'year' : 'years'} (${days}d)`;
}
