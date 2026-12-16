import * as THREE from 'three';
import type { InputSnapshot } from '../input/inputManager';
import type { BicycleRideState } from '../vehicle/vehicleController';
import { BicycleRiderPoseController } from './bicycleRiderPose';
import {
  createNormalizedBoneLookup,
  type LoadedPlayerModel,
} from './playerModel';
import { PlaygroundPoseController } from './playgroundPose';

export type PlayerLocomotionState = 'idle' | 'walk' | 'run' | 'jump' | 'fall';

export interface PlayerTelemetry {
  state: PlayerLocomotionState;
  animationName: string;
  speed: number;
  isGrounded: boolean;
  position: { x: number; y: number; z: number };
}

export interface GroundCollisionProvider {
  /** 指定 (x, z) 座標における地面の高さ Y を返す（2階建て対応のため現在高さ currentY を任意指定可） */
  getGroundHeight: (x: number, z: number, currentY?: number) => number;
  /** 移動可能領域の半径（m、worldBounds 未指定時のフォールバック） */
  worldHalfExtent: number;
  /** 非対称ワールド移動可能境界（PHASE 5-G3a 西側拡張エリア対応） */
  worldBounds?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  /** 建物・車両等の水平押し出し衝突解決（任意） */
  resolveHorizontalCollision?: (
    x: number,
    y: number,
    z: number,
    radius: number,
    playerHeight: number,
  ) => { x: number; z: number; collided: boolean };
}

const PLAYER_COLLISION_RADIUS = 0.38; // m
const WALK_SPEED = 1.85; // m/s
const RUN_SPEED = 4.8; // m/s
const ACCELERATION = 14.0; // m/s^2
const DECELERATION = 16.0; // m/s^2
const TURN_SPEED = 11.0; // rad/s
const GRAVITY = -18.0; // m/s^2
const JUMP_VELOCITY = 6.2; // m/s

const IDLE_SPEED_THRESHOLD = 0.15;
const RUN_SPEED_THRESHOLD = 3.0;
const CROSS_FADE_DURATION = 0.22;
const COYOTE_TIME = 0.12; // 秒: 接地判定の微小な猶予時間
const STEP_OFFSET = 0.36; // m: 歩道縁石(0.12〜0.20m)および住宅外階段スロープの下り走行を接地維持のまま滑らかに吸収する最大高さ

// FIX-BENCH-HEAD: ベンチ着座時の首・頭ボーンの安全な角度制限（正面基準：左右 ±45°、上下 ±20° 以内）
const BENCH_HEAD_MAX_YAW_RAD = THREE.MathUtils.degToRad(45);
const BENCH_HEAD_MAX_PITCH_RAD = THREE.MathUtils.degToRad(20);
const BENCH_HEAD_MAX_ROLL_RAD = THREE.MathUtils.degToRad(10);
const BENCH_HEAD_LOOK_YAW_AMP = THREE.MathUtils.degToRad(14);
const BENCH_HEAD_LOOK_PITCH_AMP = THREE.MathUtils.degToRad(3.5);
const BENCH_HEAD_RAMP_SEC = 0.35;

/**
 * 1-C: 徒歩移動・加減速・Idle/Walk/Run/Jump スムーズ切替・基本地面衝突を管理する独立モジュール。
 */
export class PlayerController {
  private readonly player: LoadedPlayerModel;
  private readonly ground: GroundCollisionProvider;

  private readonly velocity = new THREE.Vector3();
  private readonly desiredVelocity = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();

  private yaw = 0; // +Z 正面向き
  private verticalVelocity = 0;
  private isGrounded = true;
  private coyoteTimer = COYOTE_TIME;
  private airborneTime = 0;
  private isJumping = false;
  private state: PlayerLocomotionState = 'idle';
  private activeAction: THREE.AnimationAction | null = null;
  private activeClipName = 'None';
  private pendingLandingSpeed = 0;
  private ejectStunTimer = 0;

