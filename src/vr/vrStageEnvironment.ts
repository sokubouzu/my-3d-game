import * as THREE from 'three';
import { CollisionWorld } from '../world/collisionWorld';
import { mergeSimpleGeometries } from '../world/infraGeometry';
import { getOrCreateVrPbrTextures } from './vrPbrTextures';
import { VR_STAGE_CONFIG } from './vrTypes';

/**
 * PHASE 7-ZF1: ZERO FRONTIER 独立 VR クリーン SF 試験室環境モジュール。
 * - 白×シアンの角丸八角形 50m×50m（高さ 14.2m）クリーン SF 試験アリーナを構築する。
 * - PMREMGenerator による専用環境反射マップをモジュール単位で参照カウントキャッシュし、
 *   10往復以上の入退場や dispose→再生成でも WebGLRenderTarget を一切リークさせない。
 * - 街側とは完全に独立した CollisionWorld・VR専用ライティング・InstancedMesh ビルボード粒子
 *   （32個・毎フレームゼロアロケーション）を備える。
 */

export interface VrStageEnvironmentHandle {
  readonly root: THREE.Group;
  readonly collisionWorld: CollisionWorld;
  readonly envMap: THREE.Texture | null;
  readonly setActive: (active: boolean) => void;
  readonly resetStageRun: () => void;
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
const GALLERY_INNER_APOTHEM = 20.55;
const CONSOLE_RING_RADIUS = 20.4;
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
 * 斜め角度のついた近未来構造リブ柱（ベベル付き ExtrudeGeometry）。
 * ローカル空間で X=壁接線幅, Y=高さ(0..14.2m), -Z=アリーナ内向き張り出し になるよう整形する。
 */
function buildAngledRibGeometry(): THREE.BufferGeometry {
  const ceilingH = VR_STAGE_CONFIG.ceilingHeightM;
  const galleryH = VR_STAGE_CONFIG.galleryHeightM;

  // 2D 断面（X_shape = 壁面からの内向き張り出し m, Y_shape = 高さ m）
  const shape = new THREE.Shape();
  shape.moveTo(0.0, 0.0);
  shape.lineTo(1.18, 0.0);
  shape.lineTo(1.18, 0.95);
  shape.lineTo(0.88, 2.35);
  shape.lineTo(1.38, galleryH - 0.55);
  shape.lineTo(1.12, galleryH + 0.15);
  shape.lineTo(0.95, galleryH + 1.25);
  shape.lineTo(2.45, ceilingH - 1.15);
  shape.lineTo(3.45, ceilingH);
  shape.lineTo(0.0, ceilingH);
  shape.closePath();

  const extrudeWidth = 0.66;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeWidth,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.055,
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
 * リブ柱の斜め内面に沿う凹部シアン LED スリット発光ストリップ（3.5cm 前方分離で Z ファイティングゼロ）。
 */
function buildRibLedSlitGeometry(): THREE.BufferGeometry {
  const ceilingH = VR_STAGE_CONFIG.ceilingHeightM;
  const galleryH = VR_STAGE_CONFIG.galleryHeightM;

  // 3 区間の斜めセグメントを 1 本の軽量ジオメトリへ結合
  const segments: Array<readonly [number, number, number, number]> = [
    [1.14, 0.45, 0.96, 2.35],
    [0.96, 2.35, 1.44, galleryH - 0.55],
    [1.06, galleryH + 1.35, 2.54, ceilingH - 1.15],
  ];

  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const [in0, y0, in1, y1] = segments[i];
    const dz = -(in1 - in0);
    const dy = y1 - y0;
    const len = Math.hypot(dz, dy);
    const midZ = -0.5 * (in0 + in1) - 0.035; // 3.5cm 内側へ浮かせて Z-fighting を防止
    const midY = 0.5 * (y0 + y1);
    const pitchX = Math.atan2(dz, dy);

    const bar = new THREE.BoxGeometry(0.11, len, 0.045);
    bar.rotateX(pitchX);
    bar.translate(0, midY, midZ);
    parts.push(bar);
  }

  return mergeSimpleGeometries(parts, true);
}

/**
 * 中央ホログラムグリッド＆多重外周サークル＆スタートパッド導線（Y = 0.026m）。
 */
function buildFloorHologramGridGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const y = 0.026;

