import { useEffect, useState, useRef } from 'react';
import type { AiClient } from '../ai/client.ts';
import { readFile, readText } from '../import/read.ts';
import { analyze } from '../import/analyze.ts';
import type { Replay } from '../import/tenhou.ts';
import { save } from '../game/history.ts';
import { rounds, styles } from '../game/review.ts';
import { Icon } from './Icons.tsx';

export function Import({
  engine,
  close,
  done,
  bot,
}: {
  engine: () => Promise<AiClient>;
  close: () => void;
  done: (id: string) => void;
  bot: string;
}) {
  const [game, setGame] = useState<Replay>();
  const [seat, setSeat] = useState(0),
    [half, setHalf] = useState(true),
    [style, choose] = useState(bot);
  const [raw, setRaw] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(''),
    [value, setValue] = useState(0);
  const controller = useRef(new AbortController());
  useEffect(() => () => controller.current.abort(), []);
  const read = async (file?: File) => {
    if (busy) return;
    setError('');
    setBusy('读取牌谱…');
    try {
      const data = file ? await readFile(file) : await readText(raw, controller.current.signal);
      setGame(data);
      setSeat(data.seat ?? 0);
      setHalf(data.half);
    } catch (err) {
      setError(
        err instanceof Error && /[\u4e00-\u9fff]/.test(err.message)
          ? err.message
          : '无法读取，请确认这是完整的四人日麻对局文件。',
      );
    } finally {
      setBusy('');
    }
  };
  const run = async () => {
    if (!game || busy) return;
    setValue(0);
    setError('');
    setBusy('正在加载本地 Miai…');
    const signal = controller.current.signal;
    try {
      const ai = await engine();
      signal.throwIfAborted();
      setBusy('正在分析你的决策…');
      const result = await analyze(ai, game, seat, half, style, signal, setValue);
      signal.throwIfAborted();
      await save(result);
      if (!signal.aborted) done(result.id);
    } catch (err) {
      setError(
        err instanceof Error && /[\u4e00-\u9fff]/.test(err.message)
          ? err.message
          : 'Miai 无法还原本场对局。请确认牌谱完整且为标准四人日麻。',
      );
      setBusy('');
    }
  };
  return (
    <div className="dialog importer" role="dialog" aria-label="导入牌谱">
      <h2>
        导入牌谱
        <button className="close plain" onClick={close} aria-label="关闭">
          <Icon name="x" />
        </button>
      </h2>
      {busy ? (
        <div className="busy">
          <p>
            {busy} {value ? Math.round(value * 100) + '%' : ''}
          </p>
          <progress max={1} value={value || undefined} />
          <button onClick={close}>取消</button>
        </div>
      ) : !game ? (
        <>
          <label
            className="dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files[0]) void read(e.dataTransfer.files[0]);
            }}
          >
            <Icon name="plus" size={27} />
            <b>选择文件，或拖到这里</b>
            <small>雀魂记录 · 天凤 XML / MJLOG · 天凤格式 JSON · MJAI</small>
            <input
              type="file"
              aria-label="选择牌谱文件"
              onChange={(e) => {
                if (e.target.files?.[0]) void read(e.target.files[0]);
                e.currentTarget.value = '';
              }}
            />
          </label>
          <label>天凤链接或牌谱文本</label>
          <textarea
            value={raw}
            rows={3}
            maxLength={8388608}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="粘贴 tenhou.net 的牌谱链接、编号或 JSON"
          />
          <button className="gold full" disabled={!raw.trim()} onClick={() => read()}>
            读取牌谱
          </button>
          <p className="muted">
            仅限已结束的四人日麻。雀魂请导入导出的天凤格式 JSON
            或原始记录文件，不支持只含编号的雀魂分享链接。文件在本机处理，天凤链接仅向天凤获取牌谱。
          </p>
        </>
      ) : (
        <>
          <p>
            {game.source}　·　{game.events.filter((e) => e.type === 'start_kyoku').length} 小局
          </p>
          <label>选择要分析的起始座位</label>
          <div className="playerSelect">
            {game.names.map((n, i) => (
              <button className={i === seat ? 'focused' : ''} key={i} onClick={() => setSeat(i)}>
                <b>{rounds[i]}</b>
                {n}
              </button>
            ))}
          </div>
          <label>对局长度</label>
          <div className="tabs">
            {[true, false].map((h) => (
              <button key={String(h)} className={h === half ? 'sel' : ''} onClick={() => setHalf(h)}>
                {h ? '东南战' : '东风战'}
              </button>
            ))}
          </div>
          <label>Miai 打法</label>
          <div className="tabs">
            {Object.entries(styles).map(([k, v]) => (
              <button key={k} className={style === k ? 'sel' : ''} onClick={() => choose(k)}>
                {v}
              </button>
            ))}
          </div>
          <p className="muted">
            以所选玩家的视角分析实切、宣言和明确记录的动作。未明确记录的「过」不评分。分析完成后计入本地统计，相同牌谱和座位重新分析会更新记录。
          </p>
          <div className="between">
            <button
              onClick={() => {
                setGame(undefined);
                setError('');
              }}
            >
              重新选择
            </button>
            <button className="gold" onClick={run}>
              开始分析
            </button>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="bad">
          {error}
        </p>
      )}
    </div>
  );
}
