import { useState } from 'react';
import { Decision, RecordData, stats, title, verdict, pct, styles } from '../game/review.ts';
import { applyEvents, emptyTable } from '../game/table.ts';
import { download } from '../game/history.ts';
import { Icon } from './Icons.tsx';
import { Board } from './Board.tsx';
import { Tile } from './Tile.tsx';

export const tone = (m: Decision) => (m.bad ? 'bad' : m.rank === 1 ? 'great' : m.rank === 2 ? 'good' : '');
export function Stats({ list, info }: { list: Decision[]; info?: () => void }) {
  const { n, first, two, bad } = stats(list);
  return (
    <section className="stats">
      <h3>
        <Icon name="chart" />
        决策统计{' '}
        {info && (
          <button className="plain" onClick={info} aria-label="统计说明">
            <Icon name="info" size={16} />
          </button>
        )}
        <small>有效 {n} 次</small>
      </h3>
      <div className="numbers">
        {[first, two, bad].map((v, i) => (
          <div key={i}>
            <b>{n ? pct(v / n) : '—'}</b>
            <span>{['一选率', '前二率', '恶手率'][i]}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
export function Advice({ m }: { m?: Decision }) {
  if (!m)
    return (
      <section className="advice">
        <h3>
          <Icon name="star" />
          Miai 反馈
        </h3>
        <div className="emptyDemo">
          <div className="demoTiles">
            <Tile pai="3s" w={37} />
            <Tile pai="1s" w={39} />
            <Tile pai="2s" w={37} />
          </div>
          <strong>先切牌，再看推荐</strong>
          <span>落牌后显示 Miai 的一选和二选</span>
        </div>
      </section>
    );
  return (
    <section className="advice">
      <h3>
        <Icon name="star" />
        Miai 反馈
        <small>
          {m.round} · {m.turn} 巡
        </small>
      </h3>
      <div className="mine">
        <span>实选</span>
        {m.move.pai != null && <Tile w={22} pai={String(m.move.pai)} />}
        <strong>{title(m.move)}</strong>
        <b className={'badge ' + tone(m)}>{verdict(m)}</b>
        <span>{pct(m.p)}</span>
      </div>
      {m.best.map(({ move, p }, i) => (
        <div className="choice" key={i}>
          <span>{i ? '二选' : '一选'}</span>
          {move.pai != null && <Tile w={24} pai={String(move.pai)} />}
          <div>
            <strong>{title(move)}</strong>
            <div className="bar">
              <i style={{ width: p * 100 + '%' }} />
            </div>
          </div>
          <b>{pct(p)}</b>
        </div>
      ))}
      {m.rank === null && <small>本次没有可比较的完整结果，不计入统计。</small>}
    </section>
  );
}
export function Rows({ moves, choose }: { moves: Decision[]; choose: (m: Decision) => void }) {
  return (
    <div className="entries">
      {moves.length === 0 && <p className="empty">暂无决策记录</p>}
      {moves.map((m, i) => (
        <button key={i} onClick={() => choose(m)}>
          <small>
            {m.round} · {m.turn} 巡
          </small>
          <span>{title(m.move)}</span>
          <b className={'badge ' + tone(m)}>{verdict(m)}</b>
          <Icon name="next" size={15} />
        </button>
      ))}
    </div>
  );
}
export function History({
  all,
  current,
  initial,
  onClose,
}: {
  all: RecordData[];
  current: string;
  initial?: Decision;
  onClose: () => void;
}) {
  const [item, setItem] = useState<RecordData | undefined>(
    initial ? all.find((g) => g.id === current) : undefined,
  );
  const [only, setOnly] = useState(false);
  const [idx, setIdx] = useState(initial ? (item?.moves.findIndex((m) => m.at === initial.at) ?? -1) : -1);
  const moves = item?.moves ?? [],
    selected = moves[idx];
  const back = () => {
    if (selected) setIdx(-1);
    else if (item) {
      setItem(undefined);
      setOnly(false);
    } else onClose();
  };
  const list = only ? moves.filter((m) => m.bad) : moves;
  const step = (d: number) => setIdx(moves.indexOf(list[list.indexOf(selected) + d]));
  const position = list.indexOf(selected);
  return (
    <div className={'dialog history ' + (selected ? 'expanded' : '')} role="dialog" aria-label="对局记录">
      <h2>
        {item && (
          <button onClick={back} aria-label="返回记录">
            <Icon name="back" />
          </button>
        )}
        {selected ? '决策回看' : item ? '对局详情' : '对局记录'}
        <button className="plain close" onClick={onClose} aria-label="关闭">
          <Icon name="x" />
        </button>
      </h2>
      {!item ? (
        <>
          <Stats list={all.flatMap((g) => g.moves)} />
          <p className="muted">本地共 {all.length} 场 · 含未完成对局，按有效决策次数合并统计</p>
          {all.length === 0 && <p className="empty">完成第一次选择后自动记录</p>}
          <div className="historyList">
            {all.map((g) => {
              const v = stats(g.moves);
              return (
                <button key={g.id} onClick={() => setItem(g)}>
                  <div>
                    <b>
                      {g.half ? '东南战' : '东风战'} · {styles[g.bot]}
                    </b>
                    <small>{new Date(g.date).toLocaleString('zh-CN', { hour12: false })}</small>
                  </div>
                  <div>
                    {g.finished ? '已完赛' : g.id === current ? '进行中' : '未完赛'}
                    <small>{g.scores[g.seat].toLocaleString()} 点</small>
                  </div>
                  <div className="end">
                    {v.n} 次决策<small>恶手率 {v.n ? pct(v.bad / v.n) : '—'}</small>
                  </div>
                  <Icon name="next" />
                </button>
              );
            })}
          </div>
        </>
      ) : selected ? (
        <div className="look">
          <Board
            s={applyEvents(emptyTable(item.seat), item.events.slice(0, selected.at))}
            legal={[]}
            review
            act={() => {}}
            half={item.half}
            bot={styles[item.bot]}
          />
          <div>
            <Advice m={selected} />
            <div className="between">
              <button disabled={position <= 0} onClick={() => step(-1)}>
                <Icon name="prev" />
                上一手
              </button>
              <small>
                {position + 1} / {list.length}
              </small>
              <button disabled={position >= list.length - 1} onClick={() => step(1)}>
                下一手
                <Icon name="next" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <Stats list={moves} />
          <div className="between">
            <span>
              {item.half ? '东南战' : '东风战'} · {styles[item.bot]} · {item.scores[item.seat]} 点
            </span>
            <button onClick={() => download(item)}>
              <Icon name="export" />
              导出 JSON
            </button>
          </div>
          <div className="tabs">
            <button className={!only ? 'sel' : ''} onClick={() => setOnly(false)}>
              全部决策
            </button>
            <button className={only ? 'sel' : ''} onClick={() => setOnly(true)}>
              只看恶手 · {moves.filter((m) => m.bad).length}
            </button>
          </div>
          <Rows moves={list} choose={(m) => setIdx(moves.indexOf(m))} />
        </>
      )}
    </div>
  );
}
