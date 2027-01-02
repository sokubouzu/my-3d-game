import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  type VrCombatRewardGrant,
  type VrDiverProgressionSummary,
  type VrZCardRarity,
  type ZeroFrontierDiverProfile,
} from '../vr/vrTypes';
import {
  VR_COMBAT_CONSTANTS,
  type VrBuddyCalloutEmotion,
  type VrCombatHudSnapshot,
  type VrCombatRank,
  type VrEvolutionId,
} from '../vr/vrCombatTypes';
import {
  computeProvisionalOfficialRank,
  computeWorldRankStats,
  formatDiverRankBadgeJa,
  formatSpecialCutinHeadline,
  getZCardDefById,
} from '../vr/vrCombatLogic';

export interface VrCombatHudProps {
  readonly hud: VrCombatHudSnapshot;
  readonly fps: number;
  readonly diverProfile?: ZeroFrontierDiverProfile;
  readonly lastProgression?: VrDiverProgressionSummary | null;
  readonly lastCombatReward?: VrCombatRewardGrant | null;
  readonly onMoveInput: (x: number, y: number) => void;
  readonly onLookDelta: (dx: number, dy: number) => void;
  readonly onPulseFireChange: (held: boolean) => void;
  readonly onDodgePress: () => void;
  readonly onZeroNovaPress: () => void;
  readonly onActivateTerminal: () => void;
  readonly onTogglePause: () => void;
  readonly onToggleLowStimulus: () => void;
  readonly onSkipTutorial?: () => void;
  readonly onStartMainBattleFromTutorial?: () => void;
  readonly onSkipDiveComms?: () => void;
  readonly onSkipVsCard?: () => void;
  readonly onSelectEvolution?: (id: VrEvolutionId) => void;
  readonly onRestartStage: () => void;
  readonly onAbortStage: () => void;
  readonly onReturnToLobby: () => void;
  readonly onExitToCity: () => void;
}

function getCardRarityVisual(rarity: VrZCardRarity): {
  readonly border: string;
  readonly bg: string;
  readonly text: string;
} {
  switch (rarity) {
    case 'LEGEND':
      return {
        border: '#67e8f9',
        bg: 'linear-gradient(135deg, rgba(14, 165, 233, 0.34), rgba(168, 85, 247, 0.34), rgba(251, 191, 36, 0.28))',
        text: '#ecfeff',
      };
    case 'SSR':
      return {
        border: '#fbbf24',
        bg: 'linear-gradient(135deg, rgba(245, 158, 11, 0.32), rgba(234, 179, 8, 0.22))',
        text: '#fef08a',
      };
    case 'SR':
      return {
        border: '#c084fc',
        bg: 'linear-gradient(135deg, rgba(147, 51, 234, 0.3), rgba(99, 102, 241, 0.24))',
        text: '#f3e8ff',
      };
    case 'R':
      return {
        border: '#34d399',
        bg: 'linear-gradient(135deg, rgba(16, 185, 129, 0.26), rgba(6, 182, 212, 0.24))',
        text: '#d1fae5',
      };
    case 'N':
      return {
        border: '#7dd3fc',
        bg: 'rgba(15, 37, 64, 0.82)',
        text: '#e0f2fe',
      };
  }
}

const FONT_FAMILY =
  "'Hiragino Kaku Gothic ProN', 'Yu Gothic UI', 'Noto Sans JP', system-ui, -apple-system, sans-serif";
const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const STICK_MAX_RADIUS_PX = 44;
const STICK_DEADZONE = 0.06;

const HUD_KEYFRAMES_CSS = `
@keyframes zf2NovaPulse {
  0%, 100% { transform: scale(1); box-shadow: 0 0 24px rgba(251, 191, 36, 0.8), 0 0 44px rgba(245, 158, 11, 0.48); }
  50% { transform: scale(1.07); box-shadow: 0 0 38px rgba(253, 224, 71, 1), 0 0 60px rgba(56, 246, 255, 0.72); }
}
@keyframes zf2ReversalPop {
  0% { opacity: 0; transform: translate(-50%, 12px) scale(0.84); }
  18% { opacity: 1; transform: translate(-50%, 0px) scale(1.06); }
  32% { opacity: 1; transform: translate(-50%, 0px) scale(1); }
  85% { opacity: 1; transform: translate(-50%, -4px) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -14px) scale(0.96); }
}
@keyframes zf2WindowBlink {
  0%, 100% { transform: scale(1.02); box-shadow: 0 0 24px rgba(253, 224, 71, 0.95), 0 0 42px rgba(56, 246, 255, 0.85); }
  50% { transform: scale(1.08); box-shadow: 0 0 36px rgba(56, 246, 255, 1), 0 0 58px rgba(253, 224, 71, 0.95); }
}
@keyframes zf2CalloutIn {
  0% { opacity: 0; transform: translate(-50%, -8px) scale(0.96); }
  100% { opacity: 1; transform: translate(-50%, 0px) scale(1); }
}
@keyframes zf2NovaCutin {
  0% { opacity: 0; transform: translate(-50%, -6px) scaleX(0.35) scaleY(0.85); }
  14% { opacity: 1; transform: translate(-50%, 0px) scaleX(1.03) scaleY(1.02); }
  26% { opacity: 1; transform: translate(-50%, 0px) scaleX(1) scaleY(1); }
  82% { opacity: 1; transform: translate(-50%, 0px) scaleX(1) scaleY(1); }
  100% { opacity: 0; transform: translate(-50%, -8px) scaleX(1.06) scaleY(0.86); }
}
@keyframes zf2BossBreakFlash {
  0%, 100% { filter: brightness(1); box-shadow: 0 0 18px rgba(56, 246, 255, 0.85), 0 0 28px rgba(253, 224, 71, 0.55); }
  50% { filter: brightness(1.24); box-shadow: 0 0 28px rgba(253, 224, 71, 0.98), 0 0 42px rgba(56, 246, 255, 0.85); }
}
@keyframes zf2BossWarnPulse {
  0%, 100% { box-shadow: 0 0 28px rgba(239, 68, 68, 0.65), inset 0 0 20px rgba(251, 146, 60, 0.25); }
  50% { box-shadow: 0 0 48px rgba(249, 115, 22, 0.92), inset 0 0 32px rgba(254, 215, 170, 0.36); }
}
@keyframes zfDiveRingIn {
  0% { transform: translate(-50%, -50%) scale(2.8); opacity: 0; }
  35% { opacity: 0.92; }
  100% { transform: translate(-50%, -50%) scale(0.18); opacity: 0.1; }
}
@keyframes zfDiveGridZoom {
  0% { transform: scale(1.0); opacity: 0.55; }
  100% { transform: scale(2.6); opacity: 0.92; }
}
@keyframes zf2KacchoBubbleIn {
  0% { opacity: 0; transform: translateX(18px) scale(0.9); }
  55% { opacity: 1; transform: translateX(-3px) scale(1.03); }
  100% { opacity: 1; transform: translateX(0) scale(1); }
}
@keyframes zf2DangerPulse {
  0%, 100% { opacity: 0.58; }
  50% { opacity: 0.96; }
}
@keyframes zf2DangerBarBlink {
  0%, 100% { border-color: rgba(239, 68, 68, 0.95); box-shadow: 0 0 18px rgba(220, 38, 38, 0.55); }
  50% { border-color: rgba(254, 202, 202, 0.98); box-shadow: 0 0 28px rgba(239, 68, 68, 0.85); }
}
@keyframes zf2DamagePop {
  0% { opacity: 0; transform: translate(-50%, 6px) scale(0.8); }
  18% { opacity: 1; transform: translate(-50%, -10px) scale(1.18); }
  75% { opacity: 1; transform: translate(-50%, -28px) scale(1.0); }
  100% { opacity: 0; transform: translate(-50%, -44px) scale(0.92); }
}
@keyframes zf2VsCardIn {
  0% { opacity: 0; transform: translate(-50%, -50%) scale(0.88); }
  18% { opacity: 1; transform: translate(-50%, -50%) scale(1.03); }
  30% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  100% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
}
@keyframes zf2SpecialHitPop {
  0% { opacity: 0; transform: translate(-50%, 12px) scale(0.72); }
  16% { opacity: 1; transform: translate(-50%, -4px) scale(1.14); }
  30% { opacity: 1; transform: translate(-50%, 0px) scale(1.0); }
  80% { opacity: 1; transform: translate(-50%, -6px) scale(1.0); }
  100% { opacity: 0; transform: translate(-50%, -22px) scale(0.94); }
}
`;

function formatVrTimeMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '00:00.0';
  const totalTenths = Math.floor(ms / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
}

function getFpsColor(fps: number): string {
  if (fps >= 45) return '#34d399';
  if (fps >= 28) return '#fbbf24';
  return '#fb7185';
}

function formatShortSectorLabel(stageId: string | null, fallbackJa: string): string {
  if (stageId === 'sector02_cyber_takeshiba') return 'S-02 竹芝';
  if (stageId === 'chapter1_boss_atlas') return 'ATLAS-01';
  if (stageId === 'chapter1_lab') return 'S-01 模擬戦';
  return fallbackJa.slice(0, 10) || 'VR';
}

function getRankVisual(rank: VrCombatRank): {
  readonly bg: string;
  readonly border: string;
  readonly color: string;
  readonly shadow: string;
  readonly subtitle: string;
} {
  switch (rank) {
    case 'S':
      return {
        bg: 'linear-gradient(135deg, rgba(251, 191, 36, 0.35), rgba(34, 211, 238, 0.35))',
        border: '2px solid #fde047',
        color: '#fef08a',
        shadow: '0 0 28px rgba(250, 204, 21, 0.52), 0 0 42px rgba(34, 211, 238, 0.35)',
        subtitle: 'PERFECT LINK!',
      };
    case 'A':
      return {
        bg: 'linear-gradient(135deg, rgba(14, 165, 233, 0.34), rgba(56, 189, 248, 0.25))',
        border: '2px solid #38bdf8',
        color: '#bae6fd',
        shadow: '0 0 22px rgba(56, 189, 248, 0.42)',
        subtitle: 'GREAT WORK!',
      };
    case 'B':
      return {
        bg: 'linear-gradient(135deg, rgba(16, 185, 129, 0.3), rgba(6, 182, 212, 0.24))',
        border: '2px solid #34d399',
        color: '#a7f3d0',
        shadow: '0 0 18px rgba(52, 211, 153, 0.32)',
        subtitle: 'NICE RUN!',
      };
    case 'C':
      return {
        bg: 'rgba(51, 65, 85, 0.65)',
        border: '2px solid rgba(148, 163, 184, 0.72)',
        color: '#e2e8f0',
        shadow: '0 0 14px rgba(148, 163, 184, 0.25)',
        subtitle: 'GOOD TRY!',
      };
    case 'D':
      return {
        bg: 'rgba(120, 53, 15, 0.38)',
        border: '2px solid rgba(251, 146, 60, 0.72)',
        color: '#fed7aa',
        shadow: '0 0 14px rgba(251, 146, 60, 0.28)',
        subtitle: 'NEXT TIME!',
      };
  }
}

function KacchoFaceIcon({
  emotion,
}: {
  readonly emotion: VrBuddyCalloutEmotion;
}): ReactElement {
  const visorColor =
    emotion === 'alert'
      ? '#fb923c'
      : emotion === 'excited' || emotion === 'proud'
        ? '#fde047'
        : '#38f6ff';
  const shellStroke = emotion === 'alert' ? '#fdba74' : '#7dd3fc';

  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 36 36"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      {/* アンテナ */}
      <line
        x1="18"
        y1="3"
        x2="18"
        y2="8"
        stroke={shellStroke}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="18" cy="3" r="2.2" fill={visorColor} />
      {/* ドローン本体シェル */}
      <rect
        x="4"
        y="8"
        width="28"
        height="22"
        rx="10"
        fill="#0b1f38"
        stroke={shellStroke}
        strokeWidth="1.8"
      />
      {/* 顔バイザー */}
      <rect x="7.5" y="12" width="21" height="14" rx="6" fill="#04101f" />
      {emotion === 'excited' || emotion === 'proud' ? (
        <>
          {/* 星目 */}
          <path
            d="M13 15.2 L14 17.5 L16.4 17.8 L14.5 19.3 L15 21.7 L13 20.4 L11 21.7 L11.5 19.3 L9.6 17.8 L12 17.5 Z"
            fill={visorColor}
          />
          <path
            d="M23 15.2 L24 17.5 L26.4 17.8 L24.5 19.3 L25 21.7 L23 20.4 L21 21.7 L21.5 19.3 L19.6 17.8 L22 17.5 Z"
            fill={visorColor}
          />
        </>
      ) : emotion === 'happy' ? (
        <>
          {/* にっこり目 */}
          <path
            d="M10.5 19.5 Q13 15.5 15.5 19.5"
            fill="none"
            stroke={visorColor}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M20.5 19.5 Q23 15.5 25.5 19.5"
            fill="none"
            stroke={visorColor}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </>
      ) : emotion === 'alert' ? (
        <>
          {/* 警戒目 */}
          <path
            d="M10.5 16.5 L15.5 18.5 L10.5 20.5"
            fill="none"
            stroke={visorColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M25.5 16.5 L20.5 18.5 L25.5 20.5"
            fill="none"
            stroke={visorColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle cx="13" cy="18.8" r="2.3" fill={visorColor} />
          <circle cx="23" cy="18.8" r="2.3" fill={visorColor} />
        </>
      )}
    </svg>
  );
}

const MODAL_BACKDROP_STYLE: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1240,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px',
  background:
    'radial-gradient(circle at 50% 25%, rgba(14, 116, 144, 0.28), rgba(4, 10, 22, 0.8))',
  backdropFilter: 'blur(9px)',
  WebkitBackdropFilter: 'blur(9px)',
  fontFamily: FONT_FAMILY,
  color: '#f0f9ff',
  boxSizing: 'border-box',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  pointerEvents: 'auto',
};

const MODAL_CARD_STYLE: CSSProperties = {
  width: 'min(520px, 94vw)',
  maxHeight: '92vh',
  overflowY: 'auto',
  touchAction: 'pan-y',
  overscrollBehavior: 'contain',
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
  padding: '20px 22px',
  borderRadius: '20px',
  background:
    'linear-gradient(155deg, rgba(9, 23, 42, 0.96) 0%, rgba(5, 14, 28, 0.97) 100%)',
  border: '1.5px solid rgba(56, 189, 248, 0.56)',
  boxShadow:
    '0 24px 64px rgba(0, 8, 22, 0.78), inset 0 1px 0 rgba(186, 230, 253, 0.24)',
  boxSizing: 'border-box',
};

const PRIMARY_BTN_STYLE: CSSProperties = {
  minHeight: '50px',
  padding: '12px 18px',
  borderRadius: '14px',
  border: '1.5px solid rgba(125, 211, 252, 0.95)',
  background:
    'linear-gradient(135deg, rgba(14, 165, 233, 0.96), rgba(6, 182, 212, 0.96))',
  color: '#031222',
  fontWeight: 900,
  fontSize: '15.5px',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
  boxShadow: '0 6px 22px rgba(14, 165, 233, 0.38)',
};

const SECONDARY_BTN_STYLE: CSSProperties = {
  minHeight: '46px',
  padding: '10px 16px',
  borderRadius: '13px',
  border: '1px solid rgba(125, 211, 252, 0.44)',
  background: 'rgba(15, 37, 64, 0.86)',
  color: '#e0f2fe',
  fontWeight: 800,
  fontSize: '14px',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
};

const AMBER_BTN_STYLE: CSSProperties = {
  minHeight: '46px',
  padding: '10px 16px',
  borderRadius: '13px',
  border: '1.5px solid rgba(251, 191, 36, 0.8)',
  background:
    'linear-gradient(135deg, rgba(245, 158, 11, 0.26), rgba(217, 119, 6, 0.34))',
  color: '#fef3c7',
  fontWeight: 800,
  fontSize: '14px',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
};

const DANGER_BTN_STYLE: CSSProperties = {
  minHeight: '46px',
  padding: '10px 16px',
  borderRadius: '13px',
  border: '1px solid rgba(251, 113, 133, 0.64)',
  background: 'rgba(136, 19, 55, 0.36)',
  color: '#ffe4e6',
  fontWeight: 800,
  fontSize: '14px',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
};

/**
 * PHASE 7-ZF2: VR ステージ戦闘専用マルチタッチ HUD ＆ リッチリザルト UI。
 * - iPad 横画面（1024×768）での左手移動スティック＋右手視点ドラッグ＋親指アクション同時入力を完全分離。
 * - pointercancel / blur / visibilitychange / 回転 / ポーズ / 退場 / アンマウント時に全押下を 100% 即時解除。
 */
