import * as THREE from 'three';
import { BuddyAudio, type BuddyAudioHost } from './buddyAudio';
import {
  BUDDY_MIN_GROUND_CLEARANCE_M,
  applyBuddyBondGain,
  computeBuddyTargetPosition,
  createBuddyChatterState,
  createDefaultBuddySave,
  getBuddyBondTitle,
  getNextBondLevelThreshold,
  resolveEffectiveBuddyEmotion,
  sanitizeBuddySave,
  shouldBuddyWarp,
  trySelectBuddyChatter,
  type BuddyActivityMode,
  type BuddyAreaId,
  type BuddyChatterChoice,
  type BuddyChatterEventKind,
  type BuddyChatterState,
  type BuddyContextSnapshot,
  type BuddyEmotion,
  type BuddyExternalDirective,
  type BuddyKuroshioStage,
  type BuddySaveRecord,
  type BuddyStatusSnapshot,
  type BuddyTargetResult,
  type BuddyTimeOfDay,
  type BuddyTreasureSensorBand,
  type BuddyWeather,
} from './buddyLogic';
import { BuddyVisual, type BuddyParticleBurstKind } from './buddyVisual';

export const BUDDY_KACCHO_ROOT_NAME = 'BuddyKacchoRoot';

export interface BuddyUpdateFrame {
  dt: number;
  camera: THREE.Camera;
  mode: BuddyActivityMode;
  area: BuddyAreaId;
  timeOfDay: BuddyTimeOfDay;
  weather: BuddyWeather;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  playerSpeedMs: number;
  groundY: number;
  waterY?: number;
  isInsideHome: boolean;
  sharkWarningLevel: number;
  treasureSensorBand: BuddyTreasureSensorBand;
  kuroshioStage: BuddyKuroshioStage;
  fishingAimYaw?: number;
  getGroundY?: (x: number, z: number) => number;
}

function wrapAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * PHASE 6-BUDDY1: 近未来AI相棒ドローン「カッチョ」統合マネージャ。
 *
 * - 全エリア（元の街・竹芝・しおかぜじま）同行・慣性追従・視界退避・接地保護
 * - ふれあいアクション（なでる宙返り・状況連動トーク・なかよし度成長）
 * - 状況変化（時間・天気・サメ・釣り・水上バイク・黒潮号・お宝・帰宅）への反応統合
 */
export class BuddyManager {
  public readonly root: THREE.Group;
  private readonly visual: BuddyVisual;
  private readonly audio: BuddyAudio;
  private readonly onSaveDirty: (() => void) | null;

  private save: BuddySaveRecord;
  private chatterState: BuddyChatterState;
  private externalDirective: BuddyExternalDirective | null = null;

  // 物理追従状態（ゼロアロケーション）
  private initializedPosition = false;
  private posX = 0;
  private posY = 1.6;
  private posZ = 0;
  private velX = 0;
  private velY = 0;
  private velZ = 0;
  private currentYaw = 0;
  private currentPitch = 0;
  private currentRoll = 0;

  // 時間・アイドル・状態変化トラッキング
  private elapsedSec = 0;
  private idleDurationSec = 0;
  private lastArea: BuddyAreaId = 'city';
  private lastTimeOfDay: BuddyTimeOfDay | null = null;
  private lastWeather: BuddyWeather | null = null;
  private lastMode: BuddyActivityMode = 'foot';
  private lastTalkBondGainSec = -999;
  private lastVrArenaGreetSec = -999;
  private vrLinkActive = false;

  // 感情・発話・ふれあい演出ステート
  private baseEmotion: BuddyEmotion = 'normal';
  private emotionHoldRemainingSec = 0;
  private speechText: string | null = null;
  private speechEmotion: BuddyEmotion = 'normal';
  private speechRemainingSec = 0;
  private speechSeq = 0;

  // なでる演出（目の前接近 → shy → 360°宙返り＆happy）
  private petAnimRemainingSec = 0;
  private petAnimTotalSec = 1.65;
  private petLockRemainingSec = 0;
  private petFlippedTriggered = false;

  // うなずき演出（はなす等）＆ VRジャスト反転応援スピン
  private nodAnimRemainingSec = 0;
  private vrSpinRemainingSec = 0;
  private vrBounceRemainingSec = 0;

  // ゼロアロケーション用スクラッチ
  private readonly targetScratch: BuddyTargetResult = {
    x: 0,
    y: 1.6,
    z: 0,
    shouldHide: false,
    isFrontCharming: false,
    stiffnessScale: 1.0,
  };
  private readonly contextScratch: BuddyContextSnapshot = {
    area: 'city',
    timeOfDay: 'day',
    weather: 'sunny',
    mode: 'foot',
    isInsideHome: false,
    sharkWarningLevel: 0,
    treasureSensorBand: 'idle',
    kuroshioStage: 'not_started',
    bondLevel: 1,
    idleDurationSec: 0,
  };

