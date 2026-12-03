import * as THREE from 'three';
import type { PlayerController } from '../player/playerController';
import type { CollisionWorld } from '../world/collisionWorld';
import type {
  ParkPlaygroundAnchor,
  ParkPlaygroundKind,
} from '../world/parkPlaygroundBuilder';

export type PlaygroundPhase =
  | 'idle'
  | 'swing'
  | 'slide_approach'
  | 'slide_climb'
  | 'slide_prepare'
  | 'slide_sit_down'
  | 'slide_ready'
  | 'slide_down'
  | 'slide_land'
  | 'spring_rider';

export interface PlaygroundStatusSnapshot {
  isPlaying: boolean;
  activeKind: ParkPlaygroundKind | null;
  activeLabel: string | null;
  activePhase: PlaygroundPhase;
  actionButtonLabel: string;
  actionButtonSub: string;
  canExitNow: boolean;
  bannerText: string | null;
  promptKind: ParkPlaygroundKind | null;
  promptLabel: string;
  promptSubLabel: string;
  promptAnchorId: string | null;
  promptDistance: number;
}

export interface PlaygroundFrameInput {
  moveX: number;
  moveY: number;
  actionPressed: boolean;
  actionHeld: boolean;
}

export interface PlaygroundAudioCallbacks {
  onSwingCreak?: (intensity01: number) => void;
  onSwingWhoosh?: (intensity01: number) => void;
  onSlideStep?: () => void;
  onSlideWhoosh?: (durationSec: number, isConcrete: boolean) => void;
  onSlideLand?: (impactSpeed: number) => void;
  onSpringBounce?: (intensity01: number) => void;
}

export interface PlaygroundCameraTarget {
  focusX: number;
  focusY: number;
  focusZ: number;
  preferredYaw: number;
  preferredDistance: number;
  preferredPitch: number;
  ignoreColliderId: string;
}

interface SwingDynamicState {
  anchor: ParkPlaygroundAnchor;
  angle: number;
  omega: number;
  axisSign: 1 | -1;
  seatLocalInPivot: THREE.Vector3;
  leftGripLocalInPivot: THREE.Vector3;
  rightGripLocalInPivot: THREE.Vector3;
  leftRopeAxisLocalInPivot: THREE.Vector3;
  rightRopeAxisLocalInPivot: THREE.Vector3;
  facingYaw: number;
  pumpCooldown: number;
  creakCooldown: number;
  whooshCooldown: number;
}

interface SpringHorseDynamicState {
  anchor: ParkPlaygroundAnchor;
  riderIndex: number;
  pivot: THREE.Object3D;
  seatLocalInPivot: THREE.Vector3;
  basePivotLocalY: number;
  facingAlongZ: boolean;
  facingSign: 1 | -1;
  facingYaw: number;
  pitch: number;
  pitchVel: number;
  roll: number;
  rollVel: number;
  bounceCooldown: number;
}

type SlidePhase =
  | 'slide_approach'
  | 'slide_climb'
  | 'slide_prepare'
  | 'slide_sit_down'
  | 'slide_ready'
  | 'slide_down'
  | 'slide_land';

interface SlideRunState {
  anchor: ParkPlaygroundAnchor;
  phase: SlidePhase;
  phaseTimer: number;
  phaseDuration: number;
  startPos: THREE.Vector3;
  approachViaTrigger: boolean;
  currentYaw: number;
  slideU: number;
  slideVelU: number;
  stepTimer: number;
  whooshPlayed: boolean;
  landSoundPlayed: boolean;
  stairYaw: number;
  slideYaw: number;
  chuteLenHoriz: number;
  chuteHeight: number;
  landTargetX: number;
  landTargetZ: number;
}

const MAX_SWING_ANGLE_RAD = 0.86; // ~49度（安全クリアランス内で爽快な振れ幅）
const MAX_SPRING_PITCH_RAD = 0.34; // ~19.5度
const MAX_SPRING_ROLL_RAD = 0.14;

/**
 * PHASE 5-F3c-2 / 5-F3c-FIX1: さくら中央公園の遊具インタラクト・物理・状態管理システム。
 * - `5-F3c-1` / `5-F3c-FIX1` でエクスポートされた `ParkPlaygroundAnchor[]` と実ロープ把持座標・
 *   実階段踏面＆実シュート表面プロファイル・可動ノード（`swingPivot` / 各木馬 `riderPivot`）を利用し、
 *   バスケットブランコこぎ・すべり台2種の連続7段階遷移・スプリング木馬3基ゆらしを提供する。
 * - 降車後もブランコ・木馬の揺れを減衰振動で自然に静止位置（0）へ収束させる。
 * - 毎フレームのヒープ確保ゼロ（スクラッチ事前確保）。
 */
export class ParkPlaygroundPlaySystem {
  private anchors: readonly ParkPlaygroundAnchor[] = [];
  private readonly swingStates = new Map<string, SwingDynamicState>();
  private readonly springHorseStates: SpringHorseDynamicState[] = [];

  private activeAnchor: ParkPlaygroundAnchor | null = null;
  private activePhase: PlaygroundPhase = 'idle';
  private activeSwing: SwingDynamicState | null = null;
  private activeSpringHorse: SpringHorseDynamicState | null = null;
  private slideState: SlideRunState | null = null;

  // 近接プロンプト状態
  private promptAnchor: ParkPlaygroundAnchor | null = null;
  private promptHorseIndex = 0;
  private promptKind: ParkPlaygroundKind | null = null;
  private promptLabel = '';
  private promptSubLabel = '';
  private promptAnchorId: string | null = null;
  private promptDistance = Infinity;

  private lastPumpSignal = 0;
  private activeElapsedSec = 0;

  // ゼロアロケーション用スクラッチ群
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpSlideStart = new THREE.Vector3();
  private readonly tmpLeftGripW = new THREE.Vector3();
  private readonly tmpRightGripW = new THREE.Vector3();
  private readonly tmpLeftAxisW = new THREE.Vector3(0, 1, 0);
  private readonly tmpRightAxisW = new THREE.Vector3(0, 1, 0);
  private readonly tmpSampleOut = { x: 0, y: 0, z: 0, slopeRad: 0 };
  private readonly cameraTargetScratch: PlaygroundCameraTarget = {
    focusX: 0,
    focusY: 1.2,
    focusZ: 0,
    preferredYaw: 0,
    preferredDistance: 4.8,
    preferredPitch: 0.24,
    ignoreColliderId: '',
  };