export function VrCombatHud(props: VrCombatHudProps): ReactElement | null {
  const {
    hud,
    fps,
    diverProfile,
    lastProgression,
    lastCombatReward,
    onMoveInput,
    onLookDelta,
    onPulseFireChange,
    onDodgePress,
    onZeroNovaPress,
    onActivateTerminal,
    onTogglePause,
    onToggleLowStimulus,
    onSkipTutorial,
    onStartMainBattleFromTutorial,
    onSkipDiveComms,
    onSkipVsCard,
    onSelectEvolution,
    onRestartStage,
    onAbortStage,
    onReturnToLobby,
    onExitToCity,
  } = props;

  const evolutionModalOpen =
    hud.phase === 'stage' &&
    hud.pendingEvolutionChoices !== null &&
    hud.pendingEvolutionChoices.length > 0;
  const isOverlayPaused = hud.isPaused || evolutionModalOpen;

  // マルチタッチ専用ポインタID分離追跡（押しっぱなし残留ゼロ保証）
  const stickZoneRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const stickCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookPointerIdRef = useRef<number | null>(null);
  const lookLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const firePointerIdRef = useRef<number | null>(null);
  const keyboardFireHeldRef = useRef<boolean>(false);

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [stickActive, setStickActive] = useState(false);

  // 最新コールバック参照（グローバルリスナーやアンマウント時にも安全）
  const callbacksRef = useRef({
    onMoveInput,
    onLookDelta,
    onPulseFireChange,
    onDodgePress,
    onZeroNovaPress,
    onActivateTerminal,
    onTogglePause,
  });
  callbacksRef.current = {
    onMoveInput,
    onLookDelta,
    onPulseFireChange,
    onDodgePress,
    onZeroNovaPress,
    onActivateTerminal,
    onTogglePause,
  };

  const releaseAllInputs = useCallback(() => {
    const hadStick = stickPointerIdRef.current !== null;
    stickPointerIdRef.current = null;
    lookPointerIdRef.current = null;
    const hadFire =
      firePointerIdRef.current !== null || keyboardFireHeldRef.current;
    firePointerIdRef.current = null;
    keyboardFireHeldRef.current = false;

    setStickActive(false);
    setKnobOffset({ x: 0, y: 0 });

    if (hadStick) {
      callbacksRef.current.onMoveInput(0, 0);
    }
    if (hadFire) {
      callbacksRef.current.onPulseFireChange(false);
    }
  }, []);

  // ポーズ・進化選択・フェーズ変化・アンマウント時に全入力を 100% 解除
  useEffect(() => {
    if (hud.phase !== 'stage' || isOverlayPaused) {
      releaseAllInputs();
    }
  }, [hud.phase, isOverlayPaused, releaseAllInputs]);

  useEffect(() => {
    const onBlur = () => releaseAllInputs();
    const onVisibility = () => {
      if (document.hidden) {
        releaseAllInputs();
      }
    };
    const onResizeOrOrient = () => {
      releaseAllInputs();
      window.scrollTo(0, 0);
    };

    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('orientationchange', onResizeOrOrient);
    window.addEventListener('resize', onResizeOrOrient);

    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('orientationchange', onResizeOrOrient);
      window.removeEventListener('resize', onResizeOrOrient);
      releaseAllInputs();
    };
  }, [releaseAllInputs]);

  // PC キーボード補助（WASD移動は既存 InputManager と完全両立）
  const hudFlagsRef = useRef({
    phase: hud.phase,
    isOverlayPaused,
    nearbyTerminal: hud.nearbyTerminal,
    terminalAvailable: hud.terminalAvailable,
  });
  hudFlagsRef.current = {
    phase: hud.phase,
    isOverlayPaused,
    nearbyTerminal: hud.nearbyTerminal,
    terminalAvailable: hud.terminalAvailable,
  };

  useEffect(() => {
    if (hud.phase !== 'stage') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const flags = hudFlagsRef.current;
      if (flags.phase !== 'stage' || flags.isOverlayPaused) return;

      if (
        (e.code === 'Space' ||
          e.code === 'ShiftLeft' ||
          e.code === 'ShiftRight') &&
        !e.repeat
      ) {
        e.preventDefault();
        callbacksRef.current.onDodgePress();
        return;
      }

      if (e.code === 'KeyJ' && !e.repeat) {
        e.preventDefault();
        keyboardFireHeldRef.current = true;
        callbacksRef.current.onPulseFireChange(true);
        return;
      }

      if (e.code === 'KeyQ' && !e.repeat) {
        e.preventDefault();
        callbacksRef.current.onZeroNovaPress();
        return;
      }

      if ((e.code === 'KeyE' || e.code === 'KeyF') && !e.repeat) {
        if (flags.nearbyTerminal && flags.terminalAvailable) {
          e.preventDefault();
          callbacksRef.current.onActivateTerminal();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyJ' && keyboardFireHeldRef.current) {
        keyboardFireHeldRef.current = false;
        if (firePointerIdRef.current === null) {
          callbacksRef.current.onPulseFireChange(false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [hud.phase]);

  const showStageHud = hud.phase === 'stage';
  const showResultModal = hud.phase === 'result' && hud.combatResult !== null;

  if (!showStageHud && !showResultModal) {
    return null;
  }

  const stopPointerProp = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
  };
  const stopTouchProp = (e: ReactTouchEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  // --- 左下仮想ジョイスティック制御 ---
  const updateStickFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - stickCenterRef.current.x;
    const dy = clientY - stickCenterRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, STICK_MAX_RADIUS_PX);
    const nx = dist > 1e-4 ? (dx / dist) * clampedDist : 0;
    const ny = dist > 1e-4 ? (dy / dist) * clampedDist : 0;

    setKnobOffset({ x: nx, y: ny });

    const normMag = clampedDist / STICK_MAX_RADIUS_PX;
    if (normMag < STICK_DEADZONE) {
      onMoveInput(0, 0);
    } else {
      const scaled = (normMag - STICK_DEADZONE) / (1 - STICK_DEADZONE);
      const outX = (nx / clampedDist) * scaled;
      // 画面上方向(-Y)が前進(+1)
      const outY = (-ny / clampedDist) * scaled;
      onMoveInput(outX, outY);
    }
  };

  const handleStickDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isOverlayPaused || stickPointerIdRef.current !== null) return;
    const el = stickZoneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    stickCenterRef.current = {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
    stickPointerIdRef.current = e.pointerId;
    setStickActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safari 一部状況での pointerCapture 例外を安全吸収
    }
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    stickPointerIdRef.current = null;
    setStickActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onMoveInput(0, 0);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  // --- 右側・空き領域ドラッグ視点回転 ---
  const handleLookDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isOverlayPaused) return;
    if (lookPointerIdRef.current !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    lookPointerIdRef.current = e.pointerId;
    lookLastPosRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleLookMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - lookLastPosRef.current.x;
    const dy = e.clientY - lookLastPosRef.current.y;
    lookLastPosRef.current = { x: e.clientX, y: e.clientY };
    if (dx !== 0 || dy !== 0) {
      onLookDelta(dx, dy);
    }
  };

  const handleLookEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    lookPointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  // --- パルス連射ボタン ---
  const handleFireDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isOverlayPaused) return;
    firePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    onPulseFireChange(true);
  };

  const handleFireEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (firePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    firePointerIdRef.current = null;
    if (!keyboardFireHeldRef.current) {
      onPulseFireChange(false);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  // --- 各種ゲージ・進捗算出 ---
  const shieldPct =
    hud.maxShield > 0
      ? Math.max(0, Math.min(100, (hud.shield / hud.maxShield) * 100))
      : 0;
  const isLowShield =
    hud.isLowShieldDanger ||
    hud.shield <= VR_COMBAT_CONSTANTS.PLAYER_LOW_SHIELD_THRESHOLD;
  const energyPct =
    hud.maxEnergy > 0
      ? Math.max(0, Math.min(100, (hud.energy / hud.maxEnergy) * 100))
      : 0;

  const dodgeCdRatio =
    hud.dodgeCooldownTotalSec > 0
      ? Math.max(
          0,
          Math.min(1, hud.dodgeCooldownRemainingSec / hud.dodgeCooldownTotalSec),
        )
      : 0;
  const dodgeReady = dodgeCdRatio <= 0.001;
  const dodgeRingCircumference = 2 * Math.PI * 33;
  const dodgeRingOffset = dodgeRingCircumference * (1 - dodgeCdRatio);

  const novaRingCircumference = 2 * Math.PI * 35;
  const novaRingOffset = novaRingCircumference * (1 - energyPct / 100);

  const comboTimeRatio = Math.max(
    0,
    Math.min(
      1,
      hud.comboRemainingSec / VR_COMBAT_CONSTANTS.REVERSAL_COMBO_WINDOW_SEC,
    ),
  );
  const showComboBadge = hud.comboMultiplier > 1.001 || hud.comboRemainingSec > 0;
  const isTutorialActive = hud.tutorial.active;
  const isTutorialInFreePractice =
    isTutorialActive && hud.tutorial.inFreePractice;
  const isTutorialBasicDone =
    isTutorialActive &&
    (hud.tutorial.basicTasksCompleted || hud.tutorial.inFreePractice);
  const showTutorialReadyBanner = hud.tutorial.showReadyBanner;
  const startMainBattleHandler = onStartMainBattleFromTutorial ?? onSkipTutorial;
  const showStartMainBattleButton =
    isTutorialActive &&
    !hud.isPaused &&
    typeof startMainBattleHandler === 'function';
  const showTutorialSkipButton =
    isTutorialActive &&
    !isTutorialInFreePractice &&
    !hud.isPaused &&
    typeof onSkipTutorial === 'function';
  const isBossStage = hud.stageId === 'chapter1_boss_atlas';
  const waveTag = isTutorialActive
    ? 'TUTORIAL'
    : hud.stageId === 'practice_abstract'
      ? 'STEP'
      : isBossStage
        ? 'BOSS'
        : 'WAVE';
  const waveBadgeLabel = isTutorialInFreePractice
    ? 'FREE PRACTICE'
    : isTutorialActive
      ? `${waveTag} ${hud.tutorial.stepNumber}/${hud.tutorial.totalSteps}`
      : showTutorialReadyBanner
        ? 'READY'
        : isBossStage
          ? hud.boss?.phase === 2
            ? 'BOSS // PHASE 2'
            : 'BOSS BATTLE'
          : `${waveTag} ${hud.waveIndex}/${hud.totalWaves}`;

  const result = hud.combatResult;

  return (
    <>
      <style>{HUD_KEYFRAMES_CSS}</style>

      {/* ================================================================= */}
      {/* 1. VR ステージ戦闘 HUD（phase === 'stage'）                        */}
      {/* ================================================================= */}
      {showStageHud && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1170,
            pointerEvents: 'none',
            fontFamily: FONT_FAMILY,
            color: '#f0f9ff',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            WebkitTouchCallout: 'none',
            touchAction: 'none',
          }}
        >
          {/* 残シールド 35% 以下：外周のみゆっくり脈動する深紅危機警告ビネット（中央視界完全クリア） */}
          {hud.isLowShieldDanger && !isOverlayPaused && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                zIndex: 1,
                boxShadow: hud.lowStimulus
                  ? 'inset 0 0 46px rgba(153, 27, 27, 0.42)'
                  : `inset 0 0 ${78 + Math.round(hud.lowShieldSeverity01 * 48)}px rgba(220, 38, 38, ${
                      0.42 + hud.lowShieldSeverity01 * 0.28
                    })`,
                background: hud.lowStimulus
                  ? 'radial-gradient(circle at 50% 50%, transparent 68%, rgba(127, 29, 29, 0.16) 100%)'
                  : `radial-gradient(circle at 50% 50%, transparent 62%, rgba(185, 28, 28, ${
                      0.2 + hud.lowShieldSeverity01 * 0.18
                    }) 100%)`,
                animation: hud.lowStimulus
                  ? 'none'
                  : 'zf2DangerPulse 1.6s ease-in-out infinite',
              }}
            />
          )}

          {/* 被弾瞬間：画面四隅の鋭い深紅ビネット衝撃フラッシュ（0.34s・低刺激時は穏やかな暗赤枠） */}
          {hud.hitFlash01 > 0.01 && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                zIndex: 2,
                boxShadow: hud.lowStimulus
                  ? `inset 0 0 60px rgba(153, 27, 27, ${hud.hitFlash01 * 0.44})`
                  : `inset 0 0 132px rgba(220, 38, 38, ${hud.hitFlash01 * 0.78})`,
                background: hud.lowStimulus
                  ? `radial-gradient(circle at 50% 50%, transparent 60%, rgba(127, 29, 29, ${hud.hitFlash01 * 0.2}) 100%)`
                  : `radial-gradient(circle at 50% 50%, transparent 48%, rgba(239, 68, 68, ${hud.hitFlash01 * 0.36}) 100%)`,
              }}
            />
          )}

          {/* 被弾ダメージ数値ポップ（例：-18） */}
          {hud.damagePopup !== null && !isOverlayPaused && (
            <div
              key={`dmg-pop-${hud.damagePopup.seq}`}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: '50%',
                top: '56%',
                transform: 'translate(-50%, 0)',
                zIndex: 7,
                pointerEvents: 'none',
                fontFamily: MONO_FONT,
                fontSize: hud.damagePopup.heavy ? '32px' : '24px',
                fontWeight: 900,
                letterSpacing: '0.02em',
                color: hud.damagePopup.heavy ? '#fecaca' : '#fed7aa',
                textShadow: hud.damagePopup.heavy
                  ? '0 0 18px rgba(220, 38, 38, 0.96), 0 3px 8px rgba(0, 0, 0, 0.9)'
                  : '0 0 12px rgba(234, 88, 12, 0.9), 0 2px 6px rgba(0, 0, 0, 0.85)',
                animation: hud.lowStimulus
                  ? 'none'
                  : 'zf2DamagePop 0.62s ease-out forwards',
              }}
            >
              -{hud.damagePopup.damage}
            </div>
          )}

          {/* 必殺技ヒット数ポップアップ（例：⚡ FLASH SLASH ×5 HIT!!） */}
          {hud.specialHitPopup !== null && !isOverlayPaused && (
            <div
              key={`sp-hit-${hud.specialHitPopup.seq}`}
              aria-live="polite"
              style={{
                position: 'absolute',
                left: '50%',
                top: '31%',
                transform: 'translate(-50%, 0)',
                zIndex: 9,
                pointerEvents: 'none',
                padding: '6px 18px',
                borderRadius: '999px',
                background:
                  'linear-gradient(135deg, rgba(6, 26, 52, 0.92), rgba(14, 116, 144, 0.88))',
                border: '2px solid #fde047',
                boxShadow: hud.lowStimulus
                  ? '0 6px 18px rgba(0, 10, 26, 0.5)'
                  : '0 0 28px rgba(56, 246, 255, 0.85), 0 0 42px rgba(253, 224, 71, 0.45)',
                fontFamily: MONO_FONT,
                fontSize: 'clamp(16px, 2.3vw, 22px)',
                fontWeight: 900,
                letterSpacing: '0.08em',
                color: '#fef9c3',
                whiteSpace: 'nowrap',
                textShadow: '0 0 14px rgba(56, 246, 255, 0.88)',
                animation: hud.lowStimulus
                  ? 'none'
                  : 'zf2SpecialHitPop 1.05s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              }}
            >
              {hud.specialHitPopup.labelJa}
            </div>
          )}

          {/* PR #9: 建造物・外壁パネル破壊通知ポップ（操作ボタン＆中央照準に被らない上部配置） */}
          {hud.destructionPopup !== null && !isOverlayPaused && (
            <div
              key={`dest-pop-${hud.destructionPopup.seq}`}
              aria-live="polite"
              style={{
                position: 'absolute',
                left: '50%',
                top: '23%',
                transform: 'translate(-50%, 0)',
                zIndex: 8,
                pointerEvents: 'none',
                padding: '5px 15px',
                borderRadius: '999px',
                background: hud.destructionPopup.isFacadePanel
                  ? 'linear-gradient(135deg, rgba(46, 16, 101, 0.90), rgba(14, 116, 144, 0.86))'
                  : 'linear-gradient(135deg, rgba(120, 53, 15, 0.92), rgba(15, 23, 42, 0.88))',
                border: hud.destructionPopup.isFacadePanel
                  ? '1.5px solid #e879f9'
                  : '1.5px solid #fbbf24',
                boxShadow: hud.lowStimulus
                  ? '0 4px 12px rgba(0, 10, 26, 0.45)'
                  : hud.destructionPopup.isFacadePanel
                    ? '0 0 18px rgba(232, 121, 249, 0.65), 0 0 28px rgba(56, 246, 255, 0.35)'
                    : '0 0 18px rgba(251, 191, 36, 0.65), 0 0 26px rgba(249, 115, 22, 0.38)',
                fontFamily: MONO_FONT,
                fontSize: 'clamp(13px, 1.8vw, 17px)',
                fontWeight: 900,
                letterSpacing: '0.06em',
                color: '#fef9c3',
                whiteSpace: 'nowrap',
                textShadow: '0 2px 6px rgba(0, 0, 0, 0.85)',
                animation: hud.lowStimulus
                  ? 'none'
                  : 'zf2SpecialHitPop 1.05s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              }}
            >
              {hud.destructionPopup.labelJa}
            </div>
          )}

          {/* ZERO NOVA 発動瞬間フラッシュ */}
          {hud.novaFlash01 > 0.01 && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                background: `radial-gradient(circle at 50% 50%, rgba(186, 250, 255, ${
                  hud.novaFlash01 * (hud.lowStimulus ? 0.16 : 0.34)
                }) 0%, rgba(14, 165, 233, ${
                  hud.novaFlash01 * (hud.lowStimulus ? 0.08 : 0.2)
                }) 55%, transparent 100%)`,
              }}
            />
          )}

          {/* 必殺技 発動カットイン帯（約 0.75 秒・操作完全無阻害 pointer-events: none） */}
          {hud.novaCutinRemainingSec > 0.01 && !isOverlayPaused && (() => {
            const cutinRatio = Math.max(
              0,
              Math.min(
                1,
                hud.novaCutinRemainingSec /
                  VR_COMBAT_CONSTANTS.ZERO_NOVA_CUTIN_DURATION_SEC,
              ),
            );
            const cutinFadeOpacity =
              cutinRatio < 0.2 ? Math.max(0, cutinRatio / 0.2) : 1;
            return (
              <div
                key={`nova-cutin-${hud.novaCutinSeq}`}
                aria-live="assertive"
                style={{
                  position: 'absolute',
                  top: '21%',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 8,
                  pointerEvents: 'none',
                  width: 'min(640px, 90vw)',
                  padding: '10px 26px 9px',
                  borderRadius: '14px',
                  background:
                    'linear-gradient(90deg, rgba(6, 28, 52, 0.12) 0%, rgba(6, 46, 78, 0.92) 18%, rgba(14, 116, 144, 0.96) 50%, rgba(6, 46, 78, 0.92) 82%, rgba(6, 28, 52, 0.12) 100%)',
                  borderTop: '2.5px solid #ecfeff',
                  borderBottom: '2.5px solid #38f6ff',
                  boxShadow: hud.lowStimulus
                    ? '0 8px 24px rgba(0, 14, 30, 0.55)'
                    : '0 0 38px rgba(56, 246, 255, 0.85), 0 0 68px rgba(186, 250, 255, 0.42), inset 0 0 22px rgba(255, 255, 255, 0.3)',
                  textAlign: 'center',
                  opacity: cutinFadeOpacity,
                  animation: hud.lowStimulus
                    ? 'none'
                    : `zf2NovaCutin ${VR_COMBAT_CONSTANTS.ZERO_NOVA_CUTIN_DURATION_SEC}s cubic-bezier(0.16, 1, 0.3, 1) forwards`,
                }}
              >
                <div
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: 'clamp(19px, 2.7vw, 26px)',
                    fontWeight: 900,
                    letterSpacing: '0.14em',
                    color: '#ffffff',
                    textShadow: hud.lowStimulus
                      ? '0 2px 8px rgba(3, 18, 34, 0.85)'
                      : '0 0 14px rgba(56, 246, 255, 0.98), 0 0 28px rgba(255, 255, 255, 0.85)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatSpecialCutinHeadline(hud.activeSpecialMoveId)}
                </div>
                <div
                  style={{
                    marginTop: '3px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    fontSize: '11.5px',
                    fontWeight: 900,
                    color: '#cffafe',
                    letterSpacing: '0.06em',
                  }}
                >
                  <span>必殺技発動 — {hud.activeSpecialMoveLabelJa}</span>
                  <span
                    style={{
                      fontFamily: MONO_FONT,
                      color: '#fef08a',
                      fontSize: '11px',
                    }}
                  >
                    ENERGY 100% → 0%
                  </span>
                </div>
                {/* エネルギー全消費バー演出 */}
                <div
                  style={{
                    margin: '6px auto 0',
                    width: '74%',
                    height: '5px',
                    borderRadius: '999px',
                    background: 'rgba(2, 12, 26, 0.72)',
                    border: '1px solid rgba(186, 250, 255, 0.55)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.round(cutinRatio * 100)}%`,
                      height: '100%',
                      borderRadius: '999px',
                      background:
                        'linear-gradient(90deg, #ffffff 0%, #38f6ff 60%, #fde047 100%)',
                    }}
                  />
                </div>
              </div>
            );
          })()}

          {/* PHASE 7-ZF3 PR #4: ボス登場 3秒帯演出（操作を塞がない pointer-events: none） */}
          {hud.boss !== null &&
            hud.boss.active &&
            hud.boss.introBannerRemainingSec > 0.01 &&
            !isOverlayPaused && (() => {
              const introOpacity =
                hud.boss.introBannerRemainingSec < 0.35
                  ? Math.max(0, hud.boss.introBannerRemainingSec / 0.35)
                  : 1;
              return (
                <div
                  aria-live="assertive"
                  style={{
                    position: 'absolute',
                    top: '27%',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 9,
                    pointerEvents: 'none',
                    width: 'min(680px, 92vw)',
                    padding: '12px 24px 11px',
                    borderRadius: '14px',
                    background:
                      hud.boss.variantId === 'atlas_01_overclock'
                        ? 'linear-gradient(90deg, rgba(46, 16, 101, 0.16) 0%, rgba(88, 28, 135, 0.94) 18%, rgba(14, 116, 144, 0.94) 50%, rgba(88, 28, 135, 0.94) 82%, rgba(46, 16, 101, 0.16) 100%)'
                        : 'linear-gradient(90deg, rgba(69, 10, 10, 0.14) 0%, rgba(127, 29, 29, 0.92) 16%, rgba(154, 52, 18, 0.95) 50%, rgba(127, 29, 29, 0.92) 84%, rgba(69, 10, 10, 0.14) 100%)',
                    borderTop:
                      hud.boss.variantId === 'atlas_01_overclock'
                        ? '2.5px solid #a5f3fc'
                        : '2.5px solid #fed7aa',
                    borderBottom:
                      hud.boss.variantId === 'atlas_01_overclock'
                        ? '2.5px solid #e879f9'
                        : '2.5px solid #fb923c',
                    textAlign: 'center',
                    opacity: introOpacity,
                    animation: hud.lowStimulus
                      ? 'none'
                      : 'zf2BossWarnPulse 0.85s ease-in-out infinite',
                  }}
                >
                  <div
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize: 'clamp(17px, 2.5vw, 25px)',
                      fontWeight: 900,
                      letterSpacing: '0.12em',
                      color:
                        hud.boss.variantId === 'atlas_01_overclock'
                          ? '#ecfeff'
                          : '#fff7ed',
                      textShadow: hud.lowStimulus
                        ? '0 2px 8px rgba(40, 8, 8, 0.88)'
                        : hud.boss.variantId === 'atlas_01_overclock'
                          ? '0 0 18px rgba(56, 246, 255, 0.95), 0 0 28px rgba(217, 70, 239, 0.85)'
                          : '0 0 16px rgba(251, 146, 60, 0.96), 0 0 28px rgba(239, 68, 68, 0.82)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {hud.boss.warningBannerTitle ??
                      '⚠ WARNING // GUARDIAN UNIT : ATLAS-01'}
                  </div>
                  <div
                    style={{
                      marginTop: '4px',
                      fontSize: '12px',
                      fontWeight: 900,
                      letterSpacing: '0.08em',
                      color:
                        hud.boss.variantId === 'atlas_01_overclock'
                          ? '#f5d0fe'
                          : '#fed7aa',
                    }}
                  >
                    {hud.boss.warningBannerSubtitle ??
                      'SECTOR-01 DEEP REACTOR // 四脚重装甲機 起動確認 — 反転＆必殺技で装甲を砕け！'}
                  </div>
                </div>
              );
            })()}

          {/* 反転成功 画面端シアンホワイト一瞬フラッシュ */}
          {hud.reversalFlash01 > 0.01 && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                boxShadow: `inset 0 0 ${hud.lowStimulus ? 56 : 115}px rgba(165, 243, 252, ${
                  hud.reversalFlash01 * (hud.lowStimulus ? 0.42 : 0.78)
                })`,
                background: `radial-gradient(circle at 50% 50%, transparent 58%, rgba(56, 246, 255, ${
                  hud.reversalFlash01 * (hud.lowStimulus ? 0.16 : 0.32)
                }) 100%)`,
              }}
            />
          )}

          {/* 空き領域ドラッグ視点回転レイヤー（ボタン・スティックより背面に配置） */}
          {!isOverlayPaused && (
            <div
              aria-label="してん そうさ エリア"
              data-game-touch-control="true"
              onPointerDown={handleLookDown}
              onPointerMove={handleLookMove}
              onPointerUp={handleLookEnd}
              onPointerCancel={handleLookEnd}
              onLostPointerCapture={handleLookEnd}
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'auto',
                touchAction: 'none',
                userSelect: 'none',
                WebkitUserSelect: 'none',
                WebkitTouchCallout: 'none',
                zIndex: 1,
              }}
            />
          )}

          {/* 中央クロスヘア ＆ 3D ターゲット投影ロックオンレティクル */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              zIndex: 2,
            }}
          >
            {/* 常時表示の控えめ中央クロスヘア */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                width: '26px',
                height: '26px',
                opacity: hud.lockOnTarget ? 0.35 : 0.58,
              }}
            >
              <svg width="26" height="26" viewBox="0 0 26 26">
                <circle
                  cx="13"
                  cy="13"
                  r="9"
                  fill="none"
                  stroke="#7dd3fc"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
                <circle cx="13" cy="13" r="1.8" fill="#e0f2fe" />
              </svg>
            </div>

            {/* 3D ロックオンレティクル */}
            {hud.lockOnTarget !== null && (
              <div
                style={{
                  position: 'absolute',
                  left: `${hud.lockOnTarget.screenX01 * 100}%`,
                  top: `${hud.lockOnTarget.screenY01 * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  width: '74px',
                  height: '74px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="74" height="74" viewBox="0 0 74 74">
                  {/* サイバーダイヤモンド照準 */}
                  <polygon
                    points="37,6 68,37 37,68 6,37"
                    fill="none"
                    stroke={
                      hud.lockOnTarget.isStunned ? '#fde047' : '#38f6ff'
                    }
                    strokeWidth="2.2"
                    strokeDasharray="10 6"
                  />
                  {/* HP ミニアーク背景 */}
                  <circle
                    cx="37"
                    cy="37"
                    r="24"
                    fill="none"
                    stroke="rgba(15, 23, 42, 0.72)"
                    strokeWidth="4"
                  />
                  {/* HP ミニアーク残量 */}
                  <circle
                    cx="37"
                    cy="37"
                    r="24"
                    fill="none"
                    stroke={
                      hud.lockOnTarget.isStunned
                        ? '#fde047'
                        : hud.lockOnTarget.hp01 > 0.35
                          ? '#22d3ee'
                          : '#fb923c'
                    }
                    strokeWidth="3.6"
                    strokeLinecap="round"
                    strokeDasharray={`${2 * Math.PI * 24}`}
                    strokeDashoffset={`${
                      2 * Math.PI * 24 * (1 - hud.lockOnTarget.hp01)
                    }`}
                    transform="rotate(-90 37 37)"
                  />
                  <circle cx="37" cy="37" r="2.6" fill="#ffffff" />
                </svg>
                <div
                  style={{
                    position: 'absolute',
                    bottom: '-15px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    whiteSpace: 'nowrap',
                    padding: '1px 7px',
                    borderRadius: '999px',
                    background: 'rgba(4, 15, 30, 0.85)',
                    border: `1px solid ${
                      hud.lockOnTarget.isStunned
                        ? 'rgba(253, 224, 71, 0.85)'
                        : 'rgba(56, 246, 255, 0.7)'
                    }`,
                    fontSize: '10.5px',
                    fontWeight: 900,
                    fontFamily: MONO_FONT,
                    color: hud.lockOnTarget.isStunned ? '#fef08a' : '#cffafe',
                  }}
                >
                  {hud.lockOnTarget.isStunned
                    ? '⚡ STUN'
                    : `LOCK ${hud.lockOnTarget.distanceM.toFixed(0)}m`}
                </div>
              </div>
            )}
          </div>

          {/* 上部左: PR #8 超スリム2段コンパクトピル（3D視界を大きく解放） */}
          <div
            onPointerDown={stopPointerProp}
            onTouchStart={stopTouchProp}
            style={{
              position: 'absolute',
              top: 'max(6px, env(safe-area-inset-top))',
              left: 'max(10px, env(safe-area-inset-left))',
              zIndex: 5,
              pointerEvents: 'auto',
              maxWidth: 'min(320px, 33vw)',
              display: 'flex',
              flexDirection: 'column',
              gap: '2px',
              padding: '4px 9px',
              borderRadius: '11px',
              background: 'rgba(6, 19, 36, 0.72)',
              border: '1px solid rgba(56, 189, 248, 0.42)',
              backdropFilter: 'blur(7px)',
              WebkitBackdropFilter: 'blur(7px)',
              boxShadow: '0 4px 12px rgba(0, 10, 24, 0.32)',
            }}
          >
            {/* 1段目: FPS + SECTOR + WAVE + TIME */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  fontFamily: MONO_FONT,
                  fontVariantNumeric: 'tabular-nums',
                  fontWeight: 900,
                  fontSize: '10.5px',
                  padding: '1px 5px',
                  borderRadius: '5px',
                  background: 'rgba(2, 12, 26, 0.78)',
                  color: getFpsColor(fps),
                }}
              >
                {Math.round(fps)}FPS
              </span>
              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 800,
                  color: '#bae6fd',
                }}
              >
                {formatShortSectorLabel(hud.stageId, hud.stageTitleJa)}
              </span>
              <span
                style={{
                  padding: '0px 6px',
                  borderRadius: '999px',
                  background: 'rgba(14, 165, 233, 0.24)',
                  border: '1px solid rgba(56, 189, 248, 0.55)',
                  fontSize: '10px',
                  fontWeight: 900,
                  color: '#e0f2fe',
                  fontFamily: MONO_FONT,
                }}
              >
                {waveBadgeLabel}
              </span>
              <span
                style={{
                  marginLeft: 'auto',
                  fontFamily: MONO_FONT,
                  fontVariantNumeric: 'tabular-nums',
                  fontSize: '13.5px',
                  fontWeight: 900,
                  color: hud.isPaused ? '#fde68a' : '#f0f9ff',
                }}
              >
                {formatVrTimeMs(hud.missionTimeMs)}
              </span>
            </div>

            {/* 2段目: 1行の超簡潔な現在目標＋進化アイコン */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: '#e0f2fe',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  flex: 1,
                  minWidth: 0,
                }}
              >
                {hud.waveObjectiveJa || 'ターゲット鎮圧'}
              </span>
              {hud.activeEvolutions.length > 0 && (
                <span
                  aria-label="獲得進化"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '2px',
                    flexShrink: 0,
                    fontSize: '10.5px',
                  }}
                >
                  {hud.activeEvolutions.map((evo) => (
                    <span
                      key={evo.id}
                      title={evo.shortNameJa}
                      style={{
                        padding: '0 3px',
                        borderRadius: '4px',
                        background: 'rgba(250, 204, 21, 0.2)',
                        border: '1px solid rgba(253, 224, 71, 0.55)',
                      }}
                    >
                      {evo.icon}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </div>

          {/* 上部中央: PR #8 超スリム統合スタック（シールド⚠DANGER・エネルギー・BLAZE・リレー・ボスHP/ARMOR） */}
          <div
            style={{
              position: 'absolute',
              top: 'max(6px, env(safe-area-inset-top))',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 5,
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '4px',
              maxWidth: 'min(400px, 40vw)',
              width: '100%',
            }}
          >
            {/* 自機シールド＆エネルギー（超スリム・残35%以下赤点滅 DANGER） */}
            <div
              onPointerDown={stopPointerProp}
              onTouchStart={stopTouchProp}
              style={{
                pointerEvents: 'auto',
                width: 'min(300px, 100%)',
                display: 'flex',
                flexDirection: 'column',
                gap: '3px',
                padding: '5px 10px',
                borderRadius: '11px',
                background: hud.isLowShieldDanger
                  ? 'rgba(56, 8, 12, 0.86)'
                  : 'rgba(6, 19, 36, 0.74)',
                border: hud.isLowShieldDanger
                  ? '1.5px solid rgba(239, 68, 68, 0.96)'
                  : isLowShield
                    ? '1.5px solid rgba(251, 146, 60, 0.88)'
                    : '1px solid rgba(56, 189, 248, 0.45)',
                backdropFilter: 'blur(7px)',
                WebkitBackdropFilter: 'blur(7px)',
                boxShadow: hud.isLowShieldDanger
                  ? '0 0 18px rgba(220, 38, 38, 0.56)'
                  : '0 4px 12px rgba(0, 10, 24, 0.34)',
                animation:
                  hud.isLowShieldDanger && !hud.lowStimulus && !isOverlayPaused
                    ? 'zf2DangerBarBlink 0.75s ease-in-out infinite'
                    : 'none',
              }}
            >
              {/* シールドゲージ */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '10.5px',
                    fontWeight: 900,
                    lineHeight: 1.1,
                  }}
                >
                  <span
                    style={{
                      color: hud.isLowShieldDanger
                        ? '#fecaca'
                        : isLowShield
                          ? '#fdba74'
                          : '#a7f3d0',
                      letterSpacing: hud.isLowShieldDanger ? '0.06em' : '0',
                    }}
                  >
                    {hud.isLowShieldDanger
                      ? '⚠ DANGER'
                      : isLowShield
                        ? '⚠ SHIELD'
                        : '🛡 SHIELD'}
                  </span>
                  <span
                    style={{
                      fontFamily: MONO_FONT,
                      fontVariantNumeric: 'tabular-nums',
                      color: hud.isLowShieldDanger ? '#fecaca' : '#f0f9ff',
                    }}
                  >
                    {hud.shield}/{hud.maxShield}
                  </span>
                </div>
                <div
                  style={{
                    height: '8px',
                    borderRadius: '999px',
                    background: 'rgba(15, 23, 42, 0.92)',
                    border: hud.isLowShieldDanger
                      ? '1px solid rgba(252, 165, 165, 0.72)'
                      : '1px solid rgba(148, 163, 184, 0.32)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${shieldPct}%`,
                      height: '100%',
                      borderRadius: '999px',
                      background: hud.isLowShieldDanger
                        ? 'linear-gradient(90deg, #b91c1c, #ef4444, #fca5a5)'
                        : isLowShield
                          ? 'linear-gradient(90deg, #ea580c, #fb923c)'
                          : 'linear-gradient(90deg, #10b981, #38bdf8)',
                      transition: 'width 0.1s ease-out',
                    }}
                  />
                </div>
              </div>

              {/* エネルギーゲージ（スリム・25%区切り目盛り付き） */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '10px',
                    fontWeight: 800,
                    lineHeight: 1.1,
                  }}
                >
                  <span
                    style={{
                      color: hud.isNovaReady ? '#fde047' : '#7dd3fc',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {hud.isNovaReady
                      ? `${hud.activeSpecialMoveIcon} ${hud.activeSpecialMoveLabelEn} OK!`
                      : hud.chronoPiercingReady
                        ? '⏳ 次弾 貫通2.0x!'
                        : '⚡ ENERGY'}
                  </span>
                  <span
                    style={{
                      fontFamily: MONO_FONT,
                      fontVariantNumeric: 'tabular-nums',
                      color: hud.isNovaReady ? '#fef08a' : '#e0f2fe',
                      marginLeft: '6px',
                      flexShrink: 0,
                    }}
                  >
                    {hud.energy}%
                  </span>
                </div>
                <div
                  style={{
                    position: 'relative',
                    height: '7px',
                    borderRadius: '999px',
                    background: 'rgba(15, 23, 42, 0.92)',
                    border: hud.isNovaReady
                      ? '1px solid rgba(253, 224, 71, 0.92)'
                      : '1px solid rgba(56, 189, 248, 0.4)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${energyPct}%`,
                      height: '100%',
                      borderRadius: '999px',
                      background: hud.isNovaReady
                        ? 'linear-gradient(90deg, #f59e0b, #fde047, #38f6ff)'
                        : 'linear-gradient(90deg, #0284c7, #22d3ee)',
                      transition: 'width 0.1s ease-out',
                    }}
                  />
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: '25%',
                      top: 0,
                      bottom: 0,
                      width: '1px',
                      background: 'rgba(2, 12, 26, 0.72)',
                    }}
                  />
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: 0,
                      bottom: 0,
                      width: '1px',
                      background: 'rgba(2, 12, 26, 0.72)',
                    }}
                  />
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: '75%',
                      top: 0,
                      bottom: 0,
                      width: '1px',
                      background: 'rgba(2, 12, 26, 0.72)',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* ボス専用スリム HP＆ARMOR バー（ATLAS-01戦のみ） */}
            {hud.boss !== null && hud.boss.active && (() => {
              const boss = hud.boss;
              const bossHpPct =
                boss.maxHp > 0
                  ? Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100))
                  : 0;
              const bossArmorPct =
                boss.maxArmor > 0
                  ? Math.max(
                      0,
                      Math.min(100, (boss.armor / boss.maxArmor) * 100),
                    )
                  : 0;
              const bossBreakRatio =
                boss.breakDurationSec > 0
                  ? Math.max(
                      0,
                      Math.min(
                        100,
                        (boss.breakRemainingSec / boss.breakDurationSec) * 100,
                      ),
                    )
                  : 0;
              return (
                <div
                  style={{
                    width: 'min(360px, 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '3px',
                    padding: '4px 10px 5px',
                    borderRadius: '11px',
                    background: boss.isBroken
                      ? 'linear-gradient(135deg, rgba(8, 47, 73, 0.88), rgba(113, 63, 18, 0.82))'
                      : 'linear-gradient(135deg, rgba(56, 10, 12, 0.86), rgba(24, 12, 20, 0.86))',
                    border: boss.isBroken
                      ? '1.5px solid #38f6ff'
                      : boss.phase === 2
                        ? '1.5px solid #fb923c'
                        : '1px solid rgba(248, 113, 113, 0.82)',
                    backdropFilter: 'blur(7px)',
                    WebkitBackdropFilter: 'blur(7px)',
                    boxShadow: boss.isBroken
                      ? '0 0 18px rgba(56, 246, 255, 0.45)'
                      : '0 4px 14px rgba(45, 5, 5, 0.45)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '6px',
                      fontSize: '10px',
                      fontWeight: 900,
                      lineHeight: 1.1,
                    }}
                  >
                    <span style={{ fontFamily: MONO_FONT, color: boss.isBroken ? '#ecfeff' : '#fff7ed' }}>
                      {boss.codeName}
                      {boss.phase === 2 && !boss.isBroken ? ' P2' : ''}
                    </span>
                    <span
                      style={{
                        fontFamily: MONO_FONT,
                        fontVariantNumeric: 'tabular-nums',
                        color: '#fecaca',
                      }}
                    >
                      HP {Math.ceil(boss.hp)}/{boss.maxHp}
                    </span>
                  </div>
                  <div
                    style={{
                      height: '8px',
                      borderRadius: '999px',
                      background: 'rgba(15, 10, 14, 0.94)',
                      border: '1px solid rgba(252, 165, 165, 0.5)',
                      overflow: 'hidden',
                      position: 'relative',
                    }}
                  >
                    <div
                      style={{
                        width: `${bossHpPct}%`,
                        height: '100%',
                        borderRadius: '999px',
                        background:
                          boss.phase === 2
                            ? 'linear-gradient(90deg, #b91c1c, #ef4444, #f97316)'
                            : 'linear-gradient(90deg, #991b1b, #dc2626, #f87171)',
                        transition: 'width 0.1s ease-out',
                      }}
                    />
                    <span
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        left: '50%',
                        top: 0,
                        bottom: 0,
                        width: '1px',
                        background: 'rgba(255, 255, 255, 0.45)',
                      }}
                    />
                  </div>
                  {boss.isBroken ? (
                    <div
                      style={{
                        position: 'relative',
                        height: '14px',
                        borderRadius: '999px',
                        background: 'rgba(2, 18, 34, 0.94)',
                        border: '1px solid #fde047',
                        overflow: 'hidden',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        animation: hud.lowStimulus
                          ? 'none'
                          : 'zf2BossBreakFlash 0.55s ease-in-out infinite',
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: 0,
                          bottom: 0,
                          width: `${bossBreakRatio}%`,
                          background: 'linear-gradient(90deg, #06b6d4, #38f6ff, #fde047)',
                          opacity: 0.78,
                        }}
                      />
                      <span
                        style={{
                          position: 'relative',
                          zIndex: 1,
                          fontFamily: MONO_FONT,
                          fontSize: '9.5px',
                          fontWeight: 900,
                          color: '#ffffff',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        ⚡ BREAK x2.0 ({boss.breakRemainingSec.toFixed(1)}s)
                      </span>
                    </div>
                  ) : (
                    <div
                      style={{
                        height: '5px',
                        borderRadius: '999px',
                        background: 'rgba(15, 23, 42, 0.92)',
                        border: '1px solid rgba(253, 224, 71, 0.5)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${bossArmorPct}%`,
                          height: '100%',
                          borderRadius: '999px',
                          background: 'linear-gradient(90deg, #f59e0b, #fde047, #38f6ff)',
                          transition: 'width 0.1s ease-out',
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 統合サブピル行（BLAZE ペース・コンボ・ブースト） */}
            {(hud.blazePace !== null ||
              showComboBadge ||
              hud.boostRemainingSec > 0.01) && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  flexWrap: 'wrap',
                }}
              >
                {hud.blazePace !== null && (() => {
                  const pace = hud.blazePace;
                  const isOk = pace.status === 'pace_ok';
                  const isWarn = pace.status === 'warning';
                  const accentColor = isOk
                    ? '#67e8f9'
                    : isWarn
                      ? '#fde047'
                      : '#fb923c';
                  const borderColor = isOk
                    ? 'rgba(56, 246, 255, 0.65)'
                    : isWarn
                      ? 'rgba(253, 224, 71, 0.78)'
                      : 'rgba(249, 115, 22, 0.78)';
                  return (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '1px 8px',
                        borderRadius: '999px',
                        background: 'rgba(6, 14, 34, 0.76)',
                        border: `1px solid ${borderColor}`,
                        fontFamily: MONO_FONT,
                        fontSize: '10px',
                        fontWeight: 900,
                        color: '#f1f5f9',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <span>
                        vs <strong style={{ color: '#f472b6' }}>#2 BLAZE</strong> 03:00
                      </span>
                      <span style={{ color: accentColor }}>{pace.statusLabelJa}</span>
                    </div>
                  );
                })()}
                {showComboBadge && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '1px 7px',
                      borderRadius: '999px',
                      background:
                        'linear-gradient(135deg, rgba(14, 165, 233, 0.34), rgba(250, 204, 21, 0.28))',
                      border: '1px solid rgba(253, 224, 71, 0.75)',
                      fontSize: '10px',
                      fontWeight: 900,
                      color: '#fef08a',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span>⚡ ×{hud.comboMultiplier.toFixed(1)}</span>
                    <span
                      style={{
                        width: '28px',
                        height: '4px',
                        borderRadius: '999px',
                        background: 'rgba(2, 12, 26, 0.75)',
                        overflow: 'hidden',
                        display: 'inline-block',
                      }}
                    >
                      <span
                        style={{
                          display: 'block',
                          width: `${comboTimeRatio * 100}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, #38f6ff, #fde047)',
                        }}
                      />
                    </span>
                  </div>
                )}
                {hud.boostRemainingSec > 0.01 && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '1px 7px',
                      borderRadius: '999px',
                      background:
                        'linear-gradient(135deg, rgba(6, 182, 212, 0.36), rgba(168, 85, 247, 0.3))',
                      border: '1px solid rgba(56, 246, 255, 0.85)',
                      fontFamily: MONO_FONT,
                      fontSize: '10px',
                      fontWeight: 900,
                      color: '#ecfeff',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ⚡ {hud.boostRemainingSec.toFixed(1)}s
                  </div>
                )}
              </div>
            )}

            {/* Phase 2 暴走データリレー目標（統合表示で重複ゼロ） */}
            {hud.dataRelay !== null &&
              hud.dataRelay.active &&
              hud.dataRelay.aliveCount > 0 && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '2px 10px',
                    borderRadius: '999px',
                    background:
                      'linear-gradient(90deg, rgba(127, 29, 29, 0.9), rgba(159, 18, 57, 0.9))',
                    border: '1px solid rgba(251, 113, 133, 0.9)',
                    color: '#fff1f2',
                    fontSize: '10.5px',
                    fontWeight: 900,
                    whiteSpace: 'nowrap',
                    boxShadow: '0 0 12px rgba(244, 63, 94, 0.36)',
                  }}
                >
                  ⚡ リレー残り {hud.dataRelay.aliveCount}/{hud.dataRelay.totalCount}（破壊で解除）
                </div>
              )}
          </div>

          {/* 上部右: コンパクト低刺激 ON/OFF 切替 ＋ ポーズボタン */}
          <div
            onPointerDown={stopPointerProp}
            onTouchStart={stopTouchProp}
            style={{
              position: 'absolute',
              top: 'max(6px, env(safe-area-inset-top))',
              right: 'max(10px, env(safe-area-inset-right))',
              zIndex: 6,
              pointerEvents: 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: '6px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                onClick={onToggleLowStimulus}
                aria-pressed={hud.lowStimulus}
                style={{
                  minHeight: '36px',
                  padding: '5px 10px',
                  borderRadius: '10px',
                  border: hud.lowStimulus
                    ? '1px solid rgba(52, 211, 153, 0.88)'
                    : '1px solid rgba(125, 211, 252, 0.45)',
                  background: hud.lowStimulus
                    ? 'rgba(6, 78, 59, 0.84)'
                    : 'rgba(8, 24, 46, 0.78)',
                  backdropFilter: 'blur(7px)',
                  WebkitBackdropFilter: 'blur(7px)',
                  color: hud.lowStimulus ? '#d1fae5' : '#e0f2fe',
                  fontWeight: 800,
                  fontSize: '11.5px',
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(0, 10, 24, 0.34)',
                }}
              >
                ✨ 低刺激 {hud.lowStimulus ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={onTogglePause}
                style={{
                  minHeight: '36px',
                  padding: '5px 12px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.62)',
                  background: 'rgba(8, 24, 46, 0.82)',
                  backdropFilter: 'blur(7px)',
                  WebkitBackdropFilter: 'blur(7px)',
                  color: '#f0f9ff',
                  fontWeight: 900,
                  fontSize: '12px',
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(0, 10, 24, 0.34)',
                }}
              >
                ⏸ ポーズ
              </button>
            </div>
            {showStartMainBattleButton && (
              <button
                type="button"
                data-game-touch-control="true"
                onClick={() => startMainBattleHandler?.()}
                style={{
                  minHeight: isTutorialBasicDone ? '46px' : '42px',
                  padding: isTutorialBasicDone ? '9px 16px' : '7px 14px',
                  borderRadius: '13px',
                  border: isTutorialBasicDone
                    ? '2px solid #fde047'
                    : '1.5px solid rgba(56, 246, 255, 0.85)',
                  background: isTutorialBasicDone
                    ? 'linear-gradient(135deg, rgba(250, 204, 21, 0.96), rgba(56, 246, 255, 0.94))'
                    : 'linear-gradient(135deg, rgba(14, 165, 233, 0.88), rgba(6, 182, 212, 0.88))',
                  backdropFilter: 'blur(9px)',
                  WebkitBackdropFilter: 'blur(9px)',
                  color: '#031222',
                  fontWeight: 900,
                  fontSize: isTutorialBasicDone ? '13.5px' : '12.5px',
                  cursor: 'pointer',
                  boxShadow: isTutorialBasicDone
                    ? '0 0 26px rgba(253, 224, 71, 0.85), 0 0 42px rgba(56, 246, 255, 0.65)'
                    : '0 6px 18px rgba(0, 10, 24, 0.48)',
                  animation:
                    isTutorialBasicDone && !hud.lowStimulus
                      ? 'zf2NovaPulse 1.2s ease-in-out infinite'
                      : 'none',
                }}
              >
                ▶ 模擬戦へ進む（START）
              </button>
            )}
            {showTutorialSkipButton && (
              <button
                type="button"
                data-game-touch-control="true"
                onClick={onSkipTutorial}
                style={{
                  minHeight: '36px',
                  padding: '6px 12px',
                  borderRadius: '11px',
                  border: '1px solid rgba(251, 191, 36, 0.72)',
                  background:
                    'linear-gradient(135deg, rgba(120, 53, 15, 0.82), rgba(146, 64, 14, 0.8))',
                  backdropFilter: 'blur(9px)',
                  WebkitBackdropFilter: 'blur(9px)',
                  color: '#fef3c7',
                  fontWeight: 800,
                  fontSize: '11.5px',
                  cursor: 'pointer',
                  boxShadow: '0 4px 14px rgba(0, 10, 24, 0.42)',
                }}
              >
                ⏭ チュートリアルをスキップ
              </button>
            )}
          </div>

          {/* 実践チュートリアル ＆ 自由練習モードガイド（完了後は自由練習を継続可能・強制終了なし） */}
          {isTutorialActive && !hud.isPaused && (() => {
            const isGoldStep =
              hud.tutorial.step === 'STEP_3_INVERSION' ||
              hud.tutorial.step === 'STEP_4_ZERO_NOVA';
            const cardBorder = isTutorialInFreePractice
              ? '1.5px solid rgba(52, 211, 153, 0.88)'
              : isGoldStep
                ? '1.5px solid rgba(251, 191, 36, 0.85)'
                : '1.5px solid rgba(56, 246, 255, 0.78)';
            const cardShadow = isTutorialInFreePractice
              ? '0 0 26px rgba(16, 185, 129, 0.34), 0 8px 22px rgba(0, 10, 26, 0.56)'
              : isGoldStep
                ? '0 0 24px rgba(245, 158, 11, 0.3), 0 8px 22px rgba(0, 10, 26, 0.56)'
                : '0 0 24px rgba(34, 211, 238, 0.28), 0 8px 22px rgba(0, 10, 26, 0.56)';
            const badgeBg = isTutorialInFreePractice
              ? 'rgba(16, 185, 129, 0.28)'
              : isGoldStep
                ? 'rgba(245, 158, 11, 0.25)'
                : 'rgba(14, 165, 233, 0.28)';
            const badgeBorder = isTutorialInFreePractice
              ? '1px solid rgba(52, 211, 153, 0.82)'
              : isGoldStep
                ? '1px solid rgba(251, 191, 36, 0.75)'
                : '1px solid rgba(56, 246, 255, 0.72)';
            const badgeColor = isTutorialInFreePractice
              ? '#a7f3d0'
              : isGoldStep
                ? '#fde68a'
                : '#a5f3fc';
            return (
              <div
                aria-live="polite"
                style={{
                  position: 'absolute',
                  left: '50%',
                  bottom: 'max(18px, env(safe-area-inset-bottom))',
                  transform: 'translateX(-50%)',
                  zIndex: 5,
                  pointerEvents: 'none',
                  width: 'min(450px, 52vw)',
                  padding: '10px 15px',
                  borderRadius: '15px',
                  background: 'rgba(5, 22, 42, 0.9)',
                  border: cardBorder,
                  boxShadow: cardShadow,
                  backdropFilter: 'blur(9px)',
                  WebkitBackdropFilter: 'blur(9px)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <span
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize: '10.5px',
                      fontWeight: 900,
                      letterSpacing: '0.08em',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: badgeBg,
                      border: badgeBorder,
                      color: badgeColor,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isTutorialInFreePractice
                      ? 'FREE PRACTICE // 自由練習'
                      : `TUTORIAL ${hud.tutorial.stepNumber}/${hud.tutorial.totalSteps}`}
                  </span>
                  <span
                    style={{
                      fontSize: '13.5px',
                      fontWeight: 900,
                      color: '#f8fafc',
                      flex: 1,
                      textAlign: 'right',
                    }}
                  >
                    {hud.tutorial.titleJa}
                  </span>
                </div>

                <div
                  style={{
                    fontSize: '12.5px',
                    lineHeight: 1.4,
                    fontWeight: 700,
                    color: '#dbeafe',
                  }}
                >
                  {hud.tutorial.hintJa}
                </div>

                {hud.tutorial.step === 'STEP_2_TERMINAL' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '11px',
                        fontWeight: 800,
                        color: '#7dd3fc',
                      }}
                    >
                      <span>⚡ 端末 電力復旧ゲージ</span>
                      <span style={{ fontFamily: MONO_FONT }}>
                        {Math.round(hud.tutorial.terminalProgress01 * 100)}%
                      </span>
                    </div>
                    <div
                      style={{
                        height: '8px',
                        borderRadius: '999px',
                        background: 'rgba(15, 23, 42, 0.92)',
                        border: '1px solid rgba(56, 189, 248, 0.5)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.max(0, Math.min(100, hud.tutorial.terminalProgress01 * 100))}%`,
                          height: '100%',
                          borderRadius: '999px',
                          background:
                            'linear-gradient(90deg, #0ea5e9, #38f6ff)',
                          transition: 'width 0.12s ease-out',
                        }}
                      />
                    </div>
                  </div>
                )}

                {isTutorialInFreePractice && (
                  <div
                    onPointerDown={stopPointerProp}
                    onTouchStart={stopTouchProp}
                    style={{
                      pointerEvents: 'auto',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      paddingTop: '5px',
                      borderTop: '1px solid rgba(52, 211, 153, 0.35)',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '11.5px',
                        fontWeight: 800,
                        color: '#a7f3d0',
                      }}
                    >
                      練習実績：反転 {hud.tutorial.practiceReversalCount}回 ／ ゼロ・ノヴァ{' '}
                      {hud.tutorial.practiceNovaCount}回
                    </span>
                    {typeof startMainBattleHandler === 'function' && (
                      <button
                        type="button"
                        data-game-touch-control="true"
                        onClick={() => startMainBattleHandler()}
                        style={{
                          minHeight: '34px',
                          padding: '5px 12px',
                          borderRadius: '10px',
                          border: '1.5px solid #fde047',
                          background:
                            'linear-gradient(135deg, rgba(250, 204, 21, 0.96), rgba(56, 246, 255, 0.94))',
                          color: '#031222',
                          fontWeight: 900,
                          fontSize: '12px',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        ▶ 模擬戦へ進む
                      </button>
                    )}
                  </div>
                )}

                {hud.tutorial.step === 'STEP_3_INVERSION' &&
                  hud.tutorial.showAssistOffer &&
                  typeof startMainBattleHandler === 'function' && (
                    <div
                      onPointerDown={stopPointerProp}
                      onTouchStart={stopTouchProp}
                      style={{
                        pointerEvents: 'auto',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        paddingTop: '4px',
                        borderTop: '1px solid rgba(251, 191, 36, 0.32)',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 800,
                          color: '#fde68a',
                        }}
                      >
                        もう1回チャレンジするか、このまま本番へ進めるよ！
                      </span>
                      <button
                        type="button"
                        data-game-touch-control="true"
                        onClick={() => startMainBattleHandler()}
                        style={{
                          minHeight: '34px',
                          padding: '5px 12px',
                          borderRadius: '10px',
                          border: '1.5px solid rgba(56, 246, 255, 0.85)',
                          background: 'rgba(14, 165, 233, 0.88)',
                          color: '#031222',
                          fontWeight: 900,
                          fontSize: '12px',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        ▶ 模擬戦へ進む
                      </button>
                    </div>
                  )}
              </div>
            );
          })()}

          {/* チュートリアル完了 → 本番Wave 1移行バナー */}
          {showTutorialReadyBanner && !hud.isPaused && (
            <div
              aria-live="assertive"
              style={{
                position: 'absolute',
                top: '38%',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 6,
                pointerEvents: 'none',
                padding: '14px 28px',
                borderRadius: '18px',
                background:
                  'linear-gradient(135deg, rgba(6, 36, 62, 0.94), rgba(14, 116, 144, 0.92))',
                border: '2px solid #7dd3fc',
                boxShadow: hud.lowStimulus
                  ? '0 8px 26px rgba(0, 12, 28, 0.58)'
                  : '0 0 34px rgba(56, 246, 255, 0.72), 0 10px 28px rgba(0, 12, 28, 0.6)',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  fontFamily: MONO_FONT,
                  fontSize: '20px',
                  fontWeight: 900,
                  letterSpacing: '0.1em',
                  color: '#ecfeff',
                  whiteSpace: 'nowrap',
                }}
              >
                SIMULATION READY // WAVE 1 START
              </div>
              <div
                style={{
                  marginTop: '4px',
                  fontSize: '13px',
                  fontWeight: 800,
                  color: '#bae6fd',
                }}
              >
                シールド全回復・本番シミュレーション開始！
              </div>
            </div>
          )}

          {/* PR #8: 戦闘開始直前の安全な 1.6 秒「VS カード」顔見世演出（敵攻撃・タイマー完全待機・タップで即スキップ） */}
          {hud.vsCard !== null && hud.vsCard.active && !hud.isPaused && (() => {
            const vs = hud.vsCard;
            const pct = Math.max(0, Math.min(100, vs.progress01 * 100));
            return (
              <div
                role="button"
                tabIndex={0}
                aria-label={`${vs.headerTag} ${vs.titleJa} タップでスキップ`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSkipVsCard?.();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSkipVsCard?.();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSkipVsCard?.();
                  }
                }}
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 28,
                  pointerEvents: 'auto',
                  background:
                    'radial-gradient(circle at 50% 48%, rgba(4, 12, 28, 0.34), rgba(2, 6, 18, 0.72))',
                  backdropFilter: 'blur(3px)',
                  WebkitBackdropFilter: 'blur(3px)',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: 'min(580px, 90vw)',
                    padding: '20px 24px 16px',
                    borderRadius: '20px',
                    background:
                      'linear-gradient(135deg, rgba(6, 18, 38, 0.96), rgba(15, 23, 42, 0.94))',
                    border: `2px solid ${vs.accentColor}`,
                    boxShadow: hud.lowStimulus
                      ? '0 12px 32px rgba(0, 8, 24, 0.7)'
                      : `0 0 42px ${vs.accentColor}66, 0 0 70px ${vs.secondaryColor}44, inset 0 0 24px ${vs.accentColor}22`,
                    textAlign: 'center',
                    animation: hud.lowStimulus
                      ? 'none'
                      : 'zf2VsCardIn 0.28s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '4px 14px',
                      borderRadius: '999px',
                      background: `linear-gradient(90deg, ${vs.accentColor}33, ${vs.secondaryColor}33)`,
                      border: `1.5px solid ${vs.accentColor}`,
                      fontFamily: MONO_FONT,
                      fontSize: 'clamp(12px, 1.8vw, 15px)',
                      fontWeight: 900,
                      letterSpacing: '0.14em',
                      color: '#ffffff',
                    }}
                  >
                    <span>{vs.icon}</span>
                    <span>{vs.headerTag}</span>
                  </div>

                  <div
                    style={{
                      marginTop: '10px',
                      fontSize: 'clamp(26px, 4.2vw, 38px)',
                      fontWeight: 900,
                      letterSpacing: '0.06em',
                      color: '#f8fafc',
                      textShadow: hud.lowStimulus
                        ? 'none'
                        : `0 0 20px ${vs.accentColor}88`,
                    }}
                  >
                    {vs.titleJa}
                  </div>

                  <div
                    style={{
                      marginTop: '4px',
                      fontSize: 'clamp(12.5px, 1.7vw, 15px)',
                      fontWeight: 800,
                      color: vs.accentColor,
                    }}
                  >
                    {vs.subtitleJa}
                  </div>

                  <div
                    style={{
                      marginTop: '12px',
                      padding: '10px 14px',
                      borderRadius: '12px',
                      background: 'rgba(2, 10, 24, 0.72)',
                      border: `1px solid ${vs.accentColor}55`,
                      fontSize: 'clamp(13px, 1.9vw, 16px)',
                      fontWeight: 800,
                      lineHeight: 1.45,
                      color: '#f1f5f9',
                    }}
                  >
                    {vs.quoteJa}
                  </div>

                  {/* 1.6 秒進行バー＆タップスキップ案内 */}
                  <div
                    style={{
                      marginTop: '12px',
                      height: '5px',
                      borderRadius: '999px',
                      background: 'rgba(30, 41, 59, 0.9)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        borderRadius: '999px',
                        background: `linear-gradient(90deg, ${vs.accentColor}, ${vs.secondaryColor})`,
                        transition: 'width 0.05s linear',
                      }}
                    />
                  </div>
                  <div
                    style={{
                      marginTop: '6px',
                      fontFamily: MONO_FONT,
                      fontSize: '10.5px',
                      fontWeight: 800,
                      letterSpacing: '0.1em',
                      color: '#94a3b8',
                    }}
                  >
                    TAP TO SKIP ▸
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ダイブ直後：オペレーター（アリア）＆ライバル（BLAZE）＆カッチョ掛け合い通信（非拘束・スキップ可・戦術コムバーと完全排他） */}
          {hud.diveComms !== null && !isOverlayPaused && (() => {
            const comms = hud.diveComms;
            const isAria = comms.speaker === 'aria';
            const isBlaze = comms.speaker === 'blaze';
            return (
              <div
                key={`dive-comms-${comms.lineIndex}`}
                aria-live="polite"
                style={{
                  position: 'absolute',
                  top: showComboBadge ? '138px' : '116px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 7,
                  pointerEvents: 'none',
                  width: 'min(590px, 84vw)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '8px 12px',
                  borderRadius: '16px',
                  background: isAria
                    ? 'linear-gradient(135deg, rgba(6, 32, 58, 0.92), rgba(7, 22, 42, 0.94))'
                    : isBlaze
                      ? 'linear-gradient(135deg, rgba(67, 20, 7, 0.94), rgba(80, 7, 36, 0.94))'
                      : 'linear-gradient(135deg, rgba(42, 28, 6, 0.92), rgba(10, 26, 48, 0.94))',
                  border: isAria
                    ? '1.5px solid rgba(56, 246, 255, 0.88)'
                    : isBlaze
                      ? '1.5px solid rgba(251, 146, 60, 0.94)'
                      : '1.5px solid rgba(253, 224, 71, 0.88)',
                  boxShadow: isAria
                    ? '0 0 22px rgba(56, 246, 255, 0.34), 0 8px 22px rgba(0, 10, 26, 0.52)'
                    : isBlaze
                      ? '0 0 24px rgba(236, 72, 153, 0.44), 0 0 14px rgba(251, 146, 60, 0.42)'
                      : '0 0 22px rgba(253, 224, 71, 0.32), 0 8px 22px rgba(0, 10, 26, 0.52)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  animation: hud.lowStimulus
                    ? 'none'
                    : 'zf2CalloutIn 0.2s ease-out',
                }}
              >
                {isAria ? (
                  <div
                    aria-hidden="true"
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '11px',
                      background:
                        'linear-gradient(135deg, rgba(14, 165, 233, 0.35), rgba(56, 246, 255, 0.22))',
                      border: '1.5px solid rgba(103, 232, 249, 0.9)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '18px',
                      flexShrink: 0,
                    }}
                  >
                    🤖
                  </div>
                ) : isBlaze ? (
                  <div
                    aria-hidden="true"
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '11px',
                      background:
                        'linear-gradient(135deg, rgba(249, 115, 22, 0.44), rgba(219, 39, 119, 0.42))',
                      border: '1.5px solid rgba(251, 146, 60, 0.94)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '18px',
                      flexShrink: 0,
                    }}
                  >
                    🔥
                  </div>
                ) : (
                  <KacchoFaceIcon emotion={comms.emotion} />
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '7px',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '10.5px',
                        fontWeight: 900,
                        letterSpacing: '0.08em',
                        color: isAria
                          ? '#67e8f9'
                          : isBlaze
                            ? '#fdba74'
                            : '#fde047',
                        ...(isBlaze
                          ? {
                              padding: '1px 7px',
                              borderRadius: '999px',
                              background:
                                'linear-gradient(90deg, rgba(249, 115, 22, 0.36), rgba(219, 39, 119, 0.36))',
                              border: '1px solid rgba(244, 114, 182, 0.72)',
                            }
                          : {}),
                      }}
                    >
                      {comms.speakerTag}
                    </span>
                    <span
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '10px',
                        fontWeight: 800,
                        color: '#94a3b8',
                        padding: '1px 6px',
                        borderRadius: '999px',
                        background: 'rgba(15, 23, 42, 0.72)',
                      }}
                    >
                      {comms.lineIndex + 1}/{comms.totalLines}
                    </span>
                  </div>
                  <div
                    style={{
                      marginTop: '2px',
                      fontSize: '13px',
                      fontWeight: 800,
                      lineHeight: 1.38,
                      color: isAria
                        ? '#ecfeff'
                        : isBlaze
                          ? '#ffedd5'
                          : '#fef9c3',
                    }}
                  >
                    「{comms.textJa}」
                  </div>
                </div>

                {typeof onSkipDiveComms === 'function' && (
                  <button
                    type="button"
                    aria-label="通信をスキップ"
                    data-game-touch-control="true"
                    onPointerDown={stopPointerProp}
                    onTouchStart={stopTouchProp}
                    onClick={() => onSkipDiveComms()}
                    style={{
                      pointerEvents: 'auto',
                      minHeight: '32px',
                      padding: '4px 10px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 163, 184, 0.58)',
                      background: 'rgba(15, 23, 42, 0.85)',
                      color: '#e2e8f0',
                      fontSize: '11px',
                      fontWeight: 900,
                      cursor: 'pointer',
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    スキップ ⏭
                  </button>
                )}
              </div>
            );
          })()}

          {/* PR #7: フルダイブ演出（通常 2.0s / 即再戦 0.6s・pointer-events: none） */}
          {hud.diveTransition !== null && hud.diveTransition.active && (() => {
            const dtSnap = hud.diveTransition;
            const isFlash = dtSnap.phase === 'flash';
            return (
              <div
                aria-live="assertive"
                aria-label="NEURAL DIVE 起動中"
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 30,
                  pointerEvents: 'none',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: isFlash
                    ? hud.lowStimulus
                      ? `rgba(8, 22, 42, ${Math.min(0.88, dtSnap.flashAlpha01 * 0.9)})`
                      : `radial-gradient(circle at 50% 50%, rgba(255, 255, 255, ${dtSnap.flashAlpha01}) 0%, rgba(103, 232, 249, ${dtSnap.flashAlpha01 * 0.92}) 48%, rgba(6, 26, 52, ${dtSnap.flashAlpha01 * 0.88}) 100%)`
                    : 'radial-gradient(circle at 50% 50%, rgba(6, 78, 128, 0.72) 0%, rgba(3, 18, 38, 0.94) 62%, rgba(1, 6, 18, 0.98) 100%)',
                }}
              >
                {/* 高速シアン・グリッドトンネル */}
                {!isFlash && !hud.lowStimulus && (
                  <>
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        inset: '-20%',
                        backgroundImage:
                          'linear-gradient(rgba(56, 246, 255, 0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(56, 246, 255, 0.22) 1px, transparent 1px)',
                        backgroundSize: '48px 48px',
                        animation: `zfDiveGridZoom ${Math.max(0.25, dtSnap.durationSec * 0.75)}s ease-in forwards`,
                      }}
                    />
                    {[0, 0.28, 0.56].map((delay, idx) => (
                      <div
                        key={idx}
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          left: '50%',
                          top: '50%',
                          width: 'min(520px, 68vw)',
                          height: 'min(520px, 68vw)',
                          borderRadius: '50%',
                          border:
                            idx === 1
                              ? '3px solid rgba(165, 243, 252, 0.92)'
                              : '2px solid rgba(56, 246, 255, 0.78)',
                          boxShadow: '0 0 28px rgba(56, 246, 255, 0.55)',
                          animation: `zfDiveRingIn ${dtSnap.isShortRematch ? 0.38 : 0.9}s ease-in ${dtSnap.isShortRematch ? delay * 0.25 : delay}s infinite`,
                        }}
                      />
                    ))}
                  </>
                )}

                {/* 中央 LINK START ＆ 同期率ゲージ */}
                <div
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '22px 32px',
                    borderRadius: '20px',
                    background: isFlash
                      ? 'transparent'
                      : 'rgba(2, 14, 30, 0.68)',
                    border: isFlash
                      ? 'none'
                      : '1.5px solid rgba(56, 246, 255, 0.75)',
                    boxShadow: isFlash
                      ? 'none'
                      : '0 0 42px rgba(56, 246, 255, 0.38)',
                    opacity: isFlash ? Math.max(0, dtSnap.flashAlpha01 * 0.85) : 1,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize: '12px',
                      fontWeight: 900,
                      letterSpacing: '0.22em',
                      color: '#67e8f9',
                    }}
                  >
                    {dtSnap.sectorCode}
                  </div>
                  <div
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize: 'clamp(22px, 3.8vw, 34px)',
                      fontWeight: 900,
                      letterSpacing: '0.12em',
                      color: '#f0f9ff',
                      textShadow: hud.lowStimulus
                        ? 'none'
                        : '0 0 22px rgba(56, 246, 255, 0.95)',
                    }}
                  >
                    LINK START // NEURAL DIVE
                  </div>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 800,
                      color: '#bae6fd',
                    }}
                  >
                    {dtSnap.stageTitleJa}
                  </div>
                  <div
                    style={{
                      width: 'min(360px, 72vw)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                      marginTop: '4px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontFamily: MONO_FONT,
                        fontSize: '13px',
                        fontWeight: 900,
                        color: '#ecfeff',
                      }}
                    >
                      <span>{dtSnap.isShortRematch ? 'QUICK RE-SYNC' : 'NEURAL SYNC'}</span>
                      <span>SYNC {dtSnap.syncPercent}%</span>
                    </div>
                    <div
                      style={{
                        width: '100%',
                        height: '10px',
                        borderRadius: '999px',
                        background: 'rgba(15, 23, 42, 0.85)',
                        border: '1px solid rgba(103, 232, 249, 0.65)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${dtSnap.syncPercent}%`,
                          height: '100%',
                          borderRadius: '999px',
                          background:
                            'linear-gradient(90deg, #06b6d4, #67e8f9, #fef08a)',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* PR #7: 相棒カッチョ 専用吹き出しバブル（右上・操作無阻害・diveComms 表示中も並列表示で握り潰し 0 件） */}
          {hud.kacchoCallout !== null &&
            !(hud.diveTransition?.active) &&
            !isOverlayPaused &&
            (() => {
            const tone =
              hud.kacchoCallout.tone ??
              (hud.kacchoCallout.emotion === 'alert'
                ? 'orange'
                : hud.kacchoCallout.emotion === 'excited' ||
                    hud.kacchoCallout.emotion === 'proud'
                  ? 'gold'
                  : 'cyan');
            const bgColor =
              tone === 'orange'
                ? 'linear-gradient(135deg, rgba(124, 45, 18, 0.94), rgba(30, 16, 12, 0.94))'
                : tone === 'gold'
                  ? 'linear-gradient(135deg, rgba(92, 54, 6, 0.94), rgba(20, 18, 12, 0.94))'
                  : 'linear-gradient(135deg, rgba(8, 42, 72, 0.94), rgba(15, 23, 42, 0.94))';
            const borderColor =
              tone === 'orange'
                ? '2px solid #fb923c'
                : tone === 'gold'
                  ? '2px solid #fde047'
                  : '2px solid #fb923c';
            const glowShadow =
              tone === 'orange'
                ? '0 0 22px rgba(249, 115, 22, 0.48), 0 8px 22px rgba(0, 10, 26, 0.52)'
                : tone === 'gold'
                  ? '0 0 22px rgba(253, 224, 71, 0.48), 0 8px 22px rgba(0, 10, 26, 0.52)'
                  : '0 0 20px rgba(249, 115, 22, 0.34), 0 0 12px rgba(56, 246, 255, 0.28), 0 8px 22px rgba(0, 10, 26, 0.52)';
            const textColor =
              tone === 'orange'
                ? '#ffedd5'
                : tone === 'gold'
                  ? '#fef9c3'
                  : '#f8fafc';
            return (
              <div
                key={`kaccho-${hud.kacchoCallout.seq}`}
                aria-live="polite"
                style={{
                  position: 'absolute',
                  top: isTutorialActive ? '146px' : '54px',
                  right: 'max(16px, env(safe-area-inset-right))',
                  zIndex: 9,
                  pointerEvents: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '9px',
                  maxWidth: 'min(290px, 42vw)',
                  padding: '8px 13px 8px 8px',
                  borderRadius: '18px 18px 6px 18px',
                  background: bgColor,
                  border: borderColor,
                  boxShadow: glowShadow,
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  animation: hud.lowStimulus
                    ? 'none'
                    : 'zf2KacchoBubbleIn 0.26s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                {/* オレンジ＆白 カッチョ顔バッジ */}
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background:
                      'linear-gradient(135deg, #f97316 0%, #fb923c 55%, #ffffff 100%)',
                    padding: '2px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    boxShadow: '0 0 12px rgba(249, 115, 22, 0.55)',
                  }}
                >
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      background: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    <KacchoFaceIcon emotion={hud.kacchoCallout.emotion} />
                  </div>
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize: '10px',
                      fontWeight: 900,
                      letterSpacing: '0.1em',
                      color: '#fdba74',
                      lineHeight: 1.1,
                    }}
                  >
                    KACCHO // BUDDY
                  </div>
                  <div
                    style={{
                      marginTop: '2px',
                      fontSize: '13.5px',
                      fontWeight: 900,
                      color: textColor,
                      lineHeight: 1.28,
                      letterSpacing: '0.01em',
                    }}
                  >
                    {hud.kacchoCallout.textJa}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 反転成功ポップアップ（画面中央やや上・PERFECT 金シアン / GOOD シアン） */}
          {hud.reversalPopup !== null && !isOverlayPaused && (() => {
            const isPerfect = hud.reversalPopup.grade === 'perfect';
            return (
              <div
                key={`rev-${hud.reversalPopup.seq}`}
                aria-live="assertive"
                style={{
                  position: 'absolute',
                  top: '29%',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 6,
                  pointerEvents: 'none',
                  padding: isPerfect ? '10px 26px' : '8px 22px',
                  borderRadius: '999px',
                  background: isPerfect
                    ? 'linear-gradient(135deg, rgba(120, 53, 15, 0.94), rgba(14, 116, 144, 0.95))'
                    : 'linear-gradient(135deg, rgba(8, 47, 73, 0.94), rgba(14, 116, 144, 0.94))',
                  border: isPerfect ? '2.5px solid #fde047' : '2px solid #67e8f9',
                  boxShadow: hud.lowStimulus
                    ? '0 6px 20px rgba(0, 14, 30, 0.5)'
                    : isPerfect
                      ? '0 0 34px rgba(253, 224, 71, 0.85), 0 0 44px rgba(56, 246, 255, 0.72)'
                      : '0 0 26px rgba(56, 246, 255, 0.78), 0 8px 24px rgba(0, 14, 30, 0.55)',
                  color: isPerfect ? '#fef08a' : '#ecfeff',
                  fontSize: isPerfect ? '20px' : '17.5px',
                  fontWeight: 900,
                  letterSpacing: '0.05em',
                  whiteSpace: 'nowrap',
                  animation: hud.lowStimulus
                    ? 'none'
                    : 'zf2ReversalPop 1.35s ease-out forwards',
                }}
              >
                ⚡ {hud.reversalPopup.labelJa}
              </div>
            );
          })()}

          {/* 左下: VR 専用移動仮想ジョイスティック（独立ポインタID） */}
          {!isOverlayPaused && (
            <div
              ref={stickZoneRef}
              role="application"
              aria-label="いどう スティック"
              data-game-touch-control="true"
              onPointerDown={handleStickDown}
              onPointerMove={handleStickMove}
              onPointerUp={handleStickEnd}
              onPointerCancel={handleStickEnd}
              onLostPointerCapture={handleStickEnd}
              onTouchStart={stopTouchProp}
              style={{
                position: 'absolute',
                left: 'max(22px, env(safe-area-inset-left))',
                bottom: 'max(22px, env(safe-area-inset-bottom))',
                zIndex: 6,
                width: '134px',
                height: '134px',
                borderRadius: '50%',
                pointerEvents: 'auto',
                touchAction: 'none',
                userSelect: 'none',
                WebkitUserSelect: 'none',
                WebkitTouchCallout: 'none',
                background: stickActive
                  ? 'radial-gradient(circle, rgba(14, 165, 233, 0.24), rgba(6, 20, 38, 0.72))'
                  : 'radial-gradient(circle, rgba(15, 37, 64, 0.48), rgba(6, 20, 38, 0.62))',
                border: stickActive
                  ? '2px solid rgba(56, 246, 255, 0.88)'
                  : '2px solid rgba(125, 211, 252, 0.45)',
                boxShadow: stickActive
                  ? '0 0 24px rgba(34, 211, 238, 0.36)'
                  : '0 8px 24px rgba(0, 10, 24, 0.42)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {/* 方向ガイドドット */}
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: '10px',
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: 'rgba(125, 211, 252, 0.55)',
                }}
              />
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  bottom: '10px',
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: 'rgba(125, 211, 252, 0.4)',
                }}
              />
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: '10px',
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: 'rgba(125, 211, 252, 0.4)',
                }}
              />
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  right: '10px',
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: 'rgba(125, 211, 252, 0.4)',
                }}
              />

              {/* スティックノブ */}
              <div
                style={{
                  width: '54px',
                  height: '54px',
                  borderRadius: '50%',
                  transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
                  background: stickActive
                    ? 'radial-gradient(circle at 35% 30%, #e0f2fe, #22d3ee 62%, #0284c7)'
                    : 'radial-gradient(circle at 35% 30%, rgba(186, 230, 253, 0.9), rgba(14, 165, 233, 0.72))',
                  border: '2px solid rgba(224, 242, 254, 0.9)',
                  boxShadow: stickActive
                    ? '0 0 18px rgba(56, 246, 255, 0.72)'
                    : '0 4px 12px rgba(0, 12, 28, 0.45)',
                  pointerEvents: 'none',
                }}
              />
            </div>
          )}

          {/* 中央下〜右寄り: 制御端末近接アクションボタン */}
          {hud.nearbyTerminal && !isOverlayPaused && (
            <div
              onPointerDown={stopPointerProp}
              onTouchStart={stopTouchProp}
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 'max(26px, env(safe-area-inset-bottom))',
                transform: 'translateX(-50%)',
                zIndex: 6,
                pointerEvents: 'auto',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              {hud.terminalAvailable ? (
                <button
                  type="button"
                  data-game-touch-control="true"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onActivateTerminal();
                  }}
                  style={{
                    minHeight: '56px',
                    padding: '12px 24px',
                    borderRadius: '18px',
                    border: '2px solid #a5f3fc',
                    background:
                      'linear-gradient(135deg, rgba(16, 185, 129, 0.95), rgba(6, 182, 212, 0.95))',
                    color: '#021521',
                    fontSize: '16px',
                    fontWeight: 900,
                    cursor: 'pointer',
                    touchAction: 'none',
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    WebkitTouchCallout: 'none',
                    boxShadow:
                      '0 0 26px rgba(34, 211, 238, 0.56), 0 8px 22px rgba(0, 14, 30, 0.5)',
                  }}
                >
                  ⚡ たんまつ きどう（回復＆+35%）
                </button>
              ) : (
                <div
                  style={{
                    padding: '10px 18px',
                    borderRadius: '14px',
                    background: 'rgba(15, 23, 42, 0.86)',
                    border: '1px solid rgba(148, 163, 184, 0.5)',
                    color: '#cbd5e1',
                    fontSize: '13px',
                    fontWeight: 800,
                  }}
                >
                  ⚡ たんまつ じゅうでんちゅう（あと{' '}
                  {hud.terminalCooldownRemainingSec.toFixed(1)}s）
                </div>
              )}
              {Number.isFinite(hud.nearbyTerminalDistM) && (
                <span
                  style={{
                    padding: '2px 10px',
                    borderRadius: '999px',
                    background: 'rgba(4, 15, 30, 0.82)',
                    border: '1px solid rgba(56, 189, 248, 0.42)',
                    fontSize: '11px',
                    color: '#bae6fd',
                    fontWeight: 700,
                  }}
                >
                  せいぎょ たんまつ まで {hud.nearbyTerminalDistM.toFixed(1)}m
                </span>
              )}
            </div>
          )}

          {/* 右下アクションボタン群（iPad 親指エルゴノミクス配置・誤タップ防止間隔） */}
          {!isOverlayPaused && (
            <div
              onPointerDown={stopPointerProp}
              onTouchStart={stopTouchProp}
              style={{
                position: 'absolute',
                right: 'max(22px, env(safe-area-inset-right))',
                bottom: 'max(22px, env(safe-area-inset-bottom))',
                zIndex: 6,
                width: '214px',
                height: '198px',
                pointerEvents: 'none',
              }}
            >
              {/* とくしゅ（ZERO NOVA）ボタン：左上配置（満タン時はゴールド脈動で誘導） */}
              <button
                type="button"
                aria-label={`とくしゅ ${hud.activeSpecialMoveLabelEn}`}
                data-game-touch-control="true"
                disabled={!hud.isNovaReady}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (hud.isNovaReady) {
                    onZeroNovaPress();
                  }
                }}
                style={{
                  position: 'absolute',
                  top: '0px',
                  right: '18px',
                  width: '80px',
                  height: '80px',
                  borderRadius: hud.isNovaReady ? '22px' : '50%',
                  pointerEvents: 'auto',
                  touchAction: 'none',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                  padding: 0,
                  border: hud.isNovaReady
                    ? '3px solid #fde047'
                    : '2px solid rgba(125, 211, 252, 0.42)',
                  background: hud.isNovaReady
                    ? 'linear-gradient(135deg, rgba(250, 204, 21, 0.98), rgba(245, 158, 11, 0.96) 52%, rgba(56, 246, 255, 0.94))'
                    : 'rgba(8, 22, 42, 0.82)',
                  color: hud.isNovaReady ? '#041221' : '#bae6fd',
                  cursor: hud.isNovaReady ? 'pointer' : 'default',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: hud.isNovaReady
                    ? '0 0 32px rgba(253, 224, 71, 0.88), 0 0 50px rgba(245, 158, 11, 0.56)'
                    : '0 6px 18px rgba(0, 10, 24, 0.45)',
                  animation:
                    hud.isNovaReady && !hud.lowStimulus
                      ? 'zf2NovaPulse 1.1s ease-in-out infinite'
                      : 'none',
                  transition: 'border-radius 0.2s ease, background 0.2s ease',
                }}
              >
                {!hud.isNovaReady && (
                  <svg
                    width="80"
                    height="80"
                    viewBox="0 0 80 80"
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: -2,
                      pointerEvents: 'none',
                    }}
                  >
                    <circle
                      cx="40"
                      cy="40"
                      r="35"
                      fill="none"
                      stroke="rgba(56, 189, 248, 0.16)"
                      strokeWidth="4"
                    />
                    <circle
                      cx="40"
                      cy="40"
                      r="35"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={`${novaRingCircumference}`}
                      strokeDashoffset={`${novaRingOffset}`}
                      transform="rotate(-90 40 40)"
                    />
                  </svg>
                )}
                <span
                  style={{
                    fontSize: hud.isNovaReady ? '12.5px' : '11px',
                    fontWeight: 900,
                    lineHeight: 1.1,
                  }}
                >
                  {hud.isNovaReady
                    ? `${hud.activeSpecialMoveIcon} とくしゅ`
                    : 'とくしゅ'}
                </span>
                <span
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: '8.5px',
                    fontWeight: 900,
                    letterSpacing: '0.02em',
                    maxWidth: '72px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    opacity: hud.isNovaReady ? 1 : 0.85,
                  }}
                >
                  {hud.activeSpecialMoveLabelEn}
                </span>
                <span
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: hud.isNovaReady ? '10.5px' : '12px',
                    fontWeight: 900,
                    marginTop: '1px',
                  }}
                >
                  {hud.isNovaReady ? 'MAX!!' : `${hud.energy}%`}
                </span>
              </button>

              {/* かいひ（回避・反転ウィンドウ連動）ボタン：受付中はシアン＆ゴールド強発光＋「反転！」表示 */}
              <button
                type="button"
                aria-label={hud.isInReversalFlashWindow ? '反転！' : 'かいひ'}
                data-game-touch-control="true"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onDodgePress();
                }}
                style={{
                  position: 'absolute',
                  left: '0px',
                  bottom: '22px',
                  width: '80px',
                  height: '80px',
                  borderRadius: '50%',
                  pointerEvents: 'auto',
                  touchAction: 'none',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                  padding: 0,
                  border: hud.isInReversalFlashWindow
                    ? '3.5px solid #fde047'
                    : dodgeReady
                      ? '2px solid rgba(56, 246, 255, 0.85)'
                      : '2px solid rgba(148, 163, 184, 0.45)',
                  background: hud.isInReversalFlashWindow
                    ? 'linear-gradient(135deg, rgba(253, 224, 71, 0.96), rgba(56, 246, 255, 0.96))'
                    : dodgeReady
                      ? 'linear-gradient(145deg, rgba(14, 58, 96, 0.9), rgba(8, 30, 56, 0.92))'
                      : 'rgba(15, 23, 42, 0.78)',
                  color: hud.isInReversalFlashWindow
                    ? '#021521'
                    : dodgeReady
                      ? '#e0f2fe'
                      : '#94a3b8',
                  cursor: dodgeReady ? 'pointer' : 'default',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: hud.isInReversalFlashWindow
                    ? '0 0 30px rgba(253, 224, 71, 0.96), 0 0 50px rgba(56, 246, 255, 0.92)'
                    : '0 6px 18px rgba(0, 10, 24, 0.45)',
                  animation:
                    hud.isInReversalFlashWindow && !hud.lowStimulus
                      ? 'zf2WindowBlink 0.3s ease-in-out infinite'
                      : 'none',
                }}
              >
                <svg
                  width="80"
                  height="80"
                  viewBox="0 0 80 80"
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: -2,
                    pointerEvents: 'none',
                  }}
                >
                  {!dodgeReady && (
                    <circle
                      cx="40"
                      cy="40"
                      r="33"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={`${dodgeRingCircumference}`}
                      strokeDashoffset={`${dodgeRingOffset}`}
                      transform="rotate(-90 40 40)"
                    />
                  )}
                </svg>
                <span
                  style={{
                    fontSize: hud.isInReversalFlashWindow ? '16px' : '13px',
                    fontWeight: 900,
                    lineHeight: 1.12,
                    letterSpacing: hud.isInReversalFlashWindow ? '0.03em' : '0',
                  }}
                >
                  {hud.isInReversalFlashWindow ? '反転！' : 'かいひ'}
                </span>
                <span
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: '10.5px',
                    fontWeight: 900,
                    marginTop: '2px',
                    opacity: 0.92,
                  }}
                >
                  {dodgeReady
                    ? hud.isInReversalFlashWindow
                      ? '⚡ NOW'
                      : 'STEP'
                    : `${hud.dodgeCooldownRemainingSec.toFixed(1)}s`}
                </span>
              </button>

              {/* パルス（主攻撃連射）ボタン：カウンターブースト中はシアン強化表示 */}
              <button
                type="button"
                aria-label="パルス はっしゃ"
                data-game-touch-control="true"
                onPointerDown={handleFireDown}
                onPointerUp={handleFireEnd}
                onPointerCancel={handleFireEnd}
                onLostPointerCapture={handleFireEnd}
                style={{
                  position: 'absolute',
                  right: '0px',
                  bottom: '0px',
                  width: '92px',
                  height: '92px',
                  borderRadius: '50%',
                  pointerEvents: 'auto',
                  touchAction: 'none',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                  padding: 0,
                  border:
                    hud.counterBoostRemainingSec > 0
                      ? '3px solid #fde047'
                      : hud.isFiringPulse
                        ? '3px solid #a5f3fc'
                        : '2.5px solid rgba(56, 189, 248, 0.9)',
                  background:
                    hud.counterBoostRemainingSec > 0
                      ? 'radial-gradient(circle at 38% 32%, #fef9c3, #38f6ff 56%, #0284c7)'
                      : hud.isFiringPulse
                        ? 'radial-gradient(circle at 38% 32%, #67e8f9, #0284c7 68%, #0c4a6e)'
                        : 'radial-gradient(circle at 38% 32%, rgba(34, 211, 238, 0.92), rgba(2, 132, 199, 0.9) 70%, rgba(12, 74, 110, 0.94))',
                  color: '#031222',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow:
                    hud.counterBoostRemainingSec > 0
                      ? '0 0 30px rgba(56, 246, 255, 0.95), 0 0 42px rgba(253, 224, 71, 0.65)'
                      : hud.isFiringPulse
                        ? '0 0 32px rgba(56, 246, 255, 0.9), inset 0 0 18px rgba(255, 255, 255, 0.45)'
                        : '0 0 20px rgba(14, 165, 233, 0.48), 0 8px 22px rgba(0, 12, 28, 0.5)',
                  transform: hud.isFiringPulse ? 'scale(0.95)' : 'scale(1)',
                  transition: 'transform 0.08s ease, box-shadow 0.1s ease',
                }}
              >
                <span style={{ fontSize: '18px', fontWeight: 900, lineHeight: 1 }}>
                  {hud.counterBoostRemainingSec > 0 ? '⚡' : '✦'}
                </span>
                <span
                  style={{
                    fontSize: '14.5px',
                    fontWeight: 900,
                    marginTop: '3px',
                    letterSpacing: '0.03em',
                  }}
                >
                  {hud.counterBoostRemainingSec > 0 ? '強化弾' : 'パルス'}
                </span>
                <span
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: '10px',
                    fontWeight: 900,
                    opacity: 0.88,
                  }}
                >
                  {hud.counterBoostRemainingSec > 0
                    ? `1.5x ${hud.counterBoostRemainingSec.toFixed(1)}s`
                    : hud.isFiringPulse
                      ? 'FIRING'
                      : 'HOLD'}
                </span>
              </button>
            </div>
          )}

          {/* Wave間「3択能力進化」オーバーレイ（1タップ選択・1プレイ限定ビルド） */}
          {evolutionModalOpen && !hud.isPaused && hud.pendingEvolutionChoices !== null && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="能力進化を選択"
              onPointerDown={stopPointerProp}
              onTouchStart={stopTouchProp}
              style={{
                ...MODAL_BACKDROP_STYLE,
                zIndex: 1235,
              }}
            >
              <div
                style={{
                  width: 'min(840px, 95vw)',
                  maxHeight: '90vh',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  padding: '20px 22px',
                  borderRadius: '22px',
                  background:
                    'linear-gradient(155deg, rgba(8, 24, 44, 0.96) 0%, rgba(4, 13, 28, 0.97) 100%)',
                  border: '2px solid rgba(56, 246, 255, 0.68)',
                  boxShadow:
                    '0 24px 64px rgba(0, 8, 22, 0.82), 0 0 36px rgba(56, 246, 255, 0.22)',
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ textAlign: 'center' }}>
                  <div
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize: '11.5px',
                      fontWeight: 900,
                      letterSpacing: '0.16em',
                      color: '#38f6ff',
                    }}
                  >
                    WAVE {hud.pendingEvolutionAfterWave} CLEAR // ABILITY EVOLUTION
                  </div>
                  <h2
                    style={{
                      margin: '4px 0 2px',
                      fontSize: '21px',
                      fontWeight: 900,
                      color: '#f8fafc',
                    }}
                  >
                    ⚡ 能力進化を 1 つ選ぼう！
                  </h2>
                  <div style={{ fontSize: '12.5px', color: '#bae6fd', fontWeight: 700 }}>
                    タップした瞬間に強化されて次のウェーブへ進むよ（このバトル限定）
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: '12px',
                  }}
                >
                  {hud.pendingEvolutionChoices.map((evo) => (
                    <button
                      key={evo.id}
                      type="button"
                      data-game-touch-control="true"
                      onClick={() => {
                        onSelectEvolution?.(evo.id);
                      }}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        gap: '8px',
                        padding: '16px 16px',
                        borderRadius: '16px',
                        border: '2px solid rgba(56, 246, 255, 0.62)',
                        background:
                          'linear-gradient(155deg, rgba(12, 38, 68, 0.92), rgba(7, 22, 42, 0.95))',
                        color: '#f0f9ff',
                        textAlign: 'left',
                        cursor: 'pointer',
                        minHeight: '146px',
                        boxShadow:
                          '0 10px 24px rgba(0, 10, 26, 0.5), inset 0 1px 0 rgba(186, 230, 253, 0.2)',
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                        }}
                      >
                        <span style={{ fontSize: '26px', lineHeight: 1 }}>
                          {evo.icon}
                        </span>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: '999px',
                            background: 'rgba(253, 224, 71, 0.2)',
                            border: '1px solid rgba(253, 224, 71, 0.72)',
                            fontSize: '11px',
                            fontWeight: 900,
                            color: '#fef08a',
                          }}
                        >
                          {evo.categoryLabelJa}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: '16px',
                          fontWeight: 900,
                          color: '#ecfeff',
                          lineHeight: 1.25,
                        }}
                      >
                        {evo.nameJa}
                      </div>
                      <div
                        style={{
                          fontSize: '12.5px',
                          fontWeight: 700,
                          color: '#bae6fd',
                          lineHeight: 1.45,
                          flex: 1,
                        }}
                      >
                        {evo.descriptionJa}
                      </div>
                      <div
                        style={{
                          width: '100%',
                          textAlign: 'center',
                          padding: '6px 10px',
                          borderRadius: '10px',
                          background:
                            'linear-gradient(135deg, rgba(14, 165, 233, 0.9), rgba(56, 246, 255, 0.9))',
                          color: '#031222',
                          fontSize: '12.5px',
                          fontWeight: 900,
                        }}
                      >
                        この進化を装備 ▶
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ポーズメニューモーダル（hud.isPaused） */}
          {hud.isPaused && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="VR ポーズメニュー"
              onPointerDown={stopPointerProp}
              onTouchStart={stopTouchProp}
              style={MODAL_BACKDROP_STYLE}
            >
              <div style={MODAL_CARD_STYLE}>
                <div style={{ textAlign: 'center' }}>
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 900,
                      letterSpacing: '0.16em',
                      color: '#38bdf8',
                    }}
                  >
                    ZERO FRONTIER // PAUSED
                  </div>
                  <h2
                    style={{
                      margin: '4px 0 6px',
                      fontSize: '22px',
                      fontWeight: 900,
                      color: '#f0f9ff',
                    }}
                  >
                    ⏸ VR ポーズメニュー
                  </h2>
                  <div style={{ fontSize: '13.5px', color: '#bae6fd' }}>
                    {hud.stageTitleJa} ・ タイム{' '}
                    <strong style={{ fontFamily: MONO_FONT }}>
                      {formatVrTimeMs(hud.missionTimeMs)}
                    </strong>
                    （ていしちゅう）
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <button
                    type="button"
                    onClick={onTogglePause}
                    style={{ ...PRIMARY_BTN_STYLE, width: '100%' }}
                  >
                    ▶ つづける
                  </button>
                  <button
                    type="button"
                    onClick={onRestartStage}
                    style={{ ...SECONDARY_BTN_STYLE, width: '100%' }}
                  >
                    🔄 もういちど（そくさいせん）
                  </button>
                  <button
                    type="button"
                    onClick={onToggleLowStimulus}
                    style={{
                      ...SECONDARY_BTN_STYLE,
                      width: '100%',
                      border: hud.lowStimulus
                        ? '1.5px solid rgba(52, 211, 153, 0.85)'
                        : SECONDARY_BTN_STYLE.border,
                      background: hud.lowStimulus
                        ? 'rgba(6, 78, 59, 0.62)'
                        : SECONDARY_BTN_STYLE.background,
                      color: hud.lowStimulus ? '#d1fae5' : '#e0f2fe',
                    }}
                  >
                    ✨ 発光・揺れ弱め（低刺激）：
                    {hud.lowStimulus ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={onAbortStage}
                    style={{ ...AMBER_BTN_STYLE, width: '100%' }}
                  >
                    🏁 ちゅうだん して けっかへ
                  </button>
                  <button
                    type="button"
                    onClick={onExitToCity}
                    style={{ ...DANGER_BTN_STYLE, width: '100%' }}
                  >
                    🏙️ まち（たけしば）へ でる
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* 2. リッチ戦闘リザルト画面（phase === 'result' && combatResult）    */}
      {/* ================================================================= */}
      {showResultModal && result !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="VR せんとう リザルト"
          onPointerDown={stopPointerProp}
          onTouchStart={stopTouchProp}
          style={{ ...MODAL_BACKDROP_STYLE, zIndex: 1260 }}
        >
          {(() => {
            const isVictory = result.outcome === 'victory';
            const isDefeat = result.outcome === 'defeat';
            const isBossResult = result.stageId === 'chapter1_boss_atlas';
            const isSector02Result = result.stageId === 'sector02_cyber_takeshiba';
            const rankVis = getRankVisual(result.rank);

            const badgeBg = isVictory
              ? isBossResult
                ? 'rgba(234, 88, 12, 0.34)'
                : isSector02Result
                  ? 'rgba(6, 182, 212, 0.32)'
                  : 'rgba(16, 185, 129, 0.25)'
              : isDefeat
                ? 'rgba(234, 88, 12, 0.26)'
                : 'rgba(245, 158, 11, 0.24)';
            const badgeBorder = isVictory
              ? isBossResult
                ? '1px solid rgba(251, 146, 60, 0.9)'
                : isSector02Result
                  ? '1px solid rgba(56, 246, 255, 0.9)'
                  : '1px solid rgba(52, 211, 153, 0.82)'
              : isDefeat
                ? '1px solid rgba(251, 146, 60, 0.85)'
                : '1px solid rgba(251, 191, 36, 0.78)';
            const badgeColor = isVictory
              ? isBossResult
                ? '#ffedd5'
                : isSector02Result
                  ? '#ecfeff'
                  : '#d1fae5'
              : isDefeat
                ? '#fed7aa'
                : '#fef3c7';
            const badgeText = isVictory
              ? isBossResult
                ? '🔥 BOSS DEFEATED // ATLAS-01'
                : isSector02Result
                  ? '⚡ SECTOR-02 CLEAR // OFFICIAL LEAGUE'
                  : '✨ MISSION CLEAR'
              : isDefeat
                ? '🛡️ SHIELD DOWN'
                : '⏹ MISSION ABORTED';
            const titleText = isVictory
              ? isBossResult
                ? '重装甲機 ATLAS-01 鎮圧完了！'
                : isSector02Result
                  ? '電脳竹芝ベイサイド 公開リーグ制覇！'
                  : 'にんむ せいこう！（CLEAR）'
              : isDefeat
                ? 'シールドダウン（SHIELD DOWN）'
                : 'ちゅうだん（ABORTED）';
            const titleColor = isVictory
              ? isBossResult
                ? '#fde047'
                : isSector02Result
                  ? '#67e8f9'
                  : '#6ee7b7'
              : isDefeat
                ? '#fdba74'
                : '#fde68a';

            const effectiveDiverRank =
              lastProgression?.newRank ?? diverProfile?.diverRank ?? 'UNRANKED';
            const worldStats = diverProfile
              ? computeWorldRankStats(diverProfile)
              : null;
            const provisionalRank =
              lastProgression?.newProvisionalRank ??
              worldStats?.worldRank ??
              computeProvisionalOfficialRank(
                effectiveDiverRank,
                Math.max(diverProfile?.bestScore ?? 0, result.totalScore),
                Math.max(diverProfile?.clearCount ?? 0, isVictory ? 1 : 0),
              );
            const topPercentLabel =
              lastProgression?.worldRankTopPercentLabelJa ??
              worldStats?.topPercentLabelJa ??
              '';
            const nextMilestoneLabel =
              lastProgression?.nextMilestoneLabelJa ??
              worldStats?.nextMilestoneLabelJa ??
              '';
            const prevWorldRank =
              lastProgression?.previousProvisionalRank ?? null;
            const overtakenCount =
              lastProgression?.overtakenDiversCount ??
              lastProgression?.rankImprovedBy ??
              0;
            const showWorldRankOvertakeBanner =
              isVictory &&
              provisionalRank !== null &&
              prevWorldRank !== null &&
              overtakenCount > 0;
            const showRankEPromotionBanner =
              isVictory &&
              result.stageId === 'chapter1_lab' &&
              Boolean(lastProgression?.promotedToRankE);
            const showRankDPromotionBanner =
              isVictory &&
              isBossResult &&
              Boolean(lastProgression?.promotedToRankD);
            const showRankCPromotionBanner =
              isVictory &&
              isSector02Result &&
              Boolean(lastProgression?.promotedToRankC);
            const showBlazeBeatBanner =
              isVictory &&
              isSector02Result &&
              Boolean(lastProgression?.beatBlazeRecordThisRun);
            const showOfficialRankStrip =
              isVictory &&
              (result.stageId === 'chapter1_lab' || isBossResult || isSector02Result) &&
              !showRankEPromotionBanner &&
              !showRankDPromotionBanner &&
              !showRankCPromotionBanner &&
              effectiveDiverRank !== 'UNRANKED';

            return (
              <div
                style={{
                  ...MODAL_CARD_STYLE,
                  width: 'min(690px, 95vw)',
                  padding: '20px 22px',
                  gap: '12px',
                }}
              >
                {/* ヘッダー：勝敗タイトル ＋ ランクバッジ */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '14px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: '220px' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '4px 12px',
                        borderRadius: '999px',
                        fontSize: '12px',
                        fontWeight: 900,
                        background: badgeBg,
                        border: badgeBorder,
                        color: badgeColor,
                      }}
                    >
                      {badgeText}
                    </span>
                    <h2
                      style={{
                        margin: '8px 0 4px',
                        fontSize: '24px',
                        fontWeight: 900,
                        color: titleColor,
                        lineHeight: 1.2,
                      }}
                    >
                      {titleText}
                    </h2>
                    <div
                      style={{
                        fontSize: '13.5px',
                        color: '#bae6fd',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>{result.stageTitleJa}</span>
                      {result.isNewBest && isVictory && (
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: '999px',
                            background: 'rgba(250, 204, 21, 0.25)',
                            border: '1px solid rgba(250, 204, 21, 0.85)',
                            color: '#fef08a',
                            fontSize: '11.5px',
                            fontWeight: 900,
                          }}
                        >
                          🏆 NEW BEST!
                        </span>
                      )}
                      {isBossResult &&
                        isVictory &&
                        Boolean(lastProgression?.isNewFastestAtlas) && (
                          <span
                            style={{
                              padding: '2px 9px',
                              borderRadius: '999px',
                              background: 'rgba(234, 88, 12, 0.32)',
                              border: '1px solid rgba(251, 146, 60, 0.9)',
                              color: '#ffedd5',
                              fontSize: '11.5px',
                              fontWeight: 900,
                            }}
                          >
                            ⚡ NEW FASTEST ATLAS!
                          </span>
                        )}
                    </div>
                  </div>

                  {/* ランクバッジ（S/A/B/C/D） */}
                  <div
                    style={{
                      minWidth: '104px',
                      padding: '10px 16px',
                      borderRadius: '18px',
                      background: rankVis.bg,
                      border: rankVis.border,
                      boxShadow: rankVis.shadow,
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '10.5px',
                        fontWeight: 900,
                        letterSpacing: '0.14em',
                        color: rankVis.color,
                        opacity: 0.9,
                      }}
                    >
                      RANK
                    </div>
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '42px',
                        fontWeight: 900,
                        lineHeight: 1,
                        color: rankVis.color,
                        marginTop: '2px',
                      }}
                    >
                      {result.rank}
                    </div>
                    <div
                      style={{
                        fontSize: '9.5px',
                        fontWeight: 800,
                        letterSpacing: '0.08em',
                        color: rankVis.color,
                        marginTop: '3px',
                      }}
                    >
                      {rankVis.subtitle}
                    </div>
                  </div>
                </div>

                {/* ダイバーランク昇格演出バナー（初回セクター01クリア：UNRANKED → RANK E） */}
                {showRankEPromotionBanner && (
                  <div
                    aria-live="assertive"
                    style={{
                      padding: '12px 16px',
                      borderRadius: '16px',
                      background:
                        'linear-gradient(135deg, rgba(161, 98, 7, 0.44), rgba(14, 116, 144, 0.56))',
                      border: '2px solid #fde047',
                      boxShadow: hud.lowStimulus
                        ? '0 8px 20px rgba(0, 10, 26, 0.48)'
                        : '0 0 28px rgba(253, 224, 71, 0.46), 0 0 40px rgba(56, 246, 255, 0.28)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: MONO_FONT,
                          fontSize: '11.5px',
                          fontWeight: 900,
                          letterSpacing: '0.12em',
                          color: '#fef08a',
                        }}
                      >
                        🎖️ DIVER RANK UP!!
                      </span>
                      {provisionalRank !== null && (
                        <span
                          style={{
                            padding: '2px 10px',
                            borderRadius: '999px',
                            background: 'rgba(4, 18, 36, 0.8)',
                            border: '1px solid rgba(253, 224, 71, 0.8)',
                            color: '#fef08a',
                            fontFamily: MONO_FONT,
                            fontSize: '11.5px',
                            fontWeight: 900,
                          }}
                        >
                          🏆 世界 {provisionalRank.toLocaleString('en-US')}位 登録！
                          {topPercentLabel ? `（${topPercentLabel}）` : ''}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '18px',
                        fontWeight: 900,
                        color: '#ffffff',
                        letterSpacing: '0.03em',
                      }}
                    >
                      UNRANKED → <span style={{ color: '#fde047' }}>RANK E（公式ルーキー）</span>
                    </div>
                    <div
                      style={{
                        fontSize: '12.5px',
                        fontWeight: 800,
                        color: '#ecfeff',
                      }}
                    >
                      公式ダイバー認定！ランキング登録＆記録更新・最深部ボス『ATLAS-01』が解放されました
                    </div>
                  </div>
                )}

                {/* ダイバーランク昇格演出バナー（初回 ATLAS-01 鎮圧：RANK E → RANK D） */}
                {showRankDPromotionBanner && (
                  <div
                    aria-live="assertive"
                    style={{
                      padding: '13px 16px',
                      borderRadius: '16px',
                      background:
                        'linear-gradient(135deg, rgba(185, 28, 28, 0.56), rgba(217, 119, 6, 0.56), rgba(14, 116, 144, 0.52))',
                      border: '2px solid #fde047',
                      boxShadow: hud.lowStimulus
                        ? '0 8px 20px rgba(0, 10, 26, 0.48)'
                        : '0 0 32px rgba(251, 146, 60, 0.6), 0 0 46px rgba(253, 224, 71, 0.36)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: MONO_FONT,
                          fontSize: '11.5px',
                          fontWeight: 900,
                          letterSpacing: '0.12em',
                          color: '#fef08a',
                        }}
                      >
                        🔥 MAJOR DIVER RANK UP!!
                      </span>
                      {provisionalRank !== null && (
                        <span
                          style={{
                            padding: '2px 10px',
                            borderRadius: '999px',
                            background: 'rgba(4, 18, 36, 0.82)',
                            border: '1px solid rgba(253, 224, 71, 0.85)',
                            color: '#fef08a',
                            fontFamily: MONO_FONT,
                            fontSize: '11.5px',
                            fontWeight: 900,
                          }}
                        >
                          🏆 世界 {provisionalRank.toLocaleString('en-US')}位 へジャンプ！
                          {topPercentLabel ? `（${topPercentLabel}）` : ''}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '18.5px',
                        fontWeight: 900,
                        color: '#ffffff',
                        letterSpacing: '0.03em',
                      }}
                    >
                      RANK E → <span style={{ color: '#fde047' }}>RANK D（アデプト）</span>
                    </div>
                    <div
                      style={{
                        fontSize: '12.5px',
                        fontWeight: 800,
                        color: '#ffedd5',
                      }}
                    >
                      第1章最深部ボス鎮圧！SSRカードショップ解禁・公式ランキング大幅上昇・アリア特別認定！
                    </div>
                  </div>
                )}

                {/* ダイバーランク昇格演出バナー（第2章初回クリア：RANK D → RANK C・カード枠3解放） */}
                {showRankCPromotionBanner && (
                  <div
                    aria-live="assertive"
                    style={{
                      padding: '13px 16px',
                      borderRadius: '16px',
                      background:
                        'linear-gradient(135deg, rgba(14, 116, 144, 0.62), rgba(107, 33, 168, 0.58), rgba(217, 119, 6, 0.48))',
                      border: '2px solid #67e8f9',
                      boxShadow: hud.lowStimulus
                        ? '0 8px 20px rgba(0, 10, 26, 0.48)'
                        : '0 0 32px rgba(56, 246, 255, 0.56), 0 0 42px rgba(217, 70, 239, 0.36)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: MONO_FONT,
                          fontSize: '11.5px',
                          fontWeight: 900,
                          letterSpacing: '0.12em',
                          color: '#a5f3fc',
                        }}
                      >
                        🎉 VETERAN DIVER RANK UP!!
                      </span>
                      {provisionalRank !== null && (
                        <span
                          style={{
                            padding: '2px 10px',
                            borderRadius: '999px',
                            background: 'rgba(4, 18, 36, 0.82)',
                            border: '1px solid rgba(103, 232, 249, 0.85)',
                            color: '#fef08a',
                            fontFamily: MONO_FONT,
                            fontSize: '11.5px',
                            fontWeight: 900,
                          }}
                        >
                          🏆 世界 {provisionalRank.toLocaleString('en-US')}位 へジャンプ！
                          {topPercentLabel ? `（${topPercentLabel}）` : ''}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '18px',
                        fontWeight: 900,
                        color: '#ffffff',
                        letterSpacing: '0.02em',
                      }}
                    >
                      🎉 <span style={{ color: '#67e8f9' }}>RANK C（ベテラン）</span>昇格！ Z-カード装備枠が【2枠 → 3枠】に解放されました！
                    </div>
                  </div>
                )}

                {/* #2 BLAZE 記録撃破バナー＆称賛セリフ */}
                {showBlazeBeatBanner && (
                  <div
                    aria-live="polite"
                    style={{
                      padding: '11px 15px',
                      borderRadius: '14px',
                      background:
                        'linear-gradient(135deg, rgba(124, 45, 18, 0.68), rgba(131, 24, 67, 0.66))',
                      border: '1.5px solid #fb923c',
                      boxShadow: hud.lowStimulus
                        ? '0 6px 16px rgba(0, 10, 26, 0.42)'
                        : '0 0 24px rgba(251, 146, 60, 0.46), 0 0 30px rgba(236, 72, 153, 0.34)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '15.5px',
                        fontWeight: 900,
                        color: '#fef08a',
                      }}
                    >
                      🏆 #2 BLAZE 記録撃破!! (+250 ZC)
                    </div>
                    <div
                      style={{
                        fontSize: '12.5px',
                        fontWeight: 800,
                        color: '#ffedd5',
                      }}
                    >
                      🔥 #2 BLAZE「マジかよ…私の記録抜くなんて！次は絶対負けないからね！」
                    </div>
                  </div>
                )}

                {/* PR #8: 世界順位ゴボウ抜きバナー（▲数百万・数十万人抜き!!） */}
                {showWorldRankOvertakeBanner &&
                  prevWorldRank !== null &&
                  provisionalRank !== null && (
                    <div
                      aria-live="assertive"
                      style={{
                        padding: '10px 14px',
                        borderRadius: '14px',
                        background:
                          'linear-gradient(135deg, rgba(6, 78, 59, 0.72), rgba(14, 116, 144, 0.65), rgba(120, 53, 15, 0.55))',
                        border: '2px solid #34d399',
                        boxShadow: hud.lowStimulus
                          ? '0 6px 16px rgba(0, 10, 24, 0.45)'
                          : '0 0 26px rgba(52, 211, 153, 0.55)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '3px',
                        textAlign: 'center',
                      }}
                    >
                      <div
                        style={{
                          fontFamily: MONO_FONT,
                          fontSize: '11.5px',
                          fontWeight: 900,
                          letterSpacing: '0.1em',
                          color: '#6ee7b7',
                        }}
                      >
                        🚀 WORLD RANK UP!
                      </div>
                      <div
                        style={{
                          fontFamily: MONO_FONT,
                          fontSize: 'clamp(14px, 2.2vw, 17.5px)',
                          fontWeight: 900,
                          color: '#ffffff',
                        }}
                      >
                        {prevWorldRank.toLocaleString('en-US')}位 →{' '}
                        <span style={{ color: '#fde047' }}>
                          {provisionalRank.toLocaleString('en-US')}位
                        </span>
                        <span
                          style={{
                            marginLeft: '8px',
                            color: '#6ee7b7',
                          }}
                        >
                          （▲ {overtakenCount.toLocaleString('en-US')}人抜き!!）
                        </span>
                      </div>
                      {(topPercentLabel || nextMilestoneLabel) && (
                        <div
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 800,
                            color: '#cffafe',
                          }}
                        >
                          {topPercentLabel ? `${topPercentLabel}` : ''}
                          {topPercentLabel && nextMilestoneLabel ? ' ／ ' : ''}
                          {nextMilestoneLabel ? `次目標：${nextMilestoneLabel}` : ''}
                        </div>
                      )}
                    </div>
                  )}

                {/* 昇格済みダイバー用：公式世界ランキング状況・上位%・次ボーダー */}
                {showOfficialRankStrip && (
                  <div
                    style={{
                      padding: '9px 14px',
                      borderRadius: '12px',
                      background:
                        'linear-gradient(135deg, rgba(14, 116, 144, 0.3), rgba(15, 23, 42, 0.82))',
                      border: '1px solid rgba(56, 246, 255, 0.52)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '12.5px',
                          fontWeight: 900,
                          color: '#e0f2fe',
                        }}
                      >
                        🎖️ {formatDiverRankBadgeJa(effectiveDiverRank)}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {provisionalRank !== null && (
                          <span
                            style={{
                              fontFamily: MONO_FONT,
                              fontSize: '13.5px',
                              fontWeight: 900,
                              color: '#fef08a',
                            }}
                          >
                            世界 {provisionalRank.toLocaleString('en-US')}位
                          </span>
                        )}
                        {topPercentLabel && (
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '999px',
                              background: 'rgba(14, 165, 233, 0.28)',
                              border: '1px solid rgba(56, 246, 255, 0.72)',
                              color: '#a5f3fc',
                              fontFamily: MONO_FONT,
                              fontSize: '11px',
                              fontWeight: 900,
                            }}
                          >
                            {topPercentLabel}
                          </span>
                        )}
                        {overtakenCount > 0 && (
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '999px',
                              background: 'rgba(16, 185, 129, 0.3)',
                              border: '1px solid rgba(52, 211, 153, 0.85)',
                              color: '#6ee7b7',
                              fontFamily: MONO_FONT,
                              fontSize: '11px',
                              fontWeight: 900,
                            }}
                          >
                            ▲ {overtakenCount.toLocaleString('en-US')}人抜き!
                          </span>
                        )}
                      </div>
                    </div>
                    {nextMilestoneLabel && (
                      <div
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 700,
                          color: '#bae6fd',
                          textAlign: 'right',
                        }}
                      >
                        次の節目：{nextMilestoneLabel}
                      </div>
                    )}
                  </div>
                )}

                {/* トータルスコア ＋ クリアタイム */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: '10px',
                  }}
                >
                  <div
                    style={{
                      padding: '11px 14px',
                      borderRadius: '14px',
                      background: 'rgba(14, 34, 60, 0.84)',
                      border: '1px solid rgba(56, 189, 248, 0.42)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '11.5px',
                        color: '#7dd3fc',
                        fontWeight: 800,
                      }}
                    >
                      トータルスコア
                    </span>
                    <span
                      style={{
                        fontFamily: MONO_FONT,
                        fontVariantNumeric: 'tabular-nums',
                        fontSize: '25px',
                        fontWeight: 900,
                        color: '#f0f9ff',
                        marginTop: '2px',
                      }}
                    >
                      {result.totalScore.toLocaleString()}{' '}
                      <span style={{ fontSize: '13px', color: '#7dd3fc' }}>
                        pt
                      </span>
                    </span>
                  </div>

                  <div
                    style={{
                      padding: '11px 14px',
                      borderRadius: '14px',
                      background: 'rgba(14, 34, 60, 0.84)',
                      border: '1px solid rgba(56, 189, 248, 0.42)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '11.5px',
                        color: '#7dd3fc',
                        fontWeight: 800,
                      }}
                    >
                      クリアタイム
                    </span>
                    <span
                      style={{
                        fontFamily: MONO_FONT,
                        fontVariantNumeric: 'tabular-nums',
                        fontSize: '25px',
                        fontWeight: 900,
                        color: '#f0f9ff',
                        marginTop: '2px',
                      }}
                    >
                      {formatVrTimeMs(result.missionTimeMs)}
                    </span>
                  </div>
                </div>

                {/* 戦績内訳 6グリッド（撃破・反転・PERFECT・残シールド・最大コンボ・ゼロ・ノヴァ） */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: '8px',
                  }}
                >
                  <div
                    style={{
                      padding: '9px 8px',
                      borderRadius: '12px',
                      background: 'rgba(10, 25, 46, 0.86)',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#93c5fd',
                        fontWeight: 700,
                      }}
                    >
                      撃破数
                    </div>
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '19px',
                        fontWeight: 900,
                        marginTop: '2px',
                      }}
                    >
                      {result.defeatedCount}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '9px 8px',
                      borderRadius: '12px',
                      background: 'rgba(10, 25, 46, 0.86)',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#93c5fd',
                        fontWeight: 700,
                      }}
                    >
                      反転回数
                    </div>
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '19px',
                        fontWeight: 900,
                        color: '#67e8f9',
                        marginTop: '2px',
                      }}
                    >
                      {result.reversalCount}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '9px 8px',
                      borderRadius: '12px',
                      background: 'rgba(10, 25, 46, 0.86)',
                      border: '1px solid rgba(253, 224, 71, 0.42)',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#fde68a',
                        fontWeight: 800,
                      }}
                    >
                      PERFECT回数
                    </div>
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '19px',
                        fontWeight: 900,
                        color: '#fde047',
                        marginTop: '2px',
                      }}
                    >
                      {result.perfectReversalCount}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '9px 8px',
                      borderRadius: '12px',
                      background: 'rgba(10, 25, 46, 0.86)',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#93c5fd',
                        fontWeight: 700,
                      }}
                    >
                      残シールド
                    </div>
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '19px',
                        fontWeight: 900,
                        color:
                          result.remainingShield >= 70
                            ? '#6ee7b7'
                            : result.remainingShield > 0
                              ? '#bae6fd'
                              : '#fdba74',
                        marginTop: '2px',
                      }}
                    >
                      {result.remainingShield}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '9px 8px',
                      borderRadius: '12px',
                      background: 'rgba(10, 25, 46, 0.86)',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#93c5fd',
                        fontWeight: 700,
                      }}
                    >
                      最大コンボ
                    </div>
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '19px',
                        fontWeight: 900,
                        color: '#fde047',
                        marginTop: '2px',
                      }}
                    >
                      ×{result.maxComboMultiplier.toFixed(1)}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '9px 8px',
                      borderRadius: '12px',
                      background: 'rgba(10, 25, 46, 0.86)',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#93c5fd',
                        fontWeight: 700,
                      }}
                    >
                      ゼロ・ノヴァ
                    </div>
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: '19px',
                        fontWeight: 900,
                        color: '#a5f3fc',
                        marginTop: '2px',
                      }}
                    >
                      {result.zeroNovaUsedCount}
                    </div>
                  </div>
                </div>

                {/* 獲得進化一覧 */}
                {result.acquiredEvolutions.length > 0 && (
                  <div
                    style={{
                      padding: '8px 12px',
                      borderRadius: '12px',
                      background: 'rgba(8, 25, 48, 0.82)',
                      border: '1px solid rgba(56, 246, 255, 0.32)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '11.5px',
                        fontWeight: 900,
                        color: '#7dd3fc',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      🧬 獲得進化：
                    </span>
                    {result.acquiredEvolutions.map((evo) => (
                      <span
                        key={evo.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 9px',
                          borderRadius: '999px',
                          background:
                            'linear-gradient(135deg, rgba(14, 165, 233, 0.28), rgba(250, 204, 21, 0.2))',
                          border: '1px solid rgba(253, 224, 71, 0.68)',
                          fontSize: '11.5px',
                          fontWeight: 900,
                          color: '#fef08a',
                        }}
                      >
                        <span>{evo.icon}</span>
                        <span>{evo.nameJa}</span>
                      </span>
                    ))}
                  </div>
                )}

                {/* 失敗時専用ヒントカード（outcome === 'defeat'） */}
                {isDefeat &&
                  (result.defeatHintTitleJa !== null ||
                    result.defeatHintBodyJa !== null) && (
                    <div
                      style={{
                        padding: '12px 15px',
                        borderRadius: '14px',
                        background:
                          'linear-gradient(135deg, rgba(120, 53, 15, 0.38), rgba(30, 41, 59, 0.82))',
                        border: '1.5px solid rgba(251, 191, 36, 0.72)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '13.5px',
                          fontWeight: 900,
                          color: '#fde68a',
                        }}
                      >
                        💡 {result.defeatHintTitleJa ?? 'つぎの こうりゃくヒント'}
                      </div>
                      {result.defeatHintBodyJa !== null && (
                        <div
                          style={{
                            fontSize: '13px',
                            lineHeight: 1.5,
                            color: '#fef3c7',
                            fontWeight: 600,
                          }}
                        >
                          {result.defeatHintBodyJa}
                        </div>
                      )}
                    </div>
                  )}

                {/* PR #3: 模擬戦クリア報酬（ZC ＋ 未発行の暗号化データドロップ・ロビー発行機へ誘導） */}
                {lastCombatReward !== null &&
                  lastCombatReward !== undefined &&
                  (lastCombatReward.totalZcEarned > 0 ||
                    lastCombatReward.droppedCards.length > 0) && (
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: '14px',
                        background:
                          'linear-gradient(135deg, rgba(14, 116, 144, 0.34), rgba(15, 23, 42, 0.88))',
                        border: '1.5px solid rgba(56, 246, 255, 0.65)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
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
                        <span
                          style={{
                            fontSize: '12.5px',
                            fontWeight: 900,
                            color: '#67e8f9',
                          }}
                        >
                          💎 獲得 VRデータ報酬（ZC ＆ 暗号化データ）
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            style={{
                              padding: '2px 10px',
                              borderRadius: '999px',
                              background: 'rgba(6, 182, 212, 0.28)',
                              border: '1px solid #38f6ff',
                              fontFamily: MONO_FONT,
                              fontSize: '13.5px',
                              fontWeight: 900,
                              color: '#ecfeff',
                            }}
                          >
                            +{lastCombatReward.totalZcEarned.toLocaleString()} ZC
                          </span>
                          {lastCombatReward.firstClearBonusZc > 0 && (
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: 'rgba(245, 158, 11, 0.3)',
                                border: '1px solid #fde047',
                                fontSize: '11px',
                                fontWeight: 900,
                                color: '#fef08a',
                              }}
                            >
                              初回 +{lastCombatReward.firstClearBonusZc} ZC
                            </span>
                          )}
                          {(lastCombatReward.blazeBonusZc ?? 0) > 0 && (
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: 'rgba(219, 39, 119, 0.34)',
                                border: '1px solid #fb923c',
                                fontSize: '11px',
                                fontWeight: 900,
                                color: '#ffedd5',
                              }}
                            >
                              BLAZE +{lastCombatReward.blazeBonusZc} ZC
                            </span>
                          )}
                        </div>
                      </div>
                      {lastCombatReward.droppedCards.length > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '8px',
                          }}
                        >
                          {lastCombatReward.droppedCards.map((drop) => {
                            const cardDef = getZCardDefById(drop.cardId);
                            const vis = getCardRarityVisual(drop.rarity);
                            return (
                              <div
                                key={drop.dropId}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  padding: '6px 10px',
                                  borderRadius: '10px',
                                  background: vis.bg,
                                  border: `1.5px solid ${vis.border}`,
                                  color: vis.text,
                                  fontSize: '12px',
                                  fontWeight: 900,
                                }}
                              >
                                <span
                                  style={{
                                    fontFamily: MONO_FONT,
                                    fontSize: '10.5px',
                                    padding: '1px 6px',
                                    borderRadius: '6px',
                                    background: 'rgba(2, 12, 26, 0.65)',
                                    border: `1px solid ${vis.border}`,
                                  }}
                                >
                                  {drop.rarity}
                                </span>
                                <span>🔐 暗号化データ</span>
                                {cardDef && (
                                  <span style={{ opacity: 0.9, fontSize: '11.5px' }}>
                                    ({cardDef.icon} 発行 {cardDef.issueCostZc} ZC)
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 800,
                          color: '#fef08a',
                        }}
                      >
                        🖨️ ロビーの【Z-カード発行機】で物理カード化できます！
                      </div>
                    </div>
                  )}

                {/* 仮リザルト注記 */}
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: '10px',
                    background: 'rgba(30, 41, 59, 0.72)',
                    border: '1px solid rgba(148, 163, 184, 0.34)',
                    fontSize: '12px',
                    color: '#cbd5e1',
                    textAlign: 'center',
                    lineHeight: 1.45,
                  }}
                >
                  ※ VR戦闘中は街のおさいふ（円）は 1円も変更されません（ショップ売買のみ円連動）
                  {result.mockRewardLabel ? ` ／ ${result.mockRewardLabel}` : ''}
                </div>

                {/* アクションボタン（1タップ即再戦を最優先プライマリ配置） */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <button
                    type="button"
                    onClick={onRestartStage}
                    style={{
                      ...PRIMARY_BTN_STYLE,
                      width: '100%',
                      minHeight: '54px',
                      fontSize: '16.5px',
                      ...(isBossResult
                        ? {
                            background:
                              'linear-gradient(135deg, #dc2626 0%, #ea580c 52%, #f59e0b 100%)',
                            border: '1.5px solid #fed7aa',
                            color: '#ffffff',
                            boxShadow: '0 8px 26px rgba(234, 88, 12, 0.48)',
                          }
                        : isSector02Result
                          ? {
                              background:
                                'linear-gradient(135deg, #0284c7 0%, #06b6d4 48%, #a855f7 100%)',
                              border: '1.5px solid #a5f3fc',
                              color: '#ffffff',
                              boxShadow: '0 8px 26px rgba(6, 182, 212, 0.46)',
                            }
                          : {}),
                    }}
                  >
                    {isBossResult || isSector02Result
                      ? '▶ もう1回挑む（即再戦）'
                      : '🔄 もういちど（1タップそくさいせん）'}
                  </button>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: '10px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={onReturnToLobby}
                      style={{ ...SECONDARY_BTN_STYLE, minHeight: '48px' }}
                    >
                      {isBossResult || isSector02Result
                        ? '🏛️ ロビーへ戻る（カード発行機へ）'
                        : '🏛️ うけつけへ もどる'}
                    </button>
                    <button
                      type="button"
                      onClick={onExitToCity}
                      style={{ ...SECONDARY_BTN_STYLE, minHeight: '48px' }}
                    >
                      🏙️ まちへ もどる
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </>
  );
}
