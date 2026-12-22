import { Import } from './ui/Import.tsx';
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AiClient } from './ai/client.ts';
import { Driver, Action, Reveal, Settings } from './game/driver.ts';
import { applyEvents, emptyTable } from './game/table.ts';
import { Decision, judge, Option, options, RecordData, rounds, styles } from './game/review.ts';
import { games, save, indexEntry, Entry } from './game/history.ts';
import { PlayerQuery } from './ui/PlayerQuery.tsx';
import { Home } from './ui/Home.tsx';
import {
  unlock,
  play,
  announce,
  calls,
  Call,
  japanese,
  stopVoices,
  prepareVoices,
  voiceNames,
} from './sound.ts';
import { Board } from './ui/Board.tsx';
import { Stats, Advice, Rows, History } from './ui/Review.tsx';
import { End } from './ui/End.tsx';
import { Icon, Logo } from './ui/Icons.tsx';
import './style.css';

let ai = new AiClient();
let boot: Promise<string> | undefined;
function load(progress?: (a: number, b: number | null) => void) {
  return (boot ??= ai.init(
    import.meta.env.BASE_URL,
    progress,
    'wasm',
    progress ? AiClient.defaultWorkers() : 1,
  ));
}
type Page = 'import' | 'history' | 'new' | 'settings' | 'info' | null;
const configKey = 'riich.settings.v1';
const defaults: Settings = { half: true, bot: 'B', volume: 55, voice: true, pace: 450, noCall: false };
function settings(): Settings {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(configKey) ?? '{}') };
  } catch {
    return defaults;
  }
}
function fresh(cfg: Settings): RecordData {
  return {
    id: crypto.randomUUID(),
    date: Date.now(),
    half: cfg.half,
    bot: cfg.bot,
    seat: Math.floor(Math.random() * 4),
    scores: [25000, 25000, 25000, 25000],
    moves: [],
    events: [],
    model: 'Miai riichi-4p-2612',
    finished: false,
  };
}
const canSkip = (l: Action[]) =>
  l.some((a) => a.type === 'none') && l.every((a) => ['chi', 'pon', 'daiminkan', 'none'].includes(a.type));
