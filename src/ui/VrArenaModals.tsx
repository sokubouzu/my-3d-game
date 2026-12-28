import {
  useEffect,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  VR_ACCESS_MODE_LABELS,
  VR_STAGE_CATALOG,
  VR_WORKSHOP_PREVIEW_ITEMS,
  type GuardianMathChallenge,
  type VrAccessMode,
  type VrStageCatalogEntry,
  type VrStageId,
  type ZeroFrontierStatusSnapshot,
} from '../vr/vrTypes';

export interface VrArenaUiProps {
  readonly status: ZeroFrontierStatusSnapshot;
  readonly fps: number;
  readonly guardianChallenge: GuardianMathChallenge | null;
  readonly onCloseLobby: () => void;
  readonly onOpenBriefing: () => void;
  readonly onCloseBriefing: () => void;
  readonly onSetStartWithTutorial: (enabled: boolean) => void;
  readonly onStartStage: (stageId: VrStageId) => void;
  readonly onRequestAccessMode: (mode: VrAccessMode) => void;
  readonly onOpenGuardianModal: (targetMode: VrAccessMode) => void;
  readonly onSubmitGuardianAnswer: (
    answer: number,
  ) => { passed: boolean; message: string };
  readonly onCancelGuardianModal: () => void;
  readonly onActivateTerminal: () => void;
  readonly onTogglePause: () => void;
  readonly onRestartStage: () => void;
  readonly onAbortStage: () => void;
  readonly onReturnToLobby: () => void;
  readonly onExitToCity: () => void;
  readonly onDismissBanner: () => void;
  /** PHASE 7-ZF2: true の場合は stage HUD ＆ result 画面を VrCombatHud へ委譲し重複表示を防ぐ */
  readonly combatHudActive?: boolean;
}

type LobbyTabId = 'dive' | 'workshop' | 'records';

interface VrBriefingCardSpec {
  readonly id: string;
  readonly stepBadge: string;
  readonly categoryJa: string;
  readonly icon: string;
  readonly accentColor: string;
  readonly borderRgba: string;
  readonly glowRgba: string;
  readonly titleJa: string;
  readonly bodyJa: string;
  readonly points: readonly {
    readonly icon: string;
    readonly labelJa: string;
    readonly descJa: string;
  }[];
}

const VR_BRIEFING_CARDS: readonly VrBriefingCardSpec[] = [
  {
    id: 'stage_and_mission',
    stepBadge: 'CARD 01 / 03',
    categoryJa: '舞台とミッション',
    icon: '🛰️',
    accentColor: '#38bdf8',
    borderRgba: 'rgba(56, 189, 248, 0.72)',
    glowRgba: 'rgba(14, 165, 233, 0.24)',
    titleJa: 'ここは次世代フルダイブVRアリーナ『ZERO FRONTIER』！',
    bodyJa:
      'ここは竹芝ベイサイドの次世代フルダイブVRアリーナ『ZERO FRONTIER』。暴走した研究所の管理機械たちを止め、施設の電力を復旧するのがキミの任務だ！',
    points: [
      {
        icon: '🏢',
        labelJa: '竹芝のハイテク試験室',
        descJa: '白とシアン光が輝く独立VR空間で思い切り戦える！',
      },
      {
        icon: '🤖',
        labelJa: '暴走ロボットを撃破',
        descJa: 'ドローンや二脚ウォーカーの波を食い止めよう！',
      },
      {
        icon: '⚡',
        labelJa: '電力復旧がカギ',
        descJa: '試験室内の端末を起動するとエネルギーやシールドも回復！',
      },
    ],
  },
  {
    id: 'controls_and_inversion',
    stepBadge: 'CARD 02 / 03',
    categoryJa: '操作と必殺『反転』',
    icon: '⚡',
    accentColor: '#fbbf24',
    borderRgba: 'rgba(251, 191, 36, 0.75)',
    glowRgba: 'rgba(245, 158, 11, 0.24)',
    titleJa: 'ギリギリ回避で決める必殺『反転（インバージョン）』！',
    bodyJa:
      '左スティックで移動、パルスで攻撃！ 敵のオレンジ予告波をギリギリで回避すると『反転（インバージョン）』が発動し、エネルギーを奪ってド派手な特殊攻撃を叩き込める！',
    points: [
      {
        icon: '🕹️',
        labelJa: '左スティック移動＋パルス',
        descJa: 'ねらい補助つきで敵へどんどん連射できる！',
      },
      {
        icon: '🧡',
        labelJa: 'オレンジ波をギリギリ回避',
        descJa: 'タイミング良く回避するとスロー＆閃光で『反転』発動！',
      },
      {
        icon: '💥',
        labelJa: '奪った力で必殺技！',
        descJa: 'たまったエネルギーで広範囲攻撃「ゼロ・ノヴァ」炸裂！',
      },
    ],
  },
  {
    id: 'roadmap_and_progression',
    stepBadge: 'CARD 03 / 03',
    categoryJa: 'これからの発展とやり込み',
    icon: '🦾',
    accentColor: '#34d399',
    borderRgba: 'rgba(52, 211, 153, 0.75)',
    glowRgba: 'rgba(16, 185, 129, 0.24)',
    titleJa: '超巨大ボス『ATLAS-01』へ！ 自分だけの最強スタイルを目指せ',
    bodyJa:
      '第1章の奥には四脚の超巨大ボス『ATLAS-01』が待ち受ける。戦うたびに能力を進化させ、報酬の「部品」と「円」で工房の新装備（シールド・アーク・光のブレード等）や外観を集めて、自分だけの最強スタイルを目指せ！',
    points: [
      {
        icon: '🕷️',
        labelJa: '四脚ボス『ATLAS-01』',
        descJa: '第1章の最深部で待ち構える巨大管理機へ挑め！',
      },
      {
        icon: '🧬',
        labelJa: '戦うたびに能力進化',
        descJa: 'クリアを重ねてスピード・火力・反転力をどんどん強化！',
      },
      {
        icon: '🔧',
        labelJa: '工房で新装備＆外観収集',
        descJa: '「部品」と「円」でシールド・アーク・光のブレード等を解放！',
      },
    ],
  },
];

const ACCESS_MODE_ORDER: readonly VrAccessMode[] = [
  'disabled',
  'family',
  'action',
];

function formatVrTimeMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) {
    return '--:--.-';
  }
  const totalTenths = Math.floor(ms / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  const mm = String(min).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return `${mm}:${ss}.${tenths}`;
}

function getModeBadgeStyle(mode: VrAccessMode): CSSProperties {
  if (mode === 'action') {
    return {
      background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.34), rgba(99, 102, 241, 0.38))',
      border: '1px solid rgba(56, 189, 248, 0.85)',
      color: '#e0f2fe',
      boxShadow: '0 0 14px rgba(56, 189, 248, 0.28)',
    };
  }
  if (mode === 'family') {
    return {
      background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.28), rgba(6, 182, 212, 0.28))',
      border: '1px solid rgba(52, 211, 153, 0.72)',
      color: '#d1fae5',
    };
  }
  return {
    background: 'rgba(71, 85, 105, 0.42)',
    border: '1px solid rgba(148, 163, 184, 0.55)',
    color: '#cbd5e1',
  };
}

