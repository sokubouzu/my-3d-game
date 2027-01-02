import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  VR_ACCESS_MODE_LABELS,
  VR_STAGE_CATALOG,
  VR_ZCARD_CATALOG,
  type GuardianMathChallenge,
  type VrAccessMode,
  type VrStageCatalogEntry,
  type VrStageId,
  type VrSuitItemId,
  type VrZCardDef,
  type VrZCardId,
  type VrZCardRarity,
  type ZeroFrontierStatusSnapshot,
} from '../vr/vrTypes';
import {
  VR_SUIT_TIER_META,
  type VrCombatSePayload,
  type VrSuitEquipResult,
  type VrSuitPurchaseResult,
} from '../vr/vrCombatTypes';
import {
  buildAriaReceptionDialogue,
  buildOfficialRankingBoard,
  computeGlobalDiverPopulation,
  computeOverallVrSuitTier,
  computeWorldRankStats,
  computeZCardCombatModifiers,
  getShopCardAvailability,
  getZCardDefById,
  getZCardEquipSlotLimit,
  isBossAtlasUnlocked,
  isSector02CyberTakeshibaUnlocked,
  type VrCardEquipToggleResult,
  type VrCardIssueBulkResult,
  type VrCardIssueSingleResult,
  type VrShopBuyResult,
  type VrShopSellResult,
} from '../vr/vrCombatLogic';
import { VrStoryTheater } from './VrStoryTheater';
import { VrSuitHangarPanel } from './VrSuitHangarPanel';

export interface VrArenaUiProps {
  readonly status: ZeroFrontierStatusSnapshot;
  readonly fps: number;
  readonly walletBalance: number;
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
  readonly onIssueSingleCard: (dropId: string) => VrCardIssueSingleResult | null;
  readonly onIssueBulkNrCards: () => VrCardIssueBulkResult | null;
  readonly onBuyCardWithYen: (cardId: VrZCardId) => VrShopBuyResult | null;
  readonly onSellCardForYen: (cardId: VrZCardId) => VrShopSellResult | null;
  readonly onToggleEquipCard: (cardId: VrZCardId) => VrCardEquipToggleResult | null;
  readonly onEquipSuitItem?: (itemId: VrSuitItemId) => VrSuitEquipResult | null;
  readonly onPurchaseSuitItem?: (itemId: VrSuitItemId) => VrSuitPurchaseResult | null;
  readonly onPlayLobbySe?: (event: VrCombatSePayload) => void;
  /** PR #7: ストーリー導入シアター */
  readonly lowStimulus?: boolean;
  readonly onOpenStoryTheater?: (stageId: VrStageId) => void;
  readonly onCompleteStoryTheater?: (skipped: boolean) => void;
  readonly onCloseStoryTheater?: () => void;
  /** PHASE 7-ZF2: true の場合は stage HUD ＆ result 画面を VrCombatHud へ委譲し重複表示を防ぐ */
  readonly combatHudActive?: boolean;
}

type LobbyTabId = 'dive' | 'issuer' | 'shop' | 'equip' | 'suit' | 'ranking' | 'records';

function getZCardRarityStyle(rarity: VrZCardRarity): {
  readonly border: string;
  readonly bg: string;
  readonly badgeBg: string;
  readonly color: string;
  readonly glow: string;
} {
  switch (rarity) {
    case 'LEGEND':
      return {
        border: '#67e8f9',
        bg: 'linear-gradient(135deg, rgba(14, 165, 233, 0.28), rgba(168, 85, 247, 0.28), rgba(251, 191, 36, 0.22))',
        badgeBg: 'linear-gradient(135deg, #06b6d4, #a855f7, #f59e0b)',
        color: '#ecfeff',
        glow: '0 0 28px rgba(103, 232, 249, 0.55)',
      };
    case 'SSR':
      return {
        border: '#fbbf24',
        bg: 'linear-gradient(135deg, rgba(245, 158, 11, 0.28), rgba(180, 83, 9, 0.26))',
        badgeBg: 'linear-gradient(135deg, #f59e0b, #fde047)',
        color: '#fef08a',
        glow: '0 0 22px rgba(251, 191, 36, 0.45)',
      };
    case 'SR':
      return {
        border: '#c084fc',
        bg: 'linear-gradient(135deg, rgba(147, 51, 234, 0.26), rgba(79, 70, 229, 0.24))',
        badgeBg: 'linear-gradient(135deg, #9333ea, #c084fc)',
        color: '#f3e8ff',
        glow: '0 0 18px rgba(192, 132, 252, 0.36)',
      };
    case 'R':
      return {
        border: '#34d399',
        bg: 'linear-gradient(135deg, rgba(16, 185, 129, 0.22), rgba(6, 182, 212, 0.22))',
        badgeBg: 'linear-gradient(135deg, #059669, #34d399)',
        color: '#d1fae5',
        glow: '0 0 14px rgba(52, 211, 153, 0.28)',
      };
    case 'N':
      return {
        border: '#7dd3fc',
        bg: 'rgba(15, 37, 64, 0.78)',
        badgeBg: 'rgba(14, 116, 144, 0.9)',
        color: '#e0f2fe',
        glow: 'none',
      };
  }
}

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
  readonly specialGuide?: {
    readonly titleJa: string;
    readonly descJa: string;
    readonly steps: readonly string[];
    readonly hintJa: string;
  };
  readonly points: readonly {
    readonly icon: string;
    readonly labelJa: string;
    readonly descJa: string;
  }[];
}

