import {
  VR_ARENA_PLACEMENT,
  createDefaultVrSuitCustomSave,
  createDefaultVrWorldLinkSave,
  createDefaultZeroFrontierDiverProfile,
  createDefaultZeroFrontierEconomy,
  type GuardianMathChallenge,
  type VrAccessMode,
  type VrCityReturnSnapshot,
  type VrCombatRewardGrant,
  type VrDirectEntryCheckResult,
  type VrDiverProgressionSummary,
  type VrResultOutcome,
  type VrResultSnapshot,
  type VrScenePhase,
  type VrStageId,
  type VrSuitCustomSaveData,
  type VrSuitItemId,
  type VrWorldLinkNpcId,
  type VrWorldLinkSaveData,
  type VrZCardId,
  type ZeroFrontierDiverProfile,
  type ZeroFrontierEconomyState,
  type ZeroFrontierSaveRecord,
  type ZeroFrontierStatusSnapshot,
} from './vrTypes.ts';
import type {
  VrCombatResultSummary,
  VrCombatSePayload,
  VrSuitEquipResult,
  VrSuitPurchaseResult,
} from './vrCombatTypes.ts';
import {
  VrSafetyStateMachine,
  canEnterVrStage,
  canExecuteVrAction,
  computePracticeScore,
  createGuardianMathChallenge,
  evaluateDirectVrUrlEntry,
  getVrStageTitleJa,
  sanitizeSeenStoryMissionIds,
  sanitizeVrSuitCustomSave,
  sanitizeVrWorldLinkSave,
  verifyGuardianMathAnswer,
} from './vrSafetyGuard.ts';
import {
  preloadVrBossAtlas01Model,
  preloadVrChapter1EnemyModels,
} from './vrAssetModels';
import {
  applyCombatRewardsToEconomy,
  buyZCardWithYen,
  computeVrCombatClearRewards,
  equipVrSuitItem,
  evaluateDiverRankProgression,
  getStageArenaDefinition,
  getVrStoryMissionDef,
  getVrSuitItemDef,
  grantWorldUnlockedSuitItem,
  isBossAtlasUnlocked,
  isSector02CyberTakeshibaUnlocked,
  issueBulkNrPendingCards,
  issueSinglePendingCard,
  purchaseVrSuitItem,
  recordSeenStoryMissionId,
  resolveSafeEquippedSuitCustom,
  sanitizeZeroFrontierDiverProfile,
  sanitizeZeroFrontierEconomy,
  sellZCardForYen,
  shouldAutoPlayStoryTheater,
  shouldRunChapter1Tutorial,
  toggleEquipZCard,
  type VrCardEquipToggleResult,
  type VrCardIssueBulkResult,
  type VrCardIssueSingleResult,
  type VrShopBuyResult,
  type VrShopSellResult,
} from './vrCombatLogic.ts';
import {
  evaluateHiddenBrokerOffer,
  evaluateOffBlazeEncounter,
} from './vrWorldLinkLogic.ts';

/**
 * PHASE 7-ZF1 / 7-ZF2: ZERO FRONTIER ARENA VR セッション統合マネージャ。
 * - 竹芝 VR 受付ロビー / 保護者確認ゲート / 独立 VR 試験室への入場・再戦・ポーズ・結果・安全退場を一元管理する。
 * - VR 入場時の例外発生でも即座に VR 音を停止し、街スナップショットへ復元して黒画面・操作不能を防ぐ。
 * - 復帰時に街の財布残高を上書きする処理は一切行わない（walletBalanceAtEntryRef は参照ログ専用）。
 * - PHASE 7-ZF2 の VrCombatManager（戦闘・動的BGM・多層SE・結果集計）と単一 runId で同期する。
 */
export interface VrSessionHostCallbacks {
  readonly captureCitySnapshot: () => VrCityReturnSnapshot;
  readonly enterVrWorldVisuals: (stageId: VrStageId) => void;
  readonly restoreCityWorldVisuals: (snapshot: VrCityReturnSnapshot) => void;
  readonly clearAllInputs: () => void;
  readonly teleportPlayerInVr: (x: number, y: number, z: number, yaw: number) => void;
  readonly onVrBuddyLinkChanged?: (linked: boolean, stageTitleJa: string) => void;
  readonly onVrCombatStart?: (params: {
    runId: number;
    stageId: VrStageId;
    accessMode: VrAccessMode;
    bestScoreSoFar: number;
    runTutorial?: boolean;
    isRematch?: boolean;
    hasSeenSector01Intro?: boolean;
    hasSeenBossAtlasIntro?: boolean;
    hasSeenSector02Intro?: boolean;
    equippedCardIds?: readonly VrZCardId[];
    suitCustom?: VrSuitCustomSaveData;
  }) => boolean;
  readonly onVrCombatPauseChanged?: (paused: boolean) => void;
  readonly onVrCombatTerminalActivate?: (runId: number) => boolean;
  readonly onVrCombatAbort?: () => VrCombatResultSummary | null;
  readonly onVrCombatStopAndPurge?: (
    phase: VrScenePhase,
    accessMode: VrAccessMode,
  ) => void;
  readonly onVrUiClickSe?: () => void;
  readonly onPreloadLobbySfx?: () => void;
  readonly onPlayLobbySe?: (event: VrCombatSePayload) => void;
  /** PR #7: ストーリー導入シアター専用緊迫シンセ BGM 制御 */
  readonly onStoryBgmStart?: () => void;
  readonly onStoryBgmStop?: (immediate?: boolean) => void;
  /** PR #3: カードショップの円売買専用コールバック（戦闘中・リザルト時は絶対に呼ばない） */
  readonly getCityWalletBalanceYen?: () => number;
  readonly spendCityWalletYen?: (amount: number) => boolean;
  readonly addCityWalletYen?: (amount: number) => number;
  readonly onSaveDirty?: () => void;
  readonly onStatusChanged?: () => void;
  readonly getAudioContext?: () => AudioContext | null;
  readonly isAudioMuted?: () => boolean;
}

interface ActiveAmbientSynthNodes {
  readonly osc1: OscillatorNode;
  readonly osc2: OscillatorNode;
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
}

interface VrOnboardingPrefs {
  briefingSeen: boolean;
  chapter1TutorialCompleted: boolean;
}

const TOAST_DEFAULT_DURATION_MS = 3800;
const VR_ONBOARDING_STORAGE_KEY = 'zero_frontier_onboarding_v1';

function loadVrOnboardingPrefs(): VrOnboardingPrefs {
  const fallback: VrOnboardingPrefs = {
    briefingSeen: false,
    chapter1TutorialCompleted: false,
  };
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(VR_ONBOARDING_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fallback;
    }
    const obj = parsed as Record<string, unknown>;
    return {
      briefingSeen: obj.briefingSeen === true,
      chapter1TutorialCompleted: obj.chapter1TutorialCompleted === true,
    };
  } catch {
    return fallback;
  }
}

function saveVrOnboardingPrefs(prefs: VrOnboardingPrefs): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(
      VR_ONBOARDING_STORAGE_KEY,
      JSON.stringify({
        briefingSeen: prefs.briefingSeen,
        chapter1TutorialCompleted: prefs.chapter1TutorialCompleted,
      }),
    );
  } catch {
    // プライベートブラウズや容量制限下でも安全に動作継続
  }
}

/**
 * VR 空間専用の軽量手続き型 Web Audio エンジン。
 * - 2本のデチューン sine/triangle オシレータ + lowpass filter + 低音量 gain によるクリーン SF シンセパッド。
 * - 開始時に必ず既存ノードを完全停止・切断し、10往復以上でも AudioNode が一切残留しない。
 */
class VrSynthAudioController {
  private readonly callbacks: VrSessionHostCallbacks;
  private ambientNodes: ActiveAmbientSynthNodes | null = null;

  constructor(callbacks: VrSessionHostCallbacks) {
    this.callbacks = callbacks;
  }

