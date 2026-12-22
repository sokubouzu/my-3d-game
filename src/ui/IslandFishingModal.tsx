import type { IslandFishingStatusSnapshot } from '../engine/scene';
import {
  COOLER_MAX_CAPACITY,
  FISH_SPECIES_COUNT,
  FISHING_BAITS,
  FISHING_RODS,
  FISHING_SPECIES_CATALOG,
  computeFishingSizeRank,
  countAquariumDonatedSpecies,
  countDiscoveredSpecies,
  findCatchableSpecies,
  getTopBigCatchRanking,
  getTotalBaitCount,
  type FishingBaitId,
  type FishingModalTab,
  type FishingRodId,
  type FishingSizeRank,
} from '../gameplay/islandFishingLogic';

function formatSizeRankLabel(rank: FishingSizeRank): string {
  switch (rank) {
    case 'KING':
      return '👑 KING';
    case 'BIG':
      return '⭐ BIG';
    case 'L':
      return 'L';
    case 'M':
      return 'M';
    case 'S':
      return 'S';
  }
}

const RANK_MEDALS: readonly string[] = ['🥇 1位', '🥈 2位', '🥉 3位'];

export interface IslandFishingModalProps {
  fishing: IslandFishingStatusSnapshot;
  walletBalance: number;
  onChangeTab: (tab: Exclude<FishingModalTab, 'none'>) => void;
  onClose: () => void;
  onRentRod: () => void;
  onBuyRod: (rodId: FishingRodId) => void;
  onEquipRod: (rodId: FishingRodId) => void;
  onBuyBait: (baitId: FishingBaitId) => void;
  onEquipBait: (baitId: FishingBaitId) => void;
  onClaimFreeBait: () => void;
  onSellItem: (uid: string) => void;
  onSellAll: () => void;
  onDonateAquarium: (uid: string) => void;
  onCookFish: (uid: string) => void;
}

/**
 * PHASE 6-ISLAND2b: つりぐや（レンタル・購入・買取・水族館納品）・うみべBBQキッチン・さかなずかん統合モーダル。
 */
