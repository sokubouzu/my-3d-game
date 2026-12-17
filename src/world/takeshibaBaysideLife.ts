import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { LoadedPedestrianTemplate } from '../pedestrians/pedestrianManager';
import { createNormalizedBoneLookup } from '../player/playerModel';
import {
  TAKESHIBA_SEAGULL_ORBITS,
  TAKESHIBA_STAFF_SPECS,
  TAKESHIBA_TOURIST_ROUTES,
  sampleTakeshibaGroundY,
  type TakeshibaStaffSpec,
  type TakeshibaTouristRouteSpec,
} from './takeshibaBaysideConfig';

export interface TakeshibaNpcCollisionOut {
  x: number;
  z: number;
  collided: boolean;
}

export interface TakeshibaBaysideLifeHandle {
  readonly group: THREE.Group;
  readonly attachTemplate: (
    modelId: string,
    template: LoadedPedestrianTemplate,
  ) => void;
  readonly update: (dt: number, playerX?: number, playerZ?: number) => void;
  readonly resolveNpcCollision: (
    px: number,
    py: number,
    pz: number,
    playerRadius: number,
    out: TakeshibaNpcCollisionOut,
  ) => boolean;
  readonly setNightFactor: (factor: number) => void;
  readonly dispose: () => void;
}

interface TouristAgentRuntime {
  readonly spec: TakeshibaTouristRouteSpec;
  readonly wrapper: THREE.Group;
  clonedModel: THREE.Object3D | null;
  modelAttached: boolean;
  attachedTemplateId: string | null;
  poseNormalizedWithIdle: boolean;
  mixer: THREE.AnimationMixer | null;
  idleClip: THREE.AnimationClip | null;
  walkClip: THREE.AnimationClip | null;
  idleAction: THREE.AnimationAction | null;
  walkAction: THREE.AnimationAction | null;
  isWalking: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  waypointIndex: number;
  pauseRemainingSec: number;
}

interface StaffAgentRuntime {
  readonly spec: TakeshibaStaffSpec;
  readonly wrapper: THREE.Group;
  clonedModel: THREE.Object3D | null;
  modelAttached: boolean;
  attachedTemplateId: string | null;
  poseNormalizedWithIdle: boolean;
  mixer: THREE.AnimationMixer | null;
  idleClip: THREE.AnimationClip | null;
  idleAction: THREE.AnimationAction | null;
  headBone: THREE.Object3D | null;
  headRestQuat: THREE.Quaternion;
  x: number;
  y: number;
  z: number;
  yaw: number;
  wasPlayerNear: boolean;
  nodTimerSec: number;
}

interface SeagullRuntime {
  readonly orbitIndex: number;
  angle: number;
  flapCycle: number;
  prevX: number;
  prevZ: number;
  prevYaw: number;
}

const SEAGULL_SHADER_KEY = 'takeshiba-seagull-v1';

/** FIX-BAYSIDE-QUALITY1: 竹芝全 NPC の水平押し出し衝突半径 (m) */
const TAKESHIBA_NPC_COLLISION_RADIUS = 0.44;
const TOURIST_PLAYER_YIELD_DIST = 1.22;
const TOURIST_PLAYER_CLOSE_STOP_DIST = 0.94;
const STAFF_MAX_TURN_FROM_DEFAULT_RAD = 0.92;
const STAFF_GREET_NOD_DURATION_SEC = 1.05;

// ゼロアロケーション再利用スクラッチ
const _instDummy = new THREE.Object3D();
const _measureBox = new THREE.Box3();
const _measureVecA = new THREE.Vector3();
const _measureVecB = new THREE.Vector3();
const _greetPitchQuat = new THREE.Quaternion();
const _greetPitchAxis = new THREE.Vector3(1, 0, 0);

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function moveAngleToward(
  current: number,
  target: number,
  maxStep: number,
): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxStep) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(diff) * maxStep);
}

/**
 * FIX-BAYSIDE-QUALITY1:
 * クローン済み Mixamo 人物モデルに対して実測 Box3（および SkinnedMesh 異常値時の骨格/ジオメトリ安全フォールバック）
 * から目標身長へ厳密に正規化し、足裏 minY を正確に y = 0 へ接地させる。
 * - 元の街のプレイヤー表示身長 1.70m を基準に、竹芝の全観光客・店員を自然な等身大比率へ統一する。
 */