  private resolveAudioContext(): AudioContext | null {
    if (this.callbacks.isAudioMuted?.()) {
      return null;
    }
    const ctx = this.callbacks.getAudioContext?.() ?? null;
    if (!ctx) {
      return null;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // iPadOS Safari 自動再生制限下ではユーザー操作後に復帰する
      });
    }
    return ctx;
  }

  startAmbient(): void {
    this.stopAmbient();
    const ctx = this.resolveAudioContext();
    if (!ctx) {
      return;
    }
    try {
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(110.0, now);

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(165.4, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(460.0, now);
      filter.Q.setValueAtTime(0.85, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.032, now + 0.45);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);

      this.ambientNodes = { osc1, osc2, filter, gain };
    } catch {
      this.stopAmbient();
    }
  }

  stopAmbient(): void {
    const nodes = this.ambientNodes;
    if (!nodes) {
      return;
    }
    this.ambientNodes = null;
    try {
      nodes.gain.gain.cancelScheduledValues(0);
      nodes.gain.gain.value = 0;
    } catch {
      // ignore audio param errors during teardown
    }
    try {
      nodes.osc1.stop();
    } catch {
      // already stopped
    }
    try {
      nodes.osc2.stop();
    } catch {
      // already stopped
    }
    try {
      nodes.osc1.disconnect();
    } catch {
      // ignore
    }
    try {
      nodes.osc2.disconnect();
    } catch {
      // ignore
    }
    try {
      nodes.filter.disconnect();
    } catch {
      // ignore
    }
    try {
      nodes.gain.disconnect();
    } catch {
      // ignore
    }
  }

  private playOneShotTone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    durationSec: number,
    peakGain: number,
  ): void {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, startFreq), startTime);
      if (endFreq !== startFreq) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, endFreq),
          startTime + durationSec,
        );
      }

      const attackSec = Math.min(0.02, durationSec * 0.25);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.onended = () => {
        try {
          osc.disconnect();
        } catch {
          // ignore
        }
        try {
          gain.disconnect();
        } catch {
          // ignore
        }
      };

      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.02);
    } catch {
      // Web Audio が利用不可な環境では安全にスキップ
    }
  }

  playDiveStartSe(): void {
    const ctx = this.resolveAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playOneShotTone(ctx, 'sine', 330, 660, t, 0.26, 0.065);
    this.playOneShotTone(ctx, 'triangle', 495, 990, t + 0.04, 0.24, 0.04);
  }

  playTerminalClearSe(): void {
    const ctx = this.resolveAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playOneShotTone(ctx, 'sine', 523.25, 523.25, t, 0.14, 0.06);
    this.playOneShotTone(ctx, 'sine', 659.25, 659.25, t + 0.08, 0.15, 0.06);
    this.playOneShotTone(ctx, 'triangle', 783.99, 783.99, t + 0.16, 0.16, 0.055);
    this.playOneShotTone(ctx, 'sine', 1046.5, 1046.5, t + 0.24, 0.26, 0.07);
  }

  playReturnSe(): void {
    const ctx = this.resolveAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playOneShotTone(ctx, 'sine', 620, 310, t, 0.22, 0.055);
  }

  playClickSe(): void {
    const ctx = this.resolveAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playOneShotTone(ctx, 'sine', 860, 1120, t, 0.055, 0.035);
  }

  dispose(): void {
    this.stopAmbient();
  }
}

export class VrSessionManager {
  private readonly callbacks: VrSessionHostCallbacks;
  private readonly guard: VrSafetyStateMachine;
  private readonly audio: VrSynthAudioController;

  private disposed = false;
  private vrVisualsActive = false;
  private fallbackCitySnapshot: VrCityReturnSnapshot | null = null;

  private stageElapsedMs = 0;
  private isStagePaused = false;
  private nearbyReception = false;
  private nearbyReceptionDistM = Infinity;
  private nearbyTerminal = false;
  private nearbyTerminalDistM = Infinity;
  private terminalActivated = false;

  private lobbyModalOpen = false;
  private briefingModalOpen = false;
  private briefingSeen = false;
  private chapter1TutorialCompleted = false;
  private startWithTutorial = true;
  private guardianModalOpen = false;
  private guardianModalTargetMode: VrAccessMode | null = null;
  private guardianChallenge: GuardianMathChallenge | null = null;
  private guardianSeedCounter = 1;

  private resultSnapshot: VrResultSnapshot | null = null;
  private diverProfile: ZeroFrontierDiverProfile =
    createDefaultZeroFrontierDiverProfile();
  private economy: ZeroFrontierEconomyState =
    createDefaultZeroFrontierEconomy();
  private lastProgression: VrDiverProgressionSummary | null = null;
  private lastCombatReward: VrCombatRewardGrant | null = null;
  private blockedBannerMessage: string | null = null;
  private toastMessage: string | null = null;
  private toastExpiresAtMs = 0;
  private seenStoryMissionIds: VrStageId[] = [];
  private storyTheaterStageId: VrStageId | null = null;
  private storyTheaterMode: 'launch' | 'replay' | null = null;
  private suitCustom: VrSuitCustomSaveData = createDefaultVrSuitCustomSave();
  private worldLink: VrWorldLinkSaveData = createDefaultVrWorldLinkSave();

  constructor(callbacks: VrSessionHostCallbacks, initialSave?: unknown) {
    this.callbacks = callbacks;
    this.guard = new VrSafetyStateMachine(initialSave);
    this.diverProfile = sanitizeZeroFrontierDiverProfile(initialSave);
    this.economy = sanitizeZeroFrontierEconomy(
      initialSave,
      this.diverProfile.diverRank,
    );
    const rawSaveObj =
      initialSave && typeof initialSave === 'object' && !Array.isArray(initialSave)
        ? (initialSave as Record<string, unknown>)
        : null;
    this.seenStoryMissionIds = sanitizeSeenStoryMissionIds(
      rawSaveObj?.seenStoryMissionIds,
    );
    this.suitCustom = resolveSafeEquippedSuitCustom(
      sanitizeVrSuitCustomSave(rawSaveObj?.suitCustom),
      this.diverProfile,
      this.economy,
    );
    this.worldLink = sanitizeVrWorldLinkSave(rawSaveObj?.worldLink);
    this.audio = new VrSynthAudioController(callbacks);
    const prefs = loadVrOnboardingPrefs();
    this.briefingSeen = prefs.briefingSeen;
    this.chapter1TutorialCompleted = prefs.chapter1TutorialCompleted;
    this.startWithTutorial = !prefs.chapter1TutorialCompleted;
  }

  private persistOnboardingPrefs(): void {
    saveVrOnboardingPrefs({
      briefingSeen: this.briefingSeen,
      chapter1TutorialCompleted: this.chapter1TutorialCompleted,
    });
  }

  private notifyStatusChanged(): void {
    if (!this.disposed) {
      this.callbacks.onStatusChanged?.();
    }
  }

  private setToast(message: string, durationMs = TOAST_DEFAULT_DURATION_MS): void {
    this.toastMessage = message;
    this.toastExpiresAtMs = Date.now() + Math.max(800, durationMs);
  }

  private tickToastExpiry(): boolean {
    if (this.toastMessage !== null && this.toastExpiresAtMs > 0 && Date.now() >= this.toastExpiresAtMs) {
      this.toastMessage = null;
      this.toastExpiresAtMs = 0;
      return true;
    }
    return false;
  }

  private nextGuardianSeed(): number {
    this.guardianSeedCounter += 1;
    return this.guardianSeedCounter * 37 + (Date.now() % 997);
  }

  private resetStageRuntimeState(): void {
    this.stageElapsedMs = 0;
    this.isStagePaused = false;
    this.nearbyTerminal = false;
    this.nearbyTerminalDistM = Infinity;
    this.terminalActivated = false;
    this.resultSnapshot = null;
    this.lastProgression = null;
    this.lastCombatReward = null;
  }

