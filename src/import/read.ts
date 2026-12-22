import { defaults, type Replay, tenhouJson, tenhouXml } from './tenhou.ts';
import { binarySoul, soul, soulAction } from './soul.ts';
import type { MjaiEvent as E } from '../ai/protocol.ts';
import { applyEvents, emptyTable } from '../game/table.ts';
export const maxSize = 8 * 1024 * 1024;
function jsonReplay(d: any): Replay {
  if (d?.log && Array.isArray(d.log[0])) return tenhouJson(d);
  const data = d?.data ?? d;
  const events: E[] = d.log ?? d.events ?? (Array.isArray(d) ? d : []);
  if (Array.isArray(events) && events.some((e) => e?.type === 'start_kyoku')) {
    const start = events.find((e) => e.type === 'start_game');
    return {
      events,
      names: (start?.names ??
        d.names ??
        defaults.map((label, i) => (i === d.seat && d.player ? d.player : label))) as string[],
      half: d.half ?? events.some((e) => e.bakaze === 'S'),
      source: 'MJAI',
      scores: d.scores,
      seat: d.seat,
    };
  }
  const names = [...defaults];
  for (const a of d.head?.accounts ?? []) if (a.nickname && a.seat < 4) names[a.seat] = a.nickname;
  const decode = (v: string) => Uint8Array.from(atob(v), (c) => c.charCodeAt(0));
  if (typeof data === 'string') {
    const result = binarySoul(decode(data));
    if (d.head?.accounts) result.names = names;
    return result;
  }
  const records = Array.isArray(data)
    ? data
    : data.actions?.length
      ? data.actions.filter((a: any) => a.result).map((a: any) => a.result)
      : data.records;
  if (!Array.isArray(records)) throw Error('未找到牌谱动作，请导入导出的对局文件。');
  return soul(
    records.map((r) => (typeof r === 'string' ? soulAction(decode(r)) : r)),
    names,
  );
}
export function validate(replay: Replay) {
  const { events } = replay;
  const starts = events.filter((e) => e.type === 'start_kyoku');
  if (!starts.length || starts.length > 64 || events.length > 12000)
    throw Error('请一次导入一场完整四麻牌谱。');
  if (
    starts.some(
      (e) =>
        !Array.isArray(e.tehais) ||
        e.tehais.length !== 4 ||
        e.tehais.some((h) => !Array.isArray(h) || h.length !== 13) ||
        !Array.isArray(e.scores) ||
        e.scores.length !== 4 ||
        !e.scores.every(Number.isFinite),
    )
  )
    throw Error('仅支持四人麻将，需有起手 13 张牌和各家点数。');
  if (
    events.some(
      (e) => !Number.isInteger(e.actor ?? 0) || Number(e.actor ?? 0) < 0 || Number(e.actor ?? 0) > 3,
    )
  )
    throw Error('无效的座位编号');
  if (!events.some((e) => e.type === 'hora' || e.type === 'ryukyoku')) throw Error('未找到已结束的小局。');
  replay.names = defaults.map((n, i) => String(replay.names?.[i] || n).slice(0, 30));
  return replay;
}
export async function readFile(file: Blob) {
  if (file.size > maxSize) throw Error('文件超过 8 MB，请只导入一场牌谱');
  let bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 31 && bytes[1] === 139) {
    const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxSize) {
        void reader.cancel();
        throw Error('解压后的牌谱超过 8 MB');
      }
      chunks.push(value);
    }
    bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  }
  const text = new TextDecoder().decode(bytes).trim();
  if (text.startsWith('<')) return validate(tenhouXml(text));
  if (text.startsWith('{') || text.startsWith('[')) {
    let d;
    try {
      d = JSON.parse(text);
    } catch {
      d = text
        .split(/\r?\n/)
        .filter(Boolean)
        .map((row) => JSON.parse(row));
    }
    return validate(jsonReplay(d));
  }
  return validate(binarySoul(bytes));
}
export async function readText(raw: string, signal: AbortSignal) {
  const v = raw.trim();
  if (/^[<{\[]/.test(v)) return readFile(new Blob([v]));
  if (v.includes('paipu=') || /mahjongsoul|maj-soul|majsoul/i.test(v))
    throw Error('雀魂分享链接只有编号，请使用雀魂导出的记录文件或天凤格式 JSON。');
  const id = v.match(/(?:^|[?&]log=)(\d{10}gm-[\da-f]{4}-[\da-f]{4}-[\da-f]{8})(?:$|[&#])/i)?.[1];
  if (!id) throw Error('请输入有效的天凤链接、牌谱编号或完整 JSON。');
  const r = await fetch('/api/tenhou/' + id, { signal });
  if (!r.ok || !r.headers.get('content-type')?.includes('application/octet-stream'))
    throw Error('天凤牌谱读取失败，请检查链接，或将下载的 .mjlog 文件拖入。');
  const replay = await readFile(await r.blob());
  const seat = v.match(/[?&]tw=([0-3])/);
  if (seat) replay.seat = +seat[1];
  return replay;
}
export function viewOf(replay: Replay, seat: number) {
  const events = replay.events
    .map((e): E => {
      if (e.type === 'start_kyoku') {
        const h = (e.tehais as string[][])[seat];
        if (h.includes('?')) throw Error('这个座位的起手牌已隐藏，请换一个座位。');
        return { ...e, tehais: defaults.map((_, i) => (i === seat ? h : Array(13).fill('?'))) };
      }
      if (e.type === 'tsumo' && e.actor !== seat) return { type: 'tsumo', actor: e.actor, pai: '?' };
      return e;
    })
    .filter((e) => !['start_game', 'end_game', 'end_kyoku'].includes(e.type));
  const table = applyEvents(emptyTable(seat), events);
  const scores = replay.scores ?? table.scores;
  if (scores.length !== 4 || !scores.every(Number.isFinite)) throw Error('无效的终局点数');
  return { events, scores };
}
