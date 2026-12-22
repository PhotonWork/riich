import { message } from '../src/import/soul.ts';
import { viewpoint } from './links.mjs';
const details = Buffer.from('.lq.RecordNewRound');
const max = 8 * 1024 * 1024;

// Only completed game records with the exact requested game ID are accepted.
// The full envelope (including unrelated player metadata) never leaves the helper.
export function recordFromReply(payload, uuid, view) {
  if (!Buffer.isBuffer(payload) || payload.length > max || !payload.includes(uuid)) return;
  try {
    const wire = payload[0] === 3 ? message(payload.subarray(3)).bytes(2)[0] : payload;
    const reply = message(wire),
      head = message(reply.bytes(3)[0]);
    if (head.str(1) !== uuid || !head.num(3)) return;
    const seats = head.bytes(11).map((bytes) => {
      const p = message(bytes);
      return { seat: p.num(2), name: p.str(3), view: String(viewpoint(p.num(1))) };
    });
    const player = seats.find((p) => p.view === view);
    if (
      !player ||
      seats.length !== 4 ||
      new Set(seats.map((s) => s.seat)).size !== 4 ||
      seats.some((s) => s.seat < 0 || s.seat > 3)
    )
      return;
    const config = head.bytes(5)[0],
      meta = config && message(config).bytes(3)[0];
    const mode = meta && message(meta).num(2);
    if (mode && ![9, 12, 16].includes(mode)) return { unsupported: true };
    const info = { uuid, seat: player.seat, player: player.name, when: head.num(2) * 1000 };
    const body = reply.bytes(4)[0];
    if (body && body.includes(details)) return { info, body };
    const url = reply.str(5);
    if (url) return { info, url };
  } catch {}
}
export async function openReplay(page, link, timeout = 180000) {
  let finished = false,
    meta,
    done;
  const result = new Promise((resolve) => {
    done = resolve;
  });
  const finish = (val) => {
    if (!finished) {
      finished = true;
      done(val);
    }
  };
  const accept = (r) => {
    if (!r) return;
    if (r.unsupported) return finish({ unsupported: true });
    if (r.info && r.body) return finish({ ...r.info, bytes: r.body.toString('base64') });
    if (r.url) meta = r;
  };
  function onSocket(ws) {
    if (finished) return;
    ws.on('framereceived', ({ payload }) => {
      if (!finished && Buffer.isBuffer(payload) && payload.includes(link.uuid))
        accept(recordFromReply(payload, link.uuid, link.view));
    });
  }
  async function onResponse(response) {
    if (finished || !['fetch', 'xhr'].includes(response.request().resourceType())) return;
    const url = response.url();
    if (!meta || meta.url !== url) return;
    // Observe only the file already loaded by the official replay page, never fetch the URL independently.
    if (!response.ok()) return finish({ error: '官方回放文件不可用或已过期，已停止。' });
    try {
      const b = await response.body();
      if (b.length < max && b.includes(details)) accept({ info: meta.info, body: b });
    } catch {}
  }
  page.on('websocket', onSocket);
  page.on('response', onResponse);
  const onClose = () => finish({ error: '已关闭回放窗口' });
  page.once('close', onClose);
  const timer = setTimeout(
    () =>
      finish({ error: '未读取到完整回放，已暂停。请确认雀魂已登录、链接未过期，且官方网页能播放这场对局。' }),
    timeout,
  );
  try {
    // Reuse a single tab and accept only a fresh response matching this UUID.
    const response = await page.goto(link.url, { waitUntil: 'commit', timeout: 35000 });
    if (!response?.ok()) return { error: '雀魂页面不可用或已限流，已停止。' };
    return await result;
  } finally {
    finished = true;
    clearTimeout(timer);
    page.off('websocket', onSocket);
    page.off('response', onResponse);
    page.off('close', onClose);
  }
}