const VR_BRIEFING_CARDS: readonly VrBriefingCardSpec[] = [
  {
    id: 'sector01_mission',
    stepBadge: 'BRIEFING 01 / 03',
    categoryJa: 'SECTOR-01：旧エネルギー研究所',
    icon: '🛰️',
    accentColor: '#38bdf8',
    borderRgba: 'rgba(56, 189, 248, 0.75)',
    glowRgba: 'rgba(14, 165, 233, 0.24)',
    titleJa: '公式鎮圧シナリオ — 統合AI『フロンティア』暴走を止めろ！',
    bodyJa:
      '都市インフラ統合AI『フロンティア』の暴走を想定した公式鎮圧シナリオ。侵食源である警備システムを無力化し、最深部の重装甲機『ATLAS-01』へ通じる電力ロックを解除することが公式ダイバー認定（RANK E）の条件だ！',
    points: [
      {
        icon: '🏭',
        labelJa: 'SECTOR-01：旧エネルギー研究所',
        descJa: '侵食コードに支配された警備ドローン＆ウォーカーを全3ウェーブで鎮圧！',
      },
      {
        icon: '🔓',
        labelJa: '電力ロック解除 ＆ ATLAS-01へ',
        descJa: '警備システムを突破し、最深部の重装甲機『ATLAS-01』への道を開け！',
      },
      {
        icon: '🎖️',
        labelJa: '公式ダイバー認定（RANK E）',
        descJa: 'セクター01認定試験クリアで RANK E へ昇格＆公式ランキング登録が解放！',
      },
    ],
  },
  {
    id: 'zero_nova_and_reversal',
    stepBadge: 'BRIEFING 02 / 03',
    categoryJa: '標準装備『ゼロ・ノヴァ』＆ 反転',
    icon: '⚡',
    accentColor: '#fbbf24',
    borderRgba: 'rgba(251, 191, 36, 0.8)',
    glowRgba: 'rgba(245, 158, 11, 0.24)',
    titleJa: '『反転』でエネルギーを奪い、標準必殺技『ゼロ・ノヴァ』炸裂！',
    bodyJa:
      '敵の赤い予告波が金・シアンに光る瞬間に「かいひ」すると『反転』発動！一気にエネルギーを回収して、全ダイバー共通の標準必殺技『ゼロ・ノヴァ』を叩き込もう！',
    specialGuide: {
      titleJa: '💥 標準装備 とくしゅ：『ゼロ・ノヴァ』',
      descJa:
        '反転や撃破でエネルギーを100%溜めると発動可能。周囲の敵をまとめて吹き飛ばし大ダメージを与える切り札！',
      steps: [
        '① 反転・撃破で100%チャージ',
        '②「とくしゅ」ボタンで発動',
        '③ 周囲の敵を一掃＆大ダメージ',
      ],
      hintJa: '※上位ランク＆データカードで別の必殺技へ換装可能',
    },
    points: [
      {
        icon: '✨',
        labelJa: '2段階『反転』（PERFECT / GOOD）',
        descJa: '光る瞬間のジャスト回避でエネルギー大量回復＆敵ひるみ＆強化弾！',
      },
      {
        icon: '💥',
        labelJa: '切り札『ゼロ・ノヴァ』',
        descJa: 'エネルギー100%で周囲の予告波も一掃し広範囲大ダメージ！',
      },
      {
        icon: '🔋',
        labelJa: '中央の制御端末でも補給OK',
        descJa: 'ピンチのときは端末起動でシールド回復＆エネルギー+35%！',
      },
    ],
  },
  {
    id: 'ranking_and_evolution',
    stepBadge: 'BRIEFING 03 / 03',
    categoryJa: '公式ランキング ＆ 能力進化',
    icon: '🏆',
    accentColor: '#34d399',
    borderRgba: 'rgba(52, 211, 153, 0.78)',
    glowRgba: 'rgba(16, 185, 129, 0.24)',
    titleJa: 'ダイバーランク昇格 ＆ 最深部ボス ATLAS-01 に挑め！',
    bodyJa:
      '模擬戦（Wave 1〜3）をクリアして公式ダイバー（RANK E）になると、最深部『重装甲機 ATLAS-01 鎮圧戦』が解放！装備中のZ-カードはそのまま反映され、撃破で RANK D 昇格＆高レア暗号化データを確定入手！',
    points: [
      {
        icon: '🧬',
        labelJa: 'Wave間 3択能力進化（全6種）',
        descJa: 'クロノ・リバースやカウンター・ショックなど、その場で戦闘スタイル強化！',
      },
      {
        icon: '🔥',
        labelJa: '最深部ボス：ATLAS-01（RANK E解放）',
        descJa: '反転＆必殺技で装甲を砕く『BREAK!』5秒間（ダメージ2.0倍）を狙い撃て！',
      },
      {
        icon: '🥇',
        labelJa: 'RANK D 昇格 ＆ 公式ランキング',
        descJa: 'ボス鎮圧で RANK D（アデプト）昇格・SSRショップ解禁・公式順位が大幅ジャンプ！',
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
    walletBalance,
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
    onIssueSingleCard,
    onIssueBulkNrCards,
    onBuyCardWithYen,
    onSellCardForYen,
    onToggleEquipCard,
    onEquipSuitItem,
    onPurchaseSuitItem,
    onPlayLobbySe,
    lowStimulus = false,
    onOpenStoryTheater,
    onCompleteStoryTheater,
    onCloseStoryTheater,
    combatHudActive = false,
  } = props;

  const [lobbyTab, setLobbyTab] = useState<LobbyTabId>('dive');
  const [expandedRankerId, setExpandedRankerId] = useState<string | null>(null);
  const [shopMode, setShopMode] = useState<'buy' | 'sell'>('buy');
  const [issuingFx, setIssuingFx] = useState<{
    readonly phase: 'scanning' | 'revealed';
    readonly card: VrZCardDef;
  } | null>(null);
  const [bulkSummary, setBulkSummary] = useState<{
    readonly count: number;
    readonly zcSpent: number;
    readonly names: readonly string[];
  } | null>(null);
  const issueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [briefingCardIdx, setBriefingCardIdx] = useState<number>(0);
  const [selectedGuardianMode, setSelectedGuardianMode] =
    useState<VrAccessMode>('action');
  const [quizFeedback, setQuizFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (status.lobbyModalOpen) {
      setLobbyTab('dive');
      setIssuingFx(null);
      setBulkSummary(null);
    } else if (issueTimerRef.current !== null) {
      clearTimeout(issueTimerRef.current);
      issueTimerRef.current = null;
    }
  }, [status.lobbyModalOpen]);

  useEffect(() => {
    return () => {
      if (issueTimerRef.current !== null) {
        clearTimeout(issueTimerRef.current);
        issueTimerRef.current = null;
      }
    };
  }, []);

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

  const showStoryTheater =
    status.storyTheaterStageId !== null && status.storyTheaterMode !== null;

  useEffect(() => {
    if (
      showStoryTheater ||
      (!status.lobbyModalOpen &&
        !status.guardianModalOpen &&
        !status.briefingModalOpen)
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
    showStoryTheater,
    status.lobbyModalOpen,
    status.guardianModalOpen,
    status.briefingModalOpen,
    onCloseLobby,
    onCloseBriefing,
    onCancelGuardianModal,
  ]);

  const resultSnapshot = status.resultSnapshot;
  const showBriefing =
    status.briefingModalOpen && !status.guardianModalOpen && !showStoryTheater;
  const showLobby =
    status.lobbyModalOpen &&
    !status.guardianModalOpen &&
    !showBriefing &&
    !showStoryTheater;
  const showGuardian = status.guardianModalOpen && guardianChallenge !== null;
  const showStageHud = !combatHudActive && status.phase === 'stage';
  const showResult =
    !combatHudActive && status.phase === 'result' && resultSnapshot !== null;
  const showBanner =
    status.blockedBannerMessage !== null || status.toastMessage !== null;
  const isClearResult =
    resultSnapshot !== null && resultSnapshot.outcome === 'clear';

  if (
    !showStoryTheater &&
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
  const bossStage = findStageEntry('chapter1_boss_atlas');
  const sector02Stage = findStageEntry('sector02_cyber_takeshiba');
  const practiceStage = findStageEntry('practice_abstract');
  const diverProfile = status.diverProfile;
  const isOfficialDiver = diverProfile.diverRank !== 'UNRANKED';
  const bossUnlocked = isBossAtlasUnlocked(
    diverProfile,
    status.save.chapter1Cleared,
  );
  const sector02Unlocked = isSector02CyberTakeshibaUnlocked(diverProfile);
  const economy = status.economy;
  const equipSlotLimit = getZCardEquipSlotLimit(diverProfile.diverRank);
  const activeZCardMods = computeZCardCombatModifiers(economy.equippedCardIds);
  const equippedCardDefs: VrZCardDef[] = [];
  for (let i = 0; i < economy.equippedCardIds.length; i += 1) {
    const def = getZCardDefById(economy.equippedCardIds[i]);
    if (def) equippedCardDefs.push(def);
  }
  const nrPendingCount = economy.pendingDrops.filter(
    (d) => d.rarity === 'N' || d.rarity === 'R',
  ).length;
  const ariaDialogue = buildAriaReceptionDialogue(diverProfile.diverRank);
  const globalPop = computeGlobalDiverPopulation(
    diverProfile,
    status.save.totalDives,
  );
  const worldStats = computeWorldRankStats(
    diverProfile,
    status.save.totalDives,
  );
  const rankingRows = buildOfficialRankingBoard(
    diverProfile,
    'キミ（プレイヤー）',
    status.save.totalDives,
  );
  const playerProvisionalRank = worldStats.worldRank;
  const currentSuitTier = computeOverallVrSuitTier(status.suitCustom);
  const currentSuitTierMeta = VR_SUIT_TIER_META[currentSuitTier];

  const selectLobbyTab = (tab: LobbyTabId) => {
    setLobbyTab(tab);
    onPlayLobbySe?.({ kind: 'ui_confirm', heavy: false });
  };

  const handleIssueSingleClick = (dropId: string) => {
    const res = onIssueSingleCard(dropId);
    if (!res || !res.ok || !res.issuedCard) return;
    const card = res.issuedCard;
    setBulkSummary(null);
    if (issueTimerRef.current !== null) {
      clearTimeout(issueTimerRef.current);
      issueTimerRef.current = null;
    }
    setIssuingFx({ phase: 'scanning', card });
    issueTimerRef.current = setTimeout(() => {
      issueTimerRef.current = null;
      setIssuingFx({ phase: 'revealed', card });
      onPlayLobbySe?.({ kind: 'card_issue_reveal', cardRarity: card.rarity });
    }, 480);
  };

  const handleIssueBulkNrClick = () => {
    const res = onIssueBulkNrCards();
    if (!res || !res.ok || res.issuedCards.length === 0) return;
    setIssuingFx(null);
    setBulkSummary({
      count: res.issuedCards.length,
      zcSpent: res.totalZcSpent,
      names: res.issuedCards.map((c) => `${c.icon} ${c.nameJa}`),
    });
  };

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
      {/* PR #7: モーションコミック式ストーリー導入シアター */}
      {showStoryTheater &&
        status.storyTheaterStageId !== null &&
        status.storyTheaterMode !== null && (
          <VrStoryTheater
            stageId={status.storyTheaterStageId}
            mode={status.storyTheaterMode}
            lowStimulus={lowStimulus}
            onComplete={(skipped) => onCompleteStoryTheater?.(skipped)}
            onCancelToLobby={() => onCloseStoryTheater?.()}
            onPlayStepSe={() =>
              onPlayLobbySe?.({ kind: 'ui_confirm', heavy: false })
            }
          />
        )}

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
                    padding: '6px 12px',
                    borderRadius: '999px',
                    fontSize: '12.5px',
                    fontWeight: 900,
                    background: isOfficialDiver
                      ? diverProfile.diverRank === 'RANK_D'
                        ? 'linear-gradient(135deg, rgba(249, 115, 22, 0.34), rgba(251, 191, 36, 0.36))'
                        : diverProfile.diverRank === 'RANK_C' ||
                            diverProfile.diverRank === 'RANK_B' ||
                            diverProfile.diverRank === 'RANK_A' ||
                            diverProfile.diverRank === 'RANK_S'
                          ? 'linear-gradient(135deg, rgba(6, 182, 212, 0.38), rgba(168, 85, 247, 0.38), rgba(251, 191, 36, 0.32))'
                          : 'linear-gradient(135deg, rgba(251, 191, 36, 0.28), rgba(14, 165, 233, 0.34))'
                      : 'rgba(30, 41, 59, 0.72)',
                    border: isOfficialDiver
                      ? diverProfile.diverRank === 'RANK_C' ||
                        diverProfile.diverRank === 'RANK_B' ||
                        diverProfile.diverRank === 'RANK_A' ||
                        diverProfile.diverRank === 'RANK_S'
                        ? '1.5px solid rgba(103, 232, 249, 0.92)'
                        : '1px solid rgba(253, 224, 71, 0.85)'
                      : '1px solid rgba(148, 163, 184, 0.55)',
                    color: isOfficialDiver ? '#fef08a' : '#cbd5e1',
                  }}
                >
                  🎖️ {ariaDialogue.rankBadgeJa}
                </span>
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

            {/* 受付アンドロイド『アリア』公式導入ダイアログ ＋ カッチョのひとこと */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                padding: '10px 14px',
                borderRadius: '14px',
                background:
                  'linear-gradient(135deg, rgba(8, 42, 74, 0.86), rgba(10, 25, 48, 0.9))',
                border: isOfficialDiver
                  ? '1.5px solid rgba(253, 224, 71, 0.58)'
                  : '1.5px solid rgba(56, 246, 255, 0.52)',
                boxShadow: 'inset 0 1px 0 rgba(186, 230, 253, 0.16)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '11px',
                    background:
                      'linear-gradient(135deg, rgba(14, 165, 233, 0.34), rgba(56, 246, 255, 0.22))',
                    border: '1.5px solid rgba(103, 232, 249, 0.82)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '18px',
                    flexShrink: 0,
                  }}
                >
                  🤖
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        fontFamily:
                          'ui-monospace, SFMono-Regular, Menlo, monospace',
                        fontSize: '10.5px',
                        fontWeight: 900,
                        letterSpacing: '0.1em',
                        color: '#67e8f9',
                      }}
                    >
                      {ariaDialogue.ariaTag}
                    </span>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 900,
                        color: '#f0f9ff',
                      }}
                    >
                      受付アンドロイド『{ariaDialogue.ariaNameJa}』
                    </span>
                  </div>
                  <div
                    style={{
                      marginTop: '2px',
                      fontSize: '13px',
                      lineHeight: 1.48,
                      color: '#e0f2fe',
                      fontWeight: 700,
                    }}
                  >
                    「{ariaDialogue.ariaLineJa}」
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '6px 10px',
                  borderRadius: '10px',
                  background: 'rgba(14, 116, 144, 0.24)',
                  border: '1px solid rgba(56, 189, 248, 0.36)',
                }}
              >
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 900,
                    color: '#fde047',
                    whiteSpace: 'nowrap',
                  }}
                >
                  ⚡ カッチョ：
                </span>
                <span
                  style={{
                    fontSize: '12.5px',
                    fontWeight: 800,
                    color: '#fef9c3',
                    lineHeight: 1.38,
                  }}
                >
                  「{ariaDialogue.kacchoLineJa}」
                </span>
              </div>
            </div>

            {/* 受付メニュー ナビゲーション ＋ 二層通貨残高バー（ZC / 現実の円） */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                onClick={() => selectLobbyTab('dive')}
                style={{
                  minHeight: '40px',
                  padding: '7px 11px',
                  borderRadius: '11px',
                  border:
                    lobbyTab === 'dive'
                      ? '1.5px solid #38bdf8'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                  background:
                    lobbyTab === 'dive'
                      ? 'rgba(14, 165, 233, 0.3)'
                      : 'rgba(15, 23, 42, 0.55)',
                  color: lobbyTab === 'dive' ? '#f0f9ff' : '#94a3b8',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                }}
              >
                🚀 にんむ
              </button>
              <button
                type="button"
                onClick={() => selectLobbyTab('issuer')}
                style={{
                  minHeight: '40px',
                  padding: '7px 11px',
                  borderRadius: '11px',
                  border:
                    lobbyTab === 'issuer'
                      ? '1.5px solid #67e8f9'
                      : economy.pendingDrops.length > 0
                        ? '1.5px solid rgba(56, 246, 255, 0.65)'
                        : '1px solid rgba(148, 163, 184, 0.3)',
                  background:
                    lobbyTab === 'issuer'
                      ? 'rgba(6, 182, 212, 0.32)'
                      : 'rgba(15, 23, 42, 0.55)',
                  color: lobbyTab === 'issuer' ? '#ecfeff' : '#67e8f9',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <span>🖨️ カード発行機</span>
                {economy.pendingDrops.length > 0 && (
                  <span
                    style={{
                      padding: '1px 6px',
                      borderRadius: '999px',
                      background: '#06b6d4',
                      color: '#031222',
                      fontSize: '11px',
                      fontWeight: 900,
                    }}
                  >
                    {economy.pendingDrops.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => selectLobbyTab('shop')}
                style={{
                  minHeight: '40px',
                  padding: '7px 11px',
                  borderRadius: '11px',
                  border:
                    lobbyTab === 'shop'
                      ? '1.5px solid #34d399'
                      : '1px solid rgba(52, 211, 153, 0.42)',
                  background:
                    lobbyTab === 'shop'
                      ? 'rgba(16, 185, 129, 0.3)'
                      : 'rgba(15, 23, 42, 0.55)',
                  color: lobbyTab === 'shop' ? '#ecfdf5' : '#6ee7b7',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                }}
              >
                💴 カードショップ
              </button>
              <button
                type="button"
                onClick={() => selectLobbyTab('equip')}
                style={{
                  minHeight: '40px',
                  padding: '7px 11px',
                  borderRadius: '11px',
                  border:
                    lobbyTab === 'equip'
                      ? '1.5px solid #c084fc'
                      : '1px solid rgba(192, 132, 252, 0.42)',
                  background:
                    lobbyTab === 'equip'
                      ? 'rgba(147, 51, 234, 0.3)'
                      : 'rgba(15, 23, 42, 0.55)',
                  color: lobbyTab === 'equip' ? '#faf5ff' : '#d8b4fe',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                }}
              >
                🃏 カード装備 ({economy.equippedCardIds.length}/{equipSlotLimit})
              </button>
              <button
                type="button"
                onClick={() => selectLobbyTab('suit')}
                style={{
                  minHeight: '40px',
                  padding: '7px 11px',
                  borderRadius: '11px',
                  border:
                    lobbyTab === 'suit'
                      ? `1.5px solid ${currentSuitTierMeta.borderColor}`
                      : '1px solid rgba(56, 189, 248, 0.42)',
                  background:
                    lobbyTab === 'suit'
                      ? 'rgba(14, 165, 233, 0.32)'
                      : 'rgba(15, 23, 42, 0.55)',
                  color: lobbyTab === 'suit' ? '#f0f9ff' : '#7dd3fc',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <span>🛡️ スーツ格納庫</span>
                <span
                  style={{
                    padding: '1px 5px',
                    borderRadius: '999px',
                    background: currentSuitTierMeta.badgeBg,
                    color: currentSuitTierMeta.textColor,
                    fontSize: '9.5px',
                    fontWeight: 900,
                    letterSpacing: '0.04em',
                  }}
                >
                  {currentSuitTierMeta.labelEn}
                </span>
              </button>
              <button
                type="button"
                onClick={() => selectLobbyTab('ranking')}
                style={{
                  minHeight: '40px',
                  padding: '7px 11px',
                  borderRadius: '11px',
                  border:
                    lobbyTab === 'ranking'
                      ? '1.5px solid #fde047'
                      : '1px solid rgba(251, 191, 36, 0.38)',
                  background:
                    lobbyTab === 'ranking'
                      ? 'rgba(245, 158, 11, 0.28)'
                      : 'rgba(15, 23, 42, 0.55)',
                  color: lobbyTab === 'ranking' ? '#fef9c3' : '#fde68a',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                }}
              >
                🏆 ランキング
              </button>
              <button
                type="button"
                onClick={() => selectLobbyTab('records')}
                style={{
                  minHeight: '40px',
                  padding: '7px 11px',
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
                  fontSize: '12.5px',
                  cursor: 'pointer',
                }}
              >
                📊 じっせき
              </button>
              <div style={{ flex: 1 }} />
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '5px 10px',
                  borderRadius: '10px',
                  background: 'rgba(6, 28, 48, 0.85)',
                  border: '1px solid rgba(56, 246, 255, 0.45)',
                  fontSize: '12px',
                  fontWeight: 900,
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                }}
              >
                <span style={{ color: '#67e8f9' }}>
                  💎 {economy.zc.toLocaleString()} ZC
                </span>
                <span style={{ color: '#475569' }}>|</span>
                <span style={{ color: '#6ee7b7' }}>
                  💴 ¥{walletBalance.toLocaleString('en-US')}
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseLobby}
                style={{
                  ...SECONDARY_BTN_STYLE,
                  minHeight: '40px',
                  padding: '7px 12px',
                  fontSize: '13px',
                }}
              >
                🏙️ もどる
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
                    gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))',
                    gap: '14px',
                  }}
                >
                  {/* 柱1A: にんむ（SECTOR-01 模擬戦 Wave 1〜3） */}
                  <section
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '10px',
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
                          OFFICIAL SCENARIO // {missionStage.subtitleJa}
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
                          fontSize: '17.5px',
                          fontWeight: 900,
                          color: '#f0f9ff',
                        }}
                      >
                        SECTOR-01 模擬戦（Wave 1〜3）
                      </h3>
                      <p
                        style={{
                          margin: 0,
                          fontSize: '12.5px',
                          lineHeight: 1.52,
                          color: '#cbd5e1',
                        }}
                      >
                        都市インフラ統合AI『フロンティア』の暴走を想定した公式鎮圧シナリオ。クリアで公式ダイバー（RANK E）認定・ZC＆暗号化Z-カードデータを獲得！
                      </p>

                      {/* 現在の装備Z-カード＆アクティブ必殺技サマリー */}
                      <div
                        style={{
                          padding: '9px 11px',
                          borderRadius: '11px',
                          background:
                            'linear-gradient(135deg, rgba(120, 53, 15, 0.34), rgba(12, 36, 62, 0.8))',
                          border: '1px solid rgba(251, 191, 36, 0.58)',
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
                            gap: '8px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div
                            style={{
                              fontSize: '12px',
                              fontWeight: 900,
                              color: '#fde047',
                            }}
                          >
                            {activeZCardMods.specialMoveIcon} 現在のとくしゅ：『
                            {activeZCardMods.specialMoveLabelEn}』（
                            {activeZCardMods.specialMoveLabelJa}）
                          </div>
                          <button
                            type="button"
                            onClick={() => selectLobbyTab('equip')}
                            style={{
                              padding: '2px 8px',
                              borderRadius: '8px',
                              border: '1px solid rgba(192, 132, 252, 0.7)',
                              background: 'rgba(88, 28, 135, 0.45)',
                              color: '#f3e8ff',
                              fontSize: '11px',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            🃏 装備変更 ({economy.equippedCardIds.length}/{equipSlotLimit})
                          </button>
                        </div>
                        {equippedCardDefs.length > 0 ? (
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: '5px',
                            }}
                          >
                            {equippedCardDefs.map((c) => (
                              <span
                                key={c.id}
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 800,
                                  padding: '2px 7px',
                                  borderRadius: '999px',
                                  background: 'rgba(15, 23, 42, 0.78)',
                                  border: `1px solid ${c.accentColor}`,
                                  color: '#f0f9ff',
                                }}
                              >
                                {c.icon} {c.nameJa}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div
                            style={{
                              fontSize: '11.5px',
                              lineHeight: 1.45,
                              color: '#fef3c7',
                              fontWeight: 600,
                            }}
                          >
                            標準必殺技『ゼロ・ノヴァ』装備中。Z-カードを装備すると専用必殺技や特殊能力へ換装できるよ！
                          </div>
                        )}
                      </div>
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
                                🎓 チュートリアル＆自由練習から始める
                              </div>
                              <div
                                style={{
                                  fontSize: '11px',
                                  color: '#94a3b8',
                                }}
                              >
                                {status.chapter1TutorialCompleted
                                  ? '完了済み（普段は模擬戦 Wave 1 から開始）'
                                  : '初回ON（反転＆ゼロ・ノヴァを納得いくまで練習可能）'}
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
                          ⚡ 模擬戦（Wave 1〜3）へ ダイブ（0円）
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
                      {onOpenStoryTheater && (
                        <button
                          type="button"
                          onClick={() => onOpenStoryTheater('chapter1_lab')}
                          style={{
                            ...SECONDARY_BTN_STYLE,
                            width: '100%',
                            minHeight: '38px',
                            fontSize: '12.5px',
                            borderColor: 'rgba(56, 246, 255, 0.55)',
                          }}
                        >
                          🎬 ストーリー
                        </button>
                      )}
                    </div>
                  </section>

                  {/* 柱1B: 第1章クライマックス ボス戦（SECTOR-01 最深部：重装甲機 ATLAS-01 鎮圧戦） */}
                  <section
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '16px',
                      borderRadius: '16px',
                      background:
                        bossUnlocked && status.accessMode === 'action'
                          ? 'linear-gradient(160deg, rgba(153, 27, 27, 0.38), rgba(67, 20, 7, 0.72), rgba(15, 23, 42, 0.88))'
                          : 'linear-gradient(160deg, rgba(69, 10, 10, 0.34), rgba(15, 23, 42, 0.82))',
                      border:
                        bossUnlocked && status.accessMode === 'action'
                          ? '1.5px solid rgba(251, 146, 60, 0.86)'
                          : '1.5px solid rgba(248, 113, 113, 0.42)',
                      boxShadow:
                        bossUnlocked && status.accessMode === 'action'
                          ? '0 0 24px rgba(234, 88, 12, 0.24)'
                          : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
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
                            fontSize: '11.5px',
                            fontWeight: 900,
                            color: '#fdba74',
                            letterSpacing: '0.08em',
                          }}
                        >
                          DEEP REACTOR BOSS // {bossStage.subtitleJa}
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 900,
                            padding: '3px 9px',
                            borderRadius: '999px',
                            background: !bossUnlocked
                              ? 'rgba(127, 29, 29, 0.55)'
                              : status.accessMode === 'action'
                                ? 'rgba(234, 88, 12, 0.36)'
                                : 'rgba(245, 158, 11, 0.22)',
                            border: !bossUnlocked
                              ? '1px solid rgba(248, 113, 113, 0.65)'
                              : status.accessMode === 'action'
                                ? '1px solid rgba(251, 146, 60, 0.88)'
                                : '1px solid rgba(251, 191, 36, 0.55)',
                            color: !bossUnlocked
                              ? '#fecaca'
                              : status.accessMode === 'action'
                                ? '#ffedd5'
                                : '#fde68a',
                          }}
                        >
                          {!bossUnlocked
                            ? '🔒 RANK E で解放'
                            : status.accessMode === 'action'
                              ? '🔥 挑戦可能'
                              : status.accessMode === 'family'
                                ? '🔒 アクション限定'
                                : '🔒 VRむこう（オフ）'}
                        </span>
                      </div>

                      <h3
                        style={{
                          margin: 0,
                          fontSize: '17.5px',
                          fontWeight: 900,
                          color: '#fff7ed',
                          lineHeight: 1.32,
                        }}
                      >
                        SECTOR-01 最深部：重装甲機 ATLAS-01 鎮圧戦
                      </h3>

                      <p
                        style={{
                          margin: 0,
                          fontSize: '12.5px',
                          lineHeight: 1.52,
                          color: '#fed7aa',
                        }}
                      >
                        全高4.5mの四脚重装甲ボスが溶鉱炉リアクターで起動！熱線スイープ・四脚プレス・ミサイル斉射を反転で切り抜け、装甲を砕く『BREAK!』5秒間（ダメージ2.0倍）に全火力を叩き込め！
                      </p>

                      {/* ボス報酬・装備反映・最速記録サマリー */}
                      <div
                        style={{
                          padding: '9px 11px',
                          borderRadius: '11px',
                          background: 'rgba(28, 12, 12, 0.72)',
                          border: '1px solid rgba(251, 146, 60, 0.5)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '5px',
                          fontSize: '11.5px',
                        }}
                      >
                        <div style={{ color: '#fef08a', fontWeight: 900 }}>
                          💎 報酬：500〜900 ZC（初回 +300 ZC）＋ 暗号化データ 2個確定（SSR / LEGEND高確率）
                        </div>
                        <div style={{ color: '#bae6fd', fontWeight: 700 }}>
                          🎖️ 初回撃破で <strong style={{ color: '#fde047' }}>RANK D（アデプト）</strong> へ昇格 ／ 装備中のZ-カード（{economy.equippedCardIds.length}枚）＆強化そのまま反映
                        </div>
                        {diverProfile.fastestAtlasSec !== null && (
                          <div
                            style={{
                              color: '#6ee7b7',
                              fontWeight: 800,
                              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                            }}
                          >
                            ⚡ 最速撃破：{formatVrTimeMs(Math.round(diverProfile.fastestAtlasSec * 1000))}（鎮圧 {diverProfile.atlasClearCount}回）
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {!bossUnlocked ? (
                        <div
                          style={{
                            padding: '10px 12px',
                            borderRadius: '11px',
                            background: 'rgba(69, 10, 10, 0.62)',
                            border: '1px solid rgba(248, 113, 113, 0.55)',
                            color: '#fecaca',
                            fontSize: '12px',
                            fontWeight: 800,
                            lineHeight: 1.48,
                            textAlign: 'center',
                          }}
                        >
                          🔒 セクター01模擬戦をクリアして公式ダイバー（RANK E）になると解放
                        </div>
                      ) : status.accessMode === 'action' ? (
                        <button
                          type="button"
                          onClick={() => onStartStage('chapter1_boss_atlas')}
                          style={{
                            ...PRIMARY_BTN_STYLE,
                            width: '100%',
                            background:
                              'linear-gradient(135deg, #dc2626 0%, #ea580c 52%, #f59e0b 100%)',
                            border: '1.5px solid #fed7aa',
                            color: '#ffffff',
                            boxShadow: '0 8px 24px rgba(234, 88, 12, 0.45)',
                          }}
                        >
                          🔥 ATLAS-01 鎮圧戦 へ ダイブ（0円）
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
                        <button
                          type="button"
                          onClick={() => onOpenGuardianModal('action')}
                          style={{ ...SECONDARY_BTN_STYLE, width: '100%' }}
                        >
                          🔐 ほごしゃ せってい を ひらく
                        </button>
                      )}
                      {onOpenStoryTheater && (
                        <button
                          type="button"
                          onClick={() => onOpenStoryTheater('chapter1_boss_atlas')}
                          style={{
                            ...SECONDARY_BTN_STYLE,
                            width: '100%',
                            minHeight: '38px',
                            fontSize: '12.5px',
                            borderColor: 'rgba(251, 146, 60, 0.58)',
                          }}
                        >
                          🎬 ストーリー
                        </button>
                      )}
                    </div>
                  </section>

                  {/* 柱1C: 第2章 公開リーグ本戦（SECTOR-02：電脳竹芝ベイサイド） */}
                  <section
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '16px',
                      borderRadius: '16px',
                      background:
                        sector02Unlocked && status.accessMode === 'action'
                          ? 'linear-gradient(160deg, rgba(14, 116, 144, 0.36), rgba(88, 28, 135, 0.44), rgba(15, 23, 42, 0.88))'
                          : 'linear-gradient(160deg, rgba(30, 27, 75, 0.38), rgba(15, 23, 42, 0.82))',
                      border:
                        sector02Unlocked && status.accessMode === 'action'
                          ? '1.5px solid rgba(56, 246, 255, 0.86)'
                          : '1.5px solid rgba(167, 139, 250, 0.42)',
                      boxShadow:
                        sector02Unlocked && status.accessMode === 'action'
                          ? '0 0 24px rgba(56, 246, 255, 0.22)'
                          : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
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
                            fontSize: '11.5px',
                            fontWeight: 900,
                            color: '#67e8f9',
                            letterSpacing: '0.08em',
                          }}
                        >
                          {sector02Stage.subtitleJa}
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 900,
                            padding: '3px 9px',
                            borderRadius: '999px',
                            background: !sector02Unlocked
                              ? 'rgba(76, 29, 149, 0.55)'
                              : status.accessMode === 'action'
                                ? 'rgba(6, 182, 212, 0.32)'
                                : 'rgba(245, 158, 11, 0.22)',
                            border: !sector02Unlocked
                              ? '1px solid rgba(196, 181, 253, 0.65)'
                              : status.accessMode === 'action'
                                ? '1px solid rgba(56, 246, 255, 0.88)'
                                : '1px solid rgba(251, 191, 36, 0.55)',
                            color: !sector02Unlocked
                              ? '#e9d5ff'
                              : status.accessMode === 'action'
                                ? '#ecfeff'
                                : '#fde68a',
                          }}
                        >
                          {!sector02Unlocked
                            ? '🔒 RANK D で解放'
                            : status.accessMode === 'action'
                              ? '⚡ 公開リーグ本戦'
                              : status.accessMode === 'family'
                                ? '🔒 アクション限定'
                                : '🔒 VRむこう（オフ）'}
                        </span>
                      </div>

                      <h3
                        style={{
                          margin: 0,
                          fontSize: '17.5px',
                          fontWeight: 900,
                          color: '#ecfeff',
                          lineHeight: 1.32,
                        }}
                      >
                        {sector02Stage.titleJa}
                      </h3>

                      <p
                        style={{
                          margin: 0,
                          fontSize: '12.5px',
                          lineHeight: 1.52,
                          color: '#cffafe',
                        }}
                      >
                        {sector02Stage.descriptionJa}
                      </p>

                      {/* 電脳竹芝フィールド仕様・報酬サマリー */}
                      <div
                        style={{
                          padding: '9px 11px',
                          borderRadius: '11px',
                          background: 'rgba(10, 18, 46, 0.76)',
                          border: '1px solid rgba(56, 246, 255, 0.45)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '5px',
                          fontSize: '11.5px',
                        }}
                      >
                        <div style={{ color: '#67e8f9', fontWeight: 900 }}>
                          🌆 推奨：RANK D〜 ／ 狙撃ドローン・暴走データリレー2基・OVERCLOCK決戦（全3 Phase）
                        </div>
                        <div style={{ color: '#fef08a', fontWeight: 800 }}>
                          💎 本戦報酬：700〜1,200 ZC（初回+350 / BLAZE撃破+250）＋ 暗号化データ 2〜3個（1枠SR+確定）／ RANK C昇格＆Z-カード枠3解放
                        </div>
                        {(diverProfile.fastestSector02Sec !== null ||
                          diverProfile.beatBlazeRecord) && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              flexWrap: 'wrap',
                              marginTop: '2px',
                            }}
                          >
                            {diverProfile.fastestSector02Sec !== null && (
                              <span
                                style={{
                                  color: '#a5f3fc',
                                  fontWeight: 900,
                                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                }}
                              >
                                ⏱ 最速記録：
                                {String(
                                  Math.floor(diverProfile.fastestSector02Sec / 60),
                                ).padStart(2, '0')}
                                :
                                {(diverProfile.fastestSector02Sec % 60)
                                  .toFixed(1)
                                  .padStart(4, '0')}
                              </span>
                            )}
                            {diverProfile.beatBlazeRecord && (
                              <span
                                style={{
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background:
                                    'linear-gradient(90deg, rgba(249, 115, 22, 0.36), rgba(219, 39, 119, 0.36))',
                                  border: '1px solid #fb923c',
                                  color: '#fef08a',
                                  fontSize: '10.5px',
                                  fontWeight: 900,
                                }}
                              >
                                🏆 #2 BLAZE 記録撃破済
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {!sector02Unlocked ? (
                        <div
                          style={{
                            padding: '10px 12px',
                            borderRadius: '11px',
                            background: 'rgba(46, 16, 101, 0.62)',
                            border: '1px solid rgba(196, 181, 253, 0.55)',
                            color: '#e9d5ff',
                            fontSize: '12px',
                            fontWeight: 800,
                            lineHeight: 1.48,
                            textAlign: 'center',
                          }}
                        >
                          🔒 セクター01最深部の ATLAS-01 を撃破し RANK D になると解放
                        </div>
                      ) : status.accessMode === 'action' ? (
                        <button
                          type="button"
                          onClick={() => onStartStage('sector02_cyber_takeshiba')}
                          style={{
                            ...PRIMARY_BTN_STYLE,
                            width: '100%',
                            background:
                              'linear-gradient(135deg, #0284c7 0%, #06b6d4 48%, #a855f7 100%)',
                            border: '1.5px solid #a5f3fc',
                            color: '#ffffff',
                            boxShadow: '0 8px 24px rgba(6, 182, 212, 0.42)',
                          }}
                        >
                          ⚡ 電脳竹芝ベイサイド へ ダイブ（0円）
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
                        <button
                          type="button"
                          onClick={() => onOpenGuardianModal('action')}
                          style={{ ...SECONDARY_BTN_STYLE, width: '100%' }}
                        >
                          🔐 ほごしゃ せってい を ひらく
                        </button>
                      )}
                      {onOpenStoryTheater && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenStoryTheater('sector02_cyber_takeshiba')
                          }
                          style={{
                            ...SECONDARY_BTN_STYLE,
                            width: '100%',
                            minHeight: '38px',
                            fontSize: '12.5px',
                            borderColor: 'rgba(232, 121, 249, 0.58)',
                          }}
                        >
                          🎬 ストーリー
                        </button>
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

              {/* 公式世界ランキングボード ＆ 伝説ランカー図鑑 タブ（PR #8） */}
              {lobbyTab === 'ranking' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {/* ライブ増加型グローバル競技人口ティッカー＆自順位サマリー */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      padding: '11px 14px',
                      borderRadius: '14px',
                      background:
                        'linear-gradient(135deg, rgba(120, 53, 15, 0.36), rgba(14, 116, 144, 0.3))',
                      border: '1.5px solid rgba(253, 224, 71, 0.6)',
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
                      <div>
                        <div
                          style={{
                            fontFamily:
                              'ui-monospace, SFMono-Regular, Menlo, monospace',
                            fontSize: '11px',
                            fontWeight: 900,
                            letterSpacing: '0.1em',
                            color: '#fde047',
                          }}
                        >
                          {globalPop.formattedHeaderJa}
                        </div>
                        <div
                          style={{
                            fontSize: '13px',
                            fontWeight: 800,
                            color: '#f0f9ff',
                            marginTop: '2px',
                          }}
                        >
                          世界 1,000 万人超リーグ・伝説ランカー図鑑（各行タップでエピソード詳細）
                        </div>
                      </div>
                      <div
                        style={{
                          padding: '5px 12px',
                          borderRadius: '999px',
                          background:
                            playerProvisionalRank !== null
                              ? 'rgba(14, 165, 233, 0.34)'
                              : 'rgba(51, 65, 85, 0.68)',
                          border:
                            playerProvisionalRank !== null
                              ? '1.5px solid rgba(56, 246, 255, 0.85)'
                              : '1px solid rgba(148, 163, 184, 0.45)',
                          fontFamily:
                            'ui-monospace, SFMono-Regular, Menlo, monospace',
                          fontSize: '12px',
                          fontWeight: 900,
                          color:
                            playerProvisionalRank !== null ? '#a5f3fc' : '#cbd5e1',
                        }}
                      >
                        {playerProvisionalRank !== null
                          ? `世界 ${playerProvisionalRank.toLocaleString('en-US')}位（${worldStats.topPercentLabelJa}）`
                          : '現在順位：UNRANKED（圏外）'}
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                        paddingTop: '5px',
                        borderTop: '1px solid rgba(253, 224, 71, 0.25)',
                        fontSize: '11.5px',
                        fontWeight: 800,
                      }}
                    >
                      <span style={{ color: '#6ee7b7' }}>
                        ● LIVE 登録ダイバー総数：{globalPop.totalDivers.toLocaleString('en-US')} 人（今日 +{globalPop.dailyNewDivers.toLocaleString('en-US')} 人）
                      </span>
                      <span style={{ color: '#fef08a' }}>
                        次の節目：{worldStats.nextMilestoneLabelJa}
                      </span>
                    </div>
                  </div>

                  {/* 伝説ランカー4名（タップ展開式図鑑）＋ プレイヤー現在位置 */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {rankingRows.map((row) => {
                      const isTop1 = row.rank === 1 && !row.isPlayer;
                      const isTop2 = row.rank === 2 && !row.isPlayer;
                      const isTop3 = row.rank === 3 && !row.isPlayer;
                      const isGatekeeper = Boolean(row.isGatekeeper);
                      const rowId = row.id ?? row.callsign;
                      const isExpandable = !row.isPlayer && Boolean(row.legendEpisodeJa);
                      const isExpanded = isExpandable && expandedRankerId === rowId;
                      const medal = row.isPlayer
                        ? row.rank !== null
                          ? '⭐'
                          : '🎯'
                        : isTop1
                          ? '🥇'
                          : isTop2
                            ? '🥈'
                            : isTop3
                              ? '🥉'
                              : isGatekeeper
                                ? '🛡️'
                                : '🏅';
                      const toggleExpand = () => {
                        if (!isExpandable) return;
                        setExpandedRankerId((prev) =>
                          prev === rowId ? null : rowId,
                        );
                        onPlayLobbySe?.({ kind: 'ui_confirm', heavy: false });
                      };
                      return (
                        <div
                          key={`${row.isPlayer ? 'player' : rowId}-${row.rankLabelJa}`}
                          style={{
                            borderRadius: '14px',
                            background: row.isPlayer
                              ? 'linear-gradient(135deg, rgba(14, 116, 144, 0.42), rgba(245, 158, 11, 0.22))'
                              : isTop1
                                ? 'linear-gradient(135deg, rgba(120, 53, 15, 0.4), rgba(15, 23, 42, 0.88))'
                                : isGatekeeper
                                  ? 'linear-gradient(135deg, rgba(30, 58, 138, 0.36), rgba(15, 23, 42, 0.88))'
                                  : 'rgba(15, 28, 48, 0.86)',
                            border: row.isPlayer
                              ? '2px solid rgba(56, 246, 255, 0.9)'
                              : isExpanded
                                ? '1.5px solid #fde047'
                                : isTop1
                                  ? '1.5px solid rgba(253, 224, 71, 0.72)'
                                  : isGatekeeper
                                    ? '1.5px solid rgba(96, 165, 250, 0.65)'
                                    : '1px solid rgba(56, 189, 248, 0.34)',
                            boxShadow: row.isPlayer
                              ? '0 0 20px rgba(56, 246, 255, 0.24)'
                              : isExpanded
                                ? '0 0 18px rgba(253, 224, 71, 0.22)'
                                : 'none',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            role={isExpandable ? 'button' : undefined}
                            tabIndex={isExpandable ? 0 : undefined}
                            aria-expanded={isExpandable ? isExpanded : undefined}
                            onClick={isExpandable ? toggleExpand : undefined}
                            onKeyDown={
                              isExpandable
                                ? (e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      toggleExpand();
                                    }
                                  }
                                : undefined
                            }
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '12px',
                              flexWrap: 'wrap',
                              padding: '11px 14px',
                              cursor: isExpandable ? 'pointer' : 'default',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '11px',
                                flex: 1,
                                minWidth: '240px',
                              }}
                            >
                              <div
                                style={{
                                  minWidth: row.isPlayer
                                    ? '118px'
                                    : isGatekeeper
                                      ? '72px'
                                      : '58px',
                                  padding: '6px 9px',
                                  borderRadius: '10px',
                                  background: row.isPlayer
                                    ? 'rgba(6, 24, 46, 0.86)'
                                    : 'rgba(2, 12, 26, 0.78)',
                                  border: row.isPlayer
                                    ? '1px solid rgba(56, 246, 255, 0.72)'
                                    : '1px solid rgba(148, 163, 184, 0.36)',
                                  textAlign: 'center',
                                  fontFamily:
                                    'ui-monospace, SFMono-Regular, Menlo, monospace',
                                  fontWeight: 900,
                                  fontSize: row.isPlayer ? '11.5px' : '14px',
                                  color: row.isPlayer
                                    ? '#a5f3fc'
                                    : isTop1
                                      ? '#fde047'
                                      : isGatekeeper
                                        ? '#93c5fd'
                                        : '#e0f2fe',
                                }}
                              >
                                {medal} {row.rankLabelJa}
                              </div>

                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '7px',
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <span
                                    style={{
                                      fontSize: '15px',
                                      fontWeight: 900,
                                      color: row.isPlayer ? '#ecfeff' : '#f8fafc',
                                    }}
                                  >
                                    {row.nameJa}（{row.callsign}）
                                  </span>
                                  <span
                                    style={{
                                      fontSize: '10px',
                                      fontWeight: 900,
                                      padding: '2px 7px',
                                      borderRadius: '999px',
                                      background: row.isPlayer
                                        ? 'rgba(253, 224, 71, 0.22)'
                                        : 'rgba(14, 165, 233, 0.22)',
                                      border: row.isPlayer
                                        ? '1px solid rgba(253, 224, 71, 0.7)'
                                        : '1px solid rgba(56, 189, 248, 0.5)',
                                      color: row.isPlayer ? '#fef08a' : '#bae6fd',
                                    }}
                                  >
                                    {row.diverRankLabel}
                                  </span>
                                  {row.isPlayer && row.topPercentLabelJa && (
                                    <span
                                      style={{
                                        fontSize: '10px',
                                        fontWeight: 900,
                                        padding: '2px 7px',
                                        borderRadius: '999px',
                                        background: 'rgba(16, 185, 129, 0.24)',
                                        border: '1px solid rgba(52, 211, 153, 0.65)',
                                        color: '#6ee7b7',
                                      }}
                                    >
                                      {row.topPercentLabelJa}
                                    </span>
                                  )}
                                  {!row.isPlayer && row.prizeLabelJa && (
                                    <span
                                      style={{
                                        fontSize: '10px',
                                        fontWeight: 900,
                                        padding: '2px 7px',
                                        borderRadius: '999px',
                                        background: 'rgba(245, 158, 11, 0.22)',
                                        border: '1px solid rgba(253, 224, 71, 0.6)',
                                        color: '#fef08a',
                                      }}
                                    >
                                      💰 {row.prizeLabelJa}
                                    </span>
                                  )}
                                </div>

                                <div
                                  style={{
                                    marginTop: '3px',
                                    fontSize: '11.5px',
                                    color: row.isPlayer ? '#cffafe' : '#cbd5e1',
                                    fontWeight: 700,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <span>
                                    {row.titleJa ? `${row.titleJa} ｜ ` : ''}
                                    戦法：{row.styleJa}
                                  </span>
                                  {!row.isPlayer &&
                                    row.sponsors &&
                                    row.sponsors.length > 0 && (
                                      <span
                                        style={{
                                          fontSize: '10px',
                                          fontWeight: 800,
                                          color: '#7dd3fc',
                                        }}
                                      >
                                        ［スポンサー：{row.sponsors.join(' ・ ')}］
                                      </span>
                                    )}
                                </div>
                                {row.isPlayer && row.nextMilestoneLabelJa && (
                                  <div
                                    style={{
                                      marginTop: '3px',
                                      fontSize: '11px',
                                      fontWeight: 800,
                                      color: '#fde68a',
                                    }}
                                  >
                                    🎯 次目標：{row.nextMilestoneLabelJa}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '10px',
                              }}
                            >
                              <div
                                style={{
                                  textAlign: 'right',
                                  fontFamily:
                                    'ui-monospace, SFMono-Regular, Menlo, monospace',
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                <div
                                  style={{
                                    fontSize: '10px',
                                    fontWeight: 800,
                                    color: '#7dd3fc',
                                  }}
                                >
                                  BEST SCORE
                                </div>
                                <div
                                  style={{
                                    fontSize: '19px',
                                    fontWeight: 900,
                                    color:
                                      row.score !== null
                                        ? isTop1
                                          ? '#fde047'
                                          : '#f0f9ff'
                                        : '#94a3b8',
                                  }}
                                >
                                  {row.score !== null
                                    ? row.score.toLocaleString()
                                    : '---'}
                                </div>
                              </div>
                              {isExpandable && (
                                <span
                                  aria-hidden="true"
                                  style={{
                                    fontSize: '12px',
                                    fontWeight: 900,
                                    color: isExpanded ? '#fde047' : '#7dd3fc',
                                    padding: '4px 7px',
                                    borderRadius: '8px',
                                    background: 'rgba(2, 12, 26, 0.6)',
                                    border: '1px solid rgba(56, 189, 248, 0.4)',
                                  }}
                                >
                                  {isExpanded ? '▲ とじる' : '▼ 逸話'}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* タップ展開：伝説ランカー図鑑エピソード詳細カード */}
                          {isExpanded && row.legendEpisodeJa && (
                            <div
                              style={{
                                padding: '11px 14px 13px',
                                borderTop: '1px solid rgba(253, 224, 71, 0.35)',
                                background:
                                  'linear-gradient(135deg, rgba(2, 12, 26, 0.88), rgba(15, 23, 42, 0.92))',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '6px',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                  flexWrap: 'wrap',
                                  fontSize: '11px',
                                  fontWeight: 900,
                                }}
                              >
                                <span style={{ color: '#fde047' }}>
                                  📖 伝説アーカイブ：{row.callsign} / {row.nameJa}
                                </span>
                                {row.prizeLabelJa && (
                                  <span style={{ color: '#6ee7b7' }}>
                                    ｜ {row.prizeLabelJa}
                                  </span>
                                )}
                              </div>
                              {row.sponsors && row.sponsors.length > 0 && (
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <span
                                    style={{
                                      fontSize: '10.5px',
                                      fontWeight: 800,
                                      color: '#94a3b8',
                                    }}
                                  >
                                    メガスポンサー：
                                  </span>
                                  {row.sponsors.map((sp) => (
                                    <span
                                      key={sp}
                                      style={{
                                        fontFamily:
                                          'ui-monospace, SFMono-Regular, Menlo, monospace',
                                        fontSize: '10.5px',
                                        fontWeight: 900,
                                        padding: '2px 8px',
                                        borderRadius: '6px',
                                        background: 'rgba(14, 165, 233, 0.18)',
                                        border: '1px solid rgba(56, 189, 248, 0.5)',
                                        color: '#e0f2fe',
                                      }}
                                    >
                                      {sp}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <p
                                style={{
                                  margin: 0,
                                  fontSize: '12.5px',
                                  lineHeight: 1.6,
                                  fontWeight: 700,
                                  color: '#f1f5f9',
                                }}
                              >
                                {row.legendEpisodeJa}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 端末1: 物理Z-カード発行機（ZC 消費・1枚スキャン演出＆N/R一括発行） */}
              {lobbyTab === 'issuer' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      flexWrap: 'wrap',
                      padding: '12px 14px',
                      borderRadius: '14px',
                      background:
                        'linear-gradient(135deg, rgba(6, 78, 99, 0.45), rgba(15, 23, 42, 0.88))',
                      border: '1.5px solid rgba(56, 246, 255, 0.58)',
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: '14.5px',
                          fontWeight: 900,
                          color: '#ecfeff',
                        }}
                      >
                        🖨️ 物理 Z-カード発行機（VR専用データ通貨 ZC を使用）
                      </div>
                      <div
                        style={{
                          fontSize: '12px',
                          color: '#bae6fd',
                          marginTop: '2px',
                        }}
                      >
                        模擬戦クリアで拾った暗号化データを ZC で物理カード化！発行したカードは装備やショップ売却に使えるよ。
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          padding: '6px 12px',
                          borderRadius: '10px',
                          background: 'rgba(2, 16, 34, 0.82)',
                          border: '1px solid #38f6ff',
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                          fontSize: '14px',
                          fontWeight: 900,
                          color: '#67e8f9',
                        }}
                      >
                        💎 所持 {economy.zc.toLocaleString()} ZC
                      </span>
                      <button
                        type="button"
                        disabled={nrPendingCount === 0 || economy.zc < 100}
                        onClick={handleIssueBulkNrClick}
                        style={{
                          minHeight: '40px',
                          padding: '8px 14px',
                          borderRadius: '11px',
                          border:
                            nrPendingCount > 0 && economy.zc >= 100
                              ? '1.5px solid #34d399'
                              : '1px solid rgba(148, 163, 184, 0.35)',
                          background:
                            nrPendingCount > 0 && economy.zc >= 100
                              ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.35), rgba(6, 182, 212, 0.35))'
                              : 'rgba(30, 41, 59, 0.55)',
                          color:
                            nrPendingCount > 0 && economy.zc >= 100
                              ? '#ecfdf5'
                              : '#64748b',
                          fontSize: '12.5px',
                          fontWeight: 900,
                          cursor:
                            nrPendingCount > 0 && economy.zc >= 100
                              ? 'pointer'
                              : 'not-allowed',
                        }}
                      >
                        ⚡ N / R をまとめて一括発行（{nrPendingCount}件）
                      </button>
                    </div>
                  </div>

                  {/* 1枚発行スキャン＆カード排出演出パネル（約 1.0 秒） */}
                  {issuingFx !== null && (() => {
                    const vis = getZCardRarityStyle(issuingFx.card.rarity);
                    const isRevealed = issuingFx.phase === 'revealed';
                    return (
                      <div
                        style={{
                          padding: '16px',
                          borderRadius: '16px',
                          background: isRevealed
                            ? vis.bg
                            : 'linear-gradient(135deg, rgba(8, 32, 56, 0.96), rgba(14, 116, 144, 0.4))',
                          border: `2px solid ${isRevealed ? vis.border : '#38f6ff'}`,
                          boxShadow: isRevealed ? vis.glow : '0 0 24px rgba(56, 246, 255, 0.45)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '14px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <span style={{ fontSize: '36px' }}>
                            {isRevealed ? issuingFx.card.icon : '📡'}
                          </span>
                          <div>
                            <div
                              style={{
                                fontSize: '11.5px',
                                fontWeight: 900,
                                letterSpacing: '0.1em',
                                color: isRevealed ? vis.color : '#67e8f9',
                              }}
                            >
                              {isRevealed
                                ? `✨ PHYSICAL Z-CARD ISSUED!! [${issuingFx.card.rarity}]`
                                : 'PRINTING & DECRYPTING Z-CARD DATA...'}
                            </div>
                            <div
                              style={{
                                fontSize: '18px',
                                fontWeight: 900,
                                color: '#ffffff',
                                marginTop: '2px',
                              }}
                            >
                              {isRevealed
                                ? `${issuingFx.card.nameJa}（${issuingFx.card.codeName}）`
                                : '暗号化データをスキャン＆物理カード生成中...'}
                            </div>
                            {isRevealed && (
                              <div
                                style={{
                                  fontSize: '12.5px',
                                  color: '#e0f2fe',
                                  marginTop: '3px',
                                  fontWeight: 700,
                                }}
                              >
                                {issuingFx.card.effectSummaryJa}
                              </div>
                            )}
                          </div>
                        </div>
                        {isRevealed && (
                          <button
                            type="button"
                            onClick={() => setIssuingFx(null)}
                            style={{ ...SECONDARY_BTN_STYLE, minHeight: '38px' }}
                          >
                            OK
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  {/* N/R 一括発行結果サマリー */}
                  {bulkSummary !== null && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: '12px',
                        background: 'rgba(6, 78, 59, 0.36)',
                        border: '1.5px solid #34d399',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ fontSize: '12.5px', color: '#ecfdf5', fontWeight: 800 }}>
                        ✅ {bulkSummary.count}枚を一括発行（-{bulkSummary.zcSpent} ZC）：
                        {bulkSummary.names.join(' / ')}
                      </div>
                      <button
                        type="button"
                        onClick={() => setBulkSummary(null)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          border: '1px solid rgba(110, 231, 183, 0.6)',
                          background: 'rgba(6, 42, 34, 0.7)',
                          color: '#d1fae5',
                          fontSize: '12px',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        とじる
                      </button>
                    </div>
                  )}

                  {/* 未発行暗号化データ一覧 */}
                  {economy.pendingDrops.length === 0 ? (
                    <div
                      style={{
                        padding: '26px 16px',
                        borderRadius: '14px',
                        background: 'rgba(15, 23, 42, 0.72)',
                        border: '1px dashed rgba(125, 211, 252, 0.4)',
                        textAlign: 'center',
                        color: '#cbd5e1',
                        fontSize: '13.5px',
                        fontWeight: 700,
                      }}
                    >
                      🔐 未発行の暗号化データはまだありません。
                      <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '6px' }}>
                        SECTOR-01 模擬戦（Wave 1〜3）をクリアすると ZC と一緒に暗号化データがドロップするよ！
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                        gap: '10px',
                      }}
                    >
                      {economy.pendingDrops.map((drop) => {
                        const card = getZCardDefById(drop.cardId);
                        if (!card) return null;
                        const vis = getZCardRarityStyle(card.rarity);
                        const canAfford = economy.zc >= card.issueCostZc;
                        return (
                          <div
                            key={drop.dropId}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              gap: '10px',
                              padding: '13px',
                              borderRadius: '14px',
                              background: vis.bg,
                              border: `1.5px solid ${vis.border}`,
                              boxShadow: vis.glow,
                            }}
                          >
                            <div>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '6px',
                                }}
                              >
                                <span
                                  style={{
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    background: vis.badgeBg,
                                    color:
                                      card.rarity === 'SSR' || card.rarity === 'R'
                                        ? '#041221'
                                        : '#ffffff',
                                    fontSize: '11px',
                                    fontWeight: 900,
                                  }}
                                >
                                  {card.rarity}
                                </span>
                                <span
                                  style={{
                                    fontSize: '11.5px',
                                    fontWeight: 800,
                                    color: '#cbd5e1',
                                  }}
                                >
                                  🔐 未発行データ
                                </span>
                              </div>
                              <div
                                style={{
                                  marginTop: '6px',
                                  fontSize: '15px',
                                  fontWeight: 900,
                                  color: '#ffffff',
                                }}
                              >
                                {card.icon} {card.nameJa}
                              </div>
                              <div
                                style={{
                                  marginTop: '3px',
                                  fontSize: '11.5px',
                                  color: '#e2e8f0',
                                  lineHeight: 1.45,
                                }}
                              >
                                {card.effectSummaryJa}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canAfford}
                              onClick={() => handleIssueSingleClick(drop.dropId)}
                              style={{
                                minHeight: '40px',
                                padding: '8px 12px',
                                borderRadius: '10px',
                                border: canAfford
                                  ? `1.5px solid ${vis.border}`
                                  : '1px solid rgba(148, 163, 184, 0.35)',
                                background: canAfford
                                  ? 'linear-gradient(135deg, rgba(14, 165, 233, 0.9), rgba(6, 182, 212, 0.9))'
                                  : 'rgba(30, 41, 59, 0.65)',
                                color: canAfford ? '#031222' : '#94a3b8',
                                fontSize: '12.5px',
                                fontWeight: 900,
                                cursor: canAfford ? 'pointer' : 'not-allowed',
                              }}
                            >
                              {canAfford
                                ? `🖨️ 1枚発行（${card.issueCostZc.toLocaleString()} ZC）`
                                : `ZC 不足（必要 ${card.issueCostZc.toLocaleString()} ZC）`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 端末2: カードショップ（街の現実通貨「円」との唯一の二層経済接続） */}
              {lobbyTab === 'shop' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {/* 二層通貨対比バナー（円 vs ZC） */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: '10px',
                      padding: '12px 14px',
                      borderRadius: '14px',
                      background:
                        'linear-gradient(135deg, rgba(6, 78, 59, 0.42), rgba(15, 23, 42, 0.9))',
                      border: '1.5px solid rgba(52, 211, 153, 0.62)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 800, color: '#6ee7b7' }}>
                        💴 現実の通貨（街の財布・ショップ売買用）
                      </div>
                      <div
                        style={{
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                          fontSize: '22px',
                          fontWeight: 900,
                          color: '#ecfdf5',
                        }}
                      >
                        ¥{walletBalance.toLocaleString('en-US')}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 800, color: '#67e8f9' }}>
                        💎 VR専用データ通貨（発行機専用・円とは分離）
                      </div>
                      <div
                        style={{
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                          fontSize: '22px',
                          fontWeight: 900,
                          color: '#ecfeff',
                        }}
                      >
                        {economy.zc.toLocaleString()} ZC
                      </div>
                    </div>
                  </div>

                  {/* 購入／売却 切替 */}
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setShopMode('buy');
                        onPlayLobbySe?.({ kind: 'ui_confirm', heavy: false });
                      }}
                      style={{
                        flex: 1,
                        minHeight: '42px',
                        borderRadius: '11px',
                        border:
                          shopMode === 'buy'
                            ? '1.5px solid #34d399'
                            : '1px solid rgba(148, 163, 184, 0.35)',
                        background:
                          shopMode === 'buy'
                            ? 'rgba(16, 185, 129, 0.3)'
                            : 'rgba(15, 23, 42, 0.65)',
                        color: shopMode === 'buy' ? '#ecfdf5' : '#94a3b8',
                        fontWeight: 900,
                        fontSize: '13.5px',
                        cursor: 'pointer',
                      }}
                    >
                      🛒 カードを買う（円で購入）
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShopMode('sell');
                        onPlayLobbySe?.({ kind: 'ui_confirm', heavy: false });
                      }}
                      style={{
                        flex: 1,
                        minHeight: '42px',
                        borderRadius: '11px',
                        border:
                          shopMode === 'sell'
                            ? '1.5px solid #fbbf24'
                            : '1px solid rgba(148, 163, 184, 0.35)',
                        background:
                          shopMode === 'sell'
                            ? 'rgba(245, 158, 11, 0.28)'
                            : 'rgba(15, 23, 42, 0.65)',
                        color: shopMode === 'sell' ? '#fef3c7' : '#94a3b8',
                        fontWeight: 900,
                        fontSize: '13.5px',
                        cursor: 'pointer',
                      }}
                    >
                      💴 カードを売る（円に換金）
                    </button>
                  </div>

                  {shopMode === 'buy' ? (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(255px, 1fr))',
                        gap: '10px',
                      }}
                    >
                      {VR_ZCARD_CATALOG.map((card) => {
                        const vis = getZCardRarityStyle(card.rarity);
                        const avail = getShopCardAvailability(card, diverProfile);
                        const ownedQty = economy.ownedCards[card.id] ?? 0;
                        const canBuy =
                          avail.purchasable &&
                          card.buyPriceYen !== null &&
                          walletBalance >= card.buyPriceYen;
                        return (
                          <div
                            key={card.id}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              gap: '8px',
                              padding: '13px',
                              borderRadius: '14px',
                              background: vis.bg,
                              border: `1.5px solid ${vis.border}`,
                              opacity: avail.purchasable ? 1 : 0.72,
                            }}
                          >
                            <div>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '6px',
                                }}
                              >
                                <span
                                  style={{
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    background: vis.badgeBg,
                                    color:
                                      card.rarity === 'SSR' || card.rarity === 'R'
                                        ? '#041221'
                                        : '#ffffff',
                                    fontSize: '11px',
                                    fontWeight: 900,
                                  }}
                                >
                                  {card.rarity}
                                </span>
                                <span
                                  style={{
                                    fontSize: '11.5px',
                                    fontWeight: 800,
                                    color: '#cbd5e1',
                                  }}
                                >
                                  所持 {ownedQty}枚
                                </span>
                              </div>
                              <div
                                style={{
                                  marginTop: '6px',
                                  fontSize: '15px',
                                  fontWeight: 900,
                                  color: '#ffffff',
                                }}
                              >
                                {card.icon} {card.nameJa}
                              </div>
                              <div
                                style={{
                                  marginTop: '3px',
                                  fontSize: '11.5px',
                                  color: '#e2e8f0',
                                  lineHeight: 1.42,
                                }}
                              >
                                {card.effectSummaryJa}
                              </div>
                              {!avail.purchasable && (
                                <div
                                  style={{
                                    marginTop: '5px',
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    color: '#fde68a',
                                  }}
                                >
                                  🔒 {avail.unlockHintJa}
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={!canBuy}
                              onClick={() => onBuyCardWithYen(card.id)}
                              style={{
                                minHeight: '40px',
                                padding: '8px 12px',
                                borderRadius: '10px',
                                border: canBuy
                                  ? '1.5px solid #34d399'
                                  : '1px solid rgba(148, 163, 184, 0.35)',
                                background: canBuy
                                  ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.92), rgba(6, 182, 212, 0.92))'
                                  : 'rgba(30, 41, 59, 0.65)',
                                color: canBuy ? '#031222' : '#94a3b8',
                                fontSize: '12.5px',
                                fontWeight: 900,
                                cursor: canBuy ? 'pointer' : 'not-allowed',
                              }}
                            >
                              {card.buyPriceYen === null
                                ? '👑 非売品（Sランク限定）'
                                : !avail.purchasable
                                  ? `🔒 ¥${card.buyPriceYen.toLocaleString('en-US')}`
                                  : canBuy
                                    ? `🛒 購入（¥${card.buyPriceYen.toLocaleString('en-US')}）`
                                    : `円不足（¥${card.buyPriceYen.toLocaleString('en-US')}）`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (() => {
                    const ownedList = VR_ZCARD_CATALOG.filter(
                      (c) => (economy.ownedCards[c.id] ?? 0) > 0,
                    );
                    if (ownedList.length === 0) {
                      return (
                        <div
                          style={{
                            padding: '24px 16px',
                            borderRadius: '14px',
                            background: 'rgba(15, 23, 42, 0.72)',
                            border: '1px dashed rgba(251, 191, 36, 0.45)',
                            textAlign: 'center',
                            color: '#cbd5e1',
                            fontSize: '13.5px',
                            fontWeight: 700,
                          }}
                        >
                          売却できる物理 Z-カードをまだ持っていません。発行機で発行するかショップで購入しよう！
                        </div>
                      );
                    }
                    return (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(255px, 1fr))',
                          gap: '10px',
                        }}
                      >
                        {ownedList.map((card) => {
                          const vis = getZCardRarityStyle(card.rarity);
                          const qty = economy.ownedCards[card.id] ?? 0;
                          const isEquipped = economy.equippedCardIds.includes(card.id);
                          return (
                            <div
                              key={card.id}
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                gap: '8px',
                                padding: '13px',
                                borderRadius: '14px',
                                background: vis.bg,
                                border: `1.5px solid ${vis.border}`,
                              }}
                            >
                              <div>
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '6px',
                                  }}
                                >
                                  <span
                                    style={{
                                      padding: '2px 8px',
                                      borderRadius: '999px',
                                      background: vis.badgeBg,
                                      color:
                                        card.rarity === 'SSR' || card.rarity === 'R'
                                          ? '#041221'
                                          : '#ffffff',
                                      fontSize: '11px',
                                      fontWeight: 900,
                                    }}
                                  >
                                    {card.rarity}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: '11.5px',
                                      fontWeight: 900,
                                      color: '#fef08a',
                                    }}
                                  >
                                    所持 {qty}枚{isEquipped ? '（装備中）' : ''}
                                  </span>
                                </div>
                                <div
                                  style={{
                                    marginTop: '6px',
                                    fontSize: '15px',
                                    fontWeight: 900,
                                    color: '#ffffff',
                                  }}
                                >
                                  {card.icon} {card.nameJa}
                                </div>
                                {isEquipped && qty === 1 && (
                                  <div
                                    style={{
                                      marginTop: '4px',
                                      fontSize: '11px',
                                      fontWeight: 800,
                                      color: '#fde68a',
                                    }}
                                  >
                                    ※最後の1枚を売却すると自動で装備解除されます
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => onSellCardForYen(card.id)}
                                style={{
                                  ...AMBER_BTN_STYLE,
                                  minHeight: '40px',
                                  width: '100%',
                                  fontSize: '12.5px',
                                }}
                              >
                                💴 1枚売る（+¥{card.sellPriceYen.toLocaleString('en-US')}）
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* 端末3: Z-カード装備（1タップ着脱・ランク別枠上限・必殺技プレビュー） */}
              {lobbyTab === 'equip' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      flexWrap: 'wrap',
                      padding: '12px 14px',
                      borderRadius: '14px',
                      background:
                        'linear-gradient(135deg, rgba(88, 28, 135, 0.38), rgba(15, 23, 42, 0.88))',
                      border: '1.5px solid rgba(192, 132, 252, 0.6)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '14.5px', fontWeight: 900, color: '#faf5ff' }}>
                        🃏 Z-カード装備スロット：{economy.equippedCardIds.length} / {equipSlotLimit} 枠
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#e9d5ff', marginTop: '2px' }}>
                        UNRANKED: 1枠 ／ RANK E・D: 2枠 ／ RANK C・B・A: 3枠 ／ RANK S: 4枠（重複装備不可）
                      </div>
                    </div>
                    <div
                      style={{
                        padding: '6px 12px',
                        borderRadius: '10px',
                        background: 'rgba(15, 23, 42, 0.85)',
                        border: '1px solid #fde047',
                        fontSize: '12.5px',
                        fontWeight: 900,
                        color: '#fef08a',
                      }}
                    >
                      {activeZCardMods.specialMoveIcon} とくしゅ：{activeZCardMods.specialMoveLabelEn}（
                      {activeZCardMods.specialMoveLabelJa}）
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(255px, 1fr))',
                      gap: '10px',
                    }}
                  >
                    {VR_ZCARD_CATALOG.map((card) => {
                      const vis = getZCardRarityStyle(card.rarity);
                      const qty = economy.ownedCards[card.id] ?? 0;
                      const isEquipped = economy.equippedCardIds.includes(card.id);
                      const slotFull =
                        !isEquipped && economy.equippedCardIds.length >= equipSlotLimit;
                      const disabled = qty <= 0 || slotFull;
                      return (
                        <div
                          key={card.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '13px',
                            borderRadius: '14px',
                            background: isEquipped
                              ? vis.bg
                              : qty > 0
                                ? 'rgba(15, 23, 42, 0.82)'
                                : 'rgba(15, 23, 42, 0.48)',
                            border: isEquipped
                              ? `2px solid ${vis.border}`
                              : `1px solid ${qty > 0 ? vis.border : 'rgba(148, 163, 184, 0.25)'}`,
                            boxShadow: isEquipped ? vis.glow : 'none',
                            opacity: qty > 0 ? 1 : 0.55,
                          }}
                        >
                          <div>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '6px',
                              }}
                            >
                              <span
                                style={{
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: vis.badgeBg,
                                  color:
                                    card.rarity === 'SSR' || card.rarity === 'R'
                                      ? '#041221'
                                      : '#ffffff',
                                  fontSize: '11px',
                                  fontWeight: 900,
                                }}
                              >
                                {card.rarity}
                              </span>
                              <span
                                style={{
                                  fontSize: '11.5px',
                                  fontWeight: 900,
                                  color: isEquipped
                                    ? '#fde047'
                                    : qty > 0
                                      ? '#cbd5e1'
                                      : '#64748b',
                                }}
                              >
                                {isEquipped
                                  ? '✅ 装備中'
                                  : qty > 0
                                    ? `所持 ${qty}枚`
                                    : '未所持'}
                              </span>
                            </div>
                            <div
                              style={{
                                marginTop: '6px',
                                fontSize: '15px',
                                fontWeight: 900,
                                color: '#ffffff',
                              }}
                            >
                              {card.icon} {card.nameJa}
                            </div>
                            <div
                              style={{
                                marginTop: '3px',
                                fontSize: '11.5px',
                                color: '#e2e8f0',
                                lineHeight: 1.44,
                              }}
                            >
                              {card.detailJa}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onToggleEquipCard(card.id)}
                            style={{
                              minHeight: '40px',
                              padding: '8px 12px',
                              borderRadius: '10px',
                              border: isEquipped
                                ? '1.5px solid #fb7185'
                                : !disabled
                                  ? `1.5px solid ${vis.border}`
                                  : '1px solid rgba(148, 163, 184, 0.3)',
                              background: isEquipped
                                ? 'rgba(136, 19, 55, 0.45)'
                                : !disabled
                                  ? 'linear-gradient(135deg, rgba(147, 51, 234, 0.78), rgba(14, 165, 233, 0.78))'
                                  : 'rgba(30, 41, 59, 0.55)',
                              color: isEquipped
                                ? '#ffe4e6'
                                : !disabled
                                  ? '#ffffff'
                                  : '#64748b',
                              fontSize: '12.5px',
                              fontWeight: 900,
                              cursor: !disabled || isEquipped ? 'pointer' : 'not-allowed',
                            }}
                          >
                            {isEquipped
                              ? '✕ 装備を外す'
                              : qty <= 0
                                ? '未所持（発行機／ショップで入手）'
                                : slotFull
                                  ? `装備枠いっぱい (${economy.equippedCardIds.length}/${equipSlotLimit})`
                                  : '⚡ 装備する'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* PR #10A: スーツ格納庫（4階級・8カラー・3部位12パーツ・試着＆ZC購入＆即装備） */}
              {lobbyTab === 'suit' && (
                <VrSuitHangarPanel
                  suitCustom={status.suitCustom}
                  diverProfile={diverProfile}
                  economy={economy}
                  lowStimulus={lowStimulus}
                  onEquipSuitItem={(itemId) => onEquipSuitItem?.(itemId) ?? null}
                  onPurchaseSuitItem={(itemId) => onPurchaseSuitItem?.(itemId) ?? null}
                  onPlayLobbySe={onPlayLobbySe}
                />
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
                      border: isOfficialDiver
                        ? '1.5px solid rgba(253, 224, 71, 0.65)'
                        : '1px solid rgba(56, 189, 248, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: '12px', color: '#7dd3fc', fontWeight: 700 }}>
                      公式ダイバーランク
                    </div>
                    <div
                      style={{
                        fontSize: '20px',
                        fontWeight: 900,
                        marginTop: '6px',
                        color: isOfficialDiver ? '#fde047' : '#cbd5e1',
                      }}
                    >
                      {ariaDialogue.rankBadgeJa}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '14px',
                      background: 'rgba(42, 16, 16, 0.78)',
                      border:
                        diverProfile.fastestAtlasSec !== null
                          ? '1.5px solid rgba(251, 146, 60, 0.72)'
                          : '1px solid rgba(248, 113, 113, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: '12px', color: '#fdba74', fontWeight: 800 }}>
                      ATLAS-01 最速撃破タイム
                    </div>
                    <div
                      style={{
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        fontVariantNumeric: 'tabular-nums',
                        fontSize: '22px',
                        fontWeight: 900,
                        marginTop: '6px',
                        color:
                          diverProfile.fastestAtlasSec !== null
                            ? '#fef08a'
                            : '#94a3b8',
                      }}
                    >
                      {diverProfile.fastestAtlasSec !== null
                        ? formatVrTimeMs(
                            Math.round(diverProfile.fastestAtlasSec * 1000),
                          )
                        : '未記録'}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '14px',
                      background: 'rgba(42, 16, 16, 0.78)',
                      border: '1px solid rgba(251, 146, 60, 0.45)',
                    }}
                  >
                    <div style={{ fontSize: '12px', color: '#fdba74', fontWeight: 800 }}>
                      ATLAS-01 鎮圧回数
                    </div>
                    <div
                      style={{
                        fontSize: '26px',
                        fontWeight: 900,
                        marginTop: '4px',
                        color: '#fed7aa',
                      }}
                    >
                      {diverProfile.atlasClearCount}{' '}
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
                      セクター01 ベストスコア
                    </div>
                    <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                      {diverProfile.bestScore.toLocaleString()}{' '}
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
                      セクター01 クリア回数
                    </div>
                    <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                      {diverProfile.clearCount}{' '}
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
                      累計ジャスト反転
                    </div>
                    <div
                      style={{
                        fontSize: '26px',
                        fontWeight: 900,
                        marginTop: '4px',
                        color: '#67e8f9',
                      }}
                    >
                      {diverProfile.totalReversals}{' '}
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
                      れんしゅう ベストタイム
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
                  width: 'min(880px, 94vw)',
                  maxHeight: 'min(640px, 90vh)',
                  overflowY: 'auto',
                  padding: '18px 22px',
                  gap: '11px',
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
                    padding: '13px 16px',
                    borderRadius: '16px',
                    background: `linear-gradient(135deg, ${card.glowRgba}, rgba(10, 24, 46, 0.78))`,
                    border: `1px solid ${card.borderRgba}`,
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      width: '64px',
                      height: '64px',
                      borderRadius: '18px',
                      background: 'rgba(4, 15, 32, 0.78)',
                      border: `1.5px solid ${card.borderRgba}`,
                      boxShadow: `0 0 22px ${card.glowRgba}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '32px',
                      flexShrink: 0,
                    }}
                  >
                    {card.icon}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <h2
                      style={{
                        margin: 0,
                        fontSize: '19.5px',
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
                        fontSize: '13.5px',
                        lineHeight: 1.56,
                        color: '#dbeafe',
                        fontWeight: 600,
                      }}
                    >
                      {card.bodyJa}
                    </p>
                  </div>
                </div>

                {/* 標準装備『ゼロ・ノヴァ』専用図解ボックス（Card 02） */}
                {card.specialGuide !== undefined && (
                  <div
                    style={{
                      padding: '11px 14px',
                      borderRadius: '14px',
                      background:
                        'linear-gradient(135deg, rgba(120, 53, 15, 0.36), rgba(8, 47, 73, 0.78))',
                      border: '1.5px solid rgba(253, 224, 71, 0.75)',
                      boxShadow: 'inset 0 1px 0 rgba(254, 240, 138, 0.22)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '7px',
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
                          fontSize: '14px',
                          fontWeight: 900,
                          color: '#fef08a',
                        }}
                      >
                        {card.specialGuide.titleJa}
                      </span>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          color: '#bae6fd',
                          padding: '2px 9px',
                          borderRadius: '999px',
                          background: 'rgba(14, 116, 144, 0.45)',
                          border: '1px solid rgba(56, 246, 255, 0.55)',
                        }}
                      >
                        全ダイバー共通 初期装備
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '12.5px',
                        lineHeight: 1.48,
                        fontWeight: 700,
                        color: '#fef9c3',
                      }}
                    >
                      {card.specialGuide.descJa}
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: '7px',
                      }}
                    >
                      {card.specialGuide.steps.map((stepText) => (
                        <div
                          key={stepText}
                          style={{
                            padding: '6px 9px',
                            borderRadius: '10px',
                            background: 'rgba(4, 15, 32, 0.72)',
                            border: '1px solid rgba(253, 224, 71, 0.42)',
                            fontSize: '11.5px',
                            fontWeight: 800,
                            color: '#e0f2fe',
                            textAlign: 'center',
                          }}
                        >
                          {stepText}
                        </div>
                      ))}
                    </div>
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#cbd5e1',
                        fontWeight: 600,
                      }}
                    >
                      {card.specialGuide.hintJa}
                    </div>
                    <div
                      style={{
                        marginTop: '6px',
                        paddingTop: '6px',
                        borderTop: '1px solid rgba(251, 191, 36, 0.3)',
                        fontSize: '12px',
                        fontWeight: 900,
                        color: '#fef08a',
                      }}
                    >
                      現在の装備とくしゅ：{activeZCardMods.specialMoveIcon}{' '}
                      {activeZCardMods.specialMoveLabelEn}（
                      {activeZCardMods.specialMoveLabelJa}）
                      {equippedCardDefs.length > 0
                        ? ` ／ 装備Z-カード：${equippedCardDefs.map((c) => `${c.icon}${c.nameJa}`).join('・')}`
                        : ''}
                    </div>
                  </div>
                )}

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
                        padding: '11px 12px',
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
                          fontSize: '13px',
                          fontWeight: 900,
                          color: card.accentColor,
                        }}
                      >
                        <span aria-hidden="true" style={{ fontSize: '17px' }}>
                          {pt.icon}
                        </span>
                        <span>{pt.labelJa}</span>
                      </div>
                      <div
                        style={{
                          fontSize: '12px',
                          lineHeight: 1.46,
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
