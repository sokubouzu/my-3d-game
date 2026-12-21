import {
  formatWatercraftTimeMs,
  type WatercraftModeId,
} from '../gameplay/islandWatercraftLogic';

export interface IslandWatercraftHudProps {
  riding: boolean;
  mode: WatercraftModeId;
  courseTitle: string;
  isChallenge: boolean;
  elapsedMs: number;
  currentRingIndex: number;
  totalRings: number;
  combo: number;
  speedKmh: number;
  boostGauge: number;
  isBoosting: boolean;
  isDrifting: boolean;
  sharkWarningLevel: number;
  nearDockReturn: boolean;
  onOpenMenu: () => void;
  onReturnToPier: () => void;
}

/**
 * PHASE 6-ISLAND2a: 水上バイク乗車中の専用レーシング HUD。
 * - タイム・現在/合計リング・コンボ・速度・ターボブーストゲージ・ドリフト/サメ接近警告・桟橋帰還ボタンを表示。
 */
export function IslandWatercraftHud({
  riding,
  courseTitle,
  isChallenge,
  elapsedMs,
  currentRingIndex,
  totalRings,
  combo,
  speedKmh,
  boostGauge,
  isBoosting,
  isDrifting,
  sharkWarningLevel,
  nearDockReturn,
  onOpenMenu,
  onReturnToPier,
}: IslandWatercraftHudProps) {
  if (!riding) return null;

  const clampedBoost = Math.max(0, Math.min(100, Math.round(boostGauge)));
  const boostReady = clampedBoost >= 12;

  return (
    <div className="island-wc-hud" aria-label="すいじょうバイク HUD">
      {/* 上部中央：コース名・タイム・リング進捗・コンボ */}
      <div className="island-wc-hud-top">
        <div className="island-wc-hud-course-pill">
          <span className="island-wc-hud-mode">🚤 {courseTitle}</span>
          {isChallenge ? (
            <div className="island-wc-hud-metrics">
              <span className="island-wc-hud-time">
                ⏱ {formatWatercraftTimeMs(elapsedMs)}
              </span>
              <span className="island-wc-hud-rings">
                ⭕ {Math.min(currentRingIndex, totalRings)} / {totalRings}
              </span>
              <span
                className={`island-wc-hud-combo${combo >= 3 ? ' is-hot' : ''}`}
              >
                🔥 {combo} COMBO
              </span>
            </div>
          ) : (
            <div className="island-wc-hud-metrics">
              <span className="island-wc-hud-free-tag">
                🌊 じゆう クルージング（Shift/BOOST で ターボ！）
              </span>
            </div>
          )}
        </div>

        <div className="island-wc-hud-top-actions">
          <button
            type="button"
            className="island-wc-hud-btn is-course"
            onClick={onOpenMenu}
          >
            🗺️ コース
          </button>
          <button
            type="button"
            className={`island-wc-hud-btn is-pier${nearDockReturn ? ' is-highlight' : ''}`}
            onClick={onReturnToPier}
          >
            ⚓ さんばしへ もどる
          </button>
        </div>
      </div>

      {/* 動的アラート：ホオジロザメ接近警告 / ドリフト回復表示 / ドック帰還ガイド */}
      <div className="island-wc-hud-alerts">
        {sharkWarningLevel > 0.08 && (
          <div
            className={`island-wc-alert-pill is-shark${
              sharkWarningLevel > 0.55 ? ' is-critical' : ''
            }`}
          >
            🦈 ホオジロザメが ちかい！ きをつけて！
          </div>
        )}
        {isDrifting && (
          <div className="island-wc-alert-pill is-drift">
            💨 DRIFT! ブースト かいふく中！
          </div>
        )}
        {isBoosting && (
          <div className="island-wc-alert-pill is-boost">
            ⚡ TURBO BOOST!!
          </div>
        )}
        {nearDockReturn && (
          <div className="island-wc-alert-pill is-dock">
            ⚓ ドック ちかく！「さんばしへ もどる」または E/F で おりられるよ
          </div>
        )}
      </div>

      {/* 下部中央：デジタル速度計＆ターボブーストゲージ */}
      <div
        className={`island-wc-speed-cluster${isBoosting ? ' is-boosting' : ''}`}
      >
        <div className="island-wc-speed-readout">
          <span className="island-wc-speed-num">{speedKmh}</span>
          <span className="island-wc-speed-unit">km/h</span>
        </div>
        <div className="island-wc-boost-wrap">
          <div className="island-wc-boost-head">
            <span>⚡ TURBO</span>
            <span>{clampedBoost}%</span>
          </div>
          <div className="island-wc-boost-bar">
            <div
              className={`island-wc-boost-fill${
                isBoosting ? ' is-active' : boostReady ? ' is-ready' : ''
              }`}
              style={{ width: `${clampedBoost}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
