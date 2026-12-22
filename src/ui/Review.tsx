import { Bonus } from './Bonus.tsx';
import { declared, markers } from '../game/bonus.ts';
import { Metrics } from './Home.tsx';
import { placement, handList } from '../game/results.ts';
import { useState, useEffect, useMemo, useRef } from 'react';
import { rounds, Decision, RecordData, stats, title, verdict, pct, styles } from '../game/review.ts';
import { applyEvents, emptyTable } from '../game/table.ts';
import type { AiClient } from '../ai/client.ts';
import { reanalyze } from '../game/reanalyze.ts';
import { download, Entry, combined, readGame, indexEntry } from '../game/history.ts';
import { Icon } from './Icons.tsx';
import { Board, names } from './Board.tsx';
import { Tile } from './Tile.tsx';

export const tone = (m: Decision) => (m.bad ? 'bad' : m.rank === 1 ? 'great' : m.rank === 2 ? 'good' : '');
export function Stats({
  list,
  info,
  total,
}: {
  list: Decision[];
  info?: () => void;
  total?: ReturnType<typeof stats>;
}) {
  const { n, first, two, bad } = total ?? stats(list);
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
function Recomputed({
  engine,
  item,
  selected,
}: {
  engine: () => Promise<AiClient>;
  item: RecordData;
  selected: Decision;
}) {
  const [answer, setAnswer] = useState<Decision>();
  const [err, setErr] = useState(false);
  useEffect(() => {
    const stop = new AbortController();
    engine()
      .then((ai) => reanalyze(ai, item, selected, stop.signal))
      .then((value) => {
        if (!stop.signal.aborted) setAnswer(value);
      })
      .catch(() => {
        if (!stop.signal.aborted) setErr(true);
      });
    return () => stop.abort();
  }, [item, selected]);
  if (err)
    return (
      <section>
        无法重新分析这一手。实选 {title(selected.move)} · {verdict(selected)}
      </section>
    );
  if (!answer) return <section>正在用 Miai 重新分析这一手…</section>;
  return <Advice m={answer} />;
}
export function History({
  openImport,
  live,
  engine,
  all,
  current,
  initial,
  openId,
  onClose,
}: {
  live?: RecordData;
  engine: () => Promise<AiClient>;
  openImport: () => void;
  all: Entry[];
  current: string;
  initial?: Decision;
  openId?: string;
  onClose: () => void;
}) {
  const [item, setItem] = useState<RecordData>();
  const [loading, setLoading] = useState('');
  async function show(id: string) {
    try {
      setLoading('正在读取牌谱…');
      const g = live && id === live.id ? structuredClone(live) : await readGame(id);
      setItem(g);
      setIdx(initial && initial === initialRef.current ? g.moves.findIndex((m) => m.at === initial.at) : -1);
      initialRef.current = undefined;
      setLoading('');
    } catch {
      setLoading('无法读取这场牌谱');
    }
  }
  const initialRef = useRef<Decision | undefined>(initial);
  useEffect(() => {
    const id = initial ? current : openId;
    if (id) void show(id);
  }, []);
  const [frame, setFrame] = useState(-1);
  const hands = useMemo(() => (item ? handList(item) : []), [item]);
  const hand = hands.find((h) => frame >= h.start && frame < h.end);
  const visibleHand = item && hand ? item.events.slice(hand.start, frame + 1) : [];
  const [only, setOnly] = useState(false);
  const [idx, setIdx] = useState(initial ? (item?.moves.findIndex((m) => m.at === initial.at) ?? -1) : -1);
  const moves = item?.moves ?? [],
    selected = moves[idx];
  const back = () => {
    if (frame >= 0) setFrame(-1);
    else if (selected) setIdx(-1);
    else if (item) {
      setItem(undefined);
      setOnly(false);
    } else onClose();
  };
  const list = only ? moves.filter((m) => m.bad) : moves;
  const step = (d: number) => setIdx(moves.indexOf(list[list.indexOf(selected) + d]));
  const position = list.indexOf(selected);
  return (
    <div
      className={'dialog history ' + (selected || frame >= 0 ? 'expanded' : '')}
      role="dialog"
      aria-label="对局记录"
    >
      <h2>
        {item && (
          <button onClick={back} aria-label="返回记录">
            <Icon name="back" />
          </button>
        )}
        {frame >= 0 ? '牌谱回放' : selected ? '决策回看' : item ? '对局详情' : '对局记录'}
        <button className="plain close" onClick={onClose} aria-label="关闭">
          <Icon name="x" />
        </button>
      </h2>
      {loading ? (
        <p>{loading}</p>
      ) : !item ? (
        <>
          <Stats list={[]} total={combined(all)} />
          <div className="between">
            <small>本地共 {all.length} 场 · 按有效决策次数合并统计</small>
            <button onClick={openImport}>导入牌谱</button>
          </div>
          {all.length === 0 && <p className="empty">完成第一次选择后自动记录</p>}
          <div className="historyList">
            {all.map((g) => {
              const v = g.decisions;
              return (
                <button key={g.id} onClick={() => show(g.id)}>
                  <div>
                    <b>
                      {g.source
                        ? g.source + ' · ' + g.player
                        : (g.half ? '东南战' : '东风战') + ' · ' + styles[g.bot]}
                    </b>
                    <small>{new Date(g.date).toLocaleString('zh-CN', { hour12: false })}</small>
                  </div>
                  <div>
                    {g.finished ? '第 ' + placement(g) + ' 位' : g.id === current ? '进行中' : '未完赛'}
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
      ) : frame >= 0 && hand ? (
        <div className="look replayView">
          <Board
            s={applyEvents(emptyTable(item.seat), visibleHand)}
            legal={[]}
            act={() => {}}
            review
            half={item.half}
            bot={styles[item.bot]}
            replayLabel={hand.name + ' · 第 ' + (frame - hand.start + 1) + ' 步'}
          />
          <div>
            <h3>
              {hand.name}
              <small>
                {frame - hand.start + 1} / {hand.end - hand.start}
              </small>
            </h3>
            <input
              aria-label="回放进度"
              type="range"
              min={hand.start}
              max={hand.end - 1}
              value={frame}
              onChange={(e) => setFrame(+e.target.value)}
            />
            <div className="between">
              <button disabled={frame <= hand.start} onClick={() => setFrame(frame - 1)}>
                上一步
              </button>
              <button disabled={frame >= hand.end - 1} onClick={() => setFrame(frame + 1)}>
                下一步
              </button>
            </div>
            {visibleHand
              .filter((e) => e.type === 'hora' && declared(visibleHand, Number(e.actor)))
              .map((win, i) => (
                <div className="bonusBox" key={i}>
                  <small>{names[(Number(win.actor) - item.seat + 4) % 4]} · 立直和牌</small>
                  <Bonus ura indicators={markers(win.ura_markers)} />
                </div>
              ))}
            <div className="roundList">
              {hands.map((h) => (
                <button
                  key={h.start}
                  className={h.start === hand.start ? 'focused' : ''}
                  onClick={() => setFrame(h.start)}
                >
                  {h.name} · {h.result}
                </button>
              ))}
            </div>
            {item.moves.find((m) => m.at === frame + 1) && (
              <button
                className="full"
                onClick={() => {
                  setOnly(false);
                  setIdx(item.moves.findIndex((m) => m.at === frame + 1));
                  setFrame(-1);
                }}
              >
                查看本步反馈
              </button>
            )}
          </div>
        </div>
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
            {selected.best?.length ? (
              <Advice m={selected} />
            ) : (
              <Recomputed key={selected.at} engine={engine} selected={selected} item={item} />
            )}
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
          <Metrics items={[indexEntry(item)]} />
          {item.source && (
            <p className="muted">
              {item.source} · {item.player} · 起始{rounds[item.seat]}家 · 仅统计有明确记录的动作
            </p>
          )}
          <div className="between">
            <span>
              {item.finished ? '第 ' + placement(item) + ' 位 · ' : ''}
              {item.half ? '东南战' : '东风战'} · {styles[item.bot]} · {item.scores[item.seat]} 点
            </span>
            <button onClick={() => download(item)}>
              <Icon name="export" />
              导出 JSON
            </button>
          </div>
          {hands.length > 0 && (
            <details className="handPicker">
              <summary>逐局回放 · {hands.length} 局</summary>
              <div className="roundList">
                {hands.map((h) => (
                  <button key={h.start} onClick={() => setFrame(h.start)}>
                    {h.name} · {h.result} · {h.shanten ?? '—'} 向听
                  </button>
                ))}
              </div>
            </details>
          )}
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
