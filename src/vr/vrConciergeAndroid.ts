/**
 * PHASE 7-ZF1 (UPGRADE-ZF1-ARENA-EXTERIOR):
 * 竹芝『ZERO FRONTIER ARENA』VR 受付コンシェルジュ・アンドロイド（軽量プロシージャル造形＆接近挨拶演出）。
 * - パールホワイト×パールシルバー×シアン発光の流線型アンドロイドを `LatheGeometry` と曲面バイザーで丁寧造形。
 * - 待機時の呼吸・瞬き・ホロ端末視線移動に加え、プレイヤー接近（7.0m 以内）で
 *   滑らかな振り向き＋会釈＋右手歓迎ウェーブ＋笑顔バイザー＋カウンター上ウェルカムホロ点灯を行う。
 * - 禁止API（カスタムシェーダ・点群・castShadow・毎フレーム GC 確保）はすべてゼロ。
 */
import * as THREE from 'three';
import type { VrPbrTexturePack } from './vrPbrTextures';
import type { VrDiverRank } from './vrTypes';

export interface VrConciergeAndroidOptions {
  readonly worldX: number;
  readonly worldY: number;
  readonly worldZ: number;
  readonly baseYaw: number;
  readonly greetRadiusM?: number;
}

export interface VrConciergeAndroidHandle {
  readonly group: THREE.Group;
  readonly setNightFactor: (factor: number) => void;
  readonly setDiverRank: (rank: VrDiverRank) => void;
  readonly update: (dt: number, playerX?: number, playerZ?: number) => void;
  readonly dispose: () => void;
}

type ConciergeFaceState =
  | 'idle_open'
  | 'idle_blink'
  | 'greet_smile'
  | 'greet_blink';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * 頭部前面（+Z）に沿う歪みゼロ・反転ゼロの曲面バイザーパッチを生成する。
 */
