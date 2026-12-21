import { type Decision, type RecordData, options, judge } from './review.ts';
import type { AiClient } from '../ai/client.ts';

// Replay just the selected hand, never the full-information log or another seat's tiles.
// Keep review separate from live sessions and serialize quick next/previous requests.
let queue = Promise.resolve();
export function reanalyze(ai: AiClient, game: RecordData, move: Decision, signal: AbortSignal) {
  const run = queue.then(async () => {
    signal.throwIfAborted();
    let start = move.at - 1;
    while (start >= 0 && game.events[start].type !== 'start_kyoku') start--;
    if (start < 0) throw Error('缺少起手信息');
    const prev = game.events[move.at - 1];
    const declared = prev.type === 'reach' && prev.actor === game.seat && move.move.type === 'dahai';
    await ai.open('review', game.seat, game.bot, !game.half, 64);
    const events = game.events.slice(start, move.at - Number(declared));
    let result;
    // Split up long hands so that cancelling a review releases the worker promptly.
    for (let i = 0; i < events.length; i += 8) {
      signal.throwIfAborted();
      result = await ai.feed('review', events.slice(i, i + 8));
    }
    const choices = options(result ?? null);
    const score = judge(move.move, declared ? choices.afterReach : choices.ordinary, move.rank !== null);
    if (!score.best.length) throw Error('缺少候选动作');
    return { ...move, ...score };
  });
  queue = run.then(
    () => {},
    () => {},
  );
  return run;
}
