import { useState, useMemo } from 'react';
import { combined, type Entry } from '../game/history.ts';
import type { Goal, Metric } from '../game/goal.ts';
import { limits, localDay, selectGames, trendPoints, type Point, type Range } from '../game/trend.ts';
import { styles, pct } from '../game/review.ts';
import { Icon } from './Icons.tsx';
import './trend.css';

const ranges = [
  ['all', '全部'],
  ['50', '近 50 场'],
  ['100', '近 100 场'],
  ['dates', '自定义日期'],
] as const;
function Series({
  points,
  metric,
  target,
  index,
  choose,
  average,
}: {
  points: Point[];
  metric: Metric;
  target?: number;
  index: number;
  choose: (i: number) => void;
  average: number;
}) {
  const label = metric === 'first' ? '一致率' : '恶手率';
  const { x, y, path, ticks } = useMemo(() => {
    const { start, end, step } = limits(
      points.map((p) => p[metric]),
      target,
    );
    const x = (i: number) => (points.length === 1 ? 50 : (100 * i) / (points.length - 1));
    const y = (v: number) => (100 * (end - v)) / (end - start);
    const ticks = Array.from({ length: 1 + Math.round((end - start) / step) }, (_, i) => start + i * step);
    const path = points.map((p, i) => (i ? 'L' : 'M') + x(i) + ',' + y(p[metric])).join(' ');
    return { x, y, path, ticks };
  }, [points, metric, target]);
  const point = points[index];
  const pick = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    choose(Math.round(t * (points.length - 1)));
  };
  const name = 'trendFill' + metric;
  const tickCount = Math.min(points.length, 5);
  return (
    <div className={'series ' + (metric === 'first' ? 'agree' : 'blunder')}>
      <div className="seriesHeader">
        <span>{label}</span>
        <b>{pct(average)}</b>
        {target !== undefined && (
          <small className="targetLabel">
            目标 {metric === 'first' ? '≥' : '≤'} {target.toFixed(1)}%
          </small>
        )}
      </div>
      <div
        className="plot"
        onPointerMove={pick}
        onPointerDown={pick}
        role="slider"
        tabIndex={0}
        aria-label={label + '趋势'}
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={index + 1}
        aria-valuetext={`第 ${index + 1} 场，${label} ${point[metric].toFixed(1)}%`}
        onKeyDown={(e) => {
          const keys: Record<string, number> = {
            ArrowRight: index + 1,
            ArrowLeft: index - 1,
            Home: 0,
            End: points.length - 1,
          };
          if (Object.hasOwn(keys, e.key)) {
            e.preventDefault();
            choose(Math.max(0, Math.min(points.length - 1, keys[e.key])));
          }
        }}
      >
        {ticks.map((t) => (
          <div key={t} className="trendGrid" style={{ top: y(t) + '%' }}>
            <small>{t}%</small>
          </div>
        ))}
        {target !== undefined && <div className="trendTarget" style={{ top: y(target) + '%' }} />}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id={name} x1="0%" x2="0%" y1="0%" y2="100%">
              <stop offset="0" stopColor="currentColor" stopOpacity=".18" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {points.length > 1 && (
            <>
              <path d={path + 'L100,100 L0,100 Z'} fill={'url(#' + name + ')'} />
              <path
                d={path}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}
        </svg>
        {points.length <= 20 &&
          points.map((p, i) => (
            <i key={p.game.id} className="trendDot" style={{ left: x(i) + '%', top: y(p[metric]) + '%' }} />
          ))}
        <div className="trendCursor" style={{ left: x(index) + '%' }} />
        <i className="trendDot current" style={{ left: x(index) + '%', top: y(point[metric]) + '%' }} />
        {Array.from({ length: tickCount }, (_, i) => {
          const at = tickCount === 1 ? 0 : Math.round((i * (points.length - 1)) / (tickCount - 1));
          return (
            <small key={at} className="trendTick" style={{ left: x(at) + '%' }}>
              {at === 0 || at === points.length - 1 ? '第 ' + (at + 1) + ' 场' : at + 1}
            </small>
          );
        })}
      </div>
    </div>
  );
}

