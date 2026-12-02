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

interface SlideRunState {
  anchor: ParkPlaygroundAnchor;
  phase: 'slide_approach' | 'slide_climb' | 'slide_prepare' | 'slide_down' | 'slide_land';
  phaseTimer: number;
  phaseDuration: number;
  startPos: THREE.Vector3;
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
 * PHASE 5-F3c-2: さくら中央公園の遊具インタラクト・物理・状態管理システム。
 * - `5-F3c-1` でエクスポートされた `ParkPlaygroundAnchor[]` と可動ノード（`swingPivot` / 各木馬 `riderPivot`）を利用し、
 *   バスケットブランコこぎ・すべり台2種（お城型／大型コンクリート）の階段登り＆滑走・スプリング木馬3基ゆらしを提供。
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
  private readonly cameraTargetScratch: PlaygroundCameraTarget = {
    focusX: 0,
    focusY: 1.2,
    focusZ: 0,
    preferredYaw: 0,
    preferredDistance: 4.8,
    preferredPitch: 0.24,
    ignoreColliderId: '',
  };

  /** `5-F3c-1` の遊具アンカーを登録し、可動ピボット基準座標を初期化する */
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
        const axisSign: 1 | -1 = sw.swingLocalAxis === 'x' ? -1 : 1;
        const facingYaw = Math.atan2(sw.swingForwardDir.x, sw.swingForwardDir.z);
        this.swingStates.set(anchor.id, {
          anchor,
          angle: 0,
          omega: 0,
          axisSign,
          seatLocalInPivot: seatLocal,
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
          const distStair = Math.hypot(
            playerX - anchor.slide.stairStartWorld.x,
            playerZ - anchor.slide.stairStartWorld.z,
          );
          const distCenter = Math.hypot(
            playerX - anchor.position.x,
            playerZ - anchor.position.z,
          );
          const centerLimit =
            Math.max(anchor.size.width, anchor.size.depth) * 0.5 + 1.35;
          const effDist =
            distStair <= 2.95
              ? distStair
              : distCenter <= centerLimit
                ? Math.max(1.2, distCenter - Math.max(anchor.size.width, anchor.size.depth) * 0.35)
                : Infinity;
          if (effDist < bestDist) {
            bestDist = effDist;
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
      const stairYaw = Math.atan2(
        sl.landingWorld.x - sl.stairStartWorld.x,
        sl.landingWorld.z - sl.stairStartWorld.z,
      );
      const slideDx = sl.slideEndWorld.x - sl.slideStartWorld.x;
      const slideDz = sl.slideEndWorld.z - sl.slideStartWorld.z;
      const slideYaw = Math.atan2(slideDx, slideDz);
      const chuteLenHoriz = Math.max(1.2, Math.hypot(slideDx, slideDz));
      const chuteHeight = Math.max(0.6, sl.slideStartWorld.y - sl.slideEndWorld.y);

      const exitDirX = slideDx / chuteLenHoriz;
      const exitDirZ = slideDz / chuteLenHoriz;
      const safeLand = this.findSafeGroundPoint(
        sl.slideEndWorld.x + exitDirX * 0.48,
        sl.slideEndWorld.z + exitDirZ * 0.48,
        exitDirX,
        exitDirZ,
        collisionWorld,
      );

      this.tmpSlideStart.copy(playerPos);
      const approachDist = Math.hypot(
        sl.stairStartWorld.x - playerPos.x,
        sl.stairStartWorld.z - playerPos.z,
      );
      const approachDur = Math.max(0.18, Math.min(0.65, approachDist / 2.6));

      this.slideState = {
        anchor,
        phase: 'slide_approach',
        phaseTimer: 0,
        phaseDuration: approachDur,
        startPos: this.tmpSlideStart.clone(),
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
        // 階段昇り途中のキャンセルは昇り口手前へ安全復帰
        const dx = sl.stairStartWorld.x - sl.landingWorld.x;
        const dz = sl.stairStartWorld.z - sl.landingWorld.z;
        const len = Math.hypot(dx, dz) || 1;
        dirX = dx / len;
        dirZ = dz / len;
        exitX = sl.stairStartWorld.x + dirX * 0.45;
        exitZ = sl.stairStartWorld.z + dirZ * 0.45;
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

    // 3. すべり台（お城型複合すべり台・大型コンクリートすべり台 共通状態遷移）
    if (this.slideState && this.slideState.anchor.slide) {
      const st = this.slideState;
      const sl = st.anchor.slide;
      const prevPhase = st.phase;
      const boostInput =
        input.actionHeld || input.actionPressed || input.moveY > 0.25 ? 1 : 0;

      if (st.phase === 'slide_approach') {
        st.phaseTimer += clampedDt;
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        const smoothU = u * u * (3 - 2 * u);
        const px = st.startPos.x + (sl.stairStartWorld.x - st.startPos.x) * smoothU;
        const pz = st.startPos.z + (sl.stairStartWorld.z - st.startPos.z) * smoothU;
        const py = Math.max(0, collisionWorld.getGroundHeight(px, pz));
        const dx = sl.stairStartWorld.x - st.startPos.x;
        const dz = sl.stairStartWorld.z - st.startPos.z;
        const walkYaw = Math.hypot(dx, dz) > 0.15 ? Math.atan2(dx, dz) : st.stairYaw;
        playerController.updatePlaygroundWalkOrClimb(
          clampedDt,
          px,
          py,
          pz,
          walkYaw,
          'Walking',
          1.2,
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
          st.phaseDuration = Math.max(1.05, Math.min(2.0, climbDist / 1.45));
          st.stepTimer = 0;
          this.activePhase = 'slide_climb';
        }
      } else if (st.phase === 'slide_climb') {
        const speedMul = boostInput > 0 ? 1.32 : 1.0;
        st.phaseTimer += clampedDt * speedMul;
        st.stepTimer += clampedDt * speedMul;
        if (st.stepTimer >= 0.26) {
          st.stepTimer -= 0.26;
          audio?.onSlideStep?.();
        }
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        const px = sl.stairStartWorld.x + (sl.landingWorld.x - sl.stairStartWorld.x) * u;
        const py = sl.stairStartWorld.y + (sl.landingWorld.y - sl.stairStartWorld.y) * u;
        const pz = sl.stairStartWorld.z + (sl.landingWorld.z - sl.stairStartWorld.z) * u;
        playerController.updatePlaygroundWalkOrClimb(
          clampedDt,
          px,
          py,
          pz,
          st.stairYaw,
          'RunningUpStairs',
          1.12 * speedMul,
          true,
        );
        if (u >= 1) {
          st.phase = 'slide_prepare';
          st.phaseTimer = 0;
          const deckDist = Math.hypot(
            sl.slideStartWorld.x - sl.landingWorld.x,
            sl.slideStartWorld.z - sl.landingWorld.z,
          );
          st.phaseDuration = Math.max(0.36, Math.min(0.85, deckDist / 1.85));
          this.activePhase = 'slide_prepare';
        }
      } else if (st.phase === 'slide_prepare') {
        st.phaseTimer += clampedDt;
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        const smoothU = u * u * (3 - 2 * u);
        const px = sl.landingWorld.x + (sl.slideStartWorld.x - sl.landingWorld.x) * smoothU;
        const py = sl.landingWorld.y + (sl.slideStartWorld.y - sl.landingWorld.y) * smoothU;
        const pz = sl.landingWorld.z + (sl.slideStartWorld.z - sl.landingWorld.z) * smoothU;
        const deckDx = sl.slideStartWorld.x - sl.landingWorld.x;
        const deckDz = sl.slideStartWorld.z - sl.landingWorld.z;
        const moveYaw =
          Math.hypot(deckDx, deckDz) > 0.15 ? Math.atan2(deckDx, deckDz) : st.slideYaw;
        const yaw = lerpAngle(moveYaw, st.slideYaw, smoothU);
        playerController.updatePlaygroundWalkOrClimb(
          clampedDt,
          px,
          py,
          pz,
          yaw,
          'Walking',
          1.05,
          false,
        );
        if (u >= 1) {
          st.phase = 'slide_down';
          st.phaseTimer = 0;
          st.slideU = 0;
          st.slideVelU = 0.34;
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

        // 重力加速＋加速ブースト＋終端ランアウト減速
        const gravU = (2.15 + boostInput * 0.95) / Math.max(1.5, st.chuteLenHoriz);
        if (st.slideU < 0.84) {
          st.slideVelU = Math.min(1.55 + boostInput * 0.38, st.slideVelU + gravU * clampedDt);
        } else {
          st.slideVelU = Math.max(0.45, st.slideVelU - 1.8 * clampedDt);
        }
        st.slideU = Math.min(1, st.slideU + st.slideVelU * clampedDt);

        const u = st.slideU;
        const px = sl.slideStartWorld.x + (sl.slideEndWorld.x - sl.slideStartWorld.x) * u;
        const pz = sl.slideStartWorld.z + (sl.slideEndWorld.z - sl.slideStartWorld.z) * u;
        // 滑らかな S 字斜路プロファイル（入口で緩やかに落ち始め、出口で水平フレア）
        const dropFrac = smoothSlideDropProfile(u);
        const py =
          sl.slideStartWorld.y -
          st.chuteHeight * dropFrac +
          0.08 * (1 - u);

        // 斜面角度に合わせて体をわずかに傾斜（終端で水平へ戻す）
        const slopeGrad = smoothSlideDropDerivative(u);
        const slopeRad = Math.atan2(st.chuteHeight * slopeGrad, st.chuteLenHoriz);
        const chutePitch = clamp(slopeRad * 0.48, 0, 0.36);

        playerController.updatePlaygroundSlideDown(
          clampedDt,
          px,
          Math.max(0.02, py),
          pz,
          st.slideYaw,
          chutePitch,
          boostInput,
          Math.min(1, st.slideVelU / 1.45),
        );

        if (st.slideU >= 1) {
          st.phase = 'slide_land';
          st.phaseTimer = 0;
          st.phaseDuration = 0.38;
          st.landSoundPlayed = false;
          this.activePhase = 'slide_land';
        }
      } else if (st.phase === 'slide_land') {
        st.phaseTimer += clampedDt;
        const u = Math.min(1, st.phaseTimer / st.phaseDuration);
        if (!st.landSoundPlayed && u >= 0.35) {
          st.landSoundPlayed = true;
          audio?.onSlideLand?.(3.2);
        }
        const smoothU = u * u * (3 - 2 * u);
        const px = sl.slideEndWorld.x + (st.landTargetX - sl.slideEndWorld.x) * smoothU;
        const pz = sl.slideEndWorld.z + (st.landTargetZ - sl.slideEndWorld.z) * smoothU;
        const groundY = Math.max(0, collisionWorld.getGroundHeight(px, pz));
        // 終端から地面への軽いホップ着地
        const hopY = 4 * u * (1 - u) * 0.14;
        playerController.updatePlaygroundWalkOrClimb(
          clampedDt,
          px,
          groundY + hopY,
          pz,
          st.slideYaw,
          u < 0.55 ? 'Walking' : 'Idle',
          1.0,
          false,
        );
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
      out.focusY = playerPos.y + 1.05;
      out.focusZ = playerPos.z;
      out.preferredYaw =
        this.slideState.phase === 'slide_down' || this.slideState.phase === 'slide_land'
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
    swing.swingPivot.updateMatrixWorld();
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
    this.tmpVecA.copy(sw.seatLocalInPivot).applyMatrix4(swing.swingPivot.matrixWorld);
    // 前方スイング (+angle) 時はロープ傾斜に合わせてわずかに後傾 (-angle * 0.82)
    const swingPitchRad = -sw.angle * 0.82;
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
    h.pivot.updateMatrixWorld();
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

/** すべり台斜路の滑らかな高さ降下率（入口で緩やかに落ち始め、終端で水平フレア） */
function smoothSlideDropProfile(u: number): number {
  const t = clamp(u, 0, 1);
  // smoothstep(t) と線形 t のブレンドで自然な滑り台曲面を表現
  const ss = t * t * (3 - 2 * t);
  return ss * 0.68 + t * 0.32;
}

function smoothSlideDropDerivative(u: number): number {
  const t = clamp(u, 0, 1);
  return 6 * t * (1 - t) * 0.68 + 0.32;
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

function lerpAngle(a: number, b: number, t: number): number {
  return normalizeAngle(a + normalizeAngle(b - a) * clamp(t, 0, 1));
}
