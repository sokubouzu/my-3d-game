import { useEffect, useState, type SyntheticEvent } from 'react';
import {
  CUSTOM_PAINT_CATALOG,
  PLAYER_OUTFIT_CATALOG,
  type HomeGarageStatusSnapshot,
} from '../gameplay';
import type {
  CustomPaintId,
  HomeSpawnPreference,
  PlayerOutfitId,
} from '../systems/saveSystem';
import type { TimeOfDayMode } from '../world/timeOfDay';

export interface HomeGarageModalProps {
  homeGarage: HomeGarageStatusSnapshot;
  currentTimeOfDay: TimeOfDayMode;
  walletBalance: number;
  unlockedItemIds: readonly string[];
  selectedPaintId: CustomPaintId;
  onSelectPaint: (paintId: CustomPaintId) => void;
  onPreviewPaint: (paintId: CustomPaintId | null) => void;
  onSelectOutfit: (outfitId: PlayerOutfitId) => void;
  onPreviewOutfit: (outfitId: PlayerOutfitId | null) => void;
  onClose: () => void;
  onRestToTime: (mode: TimeOfDayMode, label: string) => void;
  onSaveNow: () => void;
  onChangeSpawnPref: (pref: HomeSpawnPreference) => void;
  onResetSave: () => void;
  onStoreVehicleInSlot: (slotIndex: number | null) => void;
  onActivateGarageSlot: (slotIndex: number) => void;
  onClearGarageSlot: (slotIndex: number) => void;
}

const BED_TIME_OPTIONS: ReadonlyArray<{
  mode: TimeOfDayMode;
  icon: string;
  title: string;
  clock: string;
  restLabel: string;
}> = [
  { mode: 'morning', icon: '🌅', title: '朝', clock: '07:00', restLabel: '🌅 朝（07:00）' },
  { mode: 'day', icon: '☀️', title: '昼', clock: '12:00', restLabel: '☀️ 昼（12:00）' },
  { mode: 'sunset', icon: '🌇', title: '夕方', clock: '17:30', restLabel: '🌇 夕方（17:30）' },
  { mode: 'night', icon: '🌙', title: '夜', clock: '21:00', restLabel: '🌙 夜（21:00）' },
];

const SPAWN_PREF_OPTIONS: ReadonlyArray<{
  value: HomeSpawnPreference;
  label: string;
}> = [
  { value: 'home_front', label: '自宅玄関前' },
  { value: 'home_bed', label: '2Fベッド脇' },
  { value: 'city_center', label: '中央交差点' },
];

function vehicleTypeEmoji(type: 'car' | 'bike' | 'bicycle' | null): string {
  if (type === 'bike') return '🏍️';
  if (type === 'bicycle') return '🚲';
  return '🚗';
}

function formatYenLabel(amount: number): string {
  return `¥${Math.max(0, Math.floor(amount)).toLocaleString('ja-JP')}`;
}

/**
 * PHASE 5-HOME1 / FIX-GARAGE-PAINT / HOME-12: iPad 横画面タッチ＆PC対応の「ベッド休憩・セーブ」「マイガレージ管理」「クローゼット着替え」モーダル。
 */