  getStatusSnapshot(): ZeroFrontierStatusSnapshot {
    const phase = this.guard.getPhase();
    const activeStageId = this.guard.getActiveStageId();
    return {
      phase,
      accessMode: this.guard.getAccessMode(),
      guardianUnlocked: this.guard.isGuardianUnlocked(),
      activeRunId: this.guard.getActiveRunId(),
      activeStageId,
      activeStageTitleJa: getVrStageTitleJa(activeStageId),
      stageElapsedMs: this.stageElapsedMs,
      isStagePaused: this.isStagePaused,
      nearbyReception: this.nearbyReception,
      nearbyReceptionDistM: this.nearbyReceptionDistM,
      nearbyTerminal: this.nearbyTerminal,
      nearbyTerminalDistM: this.nearbyTerminalDistM,
      terminalActivated: this.terminalActivated,
      lobbyModalOpen: this.lobbyModalOpen,
      briefingModalOpen: this.briefingModalOpen,
      briefingSeen: this.briefingSeen,
      chapter1TutorialCompleted: this.chapter1TutorialCompleted,
      startWithTutorial: this.startWithTutorial,
      guardianModalOpen: this.guardianModalOpen,
      guardianModalTargetMode: this.guardianModalTargetMode,
      resultSnapshot: this.resultSnapshot,
      blockedBannerMessage: this.blockedBannerMessage,
      toastMessage: this.toastMessage,
      save: this.getSaveRecord(),
      diverProfile: { ...this.diverProfile },
      lastProgression: this.lastProgression,
      economy: {
        zc: this.economy.zc,
        ownedCards: { ...this.economy.ownedCards },
        pendingDrops: this.economy.pendingDrops.map((d) => ({ ...d })),
        equippedCardIds: [...this.economy.equippedCardIds],
      },
      lastCombatReward: this.lastCombatReward,
      seenStoryMissionIds: [...this.seenStoryMissionIds],
      storyTheaterStageId: this.storyTheaterStageId,
      storyTheaterMode: this.storyTheaterMode,
      suitCustom: this.cloneSuitCustom(),
      worldLink: this.cloneWorldLink(),
    };
  }

  private cloneSuitCustom(): VrSuitCustomSaveData {
    return {
      colorId: this.suitCustom.colorId,
      headId: this.suitCustom.headId,
      shoulderId: this.suitCustom.shoulderId,
      backId: this.suitCustom.backId,
      purchasedIds: [...this.suitCustom.purchasedIds],
      worldUnlockedIds: [...this.suitCustom.worldUnlockedIds],
    };
  }

  private cloneWorldLink(): VrWorldLinkSaveData {
    return {
      metOffBlaze: this.worldLink.metOffBlaze,
      claimedBlazeColor: this.worldLink.claimedBlazeColor,
      claimedBlazeShoulder: this.worldLink.claimedBlazeShoulder,
      metHiddenBroker: this.worldLink.metHiddenBroker,
      brokerPurchasedIds: [...this.worldLink.brokerPurchasedIds],
    };
  }

  getPhase(): VrScenePhase {
    return this.guard.getPhase();
  }

  isVrActive(): boolean {
    const phase = this.guard.getPhase();
    return (
      phase === 'briefing' ||
      phase === 'stage' ||
      phase === 'result' ||
      phase === 'returning'
    );
  }

  isUiBlockingCity(): boolean {
    return (
      this.lobbyModalOpen ||
      this.briefingModalOpen ||
      this.guardianModalOpen ||
      this.storyTheaterStageId !== null ||
      this.isVrActive()
    );
  }

  getSaveRecord(): ZeroFrontierSaveRecord {
    const base = this.guard.getSaveRecord();
    return {
      ...base,
      diverRank: this.diverProfile.diverRank,
      bestScore: this.diverProfile.bestScore,
      clearCount: this.diverProfile.clearCount,
      totalReversals: this.diverProfile.totalReversals,
      hasSeenSector01Intro: this.diverProfile.hasSeenSector01Intro,
      fastestAtlasSec: this.diverProfile.fastestAtlasSec,
      atlasClearCount: this.diverProfile.atlasClearCount,
      hasSeenBossAtlasIntro: this.diverProfile.hasSeenBossAtlasIntro,
      fastestSector02Sec: this.diverProfile.fastestSector02Sec,
      sector02ClearCount: this.diverProfile.sector02ClearCount,
      hasSeenSector02Intro: this.diverProfile.hasSeenSector02Intro,
      beatBlazeRecord: this.diverProfile.beatBlazeRecord,
      lastWorldRank: this.diverProfile.lastWorldRank ?? null,
      seenStoryMissionIds: [...this.seenStoryMissionIds],
      suitCustom: this.cloneSuitCustom(),
      worldLink: this.cloneWorldLink(),
      zc: this.economy.zc,
      ownedCards: { ...this.economy.ownedCards },
      pendingDrops: this.economy.pendingDrops.map((d) => ({ ...d })),
      equippedCardIds: [...this.economy.equippedCardIds],
    };
  }

  restoreSaveRecord(raw: unknown): void {
    if (this.disposed) return;
    this.guard.restoreFromSave(raw);
    this.diverProfile = sanitizeZeroFrontierDiverProfile(raw);
    this.economy = sanitizeZeroFrontierEconomy(
      raw,
      this.diverProfile.diverRank,
    );
    const rawSaveObj =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : null;
    this.seenStoryMissionIds = sanitizeSeenStoryMissionIds(
      rawSaveObj?.seenStoryMissionIds,
    );
    this.suitCustom = resolveSafeEquippedSuitCustom(
      sanitizeVrSuitCustomSave(rawSaveObj?.suitCustom),
      this.diverProfile,
      this.economy,
    );
    this.worldLink = sanitizeVrWorldLinkSave(rawSaveObj?.worldLink);
    this.lastProgression = null;
    this.lastCombatReward = null;
    this.notifyStatusChanged();
  }

  markSector01IntroSeen(): void {
    if (this.disposed) return;
    if (this.diverProfile.hasSeenSector01Intro) return;
    this.diverProfile = {
      ...this.diverProfile,
      hasSeenSector01Intro: true,
    };
    this.callbacks.onSaveDirty?.();
    this.notifyStatusChanged();
  }

  markBossAtlasIntroSeen(): void {
    if (this.disposed) return;
    if (this.diverProfile.hasSeenBossAtlasIntro) return;
    this.diverProfile = {
      ...this.diverProfile,
      hasSeenBossAtlasIntro: true,
    };
    this.callbacks.onSaveDirty?.();
    this.notifyStatusChanged();
  }

  markSector02IntroSeen(): void {
    if (this.disposed) return;
    if (this.diverProfile.hasSeenSector02Intro) return;
    this.diverProfile = {
      ...this.diverProfile,
      hasSeenSector02Intro: true,
    };
    this.callbacks.onSaveDirty?.();
    this.notifyStatusChanged();
  }

  checkDirectUrlGuard(search: string): VrDirectEntryCheckResult {
    const check = evaluateDirectVrUrlEntry(search, this.guard.getAccessMode());
    if (check.attemptedVrBypass && !check.allowed) {
      this.blockedBannerMessage =
        check.blockedReason ??
        'URLからの VRステージ ちょくせつ しんにゅう は ブロックされました。たけしば の VRうけつけ から ダイブしてね！';
      this.notifyStatusChanged();
    }
    return check;
  }

  updateNearbyReception(
    inTakeshibaFoot: boolean,
    px: number,
    pz: number,
  ): boolean {
    if (this.disposed) return false;
    let changed = this.tickToastExpiry();

    let nextNear = false;
    let nextDist = Infinity;

    if (
      inTakeshibaFoot &&
      !this.isVrActive() &&
      Number.isFinite(px) &&
      Number.isFinite(pz)
    ) {
      const dx = px - VR_ARENA_PLACEMENT.reception.interactX;
      const dz = pz - VR_ARENA_PLACEMENT.reception.interactZ;
      const dist = Math.hypot(dx, dz);
      nextNear = dist <= VR_ARENA_PLACEMENT.reception.interactRadiusM;
      nextDist = dist;
    }

    const prevNear = this.nearbyReception;
    const prevQuantized =
      prevNear && Number.isFinite(this.nearbyReceptionDistM)
        ? Math.round(this.nearbyReceptionDistM * 5)
        : -1;
    const nextQuantized =
      nextNear && Number.isFinite(nextDist) ? Math.round(nextDist * 5) : -1;

    this.nearbyReception = nextNear;
    this.nearbyReceptionDistM = nextDist;

    if (prevNear !== nextNear || (nextNear && prevQuantized !== nextQuantized)) {
      changed = true;
    }

    if (changed) {
      this.notifyStatusChanged();
    }
    return changed;
  }

