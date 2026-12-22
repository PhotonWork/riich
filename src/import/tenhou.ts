import type { MjaiEvent as E } from '../ai/protocol.ts';
export type Replay = {
  events: E[];
  names: string[];
  half: boolean;
  source: string;
  scores?: number[];
  seat?: number;
};
export const seats = [0, 1, 2, 3];
export const defaults = ['东家', '南家', '西家', '北家'];
const tile = (k: number) => (k >= 27 ? 'ESWNPFC'[k - 27] : String((k % 9) + 1) + 'mps'[Math.floor(k / 9)]);
const code = (n: number) =>
  n >= 51 && n <= 53 ? '5' + 'mps'[n - 51] + 'r' : tile((Math.floor(n / 10) - 1) * 9 + (n % 10) - 1);
export function tenhouXml(text: string): Replay {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('请使用天凤原始 XML。');
  const root = new DOMParser().parseFromString(text, 'application/xml').documentElement;
  if (root.tagName !== 'mjloggm') throw Error('这不是天凤 mjlog 牌谱。');
  const events: E[] = [];
  const rule = Number(root.querySelector('GO')?.getAttribute('type') ?? 9);
  if (rule & 16) throw Error('暂不支持三人麻将。');
  const red = (rule & 2) === 0;
  const pai = (n: number) => tile(n >> 2) + (red && [16, 52, 88].includes(n) ? 'r' : '');
  const players = root.querySelector('UN');
  const names = seats.map((i) => decodeURIComponent(players?.getAttribute('n' + i) || '') || defaults[i]);
  let drawn = -1,
    scores: number[] | undefined;
  for (const node of root.children) {
    const attr = (key: string) => node.getAttribute(key) || '';
    const nums = (key: string) => attr(key).split(',').map(Number);
    const tag = node.tagName;
    const who = +attr('who');
    if (tag === 'INIT') {
      const [round, honba, kyotaku, , , indicator] = nums('seed');
      drawn = -1;
      events.push({
        type: 'start_kyoku',
        bakaze: 'ESWN'[round >> 2],
        kyoku: (round % 4) + 1,
        honba,
        kyotaku,
        oya: +attr('oya'),
        scores: nums('ten').map((v) => v * 100),
        dora_marker: pai(indicator),
        tehais: seats.map((i) => nums('hai' + i).map(pai)),
      });
    } else if (/^[TUVW]\d+$/i.test(tag)) {
      drawn = +tag.slice(1);
      events.push({ type: 'tsumo', actor: 'TUVW'.indexOf(tag[0].toUpperCase()), pai: pai(drawn) });
    } else if (/^[DEFG]\d+$/i.test(tag)) {
      const t = +tag.slice(1);
      events.push({
        type: 'dahai',
        actor: 'DEFG'.indexOf(tag[0].toUpperCase()),
        pai: pai(t),
        tsumogiri: drawn === t,
      });
      drawn = -1;
    } else if (tag === 'REACH') {
      events.push({ type: attr('step') === '1' ? 'reach' : 'reach_accepted', actor: who });
    } else if (tag === 'DORA') events.push({ type: 'dora', dora_marker: pai(+attr('hai')) });
    else if (tag === 'N') {
      const m = +attr('m'),
        target = (who + (m & 3)) % 4;
      const call = (type: string, ids: number[], which: number) =>
        events.push({
          type,
          actor: who,
          target,
          pai: pai(ids[which]),
          consumed: ids.filter((_, i) => i !== which).map(pai),
        });
      if (m & 4) {
        const n = m >> 10,
          seq = Math.floor(n / 3),
          base = 9 * Math.floor(seq / 7) + (seq % 7);
        call(
          'chi',
          [0, 1, 2].map((i) => 4 * (base + i) + ((m >> (3 + 2 * i)) & 3)),
          n % 3,
        );
      } else if (m & 24) {
        const n = m >> 9,
          base = 4 * Math.floor(n / 3),
          omitted = (m >> 5) & 3,
          ids = seats.filter((i) => i !== omitted).map((i) => i + base);
        if (m & 8) call('pon', ids, n % 3);
        else events.push({ type: 'kakan', actor: who, pai: pai(base + omitted), consumed: ids.map(pai) });
      } else if (m & 32) throw Error('不支持拔北。');
      else {
        const n = m >> 8,
          ids = seats.map((i) => (n & ~3) + i);
        if (target === who) events.push({ type: 'ankan', actor: who, consumed: ids.map(pai) });
        else call('daiminkan', ids, n % 4);
      }
      drawn = -1;
    } else if (tag === 'AGARI' || tag === 'RYUUKYOKU') {
      const sc = nums('sc'),
        deltas = seats.map((i) => 100 * sc[2 * i + 1]);
      events.push(
        tag === 'AGARI'
          ? {
              type: 'hora',
              actor: who,
              target: +attr('fromWho'),
              deltas,
              ...(attr('doraHaiUra') ? { ura_markers: nums('doraHaiUra').map(pai) } : {}),
            }
          : { type: 'ryukyoku', deltas },
      );
      if (attr('owari')) scores = seats.map((i) => nums('owari')[i * 2] * 100);
    }
  }
  return { events, names, source: '天凤', half: !!(rule & 8), scores };
}

