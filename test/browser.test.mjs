import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { viewpoint, parseLink, pickRows, prepareList } from '../browser/links.mjs';
import { openReplay, recordFromReply } from '../browser/record.mjs';
import { targetId, readLinks } from '../src/import/browser.ts';
import { binarySoul } from '../src/import/soul.ts';

const uid = 12345678;
const link = (n, id = uid) =>
  'https://game.maj-soul.com/1/?paipu=261221-11111111-2222-3333-4444-' +
  String(n).padStart(12, '0') +
  '_a' +
  viewpoint(id);
const row = (n) => [4, 7, uid, 11].map((id) => link(n, id));
test('Select links by player viewpoint even when the seat changes. Keep table order and deduplicate.', () => {
  const found = new Map();
  pickRows([row(1), row(1), row(2).reverse(), row(3)], uid, found, 2);
  assert.deepEqual(
    [...found.values()].map((l) => [l.seat, l.url]),
    [
      [2, link(1)],
      [1, link(2)],
    ],
  );
  assert.equal(targetId(link(1)), uid);
  assert.equal(targetId('https://amae-koromo.sapk.ch/player/' + uid + '/16.12.9'), uid);
  assert.equal(parseLink(link(1).replace('game.maj-soul.com', 'not.example')), null);
  assert.throws(() => prepareList([link(1), link(2, 13)]));
});
function number(n) {
  return n < 128 ? [n] : [(n & 127) | 128, ...number(n >>> 7)];
}
function f(i, x) {
  if (typeof x === 'number') return [...number(i * 8), ...number(x)];
  const b = typeof x === 'string' ? Buffer.from(x) : x;
  return [...number(i * 8 + 2), ...number(b.length), ...b];
}
const wrap = (s, b) => [...f(1, '.lq.' + s), ...f(2, b)];
const opening = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '1p', '2p', '3p', '4p'];
const hand = wrap('RecordNewRound', [
  ...f(4, '1z'),
  ...f(5, Array(4).fill(number(25000)).flat()),
  ...[7, 8, 9, 10].flatMap((i) => opening.flatMap((t) => f(i, t))),
  ...f(7, '5p'),
]);
const detail = wrap(
  'GameDetailRecords',
  [hand, wrap('RecordDiscardTile', [...f(2, '5p'), ...f(5, 1)]), wrap('RecordLiuJu', [])].flatMap((r) =>
    f(3, f(3, r)),
  ),
);
function frame(l, end = 2) {
  const head = [
    ...f(1, l.uuid),
    ...f(2, 1),
    ...f(3, end),
    ...f(5, f(3, f(2, 12))),
    ...[uid, 11, 12, 13].flatMap((id, i) => f(11, [...f(1, id), ...f(2, i), ...f(3, 'P' + i)])),
  ];
  return Buffer.from([3, 1, 0, ...f(2, [...f(3, head), ...f(4, detail)])]);
}
test('Accept only the requested completed replay, with a confirmed matching player', async () => {
  const l = parseLink(link(1));
  assert.equal(recordFromReply(frame(l), l.uuid, '0'), undefined);
  assert.equal(recordFromReply(frame(l, 0), l.uuid, l.view), undefined);
  assert.equal(recordFromReply(frame(l), parseLink(link(2)).uuid, l.view), undefined);
  const page = new EventEmitter();
  page.goto = async () => {
    const ws = new EventEmitter();
    page.emit('websocket', ws);
    ws.emit('framereceived', { payload: frame(l) });
    return { ok: () => true };
  };
  const result = await openReplay(page, l, 300);
  assert.equal(result.seat, 0);
  assert.equal(result.player, 'P0');
  assert.deepEqual(
    binarySoul(Buffer.from(result.bytes, 'base64')).events.map((e) => e.type),
    ['start_kyoku', 'tsumo', 'dahai', 'ryukyoku'],
  );
});
test('Read one ahead, finish pending inference on error, cache successes and resume', async () => {
  const before = globalThis.fetch,
    store = new Map(),
    requests = [];
  globalThis.window = new EventTarget();
  globalThis.localStorage = { getItem: (key) => store.get(key), setItem: (key, v) => store.set(key, v) };
  const links = [1, 2, 3].map((i) => parseLink(link(i)));
  let read = 0,
    fail = true,
    scoring = 0,
    overlap = 0,
    stop = 0;
  globalThis.fetch = async (url, req) => {
    const { op, url: source } = JSON.parse(req.body);
    if (url.endsWith('engine')) return Response.json({ native: true });
    if (op === 'read') {
      read++;
      requests.push(source);
      if (scoring) overlap++;
      if (read === 2 && fail) return Response.json({ error: '未能加载' }, { status: 400 });
      return Response.json({
        uuid: parseLink(source).uuid,
        player: 'P0',
        seat: 0,
        when: read,
        bytes: Buffer.from(detail).toString('base64'),
      });
    }
    if (url.endsWith('score')) {
      scoring++;
      await new Promise((r) => setTimeout(r, 25));
      scoring--;
      return Response.json([
        [
          { mjai: { type: 'dahai', pai: '5p', tsumogiri: true }, prob: 0.95 },
          { mjai: { type: 'dahai', pai: '3p' }, prob: 0.05 },
        ],
      ]);
    }
    if (op === 'stop') stop++;
    return Response.json({});
  };
  try {
    let last;
    const run = () => readLinks(links, new AbortController().signal, (v) => (last = v));
    await assert.rejects(run(), /未能加载/);
    assert.equal(last.games, 1);
    assert.equal(last.failed, 1);
    fail = false;
    await run();
    assert.equal(last.cached, 1);
    assert.equal(last.games, 3);
    assert.equal(stop, 2);
    assert.equal(requests.length, 4);
    assert.equal(requests.filter((x) => x === links[0].url).length, 1);
    assert.equal(last.first, 3);
    assert.equal(last.total, 3);
  } finally {
    globalThis.fetch = before;
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});