  updateStageTick(
    dt: number,
    terminalNear: boolean,
    terminalDistM: number,
  ): boolean {
    if (this.disposed) return false;
    let changed = this.tickToastExpiry();

    if (this.guard.getPhase() !== 'stage') {
      if (this.nearbyTerminal || Number.isFinite(this.nearbyTerminalDistM)) {
        this.nearbyTerminal = false;
        this.nearbyTerminalDistM = Infinity;
        changed = true;
      }
      if (changed) {
        this.notifyStatusChanged();
      }
      return changed;
    }

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    if (!this.isStagePaused && safeDt > 0) {
      const prevTenths = Math.floor(this.stageElapsedMs / 100);
      this.stageElapsedMs += safeDt * 1000;
      const nextTenths = Math.floor(this.stageElapsedMs / 100);
      if (nextTenths !== prevTenths) {
        changed = true;
      }
    }

    const nextNear = Boolean(terminalNear) && !this.terminalActivated;
    const safeDist =
      Number.isFinite(terminalDistM) && terminalDistM >= 0
        ? terminalDistM
        : Infinity;
    const prevNear = this.nearbyTerminal;
    const prevQuantized =
      prevNear && Number.isFinite(this.nearbyTerminalDistM)
        ? Math.round(this.nearbyTerminalDistM * 5)
        : -1;
    const nextQuantized =
      nextNear && Number.isFinite(safeDist) ? Math.round(safeDist * 5) : -1;

    this.nearbyTerminal = nextNear;
    this.nearbyTerminalDistM = safeDist;

    if (prevNear !== nextNear || (nextNear && prevQuantized !== nextQuantized)) {
      changed = true;
    }

    if (changed) {
      this.notifyStatusChanged();
    }
    return changed;
  }

  openLobby(): boolean {
    if (this.disposed || this.isVrActive()) {
      return false;
    }
    if (this.guard.getPhase() !== 'lobby') {
      const opened = this.guard.openLobby();
      if (!opened) {
        return false;
      }
    }
    this.lobbyModalOpen = true;
    // 初回ロビー閲覧時は自動で3ステップ世界観＆発展ブリーフィングを表示
    this.briefingModalOpen = !this.briefingSeen;
    // チュートリアル完了済みなら次回ロビー入場時はデフォルトOFF（チェックボックスでいつでも再ON可能）
    this.startWithTutorial = !this.chapter1TutorialCompleted;
    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;
    this.callbacks.clearAllInputs();
    this.callbacks.onPreloadLobbySfx?.();
    if (this.callbacks.onPlayLobbySe) {
      this.callbacks.onPlayLobbySe({ kind: 'ui_confirm', heavy: false });
    } else {
      this.audio.playClickSe();
    }
    // VR ロビー入場時点で第1章模擬戦の小型敵2種 GLB を先行プリロード（ボス解放済みなら ATLAS-01 も先行読込）
    void preloadVrChapter1EnemyModels();
    if (
      isBossAtlasUnlocked(
        this.diverProfile,
        this.guard.getSaveRecord().chapter1Cleared,
      )
    ) {
      void preloadVrBossAtlas01Model();
    }
    this.notifyStatusChanged();
    return true;
  }

  closeLobby(): void {
    if (this.disposed) return;
    if (this.isVrActive()) {
      this.lobbyModalOpen = false;
      this.briefingModalOpen = false;
      this.guardianModalOpen = false;
      this.guardianModalTargetMode = null;
      this.guardianChallenge = null;
      this.notifyStatusChanged();
      return;
    }
    this.guard.closeLobby();
    this.lobbyModalOpen = false;
    this.briefingModalOpen = false;
    this.storyTheaterStageId = null;
    this.storyTheaterMode = null;
    this.callbacks.onStoryBgmStop?.(true);
    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;
    this.callbacks.clearAllInputs();
    this.audio.playClickSe();
    this.notifyStatusChanged();
  }

  openBriefing(): void {
    if (this.disposed || this.isVrActive()) return;
    this.briefingModalOpen = true;
    this.callbacks.clearAllInputs();
    this.audio.playClickSe();
    this.notifyStatusChanged();
  }

  closeBriefing(): void {
    if (this.disposed) return;
    this.briefingModalOpen = false;
    if (!this.briefingSeen) {
      this.briefingSeen = true;
      this.persistOnboardingPrefs();
    }
    this.audio.playClickSe();
    this.notifyStatusChanged();
  }

  setStartWithTutorial(enabled: boolean): void {
    if (this.disposed) return;
    this.startWithTutorial = Boolean(enabled);
    this.audio.playClickSe();
    this.notifyStatusChanged();
  }

  markChapter1TutorialCompleted(): void {
    if (this.disposed) return;
    if (!this.chapter1TutorialCompleted) {
      this.chapter1TutorialCompleted = true;
      this.persistOnboardingPrefs();
    }
    this.startWithTutorial = false;
    this.notifyStatusChanged();
  }

  openGuardianModal(targetMode: VrAccessMode): void {
    if (this.disposed) return;
    this.guardianModalTargetMode = targetMode;
    this.guardianModalOpen = true;
    this.guardianChallenge = createGuardianMathChallenge(this.nextGuardianSeed());
    this.callbacks.clearAllInputs();
    this.audio.playClickSe();
    this.notifyStatusChanged();
  }

  cancelGuardianModal(): void {
    if (this.disposed) return;
    // キャンセル時はアクセスモードおよび解放状態を一切変更しない（制限維持）
    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;
    this.audio.playClickSe();
    this.notifyStatusChanged();
  }

  submitGuardianAnswer(answer: number): { passed: boolean; message: string } {
    if (this.disposed || !this.guardianModalOpen || !this.guardianChallenge) {
      return {
        passed: false,
        message: 'ほごしゃ かくにん が ひらかれて いません。',
      };
    }

    const passed = verifyGuardianMathAnswer(this.guardianChallenge, answer);
    if (!passed) {
      this.audio.playClickSe();
      return {
        passed: false,
        message: 'おしい！ ちがう こたえ だよ。もういちど けいさん してみてね。',
      };
    }

    const targetMode: VrAccessMode = this.guardianModalTargetMode ?? 'action';
    const modeRes = this.guard.requestModeChange(targetMode, true);
    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;

    if (modeRes.changed) {
      this.callbacks.onSaveDirty?.();
    }
    this.audio.playTerminalClearSe();
    this.setToast(
      targetMode === 'action'
        ? 'アクションモード を かいほう したよ！'
        : 'VRモード を へんこう したよ！',
    );
    this.notifyStatusChanged();

    return {
      passed: true,
      message:
        targetMode === 'action'
          ? 'ほごしゃ かくにん OK！ アクションモード が つかえるよ。'
          : 'せってい を へんこう したよ！',
    };
  }

  getCurrentGuardianChallenge(): GuardianMathChallenge | null {
    return this.guardianChallenge;
  }

  setAccessMode(nextMode: VrAccessMode): boolean {
    if (this.disposed) return false;

    const currentMode = this.guard.getAccessMode();
    if (nextMode === currentMode) {
      this.guardianModalOpen = false;
      this.guardianModalTargetMode = null;
      this.guardianChallenge = null;
      this.notifyStatusChanged();
      return true;
    }

    const res = this.guard.requestModeChange(nextMode, false);
    if (res.requiresGuardian) {
      this.openGuardianModal(nextMode);
      return false;
    }

    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;
    if (res.changed) {
      this.callbacks.onVrCombatStopAndPurge?.(
        this.guard.getPhase(),
        this.guard.getAccessMode(),
      );
      this.callbacks.onSaveDirty?.();
    }
    if (this.callbacks.onVrUiClickSe) {
      this.callbacks.onVrUiClickSe();
    } else {
      this.audio.playClickSe();
    }
    this.setToast(
      nextMode === 'disabled'
        ? 'VRモード を「VRむこう」に しました。'
        : 'VRモード を「ファミリー」に しました。',
    );
    this.notifyStatusChanged();
    return true;
  }

  syncCombatElapsedMs(elapsedMs: number): void {
    if (this.disposed || this.guard.getPhase() !== 'stage') return;
    if (Number.isFinite(elapsedMs) && elapsedMs >= 0) {
      this.stageElapsedMs = elapsedMs;
    }
  }