function createAndroidVisorPatchGeometry(
  rx: number,
  ry: number,
  rz: number,
  maxYawRad: number,
  minPitchRad: number,
  maxPitchRad: number,
  segU = 16,
  segV = 10,
): THREE.BufferGeometry {
  const vertCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let ptr3 = 0;
  let ptr2 = 0;
  for (let iv = 0; iv <= segV; iv += 1) {
    const v = iv / segV;
    const pitch = minPitchRad + (maxPitchRad - minPitchRad) * v;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    for (let iu = 0; iu <= segU; iu += 1) {
      const u = iu / segU;
      const yaw = (u - 0.5) * 2 * maxYawRad;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);

      const nx = cosP * sinY;
      const ny = sinP;
      const nz = cosP * cosY;

      positions[ptr3] = nx * rx;
      positions[ptr3 + 1] = ny * ry;
      positions[ptr3 + 2] = nz * rz;

      const invLen = 1 / Math.hypot(nx / rx, ny / ry, nz / rz);
      normals[ptr3] = (nx / rx) * invLen;
      normals[ptr3 + 1] = (ny / ry) * invLen;
      normals[ptr3 + 2] = (nz / rz) * invLen;

      uvs[ptr2] = u;
      uvs[ptr2 + 1] = v;

      ptr3 += 3;
      ptr2 += 2;
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv += 1) {
    for (let iu = 0; iu < segU; iu += 1) {
      const i00 = iv * stride + iu;
      const i10 = i00 + 1;
      const i01 = i00 + stride;
      const i11 = i01 + 1;
      indices.push(i00, i10, i11, i00, i11, i01);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function drawConciergeFace(
  ctx: CanvasRenderingContext2D,
  state: ConciergeFaceState,
): void {
  const w = 256;
  const h = 128;
  ctx.clearRect(0, 0, w, h);

  // ダークガラス背景＋微細なホログラム走査線
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#041222');
  bg.addColorStop(0.5, '#082038');
  bg.addColorStop(1, '#04101e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(84, 240, 255, 0.08)';
  for (let y = 4; y < h; y += 6) {
    ctx.fillRect(0, y, w, 1.5);
  }

  // 側面のマイクロ HUD アーク装飾
  ctx.strokeStyle = 'rgba(56, 232, 255, 0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(34, 64, 22, -Math.PI * 0.35, Math.PI * 0.35);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(222, 64, 22, Math.PI * 0.65, Math.PI * 1.35);
  ctx.stroke();

  const isBlink = state === 'idle_blink' || state === 'greet_blink';
  const isGreet = state === 'greet_smile' || state === 'greet_blink';

  ctx.save();
  ctx.strokeStyle = isGreet ? '#aefbff' : '#7ef4ff';
  ctx.fillStyle = isGreet ? '#aefbff' : '#7ef4ff';
  ctx.shadowColor = '#00e5ff';
  ctx.shadowBlur = isGreet ? 18 : 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const lx = 86;
  const rx = 170;
  const ey = 56;

  if (isBlink) {
    // やさしい瞬きアーチ
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(lx - 18, ey + 2);
    ctx.quadraticCurveTo(lx, ey + 9, lx + 18, ey + 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(rx - 18, ey + 2);
    ctx.quadraticCurveTo(rx, ey + 9, rx + 18, ey + 2);
    ctx.stroke();
  } else if (isGreet) {
    // 歓迎の明るいスマイル目 (^ ^)
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(lx - 20, ey + 6);
    ctx.quadraticCurveTo(lx, ey - 18, lx + 20, ey + 6);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(rx - 20, ey + 6);
    ctx.quadraticCurveTo(rx, ey - 18, rx + 20, ey + 6);
    ctx.stroke();

    // ほっぺの発光チークライン
    ctx.fillStyle = 'rgba(94, 238, 255, 0.55)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.ellipse(58, 76, 10, 4.5, 0, 0, Math.PI * 2);
    ctx.ellipse(198, 76, 10, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 知的で親しみやすい近未来アーモンド発光アイ
    for (const ex of [lx, rx]) {
      ctx.beginPath();
      ctx.ellipse(ex, ey, 16, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // 瞳のハイライト＆上部リング
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex - 4, ey - 3.5, 5.2, 3.2, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7ef4ff';
    }
  }

  // やさしいスマイル口ライン
  ctx.strokeStyle = isGreet ? '#d2fdff' : '#8ef7ff';
  ctx.lineWidth = isGreet ? 5.2 : 4.2;
  ctx.beginPath();
  if (isGreet) {
    ctx.arc(128, 78, 17, 0.16 * Math.PI, 0.84 * Math.PI);
  } else {
    ctx.arc(128, 79, 13, 0.22 * Math.PI, 0.78 * Math.PI);
  }
  ctx.stroke();
  ctx.restore();
}

export function createVrConciergeAndroid(
  parent: THREE.Object3D,
  vrTex: VrPbrTexturePack,
  options: VrConciergeAndroidOptions,
): VrConciergeAndroidHandle {
  const greetRadiusM = options.greetRadiusM ?? 7.0;
  const worldX = options.worldX;
  const worldZ = options.worldZ;
  const baseYaw = options.baseYaw;

  const group = new THREE.Group();
  group.name = 'VrReceptionConciergeAndroid';
  group.position.set(worldX, options.worldY, worldZ);
  group.rotation.y = baseYaw;
  parent.add(group);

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

  const addPart = (
    target: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    target.add(mesh);
    return mesh;
  };

  // --- マテリアル群（逆光・庇下でも黒潰れしない明るいパールホワイト×ライトシルバー×鮮やかシアン仕上げ） ---
  const ceramicWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6fbff,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.005,
      emissive: new THREE.Color(0x23384f),
      emissiveIntensity: 0.36,
      roughness: 0.34,
      metalness: 0.1,
      envMapIntensity: 1.05,
    }),
  );

  const pearlSilverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9e8f6,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      emissive: new THREE.Color(0x1d3147),
      emissiveIntensity: 0.3,
      roughness: 0.36,
      metalness: 0.18,
      envMapIntensity: 1.05,
    }),
  );

  const darkJointMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x48627f,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      emissive: new THREE.Color(0x16283c),
      emissiveIntensity: 0.24,
      roughness: 0.44,
      metalness: 0.22,
      envMapIntensity: 0.96,
    }),
  );

  const visorObsidianMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b223d,
      emissive: new THREE.Color(0x0b3962),
      emissiveIntensity: 0.42,
      roughness: 0.18,
      metalness: 0.18,
      envMapIntensity: 1.12,
    }),
  );

  const cyanGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8ef8ff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 1.25,
      roughness: 0.18,
      metalness: 0.06,
    }),
  );

  const tabletHoloMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.holoMonitorMap,
      emissive: new THREE.Color(0x8ef8ff),
      emissiveMap: vrTex.holoMonitorEmissiveMap,
      emissiveIntensity: 0.92,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const plateMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: vrTex.conciergePlateMap,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const welcomeCanvas = document.createElement('canvas');
  welcomeCanvas.width = 512;
  welcomeCanvas.height = 160;
  const welcomeCtx = welcomeCanvas.getContext('2d');
  const welcomeTex = new THREE.CanvasTexture(welcomeCanvas);
  welcomeTex.colorSpace = THREE.SRGBColorSpace;
  welcomeTex.minFilter = THREE.LinearFilter;
  welcomeTex.magFilter = THREE.LinearFilter;
  ownedTexs.push(welcomeTex);

  let renderedDiverRank: VrDiverRank | null = null;
  const setDiverRank = (rank: VrDiverRank): void => {
    if (rank === renderedDiverRank) return;
    renderedDiverRank = rank;
    if (!welcomeCtx) return;
    const w = 512;
    const h = 160;
    welcomeCtx.clearRect(0, 0, w, h);

    // 角丸シアンホロパネル
    const r = 22;
    welcomeCtx.beginPath();
    welcomeCtx.moveTo(8 + r, 10);
    welcomeCtx.lineTo(w - 8 - r, 10);
    welcomeCtx.quadraticCurveTo(w - 8, 10, w - 8, 10 + r);
    welcomeCtx.lineTo(w - 8, h - 10 - r);
    welcomeCtx.quadraticCurveTo(w - 8, h - 10, w - 8 - r, h - 10);
    welcomeCtx.lineTo(8 + r, h - 10);
    welcomeCtx.quadraticCurveTo(8, h - 10, 8, h - 10 - r);
    welcomeCtx.lineTo(8, 10 + r);
    welcomeCtx.quadraticCurveTo(8, 10, 8 + r, 10);
    welcomeCtx.closePath();

    const bg = welcomeCtx.createLinearGradient(0, 10, w, h - 10);
    bg.addColorStop(0, 'rgba(6, 42, 80, 0.9)');
    bg.addColorStop(0.5, 'rgba(12, 74, 124, 0.94)');
    bg.addColorStop(1, 'rgba(6, 42, 80, 0.9)');
    welcomeCtx.fillStyle = bg;
    welcomeCtx.fill();

    const isRankCPlus =
      rank === 'RANK_C' ||
      rank === 'RANK_B' ||
      rank === 'RANK_A' ||
      rank === 'RANK_S';
    const isRankD = rank === 'RANK_D';
    const isRankE = rank === 'RANK_E';
    welcomeCtx.strokeStyle = isRankCPlus
      ? '#38f6ff'
      : isRankD
        ? '#fb923c'
        : isRankE
          ? '#fde047'
          : '#8ef8ff';
    welcomeCtx.lineWidth = 4.5;
    welcomeCtx.stroke();

    welcomeCtx.save();
    welcomeCtx.textAlign = 'center';
    welcomeCtx.textBaseline = 'middle';
    welcomeCtx.shadowColor = isRankCPlus
      ? '#00e5ff'
      : isRankD
        ? '#f97316'
        : isRankE
          ? '#f59e0b'
          : '#00e5ff';
    welcomeCtx.shadowBlur = 14;
    welcomeCtx.fillStyle = isRankCPlus
      ? '#fef08a'
      : isRankD
        ? '#fed7aa'
        : isRankE
          ? '#fef08a'
          : '#8ef8ff';
    welcomeCtx.font = '800 20px "Segoe UI", Arial, monospace';
    welcomeCtx.fillText(
      isRankCPlus
        ? `ARIA // OFFICIAL CONCIERGE [${rank.replace('_', ' ')}]`
        : isRankD
          ? 'ARIA // OFFICIAL CONCIERGE [RANK D]'
          : isRankE
            ? 'ARIA // OFFICIAL CONCIERGE [RANK E]'
            : 'ARIA // OFFICIAL CONCIERGE',
      w * 0.5,
      48,
    );

    welcomeCtx.fillStyle = '#ffffff';
    welcomeCtx.font = '900 27px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    welcomeCtx.fillText(
      isRankCPlus
        ? 'おかえりなさい、ベテランダイバー'
        : isRankD
          ? 'おかえりなさい、アデプトダイバー'
          : isRankE
          ? '最深部 ATLAS-01 鎮圧戦 解放中'
          : 'セクター01認定試験 受付中',
      w * 0.5,
      104,
    );
    welcomeCtx.restore();
    welcomeTex.needsUpdate = true;
  };
  setDiverRank('UNRANKED');

  const welcomeMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: welcomeTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // 動的表情バイザー CanvasTexture（状態変化時のみ再描画）
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 256;
  faceCanvas.height = 128;
  const faceCtx = faceCanvas.getContext('2d');
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.minFilter = THREE.LinearFilter;
  faceTex.magFilter = THREE.LinearFilter;
  ownedTexs.push(faceTex);

  let renderedFaceState: ConciergeFaceState | null = null;
  const setFaceState = (next: ConciergeFaceState): void => {
    if (next === renderedFaceState) return;
    renderedFaceState = next;
    if (faceCtx) {
      drawConciergeFace(faceCtx, next);
      faceTex.needsUpdate = true;
    }
  };
  setFaceState('idle_open');

  const faceScreenMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: faceTex,
      transparent: true,
      depthWrite: false,
    }),
  );

  // =========================================================================
  // 1. 下半身（流線型レッグ＆ペルビスフェアリング、足裏 Y = 0 厳密接地）
  // =========================================================================
  const footGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.075, 0.05, 14));
  const shinGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.042, 0.0),
        new THREE.Vector2(0.058, 0.14),
        new THREE.Vector2(0.068, 0.34),
        new THREE.Vector2(0.056, 0.44),
      ],
      14,
    ),
  );
  const kneeRingGeo = trackGeo(new THREE.TorusGeometry(0.052, 0.008, 8, 18));
  const thighGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.056, 0.0),
        new THREE.Vector2(0.074, 0.2),
        new THREE.Vector2(0.082, 0.38),
      ],
      14,
    ),
  );

  for (const side of [-1, 1] as const) {
    const lx = side * 0.105;
    addPart(group, footGeo, darkJointMat, lx, 0.025, 0.015);
    addPart(group, shinGeo, ceramicWhiteMat, lx, 0.05, 0);
    const knee = addPart(group, kneeRingGeo, cyanGlowMat, lx, 0.49, 0.005);
    knee.rotation.x = Math.PI * 0.5;
    addPart(group, thighGeo, ceramicWhiteMat, lx, 0.5, 0);
  }

  // 洗練された腰部ペルビスフェアリング
  const pelvisGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.115, 0.0),
        new THREE.Vector2(0.165, 0.06),
        new THREE.Vector2(0.15, 0.14),
        new THREE.Vector2(0.105, 0.18),
      ],
      18,
    ),
  );
  const pelvisMesh = addPart(group, pelvisGeo, pearlSilverMat, 0, 0.82, 0);
  pelvisMesh.scale.set(1.06, 1.0, 0.82);

  // =========================================================================
  // 2. 上半身ピボット（呼吸・プレイヤー向き直り・挨拶お辞儀制御）
  // =========================================================================
  const upperBodyBaseY = 0.97;
  const upperBodyPivot = new THREE.Group();
  upperBodyPivot.name = 'ConciergeUpperBodyPivot';
  upperBodyPivot.position.set(0, upperBodyBaseY, 0);
  group.add(upperBodyPivot);

  // スリムなウエストコア＋シアンウエストリング
  const waistGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.095, 0.0),
        new THREE.Vector2(0.088, 0.08),
        new THREE.Vector2(0.115, 0.16),
      ],
      16,
    ),
  );
  const waistMesh = addPart(upperBodyPivot, waistGeo, darkJointMat, 0, 0, 0);
  waistMesh.scale.set(1.08, 1.0, 0.8);

  const waistRingGeo = trackGeo(new THREE.TorusGeometry(0.102, 0.009, 8, 22));
  const waistRing = addPart(upperBodyPivot, waistRingGeo, cyanGlowMat, 0, 0.085, 0);
  waistRing.rotation.x = Math.PI * 0.5;
  waistRing.scale.set(1.08, 0.82, 1.0);

  // 流線型チェストプレート（スリムな装甲シルエット）
  const chestGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.108, 0.0),
        new THREE.Vector2(0.162, 0.09),
        new THREE.Vector2(0.178, 0.21),
        new THREE.Vector2(0.145, 0.29),
        new THREE.Vector2(0.085, 0.33),
      ],
      20,
    ),
  );
  const chestMesh = addPart(upperBodyPivot, chestGeo, ceramicWhiteMat, 0, 0.13, 0);
  chestMesh.scale.set(1.12, 1.0, 0.78);

  // パールシルバー肩ヨーク＆胸部センターコア
  const yokeGeo = trackGeo(new THREE.CylinderGeometry(0.142, 0.172, 0.085, 18));
  const yokeMesh = addPart(upperBodyPivot, yokeGeo, pearlSilverMat, 0, 0.39, 0);
  yokeMesh.scale.set(1.16, 1.0, 0.72);

  // 胸元シアン発光ダイヤコア＋Vラインアクセント
  const coreGemGeo = trackGeo(new THREE.OctahedronGeometry(0.032, 0));
  const coreGem = addPart(upperBodyPivot, coreGemGeo, cyanGlowMat, 0, 0.295, 0.132);
  coreGem.scale.set(0.85, 1.35, 0.42);

  const collarArcGeo = trackGeo(new THREE.TorusGeometry(0.088, 0.011, 8, 24));
  const neckRing = addPart(upperBodyPivot, collarArcGeo, cyanGlowMat, 0, 0.448, 0.008);
  neckRing.rotation.x = Math.PI * 0.5 + 0.14;

  // 背面スリム・スタビライザーフィン
  const backFinGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.22, 0.065));
  const backFin = addPart(upperBodyPivot, backFinGeo, pearlSilverMat, 0, 0.31, -0.142);
  backFin.rotation.x = -0.18;

  // 首ジョイント柱
  const neckColGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.052, 0.095, 14));
  addPart(upperBodyPivot, neckColGeo, darkJointMat, 0, 0.475, 0);

  // =========================================================================
  // 3. 頭部ピボット（流線型エアロヘッド＋表情曲面バイザー＋耳元シアンリング）
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.name = 'ConciergeHeadPivot';
  headPivot.position.set(0, 0.525, 0.005);
  upperBodyPivot.add(headPivot);

  // 流線型ヘッドシェル（わずかに後傾した洗練エアロフォルム）
  const headShellGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.038, 0.0),
        new THREE.Vector2(0.082, 0.035),
        new THREE.Vector2(0.112, 0.095),
        new THREE.Vector2(0.116, 0.165),
        new THREE.Vector2(0.096, 0.22),
        new THREE.Vector2(0.052, 0.252),
        new THREE.Vector2(0.002, 0.262),
      ],
      22,
    ),
  );
  const headShell = addPart(headPivot, headShellGeo, ceramicWhiteMat, 0, 0.0, 0);
  headShell.scale.set(0.92, 1.0, 1.08);
  headShell.rotation.x = -0.06;

  // 頭頂アクセントクレスト（パールシルバー＋極細シアンライン）
  const crestGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.045, 0.145));
  const crest = addPart(headPivot, crestGeo, pearlSilverMat, 0, 0.238, -0.024);
  crest.rotation.x = -0.18;

  // ダークガラス曲面バイザーベース＋表情スクリーン（+3mm 分離で Z-fighting 完全防止）
  const visorBaseGeo = trackGeo(
    createAndroidVisorPatchGeometry(0.107, 0.118, 0.128, 0.88, -0.44, 0.42, 16, 10),
  );
  addPart(headPivot, visorBaseGeo, visorObsidianMat, 0, 0.132, 0.002);

  const visorScreenGeo = trackGeo(
    createAndroidVisorPatchGeometry(0.11, 0.121, 0.131, 0.8, -0.36, 0.34, 16, 10),
  );
  addPart(headPivot, visorScreenGeo, faceScreenMat, 0, 0.132, 0.003);

  // 左右サイドの流線型オーディオポッド＆シアン発光リング
  const earPodGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.04, 0.024, 14));
  const earHaloGeo = trackGeo(new THREE.TorusGeometry(0.038, 0.006, 8, 20));
  for (const side of [-1, 1] as const) {
    const pod = addPart(headPivot, earPodGeo, pearlSilverMat, side * 0.106, 0.132, -0.01);
    pod.rotation.z = side * Math.PI * 0.5;
    const halo = addPart(headPivot, earHaloGeo, cyanGlowMat, side * 0.118, 0.132, -0.01);
    halo.rotation.y = Math.PI * 0.5;
  }

  // =========================================================================
  // 4. 関節付き両腕（肩アーマー＋上腕＋肘＋前腕＋左ホロ端末／右歓迎ウェーブ）
  // =========================================================================
  const pauldronGeo = trackGeo(
    new THREE.SphereGeometry(0.072, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
  );
  const shoulderJointGeo = trackGeo(new THREE.SphereGeometry(0.042, 12, 10));
  const upperArmGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.034, -0.24),
        new THREE.Vector2(0.042, -0.12),
        new THREE.Vector2(0.046, 0.0),
      ],
      12,
    ),
  );
  const elbowJointGeo = trackGeo(new THREE.SphereGeometry(0.036, 10, 8));
  const forearmGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.028, -0.23),
        new THREE.Vector2(0.04, -0.11),
        new THREE.Vector2(0.036, 0.0),
      ],
      12,
    ),
  );
  const cuffRingGeo = trackGeo(new THREE.TorusGeometry(0.031, 0.0055, 6, 16));
  const handGeo = trackGeo(new THREE.BoxGeometry(0.052, 0.088, 0.026));

  // --- 左腕（+X 側、ホログラム受付端末をスマートに保持） ---
  const leftArmPivot = new THREE.Group();
  leftArmPivot.name = 'ConciergeLeftArmPivot';
  leftArmPivot.position.set(0.218, 0.388, 0);
  upperBodyPivot.add(leftArmPivot);

  const leftPauldron = addPart(leftArmPivot, pauldronGeo, ceramicWhiteMat, 0.014, 0.024, 0);
  leftPauldron.rotation.z = -0.42;
  addPart(leftArmPivot, shoulderJointGeo, darkJointMat, 0, 0, 0);
  addPart(leftArmPivot, upperArmGeo, ceramicWhiteMat, 0, -0.01, 0);

  const leftForearmPivot = new THREE.Group();
  leftForearmPivot.position.set(0, -0.25, 0);
  leftArmPivot.add(leftForearmPivot);
  addPart(leftForearmPivot, elbowJointGeo, pearlSilverMat, 0, 0, 0);
  addPart(leftForearmPivot, forearmGeo, ceramicWhiteMat, 0, -0.01, 0);
  const leftCuff = addPart(leftForearmPivot, cuffRingGeo, cyanGlowMat, 0, -0.21, 0);
  leftCuff.rotation.x = Math.PI * 0.5;
  addPart(leftForearmPivot, handGeo, pearlSilverMat, 0, -0.275, 0.01);

  // 手元ホログラム端末（左手の掌上に浮遊）
  const tabletPivot = new THREE.Group();
  tabletPivot.position.set(-0.04, -0.29, 0.14);
  tabletPivot.rotation.set(-0.62, -0.28, 0.08);
  leftForearmPivot.add(tabletPivot);

  const tabletFrameGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.21, 0.014));
  addPart(tabletPivot, tabletFrameGeo, darkJointMat, 0, 0, -0.014);
  const tabletScreenGeo = trackGeo(new THREE.PlaneGeometry(0.34, 0.22));
  addPart(tabletPivot, tabletScreenGeo, tabletHoloMat, 0, 0, 0.012);

  // --- 右腕（-X 側、プレイヤー接近時に胸元〜優雅に手を振って歓迎） ---
  const rightArmPivot = new THREE.Group();
  rightArmPivot.name = 'ConciergeRightArmPivot';
  rightArmPivot.position.set(-0.218, 0.388, 0);
  upperBodyPivot.add(rightArmPivot);

  const rightPauldron = addPart(rightArmPivot, pauldronGeo, ceramicWhiteMat, -0.014, 0.024, 0);
  rightPauldron.rotation.z = 0.42;
  addPart(rightArmPivot, shoulderJointGeo, darkJointMat, 0, 0, 0);
  addPart(rightArmPivot, upperArmGeo, ceramicWhiteMat, 0, -0.01, 0);

  const rightForearmPivot = new THREE.Group();
  rightForearmPivot.position.set(0, -0.25, 0);
  rightArmPivot.add(rightForearmPivot);
  addPart(rightForearmPivot, elbowJointGeo, pearlSilverMat, 0, 0, 0);
  addPart(rightForearmPivot, forearmGeo, ceramicWhiteMat, 0, -0.01, 0);
  const rightCuff = addPart(rightForearmPivot, cuffRingGeo, cyanGlowMat, 0, -0.21, 0);
  rightCuff.rotation.x = Math.PI * 0.5;
  addPart(rightForearmPivot, handGeo, pearlSilverMat, 0, -0.275, 0.01);

  // =========================================================================
  // 5. 常設ミニホロプレート（CONCIERGE // VRうけつけ）＆ 接近ウェルカム表示
  // =========================================================================
  const plateGeo = trackGeo(new THREE.PlaneGeometry(0.96, 0.3));
  const conciergePlate = addPart(group, plateGeo, plateMat, -0.56, 1.9, 0.18);
  conciergePlate.rotation.y = 0.14;

  const welcomeGeo = trackGeo(new THREE.PlaneGeometry(1.42, 0.44));
  const welcomeBanner = addPart(group, welcomeGeo, welcomeMat, 0.0, 1.38, 0.72);
  welcomeBanner.visible = false;

  // =========================================================================
  // 6. 毎フレームゼロアロケーション更新（待機呼吸・瞬き・接近挨拶モーション）
  // =========================================================================
  let nightFactor = 0;
  let elapsedSec = 0;
  let greetBlend = 0;
  let wasPlayerNear = false;
  let bowTimerSec = 0;
  let blinkCooldownSec = 2.8;
  let blinkRemainingSec = 0;
  let currentTorsoYaw = 0;
  let currentHeadYaw = 0;

  const BOW_DURATION_SEC = 1.15;

  const applyNightFactor = (factor: number): void => {
    nightFactor = clamp(factor, 0, 1);
    cyanGlowMat.emissiveIntensity = 1.15 + nightFactor * 1.1;
    visorObsidianMat.emissiveIntensity = 0.28 + nightFactor * 0.28;
    tabletHoloMat.emissiveIntensity = 0.85 + nightFactor * 0.55;
  };
  applyNightFactor(0);

  return {
    group,
    setNightFactor: applyNightFactor,
    setDiverRank,
    update: (dt: number, playerX?: number, playerZ?: number) => {
      if (!group.visible) return;
      const safeDt = Math.min(0.05, Math.max(0, dt));
      elapsedSec += safeDt;

      // プレイヤー距離＆相対角度評価
      let isNear = false;
      let targetTorsoYaw = 0;
      let targetHeadYaw = Math.sin(elapsedSec * 0.55) * 0.16;

      if (
        playerX !== undefined &&
        playerZ !== undefined &&
        Number.isFinite(playerX) &&
        Number.isFinite(playerZ)
      ) {
        const dx = playerX - worldX;
        const dz = playerZ - worldZ;
        const dist = Math.hypot(dx, dz);
        if (dist <= greetRadiusM && dist > 0.05) {
          const toPlayerYaw = Math.atan2(dx, dz);
          const relYaw = normalizeAngleRad(toPlayerYaw - baseYaw);
          if (Math.abs(relYaw) < 2.15) {
            isNear = true;
            targetTorsoYaw = clamp(relYaw * 0.52, -0.52, 0.52);
            targetHeadYaw = clamp(relYaw - targetTorsoYaw, -0.48, 0.48);
          }
        }
      }

      if (isNear && !wasPlayerNear) {
        bowTimerSec = BOW_DURATION_SEC;
      }
      wasPlayerNear = isNear;

      if (bowTimerSec > 0) {
        bowTimerSec = Math.max(0, bowTimerSec - safeDt);
      }

      const blendRate = isNear ? 3.8 : 2.4;
      greetBlend += ((isNear ? 1 : 0) - greetBlend) * Math.min(1, safeDt * blendRate);
      if (greetBlend < 0.002 && !isNear) greetBlend = 0;

      // 自然な瞬きタイマー
      if (blinkRemainingSec > 0) {
        blinkRemainingSec = Math.max(0, blinkRemainingSec - safeDt);
      } else {
        blinkCooldownSec -= safeDt;
        if (blinkCooldownSec <= 0) {
          blinkRemainingSec = 0.14;
          blinkCooldownSec = 3.2 + ((Math.sin(elapsedSec * 7.3) + 1) * 1.15);
        }
      }
      const isBlinking = blinkRemainingSec > 0;
      const wantSmile = greetBlend > 0.35;
      setFaceState(
        wantSmile
          ? isBlinking
            ? 'greet_blink'
            : 'greet_smile'
          : isBlinking
            ? 'idle_blink'
            : 'idle_open',
      );

      // 滑らかな向き追従
      const turnLerp = Math.min(1, safeDt * 5.2);
      currentTorsoYaw += (targetTorsoYaw - currentTorsoYaw) * turnLerp;
      currentHeadYaw += (targetHeadYaw - currentHeadYaw) * turnLerp;

      // 呼吸上下＋会釈ピッチ
      const breathe = Math.sin(elapsedSec * 2.05) * 0.012;
      const bowProgress =
        bowTimerSec > 0 ? 1.0 - bowTimerSec / BOW_DURATION_SEC : 0;
      const bowPitch = bowTimerSec > 0 ? Math.sin(bowProgress * Math.PI) * 0.18 : 0;

      upperBodyPivot.position.y = upperBodyBaseY + breathe;
      upperBodyPivot.rotation.y = currentTorsoYaw;
      upperBodyPivot.rotation.x = bowPitch;

      // 待機時はたまに左手のホロ端末をチラ見、接近時はプレイヤーへアイコンタクト＆軽い首かしげ
      const tabletGlanceWave = Math.max(0, Math.sin(elapsedSec * 0.42 - 0.6));
      const idleHeadPitch = tabletGlanceWave * 0.14;
      const idleHeadYawBias = tabletGlanceWave * 0.18;
      headPivot.rotation.y = currentHeadYaw + idleHeadYawBias * (1 - greetBlend);
      headPivot.rotation.x =
        idleHeadPitch * (1 - greetBlend) + bowPitch * 0.55;
      headPivot.rotation.z =
        Math.sin(elapsedSec * 1.6) * 0.045 * greetBlend;

      // 左腕（ホロ端末を安定保持しつつ微細な操作動作）
      leftArmPivot.rotation.x = -0.34 - Math.sin(elapsedSec * 1.4) * 0.035;
      leftArmPivot.rotation.z = 0.12 + greetBlend * 0.06;
      leftForearmPivot.rotation.x = -0.78 + Math.sin(elapsedSec * 1.8) * 0.03;

      // 右腕（待機時は胸元・腰脇に優雅に添え、接近時は肩〜肘を上げて歓迎ウェーブ！）
      const waveOsc = Math.sin(elapsedSec * 4.4);
      const waveGate = greetBlend * (1.0 - Math.min(1, bowPitch * 4.5));
      const idleRightArmX = -0.14 + Math.sin(elapsedSec * 1.3 + 0.8) * 0.025;
      const idleRightArmZ = -0.1;
      const idleRightForearmX = -0.32;

      const greetRightArmX = -0.95 - waveGate * 0.35;
      const greetRightArmZ = -0.38 - waveGate * (0.28 + waveOsc * 0.16);
      const greetRightForearmX = -1.25 - waveGate * 0.25;
      const greetRightForearmZ = -waveGate * (0.18 + waveOsc * 0.22);

      rightArmPivot.rotation.x =
        idleRightArmX + (greetRightArmX - idleRightArmX) * greetBlend;
      rightArmPivot.rotation.z =
        idleRightArmZ + (greetRightArmZ - idleRightArmZ) * greetBlend;
      rightForearmPivot.rotation.x =
        idleRightForearmX + (greetRightForearmX - idleRightForearmX) * greetBlend;
      rightForearmPivot.rotation.z = greetRightForearmZ;

      // 胸コア・リングの優しい呼吸パルス
      const pulse = 0.92 + Math.sin(elapsedSec * 2.8) * 0.08;
      cyanGlowMat.emissiveIntensity = (1.15 + nightFactor * 1.1) * pulse;

      // ホロプレート＆接近ウェルカム表示の浮遊アニメーション
      conciergePlate.position.y = 1.9 + Math.sin(elapsedSec * 2.1) * 0.024;
      const welcomeAlpha = clamp((greetBlend - 0.08) / 0.72, 0, 1);
      welcomeMat.opacity = welcomeAlpha * (0.86 + nightFactor * 0.12);
      welcomeBanner.visible = welcomeAlpha > 0.02;
      if (welcomeBanner.visible) {
        welcomeBanner.position.y =
          1.34 + welcomeAlpha * 0.06 + Math.sin(elapsedSec * 2.6) * 0.022;
      }
    },
    dispose: () => {
      group.parent?.remove(group);
      for (let i = 0; i < ownedGeos.length; i += 1) {
        ownedGeos[i].dispose();
      }
      for (let i = 0; i < ownedMats.length; i += 1) {
        ownedMats[i].dispose();
      }
      for (let i = 0; i < ownedTexs.length; i += 1) {
        ownedTexs[i].dispose();
      }
    },
  };
}
