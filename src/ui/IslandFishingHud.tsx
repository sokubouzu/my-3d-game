import type { PointerEvent } from 'react';
import type { IslandFishingStatusSnapshot } from '../engine/scene';
import {
  findFishingBaitDef,
  findFishingRodDef,
  type FishingSizeRank,
} from '../gameplay/islandFishingLogic';

export interface IslandFishingHudProps {
  fishing: IslandFishingStatusSnapshot;
  onAimChange: (dir: -1 | 0 | 1) => void;
  onActionHeldChange: (held: boolean) => void;
  onActionTap: () => void;
  onKeepCatch: () => void;
  onReleaseCatch: () => void;
  onCastAgain: () => void;
  onOpenShop: () => void;
  onExit: () => void;
}

function stopAndPrevent(e: PointerEvent<HTMLButtonElement>): void {
  e.stopPropagation();
  e.preventDefault();
}

function formatStars(rarity: number): string {
  return '★'.repeat(Math.max(1, Math.min(5, rarity)));
}

function formatSizeRankBadge(rank: FishingSizeRank): string {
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

function formatFailTitle(reason: IslandFishingStatusSnapshot['failReason']): string {
  switch (reason) {
    case 'early_hook':
      return 'はやあわせ しっぱい！';
    case 'missed_bite':
      return 'にげられちゃった…';
    case 'slack_escape':
      return 'いとが ゆるみすぎて バラした！';
    case 'line_snap':
      return 'ブチン！ いとが きれちゃった！';
    case 'max_distance':
      return 'おおもの に いとを ひききられた！';
    default:
      return 'ざんねん…';
  }
}

/**
 * PHASE 6-ISLAND2b: しおかぜじま 本格うみづり 5フェーズ専用 HUD（iPad タッチ＆キーボード両対応）。
 */
export function IslandFishingHud({
  fishing,
  onAimChange,
  onActionHeldChange,
  onActionTap,
  onKeepCatch,
  onReleaseCatch,
  onCastAgain,
  onOpenShop,
  onExit,
}: IslandFishingHudProps) {
  if (!fishing.active) return null;

  const rodDef = fishing.equippedRodId
    ? findFishingRodDef(fishing.equippedRodId)
    : null;
  const baitDef = findFishingBaitDef(fishing.equippedBaitId);
  const baitCount = fishing.save.baits[fishing.equippedBaitId] ?? 0;
  const distPct =
    fishing.fishMaxDistanceM > 0
      ? Math.max(
          0,
          Math.min(100, (fishing.fishDistanceM / fishing.fishMaxDistanceM) * 100),
        )
      : 0;
  const tensionTone =
    fishing.lineTension >= 80
      ? 'danger'
      : fishing.lineTension >= 55
        ? 'warn'
        : 'safe';

  return (
    <div className="island-fishing-hud" role="region" aria-label="うみづり HUD">
      {/* 上部バー */}
      <div className="island-fishing-top">
        <div className="island-fishing-info-pill">
          <span className="island-fishing-spot-name">🎣 {fishing.spotLabel}</span>
          <span className="island-fishing-gear">
            {rodDef ? rodDef.shortName : 'さおなし'} / {baitDef.name}
            {baitDef.isLure ? '（ルアー）' : `×${baitCount}`}
          </span>
        </div>
        {fishing.naburaActive && fishing.naburaSpotId === fishing.spotId && (
          <div className="island-fishing-nabura-badge">
            🌊 ナブラ はっせいちゅう！ねらえ！
          </div>
        )}
        <div className="island-fishing-top-actions">
          <button
            type="button"
            className="island-fishing-mini-btn"
            onClick={onOpenShop}
          >
            🛒 つりぐや
          </button>
          <button
            type="button"
            className="island-fishing-mini-btn is-exit"
            onClick={onExit}
          >
            やめる
          </button>
        </div>
      </div>

      {/* サメ接近スリル警告 */}
      {fishing.sharkThrillActive && (
        <div className="island-fishing-shark-alert" role="alert">
          🦈 ホオジロザメ が ちかくを よこぎった！ いそいで まきあげろ！
        </div>
      )}

      {/* Phase 1: キャスト方向＆パワー */}
      {fishing.phase === 'aim' && (
        <div className="island-fishing-controls is-aim">
          <div className="island-fishing-gauge-card">
            <div className="island-fishing-gauge-label">
              {fishing.castPower01 > 0.02
                ? `パワー ${Math.round(fishing.castPower01 * 100)}%（はなして なげる！）`
                : 'むきを あわせて、ながおしで なげよう！'}
            </div>
            <div className="island-fishing-bar-track">
              <div
                className="island-fishing-bar-fill is-power"
                style={{ width: `${Math.round(fishing.castPower01 * 100)}%` }}
              />
            </div>
          </div>
          <div className="island-fishing-action-row">
            <button
              type="button"
              className="island-fishing-aim-btn"
              onPointerDown={(e) => {
                stopAndPrevent(e);
                onAimChange(-1);
              }}
              onPointerUp={(e) => {
                stopAndPrevent(e);
                onAimChange(0);
              }}
              onPointerCancel={() => onAimChange(0)}
              onPointerLeave={() => onAimChange(0)}
              aria-label="ひだり"
            >
              ◀ ひだり
            </button>
            <button
              type="button"
              className="island-fishing-main-btn is-cast"
              onPointerDown={(e) => {
                stopAndPrevent(e);
                onActionHeldChange(true);
              }}
              onPointerUp={(e) => {
                stopAndPrevent(e);
                onActionHeldChange(false);
              }}
              onPointerCancel={() => onActionHeldChange(false)}
              onPointerLeave={() => onActionHeldChange(false)}
            >
              🎯 ながおしで なげる！
            </button>
            <button
              type="button"
              className="island-fishing-aim-btn"
              onPointerDown={(e) => {
                stopAndPrevent(e);
                onAimChange(1);
              }}
              onPointerUp={(e) => {
                stopAndPrevent(e);
                onAimChange(0);
              }}
              onPointerCancel={() => onAimChange(0)}
              onPointerLeave={() => onAimChange(0)}
              aria-label="みぎ"
            >
              みぎ ▶
            </button>
          </div>
        </div>
      )}

      {/* Phase 2: 待ち & 前アタリ & 本アタリ */}
      {(fishing.phase === 'waiting' || fishing.phase === 'nibble') && (
        <div className="island-fishing-controls is-wait">
          <div className="island-fishing-wait-pill">
            {fishing.naburaDirectHit && (
              <span className="island-fishing-nabura-hit">🌊 ナブラ ちょくげき！</span>
            )}
            <span>
              {fishing.phase === 'nibble'
                ? 'チョン、チョン…（まだ まって！）'
                : 'ウキ を みて いよう…'}
            </span>
          </div>
          {fishing.phase === 'nibble' && (
            <button
              type="button"
              className="island-fishing-main-btn is-wait"
              onPointerDown={(e) => {
                stopAndPrevent(e);
                onActionTap();
              }}
            >
              あわせる（はやいと しっぱい！）
            </button>
          )}
        </div>
      )}

      {fishing.phase === 'bite' && (
        <div className="island-fishing-controls is-bite">
          <div
            className={`island-fishing-hit-banner${
              fishing.isKuroshioBottleHooked ? ' is-kuroshio-bottle' : ''
            }`}
          >
            {fishing.isKuroshioBottleHooked
              ? '✨ きんいろの てごたえ！ おもい なにかが かかった！！'
              : '⚡ HIT!! いまだ！'}
          </div>
          <div className="island-fishing-bar-track is-bite-timer">
            <div
              className="island-fishing-bar-fill is-bite"
              style={{ width: `${Math.round(fishing.biteTimerRatio * 100)}%` }}
            />
          </div>
          <button
            type="button"
            className="island-fishing-main-btn is-hit"
            onPointerDown={(e) => {
              stopAndPrevent(e);
              onActionTap();
            }}
          >
            🔥 いまだ！ あわせる！(Space)
          </button>
        </div>
      )}

      {/* Phase 3: 本格ファイト */}
      {fishing.phase === 'fighting' && (
        <div className="island-fishing-controls is-fight">
          {fishing.isKuroshioBottleHooked && (
            <div className="island-fishing-kuroshio-badge">
              🍾 ふういん ボトル と 激闘中！
            </div>
          )}
          {fishing.isThrashing && (
            <div className="island-fishing-thrash-warn" role="alert">
              {fishing.isKuroshioBottleHooked
                ? '⚠️ つよい ちょうりゅう！ まくのを とめろ！'
                : '⚠️ あばれてる！ まくのを とめろ！'}
            </div>
          )}
          <div className="island-fishing-fight-meters">
            <div className="island-fishing-meter">
              <div className="island-fishing-meter-head">
                <span>
                  {fishing.isKuroshioBottleHooked
                    ? 'ボトル まで の きょり'
                    : 'さかな まで の きょり'}
                </span>
                <strong>{fishing.fishDistanceM.toFixed(1)}m</strong>
              </div>
              <div className="island-fishing-bar-track">
                <div
                  className="island-fishing-bar-fill is-dist"
                  style={{ width: `${distPct.toFixed(1)}%` }}
                />
              </div>
            </div>
            <div className="island-fishing-meter">
              <div className="island-fishing-meter-head">
                <span>いと の テンション</span>
                <strong>{fishing.lineTension}%</strong>
              </div>
              <div className="island-fishing-bar-track">
                <div
                  className={`island-fishing-bar-fill is-tension-${tensionTone}`}
                  style={{ width: `${Math.min(100, fishing.lineTension)}%` }}
                />
              </div>
            </div>
          </div>
          <button
            type="button"
            className={`island-fishing-main-btn is-reel${
              fishing.isThrashing ? ' is-warn' : ''
            }`}
            onPointerDown={(e) => {
              stopAndPrevent(e);
              onActionHeldChange(true);
            }}
            onPointerUp={(e) => {
              stopAndPrevent(e);
              onActionHeldChange(false);
            }}
            onPointerCancel={() => onActionHeldChange(false)}
            onPointerLeave={() => onActionHeldChange(false)}
          >
            {fishing.isThrashing
              ? '✋ いまは ゆびを はなして！'
              : '🔄 ながおしで リールを まく！'}
          </button>
        </div>
      )}

      {/* Phase 4: 3D お披露目カード */}
      {fishing.phase === 'caught_reveal' &&
        fishing.catchReveal &&
        (fishing.catchReveal.isKuroshioSealedBottle ? (
          <div
            className="island-fishing-reveal-card is-kuroshio-bottle"
            role="dialog"
            aria-label="くろしおごう の ふういんボトル"
          >
            <div className="island-fishing-reveal-badges">
              <span className="island-fishing-badge is-rec">✨ きちょうひん</span>
              <span className="island-fishing-badge is-new">📜 くろしおごう の てがかり</span>
            </div>
            <h2 className="island-fishing-reveal-title">
              {fishing.catchReveal.icon} {fishing.catchReveal.name}
            </h2>
            <div className="island-fishing-reveal-sub">
              （{fishing.catchReveal.hiragana}）
            </div>
            <div className="island-fishing-record-box is-first">
              クーラーわく しょうひ なし・じどう かいどく！
            </div>
            <p className="island-fishing-reveal-trivia">
              {fishing.catchReveal.trivia}
            </p>
            <div className="island-fishing-reveal-actions">
              <button
                type="button"
                className="island-fishing-main-btn is-keep"
                onClick={onKeepCatch}
              >
                📜 ふうろう を あけて まきもの を よむ！
              </button>
            </div>
          </div>
        ) : (
          <div className="island-fishing-reveal-card" role="dialog" aria-label="つりあげたよ">
            <div className="island-fishing-reveal-badges">
              <span className="island-fishing-rarity">
                {formatStars(fishing.catchReveal.rarity)}
              </span>
              <span
                className={`island-fishing-rank-badge is-rank-${fishing.catchReveal.sizeRank.toLowerCase()}`}
              >
                {formatSizeRankBadge(fishing.catchReveal.sizeRank)}
              </span>
              {fishing.catchReveal.isNewSpecies && (
                <span className="island-fishing-badge is-new">NEW!</span>
              )}
              {fishing.catchReveal.isNewRecord && !fishing.catchReveal.isNewSpecies && (
                <span className="island-fishing-badge is-rec">🏆 NEW RECORD!</span>
              )}
              {fishing.catchReveal.naburaDirectHit && (
                <span className="island-fishing-badge is-nabura">ナブラ ちょくげき！</span>
              )}
            </div>
            <h2 className="island-fishing-reveal-title">
              {fishing.catchReveal.icon} {fishing.catchReveal.name}
            </h2>
            <div className="island-fishing-reveal-sub">
              （{fishing.catchReveal.hiragana}）
            </div>
            <div className="island-fishing-reveal-stats">
              <span>📏 {fishing.catchReveal.sizeCm.toFixed(1)} cm</span>
              <span>⚖️ {fishing.catchReveal.weightKg.toFixed(2)} kg</span>
              <span>💰 約 ¥{fishing.catchReveal.sellPriceYen.toLocaleString('en-US')}</span>
            </div>
            {fishing.catchReveal.isNewSpecies ? (
              <div className="island-fishing-record-box is-first">
                ✨ はつゲット！ さいだい きろく に とうろく！
              </div>
            ) : fishing.catchReveal.isNewRecord &&
              fishing.catchReveal.previousMaxCm !== null ? (
              <div className="island-fishing-record-box is-record-up">
                🏆 さいだい きろく こうしん！（まえの きろく{' '}
                {fishing.catchReveal.previousMaxCm.toFixed(1)} cm → +
                {fishing.catchReveal.recordDeltaCm.toFixed(1)} cm UP!）
              </div>
            ) : (
              <div className="island-fishing-record-box is-record-stay">
                じぶんの さいだい きろく：{fishing.catchReveal.bestMaxCm.toFixed(1)} cm
                （あと {fishing.catchReveal.remainingToRecordCm.toFixed(1)} cm で こうしん！）
              </div>
            )}
            <p className="island-fishing-reveal-trivia">
              {fishing.catchReveal.trivia}
            </p>
            <div className="island-fishing-reveal-actions">
              <button
                type="button"
                className="island-fishing-main-btn is-keep"
                onClick={onKeepCatch}
              >
                🧊 クーラーボックスへ いれる
              </button>
              <button
                type="button"
                className="island-fishing-mini-btn is-release"
                onClick={onReleaseCatch}
              >
                🌊 リリースする（ずかん きろく）
              </button>
            </div>
          </div>
        ))}

      {/* バラシ / 糸切れ */}
      {(fishing.phase === 'escaped' || fishing.phase === 'line_snapped') && (
        <div className="island-fishing-fail-card" role="dialog" aria-label="しっぱい">
          <div className="island-fishing-fail-title">
            {formatFailTitle(fishing.failReason)}
          </div>
          {fishing.metalJigLost && (
            <div className="island-fishing-fail-note">
              ⚠️ メタルジグ・ルアー が いとごと きれちゃった…
            </div>
          )}
          <div className="island-fishing-reveal-actions">
            <button
              type="button"
              className="island-fishing-main-btn is-cast"
              onClick={onCastAgain}
            >
              🎣 もう1かい なげる
            </button>
            <button
              type="button"
              className="island-fishing-mini-btn is-exit"
              onClick={onExit}
            >
              やめる
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