  notifyCombatFinished(summary: VrCombatResultSummary): void {
    if (this.disposed || this.guard.getPhase() !== 'stage') {
      return;
    }
    if (summary.runId !== this.guard.getActiveRunId()) {
      return;
    }

    const mappedOutcome: VrResultOutcome =
      summary.outcome === 'victory'
        ? 'clear'
        : summary.outcome === 'defeat'
          ? 'failed'
          : 'aborted';

    const result = this.guard.completeStage(
      mappedOutcome,
      summary.missionTimeMs,
      summary.totalScore,
    );
    if (!result) {
      return;
    }

    const prevClearCount = this.diverProfile.clearCount;
    const prevAtlasClearCount = this.diverProfile.atlasClearCount;
    const prevSector02ClearCount = this.diverProfile.sector02ClearCount;
    const progEval = evaluateDiverRankProgression(
      this.diverProfile,
      summary,
      this.guard.getSaveRecord().totalDives,
    );
    this.diverProfile = progEval.nextProfile;
    this.lastProgression = progEval.progression;

    // PR #3〜#6: 模擬戦・ボス戦・電脳竹芝本戦クリア時の ZC ＆ 暗号化データドロップ（街の円は 1円も変更しない）
    const rewardGrant = computeVrCombatClearRewards({
      stageId: summary.stageId,
      outcome: summary.outcome,
      rank: summary.rank,
      isFirstChapter1Clear: prevClearCount === 0,
      isFirstBossAtlasClear: prevAtlasClearCount === 0,
      isFirstSector02Clear: prevSector02ClearCount === 0,
      beatBlazeRecord: progEval.progression.beatBlazeRecordThisRun === true,
      runId: summary.runId,
    });
    if (
      rewardGrant.totalZcEarned > 0 ||
      rewardGrant.droppedCards.length > 0
    ) {
      this.economy = applyCombatRewardsToEconomy(this.economy, rewardGrant);
      this.lastCombatReward = rewardGrant;
    } else {
      this.lastCombatReward = null;
    }

    this.stageElapsedMs = summary.missionTimeMs;
    this.nearbyTerminal = false;
    this.nearbyTerminalDistM = Infinity;
    this.isStagePaused = false;
    this.resultSnapshot = result;

    this.audio.stopAmbient();
    this.callbacks.clearAllInputs();
    if (
      mappedOutcome === 'clear' ||
      summary.reversalCount > 0 ||
      rewardGrant.totalZcEarned > 0 ||
      progEval.progression.promotedToRankD === true ||
      progEval.progression.promotedToRankC === true ||
      progEval.progression.isNewFastestAtlas === true ||
      progEval.progression.isNewFastestSector02 === true ||
      progEval.progression.beatBlazeRecordThisRun === true
    ) {
      this.callbacks.onSaveDirty?.();
    }
    this.notifyStatusChanged();
  }

  /** PR #3: ロビー【カード発行機】1枚発行（ZC 消費・物理カード獲得） */
  issueSingleCard(dropId: string): VrCardIssueSingleResult {
    const res = issueSinglePendingCard(this.economy, dropId);
    if (res.ok && res.issuedCard) {
      this.economy = res.nextEconomy;
      this.callbacks.onPlayLobbySe?.({ kind: 'card_issue_start' });
      this.callbacks.onSaveDirty?.();
      this.notifyStatusChanged();
    }
    return res;
  }

  /** PR #3: ロビー【カード発行機】N / R 一括発行 */
  issueBulkNrCards(): VrCardIssueBulkResult {
    const res = issueBulkNrPendingCards(this.economy);
    if (res.ok && res.issuedCards.length > 0) {
      this.economy = res.nextEconomy;
      const hasRare = res.issuedCards.some((c) => c.rarity === 'R');
      this.callbacks.onPlayLobbySe?.({
        kind: 'card_issue_reveal',
        cardRarity: hasRare ? 'R' : 'N',
      });
      this.setToast(
        `N/R カード ${res.issuedCards.length}枚を一括発行したよ！（-${res.totalZcSpent} ZC）`,
      );
      this.callbacks.onSaveDirty?.();
      this.notifyStatusChanged();
    }
    return res;
  }

  /** PR #3: ロビー【カードショップ】現実の「円」で Z-カード購入（唯一の円消費接続口） */
  buyCardWithYen(cardId: VrZCardId): VrShopBuyResult {
    const currentYen = this.callbacks.getCityWalletBalanceYen?.() ?? 0;
    const res = buyZCardWithYen(
      this.economy,
      cardId,
      currentYen,
      this.diverProfile,
    );
    if (!res.ok || !res.card) {
      return res;
    }
    const spent = this.callbacks.spendCityWalletYen?.(res.yenSpent) ?? false;
    if (!spent) {
      return {
        ok: false,
        reason: 'insufficient_yen',
        card: res.card,
        yenSpent: 0,
        nextWalletBalanceYen: currentYen,
        nextEconomy: this.economy,
      };
    }
    this.economy = res.nextEconomy;
    this.callbacks.onPlayLobbySe?.({ kind: 'shop_register' });
    this.setToast(
      `「${res.card.nameJa}」を購入したよ！（-¥${res.yenSpent.toLocaleString('en-US')}）`,
    );
    this.callbacks.onSaveDirty?.();
    this.notifyStatusChanged();
    return res;
  }

  /** PR #3: ロビー【カードショップ】物理 Z-カードを売却して「円」を獲得（0枚時自動装備解除） */
  sellCardForYen(cardId: VrZCardId): VrShopSellResult {
    const res = sellZCardForYen(this.economy, cardId);
    if (!res.ok || !res.card) {
      return res;
    }
    this.economy = res.nextEconomy;
    this.callbacks.addCityWalletYen?.(res.yenEarned);
    this.callbacks.onPlayLobbySe?.({ kind: 'shop_register' });
    const unequipNote = res.autoUnequipped ? '（装備も自動解除）' : '';
    this.setToast(
      `「${res.card.nameJa}」を売却！ +¥${res.yenEarned.toLocaleString('en-US')}${unequipNote}`,
    );
    this.callbacks.onSaveDirty?.();
    this.notifyStatusChanged();
    return res;
  }

  /** PR #3: ロビー【カード装備】1タップ着脱（重複装備不可・ランク別枠上限管理） */
  toggleEquipCard(cardId: VrZCardId): VrCardEquipToggleResult {
    const res = toggleEquipZCard(
      this.economy,
      cardId,
      this.diverProfile.diverRank,
    );
    if (res.ok) {
      this.economy = res.nextEconomy;
      this.callbacks.onPlayLobbySe?.({
        kind: 'ui_confirm',
        heavy: res.equipped,
      });
      this.callbacks.onSaveDirty?.();
      this.notifyStatusChanged();
    } else if (res.reason === 'slot_limit_reached') {
      this.setToast(
        `装備枠がいっぱい（最大 ${res.slotLimit}枠）だよ！別のカードを外してから装備してね。`,
      );
      this.notifyStatusChanged();
    }
    return res;
  }

  /** PR #10A: スーツカスタム（カラー8種／部位パーツ12種）をワンタップ装備 */
  equipSuitItem(itemId: VrSuitItemId): VrSuitEquipResult {
    const res = equipVrSuitItem({
      itemId,
      profile: this.diverProfile,
      economy: this.economy,
      suitCustom: this.suitCustom,
    });
    if (res.ok) {
      this.suitCustom = res.nextSuitCustom;
      this.callbacks.onPlayLobbySe?.({
        kind: 'ui_confirm',
        heavy: true,
      });
      const def = getVrSuitItemDef(itemId);
      if (def) {
        this.setToast(`「${def.nameJa}」を装備したよ！次回のダイブから反映されます。`);
      }
      this.callbacks.onSaveDirty?.();
      this.notifyStatusChanged();
    } else if (res.reason === 'locked') {
      this.setToast('このスーツパーツはまだ解放されていないよ！');
      this.notifyStatusChanged();
    }
    return res;
  }

