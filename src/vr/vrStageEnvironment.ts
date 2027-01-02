import * as THREE from 'three';
import { CollisionWorld } from '../world/collisionWorld';
import { mergeSimpleGeometries } from '../world/infraGeometry';
import { getOrCreateVrPbrTextures } from './vrPbrTextures';
import { VR_STAGE_CONFIG, type VrStageId } from './vrTypes';
import type {
  VrArenaEnvironmentId,
  VrBoostPadRuntimeState,
  VrDestructibleRuntimeState,
} from './vrCombatTypes';
import {
  createVrCyberTakeshibaStage,
  type VrCyberTakeshibaStageHandle,
} from './vrCyberTakeshibaStage';

/**
 * PHASE 7-ZF1 / PHASE 8-ZF4A: ZERO FRONTIER マルチステージ独立 VR 環境モジュール。
 * - 第1章：白×シアンの角丸八角形 50m×50m クリーン SF 試験室（通常／溶鉱炉モード）
 * - 第2章：超軽量 76m×56m 電脳竹芝ベイサイドステージ（オンデマンド生成＆切替・退室時完全 dispose）
 * - PMREMGenerator による専用環境反射マップをモジュール単位で参照カウントキャッシュし、
 *   10往復以上の入退場や dispose→再生成でも WebGLRenderTarget を一切リークさせない。
 */

export interface VrStageTutorialVisualState {
  readonly mode: 'hidden' | 'move_target' | 'terminal_target' | 'inversion_drone';
  readonly moveTargetX: number;
  readonly moveTargetZ: number;
  readonly moveTargetRadiusM: number;
  readonly terminalX: number;
  readonly terminalZ: number;
  readonly terminalProgress01: number;
  readonly terminalRestored: boolean;
  readonly droneX: number;
  readonly droneY: number;
  readonly droneZ: number;
  readonly droneYaw: number;
  readonly droneCharging01: number;
  readonly droneInReversalWindow: boolean;
}

export interface VrStageThemeOverride {
  readonly accentColorHex?: number;
  readonly lightIntensityScale?: number;
}

export interface VrStageEnvironmentHandle {
  readonly root: THREE.Group;
  readonly collisionWorld: CollisionWorld;
  readonly envMap: THREE.Texture | null;
  readonly ensureEnvironmentReady: (forceRebuild?: boolean) => THREE.Texture | null;
  readonly setStageEnvironment: (stageId: VrStageId) => void;
  readonly getActiveEnvironmentId: () => VrArenaEnvironmentId;
  readonly syncBoostPadStates: (states: readonly VrBoostPadRuntimeState[]) => void;
  readonly syncDestructibleStates: (
    states: readonly VrDestructibleRuntimeState[],
  ) => void;
  readonly spawnDestructionDebris: (
    x: number,
    y: number,
    z: number,
    count: number,
    accentHex: number,
  ) => void;
  readonly setActive: (active: boolean) => void;
  readonly resetStageRun: () => void;
  readonly setBossReactorMode: (enabled: boolean) => void;
  readonly setThemeOverride?: (override: VrStageThemeOverride | null) => void;
  readonly setTutorialVisualState: (state: VrStageTutorialVisualState | null) => void;
  readonly triggerTerminalActivated: () => void;
  readonly isTerminalActivated: () => boolean;
  readonly isPlayerNearTerminal: (
    px: number,
    pz: number,
  ) => { near: boolean; distM: number };
  readonly update: (dt: number, camera: THREE.Camera) => void;
  readonly dispose: () => void;
}

interface VrPmremCacheEntry {
  target: THREE.WebGLRenderTarget;
  refCount: number;
}

interface FloatingParticleSpec {
  readonly baseAngle: number;
  readonly radius: number;
  readonly angularSpeed: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly riseSpeed: number;
  readonly initialPhase: number;
  readonly swayAmp: number;
  readonly swayFreq: number;
  readonly baseScale: number;
}

interface FloatingMonitorSpec {
  readonly x: number;
  readonly baseY: number;
  readonly z: number;
  readonly rotY: number;
  readonly tiltX: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly phase: number;
}

const OCTAGON_SIDES = 8;
const INNER_WALL_APOTHEM = 23.4;
const WALL_THICKNESS = 1.6;
const WALL_CENTER_R = INNER_WALL_APOTHEM + WALL_THICKNESS * 0.5;
const OCTAGON_SIDE_WIDTH = 2 * INNER_WALL_APOTHEM * Math.tan(Math.PI / OCTAGON_SIDES);
/** 2階観覧メザニンデッキ高度（戦闘カメラ視界に収まる Y = 4.90m） */
const MEZZANINE_DECK_Y = 4.9;
const GALLERY_INNER_APOTHEM = 20.15;
const CONSOLE_RING_RADIUS = 20.8;
const PARTICLE_COUNT = 32;
const PULSE_DURATION_SEC = 1.65;

/** レンダラー単位の PMREM キャッシュ（参照カウント管理で 10往復リークゼロ） */
const pmremCacheByRenderer = new WeakMap<THREE.WebGLRenderer, VrPmremCacheEntry>();

function createVrPmremStudioSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, '#eef8ff');
    grad.addColorStop(0.28, '#dceef9');
    grad.addColorStop(0.50, '#e8f5fc');
    grad.addColorStop(0.64, '#cce4f4');
    grad.addColorStop(0.84, '#b8cfe0');
    grad.addColorStop(1.0, '#a6bfd4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildVrLabPmremTarget(
  renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget | null {
  let pmremGenerator: THREE.PMREMGenerator | null = null;
  const tempGeos: THREE.BufferGeometry[] = [];
  const tempMats: THREE.Material[] = [];
  let skyTex: THREE.CanvasTexture | null = null;

  try {
    pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();

    // クリーンな白〜ライトブルーのスタジオドーム
    skyTex = createVrPmremStudioSkyTexture();
    const domeGeo = new THREE.SphereGeometry(24, 20, 14);
    const domeMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
    });
    tempGeos.push(domeGeo);
    tempMats.push(domeMat);
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // 天井中央の明るい白スカイライト発光パネル
    const ceilingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.9, 3.05, 3.2),
      side: THREE.DoubleSide,
    });
    tempMats.push(ceilingMat);

    const centralLightGeo = new THREE.CircleGeometry(7.2, 8);
    tempGeos.push(centralLightGeo);
    const centralLight = new THREE.Mesh(centralLightGeo, ceilingMat);
    centralLight.position.set(0, 10.5, 0);
    centralLight.rotation.x = Math.PI * 0.5;
    envScene.add(centralLight);

    // 放射状の天井サブライトパネル群
    const subPanelGeo = new THREE.PlaneGeometry(2.6, 5.4);
    tempGeos.push(subPanelGeo);
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const panel = new THREE.Mesh(subPanelGeo, ceilingMat);
      panel.position.set(Math.sin(a) * 11.2, 9.6, Math.cos(a) * 11.2);
      panel.rotation.x = Math.PI * 0.5;
      panel.rotation.z = -a;
      envScene.add(panel);
    }

    // 周囲のシアン発光スリットライン（床・パールパネルへ鋭いシアン反射を落とす）
    const cyanStripMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.32, 2.25, 2.85),
      side: THREE.DoubleSide,
    });
    tempMats.push(cyanStripMat);

    const stripGeo = new THREE.PlaneGeometry(11.5, 0.72);
    tempGeos.push(stripGeo);
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      const strip = new THREE.Mesh(stripGeo, cyanStripMat);
      strip.position.set(Math.sin(a) * 15.5, 3.2, Math.cos(a) * 15.5);
      strip.rotation.y = a + Math.PI;
      envScene.add(strip);
    }

    // 下半球の柔らかい反射バウンス（金属面やリブ裏面の黒潰れを防止）
    const bounceMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.22, 1.36, 1.48),
      side: THREE.DoubleSide,
    });
    tempMats.push(bounceMat);
    const floorBounceGeo = new THREE.CircleGeometry(14, 16);
    tempGeos.push(floorBounceGeo);
    const floorBounce = new THREE.Mesh(floorBounceGeo, bounceMat);
    floorBounce.position.set(0, -8.5, 0);
    floorBounce.rotation.x = -Math.PI * 0.5;
    envScene.add(floorBounce);

    return pmremGenerator.fromScene(envScene, 0.035);
  } catch {
    return null;
  } finally {
    if (pmremGenerator) {
      pmremGenerator.dispose();
    }
    for (let i = 0; i < tempGeos.length; i += 1) {
      tempGeos[i].dispose();
    }
    for (let i = 0; i < tempMats.length; i += 1) {
      tempMats[i].dispose();
    }
    if (skyTex) {
      skyTex.dispose();
    }
  }
}

function acquireVrLabEnvTarget(
  renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget | null {
  const existing = pmremCacheByRenderer.get(renderer);
  if (existing) {
    existing.refCount += 1;
    return existing.target;
  }
  const target = buildVrLabPmremTarget(renderer);
  if (!target) {
    return null;
  }
  pmremCacheByRenderer.set(renderer, { target, refCount: 1 });
  return target;
}

function rebuildVrLabEnvTarget(
  renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget | null {
  const nextTarget = buildVrLabPmremTarget(renderer);
  if (!nextTarget) {
    return pmremCacheByRenderer.get(renderer)?.target ?? null;
  }
  const existing = pmremCacheByRenderer.get(renderer);
  if (existing) {
    const prevTarget = existing.target;
    existing.target = nextTarget;
    prevTarget.dispose();
    return nextTarget;
  }
  pmremCacheByRenderer.set(renderer, { target: nextTarget, refCount: 1 });
  return nextTarget;
}

function releaseVrLabEnvTarget(renderer: THREE.WebGLRenderer): void {
  const existing = pmremCacheByRenderer.get(renderer);
  if (!existing) return;
  existing.refCount -= 1;
  if (existing.refCount <= 0) {
    existing.target.dispose();
    pmremCacheByRenderer.delete(renderer);
  }
}

function scaleGeometryUv(
  geo: THREE.BufferGeometry,
  scaleU: number,
  scaleV: number,
): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * scaleU, uv.getY(i) * scaleV);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

function applyPlanarXzUv(
  geo: THREE.BufferGeometry,
  tileMeters: number,
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (!pos || !uv) return geo;
  const inv = 1 / Math.max(0.1, tileMeters);
  for (let i = 0; i < pos.count; i += 1) {
    uv.setXY(i, pos.getX(i) * inv, pos.getZ(i) * inv);
  }
  uv.needsUpdate = true;
  return geo;
}

function transformAndCollect(
  geo: THREE.BufferGeometry,
  tx: number,
  ty: number,
  tz: number,
  rotY = 0,
  rotX = 0,
  rotZ = 0,
): THREE.BufferGeometry {
  if (rotX !== 0) geo.rotateX(rotX);
  if (rotZ !== 0) geo.rotateZ(rotZ);
  if (rotY !== 0) geo.rotateY(rotY);
  if (tx !== 0 || ty !== 0 || tz !== 0) geo.translate(tx, ty, tz);
  return geo;
}

/**
 * 斜めに迫り出す太い SF 構造ピラー（ベベル付き ExtrudeGeometry）。
 * ローカル空間で X=壁接線幅, Y=高さ(0..14.2m), -Z=アリーナ内向き張り出し になるよう整形する。
 */
function buildAngledRibGeometry(): THREE.BufferGeometry {
  const ceilingH = VR_STAGE_CONFIG.ceilingHeightM;
  const galleryH = MEZZANINE_DECK_Y;

  // 2D 断面（X_shape = 壁面からの内向き張り出し m, Y_shape = 高さ m）
  const shape = new THREE.Shape();
  shape.moveTo(0.0, 0.0);
  shape.lineTo(1.24, 0.0);
  shape.lineTo(1.24, 0.85);
  shape.lineTo(0.92, 2.05);
  shape.lineTo(1.58, galleryH - 0.38);
  shape.lineTo(1.36, galleryH + 0.18);
  shape.lineTo(1.14, galleryH + 1.15);
  shape.lineTo(2.72, ceilingH - 1.25);
  shape.lineTo(3.75, ceilingH);
  shape.lineTo(0.0, ceilingH);
  shape.closePath();

  const extrudeWidth = 0.78;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeWidth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 4,
  });

  // 押し出し幅を Z 中心に揃え、rotateY(+PI/2) で X_shape(+内向き) -> -Z(内向き) へ変換
  geo.translate(0, 0, -extrudeWidth * 0.5);
  geo.rotateY(Math.PI * 0.5);
  scaleGeometryUv(geo, 0.28, 0.28);
  geo.computeVertexNormals();
  return geo;
}

/**
 * SF 構造ピラー両側面＆折れ曲がり関節のダークチタン構造フレーム（白装甲との立体コントラスト強化）。
 */
function buildAngledRibSpineGeometry(): THREE.BufferGeometry {
  const ceilingH = VR_STAGE_CONFIG.ceilingHeightM;
  const galleryH = MEZZANINE_DECK_Y;
  const parts: THREE.BufferGeometry[] = [];

  // 足元ヘビーアンカーベース（壁際接地）
  const baseCollar = new THREE.BoxGeometry(1.06, 0.56, 1.32);
  scaleGeometryUv(baseCollar, 0.6, 0.4);
  transformAndCollect(baseCollar, 0, 0.28, -0.66);
  parts.push(baseCollar);

  // 2階メザニン接続関節ブロック
  const kneeBlock = new THREE.BoxGeometry(1.04, 0.72, 1.62);
  scaleGeometryUv(kneeBlock, 0.6, 0.5);
  transformAndCollect(kneeBlock, 0, galleryH - 0.18, -0.84);
  parts.push(kneeBlock);

  // 上部斜めトラスブレース（2階から天井梁へ斜めに迫り出す太いフレーム）
  const braceDz = -(2.68 - 1.16);
  const braceDy = ceilingH - 1.35 - (galleryH + 1.15);
  const braceLen = Math.hypot(braceDz, braceDy);
  const bracePitch = Math.atan2(braceDz, braceDy);
  for (const side of [-1, 1]) {
    const flank = new THREE.BoxGeometry(0.14, braceLen, 0.34);
    scaleGeometryUv(flank, 0.2, 2.2);
    flank.rotateX(bracePitch);
    flank.translate(
      side * 0.48,
      0.5 * (galleryH + 1.15 + ceilingH - 1.35),
      -0.5 * (1.16 + 2.68) + 0.18,
    );
    parts.push(flank);
  }

  return mergeSimpleGeometries(parts, true);
}

/**
 * ピラーの斜め内面に沿うツイン・シアンエネルギーリブ（3.5cm 前方分離で Z ファイティングゼロ）。
 */