function App() {
  const [home, setHome] = useState(true);
  const [started, setStarted] = useState(false);
  const [openId, setOpenId] = useState<string>();
  const [sampleSeat, setSampleSeat] = useState(0);
  const [cfg, setCfg] = useState(settings);
  const prefs = useRef(cfg);
  const [record, setRecord] = useState(() => fresh(cfg));
  const [s, setTable] = useState(() => emptyTable(record.seat));
  const [legal, setLegal] = useState<Action[]>([]);
  const [moves, setMoves] = useState<Decision[]>([]);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  // Only the settlement's Next button should resume the driver.
  const [viewingBoard, setViewingBoard] = useState(false);
  const [ready, setReady] = useState(false),
    [progress, setProgress] = useState(0);
  const [error, setError] = useState(''),
    [warning, setWarning] = useState('');
  const [page, setPage] = useState<Page>(null);
  const [all, setAll] = useState<Entry[]>([]);
  const [initial, setInitial] = useState<Decision>();
  const [draft, setDraft] = useState(cfg);
  const choose = useRef<((i: number) => void) | null>(null),
    advance = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!started && home && page !== 'history' && page !== 'import' && boot) {
      const old = ai;
      void boot.then(
        () => old.dispose(),
        () => old.dispose(),
      );
      ai = new AiClient();
      boot = undefined;
      setReady(false);
      setProgress(0);
    }
  }, [home, page, started]);

  const lastVolume = useRef(cfg.volume || 55);
  const update = (p: Partial<Settings>) => {
    Object.assign(prefs.current, p);
    if (p.volume === 0 || p.voice === false) stopVoices();
    const v = { ...prefs.current };
    setCfg(v);
    try {
      localStorage.setItem(configKey, JSON.stringify(v));
    } catch {
      setWarning('浏览器禁止保存设置');
    }
  };
  const act = (i: number) => {
    if (!choose.current || !legal[i]) return;
    unlock();
    const done = choose.current;
    choose.current = null;
    setLegal([]);
    done(i);
  };
  const newGame = (p: Settings) => {
    load((a, b) => setProgress(Math.floor((100 * a) / (b || 51487700))))
      .then(() => setReady(true))
      .catch((e) => setError(String(e)));
    stopVoices();
    if (p.voice && p.volume) prepareVoices();
    update(p);
    setHome(false);
    setStarted(true);
    const item = fresh(p);
    setRecord(item);
    setTable(emptyTable(item.seat));
    setLegal([]);
    setMoves([]);
    setPage(null);
    setReveal(null);
    setError('');
  };
  const goHome = () => {
    setPage(null);
    if (record.finished) {
      setReveal(null);
      setStarted(false);
      setRecord(fresh(cfg));
      setMoves([]);
    }
    setHome(true);
  };
  useEffect(() => {
    if (!home) return;
    let valid = true;
    games()
      .then((list) => {
        if (valid) {
          const live = record.moves.length || record.finished ? [indexEntry({ ...record, moves })] : [];
          setAll(live.length ? [...live, ...list.filter((g) => g.id !== record.id)] : list);
        }
      })
      .catch(() => setWarning('无法读取本地历史'));
    return () => {
      valid = false;
    };
  }, [home, record, moves]);
  const history = async (m?: Decision, id?: string) => {
    setOpenId(id);
    setInitial(m);
    const list = await games().catch(() => {
      setWarning('无法读取本地历史');
      return [];
    });
    const live = record.moves.length || record.finished ? [indexEntry({ ...record, moves })] : [];
    setAll([...live, ...list.filter((r) => r.id !== record.id)]);
    setPage('history');
  };
  useEffect(() => {
    const start = () => unlock();
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
    return () => {
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
  }, []);
  useEffect(() => {
    if (!ready || !started) return;
    let table = emptyTable(record.seat),
      pending: Option[] | undefined;
    const persist = () => {
      if (record.moves.length || record.finished)
        void save(record).catch(() => setWarning('本地存储不可用，请从对局记录导出本场'));
    };
    const driver = new Driver(ai, {
      events(ev) {
        if (driver.stopped) return;
        if (
          pending &&
          ev.some((e) => e.type === 'start_kyoku' || (e.type === 'dahai' && e.actor === record.seat))
        ) {
          pending = undefined;
          setMoves([...record.moves]);
        }
        record.events.push(...ev);
        table = applyEvents(table, ev);
        record.scores = table.scores;
        setTable(table);
        for (const e of ev) {
          const side = (Number(e.actor) - record.seat + 4) % 4;
          const k =
            e.type === 'tsumo'
              ? 'draw'
              : e.type === 'dahai'
                ? 'drop'
                : e.type === 'reach'
                  ? 'reach'
                  : ['pon', 'chi', 'ankan', 'kakan', 'daiminkan'].includes(e.type)
                    ? 'call'
                    : null;
          if (k) play(k, prefs.current.volume, side);
          const call: Call | undefined =
            e.type === 'hora'
              ? e.actor === e.target || e.target == null
                ? 'tsumo'
                : 'ron'
              : e.type === 'reach'
                ? 'reach'
                : e.type === 'chi'
                  ? 'chi'
                  : e.type === 'pon'
                    ? 'pon'
                    : ['ankan', 'kakan', 'daiminkan'].includes(e.type)
                      ? 'kan'
                      : undefined;
          if (call) announce(call, prefs.current.volume, prefs.current.voice, side);
        }
        if (ev.some((e) => e.type === 'dahai' && e.actor === record.seat)) persist();
      },
      choose(l) {
        return new Promise((res) => {
          choose.current = res;
          setLegal(l);
        });
      },
      played(move, analysis, accepted) {
        const result = options(analysis);
        const choices = pending && move.type === 'dahai' ? pending : result.ordinary;
        pending = move.type === 'reach' ? result.afterReach : undefined;
        const round =
          rounds['ESWN'.indexOf(table.bakaze)] +
          ['一', '二', '三', '四'][table.kyoku - 1] +
          '局' +
          (table.honba ? ' ' + table.honba + '本' : '');
        const d = {
          ...judge(move, choices, accepted),
          round,
          turn: table.rivers[record.seat].length + 1,
          at: record.events.length,
        };
        record.moves.push(d);
        // Don't expose the conditional discard until the riichi tile has been played.
        if (!pending) {
          setMoves([...record.moves]);
          persist();
        }
      },
      finish(scores, log) {
        record.finished = true;
        record.log = log;
        record.scores = scores;
        persist();
      },
      reveal(r, final) {
        if (!final) {
          persist();
        }

        setMoves([...record.moves]);
        setViewingBoard(false);
        setReveal(r);
        return new Promise((res) => {
          advance.current = res;
        });
      },
    });
    driver
      .run({
        human: record.seat,
        settings: prefs.current,
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
      })
      .catch((e) => {
        if (!driver.stopped) {
          setLegal([]);
          setError(String(e));
        }
      });
    return () => {
      driver.stopped = true;
      choose.current?.(0);
      choose.current = null;
      advance.current?.();
      advance.current = null;
    };
  }, [record, ready, started]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (home && !page) return;
      if (e.key === 'Escape' && page) {
        setPage(null);
        return;
      }
      if (page || e.repeat) return;
      if (reveal) {
        if (e.key === 'Escape') setViewingBoard((visible) => !visible);
        return;
      }
      if (e.key === 'Escape' || e.key === ' ') {
        const i = legal.findIndex((a) => a.type === 'none');
        if (i !== -1) {
          e.preventDefault();
          act(i);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const mute = () => {
    if (cfg.volume) lastVolume.current = cfg.volume;
    update({ volume: cfg.volume ? 0 : lastVolume.current });
    play('drop', prefs.current.volume);
  };
  const openNew = () => {
    setDraft({ ...cfg });
    setPage('new');
  };
  const skip = () => {
    update({ noCall: !cfg.noCall });
    if (!cfg.noCall && canSkip(legal)) act(legal.findIndex((a) => a.type === 'none'));
  };
  const close = () => setPage(null);
  const last = moves.at(-1);
  const lastInHand = last && last.at >= record.events.length - s.events.length ? last : undefined;
  return (
    <>
      <header>
        <div className="brand">
          <Logo />
          <strong>雀研</strong>
          <span>立直麻将训练场</span>
        </div>
        <nav>
          <button onClick={goHome} className={home && page !== 'history' ? 'active' : ''}>
            <Icon name="table" />
            主页
          </button>
          {started && (
            <button onClick={() => setHome(false)} className={!home && page !== 'history' ? 'active' : ''}>
              练习桌
            </button>
          )}
          <button onClick={() => history()} className={page === 'history' ? 'active' : ''}>
            <Icon name="history" />
            对局记录
          </button>
        </nav>
        <div className="buttons">
          <button
            className="plain"
            onClick={mute}
            aria-label={cfg.volume ? '静音' : '开启音效'}
            title={cfg.volume ? '静音' : '开启音效'}
          >
            <Icon name={cfg.volume ? 'sound' : 'mute'} size={20} />
          </button>
          <button className="plain" onClick={() => setPage('settings')} title="设置" aria-label="设置">
            <Icon name="set" size={20} />
          </button>
          <button className="gold" onClick={openNew}>
            <Icon name="plus" />
            新对局
          </button>
        </div>
      </header>
      {home ? (
        <Home
          openImport={() => setPage('import')}
          all={all}
          start={openNew}
          history={(id) => history(undefined, id)}
          resume={started ? () => setHome(false) : undefined}
          info={() => setPage('info')}
        />
      ) : (
        <main>
          <div className="desk">
            <Board
              s={s}
              legal={reveal ? [] : legal}
              showSettlement={reveal ? () => setViewingBoard(false) : undefined}
              act={act}
              half={cfg.half}
              bot={styles[cfg.bot]}
              noCall={cfg.noCall}
              toggle={skip}
            />
            {(!ready || !!error) && (
              <div className="cover">
                {error ? (
                  <>
                    <p>
                      牌桌启动遇到问题
                      <br />
                      {error}
                    </p>
                    <button onClick={() => location.reload()}>重新加载</button>
                  </>
                ) : (
                  <>
                    <Logo />
                    <b>正在准备牌桌 · {progress}%</b>
                    <progress max={100} value={progress} />
                  </>
                )}
              </div>
            )}
          </div>
          <aside>
            <Advice m={reveal ? lastInHand : last} />
            <Stats list={moves} info={() => setPage('info')} />
            <section className="recent">
              <h3>
                <Icon name="list" />
                最近决策
                <button className="plain more" onClick={() => history()}>
                  记录 <Icon name="next" size={14} />
                </button>
              </h3>
              <Rows moves={moves.slice(-16).reverse()} choose={history} />
            </section>
            <footer>
              <span>
                <i /> 本机推理
              </span>
              <a href="./licenses/NOTICE.txt" target="_blank" rel="noreferrer">
                Miai Mahjong by nanomena ↗
              </a>
            </footer>
          </aside>
        </main>
      )}
      {warning && <div className="warning">{warning}</div>}
      {(page || (!home && reveal && !viewingBoard)) && (
        <div
          className="shade"
          onClick={(e) => {
            if (e.target !== e.currentTarget) return;
            if (page && page !== 'import') close();
            else if (!page && reveal) setViewingBoard(true);
          }}
        >
          {page === 'import' ? (
            <Import
              engine={async () => {
                await load();
                return ai;
              }}
              bot={cfg.bot}
              close={close}
              done={(id) => history(undefined, id)}
            />
          ) : page === 'history' ? (
            <History
              openImport={() => setPage('import')}
              live={started ? record : undefined}
              engine={async () => {
                await load();
                return ai;
              }}
              all={all}
              current={started ? record.id : ''}
              openId={openId}
              initial={initial}
              onClose={close}
            />
          ) : page ? (
            <div className="dialog" role="dialog">
              <h2>
                {page === 'new' ? '新对局' : page === 'settings' ? '牌桌设置' : '统计说明'}
                <button className="close plain" aria-label="关闭" onClick={close}>
                  <Icon name="x" />
                </button>
              </h2>
              {page === 'new' ? (
                <>
                  <label>对局长度</label>
                  <div className="tabs">
                    {[true, false].map((h) => (
                      <button
                        key={String(h)}
                        className={draft.half === h ? 'sel' : ''}
                        onClick={() => setDraft({ ...draft, half: h })}
                      >
                        {h ? '东南战 · 半庄' : '东风战'}
                      </button>
                    ))}
                  </div>
                  <label>Miai 打法 · 三家陪练和教练</label>
                  <div className="tabs">
                    {Object.entries(styles).map(([k, v]) => (
                      <button
                        key={k}
                        className={k === draft.bot ? 'sel' : ''}
                        onClick={() => setDraft({ ...draft, bot: k })}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <p className="muted">天凤规则 · 赤宝牌 3 枚 · 可食断 · 随机座位</p>
                  {record.moves.length > 0 && !record.finished && (
                    <p>开始后将结束当前对局，已有决策保留在本地记录中。</p>
                  )}
                  <button className="gold full" onClick={() => newGame(draft)}>
                    开始对局
                  </button>
                </>
              ) : page === 'settings' ? (
                <>
                  <label>牌桌音量 · {cfg.volume}%</label>
                  <div className="between">
                    <button className="plain" onClick={mute}>
                      <Icon name={cfg.volume ? 'sound' : 'mute'} />
                    </button>
                    <input
                      aria-label="牌桌音量"
                      type="range"
                      min="0"
                      max="100"
                      value={cfg.volume}
                      onChange={(e) => update({ volume: +e.target.value })}
                      onPointerUp={() => play('drop', prefs.current.volume)}
                    />
                    <button onClick={() => play('drop', cfg.volume)}>试听</button>
                  </div>
                  <label>日语报声</label>
                  <div className="tabs">
                    {[true, false].map((on) => (
                      <button
                        key={String(on)}
                        className={cfg.voice === on ? 'sel' : ''}
                        onClick={() => {
                          update({ voice: on });
                          if (on) prepareVoices();
                        }}
                      >
                        {on ? '语音和音效' : '仅音效'}
                      </button>
                    ))}
                  </div>
                  {cfg.voice && (
                    <>
                      <div className="seatPreview" aria-label="选择试听座位">
                        {['自己', '下家', '对家', '上家'].map((label, i) => (
                          <button
                            key={label}
                            aria-pressed={sampleSeat === i}
                            onClick={() => {
                              stopVoices();
                              setSampleSeat(i);
                              announce('reach', cfg.volume, true, i);
                            }}
                          >
                            {label} · {voiceNames[i]}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <div className="samples japanese">
                    {(Object.keys(calls) as Call[]).map((k) => (
                      <button
                        key={k}
                        onClick={() => {
                          stopVoices();
                          announce(k, cfg.volume, cfg.voice, cfg.voice ? sampleSeat : 0);
                        }}
                      >
                        <b lang="ja">{japanese[k]}</b>
                        <small>{calls[k]}</small>
                      </button>
                    ))}
                  </div>
                  <small>
                    {!cfg.volume
                      ? '当前已静音，请调高牌桌音量。'
                      : cfg.voice
                        ? '四家使用不同音色。选择座位试听立直，点击动作试听对应报声。'
                        : '只播放提示音，不播放日语报声。'}
                  </small>
                  <label>陪练出牌速度</label>
                  <div className="tabs">
                    {[0, 450, 950].map((v, i) => (
                      <button
                        key={v}
                        className={cfg.pace === v ? 'sel' : ''}
                        onClick={() => update({ pace: v })}
                      >
                        {['快速', '标准', '慢速'][i]}
                      </button>
                    ))}
                  </div>
                  <p>空格或 Esc 可跳过鸣牌。对局与设置保存在当前浏览器。</p>
                  <p className="muted">
                    <a href="https://riichi.miai.moe/" target="_blank" rel="noreferrer">
                      Miai Mahjong by nanomena
                    </a>{' '}
                    · 2612
                    <br />
                    <a href="./licenses/NOTICE.txt" target="_blank" rel="noreferrer">
                      开源项目与授权说明 ↗
                    </a>
                  </p>
                </>
              ) : (
                <>
                  <p>
                    顺位按已完赛场次计算。和了、放铳、立直和副露按已结束的小局统计，同一局多次副露或一炮多响只记一次。立直以宣言成立为准，暗杠不算副露。向听取每局起手
                    13 张的标准形、七对子和国士无双最小值。
                  </p>
                  <p>
                    一选率与前二率分别统计你的实选在 Miai 候选中排名第一、前两位的比例。选择率表示 Miai
                    对某个动作的偏好，不等于和牌概率。
                  </p>
                  <p>
                    实选动作的原始选择率低于 <b>1%</b> 计为恶手。恶手率 = 恶手次数 ÷
                    有效决策数。显示时四舍五入，判定使用未舍入值。
                  </p>
                  <p>
                    切牌、鸣牌、过、立直等可评分的决策都计入。手切与摸切分开计算，立直宣言与随后切牌分别判断。强制动作、被其他响应覆盖的选择和信息不全的决策不计分。
                  </p>
                  <a
                    href="https://github.com/nanomena/miai-riichi-viewer/blob/main/riichi_runtime/game/review.py#L542"
                    target="_blank"
                    rel="noreferrer"
                  >
                    查看 Miai 判定依据 ↗
                  </a>
                </>
              )}
            </div>
          ) : (
            reveal && (
              <End
                r={reveal}
                game={record}
                last={lastInHand}
                hide={() => setViewingBoard(true)}
                home={goHome}
                history={() => history(undefined, record.id)}
                next={() => {
                  advance.current?.();
                  advance.current = null;
                  setReveal(null);
                  if (record.finished) newGame(cfg);
                }}
              />
            )
          )}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  location.pathname === '/player' ? <PlayerQuery /> : <App />,
);
