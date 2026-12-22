import { bonusCount, doraFrom } from '../game/bonus.ts';
import { tileJa } from '../game/tiles.ts';
import { Tile } from './Tile.tsx';

export function Bonus({
  indicators,
  ura = false,
  tiles,
}: {
  indicators: string[];
  ura?: boolean;
  tiles?: string[];
}) {
  const label = ura ? '里宝牌' : '宝牌';
  const count = tiles ? bonusCount(indicators, tiles) : null;
  if (!indicators.length)
    return (
      <div className="bonusLine">
        <span>{label}指示</span>
        <small>牌谱未记录</small>
      </div>
    );
  return (
    <div className={'bonusLine' + (ura ? ' ura' : '')}>
      <span>{label}指示</span>
      <div className="bonusTiles">
        {indicators.map((marker, i) => {
          const tile = doraFrom(marker);
          const description = tileJa(marker) + ' 指向 ' + tileJa(tile);
          return (
            <span className="bonusPair" key={i} title={description} aria-label={description}>
              <Tile w={20} pai={marker} />
              <span aria-hidden="true">→</span>
              <Tile w={20} pai={tile} />
            </span>
          );
        })}
      </div>
      {count !== null && (
        <strong className={count ? '' : 'zero'}>
          {label} × {count}
        </strong>
      )}
    </div>
  );
}