function getModeIcon(mode: VrAccessMode): string {
  if (mode === 'action') return '⚡';
  if (mode === 'family') return '🛡️';
  return '🔒';
}

function getFpsColor(fps: number): string {
  if (fps >= 45) return '#34d399';
  if (fps >= 28) return '#fbbf24';
  return '#fb7185';
}

function findStageEntry(id: VrStageId): VrStageCatalogEntry {
  const found = VR_STAGE_CATALOG.find((item) => item.id === id);
  return found ?? VR_STAGE_CATALOG[0];
}

const FONT_FAMILY =
  "'Hiragino Kaku Gothic ProN', 'Yu Gothic UI', 'Noto Sans JP', system-ui, -apple-system, sans-serif";

const BACKDROP_STYLE: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1220,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px',
  background:
    'radial-gradient(circle at 50% 20%, rgba(14, 116, 144, 0.28), rgba(4, 10, 22, 0.76))',
  backdropFilter: 'blur(9px)',
  WebkitBackdropFilter: 'blur(9px)',
  fontFamily: FONT_FAMILY,
  color: '#f0f9ff',
  boxSizing: 'border-box',
  userSelect: 'none',
  WebkitUserSelect: 'none',
};

const GLASS_CARD_STYLE: CSSProperties = {
  position: 'relative',
  width: 'min(920px, 94vw)',
  maxHeight: 'min(670px, 90vh)',
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
  padding: '18px 20px',
  borderRadius: '20px',
  background:
    'linear-gradient(155deg, rgba(9, 23, 42, 0.94) 0%, rgba(6, 15, 30, 0.96) 100%)',
  border: '1.5px solid rgba(56, 189, 248, 0.52)',
  boxShadow:
    '0 22px 60px rgba(0, 8, 22, 0.72), inset 0 1px 0 rgba(186, 230, 253, 0.24)',
  overflow: 'hidden',
  boxSizing: 'border-box',
};

const PRIMARY_BTN_STYLE: CSSProperties = {
  minHeight: '46px',
  padding: '10px 18px',
  borderRadius: '12px',
  border: '1.5px solid rgba(56, 189, 248, 0.9)',
  background:
    'linear-gradient(135deg, rgba(14, 165, 233, 0.92), rgba(6, 182, 212, 0.92))',
  color: '#041221',
  fontWeight: 800,
  fontSize: '15px',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
  boxShadow: '0 6px 20px rgba(14, 165, 233, 0.34)',
  transition: 'transform 0.1s ease, filter 0.15s ease',
};

const SECONDARY_BTN_STYLE: CSSProperties = {
  minHeight: '44px',
  padding: '10px 16px',
  borderRadius: '12px',
  border: '1px solid rgba(125, 211, 252, 0.42)',
  background: 'rgba(15, 37, 64, 0.82)',
  color: '#e0f2fe',
  fontWeight: 700,
  fontSize: '14px',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
};

const AMBER_BTN_STYLE: CSSProperties = {
  minHeight: '46px',
  padding: '10px 18px',
  borderRadius: '12px',
  border: '1.5px solid rgba(251, 191, 36, 0.82)',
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
  minHeight: '44px',
  padding: '10px 16px',
  borderRadius: '12px',
  border: '1px solid rgba(251, 113, 133, 0.62)',
  background: 'rgba(136, 19, 55, 0.34)',
  color: '#ffe4e6',
  fontWeight: 700,
  fontSize: '14px',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
};

/**
 * PHASE 7-ZF1: ZERO FRONTIER ARENA 統合 UI レイヤー。
 * - VR受付ロビー（5本柱） / 保護者確認モーダル / VR空間専用HUD＆ポーズ / 仮結果画面 / 安全ブロック＆トーストバナーを自己完結で描画。
 * - 既存 index.css を一切変更せず、iPad 横画面（1024×768）での視認性とタップ操作性を最適化。
 */