  // 3 重の精密外周サークル（r = 5.4m, 9.8m, 14.8m）
  const ringSpecs: ReadonlyArray<readonly [number, number, number]> = [
    [5.34, 5.46, 64],
    [9.72, 9.88, 72],
    [14.70, 14.90, 80],
    [18.85, 18.98, 64],
  ];
  for (let i = 0; i < ringSpecs.length; i += 1) {
    const [rIn, rOut, segs] = ringSpecs[i];
    const ring = new THREE.RingGeometry(rIn, rOut, segs);
    ring.rotateX(-Math.PI * 0.5);
    ring.translate(0, y, 0);
    parts.push(ring);
  }

  // 8 方向の放射状レーザーライン（r = 3.8m .. 18.8m）
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const lineLen = 14.8;
    const midR = 11.3;
    const spoke = new THREE.PlaneGeometry(0.08, lineLen);
    spoke.rotateX(-Math.PI * 0.5);
    spoke.rotateY(theta);
    spoke.translate(Math.sin(theta) * midR, y, Math.cos(theta) * midR);
    parts.push(spoke);
  }

  // 中央エリアのクロスグリッド線（細かい SF 計測格子）
  const gridOffsets = [-8.0, -4.0, 4.0, 8.0];
  for (let i = 0; i < gridOffsets.length; i += 1) {
    const offset = gridOffsets[i];
    const span = 18.0;
    const lineX = new THREE.PlaneGeometry(span, 0.045);
    lineX.rotateX(-Math.PI * 0.5);
    lineX.translate(0, y, offset);
    parts.push(lineX);

    const lineZ = new THREE.PlaneGeometry(0.045, span);
    lineZ.rotateX(-Math.PI * 0.5);
    lineZ.translate(offset, y, 0);
    parts.push(lineZ);
  }

  // スタートパッド (z=16.5) から中央端末 (z=0) へ導くシェブロン矢印列
  for (let k = 0; k < 5; k += 1) {
    const cz = 12.8 - k * 2.15;
    const wingLen = 0.92;
    const wingW = 0.11;
    const leftWing = new THREE.PlaneGeometry(wingW, wingLen);
    leftWing.rotateX(-Math.PI * 0.5);
    leftWing.rotateY(Math.PI * 0.25);
    leftWing.translate(-0.34, y + 0.004, cz);
    parts.push(leftWing);

    const rightWing = new THREE.PlaneGeometry(wingW, wingLen);
    rightWing.rotateX(-Math.PI * 0.5);
    rightWing.rotateY(-Math.PI * 0.25);
    rightWing.translate(0.34, y + 0.004, cz);
    parts.push(rightWing);
  }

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
  const envTarget = acquireVrLabEnvTarget(renderer);
  const envMap: THREE.Texture | null = envTarget ? envTarget.texture : null;

  const root = new THREE.Group();
  root.name = VR_STAGE_CONFIG.rootName;
  root.visible = false;
  scene.add(root);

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
  // 2. VR 専用ライティング（root 配下・すべて castShadow = false）
  // =========================================================================
  const vrLights: THREE.Light[] = [];

  const hemiLight = new THREE.HemisphereLight(0xf3f9ff, 0x8bb6d4, 0.92);
  hemiLight.position.set(0, VR_STAGE_CONFIG.ceilingHeightM, 0);
  hemiLight.visible = false;
  root.add(hemiLight);
  vrLights.push(hemiLight);

  const keyDirLight = new THREE.DirectionalLight(0xfcffff, 1.04);
  keyDirLight.position.set(9.5, VR_STAGE_CONFIG.ceilingHeightM, 11.5);
  keyDirLight.castShadow = false;
  keyDirLight.visible = false;
  root.add(keyDirLight);
  vrLights.push(keyDirLight);

  const cyanFillLight = new THREE.DirectionalLight(0x74e8ff, 0.42);
  cyanFillLight.position.set(-11.5, 7.6, -9.5);
  cyanFillLight.castShadow = false;
  cyanFillLight.visible = false;
  root.add(cyanFillLight);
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
  // 3. 共有 PBR マテリアル群（全 StandardMaterial に vrPbrTextures 付与・ベタ塗りゼロ）
  // =========================================================================
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.cleanFloorMap,
      roughnessMap: textures.cleanFloorRoughnessMap,
      bumpMap: textures.cleanFloorBumpMap,
      emissiveMap: textures.cleanFloorEmissiveMap,
      emissive: new THREE.Color(0x3ad8ff),
      emissiveIntensity: 0.28,
      roughness: 0.34,
      metalness: 0.14,
      bumpScale: 0.014,
      envMapIntensity: 1.05,
    }),
  );

  const labWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.labWallMap,
      roughnessMap: textures.labWallRoughnessMap,
      bumpMap: textures.labWallBumpMap,
      emissiveMap: textures.labWallEmissiveMap,
      emissive: new THREE.Color(0x2cd6ff),
      emissiveIntensity: 0.34,
      roughness: 0.42,
      metalness: 0.18,
      bumpScale: 0.018,
      envMapIntensity: 0.92,
    }),
  );

  const pearlPanelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf7fbff,
      map: textures.pearlPanelMap,
      roughnessMap: textures.pearlPanelRoughnessMap,
      bumpMap: textures.pearlPanelBumpMap,
      emissiveMap: textures.pearlPanelEmissiveMap,
      emissive: new THREE.Color(0x34d8ff),
      emissiveIntensity: 0.18,
      roughness: 0.30,
      metalness: 0.22,
      bumpScale: 0.012,
      envMapIntensity: 1.0,
    }),
  );

  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8ea8be,
      map: textures.pearlPanelMap,
      roughnessMap: textures.pearlPanelRoughnessMap,
      bumpMap: textures.pearlPanelBumpMap,
      emissive: new THREE.Color(0x163c54),
      emissiveIntensity: 0.12,
      roughness: 0.34,
      metalness: 0.48,
      bumpScale: 0.01,
      envMapIntensity: 1.08,
    }),
  );

  const skylightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.pearlPanelMap,
      emissive: new THREE.Color(0xf2fbff),
      emissiveIntensity: 1.38,
      roughness: 0.18,
      metalness: 0.05,
      envMapIntensity: 0.85,
    }),
  );

  const galleryGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9cecff,
      emissive: new THREE.Color(0x1db8e8),
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.14,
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

  const cyanLedMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x35e8ff,
    }),
  );

  const floorHoloGridMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x3cecff,
      transparent: true,
      opacity: 0.54,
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
  // 4. 光沢 PBR 床パネル + 中央ホログラムグリッド＆多重サークル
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

  const floorHoloGridGeo = trackGeo(buildFloorHologramGridGeometry());
  const floorHoloGridMesh = new THREE.Mesh(floorHoloGridGeo, floorHoloGridMat);
  floorHoloGridMesh.name = 'VrStageFloorHoloGrid';
  floorHoloGridMesh.castShadow = false;
  floorHoloGridMesh.receiveShadow = false;
  root.add(floorHoloGridMesh);

  // =========================================================================
  // 5. 八角形外周壁・建築トリム・2階観測ギャラリー・天井スカイライト
  // =========================================================================
  const wallGeos: THREE.BufferGeometry[] = [];
  const trimPearlGeos: THREE.BufferGeometry[] = [];
  const trimMetalGeos: THREE.BufferGeometry[] = [];
  const wallLedGeos: THREE.BufferGeometry[] = [];
  const galleryGlassGeos: THREE.BufferGeometry[] = [];
  const skylightGeos: THREE.BufferGeometry[] = [];

  const ceilingH = VR_STAGE_CONFIG.ceilingHeightM;
  const galleryH = VR_STAGE_CONFIG.galleryHeightM;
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

    // 巾木ベースカーブ（床から浮かないよう Y=0..0.34, 内向き r=23.22m）
    const curbR = INNER_WALL_APOTHEM - 0.18;
    const curb = new THREE.BoxGeometry(OCTAGON_SIDE_WIDTH + 0.2, 0.34, 0.36);
    scaleGeometryUv(curb, 4.0, 0.35);
    transformAndCollect(curb, nx * curbR, 0.17, nz * curbR, theta);
    trimPearlGeos.push(curb);

    // 巾木上部シアンLEDライン（Zファイティング回避で 0.04m 前方）
    const lowLedR = INNER_WALL_APOTHEM - 0.38;
    const lowLed = new THREE.BoxGeometry(OCTAGON_SIDE_WIDTH - 0.8, 0.06, 0.04);
    transformAndCollect(lowLed, nx * lowLedR, 0.38, nz * lowLedR, theta);
    wallLedGeos.push(lowLed);

    // 2階観測ギャラリー歩行デッキ（Y = 5.95..6.40m, r = 20.55..23.40m）
    const galDepth = INNER_WALL_APOTHEM - GALLERY_INNER_APOTHEM;
    const galCenterR = GALLERY_INNER_APOTHEM + galDepth * 0.5;
    const galSlab = new THREE.BoxGeometry(
      OCTAGON_SIDE_WIDTH + 0.35,
      0.44,
      galDepth,
    );
    scaleGeometryUv(galSlab, 3.6, 0.9);
    transformAndCollect(
      galSlab,
      nx * galCenterR,
      galleryH - 0.22,
      nz * galCenterR,
      theta,
    );
    trimPearlGeos.push(galSlab);

    // 2階ギャラリー下面のシアン間接照明ライン
    const galLedR = GALLERY_INNER_APOTHEM + 0.12;
    const galLed = new THREE.BoxGeometry(galleryInnerWidth - 0.5, 0.07, 0.05);
    transformAndCollect(
      galLed,
      nx * galLedR,
      galleryH - 0.46,
      nz * galLedR,
      theta,
    );
    wallLedGeos.push(galLed);

    // 2階観測ギャラリー半透明ガラス手すり（Y = 6.42..7.56m）
    const glassR = GALLERY_INNER_APOTHEM + 0.14;
    const glassPanel = new THREE.PlaneGeometry(galleryInnerWidth - 0.12, 1.12);
    transformAndCollect(
      glassPanel,
      nx * glassR,
      galleryH + 0.58,
      nz * glassR,
      theta + Math.PI,
    );
    galleryGlassGeos.push(glassPanel);

    // 2階ガラス手すり上部金属ハンドレール＆下部レール
    const topRail = new THREE.BoxGeometry(galleryInnerWidth + 0.18, 0.075, 0.09);
    scaleGeometryUv(topRail, 4.0, 0.2);
    transformAndCollect(
      topRail,
      nx * glassR,
      galleryH + 1.16,
      nz * glassR,
      theta,
    );
    trimMetalGeos.push(topRail);

    const botRail = new THREE.BoxGeometry(galleryInnerWidth + 0.18, 0.08, 0.11);
    scaleGeometryUv(botRail, 4.0, 0.2);
    transformAndCollect(
      botRail,
      nx * glassR,
      galleryH + 0.04,
      nz * glassR,
      theta,
    );
    trimMetalGeos.push(botRail);

    // ガラス手すり支柱スタンション（1辺あたり5本）
    for (let s = -2; s <= 2; s += 1) {
      const along = s * (galleryInnerWidth * 0.22);
      const post = new THREE.BoxGeometry(0.075, 1.14, 0.09);
      transformAndCollect(
        post,
        nx * glassR + tx * along,
        galleryH + 0.58,
        nz * glassR + tz * along,
        theta,
      );
      trimMetalGeos.push(post);
    }

    // 2階背面観測窓フレーム（研究所の観察室らしさを強調）
    const obsFrameR = INNER_WALL_APOTHEM - 0.14;
    const obsTopBar = new THREE.BoxGeometry(10.6, 0.22, 0.26);
    transformAndCollect(
      obsTopBar,
      nx * obsFrameR,
      galleryH + 4.35,
      nz * obsFrameR,
      theta,
    );
    trimMetalGeos.push(obsTopBar);

    const obsBotBar = new THREE.BoxGeometry(10.6, 0.22, 0.26);
    transformAndCollect(
      obsBotBar,
      nx * obsFrameR,
      galleryH + 1.45,
      nz * obsFrameR,
      theta,
    );
    trimMetalGeos.push(obsBotBar);

    // 観測室内部の間接ライト帯
    const obsGlowR = INNER_WALL_APOTHEM - 0.08;
    const obsGlow = new THREE.PlaneGeometry(10.1, 0.28);
    transformAndCollect(
      obsGlow,
      nx * obsGlowR,
      galleryH + 4.08,
      nz * obsGlowR,
      theta + Math.PI,
    );
    skylightGeos.push(obsGlow);

    // 天井外周クラウンコーニス＆放射コファー梁
    const corniceR = INNER_WALL_APOTHEM - 0.7;
    const cornice = new THREE.BoxGeometry(OCTAGON_SIDE_WIDTH + 0.4, 0.65, 1.45);
    scaleGeometryUv(cornice, 3.6, 0.4);
    transformAndCollect(
      cornice,
      nx * corniceR,
      ceilingH - 0.325,
      nz * corniceR,
      theta,
    );
    trimPearlGeos.push(cornice);

    // 上部シアンLEDクラウンライン
    const hiLedR = INNER_WALL_APOTHEM - 1.44;
    const hiLed = new THREE.BoxGeometry(OCTAGON_SIDE_WIDTH - 1.4, 0.07, 0.05);
    transformAndCollect(hiLed, nx * hiLedR, ceilingH - 0.56, nz * hiLedR, theta);
    wallLedGeos.push(hiLed);

    // 天井の放射状構造梁（中央スカイライトリング r=10.6m 〜 外周壁 r=23.2m）
    const beamLen = 12.6;
    const beamMidR = 16.9;
    const beam = new THREE.BoxGeometry(0.68, 0.48, beamLen);
    scaleGeometryUv(beam, 0.4, 2.8);
    transformAndCollect(
      beam,
      nx * beamMidR,
      ceilingH - 0.24,
      nz * beamMidR,
      theta,
    );
    trimPearlGeos.push(beam);

    // 放射サブスカイライト発光パネル（梁と梁の間 8基）
    const subAngle = theta + Math.PI / 8;
    const subR = 16.2;
    const subSky = new THREE.PlaneGeometry(4.4, 7.6);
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

  // 中央大型八角形スカイライト外枠フレーム（8辺のソリッド梁で内側から背面カリングされない造形）
  const skylightFrameApothem = 10.55;
  const skylightFrameSideW =
    2 * skylightFrameApothem * Math.tan(Math.PI / OCTAGON_SIDES) + 0.35;
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const frameSeg = new THREE.BoxGeometry(skylightFrameSideW, 0.44, 0.58);
    scaleGeometryUv(frameSeg, 2.6, 0.3);
    transformAndCollect(
      frameSeg,
      Math.sin(theta) * skylightFrameApothem,
      ceilingH - 0.22,
      Math.cos(theta) * skylightFrameApothem,
      theta,
    );
    trimMetalGeos.push(frameSeg);
  }

  // 中央大型スカイライト発光パネル（Y = 14.08m）
  const centralSkylight = new THREE.CircleGeometry(10.35, OCTAGON_SIDES);
  centralSkylight.rotateX(Math.PI * 0.5);
  centralSkylight.rotateY(Math.PI / OCTAGON_SIDES);
  centralSkylight.translate(0, ceilingH - 0.12, 0);
  skylightGeos.push(centralSkylight);

  // 結合メッシュ登録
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

  // =========================================================================
  // 6. 斜め角度の構造リブ柱 16 本（ベベル付き ExtrudeGeometry + 凹部シアン LED スリット）
  // =========================================================================
  const ribCount = OCTAGON_SIDES * 2;
  const ribGeo = trackGeo(buildAngledRibGeometry());
  const ribLedGeo = trackGeo(buildRibLedSlitGeometry());

  const ribInst = new THREE.InstancedMesh(ribGeo, pearlPanelMat, ribCount);
  ribInst.name = 'VrStageAngledRibs';
  ribInst.castShadow = false;
  ribInst.receiveShadow = false;

  const ribLedInst = new THREE.InstancedMesh(ribLedGeo, cyanLedMat, ribCount);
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
  ribLedInst.instanceMatrix.needsUpdate = true;
  root.add(ribInst);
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
  // 8. 壁面に浮かぶ半透明の近未来データモニター群（8基・上下2段・InstancedMesh）
  // =========================================================================
  const monitorSpecs: FloatingMonitorSpec[] = [];
  for (let i = 0; i < OCTAGON_SIDES; i += 1) {
    const theta = (i * Math.PI) / 4;
    const isCardinal = i % 2 === 0;
    const dist = isCardinal ? 21.75 : 21.15;
    monitorSpecs.push({
      x: Math.sin(theta) * dist,
      baseY: isCardinal ? 3.55 : 9.45,
      z: Math.cos(theta) * dist,
      rotY: theta + Math.PI,
      tiltX: isCardinal ? 0.05 : 0.14,
      scaleX: isCardinal ? 4.4 : 5.2,
      scaleY: isCardinal ? 2.15 : 2.45,
      phase: i * 0.85,
    });
  }

  const monitorScreenGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const monitorScreenInst = new THREE.InstancedMesh(
    monitorScreenGeo,
    holoMonitorMat,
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
  // 9. 四隅の操作コンソール端末（4基 + OBB コライダー登録）
  // =========================================================================
  const consoleBodyGeo = trackGeo(buildCornerConsoleBodyGeometry());
  const consoleScreenGeo = trackGeo(buildCornerConsoleScreenGeometry());
  const consoleAccentGeo = trackGeo(buildCornerConsoleAccentGeometry());

  const consoleBodyInst = new THREE.InstancedMesh(consoleBodyGeo, pearlPanelMat, 4);
  consoleBodyInst.name = 'VrStageCornerConsoles';
  consoleBodyInst.castShadow = false;
  consoleBodyInst.receiveShadow = false;

  const consoleScreenInst = new THREE.InstancedMesh(
    consoleScreenGeo,
    holoMonitorMat,
    4,
  );
  consoleScreenInst.name = 'VrStageCornerConsoleScreens';
  consoleScreenInst.castShadow = false;
  consoleScreenInst.receiveShadow = false;

  const consoleAccentInst = new THREE.InstancedMesh(
    consoleAccentGeo,
    cyanLedMat,
    4,
  );
  consoleAccentInst.name = 'VrStageCornerConsoleAccents';
  consoleAccentInst.castShadow = false;
  consoleAccentInst.receiveShadow = false;

  for (let k = 0; k < 4; k += 1) {
    const theta = (k * 2 + 1) * (Math.PI / 4);
    const cx = Math.sin(theta) * CONSOLE_RING_RADIUS;
    const cz = Math.cos(theta) * CONSOLE_RING_RADIUS;

    initDummy.position.set(cx, 0, cz);
    initDummy.rotation.set(0, theta, 0);
    initDummy.scale.set(1, 1, 1);
    initDummy.updateMatrix();

    consoleBodyInst.setMatrixAt(k, initDummy.matrix);
    consoleScreenInst.setMatrixAt(k, initDummy.matrix);
    consoleAccentInst.setMatrixAt(k, initDummy.matrix);

    collisionWorld.upsertCollider(
      `vr_stage_console_${k}`,
      cx,
      cz,
      2.64,
      1.48,
      theta,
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
  // 13. 状態・スクラッチ変数（毎フレーム GC 確保ゼロ）
  // =========================================================================
  let isDisposed = false;
  let isActive = false;
  let terminalActivated = false;
  let elapsedSec = 0;
  let ringPhaseSec = 0;
  let activationBlend = 0;
  let celebrationPulseAge = -1;

  // スクラッチオブジェクト群（update 内で完全再利用）
  const scratchObj = new THREE.Object3D();
  const colorStandbyCyan = new THREE.Color(0x28e5ff);
  const colorStandbyRing = new THREE.Color(0x3beeff);
  const colorStandbyParticle = new THREE.Color(0x7ef4ff);
  const colorClearEmerald = new THREE.Color(0x2af5a8);
  const colorClearGold = new THREE.Color(0xffd65c);
  const colorClearParticle = new THREE.Color(0x9effc8);
  const scratchColorA = new THREE.Color();
  const scratchColorB = new THREE.Color();

  const applyStandbyVisualState = (): void => {
    terminalCoreMat.emissive.copy(colorStandbyCyan);
    terminalCoreMat.emissiveIntensity = 1.45;
    terminalRingMat.color.copy(colorStandbyRing);
    terminalRingMat.opacity = 0.84;
    terminalAuraMat.color.copy(colorStandbyCyan);
    terminalAuraMat.opacity = 0.62;
    pillarBeamMat.color.copy(colorStandbyRing);
    pillarBeamMat.opacity = 0.11;
    particleMat.color.copy(colorStandbyParticle);
    terminalPointLight.color.copy(colorStandbyCyan);
    terminalPointLight.intensity = 1.4;
    pulseRing0.visible = false;
    pulseRing1.visible = false;
    pulseRingMat0.opacity = 0;
    pulseRingMat1.opacity = 0;
  };

  const setActive = (active: boolean): void => {
    if (isDisposed) return;
    isActive = active;
    root.visible = active;
    for (let i = 0; i < vrLights.length; i += 1) {
      vrLights[i].visible = active;
    }
  };

  const resetStageRun = (): void => {
    if (isDisposed) return;
    terminalActivated = false;
    activationBlend = 0;
    celebrationPulseAge = -1;
    applyStandbyVisualState();
  };

  const triggerTerminalActivated = (): void => {
    if (isDisposed || terminalActivated) return;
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

    // 待機シアン -> クリア時エメラルド＆ゴールド輝きへ滑らかに遷移
    const clearShimmer = 0.5 + 0.5 * Math.sin(elapsedSec * 5.2);
    scratchColorA.copy(colorClearEmerald).lerp(colorClearGold, clearShimmer * 0.48);

    scratchColorB.copy(colorStandbyCyan).lerp(scratchColorA, activationBlend);
    terminalCoreMat.emissive.copy(scratchColorB);
    terminalCoreMat.emissiveIntensity =
      1.45 + activationBlend * 1.25 + Math.sin(elapsedSec * 3.8) * 0.18;

    terminalRingMat.color
      .copy(colorStandbyRing)
      .lerp(scratchColorA, activationBlend);
    terminalRingMat.opacity = 0.8 + activationBlend * 0.16;

    terminalAuraMat.color.copy(scratchColorB);
    terminalAuraMat.opacity =
      0.46 + 0.18 * Math.sin(elapsedSec * 2.8) + activationBlend * 0.22;

    pillarBeamMat.color.copy(scratchColorB);
    pillarBeamMat.opacity =
      0.105 + 0.025 * Math.sin(elapsedSec * 2.1) + activationBlend * 0.095;

    terminalPointLight.color.copy(scratchColorB);
    terminalPointLight.intensity =
      1.38 + activationBlend * 1.35 + Math.sin(elapsedSec * 4.0) * 0.14;

    floorHoloGridMat.opacity = 0.48 + 0.09 * Math.sin(elapsedSec * 1.8);

    // 2. スタートパッド回転リング
    startInnerSpinMesh.rotation.y = elapsedSec * 0.55;
    startPadGlowMat.opacity = 0.64 + 0.12 * Math.sin(elapsedSec * 2.6);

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

    for (let i = 0; i < vrLights.length; i += 1) {
      vrLights[i].visible = false;
    }

    removeGroundProvider();
    scene.remove(root);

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
    root,
    collisionWorld,
    envMap,
    setActive,
    resetStageRun,
    triggerTerminalActivated,
    isTerminalActivated,
    isPlayerNearTerminal,
    update,
    dispose,
  };
}
