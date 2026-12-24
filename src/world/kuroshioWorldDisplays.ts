/**
 * PHASE 6-ISLAND3d: 竹芝『英雄VIP航路 記念ニュースボード』＆ 元の街『さくら中央駅前ニュースビジョン』3Dモジュール。
 * - `PlacementRegistry` / `placeGroundedObject` で 9 点接地＋明示コライダー登録を統一。
 * - 標準 `MeshStandardMaterial` のみ使用（カスタム ShaderMaterial / THREE.Points / castShadow 追加ゼロ）。
 * - 街角ニュースビジョンは UV スクロールで軽量ティッカー駆動（毎フレーム Canvas 再描画ゼロ）。
 */
import * as THREE from 'three';
import {
  CITY_KUROSHIO_NEWS_BOARD_SPEC,
  CITY_NEWS_BOARD_BREAKING_HEADLINE,
  CITY_NEWS_BOARD_BREAKING_TICKER,
  CITY_NEWS_BOARD_NORMAL_HEADLINE,
  CITY_NEWS_BOARD_NORMAL_TICKER,
  TAKESHIBA_KUROSHIO_BOARD_SPEC,
} from '../gameplay/kuroshioWorldReactionLogic';
import type { CollisionWorld } from './collisionWorld';
import { PlacementRegistry } from './placementHelper';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import { sampleTakeshibaGroundY } from './takeshibaBaysideConfig';

export interface TakeshibaKuroshioBoardHandle {
  readonly group: THREE.Group;
  readonly setCompleted: (completed: boolean) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly dispose: () => void;
}

export interface CityKuroshioNewsBoardHandle {
  readonly group: THREE.Group;
  readonly setCompleted: (completed: boolean) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly update: (dt: number, isCityActive: boolean) => void;
  readonly dispose: () => void;
}

function createCedarWoodTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#5c3820';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    ctx.fillStyle = '#331c0d';
    ctx.globalAlpha = 0.1 + 0.12 * Math.abs(Math.sin(y * 0.08));
    ctx.fillRect(0, y, 256, 1.5);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  return tex;
}

function createTakeshibaBoardFaceTexture(
  anisotropy: number,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 上質なクリーム＆紺背景
  const bg = ctx.createLinearGradient(0, 0, 0, 384);
  bg.addColorStop(0, '#0f2947');
  bg.addColorStop(0.28, '#173b66');
  bg.addColorStop(0.28, '#fbf6e8');
  bg.addColorStop(1, '#f3ebd4');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 384);

  // 金枠
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 364);

  // 上部バナー
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('祝！黒潮号の秘宝 発見！', 256, 52);
  ctx.fillStyle = '#bae6fd';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('英雄VIP航路 記念ニュースボード', 256, 86);

  // 赤い「号外」スタンプ
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(444, 152, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fef2f2';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('号外', 444, 159);

  // 紙面中央見出し
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 24px serif';
  ctx.fillText('東京ベイ新聞・特別掲示', 30, 152);
  ctx.fillStyle = '#334155';
  ctx.font = '16px sans-serif';
  ctx.fillText('150年前に東京湾の命を救った帆船', 30, 188);
  ctx.fillText('『黒潮号』の真実がついに解明！', 30, 214);
  ctx.fillText('発見者には『蒼海の羅針盤』が贈られました。', 30, 240);

  // 下部 VIP パス帯
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(28, 272, 456, 76);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 272, 456, 76);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('竹芝 ⇄ しおかぜじま 英雄VIP航路', 256, 306);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('乗船賃 ¥0（永久無料）！ [E/F]で号外を読む', 256, 336);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  return tex;
}

