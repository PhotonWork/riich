import type { AiClient } from '../ai/client.ts';
import { judge, options, rounds, type Option, type RecordData } from '../game/review.ts';
import { viewOf } from './read.ts';
import type { Replay } from './tenhou.ts';
import type { MjaiEvent as E, StepAnalysisResult } from '../ai/protocol.ts';
export type NativeScore = (
  seat: number,
  batches: E[][],
  signal: AbortSignal,
) => Promise<StepAnalysisResult[]>;
export async function replayId(events: E[], seat: number) {
  const fingerprint = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([seat, events])),
  );
  return (
    'import-' +
    Array.from(new Uint8Array(fingerprint))
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}
export async function analyze(
  ai: AiClient | NativeScore,
  replay: Replay,
  seat: number,
  half: boolean,
  bot: string,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const { events, scores } = viewOf(replay, seat);
  const id = await replayId(events, seat);
  const game: RecordData = {
    id,
    seat,
    source: replay.source,
    player: replay.names[seat],
    date: Date.now(),
    events,
    scores,
    model: 'Miai riichi-4p-2612',
    bot,
    half,
    moves: [],
    finished: true,
  };
  const session = 'import';
  const jobs: { batch: E[]; at: number; round: string; turn: number; reset: boolean }[] = [];
  let round = '',
    turn = 1,
    reset = false,
    batch: E[] = [],
    active = false;
  for (const [at, e] of events.entries()) {
    if (e.type === 'start_kyoku') {
      if (active) throw Error('上一局结算缺失，请使用完整牌谱');
      round =
        rounds['ESWN'.indexOf(String(e.bakaze))] +
        ['一', '二', '三', '四'][Number(e.kyoku) - 1] +
        '局' +
        (e.honba ? ' ' + e.honba + '本' : '');
      reset = true;
      batch = [];
      turn = 1;
      active = true;
    }
    if (
      active &&
      e.actor === seat &&
      ['dahai', 'reach', 'chi', 'pon', 'ankan', 'kakan', 'daiminkan', 'hora'].includes(e.type)
    ) {
      jobs.push({ batch, at, round, turn, reset });
      batch = [];
      reset = false;
      if (e.type === 'dahai') turn++;
    }
    if (e.type === 'hora' || e.type === 'ryukyoku') {
      active = false;
      batch = [];
      continue;
    }
    if (active) batch.push(e);
  }
  if (active) throw Error('最后一局缺少结算事件');
  signal.throwIfAborted();
  let pending: Option[] | undefined,
    results: StepAnalysisResult[] = [];
  if (typeof ai === 'function') {
    if (!half || bot !== 'C') throw Error('原生查询仅支持半庄和 Miai C');
    results = await ai(
      seat,
      jobs.map((j) => j.batch),
      signal,
    );
    if (results.length !== jobs.length) throw Error('分析返回的动作数不匹配');
  } else await ai.open(session, seat, bot, !half, 64);
  for (const [i, job] of jobs.entries()) {
    signal.throwIfAborted();
    const { at, turn, round, batch, reset } = job,
      e = events[at];
    if (reset) {
      if (typeof ai !== 'function') await ai.reset(session);
      pending = undefined;
    }
    const result =
      typeof ai === 'function' ? results[i] : batch.length ? await ai.feed(session, batch) : null;
    const opts = options(result);
    const choices = pending && e.type === 'dahai' ? pending : opts.ordinary;
    if (choices.length > 1) game.moves.push({ ...judge(e, choices), at, round, turn });
    pending = e.type === 'reach' ? opts.afterReach : undefined;
    progress((at + 1) / events.length);
  }
  if (!game.moves.some((m) => m.rank !== null)) throw Error('未找到这个座位可评分的决策。');
  signal.throwIfAborted();
  return game;
}