type Row = [number[], number[], number[], number[], ...unknown[]];
type Take = number | string;
function meld(m: string) {
  const letter = m.match(/[cpamk]/)?.[0] ?? '';
  const pos = m.indexOf(letter) / 2,
    tiles = (m.match(/\d\d/g) ?? []).map((t) => code(+t));
  return { letter, pos, tiles, source: pos === 0 ? 3 : pos === 1 ? 2 : 1 };
}
function roundEvents(row: Row): E[] {
  const [[r, honba, kyotaku], scores, indicators, hidden] = row;
  const oya = r % 4;
  const tehais = seats.map((s) => (row[4 + 3 * s] as number[]).map(code));
  const takes = seats.map((s) => (row[5 + 3 * s] as Take[]).slice());
  const discards = seats.map((s) => (row[6 + 3 * s] as Take[]).slice());
  const results = row[16] as (string | number[])[];
  const win = ['和了', '和牌'].includes(String(results?.[0]));
  const events: E[] = [
    {
      type: 'start_kyoku',
      bakaze: 'ESWN'[r >> 2],
      kyoku: oya + 1,
      oya,
      honba,
      kyotaku,
      scores,
      dora_marker: code(indicators[0]),
      tehais,
    },
  ];
  const pons = seats.map(() => new Map<string, string[]>());
  let actor = oya,
    draw = true,
    dora = 1,
    delay = false;
  const flip = () => {
    if (dora < indicators.length) events.push({ type: 'dora', dora_marker: code(indicators[dora++]) });
  };
  const left = () => takes.some((a) => a.length);
  for (let step = 0; step < 160; step++) {
    let tileDraw = '';
    if (draw) {
      const t = takes[actor].shift();
      if (t == null) break;
      if (typeof t !== 'number') throw Error('副露顺序不完整');
      tileDraw = code(t);
      events.push({ type: 'tsumo', actor, pai: tileDraw });
    }
    let d = discards[actor].shift();
    if (d == null) break;
    if (delay) {
      flip();
      delay = false;
    }
    if (typeof d === 'string' && /[ak]/.test(d)) {
      const { letter, tiles } = meld(d);
      if (letter === 'a') {
        events.push({ type: 'ankan', actor, consumed: tiles });
        flip();
      } else {
        const consumed = pons[actor].get(tiles[0].slice(0, 2));
        if (!consumed) throw Error('加杠缺少原始碰牌');
        const remaining = [...tiles];
        for (const t of consumed) remaining.splice(remaining.indexOf(t), 1);
        events.push({ type: 'kakan', actor, pai: remaining[0], consumed });
        delay = true;
      }
      draw = true;
      continue;
    }
    const reach = typeof d === 'string' && d.startsWith('r');
    if (reach) {
      events.push({ type: 'reach', actor });
      d = Number(String(d).slice(1));
    }
    const pai = d === 60 ? tileDraw : code(Number(d));
    events.push({ type: 'dahai', actor, pai, tsumogiri: d === 60 });
    if (reach && (!win || left())) events.push({ type: 'reach_accepted', actor });
    if (!left()) break;
    const candidates = seats
      .filter((s) => typeof takes[s][0] === 'string')
      .map((s) => ({ s, ...meld(String(takes[s][0])) }))
      .filter((c) => c.tiles[c.pos] === pai && (c.s + c.source) % 4 === actor)
      .sort((a, b) => Number(a.letter === 'c') - Number(b.letter === 'c'));
    const c = candidates[0];
    if (!c) {
      actor = (actor + 1) % 4;
      draw = true;
      continue;
    }
    takes[c.s].shift();
    const type = c.letter === 'c' ? 'chi' : c.letter === 'p' ? 'pon' : 'daiminkan';
    events.push({ type, actor: c.s, target: actor, pai, consumed: c.tiles.filter((_, i) => i !== c.pos) });
    actor = c.s;
    draw = type === 'daiminkan';
    if (type === 'pon') pons[actor].set(pai.slice(0, 2), c.tiles);
    if (draw) {
      if (discards[actor][0] === 0) discards[actor].shift();
      delay = true;
    }
  }
  if (left() || discards.some((a) => a.length)) throw Error('存在无法还原的摸切顺序');
  if (win) {
    for (let i = 1; i + 1 < results.length; i += 2) {
      const info = results[i + 1] as number[];
      const riichi = events.some((e) => e.type === 'reach_accepted' && e.actor === info[0]);
      events.push({
        type: 'hora',
        actor: info[0],
        target: info[1],
        deltas: results[i],
        ...(riichi && hidden?.length ? { ura_markers: hidden.map(code) } : {}),
      });
    }
  } else events.push({ type: 'ryukyoku', deltas: results?.[1] ?? [0, 0, 0, 0] });
  return events;
}
export function tenhouJson(data: {
  log: Row[];
  name?: string[];
  sc?: number[];
  rule?: { disp: string };
  ref?: string;
}): Replay {
  const events = data.log.flatMap((row, i) => {
    if (row.length !== 17 || row[1].length !== 4) throw Error('仅支持完整的四人天凤格式 JSON。');
    try {
      return roundEvents(row);
    } catch (e) {
      throw Error('第 ' + (i + 1) + ' 局解析失败，存在不明确的副露或摸切顺序。请优先导入原始牌谱。');
    }
  });
  const rule = data.rule?.disp ?? '';
  return {
    events,
    names: data.name ?? defaults,
    source: data.ref?.includes('gm-') ? '天凤' : '雀魂 / 天凤 JSON',
    half: !rule.includes('東') && !rule.includes('东'),
    scores: data.sc?.length === 8 ? seats.map((i) => data.sc![2 * i]) : undefined,
  };
}
