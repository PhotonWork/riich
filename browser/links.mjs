// Public share links include a numeric viewpoint suffix, not a seat number.
// Reference: https://github.com/SAPikachu/amae-koromo/blob/master/src/data/types/record.ts
export function viewpoint(id) {
  return 1358437 + ((7 * id + 1117113) ^ 86216345);
}
export const linkPattern =
  /^(\d{6}-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:_a(-?\d{1,11}))?$/i;
export function parseLink(text) {
  let u;
  try {
    u = new URL(text);
  } catch {
    return null;
  }
  if (u.origin !== 'https://game.maj-soul.com' || !/^\/1\/?$/.test(u.pathname)) return null;
  const match = linkPattern.exec(u.searchParams.get('paipu') || '');
  if (!match) return null;
  return {
    uuid: match[1].toLowerCase(),
    view: match[2] ?? '',
    url: 'https://game.maj-soul.com/1/?paipu=' + match[0],
  };
}
export function pickRows(rows, accountId, known, limit) {
  for (const row of rows) {
    if (known.size >= limit) break;
    const links = row.map(parseLink).filter(Boolean);
    if (links.length !== 4 || new Set(links.map((r) => r.uuid)).size !== 1) continue;
    const seat = links.findIndex((r) => r.view === String(viewpoint(accountId)));
    if (seat < 0 || known.has(links[seat].uuid)) continue;
    known.set(links[seat].uuid, { ...links[seat], seat });
  }
}

// Read only the links rendered in the public player table. No API, auth or CAPTCHA tokens.
export async function collect(page, id, limit) {
  const url = 'https://amae-koromo.sapk.ch/player/' + id + '/16.12.9';
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  if (!resp?.ok()) throw Error('牌谱屋未能打开，已停止。');
  const table = page.locator('.ReactVirtualized__Table__row');
  const first = page.locator('.ReactVirtualized__Table__row a[href*="?paipu="]');
  try {
    await first.first().waitFor({ state: 'attached', timeout: 60000 });
  } catch {
    throw Error('牌谱屋没有显示公开牌谱链接。请在窗口检查验证、网络或对局可见性。');
  }
  const known = new Map();
  let idle = 0;
  for (let i = 0; i < 38 && known.size < limit; i++) {
    if (new URL(page.url()).pathname.split('/')[2] !== String(id)) throw Error('页面已切换，未继续读取');
    const before = known.size;
    const rows = await table.evaluateAll((els) =>
      els.map((el) => Array.from(el.querySelectorAll('a[href*="?paipu="]'), (a) => a.href)),
    );
    pickRows(rows, id, known, limit);
    if (known.size >= limit) break;
    idle = before === known.size ? idle + 1 : 0;
    if (idle >= 4) break;
    if (i === 0) await first.first().scrollIntoViewIfNeeded({ timeout: 5000 });
    await page.mouse.wheel(0, 560);
    await new Promise((r) => setTimeout(r, 1100));
  }
  if (!known.size) throw Error('没有找到与该玩家视角匹配的四麻半庄链接。');
  return Array.from(known.values());
}

export function accountFromShare(text) {
  const link = parseLink(text.trim());
  if (!link?.view) return null;
  const id = (((Number(link.view) - 1358437) ^ 86216345) - 1117113) / 7;
  return Number.isSafeInteger(id) && id > 0 && String(viewpoint(id)) === link.view ? id : null;
}
export function prepareList(urls) {
  if (!Array.isArray(urls) || !urls.length || urls.length > 100) throw Error('请选择 1 至 100 场。');
  const links = new Map();
  let view;
  for (const url of urls) {
    const link = parseLink(url);
    if (!link?.view || (view && view !== link.view)) throw Error('请只读取同一位玩家的国服公开回放。');
    view = link.view;
    links.set(link.url, link);
  }
  return links;
}