function buildRibLedSlitGeometry(): THREE.BufferGeometry {
  const ceilingH = VR_STAGE_CONFIG.ceilingHeightM;
  const galleryH = MEZZANINE_DECK_Y;

  // 3 区間の斜めセグメントを左右ツインのエネルギーラインで結合
  const segments: Array<readonly [number, number, number, number]> = [
    [1.22, 0.48, 0.96, 2.05],
    [0.96, 2.05, 1.62, galleryH - 0.38],
    [1.20, galleryH + 1.2, 2.78, ceilingH - 1.25],
  ];

  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const [in0, y0, in1, y1] = segments[i];
    const dz = -(in1 - in0);
    const dy = y1 - y0;
    const len = Math.hypot(dz, dy);
    const midZ = -0.5 * (in0 + in1) - 0.04; // 4cm 内側へ浮かせて Z-fighting を防止
    const midY = 0.5 * (y0 + y1);
    const pitchX = Math.atan2(dz, dy);

    // 中央メインエネルギーライン＋左右細エッジリブ
    const centerBar = new THREE.BoxGeometry(0.12, len, 0.05);
    centerBar.rotateX(pitchX);
    centerBar.translate(0, midY, midZ);
    parts.push(centerBar);

    for (const side of [-1, 1]) {
      const edgeBar = new THREE.BoxGeometry(0.045, len * 0.94, 0.04);
      edgeBar.rotateX(pitchX);
      edgeBar.translate(side * 0.28, midY, midZ + 0.025);
      parts.push(edgeBar);
    }
  }

  return mergeSimpleGeometries(parts, true);
}

/**
 * 床面の白×ライトグレー立体インレイ同心円リング＆外周フレーム（Y = 0.008m、Z-fighting 回避）。
 */
function buildFloorWhiteRingsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const y = 0.008;

  const whiteRings: ReadonlyArray<readonly [number, number, number]> = [
    [4.42, 4.78, 64],
    [8.55, 8.98, 72],
    [13.2, 13.68, 80],
    [17.85, 18.35, 88],
    [20.6, 21.15, 64],
  ];
  for (let i = 0; i < whiteRings.length; i += 1) {
    const [rIn, rOut, segs] = whiteRings[i];
    const ring = new THREE.RingGeometry(rIn, rOut, segs);
    ring.rotateX(-Math.PI * 0.5);
    ring.translate(0, y, 0);
    parts.push(ring);
  }

  // 8方向の幅広建築ガイドバンド（中央リング r=4.8 〜 外周 r=20.6）
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const bandLen = 15.8;
    const midR = 12.7;
    const band = new THREE.PlaneGeometry(0.42, bandLen);
    band.rotateX(-Math.PI * 0.5);
    band.rotateY(theta);
    band.translate(Math.sin(theta) * midR, y, Math.cos(theta) * midR);
    parts.push(band);
  }

  return mergeSimpleGeometries(parts, true);
}

/**
 * 中央シアン発光グリッドゾーン・多重同心円シアンリング・距離目盛り・導線シェブロン（Y = 0.011〜0.014m）。
 */
function buildFloorHologramGridGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const y = 0.012;

  // 多重シアン発光同心円リング（距離感・移動スピード感を劇的に強調）
  const ringSpecs: ReadonlyArray<readonly [number, number, number]> = [
    [4.84, 4.98, 64],
    [8.98, 9.14, 72],
    [13.68, 13.86, 80],
    [18.36, 18.54, 88],
    [20.42, 20.56, 64],
  ];
  for (let i = 0; i < ringSpecs.length; i += 1) {
    const [rIn, rOut, segs] = ringSpecs[i];
    const ring = new THREE.RingGeometry(rIn, rOut, segs);
    ring.rotateX(-Math.PI * 0.5);
    ring.translate(0, y, 0);
    parts.push(ring);
  }

  // 16方位の円周距離目盛りティック（r = 9.2m / r = 13.9m）
  for (let i = 0; i < 16; i += 1) {
    const theta = (i * Math.PI) / 8;
    const tickA = new THREE.PlaneGeometry(0.11, 0.58);
    tickA.rotateX(-Math.PI * 0.5);
    tickA.rotateY(theta);
    tickA.translate(Math.sin(theta) * 9.45, y + 0.001, Math.cos(theta) * 9.45);
    parts.push(tickA);

    const tickB = new THREE.PlaneGeometry(0.12, 0.72);
    tickB.rotateX(-Math.PI * 0.5);
    tickB.rotateY(theta);
    tickB.translate(Math.sin(theta) * 14.25, y + 0.001, Math.cos(theta) * 14.25);
    parts.push(tickB);
  }

  // 8 方向の放射状シアン導線（r = 3.6m .. 20.4m）
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const lineLen = 16.8;
    const midR = 12.0;
    const spoke = new THREE.PlaneGeometry(0.085, lineLen);
    spoke.rotateX(-Math.PI * 0.5);
    spoke.rotateY(theta);
    spoke.translate(Math.sin(theta) * midR, y, Math.cos(theta) * midR);
    parts.push(spoke);
  }

  // 中央シアン発光グリッドゾーン（r <= 9.0m の高密度タクティカル計測格子）
  const gridOffsets = [-7.5, -5.0, -2.5, 2.5, 5.0, 7.5];
  for (let i = 0; i < gridOffsets.length; i += 1) {
    const offset = gridOffsets[i];
    const span = 15.6;
    const lineX = new THREE.PlaneGeometry(span, 0.055);
    lineX.rotateX(-Math.PI * 0.5);
    lineX.translate(0, y - 0.002, offset);
    parts.push(lineX);

    const lineZ = new THREE.PlaneGeometry(0.055, span);
    lineZ.rotateX(-Math.PI * 0.5);
    lineZ.translate(offset, y - 0.002, 0);
    parts.push(lineZ);
  }

  // スタートパッド (z=16.5) から中央端末 (z=0) へ導くシェブロン矢印列
  for (let k = 0; k < 5; k += 1) {
    const cz = 13.0 - k * 2.15;
    const wingLen = 0.96;
    const wingW = 0.12;
    const leftWing = new THREE.PlaneGeometry(wingW, wingLen);
    leftWing.rotateX(-Math.PI * 0.5);
    leftWing.rotateY(Math.PI * 0.25);
    leftWing.translate(-0.36, y + 0.002, cz);
    parts.push(leftWing);

    const rightWing = new THREE.PlaneGeometry(wingW, wingLen);
    rightWing.rotateX(-Math.PI * 0.5);
    rightWing.rotateY(-Math.PI * 0.25);
    rightWing.translate(0.36, y + 0.002, cz);
    parts.push(rightWing);
  }

  // 左右「敵出撃ゲート」前スレッショルド発光ライン（東+X / 西-X）
  for (const sideSign of [-1, 1]) {
    const gateStrip = new THREE.PlaneGeometry(0.24, 6.8);
    gateStrip.rotateX(-Math.PI * 0.5);
    gateStrip.translate(sideSign * 21.85, y + 0.002, 0);
    parts.push(gateStrip);
  }

  // 北側「中央コントロールゲート」前アプローチ発光ライン
  const northStrip = new THREE.PlaneGeometry(9.2, 0.26);
  northStrip.rotateX(-Math.PI * 0.5);
  northStrip.translate(0, y + 0.002, -21.55);
  parts.push(northStrip);

  return mergeSimpleGeometries(parts, true);
}

/**
 * 四隅操作コンソールの立体ベース造形（単なる箱ではなく傾斜フロント・両サイドフィン・上段デッキ）。
 */
function buildCornerConsoleBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 傾斜ベベル付きコンソール本体プロファイル
  const shape = new THREE.Shape();
  shape.moveTo(-0.56, 0.0);
  shape.lineTo(0.62, 0.0);
  shape.lineTo(0.62, 1.05);
  shape.lineTo(0.32, 1.38);
  shape.lineTo(-0.46, 1.12);
  shape.lineTo(-0.62, 0.86);
  shape.lineTo(-0.56, 0.0);
  shape.closePath();

  const mainBody = new THREE.ExtrudeGeometry(shape, {
    depth: 2.15,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  mainBody.translate(0, 0, -1.075);
  mainBody.rotateY(-Math.PI * 0.5);
  scaleGeometryUv(mainBody, 0.5, 0.5);
  parts.push(mainBody);

  // 左右サイドスタビライザーフィン
  for (const sign of [-1, 1]) {
    const fin = new THREE.BoxGeometry(0.14, 1.56, 1.32);
    scaleGeometryUv(fin, 0.6, 0.8);
    transformAndCollect(fin, sign * 1.18, 0.78, 0.02);
    parts.push(fin);
  }

  // 上部ホロモニター支持アーム
  const arm = new THREE.BoxGeometry(1.75, 0.14, 0.24);
  scaleGeometryUv(arm, 0.8, 0.4);
  transformAndCollect(arm, 0, 1.48, 0.36);
  parts.push(arm);

  return mergeSimpleGeometries(parts, true);
}

function buildCornerConsoleScreenGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // メイン大画面（アリーナ中央に向けて少し上向きチルト）
  const mainScreen = new THREE.PlaneGeometry(1.88, 0.94);
  transformAndCollect(mainScreen, 0, 1.98, 0.22, Math.PI, -0.14, 0);
  parts.push(mainScreen);

  // デッキ操作タッチディスプレイ
  const deskScreen = new THREE.PlaneGeometry(1.62, 0.56);
  transformAndCollect(deskScreen, 0, 1.24, -0.14, Math.PI, -1.08, 0);
  parts.push(deskScreen);

  return mergeSimpleGeometries(parts, true);
}

function buildCornerConsoleAccentGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 足元ベースLEDバー
  const bottomBar = new THREE.BoxGeometry(2.12, 0.06, 0.05);
  transformAndCollect(bottomBar, 0, 0.08, -0.63);
  parts.push(bottomBar);

  // 左右フィン縦LEDライン
  for (const sign of [-1, 1]) {
    const sideLed = new THREE.BoxGeometry(0.04, 1.28, 0.05);
    transformAndCollect(sideLed, sign * 1.18, 0.80, -0.66);
    parts.push(sideLed);
  }

  return mergeSimpleGeometries(parts, true);
}

function createFloatingParticleSpecs(): FloatingParticleSpec[] {
  const specs: FloatingParticleSpec[] = [];
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    // 決定的黄金角配置（乱数非依存で均一・上品な空間分布）
    const frac = i / PARTICLE_COUNT;
    const baseAngle = i * 2.39996323;
    const radius = 3.8 + Math.sqrt(frac) * 16.4;
    const angularSpeed = (i % 2 === 0 ? 1 : -1) * (0.045 + (i % 5) * 0.012);
    const yMin = 0.7;
    const yMax = 12.0;
    const riseSpeed = 0.34 + (i % 7) * 0.085;
    const initialPhase = (i * 0.371) % 1;
    const swayAmp = 0.22 + (i % 4) * 0.08;
    const swayFreq = 0.75 + (i % 6) * 0.18;
    const baseScale = 0.58 + (i % 5) * 0.18;

    specs.push({
      baseAngle,
      radius,
      angularSpeed,
      yMin,
      yMax,
      riseSpeed,
      initialPhase,
      swayAmp,
      swayFreq,
      baseScale,
    });
  }
  return specs;
}

