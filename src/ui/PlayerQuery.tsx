import { collectLinks, readLinks, singleLink, targetId, type Link } from '../import/browser.ts';
import { useEffect, useRef, useState } from 'react';
import { calculate, lookup, localSummaries, type Player, type Summary } from '../import/player.ts';
import { games } from '../game/history.ts';
import { readFile } from '../import/read.ts';
import { pct } from '../game/review.ts';
import { Icon, Logo } from './Icons.tsx';
import './player.css';

function level(id: number) {
  const grade = Math.floor(id / 100) % 100;
  return grade >= 6 ? '魂天' : (['', '初', '士', '杰', '豪', '圣'][grade] ?? '') + (id % 100 || '');
}
export function PlayerQuery() {
  const [web, setWeb] = useState(true);
  const [picked, pick] = useState<number>();
  const [links, setLinks] = useState<Link[]>([]);
  const [name, rename] = useState(() => new URLSearchParams(location.search).get('id') ?? ''),
    [limit, setLimit] = useState(100);
  const [files, select] = useState<File[]>([]),
    [locals, setLocals] = useState<string[]>([]),
    [fileNames, setFileNames] = useState<string[]>([]);
  const [players, setPlayers] = useState<Player[]>([]),
    [message, notice] = useState(''),
    [status, update] = useState('');
  const [result, show] = useState<Summary>(),
    [busy, setBusy] = useState(false),
    [searching, search] = useState(false);
  const share = singleLink(name);
  const playerId = picked ?? targetId(name);
  const job = useRef<AbortController | null>(null),
    remote = useRef<AbortController | null>(null);
  const fileBox = useRef<HTMLInputElement>(null);
  const listBox = useRef<HTMLInputElement>(null);
  const importList = async (file: File) => {
    if (file.size > 128 * 1024) {
      notice('链接文本不能超过 128 KB');
      return;
    }
    const rows = (await file.text())
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const id = targetId(rows[0] ?? '');
    const parsed = new Map<string, Link>();
    for (const row of rows) {
      const l = singleLink(row);
      if (!id || !l || targetId(row) !== id) {
        notice('请导入同一位玩家的国服链接，每行一条。');
        return;
      }
      parsed.set(l.uuid, l);
    }
    if (!id || !parsed.size) {
      notice('链接文件为空');
      return;
    }
    change(String(id));
    setLinks([...parsed.values()].slice(0, limit));
    update('已导入 ' + Math.min(limit, parsed.size) + ' 条链接，尚未分析。');
  };
  useEffect(() => {
    document.title = '玩家查询 · 雀研';
    games()
      .then((rows) =>
        setLocals([
          ...new Set([
            ...rows.filter((g) => g.half && g.finished && g.source && g.player).map((g) => g.player!),
            ...localSummaries().map((g) => g.player),
          ]),
        ]),
      )
      .catch(() => {});
    return () => {
      job.current?.abort();
      remote.current?.abort();
    };
  }, []);
  const reset = () => {
    show(undefined);
    update('');
  };
  const change = (v: string) => {
    remote.current?.abort();
    search(false);
    notice('');
    setPlayers([]);
    pick(undefined);
    setLinks([]);
    rename(v);
    reset();
  };
  const fetchPlayer = async () => {
    if (!name.trim()) return;
    const a = new AbortController();
    remote.current = a;
    search(true);
    setPlayers([]);
    notice('');
    try {
      const rows = await lookup(name.trim(), a.signal);
      if (!a.signal.aborted) {
        setPlayers(rows);
        notice(rows.length ? '请点选要查询的玩家' : '牌谱屋未找到该昵称，仍可使用本地文件。');
      }
    } catch (e) {
      if (!a.signal.aborted) notice(e instanceof Error ? e.message : '查询失败');
    } finally {
      if (!a.signal.aborted) search(false);
    }
  };
  const browserRun = async (action: 'collect' | 'single' | 'analyze') => {
    if (busy) return;
    if (action === 'collect' && !playerId) {
      if (/^https?:/i.test(name.trim())) {
        notice('请粘贴带 _a 玩家视角的国服分享链接或牌谱屋个人主页。');
        return;
      }
      await fetchPlayer();
      return;
    }
    const a = new AbortController();
    job.current = a;
    setBusy(true);
    reset();
    notice('');
    setPlayers([]);
    try {
      if (action === 'collect') {
        update('读取牌谱屋页面中… 如需验证，请在独立窗口操作。');
        const list = await collectLinks(playerId!, limit, a.signal);
        if (!a.signal.aborted) {
          setLinks(list);
          update('已获取 ' + list.length + ' 条链接，尚未分析。');
        }
      } else {
        const selected = action === 'single' && share ? [share] : links.slice(0, limit);
        await readLinks(selected, a.signal, (s, msg) => {
          show(s);
          update(msg);
        });
      }
    } catch (e) {
      update(a.signal.aborted ? '已停止，仅统计已完成的场次' : e instanceof Error ? e.message : '读取失败');
    } finally {
      setBusy(false);
      job.current = null;
    }
  };
  const exportLinks = () => {
    const href = URL.createObjectURL(
      new Blob([links.map((x) => x.url).join('\n') + '\n'], { type: 'text/plain' }),
    );
    const el = document.createElement('a');
    el.href = href;
    el.download = '牌谱屋-' + playerId + '-' + links.length + '场.txt';
    el.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  const run = async () => {
    if (web) {
      await browserRun(links.length ? 'analyze' : 'collect');
      return;
    }
    if (busy || !name.trim()) return;
    remote.current?.abort();
    search(false);
    setPlayers([]);
    notice('');
    const a = new AbortController();
    job.current = a;
    reset();
    setBusy(true);
    update('读取本机记录…');
    try {
      await calculate(name.trim(), files, limit, a.signal, (r, msg) => {
        show(r);
        update(msg);
      });
    } catch (e) {
      update(a.signal.aborted ? '已停止，仅统计已完成的场次' : e instanceof Error ? e.message : '读取失败');
    } finally {
      setBusy(false);
      job.current = null;
    }
  };
  const choose = async (list: FileList | null) => {
    if (!list?.length) return;
    const bundle = Array.from(list);
    select(bundle);
    reset();
    setFileNames([]);
    try {
      const sample = await readFile(bundle[0]);
      setFileNames(sample.names.filter(Boolean));
    } catch {}
  };
  return (
    <div className="pqPage">
      <div className="pqTop">
        <a href="./" className="brand">
          <Logo />
          <strong>雀研</strong>
        </a>
        <a href="./">
          <Icon name="back" size={16} /> 返回主页
        </a>
      </div>
      <section className="pqCard">
        <h1>玩家查询</h1>
        <p>四人半庄　·　Miai C 避四　·　本机计算</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <div className="tabs pqMode">
            {[true, false].map((on) => (
              <button
                key={String(on)}
                type="button"
                disabled={busy}
                className={web === on ? 'sel' : ''}
                aria-pressed={web === on}
                onClick={() => {
                  change('');
                  setWeb(on);
                }}
              >
                {on ? '浏览器读取' : '本地牌谱'}
              </button>
            ))}
          </div>
          <label htmlFor="playerName">{web ? '玩家昵称、牌谱屋 ID 或雀魂链接' : '玩家昵称'}</label>
          <div className="pqLine">
            <input
              id="playerName"
              autoComplete="off"
              value={name}
              disabled={busy}
              maxLength={web ? 500 : 40}
              placeholder={web ? '输入昵称，或粘贴带 _a 的分享链接' : '输入牌谱内的完整昵称'}
              onChange={(e) => change(e.target.value)}
              list="pqHistory"
            />
            <datalist id="pqHistory">
              {locals.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            {!web || !playerId ? (
              <button
                type="button"
                disabled={busy || searching || !name.trim() || name.includes('://')}
                onClick={fetchPlayer}
              >
                {searching ? '查找中…' : '牌谱屋查人'}
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={() => change('')}>
                清空
              </button>
            )}
          </div>
          {message && <small role="status">{message}</small>}
          {players.length > 0 && (
            <div className="pqList">
              {players.map((p) => (
                <div key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      change(p.nickname);
                      pick(p.id);
                    }}
                  >
                    {p.nickname}{' '}
                    <small>
                      {level(p.level)} · {p.id}
                    </small>
                  </button>
                  <a
                    href={'https://amae-koromo.sapk.ch/player/' + p.id + '/16.12.9'}
                    target="_blank"
                    rel="noreferrer"
                  >
                    牌谱屋 ↗
                  </a>
                </div>
              ))}
            </div>
          )}
          <div className="pqBetween">
            <label>样本上限</label>
            <div className="tabs">
              {[10, 50, 100].map((n) => (
                <button
                  type="button"
                  disabled={busy}
                  className={limit === n ? 'sel' : ''}
                  aria-pressed={limit === n}
                  key={n}
                  onClick={() => {
                    if (n !== limit) setLinks([]);
                    setLimit(n);
                    reset();
                  }}
                >
                  {n} 场
                </button>
              ))}
            </div>
          </div>
          {web ? (
            <div className="pqWeb">
              <div className="pqBetween">
                <input
                  type="file"
                  accept=".txt,text/plain"
                  hidden
                  ref={listBox}
                  aria-label="选择链接列表"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.currentTarget.value = '';
                    if (f) void importList(f);
                  }}
                />
                <button
                  type="button"
                  className="plain"
                  disabled={busy}
                  onClick={() => listBox.current?.click()}
                >
                  导入链接 TXT
                </button>
                {playerId ? (
                  <a
                    href={'https://amae-koromo.sapk.ch/player/' + playerId + '/16.12.9'}
                    target="_blank"
                    rel="noreferrer"
                  >
                    牌谱屋 ID · {playerId} ↗
                  </a>
                ) : (
                  <small>可导入之前保存的链接列表</small>
                )}
              </div>
              {!!links.length && (
                <div className="pqBetween pqFound">
                  <span>已读取 {links.length} 条链接</span>
                  <button type="button" onClick={exportLinks}>
                    导出 TXT
                  </button>
                </div>
              )}
              {share && !links.length && (
                <button type="button" disabled={busy} className="full" onClick={() => browserRun('single')}>
                  仅分析这条回放
                </button>
              )}
              <p>
                先从牌谱屋读取公开链接，再逐场打开国服雀魂回放。请只分析有权查看的牌谱。需要登录时，请在独立
                Chrome 窗口操作。
              </p>
            </div>
          ) : (
            <>
              <div
                className="pqFiles"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!busy) void choose(e.dataTransfer.files);
                }}
              >
                <input
                  ref={fileBox}
                  type="file"
                  hidden
                  multiple
                  aria-label="选择完整牌谱"
                  onChange={(e) => choose(e.currentTarget.files)}
                  disabled={busy}
                />
                <button
                  type="button"
                  className="plain"
                  disabled={busy}
                  onClick={() => fileBox.current?.click()}
                >
                  <Icon name="plus" />
                  {files.length ? '已选 ' + files.length + ' 个文件 · 重新选择' : '批量选择完整牌谱'}
                </button>
                {files.length ? (
                  <button
                    className="plain"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (fileBox.current) fileBox.current.value = '';
                      select([]);
                      setFileNames([]);
                      reset();
                    }}
                  >
                    清空
                  </button>
                ) : (
                  <small>不选文件时，查询本机已有数据</small>
                )}
              </div>
              {fileNames.length > 0 && (
                <div className="pqNames">
                  <small>首场玩家</small>
                  {fileNames.map((n, i) => (
                    <button
                      type="button"
                      key={i}
                      disabled={busy}
                      className={n === name ? 'focused' : ''}
                      onClick={() => change(n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {!busy ? (
            <button type="submit" className="gold full" disabled={!name.trim() || searching}>
              {web
                ? links.length
                  ? '读取回放并计算 ' + links.length + ' 场'
                  : playerId
                    ? '读取最近 ' + limit + ' 场链接'
                    : '查找玩家'
                : '计算一致率和恶手率'}
            </button>
          ) : (
            <button type="button" className="full" onClick={() => job.current?.abort()}>
              停止分析
            </button>
          )}
        </form>
        <div className="pqResults" aria-live="polite">
          <div>
            <span>一致率</span>
            <strong>{result?.total ? pct(result.first / result.total) : '—'}</strong>
            <small>{result?.total ? result.first + ' 次一选' : ''}</small>
          </div>
          <div>
            <span>恶手率</span>
            <strong>{result?.total ? pct(result.bad / result.total) : '—'}</strong>
            <small>{result?.total ? result.bad + ' 次恶手' : ''}</small>
          </div>
        </div>
        <div className="pqStatus" role="status">
          {status}
          {!!result?.total && (
            <div>
              {result.games} 场 · {result.total} 次有效决策
              {result.cached > 0 ? ' · 复用 ' + result.cached + ' 场' : ''}
            </div>
          )}
          {result && !!(result.skipped || result.duplicate || result.failed) && (
            <small>
              未匹配或非半庄 {result.skipped}　重复 {result.duplicate}　失败 {result.failed}
            </small>
          )}
        </div>
        <p className="pqNote">
          {web
            ? '仅分析已结束的回放。每次只读取一场，最多提前准备下一场；再次运行会跳过已缓存的分析。若页面要求验证或无法加载，不会根据战绩猜测分数。'
            : '请选择带玩家名的完整牌谱（雀魂记录、天凤 JSON、MJAI），每场一个文件。按文件修改时间或本机导入时间从新到旧匹配，按有效决策数加权。'}
        </p>
      </section>
    </div>
  );
}
