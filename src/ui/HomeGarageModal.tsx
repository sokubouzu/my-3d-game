import { useEffect, useState, type SyntheticEvent } from 'react';
import {
  CUSTOM_PAINT_CATALOG,
  type HomeGarageStatusSnapshot,
} from '../gameplay';
import type {
  CustomPaintId,
  HomeSpawnPreference,
} from '../systems/saveSystem';
import type { TimeOfDayMode } from '../world/timeOfDay';

export interface HomeGarageModalProps {
  homeGarage: HomeGarageStatusSnapshot;
  currentTimeOfDay: TimeOfDayMode;
  unlockedItemIds: readonly string[];
  selectedPaintId: CustomPaintId;
  onSelectPaint: (paintId: CustomPaintId) => void;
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

/**
 * PHASE 5-HOME1: iPad 横画面タッチ＆PC対応の「ベッド休憩・セーブ」＆「マイガレージ管理」モーダル。
 */
export function HomeGarageModal({
  homeGarage,
  currentTimeOfDay,
  unlockedItemIds,
  selectedPaintId,
  onSelectPaint,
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
  const modal = homeGarage.activeModal;

  useEffect(() => {
    setConfirmReset(false);
  }, [modal]);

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

  const stop = (e: SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="home-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={modal === 'bed' ? 'ベッドで休む・セーブ' : 'マイガレージ管理'}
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
              <span className="home-garage-paint-label">🎨 愛車ペイント</span>
              <div className="home-garage-paint-chips">
                {CUSTOM_PAINT_CATALOG.map((p) => {
                  const unlocked =
                    p.unlockItemId === null ||
                    unlockedItemIds.includes(p.unlockItemId);
                  const active = selectedPaintId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`home-garage-paint-chip${active ? ' is-active' : ''}${
                        unlocked ? '' : ' is-locked'
                      }`}
                      disabled={!unlocked}
                      title={
                        unlocked
                          ? p.name
                          : `${p.name}（ミッション画面で解放可能）`
                      }
                      onClick={() => onSelectPaint(p.id)}
                    >
                      <span
                        className="home-garage-paint-dot"
                        style={{ backgroundColor: p.swatchHex }}
                        aria-hidden="true"
                      />
                      <span>{p.name}</span>
                    </button>
                  );
                })}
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
