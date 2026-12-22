import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { LoadedPedestrianTemplate } from '../pedestrians/pedestrianManager';
import { createNormalizedBoneLookup } from '../player/playerModel';
import {
  ISLAND_NPCS,
  resolveIslandNpcFloorY,
  type IslandNpcDialogueRole,
  type IslandNpcSpec,
} from './islandAreaConfig';

export interface IslandNpcCollisionOut {
  x: number;
  z: number;
  collided: boolean;
}

export interface IslandTalkableNpcOut {
  found: boolean;
  npcId: string;
  speakerName: string;
  speakerSubtitle: string;
  dialogueRole: IslandNpcDialogueRole;
  distanceMeters: number;
  x: number;
  y: number;
  z: number;
}

export interface IslandLifeHandle {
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
    out: IslandNpcCollisionOut,
  ) => boolean;
  readonly findNearestTalkableNpc: (
    playerX: number,
    playerZ: number,
    out: IslandTalkableNpcOut,
    playerY?: number,
  ) => boolean;
  readonly beginNpcDialogue: (
    npcId: string,
    playerX: number,
    playerZ: number,
  ) => boolean;
  readonly endNpcDialogue: (npcId: string | null) => void;
  readonly dispose: () => void;
}

interface IslandNpcRuntime {
  readonly spec: IslandNpcSpec;
  readonly wrapper: THREE.Group;
  clonedModel: THREE.Object3D | null;
  attachedTemplateId: string | null;
  mixer: THREE.AnimationMixer | null;
  idleAction: THREE.AnimationAction | null;
  walkAction: THREE.AnimationAction | null;
  headBone: THREE.Object3D | null;
  headRestQuat: THREE.Quaternion;
  isWalking: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  waypointIndex: number;
  pauseTimerSec: number;
}

const ISLAND_NPC_COLLISION_RADIUS = 0.44;
const ISLAND_GUIDE_TALK_RANGE_M = 4.4;
const ISLAND_TOURIST_TALK_RANGE_M = 3.4;

const _measureBox = new THREE.Box3();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _headYawQuat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _gullDummy = new THREE.Object3D();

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

/**
 * Mixamo キャラクターを実測 Box3（および骨格フォールバック）で目標等身大身長へ正規化し、足裏 minY = 0 に接地する。
 */
function normalizeIslandCharacterScaleAndGround(
  cloned: THREE.Object3D,
  template: LoadedPedestrianTemplate,
  targetHeightMeters: number,
): void {
  // 親ラッパーのワールド座標 Y が Box3.setFromObject に混入して全 NPC が Y=0 へ沈むのを防ぐため、計測中は必ず切り離す
  const prevParent = cloned.parent;
  if (prevParent) {
    prevParent.remove(cloned);
  }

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
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
      const bb = node.geometry.boundingBox;
      if (bb) {
        if (bb.min.y < geomMinY) geomMinY = bb.min.y;
        if (bb.max.y > geomMaxY) geomMaxY = bb.max.y;
      }
    }
  });

  _measureBox.setFromObject(cloned);
  const boxH = _measureBox.max.y - _measureBox.min.y;
  const boxValid =
    Number.isFinite(boxH) &&
    boxH >= 0.7 &&
    boxH <= 3.2 &&
    Number.isFinite(_measureBox.min.y) &&
    Math.abs(_measureBox.min.y) < 1.5;

  let measuredH: number;
  let measuredMinY: number;
  const geomH =
    Number.isFinite(geomMinY) && Number.isFinite(geomMaxY) ? geomMaxY - geomMinY : 0;

  if (boxValid) {
    measuredH = boxH;
    measuredMinY = _measureBox.min.y;
  } else if (geomH >= 0.7 && geomH <= 3.2) {
    measuredH = geomH;
    measuredMinY = geomMinY;
  } else {
    const bones = createNormalizedBoneLookup(cloned);
    const headTop = bones.find('HeadTop_End') ?? bones.find('Head');
    const footBone =
      bones.find('LeftToe_End') ?? bones.find('LeftFoot') ?? bones.find('RightFoot');
    let boneH = 0;
    let boneMinY = 0;
    if (headTop && footBone) {
      headTop.getWorldPosition(_vecA);
      footBone.getWorldPosition(_vecB);
      const diff = _vecA.y - _vecB.y;
      if (Number.isFinite(diff) && diff >= 0.7 && diff <= 3.2) {
        boneH = diff;
        boneMinY = Math.min(0, _vecB.y);
      }
    }
    if (boneH >= 0.7) {
      measuredH = boneH;
      measuredMinY = boneMinY;
    } else {
      measuredH = Math.max(0.7, template.rawHeight);
      measuredMinY = template.rawMinY;
    }
  }

  const scale = Math.max(0.55, Math.min(1.55, targetHeightMeters / Math.max(0.5, measuredH)));
  cloned.scale.setScalar(scale);
  cloned.updateMatrixWorld(true);
  cloned.traverse((node) => {
    if (node instanceof THREE.SkinnedMesh && node.skeleton) {
      node.skeleton.update();
    }
  });

  _measureBox.setFromObject(cloned);
  const sBoxH = _measureBox.max.y - _measureBox.min.y;
  const sBoxValid =
    Number.isFinite(sBoxH) &&
    sBoxH >= 0.7 &&
    sBoxH <= 3.2 &&
    Number.isFinite(_measureBox.min.y) &&
    Math.abs(_measureBox.min.y) < 1.2;
  const groundOffsetY = sBoxValid ? -_measureBox.min.y : -measuredMinY * scale;
  cloned.position.set(0, groundOffsetY, 0);
  cloned.updateMatrixWorld(true);

  if (prevParent) {
    prevParent.add(cloned);
    prevParent.updateMatrixWorld(true);
  }
}

