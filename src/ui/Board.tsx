import { useEffect, useRef, useState } from 'react';
import type { TableState } from '../game/table.ts';
import type { Action } from '../game/driver.ts';
import { rounds, title } from '../game/review.ts';
import { Tile } from './Tile.tsx';
import { MeldView } from './Meld.tsx';
import { Icon } from './Icons.tsx';
export const names = ['你', '下家', '对家', '上家'];
export function Board({
  s,
  legal,
  act,
  review = false,
  replayLabel,
  half,
  bot,
  noCall,
  toggle,
  showSettlement,
}: {
  s: TableState;
  legal: Action[];
  act: (n: number) => void;
  review?: boolean;
  replayLabel?: string;
  half: boolean;
  bot: string;
  noCall?: boolean;
  toggle?: () => void;
  showSettlement?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, resize] = useState({ w: 800, h: 700 });
  useEffect(() => {
    const obs = new ResizeObserver(([e]) => resize({ w: e.contentRect.width, h: e.contentRect.height }));
    obs.observe(ref.current!);
    return () => obs.disconnect();
  }, []);
  const { w, h } = size;
  const dim = Math.min(w, h),
    side = Math.min(w, h * 1.4);
  const riverW = Math.min(dim * 0.0345, 30),
    playerW = Math.min((w - 30) / (15.1 + s.melds[s.seat].length * 0.36), h * 0.078, 61);
  const backW = Math.min(dim * 0.036, 32),
    mid = riverW * 6.45;
  const active = legal.length > 0,
    me = s.seat;
  const turn = showSettlement ? null : active ? me : s.turnActor;
  const buttons = legal.map((m, i) => ({ m, i })).filter((x) => x.m.type !== 'dahai');
  const canDiscard = legal.some((m) => m.type === 'dahai');
  const player = (t: string, i: number, drawn = false) => {
    const idx = legal.findIndex((a) => a.type === 'dahai' && a.pai === t && !!a.tsumogiri === drawn);
    return (
      <Tile
        key={i}
        pai={t}
        w={playerW}
        dim={canDiscard && idx < 0}
        onClick={idx < 0 ? undefined : () => act(idx)}
      />
    );
  };
  return (
    <div className={'felt' + (review ? ' replay' : '')} ref={ref}>
      <div className="trim">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="doras">
        <small>宝牌指示</small>
        <div>
          {Array.from({ length: 5 }, (_, i) => (
            <Tile key={i} pai={s.dora[i]} back={!s.dora[i]} w={Math.min(w * 0.031, h * 0.035, 29)} />
          ))}
        </div>
      </div>
      <div className="rule">
        {half ? '东南战' : '东风战'}
        <span> · </span>
        {bot}
      </div>
      <div className="tableCenter" style={{ width: dim, height: dim }}>
        {[0, 1, 2, 3].map((r) => {
          const seat = (me + r) % 4,
            river = s.rivers[seat],
            wind = (seat - s.oya + 4) % 4;
          const gap = r === 2 ? h * 0.349 : r === 0 ? h * 0.3 : Math.min(w * 0.355, dim * 0.6);
          const meld = s.melds[seat];
          return (
            <div key={r} className="plane" style={{ transform: 'rotate(' + -90 * r + 'deg)' }}>
              {r > 0 && (
                <div className="opponent" style={{ top: 'calc(50% + ' + gap + 'px)' }}>
                  <div className="backs">
                    {Array.from({ length: Math.min(14, s.handCounts[seat]) }, (_, j) => (
                      <Tile key={j} back w={backW} />
                    ))}
                  </div>
                  <div className={'aiLabel ' + (turn === seat ? 'lit' : '')}>
                    <i /> Miai <span>{names[r]}</span>
                  </div>
                </div>
              )}
              {r > 0 && (
                <div
                  className="oppMelds"
                  style={{
                    top: 'calc(50% + ' + (gap + backW * 1.2) + 'px)',
                    left: 'calc(50% + ' + dim * 0.1 + 'px)',
                  }}
                >
                  {meld.map((m, i) => (
                    <MeldView key={i} m={m} owner={seat} w={riverW * 0.93} />
                  ))}
                </div>
              )}
              <div className="river" style={{ left: dim / 2 - mid / 2, top: (dim + mid) / 2 + 6 }}>
                {[river.slice(0, 6), river.slice(6, 12), river.slice(12)].map((row, k) => (
                  <div className="row" key={k}>
                    {row.map((t, j) => (
                      <Tile
                        key={j}
                        pai={t.pai}
                        w={riverW}
                        side={t.riichi}
                        reach={t.riichi}
                        giri={t.tsumogiri}
                        called={t.called}
                        mark={s.lastDiscard?.actor === seat && k * 6 + j === river.length - 1 && !t.called}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div
                className={'score ' + (turn === seat ? 'lit' : '')}
                style={{ top: 'calc(50% + ' + mid * 0.389 + 'px)', fontSize: mid * 0.094 }}
              >
                <b className={wind === 0 ? 'dealer' : ''}>{rounds[wind]}</b>{' '}
                {s.scores[seat].toLocaleString('en-US')}
                {s.riichi[seat] && <em />}
              </div>
            </div>
          );
        })}
        <div className="hub" style={{ width: mid, height: mid, fontSize: mid * 0.1 }}>
          <div className="round">
            {rounds['ESWN'.indexOf(s.bakaze)]}
            {['一', '二', '三', '四'][s.kyoku - 1]}局
          </div>
          <div className="left">
            余 <strong>{s.left}</strong> 枚
          </div>
          <div className="sticks">
            <i />
            {s.honba}
            <i />
            {s.kyotaku}
          </div>
        </div>
      </div>
      {showSettlement ? (
        <div className="commands">
          <button className="gold" onClick={showSettlement} title="返回结算（Esc）" autoFocus>
            <Icon name="list" size={16} /> 返回结算
          </button>
        </div>
      ) : (
        !review && (
          <div className="commands">
            {buttons.map(({ m, i }) => (
              <button key={i} className={m.type === 'none' ? '' : 'gold'} onClick={() => act(i)}>
                {title(m)}
              </button>
            ))}
            {!buttons.length && (
              <div className={'status ' + (active ? 'your' : '')}>
                <i />
                {canDiscard ? '轮到你切牌' : 'Miai 行动中'}
              </div>
            )}
          </div>
        )
      )}
      <div className="hand" style={{ width: side }}>
        {s.hand.map((t, i) => player(t, i))}
        {s.drawn && (
          <span className="drawn" style={{ marginLeft: playerW * 0.31 }}>
            {player(s.drawn, 14, true)}
          </span>
        )}
        {s.melds[me].length > 0 && (
          <span className="myMelds">
            {s.melds[me].map((m, i) => (
              <MeldView key={i} m={m} owner={me} w={playerW * 0.7} />
            ))}
          </span>
        )}
      </div>
      {!review && !showSettlement && (
        <button className={'noCall ' + (noCall ? 'checked' : '')} onClick={toggle} aria-pressed={noCall}>
          <span>{noCall ? '✓' : ''}</span>不鸣牌
        </button>
      )}
      {review && (
        <div className="commands">
          <div className="status">
            <Icon name="eye" size={15} /> {replayLabel ?? '决策前的牌桌'}
          </div>
        </div>
      )}
    </div>
  );
}
