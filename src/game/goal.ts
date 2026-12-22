import type { combined } from './history.ts';

export type Metric = 'bad' | 'first';
export type Goal = { metric: Metric; bad: number; first: number };
export const defaultGoal: Goal = { metric: 'bad', bad: 7.5, first: 78.5 };
export const goalKey = 'riich.goal.v1';

export function validPercent(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 100 && Number.isInteger(value * 10);
}
export function loadGoal(): Goal {
  try {
    const saved = JSON.parse(localStorage.getItem(goalKey) ?? 'null');
    if (
      (saved?.metric === 'bad' || saved?.metric === 'first') &&
      validPercent(saved.bad) &&
      validPercent(saved.first)
    )
      return saved;
  } catch {
    /* Private browsing may disable storage. */
  }
  return defaultGoal;
}

export function progressFor(goal: Goal, totals: ReturnType<typeof combined>) {
  const { metric } = goal;
  if (!totals.n) return null;
  // Compare integer counts against tenths of a percent before rounding for display.
  const difference = totals[metric] * 1000 - Math.round(goal[metric] * 10) * totals.n;
  const met = metric === 'bad' ? difference <= 0 : difference >= 0;
  const gap = Math.abs(difference) / (10 * totals.n);
  const current = (totals[metric] * 100) / totals.n;
  const rate =
    gap > 0 && gap < 0.005
      ? (difference > 0 ? '略高于 ' : '略低于 ') + goal[metric].toFixed(1)
      : current.toFixed(2);
  return { met, rate: rate + '%', gap: gap < 0.005 ? '不足 0.01' : gap.toFixed(2) };
}