  /** PR #10A: ZC のみでスーツカスタムを購入＆即装備（現実の円には一切触れない） */
  purchaseSuitItem(itemId: VrSuitItemId): VrSuitPurchaseResult {
    const res = purchaseVrSuitItem({
      itemId,
      profile: this.diverProfile,
      economy: this.economy,
      suitCustom: this.suitCustom,
    });
    if (res.ok) {
      this.economy = {
        ...this.economy,
        zc: res.nextZc,
      };
      this.suitCustom = res.nextSuitCustom;
      this.callbacks.onPlayLobbySe?.({
        kind: 'card_issue_reveal',
        cardRarity: 'SR',
      });
      const def = getVrSuitItemDef(itemId);
      this.setToast(
        def
          ? `「${def.nameJa}」を購入して装備したよ！（-${res.zcSpent} ZC）`
          : `スーツカスタムを購入して装備したよ！（-${res.zcSpent} ZC）`,
      );
      this.callbacks.onSaveDirty?.();
      this.notifyStatusChanged();
    } else if (res.reason === 'insufficient_zc') {
      this.setToast('ZC が足りないよ！任務クリアやデータ発行で貯めてみよう。');
      this.notifyStatusChanged();
    } else if (res.reason === 'rank_required') {
      this.setToast('ダイバーランクが上がると購入できるようになるよ！');
      this.notifyStatusChanged();
    }
    return res;
  }

  /** PR #10B（現実の街連動）用のクリーンな解放受け口 */
  grantWorldSuitUnlock(itemId: VrSuitItemId): boolean {
    if (this.disposed) return false;
    const res = grantWorldUnlockedSuitItem(this.suitCustom, itemId);
    if (!res.granted) return false;
    this.suitCustom = res.nextSuitCustom;
    this.callbacks.onSaveDirty?.();
    this.notifyStatusChanged();
    return true;
  }

  /** PR #10B: 特別連動 NPC への初回遭遇フラグを記録 */
  markWorldLinkNpcMet(npcId: VrWorldLinkNpcId): void {
    if (this.disposed) return;
    let changed = false;
    if (npcId === 'takeshiba_npc_off_blaze' && !this.worldLink.metOffBlaze) {
      this.worldLink.metOffBlaze = true;
      changed = true;
    } else if (
      npcId === 'takeshiba_npc_hidden_broker' &&
      !this.worldLink.metHiddenBroker
    ) {
      this.worldLink.metHiddenBroker = true;
      changed = true;
    }
    if (changed) {
      this.callbacks.onSaveDirty?.();
      this.notifyStatusChanged();
    }
  }

  /** PR #10B: 竹芝海沿いオフ #2 BLAZE のプレゼント解放受け取り */
  claimOffBlazeReward(): {
    readonly ok: boolean;
    readonly itemId: VrSuitItemId | null;
    readonly messageJa: string;
  } {
    if (this.disposed || this.isVrActive()) {
      return { ok: false, itemId: null, messageJa: '現在は受け取れません。' };
    }
    const encounter = evaluateOffBlazeEncounter(this.getStatusSnapshot());
    if (!encounter.grantItemId) {
      return {
        ok: false,
        itemId: null,
        messageJa: 'いま受け取れるプレゼントはありません。',
      };
    }
    const itemId = encounter.grantItemId;
    this.worldLink.metOffBlaze = true;
    if (itemId === 'blaze_crimson') {
      this.worldLink.claimedBlazeColor = true;
    } else if (itemId === 'shoulder_blade_fins') {
      this.worldLink.claimedBlazeShoulder = true;
    }
    this.grantWorldSuitUnlock(itemId);
    this.callbacks.onPlayLobbySe?.({
      kind: 'card_issue_reveal',
      cardRarity: 'SR',
    });
    const label = encounter.grantItemNameJa ?? itemId;
    const messageJa = `🎁 「${label}」を解放したよ！次回のVRダイブ時に格納庫で即装備できるよ！`;
    this.setToast(messageJa);
    this.callbacks.onSaveDirty?.();
    this.notifyStatusChanged();
    return { ok: true, itemId, messageJa };
  }

  /** PR #10B: アリーナ裏手の隠れ鑑定士『クロウ』から現実の円で希少スーツパーツ先行解放 */
  purchaseHiddenBrokerSuitItem(itemId: VrSuitItemId): {
    readonly ok: boolean;
    readonly reason: string;
    readonly itemId: VrSuitItemId;
    readonly yenSpent: number;
    readonly messageJa: string;
  } {
    if (this.disposed || this.isVrActive()) {
      return {
        ok: false,
        reason: 'inactive_city',
        itemId,
        yenSpent: 0,
        messageJa: '現在は取引できません。',
      };
    }
    const currentYen = this.callbacks.getCityWalletBalanceYen?.() ?? 0;
    const evaluation = evaluateHiddenBrokerOffer(
      this.getStatusSnapshot(),
      currentYen,
    );
    const offer = evaluation.offers.find((o) => o.itemId === itemId);
    if (!offer) {
      return {
        ok: false,
        reason: 'unknown_item',
        itemId,
        yenSpent: 0,
        messageJa: 'そのパーツは取り扱っていないぜ。',
      };
    }
    if (offer.alreadyUnlocked) {
      return {
        ok: false,
        reason: 'already_unlocked',
        itemId,
        yenSpent: 0,
        messageJa: 'そのパーツはもう解放済みだぜ！',
      };
    }
    if (!offer.canPurchase) {
      return {
        ok: false,
        reason: 'insufficient_yen',
        itemId,
        yenSpent: 0,
        messageJa: `あと ¥${offer.missingYen.toLocaleString('en-US')} 足りないぜ。Z-カード売却で稼いできな！`,
      };
    }
    const spent = this.callbacks.spendCityWalletYen?.(offer.priceYen) ?? false;
    if (!spent) {
      return {
        ok: false,
        reason: 'insufficient_yen',
        itemId,
        yenSpent: 0,
        messageJa: '所持金が足りなかったようだ。',
      };
    }
    this.worldLink.metHiddenBroker = true;
    if (!this.worldLink.brokerPurchasedIds.includes(itemId)) {
      this.worldLink.brokerPurchasedIds.push(itemId);
    }
    this.grantWorldSuitUnlock(itemId);
    this.callbacks.onPlayLobbySe?.({
      kind: 'card_issue_reveal',
      cardRarity: 'SSR',
    });
    const messageJa = `◆ 「${offer.nameJa}」を先行解放したぜ！（-¥${offer.priceYen.toLocaleString('en-US')}）次回ダイブで格納庫から装備できるぞ！`;
    this.setToast(messageJa);
    this.callbacks.onSaveDirty?.();
    this.notifyStatusChanged();
    return {
      ok: true,
      reason: 'ok',
      itemId,
      yenSpent: offer.priceYen,
      messageJa,
    };
  }

  playLobbyUiSe(event: VrCombatSePayload): void {
    if (this.disposed) return;
    this.callbacks.onPlayLobbySe?.(event);
  }

  openStoryTheaterReplay(stageId: VrStageId): boolean {
    if (this.disposed || this.isVrActive()) {
      return false;
    }
    if (!getVrStoryMissionDef(stageId)) {
      return false;
    }
    this.storyTheaterStageId = stageId;
    this.storyTheaterMode = 'replay';
    this.briefingModalOpen = false;
    this.guardianModalOpen = false;
    this.callbacks.clearAllInputs();
    if (this.callbacks.onPlayLobbySe) {
      this.callbacks.onPlayLobbySe({ kind: 'ui_confirm', heavy: false });
    } else {
      this.audio.playClickSe();
    }
    this.callbacks.onStoryBgmStart?.();
    this.notifyStatusChanged();
    return true;
  }

  completeStoryTheater(skipped: boolean): void {
    if (this.disposed) return;
    const stageId = this.storyTheaterStageId;
    const mode = this.storyTheaterMode;
    if (!stageId || !mode) return;

    this.seenStoryMissionIds = recordSeenStoryMissionId(
      this.seenStoryMissionIds,
      stageId,
    );
    this.callbacks.onSaveDirty?.();

    this.storyTheaterStageId = null;
    this.storyTheaterMode = null;

    if (mode === 'launch') {
      this.callbacks.onStoryBgmStop?.(true);
      this.startStage(stageId, { skipStoryTheater: true });
      return;
    }

    this.callbacks.onStoryBgmStop?.(false);
    if (skipped) {
      this.callbacks.onVrUiClickSe?.();
    }
    this.lobbyModalOpen = this.guard.getPhase() === 'lobby';
    this.notifyStatusChanged();
  }

  closeStoryTheaterToLobby(): void {
    if (this.disposed) return;
    if (this.storyTheaterStageId === null && this.storyTheaterMode === null) {
      return;
    }
    this.storyTheaterStageId = null;
    this.storyTheaterMode = null;
    this.callbacks.onStoryBgmStop?.(false);
    this.lobbyModalOpen = this.guard.getPhase() === 'lobby';
    this.notifyStatusChanged();
  }