export function createTakeshibaKuroshioBoard(
  parent: THREE.Object3D,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  sharedPbr?: SharedPbrTexturePack,
): TakeshibaKuroshioBoardHandle {
  const group = new THREE.Group();
  group.name = 'TakeshibaKuroshioBoard_6I3d';

  const registry = new PlacementRegistry(collisionWorld);
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture | null>(t: T): T => {
    if (t && !isSharedPbrTexture(t)) ownedTexs.push(t);
    return t;
  };

  const woodTex = trackTex(createCedarWoodTexture(maxAnisotropy));
  const faceTex = trackTex(createTakeshibaBoardFaceTexture(maxAnisotropy));

  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: woodTex ? 0xffffff : 0x5c3820,
      map: woodTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.78,
    }),
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      // quality-guard-ignore: 記念ボード真鍮金具・飾り（共有金属法線/粗さ適用）
      color: 0xd4a441,
      normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
      roughness: 0.3,
      metalness: 0.86,
      envMapIntensity: 1.0,
    }),
  );

  const faceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: faceTex,
      emissive: new THREE.Color(0xfff4d6),
      emissiveMap: faceTex,
      emissiveIntensity: 0.22,
      roughness: 0.45,
      metalness: 0.06,
      envMapIntensity: 0.75,
    }),
  );

  const addBox = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    if (rx !== 0) mesh.rotation.x = rx;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
    return mesh;
  };

  // 真鍮アンカー＆木製2本柱
  addBox(0.24, 0.14, 0.24, brassMat, -0.92, 0.07, 0);
  addBox(0.24, 0.14, 0.24, brassMat, 0.92, 0.07, 0);
  addBox(0.14, 2.28, 0.14, woodMat, -0.92, 1.24, 0);
  addBox(0.14, 2.28, 0.14, woodMat, 0.92, 1.24, 0);
  // 下部横桟＆ボード本体＆真鍮飾り枠
  addBox(1.88, 0.1, 0.12, woodMat, 0, 0.64, 0);
  addBox(1.94, 1.48, 0.1, woodMat, 0, 1.46, 0);
  addBox(2.02, 0.06, 0.14, brassMat, 0, 2.22, 0);
  addBox(2.02, 0.06, 0.14, brassMat, 0, 0.7, 0);

  // 表・裏掲示パネル（本体表面 z=±0.05 から 2.6cm 分離）
  const frontFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.78, 1.335)),
    faceMat,
  );
  frontFace.position.set(0, 1.46, 0.076);
  frontFace.castShadow = false;
  group.add(frontFace);

  const backFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.78, 1.335)),
    faceMat,
  );
  backFace.position.set(0, 1.46, -0.076);
  backFace.rotation.y = Math.PI;
  backFace.castShadow = false;
  group.add(backFace);

  // 切妻風の雨よけ庇＆真鍮棟飾り
  addBox(2.38, 0.08, 0.44, woodMat, 0, 2.38, 0.14, 0.28);
  addBox(2.38, 0.08, 0.44, woodMat, 0, 2.38, -0.14, -0.28);
  addBox(2.42, 0.07, 0.09, brassMat, 0, 2.46, 0);

  registry.placeGroundedObject({
    object: group,
    parent,
    sampleGroundY: sampleTakeshibaGroundY,
    x: TAKESHIBA_KUROSHIO_BOARD_SPEC.x,
    z: TAKESHIBA_KUROSHIO_BOARD_SPEC.z,
    halfW: TAKESHIBA_KUROSHIO_BOARD_SPEC.halfW,
    halfD: TAKESHIBA_KUROSHIO_BOARD_SPEC.halfD,
    yawRad: TAKESHIBA_KUROSHIO_BOARD_SPEC.yaw,
    grounding: { embedDepth: 0.02 },
    collider: {
      kind: 'box',
      id: TAKESHIBA_KUROSHIO_BOARD_SPEC.colliderId,
      halfW: TAKESHIBA_KUROSHIO_BOARD_SPEC.halfW,
      halfH: TAKESHIBA_KUROSHIO_BOARD_SPEC.halfH,
      halfD: TAKESHIBA_KUROSHIO_BOARD_SPEC.halfD,
      yawRad: TAKESHIBA_KUROSHIO_BOARD_SPEC.yaw,
    },
  });

  // 初期状態は未クリア（非表示＋コライダー無効）
  group.visible = false;
  registry.setAllCollidersEnabled(false);

  return {
    group,
    setCompleted: (completed: boolean) => {
      group.visible = completed;
      registry.setAllCollidersEnabled(completed);
    },
    setNightFactor: (factor: number) => {
      const f = Math.max(0, Math.min(1, factor));
      faceMat.emissiveIntensity = 0.18 + f * 0.62;
    },
    dispose: () => {
      registry.dispose();
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
    },
  };
}