  /** `5-F3c-1` / `5-F3c-FIX1` の遊具アンカーを登録し、可動ピボット基準座標を初期化する */
  public setAnchors(anchors: readonly ParkPlaygroundAnchor[]): void {
    this.anchors = anchors;
    this.swingStates.clear();
    this.springHorseStates.length = 0;

    for (let i = 0; i < anchors.length; i += 1) {
      const anchor = anchors[i];

      if (anchor.kind === 'basket_swing' && anchor.swing) {
        const sw = anchor.swing;
        sw.swingPivot.rotation.set(0, 0, 0);
        sw.swingPivot.updateMatrixWorld(true);
        const seatLocal = new THREE.Vector3(
          sw.seatWorld.x,
          sw.seatWorld.y,
          sw.seatWorld.z,
        );
        sw.swingPivot.worldToLocal(seatLocal);
        const leftGripLocal = new THREE.Vector3(
          sw.leftGripLocalInPivot.x,
          sw.leftGripLocalInPivot.y,
          sw.leftGripLocalInPivot.z,
        );
        const rightGripLocal = new THREE.Vector3(
          sw.rightGripLocalInPivot.x,
          sw.rightGripLocalInPivot.y,
          sw.rightGripLocalInPivot.z,
        );
        const leftAxisLocal = new THREE.Vector3(
          sw.leftRopeAxisLocalInPivot.x,
          sw.leftRopeAxisLocalInPivot.y,
          sw.leftRopeAxisLocalInPivot.z,
        ).normalize();
        const rightAxisLocal = new THREE.Vector3(
          sw.rightRopeAxisLocalInPivot.x,
          sw.rightRopeAxisLocalInPivot.y,
          sw.rightRopeAxisLocalInPivot.z,
        ).normalize();
        const axisSign: 1 | -1 = sw.swingLocalAxis === 'x' ? -1 : 1;
        const facingYaw = Math.atan2(sw.swingForwardDir.x, sw.swingForwardDir.z);
        this.swingStates.set(anchor.id, {
          anchor,
          angle: 0,
          omega: 0,
          axisSign,
          seatLocalInPivot: seatLocal,
          leftGripLocalInPivot: leftGripLocal,
          rightGripLocalInPivot: rightGripLocal,
          leftRopeAxisLocalInPivot: leftAxisLocal,
          rightRopeAxisLocalInPivot: rightAxisLocal,
          facingYaw,
          pumpCooldown: 0,
          creakCooldown: 0,
          whooshCooldown: 0,
        });
      }

      if (anchor.kind === 'spring_riders' && anchor.springRiders) {
        const cosY = Math.cos(-anchor.yaw);
        const sinY = Math.sin(-anchor.yaw);
        for (let h = 0; h < anchor.springRiders.length; h += 1) {
          const entry = anchor.springRiders[h];
          if (!entry.riderPivot) continue;
          entry.riderPivot.rotation.set(0, 0, 0);
          entry.riderPivot.updateMatrixWorld(true);
          const seatLocal = new THREE.Vector3(
            entry.seatWorld.x,
            entry.seatWorld.y,
            entry.seatWorld.z,
          );
          entry.riderPivot.worldToLocal(seatLocal);
          const lfx = entry.facingDir.x * cosY + entry.facingDir.z * sinY;
          const lfz = -entry.facingDir.x * sinY + entry.facingDir.z * cosY;
          const facingAlongZ = Math.abs(lfz) >= Math.abs(lfx);
          const facingSign: 1 | -1 = facingAlongZ
            ? lfz >= 0
              ? 1
              : -1
            : lfx >= 0
              ? 1
              : -1;
          const facingYaw = Math.atan2(entry.facingDir.x, entry.facingDir.z);
          this.springHorseStates.push({
            anchor,
            riderIndex: entry.index,
            pivot: entry.riderPivot,
            seatLocalInPivot: seatLocal,
            basePivotLocalY: entry.riderPivot.position.y,
            facingAlongZ,
            facingSign,
            facingYaw,
            pitch: 0,
            pitchVel: 0,
            roll: 0,
            rollVel: 0,
            bounceCooldown: 0,
          });
        }
      }
    }
  }

  public isPlaying(): boolean {
    return this.activeAnchor !== null && this.activePhase !== 'idle';
  }

  public getActiveKind(): ParkPlaygroundKind | null {
    return this.activeAnchor?.kind ?? null;
  }

  public getActiveLabel(): string | null {
    return this.activeAnchor?.label ?? null;
  }

  public getActivePhase(): PlaygroundPhase {
    return this.activePhase;
  }

  public hasPrompt(): boolean {
    return this.promptKind !== null;
  }

  public getPromptDistance(): number {
    return this.promptDistance;
  }

  /**
   * 徒歩・接地・非乗車・非ベンチ時のみ近接遊具プロンプトを判定更新する。
   * 返り値: プロンプト表示内容が変化したか。
   */
  public updateProximity(
    canTrigger: boolean,
    playerX: number,
    playerZ: number,
  ): boolean {
    let nextAnchor: ParkPlaygroundAnchor | null = null;
    let nextHorseIndex = 0;
    let nextKind: ParkPlaygroundKind | null = null;
    let nextLabel = '';
    let nextSubLabel = '';
    let nextAnchorId: string | null = null;
    let bestDist = Infinity;

    if (canTrigger && !this.isPlaying() && this.anchors.length > 0) {
      for (let i = 0; i < this.anchors.length; i += 1) {
        const anchor = this.anchors[i];

        if (anchor.kind === 'spring_riders' && anchor.springRiders && anchor.springRiders.length > 0) {
          for (let h = 0; h < anchor.springRiders.length; h += 1) {
            const rider = anchor.springRiders[h];
            const dist = Math.hypot(
              playerX - rider.seatWorld.x,
              playerZ - rider.seatWorld.z,
            );
            if (dist <= 2.35 && dist < bestDist) {
              bestDist = dist;
              nextAnchor = anchor;
              nextHorseIndex = rider.index;
            }
          }
          continue;
        }

        if (
          (anchor.kind === 'castle_slide' || anchor.kind === 'concrete_slide') &&
          anchor.slide
        ) {
          const sl = anchor.slide;
          const distTrig = Math.hypot(
            playerX - sl.stairTriggerWorld.x,
            playerZ - sl.stairTriggerWorld.z,
          );
          // 階段入口より手前の開けた地上側半空間のみ発動を許可（本体裏側・側面・出口側からのすり抜け開始を完全遮断）
          const alongStair =
            (playerX - sl.stairStartWorld.x) * sl.stairDirWorld.x +
            (playerZ - sl.stairStartWorld.z) * sl.stairDirWorld.z;
          if (distTrig <= 2.4 && alongStair <= 0.55 && distTrig < bestDist) {
            bestDist = distTrig;
            nextAnchor = anchor;
            nextHorseIndex = 0;
          }
          continue;
        }

        // バスケットブランコ
        const distInteract = Math.hypot(
          playerX - anchor.interactPoint.x,
          playerZ - anchor.interactPoint.z,
        );
        const distCenter = Math.hypot(
          playerX - anchor.position.x,
          playerZ - anchor.position.z,
        );
        const effDist = Math.min(distInteract, distCenter);
        if (effDist <= anchor.interactRadius && effDist < bestDist) {
          bestDist = effDist;
          nextAnchor = anchor;
          nextHorseIndex = 0;
        }
      }
    }

    if (nextAnchor) {
      nextKind = nextAnchor.kind;
      nextAnchorId = nextAnchor.id;
      if (nextKind === 'basket_swing') {
        nextLabel = '🎠 ブランコにのる';
        nextSubLabel = `${nextAnchor.label} (E/F)`;
      } else if (nextKind === 'spring_riders') {
        nextLabel = '🐴 木馬にのる';
        nextSubLabel = `スプリング木馬 #${nextHorseIndex + 1} (E/F)`;
      } else {
        nextLabel = '🛝 すべり台であそぶ';
        nextSubLabel = `${nextAnchor.label} (E/F)`;
      }
    }

    const changed =
      this.promptKind !== nextKind ||
      this.promptLabel !== nextLabel ||
      this.promptSubLabel !== nextSubLabel ||
      this.promptAnchorId !== nextAnchorId;

    this.promptAnchor = nextAnchor;
    this.promptHorseIndex = nextHorseIndex;
    this.promptKind = nextKind;
    this.promptLabel = nextLabel;
    this.promptSubLabel = nextSubLabel;
    this.promptAnchorId = nextAnchorId;
    this.promptDistance = bestDist;

    return changed;
  }

