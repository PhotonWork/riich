import type { AiClient } from '../ai/client.ts';
import { judge, options, rounds, type Option, type RecordData } from '../game/review.ts';
import { viewOf } from './read.ts';
import type { Replay } from './tenhou.ts';
import type { MjaiEvent as E } from '../ai/protocol.ts';
export async function analyze(
  ai: AiClient,
  replay: Replay,
  seat: number,
  half: boolean,
  bot: string,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const { events, scores } = viewOf(replay, seat);
  const fingerprint = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([seat, events])),
  );
  const id =
    'import-' +
    Array.from(new Uint8Array(fingerprint))
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('');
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
  await ai.open(session, seat, bot, !half, 64);
  let round = '',
    turn = 1,
    pending: Option[] | undefined;
  let batch: E[] = [];
  let lastHand = false;
  for (let i = 0; i < events.length; i++) {
    signal.throwIfAborted();
    const e = events[i];
    if (e.type === 'start_kyoku') {
      if (lastHand) throw Error('上一局结算缺失，请使用完整牌谱');
      round =
        rounds['ESWN'.indexOf(String(e.bakaze))] +
        ['一', '二', '三', '四'][Number(e.kyoku) - 1] +
        '局' +
        (e.honba ? ' ' + e.honba + '本' : '');
      await ai.reset(session);
      batch = [];
      turn = 1;
      pending = undefined;
      lastHand = true;
    }
    if (
      e.actor === seat &&
      ['dahai', 'reach', 'chi', 'pon', 'ankan', 'kakan', 'daiminkan', 'hora'].includes(e.type) &&
      lastHand
    ) {
      const result = batch.length ? await ai.feed(session, batch) : null;
      batch = [];
      const opts = options(result);
      const choices = pending && e.type === 'dahai' ? pending : opts.ordinary;
      const score = judge(e, choices);
      if (choices.length > 1) game.moves.push({ ...score, at: i, round, turn });
      if (e.type === 'dahai') turn++;
      pending = e.type === 'reach' ? opts.afterReach : undefined;
      progress((i + 1) / events.length);
    }
    if (e.type === 'hora' || e.type === 'ryukyoku') {
      lastHand = false;
      batch = [];
      continue;
    }
    if (lastHand) batch.push(e);
  }
  if (lastHand) throw Error('最后一局缺少结算事件');
  if (!game.moves.some((m) => m.rank !== null)) throw Error('未找到这个座位可评分的决策。');
  signal.throwIfAborted();
  return game;
}