export function VrArenaUiLayer(props: VrArenaUiProps): ReactElement | null {
  const {
    status,
    fps,
    guardianChallenge,
    onCloseLobby,
    onOpenBriefing,
    onCloseBriefing,
    onSetStartWithTutorial,
    onStartStage,
    onRequestAccessMode,
    onOpenGuardianModal,
    onSubmitGuardianAnswer,
    onCancelGuardianModal,
    onActivateTerminal,
    onTogglePause,
    onRestartStage,
    onAbortStage,
    onReturnToLobby,
    onExitToCity,
    onDismissBanner,
    combatHudActive = false,
  } = props;

  const [lobbyTab, setLobbyTab] = useState<LobbyTabId>('dive');
  const [briefingCardIdx, setBriefingCardIdx] = useState<number>(0);
  const [selectedGuardianMode, setSelectedGuardianMode] =
    useState<VrAccessMode>('action');
  const [quizFeedback, setQuizFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (status.lobbyModalOpen) {
      setLobbyTab('dive');
    }
  }, [status.lobbyModalOpen]);

  useEffect(() => {
    if (status.briefingModalOpen) {
      setBriefingCardIdx(0);
    }
  }, [status.briefingModalOpen]);

  useEffect(() => {
    if (status.guardianModalOpen) {
      setSelectedGuardianMode(
        status.guardianModalTargetMode ??
          (status.accessMode === 'action' ? 'family' : 'action'),
      );
      setQuizFeedback(null);
    }
  }, [
    status.guardianModalOpen,
    status.guardianModalTargetMode,
    status.accessMode,
  ]);

  useEffect(() => {
    if (
      !status.lobbyModalOpen &&
      !status.guardianModalOpen &&
      !status.briefingModalOpen
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        if (status.guardianModalOpen) {
          onCancelGuardianModal();
        } else if (status.briefingModalOpen) {
          onCloseBriefing();
        } else if (status.lobbyModalOpen) {
          onCloseLobby();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    status.lobbyModalOpen,
    status.guardianModalOpen,
    status.briefingModalOpen,
    onCloseLobby,
    onCloseBriefing,
    onCancelGuardianModal,
  ]);

  const resultSnapshot = status.resultSnapshot;
  const showBriefing = status.briefingModalOpen && !status.guardianModalOpen;
  const showLobby =
    status.lobbyModalOpen && !status.guardianModalOpen && !showBriefing;
  const showGuardian = status.guardianModalOpen && guardianChallenge !== null;
  const showStageHud = !combatHudActive && status.phase === 'stage';
  const showResult =
    !combatHudActive && status.phase === 'result' && resultSnapshot !== null;
  const showBanner =
    status.blockedBannerMessage !== null || status.toastMessage !== null;
  const isClearResult =
    resultSnapshot !== null && resultSnapshot.outcome === 'clear';

  if (
    !showBriefing &&
    !showLobby &&
    !showGuardian &&
    !showStageHud &&
    !showResult &&
    !showBanner
  ) {
    return null;
  }

  const stopPointer = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
  };
  const stopTouch = (e: ReactTouchEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  const modeInfo = VR_ACCESS_MODE_LABELS[status.accessMode];
  const missionStage = findStageEntry('chapter1_lab');
  const practiceStage = findStageEntry('practice_abstract');

  const handleGuardianChoiceClick = (choice: number) => {
    const res = onSubmitGuardianAnswer(choice);
    if (!res.passed) {
      setQuizFeedback(res.message);
    } else {
      setQuizFeedback(null);
    }
  };

  return (
    <>
      {/* 5. ブロック通知・トーストバナー（画面上部・非干渉） */}
      {showBanner && (
        <div
          style={{
            position: 'fixed',
            top: '14px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1320,
            width: 'min(760px, 92vw)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            pointerEvents: 'none',
            fontFamily: FONT_FAMILY,
          }}
        >
          {status.blockedBannerMessage !== null && (
            <div
              role="alert"
              onPointerDown={stopPointer}
              onTouchStart={stopTouch}
              style={{
                pointerEvents: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '10px 14px',
                borderRadius: '14px',
                background:
                  'linear-gradient(135deg, rgba(120, 53, 15, 0.94), rgba(136, 19, 55, 0.92))',
                border: '1.5px solid rgba(251, 191, 36, 0.85)',
                boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
                color: '#fef3c7',
                fontSize: '13.5px',
                fontWeight: 700,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span aria-hidden="true">🛡️</span>
                <span>{status.blockedBannerMessage}</span>
              </div>
              <button
                type="button"
                onClick={onDismissBanner}
                aria-label="バナーをとじる"
                style={{
                  minWidth: '34px',
                  minHeight: '34px',
                  borderRadius: '10px',
                  border: '1px solid rgba(254, 243, 199, 0.45)',
                  background: 'rgba(15, 23, 42, 0.45)',
                  color: '#fef3c7',
                  fontWeight: 800,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </div>
          )}

          {status.toastMessage !== null && (
            <div
              role="status"
              onPointerDown={stopPointer}
              onTouchStart={stopTouch}
              style={{
                pointerEvents: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '9px 14px',
                borderRadius: '14px',
                background:
                  'linear-gradient(135deg, rgba(8, 35, 62, 0.93), rgba(10, 48, 78, 0.92))',
                border: '1.5px solid rgba(56, 189, 248, 0.72)',
                boxShadow: '0 10px 26px rgba(0, 12, 28, 0.48)',
                color: '#e0f2fe',
                fontSize: '13.5px',
                fontWeight: 700,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span aria-hidden="true">💠</span>
                <span>{status.toastMessage}</span>
              </div>
              <button
                type="button"
                onClick={onDismissBanner}
                aria-label="つうちをとじる"
                style={{
                  minWidth: '32px',
                  minHeight: '32px',
                  borderRadius: '10px',
                  border: '1px solid rgba(186, 230, 253, 0.4)',
                  background: 'rgba(2, 13, 28, 0.45)',
                  color: '#e0f2fe',
                  fontWeight: 800,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. VR空間内専用HUD（stage フェーズ） */}
      {showStageHud && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1180,
            pointerEvents: 'none',
            fontFamily: FONT_FAMILY,
            color: '#f0f9ff',
            userSelect: 'none',
            WebkitUserSelect: 'none',
          }}
        >
          {/* 左上: FPS・モードバッジ・ステージ名・独立任務タイマー */}
          <div
            onPointerDown={stopPointer}
            onTouchStart={stopTouch}
            style={{
              position: 'absolute',
              top: '14px',
              left: '16px',
              pointerEvents: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              padding: '10px 14px',
              borderRadius: '14px',
              background: 'rgba(7, 20, 38, 0.84)',
              border: '1.5px solid rgba(56, 189, 248, 0.52)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              boxShadow: '0 8px 24px rgba(0, 10, 24, 0.45)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontVariantNumeric: 'tabular-nums',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  padding: '3px 8px',
                  borderRadius: '8px',
                  background: 'rgba(2, 12, 26, 0.72)',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  color: getFpsColor(fps),
                }}
              >
                {Math.round(fps)} FPS
              </span>
              <span
                style={{
                  ...getModeBadgeStyle(status.accessMode),
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {getModeIcon(status.accessMode)} {modeInfo.ja}
              </span>
              <span
                style={{
                  fontSize: '12.5px',
                  fontWeight: 700,
                  color: '#bae6fd',
                }}
              >
                {status.activeStageTitleJa}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: '10px',
              }}
            >
              <span
                style={{
                  fontSize: '11.5px',
                  color: '#7dd3fc',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                }}
              >
                TIME
              </span>
              <span
                style={{
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontVariantNumeric: 'tabular-nums',
                  fontSize: '22px',
                  fontWeight: 900,
                  letterSpacing: '0.04em',
                  color: status.isStagePaused ? '#fde68a' : '#f0f9ff',
                }}
              >
                {formatVrTimeMs(status.stageElapsedMs)}
              </span>
              {status.isStagePaused && (
                <span
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: '8px',
                    background: 'rgba(245, 158, 11, 0.28)',
                    border: '1px solid rgba(251, 191, 36, 0.75)',
                    color: '#fef3c7',
                  }}
                >
                  ポーズちゅう ていし
                </span>
              )}
            </div>
          </div>

          {/* 右上: ポーズ／でる ボタン */}
          <div
            onPointerDown={stopPointer}
            onTouchStart={stopTouch}
            style={{
              position: 'absolute',
              top: '14px',
              right: '16px',
              pointerEvents: 'auto',
            }}
          >
            <button
              type="button"
              onClick={onTogglePause}
              style={{
                minHeight: '46px',
                padding: '10px 18px',
                borderRadius: '14px',
                border: '1.5px solid rgba(56, 189, 248, 0.65)',
                background: 'rgba(8, 24, 46, 0.88)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                color: '#f0f9ff',
                fontWeight: 800,
                fontSize: '14.5px',
                cursor: 'pointer',
                boxShadow: '0 8px 22px rgba(0, 10, 24, 0.45)',
              }}
            >
              ⏸ ポーズ ／ でる
            </button>
          </div>

          {/* 中央下: 端末近接アクションボタン */}
          {status.nearbyTerminal &&
            !status.terminalActivated &&
            !status.isStagePaused && (
              <div
                onPointerDown={stopPointer}
                onTouchStart={stopTouch}
                style={{
                  position: 'absolute',
                  left: '50%',
                  bottom: '28px',
                  transform: 'translateX(-50%)',
                  pointerEvents: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <button
                  type="button"
                  onClick={onActivateTerminal}
                  style={{
                    minHeight: '60px',
                    padding: '14px 30px',
                    borderRadius: '18px',
                    border: '2px solid #7dd3fc',
                    background:
                      'linear-gradient(135deg, rgba(14, 165, 233, 0.96), rgba(34, 211, 238, 0.94))',
                    color: '#031222',
                    fontSize: '18px',
                    fontWeight: 900,
                    letterSpacing: '0.02em',
                    cursor: 'pointer',
                    boxShadow:
                      '0 0 28px rgba(34, 211, 238, 0.62), 0 10px 26px rgba(0, 14, 30, 0.55)',
                  }}
                >
                  ⚡ しけんたんまつ を きどう（E/F）
                </button>
                {Number.isFinite(status.nearbyTerminalDistM) && (
                  <div
                    style={{
                      padding: '3px 10px',
                      borderRadius: '999px',
                      background: 'rgba(6, 18, 34, 0.82)',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      fontSize: '12px',
                      color: '#bae6fd',
                      fontWeight: 700,
                    }}
                  >
                    たんまつ まで {status.nearbyTerminalDistM.toFixed(1)} m
                  </div>
                )}
              </div>
            )}

          {/* ポーズ中オーバーレイ */}
          {status.isStagePaused && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="VRポーズメニュー"
              onPointerDown={stopPointer}
              onTouchStart={stopTouch}
              style={{
                ...BACKDROP_STYLE,
                pointerEvents: 'auto',
                zIndex: 1210,
              }}
            >
              <div
                style={{
                  ...GLASS_CARD_STYLE,
                  width: 'min(480px, 92vw)',
                  padding: '22px 24px',
                  gap: '14px',
                }}
              >
                <div style={{ textAlign: 'center' }}>
                  <div
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 800,
                      letterSpacing: '0.16em',
                      color: '#38bdf8',
                    }}
                  >
                    VR SESSION PAUSED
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
                    {status.activeStageTitleJa} ・ タイム{' '}
                    <strong>{formatVrTimeMs(status.stageElapsedMs)}</strong>（ていしちゅう）
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={onTogglePause}
                    style={{ ...PRIMARY_BTN_STYLE, width: '100%', minHeight: '50px' }}
                  >
                    ▶ つづける
                  </button>
                  <button
                    type="button"
                    onClick={onRestartStage}
                    style={{ ...SECONDARY_BTN_STYLE, width: '100%', minHeight: '48px' }}
                  >
                    🔄 もういちど（そくさいせん）
                  </button>
                  <button
                    type="button"
                    onClick={onAbortStage}
                    style={{ ...AMBER_BTN_STYLE, width: '100%', minHeight: '48px' }}
                  >
                    🏁 ちゅうだん して けっかへ
                  </button>
                  <button
                    type="button"
                    onClick={onExitToCity}
                    style={{ ...DANGER_BTN_STYLE, width: '100%', minHeight: '48px' }}
                  >
                    🏙️ まち（たけしば）へ でる
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 1. VR受付ロビーモーダル（5本柱） */}
      {showLobby && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ZERO FRONTIER ARENA VRうけつけ"
          onPointerDown={stopPointer}
          onTouchStart={stopTouch}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onCloseLobby();
            }
          }}
          style={BACKDROP_STYLE}
        >
          <div
            style={GLASS_CARD_STYLE}
            onPointerDown={stopPointer}
            onTouchStart={stopTouch}
            onClick={(e) => e.stopPropagation()}
          >
            {/* ヘッダー */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
                paddingBottom: '10px',
                borderBottom: '1px solid rgba(56, 189, 248, 0.28)',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    letterSpacing: '0.16em',
                    color: '#38bdf8',
                  }}
                >
                  TAKESHIBA BAYSIDE // VR DIVE TERMINAL
                </div>
                <h2
                  style={{
                    margin: '2px 0 0',
                    fontSize: '21px',
                    fontWeight: 900,
                    color: '#f0f9ff',
                  }}
                >
                  ZERO FRONTIER ARENA — VRうけつけ
                </h2>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    ...getModeBadgeStyle(status.accessMode),
                    padding: '6px 12px',
                    borderRadius: '999px',
                    fontSize: '13px',
                    fontWeight: 800,
                  }}
                >
                  {getModeIcon(status.accessMode)} モード: {modeInfo.ja}
                </span>
                <button
                  type="button"
                  onClick={onOpenBriefing}
                  style={{
                    ...SECONDARY_BTN_STYLE,
                    minHeight: '40px',
                    padding: '8px 14px',
                    borderColor: 'rgba(56, 189, 248, 0.7)',
                    background: 'rgba(14, 116, 144, 0.34)',
                    color: '#e0f2fe',
                  }}
                >
                  📖 あそびかた / ストーリー
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenGuardianModal(
                      status.accessMode === 'action' ? 'family' : 'action',
                    )
                  }
                  style={{
                    ...SECONDARY_BTN_STYLE,
                    minHeight: '40px',
                    padding: '8px 14px',
                    borderColor: 'rgba(251, 191, 36, 0.55)',
                    color: '#fef3c7',
                  }}
                >
                  🔐 ほごしゃ せってい
                </button>
                <button
                  type="button"
                  onClick={onCloseLobby}
                  aria-label="VRうけつけをとじる"
                  style={{
                    minWidth: '40px',
                    minHeight: '40px',
                    borderRadius: '11px',
                    border: '1px solid rgba(148, 163, 184, 0.45)',
                    background: 'rgba(15, 23, 42, 0.7)',
                    color: '#e2e8f0',
                    fontSize: '16px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* 受付メニュー5本柱 ナビゲーション */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                onClick={() => setLobbyTab('dive')}
                style={{
                  minHeight: '42px',
                  padding: '8px 14px',
                  borderRadius: '11px',
                  border:
                    lobbyTab === 'dive'
                      ? '1.5px solid #38bdf8'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                  background:
                    lobbyTab === 'dive'
                      ? 'rgba(14, 165, 233, 0.28)'
                      : 'rgba(15, 23, 42, 0.55)',
                  color: lobbyTab === 'dive' ? '#f0f9ff' : '#94a3b8',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                🚀 1.にんむ ＆ 2.れんしゅう
              </button>
              <button
                type="button"
                onClick={() => setLobbyTab('workshop')}
                style={{
                  minHeight: '42px',
                  padding: '8px 14px',
                  borderRadius: '11px',
                  border:
                    lobbyTab === 'workshop'
                      ? '1.5px solid #38bdf8'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                  background:
                    lobbyTab === 'workshop'
                      ? 'rgba(14, 165, 233, 0.28)'
                      : 'rgba(15, 23, 42, 0.55)',
                  color: lobbyTab === 'workshop' ? '#f0f9ff' : '#94a3b8',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                🔧 3.こうぼう（そうび・きょうか）
              </button>
              <button
                type="button"
                onClick={() => setLobbyTab('records')}
                style={{
                  minHeight: '42px',
                  padding: '8px 14px',
                  borderRadius: '11px',
                  border:
                    lobbyTab === 'records'
                      ? '1.5px solid #38bdf8'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                  background:
                    lobbyTab === 'records'
                      ? 'rgba(14, 165, 233, 0.28)'
                      : 'rgba(15, 23, 42, 0.55)',
                  color: lobbyTab === 'records' ? '#f0f9ff' : '#94a3b8',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                🏆 4.じっせき・ずかん
              </button>
              <div style={{ flex: 1 }} />
              <button
                type="button"
                onClick={onCloseLobby}
                style={{
                  ...SECONDARY_BTN_STYLE,
                  minHeight: '42px',
                  padding: '8px 14px',
                }}
              >
                🏙️ 5.まちへ もどる
              </button>
            </div>

            {/* メインコンテンツ領域 */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                touchAction: 'pan-y',
                overscrollBehavior: 'contain',
                paddingRight: '2px',
              }}
            >
              {lobbyTab === 'dive' && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
                    gap: '14px',
                  }}
                >
                  {/* 柱1: にんむ（第1章：ぼうそう けんきゅうじょ） */}
                  <section
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '16px',
                      borderRadius: '16px',
                      background:
                        status.accessMode === 'action'
                          ? 'linear-gradient(160deg, rgba(14, 116, 144, 0.26), rgba(30, 41, 59, 0.78))'
                          : 'rgba(15, 23, 42, 0.72)',
                      border:
                        status.accessMode === 'action'
                          ? '1.5px solid rgba(56, 189, 248, 0.72)'
                          : '1px solid rgba(148, 163, 184, 0.32)',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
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
                            fontSize: '11.5px',
                            fontWeight: 800,
                            color: '#7dd3fc',
                            letterSpacing: '0.08em',
                          }}
                        >
                          1. にんむ // {missionStage.subtitleJa}
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '3px 9px',
                            borderRadius: '999px',
                            background:
                              status.accessMode === 'action'
                                ? 'rgba(14, 165, 233, 0.3)'
                                : 'rgba(245, 158, 11, 0.22)',
                            border:
                              status.accessMode === 'action'
                                ? '1px solid rgba(56, 189, 248, 0.7)'
                                : '1px solid rgba(251, 191, 36, 0.55)',
                            color:
                              status.accessMode === 'action'
                                ? '#e0f2fe'
                                : '#fde68a',
                          }}
                        >
                          {status.accessMode === 'action'
                            ? '⚡ かいほうずみ'
                            : status.accessMode === 'family'
                              ? '🔒 アクション限定'
                              : '🔒 VRむこう（オフ）'}
                        </span>
                      </div>

                      <h3
                        style={{
                          margin: 0,
                          fontSize: '18px',
                          fontWeight: 900,
                          color: '#f0f9ff',
                        }}
                      >
                        {missionStage.titleJa}
                      </h3>
                      <p
                        style={{
                          margin: 0,
                          fontSize: '13px',
                          lineHeight: 1.55,
                          color: '#cbd5e1',
                        }}
                      >
                        {missionStage.descriptionJa}
                      </p>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {status.accessMode === 'action' && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={status.startWithTutorial}
                          onClick={() =>
                            onSetStartWithTutorial(!status.startWithTutorial)
                          }
                          style={{
                            width: '100%',
                            minHeight: '40px',
                            padding: '7px 12px',
                            borderRadius: '11px',
                            border: status.startWithTutorial
                              ? '1.5px solid rgba(56, 189, 248, 0.78)'
                              : '1px solid rgba(148, 163, 184, 0.38)',
                            background: status.startWithTutorial
                              ? 'rgba(14, 116, 144, 0.28)'
                              : 'rgba(15, 23, 42, 0.62)',
                            color: '#e0f2fe',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span
                              aria-hidden="true"
                              style={{
                                width: '18px',
                                height: '18px',
                                borderRadius: '5px',
                                border: status.startWithTutorial
                                  ? '1.5px solid #38bdf8'
                                  : '1.5px solid rgba(148, 163, 184, 0.65)',
                                background: status.startWithTutorial
                                  ? '#0ea5e9'
                                  : 'rgba(15, 23, 42, 0.8)',
                                color: '#031222',
                                fontWeight: 900,
                                fontSize: '12px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {status.startWithTutorial ? '✓' : ''}
                            </span>
                            <div>
                              <div
                                style={{
                                  fontSize: '12.5px',
                                  fontWeight: 800,
                                  color: status.startWithTutorial
                                    ? '#e0f2fe'
                                    : '#cbd5e1',
                                }}
                              >
                                🎓 チュートリアルから始める
                              </div>
                              <div
                                style={{
                                  fontSize: '11px',
                                  color: '#94a3b8',
                                }}
                              >
                                {status.chapter1TutorialCompleted
                                  ? '完了済み（普段は自動で本番Wave 1から開始）'
                                  : '初回ON（30〜60秒の操作＆『反転』ガイド）'}
                              </div>
                            </div>
                          </div>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '999px',
                              fontSize: '11px',
                              fontWeight: 800,
                              background: status.startWithTutorial
                                ? 'rgba(14, 165, 233, 0.35)'
                                : 'rgba(51, 65, 85, 0.6)',
                              color: status.startWithTutorial
                                ? '#7dd3fc'
                                : '#94a3b8',
                              flexShrink: 0,
                            }}
                          >
                            {status.startWithTutorial ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      )}
                      {status.accessMode === 'action' ? (
                        <button
                          type="button"
                          onClick={() => onStartStage('chapter1_lab')}
                          style={{ ...PRIMARY_BTN_STYLE, width: '100%' }}
                        >
                          ⚡ にんむ に ダイブする（0円）
                        </button>
                      ) : status.accessMode === 'family' ? (
                        <button
                          type="button"
                          onClick={() => onOpenGuardianModal('action')}
                          style={{ ...AMBER_BTN_STYLE, width: '100%' }}
                        >
                          🔒 ほごしゃ かくにん で かいほう
                        </button>
                      ) : (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px',
                          }}
                        >
                          <div
                            style={{
                              padding: '10px 12px',
                              borderRadius: '10px',
                              background: 'rgba(51, 65, 85, 0.52)',
                              border: '1px solid rgba(148, 163, 184, 0.35)',
                              color: '#cbd5e1',
                              fontSize: '12.5px',
                              fontWeight: 700,
                              textAlign: 'center',
                            }}
                          >
                            🔒 VRむこう（オフ）のため にゅうじょう できません
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenGuardianModal('action')}
                            style={{ ...SECONDARY_BTN_STYLE, width: '100%' }}
                          >
                            🔐 ほごしゃ せってい を ひらく
                          </button>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* 柱2: れんしゅう（ちゅうしょう れんしゅうしつ） */}
                  <section
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '16px',
                      borderRadius: '16px',
                      background:
                        status.accessMode !== 'disabled'
                          ? 'linear-gradient(160deg, rgba(6, 95, 70, 0.28), rgba(15, 37, 64, 0.8))'
                          : 'rgba(15, 23, 42, 0.72)',
                      border:
                        status.accessMode !== 'disabled'
                          ? '1.5px solid rgba(52, 211, 153, 0.72)'
                          : '1px solid rgba(148, 163, 184, 0.32)',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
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
                            fontSize: '11.5px',
                            fontWeight: 800,
                            color: '#6ee7b7',
                            letterSpacing: '0.08em',
                          }}
                        >
                          2. れんしゅう // {practiceStage.subtitleJa}
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '3px 9px',
                            borderRadius: '999px',
                            background: 'rgba(16, 185, 129, 0.25)',
                            border: '1px solid rgba(52, 211, 153, 0.65)',
                            color: '#d1fae5',
                          }}
                        >
                          {practiceStage.badgeJa}
                        </span>
                      </div>

                      <h3
                        style={{
                          margin: 0,
                          fontSize: '18px',
                          fontWeight: 900,
                          color: '#f0f9ff',
                        }}
                      >
                        {practiceStage.titleJa}
                      </h3>
                      <p
                        style={{
                          margin: 0,
                          fontSize: '13px',
                          lineHeight: 1.55,
                          color: '#cbd5e1',
                        }}
                      >
                        {practiceStage.descriptionJa}
                      </p>
                    </div>

                    <div>
                      {status.accessMode !== 'disabled' ? (
                        <button
                          type="button"
                          onClick={() => onStartStage('practice_abstract')}
                          style={{
                            ...PRIMARY_BTN_STYLE,
                            width: '100%',
                            background:
                              'linear-gradient(135deg, rgba(52, 211, 153, 0.94), rgba(34, 211, 238, 0.94))',
                            borderColor: 'rgba(110, 231, 183, 0.95)',
                          }}
                        >
                          ▶ れんしゅう に ダイブする（むりょう 0円）
                        </button>
                      ) : (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px',
                          }}
                        >
                          <div
                            style={{
                              padding: '10px 12px',
                              borderRadius: '10px',
                              background: 'rgba(51, 65, 85, 0.52)',
                              border: '1px solid rgba(148, 163, 184, 0.35)',
                              color: '#cbd5e1',
                              fontSize: '12.5px',
                              fontWeight: 700,
                              textAlign: 'center',
                            }}
                          >
                            🔒 VRむこう です。ほごしゃ せってい で ファミリー に すると 0円で あそべるよ！
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenGuardianModal('family')}
                            style={{ ...SECONDARY_BTN_STYLE, width: '100%' }}
                          >
                            🔐 ほごしゃ せってい で ファミリー にする
                          </button>
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* 柱3: こうぼう（そうび・きょうか） */}
              {lobbyTab === 'workshop' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: '12px',
                      background: 'rgba(14, 165, 233, 0.14)',
                      border: '1px solid rgba(56, 189, 248, 0.42)',
                      fontSize: '13px',
                      color: '#bae6fd',
                      fontWeight: 700,
                    }}
                  >
                    🔧 VRこうぼう ラインナップ（プレビュー）— すべて STEP 4 で かいほう よてい です。げんだいかい では こうにゅう できません（おかねは へりません）。
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: '12px',
                    }}
                  >
                    {VR_WORKSHOP_PREVIEW_ITEMS.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: '10px',
                          padding: '14px',
                          borderRadius: '14px',
                          background: 'rgba(15, 23, 42, 0.78)',
                          border: '1px solid rgba(56, 189, 248, 0.32)',
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontSize: '11.5px',
                              fontWeight: 800,
                              color: '#38bdf8',
                              marginBottom: '4px',
                            }}
                          >
                            {item.categoryJa}
                          </div>
                          <div
                            style={{
                              fontSize: '16px',
                              fontWeight: 900,
                              color: '#f0f9ff',
                              marginBottom: '6px',
                            }}
                          >
                            {item.nameJa}
                          </div>
                          <div
                            style={{
                              fontSize: '12.5px',
                              lineHeight: 1.5,
                              color: '#cbd5e1',
                            }}
                          >
                            {item.specJa}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled
                          style={{
                            minHeight: '38px',
                            padding: '8px 12px',
                            borderRadius: '10px',
                            border: '1px dashed rgba(148, 163, 184, 0.45)',
                            background: 'rgba(30, 41, 59, 0.55)',
                            color: '#94a3b8',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'not-allowed',
                          }}
                        >
                          🔒 {item.releaseStepLabel}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 柱4: じっせき・ずかん */}
              {lobbyTab === 'records' && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                    gap: '12px',
                  }}
                >
                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '14px',
                      background: 'rgba(15, 30, 52, 0.78)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: '12px', color: '#7dd3fc', fontWeight: 700 }}>
                      ダイブ かいすう
                    </div>
                    <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                      {status.save.totalDives}{' '}
                      <span style={{ fontSize: '14px', fontWeight: 700 }}>かい</span>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '14px',
                      background: 'rgba(15, 30, 52, 0.78)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: '12px', color: '#7dd3fc', fontWeight: 700 }}>
                      れんしゅうしつ クリア
                    </div>
                    <div
                      style={{
                        fontSize: '20px',
                        fontWeight: 900,
                        marginTop: '8px',
                        color: status.save.unlockedPracticeClear ? '#34d399' : '#cbd5e1',
                      }}
                    >
                      {status.save.unlockedPracticeClear ? '✨ クリアずみ' : 'みクリア'}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '14px',
                      background: 'rgba(15, 30, 52, 0.78)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: '12px', color: '#7dd3fc', fontWeight: 700 }}>
                      ベストスコア
                    </div>
                    <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                      {status.save.bestPracticeScore}{' '}
                      <span style={{ fontSize: '14px', fontWeight: 700 }}>pt</span>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '14px',
                      background: 'rgba(15, 30, 52, 0.78)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: '12px', color: '#7dd3fc', fontWeight: 700 }}>
                      ベストタイム
                    </div>
                    <div
                      style={{
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        fontVariantNumeric: 'tabular-nums',
                        fontSize: '22px',
                        fontWeight: 900,
                        marginTop: '6px',
                      }}
                    >
                      {formatVrTimeMs(status.save.bestPracticeTimeMs)}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '14px',
                      background: 'rgba(15, 30, 52, 0.78)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: '12px', color: '#7dd3fc', fontWeight: 700 }}>
                      げんざいの VRモード
                    </div>
                    <div style={{ fontSize: '18px', fontWeight: 900, marginTop: '8px' }}>
                      {getModeIcon(status.accessMode)} {modeInfo.ja}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#94a3b8', marginTop: '4px' }}>
                      {modeInfo.descJa}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* フッター（柱5: まちへ もどる） */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                flexWrap: 'wrap',
                paddingTop: '10px',
                borderTop: '1px solid rgba(56, 189, 248, 0.24)',
              }}
            >
              <div style={{ fontSize: '12.5px', color: '#94a3b8' }}>
                {modeInfo.descJa}
              </div>
              <button
                type="button"
                onClick={onCloseLobby}
                style={{ ...SECONDARY_BTN_STYLE, minWidth: '170px' }}
              >
                🏙️ まちへ もどる（Esc）
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. 保護者確認モーダル */}
      {showGuardian && guardianChallenge !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ほごしゃ せってい・かくにん"
          onPointerDown={stopPointer}
          onTouchStart={stopTouch}
          style={{ ...BACKDROP_STYLE, zIndex: 1260 }}
        >
          <div
            style={{
              ...GLASS_CARD_STYLE,
              width: 'min(600px, 94vw)',
              padding: '20px 22px',
              gap: '14px',
            }}
            onPointerDown={stopPointer}
            onTouchStart={stopTouch}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    letterSpacing: '0.14em',
                    color: '#fbbf24',
                  }}
                >
                  GUARDIAN SETTINGS // ほごしゃ せってい
                </div>
                <h2 style={{ margin: '2px 0 0', fontSize: '20px', fontWeight: 900 }}>
                  🔐 VRアクセスモード せってい
                </h2>
              </div>
              <span
                style={{
                  ...getModeBadgeStyle(status.accessMode),
                  padding: '5px 11px',
                  borderRadius: '999px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                }}
              >
                いま: {modeInfo.ja}
              </span>
            </div>

            {/* モード選択 3ボタン */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '10px',
              }}
            >
              {ACCESS_MODE_ORDER.map((mode) => {
                const isSelected = selectedGuardianMode === mode;
                const info = VR_ACCESS_MODE_LABELS[mode];
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setSelectedGuardianMode(mode);
                      setQuizFeedback(null);
                    }}
                    style={{
                      minHeight: '64px',
                      padding: '10px 8px',
                      borderRadius: '13px',
                      border: isSelected
                        ? '2px solid #38bdf8'
                        : '1px solid rgba(148, 163, 184, 0.35)',
                      background: isSelected
                        ? 'rgba(14, 165, 233, 0.25)'
                        : 'rgba(15, 23, 42, 0.72)',
                      color: '#f0f9ff',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                    }}
                  >
                    <span style={{ fontSize: '15px', fontWeight: 900 }}>
                      {getModeIcon(mode)} {info.ja}
                    </span>
                    <span style={{ fontSize: '11px', color: '#bae6fd' }}>
                      {mode === 'action' ? 'さんすう かくにん' : 'すぐ へんこうOK'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: '12px',
                background: 'rgba(15, 30, 52, 0.75)',
                border: '1px solid rgba(56, 189, 248, 0.28)',
                fontSize: '13px',
                color: '#cbd5e1',
              }}
            >
              <strong>{VR_ACCESS_MODE_LABELS[selectedGuardianMode].ja}:</strong>{' '}
              {VR_ACCESS_MODE_LABELS[selectedGuardianMode].descJa}
            </div>

            {/* アクション選択時: 算数クイズ4択 / 制限側選択時: 即時切替 */}
            {selectedGuardianMode === 'action' ? (
              status.accessMode === 'action' ? (
                <div
                  style={{
                    padding: '12px',
                    borderRadius: '12px',
                    background: 'rgba(16, 185, 129, 0.16)',
                    border: '1px solid rgba(52, 211, 153, 0.5)',
                    color: '#d1fae5',
                    fontSize: '13.5px',
                    fontWeight: 700,
                    textAlign: 'center',
                  }}
                >
                  ✅ すでに アクションモード が かいほう されています。
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    padding: '14px',
                    borderRadius: '14px',
                    background: 'rgba(8, 28, 52, 0.85)',
                    border: '1.5px solid rgba(251, 191, 36, 0.48)',
                  }}
                >
                  <div style={{ fontSize: '12.5px', color: '#fde68a', fontWeight: 700 }}>
                    ほごしゃ の ひと と いっしょに こたえ を えらんでね：
                  </div>
                  <div
                    style={{
                      textAlign: 'center',
                      fontSize: '26px',
                      fontWeight: 900,
                      letterSpacing: '0.06em',
                      color: '#f0f9ff',
                      padding: '6px 0',
                    }}
                  >
                    {guardianChallenge.questionText}
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: '10px',
                    }}
                  >
                    {guardianChallenge.choices.map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => handleGuardianChoiceClick(choice)}
                        style={{
                          minHeight: '52px',
                          borderRadius: '12px',
                          border: '1.5px solid rgba(56, 189, 248, 0.65)',
                          background: 'rgba(14, 48, 82, 0.88)',
                          color: '#f0f9ff',
                          fontSize: '20px',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        {choice}
                      </button>
                    ))}
                  </div>
                  {quizFeedback !== null && (
                    <div
                      role="status"
                      style={{
                        padding: '8px 12px',
                        borderRadius: '10px',
                        background: 'rgba(245, 158, 11, 0.2)',
                        border: '1px solid rgba(251, 191, 36, 0.6)',
                        color: '#fef3c7',
                        fontSize: '13px',
                        fontWeight: 700,
                        textAlign: 'center',
                      }}
                    >
                      💡 {quizFeedback}
                    </div>
                  )}
                </div>
              )
            ) : (
              <button
                type="button"
                onClick={() => onRequestAccessMode(selectedGuardianMode)}
                style={{ ...PRIMARY_BTN_STYLE, width: '100%', minHeight: '50px' }}
              >
                ✅ 「{VR_ACCESS_MODE_LABELS[selectedGuardianMode].ja}」に きりかえる
              </button>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={onCancelGuardianModal}
                style={{ ...SECONDARY_BTN_STYLE, minWidth: '170px' }}
              >
                もどる（へんこう しない）
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. 仮結果画面モーダル（result フェーズ） */}
      {showResult && resultSnapshot !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="VR かりリザルト"
          onPointerDown={stopPointer}
          onTouchStart={stopTouch}
          style={{ ...BACKDROP_STYLE, zIndex: 1250 }}
        >
          <div
            style={{
              ...GLASS_CARD_STYLE,
              width: 'min(620px, 94vw)',
              padding: '22px 24px',
              gap: '14px',
            }}
            onPointerDown={stopPointer}
            onTouchStart={stopTouch}
          >
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '4px 12px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 800,
                  background: isClearResult
                    ? 'rgba(16, 185, 129, 0.25)'
                    : 'rgba(245, 158, 11, 0.24)',
                  border: isClearResult
                    ? '1px solid rgba(52, 211, 153, 0.78)'
                    : '1px solid rgba(251, 191, 36, 0.75)',
                  color: isClearResult ? '#d1fae5' : '#fef3c7',
                }}
              >
                {isClearResult ? '✨ MISSION CLEAR' : '⏹ MISSION ABORTED'}
              </div>
              <h2
                style={{
                  margin: '8px 0 4px',
                  fontSize: '26px',
                  fontWeight: 900,
                  color: isClearResult ? '#6ee7b7' : '#fde68a',
                }}
              >
                {isClearResult ? 'せいこう！（CLEAR）' : 'ちゅうだん（ABORTED）'}
              </h2>
              <div style={{ fontSize: '14px', color: '#bae6fd', fontWeight: 700 }}>
                {resultSnapshot.stageTitleJa}
                {resultSnapshot.isNewBestScore && isClearResult && (
                  <span
                    style={{
                      marginLeft: '10px',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: 'rgba(250, 204, 21, 0.25)',
                      border: '1px solid rgba(250, 204, 21, 0.8)',
                      color: '#fef08a',
                      fontSize: '11.5px',
                    }}
                  >
                    🏆 NEW BEST!
                  </span>
                )}
              </div>
            </div>

            {/* スコア・タイム・仮報酬 */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '10px',
              }}
            >
              <div
                style={{
                  padding: '12px',
                  borderRadius: '13px',
                  background: 'rgba(15, 30, 52, 0.8)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '11.5px', color: '#7dd3fc', fontWeight: 700 }}>
                  タイム
                </div>
                <div
                  style={{
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontVariantNumeric: 'tabular-nums',
                    fontSize: '20px',
                    fontWeight: 900,
                    marginTop: '4px',
                  }}
                >
                  {formatVrTimeMs(resultSnapshot.elapsedMs)}
                </div>
              </div>

              <div
                style={{
                  padding: '12px',
                  borderRadius: '13px',
                  background: 'rgba(15, 30, 52, 0.8)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '11.5px', color: '#7dd3fc', fontWeight: 700 }}>
                  れんしゅうスコア
                </div>
                <div style={{ fontSize: '20px', fontWeight: 900, marginTop: '4px' }}>
                  {resultSnapshot.practiceScore}{' '}
                  <span style={{ fontSize: '12px' }}>pt</span>
                </div>
              </div>

              <div
                style={{
                  padding: '12px',
                  borderRadius: '13px',
                  background: 'rgba(15, 30, 52, 0.8)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '11.5px', color: '#7dd3fc', fontWeight: 700 }}>
                  かり ほうしゅう
                </div>
                <div
                  style={{
                    fontSize: '13.5px',
                    fontWeight: 800,
                    marginTop: '6px',
                    color: '#e0f2fe',
                  }}
                >
                  {resultSnapshot.mockRewardLabel}
                </div>
              </div>
            </div>

            <div
              style={{
                padding: '8px 12px',
                borderRadius: '10px',
                background: 'rgba(30, 41, 59, 0.72)',
                border: '1px solid rgba(148, 163, 184, 0.32)',
                fontSize: '12px',
                color: '#cbd5e1',
                textAlign: 'center',
              }}
            >
              ※ これは かり リザルト ひょうじ です。ほんばん の おさいふ（しょじきん）には かさん されません。
            </div>

            {/* 1〜2タップ操作 */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
                gap: '10px',
              }}
            >
              <button
                type="button"
                onClick={onRestartStage}
                style={{ ...PRIMARY_BTN_STYLE, minHeight: '50px' }}
              >
                🔄 もういちど（そくさいせん）
              </button>
              <button
                type="button"
                onClick={onReturnToLobby}
                style={{ ...SECONDARY_BTN_STYLE, minHeight: '50px' }}
              >
                🏛️ うけつけへ もどる
              </button>
              <button
                type="button"
                onClick={onExitToCity}
                style={{ ...SECONDARY_BTN_STYLE, minHeight: '50px' }}
              >
                🏙️ まちへ もどる
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 6. 世界観＆発展ブリーフィング導入モーダル（3ステップ・iPad横画面1画面完結） */}
      {showBriefing &&
        (() => {
          const cardIdx = Math.max(
            0,
            Math.min(VR_BRIEFING_CARDS.length - 1, briefingCardIdx),
          );
          const card = VR_BRIEFING_CARDS[cardIdx];
          const isFirst = cardIdx === 0;
          const isLast = cardIdx === VR_BRIEFING_CARDS.length - 1;
          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="ZERO FRONTIER せかいかん＆あそびかた ブリーフィング"
              onPointerDown={stopPointer}
              onTouchStart={stopTouch}
              style={{
                ...BACKDROP_STYLE,
                zIndex: 1260,
              }}
            >
              <div
                onPointerDown={stopPointer}
                onTouchStart={stopTouch}
                style={{
                  ...GLASS_CARD_STYLE,
                  width: 'min(860px, 94vw)',
                  maxHeight: 'min(580px, 88vh)',
                  padding: '20px 24px',
                  gap: '14px',
                  border: `1.5px solid ${card.borderRgba}`,
                  boxShadow: `0 24px 64px rgba(0, 8, 22, 0.78), 0 0 36px ${card.glowRgba}, inset 0 1px 0 rgba(186, 230, 253, 0.28)`,
                }}
              >
                {/* ヘッダー */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    paddingBottom: '10px',
                    borderBottom: '1px solid rgba(56, 189, 248, 0.26)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: '999px',
                        fontSize: '11.5px',
                        fontWeight: 900,
                        letterSpacing: '0.1em',
                        background: card.glowRgba,
                        border: `1px solid ${card.borderRgba}`,
                        color: card.accentColor,
                        fontFamily:
                          'ui-monospace, SFMono-Regular, Menlo, monospace',
                      }}
                    >
                      {card.stepBadge}
                    </span>
                    <span
                      style={{
                        fontSize: '13.5px',
                        fontWeight: 800,
                        color: '#bae6fd',
                        letterSpacing: '0.06em',
                      }}
                    >
                      ZERO FRONTIER BRIEFING // {card.categoryJa}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={onCloseBriefing}
                    style={{
                      ...SECONDARY_BTN_STYLE,
                      minHeight: '36px',
                      padding: '6px 14px',
                      fontSize: '12.5px',
                      color: '#cbd5e1',
                    }}
                  >
                    スキップ ✕
                  </button>
                </div>

                {/* メインビジュアル＆解説 */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '16px',
                    padding: '14px 16px',
                    borderRadius: '16px',
                    background: `linear-gradient(135deg, ${card.glowRgba}, rgba(10, 24, 46, 0.78))`,
                    border: `1px solid ${card.borderRgba}`,
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      width: '68px',
                      height: '68px',
                      borderRadius: '18px',
                      background: 'rgba(4, 15, 32, 0.78)',
                      border: `1.5px solid ${card.borderRgba}`,
                      boxShadow: `0 0 22px ${card.glowRgba}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '34px',
                      flexShrink: 0,
                    }}
                  >
                    {card.icon}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <h2
                      style={{
                        margin: 0,
                        fontSize: '20px',
                        lineHeight: 1.3,
                        fontWeight: 900,
                        color: '#f8fafc',
                      }}
                    >
                      {card.titleJa}
                    </h2>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '14px',
                        lineHeight: 1.6,
                        color: '#dbeafe',
                        fontWeight: 600,
                      }}
                    >
                      {card.bodyJa}
                    </p>
                  </div>
                </div>

                {/* 3ポイントハイライト（横並び1画面完結） */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: '10px',
                  }}
                >
                  {card.points.map((pt) => (
                    <div
                      key={pt.labelJa}
                      style={{
                        padding: '12px 13px',
                        borderRadius: '14px',
                        background: 'rgba(11, 27, 50, 0.82)',
                        border: '1px solid rgba(125, 211, 252, 0.28)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '5px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '7px',
                          fontSize: '13.5px',
                          fontWeight: 900,
                          color: card.accentColor,
                        }}
                      >
                        <span aria-hidden="true" style={{ fontSize: '18px' }}>
                          {pt.icon}
                        </span>
                        <span>{pt.labelJa}</span>
                      </div>
                      <div
                        style={{
                          fontSize: '12.5px',
                          lineHeight: 1.48,
                          color: '#cbd5e1',
                          fontWeight: 600,
                        }}
                      >
                        {pt.descJa}
                      </div>
                    </div>
                  ))}
                </div>

                {/* フッターナビゲーション（もどる・ドット・つぎへ／ロビーへ） */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    paddingTop: '6px',
                  }}
                >
                  <div style={{ minWidth: '130px', display: 'flex', gap: '8px' }}>
                    {!isFirst && (
                      <button
                        type="button"
                        onClick={() => setBriefingCardIdx((prev) => Math.max(0, prev - 1))}
                        style={{
                          ...SECONDARY_BTN_STYLE,
                          minHeight: '46px',
                          padding: '10px 16px',
                        }}
                      >
                        ◀ もどる
                      </button>
                    )}
                  </div>

                  {/* ステップドット */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                    }}
                  >
                    {VR_BRIEFING_CARDS.map((c, idx) => {
                      const active = idx === cardIdx;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-label={`${idx + 1}まいめ: ${c.categoryJa}`}
                          onClick={() => setBriefingCardIdx(idx)}
                          style={{
                            width: active ? '32px' : '12px',
                            height: '12px',
                            borderRadius: '999px',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            background: active
                              ? card.accentColor
                              : 'rgba(148, 163, 184, 0.42)',
                            boxShadow: active ? `0 0 12px ${card.accentColor}` : 'none',
                            transition: 'all 0.16s ease',
                          }}
                        />
                      );
                    })}
                  </div>

                  <div style={{ minWidth: '180px', display: 'flex', justifyContent: 'flex-end' }}>
                    {isLast ? (
                      <button
                        type="button"
                        onClick={onCloseBriefing}
                        style={{
                          ...PRIMARY_BTN_STYLE,
                          minHeight: '48px',
                          padding: '10px 22px',
                          fontSize: '15.5px',
                        }}
                      >
                        ⚡ ロビーへ すすむ！
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setBriefingCardIdx((prev) =>
                            Math.min(VR_BRIEFING_CARDS.length - 1, prev + 1),
                          )
                        }
                        style={{
                          ...PRIMARY_BTN_STYLE,
                          minHeight: '48px',
                          padding: '10px 22px',
                          fontSize: '15.5px',
                        }}
                      >
                        つぎへ ▶
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </>
  );
}
