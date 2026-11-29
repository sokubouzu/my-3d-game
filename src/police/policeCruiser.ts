import * as THREE from 'three';
import type { TrafficObstacle } from '../traffic/trafficVehicle';
import type { WheelNodeBinding, WheelSlot } from '../vehicle/vehicleConfig';
import {
  createVehicleLightRig,
  type VehicleLightLayout,
  type VehicleLightRig,
} from '../vehicle/vehicleLights';
import type { VehicleDimensions, WheelRig } from '../vehicle/vehicleModel';
import type { CollisionWorld, ObbBox2D } from '../world/collisionWorld';
import { createRadialGlowTexture } from '../world/streetLights';
import type { PoliceRoadGraph } from './policeRoadGraph';
import type { WantedLevel } from './policeTypes';

const WHEEL_SLOTS: readonly WheelSlot[] = [
  'frontLeft',
  'frontRight',
  'rearLeft',
  'rearRight',
];

const THUNDERBOLT_WHEELS: Record<WheelSlot, WheelNodeBinding> = {
  frontLeft: {
    spinNodeNames: ['Thunderbolt96_WheelStock_FL'],
    steerOnlyNodeNames: ['Thunderbolt96_CaliperStock_FL'],
    steerable: true,
  },
  frontRight: {
    spinNodeNames: ['Thunderbolt96_WheelStock_FR'],
    steerOnlyNodeNames: ['Thunderbolt96_CaliperStock_FR'],
    steerable: true,
  },
  rearLeft: {
    spinNodeNames: ['Thunderbolt96_WheelStock_RL'],
    steerOnlyNodeNames: [],
    steerable: false,
  },
  rearRight: {
    spinNodeNames: ['Thunderbolt96_WheelStock_RR'],
    steerOnlyNodeNames: [],
    steerable: false,
  },
};

/** 実測 Thunderbolt96 ヘッドライト・テールランプ位置に厳密フィットした夜間ライト定義 */
const POLICE_VEHICLE_LIGHT_LAYOUT: VehicleLightLayout = {
  frontShape: 'box',
  frontOffset: { x: 0.52, y: 0.62, z: 2.18 },
  frontSize: { width: 0.28, height: 0.11, depth: 0.05 },
  frontHaloOffsetZ: 0.09,
  frontHaloScale: [1.05, 0.72],
  rearOffset: { x: 0.61, y: 0.85, z: -2.21 },
  rearSize: { width: 0.34, height: 0.14, depth: 0.05 },
  rearHaloOffsetZ: -0.07,
  rearHaloScale: [0.85, 0.52],
  hideMeshWhenOff: true,
};

const MODEL_FORWARD_CORRECTION_Y = -Math.PI / 2;
const TARGET_LENGTH_METERS = 4.7;
const COLLIDER_SHRINK = 0.92;
const WHEELBASE_METERS = 2.68;
const MAX_STEER_ANGLE = 0.56;
const STEER_RESPONSE = 9.5;
const WHISKER_ANGLES = [0, 0.42, -0.42, 0.88, -0.88] as const;

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

interface EmergencyLightRig {
  group: THREE.Group;
  redRotor: THREE.Group;
  blueRotor: THREE.Group;
  redPodMat: THREE.MeshBasicMaterial;
  bluePodMat: THREE.MeshBasicMaterial;
  whiteStrobeMat: THREE.MeshBasicMaterial;
  grilleRedMat: THREE.MeshBasicMaterial;
  grilleBlueMat: THREE.MeshBasicMaterial;
  redRoofHalo: THREE.Sprite;
  blueRoofHalo: THREE.Sprite;
  redRoofHaloMat: THREE.SpriteMaterial;
  blueRoofHaloMat: THREE.SpriteMaterial;
  grilleRedHalo: THREE.Sprite;
  grilleBlueHalo: THREE.Sprite;
  grilleRedHaloMat: THREE.SpriteMaterial;
  grilleBlueHaloMat: THREE.SpriteMaterial;
  dispose: () => void;
}

/**
 * Thunderbolt96_Lightbar（実測 X∈[-0.507,+0.507], Y∈[1.409,1.621], Z∈[-0.616,-0.142]）および
 * Thunderbolt96_Bullbar 前面（Z≈+2.27）にフィットする軽量な赤青回転灯・前面警光灯リグ。
 * - castShadow = false、追加 PointLight なし（システム全体で1灯のみ再利用）。
 */
