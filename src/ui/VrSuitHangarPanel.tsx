import { useEffect, useState, type CSSProperties, type ReactElement } from 'react';
import type {
  VrSuitBackPartId,
  VrSuitCategory,
  VrSuitColorId,
  VrSuitCustomSaveData,
  VrSuitCustomSelection,
  VrSuitHeadPartId,
  VrSuitItemId,
  VrSuitShoulderPartId,
  VrSuitTier,
  ZeroFrontierDiverProfile,
  ZeroFrontierEconomyState,
} from '../vr/vrTypes';
import {
  VR_SUIT_COLOR_CATALOG,
  VR_SUIT_TIER_META,
  type VrCombatSePayload,
  type VrSuitColorDef,
  type VrSuitEquipResult,
  type VrSuitPartDef,
  type VrSuitPurchaseResult,
} from '../vr/vrCombatTypes';
import {
  computeOverallVrSuitTier,
  evaluateVrSuitItemUnlock,
  getVrSuitColorDef,
  getVrSuitItemDef,
  getVrSuitPartsBySlot,
} from '../vr/vrCombatLogic';

export interface VrSuitHangarPanelProps {
  readonly suitCustom: VrSuitCustomSaveData;
  readonly diverProfile: ZeroFrontierDiverProfile;
  readonly economy: ZeroFrontierEconomyState;
  readonly lowStimulus: boolean;
  readonly onEquipSuitItem: (itemId: VrSuitItemId) => VrSuitEquipResult | null;
  readonly onPurchaseSuitItem: (itemId: VrSuitItemId) => VrSuitPurchaseResult | null;
  readonly onPlayLobbySe?: (event: VrCombatSePayload) => void;
}

const CATEGORY_TABS: readonly {
  readonly id: VrSuitCategory;
  readonly labelJa: string;
  readonly count: number;
}[] = [
  { id: 'color', labelJa: '🎨 カラー', count: 8 },
  { id: 'head', labelJa: '🪖 頭部', count: 4 },
  { id: 'shoulder', labelJa: '🛡️ 肩部', count: 4 },
  { id: 'back', labelJa: '🪽 背部', count: 4 },
];

const HANGAR_KEYFRAMES_CSS = `
@keyframes zfSuitHaloSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes zfSuitHaloSpinRev {
  from { transform: rotate(360deg); }
  to { transform: rotate(0deg); }
}
@keyframes zfSuitWingPulse {
  0%, 100% { opacity: 0.78; transform: scaleX(1); }
  50% { opacity: 0.98; transform: scaleX(1.05); }
}
`;

function renderTierBadge(tier: VrSuitTier, compact = false): ReactElement {
  const meta = VR_SUIT_TIER_META[tier];
  const style: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: compact ? '1px 6px' : '3px 9px',
    borderRadius: '999px',
    background: meta.badgeBg,
    border: `1px solid ${meta.borderColor}`,
    color: meta.textColor,
    fontSize: compact ? '9.5px' : '11px',
    fontWeight: 900,
    letterSpacing: '0.06em',
    boxShadow: tier === 'icon' || tier === 'elite' ? `0 0 10px ${meta.glowColor}` : 'none',
    lineHeight: 1.2,
    whiteSpace: 'nowrap',
  };
  return <span style={style}>{meta.labelEn}</span>;
}

function isSelectionEqual(
  a: VrSuitCustomSelection,
  b: VrSuitCustomSelection,
): boolean {
  return (
    a.colorId === b.colorId &&
    a.headId === b.headId &&
    a.shoulderId === b.shoulderId &&
    a.backId === b.backId
  );
}

function isItemEquippedIn(
  itemId: VrSuitItemId,
  sel: VrSuitCustomSelection,
): boolean {
  return (
    sel.colorId === itemId ||
    sel.headId === itemId ||
    sel.shoulderId === itemId ||
    sel.backId === itemId
  );
}

function applyPreviewSelection(
  current: VrSuitCustomSelection,
  category: VrSuitCategory,
  itemId: VrSuitItemId,
): VrSuitCustomSelection {
  if (category === 'color') {
    return { ...current, colorId: itemId as VrSuitColorId };
  }
  if (category === 'head') {
    return { ...current, headId: itemId as VrSuitHeadPartId };
  }
  if (category === 'shoulder') {
    return { ...current, shoulderId: itemId as VrSuitShoulderPartId };
  }
  return { ...current, backId: itemId as VrSuitBackPartId };
}