export function createVrStageEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  maxAnisotropy: number,
): VrStageEnvironmentHandle {
  const textures = getOrCreateVrPbrTextures(maxAnisotropy);
  let envTarget = acquireVrLabEnvTarget(renderer);
  let envMap: THREE.Texture | null = envTarget ? envTarget.texture : null;

  const stageContainer = new THREE.Group();
  stageContainer.name = VR_STAGE_CONFIG.rootName;
  stageContainer.visible = false;
  scene.add(stageContainer);

  const root = new THREE.Group();
  root.name = 'ZeroFrontierLabVisualRoot';
  root.visible = false;
  stageContainer.add(root);

  let activeEnvironmentId: VrArenaEnvironmentId = 'sector01_lab';
  let cyberTakeshibaStage: VrCyberTakeshibaStageHandle | null = null;

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposableGeometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    disposableMaterials.push(mat);
    return mat;
  };

  // =========================================================================
  // 1. 独立 CollisionWorld（8辺外周壁・16本構造リブ・四隅コンソール・中央端末台座）
  // =========================================================================
  const collisionWorld = new CollisionWorld(26, VR_STAGE_CONFIG.worldBounds, false);
  const removeGroundProvider = collisionWorld.addGroundHeightProvider(
    () => VR_STAGE_CONFIG.floorY,
  );

  // 八角形全8辺の外周壁 OBB（角の隙間抜けを完全防止するため幅を余裕持って重ねる）
  const wallColliderWidth = OCTAGON_SIDE_WIDTH + 2.4;
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const nx = Math.sin(theta);
    const nz = Math.cos(theta);
    collisionWorld.upsertCollider(
      `vr_stage_wall_${i}`,
      nx * WALL_CENTER_R,
      nz * WALL_CENTER_R,
      wallColliderWidth,
      WALL_THICKNESS,
      theta,
      0,
      VR_STAGE_CONFIG.ceilingHeightM,
    );
  }

  // 中央「しけんよう せいぎょ たんまつ」台座 OBB
  const terminalSpan = VR_STAGE_CONFIG.terminalColliderHalfM * 2;
  collisionWorld.upsertCollider(
    'vr_stage_central_terminal',
    VR_STAGE_CONFIG.terminalPos.x,
    VR_STAGE_CONFIG.terminalPos.z,
    terminalSpan,
    terminalSpan,
    0,
    0,
    2.6,
  );

  // =========================================================================
  // 2. VR 専用ライティング（root 配下・すべて castShadow = false・入室0フレーム目から明るい白×シアンラボ）
  // =========================================================================
  const VR_BASE_HEMI_INTENSITY = 1.48;
  const VR_BASE_KEY_DIR_INTENSITY = 1.65;
  const VR_BASE_FILL_DIR_INTENSITY = 0.94;
  const vrLights: THREE.Light[] = [];

  const hemiLight = new THREE.HemisphereLight(
    0xf8fcff,
    0xb2d0e6,
    VR_BASE_HEMI_INTENSITY,
  );
  hemiLight.position.set(0, VR_STAGE_CONFIG.ceilingHeightM, 0);
  hemiLight.visible = false;
  root.add(hemiLight);
  vrLights.push(hemiLight);

  const keyDirLight = new THREE.DirectionalLight(0xffffff, VR_BASE_KEY_DIR_INTENSITY);
  keyDirLight.position.set(10.5, VR_STAGE_CONFIG.ceilingHeightM, 13.5);
  keyDirLight.target.position.set(0, 1.0, 0);
  keyDirLight.castShadow = false;
  keyDirLight.visible = false;
  root.add(keyDirLight);
  root.add(keyDirLight.target);
  vrLights.push(keyDirLight);

  const cyanFillLight = new THREE.DirectionalLight(0xc4f2ff, VR_BASE_FILL_DIR_INTENSITY);
  cyanFillLight.position.set(-12.5, 9.2, -11.5);
  cyanFillLight.target.position.set(0, 1.0, 0);
  cyanFillLight.castShadow = false;
  cyanFillLight.visible = false;
  root.add(cyanFillLight);
  root.add(cyanFillLight.target);
  vrLights.push(cyanFillLight);

  const terminalPointLight = new THREE.PointLight(0x28e6ff, 1.4, 20, 1.55);
  terminalPointLight.position.set(
    VR_STAGE_CONFIG.terminalPos.x,
    2.35,
    VR_STAGE_CONFIG.terminalPos.z,
  );
  terminalPointLight.castShadow = false;
  terminalPointLight.visible = false;
  root.add(terminalPointLight);
  vrLights.push(terminalPointLight);

  // =========================================================================
  // 3. 共有 PBR マテリアル群（全 StandardMaterial に vrPbrTextures 付与・低 metalness＋クールホワイト補助発光で初期暗転ゼロ）
  // =========================================================================
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf7fbff,
      map: textures.cleanFloorMap,
      roughnessMap: textures.cleanFloorRoughnessMap,
      bumpMap: textures.cleanFloorBumpMap,
      emissive: new THREE.Color(0x2d435a),
      emissiveIntensity: 0.32,
      roughness: 0.36,
      metalness: 0.08,
      bumpScale: 0.01,
      envMapIntensity: 1.05,
    }),
  );

  const labWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6fbff,
      map: textures.labWallMap,
      roughnessMap: textures.labWallRoughnessMap,
      bumpMap: textures.labWallBumpMap,
      emissive: new THREE.Color(0x293f56),
      emissiveIntensity: 0.3,
      roughness: 0.42,
      metalness: 0.1,
      bumpScale: 0.014,
      envMapIntensity: 0.98,
    }),
  );

  const pearlPanelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fcff,
      map: textures.pearlPanelMap,
      roughnessMap: textures.pearlPanelRoughnessMap,
      bumpMap: textures.pearlPanelBumpMap,
      emissive: new THREE.Color(0x2a4058),
      emissiveIntensity: 0.32,
      roughness: 0.34,
      metalness: 0.12,
      bumpScale: 0.01,
      envMapIntensity: 1.05,
    }),
  );

  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x526b86,
      map: textures.pearlPanelMap,
      roughnessMap: textures.pearlPanelRoughnessMap,
      bumpMap: textures.pearlPanelBumpMap,
      emissive: new THREE.Color(0x182b40),
      emissiveIntensity: 0.26,
      roughness: 0.42,
      metalness: 0.22,
      bumpScale: 0.01,
      envMapIntensity: 1.02,
    }),
  );

  const floorWhiteRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6fbff,
      map: textures.pearlPanelMap,
      roughnessMap: textures.pearlPanelRoughnessMap,
      emissive: new THREE.Color(0x2c445c),
      emissiveIntensity: 0.32,
      roughness: 0.32,
      metalness: 0.1,
      envMapIntensity: 1.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const floorHatchMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      map: textures.floorHatchMap,
      bumpMap: textures.floorHatchBumpMap,
      emissive: new THREE.Color(0x243950),
      emissiveIntensity: 0.28,
      bumpScale: 0.014,
      roughness: 0.38,
      metalness: 0.18,
      envMapIntensity: 1.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const dispatchGateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6f0fa,
      map: textures.dispatchGateMap,
      emissiveMap: textures.dispatchGateEmissiveMap,
      emissive: new THREE.Color(0x38ecff),
      emissiveIntensity: 0.85,
      roughness: 0.42,
      metalness: 0.22,
      envMapIntensity: 0.96,
    }),
  );

  const skylightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.pearlPanelMap,
      emissive: new THREE.Color(0xe8fbff),
      emissiveIntensity: 1.48,
      roughness: 0.16,
      metalness: 0.05,
      envMapIntensity: 0.85,
    }),
  );

  const galleryGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7eeaff,
      map: textures.pearlPanelMap,
      emissive: new THREE.Color(0x1cc8f2),
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.26,
      roughness: 0.1,
      metalness: 0.15,
      envMapIntensity: 1.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const holoMonitorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.holoMonitorMap,
      emissiveMap: textures.holoMonitorEmissiveMap,
      emissive: new THREE.Color(0xe6fbff),
      emissiveIntensity: 0.96,
      transparent: true,
      opacity: 0.88,
      roughness: 0.16,
      metalness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const holoAnalysisMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: textures.holoAnalysisMap,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const cyanLedMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x35e8ff,
    }),
  );

  const ribEnergyMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x3ef2ff,
    }),
  );

  const northCoreInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdafcff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const northCoreOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x2ce6ff,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const floorHoloGridMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x3cecff,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
  );

  const pillarBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x3ceaff,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const cornerBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x4ae8ff,
      transparent: true,
      opacity: 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const terminalCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbef9ff,
      map: textures.pearlPanelMap,
      emissive: new THREE.Color(0x28e5ff),
      emissiveIntensity: 1.45,
      roughness: 0.12,
      metalness: 0.2,
      envMapIntensity: 1.25,
    }),
  );

  const terminalRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x3beeff,
      transparent: true,
      opacity: 0.84,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const terminalAuraMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x34e8ff,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
  );

  const pulseRingMat0 = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38f7b8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const pulseRingMat1 = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffdc66,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const startPadGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x42ecff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
  );

  const particleMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.softGlowMap,
      color: 0x7ef4ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // =========================================================================
  // 4. 光沢 PBR 床パネル + 白インレイ同心円 + 円形フロアハッチ + シアン発光グリッド
  // =========================================================================
  const floorOuterRadius =
    (INNER_WALL_APOTHEM + WALL_THICKNESS) / Math.cos(Math.PI / OCTAGON_SIDES);
  const floorGeo = trackGeo(
    new THREE.CylinderGeometry(
      floorOuterRadius,
      floorOuterRadius,
      0.24,
      OCTAGON_SIDES,
    ),
  );
  floorGeo.rotateY(Math.PI / OCTAGON_SIDES);
  floorGeo.translate(0, VR_STAGE_CONFIG.floorY - 0.12, 0);
  applyPlanarXzUv(floorGeo, 4.2);

  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.name = 'VrStageFloor';
  floorMesh.castShadow = false;
  floorMesh.receiveShadow = false;
  root.add(floorMesh);

  // 白×ライトグレー立体インレイ同心円リング（Y = 0.008m）
  const floorWhiteRingsGeo = trackGeo(buildFloorWhiteRingsGeometry());
  const floorWhiteRingsMesh = new THREE.Mesh(floorWhiteRingsGeo, floorWhiteRingMat);
  floorWhiteRingsMesh.name = 'VrStageFloorWhiteRings';
  floorWhiteRingsMesh.castShadow = false;
  floorWhiteRingsMesh.receiveShadow = false;
  root.add(floorWhiteRingsMesh);

  // 円形フロアハッチ 8箇所（InstancedMesh 1 DC, Y = 0.005m、Z-fighting ゼロ）
  const floorHatchGeo = trackGeo(new THREE.CircleGeometry(1.42, 24));
  floorHatchGeo.rotateX(-Math.PI * 0.5);
  const floorHatchCount = 8;
  const floorHatchInst = new THREE.InstancedMesh(
    floorHatchGeo,
    floorHatchMat,
    floorHatchCount,
  );
  floorHatchInst.name = 'VrStageFloorHatches';
  floorHatchInst.castShadow = false;
  floorHatchInst.receiveShadow = false;
  const floorHatchDummy = new THREE.Object3D();
  for (let i = 0; i < floorHatchCount; i += 1) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    const hatchR = 11.45;
    floorHatchDummy.position.set(
      Math.sin(angle) * hatchR,
      0.005,
      Math.cos(angle) * hatchR,
    );
    floorHatchDummy.rotation.set(0, angle, 0);
    floorHatchDummy.scale.set(1, 1, 1);
    floorHatchDummy.updateMatrix();
    floorHatchInst.setMatrixAt(i, floorHatchDummy.matrix);
  }
  floorHatchInst.instanceMatrix.needsUpdate = true;
  root.add(floorHatchInst);

  // 中央シアン発光グリッド＆多重距離リング（Y = 0.011〜0.014m）
  const floorHoloGridGeo = trackGeo(buildFloorHologramGridGeometry());
  const floorHoloGridMesh = new THREE.Mesh(floorHoloGridGeo, floorHoloGridMat);
  floorHoloGridMesh.name = 'VrStageFloorHoloGrid';
  floorHoloGridMesh.castShadow = false;
  floorHoloGridMesh.receiveShadow = false;
  root.add(floorHoloGridMesh);

  // =========================================================================
  // 5. 八角形外周壁・1階立体レリーフ・2階メザニン観覧回廊・天井スカイライト＆トラス
  // =========================================================================
  const wallGeos: THREE.BufferGeometry[] = [];
  const trimPearlGeos: THREE.BufferGeometry[] = [];
  const trimMetalGeos: THREE.BufferGeometry[] = [];
  const wallLedGeos: THREE.BufferGeometry[] = [];
  const galleryGlassGeos: THREE.BufferGeometry[] = [];
  const skylightGeos: THREE.BufferGeometry[] = [];

  const ceilingH = VR_STAGE_CONFIG.ceilingHeightM;
  const galleryH = MEZZANINE_DECK_Y;
  const galleryInnerWidth =
    2 * GALLERY_INNER_APOTHEM * Math.tan(Math.PI / OCTAGON_SIDES);

  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const nx = Math.sin(theta);
    const nz = Math.cos(theta);
    const tx = Math.cos(theta);
    const tz = -Math.sin(theta);

    // 主壁パネル（内面 r = 23.4m, 厚み 0.8m -> 中心 r = 23.8m）
    const wallR = INNER_WALL_APOTHEM + 0.4;
    const wallSeg = new THREE.BoxGeometry(
      OCTAGON_SIDE_WIDTH + 0.9,
      ceilingH,
      0.8,
    );
    scaleGeometryUv(wallSeg, 3.5, 2.5);
    transformAndCollect(wallSeg, nx * wallR, ceilingH * 0.5, nz * wallR, theta);
    wallGeos.push(wallSeg);

    // 1階壁面・立体ダークフレーム装飾パネル＆水平リブ（北ゲート i=4・東西出撃ゲート i=2,6 は中央を避けて配置）
    const isGateSide = i === 2 || i === 4 || i === 6;
    if (!isGateSide) {
      const bayR = INNER_WALL_APOTHEM - 0.16;
      const midBand = new THREE.BoxGeometry(11.6, 0.34, 0.28);
      scaleGeometryUv(midBand, 3.2, 0.25);
      transformAndCollect(midBand, nx * bayR, 2.35, nz * bayR, theta);
      trimMetalGeos.push(midBand);

      // 左右縦フレームピラスター
      for (const s of [-1, 1]) {
        const pilaster = new THREE.BoxGeometry(0.46, galleryH - 0.8, 0.32);
        scaleGeometryUv(pilaster, 0.3, 1.4);
        transformAndCollect(
          pilaster,
          nx * bayR + tx * (s * 4.85),
          galleryH * 0.5,
          nz * bayR + tz * (s * 4.85),
          theta,
        );
        trimMetalGeos.push(pilaster);
      }

      // 1階中段の横シアン間接ライトスリット
      const midLedR = INNER_WALL_APOTHEM - 0.34;
      const midLed = new THREE.BoxGeometry(9.2, 0.06, 0.04);
      transformAndCollect(midLed, nx * midLedR, 2.58, nz * midLedR, theta);
      wallLedGeos.push(midLed);
    }

    // 巾木ベースカーブ（床から浮かないよう Y=0..0.36, 内向き r=23.20m）
    const curbR = INNER_WALL_APOTHEM - 0.2;
    const curb = new THREE.BoxGeometry(OCTAGON_SIDE_WIDTH + 0.2, 0.36, 0.4);
    scaleGeometryUv(curb, 4.0, 0.35);
    transformAndCollect(curb, nx * curbR, 0.18, nz * curbR, theta);
    trimPearlGeos.push(curb);

    // 巾木上部シアンLEDライン（Zファイティング回避で 0.04m 前方）
    const lowLedR = INNER_WALL_APOTHEM - 0.42;
    const lowLed = new THREE.BoxGeometry(OCTAGON_SIDE_WIDTH - 0.8, 0.065, 0.04);
    transformAndCollect(lowLed, nx * lowLedR, 0.4, nz * lowLedR, theta);
    wallLedGeos.push(lowLed);

    // 2階観覧回廊（メザニンデッキ）本体スラブ（Y = 4.52..4.92m, r = 20.15..23.40m）
    // ※北側中央コントロールゲート (i=4) 部分は左右に分割し、中央垂直エネルギーコアを吹き抜けで見通す
    const galDepth = INNER_WALL_APOTHEM - GALLERY_INNER_APOTHEM;
    const galCenterR = GALLERY_INNER_APOTHEM + galDepth * 0.5;
    if (i === 4) {
      for (const side of [-1, 1]) {
        const wingW = 5.4;
        const along = side * 7.2;
        const wingSlab = new THREE.BoxGeometry(wingW, 0.42, galDepth);
        scaleGeometryUv(wingSlab, 1.4, 0.9);
        transformAndCollect(
          wingSlab,
          nx * galCenterR + tx * along,
          galleryH - 0.21,
          nz * galCenterR + tz * along,
          theta,
        );
        trimPearlGeos.push(wingSlab);

        const wingFascia = new THREE.BoxGeometry(wingW + 0.1, 0.36, 0.18);
        transformAndCollect(
          wingFascia,
          nx * (GALLERY_INNER_APOTHEM + 0.05) + tx * along,
          galleryH - 0.2,
          nz * (GALLERY_INNER_APOTHEM + 0.05) + tz * along,
          theta,
        );
        trimMetalGeos.push(wingFascia);
      }
    } else {
      const galSlab = new THREE.BoxGeometry(
        OCTAGON_SIDE_WIDTH + 0.35,
        0.42,
        galDepth,
      );
      scaleGeometryUv(galSlab, 3.6, 0.9);
      transformAndCollect(
        galSlab,
        nx * galCenterR,
        galleryH - 0.21,
        nz * galCenterR,
        theta,
      );
      trimPearlGeos.push(galSlab);

      // メザニン先端のダークチタン・エッジファシア梁（シルエット強調）
      const fasciaR = GALLERY_INNER_APOTHEM + 0.06;
      const fascia = new THREE.BoxGeometry(galleryInnerWidth + 0.24, 0.36, 0.2);
      scaleGeometryUv(fascia, 4.0, 0.3);
      transformAndCollect(
        fascia,
        nx * fasciaR,
        galleryH - 0.2,
        nz * fasciaR,
        theta,
      );
      trimMetalGeos.push(fascia);

      // メザニン下面の片持ち支持ブラケット（1辺あたり3基）
      for (const bSign of [-1, 0, 1]) {
        const bAlong = bSign * 4.2;
        const bracket = new THREE.BoxGeometry(0.32, 0.56, galDepth * 0.78);
        transformAndCollect(
          bracket,
          nx * (galCenterR + 0.25) + tx * bAlong,
          galleryH - 0.62,
          nz * (galCenterR + 0.25) + tz * bAlong,
          theta,
          0.26,
          0,
        );
        trimMetalGeos.push(bracket);
      }

      // 2階観覧デッキ下面シアン間接照明スリット
      const galLedR = GALLERY_INNER_APOTHEM + 0.02;
      const galLed = new THREE.BoxGeometry(galleryInnerWidth - 0.4, 0.08, 0.05);
      transformAndCollect(
        galLed,
        nx * galLedR,
        galleryH - 0.44,
        nz * galLedR,
        theta,
      );
      wallLedGeos.push(galLed);

      // 2階観覧回廊・半透明シアンガラス手すり（Y = 4.96..6.12m、transmission なし）
      const glassR = GALLERY_INNER_APOTHEM + 0.14;
      const glassPanel = new THREE.PlaneGeometry(galleryInnerWidth - 0.12, 1.14);
      transformAndCollect(
        glassPanel,
        nx * glassR,
        galleryH + 0.6,
        nz * glassR,
        theta + Math.PI,
      );
      galleryGlassGeos.push(glassPanel);

      // 2階ガラス手すり上部・下部ダークチタンレール
      const topRail = new THREE.BoxGeometry(galleryInnerWidth + 0.2, 0.085, 0.11);
      scaleGeometryUv(topRail, 4.0, 0.2);
      transformAndCollect(
        topRail,
        nx * glassR,
        galleryH + 1.18,
        nz * glassR,
        theta,
      );
      trimMetalGeos.push(topRail);

      const botRail = new THREE.BoxGeometry(galleryInnerWidth + 0.2, 0.09, 0.13);
      scaleGeometryUv(botRail, 4.0, 0.2);
      transformAndCollect(
        botRail,
        nx * glassR,
        galleryH + 0.045,
        nz * glassR,
        theta,
      );
      trimMetalGeos.push(botRail);

      // ガラス手すり支柱スタンション（1辺あたり5本）
      for (let s = -2; s <= 2; s += 1) {
        const along = s * (galleryInnerWidth * 0.22);
        const post = new THREE.BoxGeometry(0.085, 1.16, 0.1);
        transformAndCollect(
          post,
          nx * glassR + tx * along,
          galleryH + 0.6,
          nz * glassR + tz * along,
          theta,
        );
        trimMetalGeos.push(post);
      }
    }

    // 2階上階ウォールパネル＆観測室ウィンドウフレーム＆間接照明スリット（北ゲート i=4 を除く全7面）
    if (i !== 4) {
      const obsFrameR = INNER_WALL_APOTHEM - 0.16;
      const obsTopBar = new THREE.BoxGeometry(11.4, 0.28, 0.34);
      transformAndCollect(
        obsTopBar,
        nx * obsFrameR,
        galleryH + 5.15,
        nz * obsFrameR,
        theta,
      );
      trimMetalGeos.push(obsTopBar);

      const obsBotBar = new THREE.BoxGeometry(11.4, 0.28, 0.34);
      transformAndCollect(
        obsBotBar,
        nx * obsFrameR,
        galleryH + 1.55,
        nz * obsFrameR,
        theta,
      );
      trimMetalGeos.push(obsBotBar);

      // 観測窓の縦マリオン支柱 4 本
      for (const mAlong of [-5.5, -1.85, 1.85, 5.5]) {
        const mullion = new THREE.BoxGeometry(0.24, 3.6, 0.3);
        transformAndCollect(
          mullion,
          nx * obsFrameR + tx * mAlong,
          galleryH + 3.35,
          nz * obsFrameR + tz * mAlong,
          theta,
        );
        trimMetalGeos.push(mullion);
      }

      // 観測室ウィンドウの半透明ガラス（奥行き演出）
      const obsGlass = new THREE.PlaneGeometry(10.8, 3.35);
      transformAndCollect(
        obsGlass,
        nx * (INNER_WALL_APOTHEM - 0.09),
        galleryH + 3.35,
        nz * (INNER_WALL_APOTHEM - 0.09),
        theta + Math.PI,
      );
      galleryGlassGeos.push(obsGlass);

      // 観測室内部の間接ライト帯（上下2本）
      const obsGlowR = INNER_WALL_APOTHEM - 0.06;
      const obsGlowTop = new THREE.PlaneGeometry(10.6, 0.32);
      transformAndCollect(
        obsGlowTop,
        nx * obsGlowR,
        galleryH + 4.86,
        nz * obsGlowR,
        theta + Math.PI,
      );
      skylightGeos.push(obsGlowTop);

      const obsCyanSlit = new THREE.BoxGeometry(10.8, 0.07, 0.05);
      transformAndCollect(
        obsCyanSlit,
        nx * (INNER_WALL_APOTHEM - 0.36),
        galleryH + 1.72,
        nz * (INNER_WALL_APOTHEM - 0.36),
        theta,
      );
      wallLedGeos.push(obsCyanSlit);
    }

    // 天井外周クラウンコーニス＆放射コファー梁
    const corniceR = INNER_WALL_APOTHEM - 0.72;
    const cornice = new THREE.BoxGeometry(OCTAGON_SIDE_WIDTH + 0.4, 0.68, 1.5);
    scaleGeometryUv(cornice, 3.6, 0.4);
    transformAndCollect(
      cornice,
      nx * corniceR,
      ceilingH - 0.34,
      nz * corniceR,
      theta,
    );
    trimPearlGeos.push(cornice);

    // 上部シアンLEDクラウンライン
    const hiLedR = INNER_WALL_APOTHEM - 1.48;
    const hiLed = new THREE.BoxGeometry(OCTAGON_SIDE_WIDTH - 1.4, 0.08, 0.05);
    transformAndCollect(hiLed, nx * hiLedR, ceilingH - 0.58, nz * hiLedR, theta);
    wallLedGeos.push(hiLed);

    // 天井の放射状構造梁（中央スカイライトリング r=10.6m 〜 外周壁 r=23.2m）
    const beamLen = 12.6;
    const beamMidR = 16.9;
    const beam = new THREE.BoxGeometry(0.76, 0.56, beamLen);
    scaleGeometryUv(beam, 0.4, 2.8);
    transformAndCollect(
      beam,
      nx * beamMidR,
      ceilingH - 0.28,
      nz * beamMidR,
      theta,
    );
    trimPearlGeos.push(beam);

    // 放射梁下面のダークチタン・トラスフランジ
    const flange = new THREE.BoxGeometry(0.32, 0.16, beamLen - 0.4);
    transformAndCollect(
      flange,
      nx * beamMidR,
      ceilingH - 0.62,
      nz * beamMidR,
      theta,
    );
    trimMetalGeos.push(flange);

    // 放射サブスカイライト発光パネル（梁と梁の間 8基）
    const subAngle = theta + Math.PI / 8;
    const subR = 16.2;
    const subSky = new THREE.PlaneGeometry(4.5, 7.8);
    transformAndCollect(
      subSky,
      Math.sin(subAngle) * subR,
      ceilingH - 0.14,
      Math.cos(subAngle) * subR,
      subAngle,
      Math.PI * 0.5,
      0,
    );
    skylightGeos.push(subSky);
  }

  // 天井スラブ外殻（上部封鎖）
  const ceilingSlab = new THREE.CylinderGeometry(
    floorOuterRadius,
    floorOuterRadius,
    0.32,
    OCTAGON_SIDES,
  );
  ceilingSlab.rotateY(Math.PI / OCTAGON_SIDES);
  ceilingSlab.translate(0, ceilingH + 0.16, 0);
  applyPlanarXzUv(ceilingSlab, 6.0);
  trimPearlGeos.push(ceilingSlab);

  // 中央大型八角形スカイライト外枠フレーム＋シアン発光エッジリング
  const skylightFrameApothem = 10.55;
  const skylightFrameSideW =
    2 * skylightFrameApothem * Math.tan(Math.PI / OCTAGON_SIDES) + 0.35;
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const frameSeg = new THREE.BoxGeometry(skylightFrameSideW, 0.52, 0.68);
    scaleGeometryUv(frameSeg, 2.6, 0.3);
    transformAndCollect(
      frameSeg,
      Math.sin(theta) * skylightFrameApothem,
      ceilingH - 0.26,
      Math.cos(theta) * skylightFrameApothem,
      theta,
    );
    trimMetalGeos.push(frameSeg);

    // スカイライト内周シアン発光トリム
    const innerLed = new THREE.BoxGeometry(skylightFrameSideW - 0.4, 0.08, 0.08);
    transformAndCollect(
      innerLed,
      Math.sin(theta) * (skylightFrameApothem - 0.36),
      ceilingH - 0.52,
      Math.cos(theta) * (skylightFrameApothem - 0.36),
      theta,
    );
    wallLedGeos.push(innerLed);
  }

  // 天井スカイライトを横断するダークチタン・トラス梁フレーム（十字＋斜め格子＋中央ハブリング）
  for (let k = 0; k < 4; k += 1) {
    const angle = (k * Math.PI) / 4;
    const trussBeam = new THREE.BoxGeometry(0.36, 0.38, 20.6);
    scaleGeometryUv(trussBeam, 0.3, 4.5);
    transformAndCollect(trussBeam, 0, ceilingH - 0.36, 0, angle);
    trimMetalGeos.push(trussBeam);
  }
  // 内側小八角形トラスリング（r = 5.2m）
  const innerHubApothem = 5.2;
  const innerHubSideW =
    2 * innerHubApothem * Math.tan(Math.PI / OCTAGON_SIDES) + 0.22;
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const hubSeg = new THREE.BoxGeometry(innerHubSideW, 0.32, 0.36);
    transformAndCollect(
      hubSeg,
      Math.sin(theta) * innerHubApothem,
      ceilingH - 0.36,
      Math.cos(theta) * innerHubApothem,
      theta,
    );
    trimMetalGeos.push(hubSeg);
  }

  // 中央大型スカイライト発光パネル（Y = 14.08m）
  const centralSkylight = new THREE.CircleGeometry(10.35, OCTAGON_SIDES);
  centralSkylight.rotateX(Math.PI * 0.5);
  centralSkylight.rotateY(Math.PI / OCTAGON_SIDES);
  centralSkylight.translate(0, ceilingH - 0.12, 0);
  skylightGeos.push(centralSkylight);

  // =========================================================================
  // 5b. 正面奥（北側 -Z）巨大「中央コントロールゲート＆垂直エネルギーコア」
  // =========================================================================
  const northGateZ = -INNER_WALL_APOTHEM + 0.82; // z = -22.58m（壁際フラッシュ配置）
  // 左右の巨大段差モノリスゲート柱（パールホワイト＋ダークフレーム）
  for (const side of [-1, 1]) {
    const outerPier = new THREE.BoxGeometry(1.55, 11.4, 1.5);
    scaleGeometryUv(outerPier, 0.8, 3.2);
    transformAndCollect(outerPier, side * 4.55, 5.7, northGateZ);
    trimPearlGeos.push(outerPier);

    const innerFrame = new THREE.BoxGeometry(0.68, 10.6, 1.72);
    scaleGeometryUv(innerFrame, 0.5, 3.0);
    transformAndCollect(innerFrame, side * 3.6, 5.3, northGateZ + 0.08);
    trimMetalGeos.push(innerFrame);

    // ゲート柱の縦シアン発光スリット
    const gateLed = new THREE.BoxGeometry(0.14, 10.1, 0.08);
    transformAndCollect(gateLed, side * 3.35, 5.3, northGateZ + 0.96);
    wallLedGeos.push(gateLed);
  }

  // ゲート上部クラウンヘッダー＆下部台座プラットフォーム
  const northHeader = new THREE.BoxGeometry(11.2, 1.35, 1.85);
  scaleGeometryUv(northHeader, 3.0, 0.6);
  transformAndCollect(northHeader, 0, 11.2, northGateZ + 0.12);
  trimMetalGeos.push(northHeader);

  const northHeaderCap = new THREE.BoxGeometry(10.4, 0.52, 2.05);
  scaleGeometryUv(northHeaderCap, 2.8, 0.4);
  transformAndCollect(northHeaderCap, 0, 12.0, northGateZ + 0.18);
  trimPearlGeos.push(northHeaderCap);

  const northHeaderLed = new THREE.BoxGeometry(7.8, 0.14, 0.08);
  transformAndCollect(northHeaderLed, 0, 10.52, northGateZ + 1.06);
  wallLedGeos.push(northHeaderLed);

  const northPlinth = new THREE.BoxGeometry(8.6, 0.48, 1.9);
  scaleGeometryUv(northPlinth, 2.5, 0.4);
  transformAndCollect(northPlinth, 0, 0.24, northGateZ + 0.15);
  trimMetalGeos.push(northPlinth);

  // 垂直エネルギーコア前面の大型半透明シアン保護ガラス（transmission なし）
  const northGateGlass = new THREE.PlaneGeometry(6.5, 10.0);
  transformAndCollect(northGateGlass, 0, 5.45, northGateZ + 0.88, 0, 0, 0);
  galleryGlassGeos.push(northGateGlass);

  // 北側ゲート壁際 OBB コライダー（戦闘エリアを一切狭めずガラス突入のみ防止）
  collisionWorld.upsertCollider(
    'vr_stage_north_gate',
    0,
    northGateZ + 0.05,
    10.4,
    1.75,
    0,
    0,
    12.2,
  );

  // =========================================================================
  // 5c. 左右壁面（東 +X / 西 -X）敵出撃ゲート（シアン発光フレーム付き立体アーチ）
  // =========================================================================
  const dispatchDoorGeos: THREE.BufferGeometry[] = [];
  for (const sideSign of [-1, 1]) {
    const gateX = sideSign * (INNER_WALL_APOTHEM - 0.48);
    const rotY = sideSign > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;

    // 出撃ゲート左右装甲ピラー（メザニン下 Y = 0..4.35m）
    for (const zSide of [-1, 1]) {
      const jamb = new THREE.BoxGeometry(0.92, 4.35, 1.08);
      scaleGeometryUv(jamb, 0.5, 1.6);
      transformAndCollect(jamb, gateX, 2.175, zSide * 3.25, rotY);
      trimMetalGeos.push(jamb);

      const jambArmor = new THREE.BoxGeometry(0.56, 3.9, 1.24);
      scaleGeometryUv(jambArmor, 0.4, 1.4);
      transformAndCollect(
        jambArmor,
        gateX - sideSign * 0.08,
        1.95,
        zSide * 3.68,
        rotY,
      );
      trimPearlGeos.push(jambArmor);

      // ゲート縦シアン発光フレーム
      const jambLed = new THREE.BoxGeometry(0.11, 3.85, 0.07);
      transformAndCollect(
        jambLed,
        gateX - sideSign * 0.54,
        2.02,
        zSide * 2.86,
        rotY,
      );
      wallLedGeos.push(jambLed);
    }

    // 出撃ゲート上部ヘッダービーム＆シアン発光エッジ
    const lintel = new THREE.BoxGeometry(8.1, 0.72, 1.24);
    scaleGeometryUv(lintel, 2.2, 0.4);
    transformAndCollect(lintel, gateX - sideSign * 0.05, 4.05, 0, rotY);
    trimMetalGeos.push(lintel);

    const lintelLed = new THREE.BoxGeometry(6.0, 0.12, 0.08);
    transformAndCollect(lintelLed, gateX - sideSign * 0.66, 3.74, 0, rotY);
    wallLedGeos.push(lintelLed);

    // 装甲ブラストシャッター扉本体（dispatchGateMap 適用）
    const doorPlane = new THREE.PlaneGeometry(5.6, 3.65);
    transformAndCollect(
      doorPlane,
      gateX - sideSign * 0.12,
      1.85,
      0,
      rotY,
    );
    dispatchDoorGeos.push(doorPlane);
  }

  const dispatchDoorsMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(dispatchDoorGeos, true)),
    dispatchGateMat,
  );
  dispatchDoorsMesh.name = 'VrStageEnemyDispatchGates';
  dispatchDoorsMesh.castShadow = false;
  dispatchDoorsMesh.receiveShadow = false;
  root.add(dispatchDoorsMesh);

  // 結合建築メッシュ登録
  const wallMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(wallGeos, true)),
    labWallMat,
  );
  wallMesh.name = 'VrStageOctagonWalls';
  wallMesh.castShadow = false;
  wallMesh.receiveShadow = false;
  root.add(wallMesh);

  const trimPearlMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(trimPearlGeos, true)),
    pearlPanelMat,
  );
  trimPearlMesh.name = 'VrStageArchitectureTrim';
  trimPearlMesh.castShadow = false;
  trimPearlMesh.receiveShadow = false;
  root.add(trimPearlMesh);

  const trimMetalMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(trimMetalGeos, true)),
    darkTrimMat,
  );
  trimMetalMesh.name = 'VrStageGalleryMetalFrame';
  trimMetalMesh.castShadow = false;
  trimMetalMesh.receiveShadow = false;
  root.add(trimMetalMesh);

  const wallLedMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(wallLedGeos, true)),
    cyanLedMat,
  );
  wallLedMesh.name = 'VrStageWallCyanLeds';
  wallLedMesh.castShadow = false;
  wallLedMesh.receiveShadow = false;
  root.add(wallLedMesh);

  const galleryGlassMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(galleryGlassGeos, true)),
    galleryGlassMat,
  );
  galleryGlassMesh.name = 'VrStageGalleryGlass';
  galleryGlassMesh.castShadow = false;
  galleryGlassMesh.receiveShadow = false;
  root.add(galleryGlassMesh);

  const skylightMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(skylightGeos, true)),
    skylightMat,
  );
  skylightMesh.name = 'VrStageSkylightPanels';
  skylightMesh.castShadow = false;
  skylightMesh.receiveShadow = false;
  root.add(skylightMesh);

  // 北側コントロールゲート内部・垂直エネルギーコア（アニメーション対応グループ）
  const northCoreGroup = new THREE.Group();
  northCoreGroup.name = 'VrStageNorthEnergyCore';
  northCoreGroup.position.set(0, 0, northGateZ + 0.14);
  root.add(northCoreGroup);

  const northCoreInnerGeo = trackGeo(
    new THREE.CylinderGeometry(0.62, 0.78, 10.2, 20, 1, true),
  );
  northCoreInnerGeo.translate(0, 5.5, 0);
  const northCoreInnerMesh = new THREE.Mesh(northCoreInnerGeo, northCoreInnerMat);
  northCoreInnerMesh.castShadow = false;
  northCoreInnerMesh.receiveShadow = false;
  northCoreGroup.add(northCoreInnerMesh);

  const northCoreOuterGeo = trackGeo(
    new THREE.CylinderGeometry(1.55, 1.85, 10.2, 24, 1, true),
  );
  northCoreOuterGeo.translate(0, 5.5, 0);
  const northCoreOuterMesh = new THREE.Mesh(northCoreOuterGeo, northCoreOuterMat);
  northCoreOuterMesh.castShadow = false;
  northCoreOuterMesh.receiveShadow = false;
  northCoreGroup.add(northCoreOuterMesh);

  const northCoreRings: THREE.Mesh[] = [];
  const northRingGeo = trackGeo(new THREE.TorusGeometry(2.15, 0.065, 8, 36));
  for (let rIdx = 0; rIdx < 4; rIdx += 1) {
    const ring = new THREE.Mesh(northRingGeo, terminalRingMat);
    ring.position.set(0, 2.0 + rIdx * 2.35, 0);
    ring.rotation.x = Math.PI * 0.5;
    ring.castShadow = false;
    ring.receiveShadow = false;
    northCoreGroup.add(ring);
    northCoreRings.push(ring);
  }

  // =========================================================================
  // 6. 斜めに迫り出す太い SF 構造ピラー 16 本（白装甲＋ダークフレーム＋脈動シアンリブ）
  // =========================================================================
  const ribCount = OCTAGON_SIDES * 2;
  const ribGeo = trackGeo(buildAngledRibGeometry());
  const ribSpineGeo = trackGeo(buildAngledRibSpineGeometry());
  const ribLedGeo = trackGeo(buildRibLedSlitGeometry());

  const ribInst = new THREE.InstancedMesh(ribGeo, pearlPanelMat, ribCount);
  ribInst.name = 'VrStageAngledRibs';
  ribInst.castShadow = false;
  ribInst.receiveShadow = false;

  const ribSpineInst = new THREE.InstancedMesh(ribSpineGeo, darkTrimMat, ribCount);
  ribSpineInst.name = 'VrStageAngledRibSpines';
  ribSpineInst.castShadow = false;
  ribSpineInst.receiveShadow = false;

  const ribLedInst = new THREE.InstancedMesh(ribLedGeo, ribEnergyMat, ribCount);
  ribLedInst.name = 'VrStageRibLedSlits';
  ribLedInst.castShadow = false;
  ribLedInst.receiveShadow = false;

  const initDummy = new THREE.Object3D();
  let ribIdx = 0;
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const nx = Math.sin(theta);
    const nz = Math.cos(theta);
    const tx = Math.cos(theta);
    const tz = -Math.sin(theta);

    for (const sideSign of [-1, 1]) {
      const along = sideSign * 6.95;
      const baseX = nx * INNER_WALL_APOTHEM + tx * along;
      const baseZ = nz * INNER_WALL_APOTHEM + tz * along;

      initDummy.position.set(baseX, 0, baseZ);
      initDummy.rotation.set(0, theta, 0);
      initDummy.scale.set(1, 1, 1);
      initDummy.updateMatrix();

      ribInst.setMatrixAt(ribIdx, initDummy.matrix);
      ribSpineInst.setMatrixAt(ribIdx, initDummy.matrix);
      ribLedInst.setMatrixAt(ribIdx, initDummy.matrix);

      // リブ柱足元の OBB コライダー（壁から内側へ約 1.26m 張り出す実寸一致）
      const colCenterR = INNER_WALL_APOTHEM - 0.62;
      collisionWorld.upsertCollider(
        `vr_stage_rib_${ribIdx}`,
        nx * colCenterR + tx * along,
        nz * colCenterR + tz * along,
        0.96,
        1.32,
        theta,
        0,
        ceilingH,
      );

      ribIdx += 1;
    }
  }
  ribInst.instanceMatrix.needsUpdate = true;
  ribSpineInst.instanceMatrix.needsUpdate = true;
  ribLedInst.instanceMatrix.needsUpdate = true;
  root.add(ribInst);
  root.add(ribSpineInst);
  root.add(ribLedInst);

  // =========================================================================
  // 7. ホログラム光柱（中央メイン光柱 + 四隅サブ光柱、AdditiveBlending）
  // =========================================================================
  const centralBeamParts: THREE.BufferGeometry[] = [];
  const outerBeamGeo = new THREE.CylinderGeometry(
    2.45,
    1.62,
    ceilingH - 0.35,
    24,
    1,
    true,
  );
  outerBeamGeo.translate(0, (ceilingH - 0.35) * 0.5 + 0.1, 0);
  centralBeamParts.push(outerBeamGeo);

  const innerBeamGeo = new THREE.CylinderGeometry(
    1.18,
    0.84,
    ceilingH - 0.35,
    20,
    1,
    true,
  );
  innerBeamGeo.translate(0, (ceilingH - 0.35) * 0.5 + 0.1, 0);
  centralBeamParts.push(innerBeamGeo);

  const centralBeamMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(centralBeamParts, true)),
    pillarBeamMat,
  );
  centralBeamMesh.name = 'VrStageCentralHologramPillar';
  centralBeamMesh.castShadow = false;
  centralBeamMesh.receiveShadow = false;
  root.add(centralBeamMesh);

  // 四隅の淡いホログラム縦光柱
  const cornerBeamParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k += 1) {
    const theta = (k * 2 + 1) * (Math.PI / 4);
    const bx = Math.sin(theta) * (CONSOLE_RING_RADIUS - 0.35);
    const bz = Math.cos(theta) * (CONSOLE_RING_RADIUS - 0.35);
    const beam = new THREE.CylinderGeometry(0.95, 0.65, ceilingH - 2.2, 16, 1, true);
    beam.translate(bx, (ceilingH - 2.2) * 0.5 + 1.8, bz);
    cornerBeamParts.push(beam);
  }
  const cornerBeamsMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(cornerBeamParts, true)),
    cornerBeamMat,
  );
  cornerBeamsMesh.name = 'VrStageCornerHologramPillars';
  cornerBeamsMesh.castShadow = false;
  cornerBeamsMesh.receiveShadow = false;
  root.add(cornerBeamsMesh);

  // =========================================================================
  // 8. 大型ホログラム解析モニター群（壁面＆2階メザニン下 10基・AdditiveBlending・InstancedMesh）
  // =========================================================================
  const monitorSpecs: FloatingMonitorSpec[] = [];
  // 2階下（斜め4面 i=1,3,5,7 に大型解析ホログラム 4 基）＋上階観覧壁（6 基）
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    if (i === 4) continue; // 北側は巨大垂直エネルギーコア専用
    const theta = (i * Math.PI) / 4;
    const isDiagonal = i % 2 === 1;
    if (isDiagonal) {
      // 2階メザニン下に浮かぶ大型ホログラム解析ディスプレイ
      monitorSpecs.push({
        x: Math.sin(theta) * 20.35,
        baseY: 3.15,
        z: Math.cos(theta) * 20.35,
        rotY: theta + Math.PI,
        tiltX: 0.08,
        scaleX: 4.5,
        scaleY: 2.35,
        phase: i * 0.9,
      });
      // 上階観覧デッキ上のワイド解析ディスプレイ
      monitorSpecs.push({
        x: Math.sin(theta) * 21.1,
        baseY: 8.45,
        z: Math.cos(theta) * 21.1,
        rotY: theta + Math.PI,
        tiltX: 0.16,
        scaleX: 5.4,
        scaleY: 2.65,
        phase: i * 0.9 + 1.4,
      });
    } else {
      // 東西南の上階ワイド監視ディスプレイ（出撃ゲート・スタート側の上方）
      monitorSpecs.push({
        x: Math.sin(theta) * 21.15,
        baseY: 8.35,
        z: Math.cos(theta) * 21.15,
        rotY: theta + Math.PI,
        tiltX: 0.16,
        scaleX: 5.2,
        scaleY: 2.45,
        phase: i * 0.75,
      });
    }
  }

  const monitorScreenGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const monitorScreenInst = new THREE.InstancedMesh(
    monitorScreenGeo,
    holoAnalysisMat,
    monitorSpecs.length,
  );
  monitorScreenInst.name = 'VrStageFloatingHoloMonitors';
  monitorScreenInst.castShadow = false;
  monitorScreenInst.receiveShadow = false;

  // モニター上下のスリムな金属ホロフレーム（外枠バー2本）
  const frameBarTop = new THREE.BoxGeometry(1.04, 0.045, 0.05);
  frameBarTop.translate(0, 0.525, -0.02);
  const frameBarBot = new THREE.BoxGeometry(1.04, 0.045, 0.05);
  frameBarBot.translate(0, -0.525, -0.02);
  const monitorFrameGeo = trackGeo(
    mergeSimpleGeometries([frameBarTop, frameBarBot], true),
  );
  const monitorFrameInst = new THREE.InstancedMesh(
    monitorFrameGeo,
    darkTrimMat,
    monitorSpecs.length,
  );
  monitorFrameInst.name = 'VrStageFloatingHoloMonitorFrames';
  monitorFrameInst.castShadow = false;
  monitorFrameInst.receiveShadow = false;

  for (let i = 0; i < monitorSpecs.length; i += 1) {
    const spec = monitorSpecs[i];
    initDummy.position.set(spec.x, spec.baseY, spec.z);
    initDummy.rotation.set(spec.tiltX, spec.rotY, 0, 'YXZ');
    initDummy.scale.set(spec.scaleX, spec.scaleY, 1);
    initDummy.updateMatrix();
    monitorScreenInst.setMatrixAt(i, initDummy.matrix);
    monitorFrameInst.setMatrixAt(i, initDummy.matrix);
  }
  monitorScreenInst.instanceMatrix.needsUpdate = true;
  monitorFrameInst.instanceMatrix.needsUpdate = true;
  root.add(monitorScreenInst);
  root.add(monitorFrameInst);

  // =========================================================================
  // 9. 1階壁際の立体操作コンソール端末（6基：四隅4基 + 南壁際2基、OBB コライダー登録）
  // =========================================================================
  const consolePlacements: ReadonlyArray<{
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
  }> = [
    // 既存4隅（NE / SE / SW / NW）
    ...([0, 1, 2, 3] as const).map((k) => {
      const theta = (k * 2 + 1) * (Math.PI / 4);
      return {
        x: Math.sin(theta) * CONSOLE_RING_RADIUS,
        z: Math.cos(theta) * CONSOLE_RING_RADIUS,
        yaw: theta,
      };
    }),
    // 南壁際（スタートパッド後方・戦闘動線外の外周2基）
    { x: -3.6, z: 21.85, yaw: 0 },
    { x: 3.6, z: 21.85, yaw: 0 },
  ];

  const consoleBodyGeo = trackGeo(buildCornerConsoleBodyGeometry());
  const consoleScreenGeo = trackGeo(buildCornerConsoleScreenGeometry());
  const consoleAccentGeo = trackGeo(buildCornerConsoleAccentGeometry());

  const consoleBodyInst = new THREE.InstancedMesh(
    consoleBodyGeo,
    pearlPanelMat,
    consolePlacements.length,
  );
  consoleBodyInst.name = 'VrStageCornerConsoles';
  consoleBodyInst.castShadow = false;
  consoleBodyInst.receiveShadow = false;

  const consoleScreenInst = new THREE.InstancedMesh(
    consoleScreenGeo,
    holoMonitorMat,
    consolePlacements.length,
  );
  consoleScreenInst.name = 'VrStageCornerConsoleScreens';
  consoleScreenInst.castShadow = false;
  consoleScreenInst.receiveShadow = false;

  const consoleAccentInst = new THREE.InstancedMesh(
    consoleAccentGeo,
    cyanLedMat,
    consolePlacements.length,
  );
  consoleAccentInst.name = 'VrStageCornerConsoleAccents';
  consoleAccentInst.castShadow = false;
  consoleAccentInst.receiveShadow = false;

  for (let k = 0; k < consolePlacements.length; k += 1) {
    const c = consolePlacements[k];
    initDummy.position.set(c.x, 0, c.z);
    initDummy.rotation.set(0, c.yaw, 0);
    initDummy.scale.set(1, 1, 1);
    initDummy.updateMatrix();

    consoleBodyInst.setMatrixAt(k, initDummy.matrix);
    consoleScreenInst.setMatrixAt(k, initDummy.matrix);
    consoleAccentInst.setMatrixAt(k, initDummy.matrix);

    collisionWorld.upsertCollider(
      `vr_stage_console_${k}`,
      c.x,
      c.z,
      2.64,
      1.48,
      c.yaw,
      0,
      2.6,
    );
  }
  consoleBodyInst.instanceMatrix.needsUpdate = true;
  consoleScreenInst.instanceMatrix.needsUpdate = true;
  consoleAccentInst.instanceMatrix.needsUpdate = true;
  root.add(consoleBodyInst);
  root.add(consoleScreenInst);
  root.add(consoleAccentInst);

  // =========================================================================
  // 10. 入口スタートパッド（z = 16.5 付近の発光サークル）
  // =========================================================================
  const startPadGroup = new THREE.Group();
  startPadGroup.name = 'VrStageStartPad';
  startPadGroup.position.set(
    VR_STAGE_CONFIG.spawnPose.x,
    VR_STAGE_CONFIG.floorY,
    VR_STAGE_CONFIG.spawnPose.z,
  );
  root.add(startPadGroup);

  const padBaseGeo = trackGeo(new THREE.CylinderGeometry(2.38, 2.52, 0.04, 16));
  padBaseGeo.translate(0, 0.02, 0);
  applyPlanarXzUv(padBaseGeo, 2.4);
  const padBaseMesh = new THREE.Mesh(padBaseGeo, pearlPanelMat);
  padBaseMesh.castShadow = false;
  padBaseMesh.receiveShadow = false;
  startPadGroup.add(padBaseMesh);

  const startOuterRingGeo = trackGeo(new THREE.RingGeometry(2.08, 2.28, 48));
  startOuterRingGeo.rotateX(-Math.PI * 0.5);
  startOuterRingGeo.translate(0, 0.052, 0);
  const startOuterRingMesh = new THREE.Mesh(startOuterRingGeo, startPadGlowMat);
  startOuterRingMesh.castShadow = false;
  startOuterRingMesh.receiveShadow = false;
  startPadGroup.add(startOuterRingMesh);

  // 回転する分割インナーサークル
  const startArcParts: THREE.BufferGeometry[] = [];
  for (let a = 0; a < 4; a += 1) {
    const seg = new THREE.RingGeometry(
      1.42,
      1.58,
      14,
      1,
      a * (Math.PI * 0.5) + 0.14,
      Math.PI * 0.5 - 0.28,
    );
    seg.rotateX(-Math.PI * 0.5);
    startArcParts.push(seg);
  }
  const startInnerSpinMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(startArcParts, true)),
    startPadGlowMat,
  );
  startInnerSpinMesh.position.y = 0.056;
  startInnerSpinMesh.castShadow = false;
  startInnerSpinMesh.receiveShadow = false;
  startPadGroup.add(startInnerSpinMesh);

  // =========================================================================
  // 11. アリーナ中央「しけんよう せいぎょ たんまつ（試験用制御端末）」
  // =========================================================================
  const terminalGroup = new THREE.Group();
  terminalGroup.name = 'VrStageControlTerminal';
  terminalGroup.position.set(
    VR_STAGE_CONFIG.terminalPos.x,
    VR_STAGE_CONFIG.terminalPos.y,
    VR_STAGE_CONFIG.terminalPos.z,
  );
  root.add(terminalGroup);

  // ステップド八角形台座（立体造形）
  const pedParts: THREE.BufferGeometry[] = [];
  const step0 = new THREE.CylinderGeometry(0.92, 1.04, 0.24, 8);
  step0.rotateY(Math.PI / 8);
  step0.translate(0, 0.12, 0);
  pedParts.push(step0);

  const step1 = new THREE.CylinderGeometry(0.66, 0.80, 0.78, 8);
  step1.rotateY(Math.PI / 8);
  step1.translate(0, 0.63, 0);
  pedParts.push(step1);

  const crown = new THREE.CylinderGeometry(0.76, 0.62, 0.20, 8);
  crown.rotateY(Math.PI / 8);
  crown.translate(0, 1.12, 0);
  pedParts.push(crown);

  // 4方向フィン支柱
  for (let f = 0; f < 4; f += 1) {
    const angle = (f * Math.PI) / 2 + Math.PI / 4;
    const fin = new THREE.BoxGeometry(0.12, 1.16, 0.28);
    transformAndCollect(
      fin,
      Math.sin(angle) * 0.66,
      0.66,
      Math.cos(angle) * 0.66,
      angle,
    );
    pedParts.push(fin);
  }

  const terminalPedestalMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(pedParts, true)),
    pearlPanelMat,
  );
  terminalPedestalMesh.castShadow = false;
  terminalPedestalMesh.receiveShadow = false;
  terminalGroup.add(terminalPedestalMesh);

  // 中央コアガラススリーブ（内部の発光コアを保護する近未来シリンダー）
  const coreGlassGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 0.64, 16, 1, true));
  coreGlassGeo.translate(0, 1.54, 0);
  const coreGlassMesh = new THREE.Mesh(coreGlassGeo, galleryGlassMat);
  coreGlassMesh.castShadow = false;
  coreGlassMesh.receiveShadow = false;
  terminalGroup.add(coreGlassMesh);

  // 正面（+Z プレイヤー接近側）チルト操作ディスプレイ
  const frontPanelGeo = trackGeo(new THREE.PlaneGeometry(0.86, 0.50));
  const frontPanelMesh = new THREE.Mesh(frontPanelGeo, holoMonitorMat);
  frontPanelMesh.position.set(0, 1.24, 0.76);
  frontPanelMesh.rotation.x = -0.52;
  frontPanelMesh.castShadow = false;
  frontPanelMesh.receiveShadow = false;
  terminalGroup.add(frontPanelMesh);

  // 浮遊する八面体エネルギーコアクリスタル
  const coreCrystalGeo = trackGeo(new THREE.OctahedronGeometry(0.34, 0));
  const coreCrystalMesh = new THREE.Mesh(coreCrystalGeo, terminalCoreMat);
  coreCrystalMesh.position.set(0, 2.28, 0);
  coreCrystalMesh.castShadow = false;
  coreCrystalMesh.receiveShadow = false;
  terminalGroup.add(coreCrystalMesh);

  // 回転多重ホログラムリング 3層
  const holoRingInnerGeo = trackGeo(new THREE.TorusGeometry(0.96, 0.028, 8, 48));
  const holoRingInner = new THREE.Mesh(holoRingInnerGeo, terminalRingMat);
  holoRingInner.position.set(0, 2.28, 0);
  holoRingInner.castShadow = false;
  holoRingInner.receiveShadow = false;
  terminalGroup.add(holoRingInner);

  const holoRingMidGeo = trackGeo(new THREE.TorusGeometry(1.36, 0.032, 8, 56));
  const holoRingMid = new THREE.Mesh(holoRingMidGeo, terminalRingMat);
  holoRingMid.position.set(0, 2.28, 0);
  holoRingMid.castShadow = false;
  holoRingMid.receiveShadow = false;
  terminalGroup.add(holoRingMid);

  const holoRingOuterGeo = trackGeo(new THREE.TorusGeometry(1.78, 0.024, 8, 64));
  const holoRingOuter = new THREE.Mesh(holoRingOuterGeo, terminalRingMat);
  holoRingOuter.position.set(0, 2.28, 0);
  holoRingOuter.castShadow = false;
  holoRingOuter.receiveShadow = false;
  terminalGroup.add(holoRingOuter);

  // 端末起動可能距離を示す地上インタラクションオーラリング（r = 3.6m）
  const auraOuterR = VR_STAGE_CONFIG.terminalInteractRadiusM;
  const terminalAuraGeo = trackGeo(
    new THREE.RingGeometry(auraOuterR - 0.22, auraOuterR, 56),
  );
  terminalAuraGeo.rotateX(-Math.PI * 0.5);
  terminalAuraGeo.translate(0, 0.032, 0);
  const terminalAuraMesh = new THREE.Mesh(terminalAuraGeo, terminalAuraMat);
  terminalAuraMesh.castShadow = false;
  terminalAuraMesh.receiveShadow = false;
  terminalGroup.add(terminalAuraMesh);

  // クリア祝賀パルス波リング 2重（起動時のみ拡大＆フェードアウト）
  const pulseGeo = trackGeo(new THREE.RingGeometry(0.84, 1.0, 56));
  pulseGeo.rotateX(-Math.PI * 0.5);

  const pulseRing0 = new THREE.Mesh(pulseGeo, pulseRingMat0);
  pulseRing0.position.set(0, 0.08, 0);
  pulseRing0.visible = false;
  pulseRing0.castShadow = false;
  pulseRing0.receiveShadow = false;
  terminalGroup.add(pulseRing0);

  const pulseRing1 = new THREE.Mesh(pulseGeo, pulseRingMat1);
  pulseRing1.position.set(0, 0.14, 0);
  pulseRing1.visible = false;
  pulseRing1.castShadow = false;
  pulseRing1.receiveShadow = false;
  terminalGroup.add(pulseRing1);

  // =========================================================================
  // 12. 浮遊光粒子（InstancedMesh 固定長32個・カメラ向きビルボード・ゼロアロケーション）
  // =========================================================================
  const particleSpecs = createFloatingParticleSpecs();
  const particleGeo = trackGeo(new THREE.PlaneGeometry(0.44, 0.44));
  const particleInst = new THREE.InstancedMesh(
    particleGeo,
    particleMat,
    PARTICLE_COUNT,
  );
  particleInst.name = 'VrStageFloatingLightParticles';
  particleInst.frustumCulled = false;
  particleInst.castShadow = false;
  particleInst.receiveShadow = false;
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    const p = particleSpecs[i];
    const py = p.yMin + p.initialPhase * (p.yMax - p.yMin);
    initDummy.position.set(
      Math.sin(p.baseAngle) * p.radius,
      py,
      Math.cos(p.baseAngle) * p.radius,
    );
    initDummy.rotation.set(0, 0, 0);
    initDummy.scale.set(p.baseScale, p.baseScale, p.baseScale);
    initDummy.updateMatrix();
    particleInst.setMatrixAt(i, initDummy.matrix);
  }
  particleInst.instanceMatrix.needsUpdate = true;
  root.add(particleInst);

  // =========================================================================
  // 12b. 0〜1分 実践チュートリアル専用 3D ガイドオブジェクト（完了・スキップ・退室で完全非表示）
  // =========================================================================
  const tutMoveRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38f8ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const tutMoveBeaconMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x2eeaff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // STEP 1: 高視認シアン発光ターゲット床＋上向きガイド光柱＋上昇リング 3 枚
  const tutorialMoveGroup = new THREE.Group();
  tutorialMoveGroup.name = 'VrTutorialMoveTarget';
  tutorialMoveGroup.visible = false;
  root.add(tutorialMoveGroup);

  const tutMoveOuterRingGeo = trackGeo(new THREE.RingGeometry(0.84, 1.0, 48));
  tutMoveOuterRingGeo.rotateX(-Math.PI * 0.5);
  const tutMoveOuterRing = new THREE.Mesh(tutMoveOuterRingGeo, tutMoveRingMat);
  tutMoveOuterRing.position.y = 0.015;
  tutMoveOuterRing.castShadow = false;
  tutMoveOuterRing.receiveShadow = false;
  tutorialMoveGroup.add(tutMoveOuterRing);

  const tutMoveInnerDiscGeo = trackGeo(new THREE.CircleGeometry(0.82, 36));
  tutMoveInnerDiscGeo.rotateX(-Math.PI * 0.5);
  const tutMoveInnerDisc = new THREE.Mesh(tutMoveInnerDiscGeo, tutMoveBeaconMat);
  tutMoveInnerDisc.position.y = 0.013;
  tutMoveInnerDisc.castShadow = false;
  tutMoveInnerDisc.receiveShadow = false;
  tutorialMoveGroup.add(tutMoveInnerDisc);

  const tutMovePillarGeo = trackGeo(
    new THREE.CylinderGeometry(0.42, 0.72, 5.4, 24, 1, true),
  );
  tutMovePillarGeo.translate(0, 2.72, 0);
  const tutMovePillar = new THREE.Mesh(tutMovePillarGeo, tutMoveBeaconMat);
  tutMovePillar.castShadow = false;
  tutMovePillar.receiveShadow = false;
  tutorialMoveGroup.add(tutMovePillar);

  const tutMoveRiseRings: THREE.Mesh[] = [];
  const tutMoveRiseGeo = trackGeo(new THREE.TorusGeometry(0.68, 0.04, 8, 32));
  tutMoveRiseGeo.rotateX(Math.PI * 0.5);
  for (let i = 0; i < 3; i += 1) {
    const rMesh = new THREE.Mesh(tutMoveRiseGeo, tutMoveRingMat);
    rMesh.castShadow = false;
    rMesh.receiveShadow = false;
    tutorialMoveGroup.add(rMesh);
    tutMoveRiseRings.push(rMesh);
  }

  // STEP 2: 停止端末（ホログラム付き・パルス射撃でオレンジ→シアンへ復旧）
  const tutTermCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd79a,
      map: textures.pearlPanelMap,
      emissive: new THREE.Color(0xff9224),
      emissiveIntensity: 1.4,
      roughness: 0.18,
      metalness: 0.2,
      envMapIntensity: 1.15,
    }),
  );
  const tutTermHoloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffa638,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const tutTermBeaconMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffa030,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const tutorialTerminalGroup = new THREE.Group();
  tutorialTerminalGroup.name = 'VrTutorialOfflineTerminal';
  tutorialTerminalGroup.visible = false;
  root.add(tutorialTerminalGroup);

  const tutTermBaseGeo = trackGeo(new THREE.CylinderGeometry(0.58, 0.72, 1.05, 8));
  tutTermBaseGeo.translate(0, 0.525, 0);
  const tutTermBaseMesh = new THREE.Mesh(tutTermBaseGeo, darkTrimMat);
  tutTermBaseMesh.castShadow = false;
  tutTermBaseMesh.receiveShadow = false;
  tutorialTerminalGroup.add(tutTermBaseMesh);

  const tutTermCollarGeo = trackGeo(new THREE.CylinderGeometry(0.64, 0.54, 0.18, 8));
  tutTermCollarGeo.translate(0, 1.1, 0);
  const tutTermCollarMesh = new THREE.Mesh(tutTermCollarGeo, pearlPanelMat);
  tutTermCollarMesh.castShadow = false;
  tutTermCollarMesh.receiveShadow = false;
  tutorialTerminalGroup.add(tutTermCollarMesh);

  const tutTermCoreGeo = trackGeo(new THREE.OctahedronGeometry(0.32, 0));
  const tutTermCoreMesh = new THREE.Mesh(tutTermCoreGeo, tutTermCoreMat);
  tutTermCoreMesh.position.set(0, 1.62, 0);
  tutTermCoreMesh.castShadow = false;
  tutTermCoreMesh.receiveShadow = false;
  tutorialTerminalGroup.add(tutTermCoreMesh);

  const tutTermHoloRingGeo = trackGeo(new THREE.TorusGeometry(0.86, 0.042, 8, 40));
  const tutTermHoloRing = new THREE.Mesh(tutTermHoloRingGeo, tutTermHoloMat);
  tutTermHoloRing.position.set(0, 1.62, 0);
  tutTermHoloRing.castShadow = false;
  tutTermHoloRing.receiveShadow = false;
  tutorialTerminalGroup.add(tutTermHoloRing);

  const tutTermGroundRingGeo = trackGeo(new THREE.RingGeometry(1.15, 1.38, 40));
  tutTermGroundRingGeo.rotateX(-Math.PI * 0.5);
  const tutTermGroundRing = new THREE.Mesh(tutTermGroundRingGeo, tutTermHoloMat);
  tutTermGroundRing.position.y = 0.014;
  tutTermGroundRing.castShadow = false;
  tutTermGroundRing.receiveShadow = false;
  tutorialTerminalGroup.add(tutTermGroundRing);

  const tutTermBeaconGeo = trackGeo(
    new THREE.CylinderGeometry(0.28, 0.62, 4.4, 18, 1, true),
  );
  tutTermBeaconGeo.translate(0, 2.2, 0);
  const tutTermBeacon = new THREE.Mesh(tutTermBeaconGeo, tutTermBeaconMat);
  tutTermBeacon.castShadow = false;
  tutTermBeacon.receiveShadow = false;
  tutorialTerminalGroup.add(tutTermBeacon);

  // STEP 3: 練習用反転シミュレータードローン（予告波チャージ＆0.30秒フラッシュ連動）
  const tutDroneVisorMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff8c28,
    }),
  );
  const tutDroneHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff9230,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const tutorialDroneGroup = new THREE.Group();
  tutorialDroneGroup.name = 'VrTutorialPracticeDrone';
  tutorialDroneGroup.visible = false;
  root.add(tutorialDroneGroup);

  const tutDroneBodyGeo = trackGeo(new THREE.OctahedronGeometry(0.62, 1));
  const tutDroneBody = new THREE.Mesh(tutDroneBodyGeo, darkTrimMat);
  tutDroneBody.castShadow = false;
  tutDroneBody.receiveShadow = false;
  tutorialDroneGroup.add(tutDroneBody);

  const tutDroneShellGeo = trackGeo(new THREE.TorusGeometry(0.68, 0.1, 8, 24));
  tutDroneShellGeo.rotateX(Math.PI * 0.5);
  const tutDroneShell = new THREE.Mesh(tutDroneShellGeo, pearlPanelMat);
  tutDroneShell.castShadow = false;
  tutDroneShell.receiveShadow = false;
  tutorialDroneGroup.add(tutDroneShell);

  const tutDroneVisorGeo = trackGeo(new THREE.SphereGeometry(0.26, 16, 12));
  const tutDroneVisor = new THREE.Mesh(tutDroneVisorGeo, tutDroneVisorMat);
  tutDroneVisor.position.set(0, 0, 0.48);
  tutDroneVisor.castShadow = false;
  tutDroneVisor.receiveShadow = false;
  tutorialDroneGroup.add(tutDroneVisor);

  const tutDroneRingGeo = trackGeo(new THREE.TorusGeometry(1.12, 0.042, 8, 36));
  const tutDroneRing = new THREE.Mesh(tutDroneRingGeo, tutDroneHaloMat);
  tutDroneRing.castShadow = false;
  tutDroneRing.receiveShadow = false;
  tutorialDroneGroup.add(tutDroneRing);

  // =========================================================================
  // 13. 状態・スクラッチ変数（毎フレーム GC 確保ゼロ）
  // =========================================================================
  let isDisposed = false;
  let isActive = false;
  let terminalActivated = false;
  let elapsedSec = 0;
  let ringPhaseSec = 0;
  let activationBlend = 0;
  let celebrationPulseAge = -1;
  let themeLightIntensityScale = 1.0;

  let tutorialVisualMode: VrStageTutorialVisualState['mode'] = 'hidden';
  let tutorialMoveRadiusM = 2.15;
  let tutorialTerminalProgress01 = 0;
  let tutorialTerminalRestored = false;
  let tutorialDroneBaseY = 1.65;
  let tutorialDroneCharging01 = 0;
  let tutorialDroneInWindow = false;

  // スクラッチオブジェクト群（update 内で完全再利用）
  const scratchObj = new THREE.Object3D();
  const colorThemeAccent = new THREE.Color(0x28e5ff);
  const colorStandbyCyan = new THREE.Color(0x28e5ff);
  const colorStandbyRing = new THREE.Color(0x3beeff);
  const colorStandbyParticle = new THREE.Color(0x7ef4ff);
  const colorRibPulseBright = new THREE.Color(0xa8fcff);
  const colorClearEmerald = new THREE.Color(0x2af5a8);
  const colorClearGold = new THREE.Color(0xffd65c);
  const colorClearParticle = new THREE.Color(0x9effc8);
  const colorTutorialOffline = new THREE.Color(0xff9224);
  const colorTutorialOnline = new THREE.Color(0x2ef2ff);
  const colorTutorialFlash = new THREE.Color(0xe8ffff);
  const colorReactorCrimson = new THREE.Color(0xdc2626);
  const colorReactorOrange = new THREE.Color(0xff6b1a);
  const colorReactorHotCore = new THREE.Color(0xffb038);
  const baseStartPadColor = startPadGlowMat.color.clone();
  const baseNorthInnerColor = northCoreInnerMat.color.clone();
  const scratchColorA = new THREE.Color();
  const scratchColorB = new THREE.Color();
  let bossReactorMode = false;

  const applyStandbyVisualState = (): void => {
    terminalCoreMat.emissive.copy(colorStandbyCyan);
    terminalCoreMat.emissiveIntensity = bossReactorMode ? 1.85 : 1.45;
    terminalRingMat.color.copy(colorStandbyRing);
    terminalRingMat.opacity = 0.84;
    terminalAuraMat.color.copy(colorStandbyCyan);
    terminalAuraMat.opacity = 0.62;
    pillarBeamMat.color.copy(colorStandbyRing);
    pillarBeamMat.opacity = bossReactorMode ? 0.16 : 0.11;
    particleMat.color.copy(colorStandbyParticle);
    terminalPointLight.color.copy(colorStandbyCyan);
    terminalPointLight.intensity = (bossReactorMode ? 1.9 : 1.4) * themeLightIntensityScale;
    cyanLedMat.color.copy(colorThemeAccent);
    floorHoloGridMat.color.copy(colorStandbyRing);
    northCoreOuterMat.color.copy(colorThemeAccent);
    northCoreInnerMat.color.copy(bossReactorMode ? colorReactorHotCore : baseNorthInnerColor);
    startPadGlowMat.color.copy(bossReactorMode ? colorReactorOrange : baseStartPadColor);
    pulseRing0.visible = false;
    pulseRing1.visible = false;
    pulseRingMat0.opacity = 0;
    pulseRingMat1.opacity = 0;
  };

  const ensureEnvironmentReady = (forceRebuild = false): THREE.Texture | null => {
    if (isDisposed) return null;
    if (forceRebuild || !envTarget) {
      envTarget = forceRebuild
        ? rebuildVrLabEnvTarget(renderer)
        : acquireVrLabEnvTarget(renderer);
      envMap = envTarget ? envTarget.texture : null;
    }
    return envMap;
  };

  const applyVrLightIntensitiesImmediate = (): void => {
    hemiLight.intensity = VR_BASE_HEMI_INTENSITY * themeLightIntensityScale;
    keyDirLight.intensity = VR_BASE_KEY_DIR_INTENSITY * themeLightIntensityScale;
    cyanFillLight.intensity = VR_BASE_FILL_DIR_INTENSITY * themeLightIntensityScale;
    terminalPointLight.intensity =
      (bossReactorMode ? 1.9 : 1.4) * themeLightIntensityScale;
  };

  const setBossReactorMode = (enabled: boolean): void => {
    if (isDisposed) return;
    bossReactorMode = Boolean(enabled);
    if (bossReactorMode) {
      // 最深部リアクター（溶鉱炉・緊急警報モード）：新規ライト増設 0、既存ライト＆マテリアル発光色のみ切替
      colorThemeAccent.setHex(0xff3b1f);
      colorStandbyCyan.setHex(0xff5a1f);
      colorStandbyRing.setHex(0xff7824);
      colorStandbyParticle.setHex(0xffa04a);
      colorRibPulseBright.setHex(0xffc066);
      themeLightIntensityScale = 0.94;
      hemiLight.color.setHex(0xffccb8);
      hemiLight.groundColor.setHex(0x6b2218);
      keyDirLight.color.setHex(0xffe0c2);
      cyanFillLight.color.setHex(0xff4d24);
    } else {
      // 通常模擬戦・練習室・退室時は 100% 元の青白クリーン SF ラボへ完全復元
      colorThemeAccent.setHex(0x28e5ff);
      colorStandbyCyan.setHex(0x28e5ff);
      colorStandbyRing.setHex(0x3beeff);
      colorStandbyParticle.setHex(0x7ef4ff);
      colorRibPulseBright.setHex(0xa8fcff);
      themeLightIntensityScale = 1.0;
      hemiLight.color.setHex(0xf8fcff);
      hemiLight.groundColor.setHex(0xb2d0e6);
      keyDirLight.color.setHex(0xffffff);
      cyanFillLight.color.setHex(0xc4f2ff);
    }
    applyVrLightIntensitiesImmediate();
    applyStandbyVisualState();
  };

  const setThemeOverride = (override: VrStageThemeOverride | null): void => {
    if (isDisposed) return;
    if (override === null) {
      setBossReactorMode(false);
      return;
    } else {
      if (typeof override.accentColorHex === 'number') {
        colorThemeAccent.setHex(override.accentColorHex);
        colorStandbyCyan.setHex(override.accentColorHex);
        colorStandbyRing.setHex(override.accentColorHex);
      }
      if (
        typeof override.lightIntensityScale === 'number' &&
        Number.isFinite(override.lightIntensityScale) &&
        override.lightIntensityScale > 0
      ) {
        themeLightIntensityScale = override.lightIntensityScale;
      }
    }
    cyanFillLight.color.setHex(0xc4f2ff).lerp(colorThemeAccent, 0.28);
    applyVrLightIntensitiesImmediate();
    applyStandbyVisualState();
  };

  const setTutorialVisualState = (
    state: VrStageTutorialVisualState | null,
  ): void => {
    if (isDisposed) return;
    if (!state || state.mode === 'hidden') {
      tutorialVisualMode = 'hidden';
      tutorialMoveGroup.visible = false;
      tutorialTerminalGroup.visible = false;
      tutorialDroneGroup.visible = false;
      return;
    }

    tutorialVisualMode = state.mode;
    tutorialMoveGroup.visible = state.mode === 'move_target';
    tutorialTerminalGroup.visible = state.mode === 'terminal_target';
    tutorialDroneGroup.visible = state.mode === 'inversion_drone';

    if (state.mode === 'move_target') {
      tutorialMoveRadiusM = Math.max(0.8, state.moveTargetRadiusM);
      tutorialMoveGroup.position.set(
        state.moveTargetX,
        VR_STAGE_CONFIG.floorY,
        state.moveTargetZ,
      );
      tutMoveOuterRing.scale.set(tutorialMoveRadiusM, 1, tutorialMoveRadiusM);
      tutMoveInnerDisc.scale.set(tutorialMoveRadiusM, 1, tutorialMoveRadiusM);
    } else if (state.mode === 'terminal_target') {
      tutorialTerminalProgress01 = Math.max(0, Math.min(1, state.terminalProgress01));
      tutorialTerminalRestored = state.terminalRestored;
      tutorialTerminalGroup.position.set(
        state.terminalX,
        VR_STAGE_CONFIG.floorY,
        state.terminalZ,
      );
    } else if (state.mode === 'inversion_drone') {
      tutorialDroneBaseY = state.droneY;
      tutorialDroneCharging01 = Math.max(0, Math.min(1, state.droneCharging01));
      tutorialDroneInWindow = state.droneInReversalWindow;
      tutorialDroneGroup.position.set(state.droneX, state.droneY, state.droneZ);
      tutorialDroneGroup.rotation.y = state.droneYaw;
    }
  };

  const disposeCyberStageIfMounted = (): void => {
    if (cyberTakeshibaStage !== null) {
      cyberTakeshibaStage.dispose();
      cyberTakeshibaStage = null;
    }
  };

  const setStageEnvironment = (stageId: VrStageId): void => {
    if (isDisposed) return;
    if (stageId === 'sector02_cyber_takeshiba') {
      activeEnvironmentId = 'sector02_cyber_takeshiba';
      if (bossReactorMode) {
        setBossReactorMode(false);
      }
      setTutorialVisualState(null);
      root.visible = false;
      for (let i = 0; i < vrLights.length; i += 1) {
        vrLights[i].visible = false;
      }
      if (cyberTakeshibaStage === null) {
        cyberTakeshibaStage = createVrCyberTakeshibaStage(
          stageContainer,
          maxAnisotropy,
        );
      }
      cyberTakeshibaStage.setActive(isActive);
      return;
    }

    activeEnvironmentId = 'sector01_lab';
    disposeCyberStageIfMounted();
    root.visible = isActive;
    for (let i = 0; i < vrLights.length; i += 1) {
      vrLights[i].visible = isActive;
    }
    if (isActive) {
      applyVrLightIntensitiesImmediate();
    }
  };

  const getActiveEnvironmentId = (): VrArenaEnvironmentId => activeEnvironmentId;

  const syncBoostPadStates = (states: readonly VrBoostPadRuntimeState[]): void => {
    if (isDisposed || cyberTakeshibaStage === null) return;
    cyberTakeshibaStage.syncBoostPadStates(states);
  };

  const syncDestructibleStates = (
    states: readonly VrDestructibleRuntimeState[],
  ): void => {
    if (isDisposed || cyberTakeshibaStage === null) return;
    cyberTakeshibaStage.syncDestructibleStates(states);
  };

  const spawnDestructionDebris = (
    x: number,
    y: number,
    z: number,
    count: number,
    accentHex: number,
  ): void => {
    if (isDisposed || cyberTakeshibaStage === null) return;
    cyberTakeshibaStage.spawnDestructionDebris(x, y, z, count, accentHex);
  };

  const setActive = (active: boolean): void => {
    if (isDisposed) return;
    isActive = active;
    stageContainer.visible = active;
    if (active) {
      if (activeEnvironmentId === 'sector02_cyber_takeshiba') {
        root.visible = false;
        for (let i = 0; i < vrLights.length; i += 1) {
          vrLights[i].visible = false;
        }
        if (cyberTakeshibaStage === null) {
          cyberTakeshibaStage = createVrCyberTakeshibaStage(
            stageContainer,
            maxAnisotropy,
          );
        }
        cyberTakeshibaStage.setActive(true);
      } else {
        root.visible = true;
        for (let i = 0; i < vrLights.length; i += 1) {
          vrLights[i].visible = true;
        }
        // 入室 0 フレーム目から即座に照明＆ワールド行列を確定（補間ゼロ）
        applyVrLightIntensitiesImmediate();
      }
      stageContainer.updateMatrixWorld(true);
    } else {
      root.visible = false;
      for (let i = 0; i < vrLights.length; i += 1) {
        vrLights[i].visible = false;
      }
      disposeCyberStageIfMounted();
      activeEnvironmentId = 'sector01_lab';
      setTutorialVisualState(null);
      if (bossReactorMode) {
        setBossReactorMode(false);
      }
    }
  };

  const resetStageRun = (): void => {
    if (isDisposed) return;
    if (activeEnvironmentId === 'sector02_cyber_takeshiba') {
      cyberTakeshibaStage?.resetStageRun();
      return;
    }
    terminalActivated = false;
    activationBlend = 0;
    celebrationPulseAge = -1;
    setTutorialVisualState(null);
    applyStandbyVisualState();
  };

  const triggerTerminalActivated = (): void => {
    if (isDisposed || activeEnvironmentId === 'sector02_cyber_takeshiba') return;
    terminalActivated = true;
    celebrationPulseAge = 0;
    pulseRing0.visible = true;
    pulseRing1.visible = true;
    pulseRing0.scale.set(1, 1, 1);
    pulseRing1.scale.set(1, 1, 1);
    pulseRingMat0.opacity = 0.92;
    pulseRingMat1.opacity = 0.85;
  };

  const isTerminalActivated = (): boolean => terminalActivated;

  const isPlayerNearTerminal = (
    px: number,
    pz: number,
  ): { near: boolean; distM: number } => {
    if (activeEnvironmentId === 'sector02_cyber_takeshiba') {
      return { near: false, distM: Infinity };
    }
    const dx = px - VR_STAGE_CONFIG.terminalPos.x;
    const dz = pz - VR_STAGE_CONFIG.terminalPos.z;
    const distM = Math.hypot(dx, dz);
    return {
      near: distM <= VR_STAGE_CONFIG.terminalInteractRadiusM,
      distM,
    };
  };

  const update = (dt: number, camera: THREE.Camera): void => {
    if (isDisposed || !isActive) return;
    if (activeEnvironmentId === 'sector02_cyber_takeshiba') {
      cyberTakeshibaStage?.update(dt);
      return;
    }
    const safeDt = dt > 0 ? (dt < 0.1 ? dt : 0.1) : 0;
    if (safeDt <= 0) return;

    elapsedSec += safeDt;

    // 端末起動時の色・回転加速ブレンド
    const targetBlend = terminalActivated ? 1 : 0;
    if (activationBlend !== targetBlend) {
      const rate = terminalActivated ? 2.6 : 4.5;
      if (activationBlend < targetBlend) {
        activationBlend = Math.min(1, activationBlend + safeDt * rate);
      } else {
        activationBlend = Math.max(0, activationBlend - safeDt * rate);
      }
    }

    const speedMult = 1.0 + activationBlend * 2.75;
    ringPhaseSec += safeDt * speedMult;

    // 1. 中央エネルギーコア＆多重ホログラムリング回転
    const coreBobY = 2.28 + Math.sin(elapsedSec * (2.2 + activationBlend * 2.0)) * 0.11;
    coreCrystalMesh.position.y = coreBobY;
    coreCrystalMesh.rotation.y = ringPhaseSec * 1.15;
    coreCrystalMesh.rotation.x = Math.sin(ringPhaseSec * 0.7) * 0.28;

    holoRingInner.position.y = coreBobY;
    holoRingInner.rotation.set(
      0.52 + Math.sin(ringPhaseSec * 0.8) * 0.16,
      ringPhaseSec * 1.45,
      ringPhaseSec * 0.55,
    );

    holoRingMid.position.y = coreBobY;
    holoRingMid.rotation.set(
      -0.68 + Math.cos(ringPhaseSec * 0.65) * 0.18,
      -ringPhaseSec * 1.05,
      0.35 + ringPhaseSec * 0.42,
    );

    holoRingOuter.position.y = coreBobY;
    holoRingOuter.rotation.set(
      1.18 + Math.sin(ringPhaseSec * 0.5) * 0.12,
      ringPhaseSec * 0.72,
      -ringPhaseSec * 0.36,
    );

    // 待機シアン（ボス戦時は灼熱オレンジ×深紅） -> 端末起動時エメラルド＆ゴールド輝きへ滑らかに遷移
    const clearShimmer = 0.5 + 0.5 * Math.sin(elapsedSec * 5.2);
    scratchColorA.copy(colorClearEmerald).lerp(colorClearGold, clearShimmer * 0.48);

    scratchColorB.copy(colorStandbyCyan).lerp(scratchColorA, activationBlend);
    terminalCoreMat.emissive.copy(scratchColorB);
    terminalCoreMat.emissiveIntensity =
      (bossReactorMode ? 1.8 : 1.45) +
      activationBlend * 1.25 +
      Math.sin(elapsedSec * (bossReactorMode ? 5.2 : 3.8)) * 0.24;

    terminalRingMat.color
      .copy(colorStandbyRing)
      .lerp(scratchColorA, activationBlend);
    terminalRingMat.opacity = 0.8 + activationBlend * 0.16;

    terminalAuraMat.color.copy(scratchColorB);
    terminalAuraMat.opacity =
      0.46 + 0.18 * Math.sin(elapsedSec * 2.8) + activationBlend * 0.22;

    pillarBeamMat.color.copy(scratchColorB);
    pillarBeamMat.opacity =
      (bossReactorMode ? 0.15 : 0.105) +
      0.03 * Math.sin(elapsedSec * (bossReactorMode ? 3.8 : 2.1)) +
      activationBlend * 0.095;

    terminalPointLight.color.copy(scratchColorB);
    terminalPointLight.intensity =
      ((bossReactorMode ? 1.85 : 1.38) +
        activationBlend * 1.35 +
        Math.sin(elapsedSec * (bossReactorMode ? 5.4 : 4.0)) * 0.22) *
      themeLightIntensityScale;

    if (bossReactorMode) {
      // 床中央グリッド：最深部灼熱炉心の脈動演出（深紅 <-> 灼熱オレンジ <-> 緊急橙）
      const furnaceWave = 0.5 + 0.5 * Math.sin(elapsedSec * 3.8);
      const alarmDoublePulse = Math.pow(0.5 + 0.5 * Math.sin(elapsedSec * 7.6), 2);
      floorHoloGridMat.color
        .copy(colorReactorCrimson)
        .lerp(colorReactorOrange, furnaceWave * 0.72)
        .lerp(colorReactorHotCore, alarmDoublePulse * 0.34);
      floorHoloGridMat.opacity = 0.62 + 0.24 * furnaceWave + 0.08 * alarmDoublePulse;
    } else {
      floorHoloGridMat.color.copy(colorStandbyRing);
      floorHoloGridMat.opacity = 0.52 + 0.1 * Math.sin(elapsedSec * 1.8);
    }

    // 1b. 斜めSFピラーのエネルギーリブ明滅アニメーション（ボス戦時は緊急警報パルス）
    const ribPulse = 0.5 + 0.5 * Math.sin(elapsedSec * (bossReactorMode ? 4.4 : 2.1));
    ribEnergyMat.color
      .copy(colorThemeAccent)
      .lerp(colorRibPulseBright, ribPulse * (bossReactorMode ? 0.62 : 0.48));

    // 1c. 正面奥・中央コントロールゲート垂直エネルギーコアの脈動＆リング回転
    northCoreInnerMat.opacity = 0.78 + 0.16 * Math.sin(elapsedSec * (bossReactorMode ? 5.2 : 3.4));
    northCoreOuterMat.opacity =
      (bossReactorMode ? 0.38 : 0.28) +
      0.14 * Math.sin(elapsedSec * (bossReactorMode ? 4.2 : 2.3) + 0.8);
    const coreScaleXZ = 1.0 + (bossReactorMode ? 0.11 : 0.06) * Math.sin(elapsedSec * (bossReactorMode ? 4.4 : 2.8));
    northCoreOuterMesh.scale.set(coreScaleXZ, 1, coreScaleXZ);
    for (let rIdx = 0; rIdx < northCoreRings.length; rIdx += 1) {
      const ring = northCoreRings[rIdx];
      const dir = rIdx % 2 === 0 ? 1 : -1;
      ring.rotation.z = elapsedSec * (bossReactorMode ? 1.15 : 0.65 + rIdx * 0.18) * dir;
      ring.rotation.x = Math.PI * 0.5 + Math.sin(elapsedSec * 1.2 + rIdx) * 0.16;
    }

    // 2. スタートパッド回転リング
    startInnerSpinMesh.rotation.y = elapsedSec * (bossReactorMode ? 0.95 : 0.55);
    startPadGlowMat.opacity = 0.64 + 0.14 * Math.sin(elapsedSec * (bossReactorMode ? 4.4 : 2.6));

    // 3. クリア祝賀パルス波の拡大演出
    if (celebrationPulseAge >= 0) {
      celebrationPulseAge += safeDt;
      const t0 = celebrationPulseAge / PULSE_DURATION_SEC;
      if (t0 < 1) {
        const ease0 = 1 - (1 - t0) * (1 - t0);
        const radius0 = 1.0 + ease0 * 21.5;
        pulseRing0.visible = true;
        pulseRing0.scale.set(radius0, 1, radius0);
        pulseRingMat0.opacity = (1 - t0) * 0.92;
      } else {
        pulseRing0.visible = false;
        pulseRingMat0.opacity = 0;
      }

      const t1 = (celebrationPulseAge - 0.24) / PULSE_DURATION_SEC;
      if (t1 > 0 && t1 < 1) {
        const ease1 = 1 - (1 - t1) * (1 - t1);
        const radius1 = 1.0 + ease1 * 19.0;
        pulseRing1.visible = true;
        pulseRing1.scale.set(radius1, 1, radius1);
        pulseRingMat1.opacity = (1 - t1) * 0.84;
      } else if (t1 >= 1) {
        pulseRing1.visible = false;
        pulseRingMat1.opacity = 0;
        celebrationPulseAge = -1;
      }
    }

    // 4. 浮遊ホロモニター群の緩やかな上下フローティング（ゼロアロケーション）
    for (let i = 0; i < monitorSpecs.length; i += 1) {
      const spec = monitorSpecs[i];
      const bobY = spec.baseY + Math.sin(elapsedSec * 1.15 + spec.phase) * 0.09;
      scratchObj.position.set(spec.x, bobY, spec.z);
      scratchObj.rotation.set(spec.tiltX, spec.rotY, 0, 'YXZ');
      scratchObj.scale.set(spec.scaleX, spec.scaleY, 1);
      scratchObj.updateMatrix();
      monitorScreenInst.setMatrixAt(i, scratchObj.matrix);
      monitorFrameInst.setMatrixAt(i, scratchObj.matrix);
    }
    monitorScreenInst.instanceMatrix.needsUpdate = true;
    monitorFrameInst.instanceMatrix.needsUpdate = true;

    // 4b. チュートリアル 3D ガイドオブジェクトのライブ演出（非表示時は完全スキップ）
    if (tutorialVisualMode === 'move_target') {
      tutMoveRingMat.opacity = 0.72 + 0.22 * Math.sin(elapsedSec * 4.5);
      tutMoveBeaconMat.opacity = 0.18 + 0.08 * Math.sin(elapsedSec * 3.2);
      for (let i = 0; i < tutMoveRiseRings.length; i += 1) {
        const phase = (elapsedSec * 0.72 + i / tutMoveRiseRings.length) % 1;
        const rMesh = tutMoveRiseRings[i];
        rMesh.position.y = 0.18 + phase * 4.2;
        const rScale = (1.15 - phase * 0.45) * (tutorialMoveRadiusM * 0.52);
        rMesh.scale.set(rScale, rScale, 1);
      }
    } else if (tutorialVisualMode === 'terminal_target') {
      const blend = tutorialTerminalRestored ? 1.0 : tutorialTerminalProgress01;
      scratchColorA.copy(colorTutorialOffline).lerp(colorTutorialOnline, blend);
      tutTermCoreMat.emissive.copy(scratchColorA);
      tutTermCoreMat.emissiveIntensity =
        1.25 + blend * 1.3 + Math.sin(elapsedSec * 5.0) * 0.25;
      tutTermHoloMat.color.copy(scratchColorA);
      tutTermBeaconMat.color.copy(scratchColorA);
      tutTermCoreMesh.position.y = 1.62 + Math.sin(elapsedSec * 3.4) * 0.08;
      tutTermCoreMesh.rotation.y = elapsedSec * (1.2 + blend * 3.0);
      tutTermHoloRing.position.y = tutTermCoreMesh.position.y;
      tutTermHoloRing.rotation.set(
        0.55 + Math.sin(elapsedSec * 1.6) * 0.25,
        elapsedSec * (1.8 + blend * 2.5),
        0,
      );
      const gaugeScale = 0.8 + blend * 0.45;
      tutTermHoloRing.scale.set(gaugeScale, gaugeScale, gaugeScale);
    } else if (tutorialVisualMode === 'inversion_drone') {
      tutorialDroneGroup.position.y =
        tutorialDroneBaseY + Math.sin(elapsedSec * 3.0) * 0.14;
      tutDroneRing.rotation.x = Math.PI * 0.4 + Math.sin(elapsedSec * 2.4) * 0.3;
      tutDroneRing.rotation.y = elapsedSec * (2.2 + tutorialDroneCharging01 * 4.0);
      if (tutorialDroneInWindow) {
        tutDroneVisorMat.color.copy(colorTutorialFlash);
        tutDroneHaloMat.color.copy(colorTutorialFlash);
        tutDroneHaloMat.opacity = 0.96;
        const s = 1.25 + Math.sin(elapsedSec * 24.0) * 0.12;
        tutDroneRing.scale.set(s, s, s);
      } else {
        tutDroneVisorMat.color.copy(colorTutorialOffline);
        tutDroneHaloMat.color.copy(colorTutorialOffline);
        tutDroneHaloMat.opacity = 0.55 + tutorialDroneCharging01 * 0.38;
        const s = 0.95 + tutorialDroneCharging01 * 0.35;
        tutDroneRing.scale.set(s, s, s);
      }
    }

    // 5. 光の浮遊粒子 32 個（カメラ向きビルボード更新・ゼロアロケーション）
    particleMat.color
      .copy(colorStandbyParticle)
      .lerp(colorClearParticle, activationBlend);

    const riseMult = 1.0 + activationBlend * 0.55;
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const p = particleSpecs[i];
      const spanY = p.yMax - p.yMin;
      const cycle =
        (p.initialPhase + (elapsedSec * p.riseSpeed * riseMult) / spanY) % 1;
      const py = p.yMin + cycle * spanY;
      const angle = p.baseAngle + elapsedSec * p.angularSpeed;
      const radialSway = Math.sin(elapsedSec * p.swayFreq + i) * p.swayAmp;
      const r = p.radius + radialSway;

      // 上下端で自然にフェードイン／フェードアウトするようスケール調整
      const edgeFade =
        cycle < 0.14
          ? cycle / 0.14
          : cycle > 0.84
            ? (1 - cycle) / 0.16
            : 1.0;
      const pulseScale = 0.88 + 0.16 * Math.sin(elapsedSec * 2.4 + i * 1.3);
      const s = p.baseScale * edgeFade * pulseScale;

      scratchObj.position.set(Math.sin(angle) * r, py, Math.cos(angle) * r);
      scratchObj.quaternion.copy(camera.quaternion);
      scratchObj.scale.set(s, s, s);
      scratchObj.updateMatrix();
      particleInst.setMatrixAt(i, scratchObj.matrix);
    }
    particleInst.instanceMatrix.needsUpdate = true;
  };

  const dispose = (): void => {
    if (isDisposed) return;
    isDisposed = true;
    isActive = false;

    disposeCyberStageIfMounted();

    for (let i = 0; i < vrLights.length; i += 1) {
      vrLights[i].visible = false;
    }

    removeGroundProvider();
    scene.remove(stageContainer);

    for (let i = 0; i < disposableGeometries.length; i += 1) {
      disposableGeometries[i].dispose();
    }
    disposableGeometries.length = 0;

    for (let i = 0; i < disposableMaterials.length; i += 1) {
      disposableMaterials[i].dispose();
    }
    disposableMaterials.length = 0;

    if (envTarget) {
      releaseVrLabEnvTarget(renderer);
    }
  };

  return {
    root: stageContainer,
    get collisionWorld() {
      return activeEnvironmentId === 'sector02_cyber_takeshiba' &&
        cyberTakeshibaStage !== null
        ? cyberTakeshibaStage.collisionWorld
        : collisionWorld;
    },
    get envMap() {
      return envMap;
    },
    ensureEnvironmentReady,
    setStageEnvironment,
    getActiveEnvironmentId,
    syncBoostPadStates,
    syncDestructibleStates,
    spawnDestructionDebris,
    setActive,
    resetStageRun,
    setBossReactorMode,
    setThemeOverride,
    setTutorialVisualState,
    triggerTerminalActivated,
    isTerminalActivated,
    isPlayerNearTerminal,
    update,
    dispose,
  };
}