function normalizeTakeshibaCharacterScaleAndGround(
  cloned: THREE.Object3D,
  template: LoadedPedestrianTemplate,
  targetHeightMeters: number,
): void {
  cloned.scale.set(1, 1, 1);
  cloned.position.set(0, 0, 0);
  cloned.rotation.set(0, 0, 0);
  cloned.updateMatrixWorld(true);

  let geomMinY = Infinity;
  let geomMaxY = -Infinity;
  cloned.traverse((node) => {
    if (node instanceof THREE.SkinnedMesh && node.skeleton) {
      node.skeleton.update();
    }
    if (node instanceof THREE.Mesh && node.geometry) {
      if (!node.geometry.boundingBox) {
        node.geometry.computeBoundingBox();
      }
      const bb = node.geometry.boundingBox;
      if (bb) {
        if (bb.min.y < geomMinY) geomMinY = bb.min.y;
        if (bb.max.y > geomMaxY) geomMaxY = bb.max.y;
      }
    }
  });

  // 1) 実測 Box3 高さを最優先で検証（SkinnedMesh ワールド変換済み AABB）
  _measureBox.setFromObject(cloned);
  const boxHeight = _measureBox.max.y - _measureBox.min.y;
  const boxValid =
    Number.isFinite(boxHeight) &&
    boxHeight >= 0.7 &&
    boxHeight <= 3.2 &&
    Number.isFinite(_measureBox.min.y) &&
    Math.abs(_measureBox.min.y) < 1.5;

  // 2) Armature.scale=0.01 等の影響で Box3 がメートル範囲外となった場合は骨格/ジオメトリ実測へ安全フォールバック
  const geomHeight =
    Number.isFinite(geomMinY) && Number.isFinite(geomMaxY)
      ? geomMaxY - geomMinY
      : 0;
  let measuredHeight: number;
  let measuredMinY: number;

  if (boxValid) {
    measuredHeight = boxHeight;
    measuredMinY = _measureBox.min.y;
  } else if (geomHeight >= 0.7 && geomHeight <= 3.2) {
    measuredHeight = geomHeight;
    measuredMinY = geomMinY;
  } else {
    const bones = createNormalizedBoneLookup(cloned);
    const headTop = bones.find('HeadTop_End') ?? bones.find('Head');
    const footBone =
      bones.find('LeftToe_End') ??
      bones.find('LeftFoot') ??
      bones.find('RightFoot');
    let boneHeight = 0;
    let boneMinY = 0;
    if (headTop && footBone) {
      headTop.getWorldPosition(_measureVecA);
      footBone.getWorldPosition(_measureVecB);
      const rawDiff = _measureVecA.y - _measureVecB.y;
      if (Number.isFinite(rawDiff) && rawDiff >= 0.7 && rawDiff <= 3.2) {
        boneHeight = rawDiff;
        boneMinY = Math.min(0, _measureVecB.y);
      }
    }
    if (boneHeight >= 0.7) {
      measuredHeight = boneHeight;
      measuredMinY = boneMinY;
    } else {
      measuredHeight = Math.max(0.7, template.rawHeight);
      measuredMinY = template.rawMinY;
    }
  }

  const rawScale = targetHeightMeters / Math.max(0.5, measuredHeight);
  const clampedScale = Math.max(0.55, Math.min(1.55, rawScale));
  cloned.scale.setScalar(clampedScale);
  cloned.updateMatrixWorld(true);
  cloned.traverse((node) => {
    if (node instanceof THREE.SkinnedMesh && node.skeleton) {
      node.skeleton.update();
    }
  });

  // スケール適用後の実測 Box3 minY で足裏を厳密に y = 0 へ接地補正
  _measureBox.setFromObject(cloned);
  const scaledBoxH = _measureBox.max.y - _measureBox.min.y;
  const scaledBoxValid =
    Number.isFinite(scaledBoxH) &&
    scaledBoxH >= 0.7 &&
    scaledBoxH <= 3.2 &&
    Number.isFinite(_measureBox.min.y) &&
    Math.abs(_measureBox.min.y) < 1.2;

  const groundOffsetY = scaledBoxValid
    ? -_measureBox.min.y
    : -measuredMinY * clampedScale;
  cloned.position.set(0, groundOffsetY, 0);
  cloned.updateMatrixWorld(true);
}

function createNpcFootAoTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, 2, h, h, h - 1);
    grad.addColorStop(0.0, 'rgba(8, 12, 20, 0.78)');
    grad.addColorStop(0.5, 'rgba(8, 12, 20, 0.36)');
    grad.addColorStop(1.0, 'rgba(8, 12, 20, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function pushGullTri(
  pos: number[],
  col: number[],
  kinds: number[],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  rgb: readonly [number, number, number],
  kind: number,
): void {
  pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  col.push(rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2]);
  kinds.push(kind, kind, kind);
}

function pushGullDoubleTri(
  pos: number[],
  col: number[],
  kinds: number[],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  topRgb: readonly [number, number, number],
  botRgb: readonly [number, number, number],
  kind: number,
): void {
  pushGullTri(pos, col, kinds, a, b, c, topRgb, kind);
  pushGullTri(pos, col, kinds, a, c, b, botRgb, kind);
}

/**
 * 彫刻的な海鳥（カモメ）3D ジオメトリ（白胴体・淡灰翼・黒翼端・黄くちばし・+Z 進行方向）。
 * aPartKind: 0=胴体, 2=左翼, 3=右翼（頂点シェーダで羽ばたきアニメーション）。
 */
function createSeagullGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const kinds: number[] = [];

  const white: [number, number, number] = [0.95, 0.96, 0.98];
  const wingGrey: [number, number, number] = [0.72, 0.76, 0.82];
  const wingTipDark: [number, number, number] = [0.16, 0.19, 0.24];
  const wingUnder: [number, number, number] = [0.88, 0.9, 0.94];
  const beakYellow: [number, number, number] = [0.95, 0.74, 0.18];

  const nose: [number, number, number] = [0, 0.028, 0.34];
  const tailBase: [number, number, number] = [0, 0.01, -0.22];
  const rTop: [number, number, number] = [0, 0.075, 0.04];
  const rBot: [number, number, number] = [0, -0.045, 0.05];
  const rL: [number, number, number] = [-0.065, 0.015, 0.04];
  const rR: [number, number, number] = [0.065, 0.015, 0.04];

  pushGullTri(pos, col, kinds, nose, rTop, rL, white, 0);
  pushGullTri(pos, col, kinds, nose, rR, rTop, white, 0);
  pushGullTri(pos, col, kinds, nose, rL, rBot, white, 0);
  pushGullTri(pos, col, kinds, nose, rBot, rR, white, 0);

  pushGullTri(pos, col, kinds, tailBase, rL, rTop, wingGrey, 0);
  pushGullTri(pos, col, kinds, tailBase, rTop, rR, wingGrey, 0);
  pushGullTri(pos, col, kinds, tailBase, rBot, rL, white, 0);
  pushGullTri(pos, col, kinds, tailBase, rR, rBot, white, 0);

  const beakTip: [number, number, number] = [0, 0.014, 0.44];
  const bL: [number, number, number] = [-0.018, 0.024, 0.32];
  const bR: [number, number, number] = [0.018, 0.024, 0.32];
  const bTop: [number, number, number] = [0, 0.036, 0.32];
  pushGullTri(pos, col, kinds, beakTip, bTop, bL, beakYellow, 0);
  pushGullTri(pos, col, kinds, beakTip, bR, bTop, beakYellow, 0);
  pushGullTri(pos, col, kinds, beakTip, bL, bR, beakYellow, 0);

  const tL: [number, number, number] = [-0.11, 0.02, -0.43];
  const tR: [number, number, number] = [0.11, 0.02, -0.43];
  const tM: [number, number, number] = [0, 0.024, -0.46];
  pushGullDoubleTri(pos, col, kinds, tailBase, tL, tM, white, wingUnder, 0);
  pushGullDoubleTri(pos, col, kinds, tailBase, tM, tR, white, wingUnder, 0);

  for (const side of [-1, 1] as const) {
    const pk = side < 0 ? 2 : 3;
    const sF: [number, number, number] = [side * 0.055, 0.024, 0.14];
    const sB: [number, number, number] = [side * 0.055, 0.016, -0.09];
    const mF: [number, number, number] = [side * 0.32, 0.062, 0.12];
    const mB: [number, number, number] = [side * 0.3, 0.042, -0.11];
    const tipF: [number, number, number] = [side * 0.62, 0.03, -0.03];
    const tipB: [number, number, number] = [side * 0.54, 0.02, -0.16];

    if (side > 0) {
      pushGullDoubleTri(pos, col, kinds, sF, mF, mB, wingGrey, wingUnder, pk);
      pushGullDoubleTri(pos, col, kinds, sF, mB, sB, wingGrey, wingUnder, pk);
      pushGullDoubleTri(pos, col, kinds, mF, tipF, tipB, wingTipDark, wingUnder, pk);
      pushGullDoubleTri(pos, col, kinds, mF, tipB, mB, wingTipDark, wingUnder, pk);
    } else {
      pushGullDoubleTri(pos, col, kinds, sF, mB, mF, wingGrey, wingUnder, pk);
      pushGullDoubleTri(pos, col, kinds, sF, sB, mB, wingGrey, wingUnder, pk);
      pushGullDoubleTri(pos, col, kinds, mF, tipB, tipF, wingTipDark, wingUnder, pk);
      pushGullDoubleTri(pos, col, kinds, mF, mB, tipB, wingTipDark, wingUnder, pk);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aPartKind', new THREE.Float32BufferAttribute(kinds, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * PHASE 6-BAYSIDE1 / FIX-BAYSIDE-QUALITY1:
 * 竹芝エリア専用の観光客 NPC 10 名 ＋ 売り場店員・係員 NPC 4 名
 * （既存 Mixamo 市民テンプレート共有再利用・追加 GLB 0・厳密 Box3 等身大正規化・滑らか水平衝突判定）
 * ＆ 上空旋回カモメ 12 羽（1 DC InstancedMesh・GPU 羽ばたき）。
 * 竹芝滞在時のみ update() が呼ばれるため、元の街滞在中の CPU / GPU コストは完全 0。
 */
export function createTakeshibaBaysideLife(
  parent: THREE.Object3D,
): TakeshibaBaysideLifeHandle {
  const group = new THREE.Group();
  group.name = 'TakeshibaBaysideLife';
  parent.add(group);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];

  // =========================================================================
  // 1. 観光客 NPC 10 名（親子連れ 2 組＋海辺散策客 6 名）
  // =========================================================================
  const agents: TouristAgentRuntime[] = [];
  for (let i = 0; i < TAKESHIBA_TOURIST_ROUTES.length; i += 1) {
    const spec = TAKESHIBA_TOURIST_ROUTES[i];
    const startWp = spec.waypoints[0];
    const nextWp = spec.waypoints[1 % spec.waypoints.length];
    const startY = sampleTakeshibaGroundY(startWp.x, startWp.z);
    const startYaw = Math.atan2(nextWp.x - startWp.x, nextWp.z - startWp.z);

    const wrapper = new THREE.Group();
    wrapper.name = `TakeshibaTourist_${spec.id}`;
    wrapper.position.set(startWp.x, startY, startWp.z);
    wrapper.rotation.y = startYaw;
    group.add(wrapper);

    agents.push({
      spec,
      wrapper,
      clonedModel: null,
      modelAttached: false,
      attachedTemplateId: null,
      poseNormalizedWithIdle: false,
      mixer: null,
      idleClip: null,
      walkClip: null,
      idleAction: null,
      walkAction: null,
      isWalking: true,
      x: startWp.x,
      y: startY,
      z: startWp.z,
      yaw: startYaw,
      waypointIndex: 1 % spec.waypoints.length,
      pauseRemainingSec: i % 3 === 0 ? 1.2 + i * 0.35 : 0,
    });
  }

  // =========================================================================
  // 1-B. FIX-BAYSIDE-QUALITY1: 各売り場の店員・係員 NPC 4 名（きっぷうりば・マーケット・カフェ・屋台）
  // =========================================================================
  const staffAgents: StaffAgentRuntime[] = [];
  for (let i = 0; i < TAKESHIBA_STAFF_SPECS.length; i += 1) {
    const spec = TAKESHIBA_STAFF_SPECS[i];
    const startY = sampleTakeshibaGroundY(spec.x, spec.z) + spec.floorOffsetY;

    const wrapper = new THREE.Group();
    wrapper.name = `TakeshibaStaff_${spec.id}`;
    wrapper.position.set(spec.x, startY, spec.z);
    wrapper.rotation.y = spec.defaultYaw;
    group.add(wrapper);

    staffAgents.push({
      spec,
      wrapper,
      clonedModel: null,
      modelAttached: false,
      attachedTemplateId: null,
      poseNormalizedWithIdle: false,
      mixer: null,
      idleClip: null,
      idleAction: null,
      headBone: null,
      headRestQuat: new THREE.Quaternion(),
      x: spec.x,
      y: startY,
      z: spec.z,
      yaw: spec.defaultYaw,
      wasPlayerNear: false,
      nodTimerSec: 0,
    });
  }

  // 全観光客＆屋外店員共有の足元接地影 AO（1 DC InstancedMesh）
  const maxFootAoCount = agents.length + staffAgents.length;
  const footAoTex = createNpcFootAoTexture();
  ownedTexs.push(footAoTex);
  const footAoGeo = new THREE.PlaneGeometry(0.88, 0.88);
  footAoGeo.rotateX(-Math.PI / 2);
  ownedGeos.push(footAoGeo);
  const footAoMat = new THREE.MeshBasicMaterial({
    map: footAoTex,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  ownedMats.push(footAoMat);
  const footAoInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >(footAoGeo, footAoMat, maxFootAoCount);
  footAoInst.name = 'TakeshibaNpcFootAo';
  footAoInst.castShadow = false;
  footAoInst.receiveShadow = false;
  footAoInst.frustumCulled = false;
  group.add(footAoInst);

  const prepareClonedNpcMeshes = (cloned: THREE.Object3D): void => {
    cloned.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) {
        node.frustumCulled = false;
      }
      if (node instanceof THREE.Mesh) {
        node.castShadow = false;
        node.receiveShadow = true;
      }
    });
  };

  const syncAgentClips = (
    agent: TouristAgentRuntime,
    tpl: LoadedPedestrianTemplate,
  ): void => {
    if (!agent.mixer) return;
    const nextIdle = tpl.retargetedClips.idle;
    const nextWalk = tpl.retargetedClips.walk;

    if (nextIdle && nextIdle !== agent.idleClip) {
      agent.idleAction?.stop();
      agent.idleClip = nextIdle;
      agent.idleAction = agent.mixer.clipAction(nextIdle);
      agent.idleAction.setLoop(THREE.LoopRepeat, Infinity);
      agent.idleAction.enabled = true;
      agent.idleAction.play();
    }
    if (nextWalk && nextWalk !== agent.walkClip) {
      agent.walkAction?.stop();
      agent.walkClip = nextWalk;
      agent.walkAction = agent.mixer.clipAction(nextWalk);
      agent.walkAction.setLoop(THREE.LoopRepeat, Infinity);
      agent.walkAction.enabled = true;
      agent.walkAction.play();
    }
    if (agent.idleAction && agent.walkAction) {
      agent.idleAction.setEffectiveWeight(agent.isWalking ? 0 : 1);
      agent.walkAction.setEffectiveWeight(agent.isWalking ? 1 : 0);
    } else if (agent.idleAction) {
      agent.idleAction.setEffectiveWeight(1);
    } else if (agent.walkAction) {
      agent.walkAction.setEffectiveWeight(1);
    }
    agent.mixer.update(0);

    // Idle リターゲット完了時に 1 回だけ実ポーズ基準の身長・足元接地を再確定
    if (nextIdle && !agent.poseNormalizedWithIdle && agent.clonedModel) {
      normalizeTakeshibaCharacterScaleAndGround(
        agent.clonedModel,
        tpl,
        agent.spec.targetHeightMeters,
      );
      agent.poseNormalizedWithIdle = true;
    }
  };

  const syncStaffClips = (
    staff: StaffAgentRuntime,
    tpl: LoadedPedestrianTemplate,
    staffIndex: number,
  ): void => {
    if (!staff.mixer) return;
    const nextIdle = tpl.retargetedClips.idle;
    if (nextIdle && nextIdle !== staff.idleClip) {
      staff.idleAction?.stop();
      staff.idleClip = nextIdle;
      staff.idleAction = staff.mixer.clipAction(nextIdle);
      staff.idleAction.setLoop(THREE.LoopRepeat, Infinity);
      staff.idleAction.enabled = true;
      staff.idleAction.time = (staffIndex * 0.9) % Math.max(0.5, nextIdle.duration);
      staff.idleAction.play();
      staff.idleAction.setEffectiveWeight(1);
      staff.mixer.update(0);
    }
    if (nextIdle && !staff.poseNormalizedWithIdle && staff.clonedModel) {
      normalizeTakeshibaCharacterScaleAndGround(
        staff.clonedModel,
        tpl,
        staff.spec.targetHeightMeters,
      );
      staff.poseNormalizedWithIdle = true;
    }
  };

  const attachTemplate = (
    modelId: string,
    template: LoadedPedestrianTemplate,
  ): void => {
    // 1) 観光客 NPC 10 名
    for (let i = 0; i < agents.length; i += 1) {
      const ag = agents[i];
      const exactMatch = ag.spec.preferredModelId === modelId;
      if (!exactMatch) continue;
      if (ag.modelAttached && ag.attachedTemplateId === template.spec.id) {
        syncAgentClips(ag, template);
        continue;
      }

      if (ag.clonedModel) {
        ag.mixer?.stopAllAction();
        ag.wrapper.remove(ag.clonedModel);
        ag.clonedModel = null;
        ag.idleClip = null;
        ag.walkClip = null;
        ag.idleAction = null;
        ag.walkAction = null;
      }

      const cloned = SkeletonUtils.clone(template.scene);
      prepareClonedNpcMeshes(cloned);
      normalizeTakeshibaCharacterScaleAndGround(
        cloned,
        template,
        ag.spec.targetHeightMeters,
      );

      ag.wrapper.add(cloned);
      ag.clonedModel = cloned;
      ag.mixer = new THREE.AnimationMixer(cloned);
      ag.modelAttached = true;
      ag.attachedTemplateId = template.spec.id;
      ag.poseNormalizedWithIdle = false;
      syncAgentClips(ag, template);
    }

    // 2) 各売り場の店員・係員 NPC 4 名
    for (let i = 0; i < staffAgents.length; i += 1) {
      const st = staffAgents[i];
      const exactMatch = st.spec.preferredModelId === modelId;
      if (!exactMatch) continue;
      if (st.modelAttached && st.attachedTemplateId === template.spec.id) {
        syncStaffClips(st, template, i);
        continue;
      }

      if (st.clonedModel) {
        st.mixer?.stopAllAction();
        st.wrapper.remove(st.clonedModel);
        st.clonedModel = null;
        st.idleClip = null;
        st.idleAction = null;
      }

      const cloned = SkeletonUtils.clone(template.scene);
      prepareClonedNpcMeshes(cloned);
      normalizeTakeshibaCharacterScaleAndGround(
        cloned,
        template,
        st.spec.targetHeightMeters,
      );

      const bones = createNormalizedBoneLookup(cloned);
      const headBone = bones.find('Head') ?? bones.find('Neck');
      st.headBone = headBone;
      if (headBone) {
        st.headRestQuat.copy(headBone.quaternion);
      }

      st.wrapper.add(cloned);
      st.clonedModel = cloned;
      st.mixer = new THREE.AnimationMixer(cloned);
      st.modelAttached = true;
      st.attachedTemplateId = template.spec.id;
      st.poseNormalizedWithIdle = false;
      syncStaffClips(st, template, i);
    }
  };

  // =========================================================================
  // 2. 上空を旋回するカモメ 12 羽（1 DC InstancedMesh + GPU 羽ばたきシェーダ）
  // =========================================================================
  const gullCount = TAKESHIBA_SEAGULL_ORBITS.length;
  const gullGeo = createSeagullGeometry();
  ownedGeos.push(gullGeo);
  const gullFlapAttr = new THREE.InstancedBufferAttribute(
    new Float32Array(gullCount),
    1,
  );
  gullFlapAttr.setUsage(THREE.DynamicDrawUsage);
  gullGeo.setAttribute('aFlapAngle', gullFlapAttr);

  const gullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.7,
    metalness: 0.04,
    envMapIntensity: 0.84,
  });
  gullMat.customProgramCacheKey = () => SEAGULL_SHADER_KEY;
  gullMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aPartKind;
