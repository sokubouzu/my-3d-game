import { useEffect, useState, type SyntheticEvent } from 'react';
import {
  BUS_MISSIONS,
  CAR_DELIVERY_PERK_PRICE_YEN,
  CUSTOM_HORN_CATALOG,
  CUSTOM_PAINT_CATALOG,
  DELIVERY_MISSIONS,
  formatTimeAttackMs,
  formatYen,
  type MissionDifficulty,
  type MissionLoopStatusSnapshot,
  type MissionModalTab,
  type TimeAttackStatusSnapshot,
} from '../gameplay';
import type { CustomHornId, CustomPaintId } from '../systems/saveSystem';

export interface MissionLoopModalProps {
  mission: MissionLoopStatusSnapshot;
  timeAttack: TimeAttackStatusSnapshot;
  walletBalance: number;
  garageStoredCount: number;
  activeGarageCarName: string | null;
  onClose: () => void;
  onStartDelivery: (missionId: string) => void;
  onStartBus: (missionId: string) => void;
  onStartTimeAttack: () => void;
  onAbortMission: () => void;
  onSelectOrBuyPaint: (paintId: CustomPaintId) => void;
  onSelectOrBuyHorn: (hornId: CustomHornId) => void;
  onPreviewHorn: (hornId: CustomHornId) => void;
  onBuyCarDeliveryPerk: () => void;
  onCallMyCar: () => void;
}

function difficultyBadge(diff: MissionDifficulty): { label: string; cls: string } {
  if (diff === 'easy') return { label: '初級', cls: 'is-easy' };
  if (diff === 'normal') return { label: '中級', cls: 'is-normal' };
  return { label: '上級', cls: 'is-hard' };
}

/**
 * PHASE 5-LOOP1: iPad 横画面タッチ＆PC（Jキー）対応の
 * 「ミッション受注 / アンロック・特典 / 戦績・ランク」3タブ統合モーダル。
 */