  startStage(
    stageId: VrStageId,
    options?: { readonly skipStoryTheater?: boolean },
  ): boolean {
    if (this.disposed || this.isVrActive()) {
      return false;
    }

    if (
      stageId === 'chapter1_boss_atlas' &&
      !isBossAtlasUnlocked(
        this.diverProfile,
        this.guard.getSaveRecord().chapter1Cleared,
      )
    ) {
      this.setToast(
        'セクター01模擬戦をクリアして公式ダイバー（RANK E）になると解放されるよ！',
      );
      this.notifyStatusChanged();
      return false;
    }

    if (
      stageId === 'sector02_cyber_takeshiba' &&
      !isSector02CyberTakeshibaUnlocked(this.diverProfile)
    ) {
      this.setToast(
        'セクター01最深部の ATLAS-01 を撃破し RANK D になると解放されるよ！',
      );
      this.notifyStatusChanged();
      return false;
    }

    const entryCheck = canEnterVrStage(this.guard.getAccessMode(), stageId);
    if (!entryCheck.allowed) {
      if (entryCheck.reason === 'requires_action_mode') {
        this.setToast(
          'この にんむ は ほごしゃ かくにん で アクションモード にすると あそべるよ！',
        );
      } else if (entryCheck.reason === 'mode_disabled') {
        this.setToast(
          'VRモード が「VRむこう」です。ほごしゃ せってい から きりかえてね。',
        );
      } else {
        this.setToast('この VRステージ には ダイブ できません。');
      }
      this.notifyStatusChanged();
      return false;
    }

    if (
      !options?.skipStoryTheater &&
      shouldAutoPlayStoryTheater({
        stageId,
        seenStoryMissionIds: this.seenStoryMissionIds,
        isRematch: false,
      })
    ) {
      this.storyTheaterStageId = stageId;
      this.storyTheaterMode = 'launch';
      this.lobbyModalOpen = false;
      this.briefingModalOpen = false;
      this.guardianModalOpen = false;
      this.callbacks.clearAllInputs();
      this.callbacks.onStoryBgmStart?.();
      this.notifyStatusChanged();
      return true;
    }

    this.storyTheaterStageId = null;
    this.storyTheaterMode = null;
    this.callbacks.onStoryBgmStop?.(true);

    const snapshot = this.callbacks.captureCitySnapshot();
    const entry = this.guard.enterStage(stageId, snapshot);
    if (!entry.ok) {
      if (entry.reason === 'requires_action_mode') {
        this.setToast(
          'この にんむ は ほごしゃ かくにん で アクションモード にすると あそべるよ！',
        );
      } else if (entry.reason === 'mode_disabled') {
        this.setToast(
          'VRモード が「VRむこう」です。ほごしゃ せってい から きりかえてね。',
        );
      } else {
        this.setToast('この VRステージ には ダイブ できません。');
      }
      this.notifyStatusChanged();
      return false;
    }

    this.fallbackCitySnapshot = snapshot;
    this.resetStageRuntimeState();
    this.nearbyReception = false;
    this.nearbyReceptionDistM = Infinity;
    this.lobbyModalOpen = false;
    this.briefingModalOpen = false;
    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;
    this.blockedBannerMessage = null;

    const runTutorial = shouldRunChapter1Tutorial({
      stageId,
      tutorialCompletedPreviously: this.chapter1TutorialCompleted,
      forceTutorialFromLobby: this.startWithTutorial,
      isRematch: false,
    });

    const bestScoreSoFar =
      stageId === 'chapter1_lab' ||
      stageId === 'chapter1_boss_atlas' ||
      stageId === 'sector02_cyber_takeshiba'
        ? this.diverProfile.bestScore
        : this.guard.getSaveRecord().bestPracticeScore;

    try {
      this.callbacks.clearAllInputs();
      this.callbacks.enterVrWorldVisuals(stageId);
      this.vrVisualsActive = true;

      const spawn = getStageArenaDefinition(stageId).spawnPose;
      this.callbacks.teleportPlayerInVr(spawn.x, spawn.y, spawn.z, spawn.yaw);

      const titleJa = getVrStageTitleJa(stageId);
      this.callbacks.onVrBuddyLinkChanged?.(true, titleJa);

      if (this.callbacks.onVrCombatStart) {
        const combatStarted = this.callbacks.onVrCombatStart({
          runId: entry.runId,
          stageId,
          accessMode: this.guard.getAccessMode(),
          bestScoreSoFar,
          runTutorial,
          isRematch: false,
          hasSeenSector01Intro: this.diverProfile.hasSeenSector01Intro,
          hasSeenBossAtlasIntro: this.diverProfile.hasSeenBossAtlasIntro,
          hasSeenSector02Intro: this.diverProfile.hasSeenSector02Intro,
          equippedCardIds: [...this.economy.equippedCardIds],
          suitCustom: this.cloneSuitCustom(),
        });
        if (!combatStarted) {
          throw new Error('VrCombatManager refused stage start');
        }
      } else {
        this.audio.startAmbient();
        this.audio.playDiveStartSe();
      }

      this.callbacks.onSaveDirty?.();
      this.setToast(`${titleJa} に ダイブ したよ！`);
      this.notifyStatusChanged();
      return true;
    } catch (err) {
      this.recoverFromStageEntryFailure(snapshot, err);
      return false;
    }
  }

  private recoverFromStageEntryFailure(
    snapshot: VrCityReturnSnapshot,
    err: unknown,
  ): void {
    console.warn(
      '[ZeroFrontier] VR stage entry failed; restoring city state safely.',
      err,
    );
    this.audio.stopAmbient();
    this.callbacks.onStoryBgmStop?.(true);
    this.storyTheaterStageId = null;
    this.storyTheaterMode = null;
    this.vrVisualsActive = false;
    this.resetStageRuntimeState();
    this.lobbyModalOpen = false;
    this.briefingModalOpen = false;
    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;

    this.guard.beginReturnToCity();
    this.guard.completeReturnToCity();
    this.fallbackCitySnapshot = null;

    try {
      this.callbacks.onVrCombatStopAndPurge?.(
        'city',
        this.guard.getAccessMode(),
      );
    } catch {
      // ignore
    }
    try {
      // 街の見た目・座標のみ復元（財布残高は絶対に上書きしない）
      this.callbacks.restoreCityWorldVisuals(snapshot);
    } catch (restoreErr) {
      console.warn(
        '[ZeroFrontier] restoreCityWorldVisuals failed during recovery.',
        restoreErr,
      );
    }
    try {
      this.callbacks.onVrBuddyLinkChanged?.(false, '');
    } catch {
      // ignore
    }
    try {
      this.callbacks.clearAllInputs();
    } catch {
      // ignore
    }

    this.blockedBannerMessage =
      'VRくうかん の じゅんび に しっぱい したため、あんぜん に まち へ もどりました。';
    this.notifyStatusChanged();
  }

  activateStageTerminal(): boolean {
    if (this.disposed || this.isStagePaused) {
      return false;
    }

    const activeRunId = this.guard.getActiveRunId();
    const check = canExecuteVrAction({
      phase: this.guard.getPhase(),
      activeRunId,
      eventRunId: activeRunId,
      accessMode: this.guard.getAccessMode(),
      stageId: this.guard.getActiveStageId(),
      action: 'interact_terminal',
      targetKind: 'vr_terminal',
    });

    if (!check.allowed) {
      return false;
    }

    if (this.callbacks.onVrCombatTerminalActivate) {
      const activated = this.callbacks.onVrCombatTerminalActivate(activeRunId);
      if (activated) {
        this.notifyStatusChanged();
      }
      return activated;
    }

    if (this.terminalActivated) {
      return false;
    }

    const score = computePracticeScore(this.stageElapsedMs);
    const result = this.guard.completeStage('clear', this.stageElapsedMs, score);
    if (!result) {
      return false;
    }

    this.terminalActivated = true;
    this.nearbyTerminal = false;
    this.nearbyTerminalDistM = Infinity;
    this.isStagePaused = false;
    this.resultSnapshot = result;

    this.audio.stopAmbient();
    this.audio.playTerminalClearSe();
    this.callbacks.clearAllInputs();
    this.callbacks.onSaveDirty?.();
    this.notifyStatusChanged();
    return true;
  }

