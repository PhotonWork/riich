import { chromium } from 'playwright-core';
import { createInterface } from 'node:readline';
import { collect, prepareList } from './links.mjs';
import { openReplay } from './record.mjs';
import { setTimeout as delay } from 'node:timers/promises';

let browser,
  context,
  previous,
  permitted = new Map(),
  lastStart = 0;
async function quit() {
  try {
    await browser?.close();
  } finally {
    process.exit(0);
  }
}
process.once('SIGTERM', quit);
process.once('SIGINT', quit);
const lines = createInterface({ input: process.stdin });
process.stdin.once('end', quit);
let timer;
async function request(cmd) {
  if (!context) {
    browser = await chromium.launch({ channel: 'chrome', headless: false, chromiumSandbox: true });
    context = await browser.newContext({
      viewport: { width: 1380, height: 900 },
      locale: 'zh-CN',
      acceptDownloads: false,
    });
  }
  if (cmd.op === 'collect') {
    if (
      !Number.isSafeInteger(cmd.id) ||
      cmd.id < 1 ||
      cmd.id > 4294967295 ||
      ![1, 10, 50, 100].includes(cmd.limit)
    )
      throw Error('请输入有效的牌谱屋 ID 和场数。');
    const page = await context.newPage();
    const links = await collect(page, cmd.id, cmd.limit);
    permitted = new Map(links.map((x) => [x.url, x]));
    return { links };
  }
  if (cmd.op === 'prepare') {
    permitted = prepareList(cmd.urls);
    return { count: permitted.size };
  }
  const link = permitted.get(cmd.url);
  if (cmd.op !== 'read' || !link) throw Error('请重新读取公开列表。');
  await delay(Math.max(0, 5000 - (Date.now() - lastStart)));
  lastStart = Date.now();
  const page = previous ?? (await context.newPage());
  if (page.isClosed()) throw Error('已关闭回放窗口。');
  previous = page;
  const r = await openReplay(page, link);
  if (r.error) throw Error(r.error);
  return r;
}
for await (const line of lines) {
  clearTimeout(timer);
  let out;
  try {
    out = await request(JSON.parse(line));
  } catch (e) {
    const msg = String(e?.message || '');
    out = {
      error: /^[\u4e00-\u9fff]/.test(msg)
        ? msg.slice(0, 160)
        : '浏览器已关闭或页面加载失败，已停止。请检查 Chrome 和网络后再试。',
    };
  }
  process.stdout.write(JSON.stringify(out) + '\n');
  timer = setTimeout(quit, 5 * 60 * 1000);
}
