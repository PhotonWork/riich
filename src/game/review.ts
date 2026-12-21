import type { MjaiEvent as Action, StepAnalysisResult } from '../ai/protocol.ts';
import { tileJa } from './tiles.ts';

export type Option = { move: Action; p: number };
export type Decision = {
  at: number;
  round: string;
  turn: number;
  move: Action;
  best: Option[];
  rank: number | null;
  p: number | null;
  bad: boolean;
};
export type RecordData = {
  source?: string;
  player?: string;
  id: string;
  date: number;
  half: boolean;
  bot: string;
  seat: number;
  scores: number[];
  moves: Decision[];
  events: Action[];
  log?: Action[];
  finished: boolean;
  model: string;
};
export const THRESHOLD = 0.01;
export function options(r: StepAnalysisResult | null) {
  const ordinary: Option[] = [],
    declaration: Option[] = [];
  for (const c of r?.top_k ?? []) {
    if (!c.mjai || !Number.isFinite(c.prob)) continue;
    if (c.mjai.type === 'reach_dahai') declaration.push({ move: { ...c.mjai, type: 'dahai' }, p: c.prob });
    else ordinary.push({ move: c.mjai, p: c.prob });
  }
  const sum = declaration.reduce((s, v) => s + v.p, 0);
  if (declaration.length) ordinary.push({ move: { type: 'reach', pai: declaration[0].move.pai }, p: sum });
  return { ordinary, afterReach: sum > 0 ? declaration.map((o) => ({ ...o, p: o.p / sum })) : [] };
}
function same(a: Action, b: Action) {
  if (a.type !== b.type) return false;
  if (a.type === 'dahai') return a.pai === b.pai && !!a.tsumogiri === !!b.tsumogiri;
  if (a.type === 'kakan') return a.pai === b.pai;
  if (['chi', 'pon', 'ankan', 'daiminkan'].includes(a.type)) {
    const consumed = (x: Action) => [...((x.consumed as string[]) ?? [])].sort().join(',');
    return consumed(a) === consumed(b);
  }
  return true;
}
export function judge(move: Action, choices: Option[], accepted = true) {
  const best = [...choices].sort((a, b) => b.p - a.p);
  const played = best.find((o) => same(o.move, move));
  const total = best.reduce((v, o) => v + o.p, 0);
  const p = accepted && best.length > 1 && played && Math.abs(total - 1) < 0.0001 ? played.p : null;
  const rank = p === null ? null : 1 + best.filter((c) => c.p > p).length;
  return { move, best: best.slice(0, 2), p, rank, bad: p !== null && p < THRESHOLD };
}
export function stats(moves: Decision[]) {
  const valid = moves.filter((m) => m.rank !== null);
  const n = valid.length,
    first = valid.filter((m) => m.rank === 1).length,
    two = valid.filter((m) => m.rank !== null && m.rank <= 2).length,
    bad = valid.filter((m) => m.bad).length;
  return { n, first, two, bad };
}
export const rounds = ['东', '南', '西', '北'];
export const styles: Record<string, string> = { A: '争一', B: '均衡', C: '避四' };
export function title(m: Action) {
  const t = m.pai ? tileJa(m.pai as string) : '';
  switch (m.type) {
    case 'dahai':
      return (m.tsumogiri ? '摸切 ' : '手切 ') + t;
    case 'chi':
      return '吃 ' + (m.consumed as string[]).map(tileJa).join('、');
    case 'reach':
      return '立直' + (t ? ' · ' + t : '');
    case 'hora':
      return m.actor === m.target || m.target == null ? '自摸' : '荣和';
    case 'ankan':
      return '暗杠 ' + tileJa((m.consumed as string[])[0]);
    case 'kakan':
      return '加杠 ' + t;
    case 'daiminkan':
      return '明杠 ' + t;
    case 'pon':
      return '碰 ' + t;
    case 'ryukyoku':
      return '九种九牌';
    default:
      return '过';
  }
}
export const pct = (p: number | null) =>
  p === null
    ? '—'
    : p > 0 && p < 0.001
      ? '<0.1%'
      : p < 0.01 && p >= 0.0095
        ? '<1%'
        : (p * 100).toFixed(1) + '%';
export const verdict = (m: Decision) =>
  m.rank === null
    ? '未计分'
    : m.bad
      ? '恶手'
      : m.rank === 1
        ? '一选'
        : m.rank === 2
          ? '二选'
          : '第 ' + m.rank + ' 选';