  /** 近接プロンプト中の遊具プレイを開始する */
  public startFromPrompt(
    playerController: PlayerController,
    playerPos: THREE.Vector3,
    collisionWorld: CollisionWorld,
  ): boolean {
    if (this.isPlaying() || !this.promptAnchor) return false;
    const anchor = this.promptAnchor;
    this.activeAnchor = anchor;
    this.activeElapsedSec = 0;
    this.lastPumpSignal = 0;

    if (anchor.kind === 'basket_swing') {
      const swState = this.swingStates.get(anchor.id);
      if (!swState) {
        this.activeAnchor = null;
        return false;
      }
      this.activeSwing = swState;
      this.activePhase = 'swing';
      // 乗車直後に心地よい初動スイングを与える
      if (Math.abs(swState.omega) < 0.35 && Math.abs(swState.angle) < 0.15) {
        swState.omega = 0.72;
      }
      playerController.enterPlaygroundMode('Driving');
      this.syncPlayerOnSwing(playerController, swState, 0, 0);
      this.clearPrompt();
      return true;
    }

    if (anchor.kind === 'spring_riders') {
      const horse =
        this.springHorseStates.find(
          (h) => h.anchor.id === anchor.id && h.riderIndex === this.promptHorseIndex,
        ) ?? this.springHorseStates.find((h) => h.anchor.id === anchor.id);
      if (!horse) {
        this.activeAnchor = null;
        return false;
      }
      this.activeSpringHorse = horse;
      this.activePhase = 'spring_rider';
      // 跨がり直後に軽い弾みを与える
      horse.pitchVel = Math.max(horse.pitchVel, 1.35);
      playerController.enterPlaygroundMode('Driving');
      this.syncPlayerOnSpringHorse(playerController, horse, 0, 0);
      this.clearPrompt();
      return true;
    }

    if (
      (anchor.kind === 'castle_slide' || anchor.kind === 'concrete_slide') &&
      anchor.slide
    ) {
      const sl = anchor.slide;
      const stairYaw = Math.atan2(sl.stairDirWorld.x, sl.stairDirWorld.z);
      const slideYaw = Math.atan2(sl.slideDirWorld.x, sl.slideDirWorld.z);
      const slideDx = sl.slideEndWorld.x - sl.slideStartWorld.x;
      const slideDz = sl.slideEndWorld.z - sl.slideStartWorld.z;
      const chuteLenHoriz = Math.max(1.2, Math.hypot(slideDx, slideDz));
      const chuteHeight = Math.max(0.6, sl.slideStartWorld.y - sl.slideEndWorld.y);

      const exitDirX = sl.slideDirWorld.x;
      const exitDirZ = sl.slideDirWorld.z;
      const safeLand = this.findSafeGroundPoint(
        sl.slideEndWorld.x + exitDirX * 0.52,
        sl.slideEndWorld.z + exitDirZ * 0.52,
        exitDirX,
        exitDirZ,
        collisionWorld,
      );

      this.tmpSlideStart.copy(playerPos);
      // 階段正面から横方向にズレて開始した場合は stairTriggerWorld 経由の滑らかな2次ベジェ曲線でOBB角を回避
      const relX = playerPos.x - sl.stairStartWorld.x;
      const relZ = playerPos.z - sl.stairStartWorld.z;
      const lateralOffset = Math.abs(
        relX * -sl.stairDirWorld.z + relZ * sl.stairDirWorld.x,
      );
      const approachViaTrigger = lateralOffset > 0.55;
      const approachDist = approachViaTrigger
        ? Math.hypot(
            sl.stairTriggerWorld.x - playerPos.x,
            sl.stairTriggerWorld.z - playerPos.z,
          ) +
          Math.hypot(
            sl.stairStartWorld.x - sl.stairTriggerWorld.x,
            sl.stairStartWorld.z - sl.stairTriggerWorld.z,
          )
        : Math.hypot(
            sl.stairStartWorld.x - playerPos.x,
            sl.stairStartWorld.z - playerPos.z,
          );
      const approachDur = Math.max(0.2, Math.min(1.15, approachDist / 1.75));

      this.slideState = {
        anchor,
        phase: 'slide_approach',
        phaseTimer: 0,
        phaseDuration: approachDur,
        startPos: this.tmpSlideStart.clone(),
        approachViaTrigger,
        currentYaw: playerController.getYaw(),
        slideU: 0,
        slideVelU: 0,
        stepTimer: 0,
        whooshPlayed: false,
        landSoundPlayed: false,
        stairYaw,
        slideYaw,
        chuteLenHoriz,
        chuteHeight,
        landTargetX: safeLand.x,
        landTargetZ: safeLand.z,
      };
      this.activePhase = 'slide_approach';
      playerController.enterPlaygroundMode('Walking');
      this.clearPrompt();
      return true;
    }

    this.activeAnchor = null;
    return false;
  }

  /** 遊具プレイを安全終了し、プレイヤーを徒歩状態へ 100% 完全復帰させる */
  public exitPlay(
    playerController: PlayerController,
    collisionWorld: CollisionWorld,
    preserveSlideExit = false,
  ): boolean {
    if (!this.isPlaying() || !this.activeAnchor) return false;
    const anchor = this.activeAnchor;

    let exitX = anchor.interactPoint.x;
    let exitZ = anchor.interactPoint.z;
    let exitYaw = playerController.getYaw();
    let dirX = Math.sin(exitYaw);
    let dirZ = Math.cos(exitYaw);

    if (anchor.kind === 'basket_swing' && this.activeSwing && anchor.swing) {
      const fwd = anchor.swing.swingForwardDir;
      dirX = fwd.x;
      dirZ = fwd.z;
      exitX = anchor.swing.seatWorld.x + fwd.x * 1.55;
      exitZ = anchor.swing.seatWorld.z + fwd.z * 1.55;
      exitYaw = this.activeSwing.facingYaw;
    } else if (anchor.kind === 'spring_riders' && this.activeSpringHorse) {
      const h = this.activeSpringHorse;
      const entry = anchor.springRiders?.find((r) => r.index === h.riderIndex);
      const sx = entry ? entry.seatWorld.x : anchor.position.x;
      const sz = entry ? entry.seatWorld.z : anchor.position.z;
      // 木馬正面方向へ 1.35m 下りる（安全クリアランス確保）
      dirX = Math.sin(h.facingYaw);
      dirZ = Math.cos(h.facingYaw);
      exitX = sx + dirX * 1.35;
      exitZ = sz + dirZ * 1.35;
      exitYaw = h.facingYaw;
    } else if (this.slideState && anchor.slide) {
      const sl = anchor.slide;
      if (
        preserveSlideExit ||
        this.slideState.phase === 'slide_down' ||
        this.slideState.phase === 'slide_land'
      ) {
        exitX = this.slideState.landTargetX;
        exitZ = this.slideState.landTargetZ;
        exitYaw = this.slideState.slideYaw;
        dirX = Math.sin(exitYaw);
        dirZ = Math.cos(exitYaw);
      } else {
        // 階段昇り・踊り場・着座途中のキャンセルは階段入口手前の安全な地上スペースへ復帰
        dirX = -sl.stairDirWorld.x;
        dirZ = -sl.stairDirWorld.z;
        exitX = sl.stairTriggerWorld.x;
        exitZ = sl.stairTriggerWorld.z;
        exitYaw = this.slideState.stairYaw;
      }
    }

    const safe = this.findSafeGroundPoint(exitX, exitZ, dirX, dirZ, collisionWorld);
    const groundY = Math.max(0, collisionWorld.getGroundHeight(safe.x, safe.z));

    this.activeAnchor = null;
    this.activePhase = 'idle';
    this.activeSwing = null;
    this.activeSpringHorse = null;
    this.slideState = null;
    this.lastPumpSignal = 0;

    playerController.exitPlaygroundMode(safe.x, groundY, safe.z, exitYaw);
    return true;
  }

