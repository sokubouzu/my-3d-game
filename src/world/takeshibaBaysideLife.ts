import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { LoadedPedestrianTemplate } from '../pedestrians/pedestrianManager';
import {
  TAKESHIBA_SEAGULL_ORBITS,
  TAKESHIBA_TOURIST_ROUTES,
  sampleTakeshibaGroundY,
  type TakeshibaTouristRouteSpec,
} from './takeshibaBaysideConfig';

export interface TakeshibaBaysideLifeHandle {
  readonly group: THREE.Group;
  readonly attachTemplate: (
    modelId: string,
    template: LoadedPedestrianTemplate,
  ) => void;
  readonly update: (dt: number) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly dispose: () => void;
}

interface TouristAgentRuntime {
  readonly spec: TakeshibaTouristRouteSpec;
  readonly wrapper: THREE.Group;
  modelAttached: boolean;
  attachedTemplateId: string | null;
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

interface SeagullRuntime {
  readonly orbitIndex: number;
  angle: number;
  flapCycle: number;
  prevX: number;
  prevZ: number;
  prevYaw: number;
}

const SEAGULL_SHADER_KEY = 'takeshiba-seagull-v1';

// ゼロアロケーション再利用スクラッチ
const _instDummy = new THREE.Object3D();

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function moveAngleToward(current: number, target: number, maxStep: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxStep) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(diff) * maxStep);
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
 * PHASE 6-BAYSIDE1: 竹芝エリア専用の観光客 NPC 10 名（既存 Mixamo 市民テンプレート共有再利用・追加GLB 0）
 * ＆ 上空旋回カモメ 8 羽（1 DC InstancedMesh・GPU 羽ばたき）。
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
      modelAttached: false,
      attachedTemplateId: null,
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

  // 全観光客共有の足元接地影 AO（1 DC InstancedMesh）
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
  >(footAoGeo, footAoMat, agents.length);
  footAoInst.name = 'TakeshibaNpcFootAo';
  footAoInst.castShadow = false;
  footAoInst.receiveShadow = false;
  footAoInst.frustumCulled = false;
  group.add(footAoInst);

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
  };

  const attachTemplate = (
    modelId: string,
    template: LoadedPedestrianTemplate,
  ): void => {
    for (let i = 0; i < agents.length; i += 1) {
      const ag = agents[i];
      const exactMatch = ag.spec.preferredModelId === modelId;
      if (!exactMatch && ag.modelAttached) continue;
      if (ag.modelAttached && ag.attachedTemplateId === template.spec.id) {
        syncAgentClips(ag, template);
        continue;
      }
      if (!exactMatch) continue;

      // 既存ロード済み Mixamo テンプレートを軽量クローン（ジオメトリ・テクスチャ 100% 共有）
      const cloned = SkeletonUtils.clone(template.scene);
      const childScale = ag.spec.isChild ? 0.72 : 1.0;
      const finalScale = template.baseScaleFactor * childScale;
      cloned.scale.setScalar(finalScale);
      cloned.position.set(0, template.baseMinYOffset * childScale, 0);
      cloned.traverse((node) => {
        if (node instanceof THREE.SkinnedMesh) {
          node.frustumCulled = false;
        }
        if (node instanceof THREE.Mesh) {
          node.castShadow = false;
          node.receiveShadow = true;
        }
      });

      ag.wrapper.add(cloned);
      ag.mixer = new THREE.AnimationMixer(cloned);
      ag.modelAttached = true;
      ag.attachedTemplateId = template.spec.id;
      syncAgentClips(ag, template);
    }
  };

  // =========================================================================
  // 2. 上空を旋回するカモメ 8 羽（1 DC InstancedMesh + GPU 羽ばたきシェーダ）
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

  const update = (dt: number): void => {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    elapsedSec += safeDt;

    // 1. 観光客 NPC の散策・立ち止まり・向き・モーション更新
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
          const step = Math.min(dist, ag.spec.speed * safeDt);
          ag.x += (dx / dist) * step;
          ag.z += (dz / dist) * step;
          const moveYaw = Math.atan2(dx, dz);
          ag.yaw = moveAngleToward(ag.yaw, moveYaw, 4.2 * safeDt);
          ag.isWalking = true;
        }
      }

      ag.y = sampleTakeshibaGroundY(ag.x, ag.z);
      ag.wrapper.position.set(ag.x, ag.y, ag.z);
      ag.wrapper.rotation.y = ag.yaw;

      if (ag.mixer) {
        if (ag.idleAction && ag.walkAction) {
          const targetWalkW = ag.isWalking ? 1 : 0;
          const curWalkW = ag.walkAction.getEffectiveWeight();
          const nextWalkW = curWalkW + (targetWalkW - curWalkW) * Math.min(1, safeDt * 7.5);
          ag.walkAction.setEffectiveWeight(nextWalkW);
          ag.idleAction.setEffectiveWeight(1 - nextWalkW);
          ag.walkAction.setEffectiveTimeScale(ag.spec.isChild ? 1.18 : 0.96);
        }
        ag.mixer.update(safeDt);
      }

      if (ag.modelAttached) {
        const aoScale = ag.spec.isChild ? 0.74 : 1.0;
        _instDummy.position.set(ag.x, ag.y + 0.018, ag.z);
        _instDummy.rotation.set(0, 0, 0);
        _instDummy.scale.set(aoScale, 1, aoScale);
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
        glideWave > -0.15 ? Math.sin(g.flapCycle) * 0.56 : 0.08 * Math.sin(g.flapCycle * 0.35);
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
    setNightFactor,
    dispose: () => {
      for (let i = 0; i < agents.length; i += 1) {
        agents[i].mixer?.stopAllAction();
      }
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
