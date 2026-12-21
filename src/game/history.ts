import type { RecordData } from './review.ts';
let open: Promise<IDBDatabase> | undefined;
function db() {
  return (open ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('riich-practice', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('games', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
export async function save(game: RecordData) {
  const data = structuredClone(game);
  const conn = await db();
  return new Promise<void>((resolve, reject) => {
    const tx = conn.transaction('games', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore('games').put(data);
  });
}
export async function games() {
  const conn = await db();
  return new Promise<RecordData[]>((resolve, reject) => {
    const req = conn.transaction('games').objectStore('games').getAll();
    req.onsuccess = () => resolve((req.result as RecordData[]).sort((a, b) => b.date - a.date));
    req.onerror = () => reject(req.error);
  });
}
export function download(data: RecordData) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = '雀研-' + data.date + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
