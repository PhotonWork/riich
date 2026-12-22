import type { MjaiEvent as E } from '../ai/protocol.ts';
import { defaults, seats, type Replay } from './tenhou.ts';
type Bytes = Uint8Array;
const decoder = new TextDecoder();
// Minimal reader for exported Mahjong Soul GameDetailRecords. Unknown fields are skipped.
export function message(buf: Bytes) {
  const fields = new Map<number, (number | Bytes)[]>();
  let i = 0;
  function number() {
    let x = 0;
    for (let shift = 0; shift < 70 && i < buf.length; shift += 7) {
      const b = buf[i++];
      if (shift < 32) x |= (b & 127) << shift;
      if (!(b & 128)) return x;
    }
    throw Error('牌谱整数无效');
  }
  while (i < buf.length) {
    const tag = number(),
      wire = tag & 7,
      field = tag >>> 3;
    if (!field) throw Error('无效牌谱');
    if (wire === 1 || wire === 5) {
      i += wire === 1 ? 8 : 4;
      continue;
    }
    if (wire !== 0 && wire !== 2) throw Error('文件格式不受支持');
    const list = fields.get(field) ?? [];
    if (wire === 0) list.push(number());
    else {
      const size = number();
      if (size < 0 || i + size > buf.length) throw Error('牌谱文件不完整');
      list.push(buf.subarray(i, i + size));
      i += size;
    }
    if (list.length > 30000) throw Error('牌谱记录过多');
    fields.set(field, list);
  }
  const all = (k: number) => fields.get(k) ?? [];
  const bytes = (k: number) => all(k).filter((v): v is Bytes => typeof v !== 'number');
  const strings = (k: number) => bytes(k).map((v) => decoder.decode(v));
  const nums = (k: number) =>
    all(k).flatMap((x) => {
      if (typeof x === 'number') return [x];
      const a: number[] = [];
      let v = 0,
        shift = 0;
      for (const b of x) {
        if (shift < 32) v |= (b & 127) << shift;
        shift += 7;
        if (!(b & 128)) {
          a.push(v);
          shift = 0;
          v = 0;
        }
      }
      return a;
    });
  return {
    bytes,
    strings,
    nums,
    num: (k: number) => nums(k)[0] ?? 0,
    str: (k: number) => strings(k)[0] ?? '',
  };
}
// Field numbers from the published lq protocol, for saved replay files only.
export function soulAction(buf: Bytes) {
  const wrapper = message(buf),
    name = wrapper.str(1).split('.').at(-1) ?? '';
  const m = message(wrapper.bytes(2)[0] ?? new Uint8Array());
  const seat = name === 'RecordHule' ? 0 : m.num(1);
  switch (name) {
    case 'RecordNewRound':
      return {
        name,
        data: {
          chang: seat,
          ju: m.num(2),
          ben: m.num(3),
          dora: m.str(4),
          scores: m.nums(5),
          liqibang: m.num(6),
          tiles0: m.strings(7),
          tiles1: m.strings(8),
          tiles2: m.strings(9),
          tiles3: m.strings(10),
          doras: m.strings(16),
        },
      };
    case 'RecordDiscardTile':
      return {
        name,
        data: { seat, tile: m.str(2), is_liqi: m.num(3) || m.num(9), moqie: m.num(5), doras: m.strings(8) },
      };
    case 'RecordDealTile':
      return { name, data: { seat, tile: m.str(2), doras: m.strings(6) } };
    case 'RecordChiPengGang':
      return { name, data: { seat, type: m.num(2), tiles: m.strings(3), froms: m.nums(4) } };
    case 'RecordAnGangAddGang':
      return { name, data: { seat, type: m.num(2), tiles: m.str(3), doras: m.strings(6) } };
    case 'RecordHule':
      return {
        name,
        data: {
          delta_scores: m.nums(3),
          scores: m.nums(5),
          hules: m.bytes(1).map((b) => {
            const h = message(b);
            return { seat: h.num(4), zimo: h.num(5), li_doras: h.strings(9) };
          }),
        },
      };
    case 'RecordNoTile':
      return { name, data: { scores: m.bytes(3).map((b) => ({ delta_scores: message(b).nums(3) })) } };
    case 'RecordLiuJu':
      return { name, data: {} };
    default:
      return { name, data: {} };
  }
}
export function binarySoul(buf: Bytes) {
  let m = message(buf);
  const names = [...defaults];
  if (m.bytes(4).length && m.bytes(3).length === 1) {
    for (const a of message(m.bytes(3)[0]).bytes(11)) {
      const u = message(a);
      names[u.num(2)] = u.str(3);
    }
    m = message(m.bytes(4)[0]);
  }
  if (m.str(1).endsWith('GameDetailRecords')) m = message(m.bytes(2)[0]);
  const records = m.bytes(3).length ? m.bytes(3).flatMap((a) => message(a).bytes(3)) : m.bytes(1);
  return soul(records.map(soulAction), names);
}
function normalize(t: string) {
  if (/^[1-7]z$/.test(t)) return 'ESWNPFC'[+t[0] - 1];
  if (/^0[mps]$/.test(t)) return '5' + t[1] + 'r';
  if (/^[1-9][mps]$/.test(t)) return t;
  throw Error('牌谱中存在缺失或不支持的牌');
}
type Raw = Record<string, any>;
export function soul(records: Raw[], names = defaults): Replay {
  const events: E[] = [];
  let last = -1,
    lastPai = '',
    pending = -1,
    doras = 0,
    final: number[] | undefined;
  const sets = seats.map(() => new Map<string, string[]>());
  let hands: string[][] = [];
  function remove(s: number, t: string) {
    const i = hands[s].indexOf(t);
    if (i < 0) throw Error('手牌与记录不一致');
    hands[s].splice(i, 1);
  }
  for (const item of records) {
    const name = String(item.name ?? item.method ?? item.type ?? item._type ?? '')
      .split('.')
      .at(-1);
    const d: Raw = item.data ?? item.payload ?? item;
    const actor = Number(d.seat ?? 0);
    if (pending >= 0) {
      if (name !== 'RecordHule') events.push({ type: 'reach_accepted', actor: pending });
      pending = -1;
    }
    if (name !== 'RecordNewRound' && d.doras?.length > doras) {
      while (doras < d.doras.length) events.push({ type: 'dora', dora_marker: normalize(d.doras[doras++]) });
    }
    if (name === 'RecordNewRound') {
      sets.forEach((m) => m.clear());
      last = -1;
      final = undefined;
      const oya = Number(d.ju ?? 0);
      if (d.scores?.length !== 4) throw Error('只支持雀魂四人日麻牌谱');
      const tehais = seats.map((s) => (d['tiles' + s] ?? d.tiles?.[s] ?? []).map(normalize));
      const first = tehais[oya]?.length === 14 ? tehais[oya].pop() : null;
      doras = 1;
      events.push({
        type: 'start_kyoku',
        bakaze: 'ESWN'[d.chang ?? 0],
        kyoku: oya + 1,
        oya,
        honba: d.ben ?? 0,
        kyotaku: d.liqibang ?? 0,
        scores: d.scores,
        dora_marker: normalize(d.doras?.[0] ?? d.dora),
        tehais,
      });
      hands = tehais.map((a) => [...a]);
      if (first) {
        events.push({ type: 'tsumo', actor: oya, pai: first });
        hands[oya].push(first);
      }
    } else if (name === 'RecordDealTile') {
      const pai = normalize(d.tile);
      events.push({ type: 'tsumo', actor, pai });
      hands[actor].push(pai);
    } else if (name === 'RecordDiscardTile') {
      if (d.is_liqi || d.isLiqi || d.is_wliqi || d.isWliqi) {
        events.push({ type: 'reach', actor });
        pending = actor;
      }
      last = actor;
      lastPai = normalize(d.tile);
      remove(actor, lastPai);
      events.push({ type: 'dahai', actor, pai: lastPai, tsumogiri: !!d.moqie });
    } else if (name === 'RecordChiPengGang') {
      const tiles: string[] = d.tiles.map(normalize);
      let index = d.froms?.findIndex((f: number) => f !== actor) ?? -1;
      if (index < 0) index = tiles.lastIndexOf(lastPai);
      if (index < 0 || tiles[index] !== lastPai) throw Error('副露与牌河不一致');
      const consumed = tiles.filter((_, i) => index !== i);
      consumed.forEach((t) => remove(actor, t));
      const type = ['chi', 'pon', 'daiminkan'][d.type ?? 0];
      if (type === 'pon') sets[actor].set(lastPai.slice(0, 2), tiles);
      events.push({ type, actor, target: last, pai: lastPai, consumed });
    } else if (name === 'RecordAnGangAddGang') {
      const key = normalize(d.tiles ?? d.tile).slice(0, 2);
      const tiles = hands[actor].filter((t) => t.slice(0, 2) === key);
      if (tiles.length === 4) events.push({ type: 'ankan', actor, consumed: tiles });
      else if (tiles.length === 1 && sets[actor].has(key))
        events.push({ type: 'kakan', actor, pai: tiles[0], consumed: sets[actor].get(key) });
      else throw Error('杠牌不完整');
      tiles.forEach((t) => remove(actor, t));
      last = actor;
    } else if (name === 'RecordHule') {
      if (d.scores?.length === 4) final = d.scores;
      d.hules.forEach((h: Raw, i: number) =>
        events.push({
          type: 'hora',
          ...((h.li_doras ?? h.liDoras)?.length
            ? { ura_markers: (h.li_doras ?? h.liDoras).map(normalize) }
            : {}),
          actor: h.seat ?? 0,
          target: h.zimo ? (h.seat ?? 0) : last,
          deltas: i ? [0, 0, 0, 0] : (d.delta_scores ?? d.deltaScores),
        }),
      );
    } else if (name === 'RecordNoTile' || name === 'RecordLiuJu') {
      const deltas = seats.map((i) =>
        (d.scores ?? []).reduce(
          (sum: number, s: Raw) => sum + Number((s.delta_scores ?? s.deltaScores)?.[i] ?? 0),
          0,
        ),
      );
      events.push({ type: 'ryukyoku', deltas });
    } else if (!['RecordGameStart', 'RecordGameEnd', 'RecordNewGame', 'RecordEndGame'].includes(name ?? '')) {
      throw Error('无法识别雀魂动作，请导入完整的四麻对局记录');
    }
  }
  return { events, names, source: '雀魂', half: events.some((e) => e.bakaze === 'S'), scores: final };
}
