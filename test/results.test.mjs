import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startingShanten, summary, handList } from '../src/game/results.ts';
import { compact, indexEntry } from '../src/game/history.ts';
const hand = '1m 2m 3m 1p 2p 3p 4s 5sr 6s E E E S'.split(' ');
test('Shanten recognizes standard, chiitoitsu and kokushi tenpai', () => {
  for (const h of [
    hand,
    '1m 1m 4m 4m 7p 7p 3s 3s 6s 6s E E S'.split(' '),
    '1m 9m 1p 9p 1s 9s E S W N P F C'.split(' '),
  ])
    assert.equal(startingShanten(h), 0);
  assert.equal(startingShanten('1m 1m 4m 4m 7p 7p 3s 3s 6s 6s E W S'.split(' ')), 1);
  assert.equal(startingShanten([]), null);
});
const start = { type: 'start_kyoku', bakaze: 'E', kyoku: 1, tehais: [hand] };
const game = {
  id: 'g',
  finished: true,
  seat: 0,
  scores: [24000, 25000, 25000, 26000],
  moves: [],
  events: [
    start,
    { type: 'chi', actor: 0 },
    { type: 'pon', actor: 0 },
    { type: 'hora', actor: 1, target: 0 },
    { type: 'hora', actor: 2, target: 0 },
    start,
    { type: 'ankan', actor: 0 },
    { type: 'reach_accepted', actor: 0 },
    { type: 'hora', actor: 0, target: 0 },
    start,
    { type: 'reach', actor: 0 },
    { type: 'ryukyoku' },
    start,
    { type: 'pon', actor: 0 },
  ],
};
test('Multi-ron, repeat calls, closed kans, incomplete hands and unaccepted reach', () => {
  const out = summary([indexEntry(game)]);
  assert.equal(out.finished, 1);
  assert.equal(out.n, 3);
  assert.equal(out.avg, 4);
  assert.equal(out.losses, 1);
  assert.equal(out.wins, 1);
  assert.equal(out.riichi, 1);
  assert.equal(out.open, 1);
  assert.equal(out.shanten, 0);
  assert.equal(handList(game)[1].result, '自摸');
  assert.equal(summary([indexEntry({ ...game, finished: false })]).avg, null);
});
test('Persistent records do not retain Miai candidate moves or probabilities', () => {
  const d = {
    at: 3,
    move: { type: 'none' },
    rank: 1,
    bad: false,
    best: [{ move: { type: 'none' }, p: 0.67 }],
    p: 0.67,
  };
  const stored = compact({ ...game, moves: [d] });
  assert(!('best' in stored.moves[0]) && !('p' in stored.moves[0]));
  assert.equal(stored.moves[0].rank, 1);
  assert.equal(d.best[0].p, 0.67);
});