function drawCityScreenCanvas(
  canvas: HTMLCanvasElement,
  completed: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (completed) {
    const bg = ctx.createLinearGradient(0, 0, 512, 256);
    bg.addColorStop(0, '#7f1d1d');
    bg.addColorStop(0.5, '#b91c1c');
    bg.addColorStop(1, '#991b1b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 240);

    ctx.fillStyle = '#fde047';
    ctx.fillRect(16, 16, 480, 48);
    ctx.fillStyle = '#7f1d1d';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★ 緊急速報・世紀の大発見！ ★', 256, 50);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('しおかぜじまで150年前の', 256, 108);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 31px sans-serif';
    ctx.fillText('秘宝「黒潮号」解明！', 256, 150);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('東京湾の英雄誕生！[E/F]で号外を見る', 256, 198);

    ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(CITY_NEWS_BOARD_BREAKING_HEADLINE.slice(0, 26), 256, 232);
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, '#0c4a6e');
    bg.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 240);

    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(16, 16, 480, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('さくら中央駅前 まちのニュース', 256, 47);

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('たけしば へは でんしゃ で すぐ！', 256, 114);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 23px sans-serif';
    ctx.fillText('しおかぜじま の でんせつ とは？', 256, 156);
    ctx.fillStyle = '#bae6fd';
    ctx.font = '18px sans-serif';
    ctx.fillText(CITY_NEWS_BOARD_NORMAL_HEADLINE.slice(0, 24), 256, 212);
  }
}

function drawCityTickerCanvas(
  canvas: HTMLCanvasElement,
  completed: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = completed ? '#450a0a' : '#082f49';
  ctx.fillRect(0, 0, 512, 64);

  ctx.fillStyle = completed ? '#facc15' : '#38bdf8';
  ctx.fillRect(0, 0, 512, 4);
  ctx.fillRect(0, 60, 512, 4);

  ctx.fillStyle = completed ? '#fef08a' : '#e0f2fe';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const text = completed
    ? CITY_NEWS_BOARD_BREAKING_TICKER
    : CITY_NEWS_BOARD_NORMAL_TICKER;
  ctx.fillText(text, 10, 33, 492);
}

