import { useMemo, useState } from 'react';
import { summary, placement } from '../game/results.ts';
import { Entry, combined } from '../game/history.ts';
import { styles, pct } from '../game/review.ts';
import { Icon } from './Icons.tsx';
import { TrainingGoal } from './TrainingGoal.tsx';
import { Trend } from './Trend.tsx';
import { loadGoal } from '../game/goal.ts';
import { Tile } from './Tile.tsx';

export function Metrics({ items }: { items: Entry[] }) {
  const r = useMemo(() => summary(items), [items]);
  return (
    <div className="metrics">
      {['和了率', '放铳率', '立直率', '副露率', '平均起手向听'].map((name, i) => {
        const value = [r.wins, r.losses, r.riichi, r.open][i];
        return (
          <div key={name}>
            <span>{name}</span>
            <strong>{i === 4 ? (r.shanten?.toFixed(2) ?? '—') : r.n ? pct(value / r.n) : '—'}</strong>
            <small>{i === 4 ? '配牌 13 张' : value + ' / ' + r.n + ' 局'}</small>
          </div>
        );
      })}
    </div>
  );
}
export function Home({
  openImport,
  all,
  start,
  history,
  resume,
  info,
}: {
  openImport: () => void;
  all: Entry[];
  start: () => void;
  history: (id?: string) => void;
  resume?: () => void;
  info: () => void;
}) {
  const [goal, setGoal] = useState(loadGoal);
  const [mode, setMode] = useState(0);
  const [source, filter] = useState('all');
  const items = useMemo(
    () =>
      all.filter(
        (g) =>
          (source === 'all' || (source === 'import') === Boolean(g.source)) &&
          (!mode || (mode === 1 ? g.half : !g.half)),
      ),
    [all, mode, source],
  );
  const r = useMemo(() => summary(items), [items]);
  const v = combined(items);
  return (
    <div className="lobby">
      <div className="hero">
        <div className="heroArt" aria-hidden="true">
          <div className="sun" />
          <div className="fan">
            {['2s', '3s', '1s', '4s', '5sr'].map((t) => (
              <Tile pai={t} key={t} w={84} />
            ))}
          </div>
        </div>
        <div className="heroText">
          <span>
            <i /> MIAI 2612　/　本地陪练
          </span>
          <h1>四人立直麻将</h1>
          <p>与三家 Miai 对局，切牌后查看一选和二选。</p>
          <div className="buttons">
            <button className="gold" onClick={resume ?? start}>
              {resume ? '继续对局' : '开始对局'}
              <Icon name="next" />
            </button>
            <button onClick={() => history()}>
              <Icon name="history" />
              我的牌谱
            </button>
            <button onClick={openImport}>导入牌谱</button>
          </div>
        </div>
      </div>
      <div className="between scope">
        <h2>
          个人成绩
          <button className="plain" onClick={info} aria-label="统计说明">
            <Icon name="info" size={16} />
          </button>
        </h2>
        <select
          className="sources"
          aria-label="成绩来源"
          value={source}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="all">所有来源</option>
          <option value="local">本地陪练</option>
          <option value="import">导入牌谱</option>
        </select>
        <div className="tabs">
          {['全部', '东南战', '东风战'].map((label, i) => (
            <button className={mode === i ? 'sel' : ''} key={label} onClick={() => setMode(i)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <TrainingGoal totals={v} goal={goal} setGoal={setGoal} />
      <section className="overall">
        <div className="metrics">
          {['完赛场数', '累计小局', '平均顺位', '一选率', '前二率', '恶手率'].map((name, i) => (
            <div key={name}>
              <span>{name}</span>
              <strong>
                {
                  [
                    r.finished,
                    r.n,
                    r.avg?.toFixed(2) ?? '—',
                    ...[v.first, v.two, v.bad].map((n) => (v.n ? pct(n / v.n) : '—')),
                  ][i]
                }
              </strong>
            </div>
          ))}
        </div>
        <Metrics items={items} />
      </section>
      <Trend items={items} goal={goal} history={history} />
      <div className="homeRow">
        <section className="ranking">
          <h3>
            <Icon name="chart" />
            顺位分布<small>{r.finished} 场完赛</small>
          </h3>
          {r.ranks.map((n, i) => (
            <div key={i}>
              <span>{i + 1} 位</span>
              <div className="bar">
                <i style={{ width: (r.finished ? (100 * n) / r.finished : 0) + '%' }} />
              </div>
              <b>{r.finished ? pct(n / r.finished) : '—'}</b>
              <small>{n} 场</small>
            </div>
          ))}
        </section>
        <section className="lastGames">
          <h3>
            <Icon name="list" />
            最近对局
            <a href="/player" target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>
              玩家查询 ↗
            </a>
            <button className="plain more" onClick={() => history()}>
              全部牌谱 <Icon name="next" size={14} />
            </button>
          </h3>
          {!items.length ? (
            <div className="noneYet">
              <Icon name="history" size={30} />
              <b>暂无对局</b>
              <span>完成第一次选择后，牌谱会自动保存在这个浏览器里。</span>
            </div>
          ) : (
            items.slice(0, 4).map((g) => {
              const st = g.decisions;
              return (
                <button key={g.id} onClick={() => history(g.id)}>
                  <span className={'badge ' + (g.finished ? 'good' : '')}>
                    {g.finished ? '第 ' + placement(g) + ' 位' : '未完赛'}
                  </span>
                  <span>
                    {g.source
                      ? g.source + ' · ' + g.player
                      : (g.half ? '东南战' : '东风战') + ' · ' + styles[g.bot]}
                  </span>
                  <small>
                    {new Date(g.date).toLocaleString('zh-CN', {
                      month: 'numeric',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                  </small>
                  <b>{g.scores[g.seat].toLocaleString()} 点</b>
                  <small>恶手 {st.n ? pct(st.bad / st.n) : '—'}</small>
                  <Icon name="next" size={15} />
                </button>
              );
            })
          )}
        </section>
      </div>
      <footer>
        <span>共 {v.n} 次有效决策　·　小局统计含未完赛场次中已结束的局</span>
        <a href="./licenses/NOTICE.txt" target="_blank" rel="noreferrer">
          Miai Mahjong by nanomena ↗
        </a>
      </footer>
    </div>
  );
}
