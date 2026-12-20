import {
  ISLAND_TREASURE_CATALOG,
  ISLAND_TREASURE_COMPLETION_BONUS_YEN,
  ISLAND_TREASURE_TOTAL_COUNT,
} from '../gameplay/islandTreasureLogic';

export interface IslandTreasureBookModalProps {
  open: boolean;
  discoveredIds: readonly string[];
  completionBonusClaimed: boolean;
  onClose: () => void;
}

/**
 * PHASE 6-ISLAND1b: しおかぜじま「たからずかん」モーダル（ひらがな併記・iPadタッチ最適化）。
 */
export function IslandTreasureBookModal({
  open,
  discoveredIds,
  completionBonusClaimed,
  onClose,
}: IslandTreasureBookModalProps) {
  if (!open) return null;

  const discoveredSet = new Set(discoveredIds);
  const discoveredCount = discoveredSet.size;
  const isAllComplete =
    discoveredCount >= ISLAND_TREASURE_TOTAL_COUNT || completionBonusClaimed;

  return (
    <div
      className="island-book-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="しおかぜじま たからずかん"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="island-book-modal">
        <div className="island-book-header">
          <div>
            <h2 className="island-book-title">📖 しおかぜじま たからずかん</h2>
            <p className="island-book-sub">
              {isAllComplete
                ? '✨ ぜんぶ コンプリート！ おめでとう！'
                : `ぜんぶ みつけると コンプリートボーナス +¥${ISLAND_TREASURE_COMPLETION_BONUS_YEN.toLocaleString('en-US')}！`}
            </p>
          </div>
          <div className="island-book-header-right">
            <span className={`island-book-count-pill${isAllComplete ? ' is-complete' : ''}`}>
              {discoveredCount} / {ISLAND_TREASURE_TOTAL_COUNT}
            </span>
            <button
              type="button"
              className="island-book-close-btn"
              onClick={onClose}
              aria-label="たからずかんを とじる"
            >
              とじる
            </button>
          </div>
        </div>

        <div className="island-book-grid">
          {ISLAND_TREASURE_CATALOG.map((item) => {
            const found = discoveredSet.has(item.id);
            return (
              <article
                key={item.id}
                className={`island-book-card${found ? ' is-found' : ' is-locked'}${
                  item.isGrandPrize ? ' is-grand' : ''
                }`}
              >
                <div className="island-book-card-top">
                  <span className="island-book-icon" aria-hidden="true">
                    {found ? item.icon : '❓'}
                  </span>
                  <div className="island-book-meta">
                    <span className="island-book-spot">{item.spotLabel}</span>
                    {found ? (
                      <span className="island-book-reward">
                        +¥{item.rewardYen.toLocaleString('en-US')}
                      </span>
                    ) : (
                      <span className="island-book-reward is-locked">みはっけん</span>
                    )}
                  </div>
                </div>
                <div className="island-book-name">
                  {found ? item.name : '？？？'}
                </div>
                <div className="island-book-desc">
                  {found ? item.shortDescription : `ヒント：${item.areaHint}`}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
