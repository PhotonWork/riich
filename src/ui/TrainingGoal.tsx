import { useState } from 'react';
import { goalKey, progressFor, validPercent, type Metric, type Goal } from '../game/goal.ts';
import type { combined } from '../game/history.ts';
import { Icon } from './Icons.tsx';

export function TrainingGoal({
  totals,
  goal,
  setGoal,
}: {
  totals: ReturnType<typeof combined>;
  goal: Goal;
  setGoal: (goal: Goal) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [metric, setMetric] = useState<Metric>(goal.metric);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const status = progressFor(goal, totals);
  const bad = goal.metric === 'bad';
  const pick = (m: Metric) => {
    setMetric(m);
    setValue(goal[m].toFixed(1));
    setError('');
  };
  return (
    <div className="goalPanel">
      <div className="goalSummary">
        <div className="goalName">
          <Icon name="target" size={21} />
          {bad ? '恶手率' : '一致率'}目标{' '}
          <strong>
            {bad ? '≤' : '≥'} {goal[goal.metric].toFixed(1)}%
          </strong>
        </div>
        <div className="goalResult" role="status">
          {status ? (
            <>
              <span>
                当前 <b>{status.rate}</b>
              </span>
              <span className={status.met ? 'badge great' : 'goalDiff'}>
                {status.met ? '已达标' : '还需' + (bad ? '降低' : '提高') + ' ' + status.gap + ' 个百分点'}
              </span>
              <small>{totals.n.toLocaleString()} 次有效决策</small>
            </>
          ) : (
            <span>暂无有效决策</span>
          )}
        </div>
        <button
          className="plain goalEdit"
          aria-expanded={editing}
          aria-controls="goalEditor"
          onClick={() => {
            pick(goal.metric);
            setEditing(!editing);
          }}
        >
          <Icon name="set" size={16} />
          {editing ? '收起' : '调整目标'}
        </button>
      </div>
      {editing && (
        <form
          id="goalEditor"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditing(false);
          }}
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(value);
            if (!value.trim() || !validPercent(n)) {
              setError('请输入 0 到 100 之间的百分数，最多一位小数。');
              return;
            }
            const next = { ...goal, metric, [metric]: n };
            try {
              localStorage.setItem(goalKey, JSON.stringify(next));
            } catch {
              setError('当前浏览器无法保存目标，请检查网站存储权限。');
              return;
            }
            setGoal(next);
            setEditing(false);
          }}
          noValidate
        >
          <div className="goalControls">
            <div className="tabs" role="group" aria-label="目标指标">
              {(['bad', 'first'] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  aria-pressed={metric === m}
                  className={metric === m ? 'sel' : ''}
                  onClick={() => pick(m)}
                >
                  {m === 'bad' ? '恶手率' : '一致率（一选率）'}
                </button>
              ))}
            </div>
            <label className="goalInput">
              {metric === 'bad' ? '≤' : '≥'}
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                required
                inputMode="decimal"
                aria-label="目标百分比"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setError('');
                }}
              />
              %
            </label>
            <div className="goalActions">
              <button type="button" className="plain" onClick={() => setEditing(false)}>
                取消
              </button>
              <button className="gold" type="submit">
                保存目标
              </button>
            </div>
          </div>
          {error && (
            <div className="bad" role="alert">
              {error}
            </div>
          )}
          <small>
            {metric === 'bad'
              ? '恶手率越低越好。实选动作的 Miai 选择率低于 1% 仍计为恶手。'
              : '一致率即一选率，表示实选与 Miai 首选一致的比例。'}
            成绩随上方筛选变化，目标保存在本机浏览器。
          </small>
        </form>
      )}
    </div>
  );
}