attribute float aFlapAngle;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
if (aPartKind > 1.5) {
  float side = aPartKind < 2.5 ? -1.0 : 1.0;
  float span = max(0.0, abs(transformed.x) - 0.05);
  float bend = aFlapAngle * side * (1.0 + span * 0.45);
  float c = cos(bend);
  float s = sin(bend);
  float lx = transformed.x - side * 0.05;
  float ly = transformed.y - 0.02;
  transformed.x = side * 0.05 + lx * c - ly * s;
  transformed.y = 0.02 + lx * s + ly * c;
}`,
      );
  };
  ownedMats.push(gullMat);

  const gullInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(gullGeo, gullMat, gullCount);
  gullInst.name = 'TakeshibaSeagullsInstanced';
  gullInst.castShadow = false;
  gullInst.receiveShadow = false;
  gullInst.frustumCulled = false;
  group.add(gullInst);

  const gulls: SeagullRuntime[] = [];
  for (let i = 0; i < gullCount; i += 1) {
    const orb = TAKESHIBA_SEAGULL_ORBITS[i];
    const x = orb.centerX + Math.cos(orb.phase) * orb.radiusX;
    const z = orb.centerZ + Math.sin(orb.phase) * orb.radiusZ;
    gulls.push({
      orbitIndex: i,
      angle: orb.phase,
      flapCycle: i * 0.85,
      prevX: x,
      prevZ: z,
      prevYaw: 0,
    });
  }

  let elapsedSec = 0;

  /**
   * FIX-BAYSIDE-QUALITY1:
   * 竹芝の全アクティブ NPC（移動中の観光客 10 名＋屋外店員）との滑らかな円形水平押し出し衝突解決。
   * ゼロアロケーション・2 パス解決・中心重複時の決定論的退避ベクトルによりすり抜けとスタックを両防止。
   */
  const resolveNpcCollision = (
    px: number,
    py: number,
    pz: number,
    playerRadius: number,
    out: TakeshibaNpcCollisionOut,
  ): boolean => {
    out.x = px;
    out.z = pz;
    out.collided = false;

    const minDist = playerRadius + TAKESHIBA_NPC_COLLISION_RADIUS;
    const minDistSq = minDist * minDist;

    for (let pass = 0; pass < 2; pass += 1) {
      let passHit = false;

      for (let i = 0; i < agents.length; i += 1) {
        const ag = agents[i];
        if (!ag.modelAttached) continue;
        if (Math.abs(py - ag.y) > 1.75) continue;
        const dx = out.x - ag.x;
        const dz = out.z - ag.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDistSq) {
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            out.x = ag.x + (dx / dist) * minDist;
            out.z = ag.z + (dz / dist) * minDist;
          } else {
            // 万一完全一致しても NaN / スタックせず NPC の側面方向へ押し出す
            out.x = ag.x + Math.cos(ag.yaw) * minDist;
            out.z = ag.z - Math.sin(ag.yaw) * minDist;
          }
          out.collided = true;
          passHit = true;
        }
      }

      for (let i = 0; i < staffAgents.length; i += 1) {
        const st = staffAgents[i];
        if (!st.modelAttached || !st.spec.enableDirectCollision) continue;
        if (Math.abs(py - st.y) > 1.75) continue;
        const dx = out.x - st.x;
        const dz = out.z - st.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDistSq) {
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            out.x = st.x + (dx / dist) * minDist;
            out.z = st.z + (dz / dist) * minDist;
          } else {
            out.x = st.x + Math.sin(st.yaw) * minDist;
            out.z = st.z + Math.cos(st.yaw) * minDist;
          }
          out.collided = true;
          passHit = true;
        }
      }

      if (!passHit) break;
    }

    return out.collided;
  };

  const update = (dt: number, playerX?: number, playerZ?: number): void => {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    elapsedSec += safeDt;

    const hasPlayer =
      playerX !== undefined &&
      playerZ !== undefined &&
      Number.isFinite(playerX) &&
      Number.isFinite(playerZ);

    // 1. 観光客 NPC の散策・プレイヤー譲り一時停止・立ち止まり・向き・モーション更新
    let visibleAoCount = 0;
    for (let i = 0; i < agents.length; i += 1) {
      const ag = agents[i];
      const wps = ag.spec.waypoints;
      const target = wps[ag.waypointIndex];

      if (ag.pauseRemainingSec > 0) {
        ag.pauseRemainingSec -= safeDt;
        ag.isWalking = false;
        if (ag.spec.lookAtX !== undefined && ag.spec.lookAtZ !== undefined) {
          const lookYaw = Math.atan2(
            ag.spec.lookAtX - ag.x,
            ag.spec.lookAtZ - ag.z,
          );
          ag.yaw = moveAngleToward(ag.yaw, lookYaw, 2.8 * safeDt);
        }
      } else {
        const dx = target.x - ag.x;
        const dz = target.z - ag.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.45) {
          ag.waypointIndex = (ag.waypointIndex + 1) % wps.length;
          ag.pauseRemainingSec = ag.spec.pauseSec;
          ag.isWalking = false;
        } else {
          const dirX = dx / dist;
          const dirZ = dz / dist;

          // プレイヤーが進路上にいる場合は踏みつけ・挟み込みを防ぐため一時停止して譲る
          let yieldToPlayer = false;
          if (hasPlayer) {
            const pdx = playerX - ag.x;
            const pdz = playerZ - ag.z;
            const pDist = Math.hypot(pdx, pdz);
            if (pDist < TOURIST_PLAYER_CLOSE_STOP_DIST) {
              yieldToPlayer = true;
            } else if (pDist < TOURIST_PLAYER_YIELD_DIST && pDist > 1e-4) {
              const fwdDot = (pdx * dirX + pdz * dirZ) / pDist;
              if (fwdDot > 0.25) {
                yieldToPlayer = true;
              }
            }
          }

          if (yieldToPlayer) {
            ag.isWalking = false;
          } else {
            const step = Math.min(dist, ag.spec.speed * safeDt);
            ag.x += dirX * step;
            ag.z += dirZ * step;
            const moveYaw = Math.atan2(dx, dz);
            ag.yaw = moveAngleToward(ag.yaw, moveYaw, 4.2 * safeDt);
            ag.isWalking = true;
          }
        }
      }

      ag.y = sampleTakeshibaGroundY(ag.x, ag.z);
      ag.wrapper.position.set(ag.x, ag.y, ag.z);
      ag.wrapper.rotation.y = ag.yaw;

      if (ag.mixer) {
        if (ag.idleAction && ag.walkAction) {
          const targetWalkW = ag.isWalking ? 1 : 0;
          const curWalkW = ag.walkAction.getEffectiveWeight();
          const nextWalkW =
            curWalkW + (targetWalkW - curWalkW) * Math.min(1, safeDt * 7.5);
          ag.walkAction.setEffectiveWeight(nextWalkW);
          ag.idleAction.setEffectiveWeight(1 - nextWalkW);
          ag.walkAction.setEffectiveTimeScale(ag.spec.isChild ? 1.08 : 0.96);
        }
        ag.mixer.update(safeDt);
      }

      if (ag.modelAttached) {
        const aoScale = ag.spec.isChild ? 0.88 : 1.0;
        _instDummy.position.set(ag.x, ag.y + 0.018, ag.z);
        _instDummy.rotation.set(0, 0, 0);
        _instDummy.scale.set(aoScale, 1, aoScale);
        _instDummy.updateMatrix();
        footAoInst.setMatrixAt(visibleAoCount, _instDummy.matrix);
        visibleAoCount += 1;
      }
    }

    // 1-B. FIX-BAYSIDE-QUALITY1: 売り場店員・係員 NPC 4 名の Idle＆接近挨拶演出
    for (let i = 0; i < staffAgents.length; i += 1) {
      const st = staffAgents[i];
      let targetYaw = st.spec.defaultYaw;
      let isNearFront = false;

      if (hasPlayer) {
        const pdx = playerX - st.x;
        const pdz = playerZ - st.z;
        const pDist = Math.hypot(pdx, pdz);
        if (pDist < st.spec.greetRangeMeters && pDist > 0.05) {
          const toPlayerYaw = Math.atan2(pdx, pdz);
          const relYaw = normalizeAngle(toPlayerYaw - st.spec.defaultYaw);
          if (Math.abs(relYaw) < 1.75) {
            isNearFront = true;
            const clampedRel = Math.max(
              -STAFF_MAX_TURN_FROM_DEFAULT_RAD,
              Math.min(STAFF_MAX_TURN_FROM_DEFAULT_RAD, relYaw),
            );
            targetYaw = normalizeAngle(st.spec.defaultYaw + clampedRel);
          }
        }
      }

      if (isNearFront && !st.wasPlayerNear && st.nodTimerSec <= 0) {
        st.nodTimerSec = STAFF_GREET_NOD_DURATION_SEC;
      }
      st.wasPlayerNear = isNearFront;
      const prevNodTimer = st.nodTimerSec;
      if (st.nodTimerSec > 0) {
        st.nodTimerSec = Math.max(0, st.nodTimerSec - safeDt);
      }

      st.yaw = moveAngleToward(st.yaw, targetYaw, 3.2 * safeDt);
      st.wrapper.rotation.y = st.yaw;

      if (st.mixer) {
        st.mixer.update(safeDt);
      }

      // プレイヤー接近時のさりげない会釈演出（Mixer 更新後に 1 フレーム分の角度を適用し累積なし）
      if (st.headBone && st.nodTimerSec > 0) {
        const nodProgress =
          1.0 - st.nodTimerSec / STAFF_GREET_NOD_DURATION_SEC;
        const nodPitch = Math.sin(nodProgress * Math.PI) * 0.2;
        if (!st.idleAction) {
          st.headBone.quaternion.copy(st.headRestQuat);
        }
        _greetPitchQuat.setFromAxisAngle(_greetPitchAxis, nodPitch);
        st.headBone.quaternion.multiply(_greetPitchQuat);
        st.wrapper.updateMatrixWorld(true);
      } else if (st.headBone && prevNodTimer > 0 && !st.idleAction) {
        st.headBone.quaternion.copy(st.headRestQuat);
        st.wrapper.updateMatrixWorld(true);
      }

      if (st.modelAttached && st.spec.showFootAo) {
        _instDummy.position.set(st.x, st.y + 0.018, st.z);
        _instDummy.rotation.set(0, 0, 0);
        _instDummy.scale.set(1, 1, 1);
        _instDummy.updateMatrix();
        footAoInst.setMatrixAt(visibleAoCount, _instDummy.matrix);
        visibleAoCount += 1;
      }
    }

    footAoInst.count = visibleAoCount;
    footAoInst.visible = visibleAoCount > 0;
    if (visibleAoCount > 0) {
      footAoInst.instanceMatrix.needsUpdate = true;
    }

    // 2. 上空旋回カモメの飛行・バンク角・滑空/羽ばたきサイクル更新
    for (let i = 0; i < gulls.length; i += 1) {
      const g = gulls[i];
      const orb = TAKESHIBA_SEAGULL_ORBITS[g.orbitIndex];
      g.angle += orb.angularSpeed * safeDt;
      g.flapCycle += 4.2 * safeDt;

      const gx = orb.centerX + Math.cos(g.angle) * orb.radiusX;
      const gz = orb.centerZ + Math.sin(g.angle) * orb.radiusZ;
      const gy = orb.altitude + Math.sin(elapsedSec * 0.9 + orb.phase) * 1.1;

      const vx = gx - g.prevX;
      const vz = gz - g.prevZ;
      const yaw =
        vx * vx + vz * vz > 1e-6 ? Math.atan2(vx, vz) : g.prevYaw;
      const bankRoll = orb.angularSpeed > 0 ? -0.22 : 0.22;

      g.prevX = gx;
      g.prevZ = gz;
      g.prevYaw = yaw;

      // 旋回中に羽ばたきと優雅な滑空を交互に繰り返す
      const glideWave = Math.sin(elapsedSec * 0.6 + orb.phase * 2.1);
      const flapAngle =
        glideWave > -0.15
          ? Math.sin(g.flapCycle) * 0.56
          : 0.08 * Math.sin(g.flapCycle * 0.35);
      gullFlapAttr.setX(i, flapAngle);

      _instDummy.position.set(gx, gy, gz);
      _instDummy.rotation.set(0, yaw, bankRoll);
      _instDummy.scale.setScalar(orb.scale);
      _instDummy.updateMatrix();
      gullInst.setMatrixAt(i, _instDummy.matrix);
    }
    gullFlapAttr.needsUpdate = true;
    gullInst.instanceMatrix.needsUpdate = true;
  };

  const setNightFactor = (factor: number): void => {
    const nf = Math.max(0, Math.min(1, factor));
    footAoMat.opacity = 0.34 * (1 - nf * 0.45);
    // 夜間はカモメを静かに休ませる（昼〜夕方のみ旋回表示）
    gullInst.visible = nf < 0.72;
  };

  return {
    group,
    attachTemplate,
    update,
    resolveNpcCollision,
    setNightFactor,
    dispose: () => {
      for (let i = 0; i < agents.length; i += 1) {
        agents[i].mixer?.stopAllAction();
      }
      for (let i = 0; i < staffAgents.length; i += 1) {
        staffAgents[i].mixer?.stopAllAction();
      }
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