  /** 逮捕シネマティック突入やタイムアタックリトライ等の強制安全終了 */
  public forceExit(
    playerController: PlayerController | null,
    collisionWorld: CollisionWorld,
  ): void {
    if (this.isPlaying() && playerController) {
      this.exitPlay(playerController, collisionWorld, false);
    } else {
      this.activeAnchor = null;
      this.activePhase = 'idle';
      this.activeSwing = null;
      this.activeSpringHorse = null;
      this.slideState = null;
      this.lastPumpSignal = 0;
    }
    this.clearPrompt();
  }

  /**
   * 遊具プレイ中のフレーム更新（物理・プレイヤー姿勢・効果音・自動終了）。
   * 返り値: `{ exited, stateChanged }`
   */
  public updateActivePlay(
    dt: number,
    input: PlaygroundFrameInput,
    playerController: PlayerController,
    collisionWorld: CollisionWorld,
    audio?: PlaygroundAudioCallbacks,
  ): { exited: boolean; stateChanged: boolean } {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.activeElapsedSec += clampedDt;

    if (!this.activeAnchor || this.activePhase === 'idle') {
      return { exited: false, stateChanged: false };
    }

    // 1. バスケットブランコ
    if (this.activePhase === 'swing' && this.activeSwing) {
      const sw = this.activeSwing;
      const ropeL = Math.max(1.2, sw.anchor.swing?.ropeLength ?? 2.0);
      sw.pumpCooldown = Math.max(0, sw.pumpCooldown - clampedDt);
      sw.creakCooldown = Math.max(0, sw.creakCooldown - clampedDt);
      sw.whooshCooldown = Math.max(0, sw.whooshCooldown - clampedDt);

      const prevAngle = sw.angle;
      const prevOmega = sw.omega;

      let pumpSignal = clamp(input.moveY, -1, 1);
      let pumpAccel = 0;

      // スティック前後 / W・S 入力：直感的なこぎ＋位相補助
      if (Math.abs(input.moveY) > 0.08) {
        pumpAccel += input.moveY * 2.55;
        if (Math.sign(input.moveY) === Math.sign(sw.omega) && Math.abs(sw.omega) > 0.1) {
          pumpAccel += input.moveY * 0.95;
        }
      }

      // 「こぐ！」タップ / Space キー：爽快なこぎインパルス
      if (input.actionPressed && sw.pumpCooldown <= 0) {
        const kickDir =
          Math.abs(sw.omega) > 0.16
            ? Math.sign(sw.omega)
            : Math.abs(sw.angle) > 0.08
              ? -Math.sign(sw.angle)
              : 1;
        sw.omega += kickDir * 1.18;
        sw.pumpCooldown = 0.24;
        pumpSignal = kickDir;
      } else if (input.actionHeld) {
        const assistDir =
          Math.abs(sw.omega) > 0.12
            ? Math.sign(sw.omega)
            : sw.angle <= 0
              ? 1
              : -1;
        pumpAccel += assistDir * 1.75;
        pumpSignal = assistDir * 0.85;
      }

      this.lastPumpSignal += (pumpSignal - this.lastPumpSignal) * Math.min(1, 10 * clampedDt);

      // 非線形単振り子方程式（重力復元 + 空気抵抗 + こぎ駆動）
      const gOverL = 9.81 / ropeL;
      const alpha = -gOverL * Math.sin(sw.angle) - 0.24 * sw.omega + pumpAccel;
      sw.omega += alpha * clampedDt;
      sw.omega = clamp(sw.omega, -3.4, 3.4);
      sw.angle += sw.omega * clampedDt;

      if (sw.angle > MAX_SWING_ANGLE_RAD) {
        sw.angle = MAX_SWING_ANGLE_RAD;
        if (sw.omega > 0) sw.omega *= -0.15;
      } else if (sw.angle < -MAX_SWING_ANGLE_RAD) {
        sw.angle = -MAX_SWING_ANGLE_RAD;
        if (sw.omega < 0) sw.omega *= -0.15;
      }

      // 効果音トリガ（折り返し時の金属きしみ・最下点通過時の風切り）
      if (
        prevOmega * sw.omega <= 0 &&
        Math.abs(sw.angle) > 0.2 &&
        sw.creakCooldown <= 0
      ) {
        audio?.onSwingCreak?.(Math.min(1, Math.abs(sw.angle) / MAX_SWING_ANGLE_RAD));
        sw.creakCooldown = 0.55;
      }
      if (
        prevAngle * sw.angle <= 0 &&
        Math.abs(sw.omega) > 1.05 &&
        sw.whooshCooldown <= 0
      ) {
        audio?.onSwingWhoosh?.(Math.min(1, Math.abs(sw.omega) / 2.8));
        sw.whooshCooldown = 0.5;
      }

      this.syncPlayerOnSwing(playerController, sw, clampedDt, this.lastPumpSignal);
      return { exited: false, stateChanged: false };
    }

    // 2. スプリング木馬（3基のうち乗っている1基のみが揺れる）
    if (this.activePhase === 'spring_rider' && this.activeSpringHorse) {
      const h = this.activeSpringHorse;
      h.bounceCooldown = Math.max(0, h.bounceCooldown - clampedDt);

      let pumpSignal = clamp(input.moveY, -1, 1);
      let pumpTorque = input.moveY * 9.8;

      if (input.actionPressed) {
        const dir =
          Math.abs(h.pitchVel) > 0.2
            ? Math.sign(h.pitchVel)
            : h.pitch <= 0
              ? 1
              : -1;
        h.pitchVel += dir * 2.55;
        pumpSignal = dir;
        if (h.bounceCooldown <= 0) {
          audio?.onSpringBounce?.(0.85);
          h.bounceCooldown = 0.28;
        }
      } else if (input.actionHeld) {
        const dir =
          Math.abs(h.pitchVel) > 0.15
            ? Math.sign(h.pitchVel)
            : h.pitch <= 0
              ? 1
              : -1;
        pumpTorque += dir * 7.8;
        pumpSignal = dir * 0.8;
      }

      const prevPitchVel = h.pitchVel;
      const pitchAccel = -28.0 * h.pitch - 2.45 * h.pitchVel + pumpTorque;
      h.pitchVel += pitchAccel * clampedDt;
      h.pitchVel = clamp(h.pitchVel, -4.6, 4.6);
      h.pitch += h.pitchVel * clampedDt;
      if (h.pitch > MAX_SPRING_PITCH_RAD) {
        h.pitch = MAX_SPRING_PITCH_RAD;
        if (h.pitchVel > 0) h.pitchVel *= -0.35;
      } else if (h.pitch < -MAX_SPRING_PITCH_RAD) {
        h.pitch = -MAX_SPRING_PITCH_RAD;
        if (h.pitchVel < 0) h.pitchVel *= -0.35;
      }

      const rollAccel = -24.0 * h.roll - 3.6 * h.rollVel + input.moveX * 3.8;
      h.rollVel += rollAccel * clampedDt;
      h.roll += h.rollVel * clampedDt;
      h.roll = clamp(h.roll, -MAX_SPRING_ROLL_RAD, MAX_SPRING_ROLL_RAD);

      if (
        prevPitchVel * h.pitchVel <= 0 &&
        Math.abs(h.pitch) > 0.14 &&
        h.bounceCooldown <= 0
      ) {
        audio?.onSpringBounce?.(Math.min(1, Math.abs(h.pitch) / MAX_SPRING_PITCH_RAD));
        h.bounceCooldown = 0.42;
      }

      this.lastPumpSignal += (pumpSignal - this.lastPumpSignal) * Math.min(1, 10 * clampedDt);
      this.syncPlayerOnSpringHorse(playerController, h, clampedDt, this.lastPumpSignal);
      return { exited: false, stateChanged: false };
    }

    // 3. すべり台（お城型複合すべり台・大型コンクリートすべり台 連続7段階状態遷移）
    //    slide_approach → slide_climb → slide_prepare → slide_sit_down → slide_ready → slide_down → slide_land
    const st = this.slideState;
    const sl = st?.anchor.slide;
    if (st && sl) {
      const prevPhase = st.phase;
      const boostInput =
        input.actionHeld || input.actionPressed || input.moveY > 0.25 ? 1 : 0;

      if (st.phase === 'slide_approach') {
        st.phaseTimer += clampedDt;
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        const smoothU = u * u * (3 - 2 * u);

        let px: number;
        let pz: number;
        let tanX: number;
        let tanZ: number;
        if (st.approachViaTrigger) {
          // 2次ベジェ曲線（startPos -> stairTriggerWorld -> stairStartWorld）で OBB 角を安全回避
          const omt = 1 - smoothU;
          px =
            omt * omt * st.startPos.x +
            2 * omt * smoothU * sl.stairTriggerWorld.x +
            smoothU * smoothU * sl.stairStartWorld.x;
          pz =
            omt * omt * st.startPos.z +
            2 * omt * smoothU * sl.stairTriggerWorld.z +
            smoothU * smoothU * sl.stairStartWorld.z;
          tanX =
            2 * omt * (sl.stairTriggerWorld.x - st.startPos.x) +
            2 * smoothU * (sl.stairStartWorld.x - sl.stairTriggerWorld.x);
          tanZ =
            2 * omt * (sl.stairTriggerWorld.z - st.startPos.z) +
            2 * smoothU * (sl.stairStartWorld.z - sl.stairTriggerWorld.z);
        } else {
          px = st.startPos.x + (sl.stairStartWorld.x - st.startPos.x) * smoothU;
          pz = st.startPos.z + (sl.stairStartWorld.z - st.startPos.z) * smoothU;
          tanX = sl.stairStartWorld.x - st.startPos.x;
          tanZ = sl.stairStartWorld.z - st.startPos.z;
        }
        const py = Math.max(0, collisionWorld.getGroundHeight(px, pz));
        const targetYaw =
          u > 0.72 || Math.hypot(tanX, tanZ) <= 0.12
            ? st.stairYaw
            : Math.atan2(tanX, tanZ);
        st.currentYaw = moveAngleTowards(st.currentYaw, targetYaw, 6.2 * clampedDt);
        playerController.updatePlaygroundWalkOrClimb(
          clampedDt,
          px,
          py,
          pz,
          st.currentYaw,
          'Walking',
          1.08,
          false,
        );
        if (u >= 1) {
          st.phase = 'slide_climb';
          st.phaseTimer = 0;
          const climbDist = Math.hypot(
            sl.landingWorld.x - sl.stairStartWorld.x,
            sl.landingWorld.y - sl.stairStartWorld.y,
            sl.landingWorld.z - sl.stairStartWorld.z,
          );
          st.phaseDuration = Math.max(1.1, Math.min(2.15, climbDist / 1.42));
          st.stepTimer = 0;
          this.activePhase = 'slide_climb';
        }
      } else if (st.phase === 'slide_climb') {
        const speedMul = boostInput > 0 ? 1.28 : 1.0;
        st.phaseTimer += clampedDt * speedMul;
        st.stepTimer += clampedDt * speedMul;
        if (st.stepTimer >= 0.27) {
          st.stepTimer -= 0.27;
          audio?.onSlideStep?.();
        }
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        sampleStairPolyline(sl.stairSamples, sl.stairStartWorld, sl.landingWorld, u, this.tmpVecA);
        st.currentYaw = moveAngleTowards(st.currentYaw, st.stairYaw, 6.5 * clampedDt);
        playerController.updatePlaygroundWalkOrClimb(
          clampedDt,
          this.tmpVecA.x,
          this.tmpVecA.y,
          this.tmpVecA.z,
          st.currentYaw,
          'RunningUpStairs',
          1.08 * speedMul,
          true,
        );
        if (u >= 1) {
          st.phase = 'slide_prepare';
          st.phaseTimer = 0;
          st.stepTimer = 0;
          const deckDist = Math.hypot(
            sl.slideEntryWaitWorld.x - sl.landingWorld.x,
            sl.slideEntryWaitWorld.z - sl.landingWorld.z,
          );
          // 踊り場を通常歩行速度 約 1.2 m/s で一歩ずつ滑走口手前まで歩く（ワープ完全解消）
          const turnAngle = Math.abs(normalizeAngle(st.slideYaw - st.currentYaw));
          const minTurnDur = Math.max(0.28, turnAngle / 4.2);
          st.phaseDuration = Math.max(minTurnDur, Math.min(2.6, deckDist / 1.2 + 0.16));
          this.activePhase = 'slide_prepare';
        }
      } else if (st.phase === 'slide_prepare') {
        st.phaseTimer += clampedDt;
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        // 最初 85% で一定歩調に近い滑らかな歩行移動、残り 15% で滑走口向きへ自然整列
        const walkU = Math.min(1, u / 0.88);
        const easedWalkU = walkU * 0.72 + walkU * walkU * (3 - 2 * walkU) * 0.28;
        const px =
          sl.landingWorld.x +
          (sl.slideEntryWaitWorld.x - sl.landingWorld.x) * easedWalkU;
        const pz =
          sl.landingWorld.z +
          (sl.slideEntryWaitWorld.z - sl.landingWorld.z) * easedWalkU;
        const py = sl.landingFloorY;

        const deckDx = sl.slideEntryWaitWorld.x - sl.landingWorld.x;
        const deckDz = sl.slideEntryWaitWorld.z - sl.landingWorld.z;
        const deckDist = Math.hypot(deckDx, deckDz);
        const moveYaw = deckDist > 0.14 ? Math.atan2(deckDx, deckDz) : st.slideYaw;
        const targetYaw = u < 0.65 && deckDist > 0.14 ? moveYaw : st.slideYaw;
        st.currentYaw = moveAngleTowards(st.currentYaw, targetYaw, 5.2 * clampedDt);

        const isMovingOnDeck = walkU < 0.98 && deckDist > 0.08;
        if (isMovingOnDeck) {
          st.stepTimer += clampedDt;
          if (st.stepTimer >= 0.36) {
            st.stepTimer -= 0.36;
            audio?.onSlideStep?.();
          }
        }
        playerController.updatePlaygroundWalkOrClimb(
          clampedDt,
          px,
          py,
          pz,
          st.currentYaw,
          isMovingOnDeck ? 'Walking' : 'Idle',
          isMovingOnDeck ? 0.96 : 1.0,
          false,
        );
        if (u >= 1) {
          st.phase = 'slide_sit_down';
          st.phaseTimer = 0;
          st.phaseDuration = 0.35; // 約 0.35s の滑らかな立位→座位 全身ボーン補間
          this.activePhase = 'slide_sit_down';
        }
      } else if (st.phase === 'slide_sit_down') {
        st.phaseTimer += clampedDt;
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        const smoothU = u * u * (3 - 2 * u);
        sampleChuteProfile(sl.chuteSamples, sl.slideStartWorld, sl.slideEndWorld, 0, this.tmpSampleOut);
        const px =
          sl.slideEntryWaitWorld.x +
          (this.tmpSampleOut.x - sl.slideEntryWaitWorld.x) * smoothU;
        const py =
          sl.landingFloorY + (this.tmpSampleOut.y - sl.landingFloorY) * smoothU;
        const pz =
          sl.slideEntryWaitWorld.z +
          (this.tmpSampleOut.z - sl.slideEntryWaitWorld.z) * smoothU;
        st.currentYaw = moveAngleTowards(st.currentYaw, st.slideYaw, 7.5 * clampedDt);
        const entryPitch = clamp(this.tmpSampleOut.slopeRad, 0, 0.72) * smoothU;

        playerController.updatePlaygroundSlideDown(
          clampedDt,
          px,
          Math.max(0.02, py),
          pz,
          st.currentYaw,
          entryPitch,
          0,
          0,
          smoothU,
        );
        if (u >= 1) {
          st.phase = 'slide_ready';
          st.phaseTimer = 0;
          st.phaseDuration = 0.2;
          this.activePhase = 'slide_ready';
        }
      } else if (st.phase === 'slide_ready') {
        const readyRate = boostInput > 0 ? 2.0 : 1.0;
        st.phaseTimer += clampedDt * readyRate;
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        sampleChuteProfile(sl.chuteSamples, sl.slideStartWorld, sl.slideEndWorld, 0, this.tmpSampleOut);
        st.currentYaw = moveAngleTowards(st.currentYaw, st.slideYaw, 8.0 * clampedDt);
        const entryPitch = clamp(this.tmpSampleOut.slopeRad, 0, 0.72);
        playerController.updatePlaygroundSlideDown(
          clampedDt,
          this.tmpSampleOut.x,
          Math.max(0.02, this.tmpSampleOut.y),
          this.tmpSampleOut.z,
          st.currentYaw,
          entryPitch,
          boostInput * 0.35,
          0,
          1.0,
        );
        if (u >= 1) {
          st.phase = 'slide_down';
          st.phaseTimer = 0;
          st.slideU = 0;
          st.slideVelU = 0.28;
          st.whooshPlayed = false;
          this.activePhase = 'slide_down';
        }
      } else if (st.phase === 'slide_down') {
        if (!st.whooshPlayed) {
          st.whooshPlayed = true;
          audio?.onSlideWhoosh?.(
            Math.max(1.0, st.chuteLenHoriz / 2.2),
            st.anchor.kind === 'concrete_slide',
          );
        }

        // 現在位置の実シュート表面＆実傾斜角をキャッシュから取得
        sampleChuteProfile(
          sl.chuteSamples,
          sl.slideStartWorld,
          sl.slideEndWorld,
          st.slideU,
          this.tmpSampleOut,
        );
        const sinSlope = Math.max(0.24, Math.sin(Math.max(0.22, this.tmpSampleOut.slopeRad)));
        const gravU = ((4.2 * sinSlope) + boostInput * 0.95) / Math.max(1.5, st.chuteLenHoriz);
        if (st.slideU < 0.86) {
          st.slideVelU = Math.min(1.5 + boostInput * 0.38, st.slideVelU + gravU * clampedDt);
        } else {
          st.slideVelU = Math.max(0.45, st.slideVelU - 1.75 * clampedDt);
        }
        st.slideU = Math.min(1, st.slideU + st.slideVelU * clampedDt);

        sampleChuteProfile(
          sl.chuteSamples,
          sl.slideStartWorld,
          sl.slideEndWorld,
          st.slideU,
          this.tmpSampleOut,
        );
        const chutePitch = clamp(this.tmpSampleOut.slopeRad, 0, 0.72);
        st.currentYaw = st.slideYaw;

        playerController.updatePlaygroundSlideDown(
          clampedDt,
          this.tmpSampleOut.x,
          Math.max(0.02, this.tmpSampleOut.y),
          this.tmpSampleOut.z,
          st.slideYaw,
          chutePitch,
          boostInput,
          Math.min(1, st.slideVelU / 1.45),
          1.0,
        );

        if (st.slideU >= 1) {
          st.phase = 'slide_land';
          st.phaseTimer = 0;
          st.phaseDuration = 0.42;
          st.landSoundPlayed = false;
          this.activePhase = 'slide_land';
        }
      } else if (st.phase === 'slide_land') {
        st.phaseTimer += clampedDt;
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        if (!st.landSoundPlayed && u >= 0.35) {
          st.landSoundPlayed = true;
          audio?.onSlideLand?.(2.8);
        }
        sampleChuteProfile(sl.chuteSamples, sl.slideStartWorld, sl.slideEndWorld, 1, this.tmpSampleOut);
        const smoothU = u * u * (3 - 2 * u);
        const px = this.tmpSampleOut.x + (st.landTargetX - this.tmpSampleOut.x) * smoothU;
        const pz = this.tmpSampleOut.z + (st.landTargetZ - this.tmpSampleOut.z) * smoothU;
        const groundY = Math.max(0, collisionWorld.getGroundHeight(px, pz));
        const startY = Math.max(groundY, this.tmpSampleOut.y);
        const py = startY + (groundY - startY) * smoothU;

        // 前半 68% で座位→立位の滑らかな全身ボーン立ち上がり補間、後半で自然な立位着地
        if (u < 0.68) {
          const standU = u / 0.68;
          const sitBlend = 1 - standU * standU * (3 - 2 * standU);
          const pitch = clamp(this.tmpSampleOut.slopeRad, 0, 0.72) * sitBlend;
          playerController.updatePlaygroundSlideDown(
            clampedDt,
            px,
            py,
            pz,
            st.slideYaw,
            pitch,
            0,
            0,
            sitBlend,
          );
        } else {
          playerController.updatePlaygroundWalkOrClimb(
            clampedDt,
            px,
            py,
            pz,
            st.slideYaw,
            'Idle',
            1.0,
            false,
          );
        }
        if (u >= 1) {
          this.exitPlay(playerController, collisionWorld, true);
          return { exited: true, stateChanged: true };
        }
      }

      return { exited: false, stateChanged: st.phase !== prevPhase };
    }

    return { exited: false, stateChanged: false };
  }