function formatRankShort(rank: string | null): string {
  if (!rank) return '';
  return rank.replace('RANK_', 'RANK ');
}

function SuitSilhouetteSvg(props: {
  readonly view: 'front' | 'back';
  readonly palette: VrSuitColorDef;
  readonly headId: VrSuitHeadPartId;
  readonly shoulderId: VrSuitShoulderPartId;
  readonly backId: VrSuitBackPartId;
  readonly lowStimulus: boolean;
}): ReactElement {
  const { view, palette, headId, shoulderId, backId, lowStimulus } = props;
  const p = palette.primaryCss;
  const s = palette.secondaryCss;
  const a = palette.accentCss;
  const a2 = palette.accentSecondaryCss;
  const isBack = view === 'back';
  const gradId = `zfSuitAura_${view}_${palette.id}`;
  const animSpin = !lowStimulus
    ? {
        transformOrigin: '80px 92px',
        animation: 'zfSuitHaloSpin 9s linear infinite',
      }
    : undefined;
  const animSpinRev = !lowStimulus
    ? {
        transformOrigin: '80px 92px',
        animation: 'zfSuitHaloSpinRev 6.5s linear infinite',
      }
    : undefined;
  const animWing = !lowStimulus
    ? {
        transformOrigin: '80px 90px',
        animation: 'zfSuitWingPulse 2.6s ease-in-out infinite',
      }
    : undefined;

  return (
    <svg
      viewBox="0 0 160 198"
      width="100%"
      height="100%"
      style={{ display: 'block', maxHeight: '188px' }}
      aria-label={isBack ? '背面TPSプレビュー' : '正面プレビュー'}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={a} stopOpacity="0.92" />
          <stop offset="55%" stopColor={a2} stopOpacity="0.62" />
          <stop offset="100%" stopColor={a} stopOpacity="0.3" />
        </linearGradient>
      </defs>

      {/* 足元サイバーリング台座 */}
      <ellipse
        cx="80"
        cy="183"
        rx="44"
        ry="8"
        fill="rgba(2, 12, 27, 0.55)"
        stroke={a}
        strokeWidth="1.4"
        strokeOpacity="0.65"
      />
      <ellipse
        cx="80"
        cy="183"
        rx="28"
        ry="4.5"
        fill={a}
        fillOpacity="0.16"
      />

      {/* 背部ユニット（背面は手前、正面は奥に少し覗かせてシルエット差別化） */}
      {backId === 'back_holo_wings' && (
        <g style={animWing} opacity={isBack ? 0.92 : 0.72}>
          <polygon
            points="72,82 14,50 24,78 68,94"
            fill={`url(#${gradId})`}
            stroke={a}
            strokeWidth="1.2"
          />
          <polygon
            points="70,94 18,90 28,108 68,104"
            fill={a2}
            fillOpacity="0.58"
            stroke={a2}
            strokeWidth="1"
          />
          <polygon
            points="68,104 28,120 38,132 70,112"
            fill={a}
            fillOpacity="0.46"
            stroke={a}
            strokeWidth="1"
          />
          <polygon
            points="88,82 146,50 136,78 92,94"
            fill={`url(#${gradId})`}
            stroke={a}
            strokeWidth="1.2"
          />
          <polygon
            points="90,94 142,90 132,108 92,104"
            fill={a2}
            fillOpacity="0.58"
            stroke={a2}
            strokeWidth="1"
          />
          <polygon
            points="92,104 132,120 122,132 90,112"
            fill={a}
            fillOpacity="0.46"
            stroke={a}
            strokeWidth="1"
          />
        </g>
      )}

      {backId === 'back_zero_halo' && (
        <g opacity={isBack ? 0.96 : 0.8}>
          <g style={animSpin}>
            <circle
              cx="80"
              cy="92"
              r="52"
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="4"
            />
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <rect
                key={deg}
                x="77"
                y="31"
                width="6"
                height="11"
                rx="2"
                fill={a2}
                transform={`rotate(${deg} 80 92)`}
              />
            ))}
          </g>
          <g style={animSpinRev}>
            <circle
              cx="80"
              cy="92"
              r="36"
              fill="none"
              stroke={a2}
              strokeWidth="2.4"
              strokeDasharray="16 8"
            />
          </g>
          {/* 翼フィン */}
          <polygon points="62,78 30,52 38,68 62,88" fill={p} stroke={a} strokeWidth="1.2" />
          <polygon points="98,78 130,52 122,68 98,88" fill={p} stroke={a} strokeWidth="1.2" />
          <polygon points="62,98 34,118 44,124 66,104" fill={p} stroke={a} strokeWidth="1" />
          <polygon points="98,98 126,118 116,124 94,104" fill={p} stroke={a} strokeWidth="1" />
        </g>
      )}

      {backId === 'back_twin_thruster' && (
        <g opacity={isBack ? 1 : 0.78}>
          <polygon points="62,68 42,50 48,60 66,76" fill={p} stroke={a} strokeWidth="1.2" />
          <polygon points="98,68 118,50 112,60 94,76" fill={p} stroke={a} strokeWidth="1.2" />
          <polygon points="60,72 48,118 62,122 72,78" fill={p} stroke={s} strokeWidth="1.5" />
          <polygon points="100,72 112,118 98,122 88,78" fill={p} stroke={s} strokeWidth="1.5" />
          <line x1="57" y1="78" x2="54" y2="112" stroke={a} strokeWidth="2.6" strokeLinecap="round" />
          <line x1="103" y1="78" x2="106" y2="112" stroke={a} strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}

      {/* 脚部・ブーツ */}
      <rect x="61" y="122" width="16" height="40" rx="5" fill={s} />
      <rect x="83" y="122" width="16" height="40" rx="5" fill={s} />
      <rect x="62" y="124" width="14" height="24" rx="4" fill={p} stroke={a} strokeWidth="0.8" strokeOpacity="0.6" />
      <rect x="84" y="124" width="14" height="24" rx="4" fill={p} stroke={a} strokeWidth="0.8" strokeOpacity="0.6" />
      <rect x="61" y="156" width="16" height="25" rx="4" fill={p} />
      <rect x="83" y="156" width="16" height="25" rx="4" fill={p} />
      <line x1="62" y1="168" x2="76" y2="168" stroke={a} strokeWidth="2" />
      <line x1="84" y1="168" x2="98" y2="168" stroke={a} strokeWidth="2" />

      {/* 両腕（前腕ガントレット） */}
      <rect x="38" y="76" width="15" height="42" rx="6" fill={s} />
      <rect x="107" y="76" width="15" height="42" rx="6" fill={s} />
      <rect x="39" y="92" width="13" height="22" rx="4" fill={p} stroke={a} strokeWidth="0.9" />
      <rect x="108" y="92" width="13" height="22" rx="4" fill={p} stroke={a} strokeWidth="0.9" />
      <line x1="40" y1="111" x2="51" y2="111" stroke={a} strokeWidth="2" />
      <line x1="109" y1="111" x2="120" y2="111" stroke={a} strokeWidth="2" />

      {/* 胴体 */}
      <polygon points="60,64 100,64 106,96 96,120 64,120 54,96" fill={p} stroke={s} strokeWidth="2" />
      <rect x="64" y="106" width="32" height="14" rx="3" fill={s} />
      <rect x="74" y="110" width="12" height="5" rx="1.5" fill={a} />

      {!isBack ? (
        <>
          {/* 正面胸コア */}
          <polygon points="80,74 88,79 88,89 80,94 72,89 72,79" fill={s} stroke={a} strokeWidth="1.4" />
          <polygon points="80,78 84.5,80.8 84.5,87.2 80,90 75.5,87.2 75.5,80.8" fill={a} />
          <line x1="62" y1="70" x2="72" y2="75" stroke={a} strokeWidth="1.8" />
          <line x1="98" y1="70" x2="88" y2="75" stroke={a} strokeWidth="1.8" />
        </>
      ) : (
        <>
          {/* 背面パック（標準 or リアクターコア） */}
          {backId === 'back_standard' && (
            <g>
              <rect x="63" y="68" width="34" height="32" rx="5" fill={p} stroke={s} strokeWidth="1.8" />
              <rect x="76" y="67" width="8" height="36" rx="2" fill={s} />
              <rect x="67" y="75" width="4" height="20" rx="1.5" fill={a} />
              <rect x="89" y="75" width="4" height="20" rx="1.5" fill={a} />
            </g>
          )}
          {backId === 'back_twin_thruster' && (
            <g>
              <rect x="66" y="70" width="28" height="30" rx="4" fill={s} stroke={a} strokeWidth="1.2" />
              <line x1="80" y1="72" x2="80" y2="98" stroke={a} strokeWidth="2.4" />
            </g>
          )}
          {backId === 'back_holo_wings' && (
            <g>
              <rect x="65" y="70" width="30" height="30" rx="5" fill={s} stroke={a} strokeWidth="1.2" />
              <circle cx="80" cy="85" r="7" fill={a} />
            </g>
          )}
          {backId === 'back_zero_halo' && (
            <g>
              <circle cx="80" cy="86" r="14" fill={s} stroke={a2} strokeWidth="1.8" />
              <circle cx="80" cy="86" r="7" fill={a} />
            </g>
          )}
        </>
      )}

      {/* 肩部パーツ 4種 */}
      {shoulderId === 'shoulder_standard' && (
        <g>
          <ellipse cx="48" cy="70" rx="11" ry="9" fill={p} stroke={s} strokeWidth="1.6" />
          <ellipse cx="112" cy="70" rx="11" ry="9" fill={p} stroke={s} strokeWidth="1.6" />
        </g>
      )}
      {shoulderId === 'shoulder_heavy_pauldron' && (
        <g>
          <polygon points="34,62 59,60 60,82 36,80" fill={p} stroke={s} strokeWidth="2" />
          <polygon points="126,62 101,60 100,82 124,80" fill={p} stroke={s} strokeWidth="2" />
          <line x1="36" y1="68" x2="58" y2="66" stroke={a} strokeWidth="2.6" />
          <line x1="124" y1="68" x2="102" y2="66" stroke={a} strokeWidth="2.6" />
        </g>
      )}
      {shoulderId === 'shoulder_blade_fins' && (
        <g>
          <polygon points="22,46 58,62 58,82 36,78" fill={p} stroke={s} strokeWidth="1.8" />
          <polygon points="138,46 102,62 102,82 124,78" fill={p} stroke={s} strokeWidth="1.8" />
          <line x1="25" y1="49" x2="56" y2="64" stroke={a} strokeWidth="2.6" />
          <line x1="135" y1="49" x2="104" y2="64" stroke={a} strokeWidth="2.6" />
        </g>
      )}
      {shoulderId === 'shoulder_imperial_mantle' && (
        <g>
          <polygon points="18,40 58,58 60,84 26,86" fill={p} stroke={a} strokeWidth="1.4" />
          <polygon points="142,40 102,58 100,84 134,86" fill={p} stroke={a} strokeWidth="1.4" />
          <polygon points="26,74 56,74 56,88 22,90" fill={s} stroke={a2} strokeWidth="1.2" />
          <polygon points="134,74 104,74 104,88 138,90" fill={s} stroke={a2} strokeWidth="1.2" />
          <line x1="21" y1="43" x2="56" y2="60" stroke={a} strokeWidth="3" />
          <line x1="139" y1="43" x2="104" y2="60" stroke={a} strokeWidth="3" />
        </g>
      )}

      {/* 頭部ヘルメット */}
      <rect x="74" y="54" width="12" height="10" rx="3" fill={s} />
      <ellipse cx="80" cy="41" rx="15.5" ry="17" fill={p} stroke={s} strokeWidth="2" />
      {!isBack ? (
        <path
          d="M 67 41 Q 80 48 93 41 L 91 34 Q 80 39 69 34 Z"
          fill={a}
          stroke={a2}
          strokeWidth="0.9"
        />
      ) : (
        <rect x="71" y="37" width="18" height="11" rx="3" fill={s} />
      )}
      <line x1="80" y1="24" x2="80" y2="33" stroke={a} strokeWidth="2.4" strokeLinecap="round" />

      {/* 頭部パーツ 4種 */}
      {headId === 'head_tactical_visor' && (
        <g>
          <polygon points="62,33 98,33 94,27 66,27" fill={s} stroke={a} strokeWidth="1.2" />
          <polygon points="61,36 56,22 62,25 65,37" fill={p} stroke={a} strokeWidth="1" />
          <polygon points="99,36 104,22 98,25 95,37" fill={p} stroke={a} strokeWidth="1" />
        </g>
      )}
      {headId === 'head_dual_blade' && (
        <g>
          <polygon points="78,28 50,8 58,10 80,26" fill={p} stroke={a} strokeWidth="1.5" />
          <polygon points="82,28 110,8 102,10 80,26" fill={p} stroke={a} strokeWidth="1.5" />
          <line x1="76" y1="27" x2="54" y2="10" stroke={a} strokeWidth="1.8" />
          <line x1="84" y1="27" x2="106" y2="10" stroke={a} strokeWidth="1.8" />
        </g>
      )}
      {headId === 'head_sovereign_crown' && (
        <g>
          <ellipse cx="80" cy="21" rx="22" ry="4.5" fill="none" stroke={a} strokeWidth="2.2" opacity="0.88" />
          <polygon points="80,5 76,25 84,25" fill={a} stroke={a2} strokeWidth="1" />
          <polygon points="77,26 48,11 54,17 79,29" fill={a} stroke={a2} strokeWidth="1" />
          <polygon points="83,26 112,11 106,17 81,29" fill={a} stroke={a2} strokeWidth="1" />
          <polygon points="62,38 50,24 58,28 65,42" fill={p} stroke={a} strokeWidth="1.2" />
          <polygon points="98,38 110,24 102,28 95,42" fill={p} stroke={a} strokeWidth="1.2" />
        </g>
      )}
    </svg>
  );
}