export function Trend({
  items,
  goal,
  history,
}: {
  items: Entry[];
  goal: Goal;
  history: (id: string) => void;
}) {
  const [range, setRange] = useState<Range>('all');
  const [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const [rolling, smooth] = useState(false);
  const [selected, select] = useState<string>();
  const invalid = range === 'dates' && !!from && !!to && from > to;
  const games = useMemo(() => selectGames(items, range, from, to), [items, range, from, to]);
  const totals = useMemo(() => combined(games), [games]);
  const points = useMemo(() => trendPoints(games, rolling), [games, rolling]);
  const picked = selected ? games.findIndex((g) => g.id === selected) : -1;
  const index = picked < 0 ? games.length - 1 : picked;
  const choose = (i: number) => select(games[i].id);
  const point = points[index];
  const g = point?.game;
  const hasImport = items.some((row) => row.source);
  return (
    <section className="trendCard" aria-label="决策趋势">
      <div className="trendTop">
        <h3>
          <Icon name="trend" />
          决策趋势
        </h3>
        <div role="group" aria-label="趋势范围" className="tabs trendRanges">
          {ranges.map(([v, label]) => (
            <button
              key={v}
              className={range === v ? 'sel' : ''}
              aria-pressed={range === v}
              onClick={() => {
                setRange(v);
                select(undefined);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {range === 'dates' && (
        <div className="trendDates">
          <label>
            从
            <input
              type="date"
              aria-label="开始日期"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                select(undefined);
              }}
            />
          </label>
          <label>
            至
            <input
              type="date"
              aria-label="结束日期"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                select(undefined);
              }}
            />
          </label>
          <button
            className="plain"
            onClick={() => {
              setFrom('');
              setTo('');
              select(undefined);
            }}
          >
            清空
          </button>
        </div>
      )}
      {invalid ? (
        <p role="alert" className="empty">
          结束日期不能早于开始日期
        </p>
      ) : !g ? (
        <p className="empty">
          {range === 'dates'
            ? '该日期范围内没有可统计的完赛记录'
            : '完成对局后，这里会显示恶手率和一致率的变化。'}
        </p>
      ) : (
        <>
          <div className="trendMeta">
            <small>
              {games.length} 场完赛 · {totals.n.toLocaleString()} 次有效决策
              <span>
                {localDay(games[0].date)} 至 {localDay(games.at(-1)!.date)}
              </span>
            </small>
            <label>
              <input type="checkbox" checked={rolling} onChange={(e) => smooth(e.target.checked)} />5
              场滚动均值
            </label>
          </div>
          <div className="seriesPair">
            {(['bad', 'first'] as const).map((m) => (
              <Series
                key={m}
                points={points}
                metric={m}
                target={goal.metric === m ? goal[m] : undefined}
                index={index}
                choose={choose}
                average={totals[m] / totals.n}
              />
            ))}
          </div>
          <div className="trendDetail">
            <span className="trendTime">
              第 {index + 1} 场 · {g.source ? '导入' : '开局'}{' '}
              {new Date(g.date).toLocaleString('zh-CN', {
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}
              <small>
                {g.half ? '东南战' : '东风战'} · {styles[g.bot] ?? g.bot}
                {g.player ? ' · ' + g.player : ''}
              </small>
            </span>
            <div className="trendValues">
              <small>
                {rolling ? '近 ' + point.span + ' 场' : '本场'} · {point.n} 次决策
              </small>
              <span>
                恶手率 <b>{point.bad.toFixed(1)}%</b>
              </span>
              <span>
                一致率 <b>{point.first.toFixed(1)}%</b>
              </span>
            </div>
            <button className="plain" onClick={() => history(g.id)}>
              回看本场 <Icon name="next" size={14} />
            </button>
          </div>
          <small className="trendNote">
            {games.length === 1 ? '再完成一场即可连成折线。' : '移动鼠标或点按折线查看对应场次。'}
            图上方为所选区间按有效决策加权的比例。
            {rolling ? '折线取截至该场的最近 5 场，不足 5 场按实际场数计算。' : ''}
          </small>
        </>
      )}
      {hasImport && <small className="trendNote">本地陪练按开局时间，导入牌谱按导入时间排列。</small>}
    </section>
  );
}