export function IslandFishingModal({
  fishing,
  walletBalance,
  onChangeTab,
  onClose,
  onRentRod,
  onBuyRod,
  onEquipRod,
  onBuyBait,
  onEquipBait,
  onClaimFreeBait,
  onSellItem,
  onSellAll,
  onDonateAquarium,
  onCookFish,
}: IslandFishingModalProps) {
  if (fishing.modalTab === 'none') return null;

  const { save } = fishing;
  const donatedSpeciesCount = countAquariumDonatedSpecies(save);
  const discoveredFishCount = countDiscoveredSpecies(save, 'fish');
  const discoveredOddityCount = countDiscoveredSpecies(save, 'oddity');
  const top3Ranking = getTopBigCatchRanking(save, 3);
  const canClaimFreeBait = getTotalBaitCount(save) === 0 && walletBalance < 50;
  const coolerTotalValue = save.cooler.reduce((acc, c) => acc + c.sellPriceYen, 0);

  return (
    <div
      className="island-fishing-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="しおかぜ うみづり メニュー"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="island-fishing-modal">
        <div className="island-fishing-modal-header">
          <div>
            <h2 className="island-fishing-modal-title">
              🎣 しおかぜ うみづり
            </h2>
            <div className="island-fishing-modal-sub">
              しょじきん：<strong>¥{walletBalance.toLocaleString('en-US')}</strong> ／ クーラー：
              {save.cooler.length}/{COOLER_MAX_CAPACITY} ／ すいぞくかん：
              {donatedSpeciesCount}/{FISH_SPECIES_COUNT}
            </div>
          </div>
          <button
            type="button"
            className="island-fishing-modal-close"
            onClick={onClose}
            aria-label="とじる"
          >
            ✕ とじる
          </button>
        </div>

        <div className="island-fishing-modal-tabs" role="tablist">
          {(
            [
              { id: 'shop', label: '🎣 さお・エサ' },
              { id: 'sell', label: '💰 うる・すいぞくかん' },
              { id: 'bbq', label: '🔥 うみべBBQ' },
              { id: 'dex', label: '📖 さかなずかん' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={fishing.modalTab === tab.id}
              className={`island-fishing-tab-btn${
                fishing.modalTab === tab.id ? ' is-active' : ''
              }`}
              onClick={() => onChangeTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="island-fishing-modal-body">
          {/* タブ1: さお・エサ */}
          {fishing.modalTab === 'shop' && (
            <div className="island-fishing-section">
              <div className="island-fishing-block-title">
                さお（レンタル / こうにゅう）
              </div>
              <div className="island-fishing-card-grid">
                <div className="island-fishing-card">
                  <div className="island-fishing-card-name">
                    レンタル・ファミリーロッド
                  </div>
                  <div className="island-fishing-card-desc">
                    1かい レンタル ¥150（おかね が たりない ときは「おためし たけざお」が むりょう！）
                  </div>
                  <div className="island-fishing-card-actions">
                    <button
                      type="button"
                      className="island-fishing-btn is-primary"
                      onClick={onRentRod}
                    >
                      {walletBalance >= 150
                        ? 'レンタルする（¥150）'
                        : 'おためし たけざお（むりょう）'}
                    </button>
                    {fishing.sessionRentalRodId && (
                      <button
                        type="button"
                        className="island-fishing-btn"
                        onClick={() => {
                          if (fishing.sessionRentalRodId) {
                            onEquipRod(fishing.sessionRentalRodId);
                          }
                        }}
                      >
                        {fishing.equippedRodId === fishing.sessionRentalRodId
                          ? 'そうびちゅう'
                          : 'そうびする'}
                      </button>
                    )}
                  </div>
                </div>

                {FISHING_RODS.filter((r) => r.isPermanent).map((rod) => {
                  const owned = save.ownedRodIds.includes(rod.id);
                  const equipped = fishing.equippedRodId === rod.id;
                  return (
                    <div
                      key={rod.id}
                      className={`island-fishing-card${equipped ? ' is-equipped' : ''}`}
                    >
                      <div className="island-fishing-card-name">
                        {rod.name}
                        {owned && (
                          <span className="island-fishing-owned-tag">
                            {equipped ? 'そうびちゅう' : 'もってる'}
                          </span>
                        )}
                      </div>
                      <div className="island-fishing-card-desc">
                        {rod.description}
                      </div>
                      <div className="island-fishing-card-stats">
                        とびきょり {rod.maxCastM}m ／ つよさ {rod.lineStrength.toFixed(2)}x
                      </div>
                      <div className="island-fishing-card-actions">
                        {owned ? (
                          <button
                            type="button"
                            className={`island-fishing-btn${equipped ? '' : ' is-primary'}`}
                            disabled={equipped}
                            onClick={() => onEquipRod(rod.id)}
                          >
                            {equipped ? 'そうびちゅう' : 'そうびする'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="island-fishing-btn is-gold"
                            disabled={walletBalance < rod.priceYen}
                            onClick={() => onBuyRod(rod.id)}
                          >
                            かう（¥{rod.priceYen.toLocaleString('en-US')}）
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="island-fishing-block-title" style={{ marginTop: 14 }}>
                エサ ＆ ルアー
              </div>
              {canClaimFreeBait && (
                <div className="island-fishing-rescue-banner">
                  <span>エサ も おかね も ないときは むりょう で イソメ 3こ もらえるよ！</span>
                  <button
                    type="button"
                    className="island-fishing-btn is-primary"
                    onClick={onClaimFreeBait}
                  >
                    むりょう で もらう
                  </button>
                </div>
              )}
              <div className="island-fishing-card-grid">
                {FISHING_BAITS.map((bait) => {
                  const count = save.baits[bait.id] ?? 0;
                  const equipped = fishing.equippedBaitId === bait.id;
                  return (
                    <div
                      key={bait.id}
                      className={`island-fishing-card${equipped ? ' is-equipped' : ''}`}
                    >
                      <div className="island-fishing-card-name">
                        {bait.name}
                        <span className="island-fishing-owned-tag">
                          {bait.isLure ? (count > 0 ? 'もってる' : 'なし') : `×${count}`}
                        </span>
                      </div>
                      <div className="island-fishing-card-desc">
                        {bait.description}
                      </div>
                      <div className="island-fishing-card-actions">
                        <button
                          type="button"
                          className="island-fishing-btn is-primary"
                          disabled={
                            walletBalance < bait.priceYen ||
                            (bait.isLure ? count >= 1 : count >= 99)
                          }
                          onClick={() => onBuyBait(bait.id)}
                        >
                          {bait.isLure
                            ? count >= 1
                              ? 'もってる'
                              : `かう（¥${bait.priceYen}）`
                            : `+${bait.bundleCount}こ（¥${bait.priceYen}）`}
                        </button>
                        {count > 0 && (
                          <button
                            type="button"
                            className="island-fishing-btn"
                            disabled={equipped}
                            onClick={() => onEquipBait(bait.id)}
                          >
                            {equipped ? 'つかいちゅう' : 'えらぶ'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* タブ2: 売る・竹芝水族館へ送る */}
          {fishing.modalTab === 'sell' && (
            <div className="island-fishing-section">
              <div className="island-fishing-aquarium-banner">
                <div>
                  <strong>🐠 すいぞくかん とうろく済み：{donatedSpeciesCount} / {FISH_SPECIES_COUNT} しゅ</strong>
                  <div className="island-fishing-aquarium-sub">
                    （しょうらいの きょだいすいそうに およぐよ！） はじめての しゅるい は +30% ボーナス！
                  </div>
                </div>
                <div className="island-fishing-progress-track">
                  <div
                    className="island-fishing-progress-fill"
                    style={{
                      width: `${Math.round((donatedSpeciesCount / FISH_SPECIES_COUNT) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <div className="island-fishing-sell-head">
                <span>クーラーボックス（{save.cooler.length}/{COOLER_MAX_CAPACITY}）</span>
                {save.cooler.length > 0 && (
                  <button
                    type="button"
                    className="island-fishing-btn is-gold"
                    onClick={onSellAll}
                  >
                    ぜんぶ うる（¥{coolerTotalValue.toLocaleString('en-US')}）
                  </button>
                )}
              </div>

              {save.cooler.length === 0 ? (
                <div className="island-fishing-empty">
                  クーラーボックス は からっぽ だよ！ うみ で さかな を つってこよう。
                </div>
              ) : (
                <div className="island-fishing-list">
                  {save.cooler.map((item) => {
                    const sp = findCatchableSpecies(item.speciesId);
                    if (!sp) return null;
                    const alreadyDonated = Boolean(
                      save.aquariumDonated[sp.id]?.bonusClaimed,
                    );
                    const firstBonus = alreadyDonated
                      ? 0
                      : Math.max(30, Math.round(item.sellPriceYen * 0.3));
                    return (
                      <div key={item.uid} className="island-fishing-list-row">
                        <div className="island-fishing-list-info">
                          <span className="island-fishing-list-icon">{sp.icon}</span>
                          <div>
                            <div className="island-fishing-list-name">
                              {sp.name}{' '}
                              <span className="island-fishing-list-meta">
                                {item.sizeCm.toFixed(1)}cm / {item.weightKg.toFixed(2)}kg
                              </span>
                            </div>
                            <div className="island-fishing-list-meta">
                              {sp.kind === 'fish'
                                ? alreadyDonated
                                  ? 'すいぞくかん とうろく済み'
                                  : `初回ボーナス +¥${firstBonus}！`
                                : 'リサイクル かいとり'}
                            </div>
                          </div>
                        </div>
                        <div className="island-fishing-list-actions">
                          <button
                            type="button"
                            className="island-fishing-btn"
                            onClick={() => onSellItem(item.uid)}
                          >
                            うる ¥{item.sellPriceYen}
                          </button>
                          {sp.kind === 'fish' && (
                            <button
                              type="button"
                              className="island-fishing-btn is-primary"
                              onClick={() => onDonateAquarium(item.uid)}
                            >
                              {alreadyDonated
                                ? 'すいぞくかん へ'
                                : `すいぞくかん（+¥${firstBonus}）`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* タブ3: うみべBBQキッチン */}
          {fishing.modalTab === 'bbq' && (
            <div className="island-fishing-section">
              <div className="island-fishing-bbq-guide">
                <div>🔥 つった さかな を そのばで おりょうり して パワーアップ！</div>
                <div className="island-fishing-bbq-tiers">
                  <span>★1〜2：しおやき（ダッシュUP 3分半）</span>
                  <span>★3／大物：さしみ・どんぶり（バイク回復＆ダッシュUP 4分）</span>
                  <span>★4〜5：ごうか かいせんBBQ（つり運＆大物UP 5分）</span>
                </div>
              </div>
              {fishing.foodBuff && (
                <div className="island-fishing-active-buff">
                  ✨ いまの バフ：{fishing.foodBuff.label}（のこり{' '}
                  {Math.ceil(fishing.foodBuff.remainingSec)}びょう）
                </div>
              )}
              {save.cooler.filter((c) => findCatchableSpecies(c.speciesId)?.kind === 'fish')
                .length === 0 ? (
                <div className="island-fishing-empty">
                  りょうり できる さかな が ないよ！ うみ で つってこよう。
                </div>
              ) : (
                <div className="island-fishing-list">
                  {save.cooler.map((item) => {
                    const sp = findCatchableSpecies(item.speciesId);
                    if (!sp || sp.kind !== 'fish') return null;
                    const dishLabel =
                      sp.rarity >= 4
                        ? 'ごうか かいせんBBQ'
                        : sp.rarity === 3 || item.weightKg >= 1.5
                          ? 'さしみ・どんぶり'
                          : 'しおやき';
                    return (
                      <div key={item.uid} className="island-fishing-list-row">
                        <div className="island-fishing-list-info">
                          <span className="island-fishing-list-icon">{sp.icon}</span>
                          <div>
                            <div className="island-fishing-list-name">
                              {sp.name}（{item.sizeCm.toFixed(1)}cm）
                            </div>
                            <div className="island-fishing-list-meta">
                              → {dishLabel}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="island-fishing-btn is-bbq"
                          onClick={() => onCookFish(item.uid)}
                        >
                          🔥 やいて たべる！
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* タブ4: さかなずかん */}
          {fishing.modalTab === 'dex' && (
            <div className="island-fishing-section">
              <div className="island-fishing-dex-summary">
                <span>さかな：{discoveredFishCount} / {FISH_SPECIES_COUNT} しゅ</span>
                <span>珍品：{discoveredOddityCount} / 5 しゅ</span>
                <span>すいぞくかん：{donatedSpeciesCount} / {FISH_SPECIES_COUNT} しゅ</span>
              </div>

              {/* 🏆 わたしの おおもの きろく TOP3（魚のみ） */}
              <div className="island-fishing-top3-panel">
                <div className="island-fishing-top3-title">
                  🏆 わたしの おおもの きろく TOP3
                </div>
                {top3Ranking.length === 0 ? (
                  <div className="island-fishing-top3-empty">
                    まだ さかな を つっていないよ！ うみ で おおもの を つって ランキング に のせよう！
                  </div>
                ) : (
                  <div className="island-fishing-top3-grid">
                    {([0, 1, 2] as const).map((slotIdx) => {
                      const entry = top3Ranking[slotIdx];
                      const rankNum = slotIdx + 1;
                      if (!entry) {
                        return (
                          <div
                            key={`empty_${rankNum}`}
                            className="island-fishing-top3-card is-empty"
                          >
                            <div className="island-fishing-top3-medal">
                              {RANK_MEDALS[slotIdx]}
                            </div>
                            <div className="island-fishing-top3-placeholder">
                              まだ きろく なし
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={entry.speciesId}
                          className={`island-fishing-top3-card is-rank-${entry.rank}`}
                        >
                          <div className="island-fishing-top3-head">
                            <span className="island-fishing-top3-medal">
                              {RANK_MEDALS[slotIdx]}
                            </span>
                            <span
                              className={`island-fishing-rank-badge is-rank-${entry.sizeRank.toLowerCase()}`}
                            >
                              {formatSizeRankLabel(entry.sizeRank)}
                            </span>
                          </div>
                          <div className="island-fishing-top3-species">
                            <span className="island-fishing-top3-icon">{entry.icon}</span>
                            <span className="island-fishing-top3-name">{entry.name}</span>
                          </div>
                          <div className="island-fishing-top3-size">
                            {entry.maxCm.toFixed(1)} <span>cm</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="island-fishing-dex-grid">
                {FISHING_SPECIES_CATALOG.map((sp) => {
                  const dex = save.dex[sp.id];
                  const aq = save.aquariumDonated[sp.id];
                  const found = Boolean(dex && dex.count > 0);
                  const sizeRank = found ? computeFishingSizeRank(sp, dex.maxCm) : null;
                  return (
                    <div
                      key={sp.id}
                      className={`island-fishing-dex-card${found ? ' is-found' : ' is-locked'}`}
                    >
                      <div className="island-fishing-dex-top">
                        <span className="island-fishing-dex-icon">
                          {found ? sp.icon : '❓'}
                        </span>
                        <span className="island-fishing-rarity">
                          {'★'.repeat(sp.rarity)}
                        </span>
                        {sizeRank && (
                          <span
                            className={`island-fishing-rank-badge is-rank-${sizeRank.toLowerCase()}`}
                          >
                            {formatSizeRankLabel(sizeRank)}
                          </span>
                        )}
                        {aq && aq.count > 0 && (
                          <span className="island-fishing-aq-badge">🐠 とうろく済</span>
                        )}
                      </div>
                      <div className="island-fishing-dex-name">
                        {found ? sp.name : '？？？'}
                      </div>
                      {found ? (
                        <>
                          <div className="island-fishing-dex-record">
                            <div className="island-fishing-dex-max">
                              さいだい：<strong>{dex.maxCm.toFixed(1)} cm</strong>
                            </div>
                            <div className="island-fishing-dex-count">
                              {sp.kind === 'fish'
                                ? `つった かいすう：${dex.count} ひき`
                                : `かいしゅう：${dex.count} かい`}
                            </div>
                          </div>
                          <div className="island-fishing-dex-spot">
                            📍 {sp.spotHint}
                          </div>
                          <div className="island-fishing-dex-hint">
                            {sp.trivia}
                          </div>
                        </>
                      ) : (
                        <div className="island-fishing-dex-spot is-locked-hint">
                          📍 ヒント：{sp.spotHint}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
