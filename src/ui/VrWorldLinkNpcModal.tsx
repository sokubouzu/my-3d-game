import { useEffect, useState } from 'react';
import {
  evaluateHiddenBrokerOffer,
  evaluateOffBlazeEncounter,
} from '../vr/vrWorldLinkLogic';
import type {
  VrSuitItemId,
  VrWorldLinkNpcId,
  ZeroFrontierStatusSnapshot,
} from '../vr/vrTypes';

export interface VrWorldLinkNpcModalProps {
  activeNpcId: VrWorldLinkNpcId | null;
  zeroFrontier: ZeroFrontierStatusSnapshot;
  walletBalanceYen: number;
  onClaimOffBlazeReward: () => {
    readonly ok: boolean;
    readonly itemId: VrSuitItemId | null;
    readonly messageJa: string;
  } | null;
  onPurchaseBrokerItem: (itemId: VrSuitItemId) => {
    readonly ok: boolean;
    readonly reason: string;
    readonly itemId: VrSuitItemId;
    readonly yenSpent: number;
    readonly messageJa: string;
  } | null;
  onClose: () => void;
}

/**
 * PR #10B (UPGRADE-ZF8B-REAL-WORLD-LINK):
 * 竹芝海沿いオフ『#2 BLAZE』＆アリーナ裏手『鑑定士クロウ』専用軽量エンカウンターモーダル。
 * - 現実の円決済（クロウ）・無料プレゼント解放（BLAZE）を `grantWorldSuitUnlock` へ直結。
 * - VR 戦闘アクション・HUD を街へ一切漏らさず、マルチタッチ安全な独立オーバーレイとして描画。
 */
