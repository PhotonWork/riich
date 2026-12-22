import { AiClient } from '../ai/client.ts';
import type { StepAnalysisResult } from '../ai/protocol.ts';
import { games, readGame } from '../game/history.ts';
import { stats } from '../game/review.ts';
import { readFile, viewOf } from './read.ts';
import { analyze, replayId, type NativeScore } from './analyze.ts';
import type { Replay } from './tenhou.ts';

export type Player = { nickname: string; id: number; level: number };
export type Summary = {
  games: number;
  total: number;
  first: number;
  bad: number;
  skipped: number;
  duplicate: number;
  failed: number;
  cached: number;
};
export function playerSeat(replay: Replay, name: string) {
  const exact = replay.names.map((n, i) => (n.trim() === name.trim() ? i : -1)).filter((i) => i >= 0);
  return exact.length === 1 ? exact[0] : -1;
}

export async function post<T>(endpoint: string, data: object, signal: AbortSignal): Promise<T> {
  const resp = await fetch('/api/' + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal,
  });
  if (!resp.headers.get('content-type')?.includes('application/json'))
    throw Error('请从启动雀研.command 打开查询页');
  const result = await resp.json();
  if (!resp.ok) throw Error(result.error || '请求失败');
  return result;
}
export const lookup = (name: string, signal: AbortSignal) => post<Player[]>('lookup', { name }, signal);

export const native: NativeScore = async (seat, batches, signal) => {
  const rows = await post<StepAnalysisResult['top_k'][]>('score', { seat, batches }, signal);
  return rows.map((top_k) => ({
    acted: top_k.length > 0,
    chosen_action: -1,
    frames_consumed: 0,
    reply: null,
    top_k,
  }));
};
type Match = { id: string; seat: number; replay: Replay; when: number };
const prefix = 'riich.player.C.2612.v1.';
export const cacheKey = (id: string) => prefix + id;
export function localSummaries() {
  const list: {
    id: string;
    player: string;
    date: number;
    decisions: ReturnType<typeof stats>;
    bot: string;
    model: string;
  }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(prefix)) continue;
      const id = k.slice(prefix.length),
        s = cached(id);
      if (s?.name && Number.isFinite(s.when))
        list.push({ id, player: s.name, date: s.when, decisions: s, bot: 'C', model: 'Miai riichi-4p-2612' });
    }
  } catch {}
  return list;
}
export function cached(id: string) {
  try {
    const s = JSON.parse(localStorage.getItem(cacheKey(id)) ?? 'null');
    if (
      s &&
      Number.isInteger(s.n) &&
      s.n > 0 &&
      [s.first, s.bad].every((x) => Number.isInteger(x) && x >= 0 && x <= s.n)
    )
      return s;
  } catch {}
  return null;
}

export async function calculate(
  name: string,
  files: File[],
  limit: number,
  signal: AbortSignal,
  update: (result: Summary, status: string) => void,
) {
  const out: Summary = {
    games: 0,
    total: 0,
    first: 0,
    bad: 0,
    skipped: 0,
    duplicate: 0,
    failed: 0,
    cached: 0,
  };
  const seen = new Set<string>();
  const todo: Match[] = [];
  const report = (text: string) => {
    if (!signal.aborted) update({ ...out }, text);
  };
  const add = (s: { n: number; first: number; bad: number }) => {
    out.games++;
    out.total += s.n;
    out.first += s.first;
    out.bad += s.bad;
  };
  const stored = files.length
    ? []
    : [...(await games()).filter((g) => g.half && g.source && g.finished), ...localSummaries()]
        .filter((g) => g.player?.trim() === name)
        .sort((a, b) => b.date - a.date);
  const ordered = files.slice().sort((a, b) => b.lastModified - a.lastModified);
  const count = files.length || stored.length;
  for (let i = 0; i < count && seen.size < limit; i++) {
    signal.throwIfAborted();
    report('正在匹配 ' + (i + 1) + ' / ' + count);
    try {
      const entry = stored[i];
      if (entry && seen.has(entry.id)) continue;
      let seat: number, replay: Replay;
      if (entry) {
        if (entry.bot === 'C' && entry.model === 'Miai riichi-4p-2612' && entry.decisions.n) {
          if (seen.has(entry.id)) {
            out.duplicate++;
            continue;
          }
          seen.add(entry.id);
          add(entry.decisions);
          out.cached++;
          continue;
        }
        const old = await readGame(entry.id);
        seat = old.seat;
        replay = {
          events: old.events,
          scores: old.scores,
          names: [0, 1, 2, 3].map((s) => (s === seat ? name : '')),
          half: true,
          source: old.source ?? '本地',
        };
      } else {
        replay = await readFile(ordered[i]);
        seat = playerSeat(replay, name);
        if (seat < 0 || !replay.half) {
          out.skipped++;
          continue;
        }
      }
      const { events } = viewOf(replay, seat);
      const id = await replayId(events, seat);
      if (seen.has(id)) {
        out.duplicate++;
        continue;
      }
      seen.add(id);
      const s = cached(id);
      if (s) {
        add(s);
        out.cached++;
      } else
        todo.push({ seat, id, replay: { ...replay, events }, when: entry?.date ?? ordered[i].lastModified });
    } catch {
      out.failed++;
    }
  }
  const expected = seen.size;
  if (todo.length) {
    const fast = await post<{ native: boolean }>('engine', {}, signal)
      .then((r) => r.native)
      .catch(() => false);
    signal.throwIfAborted();
    let wasm: AiClient | undefined;
    let next = 0,
      finished = out.games;
    const status = () =>
      report((fast ? '原生 Miai C' : '浏览器 Miai C') + ' · 已处理 ' + finished + ' / ' + expected);
    status();
    try {
      if (!fast) {
        wasm = new AiClient();
        await wasm.init(import.meta.env.BASE_URL, undefined, 'wasm', 1);
      }
      const worker = async () => {
        while (next < todo.length) {
          signal.throwIfAborted();
          const { seat, id, replay, when } = todo[next++];
          try {
            const game = await analyze(wasm ?? native, replay, seat, true, 'C', signal, () => {});
            const s = stats(game.moves);
            add(s);
            try {
              localStorage.setItem(cacheKey(id), JSON.stringify({ ...s, name, when }));
            } catch {}
          } catch {
            signal.throwIfAborted();
            out.failed++;
          }
          finished++;
          status();
        }
      };
      await Promise.all(Array.from({ length: Math.min(todo.length, fast ? 4 : 1) }, () => worker()));
    } finally {
      wasm?.dispose();
    }
  }
  report(
    out.games
      ? '分析完成'
      : out.failed
        ? '没有可评分的完整牌谱，请检查文件格式和所选玩家。'
        : files.length
          ? '没有匹配的半庄，请检查文件中的昵称。'
          : '本机没有该玩家的四麻半庄记录，请选择完整牌谱。',
  );
  return out;
}
