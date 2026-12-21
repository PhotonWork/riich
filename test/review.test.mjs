import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judge, options, stats } from '../src/game/review.ts';
import { applyEvents, emptyTable } from '../src/game/table.ts';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { initSync, Game } from '../src/engine/mahjong_engine.js';
const cut = (pai, tsumogiri = false) => ({ type: 'dahai', pai, tsumogiri });
const a = cut('5m'),
  b = cut('5m', true),
  c = cut('5mr');
const opts = (p) => [
  { move: a, p: 0.8 },
  { move: b, p: 0.2 - p },
  { move: c, p },
];
test('Miai marks strictly below one percent, separates red, hand and drawn tiles', () => {
  const list = opts(0.01);
  assert.equal(judge(c, list).bad, false);
  assert.equal(judge(c, opts(0.009999)).bad, true);
  assert.equal(judge(b, list).rank, 2);
  assert.equal(judge(a, list).rank, 1);
  assert.equal(judge(b, opts(0.1)).rank, 2);
  assert.equal(judge(c, opts(0.1)).rank, 2);
});
test('Only judged choices count, including low-probability choices beyond top eight', () => {
  const list = Array.from({ length: 10 }, (_, i) => ({
    move: cut(String(i)),
    p: i === 0 ? 0.955 : (10 - i) * 0.001,
  }));
  const result = [
    judge(cut('9'), list),
    judge(cut('0'), list),
    judge(a, [{ move: a, p: 1 }]),
    judge(a, opts(0.01), false),
    judge(c, opts(0.01).slice(0, 2)),
    judge(c, []),
  ];
  assert.deepEqual(stats(result), { n: 2, two: 1, first: 1, bad: 1 });
  assert.equal(result[0].best.length, 2);
  assert.equal(result[0].bad, true);
});
test('Declaration is grouped before the conditional riichi discard', () => {
  const declare = (m, prob) => ({ mjai: { ...m, type: 'reach_dahai' }, prob });
  const result = options({ top_k: [{ mjai: a, prob: 0.4 }, declare(a, 0.35), declare(b, 0.25)] });
  assert.equal(judge({ type: 'reach' }, result.ordinary).rank, 1);
  assert.equal(judge(b, result.afterReach).rank, 2);
  assert.equal(judge(b, result.afterReach).p, 0.25 / 0.6);
});
test('Bundled Miai package matches the official SHA-256', () => {
  assert.equal(
    createHash('sha256').update(readFileSync('public/models/riichi-4p-2612.safetensors')).digest('hex'),
    '00c647edef44bccef45b5df36ee5f2181fc6070bd26253968461dcb3892bae04',
  );
});
test('The local table hides opponent tiles. A recorded prefix restores the hand.', () => {
  initSync({ module: readFileSync('src/engine/mahjong_engine_bg.wasm') });
  const game = new Game(197, true);
  for (let seat = 0; seat < 4; seat++) {
    const events = JSON.parse(game.events(seat));
    const hand = events.find((e) => e.type === 'start_kyoku');
    hand.tehais.forEach((tiles, i) => assert(tiles.every((t) => (t === '?') === (i !== seat))));
    const t = applyEvents(emptyTable(seat), events);
    assert.equal(t.hand.length, 13);
    assert.equal(t.drawn !== null, seat === hand.oya);
  }
  game.free();
});