export function VrWorldLinkNpcModal({
  activeNpcId,
  zeroFrontier,
  walletBalanceYen,
  onClaimOffBlazeReward,
  onPurchaseBrokerItem,
  onClose,
}: VrWorldLinkNpcModalProps) {
  const [feedbackJa, setFeedbackJa] = useState<string | null>(null);
  const [showTips, setShowTips] = useState<boolean>(false);
  const [tipIndex, setTipIndex] = useState<number>(0);

  useEffect(() => {
    setFeedbackJa(null);
    setShowTips(false);
    setTipIndex(0);
  }, [activeNpcId]);

  useEffect(() => {
    if (!activeNpcId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [activeNpcId, onClose]);

  if (!activeNpcId) return null;

  const isBlaze = activeNpcId === 'takeshiba_npc_off_blaze';
  const accentBorder = isBlaze ? '#fb923c' : '#38bdf8';
  const accentBg = isBlaze
    ? 'linear-gradient(145deg, rgba(42,10,12,0.96), rgba(20,16,28,0.96))'
    : 'linear-gradient(145deg, rgba(24,10,44,0.96), rgba(10,18,36,0.96))';

  const blazeEval = isBlaze ? evaluateOffBlazeEncounter(zeroFrontier) : null;
  const brokerEval = !isBlaze
    ? evaluateHiddenBrokerOffer(zeroFrontier, walletBalanceYen)
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isBlaze ? 'オフの #2 BLAZE との会話' : '鑑定士クロウの秘密の窓口'}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 960,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '16px 16px 24px',
        background: 'rgba(2, 6, 23, 0.48)',
        pointerEvents: 'auto',
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: 'min(760px, 100%)',
          maxHeight: '86vh',
          overflowY: 'auto',
          borderRadius: '18px',
          border: `2px solid ${accentBorder}`,
          background: accentBg,
          color: '#f8fafc',
          padding: '16px 20px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: '999px',
                background: isBlaze ? '#9a3412' : '#4c1d95',
                color: isBlaze ? '#ffedd5' : '#e0f2fe',
                fontSize: '12px',
                fontWeight: 800,
                letterSpacing: '0.04em',
              }}
            >
              {isBlaze ? blazeEval?.badgeJa : brokerEval?.badgeJa}
            </span>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
              {isBlaze ? blazeEval?.speakerNameJa : brokerEval?.speakerNameJa}
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {!isBlaze && brokerEval && (
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  background: 'rgba(20, 83, 45, 0.72)',
                  border: '1px solid #4ade80',
                  color: '#bbf7d0',
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                所持金: ¥{brokerEval.playerYen.toLocaleString('en-US')}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '6px 14px',
                borderRadius: '10px',
                border: '1px solid rgba(248, 250, 252, 0.35)',
                background: 'rgba(15, 23, 42, 0.78)',
                color: '#f8fafc',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              とじる
            </button>
          </div>
        </div>

        {isBlaze && blazeEval && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '12px',
                background: 'rgba(15, 23, 42, 0.62)',
                border: '1px solid rgba(251, 146, 60, 0.35)',
                fontSize: '15px',
                lineHeight: 1.65,
              }}
            >
              {blazeEval.dialogueLines.map((line, i) => (
                <p key={i} style={{ margin: i === 0 ? 0 : '6px 0 0' }}>
                  {line}
                </p>
              ))}
            </div>

            {blazeEval.grantItemId && blazeEval.buttonLabelJa && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'rgba(124, 45, 18, 0.45)',
                  border: '1px solid #fb923c',
                }}
              >
                <div>
                  <div style={{ fontSize: '12px', color: '#fed7aa', fontWeight: 700 }}>
                    現実 → VR 連動プレゼント（無料）
                  </div>
                  <div style={{ fontSize: '16px', fontWeight: 800 }}>
                    {blazeEval.grantItemNameJa}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const res = onClaimOffBlazeReward();
                    if (res) setFeedbackJa(res.messageJa);
                  }}
                  style={{
                    padding: '10px 18px',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(90deg, #ea580c, #f97316)',
                    color: '#ffffff',
                    fontSize: '14px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {blazeEval.buttonLabelJa}
                </button>
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '12px' }}>
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  background: blazeEval.colorUnlocked
                    ? 'rgba(20,83,45,0.65)'
                    : 'rgba(30,41,59,0.75)',
                  color: blazeEval.colorUnlocked ? '#86efac' : '#cbd5e1',
                }}
              >
                {blazeEval.colorUnlocked ? '✓ 予備カラー解放済み' : '○ 予備カラー未受取'}
              </span>
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  background: blazeEval.shoulderUnlocked
                    ? 'rgba(20,83,45,0.65)'
                    : 'rgba(30,41,59,0.75)',
                  color: blazeEval.shoulderUnlocked ? '#86efac' : '#cbd5e1',
                }}
              >
                {blazeEval.shoulderUnlocked
                  ? '✓ 肩装甲解放済み'
                  : '○ 肩装甲（RANK D / 記録更新）'}
              </span>
            </div>
          </div>
        )}

        {!isBlaze && brokerEval && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '12px',
                background: 'rgba(15, 23, 42, 0.66)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                fontSize: '14px',
                lineHeight: 1.6,
              }}
            >
              {brokerEval.greetingJa}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '10px',
              }}
            >
              {brokerEval.offers.map((offer) => (
                <div
                  key={offer.itemId}
                  style={{
                    padding: '12px',
                    borderRadius: '12px',
                    background: 'rgba(15, 23, 42, 0.72)',
                    border: offer.alreadyUnlocked
                      ? '1px solid #4ade80'
                      : '1px solid rgba(168, 85, 247, 0.55)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '11px',
                        color: '#bae6fd',
                        fontWeight: 700,
                      }}
                    >
                      <span>
                        {offer.tierLabelJa} / {offer.slotLabelJa}
                      </span>
                      <span>¥{offer.priceYen.toLocaleString('en-US')}</span>
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 800, marginTop: '2px' }}>
                      {offer.nameJa}
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#cbd5e1', lineHeight: 1.45 }}>
                      {offer.pitchJa}
                    </p>
                  </div>

                  {offer.alreadyUnlocked ? (
                    <div
                      style={{
                        padding: '7px 10px',
                        borderRadius: '8px',
                        background: 'rgba(20, 83, 45, 0.7)',
                        color: '#86efac',
                        fontSize: '13px',
                        fontWeight: 800,
                        textAlign: 'center',
                      }}
                    >
                      ✓ 解放済み（VR格納庫で装備可）
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!offer.canPurchase}
                      onClick={() => {
                        const res = onPurchaseBrokerItem(offer.itemId);
                        if (res) setFeedbackJa(res.messageJa);
                      }}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '10px',
                        border: 'none',
                        background: offer.canPurchase
                          ? 'linear-gradient(90deg, #0284c7, #7c3aed)'
                          : 'rgba(51, 65, 85, 0.85)',
                        color: offer.canPurchase ? '#ffffff' : '#94a3b8',
                        fontSize: '13px',
                        fontWeight: 800,
                        cursor: offer.canPurchase ? 'pointer' : 'not-allowed',
                      }}
                    >
                      {offer.canPurchase
                        ? `¥${offer.priceYen.toLocaleString('en-US')} で先行解放する`
                        : `所持金不足（あと ¥${offer.missingYen.toLocaleString('en-US')}）`}
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: '12px',
                background: 'rgba(30, 41, 59, 0.65)',
                border: '1px solid rgba(56, 189, 248, 0.28)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowTips((prev) => !prev)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: '1px solid #38bdf8',
                    background: 'rgba(8, 47, 73, 0.72)',
                    color: '#e0f2fe',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {showTips ? '▲ 裏話ヒントを閉じる' : '💡 世界ランカーの裏話＆攻略ヒント（無料）'}
                </button>
                {showTips && (
                  <button
                    type="button"
                    onClick={() =>
                      setTipIndex((prev) => (prev + 1) % brokerEval.freeTips.length)
                    }
                    style={{
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(148,163,184,0.45)',
                      background: 'rgba(15,23,42,0.75)',
                      color: '#f8fafc',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    つぎのヒントへ ▶ ({tipIndex + 1}/{brokerEval.freeTips.length})
                  </button>
                )}
              </div>
              {showTips && (
                <div style={{ marginTop: '8px', fontSize: '13px', lineHeight: 1.55 }}>
                  <strong style={{ color: '#67e8f9' }}>
                    {brokerEval.freeTips[tipIndex].titleJa}
                  </strong>
                  <p style={{ margin: '4px 0 0', color: '#e2e8f0' }}>
                    {brokerEval.freeTips[tipIndex].bodyJa}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {feedbackJa && (
          <div
            style={{
              marginTop: '10px',
              padding: '9px 12px',
              borderRadius: '10px',
              background: 'rgba(20, 83, 45, 0.72)',
              border: '1px solid #4ade80',
              color: '#dcfce7',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            {feedbackJa}
          </div>
        )}
      </div>
    </div>
  );
}
