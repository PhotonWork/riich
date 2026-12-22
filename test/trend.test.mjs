import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectGames, trendPoints, localDay, limits } from '../src/game/trend.ts';
const game = (i, n = 100, bad = 10, first = 75) => ({
  id: i,
  date: new Date(2026, 0, i, 12).getTime(),
  finished: true,
  decisions: { n, first, bad },
});
test('Sort by saved date, filter out empty and incomplete sessions before taking recent games', () => {
  const rows = [
    ...Array.from({ length: 110 }, (_, i) => game(i + 1)),
    game(111, 0),
    { ...game(112), finished: false },
  ].reverse();
  assert.equal(selectGames(rows, 'all').length, 110);
  assert.equal(selectGames(rows, '50')[0].id, 61);
  assert.equal(selectGames(rows, '100')[0].id, 11);
  assert.equal(selectGames(rows, '50').at(-1).id, 110);
  assert.equal(rows[0].id, 112);
});
test('Custom dates include local midnight and final millisecond; either endpoint may be empty', () => {
  const rows = [game(1), game(2), game(3), game(4)];
  rows[1].date = new Date(2026, 0, 2).getTime();
  rows[2].date = new Date(2026, 0, 4).getTime() - 1;
  assert.equal(localDay(rows[2].date), '2026-01-03');
  const ids = (a, b) => selectGames(rows, 'dates', a, b).map((g) => g.id);
  assert.deepEqual(ids('2026-01-02', '2026-01-03'), [2, 3]);
  assert.deepEqual(ids('', '2026-01-02'), [1, 2]);
  assert.deepEqual(ids('2026-01-04', ''), [4]);
  assert.deepEqual(ids('2026-01-03', '2026-01-01'), []);
});
test('Rolling rates weight decisions, use only past games and remove the sixth oldest result', () => {
  const entries = [game(1, 10, 4, 6), game(2, 90, 6, 64), game(3), game(4), game(5), game(6)];
  const out = trendPoints(entries, true);
  assert.equal(out[0].span, 1);
  assert.equal(out[1].first, 70);
  assert.equal(out[1].bad, 10);
  assert.equal(out[5].span, 5);
  assert.equal(out[5].n, 490);
  assert.equal(out[5].bad, 4600 / 490);
  assert.equal(trendPoints(entries, false)[1].bad, 600 / 90);
});
test('Chart scales include all data and goals, including flat and extreme cases', () => {
  for (const values of [[0], [100], [7.5], [8.3, 9.1], [0, 100], [0, 1, 2], [51, 68], [94, 99]]) {
    for (const goal of [undefined, 0, 7.5, 78.5, 100]) {
      const { start, end } = limits(values, goal);
      assert(start >= 0 && end <= 100 && start < end);
      for (const v of [...values, goal ?? values[0]]) assert(v >= start && v <= end);
    }
  }
});