  /**
   * 非プレイ中の遊具（降車直後のブランコ・スプリング木馬）を自然な減衰振動で静止状態（0）へ戻す。
   * メインループから毎フレーム呼び出す。
   */
  public updatePassiveDamping(dt: number): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);

    for (const sw of this.swingStates.values()) {
      if (sw === this.activeSwing) continue;
      if (Math.abs(sw.angle) < 0.0012 && Math.abs(sw.omega) < 0.0015) {
        if (sw.angle !== 0 || sw.omega !== 0) {
          sw.angle = 0;
          sw.omega = 0;
          this.applySwingPivotRotation(sw);
        }
        continue;
      }
      const ropeL = Math.max(1.2, sw.anchor.swing?.ropeLength ?? 2.0);
      const alpha = -(9.81 / ropeL) * Math.sin(sw.angle) - 0.85 * sw.omega;
      sw.omega += alpha * clampedDt;
      sw.angle += sw.omega * clampedDt;
      this.applySwingPivotRotation(sw);
    }

    for (let i = 0; i < this.springHorseStates.length; i += 1) {
      const h = this.springHorseStates[i];
      if (h === this.activeSpringHorse) continue;
      const settled =
        Math.abs(h.pitch) < 0.0012 &&
        Math.abs(h.pitchVel) < 0.002 &&
        Math.abs(h.roll) < 0.0012 &&
        Math.abs(h.rollVel) < 0.002;
      if (settled) {
        if (h.pitch !== 0 || h.roll !== 0 || h.pitchVel !== 0 || h.rollVel !== 0) {
          h.pitch = 0;
          h.pitchVel = 0;
          h.roll = 0;
          h.rollVel = 0;
          this.applySpringPivotTransform(h);
        }
        continue;
      }
      h.pitchVel += (-28.0 * h.pitch - 4.2 * h.pitchVel) * clampedDt;
      h.pitch += h.pitchVel * clampedDt;
      h.rollVel += (-24.0 * h.roll - 4.5 * h.rollVel) * clampedDt;
      h.roll += h.rollVel * clampedDt;
      this.applySpringPivotTransform(h);
    }
  }

  /** 遊具プレイ中の推奨カメラ注視点・アングルを返す（ゼロアロケーション） */
  public getCameraTarget(playerPos: THREE.Vector3): PlaygroundCameraTarget | null {
    if (!this.activeAnchor) return null;
    const out = this.cameraTargetScratch;
    out.ignoreColliderId = this.activeAnchor.id;

    if (this.activePhase === 'swing' && this.activeSwing) {
      const pivotW = this.activeAnchor.swing?.pivotWorld;
      out.focusX = pivotW ? pivotW.x * 0.35 + playerPos.x * 0.65 : playerPos.x;
      out.focusY = playerPos.y + 0.95;
      out.focusZ = pivotW ? pivotW.z * 0.35 + playerPos.z * 0.65 : playerPos.z;
      // 斜め横後方（揺れ幅が美しく見える3/4アングル）
      out.preferredYaw = normalizeAngle(this.activeSwing.facingYaw + 0.72);
      out.preferredDistance = 5.4;
      out.preferredPitch = 0.22;
      return out;
    }

    if (this.activePhase === 'spring_rider' && this.activeSpringHorse) {
      out.focusX = playerPos.x;
      out.focusY = playerPos.y + 0.72;
      out.focusZ = playerPos.z;
      out.preferredYaw = normalizeAngle(this.activeSpringHorse.facingYaw + 0.85);
      out.preferredDistance = 3.8;
      out.preferredPitch = 0.24;
      return out;
    }

    if (this.slideState) {
      out.focusX = playerPos.x;
      out.focusY = playerPos.y + 1.0;
      out.focusZ = playerPos.z;
      const onChuteSide =
        this.slideState.phase === 'slide_sit_down' ||
        this.slideState.phase === 'slide_ready' ||
        this.slideState.phase === 'slide_down' ||
        this.slideState.phase === 'slide_land';
      out.preferredYaw = onChuteSide
        ? normalizeAngle(this.slideState.slideYaw + 0.42)
        : normalizeAngle(this.slideState.stairYaw + 0.55);
      out.preferredDistance = 5.0;
      out.preferredPitch = 0.26;
      return out;
    }

    return null;
  }

  public getStatus(): PlaygroundStatusSnapshot {
    const playing = this.isPlaying();
    let actionButtonLabel = '';
    let actionButtonSub = '';
    let bannerText: string | null = null;

    if (playing && this.activeAnchor) {
      if (this.activePhase === 'swing') {
        actionButtonLabel = 'こぐ！';
        actionButtonSub = 'SPACE / W・S';
        bannerText = `🎠 ${this.activeAnchor.label} — スティック上下 /「こぐ！」でスイング・右スワイプで視点移動`;
      } else if (this.activePhase === 'spring_rider') {
        actionButtonLabel = 'ゆらす！';
        actionButtonSub = 'SPACE / W・S';
        bannerText = `🐴 スプリング木馬 — スティック前後左右 /「ゆらす！」でバウンド・右スワイプで視点移動`;
      } else if (this.activePhase === 'slide_down') {
        actionButtonLabel = 'かそく！';
        actionButtonSub = 'SPACE / W';
        bannerText = `🛝 ${this.activeAnchor.label} — 滑走中！（着地で自動的に降ります）`;
      } else if (this.activePhase === 'slide_climb' || this.activePhase === 'slide_approach') {
        actionButtonLabel = 'いそぐ';
        actionButtonSub = 'SPACE / W';
        bannerText = `🛝 ${this.activeAnchor.label} — 階段をのぼっています…`;
      } else if (this.activePhase === 'slide_prepare') {
        bannerText = `🛝 ${this.activeAnchor.label} — 滑走口へ移動中…`;
      } else {
        bannerText = `🛝 ${this.activeAnchor.label} — まもなく滑走！`;
      }
    }

    return {
      isPlaying: playing,
      activeKind: this.activeAnchor?.kind ?? null,
      activeLabel: this.activeAnchor?.label ?? null,
      activePhase: this.activePhase,
      actionButtonLabel,
      actionButtonSub,
      canExitNow: playing && this.activeElapsedSec > 0.12,
      bannerText,
      promptKind: playing ? null : this.promptKind,
      promptLabel: playing ? '' : this.promptLabel,
      promptSubLabel: playing ? '' : this.promptSubLabel,
      promptAnchorId: playing ? null : this.promptAnchorId,
      promptDistance: playing ? Infinity : this.promptDistance,
    };
  }

  public dispose(): void {
    // すべての可動ノードを静止位置へ戻してから参照解除
    for (const sw of this.swingStates.values()) {
      sw.angle = 0;
      sw.omega = 0;
      this.applySwingPivotRotation(sw);
    }
    for (let i = 0; i < this.springHorseStates.length; i += 1) {
      const h = this.springHorseStates[i];
      h.pitch = 0;
      h.pitchVel = 0;
      h.roll = 0;
      h.rollVel = 0;
      this.applySpringPivotTransform(h);
    }
    this.swingStates.clear();
    this.springHorseStates.length = 0;
    this.anchors = [];
    this.activeAnchor = null;
    this.activePhase = 'idle';
    this.activeSwing = null;
    this.activeSpringHorse = null;
    this.slideState = null;
    this.clearPrompt();
  }

  private clearPrompt(): void {
    this.promptAnchor = null;
    this.promptHorseIndex = 0;
    this.promptKind = null;
    this.promptLabel = '';
    this.promptSubLabel = '';
    this.promptAnchorId = null;
    this.promptDistance = Infinity;
  }

  private applySwingPivotRotation(sw: SwingDynamicState): void {
    const swing = sw.anchor.swing;
    if (!swing) return;
    if (swing.swingLocalAxis === 'x') {
      swing.swingPivot.rotation.set(sw.angle * sw.axisSign, 0, 0);
    } else {
      swing.swingPivot.rotation.set(0, 0, sw.angle * sw.axisSign);
    }
    swing.swingPivot.updateMatrixWorld(true);
  }

  private syncPlayerOnSwing(
    playerController: PlayerController,
    sw: SwingDynamicState,
    dt: number,
    pumpSignal: number,
  ): void {
    const swing = sw.anchor.swing;
    if (!swing) return;
    this.applySwingPivotRotation(sw);
    const matW = swing.swingPivot.matrixWorld;
    this.tmpVecA.copy(sw.seatLocalInPivot).applyMatrix4(matW);
    this.tmpLeftGripW.copy(sw.leftGripLocalInPivot).applyMatrix4(matW);
    this.tmpRightGripW.copy(sw.rightGripLocalInPivot).applyMatrix4(matW);
    this.tmpLeftAxisW.copy(sw.leftRopeAxisLocalInPivot).transformDirection(matW);
    this.tmpRightAxisW.copy(sw.rightRopeAxisLocalInPivot).transformDirection(matW);

    // ロープ傾斜に自然追従する座面ピッチ（手首IKは毎フレーム live matrixWorld から逆算するため位相差ゼロ）
    const swingPitchRad = -sw.angle * 0.9;
    playerController.updatePlaygroundSwing(
      dt,
      this.tmpVecA.x,
      this.tmpVecA.y,
      this.tmpVecA.z,
      sw.facingYaw,
      swingPitchRad,
      sw.angle,
      sw.omega,
      pumpSignal,
      this.tmpLeftGripW,
      this.tmpRightGripW,
      this.tmpLeftAxisW,
      this.tmpRightAxisW,
    );
  }

  private applySpringPivotTransform(h: SpringHorseDynamicState): void {
    if (h.facingAlongZ) {
      h.pivot.rotation.set(h.pitch * h.facingSign, 0, -h.roll * h.facingSign);
    } else {
      h.pivot.rotation.set(-h.roll * h.facingSign, 0, -h.pitch * h.facingSign);
    }
    // コイルスプリング圧縮に伴うわずかな上下バウンド（cm 空間で最大約 2.2cm）
    h.pivot.position.y = h.basePivotLocalY - Math.abs(h.pitch) * 6.0;
    h.pivot.updateMatrixWorld(true);
  }

  private syncPlayerOnSpringHorse(
    playerController: PlayerController,
    h: SpringHorseDynamicState,
    dt: number,
    pumpSignal: number,
  ): void {
    this.applySpringPivotTransform(h);
    this.tmpVecB.copy(h.seatLocalInPivot).applyMatrix4(h.pivot.matrixWorld);
    playerController.updatePlaygroundSpringRider(
      dt,
      this.tmpVecB.x,
      this.tmpVecB.y,
      this.tmpVecB.z,
      h.facingYaw,
      h.pitch * 0.92,
      h.pitchVel,
      h.roll * 0.9,
      pumpSignal,
    );
  }

  /** 降車位置が遊具 OBB と重ならないよう安全クリアランス座標を探索する */
  private findSafeGroundPoint(
    baseX: number,
    baseZ: number,
    dirX: number,
    dirZ: number,
    collisionWorld: CollisionWorld,
  ): { x: number; z: number } {
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    const steps: readonly number[] = [0, 0.5, 1.0, 1.5, 2.1, -0.8];
    for (let i = 0; i < steps.length; i += 1) {
      const cx = baseX + nx * steps[i];
      const cz = baseZ + nz * steps[i];
      if (collisionWorld.isPointClear(cx, cz, 0.45)) {
        return { x: cx, z: cz };
      }
    }
    // 左右方向への退避フォールバック
    const rx = -nz;
    const rz = nx;
    for (const side of [1.2, -1.2, 2.0, -2.0]) {
      const cx = baseX + rx * side;
      const cz = baseZ + rz * side;
      if (collisionWorld.isPointClear(cx, cz, 0.45)) {
        return { x: cx, z: cz };
      }
    }
    return { x: baseX + nx * 1.4, z: baseZ + nz * 1.4 };
  }
}

