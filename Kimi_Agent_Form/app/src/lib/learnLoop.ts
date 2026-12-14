import type { Phase7Log } from '@/context/FormDataContext';

/* ------------------------------------------------------------------ */
/*  Phase 7: Learn helpers                                             */
/* ------------------------------------------------------------------ */

/** Minimum logged videos before we compare a video with the team's own median. */
export const MIN_VIDEOS_FOR_MEDIAN = 3;

export const PLATFORMS = ['Instagram', 'YouTube Shorts', 'TikTok', 'Facebook Reels', 'Other'];

export const HOOK_ANSWERS = ['Yes', 'Partly', 'No'];

/** One variable per test, so the result can be understood. */
export const TEST_VARIABLES = [
  { value: 'Hook', hint: 'First 3 seconds: visual, text or first words' },
  { value: 'Length', hint: 'Shorter or longer, everything else the same' },
  { value: 'Topic', hint: 'A different point for the same audience' },
  { value: 'Format', hint: 'Demo, comparison, story, reaction' },
  { value: 'Call to action', hint: 'Save, follow, comment or link' },
  { value: 'Language style', hint: 'Tamil, Tanglish or English' },
  { value: 'Keywords', hint: 'Caption and on-screen search words' },
];

export function num(value: string): number | null {
  const n = parseFloat(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

export interface Metrics {
  views: number | null;
  hold: number | null; // percent
  watchPct: number | null; // percent of video length watched on average
  savesPer1k: number | null;
  sharesPer1k: number | null;
  vsBaseline: number | null; // multiple of account average views
  searchPct: number | null;
}

export function computeMetrics(log: Phase7Log): Metrics {
  const views = num(log.views);
  const hold = num(log.hold);
  const avgWatch = num(log.avgWatch);
  const length = num(log.lengthSec);
  const saves = num(log.saves);
  const shares = num(log.shares);
  const baseline = num(log.baseline);
  const searchPct = num(log.searchPct);
  const hasViews = views !== null && views > 0;

  return {
    views,
    hold,
    watchPct: avgWatch !== null && length !== null && length > 0 ? (avgWatch / length) * 100 : null,
    savesPer1k: hasViews && saves !== null ? (saves / views!) * 1000 : null,
    sharesPer1k: hasViews && shares !== null ? (shares / views!) * 1000 : null,
    vsBaseline: hasViews && baseline !== null && baseline > 0 ? views! / baseline : null,
    searchPct,
  };
}

/** Numbers are complete enough to compare. */
export function hasNumbers(log: Phase7Log): boolean {
  const v = num(log.views);
  return v !== null && v > 0 && num(log.hold) !== null && num(log.avgWatch) !== null && num(log.lengthSec) !== null;
}

/** All four post-mortem answers plus the next test are written. */
export function hasPostMortem(log: Phase7Log): boolean {
  return (
    !!log.hookWorked &&
    log.dropoff.trim().length >= 10 &&
    log.whoCame.trim().length >= 10 &&
    log.worked.trim().length >= 10 &&
    log.failed.trim().length >= 10 &&
    !!log.variable &&
    log.nextTest.trim().length >= 10
  );
}

export function isLogged(log: Phase7Log | undefined | null): boolean {
  return !!log && log.loggedAt !== null && hasNumbers(log);
}

/** Input problems that should be fixed before saving. */
export function validateNumbers(log: Phase7Log): string[] {
  const issues: string[] = [];
  const hold = num(log.hold);
  const search = num(log.searchPct);
  if (hold !== null && (hold < 0 || hold > 100)) issues.push('3-second hold must be between 0 and 100 percent.');
  if (search !== null && (search < 0 || search > 100)) issues.push('Search percent must be between 0 and 100.');
  for (const [label, value] of [
    ['Views', log.views],
    ['Average watch time', log.avgWatch],
    ['Video length', log.lengthSec],
    ['Shares', log.shares],
    ['Saves', log.saves],
    ['Account average views', log.baseline],
  ] as const) {
    const n = num(value);
    if (value.trim() && (n === null || n < 0)) issues.push(`${label} must be a number of 0 or more.`);
  }
  return issues;
}

/** Soft warnings that do not block saving. */
export function warnNumbers(log: Phase7Log): string[] {
  const warnings: string[] = [];
  const avg = num(log.avgWatch);
  const length = num(log.lengthSec);
  if (avg !== null && length !== null && length > 0 && avg > length * 1.5) {
    warnings.push('Average watch time is much longer than the video. Looping videos can do this. Check the length you entered.');
  }
  const saves = num(log.saves);
  const views = num(log.views);
  if (saves !== null && views !== null && views > 0 && saves > views) warnings.push('Saves are higher than views. Check both numbers.');
  return warnings;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface TeamMedians {
  count: number;
  hold: number | null;
  watchPct: number | null;
  savesPer1k: number | null;
  sharesPer1k: number | null;
  views: number | null;
}

export function teamMedians(logs: Phase7Log[]): TeamMedians {
  const m = logs.map(computeMetrics);
  const pick = (f: (x: Metrics) => number | null) => median(m.map(f).filter((v): v is number => v !== null));
  return {
    count: logs.length,
    hold: pick((x) => x.hold),
    watchPct: pick((x) => x.watchPct),
    savesPer1k: pick((x) => x.savesPer1k),
    sharesPer1k: pick((x) => x.sharesPer1k),
    views: pick((x) => x.views),
  };
}

export type Verdict = 'above' | 'below' | 'near';

/** Compare with the team's own median. Within 10 percent counts as near. */
export function compare(value: number | null, med: number | null): Verdict | null {
  if (value === null || med === null || med === 0) return null;
  const ratio = value / med;
  if (ratio >= 1.1) return 'above';
  if (ratio <= 0.9) return 'below';
  return 'near';
}

/**
 * Names the weakest step in the viewer journey, using only the team's own history.
 * Order: hook (3-second hold), body (watch time), value (saves and shares).
 */
export function weakestStep(metrics: Metrics, med: TeamMedians): string | null {
  if (med.count < MIN_VIDEOS_FOR_MEDIAN) return null;
  const hook = compare(metrics.hold, med.hold);
  const body = compare(metrics.watchPct, med.watchPct);
  const save = compare(metrics.savesPer1k, med.savesPer1k);
  const share = compare(metrics.sharesPer1k, med.sharesPer1k);
  if (hook === 'below') return 'Hook: fewer people stayed past the first seconds than in your usual videos.';
  if (body === 'below') return 'Body: people stayed at the start but left earlier than usual. Check where the retention graph drops.';
  if (save === 'below' && share === 'below') return 'Value: people watched but saved and shared less than usual. The payoff may be weak or unclear.';
  if (hook === 'above' && body === 'above') return 'Hook and body both beat your usual. Study what you did and repeat it.';
  return 'No clear weak step compared with your usual videos.';
}

/** What the writer must change next, based on the one variable they chose. */
export function oneVariableReminder(variable: string): string {
  return variable
    ? `Change only the ${variable.toLowerCase()} in the next video. Keep everything else the same so the result is clear.`
    : 'Pick one thing to change. Changing two things at once hides which one worked.';
}

export function formatNumber(n: number | null, digits = 0): string {
  if (n === null) return '-';
  return n.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}
