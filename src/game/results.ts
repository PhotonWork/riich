import type { Entry } from './history.ts';
import type { RecordData } from './review.ts';
import { rank } from './tiles.ts';

// Standard hand, seven pairs and thirteen orphans, before the first draw.
export function startingShanten(tiles: string[]): number | null {
  if (!Array.isArray(tiles) || tiles.length !== 13) return null;
  const c = Array(34).fill(0);
  for (const t of tiles) {
    const i = Math.floor(rank(t) / 2);
    if (i < 0 || ++c[i] > 4) return null;
  }
  const unique = c.filter(Boolean).length,
    pairs = c.filter((n) => n >= 2).length;
  const terminals = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  let min = Math.min(
    6 - pairs + Math.max(0, 7 - unique),
    13 - terminals.filter((i) => c[i]).length - Number(terminals.some((i) => c[i] >= 2)),
  );
  function scan(i: number, m: number, t: number, p: number) {
    while (i < 34 && !c[i]) i++;
    if (i === 34) {
      min = Math.min(min, 8 - 2 * m - Math.min(t, 4 - m) - p);
      return;
    }
    function take(indices: number[], dm: number, dt: number, dp = 0) {
      for (const k of indices) c[k]--;
      scan(i, m + dm, t + dt, p + dp);
      for (const k of indices) c[k]++;
    }
    if (c[i] >= 3) take([i, i, i], 1, 0);
    if (c[i] >= 2) {
      if (!p) take([i, i], 0, 0, 1);
      take([i, i], 0, 1);
    }
    if (i < 27) {
      if (i % 9 <= 6 && c[i + 1] && c[i + 2]) take([i, i + 1, i + 2], 1, 0);
      if (i % 9 <= 7 && c[i + 1]) take([i, i + 1], 0, 1);
      if (i % 9 <= 6 && c[i + 2]) take([i, i + 2], 0, 1);
    }
    take([i], 0, 0);
  }
  scan(0, 0, 0, 0);
  return min;
}
export function placement(g: Pick<RecordData, 'seat' | 'scores'>) {
  return (
    1 +
    g.scores.filter(
      (score, seat) => score > g.scores[g.seat] || (score === g.scores[g.seat] && seat < g.seat),
    ).length
  );
}
export function handList(game: RecordData) {
  const events = game.events,
    seat = game.seat;
  const starts: number[] = [];
  events.forEach((e, i) => {
    if (e.type === 'start_kyoku') starts.push(i);
  });
  return starts.map((start, i) => {
    const end = starts[i + 1] ?? events.length;
    const hand = events.slice(start, end),
      opening = hand[0],
      wins = hand.filter((e) => e.type === 'hora');
    const own = hand.filter((e) => e.actor === seat);
    const won = wins.some((e) => e.actor === seat);
    const dealt = wins.some((e) => e.target === seat && e.actor !== seat);
    const closed = wins.length > 0 || hand.some((e) => e.type === 'ryukyoku');
    const drawn = wins.some((e) => e.actor === seat && (e.target === seat || e.target == null));
    const name =
      ['东', '南', '西', '北']['ESWN'.indexOf(String(opening.bakaze))] +
      ['一', '二', '三', '四'][Number(opening.kyoku) - 1] +
      '局' +
      (opening.honba ? ' ' + opening.honba + '本' : '');
    return {
      start,
      end,
      closed,
      won,
      dealt,
      drawn,
      name,
      riichi: own.some((e) => e.type === 'reach_accepted'),
      open: own.some((e) => ['pon', 'chi', 'daiminkan'].includes(e.type)),
      shanten: startingShanten((opening.tehais as string[][])?.[seat]),
      result: !closed
        ? '未完'
        : drawn
          ? '自摸'
          : won
            ? '荣和'
            : dealt
              ? '放铳'
              : wins.length
                ? '他家和牌'
                : '流局',
    };
  });
}
export function summary(games: Entry[]) {
  const done = games.filter((g) => g.finished),
    ranks = done.map(placement);
  const sum = (field: keyof Entry['totals']) => games.reduce((s, g) => s + g.totals[field], 0);
  return {
    finished: done.length,
    ranks: [1, 2, 3, 4].map((i) => ranks.filter((r) => r === i).length),
    avg: ranks.length ? ranks.reduce((s, n) => s + n, 0) / ranks.length : null,
    n: sum('n'),
    wins: sum('wins'),
    losses: sum('losses'),
    riichi: sum('riichi'),
    open: sum('open'),
    shanten: sum('shantenCount') ? sum('shantenSum') / sum('shantenCount') : null,
  };
}
