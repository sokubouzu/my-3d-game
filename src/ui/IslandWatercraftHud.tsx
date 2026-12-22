import type { CSSProperties } from 'react';
import {
  formatWatercraftTimeMs,
  type WatercraftAirBonusTier,
  type WatercraftModeId,
  type WatercraftSharkAttackPhase,
  type WatercraftSharkThreatStage,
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
  sharkThreatStage: WatercraftSharkThreatStage;
  sharkAttackGauge: number;
  sharkAttackPhase: WatercraftSharkAttackPhase;
  nearDockReturn: boolean;
  isAirborne: boolean;
  jumpHeightMeters: number;
  airBonusTier: WatercraftAirBonusTier;
  airBonusLabel: string;
  airBonusBoostGain: number;
  airBonusAirTimeSec: number;
  nextRingIsAerial: boolean;
  kuroshioBuoyActive?: boolean;
  kuroshioBuoyClearedCount?: number;
  kuroshioBuoyTotalCount?: number;
  kuroshioNearestBuoyDistM?: number | null;
  onOpenMenu: () => void;
  onReturnToPier: () => void;
}

/**
 * PHASE 6-ISLAND2a / FIX-ISLAND2a-POLISH / PHASE 6-ISLAND2a-4 / 6-ISLAND3b: 水上バイク乗車中の専用レーシング HUD。
 * - タイム・現在/合計リング・コンボ・速度・ターボブーストゲージ・ドリフト・サメ3段階脅威警告・
 *   空中高度＆エアタイム評価ポップアップ・空中リング誘導ヒント・第4幕紅い封印海標進捗・桟橋帰還ボタンを表示。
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
  sharkThreatStage,
  sharkAttackGauge,
  sharkAttackPhase,
  nearDockReturn,
  isAirborne,
  jumpHeightMeters,
  airBonusTier,
  airBonusLabel,
  airBonusBoostGain,
  airBonusAirTimeSec,
  nextRingIsAerial,
  kuroshioBuoyActive = false,
  kuroshioBuoyClearedCount = 0,
  kuroshioBuoyTotalCount = 3,
  kuroshioNearestBuoyDistM = null,
  onOpenMenu,
  onReturnToPier,
}: IslandWatercraftHudProps) {
  if (!riding) return null;

  const clampedBoost = Math.max(0, Math.min(100, Math.round(boostGauge)));
  const boostReady = clampedBoost >= 12;
  const clampedSharkGaugePct = Math.max(
    0,
    Math.min(100, Math.round(sharkAttackGauge * 100)),
  );
  const showSharkVignette = sharkWarningLevel > 0.05 || sharkAttackPhase !== 'none';
  const vignetteStrength =
    sharkAttackPhase !== 'none'
      ? 0.92
      : Math.max(0.18, Math.min(0.88, sharkWarningLevel * 0.95));
  const vignetteStyle = {
    '--shark-warn-opacity': vignetteStrength.toFixed(3),
  } as CSSProperties;
  const isGameOver = sharkAttackPhase === 'gameover';
  const isBreaching = sharkAttackPhase === 'breaching';

  return (
    <div className="island-wc-hud" aria-label="すいじょうバイク HUD">
      {/* 画面端の赤い脈動ビネット（サメ接近〜飛びかかり中） */}
      {showSharkVignette && (
        <div
          className={`island-wc-shark-vignette${
            sharkThreatStage === 'danger' ? ' is-danger' : ''
          }${sharkThreatStage === 'attack' || sharkAttackPhase !== 'none' ? ' is-attack' : ''}`}
          style={vignetteStyle}
          aria-hidden="true"
        />
      )}

      {/* 上部中央（探索HUD非表示の専用レーン）：コース名・タイム・リング進捗・コンボ・操作ボタン */}
      {!isGameOver && !isBreaching && (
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
                {kuroshioBuoyActive ? (
                  <span className="island-wc-hud-buoy-tag">
                    🔴 ふういん かいひょう：{kuroshioBuoyClearedCount} / {kuroshioBuoyTotalCount}
                    {kuroshioNearestBuoyDistM !== null
                      ? `（つぎまで ${Math.round(kuroshioNearestBuoyDistM)}m）`
                      : ''}
                  </span>
                ) : (
                  <span className="island-wc-hud-free-tag">
                    🌊 じゆう クルージング（Shift / BOOST で ターボ！）
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="island-wc-hud-top-actions">
            <button
              type="button"
              className="island-wc-hud-btn is-course"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onOpenMenu}
            >
              {isChallenge ? '🗺️ コース' : '🗺️ コースを えらぶ'}
            </button>
            <button
              type="button"
              className={`island-wc-hud-btn is-pier${nearDockReturn ? ' is-highlight' : ''}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onReturnToPier}
            >
              ⚓ さんばしへ もどる
            </button>
          </div>
        </div>
      )}

      {/* 動的アラート：ホオジロザメ3段階脅威警告 / エアボーナス / 滞空高度 / 空中リング予告 / ドリフト / ブースト */}
      <div className="island-wc-hud-alerts">
        {(sharkThreatStage === 'attack' || isBreaching) && (
          <div className="island-wc-alert-pill is-shark is-critical">
            🦈 ホオジロザメ とびかかり！！
          </div>
        )}
        {!isBreaching && !isGameOver && sharkThreatStage === 'danger' && (
          <div className="island-wc-alert-pill is-shark is-critical">
            <div>🚨 ホオジロザメ せっきん中！いそいで にげろ！</div>
            <div
              className="island-wc-shark-gauge-bar"
              role="progressbar"
              aria-valuenow={clampedSharkGaugePct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="サメ きけんゲージ"
            >
              <div
                className="island-wc-shark-gauge-fill"
                style={{ width: `${clampedSharkGaugePct}%` }}
              />
            </div>
          </div>
        )}
        {!isBreaching && !isGameOver && sharkThreatStage === 'warn' && (
          <div className="island-wc-alert-pill is-shark">
            ⚠ ホオジロザメ ちかい！スピードを あげて にげろ！
          </div>
        )}
        {!isBreaching && !isGameOver && airBonusTier !== 'none' && (
          <div className={`island-wc-air-popup is-tier-${airBonusTier}`}>
            <span className="island-wc-air-popup-label">{airBonusLabel}</span>
            <span className="island-wc-air-popup-sub">
              ⚡ +{airBonusBoostGain}% BOOST ({airBonusAirTimeSec.toFixed(2)}s)
            </span>
          </div>
        )}
        {!isBreaching && !isGameOver && isAirborne && jumpHeightMeters >= 0.7 && (
          <div className="island-wc-alert-pill is-air">
            ✈️ AIR {jumpHeightMeters.toFixed(1)}m
          </div>
        )}
        {!isBreaching &&
          !isGameOver &&
          isChallenge &&
          nextRingIsAerial &&
          !isAirborne &&
          sharkThreatStage === 'none' && (
            <div className="island-wc-alert-pill is-aerial-ring">
              🚀 ジャンプだいで くうちゅうリングを くぐろう！
            </div>
          )}
        {!isBreaching && !isGameOver && isDrifting && (
          <div className="island-wc-alert-pill is-drift">
            💨 DRIFT! ブースト かいふく中！
          </div>
        )}
        {!isBreaching && !isGameOver && isBoosting && (
          <div className="island-wc-alert-pill is-boost">
            ⚡ TURBO BOOST!!
          </div>
        )}
        {!isBreaching && !isGameOver && nearDockReturn && (
          <div className="island-wc-alert-pill is-dock">
            ⚓ ドック ちかく！「さんばしへ もどる」または E/F で おりられるよ
          </div>
        )}
      </div>

      {/* 下部中央：デジタル速度計＆ターボブーストゲージ */}
      {!isGameOver && !isBreaching && (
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
      )}
    </div>
  );
}
