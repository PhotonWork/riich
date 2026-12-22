import { post, native, cached, cacheKey, type Summary } from './player.ts';
import { analyze } from './analyze.ts';
import { stats } from '../game/review.ts';
import { binarySoul } from './soul.ts';
import { validate } from './read.ts';
import { parseLink, accountFromShare } from '../../browser/links.mjs';
export type Link = { url: string; uuid: string; view: string; seat?: number };
type Payload = {
  uuid: string;
  when: number;
  seat: number;
  player: string;
  bytes: string;
  unsupported?: boolean;
};

export function targetId(input: string) {
  const s = input.trim();
  const n = /^(?:https:\/\/amae-koromo\.sapk\.ch\/player\/)?(\d{1,10})(?:\/[0-9.]+)?\/?$/.exec(s);
  return n ? Number(n[1]) : accountFromShare(s);
}
export function singleLink(input: string): Link | null {
  const link = parseLink(input.trim());
  return link?.view ? link : null;
}
const linkKey = (link: Link) => 'riich.match.C.2612.' + link.uuid + '.' + link.view;
function fromCache(link: Link) {
  try {
    const id = localStorage.getItem(linkKey(link));
    return id ? cached(id) : null;
  } catch {
    return null;
  }
}

async function withChrome<T>(
  signal: AbortSignal,
  work: (rpc: <R>(data: object) => Promise<R>) => Promise<T>,
) {
  const session = crypto.randomUUID();
  const rpc = <R>(data: object) => post<R>('browser', { ...data, session }, signal);
  const close = () =>
    fetch('/api/browser', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session, op: 'stop' }),
      keepalive: true,
    }).catch(() => {});
  const exit = () => {
    void close();
  };
  window.addEventListener('pagehide', exit);
  try {
    return await work(rpc);
  } finally {
    window.removeEventListener('pagehide', exit);
    await close();
  }
}
export function collectLinks(id: number, limit: number, signal: AbortSignal) {
  return withChrome(
    signal,
    async (rpc) => (await rpc<{ links: Link[] }>({ op: 'collect', id, limit })).links,
  );
}

export async function readLinks(
  links: Link[],
  signal: AbortSignal,
  report: (counts: Summary, msg: string) => void,
) {
  const out: Summary = {
    games: 0,
    total: 0,
    first: 0,
    bad: 0,
    skipped: 0,
    duplicate: 0,
    failed: 0,
    cached: 0,
  };
  const add = (s: ReturnType<typeof stats>) => {
    out.games++;
    out.total += s.n;
    out.first += s.first;
    out.bad += s.bad;
  };
  const todo: Link[] = [];
  for (const link of links) {
    const s = fromCache(link);
    if (s) {
      add(s);
      out.cached++;
    } else todo.push(link);
  }
  function update(msg: string) {
    if (!signal.aborted) report({ ...out }, msg);
  }
  if (todo.length) {
    const { native: available } = await post<{ native: boolean }>('engine', {}, signal);
    if (!available) throw Error('回放流水线需要本机原生 Mikiri 引擎。');
    update('正在启动独立 Chrome，请在雀魂官方页面登录并打开回放。');
    await withChrome(signal, async (rpc) => {
      await rpc({ op: 'prepare', urls: todo.map((l) => l.url) });
      let scoring: Promise<void> = Promise.resolve();
      let current = 0;
      let consecutiveErrors = 0;
      const status = () =>
        update(
          '回放 ' +
            current +
            ' / ' +
            todo.length +
            ' · 已算 ' +
            out.games +
            ' 场。如提示登录或验证，请在独立窗口完成。',
        );
      async function score(link: Link, p: Payload) {
        if (p.unsupported) {
          out.skipped++;
          return;
        }
        if (!p.bytes || p.uuid !== link.uuid || !Number.isInteger(p.seat) || p.seat < 0 || p.seat > 3)
          throw Error('无法核对牌谱或座位。');
        const replay = validate(binarySoul(Uint8Array.from(atob(p.bytes), (c) => c.charCodeAt(0))));
        replay.names[p.seat] = p.player;
        const game = await analyze(native, replay, p.seat, true, 'C', signal, () => {});
        const s = stats(game.moves);
        add(s);
        consecutiveErrors = 0;
        try {
          localStorage.setItem(cacheKey(game.id), JSON.stringify({ ...s, name: p.player, when: p.when }));
          localStorage.setItem(linkKey(link), game.id);
        } catch {}
      }
      // Only request one game ahead. Never accumulate a queue of downloaded records.
      for (const link of todo) {
        signal.throwIfAborted();
        current++;
        status();
        const request = rpc<Payload>({ op: 'read', url: link.url });
        const [, data] = await Promise.allSettled([scoring, request]);
        signal.throwIfAborted();
        if (data.status === 'rejected') {
          out.failed++;
          update('暂停');
          throw data.reason;
        }
        if (consecutiveErrors >= 2) throw Error('连续两场未能分析，已停止，请核对回放格式。');
        scoring = score(link, data.value)
          .catch(() => {
            if (!signal.aborted) {
              out.failed++;
              consecutiveErrors++;
            }
          })
          .finally(status);
      }
      await scoring;
      signal.throwIfAborted();
    });
  }
  update(out.games ? '分析完成' : '没有成功分析的四麻半庄，请确认该链接可正常播放。');
}
