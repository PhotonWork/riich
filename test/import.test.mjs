import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readText, viewOf } from '../src/import/read.ts';
import { binarySoul } from '../src/import/soul.ts';
import { gzipSync } from 'node:zlib';
const hand = '1m 2m 3m 1p 2p 3p 4s 0s 6s 1z 1z 1z 2z'.split(' ');
const start = {
  name: '.lq.RecordNewRound',
  data: {
    scores: [25000, 25000, 25000, 25000],
    doras: ['9p'],
    tiles0: [...hand, '9s'],
    tiles1: hand,
    tiles2: hand,
    tiles3: hand,
  },
};
const discard = { name: '.lq.RecordDiscardTile', data: { seat: 0, tile: '9s', moqie: true } };
const finish = {
  name: '.lq.RecordHule',
  data: { hules: [{ seat: 1, zimo: false }], delta_scores: [-1000, 1000, 0, 0] },
};
test('Soul records: fourth seat sees neither dealer hand nor dealer draw', async () => {
  const data = await readFile(new Blob([gzipSync(JSON.stringify({ records: [start, discard, finish] }))]));
  const v = viewOf(data, 3);
  assert.deepEqual(v.events[0].tehais[0], Array(13).fill('?'));
  assert.equal(v.events[0].tehais[3][7], '5sr');
  assert.equal(v.events[1].pai, '?');
  assert.equal(v.events[2].pai, '9s');
  assert.equal(v.events[3].target, 0);
  assert.deepEqual(v.scores, [24000, 26000, 25000, 25000]);
});
test('Tenhou JSON, red five and drawn discard', async () => {
  const tiles = [11, 12, 13, 21, 22, 23, 34, 53, 36, 41, 41, 41, 42];
  const row = [
    [0, 0, 0],
    [25000, 25000, 25000, 25000],
    [29],
    [],
    tiles,
    [39],
    [60],
    tiles,
    [],
    [],
    tiles,
    [],
    [],
    tiles,
    [],
    [],
    ['和了', [-1000, 1000, 0, 0], [1, 0, 1]],
  ];
  const replay = await readText(JSON.stringify({ log: [row] }));
  assert.equal(replay.events[2].tsumogiri, true);
  assert.equal(replay.events[0].tehais[0][7], '5sr');
  assert.equal(replay.events[3].actor, 1);
});
test('A Mahjong Soul share page alone cannot be analyzed', async () => {
  await assert.rejects(() => readText('https://game.maj-soul.com/1/?paipu=123'), /分享链接/);
});
test('Decode both wrapped and unwrapped GameDetailRecords', () => {
  function v(n) {
    return n < 128 ? [n] : [(n & 127) | 128, ...v(n >>> 7)];
  }
  function field(id, value) {
    const b = typeof value === 'string' ? [...Buffer.from(value)] : value;
    return [...v(id * 8 + 2), ...v(b.length), ...b];
  }
  const wrap = (name, payload) => [...field(1, '.lq.' + name), ...field(2, payload)];
  const round = wrap('RecordNewRound', [
    ...field(4, '9p'),
    ...field(5, [...v(25000), ...v(25000), ...v(25000), ...v(25000)]),
    ...[7, 8, 9, 10].flatMap((k) => hand.flatMap((t) => field(k, t))),
    ...field(7, '9s'),
  ]);
  const record = [
    ...field(3, field(3, round)),
    ...field(3, field(3, wrap('RecordDiscardTile', [...field(2, '9s'), 40, 1]))),
    ...field(3, field(3, wrap('RecordLiuJu', []))),
  ];
  for (const data of [record, wrap('GameDetailRecords', record)]) {
    const replay = binarySoul(Uint8Array.from(data));
    assert.deepEqual(
      replay.events.map((e) => e.type),
      ['start_kyoku', 'tsumo', 'dahai', 'ryukyoku'],
    );
  }
});