/** ロード時キャッシュ済み実階段踏面プロファイルからゼロアロケーション補間する */
function sampleStairPolyline(
  samples: ReadonlyArray<{ readonly x: number; readonly y: number; readonly z: number }>,
  fallbackStart: { readonly x: number; readonly y: number; readonly z: number },
  fallbackEnd: { readonly x: number; readonly y: number; readonly z: number },
  u: number,
  out: THREE.Vector3,
): void {
  const t = clamp(u, 0, 1);
  const n = samples.length;
  if (n < 2) {
    out.set(
      fallbackStart.x + (fallbackEnd.x - fallbackStart.x) * t,
      fallbackStart.y + (fallbackEnd.y - fallbackStart.y) * t,
      fallbackStart.z + (fallbackEnd.z - fallbackStart.z) * t,
    );
    return;
  }
  const f = t * (n - 1);
  const i0 = Math.min(n - 2, Math.floor(f));
  const i1 = i0 + 1;
  const frac = f - i0;
  const a = samples[i0];
  const b = samples[i1];
  out.set(
    a.x + (b.x - a.x) * frac,
    a.y + (b.y - a.y) * frac,
    a.z + (b.z - a.z) * frac,
  );
}

/** ロード時キャッシュ済み実シュート中央表面プロファイル（位置＋実傾斜角）をゼロアロケーション補間する */
function sampleChuteProfile(
  samples: ReadonlyArray<{
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly slopeRad: number;
  }>,
  fallbackStart: { readonly x: number; readonly y: number; readonly z: number },
  fallbackEnd: { readonly x: number; readonly y: number; readonly z: number },
  u: number,
  out: { x: number; y: number; z: number; slopeRad: number },
): void {
  const t = clamp(u, 0, 1);
  const n = samples.length;
  if (n < 2) {
    out.x = fallbackStart.x + (fallbackEnd.x - fallbackStart.x) * t;
    out.y = fallbackStart.y + (fallbackEnd.y - fallbackStart.y) * t;
    out.z = fallbackStart.z + (fallbackEnd.z - fallbackStart.z) * t;
    const hDist = Math.max(
      0.5,
      Math.hypot(fallbackEnd.x - fallbackStart.x, fallbackEnd.z - fallbackStart.z),
    );
    out.slopeRad = Math.atan2(Math.max(0.1, fallbackStart.y - fallbackEnd.y), hDist);
    return;
  }
  const f = t * (n - 1);
  const i0 = Math.min(n - 2, Math.floor(f));
  const i1 = i0 + 1;
  const frac = f - i0;
  const a = samples[i0];
  const b = samples[i1];
  out.x = a.x + (b.x - a.x) * frac;
  out.y = a.y + (b.y - a.y) * frac;
  out.z = a.z + (b.z - a.z) * frac;
  out.slopeRad = a.slopeRad + (b.slopeRad - a.slopeRad) * frac;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeAngle(angle: number): number {
  let result = angle;
  while (result > Math.PI) result -= Math.PI * 2;
  while (result < -Math.PI) result += Math.PI * 2;
  return result;
}

function moveAngleTowards(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}