export function HomeGarageModal({
  homeGarage,
  currentTimeOfDay,
  walletBalance,
  unlockedItemIds,
  selectedPaintId,
  onSelectPaint,
  onPreviewPaint,
  onSelectOutfit,
  onPreviewOutfit,
  onClose,
  onRestToTime,
  onSaveNow,
  onChangeSpawnPref,
  onResetSave,
  onStoreVehicleInSlot,
  onActivateGarageSlot,
  onClearGarageSlot,
}: HomeGarageModalProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [draftPaintId, setDraftPaintId] = useState<CustomPaintId>(selectedPaintId);
  const [draftOutfitId, setDraftOutfitId] = useState<PlayerOutfitId>(
    homeGarage.selectedOutfitId,
  );
  const modal = homeGarage.activeModal;

  useEffect(() => {
    setConfirmReset(false);
  }, [modal]);

  useEffect(() => {
    setDraftPaintId(selectedPaintId);
  }, [selectedPaintId, modal]);

  useEffect(() => {
    setDraftOutfitId(homeGarage.selectedOutfitId);
  }, [homeGarage.selectedOutfitId, modal]);

  useEffect(() => {
    if (modal !== 'garage') {
      onPreviewPaint(null);
      return;
    }
    return () => {
      onPreviewPaint(null);
    };
  }, [modal, onPreviewPaint]);

  useEffect(() => {
    if (modal !== 'closet') {
      onPreviewOutfit(null);
      return;
    }
    return () => {
      onPreviewOutfit(null);
    };
  }, [modal, onPreviewOutfit]);

  useEffect(() => {
    if (modal === 'none') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modal, onClose]);

  if (modal === 'none') return null;

  const draftPaint =
    CUSTOM_PAINT_CATALOG.find((c) => c.id === draftPaintId) ??
    CUSTOM_PAINT_CATALOG[0];
  const draftUnlocked =
    draftPaint.unlockItemId === null ||
    unlockedItemIds.includes(draftPaint.unlockItemId);
  const isDraftApplied = draftPaint.id === selectedPaintId;
  const canAffordDraft = walletBalance >= draftPaint.priceYen;
  const shortageYen = Math.max(0, draftPaint.priceYen - walletBalance);

  const handlePickPaint = (paintId: CustomPaintId) => {
    setDraftPaintId(paintId);
    onPreviewPaint(paintId);
  };

  const draftOutfit =
    PLAYER_OUTFIT_CATALOG.find((o) => o.id === draftOutfitId) ??
    PLAYER_OUTFIT_CATALOG[0];
  const isOutfitApplied = draftOutfit.id === homeGarage.selectedOutfitId;

  const handlePickOutfit = (outfitId: PlayerOutfitId) => {
    setDraftOutfitId(outfitId);
    onPreviewOutfit(outfitId);
  };

  const stop = (e: SyntheticEvent) => {
    e.stopPropagation();
  };

  const ariaModalLabel =
    modal === 'bed'
      ? 'ベッドで休む・セーブ'
      : modal === 'closet'
        ? 'クローゼット着替え'
        : 'マイガレージ管理';

  return (
    <div
      className="home-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={ariaModalLabel}
      onPointerDown={stop}
      onClick={onClose}
    >
      <div
        className={`home-modal-card is-kind-${modal}`}
        onPointerDown={stop}
        onClick={stop}
      >
        {modal === 'bed' ? (
          <>
            <div className="home-modal-header">
              <div>
                <div className="home-modal-kicker">MY HOME — BED &amp; SAVE</div>
                <h2 className="home-modal-title">🛏️ ベッドで休む・セーブ</h2>
              </div>
              <button
                type="button"
                className="home-modal-close-btn"
                onClick={onClose}
                aria-label="閉じる"
              >
                ✕
              </button>
            </div>

            <div className="home-modal-section-label">
              時間帯を選んで休む（自動セーブ）
            </div>
            <div className="home-bed-time-grid">
              {BED_TIME_OPTIONS.map((opt) => {
                const isCurrent = currentTimeOfDay === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    className={`home-bed-time-btn is-time-${opt.mode}${
                      isCurrent ? ' is-current' : ''
                    }`}
                    onClick={() => onRestToTime(opt.mode, opt.restLabel)}
                  >
                    <span className="home-bed-time-icon" aria-hidden="true">
                      {opt.icon}
                    </span>
                    <span className="home-bed-time-text">
                      <span className="home-bed-time-title">{opt.title}</span>
                      <span className="home-bed-time-clock">{opt.clock}</span>
                    </span>
                    {isCurrent && (
                      <span className="home-bed-time-badge">現在</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="home-bed-quick-row">
              <button
                type="button"
                className="home-primary-btn"
                onClick={onSaveNow}
              >
                💾 今の時間のままセーブ
              </button>
              <div className="home-save-meta">
                最終セーブ: <strong>{homeGarage.lastSavedAtLabel}</strong>
              </div>
            </div>

            <div className="home-spawn-pref-row">
              <span className="home-spawn-pref-label">次回起動の再開場所</span>
              <div className="home-spawn-pref-group" role="radiogroup" aria-label="次回起動の再開場所">
                {SPAWN_PREF_OPTIONS.map((opt) => {
                  const active = homeGarage.spawnPreference === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`home-spawn-pref-btn${active ? ' is-active' : ''}`}
                      onClick={() => onChangeSpawnPref(opt.value)}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="home-modal-footer">
              {!confirmReset ? (
                <button
                  type="button"
                  className="home-reset-link-btn"
                  onClick={() => setConfirmReset(true)}
                >
                  セーブデータを初期化
                </button>
              ) : (
                <div className="home-reset-confirm">
                  <span>本当に初期化しますか？</span>
                  <button
                    type="button"
                    className="home-danger-btn"
                    onClick={onResetSave}
                  >
                    初期化を実行
                  </button>
                  <button
                    type="button"
                    className="home-ghost-btn"
                    onClick={() => setConfirmReset(false)}
                  >
                    キャンセル
                  </button>
                </div>
              )}

              <button
                type="button"
                className="home-ghost-btn"
                onClick={onClose}
              >
                閉じる
              </button>
            </div>
          </>
        ) : modal === 'closet' ? (
          <>
            <div className="home-modal-header">
              <div>
                <div className="home-modal-kicker">MY HOME — WARDROBE</div>
                <h2 className="home-modal-title">👔 クローゼット着替え</h2>
              </div>
              <button
                type="button"
                className="home-modal-close-btn"
                onClick={onClose}
                aria-label="閉じる"
              >
                ✕
              </button>
            </div>

            <div className="home-modal-section-label">
              スタイルを選んで着替える（外出後・セーブ時も維持）
            </div>

            <div className="home-closet-grid" role="listbox" aria-label="服装スタイル一覧">
              {PLAYER_OUTFIT_CATALOG.map((outfit) => {
                const isSelected = outfit.id === draftOutfit.id;
                const isEquipped = outfit.id === homeGarage.selectedOutfitId;
                return (
                  <button
                    key={outfit.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`home-closet-card${
                      isSelected ? ' is-selected' : ''
                    }${isEquipped ? ' is-equipped' : ''}`}
                    onClick={() => handlePickOutfit(outfit.id)}
                  >
                    <div className="home-closet-card-top">
                      <span className="home-closet-swatches" aria-hidden="true">
                        <span
                          className="home-closet-swatch"
                          style={{ backgroundColor: outfit.swatchPrimary }}
                        />
                        <span
                          className="home-closet-swatch is-secondary"
                          style={{ backgroundColor: outfit.swatchSecondary }}
                        />
                      </span>
                      <span className="home-closet-style-badge">
                        {outfit.styleBadge}
                      </span>
                      {isEquipped && (
                        <span className="home-closet-equipped-badge">着用中</span>
                      )}
                    </div>
                    <div className="home-closet-card-name">{outfit.name}</div>
                    <div className="home-closet-card-sub">{outfit.subtitle}</div>
                  </button>
                );
              })}
            </div>

            <div className="home-closet-apply-bar">
              <div className="home-closet-selection-info">
                <span className="home-closet-swatches is-large" aria-hidden="true">
                  <span
                    className="home-closet-swatch"
                    style={{ backgroundColor: draftOutfit.swatchPrimary }}
                  />
                  <span
                    className="home-closet-swatch is-secondary"
                    style={{ backgroundColor: draftOutfit.swatchSecondary }}
                  />
                </span>
                <div className="home-closet-selection-meta">
                  <span className="home-closet-selection-name">
                    {draftOutfit.name}
                    {!isOutfitApplied ? '（試着プレビュー中）' : ''}
                  </span>
                  <span className="home-closet-selection-sub">
                    {draftOutfit.subtitle}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className={`home-primary-btn home-closet-apply-btn${
                  isOutfitApplied ? ' is-applied' : ''
                }`}
                disabled={isOutfitApplied}
                onClick={() => onSelectOutfit(draftOutfit.id)}
              >
                {isOutfitApplied ? '✓ 現在着用中' : '👔 この服装に着替える'}
              </button>
            </div>

            <div className="home-modal-footer">
              <span className="home-garage-footnote">
                ※ 選択した服装・メガネ／マフラーは自宅の外や再起動後も保持されます
              </span>
              <button
                type="button"
                className="home-ghost-btn"
                onClick={onClose}
              >
                閉じる
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="home-modal-header">
              <div>
                <div className="home-modal-kicker">MY GARAGE — 4 SLOTS</div>
                <h2 className="home-modal-title">
                  🚗 マイガレージ（{homeGarage.storedCount}/{homeGarage.maxSlots}）
                </h2>
              </div>
              <button
                type="button"
                className="home-modal-close-btn"
                onClick={onClose}
                aria-label="閉じる"
              >
                ✕
              </button>
            </div>

            {homeGarage.storableVehicleName ? (
              <div className="home-garage-store-banner">
                <div className="home-garage-store-info">
                  <span className="home-garage-store-icon" aria-hidden="true">
                    {vehicleTypeEmoji(homeGarage.storableVehicleType)}
                  </span>
                  <div>
                    <div className="home-garage-store-name">
                      ガレージ内：{homeGarage.storableVehicleName}
                    </div>
                    <div className="home-garage-store-sub">
                      {homeGarage.storableAlreadySlotIndex !== null
                        ? `スロット ${homeGarage.storableAlreadySlotIndex + 1} に登録済み（再整列＆セーブ可能）`
                        : homeGarage.storedCount < homeGarage.maxSlots
                          ? '空きスロットへ保管していつでも呼び出せます'
                          : '満車です：下のスロットを選んで上書き保管できます'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="home-primary-btn is-compact"
                  onClick={() =>
                    onStoreVehicleInSlot(homeGarage.storableAlreadySlotIndex)
                  }
                >
                  {homeGarage.storableAlreadySlotIndex !== null
                    ? '整列＆セーブ'
                    : homeGarage.storedCount < homeGarage.maxSlots
                      ? '空き枠へ保管'
                      : '枠1へ上書き'}
                </button>
              </div>
            ) : (
              <div className="home-garage-hint-banner">
                お気に入りの車・バイク・自転車でガレージ内に入ると、最大4台まで保管・切替できます。
              </div>
            )}

            <div className="home-garage-slot-grid">
              {homeGarage.slots.map((slot) => {
                const canStoreHere =
                  homeGarage.storableVehicleId !== null &&
                  slot.vehicleId !== homeGarage.storableVehicleId;
                return (
                  <div
                    key={slot.index}
                    className={`home-garage-slot-card${
                      slot.isActive ? ' is-active' : ''
                    }${slot.occupied ? ' is-occupied' : ' is-empty'}`}
                  >
                    <div className="home-garage-slot-top">
                      <span className="home-garage-slot-num">
                        SLOT {slot.index + 1}
                      </span>
                      {slot.isActive && (
                        <span className="home-garage-active-badge">展示中</span>
                      )}
                    </div>

                    {slot.occupied ? (
                      <>
                        <div className="home-garage-slot-vehicle">
                          <span className="home-garage-slot-emoji" aria-hidden="true">
                            {vehicleTypeEmoji(slot.vehicleType)}
                          </span>
                          <div className="home-garage-slot-meta">
                            <div className="home-garage-slot-name">
                              {slot.displayName}
                            </div>
                            <div className="home-garage-slot-date">
                              保存: {slot.savedAtLabel}
                            </div>
                          </div>
                        </div>

                        <div className="home-garage-slot-actions">
                          <button
                            type="button"
                            className="home-slot-btn is-call"
                            onClick={() => onActivateGarageSlot(slot.index)}
                          >
                            {slot.isActive ? 'ベイへ戻す' : '呼び出す'}
                          </button>
                          {canStoreHere && (
                            <button
                              type="button"
                              className="home-slot-btn is-overwrite"
                              onClick={() => onStoreVehicleInSlot(slot.index)}
                            >
                              上書き保管
                            </button>
                          )}
                          <button
                            type="button"
                            className="home-slot-btn is-clear"
                            onClick={() => onClearGarageSlot(slot.index)}
                          >
                            解除
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="home-garage-slot-empty-body">
                        <span className="home-garage-empty-text">空きスロット</span>
                        {homeGarage.storableVehicleId && (
                          <button
                            type="button"
                            className="home-slot-btn is-call"
                            onClick={() => onStoreVehicleInSlot(slot.index)}
                          >
                            ここに保管
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="home-garage-paint-strip">
              <div className="home-garage-paint-header">
                <span className="home-garage-paint-label">🎨 愛車ペイント</span>
                <span className="home-garage-paint-wallet">
                  所持金 {formatYenLabel(walletBalance)}
                </span>
              </div>
              <div
                className={`home-garage-paint-target${
                  homeGarage.storableVehiclePaintable ? ' is-ready' : ''
                }`}
              >
                {homeGarage.storableVehicleName
                  ? homeGarage.storableVehiclePaintable
                    ? `入庫中：${homeGarage.storableVehicleName}（色をタップするとリアルタイム試着できます）`
                    : `入庫中：${homeGarage.storableVehicleName}（※ バイク・自転車はペイント非対応。4輪個人車両へ反映されます）`
                  : '色を選んで試着・購入できます（ガレージに車を入れるとリアルタイム試着できます）'}
              </div>
              <div className="home-garage-paint-chips" role="radiogroup" aria-label="愛車ペイントカラー">
                {CUSTOM_PAINT_CATALOG.map((p) => {
                  const unlocked =
                    p.unlockItemId === null ||
                    unlockedItemIds.includes(p.unlockItemId);
                  const active = selectedPaintId === p.id;
                  const selected = draftPaint.id === p.id;
                  const tagText = active
                    ? '適用中'
                    : unlocked
                      ? p.priceYen === 0
                        ? '標準'
                        : '所持済'
                      : formatYenLabel(p.priceYen);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`home-garage-paint-chip${active ? ' is-active' : ''}${
                        selected ? ' is-selected' : ''
                      }${unlocked ? '' : ' is-unowned'}`}
                      onClick={() => handlePickPaint(p.id)}
                    >
                      <span
                        className="home-garage-paint-dot"
                        style={{ backgroundColor: p.swatchHex }}
                        aria-hidden="true"
                      />
                      <span>{p.name}</span>
                      <span className="home-garage-paint-chip-tag">{tagText}</span>
                    </button>
                  );
                })}
              </div>
              <div className="home-garage-paint-action-bar">
                <div className="home-garage-paint-selection-info">
                  <span
                    className="home-garage-paint-dot"
                    style={{ backgroundColor: draftPaint.swatchHex }}
                    aria-hidden="true"
                  />
                  <div className="home-garage-paint-selection-meta">
                    <span className="home-garage-paint-selection-name">
                      {draftPaint.name}
                      {!isDraftApplied ? '（試着プレビュー中）' : ''}
                    </span>
                    <span className="home-garage-paint-selection-sub">
                      {draftPaint.subtitle}
                      {draftUnlocked
                        ? draftPaint.priceYen === 0
                          ? ' ・ 標準（無料）'
                          : ' ・ 購入済み（切替無料）'
                        : ` ・ 価格 ${formatYenLabel(draftPaint.priceYen)}`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className={`home-garage-paint-apply-btn${
                    isDraftApplied
                      ? ' is-applied'
                      : !draftUnlocked && !canAffordDraft
                        ? ' is-insufficient'
                        : ''
                  }`}
                  disabled={isDraftApplied || (!draftUnlocked && !canAffordDraft)}
                  onClick={() => onSelectPaint(draftPaint.id)}
                >
                  {isDraftApplied
                    ? '✓ 適用中'
                    : draftUnlocked
                      ? 'このカラーを適用'
                      : canAffordDraft
                        ? `購入して適用（${formatYenLabel(draftPaint.priceYen)}）`
                        : `残高不足（あと ${formatYenLabel(shortageYen)} 必要）`}
                </button>
              </div>
            </div>

            <div className="home-modal-footer">
              <span className="home-garage-footnote">
                ※ 路線バス・観光バスなど大型車両はガレージ非対応（展示は常に1台で軽量維持）
              </span>
              <button
                type="button"
                className="home-ghost-btn"
                onClick={onClose}
              >
                閉じる
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
