import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bonusCount, declared, doraFrom, winnerTiles } from '../src/game/bonus.ts';
import { readText } from '../src/import/read.ts';
import { soul } from '../src/import/soul.ts';

test('Indicator cycles for wind, dragon, numbered tiles and reds; stacked indicators count separately', () => {
  assert.deepEqual(['W', 'N', 'C', 'P', 'F', '9p', '9m', '9s', '5sr'].map(doraFrom), [
    'N',
    'E',
    'P',
    'F',
    'C',
    '1p',
    '1m',
    '1s',
    '6s',
  ]);
  assert.equal(bonusCount(['4p', '4p', 'N'], ['5pr', '5p', 'E']), 5);
  assert.equal(bonusCount(['W'], ['S', 'P']), 0);
});
test('Ron includes the discarded tile exactly once, including simultaneous wins and chankan', () => {
  const hand = { hand: ['N', '2m', '3m'], melds: [['1p', '1p', '1p', '1p']] };
  const win = { type: 'hora', target: 0, actor: 2, ura_markers: ['W'] };
  const events = [{ type: 'dahai', actor: 0, pai: 'N' }, { ...win, actor: 3 }, win, { type: 'end_kyoku' }];
  const { tiles, winning } = winnerTiles(hand, win, events);
  assert.equal(winning, 'N');
  assert.equal(bonusCount(win.ura_markers, tiles), 2);
  assert.equal(bonusCount(['9p'], tiles), 4);
  assert.equal(winnerTiles(hand, { ...win, pai: 'N' }, events).tiles.length, 8);
  assert.equal(winnerTiles(hand, win, [{ type: 'kakan', actor: 0, pai: '5pr' }, win]).winning, '5pr');
  assert.equal(winnerTiles(hand, win, [...events, { type: 'start_kyoku' }]).winning, undefined);
});
test('Tsumo hand already includes the winning tile and riichi is per winner and per hand', () => {
  const hand = { hand: ['1s', '1s'], melds: [] };
  const win = { type: 'hora', target: 1, actor: 1, pai: '1s' };
  assert.equal(winnerTiles(hand, win, []).tiles.length, 2);
  const events = [{ type: 'reach_accepted', actor: 1 }, win];
  assert.equal(declared(events, 1), true);
  assert.equal(declared(events, 2), false);
  assert.equal(declared([...events, { type: 'start_kyoku' }], 1), false);
});
test('Tenhou JSON shows ura only to the riichi winner of a double ron', async () => {
  const tiles = [11, 12, 13, 21, 22, 23, 34, 53, 36, 41, 41, 41, 42];
  const row = [
    [0, 0, 0],
    [25000, 25000, 25000, 25000],
    [29],
    [44, 52],
    tiles,
    [39],
    ['r60'],
    tiles,
    [19],
    [60],
    tiles,
    [],
    [],
    tiles,
    [],
    [],
    ['和了', [2000, -2000, 0, 0], [0, 1, 0], [0, -1000, 1000, 0], [2, 1, 2]],
  ];
  const { events } = await readText(JSON.stringify({ log: [row] }));
  const wins = events.filter((e) => e.type === 'hora');
  assert.deepEqual(wins[0].ura_markers, ['N', '5pr']);
  assert.equal(wins[1].ura_markers, undefined);
  assert(events.filter((e) => e.type !== 'hora').every((e) => !e.ura_markers));
});
test('Mahjong Soul keeps li_doras on the winner’s settlement event', () => {
  const { events } = soul([
    { name: 'RecordHule', data: { hules: [{ seat: 1, zimo: true, li_doras: ['7z', '0p'] }] } },
  ]);
  assert.deepEqual(events[0].ura_markers, ['C', '5pr']);
});