/**
 * PHASE 6-ISLAND1a: しおかぜじまの案内係員・観光客 NPC（共有リアル人物 GLB）＆海鳥を構築する。
 */
export function createIslandLife(parent: THREE.Group): IslandLifeHandle {
  const group = new THREE.Group();
  group.name = 'IslandLife';
  parent.add(group);

  const npcs: IslandNpcRuntime[] = ISLAND_NPCS.map((spec) => {
    const wrapper = new THREE.Group();
    wrapper.name = `IslandNpc_${spec.id}`;
    const y = resolveIslandNpcFloorY(spec);
    wrapper.position.set(spec.x, y, spec.z);
    wrapper.rotation.y = spec.yaw;
    group.add(wrapper);
    return {
      spec,
      wrapper,
      clonedModel: null,
      attachedTemplateId: null,
      mixer: null,
      idleAction: null,
      walkAction: null,
      headBone: null,
      headRestQuat: new THREE.Quaternion(),
      isWalking: false,
      x: spec.x,
      y,
      z: spec.z,
      yaw: spec.yaw,
      waypointIndex: 0,
      pauseTimerSec: 0,
    };
  });

  // 共有 AO 接地影デカール（1 DC）
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 64;
  aoCanvas.height = 64;
  const aoCtx = aoCanvas.getContext('2d');
  if (aoCtx) {
    const g = aoCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(6, 12, 18, 0.72)');
    g.addColorStop(0.55, 'rgba(6, 12, 18, 0.34)');
    g.addColorStop(1.0, 'rgba(6, 12, 18, 0.0)');
    aoCtx.fillStyle = g;
    aoCtx.fillRect(0, 0, 64, 64);
  }
  const aoTex = new THREE.CanvasTexture(aoCanvas);
  const aoGeo = new THREE.PlaneGeometry(0.95, 0.95);
  aoGeo.rotateX(-Math.PI * 0.5);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, npcs.length);
  aoInst.name = 'IslandNpcFootAo';
  aoInst.castShadow = false;
  aoInst.receiveShadow = false;
  aoInst.frustumCulled = false;
  group.add(aoInst);

  // 旋回するウミネコ 5 羽（1 DC）
  const gullPositions = new Float32Array([
    0, 0, 0.25, -0.58, 0.08, -0.1, -0.12, 0.02, -0.22,
    0, 0, 0.25, 0.12, 0.02, -0.22, 0.58, 0.08, -0.1,
  ]);
  const gullGeo = new THREE.BufferGeometry();
  gullGeo.setAttribute('position', new THREE.BufferAttribute(gullPositions, 3));
  gullGeo.computeVertexNormals();
  const gullMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    side: THREE.DoubleSide,
  });
  const gullCount = 5;
  const gullInst = new THREE.InstancedMesh(gullGeo, gullMat, gullCount);
  gullInst.name = 'IslandSeagulls';
  gullInst.frustumCulled = false;
  group.add(gullInst);

  const gullStates = [
    { cx: -6, cz: 32, rx: 18, rz: 14, y: 17.5, speed: 0.28, angle: 0.2 },
    { cx: 4, cz: -36, rx: 22, rz: 18, y: 26.5, speed: -0.22, angle: 1.5 },
    { cx: 36, cz: 4, rx: 16, rz: 14, y: 15.0, speed: 0.31, angle: 2.8 },
    { cx: -26, cz: 44, rx: 14, rz: 16, y: 14.5, speed: 0.25, angle: 4.1 },
    { cx: 10, cz: 10, rx: 26, rz: 22, y: 21.0, speed: -0.19, angle: 5.2 },
  ];

  const attachToNpc = (npc: IslandNpcRuntime, modelId: string, template: LoadedPedestrianTemplate): void => {
    if (npc.clonedModel) {
      npc.mixer?.stopAllAction();
      npc.clonedModel.removeFromParent();
      npc.clonedModel = null;
      npc.mixer = null;
      npc.idleAction = null;
      npc.walkAction = null;
      npc.headBone = null;
    }

    const cloned = SkeletonUtils.clone(template.scene);
    cloned.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.castShadow = false;
        node.receiveShadow = true;
        node.frustumCulled = false;
      }
    });

    const mixer = new THREE.AnimationMixer(cloned);
    npc.mixer = mixer;
    const idleClip = template.retargetedClips.idle ?? template.animations[0] ?? null;
    const walkClip = template.retargetedClips.walk ?? idleClip;
    if (idleClip) {
      const act = mixer.clipAction(idleClip);
      act.enabled = true;
      act.setEffectiveWeight(1);
      act.play();
      npc.idleAction = act;
    }
    if (walkClip) {
      const wAct = mixer.clipAction(walkClip);
      wAct.enabled = true;
      wAct.setEffectiveWeight(0);
      wAct.play();
      npc.walkAction = wAct;
    }

    // FIX-ISLAND3a-NPC: 親ラッパーへ追加する前のローカル空間 (parent === null) で
    // 初期 Idle ポーズ評価＋等身大スケール正規化＋足裏 minY = 0 接地を完了させ、
    // ワールド座標 Y を誤って引き算して全 NPC が Y=0 へ埋没していた不具合を根治する。
    mixer.update(0.016);
    normalizeIslandCharacterScaleAndGround(cloned, template, npc.spec.targetHeightMeters);

    const bones = createNormalizedBoneLookup(cloned);
    const head = bones.find('Head');
    if (head) {
      npc.headBone = head;
      npc.headRestQuat.copy(head.quaternion);
    }

    npc.wrapper.add(cloned);
    npc.wrapper.updateMatrixWorld(true);
    npc.clonedModel = cloned;
    npc.attachedTemplateId = modelId;
  };

  let elapsedSec = 0;
  let activeDialogueNpcId: string | null = null;
  let dialogueTargetX = 0;
  let dialogueTargetZ = 0;

  return {
    group,
    attachTemplate: (modelId: string, template: LoadedPedestrianTemplate) => {
      for (let i = 0; i < npcs.length; i += 1) {
        const npc = npcs[i];
        const exact = npc.spec.preferredModelId === modelId;
        if (exact) {
          attachToNpc(npc, modelId, template);
        } else if (!npc.clonedModel && npc.attachedTemplateId === null) {
          attachToNpc(npc, modelId, template);
        }
      }
    },
    update: (dt: number, playerX?: number, playerZ?: number) => {
      const safeDt = Math.max(0, Math.min(0.05, dt));
      elapsedSec += safeDt;

      for (let i = 0; i < npcs.length; i += 1) {
        const npc = npcs[i];
        const isTalking = activeDialogueNpcId === npc.spec.id;
        const wps = npc.spec.waypoints;
        let moving = false;

        if (isTalking) {
          // 会話中は移動停止し、プレイヤー方向へ滑らかに向き直る（案内係はカウンター内の自然角へ制限）
          const tx = playerX !== undefined ? playerX : dialogueTargetX;
          const tz = playerZ !== undefined ? playerZ : dialogueTargetZ;
          dialogueTargetX = tx;
          dialogueTargetZ = tz;
          const dx = tx - npc.x;
          const dz = tz - npc.z;
          if (Math.hypot(dx, dz) > 0.05) {
            const rawYaw = Math.atan2(dx, dz);
            const targetYaw =
              npc.spec.role === 'guide'
                ? normalizeAngle(
                    npc.spec.yaw +
                      Math.max(-1.25, Math.min(1.25, normalizeAngle(rawYaw - npc.spec.yaw))),
                  )
                : rawYaw;
            npc.yaw = moveAngleToward(npc.yaw, targetYaw, 4.4 * safeDt);
          }
        } else if (wps && wps.length >= 2) {
          const nearPlayer =
            playerX !== undefined &&
            playerZ !== undefined &&
            Math.hypot(playerX - npc.x, playerZ - npc.z) < 2.2;
          if (nearPlayer) {
            npc.pauseTimerSec = Math.max(npc.pauseTimerSec, 0.45);
          }
          if (npc.pauseTimerSec > 0) {
            npc.pauseTimerSec = Math.max(0, npc.pauseTimerSec - safeDt);
          } else {
            const target = wps[npc.waypointIndex];
            const dx = target.x - npc.x;
            const dz = target.z - npc.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.45) {
              npc.waypointIndex = (npc.waypointIndex + 1) % wps.length;
              npc.pauseTimerSec = 2.4;
            } else {
              const step = Math.min(dist, (npc.spec.speed ?? 1.05) * safeDt);
              npc.x += (dx / dist) * step;
              npc.z += (dz / dist) * step;
              npc.y = resolveIslandNpcFloorY(npc.spec, npc.x, npc.z);
              const wantYaw = Math.atan2(dx, dz);
              npc.yaw = moveAngleToward(npc.yaw, wantYaw, 3.6 * safeDt);
              moving = true;
            }
          }
        } else if (
          npc.spec.role === 'guide' &&
          playerX !== undefined &&
          playerZ !== undefined
        ) {
          const dx = playerX - npc.x;
          const dz = playerZ - npc.z;
          const dist = Math.hypot(dx, dz);
          const targetYaw =
            dist < 7.5
              ? normalizeAngle(
                  npc.spec.yaw +
                    Math.max(
                      -0.85,
                      Math.min(0.85, normalizeAngle(Math.atan2(dx, dz) - npc.spec.yaw)),
                    ),
                )
              : npc.spec.yaw;
          npc.yaw = moveAngleToward(npc.yaw, targetYaw, 2.8 * safeDt);
        } else {
          // 立ち止まり観光客は会話終了後に元の向きへ穏やかに復帰
          npc.yaw = moveAngleToward(npc.yaw, npc.spec.yaw, 2.6 * safeDt);
        }

        npc.wrapper.position.set(npc.x, npc.y, npc.z);
        npc.wrapper.rotation.y = npc.yaw;

        if (npc.isWalking !== moving) {
          npc.isWalking = moving;
          if (npc.idleAction && npc.walkAction && npc.idleAction !== npc.walkAction) {
            if (moving) {
              npc.walkAction.setEffectiveWeight(1);
              npc.idleAction.setEffectiveWeight(0);
            } else {
              npc.idleAction.setEffectiveWeight(1);
              npc.walkAction.setEffectiveWeight(0);
            }
          }
        }
        npc.mixer?.update(safeDt);

        // 近いプレイヤーまたは会話相手への自然な首向き補正（AnimationMixer.update() 直後・レスト基準絶対適用）
        if (npc.headBone) {
          let headYaw = 0;
          const lookX = isTalking ? dialogueTargetX : playerX;
          const lookZ = isTalking ? dialogueTargetZ : playerZ;
          if (lookX !== undefined && lookZ !== undefined) {
            const dx = lookX - npc.x;
            const dz = lookZ - npc.z;
            const dist = Math.hypot(dx, dz);
            const maxLookDist = isTalking ? 10.0 : 6.0;
            if (dist < maxLookDist && dist > 0.35) {
              const rel = normalizeAngle(Math.atan2(dx, dz) - npc.yaw);
              if (Math.abs(rel) < 1.35) {
                headYaw = Math.max(-0.55, Math.min(0.55, rel));
              }
            }
          }
          _headYawQuat.setFromAxisAngle(_yAxis, headYaw);
          npc.headBone.quaternion.copy(npc.headRestQuat).multiply(_headYawQuat);
          npc.wrapper.updateMatrixWorld(true);
        }

        // 足元 AO デカール同期
        _gullDummy.position.set(npc.x, npc.y + 0.03, npc.z);
        _gullDummy.rotation.set(0, 0, 0);
        _gullDummy.scale.set(1, 1, 1);
        _gullDummy.updateMatrix();
        aoInst.setMatrixAt(i, _gullDummy.matrix);
      }
      aoInst.instanceMatrix.needsUpdate = true;

      // ウミネコ旋回更新
      for (let i = 0; i < gullCount; i += 1) {
        const gs = gullStates[i];
        gs.angle += gs.speed * safeDt;
        const gx = gs.cx + Math.cos(gs.angle) * gs.rx;
        const gz = gs.cz + Math.sin(gs.angle) * gs.rz;
        const tx = -Math.sin(gs.angle) * gs.rx * Math.sign(gs.speed);
        const tz = Math.cos(gs.angle) * gs.rz * Math.sign(gs.speed);
        const gy = gs.y + Math.sin(elapsedSec * 1.4 + i) * 0.7;
        const flap = 0.8 + 0.35 * Math.sin(elapsedSec * 6.5 + i * 1.7);
        _gullDummy.position.set(gx, gy, gz);
        _gullDummy.rotation.set(0, Math.atan2(tx, tz), Math.sin(gs.angle) * 0.14);
        _gullDummy.scale.set(1.15, flap, 1.0);
        _gullDummy.updateMatrix();
        gullInst.setMatrixAt(i, _gullDummy.matrix);
      }
      gullInst.instanceMatrix.needsUpdate = true;
    },
    resolveNpcCollision: (
      px: number,
      py: number,
      pz: number,
      playerRadius: number,
      out: IslandNpcCollisionOut,
    ) => {
      let curX = px;
      let curZ = pz;
      let collided = false;
      const minSep = playerRadius + ISLAND_NPC_COLLISION_RADIUS;
      const minSepSq = minSep * minSep;

      for (let i = 0; i < npcs.length; i += 1) {
        const npc = npcs[i];
        if (Math.abs(py - npc.y) > 2.2) continue;
        const dx = curX - npc.x;
        const dz = curZ - npc.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minSepSq) {
          const d = Math.sqrt(Math.max(1e-6, dSq));
          const push = minSep - d;
          curX += (dx / d) * push;
          curZ += (dz / d) * push;
          collided = true;
        }
      }
      out.x = curX;
      out.z = curZ;
      out.collided = collided;
      return collided;
    },
    findNearestTalkableNpc: (
      playerX: number,
      playerZ: number,
      out: IslandTalkableNpcOut,
      playerY?: number,
    ) => {
      out.found = false;
      out.npcId = '';
      out.speakerName = '';
      out.speakerSubtitle = '';
      out.dialogueRole = 'island_tourist_pier';
      out.distanceMeters = Infinity;
      out.x = 0;
      out.y = 0;
      out.z = 0;

      let bestDist = Infinity;
      for (let i = 0; i < npcs.length; i += 1) {
        const npc = npcs[i];
        if (!npc.clonedModel) continue;
        if (playerY !== undefined && Math.abs(playerY - npc.y) > 2.4) continue;
        const maxRange =
          npc.spec.role === 'guide'
            ? ISLAND_GUIDE_TALK_RANGE_M
            : ISLAND_TOURIST_TALK_RANGE_M;
        const dist = Math.hypot(playerX - npc.x, playerZ - npc.z);
        if (dist <= maxRange && dist < bestDist) {
          bestDist = dist;
          out.found = true;
          out.npcId = npc.spec.id;
          out.speakerName = npc.spec.name;
          out.speakerSubtitle = npc.spec.speakerSubtitle;
          out.dialogueRole = npc.spec.dialogueRole;
          out.distanceMeters = dist;
          out.x = npc.x;
          out.y = npc.y;
          out.z = npc.z;
        }
      }
      return out.found;
    },
    beginNpcDialogue: (npcId: string, playerX: number, playerZ: number) => {
      for (let i = 0; i < npcs.length; i += 1) {
        const npc = npcs[i];
        if (npc.spec.id === npcId && npc.clonedModel) {
          activeDialogueNpcId = npcId;
          dialogueTargetX = playerX;
          dialogueTargetZ = playerZ;
          return true;
        }
      }
      return false;
    },
    endNpcDialogue: (npcId: string | null) => {
      if (npcId === null || activeDialogueNpcId === npcId) {
        activeDialogueNpcId = null;
      }
    },
    dispose: () => {
      activeDialogueNpcId = null;
      for (let i = 0; i < npcs.length; i += 1) {
        npcs[i].mixer?.stopAllAction();
        npcs[i].clonedModel = null;
      }
      aoGeo.dispose();
      aoMat.dispose();
      aoTex.dispose();
      gullGeo.dispose();
      gullMat.dispose();
      group.removeFromParent();
    },
  };
}
