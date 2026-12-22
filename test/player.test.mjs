import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculate, playerSeat } from '../src/import/player.ts';
import { analyze } from '../src/import/analyze.ts';
const replay = {
  half: true,
  source: 'MJAI',
  names: ['one', 'two', 'three', 'four'],
  events: [
    {
      type: 'start_kyoku',
      bakaze: 'E',
      kyoku: 1,
      honba: 0,
      kyotaku: 0,
      oya: 0,
      dora_marker: '1m',
      scores: [25000, 25000, 25000, 25000],
      tehais: Array.from({ length: 4 }, () => [
        '1m',
        '2m',
        '3m',
        '4m',
        '5m',
        '6m',
        '1s',
        '2s',
        '3s',
        '4s',
        '5s',
        '6s',
        'E',
      ]),
    },
    { type: 'tsumo', actor: 0, pai: '7p' },
    { type: 'dahai', actor: 0, pai: '7p', tsumogiri: true },
    { type: 'tsumo', actor: 1, pai: '9p' },
    { type: 'dahai', actor: 1, pai: '9p', tsumogiri: true },
    { type: 'ryukyoku', deltas: [0, 0, 0, 0] },
  ],
};
test('Matches exact nickname and rejects ambiguous players', () => {
  assert.equal(playerSeat(replay, 'two'), 1);
  assert.equal(playerSeat(replay, 'tw'), -1);
  assert.equal(playerSeat({ ...replay, names: ['A', 'B', 'B', 'C'] }, 'B'), -1);
});
test('Native and browser scoring see only the target seat and agree on its decision', async () => {
  const result = {
    top_k: [
      { mjai: replay.events[4], prob: 0.005 },
      { mjai: { type: 'dahai', pai: 'E' }, prob: 0.995 },
    ],
  };
  const cb = async (seat, batches) => {
    assert.equal(seat, 1);
    assert.equal(batches.length, 1);
    assert.deepEqual(batches[0][0].tehais[2], Array(13).fill('?'));
    assert.equal(batches[0][1].pai, '?');
    assert.equal(batches[0].at(-1).pai, '9p');
    return [result];
  };
  const score = (ai) => analyze(ai, replay, 1, true, 'C', new AbortController().signal, () => {});
  const a = await score(cb),
    b = await score({ open: async () => {}, reset: async () => {}, feed: async () => result });
  assert.deepEqual(a.moves, b.moves);
  assert.equal(a.moves[0].bad, true);
});
test('Even 100 identical input files produce only one scored game', async () => {
  const f = new File([JSON.stringify(replay)], 'same.json');
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url) =>
      Response.json(
        url.endsWith('/engine')
          ? { native: true }
          : [
              [
                { mjai: replay.events[4], prob: 0.975 },
                { mjai: { type: 'dahai', pai: 'E' }, prob: 0.025 },
              ],
            ],
      );
    const out = await calculate('two', Array(100).fill(f), 100, new AbortController().signal, () => {});
    assert.equal(out.duplicate, 99);
    assert.equal(out.total, 1);
    assert.equal(out.first, 1);
    assert.equal(out.games, 1);
  } finally {
    globalThis.fetch = original;
  }
});
