import type { MjaiEvent } from '../ai/protocol.ts';
import { kindOf, rank, sortTiles } from './tiles.ts';

// The wind and dragon cycles are separate. A red five points at a six.
export function doraFrom(marker: string) {
  const base = kindOf(marker);
  if (/^[1-9][mps]$/.test(base)) return String((Number(base[0]) % 9) + 1) + base[1];
  for (const cycle of ['ESWN', 'PFC']) {
    const i = cycle.indexOf(base);
    if (i >= 0 && base.length === 1) return cycle[(i + 1) % cycle.length];
  }
  throw Error('未知的宝牌指示牌');
}

export function markers(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((t) => typeof t === 'string' && rank(t) >= 0).slice(0, 5) : [];
}
export function bonusCount(indicators: string[], tiles: string[]) {
  return indicators.reduce((n, marker) => {
    const target = doraFrom(marker);
    return n + tiles.filter((t) => kindOf(t) === target).length;
  }, 0);
}

export function isRon(win: MjaiEvent) {
  return win.target != null && win.actor !== win.target;
}

export function winnerTiles(
  hand: { hand: string[]; melds: string[][] },
  win: MjaiEvent,
  events: MjaiEvent[],
) {
  const concealed = sortTiles(hand.hand);
  let winning = markers([win.pai])[0] as string | undefined;
  if (isRon(win) && !winning) {
    // RiichiEnv omits pai on hora. Ignore earlier winners in a multiple ron.
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.type === 'start_kyoku') break;
      if (e.actor !== win.target || !['dahai', 'kakan', 'ankan'].includes(e.type)) continue;
      winning = markers(e.type === 'ankan' ? e.consumed : [e.pai])[0];
      break;
    }
  }
  // A tsumo is already included in the reveal hand.
  if (!isRon(win)) winning = undefined;
  const tiles = [...concealed, ...hand.melds.flat()];
  if (winning) tiles.push(winning);
  return { tiles, winning };
}

export function declared(events: MjaiEvent[], seat: number) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === 'start_kyoku') break;
    if (e.type === 'reach_accepted' && e.actor === seat) return true;
  }
  return false;
}