function createPoliceEmergencyLightRig(): EmergencyLightRig {
  const group = new THREE.Group();
  group.name = 'PoliceEmergencyLightRig';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const redGlowTex = createRadialGlowTexture(
    64,
    'rgba(255, 42, 56, 1.0)',
    'rgba(255, 18, 36, 0.46)',
    'rgba(220, 0, 20, 0.0)',
  );
  const blueGlowTex = createRadialGlowTexture(
    64,
    'rgba(56, 152, 255, 1.0)',
    'rgba(28, 108, 255, 0.46)',
    'rgba(0, 64, 220, 0.0)',
  );
  textures.push(redGlowTex, blueGlowTex);

  const podGeo = new THREE.BoxGeometry(0.35, 0.135, 0.24);
  const centerGeo = new THREE.BoxGeometry(0.18, 0.115, 0.2);
  const rotorBarGeo = new THREE.BoxGeometry(0.15, 0.085, 0.055);
  const grilleGeo = new THREE.BoxGeometry(0.135, 0.062, 0.045);
  geometries.push(podGeo, centerGeo, rotorBarGeo, grilleGeo);

  const redPodMat = new THREE.MeshBasicMaterial({
    color: 0xff2233,
    transparent: true,
    opacity: 0.92,
  });
  const bluePodMat = new THREE.MeshBasicMaterial({
    color: 0x2288ff,
    transparent: true,
    opacity: 0.92,
  });
  const whiteStrobeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
  });
  const rotorRedMat = new THREE.MeshBasicMaterial({ color: 0xff9aa4 });
  const rotorBlueMat = new THREE.MeshBasicMaterial({ color: 0xaad4ff });
  const grilleRedMat = new THREE.MeshBasicMaterial({ color: 0xff2233 });
  const grilleBlueMat = new THREE.MeshBasicMaterial({ color: 0x2a8cff });

  const redRoofHaloMat = new THREE.SpriteMaterial({
    map: redGlowTex,
    color: 0xff3040,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const blueRoofHaloMat = new THREE.SpriteMaterial({
    map: blueGlowTex,
    color: 0x3898ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const grilleRedHaloMat = new THREE.SpriteMaterial({
    map: redGlowTex,
    color: 0xff3040,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const grilleBlueHaloMat = new THREE.SpriteMaterial({
    map: blueGlowTex,
    color: 0x3898ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });

  materials.push(
    redPodMat,
    bluePodMat,
    whiteStrobeMat,
    rotorRedMat,
    rotorBlueMat,
    grilleRedMat,
    grilleBlueMat,
    redRoofHaloMat,
    blueRoofHaloMat,
    grilleRedHaloMat,
    grilleBlueHaloMat,
  );

  // 1. ルーフ赤青ライトバー発光ポッド（実測 lightbar 中心: y=1.545, z=-0.38）
  const roofY = 1.545;
  const roofZ = -0.38;

  const redPod = new THREE.Mesh(podGeo, redPodMat);
  redPod.position.set(0.31, roofY, roofZ);
  redPod.castShadow = false;
  redPod.receiveShadow = false;
  group.add(redPod);

  const bluePod = new THREE.Mesh(podGeo, bluePodMat);
  bluePod.position.set(-0.31, roofY, roofZ);
  bluePod.castShadow = false;
  bluePod.receiveShadow = false;
  group.add(bluePod);

  const centerStrobe = new THREE.Mesh(centerGeo, whiteStrobeMat);
  centerStrobe.position.set(0, roofY + 0.008, roofZ);
  centerStrobe.castShadow = false;
  centerStrobe.receiveShadow = false;
  group.add(centerStrobe);

  // 回転リフレクター（近距離で視認できる回転灯演出）
  const redRotor = new THREE.Group();
  redRotor.position.set(0.31, roofY + 0.025, roofZ);
  const redRotorBar = new THREE.Mesh(rotorBarGeo, rotorRedMat);
  redRotorBar.castShadow = false;
  redRotor.add(redRotorBar);
  group.add(redRotor);

  const blueRotor = new THREE.Group();
  blueRotor.position.set(-0.31, roofY + 0.025, roofZ);
  const blueRotorBar = new THREE.Mesh(rotorBarGeo, rotorBlueMat);
  blueRotorBar.castShadow = false;
  blueRotor.add(blueRotorBar);
  group.add(blueRotor);

  const redRoofHalo = new THREE.Sprite(redRoofHaloMat);
  redRoofHalo.position.set(0.32, roofY + 0.08, roofZ);
  redRoofHalo.scale.set(1.65, 1.25, 1);
  group.add(redRoofHalo);

  const blueRoofHalo = new THREE.Sprite(blueRoofHaloMat);
  blueRoofHalo.position.set(-0.32, roofY + 0.08, roofZ);
  blueRoofHalo.scale.set(1.65, 1.25, 1);
  group.add(blueRoofHalo);

  // 2. 前面ブルバー／グリル警光灯（実測 bullbar: x=±0.21, y=0.63, z=2.27）
  const grilleY = 0.635;
  const grilleZ = 2.27;

  const grilleRed = new THREE.Mesh(grilleGeo, grilleRedMat);
  grilleRed.position.set(0.21, grilleY, grilleZ);
  grilleRed.castShadow = false;
  grilleRed.receiveShadow = false;
  group.add(grilleRed);

  const grilleBlue = new THREE.Mesh(grilleGeo, grilleBlueMat);
  grilleBlue.position.set(-0.21, grilleY, grilleZ);
  grilleBlue.castShadow = false;
  grilleBlue.receiveShadow = false;
  group.add(grilleBlue);

  const grilleRedHalo = new THREE.Sprite(grilleRedHaloMat);
  grilleRedHalo.position.set(0.21, grilleY, grilleZ + 0.08);
  grilleRedHalo.scale.set(0.95, 0.72, 1);
  group.add(grilleRedHalo);

  const grilleBlueHalo = new THREE.Sprite(grilleBlueHaloMat);
  grilleBlueHalo.position.set(-0.21, grilleY, grilleZ + 0.08);
  grilleBlueHalo.scale.set(0.95, 0.72, 1);
  group.add(grilleBlueHalo);

  return {
    group,
    redRotor,
    blueRotor,
    redPodMat,
    bluePodMat,
    whiteStrobeMat,
    grilleRedMat,
    grilleBlueMat,
    redRoofHalo,
    blueRoofHalo,
    redRoofHaloMat,
    blueRoofHaloMat,
    grilleRedHalo,
    grilleBlueHalo,
    grilleRedHaloMat,
    grilleBlueHaloMat,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

function buildCruiserWheelRig(
  root: THREE.Group,
  model: THREE.Object3D,
): Record<WheelSlot, WheelRig | null> {
  const wheels: Record<WheelSlot, WheelRig | null> = {
    frontLeft: null,
    frontRight: null,
    rearLeft: null,
    rearRight: null,
  };

  for (const slot of WHEEL_SLOTS) {
    const binding = THUNDERBOLT_WHEELS[slot];
    const spinNodes: THREE.Object3D[] = [];
    const steerOnlyNodes: THREE.Object3D[] = [];

    for (const name of binding.spinNodeNames) {
      const found = model.getObjectByName(name);
      if (found) spinNodes.push(found);
    }
    for (const name of binding.steerOnlyNodeNames) {
      const found = model.getObjectByName(name);
      if (found) steerOnlyNodes.push(found);
    }
    if (spinNodes.length === 0) continue;

    const wheelBox = new THREE.Box3();
    for (const node of spinNodes) {
      wheelBox.expandByObject(node);
    }
    if (wheelBox.isEmpty()) continue;

    const wheelCenter = wheelBox.getCenter(new THREE.Vector3());
    const wheelSize = wheelBox.getSize(new THREE.Vector3());
    const radiusMeters = Math.max(0.16, wheelSize.y * 0.5);

    const steerPivot = new THREE.Group();
    steerPivot.name = `police_${slot}_steerPivot`;
    steerPivot.position.copy(wheelCenter);

    const spinPivot = new THREE.Group();
    spinPivot.name = `police_${slot}_spinPivot`;
    steerPivot.add(spinPivot);

    root.add(steerPivot);
    root.updateMatrixWorld(true);

    const attachedNodes: string[] = [];
    for (const node of spinNodes) {
      spinPivot.attach(node);
      attachedNodes.push(node.name);
    }
    for (const node of steerOnlyNodes) {
      steerPivot.attach(node);
      attachedNodes.push(node.name);
    }

    wheels[slot] = {
      slot,
      steerable: binding.steerable,
      steerPivot,
      spinPivot,
      radiusMeters,
      attachedNodes,
    };
  }

  return wheels;
}

export interface PoliceCruiserUpdateParams {
  dt: number;
  targetX: number;
  targetZ: number;
  targetYaw: number;
  targetSpeedMs: number;
  targetIsDriving: boolean;
  targetVehicleId: string | null;
  wantedLevel: WantedLevel;
  mode: 'chase' | 'search' | 'hold';
  flankSide: number;
  hasLineOfSight: boolean;
  nightFactor: number;
  roadGraph: PoliceRoadGraph;
  otherObstacles: readonly TrafficObstacle[];
}

/**
 * PHASE 5-C1: 既存 GLB（thunderbolt_96_interceptor_-_low_poly_model.glb）のジオメトリ・マテリアルを
 * そのまま共有して動作する単体追跡パトカーユニット。
 * - 4輪回転＆前輪ステア・赤青回転灯＆前面警光灯・夜間ヘッドライト連動
 * - 道路ウェイポイント追跡＋5方向ウィスカー障害物回避＋スタック時自動バック復帰
 * - castShadow = false で M1 iPad Air 60FPS を維持
 */
export class PoliceCruiser {
  public readonly id: string;
  public readonly root: THREE.Group;
  public readonly dimensions: VehicleDimensions;

  private readonly collisionWorld: CollisionWorld;
  private readonly wheels: Record<WheelSlot, WheelRig | null>;
  private readonly avgWheelRadius: number;
  private readonly headTailRig: VehicleLightRig;
  private readonly emergencyRig: EmergencyLightRig;

  private active = false;
  private x = 0;
  private y = 0;
  private z = 0;
  private yaw = 0;
  private speed = 0;
  private steerAngle = 0;
  private flashPhase = 0;

  // 道路経路キャッシュ＆スタック復帰ステート
  private readonly cachedWaypoint = { x: 0, z: 0 };
  private pathRecalcTimer = 0;
  private stuckCheckTimer = 0;
  private stuckRefX = 0;
  private stuckRefZ = 0;
  private reverseRecoveryTimer = 0;
  private reverseSteerDir = 1;
  private searchPatrolAngle = 0;

  private readonly obstacleSnapshot: TrafficObstacle;

  constructor(
    id: string,
    clonedModel: THREE.Object3D,
    collisionWorld: CollisionWorld,
    phaseOffsetRad = 0,
  ) {
    this.id = id;
    this.collisionWorld = collisionWorld;
    this.flashPhase = phaseOffsetRad;

    // 共有 GLB のジオメトリ・マテリアルを維持したままインスタンスごとの影設定のみ軽量化
    clonedModel.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = false;
      obj.receiveShadow = true;
    });

    clonedModel.position.set(0, 0, 0);
    clonedModel.rotation.set(0, MODEL_FORWARD_CORRECTION_Y, 0);
    clonedModel.scale.set(1, 1, 1);
    clonedModel.updateMatrixWorld(true);

    const rawBox = new THREE.Box3().setFromObject(clonedModel);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const rawLength = Math.max(rawSize.x, rawSize.z);
    const scale = rawLength > 0.0001 ? TARGET_LENGTH_METERS / rawLength : 1.0;

    clonedModel.scale.setScalar(scale);
    clonedModel.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(clonedModel);
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
    const scaledSize = scaledBox.getSize(new THREE.Vector3());

    clonedModel.position.set(
      -scaledCenter.x,
      -scaledBox.min.y,
      -scaledCenter.z,
    );
    clonedModel.updateMatrixWorld(true);

    this.root = new THREE.Group();
    this.root.name = id;
    this.root.visible = false;
    this.root.add(clonedModel);
    this.root.updateMatrixWorld(true);

    this.dimensions = {
      width: scaledSize.x,
      height: scaledSize.y,
      length: scaledSize.z,
    };

    this.wheels = buildCruiserWheelRig(this.root, clonedModel);
    let rSum = 0;
    let rCount = 0;
    for (const slot of WHEEL_SLOTS) {
      const w = this.wheels[slot];
      if (w) {
        rSum += w.radiusMeters;
        rCount += 1;
      }
    }
    this.avgWheelRadius = rCount > 0 ? rSum / rCount : 0.32;

    this.headTailRig = createVehicleLightRig(
      'car',
      this.dimensions,
      POLICE_VEHICLE_LIGHT_LAYOUT,
    );
    this.root.add(this.headTailRig.group);

    this.emergencyRig = createPoliceEmergencyLightRig();
    this.root.add(this.emergencyRig.group);

    this.obstacleSnapshot = {
      id: this.id,
      kind: 'police',
      x: 0,
      z: 0,
      yaw: 0,
      halfW: this.dimensions.width * 0.5,
      halfD: this.dimensions.length * 0.5,
    };
  }

  public isActive(): boolean {
    return this.active;
  }

  public getX(): number {
    return this.x;
  }

  public getY(): number {
    return this.y;
  }

  public getZ(): number {
    return this.z;
  }

  public getYaw(): number {
    return this.yaw;
  }

  public getSpeed(): number {
    return this.speed;
  }

  public getFlashPhase(): number {
    return this.flashPhase;
  }

  public setHeadlightIntensity(factor: number): void {
    this.headTailRig.setIntensity(factor);
  }

  public activate(x: number, y: number, z: number, yaw: number): void {
    this.active = true;
    this.x = x;
    this.y = Math.max(0, y);
    this.z = z;
    this.yaw = normalizeAngle(yaw);
    this.speed = 6.5;
    this.steerAngle = 0;
    this.pathRecalcTimer = 0;
    this.stuckCheckTimer = 0;
    this.stuckRefX = x;
    this.stuckRefZ = z;
    this.reverseRecoveryTimer = 0;
    this.searchPatrolAngle = Math.atan2(x, z);
    this.root.visible = true;
    this.syncTransformAndCollider();
  }

  public deactivate(): void {
    if (!this.active) return;
    this.active = false;
    this.speed = 0;
    this.steerAngle = 0;
    this.reverseRecoveryTimer = 0;
    this.root.visible = false;
    this.collisionWorld.removeCollider(this.id);
  }

  public getObstacleSnapshot(): TrafficObstacle {
    this.obstacleSnapshot.x = this.x;
    this.obstacleSnapshot.z = this.z;
    this.obstacleSnapshot.yaw = this.yaw;
    return this.obstacleSnapshot;
  }

  public fillObb(out: ObbBox2D): void {
    out.cx = this.x;
    out.cz = this.z;
    out.halfW = this.dimensions.width * 0.5;
    out.halfD = this.dimensions.length * 0.5;
    out.cos = Math.cos(this.yaw);
    out.sin = Math.sin(this.yaw);
  }

  public applySeparationPush(pushX: number, pushZ: number): void {
    if (!this.active) return;
    this.x += pushX;
    this.z += pushZ;
    this.syncTransformAndCollider();
  }

  /**
   * PHASE 5-C2: 連行シネマティック演出中に確保パトカーの位置・向き・車輪・回転灯を直接駆動する。
   * - castShadow は一切追加せず既存の軽量メッシュ＆共有ライトのみを使用。
   */
  public setCinematicPose(
    x: number,
    y: number,
    z: number,
    yaw: number,
    speedMs: number,
    steerAngleRad: number,
    dt: number,
    strobeIntensity: 'idle' | 'normal' | 'intense',
    nightFactor: number,
    keepCollider = false,
  ): void {
    if (!this.active) {
      this.active = true;
    }
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.x = x;
    this.y = Math.max(0, y);
    this.z = z;
    this.yaw = normalizeAngle(yaw);
    this.speed = speedMs;
    this.steerAngle = Math.max(-MAX_STEER_ANGLE, Math.min(MAX_STEER_ANGLE, steerAngleRad));
    this.root.visible = true;

    const strobeRateMul =
      strobeIntensity === 'intense' ? 1.75 : strobeIntensity === 'normal' ? 1.0 : 0.72;
    this.updateEmergencyLights(
      clampedDt * strobeRateMul,
      strobeIntensity !== 'idle',
      nightFactor,
    );
    this.spinWheels(speedMs * clampedDt);
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.set(0, this.yaw, 0);

    if (keepCollider) {
      this.syncTransformAndCollider();
    } else {
      this.collisionWorld.removeCollider(this.id);
    }
  }

  /** PHASE 5-C2: 演出スペースに干渉する僚機パトカーの視認性を安全に制御する */
  public setCinematicVisible(visible: boolean): void {
    if (!this.active) return;
    this.root.visible = visible;
    if (!visible) {
      this.collisionWorld.removeCollider(this.id);
    }
  }

  public update(params: PoliceCruiserUpdateParams): void {
    if (!this.active || params.dt <= 0) return;

    const dt = Math.min(params.dt, 0.05);
    this.updateEmergencyLights(dt, params.mode !== 'hold', params.nightFactor);

    // 逮捕シネマティック待機 / ホールド時は停車して回転灯のみ継続
    if (params.mode === 'hold') {
      this.speed = Math.max(0, this.speed - 22.0 * dt);
      if (this.speed > 0.02) {
        this.x += Math.sin(this.yaw) * this.speed * dt;
        this.z += Math.cos(this.yaw) * this.speed * dt;
        this.spinWheels(this.speed * dt);
      }
      this.syncTransformAndCollider();
      return;
    }

    // 1. 目標地点の決定（追跡中: プレイヤー直行 or 道路グラフ誘導 / 捜索中: 最終目撃地点周囲を巡回）
    let goalX = params.targetX;
    let goalZ = params.targetZ;

    const dxToTarget = params.targetX - this.x;
    const dzToTarget = params.targetZ - this.z;
    const distToTarget = Math.hypot(dxToTarget, dzToTarget);

    if (params.mode === 'search') {
      if (distToTarget < 16.0) {
        this.searchPatrolAngle += dt * 0.55;
        goalX = params.targetX + Math.cos(this.searchPatrolAngle) * 18.0;
        goalZ = params.targetZ + Math.sin(this.searchPatrolAngle) * 18.0;
      }
    } else if (
      params.hasLineOfSight &&
      distToTarget < 34.0 &&
      params.flankSide !== 0
    ) {
      // ★3 の2台目はわずかに左右へずらして挟み込み気味に接近
      const perpX = Math.cos(params.targetYaw);
      const perpZ = -Math.sin(params.targetYaw);
      const flankAmt = Math.min(4.8, distToTarget * 0.22) * params.flankSide;
      goalX += perpX * flankAmt;
      goalZ += perpZ * flankAmt;
    }

    // 視線が切れているまたは遠距離時は道路グラフ経由で街区を回り込む
    this.pathRecalcTimer -= dt;
    const useRoadPath = !params.hasLineOfSight || distToTarget > 38.0;
    if (useRoadPath) {
      if (this.pathRecalcTimer <= 0) {
        this.pathRecalcTimer = 0.35;
        params.roadGraph.computeNextWaypoint(
          this.x,
          this.z,
          goalX,
          goalZ,
          this.cachedWaypoint,
        );
      }
      goalX = this.cachedWaypoint.x;
      goalZ = this.cachedWaypoint.z;
    } else if (
      params.mode === 'chase' &&
      params.targetIsDriving &&
      distToTarget > 10.0 &&
      Math.abs(params.targetSpeedMs) > 4.0
    ) {
      // 走行中の車両を追い抜く・距離を詰めるための軽いリード予測
      const leadSec = Math.min(0.65, distToTarget / 36.0);
      goalX += Math.sin(params.targetYaw) * params.targetSpeedMs * leadSec;
      goalZ += Math.cos(params.targetYaw) * params.targetSpeedMs * leadSec;
    }

    // 2. スタック検知＆バック復帰マニューバ
    const maxChaseSpeed =
      params.mode === 'search'
        ? 13.0
        : params.wantedLevel === 3
          ? 30.5
          : params.wantedLevel === 2
            ? 23.0
            : 16.0;

    let desiredSpeed = maxChaseSpeed;
    let desiredSteer = 0;

    if (this.reverseRecoveryTimer > 0) {
      this.reverseRecoveryTimer = Math.max(0, this.reverseRecoveryTimer - dt);
      desiredSpeed = -6.2;
      desiredSteer = this.reverseSteerDir * MAX_STEER_ANGLE * 0.92;
    } else {
      // 3. 目標方位＋5方向ウィスカー障害物回避ステアリング
      const desiredYaw = Math.atan2(goalX - this.x, goalZ - this.z);
      let headingError = normalizeAngle(desiredYaw - this.yaw);

      const lookahead = Math.max(6.5, Math.min(18.0, Math.abs(this.speed) * 0.72 + 4.5));
      const avoidanceBias = this.computeWhiskerAvoidance(
        lookahead,
        params.targetVehicleId,
        params.otherObstacles,
      );

      // 障害物が正面を塞いでいる場合は回避バイアスを優先加算
      headingError = normalizeAngle(headingError + avoidanceBias);
      desiredSteer = Math.max(
        -MAX_STEER_ANGLE,
        Math.min(MAX_STEER_ANGLE, headingError * 1.18),
      );

      // 急旋回時は自動的に減速してコーナリングを安定させる
      const turnSeverity = Math.min(1, Math.abs(headingError) / 1.35);
      desiredSpeed *= 1.0 - turnSeverity * 0.56;

      // プレイヤー至近距離での安全な間合い制御（徒歩プレイヤーを轢き続けない＆停車確保しやすい距離で減速）
      if (params.mode === 'chase') {
        if (!params.targetIsDriving) {
          if (distToTarget < 4.0) {
            desiredSpeed = 0;
          } else if (distToTarget < 14.0) {
            const approachRatio = (distToTarget - 4.0) / 10.0;
            desiredSpeed = Math.min(desiredSpeed, 2.2 + approachRatio * 10.5);
          }
        } else {
          const targetAbsSpeed = Math.abs(params.targetSpeedMs);
          if (targetAbsSpeed < 3.6 && distToTarget < 5.2) {
            // 停車・低速車両のすぐ横〜後方へピタリと寄せて確保カウントを維持
            desiredSpeed = 0;
          } else if (targetAbsSpeed < 4.5 && distToTarget < 13.0) {
            const approachRatio = Math.max(0, (distToTarget - 5.2) / 7.8);
            desiredSpeed = Math.min(desiredSpeed, 3.0 + approachRatio * 11.0);
          }
        }
      }

      // 目標が真後ろかつ近距離なら少しバックして切り返す
      if (Math.abs(headingError) > 2.25 && distToTarget < 14.0 && distToTarget > 4.5) {
        this.reverseRecoveryTimer = 0.72;
        this.reverseSteerDir = headingError >= 0 ? -1 : 1;
      }
    }

    // 4. 加減速・ステアリング補間・自転車モデル運動
    const steerDelta = desiredSteer - this.steerAngle;
    const maxSteerStep = STEER_RESPONSE * dt;
    if (Math.abs(steerDelta) <= maxSteerStep) {
      this.steerAngle = desiredSteer;
    } else {
      this.steerAngle += Math.sign(steerDelta) * maxSteerStep;
    }

    const accelRate = params.wantedLevel === 3 ? 13.5 : params.wantedLevel === 2 ? 11.0 : 8.8;
    const brakeRate = 21.0;
    if (desiredSpeed > this.speed) {
      const rate = this.speed < 0 ? brakeRate : accelRate;
      this.speed = Math.min(desiredSpeed, this.speed + rate * dt);
    } else if (desiredSpeed < this.speed) {
      const rate = desiredSpeed < 0 && this.speed <= 0 ? 9.5 : brakeRate;
      this.speed = Math.max(desiredSpeed, this.speed - rate * dt);
    }

    if (Math.abs(this.speed) > 0.03) {
      const angularVel =
        (this.speed / WHEELBASE_METERS) * Math.tan(this.steerAngle);
      this.yaw = normalizeAngle(this.yaw + angularVel * dt);
    }

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const nextX = this.x + fwdX * this.speed * dt;
    const nextZ = this.z + fwdZ * this.speed * dt;

    // 5. 建物・他車両・外周壁との OBB 衝突解決
    const col = this.collisionWorld.resolveVehicleCollision(
      nextX,
      nextZ,
      this.yaw,
      this.dimensions.width,
      this.dimensions.length,
      this.id,
    );
    this.x = col.x;
    this.z = col.z;

    if (col.collided) {
      const vx = fwdX * this.speed;
      const vz = fwdZ * this.speed;
      const vn = vx * col.normalX + vz * col.normalZ;
      if (vn < -0.5) {
        this.speed *= 0.28;
        // 建物等へ正面から当たった場合は素早くバック切り返しを発動
        if (
          this.reverseRecoveryTimer <= 0 &&
          col.hitColliderId !== params.targetVehicleId &&
          distToTarget > 6.5
        ) {
          const leftX = Math.cos(this.yaw);
          const leftZ = -Math.sin(this.yaw);
          const normalSide = col.normalX * leftX + col.normalZ * leftZ;
          this.reverseSteerDir = normalSide >= 0 ? -1 : 1;
          this.reverseRecoveryTimer = 0.92;
        }
      }
    }

    // 6. スタック監視（前進したいのに 0.95秒間 0.75m 未満しか進めない場合はバック切り返し）
    if (this.reverseRecoveryTimer <= 0 && desiredSpeed > 2.5) {
      this.stuckCheckTimer += dt;
      if (this.stuckCheckTimer >= 0.95) {
        const progressed = Math.hypot(
          this.x - this.stuckRefX,
          this.z - this.stuckRefZ,
        );
        this.stuckCheckTimer = 0;
        this.stuckRefX = this.x;
        this.stuckRefZ = this.z;
        if (progressed < 0.75) {
          this.reverseRecoveryTimer = 1.05;
          this.reverseSteerDir = this.steerAngle >= 0 ? -1 : 1;
        }
      }
    } else {
      this.stuckCheckTimer = 0;
      this.stuckRefX = this.x;
      this.stuckRefZ = this.z;
    }

    // 7. 地面高さ追従・4輪回転＆ステア・コライダー同期
    const targetGroundY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(this.x, this.z),
    );
    this.y += (targetGroundY - this.y) * Math.min(1, dt * 14.0);
    if (Math.abs(this.y - targetGroundY) < 0.002) {
      this.y = targetGroundY;
    }

    this.spinWheels(this.speed * dt);
    this.syncTransformAndCollider();
  }

  private computeWhiskerAvoidance(
    lookahead: number,
    targetVehicleId: string | null,
    otherObstacles: readonly TrafficObstacle[],
  ): number {
    const originY = this.y + 0.9;
    let centerHitDist = lookahead;
    let leftClear = lookahead;
    let rightClear = lookahead;

    for (let i = 0; i < WHISKER_ANGLES.length; i += 1) {
      const ang = this.yaw + WHISKER_ANGLES[i];
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);
      const range = i === 0 ? lookahead : lookahead * (i <= 2 ? 0.85 : 0.62);
      const hit = this.collisionWorld.raycastCameraOcclusion(
        this.x + dx * 2.2,
        originY,
        this.z + dz * 2.2,
        dx,
        0,
        dz,
        range,
        this.id,
        0.48,
      );
      const clearDist = hit !== null ? hit : range;
      if (i === 0) {
        centerHitDist = clearDist;
      } else if (WHISKER_ANGLES[i] > 0) {
        leftClear = Math.min(leftClear, clearDist);
      } else {
        rightClear = Math.min(rightClear, clearDist);
      }
    }

    let bias = 0;
    if (centerHitDist < lookahead * 0.92) {
      const urgency = 1 - centerHitDist / lookahead;
      const preferLeft = leftClear >= rightClear ? 1 : -1;
      bias += preferLeft * (0.45 + urgency * 0.85);
    } else if (leftClear < 5.5 || rightClear < 5.5) {
      const diff = (leftClear - rightClear) / 6.0;
      bias += Math.max(-0.45, Math.min(0.45, diff * 0.55));
    }

    // 近接 AI 交通車両・僚機パトカーとの軽い横回避
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const leftX = Math.cos(this.yaw);
    const leftZ = -Math.sin(this.yaw);

    for (let i = 0; i < otherObstacles.length; i += 1) {
      const obs = otherObstacles[i];
      if (obs.id === this.id || obs.id === targetVehicleId) continue;
      if (obs.kind === 'player' || obs.kind === 'pedestrian') continue;
      const rx = obs.x - this.x;
      const rz = obs.z - this.z;
      const distSq = rx * rx + rz * rz;
      if (distSq > 144 || distSq < 0.01) continue;
      const fwdDot = rx * fwdX + rz * fwdZ;
      if (fwdDot < 0.5 || fwdDot > 11.0) continue;
      const lat = rx * leftX + rz * leftZ;
      if (Math.abs(lat) < this.dimensions.width + obs.halfW + 0.8) {
        const pushSign = lat >= 0 ? -1 : 1;
        const w = (11.0 - fwdDot) / 11.0;
        bias += pushSign * w * 0.52;
      }
    }

    return Math.max(-1.25, Math.min(1.25, bias));
  }

  private updateEmergencyLights(
    dt: number,
    strobeActive: boolean,
    nightFactor: number,
  ): void {
    this.flashPhase += dt * (strobeActive ? 13.5 : 8.0);
    const phase = this.flashPhase;

    // 回転リフレクターの連続回転
    this.emergencyRig.redRotor.rotation.y = phase * 1.15;
    this.emergencyRig.blueRotor.rotation.y = -phase * 1.15 + Math.PI * 0.5;

    // 実車 LED パトライト風ダブル点滅パターン（左赤×2 -> 右青×2）
    const cycle = (phase * 0.28) % 1;
    const redFlash =
      (cycle < 0.14 || (cycle >= 0.22 && cycle < 0.38)) ? 1.0 : 0.14;
    const blueFlash =
      ((cycle >= 0.5 && cycle < 0.64) || (cycle >= 0.72 && cycle < 0.88))
        ? 1.0
        : 0.14;
    const whiteFlash =
      (cycle >= 0.42 && cycle < 0.48) || (cycle >= 0.92 && cycle < 0.98)
        ? 1.0
        : 0.08;

    const nightBoost = 0.65 + nightFactor * 0.35;

    this.emergencyRig.redPodMat.color.setRGB(
      0.28 + redFlash * 0.72,
      0.04 + redFlash * 0.14,
      0.06 + redFlash * 0.16,
    );
    this.emergencyRig.bluePodMat.color.setRGB(
      0.05 + blueFlash * 0.18,
      0.16 + blueFlash * 0.46,
      0.32 + blueFlash * 0.68,
    );
    this.emergencyRig.whiteStrobeMat.opacity = 0.15 + whiteFlash * 0.85;

    this.emergencyRig.redRoofHaloMat.opacity = redFlash * 0.92 * nightBoost;
    this.emergencyRig.blueRoofHaloMat.opacity = blueFlash * 0.92 * nightBoost;
    const redScale = 1.25 + redFlash * 0.7;
    const blueScale = 1.25 + blueFlash * 0.7;
    this.emergencyRig.redRoofHalo.scale.set(redScale * 1.25, redScale * 0.95, 1);
    this.emergencyRig.blueRoofHalo.scale.set(blueScale * 1.25, blueScale * 0.95, 1);

    // 前面警光灯（ルーフと逆位相気味に交互フラッシュ）
    const gRed = blueFlash;
    const gBlue = redFlash;
    this.emergencyRig.grilleRedMat.color.setRGB(
      0.22 + gRed * 0.78,
      0.03 + gRed * 0.12,
      0.05 + gRed * 0.12,
    );
    this.emergencyRig.grilleBlueMat.color.setRGB(
      0.04 + gBlue * 0.16,
      0.14 + gBlue * 0.46,
      0.28 + gBlue * 0.72,
    );
    this.emergencyRig.grilleRedHaloMat.opacity = gRed * 0.78 * nightBoost;
    this.emergencyRig.grilleBlueHaloMat.opacity = gBlue * 0.78 * nightBoost;
  }

  private spinWheels(travelDelta: number): void {
    const spinDelta = travelDelta / this.avgWheelRadius;
    for (const slot of WHEEL_SLOTS) {
      const w = this.wheels[slot];
      if (!w) continue;
      if (w.steerable) {
        w.steerPivot.rotation.y = this.steerAngle;
      }
      w.spinPivot.rotation.x += spinDelta;
    }
  }

  private syncTransformAndCollider(): void {
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.set(0, this.yaw, 0);

    this.collisionWorld.upsertCollider(
      this.id,
      this.x,
      this.z,
      this.dimensions.width * COLLIDER_SHRINK,
      this.dimensions.length * COLLIDER_SHRINK,
      this.yaw,
      this.y,
      this.y + this.dimensions.height,
    );
  }

  /**
   * 共有 GLB テンプレート（cityBuilder 所有）のジオメトリ・マテリアルは破棄せず、
   * 本パトカー専用に追加したライトリグ・回転灯とコライダーのみを安全に解放する。
   */
  public dispose(): void {
    this.deactivate();
    this.root.remove(this.headTailRig.group);
    this.headTailRig.dispose();
    this.root.remove(this.emergencyRig.group);
    this.emergencyRig.dispose();
  }
}
