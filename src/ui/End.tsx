import { indexEntry } from '../game/history.ts';
import type { Reveal } from '../game/driver.ts';
import { declared, isRon, markers, winnerTiles } from '../game/bonus.ts';
import { Bonus } from './Bonus.tsx';
import { YAKU } from '../game/tiles.ts';
import { names } from './Board.tsx';
import { Tile } from './Tile.tsx';
import { Metrics } from './Home.tsx';
import { placement } from '../game/results.ts';
import { Stats, tone } from './Review.tsx';
import { Icon } from './Icons.tsx';
import { type Decision, type RecordData, title, verdict, pct } from '../game/review.ts';
export function End({
  r,
  game,
  next,
  history,
  home,
  hide,
  last,
}: {
  r: Reveal;
  game: RecordData;
  next: () => void;
  history: () => void;
  home: () => void;
  hide: () => void;
  last?: Decision;
}) {
  const who = (s: number) => names[(s - game.seat + 4) % 4];
  const wins = r.events.filter((e) => e.type === 'hora');
  const changes = r.events
    .filter((e) => e.type === 'hora' || e.type === 'ryukyoku')
    .map((e) => e.deltas as number[])
    .reduce((a, d) => a.map((n, i) => n + (d?.[i] ?? 0)), [0, 0, 0, 0]);
  return (
    <div className="dialog endview" role="dialog" aria-labelledby="settlement-title">
      <h2 id="settlement-title">
        <span>
          {game.finished
            ? '对局结束 · 第 ' + placement(game) + ' 位 · ' + game.scores[game.seat].toLocaleString() + ' 点'
            : wins.length
              ? '本局和牌'
              : '流局'}
        </span>
        <button className="hideSettlement" onClick={hide} title="隐藏结算，查看牌桌（Esc）" autoFocus>
          <Icon name="eye" size={16} /> 隐藏结算
        </button>
      </h2>
      {last && (
        <div className="finalChoice">
          <div>
            <small>本局最后决策</small>
            <strong>{title(last.move)}</strong>
            <span className={'badge ' + tone(last)}>{verdict(last)}</span>
          </div>
          {last.best.length > 0 && (
            <div>
              {last.best.map(({ move, p }, i) => (
                <span key={i}>
                  <small>{i === 0 ? '一选' : '二选'}</small> {title(move)} · {pct(p)}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {wins.map((m, i) => {
        const actor = m.actor as number,
          res = r.wins.find((w) => w.seat === actor),
          hand = r.hands[actor];
        const ron = isRon(m);
        const { tiles, winning } = winnerTiles(hand, m, game.events);
        const riichi = declared(game.events, actor) || !!res?.yaku.some((y) => y === 2 || y === 18);
        const dora = markers(r.dora),
          ura = riichi ? markers(m.ura_markers) : [];
        const counted = res?.yakuman || (ron && !winning) ? undefined : tiles;
        const yaku = res?.yaku.filter(
          (y) => !(counted && ((y === 31 && dora.length) || (y === 33 && ura.length))),
        );
        return (
          <div key={i}>
            <h3>
              {who(actor)}
              {ron ? '荣和 · ' + who(m.target as number) + '放铳' : '自摸'}{' '}
              {res && (res.yakuman ? '役满' : res.han + ' 番 ' + res.fu + ' 符')}
            </h3>
            <div className="winning">
              {tiles.map((p, k) => (
                <span
                  key={k}
                  className={winning && k === tiles.length - 1 ? 'ronTile' : undefined}
                  title={winning && k === tiles.length - 1 ? '荣和牌' : undefined}
                >
                  <Tile w={28} pai={p} />
                </span>
              ))}
            </div>
            {!!yaku?.length && <p>{yaku.map((y) => YAKU[y] ?? '役 ' + y).join(' · ')}</p>}
            <div className="bonusBox">
              <Bonus indicators={dora} tiles={counted} />
              {riichi && <Bonus ura indicators={ura} tiles={counted} />}
            </div>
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
