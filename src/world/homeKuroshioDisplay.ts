/**
 * PHASE 6-ISLAND3d: 自宅リビング（Home_Interior_1F 配下）の黒潮号クリア後永久展示。
 * - 『蒼海の羅針盤』ガラスディスプレイケース（木目調台座・真鍮縁・銘板・半透明ガラス・ゆっくり回転する立体羅針盤）
 * - 額装された『東京ベイ新聞・号外』＆『金色感謝状』（南側ベタ壁手前 Z=3.97m、壁面から >=3cm 分離）
 * - カスタム ShaderMaterial / THREE.Points / castShadow 追加ゼロ。
 * - Home_Interior_1F 配下へ格納されるため 28m 内装距離カリングへ自動追従。
 */
import * as THREE from 'three';
import { HOME_KUROSHIO_DISPLAY_SPEC } from '../gameplay/kuroshioWorldReactionLogic';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';

export interface HomeKuroshioDisplayHandle {
  readonly root: THREE.Group;
  readonly setVisible: (visible: boolean) => void;
  readonly update: (dt: number) => void;
  readonly dispose: () => void;
}

function createWoodGrainTexture(
  anisotropy: number,
  baseHex: string,
  grainHex: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.09) * 0.5 + Math.cos(y * 0.037) * 0.5;
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.08 + Math.abs(wave) * 0.14;
    ctx.fillRect(0, y, 256, 1.6);
  }
  ctx.globalAlpha = 0.09;
  for (let i = 0; i < 40; i += 1) {
    const x = (i * 53) % 256;
    ctx.fillStyle = i % 2 === 0 ? '#120a05' : '#855834';
    ctx.fillRect(x, 0, 1.5, 256);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  return tex;
}

function createVelvetTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 72);
  grad.addColorStop(0, '#1e3a5f');
  grad.addColorStop(1, '#0c1c30');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, 112, 112);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  return tex;
}

function createBrassPlaqueTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 256, 96);
  grad.addColorStop(0, '#b4872c');
  grad.addColorStop(0.5, '#f4d36e');
  grad.addColorStop(1, '#9d7220');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 96);

  ctx.strokeStyle = '#573b0a';
  ctx.lineWidth = 5;
  ctx.strokeRect(6, 6, 244, 84);

  ctx.fillStyle = '#2d1c05';
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px serif';
  ctx.fillText('蒼海の羅針盤', 128, 44);
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('東京湾歴史博物館 寄贈', 128, 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  return tex;
}

function createCompassDialTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, '#e0f2fe');
  grad.addColorStop(0.32, '#0ea5e9');
  grad.addColorStop(0.75, '#0369a1');
  grad.addColorStop(1, '#082f49');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i += 1) {
    const a = (i * Math.PI) / 8;
    const r0 = i % 4 === 0 ? 74 : i % 2 === 0 ? 86 : 96;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
    ctx.lineTo(128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106);
    ctx.stroke();
  }

  ctx.fillStyle = '#fef3c7';
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 72, 128 + Math.sin(a) * 72);
    ctx.lineTo(128 + Math.cos(a + 0.25) * 20, 128 + Math.sin(a + 0.25) * 20);
    ctx.lineTo(128 + Math.cos(a - 0.25) * 20, 128 + Math.sin(a - 0.25) * 20);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 128, 38);
  ctx.fillText('S', 128, 220);
  ctx.fillText('E', 220, 129);
  ctx.fillText('W', 36, 129);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  return tex;
}

function createFramedNewspaperTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 新聞紙ベース
  ctx.fillStyle = '#f4eedd';
  ctx.fillRect(0, 0, 512, 384);

  // 上部題字帯
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(18, 18, 476, 4);
  ctx.fillRect(18, 86, 476, 3);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 42px serif';
  ctx.textAlign = 'left';
  ctx.fillText('東京ベイ新聞', 28, 70);

  // 赤い「号外」スタンプ
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(432, 54, 28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('号外', 432, 62);

  // 見出しボックス
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(18, 100, 476, 56);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('世紀の大発見！「黒潮号」ついに解明！', 256, 137);

  // 写真枠（羅針盤）
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(28, 174, 180, 132);
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 174, 180, 132);

  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(118, 240, 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(118, 240, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(118, 206);
  ctx.lineTo(128, 240);
  ctx.lineTo(118, 274);
  ctx.lineTo(108, 240);
  ctx.closePath();
  ctx.fill();

  // 右側記事段組み
  ctx.fillStyle = '#1f2937';
  ctx.textAlign = 'left';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('命を救った「救済船」だった', 226, 198);

  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#374151';
  const lines = [
    'しおかぜじまに150年間眠って',
    'いた『黒潮号』の真実が解明。',
    '4つの試練と時系列パズルを',
    '突破し、黄金宝箱と伝説の',
    '『蒼海の羅針盤』を発見！',
  ];
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(lines[i], 226, 226 + i * 21);
  }

  // 下部報酬バー
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(28, 322, 456, 40);
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 322, 456, 40);
  ctx.fillStyle = '#78350f';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('報奨金 40,000円 ＆ 蒼海の羅針盤 ＆ VIP航路 ¥0', 256, 348);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  return tex;
}

function createCertificateTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#fffdf2';
  ctx.fillRect(0, 0, 512, 384);

  // 二重金枠
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 476, 348);
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, 448, 320);

  ctx.fillStyle = '#78350f';
  ctx.textAlign = 'center';
  ctx.font = 'bold 44px serif';
  ctx.fillText('感 謝 状', 256, 102);

  ctx.fillStyle = '#1f2937';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('東京湾の英雄・発見者 殿', 256, 152);

  ctx.font = '18px sans-serif';
  const lines = [
    'あなたは しおかぜじま に ねむる',
    '150年前の『黒潮号』の真実を解明し',
    '歴史の教科書を書き換える',
    '世紀の大発見を成し遂げられました。',
  ];
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(lines[i], 256, 198 + i * 28);
  }

  ctx.fillStyle = '#4b5563';
  ctx.font = 'bold 18px serif';
  ctx.fillText('東京湾歴史博物館 館長', 230, 328);

  // 朱印
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 4;
  ctx.strokeRect(356, 294, 48, 48);
  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 16px serif';
  ctx.fillText('歴史', 380, 315);
  ctx.fillText('博印', 380, 334);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  return tex;
}

function createSpotGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 241, 192, 0.85)');
  grad.addColorStop(0.45, 'rgba(125, 211, 252, 0.35)');
  grad.addColorStop(1, 'rgba(125, 211, 252, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export function buildHomeKuroshioDisplay(
  parent: THREE.Object3D,
  maxAnisotropy: number,
  sharedPbr?: SharedPbrTexturePack,
): HomeKuroshioDisplayHandle {
  const root = new THREE.Group();
  root.name = 'HomeKuroshioDisplay_6I3d';
  root.visible = false;
  parent.add(root);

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

  const walnutTex = trackTex(createWoodGrainTexture(maxAnisotropy, '#4a2f1d', '#29170b'));
  const frameWoodTex = trackTex(createWoodGrainTexture(maxAnisotropy, '#3a2414', '#1f1208'));
  const velvetTex = trackTex(createVelvetTexture(maxAnisotropy));
  const plaqueTex = trackTex(createBrassPlaqueTexture(maxAnisotropy));
  const dialTex = trackTex(createCompassDialTexture(maxAnisotropy));
  const newspaperTex = trackTex(createFramedNewspaperTexture(maxAnisotropy));
  const certTex = trackTex(createCertificateTexture(maxAnisotropy));
  const spotGlowTex = trackTex(createSpotGlowTexture());

  const walnutMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: walnutTex ? 0xffffff : 0x4a2f1d,
      map: walnutTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.62,
      metalness: 0.05,
      envMapIntensity: 0.85,
    }),
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      // quality-guard-ignore: 真鍮装飾フレーム・羅針盤本体（共有金属法線/粗さ適用）
      color: 0xd9ad4a,
      normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.05,
    }),
  );

  const frameWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: frameWoodTex ? 0xffffff : 0x3a2414,
      map: frameWoodTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.15, 0.15),
      roughness: 0.56,
      metalness: 0.06,
      envMapIntensity: 0.8,
    }),
  );

  const velvetMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: velvetTex ? 0xffffff : 0x1e3a5f,
      map: velvetTex,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }),
  );

  const plaqueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: plaqueTex,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 0.95,
    }),
  );

  const glassCaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const compassDialMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: dialTex,
      emissive: new THREE.Color(0x38bdf8),
      emissiveMap: dialTex,
      emissiveIntensity: 0.78,
      roughness: 0.22,
      metalness: 0.24,
    }),
  );

  const compassGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.1,
      metalness: 0.08,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );

  const spotGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: spotGlowTex,
      color: 0xffe9b0,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const newspaperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: newspaperTex,
      roughness: 0.74,
      metalness: 0.02,
      envMapIntensity: 0.75,
    }),
  );

  const certMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: certTex,
      roughness: 0.68,
      metalness: 0.04,
      envMapIntensity: 0.78,
    }),
  );

  // =========================================================================
  // 1. 『蒼海の羅針盤』木目調台座＆ガラスディスプレイケース
  // =========================================================================
  const pedSpec = HOME_KUROSHIO_DISPLAY_SPEC.pedestalLocal;
  const pedSize = HOME_KUROSHIO_DISPLAY_SPEC.pedestalSize;
  const pedGroup = new THREE.Group();
  pedGroup.name = 'HomeKuroshioPedestal';
  pedGroup.position.set(pedSpec.x, pedSpec.y, pedSpec.z);
  root.add(pedGroup);

  const addBox = (
    target: THREE.Object3D,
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
    target.add(mesh);
    return mesh;
  };

  // 台座ベース・本体・天板（各段差 >= 2cm）
  addBox(pedGroup, pedSize.width + 0.04, 0.06, pedSize.depth + 0.04, walnutMat, 0, 0.03, 0);
  addBox(pedGroup, pedSize.width, pedSize.height - 0.14, pedSize.depth, walnutMat, 0, 0.06 + (pedSize.height - 0.14) * 0.5, 0);
  addBox(pedGroup, pedSize.width + 0.03, 0.05, pedSize.depth + 0.03, brassMat, 0, pedSize.height - 0.065, 0);
  addBox(pedGroup, pedSize.width + 0.04, 0.04, pedSize.depth + 0.04, walnutMat, 0, pedSize.height - 0.02, 0);

  // 前面（-Z 側）真鍮銘板（台座面 z = -0.24 から 2.5cm 分離）
  const plaqueMesh = addBox(pedGroup, 0.34, 0.125, 0.012, plaqueMat, 0, 0.56, -pedSize.depth * 0.5 - 0.025);
  plaqueMesh.rotation.y = Math.PI;

  // ベルベットクッション台
  addBox(pedGroup, 0.44, 0.04, 0.34, velvetMat, 0, pedSize.height + 0.02, 0);

  // ケース内スポット光感（底面グロー）
  const glowFloorMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.42, 0.36)),
    spotGlowMat,
  );
  glowFloorMesh.rotation.x = -Math.PI * 0.5;
  glowFloorMesh.position.set(0, pedSize.height + 0.045, 0);
  glowFloorMesh.frustumCulled = false;
  pedGroup.add(glowFloorMesh);

  // ガラスケース＆真鍮コーナー柱
  const caseW = 0.54;
  const caseH = 0.50;
  const caseD = 0.40;
  const caseBaseY = pedSize.height;
  const glassMesh = addBox(
    pedGroup,
    caseW,
    caseH,
    caseD,
    glassCaseMat,
    0,
    caseBaseY + caseH * 0.5 + 0.02,
    0,
  );
  glassMesh.renderOrder = 6;

  const postPositions: ReadonlyArray<readonly [number, number]> = [
    [-caseW * 0.5, -caseD * 0.5],
    [caseW * 0.5, -caseD * 0.5],
    [-caseW * 0.5, caseD * 0.5],
    [caseW * 0.5, caseD * 0.5],
  ];
  for (let i = 0; i < postPositions.length; i += 1) {
    const [px, pz] = postPositions[i];
    addBox(pedGroup, 0.018, caseH + 0.02, 0.018, brassMat, px, caseBaseY + caseH * 0.5 + 0.02, pz);
  }
  addBox(pedGroup, caseW + 0.02, 0.022, caseD + 0.02, brassMat, 0, caseBaseY + caseH + 0.032, 0);

  // 中でゆっくり回転する立体『蒼海の羅針盤』
  const compassPivot = new THREE.Group();
  compassPivot.name = 'HomeAzureCompass';
  compassPivot.position.set(0, caseBaseY + 0.27, 0);
  pedGroup.add(compassPivot);

  const outerRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.145, 0.014, 10, 26)),
    brassMat,
  );
  outerRing.frustumCulled = false;
  compassPivot.add(outerRing);

  const innerRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.116, 0.01, 8, 22)),
    brassMat,
  );
  innerRing.rotation.x = Math.PI * 0.5;
  innerRing.frustumCulled = false;
  compassPivot.add(innerRing);

  const dialDisc = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.10, 0.10, 0.024, 22)),
    compassDialMat,
  );
  dialDisc.rotation.x = Math.PI * 0.5;
  dialDisc.frustumCulled = false;
  compassPivot.add(dialDisc);

  const glassDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.098, 14, 10)),
    compassGlassMat,
  );
  glassDome.frustumCulled = false;
  compassPivot.add(glassDome);

  const needleGroup = new THREE.Group();
  const northNeedle = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.018, 0.092, 6)),
    brassMat,
  );
  northNeedle.position.set(0, 0.044, 0.02);
  northNeedle.frustumCulled = false;
  needleGroup.add(northNeedle);

  const southNeedle = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.018, 0.072, 6)),
    brassMat,
  );
  southNeedle.position.set(0, -0.032, 0.02);
  southNeedle.rotation.x = Math.PI;
  southNeedle.frustumCulled = false;
  needleGroup.add(southNeedle);
  compassPivot.add(needleGroup);

  const compassHalo = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.46, 0.46)),
    spotGlowMat,
  );
  compassHalo.position.set(0, 0, -0.04);
  compassHalo.frustumCulled = false;
  compassPivot.add(compassHalo);

  // =========================================================================
  // 2. 南壁額装『東京ベイ新聞・号外』＆『金色感謝状』（壁内面から >=3cm 分離）
  // =========================================================================
  const buildWallFrame = (
    spec: { x: number; y: number; z: number; width: number; height: number },
    artMat: THREE.Material,
    outerMat: THREE.Material,
    name: string,
  ): void => {
    const fg = new THREE.Group();
    fg.name = name;
    fg.position.set(spec.x, spec.y, spec.z);
    // リビング内側（-Z 向き）に正面を向ける
    fg.rotation.y = Math.PI;
    root.add(fg);

    addBox(fg, spec.width + 0.06, spec.height + 0.06, 0.028, outerMat, 0, 0, 0);
    addBox(fg, spec.width + 0.02, spec.height + 0.02, 0.012, brassMat, 0, 0, 0.016);
    const artMesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(spec.width - 0.01, spec.height - 0.01)),
      artMat,
    );
    artMesh.position.set(0, 0, 0.026);
    artMesh.castShadow = false;
    artMesh.receiveShadow = false;
    fg.add(artMesh);
  };

  buildWallFrame(
    HOME_KUROSHIO_DISPLAY_SPEC.newspaperFrameLocal,
    newspaperMat,
    frameWoodMat,
    'HomeFramedExtraNewspaper',
  );
  buildWallFrame(
    HOME_KUROSHIO_DISPLAY_SPEC.certificateFrameLocal,
    certMat,
    brassMat,
    'HomeFramedMuseumCertificate',
  );

  let animTimeSec = 0;

  return {
    root,
    setVisible: (visible: boolean) => {
      root.visible = visible;
    },
    update: (dt: number) => {
      if (!root.visible) return;
      const safeDt = Math.min(0.05, Math.max(0, dt));
      animTimeSec += safeDt;
      compassPivot.position.y = caseBaseY + 0.27 + Math.sin(animTimeSec * 2.1) * 0.018;
      compassPivot.rotation.y = animTimeSec * 0.72;
      innerRing.rotation.x = animTimeSec * 0.55;
      needleGroup.rotation.z = Math.sin(animTimeSec * 1.45) * 0.12;
      compassDialMat.emissiveIntensity = 0.76 + Math.sin(animTimeSec * 2.6) * 0.14;
      spotGlowMat.opacity = 0.42 + Math.sin(animTimeSec * 1.9) * 0.08;
    },
    dispose: () => {
      root.parent?.remove(root);
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
    },
  };
}