export function VrSuitHangarPanel(props: VrSuitHangarPanelProps): ReactElement {
  const {
    suitCustom,
    diverProfile,
    economy,
    lowStimulus,
    onEquipSuitItem,
    onPurchaseSuitItem,
    onPlayLobbySe,
  } = props;

  const [activeCategory, setActiveCategory] = useState<VrSuitCategory>('back');
  const [previewSelection, setPreviewSelection] = useState<VrSuitCustomSelection>({
    colorId: suitCustom.colorId,
    headId: suitCustom.headId,
    shoulderId: suitCustom.shoulderId,
    backId: suitCustom.backId,
  });
  const [focusedItemId, setFocusedItemId] = useState<VrSuitItemId>(suitCustom.backId);

  // 装備中アイテムが外部変更（購入・装備）されたら最新装備へ同期
  useEffect(() => {
    setPreviewSelection({
      colorId: suitCustom.colorId,
      headId: suitCustom.headId,
      shoulderId: suitCustom.shoulderId,
      backId: suitCustom.backId,
    });
  }, [suitCustom.colorId, suitCustom.headId, suitCustom.shoulderId, suitCustom.backId]);

  const previewPalette = getVrSuitColorDef(previewSelection.colorId);
  const overallPreviewTier = computeOverallVrSuitTier(previewSelection);
  const overallPreviewMeta = VR_SUIT_TIER_META[overallPreviewTier];
  const isTryingOn = !isSelectionEqual(previewSelection, suitCustom);

  const focusedDef = getVrSuitItemDef(focusedItemId);
  const focusedUnlock = evaluateVrSuitItemUnlock({
    itemId: focusedItemId,
    profile: diverProfile,
    economy,
    suitCustom,
  });
  const focusedEquipped = isItemEquippedIn(focusedItemId, suitCustom);

  const handleSelectCategory = (cat: VrSuitCategory) => {
    setActiveCategory(cat);
    const currentId: VrSuitItemId =
      cat === 'color'
        ? previewSelection.colorId
        : cat === 'head'
          ? previewSelection.headId
          : cat === 'shoulder'
            ? previewSelection.shoulderId
            : previewSelection.backId;
    setFocusedItemId(currentId);
    onPlayLobbySe?.({ kind: 'ui_confirm', heavy: false });
  };

  const handleCardTap = (cat: VrSuitCategory, itemId: VrSuitItemId) => {
    setPreviewSelection((prev) => applyPreviewSelection(prev, cat, itemId));
    setFocusedItemId(itemId);
    onPlayLobbySe?.({ kind: 'ui_confirm', heavy: false });
  };

  const handleResetToEquipped = () => {
    setPreviewSelection({
      colorId: suitCustom.colorId,
      headId: suitCustom.headId,
      shoulderId: suitCustom.shoulderId,
      backId: suitCustom.backId,
    });
    const resetId: VrSuitItemId =
      activeCategory === 'color'
        ? suitCustom.colorId
        : activeCategory === 'head'
          ? suitCustom.headId
          : activeCategory === 'shoulder'
            ? suitCustom.shoulderId
            : suitCustom.backId;
    setFocusedItemId(resetId);
    onPlayLobbySe?.({ kind: 'ui_confirm', heavy: false });
  };

  const handleEquipClick = (itemId: VrSuitItemId) => {
    onEquipSuitItem(itemId);
  };

  const handlePurchaseClick = (itemId: VrSuitItemId) => {
    onPurchaseSuitItem(itemId);
  };

  const items: readonly (VrSuitColorDef | VrSuitPartDef)[] =
    activeCategory === 'color'
      ? VR_SUIT_COLOR_CATALOG
      : getVrSuitPartsBySlot(activeCategory);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <style>{HANGAR_KEYFRAMES_CSS}</style>

      {/* 上段：ライブ視覚プレビューカード（正面＆背面TPS・軽量SVG/CSS・3D負荷0） */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '10px',
          padding: '12px',
          borderRadius: '14px',
          background:
            'radial-gradient(circle at 30% 25%, rgba(14, 116, 144, 0.24), rgba(6, 15, 30, 0.92))',
          border: `1.5px solid ${overallPreviewMeta.borderColor}`,
          boxShadow: `0 0 22px ${overallPreviewMeta.glowColor}`,
        }}
      >
        {/* 左：FRONT / BACK デュアルシルエット */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '6px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {renderTierBadge(overallPreviewTier)}
              <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#e0f2fe' }}>
                総合 {overallPreviewMeta.labelJa}
              </span>
            </div>
            {isTryingOn && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: 'rgba(245, 158, 11, 0.25)',
                    border: '1px solid rgba(251, 191, 36, 0.72)',
                    color: '#fde68a',
                    fontSize: '10.5px',
                    fontWeight: 800,
                  }}
                >
                  👀 試着プレビュー中
                </span>
                <button
                  type="button"
                  onClick={handleResetToEquipped}
                  style={{
                    padding: '3px 8px',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.45)',
                    background: 'rgba(15, 23, 42, 0.8)',
                    color: '#e2e8f0',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  装備中へ戻す
                </button>
              </div>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '8px',
              padding: '6px',
              borderRadius: '12px',
              background:
                'linear-gradient(180deg, rgba(15, 32, 56, 0.72), rgba(4, 12, 24, 0.88))',
              border: '1px solid rgba(125, 211, 252, 0.22)',
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  color: '#94a3b8',
                  letterSpacing: '0.08em',
                  marginBottom: '2px',
                }}
              >
                FRONT
              </div>
              <SuitSilhouetteSvg
                view="front"
                palette={previewPalette}
                headId={previewSelection.headId}
                shoulderId={previewSelection.shoulderId}
                backId={previewSelection.backId}
                lowStimulus={lowStimulus}
              />
            </div>
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  color: '#67e8f9',
                  letterSpacing: '0.08em',
                  marginBottom: '2px',
                }}
              >
                BACK (TPS視点)
              </div>
              <SuitSilhouetteSvg
                view="back"
                palette={previewPalette}
                headId={previewSelection.headId}
                shoulderId={previewSelection.shoulderId}
                backId={previewSelection.backId}
                lowStimulus={lowStimulus}
              />
            </div>
          </div>
        </div>

        {/* 右：選択中パーツ詳細＆解放・購入・装備CTA */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '8px',
            minWidth: 0,
            padding: '4px 2px',
          }}
        >
          {focusedDef && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  {renderTierBadge(focusedDef.tier)}
                  <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 700 }}>
                    {focusedDef.codeName}
                  </span>
                </div>
                <div style={{ fontSize: '18px', fontWeight: 900, color: '#f8fafc', lineHeight: 1.25 }}>
                  {focusedDef.nameJa}
                </div>
                <div style={{ fontSize: '12.5px', color: '#bae6fd', lineHeight: 1.45 }}>
                  {focusedDef.taglineJa}
                </div>
                {focusedDef.category !== 'color' && (
                  <div
                    style={{
                      fontSize: '11.5px',
                      color: '#cbd5e1',
                      padding: '5px 8px',
                      borderRadius: '8px',
                      background: 'rgba(15, 23, 42, 0.65)',
                      border: '1px solid rgba(148, 163, 184, 0.25)',
                    }}
                  >
                    シルエット：{focusedDef.visualDetailJa}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: focusedUnlock.unlocked ? '#6ee7b7' : '#fde68a',
                  }}
                >
                  {focusedEquipped
                    ? '✓ 現在このパーツを装備中'
                    : focusedUnlock.unlocked
                      ? focusedUnlock.unlockSource === 'world'
                        ? '🔓 街の探索で解放済み！'
                        : focusedUnlock.unlockSource === 'blaze'
                          ? '🔥 #2 BLAZE 記録撃破で解放済み！'
                          : focusedUnlock.unlockSource === 'rank'
                            ? '🎖️ ランク到達で自動解放済み！'
                            : '🔓 所持済み（すぐ装備OK）'
                      : `解放条件：${focusedDef.unlock.unlockHintJa}`}
                </div>

                {focusedEquipped ? (
                  <button
                    type="button"
                    disabled
                    style={{
                      minHeight: '44px',
                      borderRadius: '11px',
                      border: '1.5px solid rgba(52, 211, 153, 0.72)',
                      background: 'rgba(6, 78, 59, 0.45)',
                      color: '#a7f3d0',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      cursor: 'default',
                    }}
                  >
                    ✓ 装備中
                  </button>
                ) : focusedUnlock.unlocked ? (
                  <button
                    type="button"
                    onClick={() => handleEquipClick(focusedDef.id)}
                    style={{
                      minHeight: '44px',
                      borderRadius: '11px',
                      border: '1.5px solid #38bdf8',
                      background: 'linear-gradient(135deg, #0ea5e9, #06b6d4)',
                      color: '#041221',
                      fontWeight: 900,
                      fontSize: '14px',
                      cursor: 'pointer',
                      boxShadow: '0 4px 16px rgba(14, 165, 233, 0.35)',
                    }}
                  >
                    ⚡ このパーツを装備する
                  </button>
                ) : focusedUnlock.canPurchase ? (
                  <button
                    type="button"
                    onClick={() => handlePurchaseClick(focusedDef.id)}
                    style={{
                      minHeight: '44px',
                      borderRadius: '11px',
                      border: '1.5px solid #fbbf24',
                      background: 'linear-gradient(135deg, #f59e0b, #fbbf24)',
                      color: '#1e1b08',
                      fontWeight: 900,
                      fontSize: '14px',
                      cursor: 'pointer',
                      boxShadow: '0 4px 16px rgba(245, 158, 11, 0.36)',
                    }}
                  >
                    💎 {focusedUnlock.costZc.toLocaleString('en-US')} ZC で購入して装備
                  </button>
                ) : (
                  <div
                    style={{
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: '11px',
                      border: '1px solid rgba(251, 191, 36, 0.45)',
                      background: 'rgba(69, 26, 3, 0.45)',
                      color: '#fef3c7',
                      fontWeight: 800,
                      fontSize: '12.5px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                    }}
                  >
                    {focusedUnlock.purchaseBlockReason === 'rank_required'
                      ? `🔒 ${formatRankShort(focusedUnlock.requiredRank)} 到達で購入解放（現在 ${formatRankShort(diverProfile.diverRank)}）`
                      : focusedUnlock.purchaseBlockReason === 'insufficient_zc'
                        ? `💎 ZC不足：あと ${focusedUnlock.missingZc.toLocaleString('en-US')} ZC（所持 ${economy.zc.toLocaleString('en-US')} ZC）`
                        : `🔒 ${focusedDef.unlock.unlockHintJa}`}
                  </div>
                )}

                <div style={{ fontSize: '10.5px', color: '#94a3b8', lineHeight: 1.35 }}>
                  ※見た目・階級オーラ専用（ステータス補正なし／Z-カードの能力ビルドとは独立）。街の円は消費せず ZC のみで購入できます。
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* 下段：4カテゴリ切替タブ */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: '6px',
        }}
      >
        {CATEGORY_TABS.map((cat) => {
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectCategory(cat.id)}
              style={{
                minHeight: '40px',
                padding: '6px 8px',
                borderRadius: '10px',
                border: active
                  ? '1.5px solid #38bdf8'
                  : '1px solid rgba(148, 163, 184, 0.3)',
                background: active
                  ? 'rgba(14, 165, 233, 0.28)'
                  : 'rgba(15, 23, 42, 0.6)',
                color: active ? '#f0f9ff' : '#94a3b8',
                fontWeight: 800,
                fontSize: '12px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {cat.labelJa} ({cat.count})
            </button>
          );
        })}
      </div>

      {/* アイテム一覧グリッド（ロック中の憧れモデルもタップで試着OK） */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
          gap: '8px',
        }}
      >
        {items.map((item) => {
          const unlock = evaluateVrSuitItemUnlock({
            itemId: item.id,
            profile: diverProfile,
            economy,
            suitCustom,
          });
          const equipped = isItemEquippedIn(item.id, suitCustom);
          const previewed = isItemEquippedIn(item.id, previewSelection);
          const focused = focusedItemId === item.id;
          const tierMeta = VR_SUIT_TIER_META[item.tier];

          const statusLabel = equipped
            ? '装備中'
            : unlock.unlocked
              ? '所持済'
              : unlock.costZc > 0
                ? `${unlock.costZc.toLocaleString('en-US')} ZC`
                : formatRankShort(unlock.requiredRank) || '解放条件';

          const statusColor = equipped
            ? '#6ee7b7'
            : unlock.unlocked
              ? '#7dd3fc'
              : '#fde68a';

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleCardTap(activeCategory, item.id)}
              style={{
                minHeight: '76px',
                padding: '9px 10px',
                borderRadius: '12px',
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '5px',
                border: focused
                  ? `2px solid ${tierMeta.borderColor}`
                  : equipped
                    ? '1.5px solid rgba(52, 211, 153, 0.72)'
                    : '1px solid rgba(148, 163, 184, 0.28)',
                background: focused
                  ? 'rgba(14, 42, 74, 0.88)'
                  : equipped
                    ? 'rgba(6, 52, 46, 0.44)'
                    : unlock.unlocked
                      ? 'rgba(15, 29, 48, 0.72)'
                      : 'rgba(15, 23, 42, 0.56)',
                boxShadow: focused ? `0 0 14px ${tierMeta.glowColor}` : 'none',
                color: '#f8fafc',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px',
                  width: '100%',
                }}
              >
                {renderTierBadge(item.tier, true)}
                <span
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 800,
                    color: statusColor,
                  }}
                >
                  {previewed && !equipped ? '試着中' : statusLabel}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                {item.category === 'color' ? (
                  <span
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '6px',
                      flexShrink: 0,
                      border: `1.5px solid ${item.accentCss}`,
                      background: `linear-gradient(135deg, ${item.primaryCss} 0%, ${item.primaryCss} 50%, ${item.secondaryCss} 50%, ${item.secondaryCss} 100%)`,
                      boxShadow: `0 0 8px ${item.accentCss}`,
                    }}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '6px',
                      flexShrink: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12px',
                      background: 'rgba(30, 41, 59, 0.9)',
                      border: `1px solid ${tierMeta.borderColor}`,
                    }}
                  >
                    {item.category === 'head'
                      ? '🪖'
                      : item.category === 'shoulder'
                        ? '🛡️'
                        : '🪽'}
                  </span>
                )}
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 800,
                    color: unlock.unlocked ? '#f8fafc' : '#cbd5e1',
                    lineHeight: 1.25,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.nameJa}
                </span>
              </div>

              {!unlock.unlocked && (
                <div
                  style={{
                    fontSize: '10px',
                    color: '#94a3b8',
                    lineHeight: 1.2,
                  }}
                >
                  🔒 {item.unlock.unlockHintJa}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