  // PHASE 5-C2: 連行シネマティック用の頭下げ・後ろ手ボーンキャッシュ＆スクラッチ（ゼロアロケーション）
  private readonly escortSpine2: THREE.Object3D | null;
  private readonly escortNeck: THREE.Object3D | null;
  private readonly escortHead: THREE.Object3D | null;
  private readonly escortLeftArm: THREE.Object3D | null;
  private readonly escortLeftForeArm: THREE.Object3D | null;
  private readonly escortRightArm: THREE.Object3D | null;
  private readonly escortRightForeArm: THREE.Object3D | null;
  private readonly escortTargetQuatL = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(1.16, 0.08, -0.44, 'XYZ'),
  );
  private readonly escortTargetQuatLFore = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(-0.34, 0.16, -1.04, 'XYZ'),
  );
  private readonly escortTargetQuatR = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(1.16, -0.08, 0.44, 'XYZ'),
  );
  private readonly escortTargetQuatRFore = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(-0.34, -0.16, 1.04, 'XYZ'),
  );
  private readonly escortDeltaQuat = new THREE.Quaternion();
  private readonly escortDeltaEuler = new THREE.Euler(0, 0, 0, 'XYZ');

  // PHASE 5-F3b: 自転車のリアル乗車姿勢・2関節IKペダリング・停止片足つき制御モジュール
  private readonly bicyclePose: BicycleRiderPoseController;
  // PHASE 5-F3c-2 / 5-F3c-FIX1 / 5-FIX5c: さくら中央公園の遊具プレイ専用姿勢制御モジュール＆ゼロアロケーション変換バッファ
  private readonly playgroundPose: PlaygroundPoseController;
  private readonly playgroundRootInvMat = new THREE.Matrix4();
  private readonly swingLeftGripLocal = new THREE.Vector3();
  private readonly swingRightGripLocal = new THREE.Vector3();
  private readonly swingLeftAxisLocal = new THREE.Vector3(1, 0, 0);
  private readonly swingRightAxisLocal = new THREE.Vector3(-1, 0, 0);
  private readonly springLeftHandleLocal = new THREE.Vector3();
  private readonly springRightHandleLocal = new THREE.Vector3();
  private readonly springLeftFootLocal = new THREE.Vector3();
  private readonly springRightFootLocal = new THREE.Vector3();

  // PHASE 5-F2: 自販機ドリンクバフ倍率 & ベンチ休憩着座経過時間
  private speedMultiplier = 1.0;
  private benchSitTimeSec = 0;
  // FIX-BENCH-HEAD: ベンチ着座時の首・頭ボーン正面基準レスト回転＆絶対姿勢適用スクラッチ（ゼロアロケーション）
  private readonly benchNeckRestQuat = new THREE.Quaternion();
  private readonly benchHeadRestQuat = new THREE.Quaternion();
  private readonly benchLookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly benchLookQuat = new THREE.Quaternion();

  constructor(
    player: LoadedPlayerModel,
    ground: GroundCollisionProvider = {
      getGroundHeight: () => 0,
      worldHalfExtent: 48,
    },
  ) {
    this.player = player;
    this.ground = ground;

    // PHASE 5-FIX5a: GLTFLoader のコロン除去に対応した正規化検索で連行・ベンチ見回しボーンを取得
    const bones = createNormalizedBoneLookup(this.player.model);
    this.escortSpine2 = bones.find('Spine2');
    this.escortNeck = bones.find('Neck');
    this.escortHead = bones.find('Head');
    this.escortLeftArm = bones.find('LeftArm');
    this.escortLeftForeArm = bones.find('LeftForeArm');
    this.escortRightArm = bones.find('RightArm');
    this.escortRightForeArm = bones.find('RightForeArm');

    // FIX-BENCH-HEAD: アニメーション未再生の正面レスト回転を凍結参照し、ベンチ着座時の累積回転を根絶
    const neckRest = this.player.restSnapshot.bones.get('neck');
    if (neckRest) {
      this.benchNeckRestQuat.copy(neckRest.restLocalQ).normalize();
    }
    const headRest = this.player.restSnapshot.bones.get('head');
    if (headRest) {
      this.benchHeadRestQuat.copy(headRest.restLocalQ).normalize();
    }

    this.bicyclePose = new BicycleRiderPoseController(this.player.model);
    this.playgroundPose = new PlaygroundPoseController(this.player.model);

    const initialY = this.ground.getGroundHeight(0, 0);
    this.player.root.position.set(0, initialY, 0);
    this.player.root.rotation.set(0, this.yaw, 0);

    // 初期モーションを Idle で開始
    this.transitionToClip('Idle', true, 0.0);
  }

  /** プレイヤーの現在ワールド座標を取得 */
  public getPosition(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.player.root.position);
  }

  /** プレイヤーの現在向き (Y軸回転ラジアン、0=+Z) を取得 */
  public getYaw(): number {
    return this.yaw;
  }

  /** 現在の水平移動速度 (m/s) を取得（ゼロアロケーション） */
  public getHorizontalSpeed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  /** 現在の接地状態を取得 */
  public getIsGrounded(): boolean {
    return this.isGrounded;
  }

  /** 現在の移動ステートを取得 */
  public getLocomotionState(): PlayerLocomotionState {
    return this.state;
  }

  /** 直近フレームのジャンプ着地速度 (m/s) を取得してリセット */
  public consumeLandingSpeed(): number {
    const val = this.pendingLandingSpeed;
    this.pendingLandingSpeed = 0;
    return val;
  }

  /** 乗車・降車時のプレイヤー表示切替 */
  public setVisible(visible: boolean): void {
    this.player.root.visible = visible;
    if (!visible) {
      this.velocity.set(0, 0, 0);
      this.verticalVelocity = 0;
      this.pendingLandingSpeed = 0;
      this.ejectStunTimer = 0;
    }
  }

  /** バイク乗車時: プレイヤーを非表示にせず、シート位置へ跨がり姿勢でアタッチする */
  public enterBikeRide(
    anchor: THREE.Group,
    offsetY: number,
    offsetZ: number,
    forwardLeanRad: number,
    clipName = 'Driving',
  ): void {
    this.bicyclePose.reset();
    this.playgroundPose.reset();
    anchor.add(this.player.root);
    this.player.root.position.set(0, offsetY, offsetZ);
    this.player.root.rotation.order = 'XYZ';
    this.player.root.rotation.set(forwardLeanRad, 0, 0);
    this.player.root.scale.set(1, 1, 1);
    this.player.root.visible = true;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.pendingLandingSpeed = 0;
    this.ejectStunTimer = 0;
    this.isGrounded = true;
    this.isJumping = false;
    this.state = 'idle';

    const targetClip = this.player.actions.has(clipName) ? clipName : 'Idle';
    this.transitionToClip(targetClip, true, 0.12);
  }

  /**
   * PHASE 5-F3b: 自転車乗車時: player.root を riderAnchor (bodyGroup 空間) の原点へ一致させてアタッチし、
   * Driving クリップの指握り込み姿勢を維持したまま BicycleRiderPoseController で全身 IK 制御を行う。
   */
  public enterBicycleRide(anchor: THREE.Group, clipName = 'Driving'): void {
    this.bicyclePose.reset();
    this.playgroundPose.reset();
    anchor.add(this.player.root);
    this.player.root.position.set(0, 0, 0);
    this.player.root.rotation.order = 'XYZ';
    this.player.root.rotation.set(0, 0, 0);
    this.player.root.scale.set(1, 1, 1);
    this.player.root.visible = true;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.pendingLandingSpeed = 0;
    this.ejectStunTimer = 0;
    this.isGrounded = true;
    this.isJumping = false;
    this.state = 'idle';

    const targetClip = this.player.actions.has(clipName) ? clipName : 'Idle';
    this.transitionToClip(targetClip, true, 0.08);
  }

  /** バイク乗車中のアニメーションミキサーのみを更新 */
  public updateRidingAnimation(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.player.mixer.update(clampedDt);
  }

  /**
   * PHASE 5-F3b: 自転車運転中のリアルな乗車姿勢＆ペダリング制御。
   * AnimationMixer.update() 直後に 2関節解析 IK（左右脚→ペダル/地面、左右腕→ステアリング連動グリップ、
   * 上体・腰のペダリング微動・視線追従）を適用するため既存アニメに上書きされない（ゼロアロケーション）。
   */
  public updateBicycleRide(dt: number, state: BicycleRideState): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.player.mixer.update(clampedDt);
    this.bicyclePose.apply(state, clampedDt);
    this.player.root.updateMatrixWorld(true);
  }

  /** バイク・自転車降車時: ボーン・ルート姿勢・AnimationMixer を 100% 徒歩状態へ完全復元し降車位置へ再配置 */
  public exitBikeRide(
    sceneRoot: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    yaw: number,
  ): void {
    this.bicyclePose.reset();
    this.playgroundPose.reset();
    if (this.player.root.parent !== sceneRoot) {
      sceneRoot.add(this.player.root);
    }
    this.player.root.rotation.order = 'XYZ';
    this.player.root.rotation.set(0, 0, 0);
    this.teleportTo(x, y, z, yaw);
    this.player.root.visible = true;
  }

  /**
   * 5-B: 車両爆発時の自動緊急脱出（非グロテスクな衝撃吹き飛び・安全着地演出）。
   */
  public triggerEmergencyEject(
    sceneRoot: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    yaw: number,
    dirX: number,
    dirZ: number,
  ): void {
    this.bicyclePose.reset();
    this.playgroundPose.reset();
    if (this.player.root.parent !== sceneRoot) {
      sceneRoot.add(this.player.root);
    }
    this.player.root.visible = true;
    this.yaw = normalizeAngle(yaw);
    this.player.root.position.set(x, y + 0.35, z);
    this.player.root.rotation.order = 'XYZ';
    this.player.root.rotation.set(0, this.yaw, 0);

    const len = Math.hypot(dirX, dirZ);
    const nx = len > 1e-4 ? dirX / len : Math.sin(this.yaw);
    const nz = len > 1e-4 ? dirZ / len : Math.cos(this.yaw);
    this.velocity.set(nx * 4.6, 0, nz * 4.6);
    this.verticalVelocity = 4.4;
    this.isGrounded = false;
    this.isJumping = false;
    this.coyoteTimer = 0;
    this.airborneTime = COYOTE_TIME;
    this.ejectStunTimer = 0.55;
    this.state = 'fall';
    this.transitionToClip('FallingToLanding', false, 0.06);
  }

  /** 降車時等にプレイヤーを指定位置・向き・正規骨格姿勢へ安全に再配置する */
  public teleportTo(x: number, y: number, z: number, yaw?: number): void {
    this.bicyclePose.reset();
    this.playgroundPose.reset();
    this.benchSitTimeSec = 0;
    this.resetBenchHeadPose();
    this.player.root.position.set(x, y, z);
    this.player.root.scale.set(1, 1, 1);
    this.player.root.rotation.order = 'XYZ';
    if (yaw !== undefined) {
      this.yaw = normalizeAngle(yaw);
      this.player.root.rotation.set(0, this.yaw, 0);
    } else {
      this.player.root.rotation.set(0, this.yaw, 0);
    }
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.isGrounded = true;
    this.isJumping = false;
    this.coyoteTimer = COYOTE_TIME;
    this.airborneTime = 0;
    this.ejectStunTimer = 0;
    this.state = 'idle';
    this.transitionToClip('Idle', true, 0.0);
    if (this.activeAction) {
      this.activeAction.timeScale = 1.0;
    }
    // 降車・ワープ・ベンチ起立直後の同一フレームで全83ボーンへ正規 Idle 姿勢を即時反映
    this.player.mixer.update(0);
    this.player.root.updateMatrixWorld(true);
  }

  /**
   * PHASE 5-C2: 逮捕・連行シネマティック専用ポーズ更新。
   * - 指定座標・向きへ配置して Walking / Idle アニメーションを再生しつつ、
   *   ミキサー更新直後に「頭を下げて両手を後ろに組む」連行姿勢をボーンへ滑らかに適用する。
   * - シネマティック終了時は本メソッドを呼ばず通常 update / teleportTo へ戻すだけで
   *   AnimationMixer が即座に正規姿勢へ復元するため副作用が残らない。
   */
  public setCinematicEscortPose(
    sceneRoot: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    yaw: number,
    clipName: 'Idle' | 'Walking',
    timeScale: number,
    dt: number,
    cuffedBlend01: number,
    duckTiltRad = 0,
  ): void {
    if (this.player.root.parent !== sceneRoot) {
      sceneRoot.add(this.player.root);
    }
    this.player.root.visible = true;
    this.yaw = normalizeAngle(yaw);
    this.player.root.position.set(x, y, z);
    this.player.root.rotation.order = 'YXZ';
    this.player.root.rotation.set(duckTiltRad, this.yaw, 0);
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.isGrounded = true;
    this.isJumping = false;
    this.state = clipName === 'Walking' ? 'walk' : 'idle';

    const resolvedClip = this.player.actions.has(clipName) ? clipName : 'Idle';
    this.transitionToClip(resolvedClip, true, 0.16);
    if (this.activeAction) {
      this.activeAction.timeScale = timeScale;
    }

    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.player.mixer.update(clampedDt);

    const blend = Math.max(0, Math.min(1, cuffedBlend01));
    if (blend > 0.001) {
      // うつむき姿勢（背中上部・首・頭を自然に前屈）
      if (this.escortSpine2) {
        this.escortDeltaEuler.set(0.15 * blend + duckTiltRad * 0.35, 0, 0);
        this.escortDeltaQuat.setFromEuler(this.escortDeltaEuler);
        this.escortSpine2.quaternion.multiply(this.escortDeltaQuat);
      }
      if (this.escortNeck) {
        this.escortDeltaEuler.set(0.24 * blend, 0, 0);
        this.escortDeltaQuat.setFromEuler(this.escortDeltaEuler);
        this.escortNeck.quaternion.multiply(this.escortDeltaQuat);
      }
      if (this.escortHead) {
        this.escortDeltaEuler.set(0.28 * blend, 0, 0);
        this.escortDeltaQuat.setFromEuler(this.escortDeltaEuler);
        this.escortHead.quaternion.multiply(this.escortDeltaQuat);
      }

      // 両腕を背後へ回して後ろ手に組む姿勢へ滑らかにブレンド
      if (this.escortLeftArm) {
        this.escortLeftArm.quaternion.slerp(this.escortTargetQuatL, blend);
      }
      if (this.escortLeftForeArm) {
        this.escortLeftForeArm.quaternion.slerp(
          this.escortTargetQuatLFore,
          blend,
        );
      }
      if (this.escortRightArm) {
        this.escortRightArm.quaternion.slerp(this.escortTargetQuatR, blend);
      }
      if (this.escortRightForeArm) {
        this.escortRightForeArm.quaternion.slerp(
          this.escortTargetQuatRFore,
          blend,
        );
      }
      this.player.root.updateMatrixWorld(true);
    }
  }

  /** PHASE 5-F2: 自販機ドリンクバフ等による徒歩・ダッシュ速度倍率を設定 */
  public setSpeedMultiplier(mult: number): void {
    this.speedMultiplier = Math.max(0.5, Math.min(1.6, mult));
  }

  /** PHASE 5-F2 / FIX-BENCH-HEAD: 公園・駅前広場のベンチへ着座する（Mixamo Sitting クリップを着座後半からスムーズ再生） */
  public enterBenchSit(x: number, y: number, z: number, yaw: number): void {
    this.bicyclePose.reset();
    this.playgroundPose.reset();
    this.yaw = normalizeAngle(yaw);
    this.player.root.position.set(x, y, z);
    this.player.root.rotation.order = 'XYZ';
    this.player.root.rotation.set(0, this.yaw, 0);
    this.player.root.visible = true;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.isGrounded = true;
    this.isJumping = false;
    this.state = 'idle';
    this.benchSitTimeSec = 0;

    const sitClip = this.player.actions.has('Sitting')
      ? 'Sitting'
      : this.player.actions.has('Driving')
        ? 'Driving'
        : 'Idle';
    this.transitionToClip(sitClip, sitClip !== 'Sitting', 0.14);
    if (this.activeAction && sitClip === 'Sitting') {
      // 立ち姿勢から腰を下ろす終盤フェーズをテンポよく再生し座面へ静止ホールド
      this.activeAction.time = 1.65;
      this.activeAction.timeScale = 1.65;
    }
    // 着座直後の1フレーム目から首・頭ボーンを正面基準の安全な範囲へ確定
    this.player.mixer.update(0);
    this.applyBenchHeadPose(0);
  }

  /**
   * PHASE 5-F2 / FIX-BENCH-HEAD: ベンチ着座中のアニメーション更新＋正面基準クランプ付き穏やかな周囲見回し（ゼロアロケーション）。
   * - `Sitting` クリップは LoopOnce + clampWhenFinished で終端到達後に停止するため、
   *   前フレームのボーン回転へ `multiply` を累積させると首が垂れて 360° 回転し続ける。
   * - 不変の正面レスト回転（`benchNeckRestQuat` / `benchHeadRestQuat`）から毎フレーム絶対角を算出・クランプして上書きすることで根治する。
   */
  public updateBenchSit(dt: number): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.benchSitTimeSec += clampedDt;
    this.player.mixer.update(clampedDt);
    this.applyBenchHeadPose(this.benchSitTimeSec);
  }

  /** FIX-BENCH-HEAD: ベンチ着座時の首・頭ボーンを正面レスト基準の絶対回転へ安全クランプ適用（左右±45°・上下±20°以内） */
  private applyBenchHeadPose(elapsedSec: number): void {
    if (!this.escortNeck && !this.escortHead) return;

    const rampT = Math.min(1, Math.max(0, elapsedSec / BENCH_HEAD_RAMP_SEC));
    const smoothRamp = rampT * rampT * (3 - 2 * rampT);

    const clampedYaw = THREE.MathUtils.clamp(
      Math.sin(elapsedSec * 0.42) * BENCH_HEAD_LOOK_YAW_AMP * smoothRamp,
      -BENCH_HEAD_MAX_YAW_RAD,
      BENCH_HEAD_MAX_YAW_RAD,
    );
    const clampedPitch = THREE.MathUtils.clamp(
      Math.sin(elapsedSec * 0.28 + 0.8) * BENCH_HEAD_LOOK_PITCH_AMP * smoothRamp,
      -BENCH_HEAD_MAX_PITCH_RAD,
      BENCH_HEAD_MAX_PITCH_RAD,
    );
    const clampedRoll = THREE.MathUtils.clamp(
      0,
      -BENCH_HEAD_MAX_ROLL_RAD,
      BENCH_HEAD_MAX_ROLL_RAD,
    );

    if (this.escortNeck) {
      this.benchLookEuler.set(
        clampedPitch * 0.35,
        clampedYaw * 0.35,
        clampedRoll * 0.35,
        'YXZ',
      );
      this.benchLookQuat.setFromEuler(this.benchLookEuler);
      this.escortNeck.quaternion
        .copy(this.benchNeckRestQuat)
        .multiply(this.benchLookQuat);
    }

    if (this.escortHead) {
      this.benchLookEuler.set(
        clampedPitch * 0.65,
        clampedYaw * 0.65,
        clampedRoll * 0.65,
        'YXZ',
      );
      this.benchLookQuat.setFromEuler(this.benchLookEuler);
      this.escortHead.quaternion
        .copy(this.benchHeadRestQuat)
        .multiply(this.benchLookQuat);
    }

    this.player.root.updateMatrixWorld(true);
  }

  /** FIX-BENCH-HEAD: ベンチ起立・ワープ時に首・頭ボーンを正面レスト姿勢へ確実に復元 */
  private resetBenchHeadPose(): void {
    if (this.escortNeck) {
      this.escortNeck.quaternion.copy(this.benchNeckRestQuat);
    }
    if (this.escortHead) {
      this.escortHead.quaternion.copy(this.benchHeadRestQuat);
    }
  }

  /** PHASE 5-F3c-2: 公園遊具プレイモードへ遷移する */
  public enterPlaygroundMode(clipName = 'Driving'): void {
    this.bicyclePose.reset();
    this.playgroundPose.reset();
    this.player.root.visible = true;
    this.player.root.scale.set(1, 1, 1);
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.pendingLandingSpeed = 0;
    this.ejectStunTimer = 0;
    this.isGrounded = true;
    this.isJumping = false;
    this.state = 'idle';

    const targetClip = this.player.actions.has(clipName) ? clipName : 'Idle';
    this.transitionToClip(targetClip, true, 0.1);
  }

  /** PHASE 5-F3c-2 / 5-F3c-FIX1: バスケットブランコ乗車＆こぎフレーム更新（ゼロアロケーション・実ロープ完全同期） */
  public updatePlaygroundSwing(
    dt: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    swingPitchRad: number,
    swingAngleRad: number,
    swingVelRadSec: number,
    pumpSignal: number,
    leftGripWorld?: THREE.Vector3,
    rightGripWorld?: THREE.Vector3,
    leftRopeAxisWorld?: THREE.Vector3,
    rightRopeAxisWorld?: THREE.Vector3,
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.yaw = normalizeAngle(yaw);
    this.player.root.position.set(x, y, z);
    this.player.root.rotation.order = 'YXZ';
    this.player.root.rotation.set(swingPitchRad, this.yaw, 0);
    this.player.root.updateMatrixWorld(true);
    this.state = 'idle';

    const clip = this.player.actions.has('Driving') ? 'Driving' : 'Idle';
    this.transitionToClip(clip, true, 0.12);
    if (this.activeAction) {
      this.activeAction.timeScale = 0.7;
    }
    this.player.mixer.update(clampedDt);

    if (leftGripWorld && rightGripWorld) {
      this.playgroundRootInvMat.copy(this.player.root.matrixWorld).invert();
      this.swingLeftGripLocal
        .copy(leftGripWorld)
        .applyMatrix4(this.playgroundRootInvMat);
      this.swingRightGripLocal
        .copy(rightGripWorld)
        .applyMatrix4(this.playgroundRootInvMat);
      if (leftRopeAxisWorld && leftRopeAxisWorld.lengthSq() > 1e-6) {
        this.swingLeftAxisLocal
          .copy(leftRopeAxisWorld)
          .transformDirection(this.playgroundRootInvMat);
      } else {
        this.swingLeftAxisLocal.set(0.94, 0, -0.34).normalize();
      }
      if (rightRopeAxisWorld && rightRopeAxisWorld.lengthSq() > 1e-6) {
        this.swingRightAxisLocal
          .copy(rightRopeAxisWorld)
          .transformDirection(this.playgroundRootInvMat);
      } else {
        this.swingRightAxisLocal.set(-0.94, 0, -0.34).normalize();
      }
      this.playgroundPose.applySwingPose(
        swingAngleRad,
        swingVelRadSec,
        pumpSignal,
        this.swingLeftGripLocal,
        this.swingRightGripLocal,
        this.swingLeftAxisLocal,
        this.swingRightAxisLocal,
      );
    } else {
      this.playgroundPose.applySwingPose(swingAngleRad, swingVelRadSec, pumpSignal);
    }
    this.player.root.updateMatrixWorld(true);
  }

  /** PHASE 5-F3c-2: すべり台の階段接近・昇り・踊り場移動・着地立ち上がり更新（ゼロアロケーション） */
  public updatePlaygroundWalkOrClimb(
    dt: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    clipName: 'Walking' | 'RunningUpStairs' | 'Idle',
    timeScale: number,
    stabilizeStairsHips: boolean,
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.yaw = normalizeAngle(yaw);
    this.player.root.position.set(x, y, z);
    this.player.root.rotation.order = 'XYZ';
    this.player.root.rotation.set(0, this.yaw, 0);
    this.state = clipName === 'Idle' ? 'idle' : 'walk';

    const resolvedClip = this.player.actions.has(clipName)
      ? clipName
      : clipName === 'RunningUpStairs' && this.player.actions.has('Walking')
        ? 'Walking'
        : 'Idle';
    this.transitionToClip(resolvedClip, true, 0.12);
    if (this.activeAction) {
      this.activeAction.timeScale = timeScale;
    }
    this.player.mixer.update(clampedDt);
    if (stabilizeStairsHips && resolvedClip === 'RunningUpStairs') {
      this.playgroundPose.applySlideClimbPose();
    }
    this.player.root.updateMatrixWorld(true);
  }

  /** PHASE 5-F3c-2 / 5-F3c-FIX1 / 5-FIX5a: すべり台着座補間・滑走・着地立ち上がりポーズ更新（ゼロアロケーション） */
  public updatePlaygroundSlideDown(
    dt: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    chutePitchRad: number,
    boost01: number,
    speedNorm: number,
    sitBlend = 1,
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.yaw = normalizeAngle(yaw);
    this.player.root.position.set(x, y, z);
    this.player.root.rotation.order = 'YXZ';
    this.player.root.rotation.set(chutePitchRad, this.yaw, 0);
    this.state = 'idle';

    // 立位⇔座位の全身ボーン補間をシームレスに行うため Idle を基準ポーズとし、直後に座位IKを上書き適用
    this.transitionToClip('Idle', true, 0.1);
    if (this.activeAction) {
      this.activeAction.timeScale = 0.65;
    }
    this.player.mixer.update(clampedDt);
    this.playgroundPose.applySlideDownPose(boost01, speedNorm, chutePitchRad, sitBlend);
    this.player.root.updateMatrixWorld(true);
  }

  /** PHASE 5-F3c-2 / 5-FIX5c: スプリング木馬乗車＆ゆらし更新（ゼロアロケーション・実ハンドル＆足置き完全同期） */
  public updatePlaygroundSpringRider(
    dt: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    rockAngleRad: number,
    rockVelRadSec: number,
    sideSwayRad: number,
    pumpSignal: number,
    leftHandleWorld?: THREE.Vector3,
    rightHandleWorld?: THREE.Vector3,
    leftFootWorld?: THREE.Vector3,
    rightFootWorld?: THREE.Vector3,
    saddleHalfWidth = 0.14,
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.yaw = normalizeAngle(yaw);
    this.player.root.position.set(x, y, z);
    this.player.root.rotation.order = 'YXZ';
    this.player.root.rotation.set(rockAngleRad, this.yaw, sideSwayRad);
    this.player.root.updateMatrixWorld(true);
    this.state = 'idle';

    const clip = this.player.actions.has('Driving') ? 'Driving' : 'Idle';
    this.transitionToClip(clip, true, 0.1);
    if (this.activeAction) {
      this.activeAction.timeScale = 0.65;
    }
    this.player.mixer.update(clampedDt);

    if (leftHandleWorld && rightHandleWorld) {
      this.playgroundRootInvMat.copy(this.player.root.matrixWorld).invert();
      this.springLeftHandleLocal
        .copy(leftHandleWorld)
        .applyMatrix4(this.playgroundRootInvMat);
      this.springRightHandleLocal
        .copy(rightHandleWorld)
        .applyMatrix4(this.playgroundRootInvMat);

      let leftFootArg: THREE.Vector3 | undefined;
      let rightFootArg: THREE.Vector3 | undefined;
      if (leftFootWorld && rightFootWorld) {
        this.springLeftFootLocal
          .copy(leftFootWorld)
          .applyMatrix4(this.playgroundRootInvMat);
        this.springRightFootLocal
          .copy(rightFootWorld)
          .applyMatrix4(this.playgroundRootInvMat);
        leftFootArg = this.springLeftFootLocal;
        rightFootArg = this.springRightFootLocal;
      }

      this.playgroundPose.applySpringRiderPose(
        rockAngleRad,
        rockVelRadSec,
        sideSwayRad,
        pumpSignal,
        this.springLeftHandleLocal,
        this.springRightHandleLocal,
        leftFootArg,
        rightFootArg,
        saddleHalfWidth,
      );
    } else {
      this.playgroundPose.applySpringRiderPose(
        rockAngleRad,
        rockVelRadSec,
        sideSwayRad,
        pumpSignal,
        undefined,
        undefined,
        undefined,
        undefined,
        saddleHalfWidth,
      );
    }
    this.player.root.updateMatrixWorld(true);
  }

  /** PHASE 5-F3c-2: 公園遊具プレイ終了時、全83ボーン・位置・回転・AnimationMixer を徒歩状態へ 100% 即時完全復元 */
  public exitPlaygroundMode(x: number, y: number, z: number, yaw: number): void {
    this.playgroundPose.reset();
    this.bicyclePose.reset();
    this.teleportTo(x, y, z, yaw);
    this.player.root.visible = true;
  }

  /** 現在の状態スナップショットを取得 */
  public getTelemetry(): PlayerTelemetry {
    const pos = this.player.root.position;
    return {
      state: this.state,
      animationName: this.activeClipName,
      speed: Math.hypot(this.velocity.x, this.velocity.z),
      isGrounded: this.isGrounded,
      position: {
        x: pos.x,
        y: pos.y,
        z: pos.z,
      },
    };
  }

  /**
   * 毎フレーム更新
   * @param dt 経過時間（秒）
   * @param input 統合入力スナップショット
   * @param cameraYaw カメラの水平角度（+Z 向きが 0）
   */
  public update(dt: number, input: InputSnapshot, cameraYaw: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.ejectStunTimer > 0) {
      this.ejectStunTimer = Math.max(0, this.ejectStunTimer - clampedDt);
    }
    const isStunned = this.ejectStunTimer > 0;

    // カメラ基準の水平前方・右方向ベクトル（右手系 Y-up）
    this.forward.set(Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
    this.right.set(-Math.cos(cameraYaw), 0, Math.sin(cameraYaw));

    const inputMag = isStunned
      ? 0
      : Math.min(1, Math.hypot(input.moveX, input.moveY));
    const maxSpeed = (input.sprint ? RUN_SPEED : WALK_SPEED) * this.speedMultiplier;

    if (inputMag > 0.02) {
      this.desiredVelocity
        .set(0, 0, 0)
        .addScaledVector(this.right, input.moveX)
        .addScaledVector(this.forward, input.moveY);

      const dirLen = this.desiredVelocity.length();
      if (dirLen > 0.0001) {
        this.desiredVelocity.multiplyScalar((maxSpeed * inputMag) / dirLen);
      }
    } else {
      this.desiredVelocity.set(0, 0, 0);
    }

    // 加減速補間（緊急脱出直後は緩やかな減衰で吹き飛び感を見せる）
    const accelRate = isStunned
      ? 3.2
      : inputMag > 0.02
        ? ACCELERATION
        : DECELERATION;
    const blend = 1 - Math.exp(-accelRate * clampedDt);
    this.velocity.x += (this.desiredVelocity.x - this.velocity.x) * blend;
    this.velocity.z += (this.desiredVelocity.z - this.velocity.z) * blend;

    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizontalSpeed < 0.02 && inputMag <= 0.02) {
      this.velocity.x = 0;
      this.velocity.z = 0;
    }

    // 進行方向へスムーズに旋回（+Z がモデル正面）
    if (horizontalSpeed > 0.08 && !isStunned) {
      const targetYaw = Math.atan2(this.velocity.x, this.velocity.z);
      const deltaAngle = normalizeAngle(targetYaw - this.yaw);
      const maxStep = TURN_SPEED * clampedDt;
      if (Math.abs(deltaAngle) <= maxStep) {
        this.yaw = targetYaw;
      } else {
        this.yaw += Math.sign(deltaAngle) * maxStep;
      }
      this.yaw = normalizeAngle(this.yaw);
      this.player.root.rotation.y = this.yaw;
    }

    // ジャンプ入力（接地中またはコヨーテタイム内なら許可）
    const canJump = this.isGrounded || this.coyoteTimer > 0;
    if (input.jumpPressed && canJump) {
      this.verticalVelocity = JUMP_VELOCITY;
      this.isGrounded = false;
      this.isJumping = true;
      this.coyoteTimer = 0;
      this.airborneTime = COYOTE_TIME;
    }

    const wasGrounded = this.isGrounded;

    // 重力と位置更新
    if (!this.isGrounded) {
      this.verticalVelocity += GRAVITY * clampedDt;
    }

    const pos = this.player.root.position;
    pos.x += this.velocity.x * clampedDt;
    pos.z += this.velocity.z * clampedDt;
    pos.y += this.verticalVelocity * clampedDt;

    // 建物・車両・小物との水平押し出し衝突解決（壁ずり対応）
    if (this.ground.resolveHorizontalCollision) {
      const resolved = this.ground.resolveHorizontalCollision(
        pos.x,
        pos.y,
        pos.z,
        PLAYER_COLLISION_RADIUS,
        this.player.info.heightMeters || 1.7,
      );
      pos.x = resolved.x;
      pos.z = resolved.z;
    }

    // ワールド基本境界クランプ（西側新都心拡張境界に対応）
    const wb = this.ground.worldBounds;
    if (wb) {
      pos.x = Math.max(wb.minX, Math.min(wb.maxX, pos.x));
      pos.z = Math.max(wb.minZ, Math.min(wb.maxZ, pos.z));
    } else {
      const limit = this.ground.worldHalfExtent;
      pos.x = Math.max(-limit, Math.min(limit, pos.x));
      pos.z = Math.max(-limit, Math.min(limit, pos.z));
    }

    // 基本地面衝突判定（ステップオフセット 0.36m による段差吸収 + コヨーテタイム 0.12s + 2階建て高さ考慮）
    const groundY = this.ground.getGroundHeight(pos.x, pos.z, pos.y);
    const heightAboveGround = pos.y - groundY;

    if (this.verticalVelocity <= 0 && heightAboveGround <= 0) {
      if (!wasGrounded && (this.isJumping || this.airborneTime > 0.12)) {
        const landingSpeed = Math.abs(this.verticalVelocity);
        if (landingSpeed > 1.2) {
          this.pendingLandingSpeed = Math.max(
            this.pendingLandingSpeed,
            landingSpeed,
          );
        }
      }
      pos.y = groundY;
      this.verticalVelocity = 0;
      this.isGrounded = true;
      this.isJumping = false;
      this.coyoteTimer = COYOTE_TIME;
      this.airborneTime = 0;
    } else if (
      wasGrounded &&
      !this.isJumping &&
      this.verticalVelocity <= 0 &&
      heightAboveGround > 0 &&
      heightAboveGround <= STEP_OFFSET
    ) {
      // 歩道・車道境界などの低い下り段差（<= 0.2m）を接地維持のまま吸着吸収
      pos.y = groundY;
      this.verticalVelocity = 0;
      this.isGrounded = true;
      this.coyoteTimer = COYOTE_TIME;
      this.airborneTime = 0;
    } else if (heightAboveGround > 0.02 || this.verticalVelocity > 0) {
      this.isGrounded = false;
      this.coyoteTimer = Math.max(0, this.coyoteTimer - clampedDt);
      this.airborneTime += clampedDt;
    }

    // 移動速度・接地状態に応じたアニメーション状態遷移
    this.updateLocomotionAnimation(horizontalSpeed);
    this.player.mixer.update(clampedDt);
  }

  private updateLocomotionAnimation(horizontalSpeed: number): void {
    if (!this.isGrounded) {
      if (this.verticalVelocity > 0.1 || this.isJumping) {
        if (this.verticalVelocity > 0.1) {
          this.state = 'jump';
          this.transitionToClip('Jumping', false, 0.12);
        } else {
          this.state = 'fall';
          if (this.activeClipName !== 'Jumping') {
            this.transitionToClip('FallingToLanding', false, 0.15);
          }
        }
        return;
      }

      // 意図しない微小な段差・コライダー継ぎ目での一瞬の浮きはコヨーテタイム中なら落下モーションへ遷移させない
      if (this.airborneTime >= COYOTE_TIME) {
        this.state = 'fall';
        if (this.activeClipName !== 'Jumping') {
          this.transitionToClip('FallingToLanding', false, 0.15);
        }
        return;
      }
    }

    if (horizontalSpeed >= RUN_SPEED_THRESHOLD) {
      this.state = 'run';
      this.transitionToClip('Running', true, CROSS_FADE_DURATION);
      if (this.activeAction) {
        const ratio = horizontalSpeed / RUN_SPEED;
        this.activeAction.timeScale = Math.max(0.75, Math.min(1.25, ratio));
      }
    } else if (horizontalSpeed >= IDLE_SPEED_THRESHOLD) {
      this.state = 'walk';
      this.transitionToClip('Walking', true, CROSS_FADE_DURATION);
      if (this.activeAction) {
        const ratio = horizontalSpeed / WALK_SPEED;
        this.activeAction.timeScale = Math.max(0.65, Math.min(1.4, ratio));
      }
    } else {
      this.state = 'idle';
      this.transitionToClip('Idle', true, CROSS_FADE_DURATION);
      if (this.activeAction) {
        this.activeAction.timeScale = 1.0;
      }
    }
  }

  private transitionToClip(
    clipName: string,
    loop: boolean,
    fadeDuration: number,
  ): void {
    const nextAction = this.player.actions.get(clipName);
    if (!nextAction) return;
    if (this.activeAction === nextAction && this.activeClipName === clipName) {
      return;
    }

    nextAction.enabled = true;
    nextAction.setLoop(
      loop ? THREE.LoopRepeat : THREE.LoopOnce,
      loop ? Infinity : 1,
    );
    nextAction.clampWhenFinished = !loop;
    nextAction.timeScale = 1.0;
    nextAction.reset();

    if (this.activeAction && fadeDuration > 0) {
      nextAction.play();
      this.activeAction.crossFadeTo(nextAction, fadeDuration, false);
    } else {
      if (this.activeAction) {
        this.activeAction.stop();
      }
      nextAction.play();
    }

    this.activeAction = nextAction;
    this.activeClipName = clipName;
  }
}

function normalizeAngle(angle: number): number {
  let result = angle;
  while (result > Math.PI) result -= Math.PI * 2;
  while (result < -Math.PI) result += Math.PI * 2;
  return result;
}