  private hudDirty = false;
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    audioHost: BuddyAudioHost,
    initialSave?: BuddySaveRecord,
    onSaveDirty?: () => void,
  ) {
    this.save = initialSave ? sanitizeBuddySave(initialSave) : createDefaultBuddySave();
    this.onSaveDirty = onSaveDirty ?? null;
    this.chatterState = createBuddyChatterState();
    this.audio = new BuddyAudio(audioHost);
    this.visual = new BuddyVisual(BUDDY_KACCHO_ROOT_NAME);
    this.root = this.visual.root;
    this.root.visible = this.save.enabled;
    scene.add(this.root);
  }

  public getSaveRecord(): BuddySaveRecord {
    return {
      enabled: this.save.enabled,
      bondPoints: this.save.bondPoints,
      bondLevel: this.save.bondLevel,
      petCount: this.save.petCount,
    };
  }

  public resetSaveData(nextSave?: BuddySaveRecord): void {
    this.save = nextSave ? sanitizeBuddySave(nextSave) : createDefaultBuddySave();
    this.chatterState = createBuddyChatterState();
    this.speechText = null;
    this.speechRemainingSec = 0;
    this.baseEmotion = 'normal';
    this.emotionHoldRemainingSec = 0;
    this.petAnimRemainingSec = 0;
    this.petLockRemainingSec = 0;
    this.nodAnimRemainingSec = 0;
    this.root.visible = this.save.enabled;
    this.hudDirty = true;
  }

  public isEnabled(): boolean {
    return this.save.enabled;
  }

  public setEnabled(enabled: boolean): void {
    if (this.save.enabled === enabled) return;
    this.save.enabled = enabled;
    this.root.visible = enabled;
    if (!enabled) {
      this.speechText = null;
      this.speechRemainingSec = 0;
      this.petAnimRemainingSec = 0;
    } else {
      this.initializedPosition = false;
      this.setEmotionWithHold('happy', 2.4);
      this.audio.playVoice('greeting');
      this.showDirectSpeech('ただいまっ！また いっしょに あそぼうね♪', 'happy', 3.4);
    }
    this.hudDirty = true;
    this.onSaveDirty?.();
  }

  /**
   * 将来の ZERO FRONTIER 支援ドローン連携用外部ディレクティブ設定。
   */
  public setExternalDirective(directive: BuddyExternalDirective | null): void {
    this.externalDirective = directive;
    this.hudDirty = true;
  }

  public getStatusSnapshot(): BuddyStatusSnapshot {
    const effectiveEmotion = resolveEffectiveBuddyEmotion(
      this.baseEmotion,
      this.externalDirective,
    );
    return {
      enabled: this.save.enabled,
      emotion: effectiveEmotion,
      bondPoints: this.save.bondPoints,
      bondLevel: this.save.bondLevel,
      bondTitle: getBuddyBondTitle(this.save.bondLevel),
      nextLevelPoints: getNextBondLevelThreshold(this.save.bondLevel),
      petCount: this.save.petCount,
      speechText: this.save.enabled ? this.speechText : null,
      speechEmotion: this.speechEmotion,
      speechSeq: this.speechSeq,
    };
  }

  private setEmotionWithHold(emotion: BuddyEmotion, holdSec: number): void {
    const prev = this.baseEmotion;
    this.baseEmotion = emotion;
    this.emotionHoldRemainingSec = Math.max(this.emotionHoldRemainingSec, holdSec);
    if (prev !== emotion) {
      this.hudDirty = true;
    }
  }

  private showDirectSpeech(
    text: string,
    emotion: BuddyEmotion,
    durationSec: number,
  ): void {
    const effective = resolveEffectiveBuddyEmotion(emotion, this.externalDirective);
    this.speechText = text;
    this.speechEmotion = effective;
    this.speechRemainingSec = durationSec;
    this.speechSeq += 1;
    this.setEmotionWithHold(emotion, Math.max(2.2, durationSec * 0.85));
    this.hudDirty = true;
  }

  private applyChatterChoice(
    choice: BuddyChatterChoice,
    burstKind?: BuddyParticleBurstKind,
  ): void {
    this.showDirectSpeech(choice.text, choice.emotion, choice.durationSec);
    this.audio.playVoice(choice.voice);
    if (burstKind) {
      this.visual.spawnBurst(burstKind, this.posX, this.posY, this.posZ);
    }
  }

  private grantBondPoints(delta: number, isPet = false): boolean {
    const res = applyBuddyBondGain(this.save, delta, isPet);
    this.save = res.nextSave;
    this.hudDirty = true;
    this.onSaveDirty?.();
    if (res.leveledUp) {
      this.audio.playVoice('levelUp');
      this.visual.spawnBurst('levelUp', this.posX, this.posY, this.posZ);
      this.showDirectSpeech(
        `きらーん！なかよしど Lv.${res.newLevel}『${res.newTitle}』になったよ♪`,
        'proud',
        5.5,
      );
      return true;
    }
    return false;
  }

  private buildCurrentContext(override?: Partial<BuddyContextSnapshot>): BuddyContextSnapshot {
    this.contextScratch.bondLevel = this.save.bondLevel;
    this.contextScratch.idleDurationSec = this.idleDurationSec;
    if (override) {
      if (override.area !== undefined) this.contextScratch.area = override.area;
      if (override.timeOfDay !== undefined) this.contextScratch.timeOfDay = override.timeOfDay;
      if (override.weather !== undefined) this.contextScratch.weather = override.weather;
      if (override.mode !== undefined) this.contextScratch.mode = override.mode;
      if (override.isInsideHome !== undefined) this.contextScratch.isInsideHome = override.isInsideHome;
      if (override.sharkWarningLevel !== undefined) this.contextScratch.sharkWarningLevel = override.sharkWarningLevel;
      if (override.treasureSensorBand !== undefined) this.contextScratch.treasureSensorBand = override.treasureSensorBand;
      if (override.kuroshioStage !== undefined) this.contextScratch.kuroshioStage = override.kuroshioStage;
    }
    return this.contextScratch;
  }

  /**
   * ふれあい「なでる」：目の前へ寄り、shy → happy 表情で一回転宙返り＋ハート放出＋ボイス＋なかよし度加算。
   */
  public triggerPet(): boolean {
    if (!this.save.enabled || this.disposed) return false;
    if (this.petLockRemainingSec > 0) return false;

    this.petAnimTotalSec = 1.65;
    this.petAnimRemainingSec = this.petAnimTotalSec;
    this.petLockRemainingSec = 1.25;
    this.petFlippedTriggered = false;

    this.baseEmotion = 'shy';
    this.emotionHoldRemainingSec = 2.6;
    this.visual.spawnBurst('pet', this.posX, this.posY, this.posZ);

    const leveledUp = this.grantBondPoints(6, true);
    if (!leveledUp) {
      const choice = trySelectBuddyChatter(
        this.chatterState,
        'pet',
        this.buildCurrentContext(),
        this.elapsedSec,
        this.externalDirective,
      );
      if (choice) {
        this.applyChatterChoice(choice);
      } else {
        this.audio.playVoice('pet');
      }
    }
    this.hudDirty = true;
    return true;
  }

  /**
   * ふれあい「はなす」：現在エリア・時間帯・天気・釣り・黒潮号進捗に応じた気の利いた返事＋うなずきアニメ。
   */
  public triggerTalk(): boolean {
    if (!this.save.enabled || this.disposed) return false;
    this.nodAnimRemainingSec = 0.7;

    let leveledUp = false;
    if (this.elapsedSec - this.lastTalkBondGainSec >= 8.0) {
      this.lastTalkBondGainSec = this.elapsedSec;
      leveledUp = this.grantBondPoints(2, false);
    }

    if (!leveledUp) {
      const choice = trySelectBuddyChatter(
        this.chatterState,
        'talk',
        this.buildCurrentContext(),
        this.elapsedSec,
        this.externalDirective,
      );
      if (choice) {
        const burst: BuddyParticleBurstKind | undefined =
          choice.emotion === 'happy' || choice.emotion === 'excited' || choice.emotion === 'proud'
            ? 'happy'
            : undefined;
        this.applyChatterChoice(choice, burst);
      } else {
        this.audio.playVoice('talk');
      }
    }
    this.hudDirty = true;
    return true;
  }

  // ===========================================================================
  // scene.ts からの 1行イベント通知フック
  // ===========================================================================

  public notifyAreaChange(
    area: BuddyAreaId,
    snapPose?: { x: number; y: number; z: number; yaw: number },
    groundY?: number,
  ): void {
    this.lastArea = area;
    this.contextScratch.area = area;
    this.petAnimRemainingSec = 0;
    if (snapPose) {
      const gY = groundY ?? snapPose.y;
      const target = computeBuddyTargetPosition(
        {
          mode: 'foot',
          playerX: snapPose.x,
          playerY: snapPose.y,
          playerZ: snapPose.z,
          playerYaw: snapPose.yaw,
          groundY: gY,
          idleDurationSec: 0,
          elapsedSec: this.elapsedSec,
        },
        this.targetScratch,
      );
      this.snapTo(target.x, target.y, target.z, snapPose.yaw);
    } else {
      this.initializedPosition = false;
    }

    if (!this.save.enabled) return;
    const ev: BuddyChatterEventKind =
      area === 'island'
        ? 'area_island'
        : area === 'takeshiba'
          ? 'area_takeshiba'
          : 'area_city';
    const choice = trySelectBuddyChatter(
      this.chatterState,
      ev,
      this.buildCurrentContext({ area }),
      this.elapsedSec,
      this.externalDirective,
    );
    if (choice) {
      this.applyChatterChoice(choice, 'happy');
    }
  }

  public notifyHomeReturn(
    snapPose?: { x: number; y: number; z: number; yaw: number },
    groundY?: number,
  ): void {
    if (snapPose) {
      const gY = groundY ?? snapPose.y;
      const target = computeBuddyTargetPosition(
        {
          mode: 'foot',
          playerX: snapPose.x,
          playerY: snapPose.y,
          playerZ: snapPose.z,
          playerYaw: snapPose.yaw,
          groundY: gY,
          idleDurationSec: 0,
          elapsedSec: this.elapsedSec,
        },
        this.targetScratch,
      );
      this.snapTo(target.x, target.y, target.z, snapPose.yaw);
    } else {
      this.initializedPosition = false;
    }
    if (!this.save.enabled) return;
    const choice = trySelectBuddyChatter(
      this.chatterState,
      'home_return',
      this.buildCurrentContext({ area: 'city' }),
      this.elapsedSec,
      this.externalDirective,
    );
    if (choice) {
      this.applyChatterChoice(choice, 'happy');
    }
  }

  /**
   * PHASE 7-ZF1: 竹芝 ZERO FRONTIER ARENA 接近時（約22m以内）にカッチョが星目 excited で喜ぶ専用トーク。
   */
  public notifyVrArenaApproached(): boolean {
    if (!this.save.enabled || this.vrLinkActive) return false;
    if (this.elapsedSec - this.lastVrArenaGreetSec < 36.0) return false;
    this.lastVrArenaGreetSec = this.elapsedSec;
    this.audio.playVoice('excited');
    this.visual.spawnBurst('excited', this.posX, this.posY, this.posZ);
    this.showDirectSpeech(
      'うわあ！ここが うわさの『ぜろ ふろんてぃあ』だね！ぼくも なかで サポート できるよ！',
      'excited',
      5.4,
    );
    return true;
  }

  /**
   * PHASE 7-ZF1: 独立VR空間内リンク演出（反重力リング強調発光＋専用リアクション）。
   */
  public setVrLinkMode(
    active: boolean,
    snapPose?: { x: number; y: number; z: number; yaw: number },
  ): void {
    this.vrLinkActive = active;
    this.visual.setVrLinkVisual(active);
    if (snapPose) {
      const target = computeBuddyTargetPosition(
        {
          mode: 'foot',
          playerX: snapPose.x,
          playerY: snapPose.y,
          playerZ: snapPose.z,
          playerYaw: snapPose.yaw,
          groundY: snapPose.y,
          idleDurationSec: 0,
          elapsedSec: this.elapsedSec,
        },
        this.targetScratch,
      );
      this.snapTo(target.x, target.y, target.z, snapPose.yaw);
    } else {
      this.initializedPosition = false;
    }
    if (!active) {
      this.vrSpinRemainingSec = 0;
      this.vrBounceRemainingSec = 0;
      this.visual.setVrCombatReaction(false, false);
      this.speechText = null;
      this.speechRemainingSec = 0;
    }
    if (!this.save.enabled) return;
    if (active) {
      this.speechText = null;
      this.speechRemainingSec = 0;
      this.audio.playVoice('excited');
      this.visual.spawnBurst('excited', this.posX, this.posY, this.posZ);
    }
    this.hudDirty = true;
  }

  /**
   * PHASE 7-ZF2: VR戦闘中のジャスト回避『反転』・100%充填・勝利時にカッチョが星目＋小回転で応援する。
   */
  public triggerVrSupportSpin(): void {
    if (!this.save.enabled || this.vrSpinRemainingSec > 0.15) return;
    this.vrSpinRemainingSec = 0.65;
    this.visual.spawnBurst('excited', this.posX, this.posY, this.posZ);
  }

  /**
   * PR #7: VR戦闘中のカッチョ助言バブル表示に連動したピョコンと跳ねるバウンドリアクション（ゼロアロケーション）。
   */
  public triggerVrAdviceBounce(): void {
    if (!this.save.enabled || !this.vrLinkActive || this.vrBounceRemainingSec > 0.12) {
      return;
    }
    this.vrBounceRemainingSec = 0.55;
  }

  /**
   * UPGRADE-ZF2: VR空間内限定の軽量リアクション（反転成功シアン発光／ピンチオレンジ点滅）。街中モードには影響しない。
   */
  public setVrCombatReaction(reversalGlow: boolean, pinchBlink: boolean): void {
    if (!this.save.enabled || !this.vrLinkActive) {
      this.visual.setVrCombatReaction(false, false);
      return;
    }
    this.visual.setVrCombatReaction(reversalGlow, pinchBlink);
  }

  public notifyFishBite(): void {
    if (!this.save.enabled) return;
    const choice = trySelectBuddyChatter(
      this.chatterState,
      'fishing_bite',
      this.buildCurrentContext({ mode: 'fishing' }),
      this.elapsedSec,
      this.externalDirective,
    );
    if (choice) {
      this.applyChatterChoice(choice);
    } else {
      this.setEmotionWithHold('surprised', 1.8);
    }
  }

  public notifyFishHook(): void {
    if (!this.save.enabled) return;
    const choice = trySelectBuddyChatter(
      this.chatterState,
      'fishing_hit',
      this.buildCurrentContext({ mode: 'fishing' }),
      this.elapsedSec,
      this.externalDirective,
    );
    if (choice) {
      this.applyChatterChoice(choice, 'excited');
    } else {
      this.setEmotionWithHold('excited', 2.2);
    }
  }

  public notifyFishCaught(isBigOrRare: boolean, speciesLabel?: string): void {
    if (!this.save.enabled) return;
    const leveledUp = this.grantBondPoints(isBigOrRare ? 8 : 4, false);
    if (leveledUp) return;

    const ev: BuddyChatterEventKind = isBigOrRare
      ? 'fishing_catch_big'
      : 'fishing_catch_normal';
    const customText =
      isBigOrRare && speciesLabel
        ? `うわぁーっ！『${speciesLabel}』のおおものだぁ！！すごいよっ！`
        : null;
    const choice = trySelectBuddyChatter(
      this.chatterState,
      ev,
      this.buildCurrentContext({ mode: 'fishing' }),
      this.elapsedSec,
      this.externalDirective,
      customText,
    );
    if (choice) {
      this.applyChatterChoice(choice, isBigOrRare ? 'levelUp' : 'happy');
    }
  }

  public notifySharkThreat(level01: number): void {
    if (!this.save.enabled || level01 < 0.22) return;
    this.setEmotionWithHold('alert', 2.4);
    const choice = trySelectBuddyChatter(
      this.chatterState,
      'shark_alert',
      this.buildCurrentContext({ sharkWarningLevel: level01 }),
      this.elapsedSec,
      this.externalDirective,
    );
    if (choice) {
      this.applyChatterChoice(choice, 'alert');
    }
  }

  public notifyWatercraftJump(tier: 'none' | 'jump' | 'big_jump' | 'super_air'): void {
    if (!this.save.enabled || tier === 'none') return;
    const bonusPts = tier === 'super_air' ? 5 : tier === 'big_jump' ? 3 : 2;
    const leveledUp = this.grantBondPoints(bonusPts, false);
    if (leveledUp) return;

    const choice = trySelectBuddyChatter(
      this.chatterState,
      'watercraft_jump',
      this.buildCurrentContext({ mode: 'watercraft' }),
      this.elapsedSec,
      this.externalDirective,
    );
    if (choice) {
      this.applyChatterChoice(choice, 'excited');
    }
  }

  public notifyTreasureFound(): void {
    if (!this.save.enabled) return;
    const leveledUp = this.grantBondPoints(6, false);
    if (leveledUp) return;
    const choice = trySelectBuddyChatter(
      this.chatterState,
      'treasure_found',
      this.buildCurrentContext({ area: 'island' }),
      this.elapsedSec,
      this.externalDirective,
    );
    if (choice) {
      this.applyChatterChoice(choice, 'levelUp');
    }
  }

  public notifyMysteryProgress(stage: BuddyKuroshioStage, justCompleted = false): void {
    this.contextScratch.kuroshioStage = stage;
    if (!this.save.enabled) return;
    const leveledUp = this.grantBondPoints(justCompleted ? 15 : 6, false);
    if (leveledUp) return;
    const ev: BuddyChatterEventKind =
      justCompleted || stage === 'completed'
        ? 'kuroshio_completed'
        : 'kuroshio_progress';
    const choice = trySelectBuddyChatter(
      this.chatterState,
      ev,
      this.buildCurrentContext({ kuroshioStage: stage }),
      this.elapsedSec,
      this.externalDirective,
    );
    if (choice) {
      this.applyChatterChoice(choice, justCompleted ? 'levelUp' : 'excited');
    }
  }

  private snapTo(x: number, y: number, z: number, yaw: number): void {
    this.posX = x;
    this.posY = y;
    this.posZ = z;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.currentYaw = yaw;
    this.initializedPosition = true;
    this.visual.bodyPivot.position.set(x, y, z);
    this.visual.bodyPivot.rotation.set(0, yaw, 0);
  }

  /**
   * 毎フレーム更新（ホバリング・バネダンパー追従・顔向き・LED表情・パーティクル・状況リアクション）。
   * HUD 表示に関わる変化があれば true を返す。
   */
  public update(frame: BuddyUpdateFrame): boolean {
    if (this.disposed) return false;
    const dt = Math.min(0.05, Math.max(0.001, frame.dt));
    this.elapsedSec += dt;

    // 状況スナップショット同期
    this.contextScratch.area = frame.area;
    this.contextScratch.timeOfDay = frame.timeOfDay;
    this.contextScratch.weather = frame.weather;
    this.contextScratch.mode = frame.mode;
    this.contextScratch.isInsideHome = frame.isInsideHome;
    this.contextScratch.sharkWarningLevel = frame.sharkWarningLevel;
    this.contextScratch.treasureSensorBand = frame.treasureSensorBand;
    this.contextScratch.kuroshioStage = frame.kuroshioStage;
    this.contextScratch.bondLevel = this.save.bondLevel;

    // 同行 OFF 時は完全退避
    if (!this.save.enabled) {
      if (this.root.visible) this.root.visible = false;
      const dirty = this.hudDirty;
      this.hudDirty = false;
      return dirty;
    }

    // アイドル時間更新
    if (frame.mode === 'foot' && frame.playerSpeedMs < 0.2) {
      this.idleDurationSec += dt;
    } else {
      this.idleDurationSec = 0;
    }
    this.contextScratch.idleDurationSec = this.idleDurationSec;

    // タイマー減算
    if (this.petLockRemainingSec > 0) {
      this.petLockRemainingSec = Math.max(0, this.petLockRemainingSec - dt);
    }
    if (this.petAnimRemainingSec > 0) {
      this.petAnimRemainingSec = Math.max(0, this.petAnimRemainingSec - dt);
    }
    if (this.nodAnimRemainingSec > 0) {
      this.nodAnimRemainingSec = Math.max(0, this.nodAnimRemainingSec - dt);
    }
    if (this.speechRemainingSec > 0) {
      this.speechRemainingSec -= dt;
      if (this.speechRemainingSec <= 0) {
        this.speechRemainingSec = 0;
        if (this.speechText !== null) {
          this.speechText = null;
          this.hudDirty = true;
        }
      }
    }
    if (this.emotionHoldRemainingSec > 0) {
      this.emotionHoldRemainingSec = Math.max(0, this.emotionHoldRemainingSec - dt);
    }

    // 目標追従座標を純粋ロジックで算出
    const target = computeBuddyTargetPosition(
      {
        mode: frame.mode,
        playerX: frame.playerX,
        playerY: frame.playerY,
        playerZ: frame.playerZ,
        playerYaw: frame.playerYaw,
        groundY: frame.groundY,
        waterY: frame.waterY,
        idleDurationSec: this.idleDurationSec,
        elapsedSec: this.elapsedSec,
        petInteractionActive: this.petAnimRemainingSec > 0 && frame.mode === 'foot',
        fishingAimYaw: frame.fishingAimYaw,
        fishingSide: 1,
        externalDirective: this.externalDirective,
      },
      this.targetScratch,
    );

    // カメラ専有演出中（双眼鏡・TV特番・開錠シネマティック等）は完全非表示退避
    if (target.shouldHide) {
      if (this.root.visible) this.root.visible = false;
      const dirty = this.hudDirty;
      this.hudDirty = false;
      return dirty;
    }
    if (!this.root.visible) {
      this.root.visible = true;
    }

    // 初回または 18m 超離脱時は安全ワープ復帰
    if (
      !this.initializedPosition ||
      shouldBuddyWarp(
        this.posX,
        this.posY,
        this.posZ,
        target.x,
        target.y,
        target.z,
      )
    ) {
      this.snapTo(target.x, target.y, target.z, frame.playerYaw);
    } else {
      // バネダンパー慣性追従
      const stiffness = 24.0 * target.stiffnessScale;
      const damping = 9.2 * Math.sqrt(target.stiffnessScale);
      const ax = (target.x - this.posX) * stiffness - this.velX * damping;
      const ay = (target.y - this.posY) * stiffness - this.velY * damping;
      const az = (target.z - this.posZ) * stiffness - this.velZ * damping;
      this.velX += ax * dt;
      this.velY += ay * dt;
      this.velZ += az * dt;
      this.posX += this.velX * dt;
      this.posY += this.velY * dt;
      this.posZ += this.velZ * dt;
    }

    // カッチョ直下の実地面高さを取得し、めり込み防止クランプ（groundY + 1.05m 以上）
    const localGroundY = frame.getGroundY
      ? frame.getGroundY(this.posX, this.posZ)
      : frame.groundY;
    const safeFloorY = Math.max(
      Number.isFinite(localGroundY) ? localGroundY : frame.groundY,
      frame.waterY !== undefined && Number.isFinite(frame.waterY) ? frame.waterY : -9999,
    );
    const minY = safeFloorY + BUDDY_MIN_GROUND_CLEARANCE_M;
    if (this.posY < minY) {
      this.posY = minY;
      if (this.velY < 0) this.velY = 0;
    }

    // ふわっと上下ホバリング呼吸オフセット
    const hoverAmp = this.baseEmotion === 'sleepy' ? 0.032 : 0.052;
    const hoverFreq = this.baseEmotion === 'excited' ? 4.4 : 2.55;
    const hoverOffsetY = Math.sin(this.elapsedSec * hoverFreq) * hoverAmp;

    // 状況イベントの自然リアクション（時間・天候・水上バイク・サメ・宝センサー・放置）
    this.pollContextualReactions(frame);

    // ベース感情の自然な自動選定（一時ホールド切れ後）
    if (frame.sharkWarningLevel >= 0.25) {
      this.baseEmotion = 'alert';
    } else if (this.petAnimRemainingSec > 0) {
      const petProgress = 1 - this.petAnimRemainingSec / this.petAnimTotalSec;
      if (petProgress < 0.24) {
        this.baseEmotion = 'shy';
      } else {
        this.baseEmotion = 'happy';
        if (!this.petFlippedTriggered) {
          this.petFlippedTriggered = true;
          this.visual.spawnBurst('happy', this.posX, this.posY, this.posZ);
        }
      }
    } else if (this.emotionHoldRemainingSec <= 0) {
      if (frame.timeOfDay === 'night' && this.idleDurationSec > 8.0) {
        this.baseEmotion = 'sleepy';
      } else if (target.isFrontCharming) {
        this.baseEmotion = 'curious';
      } else if (frame.mode === 'watercraft' && frame.playerSpeedMs > 12.0) {
        this.baseEmotion = 'excited';
      } else {
        this.baseEmotion = 'normal';
      }
    }

    const effectiveEmotion = resolveEffectiveBuddyEmotion(
      this.baseEmotion,
      this.externalDirective,
    );

    // 顔向き（Yaw / Pitch / Roll）計算
    let desiredYaw = frame.playerYaw;
    let desiredPitch = 0;
    let desiredRoll = 0;

    if (this.externalDirective?.lookAtTarget) {
      const lt = this.externalDirective.lookAtTarget;
      const dx = lt.x - this.posX;
      const dy = lt.y - (this.posY + hoverOffsetY);
      const dz = lt.z - this.posZ;
      desiredYaw = Math.atan2(dx, dz);
      desiredPitch = Math.max(-0.55, Math.min(0.55, -Math.atan2(dy, Math.hypot(dx, dz))));
    } else if (
      this.petAnimRemainingSec > 0 ||
      target.isFrontCharming ||
      frame.mode === 'bench'
    ) {
      // プレイヤーの顔と視線を合わせる
      const dx = frame.playerX - this.posX;
      const dy = frame.playerY + 1.38 - (this.posY + hoverOffsetY);
      const dz = frame.playerZ - this.posZ;
      desiredYaw = Math.atan2(dx, dz);
      desiredPitch = Math.max(-0.4, Math.min(0.4, -Math.atan2(dy, Math.hypot(dx, dz))));
      if (target.isFrontCharming && this.petAnimRemainingSec <= 0) {
        // 首をかわいく傾げる愛嬌仕草
        desiredRoll = Math.sin(this.elapsedSec * 1.9) * 0.24;
      }
    } else if (frame.mode === 'fishing') {
      // うみづり中：少しウキとプレイヤーの中間を興味津々に見守る
      const aim = frame.fishingAimYaw ?? frame.playerYaw;
      desiredYaw = aim - 0.42;
      desiredPitch = 0.14;
    } else {
      const horizSpeed = Math.hypot(this.velX, this.velZ);
      if (horizSpeed > 1.2) {
        desiredYaw = Math.atan2(this.velX, this.velZ);
      }
      desiredPitch = Math.min(0.28, horizSpeed * 0.028);
    }

    const yawDiff = wrapAngleRad(desiredYaw - this.currentYaw);
    this.currentYaw = wrapAngleRad(this.currentYaw + yawDiff * Math.min(1, dt * 8.5));
    this.currentPitch += (desiredPitch - this.currentPitch) * Math.min(1, dt * 8.0);
    this.currentRoll += (desiredRoll - this.currentRoll) * Math.min(1, dt * 6.5);

    // 宙返り・うなずき・VR応援小回転・警戒ブルブル上乗せ
    let extraPitch = 0;
    let extraYaw = 0;
    let extraRoll = 0;
    let extraY = 0;
    let flapBoost01 = 0;

    if (this.vrSpinRemainingSec > 0) {
      this.vrSpinRemainingSec = Math.max(0, this.vrSpinRemainingSec - dt);
      const spinT = 1 - this.vrSpinRemainingSec / 0.65;
      const smoothSpin = spinT * spinT * (3 - 2 * spinT);
      extraYaw = smoothSpin * Math.PI * 2;
      extraY += Math.sin(spinT * Math.PI) * 0.16;
      flapBoost01 = Math.max(flapBoost01, 0.9);
    }

    if (this.vrBounceRemainingSec > 0) {
      this.vrBounceRemainingSec = Math.max(0, this.vrBounceRemainingSec - dt);
      const bounceT = 1 - this.vrBounceRemainingSec / 0.55;
      extraY += Math.abs(Math.sin(bounceT * Math.PI * 2)) * 0.24 * (1 - bounceT * 0.4);
      extraPitch -= Math.sin(bounceT * Math.PI) * 0.16;
      flapBoost01 = Math.max(flapBoost01, 0.85);
    }

    if (this.petAnimRemainingSec > 0) {
      const p = 1 - this.petAnimRemainingSec / this.petAnimTotalSec;
      flapBoost01 = 1.0;
      if (p >= 0.24 && p <= 0.84) {
        // 嬉しそうにクルッと一回転宙返り
        const flipT = (p - 0.24) / 0.6;
        const smoothFlip = flipT * flipT * (3 - 2 * flipT);
        extraPitch = -smoothFlip * Math.PI * 2;
        extraY = Math.sin(flipT * Math.PI) * 0.22;
      }
    } else if (this.nodAnimRemainingSec > 0) {
      const nodT = 1 - this.nodAnimRemainingSec / 0.7;
      extraPitch = Math.sin(nodT * Math.PI * 4) * 0.24 * (1 - nodT);
      flapBoost01 = Math.max(flapBoost01, 0.45 * (1 - nodT));
    }

    if (effectiveEmotion === 'alert') {
      extraRoll += Math.sin(this.elapsedSec * 36.0) * 0.09;
    }

    const finalY = Math.max(minY, this.posY + hoverOffsetY + extraY);
    this.visual.bodyPivot.position.set(this.posX, finalY, this.posZ);
    this.visual.bodyPivot.rotation.set(
      this.currentPitch + extraPitch,
      this.currentYaw + extraYaw,
      this.currentRoll + extraRoll,
    );

    const forwardSpeed = Math.hypot(this.velX, this.velZ);
    this.visual.updateVisuals(
      dt,
      this.elapsedSec,
      effectiveEmotion,
      forwardSpeed,
      safeFloorY,
      frame.camera.quaternion,
      flapBoost01,
    );

    const dirty = this.hudDirty;
    this.hudDirty = false;
    return dirty;
  }

  private pollContextualReactions(frame: BuddyUpdateFrame): void {
    // 1. サメ脅威度上昇時の自動警告
    if (frame.mode === 'watercraft' && frame.sharkWarningLevel >= 0.35) {
      this.notifySharkThreat(frame.sharkWarningLevel);
    }

    // 2. 水上バイク乗車開始
    if (frame.mode === 'watercraft' && this.lastMode !== 'watercraft') {
      const choice = trySelectBuddyChatter(
        this.chatterState,
        'watercraft_start',
        this.contextScratch,
        this.elapsedSec,
        this.externalDirective,
      );
      if (choice) this.applyChatterChoice(choice, 'excited');
    }
    this.lastMode = frame.mode;

    // 3. 時間帯変化（初回フレームは無視）
    if (this.lastTimeOfDay !== null && this.lastTimeOfDay !== frame.timeOfDay) {
      const ev: BuddyChatterEventKind =
        frame.timeOfDay === 'morning'
          ? 'time_morning'
          : frame.timeOfDay === 'sunset'
            ? 'time_sunset'
            : frame.timeOfDay === 'night'
              ? 'time_night'
              : 'time_day';
      const choice = trySelectBuddyChatter(
        this.chatterState,
        ev,
        this.contextScratch,
        this.elapsedSec,
        this.externalDirective,
      );
      if (choice) this.applyChatterChoice(choice);
    }
    this.lastTimeOfDay = frame.timeOfDay;

    // 4. 天候変化（雨・霧）
    if (this.lastWeather !== null && this.lastWeather !== frame.weather) {
      if (frame.weather === 'rain' || frame.weather === 'drizzle') {
        const choice = trySelectBuddyChatter(
          this.chatterState,
          'weather_rain',
          this.contextScratch,
          this.elapsedSec,
          this.externalDirective,
        );
        if (choice) this.applyChatterChoice(choice);
      } else if (frame.weather === 'fog') {
        const choice = trySelectBuddyChatter(
          this.chatterState,
          'weather_fog',
          this.contextScratch,
          this.elapsedSec,
          this.externalDirective,
        );
        if (choice) this.applyChatterChoice(choice);
      }
    }
    this.lastWeather = frame.weather;

    // 5. しおかぜじま 宝センサー強反応
    if (
      frame.area === 'island' &&
      frame.mode === 'foot' &&
      frame.treasureSensorBand === 'very_close'
    ) {
      const choice = trySelectBuddyChatter(
        this.chatterState,
        'treasure_sensor_hot',
        this.contextScratch,
        this.elapsedSec,
        this.externalDirective,
      );
      if (choice) this.applyChatterChoice(choice, 'excited');
    }

    // 6. 放置アイドル時のゆるい話しかけ
    if (
      frame.mode === 'foot' &&
      this.idleDurationSec >= 14.0 &&
      this.speechText === null
    ) {
      const choice = trySelectBuddyChatter(
        this.chatterState,
        'idle_chatter',
        this.contextScratch,
        this.elapsedSec,
        this.externalDirective,
      );
      if (choice) this.applyChatterChoice(choice);
    }

    // エリアが変わっていた場合のフォールバック記録
    if (this.lastArea !== frame.area) {
      this.lastArea = frame.area;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.visual.dispose();
  }
}
