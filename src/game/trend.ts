import type { Entry } from './history.ts';

export type Range = 'all' | '50' | '100' | 'dates';

export function localDay(timestamp: number) {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
}

// Source and game mode are already filtered by Home. Window before smoothing,
// so that no records outside the selected period influence the plotted points.
export function selectGames(entries: Entry[], range: Range, from = '', to = '') {
  const games = entries
    .filter((g) => g.finished && g.decisions.n > 0 && Number.isFinite(g.date))
    .sort((a, b) => a.date - b.date);
  if (range === 'dates')
    return games.filter((g) => {
      const day = localDay(g.date);
      return (!from || day >= from) && (!to || day <= to);
    });
  return range === 'all' ? games : games.slice(-Number(range));
}

export function trendPoints(games: Entry[], rolling: boolean) {
  const width = rolling ? 5 : 1;
  let n = 0,
    first = 0,
    bad = 0;
  return games.map((game, i) => {
    const d = game.decisions;
    n += d.n;
    first += d.first;
    bad += d.bad;
    if (i >= width) {
      const prev = games[i - width].decisions;
      n -= prev.n;
      first -= prev.first;
      bad -= prev.bad;
    }
    return { game, n, first: (first * 100) / n, bad: (bad * 100) / n, span: Math.min(i + 1, width) };
  });
}
export type Point = ReturnType<typeof trendPoints>[number];

export function limits(values: number[], target?: number) {
  let min = target ?? 100,
    max = target ?? 0;
  for (const val of values) {
    min = Math.min(min, val);
    max = Math.max(max, val);
  }
  const step = [1, 2, 5, 10, 20, 25].find((s) => s * 4 >= max - min + 1) ?? 25;
  const start = Math.min(
    100 - 4 * step,
    Math.max(0, Math.round((min + max) / 2 / step) * step - 2 * step),
    Math.floor(min / step) * step,
  );
  return { start, end: Math.min(100, Math.max(start + 4 * step, Math.ceil(max / step) * step)), step };
}