export function createCityKuroshioNewsBoard(
  parent: THREE.Object3D,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  sharedPbr?: SharedPbrTexturePack,
): CityKuroshioNewsBoardHandle {
  const group = new THREE.Group();
  group.name = 'CityKuroshioNewsVision_6I3d';

  const registry = new PlacementRegistry(collisionWorld);
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture | null>(t: T): T => {
    if (t && !isSharedPbrTexture(t)) ownedTexs.push(t);
    return t;
  };

  const screenCanvas =
    typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (screenCanvas) {
    screenCanvas.width = 512;
    screenCanvas.height = 256;
    drawCityScreenCanvas(screenCanvas, false);
  }
  const tickerCanvas =
    typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (tickerCanvas) {
    tickerCanvas.width = 512;
    tickerCanvas.height = 64;
    drawCityTickerCanvas(tickerCanvas, false);
  }

  const screenTex = screenCanvas
    ? trackTex(new THREE.CanvasTexture(screenCanvas))
    : null;
  if (screenTex) {
    screenTex.colorSpace = THREE.SRGBColorSpace;
    screenTex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  }

  const tickerTex = tickerCanvas
    ? trackTex(new THREE.CanvasTexture(tickerCanvas))
    : null;
  if (tickerTex) {
    tickerTex.colorSpace = THREE.SRGBColorSpace;
    tickerTex.wrapS = THREE.RepeatWrapping;
    tickerTex.wrapT = THREE.ClampToEdgeWrapping;
    tickerTex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  }

  const plinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      // quality-guard-ignore: 石材台座（共有コンクリート法線/粗さ適用）
      color: 0x4b5563,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.85,
      metalness: 0.08,
      envMapIntensity: 0.8,
    }),
  );

  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({
      // quality-guard-ignore: ニュースビジョン鋼製筐体（共有亜鉛メッキ法線/粗さ適用）
      color: 0x1e293b,
      normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
      roughness: 0.36,
      metalness: 0.78,
      envMapIntensity: 0.95,
    }),
  );

  const accentBarMat = trackMat(
    new THREE.MeshStandardMaterial({
      // quality-guard-ignore: LED筐体アクセントバー（発光・共有金属質感）
      color: 0x0ea5e9,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.6,
    }),
  );

  const screenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: screenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: screenTex,
      emissiveIntensity: 0.62,
      roughness: 0.24,
      metalness: 0.05,
    }),
  );

  const tickerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tickerTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tickerTex,
      emissiveIntensity: 0.68,
      roughness: 0.26,
      metalness: 0.05,
    }),
  );

  const addBox = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
    return mesh;
  };

  // 石材台座＆2本脚支柱＆筐体フレーム
  addBox(3.56, 0.36, 0.66, plinthMat, 0, 0.18, 0);
  addBox(0.32, 1.18, 0.38, frameMat, -1.25, 0.94, 0);
  addBox(0.32, 1.18, 0.38, frameMat, 1.25, 0.94, 0);
  addBox(3.64, 2.48, 0.44, frameMat, 0, 2.74, 0);
  // 上下アクセントバー（赤金速報時に色切替）
  addBox(3.68, 0.1, 0.48, accentBarMat, 0, 4.02, 0);
  addBox(3.68, 0.08, 0.48, accentBarMat, 0, 1.48, 0);

  // 両面メイン LED スクリーン＆下部 UV スクロールテロップ（筐体表面 z=±0.22 から >=3cm 分離）
  const addScreenSide = (signZ: 1 | -1): void => {
    const ry = signZ === 1 ? 0 : Math.PI;
    const screenMesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(3.32, 1.66)),
      screenMat,
    );
    screenMesh.position.set(0, 2.96, signZ * 0.252);
    screenMesh.rotation.y = ry;
    screenMesh.frustumCulled = false;
    screenMesh.castShadow = false;
    group.add(screenMesh);

    const tickerMesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(3.32, 0.42)),
      tickerMat,
    );
    tickerMesh.position.set(0, 1.82, signZ * 0.255);
    tickerMesh.rotation.y = ry;
    tickerMesh.frustumCulled = false;
    tickerMesh.castShadow = false;
    group.add(tickerMesh);
  };
  addScreenSide(1);
  addScreenSide(-1);

  registry.placeGroundedObject({
    object: group,
    parent,
    sampleGroundY: () => 0.002,
    x: CITY_KUROSHIO_NEWS_BOARD_SPEC.x,
    z: CITY_KUROSHIO_NEWS_BOARD_SPEC.z,
    halfW: CITY_KUROSHIO_NEWS_BOARD_SPEC.halfW,
    halfD: CITY_KUROSHIO_NEWS_BOARD_SPEC.halfD,
    yawRad: CITY_KUROSHIO_NEWS_BOARD_SPEC.yaw,
    grounding: { embedDepth: 0.02 },
    collider: {
      kind: 'box',
      id: CITY_KUROSHIO_NEWS_BOARD_SPEC.colliderId,
      halfW: CITY_KUROSHIO_NEWS_BOARD_SPEC.halfW,
      halfH: CITY_KUROSHIO_NEWS_BOARD_SPEC.halfH,
      halfD: CITY_KUROSHIO_NEWS_BOARD_SPEC.halfD,
      yawRad: CITY_KUROSHIO_NEWS_BOARD_SPEC.yaw,
    },
  });

  let currentCompleted = false;
  let currentNightFactor = 0;

  const applyTheme = (completed: boolean): void => {
    currentCompleted = completed;
    if (screenCanvas) {
      drawCityScreenCanvas(screenCanvas, completed);
      if (screenTex) screenTex.needsUpdate = true;
    }
    if (tickerCanvas) {
      drawCityTickerCanvas(tickerCanvas, completed);
      if (tickerTex) tickerTex.needsUpdate = true;
    }
    if (completed) {
      accentBarMat.color.setHex(0xfacc15);
      accentBarMat.emissive.setHex(0xdc2626);
    } else {
      accentBarMat.color.setHex(0x0ea5e9);
      accentBarMat.emissive.setHex(0x0284c7);
    }
    accentBarMat.emissiveIntensity = 0.42 + currentNightFactor * 0.48;
  };

  return {
    group,
    setCompleted: (completed: boolean) => {
      if (completed === currentCompleted) return;
      applyTheme(completed);
    },
    setNightFactor: (factor: number) => {
      currentNightFactor = Math.max(0, Math.min(1, factor));
      screenMat.emissiveIntensity = 0.62 + currentNightFactor * 0.43;
      tickerMat.emissiveIntensity = 0.66 + currentNightFactor * 0.42;
      accentBarMat.emissiveIntensity = 0.42 + currentNightFactor * 0.48;
    },
    update: (dt: number, isCityActive: boolean) => {
      if (!isCityActive || !group.visible || !tickerTex) return;
      const safeDt = Math.min(0.05, Math.max(0, dt));
      tickerTex.offset.x = (tickerTex.offset.x + safeDt * 0.14) % 1;
    },
    dispose: () => {
      registry.dispose();
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
    },
  };
}