  toggleStagePause(): void {
    if (this.disposed || this.guard.getPhase() !== 'stage') {
      return;
    }
    this.setStagePaused(!this.isStagePaused);
  }

  setStagePaused(paused: boolean): void {
    if (this.disposed || this.guard.getPhase() !== 'stage') {
      return;
    }
    if (this.isStagePaused === paused) {
      return;
    }

    this.isStagePaused = paused;
    if (this.callbacks.onVrCombatPauseChanged) {
      if (paused) {
        this.callbacks.clearAllInputs();
      }
      this.callbacks.onVrCombatPauseChanged(paused);
    } else if (paused) {
      this.audio.stopAmbient();
      this.callbacks.clearAllInputs();
    } else {
      this.audio.startAmbient();
    }
    if (this.callbacks.onVrUiClickSe) {
      this.callbacks.onVrUiClickSe();
    } else {
      this.audio.playClickSe();
    }
    this.notifyStatusChanged();
  }

  restartActiveStage(): boolean {
    if (this.disposed) {
      return false;
    }

    const restarted = this.guard.restartStage();
    if (!restarted.ok) {
      return false;
    }

    const activeStageId = this.guard.getActiveStageId();
    if (!activeStageId) {
      return false;
    }

    this.resetStageRuntimeState();
    this.lobbyModalOpen = false;
    this.briefingModalOpen = false;
    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;

    const runTutorial = shouldRunChapter1Tutorial({
      stageId: activeStageId,
      tutorialCompletedPreviously: this.chapter1TutorialCompleted,
      isRematch: true,
    });

    const bestScoreSoFar =
      activeStageId === 'chapter1_lab' ||
      activeStageId === 'chapter1_boss_atlas' ||
      activeStageId === 'sector02_cyber_takeshiba'
        ? this.diverProfile.bestScore
        : this.guard.getSaveRecord().bestPracticeScore;

    this.callbacks.clearAllInputs();
    const spawn = getStageArenaDefinition(activeStageId).spawnPose;
    this.callbacks.teleportPlayerInVr(spawn.x, spawn.y, spawn.z, spawn.yaw);

    if (this.callbacks.onVrCombatStart) {
      this.callbacks.onVrCombatStart({
        runId: restarted.runId,
        stageId: activeStageId,
        accessMode: this.guard.getAccessMode(),
        bestScoreSoFar,
        runTutorial,
        isRematch: true,
        hasSeenSector01Intro: this.diverProfile.hasSeenSector01Intro,
        hasSeenBossAtlasIntro: this.diverProfile.hasSeenBossAtlasIntro,
        hasSeenSector02Intro: this.diverProfile.hasSeenSector02Intro,
        equippedCardIds: [...this.economy.equippedCardIds],
        suitCustom: this.cloneSuitCustom(),
      });
      this.callbacks.onVrUiClickSe?.();
    } else {
      this.audio.startAmbient();
      this.audio.playDiveStartSe();
    }
    this.callbacks.onSaveDirty?.();
    this.setToast(
      activeStageId === 'chapter1_boss_atlas'
        ? 'ATLAS-01 鎮圧戦 即再戦スタート！'
        : activeStageId === 'sector02_cyber_takeshiba'
          ? 'SECTOR-02 電脳竹芝本戦 即再戦スタート！'
          : 'スタートパッド から もういちど！',
    );
    this.notifyStatusChanged();
    return true;
  }

  abortActiveStage(): void {
    if (this.disposed || this.guard.getPhase() !== 'stage') {
      return;
    }

    this.isStagePaused = false;
    this.nearbyTerminal = false;
    this.nearbyTerminalDistM = Infinity;
    this.audio.stopAmbient();

    if (this.callbacks.onVrCombatAbort) {
      const summary = this.callbacks.onVrCombatAbort();
      if (summary && this.guard.getPhase() === 'stage') {
        this.notifyCombatFinished(summary);
      }
      this.callbacks.clearAllInputs();
      this.notifyStatusChanged();
      return;
    }

    const result = this.guard.completeStage('aborted', this.stageElapsedMs, 0);
    this.resultSnapshot = result;

    this.callbacks.clearAllInputs();
    this.audio.playReturnSe();
    this.notifyStatusChanged();
  }

  returnToLobbyFromResult(): void {
    if (this.disposed) return;

    const snapshot =
      this.guard.getReturnSnapshot() ?? this.fallbackCitySnapshot;

    this.audio.stopAmbient();
    this.resetStageRuntimeState();
    this.briefingModalOpen = false;
    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;

    const movedToLobby = this.guard.returnToLobbyFromResult();
    if (!movedToLobby) {
      this.guard.beginReturnToCity();
      this.guard.completeReturnToCity();
      this.guard.openLobby();
    }

    this.callbacks.onVrCombatStopAndPurge?.(
      this.guard.getPhase(),
      this.guard.getAccessMode(),
    );

    if (this.vrVisualsActive && snapshot) {
      this.vrVisualsActive = false;
      try {
        // 街の状態のみ復元し、財布残高は絶対に上書きしない
        this.callbacks.restoreCityWorldVisuals(snapshot);
      } catch (err) {
        console.warn(
          '[ZeroFrontier] restoreCityWorldVisuals failed on returnToLobby.',
          err,
        );
      }
    }
    this.fallbackCitySnapshot = null;

    this.callbacks.onVrBuddyLinkChanged?.(false, '');
    this.callbacks.clearAllInputs();
    this.lobbyModalOpen = this.guard.getPhase() === 'lobby';
    this.startWithTutorial = !this.chapter1TutorialCompleted;
    if (this.lobbyModalOpen) {
      this.callbacks.onPreloadLobbySfx?.();
    }
    if (this.callbacks.onPlayLobbySe) {
      this.callbacks.onPlayLobbySe({ kind: 'ui_confirm', heavy: false });
    } else if (this.callbacks.onVrUiClickSe) {
      this.callbacks.onVrUiClickSe();
    } else {
      this.audio.playReturnSe();
    }
    this.notifyStatusChanged();
  }

  exitVrToCity(): void {
    if (this.disposed) return;

    this.audio.stopAmbient();
    this.callbacks.onStoryBgmStop?.(true);
    this.storyTheaterStageId = null;
    this.storyTheaterMode = null;
    const snapshot =
      this.guard.beginReturnToCity() ?? this.fallbackCitySnapshot;

    this.resetStageRuntimeState();
    this.lobbyModalOpen = false;
    this.briefingModalOpen = false;
    this.guardianModalOpen = false;
    this.guardianModalTargetMode = null;
    this.guardianChallenge = null;

    this.callbacks.onVrCombatStopAndPurge?.(
      'city',
      this.guard.getAccessMode(),
    );

    const wasInVr = this.vrVisualsActive;
    if (this.vrVisualsActive && snapshot) {
      this.vrVisualsActive = false;
      try {
        // 街の状態のみ復元し、財布残高は絶対に上書きしない
        this.callbacks.restoreCityWorldVisuals(snapshot);
      } catch (err) {
        console.warn(
          '[ZeroFrontier] restoreCityWorldVisuals failed on exitVrToCity.',
          err,
        );
      }
    }
    this.fallbackCitySnapshot = null;
    this.guard.completeReturnToCity();

    this.callbacks.onVrBuddyLinkChanged?.(false, '');
    this.callbacks.clearAllInputs();
    if (wasInVr) {
      this.audio.playReturnSe();
      this.setToast('たけしば の VRうけつけ に もどったよ！');
    }
    this.notifyStatusChanged();
  }

  dismissBanner(): void {
    if (this.disposed) return;
    if (this.blockedBannerMessage === null && this.toastMessage === null) {
      return;
    }
    this.blockedBannerMessage = null;
    this.toastMessage = null;
    this.toastExpiresAtMs = 0;
    this.notifyStatusChanged();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.callbacks.onStoryBgmStop?.(true);
    this.storyTheaterStageId = null;
    this.storyTheaterMode = null;
    this.callbacks.onVrCombatStopAndPurge?.('city', 'family');
    this.audio.dispose();
    this.guard.dispose();
    this.vrVisualsActive = false;
    this.fallbackCitySnapshot = null;
    this.resultSnapshot = null;
    this.guardianChallenge = null;
  }
}