export function MissionLoopModal({
  mission,
  timeAttack,
  walletBalance,
  garageStoredCount,
  activeGarageCarName,
  onClose,
  onStartDelivery,
  onStartBus,
  onStartTimeAttack,
  onAbortMission,
  onSelectOrBuyPaint,
  onSelectOrBuyHorn,
  onPreviewHorn,
  onBuyCarDeliveryPerk,
  onCallMyCar,
}: MissionLoopModalProps) {
  const [activeTab, setActiveTab] = useState<MissionModalTab>('missions');

  useEffect(() => {
    if (!mission.modalOpen) return;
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
  }, [mission.modalOpen, onClose]);

  if (!mission.modalOpen) return null;

  const stop = (e: SyntheticEvent) => {
    e.stopPropagation();
  };

  const unlockedSet = new Set(mission.unlockedItemIds);
  const hasAnyActive =
    mission.activeMissionKind !== 'none' || timeAttack.mode === 'running';
  const rankProgressPct = Math.round(mission.nextRankProgress01 * 100);

  return (
    <div
      className="home-modal-backdrop mission-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ミッション・アンロック・戦績"
      onPointerDown={stop}
      onClick={onClose}
    >
      <div
        className="home-modal-card mission-modal-card"
        onPointerDown={stop}
        onClick={stop}
      >
        <div className="home-modal-header">
          <div>
            <div className="home-modal-kicker">
              CITY ACTIVITY &amp; REWARDS — {mission.cityRankBadge} Lv.
              {mission.cityRankLevel} {mission.cityRankTitle}
            </div>
            <h2 className="home-modal-title">
              📋 ミッション＆アンロック
              <span className="mission-modal-wallet-chip">
                {formatYen(walletBalance)}
              </span>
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

        {/* タブ切替バー */}
        <div className="mission-tab-bar" role="tablist" aria-label="メニュー切替">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'missions'}
            className={`mission-tab-btn${activeTab === 'missions' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('missions')}
          >
            <span>📋</span>
            <span>ミッション受注</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'unlocks'}
            className={`mission-tab-btn${activeTab === 'unlocks' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('unlocks')}
          >
            <span>✨</span>
            <span>アンロック・特典</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'stats'}
            className={`mission-tab-btn${activeTab === 'stats' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('stats')}
          >
            <span>🏆</span>
            <span>戦績・ランク</span>
          </button>
        </div>

        {/* スクロール可能な本体（iPad横画面の縦幅に安全収容） */}
        <div className="mission-modal-body">
          {activeTab === 'missions' && (
            <>
              {hasAnyActive && (
                <div className="mission-active-strip">
                  <div className="mission-active-strip-text">
                    <strong>
                      進行中：
                      {mission.activeMissionKind !== 'none'
                        ? mission.activeMissionTitle
                        : 'タイムアタック'}
                    </strong>
                    <span>
                      {mission.activeMissionKind !== 'none'
                        ? `次：${mission.nextDestinationLabel}（${mission.currentStepIndex + 1}/${mission.totalSteps}）`
                        : `残りゲート ${timeAttack.remainingGates}/${timeAttack.totalGates}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="mission-abort-inline-btn"
                    onClick={onAbortMission}
                  >
                    中断する
                  </button>
                </div>
              )}

              {mission.hasCarDeliveryPerk && (
                <div className="mission-quick-call-bar">
                  <div className="mission-quick-call-info">
                    <strong>📲 マイカー呼び出し（解禁済み）</strong>
                    <span>
                      {activeGarageCarName
                        ? `愛車「${activeGarageCarName}」を現在地近くの道路へ召喚`
                        : 'マイガレージに愛車を保管すると呼び出せます'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="home-primary-btn is-compact"
                    disabled={garageStoredCount === 0}
                    onClick={onCallMyCar}
                  >
                    愛車を呼ぶ
                  </button>
                </div>
              )}

              {/* ① デリバリー配達ミッション */}
              <div className="mission-section-heading">
                <span>📦 デリバリー配達</span>
                <span className="mission-section-hint">徒歩・自転車・バイク・車 どれでもOK</span>
              </div>
              <div className="mission-card-grid">
                {DELIVERY_MISSIONS.map((m) => {
                  const diff = difficultyBadge(m.difficulty);
                  const isCurrent = mission.activeMissionId === m.id;
                  const estMax =
                    m.checkpointRewardYen * m.waypoints.length +
                    m.clearBonusYen +
                    m.maxTimeBonusYen;
                  return (
                    <div
                      key={m.id}
                      className={`mission-item-card${isCurrent ? ' is-running' : ''}`}
                    >
                      <div className="mission-item-top">
                        <span className={`mission-diff-badge ${diff.cls}`}>
                          {diff.label}
                        </span>
                        <span className="mission-reward-tag">
                          最大 {formatYen(estMax)}
                        </span>
                      </div>
                      <div className="mission-item-title">{m.title}</div>
                      <div className="mission-item-desc">{m.subtitle}</div>
                      <div className="mission-item-meta">
                        <span>📍 {m.waypoints.length}箇所</span>
                        <span>⏱️ {m.timeLimitSec}秒</span>
                      </div>
                      <button
                        type="button"
                        className="mission-start-btn is-delivery"
                        onClick={() => onStartDelivery(m.id)}
                      >
                        {isCurrent ? '最初から再受注' : '配達を開始'}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* ② 路線バス／観光バス運行ミッション */}
              <div className="mission-section-heading">
                <span>🚌 路線バス・観光バス運行</span>
                <span className="mission-section-hint">
                  バス停ゾーン内で1.5秒停車すると乗降完了（未乗車時はバスまで案内）
                </span>
              </div>
              <div className="mission-card-grid is-two-col">
                {BUS_MISSIONS.map((m) => {
                  const diff = difficultyBadge(m.difficulty);
                  const isCurrent = mission.activeMissionId === m.id;
                  const estMax =
                    m.stopRewardYen * m.stops.length +
                    m.clearBonusYen +
                    m.safeDriveBonusYen +
                    m.maxTimeBonusYen;
                  return (
                    <div
                      key={m.id}
                      className={`mission-item-card${isCurrent ? ' is-running' : ''}`}
                    >
                      <div className="mission-item-top">
                        <span className={`mission-diff-badge ${diff.cls}`}>
                          {diff.label}
                        </span>
                        <span className="mission-reward-tag is-bus">
                          最大 {formatYen(estMax)}
                        </span>
                      </div>
                      <div className="mission-item-title">{m.title}</div>
                      <div className="mission-item-desc">{m.subtitle}</div>
                      <div className="mission-item-meta">
                        <span>🚏 全{m.stops.length}停留所</span>
                        <span>⏱️ {m.timeLimitSec}秒</span>
                      </div>
                      <button
                        type="button"
                        className="mission-start-btn is-bus"
                        onClick={() => onStartBus(m.id)}
                      >
                        {isCurrent ? '最初から運行' : '運行を開始'}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* ③ タイムアタック連携 */}
              <div className="mission-section-heading">
                <span>🏁 外周タイムアタック（報酬連携）</span>
                <span className="mission-section-hint">
                  完走 +¥900 / 新記録 +¥500 / 速達 +¥200〜¥400
                </span>
              </div>
              <div className="mission-ta-card">
                <div className="mission-ta-info">
                  <div className="mission-item-title">
                    全8ゲート 街一周タイムアタック
                  </div>
                  <div className="mission-item-desc">
                    駅前STARTゲートから外周道路＆市街地を疾走！自己ベスト：
                    <strong>
                      {timeAttack.bestTimeMs !== null
                        ? formatTimeAttackMs(timeAttack.bestTimeMs)
                        : '未記録'}
                    </strong>
                    （完走 {timeAttack.clearCount}回）
                  </div>
                </div>
                <button
                  type="button"
                  className="mission-start-btn is-ta"
                  onClick={onStartTimeAttack}
                >
                  START地点へ挑戦
                </button>
              </div>
            </>
          )}

          {activeTab === 'unlocks' && (
            <>
              {/* 1. マイカー呼び出し（デリバリー召喚） */}
              <div className="mission-section-heading">
                <span>📲 実用特典：マイカー呼び出し</span>
                <span className="mission-section-hint">
                  街のどこからでもガレージ愛車を最寄り道路へ召喚
                </span>
              </div>
              <div className="mission-perk-card">
                <div className="mission-perk-info">
                  <div className="mission-item-title">
                    マイカー・デリバリー召喚
                    {mission.hasCarDeliveryPerk && (
                      <span className="mission-owned-badge">解放済み</span>
                    )}
                  </div>
                  <div className="mission-item-desc">
                    マイガレージに保管中の展示愛車（現在：
                    {activeGarageCarName ?? '未保管'}
                    ）を、安全な最寄り道路へ瞬時に移動して呼び出せます（1台限定車の重複増殖なし）。
                  </div>
                </div>
                {mission.hasCarDeliveryPerk ? (
                  <button
                    type="button"
                    className="home-primary-btn is-compact"
                    disabled={garageStoredCount === 0}
                    onClick={onCallMyCar}
                  >
                    📲 今すぐ呼ぶ
                  </button>
                ) : (
                  <button
                    type="button"
                    className="mission-buy-btn"
                    disabled={walletBalance < CAR_DELIVERY_PERK_PRICE_YEN}
                    onClick={onBuyCarDeliveryPerk}
                  >
                    購入 {formatYen(CAR_DELIVERY_PERK_PRICE_YEN)}
                  </button>
                )}
              </div>

              {/* 2. 愛車カスタムペイント */}
              <div className="mission-section-heading">
                <span>🎨 愛車カスタムペイント（マイガレージ連携）</span>
                <span className="mission-section-hint">
                  車体ボディのみ安全塗装（窓・タイヤ・ライト保護）
                </span>
              </div>
              <div className="mission-paint-grid">
                {CUSTOM_PAINT_CATALOG.map((paint) => {
                  const unlocked =
                    paint.unlockItemId === null ||
                    unlockedSet.has(paint.unlockItemId);
                  const selected = mission.selectedPaintId === paint.id;
                  const canAfford = walletBalance >= paint.priceYen;
                  return (
                    <button
                      key={paint.id}
                      type="button"
                      className={`mission-paint-card${selected ? ' is-selected' : ''}${
                        !unlocked && !canAfford ? ' is-locked-poor' : ''
                      }`}
                      onClick={() => onSelectOrBuyPaint(paint.id)}
                    >
                      <span
                        className="mission-paint-swatch"
                        style={{ backgroundColor: paint.swatchHex }}
                        aria-hidden="true"
                      />
                      <span className="mission-paint-meta">
                        <span className="mission-paint-name">{paint.name}</span>
                        <span className="mission-paint-sub">{paint.subtitle}</span>
                      </span>
                      <span className="mission-paint-action">
                        {selected
                          ? '適用中'
                          : unlocked
                            ? '適用'
                            : formatYen(paint.priceYen)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 3. スペシャルホーン */}
              <div className="mission-section-heading">
                <span>📣 スペシャルホーン（Web Audio）</span>
                <span className="mission-section-hint">
                  運転中のホーンボタン / Hキーの音色をカスタマイズ
                </span>
              </div>
              <div className="mission-horn-grid">
                {CUSTOM_HORN_CATALOG.map((horn) => {
                  const unlocked =
                    horn.unlockItemId === null ||
                    unlockedSet.has(horn.unlockItemId);
                  const selected = mission.selectedHornId === horn.id;
                  return (
                    <div
                      key={horn.id}
                      className={`mission-horn-card${selected ? ' is-selected' : ''}`}
                    >
                      <div className="mission-horn-info">
                        <div className="mission-paint-name">{horn.name}</div>
                        <div className="mission-paint-sub">{horn.subtitle}</div>
                      </div>
                      <div className="mission-horn-actions">
                        <button
                          type="button"
                          className="mission-preview-btn"
                          onClick={() => onPreviewHorn(horn.id)}
                          title="試聴"
                        >
                          🔊 試聴
                        </button>
                        <button
                          type="button"
                          className={`mission-buy-btn is-small${selected ? ' is-equipped' : ''}`}
                          disabled={!unlocked && walletBalance < horn.priceYen}
                          onClick={() => onSelectOrBuyHorn(horn.id)}
                        >
                          {selected
                            ? '設定中'
                            : unlocked
                              ? '設定'
                              : formatYen(horn.priceYen)}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {activeTab === 'stats' && (
            <>
              {/* シティランクカード */}
              <div className="mission-rank-banner">
                <div className="mission-rank-badge-lg" aria-hidden="true">
                  {mission.cityRankBadge}
                </div>
                <div className="mission-rank-info">
                  <div className="mission-rank-kicker">
                    CITY RANK Lv.{mission.cityRankLevel}
                  </div>
                  <div className="mission-rank-title">{mission.cityRankTitle}</div>
                  <div className="mission-rank-progress-track">
                    <div
                      className="mission-rank-progress-fill"
                      style={{ width: `${rankProgressPct}%` }}
                    />
                  </div>
                  <div className="mission-rank-sub">
                    {mission.nextRankTitle
                      ? `次の称号「${mission.nextRankTitle}」まで ${rankProgressPct}%`
                      : '最高ランク到達！街のレジェンドです'}
                  </div>
                </div>
              </div>

              {/* 戦績サマリー */}
              <div className="mission-stats-grid">
                <div className="mission-stat-box">
                  <span className="mission-stat-label">累計獲得報酬</span>
                  <strong className="mission-stat-value">
                    {formatYen(mission.totalEarnedYen)}
                  </strong>
                </div>
                <div className="mission-stat-box">
                  <span className="mission-stat-label">配達クリア</span>
                  <strong className="mission-stat-value">
                    {mission.deliveryClears} 回
                  </strong>
                </div>
                <div className="mission-stat-box">
                  <span className="mission-stat-label">バス運行クリア</span>
                  <strong className="mission-stat-value">
                    {mission.busClears} 回
                  </strong>
                </div>
                <div className="mission-stat-box">
                  <span className="mission-stat-label">TA完走 / 最速</span>
                  <strong className="mission-stat-value">
                    {mission.timeAttackClears}回 /{' '}
                    {mission.bestTimeAttackMs !== null
                      ? formatTimeAttackMs(mission.bestTimeAttackMs)
                      : '--:--.--'}
                  </strong>
                </div>
              </div>

              {/* 達成実績バッジ */}
              <div className="mission-section-heading">
                <span>🏅 達成実績</span>
                <span className="mission-section-hint">
                  {mission.achievements.filter((a) => a.unlocked).length}/
                  {mission.achievements.length} 達成
                </span>
              </div>
              <div className="mission-ach-grid">
                {mission.achievements.map((ach) => (
                  <div
                    key={ach.id}
                    className={`mission-ach-card${ach.unlocked ? ' is-unlocked' : ' is-locked'}`}
                  >
                    <span className="mission-ach-icon" aria-hidden="true">
                      {ach.icon}
                    </span>
                    <div>
                      <div className="mission-ach-title">{ach.title}</div>
                      <div className="mission-ach-desc">{ach.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="home-modal-footer">
          <span className="home-garage-footnote">
            ※ 進行状況・アンロック・所持金は自動でローカルセーブされます（PC: Jキーで開閉）
          </span>
          <button type="button" className="home-ghost-btn" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
