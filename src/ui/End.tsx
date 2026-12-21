import { indexEntry } from '../game/history.ts';
import type { Reveal } from '../game/driver.ts';
import { YAKU, sortTiles } from '../game/tiles.ts';
import { names } from './Board.tsx';
import { Tile } from './Tile.tsx';
import { Metrics } from './Home.tsx';
import { placement } from '../game/results.ts';
import { Stats } from './Review.tsx';
import type { RecordData } from '../game/review.ts';
export function End({
  r,
  game,
  next,
  history,
  home,
}: {
  r: Reveal;
  game: RecordData;
  next: () => void;
  history: () => void;
  home: () => void;
}) {
  const who = (s: number) => names[(s - game.seat + 4) % 4];
  const wins = r.events.filter((e) => e.type === 'hora');
  const changes = r.events
    .filter((e) => e.type === 'hora' || e.type === 'ryukyoku')
    .map((e) => e.deltas as number[])
    .reduce((a, d) => a.map((n, i) => n + (d?.[i] ?? 0)), [0, 0, 0, 0]);
  return (
    <div className="dialog endview" role="dialog">
      <h2>
        {game.finished
          ? '对局结束 · 第 ' + placement(game) + ' 位 · ' + game.scores[game.seat].toLocaleString() + ' 点'
          : wins.length
            ? '本局和牌'
            : '流局'}
      </h2>
      {wins.map((m, i) => {
        const actor = m.actor as number,
          res = r.wins.find((w) => w.seat === actor),
          hand = r.hands[actor];
        const ron = m.target !== actor;
        return (
          <div key={i}>
            <h3>
              {who(actor)}
              {ron ? '荣和 · ' + who(m.target as number) + '放铳' : '自摸'}{' '}
              {res && (res.yakuman ? '役满' : res.han + ' 番 ' + res.fu + ' 符')}
            </h3>
            <div className="winning">
              {[...sortTiles(hand.hand), ...hand.melds.flat(), ...(ron && m.pai ? [String(m.pai)] : [])].map(
                (p, k) => (
                  <Tile w={Math.min(28, window.innerWidth / 21)} key={k} pai={p} />
                ),
              )}
            </div>
            <p>{res?.yaku.map((y) => YAKU[y] ?? '役 ' + y).join(' · ')}</p>
          </div>
        );
      })}
      {[0, 1, 2, 3]
        .sort((a, b) => game.scores[b] - game.scores[a])
        .map((s, i) => (
          <div className="rank" key={s}>
            <span>
              {i + 1}　{who(s)}
            </span>
            <b>{game.scores[s].toLocaleString()}</b>
            <em className={changes[s] < 0 ? 'bad' : 'great'}>
              {changes[s] > 0 ? '+' : ''}
              {changes[s]}
            </em>
          </div>
        ))}
      <Stats list={game.moves} />
      {game.finished && <Metrics items={[indexEntry(game)]} />}
      <div className="between">
        <button onClick={home}>返回主页</button>
        <button onClick={history}>回看记录</button>
        <button className="gold" onClick={next}>
          {game.finished ? '再来一场' : '下一局'}
        </button>
      </div>
    </div>
  );
}
