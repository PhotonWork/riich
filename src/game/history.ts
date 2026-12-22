import { stats, type RecordData } from './review.ts';
import { handList } from './results.ts';

let open: Promise<IDBDatabase> | undefined;
function db() {
  return (open ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('riich-practice', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('games', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

export function indexEntry(game: RecordData) {
  const { id, seat, date, scores, half, finished, bot } = game;
  const closed = handList(game).filter((h) => h.closed);
  return {
    id,
    source: game.source,
    model: game.model,
    player: game.player,
    seat,
    date,
    scores,
    half,
    finished,
    bot,
    decisions: stats(game.moves),
    totals: {
      n: closed.length,
      wins: closed.filter((h) => h.won).length,
      losses: closed.filter((h) => h.dealt).length,
      riichi: closed.filter((h) => h.riichi).length,
      open: closed.filter((h) => h.open).length,
      shantenSum: closed.reduce((s, h) => s + (h.shanten ?? 0), 0),
      shantenCount: closed.filter((h) => h.shanten != null).length,
    },
  };
}
export type Entry = ReturnType<typeof indexEntry>;
export function combined(items: Entry[]) {
  return items.reduce(
    (s, g) => ({
      n: s.n + g.decisions.n,
      first: s.first + g.decisions.first,
      two: s.two + g.decisions.two,
      bad: s.bad + g.decisions.bad,
    }),
    { n: 0, first: 0, two: 0, bad: 0 },
  );
}
export function compact(game: RecordData) {
  return { ...game, moves: game.moves.map(({ best, p, ...m }) => m) };
}
// Keep the existing store readable by older tabs. Only the small summary database
// is read on startup. Legacy records get indexed one at a time, without rewriting them.
let summaries: Promise<IDBDatabase> | undefined;
function catalog() {
  return (summaries ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('riich-summary-v1', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('index', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
function request<T>(req: IDBRequest<T>) {
  return new Promise<T>((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
function write(conn: IDBDatabase, store: string, data: unknown) {
  return new Promise<void>((resolve, reject) => {
    const tx = conn.transaction(store, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore(store).put(data);
  });
}
export async function save(game: RecordData) {
  const data = structuredClone(compact(game)),
    entry = indexEntry(game);
  await write(await db(), 'games', data);
  await write(await catalog(), 'index', entry);
}
export async function readGame(id: string): Promise<RecordData> {
  const conn = await db();
  const data = await request(conn.transaction('games').objectStore('games').get(id));
  if (!data) throw Error('未找到本场牌谱');
  return data;
}
export async function games(): Promise<Entry[]> {
  const idx = await catalog(),
    conn = await db();
  const keys = await request(conn.transaction('games').objectStore('games').getAllKeys());
  const list: Entry[] = await request(idx.transaction('index').objectStore('index').getAll());
  const map = new Map(list.map((item) => [item.id, item]));
  const out: Entry[] = [];
  for (const key of keys) {
    const id = String(key);
    let entry = map.get(id);
    if (!entry) {
      entry = indexEntry(await readGame(id));
      await write(idx, 'index', entry);
    }
    out.push(entry);
  }
  return out.sort((a, b) => b.date - a.date);
}
export function download(data: RecordData) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(compact(data), null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = '雀研-' + data.date + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
