import * as THREE from 'three';
import type { VehicleCameraProfile } from '../vehicle/vehicleConfig';

export type CameraOcclusionRaycast = (
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  maxDistance: number,
  ignoreId?: string,
) => number | null;

export interface ThirdPersonCameraOptions {
  initialDistance?: number;
  minDistance?: number;
  maxDistance?: number;
  initialPitch?: number;
  minPitch?: number;
  maxPitch?: number;
  targetHeight?: number;
  lookSensitivity?: number;
  followSmoothing?: number;
  occlusionRaycast?: CameraOcclusionRaycast;
}

const CAMERA_WALL_MARGIN = 0.42; // 障害物表面から手前に確保する安全マージン (m)
const OCCLUSION_SHRINK_RATE = 26.0; // 遮蔽時は素早くカメラを引き寄せる
const OCCLUSION_EXPAND_RATE = 5.5; // 遮蔽解除後は滑らかに元の距離へ戻す

/**
 * 1-C / 2-B2 / 2-C: プレイヤー背後・運転車両背後からの三人称視点（TPS）追従カメラ。
 * 建物や壁が注視点とカメラの間に入った場合、障害物の手前まで自動でカメラ距離を縮めて視界遮蔽を防ぐ。
 */
export class ThirdPersonCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly minDistance: number;
  private readonly maxDistance: number;
  private readonly minPitch: number;
  private readonly maxPitch: number;
  private readonly targetHeight: number;
  private readonly lookSensitivity: number;
  private sensitivityMultiplier = 1.0;
  private readonly followSmoothing: number;
  private occlusionRaycast: CameraOcclusionRaycast | null;

  private yaw = 0; // 0 = プレイヤー背後(-Z)から前方(+Z)を見る
  private pitch: number;
  private readonly defaultPitch: number;
  private distance: number;
  private readonly defaultDistance: number;
  private currentActualDistance: number;

  private readonly currentTarget = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private readonly desiredPosition = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private readonly shakeTargetScratch = new THREE.Vector3();
  private initialized = false;
  private manualLookIdleTime = 99;

  // 5-UI1: タイトル専用ライブカメラ＆プレイ開始スムーズ遷移用（すべて事前確保・毎フレーム新規確保ゼロ）
  private titleOrbitTime = 0;
  private readonly titleCamPosScratch = new THREE.Vector3();
  private readonly titleCamTargetScratch = new THREE.Vector3();
  private readonly transitionFromPos = new THREE.Vector3();
  private readonly transitionFromTarget = new THREE.Vector3();
  private readonly transitionBlendPos = new THREE.Vector3();
  private readonly transitionBlendTarget = new THREE.Vector3();
  private transitionDurationSec = 0;
  private transitionElapsedSec = 0;

  // 5-B: 衝突・爆発時のカメラ衝撃シェイク
  private shakeIntensity = 0;
  private shakeDecayRate = 6.5;
  private shakeTime = 0;

  // 5-HOME1 / 5-HOME2: 自宅1F/2F・ガレージ室内判定中のカメラ距離自動引き寄せ＆天井貫通防止（ゼロアロケーション）
  private indoorActive = false;
  private indoorMaxDistance = 2.35;
  private indoorMaxCamY = 3.05;
  private currentIndoorMaxCamY = 3.05;
  private indoorBlend = 0;

  constructor(
    camera: THREE.PerspectiveCamera,
    options: ThirdPersonCameraOptions = {},
  ) {
    this.camera = camera;
    this.defaultDistance = options.initialDistance ?? 4.2;
    this.distance = this.defaultDistance;
    this.currentActualDistance = this.distance;
    this.minDistance = options.minDistance ?? 2.4;
    this.maxDistance = options.maxDistance ?? 7.5;
    this.defaultPitch = options.initialPitch ?? 0.24;
    this.pitch = this.defaultPitch;
    this.minPitch = options.minPitch ?? -0.18;
    this.maxPitch = options.maxPitch ?? 1.15;
    this.targetHeight = options.targetHeight ?? 1.42;
    this.lookSensitivity = options.lookSensitivity ?? 0.0052;
    this.followSmoothing = options.followSmoothing ?? 12.0;
    this.occlusionRaycast = options.occlusionRaycast ?? null;
  }

  /** カメラ遮蔽回避用レイキャスト関数を設定 */
  public setOcclusionRaycast(raycast: CameraOcclusionRaycast | null): void {
    this.occlusionRaycast = raycast;
  }

  /** PHASE 5-HOME1 / 5-HOME2: 室内1F/2F・ガレージ内にいる間だけ自然にカメラ距離と天井高さ上限を補正する */
  public setIndoorConstraint(
    active: boolean,
    maxDistance = 2.35,
    maxCamY = 3.05,
  ): void {
    const wasActive = this.indoorActive;
    this.indoorActive = active;
    if (active) {
      this.indoorMaxDistance = maxDistance;
      this.indoorMaxCamY = maxCamY;
      if (!wasActive && this.indoorBlend <= 0.05) {
        this.currentIndoorMaxCamY = maxCamY;
      }
    }
  }

  /**
   * 5-B: 車両衝突・大爆発時の衝撃カメラシェイクを発生させる。
   * @param intensity シェイク強度 (0.08 = 軽い接触 〜 1.0 = 大爆発)
   * @param decayRate 減衰速度 (1/s、値が小さいほど余韻が長い)
   */
  public addShake(intensity: number, decayRate = 6.5): void {
    const clamped = Math.max(0, Math.min(1.15, intensity));
    if (clamped >= this.shakeIntensity) {
      this.shakeIntensity = clamped;
      this.shakeDecayRate = Math.max(1.8, decayRate);
    } else {
      this.shakeIntensity = Math.min(1.15, this.shakeIntensity + clamped * 0.35);
    }
  }

  /** 現在のカメラ水平角（移動方向の基準として使用） */
  public getYaw(): number {
    return this.yaw;
  }

  /** 乗車・降車時にカメラの向きを対象の背後へ合わせる */
  public alignBehind(targetYaw: number): void {
    this.yaw = targetYaw;
    this.pitch = 0.24;
    this.manualLookIdleTime = 99;
  }

  /** PHASE 5-C2 / 5-HOME2: 復帰時にカメラをプレイヤー背後へ即座にスナップ復元する */
  public snapToTarget(
    playerPosition: THREE.Vector3,
    targetYaw: number,
    groundHeight = 0,
  ): void {
    this.alignBehind(targetYaw);
    this.shakeIntensity = 0;
    this.currentTarget.set(
      playerPosition.x,
      playerPosition.y + this.targetHeight,
      playerPosition.z,
    );
    this.desiredTarget.copy(this.currentTarget);
    if (this.indoorActive) {
      this.indoorBlend = 1;
      this.currentIndoorMaxCamY = this.indoorMaxCamY;
      this.currentActualDistance = Math.min(this.distance, this.indoorMaxDistance);
    } else {
      this.indoorBlend = 0;
      this.currentActualDistance = this.distance;
    }
    this.initialized = true;
    const minCamY = groundHeight + 0.35;
    this.applyCameraWithOcclusion(0.016, this.distance, minCamY, 0.75, undefined);
  }

  /** PHASE 5-UI1: 設定パネルのカメラ感度（低/標準/高）を視点回転へ反映 */
  public setSensitivityMultiplier(multiplier: number): void {
    if (!Number.isFinite(multiplier)) return;
    this.sensitivityMultiplier = Math.max(0.25, Math.min(2.5, multiplier));
  }

  /**
   * PHASE 5-UI1: タイトル画面専用ライブカメラ（ゼロアロケーション）。
   * 富士山（北西遠景）・中央大通り・西ニュータウン自宅エリアを一望する高台をゆっくり滑らかに周回・パンする。
   */
  public updateTitleLiveCamera(dt: number, focusPosOut?: THREE.Vector3): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.titleOrbitTime += clampedDt;
    const t = this.titleOrbitTime;

    // 南東高台から北西（自宅エリア・大通り・遠景富士山）を見渡すシネマティック周回
    const camX = 36 + Math.sin(t * 0.105) * 30;
    const camY = 23.5 + Math.sin(t * 0.14) * 3.2;
    const camZ = 56 + Math.cos(t * 0.088) * 18;

    // 左寄せタイトルUIを避けて画面中央〜右寄りに街並みと富士山が映える注視点
    const targetX = -28 + Math.sin(t * 0.085) * 12;
    const targetY = 7.2 + Math.cos(t * 0.115) * 1.4;
    const targetZ = -26 + Math.cos(t * 0.095) * 10;

    this.titleCamPosScratch.set(camX, camY, camZ);
    this.titleCamTargetScratch.set(targetX, targetY, targetZ);

    this.camera.position.copy(this.titleCamPosScratch);
    this.camera.lookAt(this.titleCamTargetScratch);

    if (focusPosOut) {
      focusPosOut.set(-18, 2.0, -14);
    }
  }

  /**
   * PHASE 5-UI1: タイトルカメラから通常のプレイカメラへ滑らかに補間遷移を開始する（ゼロアロケーション）。
   */
  public beginTransitionFromTitle(durationSec = 0.85): void {
    this.transitionFromPos.copy(this.camera.position);
    this.transitionFromTarget.copy(this.titleCamTargetScratch);
    this.transitionDurationSec = Math.max(0.15, durationSec);
    this.transitionElapsedSec = 0;
  }

  /** タッチドラッグ・マウス移動によるカメラ回転を適用 */
  public applyLookDelta(dx: number, dy: number): void {
    if (dx !== 0 || dy !== 0) {
      this.manualLookIdleTime = 0;
    }
    const effectiveSensitivity = this.lookSensitivity * this.sensitivityMultiplier;
    if (dx !== 0) {
      this.yaw -= dx * effectiveSensitivity;
    }
    if (dy !== 0) {
      this.pitch = Math.max(
        this.minPitch,
        Math.min(this.maxPitch, this.pitch + dy * effectiveSensitivity),
      );
    }
  }

  /** ホイール等によるカメラ距離調整 */
  public applyZoomDelta(delta: number): void {
    if (!Number.isFinite(delta) || delta === 0) return;
    this.distance = Math.max(
      this.minDistance,
      Math.min(this.maxDistance, this.distance + delta),
    );
  }

  /** FIX-ZF-VISUAL-LIGHT-ZOOM: VR 入退室・リトライ・復帰時にカメラ距離・ズーム・シェイクを基準値へ強制リセット */
  public resetZoomAndDistance(): void {
    this.distance = this.defaultDistance;
    this.currentActualDistance = this.defaultDistance;
    this.pitch = this.defaultPitch;
    this.shakeIntensity = 0;
    this.indoorActive = false;
    this.indoorBlend = 0;
  }

  /** 徒歩モード: プレイヤー位置に追従してカメラの姿勢を更新（建物遮蔽回避あり） */
  public update(
    dt: number,
    playerPosition: THREE.Vector3,
    groundHeight = 0,
  ): void {
    const clampedDt = Math.min(dt, 0.05);

    this.desiredTarget.set(
      playerPosition.x,
      playerPosition.y + this.targetHeight,
      playerPosition.z,
    );

    if (!this.initialized) {
      this.currentTarget.copy(this.desiredTarget);
      this.currentActualDistance = this.distance;
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-this.followSmoothing * clampedDt);
      this.currentTarget.lerp(this.desiredTarget, alpha);
    }

    const minCamY = groundHeight + 0.35;
    this.applyCameraWithOcclusion(
      clampedDt,
      this.distance,
      minCamY,
      0.75,
      undefined,
    );
  }

  /**
   * 2-B2 / 2-C: 運転専用三人称追従カメラ。
   * 車両の進行方向へ滑らかに追従しつつ、右画面スワイプ／マウスドラッグで周囲見回しが可能。
   * 建物・壁が間に入った場合は障害物の手前まで自動で距離を縮めて視界を確保する。
   */
  public updateDriving(
    dt: number,
    vehiclePosition: THREE.Vector3,
    vehicleYaw: number,
    vehicleSpeed: number,
    groundHeight = 0,
    ignoreColliderId?: string,
    isBike = false,
    isBicycle = false,
    cameraProfile?: VehicleCameraProfile | null,
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    this.manualLookIdleTime += clampedDt;

    const idealPitch =
      cameraProfile?.idealPitch ?? (isBicycle ? 0.21 : 0.24);

    // 手動見回しから一定時間経過し走行中であれば、車両の進行方向へ滑らかに追従
    if (this.manualLookIdleTime > 1.35 && Math.abs(vehicleSpeed) > 0.35) {
      const deltaYaw = normalizeAngle(vehicleYaw - this.yaw);
      const followRate = Math.min(6.5, 2.4 + Math.abs(vehicleSpeed) * 0.14);
      const yawAlpha = 1 - Math.exp(-followRate * clampedDt);
      this.yaw = normalizeAngle(this.yaw + deltaYaw * yawAlpha);

      const pitchAlpha = 1 - Math.exp(-2.5 * clampedDt);
      this.pitch += (idealPitch - this.pitch) * pitchAlpha;
    }

    // 高速域では視界確保のためわずかにカメラを引く（バスは大型車体で前方が隠れないよう距離・高さを自動確保）
    let drivingDistance: number;
    let targetHeightOffset: number;
    let minAllowedDist: number;
    if (cameraProfile) {
      const userZoomDelta = this.distance - 4.2;
      const speedPullback = Math.min(
        cameraProfile.maxSpeedPullback,
        Math.abs(vehicleSpeed) * 0.036,
      );
      drivingDistance = Math.max(
        cameraProfile.minAllowedDistance + 0.8,
        Math.min(
          cameraProfile.baseDistance + cameraProfile.maxSpeedPullback + 3.0,
          cameraProfile.baseDistance + userZoomDelta * 0.65 + speedPullback,
        ),
      );
      targetHeightOffset = cameraProfile.targetHeight;
      minAllowedDist = cameraProfile.minAllowedDistance;
    } else {
      const speedPullback = isBicycle
        ? Math.min(0.65, Math.abs(vehicleSpeed) * 0.065)
        : Math.min(
            isBike ? 1.15 : 1.4,
            Math.abs(vehicleSpeed) * (isBike ? 0.028 : 0.032),
          );
      drivingDistance = isBicycle
        ? Math.max(3.35, Math.min(5.2, this.distance - 0.35 + speedPullback))
        : isBike
          ? Math.max(4.0, Math.min(6.6, this.distance + 0.4 + speedPullback))
          : Math.max(5.6, Math.min(9.6, this.distance + 2.0 + speedPullback));
      targetHeightOffset = isBicycle ? 1.15 : isBike ? 1.32 : 1.55;
      minAllowedDist = isBicycle ? 1.15 : isBike ? 1.35 : 1.85;
    }

    this.desiredTarget.set(
      vehiclePosition.x,
      vehiclePosition.y + targetHeightOffset,
      vehiclePosition.z,
    );

    if (!this.initialized) {
      this.currentTarget.copy(this.desiredTarget);
      this.currentActualDistance = drivingDistance;
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-12.0 * clampedDt);
      this.currentTarget.lerp(this.desiredTarget, alpha);
    }

    const minCamY = groundHeight + (isBicycle ? 0.4 : isBike ? 0.45 : 0.55);
    this.applyCameraWithOcclusion(
      clampedDt,
      drivingDistance,
      minCamY,
      minAllowedDist,
      ignoreColliderId,
    );
  }

  /**
   * PHASE 5-F2: ベンチ休憩時の環境ビデオ風・ゆったりパン街眺めカメラモード。
   * ベンチ正面の景観を見渡す方向を中心にゆっくり左右へパンし、建物遮蔽レイキャストも維持する。
   */
  public updateBenchScenic(
    dt: number,
    benchPosition: THREE.Vector3,
    benchForwardYaw: number,
    groundHeight = 0,
    elapsedSec = 0,
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    this.manualLookIdleTime += clampedDt;

    // 手動スワイプが無ければベンチ正面＋ゆったり左右パン（±38°、約28秒周期）へ滑らかに追従
    if (this.manualLookIdleTime > 1.8) {
      const slowPan = Math.sin(elapsedSec * 0.22) * 0.66;
      const scenicYaw = normalizeAngle(benchForwardYaw + slowPan);
      const yawDiff = normalizeAngle(scenicYaw - this.yaw);
      this.yaw = normalizeAngle(this.yaw + yawDiff * (1 - Math.exp(-1.6 * clampedDt)));

      const scenicPitch = 0.17 + Math.sin(elapsedSec * 0.17 + 0.6) * 0.055;
      this.pitch += (scenicPitch - this.pitch) * (1 - Math.exp(-1.8 * clampedDt));
    }

    const fwdX = Math.sin(benchForwardYaw);
    const fwdZ = Math.cos(benchForwardYaw);
    this.desiredTarget.set(
      benchPosition.x + fwdX * 0.85,
      benchPosition.y + 1.28,
      benchPosition.z + fwdZ * 0.85,
    );

    const alpha = 1 - Math.exp(-3.4 * clampedDt);
    this.currentTarget.lerp(this.desiredTarget, alpha);

    const scenicDistance = 4.9 + Math.sin(elapsedSec * 0.14) * 0.48;
    const minCamY = groundHeight + 0.65;
    this.applyCameraWithOcclusion(
      clampedDt,
      scenicDistance,
      minCamY,
      1.6,
      undefined,
    );
  }

  /**
   * PHASE 5-F3c-2: 公園遊具プレイ中の三人称カメラ。
   * 右スワイプ／マウスドラッグでいつでも360度自由に回転でき、未操作時のみ見やすい3/4アングルへ緩やかに整列する。
   */
  public updatePlayground(
    dt: number,
    focusX: number,
    focusY: number,
    focusZ: number,
    preferredYaw: number,
    preferredDistance: number,
    preferredPitch: number,
    groundHeight = 0,
    ignoreColliderId?: string,
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    this.manualLookIdleTime += clampedDt;

    if (this.manualLookIdleTime > 2.2) {
      const yawDiff = normalizeAngle(preferredYaw - this.yaw);
      this.yaw = normalizeAngle(
        this.yaw + yawDiff * (1 - Math.exp(-2.1 * clampedDt)),
      );
      this.pitch +=
        (preferredPitch - this.pitch) * (1 - Math.exp(-2.2 * clampedDt));
    }

    this.desiredTarget.set(focusX, focusY, focusZ);
    if (!this.initialized) {
      this.currentTarget.copy(this.desiredTarget);
      this.currentActualDistance = preferredDistance;
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-8.5 * clampedDt);
      this.currentTarget.lerp(this.desiredTarget, alpha);
    }

    const minCamY = groundHeight + 0.45;
    this.applyCameraWithOcclusion(
      clampedDt,
      preferredDistance,
      minCamY,
      1.35,
      ignoreColliderId,
    );
  }

  /**
   * 注視点から理想カメラ位置へ向けてレイキャストし、
   * 障害物がある場合は手前まで素早く縮め、離れたら滑らかに元の距離へ戻す。
   */
  private applyCameraWithOcclusion(
    dt: number,
    desiredDistance: number,
    minCamY: number,
    minAllowedDistance: number,
    ignoreColliderId?: string,
  ): void {
    // PHASE 5-HOME1 / 5-HOME2: 室内1F/2F・ガレージ内ではカメラ距離を自然に寄せ、天井貫通を防止
    const indoorTarget = this.indoorActive ? 1 : 0;
    const indoorRate = this.indoorActive ? 10.0 : 5.5;
    this.indoorBlend += (indoorTarget - this.indoorBlend) * (1 - Math.exp(-indoorRate * dt));
    if (Math.abs(this.indoorBlend - indoorTarget) < 0.003) {
      this.indoorBlend = indoorTarget;
    }
    if (this.indoorActive) {
      const capRate = this.indoorMaxCamY < this.currentIndoorMaxCamY ? 14.0 : 7.5;
      this.currentIndoorMaxCamY +=
        (this.indoorMaxCamY - this.currentIndoorMaxCamY) * (1 - Math.exp(-capRate * dt));
      if (Math.abs(this.currentIndoorMaxCamY - this.indoorMaxCamY) < 0.005) {
        this.currentIndoorMaxCamY = this.indoorMaxCamY;
      }
    }

    const indoorDist = Math.min(desiredDistance, this.indoorMaxDistance);
    const effectiveDesiredDist =
      desiredDistance + (indoorDist - desiredDistance) * this.indoorBlend;
    const effectiveMinAllowed =
      this.indoorBlend > 0.25 ? Math.min(minAllowedDistance, 0.7) : minAllowedDistance;

    const horizDist = effectiveDesiredDist * Math.cos(this.pitch);
    const camX = this.currentTarget.x - Math.sin(this.yaw) * horizDist;
    const camZ = this.currentTarget.z - Math.cos(this.yaw) * horizDist;
    const rawCamY =
      this.currentTarget.y + Math.sin(this.pitch) * effectiveDesiredDist;
    let clampedCamY = Math.max(minCamY, rawCamY);
    if (this.indoorBlend > 0.01) {
      const ceilingCap = Math.max(minCamY + 0.15, this.currentIndoorMaxCamY);
      if (clampedCamY > ceilingCap) {
        clampedCamY = clampedCamY + (ceilingCap - clampedCamY) * this.indoorBlend;
      }
    }

    this.desiredPosition.set(camX, clampedCamY, camZ);
    this.rayDir.subVectors(this.desiredPosition, this.currentTarget);
    const idealLength = this.rayDir.length();

    let targetActualDist = idealLength;

    if (idealLength > 0.01) {
      this.rayDir.divideScalar(idealLength);

      if (this.occlusionRaycast) {
        const hitDist = this.occlusionRaycast(
          this.currentTarget.x,
          this.currentTarget.y,
          this.currentTarget.z,
          this.rayDir.x,
          this.rayDir.y,
          this.rayDir.z,
          idealLength,
          ignoreColliderId,
        );
        if (hitDist !== null) {
          targetActualDist = Math.max(
            effectiveMinAllowed,
            Math.min(idealLength, hitDist - CAMERA_WALL_MARGIN),
          );
        }
      }

      // 縮むときは素早く（視界遮蔽を即座に防ぐ）、戻るときは滑らかに補間
      const rate =
        targetActualDist < this.currentActualDistance
          ? OCCLUSION_SHRINK_RATE
          : OCCLUSION_EXPAND_RATE;
      const distAlpha = 1 - Math.exp(-rate * dt);
      this.currentActualDistance +=
        (targetActualDist - this.currentActualDistance) * distAlpha;

      // 遮蔽直後に壁の裏へ一瞬残らないよう、現在距離がヒット位置より遠い場合は即座に手前へ寄せる
      if (targetActualDist < idealLength && this.currentActualDistance > targetActualDist + 0.12) {
        this.currentActualDistance = targetActualDist;
      }

      this.desiredPosition
        .copy(this.currentTarget)
        .addScaledVector(this.rayDir, this.currentActualDistance);
      if (this.desiredPosition.y < minCamY) {
        this.desiredPosition.y = minCamY;
      }
      if (this.indoorBlend > 0.05) {
        const ceilingCap = Math.max(minCamY + 0.15, this.currentIndoorMaxCamY);
        if (this.desiredPosition.y > ceilingCap) {
          this.desiredPosition.y =
            this.desiredPosition.y + (ceilingCap - this.desiredPosition.y) * this.indoorBlend;
        }
      }
    }

    if (this.shakeIntensity > 0.004) {
      this.shakeTime += dt;
      const amp = this.shakeIntensity * this.shakeIntensity;
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      const sx =
        (Math.sin(this.shakeTime * 58.0) * 0.65 +
          Math.sin(this.shakeTime * 97.0) * 0.35) *
        0.34 *
        amp;
      const sy =
        (Math.cos(this.shakeTime * 67.0) * 0.6 +
          Math.sin(this.shakeTime * 113.0) * 0.4) *
        0.26 *
        amp;

      this.desiredPosition.x += rightX * sx;
      this.desiredPosition.z += rightZ * sx;
      this.desiredPosition.y = Math.max(minCamY, this.desiredPosition.y + sy);

      this.shakeTargetScratch.set(
        this.currentTarget.x + rightX * sx * 0.5,
        this.currentTarget.y + sy * 0.5,
        this.currentTarget.z + rightZ * sx * 0.5,
      );

      this.shakeIntensity *= Math.exp(-this.shakeDecayRate * dt);
      if (this.shakeIntensity < 0.004) {
        this.shakeIntensity = 0;
      }

      this.camera.position.copy(this.desiredPosition);
      this.camera.lookAt(this.shakeTargetScratch);
      return;
    }

    if (this.transitionDurationSec > 0) {
      this.transitionElapsedSec += dt;
      const rawT = Math.min(1, this.transitionElapsedSec / this.transitionDurationSec);
      // easeOutCubic ベースの滑らかなイージング
      const inv = 1 - rawT;
      const ease = 1 - inv * inv * inv;
      this.transitionBlendPos.lerpVectors(
        this.transitionFromPos,
        this.desiredPosition,
        ease,
      );
      this.transitionBlendTarget.lerpVectors(
        this.transitionFromTarget,
        this.currentTarget,
        ease,
      );
      this.camera.position.copy(this.transitionBlendPos);
      this.camera.lookAt(this.transitionBlendTarget);
      if (rawT >= 1) {
        this.transitionDurationSec = 0;
        this.transitionElapsedSec = 0;
      }
      return;
    }

    this.camera.position.copy(this.desiredPosition);
    this.camera.lookAt(this.currentTarget);
  }
}

function normalizeAngle(angle: number): number {
  let result = angle;
  while (result > Math.PI) result -= Math.PI * 2;
  while (result < -Math.PI) result += Math.PI * 2;
  return result;
}
