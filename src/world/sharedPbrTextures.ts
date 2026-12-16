import * as THREE from 'three';
import { createNormalTextureFromHeight } from './normalTextureUtil';

const SHARED_PBR_TAG = '__phase5G4aSharedPbr';

/**
 * PHASE 5-G4a / 5-G4c: 3エリア横断で共有する軽量プロシージャル PBR テクスチャパック。
 *
 * M1 iPad Air (8GB / 60FPS) VRAM バジェット設計:
 * [5-G4a]
 * - archConcreteNormalMap    : 512x512 RGBA8 (+Mip) ≈ 1.333 MB
 * - groundSurfaceRoughnessMap: 512x512 RG8   (+Mip) ≈ 0.667 MB
 * - curbColorMap             : 512x128 RGBA8 (+Mip) ≈ 0.333 MB
 * - roadMarkingMap           : 256x256 RGBA8 (+Mip) ≈ 0.333 MB
 * - roadMarkingRoughnessMap  : 256x256 RG8   (+Mip) ≈ 0.167 MB
 * [5-G4c 道路インフラ共有金属＆ガードレールPBR]
 * - galvanizedMetalNormalMap   : 512x512 RGBA8 CanvasTexture (+Mip) ≈ 1.333 MB
 * - galvanizedMetalRoughnessMap: 512x512 RG8   DataTexture   (+Mip) ≈ 0.667 MB
 * - guardrailWaveColorMap      : 512x128 RGBA8 CanvasTexture (+Mip) ≈ 0.333 MB
 * - guardrailWaveNormalMap     : 512x64  RGBA8 CanvasTexture (+Mip) ≈ 0.167 MB
 * - guardrailWaveRoughnessMap  : 512x64  RG8   DataTexture   (+Mip) ≈ 0.083 MB
 * [5-FIX4a 夜間ビル窓専用エミッシブマスク]
 * - buildingWindowEmissiveMap  : 512x512 RGBA8 CanvasTexture (+Mip) ≈ 1.333 MB
 * 5-G4c 共有テクスチャ小計（ミップマップ込み）: 約 2.58 MB（ベース 1.94 MB）
 * 追加ドローコール: 0 / 追加 castShadow: 0
 */
export interface SharedPbrTexturePack {
  /** 512px 共有微細建築コンクリート/漆喰/石材ノーマルマップ（西新都心・既存市街地・縁石・地面共有） */
  archConcreteNormalMap: THREE.DataTexture;
  /** 512px 共有石材・コンクリート・地面粗さマップ（低周波ムラ付き、RG8 省VRAM） */
  groundSurfaceRoughnessMap: THREE.DataTexture;
  /** 512x128 共有縁石コンクリートカラー（1m目地・下部雨垂れ汚れ・上部面取り摩耗） */
  curbColorMap: THREE.CanvasTexture;
  /** 256px 共有熱溶着ペイント擦れアルベド（微細アスファルト粒透け・端のかすれ） */
  roadMarkingMap: THREE.CanvasTexture;
  /** 256px 共有熱溶着ペイント粗さマップ（ガラスビーズ半艶〜摩耗部高粗さ、RG8 省VRAM） */
  roadMarkingRoughnessMap: THREE.DataTexture;
  /** 5-G4c: 512px 共有亜鉛メッキ鋼・塗装金属ノーマルマップ（スパングル結晶粒・塗装ムラ・足元軽度ウェザリング） */
  galvanizedMetalNormalMap: THREE.CanvasTexture;
  /** 5-G4c: 512px 共有亜鉛メッキ鋼・塗装金属粗さマップ（結晶反射ムラ・足元くすみ、RG8 省VRAM） */
  galvanizedMetalRoughnessMap: THREE.DataTexture;
  /** 5-G4c: 512x128 共有日本式W型ガードレール塗装鋼カラー（2m継手・ボルト・軽度路面汚れ・波陰影） */
  guardrailWaveColorMap: THREE.CanvasTexture;
  /** 5-G4c: 512x64 共有日本式W型ガードレール波型法線マップ（段差継手・ボルト頭・焼付塗装肌） */
  guardrailWaveNormalMap: THREE.CanvasTexture;
  /** 5-G4c: 512x64 共有日本式W型ガードレール粗さマップ（半艶焼付白鋼〜下部汚れ高粗さ、RG8 省VRAM） */
  guardrailWaveRoughnessMap: THREE.DataTexture;
  /** 5-FIX4a: 512px 共有夜間ビル窓専用エミッシブマスク（外壁黒・窓のみ温白/淡黄/淡青/消灯ランダム） */
  buildingWindowEmissiveMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function isSharedPbrTexture(
  tex: THREE.Texture | null | undefined,
): boolean {
  return Boolean(
    tex &&
      tex.userData &&
      (tex.userData as Record<string, unknown>)[SHARED_PBR_TAG] === true,
  );
}

function markShared<T extends THREE.Texture>(tex: T): T {
  tex.userData = {
    ...(tex.userData ?? {}),
    [SHARED_PBR_TAG]: true,
  };
  return tex;
}

function hash2i(x: number, y: number, seed: number): number {
  let n =
    Math.imul(x, 374761393) +
    Math.imul(y, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return n / 4294967295;
}

/**
 * 整数周期 (periodX, periodY) で完全にシームレス接続する 2D バリューノイズ (0..1)。
 */
export function samplePeriodicNoise(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  seed: number,
): number {
  const gx = u * periodX;
  const gy = v * periodY;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const ix1 = (ix0 + 1) % periodX;
  const iy1 = (iy0 + 1) % periodY;

  const h00 = hash2i(ix0, iy0, seed);
  const h10 = hash2i(ix1, iy0, seed);
  const h01 = hash2i(ix0, iy1, seed);
  const h11 = hash2i(ix1, iy1, seed);

  const nx0 = h00 + (h10 - h00) * sx;
  const nx1 = h01 + (h11 - h01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * WebGL2 RG8 省メモリ RoughnessMap (2 bytes/px) を生成する。
 * Three.js MeshStandardMaterial.roughnessMap は .g チャンネルを参照するため R=G に同一値を書き込む。
 */
function createCompactRgRoughnessTexture(
  roughnessField: Float32Array,
  size: number,
  anisotropy: number,
): THREE.DataTexture {
  const total = size * size;
  const data = new Uint8Array(total * 2);
  for (let i = 0; i < total; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(roughnessField[i] * 255)));
    const o = i * 2;
    data[o] = v;
    data[o + 1] = v;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 512px 共有微細建築コンクリート/漆喰/鉱物表面ノーマルマップ + 粗さマップを生成。
 * vegetationSystem.ts の createNormalTextureFromHeight を直接再利用する。
 */
function buildSharedArchitecturalSurfaceMaps(anisotropy: number): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 512;
  const heights = new Float32Array(size * size);
  const roughnessField = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;

      // 低周波〜高周波の多層シームレス鉱物・漆喰・コンクリート凹凸
      const nMacro = samplePeriodicNoise(u, v, 4, 4, 101);
      const nMid = samplePeriodicNoise(u, v, 14, 14, 211);
      const nFine = samplePeriodicNoise(u, v, 44, 44, 307);
      const nMicro = samplePeriodicNoise(u, v, 112, 112, 409);

      // 微細な気泡・鉱物ピット（自然なコンクリート・石材の肌理）
      const pit = nMicro < 0.14 ? (0.14 - nMicro) * 1.4 : 0;

      const h =
        nMacro * 0.22 + nMid * 0.28 + nFine * 0.30 + nMicro * 0.20 - pit;
      heights[row + x] = Math.max(0, Math.min(1, h));

      // 低周波ムラ（踏まれ艶・風化ムラ）+ 細粒粗さ変化
      const nWear = samplePeriodicNoise(u, v, 3, 3, 523);
      const rough =
        0.74 + nWear * 0.12 + nMid * 0.06 + nFine * 0.04 + pit * 0.18;
      roughnessField[row + x] = Math.max(0.72, Math.min(0.96, rough));
    }
  }

  const normalMap = markShared(
    createNormalTextureFromHeight(heights, size, 1.32, anisotropy, 1, 1),
  );
  const roughnessMap = markShared(
    createCompactRgRoughnessTexture(roughnessField, size, anisotropy),
  );

  return { normalMap, roughnessMap };
}

/**
 * 512x128 共有縁石コンクリートカラー（2mスパン＝1mブロック×2、縦目地・下部雨垂れ汚れ・上部面取り摩耗）。
 */
function buildSharedCurbColorMap(anisotropy: number): THREE.CanvasTexture {
  const width = 512;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(width, height);
    const data = img.data;

    for (let y = 0; y < height; y += 1) {
      // CanvasTexture(flipY=true): y=0 が縁石上端 (v=1), y=height-1 が路面側下端 (v=0)
      const vTopDown = y / (height - 1);
      for (let x = 0; x < width; x += 1) {
        const u = x / width;

        // 1m ごとの縁石ブロック個体差（x=0..255 と x=256..511）
        const blockTone = x < 256 ? 3 : -3;

        const nMacro = samplePeriodicNoise(u, vTopDown, 6, 2, 701);
        const nGrain = samplePeriodicNoise(u, vTopDown, 48, 12, 733);
        const nFine = samplePeriodicNoise(u, vTopDown, 128, 32, 761);

        // 縦目地（x=0 / 512 端と x=256 中央 = 実寸 1.0m 間隔）
        const dJoint0 = Math.min(x, width - x);
        const dJoint1 = Math.abs(x - 256);
        const jointDist = Math.min(dJoint0, dJoint1);

        let jointMul = 1.0;
        if (jointDist < 2.2) {
          jointMul = 0.56 + (jointDist / 2.2) * 0.16;
        } else if (jointDist < 5.5) {
          // ブロック角の微細な面取りハイライト/影
          const edgeSigned =
            dJoint0 < dJoint1 ? (x < 256 ? 1 : -1) : x > 256 ? 1 : -1;
          const t = 1 - (jointDist - 2.2) / 3.3;
          jointMul = 1.0 + edgeSigned * 0.045 * t;
        }

        // 上端面取りの乾いたコンクリート摩耗ハイライト（上部 14%）
        const topHighlight =
          vTopDown < 0.14 ? (1 - vTopDown / 0.14) * 14 : 0;

        // 下部雨垂れ＆路面跳ね返り汚れ（下部 42% をノイズ波形で自然にグラデーション）
        const grimeWave =
          samplePeriodicNoise(u, 0.25, 10, 1, 797) * 0.14 +
          samplePeriodicNoise(u, 0.75, 24, 1, 823) * 0.06;
        const grimeStart = 0.54 + grimeWave - 0.1;
        const grimeT =
          vTopDown > grimeStart
            ? Math.min(1, (vTopDown - grimeStart) / (1 - grimeStart))
            : 0;
        const grimeSmooth = grimeT * grimeT * (3 - 2 * grimeT);

        // 縦方向の微細な雨筋（雨垂れ）
        const streakNoise = samplePeriodicNoise(u, vTopDown * 0.25, 34, 1, 853);
        const rainStreak =
          streakNoise > 0.66
            ? ((streakNoise - 0.66) / 0.34) * (0.35 + vTopDown * 0.65) * 18
            : 0;

        const base =
          164 +
          blockTone +
          (nMacro - 0.5) * 16 +
          (nGrain - 0.5) * 18 +
          (nFine - 0.5) * 14 +
          topHighlight -
          rainStreak;

        const grimeDarken = 1 - grimeSmooth * 0.30;
        const r = (base * grimeDarken - grimeSmooth * 2) * jointMul;
        const g = (base * grimeDarken + 2 - grimeSmooth * 3) * jointMul;
        const b = (base * grimeDarken + 5 - grimeSmooth * 6) * jointMul;

        const idx = (y * width + x) * 4;
        data[idx] = Math.max(42, Math.min(228, Math.round(r)));
        data[idx + 1] = Math.max(44, Math.min(230, Math.round(g)));
        data[idx + 2] = Math.max(46, Math.min(234, Math.round(b)));
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return markShared(tex);
}

/**
 * 256px 共有熱溶着道路標示ペイント擦れテクスチャ（アルベド+透過＆粗さマップ）。
 * - 微細なアスファルト粒透け（色＆アルファの微小ピンホール）
 * - タイヤ通過による縦方向擦れ・汚れムラ
 * - 端のかすれ（貼付板感を解消しつつ遠景視認性を維持）
 */
function buildSharedRoadMarkingMaps(anisotropy: number): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const roughnessField = new Float32Array(size * size);

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const row = y * size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;

        // 縦方向のタイヤ摩耗ムラ（塗膜厚ムラ・うっすらした路面汚れ）
        const nWearMacro = samplePeriodicNoise(u, v, 3, 2, 911);
        const nScuff = samplePeriodicNoise(u, v, 8, 3, 947);
        const nAggMed = samplePeriodicNoise(u, v, 32, 32, 983);
        const nAggFine = samplePeriodicNoise(u, v, 72, 72, 1019);

        // アスファルト粒の突き抜け強度（0..1）
        const aggCombo = nAggMed * 0.55 + nAggFine * 0.45;
        const wearBias = (1 - nWearMacro) * 0.14 + (1 - nScuff) * 0.08;
        const pinhole =
          aggCombo + wearBias > 0.78
            ? Math.min(1, (aggCombo + wearBias - 0.78) / 0.24)
            : 0;

        // 左右端のかすれ（幅方向 U 端で熱溶着ペイントの微細な欠け＆フェード）
        const edgeU = Math.min(u, 1 - u);
        const edgeNoiseU =
          samplePeriodicNoise(u, v, 12, 24, 1061) * 0.65 + nAggMed * 0.35;
        let edgeAlpha = 1.0;
        if (edgeU < 0.09) {
          const t = edgeU / 0.09;
          const chipThreshold = 0.25 + edgeNoiseU * 0.52;
          edgeAlpha =
            t < chipThreshold
              ? 0.24 + (t / Math.max(0.01, chipThreshold)) * 0.44
              : 0.68 + ((t - chipThreshold) / Math.max(0.01, 1 - chipThreshold)) * 0.32;
        }

        // 上下端もごく軽く馴染ませて板エッジ感を和らげる
        const edgeV = Math.min(v, 1 - v);
        if (edgeV < 0.035) {
          const tv = edgeV / 0.035;
          edgeAlpha *= 0.66 + 0.34 * tv;
        }

        // ペイント基本色（白・黄の material.color を掛けた際に自然な熱溶着白線・黄線になる明度）
        const paintLuma =
          245 - (1 - nWearMacro) * 14 - (1 - nScuff) * 12 + (nAggFine - 0.5) * 10;
        // アスファルト粒が透ける箇所は暗灰アスファルト側へブレンド
        const r = paintLuma * (1 - pinhole * 0.58) + 64 * (pinhole * 0.58);
        const g =
          (paintLuma - 1) * (1 - pinhole * 0.58) + 67 * (pinhole * 0.58);
        const b =
          (paintLuma - 3) * (1 - pinhole * 0.58) + 72 * (pinhole * 0.58);

        const alpha = Math.max(
          0.18,
          Math.min(0.97, (0.95 - pinhole * 0.36 - (1 - nWearMacro) * 0.05) * edgeAlpha),
        );

        const idx = (row + x) * 4;
        data[idx] = Math.max(48, Math.min(252, Math.round(r)));
        data[idx + 1] = Math.max(48, Math.min(252, Math.round(g)));
        data[idx + 2] = Math.max(48, Math.min(250, Math.round(b)));
        data[idx + 3] = Math.round(alpha * 255);

        // 粗さマップ: ガラスビーズ入り塗膜(0.62..0.74) 〜 摩耗・粒透け部(0.84..0.95)
        const rough =
          0.63 +
          (1 - nWearMacro) * 0.11 +
          (1 - nScuff) * 0.06 +
          pinhole * 0.16 +
          (1 - edgeAlpha) * 0.10;
        roughnessField[row + x] = Math.max(0.60, Math.min(0.95, rough));
      }
    }

    ctx.putImageData(img, 0, 0);
  } else {
    roughnessField.fill(0.74);
  }

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = anisotropy;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.needsUpdate = true;

  const roughnessMap = createCompactRgRoughnessTexture(
    roughnessField,
    size,
    anisotropy,
  );

  return {
    colorMap: markShared(colorMap),
    roughnessMap: markShared(roughnessMap),
  };
}

/**
 * 任意の矩形サイズ (width x height) に対応した WebGL2 RG8 省メモリ RoughnessMap を生成する。
 */
function createCompactRgRoughnessTextureRect(
  roughnessField: Float32Array,
  width: number,
  height: number,
  anisotropy: number,
  wrapT: THREE.Wrapping = THREE.RepeatWrapping,
): THREE.DataTexture {
  const total = width * height;
  const data = new Uint8Array(total * 2);
  for (let i = 0; i < total; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(roughnessField[i] * 255)));
    const o = i * 2;
    data[o] = v;
    data[o + 1] = v;
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = wrapT;
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * ハイトマップ配列 (width x height, Canvas 上下方向: y=0 が上端 v=1) から
 * OpenGL タンジェント空間法線 CanvasTexture を生成する。
 */
function createCanvasNormalFromHeight(
  heights: Float32Array,
  width: number,
  height: number,
  strength: number,
  anisotropy: number,
  wrapT: THREE.Wrapping = THREE.RepeatWrapping,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(width, height);
    const out = img.data;
    const clampY = wrapT === THREE.ClampToEdgeWrapping;

    for (let y = 0; y < height; y += 1) {
      const ym = clampY ? Math.max(0, y - 1) : (y - 1 + height) % height;
      const yp = clampY ? Math.min(height - 1, y + 1) : (y + 1) % height;
      const row = y * width;
      const rowM = ym * width;
      const rowP = yp * width;

      for (let x = 0; x < width; x += 1) {
        const xm = (x - 1 + width) % width;
        const xp = (x + 1) % width;

        // +u は右 (+x)、+v は Canvas 上方向 (-y) のため dy = h(y-1) - h(y+1)
        const dx = (heights[row + xp] - heights[row + xm]) * strength;
        const dy = (heights[rowM + x] - heights[rowP + x]) * strength;

        let nx = -dx;
        let ny = -dy;
        let nz = 1.0;
        const invLen = 1 / Math.hypot(nx, ny, nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;

        const idx = (row + x) * 4;
        out[idx] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
        out[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
        out[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
        out[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = wrapT;
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 周期的ボロノイ風セル ID・結晶ファセット値 (0..1) を返す軽量亜鉛スパングル結晶サンプラ。
 */
function samplePeriodicSpangle(
  u: number,
  v: number,
  cellsX: number,
  cellsY: number,
  seed: number,
): { facetTone: number; edgeDist: number } {
  const gx = u * cellsX;
  const gy = v * cellsY;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);

  let d1 = 99;
  let d2 = 99;
  let bestTone = 0.5;

  for (let oy = -1; oy <= 1; oy += 1) {
    const iy = ((cy + oy) % cellsY + cellsY) % cellsY;
    for (let ox = -1; ox <= 1; ox += 1) {
      const ix = ((cx + ox) % cellsX + cellsX) % cellsX;
      const jx = cx + ox + 0.14 + hash2i(ix, iy, seed) * 0.72;
      const jy = cy + oy + 0.14 + hash2i(ix, iy, seed + 37) * 0.72;
      const ddx = gx - jx;
      const ddy = gy - jy;
      const dist = ddx * ddx + ddy * ddy;
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
        bestTone = hash2i(ix, iy, seed + 91);
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }

  return {
    facetTone: bestTone,
    edgeDist: Math.sqrt(d2) - Math.sqrt(d1),
  };
}

/**
 * PHASE 5-G4c: 512px 共有「亜鉛メッキ鋼・塗装金属」PBR セット（normalMap + RG8 roughnessMap）。
 * - 街灯・信号支柱/灯器・ガードレール支柱・道路標識ポール/アルミ裏面・店舗看板フレームで横断共有。
 * - 微細な亜鉛スパングル結晶粒・圧延縦筋・焼付塗装ムラ・足元付近 (v=0側) の軽度ウェザリングを収録。
 */
function buildSharedGalvanizedMetalMaps(anisotropy: number): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 512;
  const heights = new Float32Array(size * size);
  const roughnessField = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    // CanvasTexture(flipY=true): y=0 が上端 (v=1), y=size-1 が足元側 (v=0)
    const vTopDown = y / size;
    const row = y * size;

    // 足元付近 (下部 24%) の軽度ウェザリング帯（水平帯にならないようノイズで揺らす）
    const footRaw = Math.max(0, (vTopDown - 0.74) / 0.26);
    const footSmooth = footRaw * footRaw * (3 - 2 * footRaw);

    for (let x = 0; x < size; x += 1) {
      const u = x / size;

      // 1. 亜鉛メッキ特有の多結晶スパングル粒（中粒＋微粒の2層）
      const spMid = samplePeriodicSpangle(u, vTopDown, 22, 22, 1301);
      const spFine = samplePeriodicSpangle(u, vTopDown, 54, 54, 1427);
      const spangleFacet = spMid.facetTone * 0.62 + spFine.facetTone * 0.38;
      const spangleBoundary =
        spMid.edgeDist < 0.08 ? (0.08 - spMid.edgeDist) * 1.4 : 0;

      // 2. 鋼管圧延・塗装スプレーの微細テクスチャと低周波塗装ムラ
      const nPaintMottle = samplePeriodicNoise(u, vTopDown, 5, 5, 1511);
      const nRollStreak = samplePeriodicNoise(u, vTopDown, 64, 10, 1597);
      const nOrangePeel = samplePeriodicNoise(u, vTopDown, 96, 96, 1663);

      // 3. 足元付近の軽度汚れ・微細腐食ピット（波形で不均一化）
      const footWave = samplePeriodicNoise(u, 0.5, 9, 1, 1733);
      const footFactor = Math.max(
        0,
        Math.min(1, footSmooth * (0.72 + footWave * 0.48)),
      );
      const microPit =
        footFactor > 0.15 && nOrangePeel < 0.24
          ? (0.24 - nOrangePeel) * footFactor * 1.6
          : 0;

      // 高さ場: 結晶ファセット微傾斜 + 圧延筋 + 塗装肌 - 結晶粒界/足元ピット
      const h =
        0.5 +
        (spangleFacet - 0.5) * 0.24 +
        (nRollStreak - 0.5) * 0.1 +
        (nOrangePeel - 0.5) * 0.14 +
        (nPaintMottle - 0.5) * 0.08 -
        spangleBoundary * 0.1 -
        microPit;
      heights[row + x] = Math.max(0, Math.min(1, h));

      // 粗さ場: 結晶ごとの光沢差 (0.36..0.54) + 塗装ムラ + 足元ウェザリング (+0.20)
      const rough =
        0.37 +
        (1 - spangleFacet) * 0.12 +
        (nPaintMottle - 0.5) * 0.09 +
        (nOrangePeel - 0.5) * 0.04 +
        spangleBoundary * 0.06 +
        footFactor * 0.21 +
        microPit * 0.25;
      roughnessField[row + x] = Math.max(0.32, Math.min(0.84, rough));
    }
  }

  const normalMap = markShared(
    createCanvasNormalFromHeight(
      heights,
      size,
      size,
      1.85,
      anisotropy,
      THREE.RepeatWrapping,
    ),
  );
  const roughnessMap = markShared(
    createCompactRgRoughnessTextureRect(
      roughnessField,
      size,
      size,
      anisotropy,
      THREE.RepeatWrapping,
    ),
  );

  return { normalMap, roughnessMap };
}

/**
 * PHASE 5-G4c: 共有日本式W型ガードレール PBR セット（2.0m 継手スパン基準）。
 * - colorMap    : 512x128 RGBA8 CanvasTexture（白焼付鋼・W波溝陰影・2m継手重ね線・4本ボルト頭・下部路面跳ね汚れ）
 * - normalMap   : 512x64  RGBA8 CanvasTexture（W波微細エッジ・継手段差・ボルト頭凸・塗装肌）
 * - roughnessMap: 512x64  RG8   DataTexture（半艶白塗装 0.35..0.46 〜 下部汚れ・溝 0.56..0.75）
 */
function buildSharedGuardrailWaveMaps(anisotropy: number): {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.DataTexture;
} {
  const colorW = 512;
  const colorH = 128;
  const canvas = document.createElement('canvas');
  canvas.width = colorW;
  canvas.height = colorH;
  const ctx = canvas.getContext('2d');

  // 継手ボルト位置 (u ≈ 0.032 / 0.968, 4本縦配置)
  const boltVs = [0.22, 0.39, 0.61, 0.78];

  const evalBeamSurface = (
    u: number,
    vTopDown: number,
  ): {
    valleyAo: number;
    seamStep: number;
    boltBump: number;
    grime: number;
    streak: number;
    grain: number;
    mottle: number;
  } => {
    // W型断面: 上山(0.24)・中央谷(0.50)・下山(0.76) に沿った自然な補助陰影＆微細エッジ
    const dCenterValley = Math.abs(vTopDown - 0.5);
    const centerValleyAo = Math.exp(-(dCenterValley * dCenterValley) / 0.012);
    const edgeLipAo =
      vTopDown < 0.07
        ? (1 - vTopDown / 0.07) * 0.45
        : vTopDown > 0.93
          ? ((vTopDown - 0.93) / 0.07) * 0.55
          : 0;
    const valleyAo = Math.min(1, centerValleyAo * 0.55 + edgeLipAo);

    // 2m ごとの鋼板重ね継手（u=0.0 付近に微小な段差ライン）
    const dSeam = Math.min(u, 1 - u);
    const seamStep = dSeam < 0.012 ? 1 - dSeam / 0.012 : 0;

    // 継手ボルト頭（丸頭リベット風 4点 × 2列）
    let boltBump = 0;
    for (const bu of [0.028, 0.972]) {
      const du = (u - bu) * 4.0; // 横長補正 (512:128 = 4:1)
      for (const bv of boltVs) {
        const dv = vTopDown - bv;
        const r2 = du * du + dv * dv;
        if (r2 < 0.0014) {
          const b = 1 - r2 / 0.0014;
          if (b > boltBump) boltBump = b;
        }
      }
    }

    const mottle = samplePeriodicNoise(u, vTopDown, 4, 2, 2111);
    const grain = samplePeriodicNoise(u, vTopDown, 48, 12, 2179);

    // 下部の路面跳ね返り汚れ＆上縁からの微細雨垂れ
    const grimeWave =
      samplePeriodicNoise(u, 0.3, 12, 1, 2237) * 0.14 +
      samplePeriodicNoise(u, 0.7, 28, 1, 2281) * 0.06;
    const grimeStart = 0.66 + grimeWave - 0.08;
    const grimeRaw =
      vTopDown > grimeStart
        ? Math.min(1, (vTopDown - grimeStart) / Math.max(0.05, 1 - grimeStart))
        : 0;
    const grime = grimeRaw * grimeRaw * (3 - 2 * grimeRaw);

    const streakN = samplePeriodicNoise(u, vTopDown * 0.2, 42, 1, 2341);
    const streak =
      streakN > 0.72
        ? ((streakN - 0.72) / 0.28) * (0.25 + vTopDown * 0.75)
        : 0;

    return { valleyAo, seamStep, boltBump, grime, streak, grain, mottle };
  };

  if (ctx) {
    const img = ctx.createImageData(colorW, colorH);
    const data = img.data;
    for (let y = 0; y < colorH; y += 1) {
      const vTopDown = y / (colorH - 1);
      for (let x = 0; x < colorW; x += 1) {
        const u = x / colorW;
        const s = evalBeamSurface(u, vTopDown);

        // 日本の白塗装ガードレール基本色（眩しすぎない実写寄りオフホワイト）
        let lum =
          236 +
          (s.mottle - 0.5) * 10 +
          (s.grain - 0.5) * 8 -
          s.valleyAo * 22 -
          s.seamStep * 34 -
          s.streak * 14;

        // ボルト頭は少し暗めの亜鉛メッキ調コントラスト
        if (s.boltBump > 0.05) {
          lum = lum * (1 - s.boltBump * 0.28) + 178 * (s.boltBump * 0.28);
        }

        const grimeDarken = 1 - s.grime * 0.22;
        const r = lum * grimeDarken - s.grime * 2;
        const g = (lum + 1) * grimeDarken - s.grime * 4;
        const b = (lum + 4) * grimeDarken - s.grime * 9;

        const idx = (y * colorW + x) * 4;
        data[idx] = Math.max(85, Math.min(246, Math.round(r)));
        data[idx + 1] = Math.max(85, Math.min(248, Math.round(g)));
        data[idx + 2] = Math.max(82, Math.min(250, Math.round(b)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = anisotropy;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.needsUpdate = true;

  // 法線・粗さは 512x64 で横方向 2m 解像度を保ちつつ省 VRAM 化
  const mapW = 512;
  const mapH = 64;
  const heights = new Float32Array(mapW * mapH);
  const roughnessField = new Float32Array(mapW * mapH);

  for (let y = 0; y < mapH; y += 1) {
    const vTopDown = y / (mapH - 1);
    const row = y * mapW;
    // W型断面波の補助高さプロファイル（3D押出断面と協調してハイライトを鋭く整える）
    const waveProfile =
      0.5 + 0.24 * Math.cos((vTopDown - 0.5) * Math.PI * 4.0);

    for (let x = 0; x < mapW; x += 1) {
      const u = x / mapW;
      const s = evalBeamSurface(u, vTopDown);

      const h =
        waveProfile * 0.42 +
        0.3 +
        (s.grain - 0.5) * 0.08 +
        (s.mottle - 0.5) * 0.05 -
        s.seamStep * 0.22 +
        s.boltBump * 0.35;
      heights[row + x] = Math.max(0, Math.min(1, h));

      const rough =
        0.36 +
        (1 - s.mottle) * 0.07 +
        s.valleyAo * 0.08 +
        s.seamStep * 0.14 +
        s.grime * 0.28 +
        s.streak * 0.1 +
        s.boltBump * 0.08;
      roughnessField[row + x] = Math.max(0.32, Math.min(0.82, rough));
    }
  }

  const normalMap = createCanvasNormalFromHeight(
    heights,
    mapW,
    mapH,
    1.7,
    anisotropy,
    THREE.ClampToEdgeWrapping,
  );
  const roughnessMap = createCompactRgRoughnessTextureRect(
    roughnessField,
    mapW,
    mapH,
    anisotropy,
    THREE.ClampToEdgeWrapping,
  );

  return {
    colorMap: markShared(colorMap),
    normalMap: markShared(normalMap),
    roughnessMap: markShared(roughnessMap),
  };
}

/**
 * PHASE 5-FIX4a: 512x512 夜間ビル窓専用エミッシブマスク（共有 1 枚）。
 * 外壁・柱・スラブ帯を完全黒 (#000000) に保ち、窓枠の内側だけを温白・淡黄・淡青白・一部消灯の
 * 自然なランダムパターンと微細なブラインド/室内グラデーションで描画する。
 * 遠景スカイラインおよび東側商店街建物の外壁全体が黄色く発光する不具合を根本解消する。
 */
function buildSharedBuildingWindowEmissiveMap(
  anisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 外壁・スラブ・縦柱は完全黒（夜間も一切発光させない）
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    const cols = 16;
    const rows = 16;
    const cellW = size / cols; // 32px
    const cellH = size / rows; // 32px

    let seed = 918273;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // 温白・淡黄・淡青白（オフィス蛍光灯）・控えめな電球色のパレット
    const litPalette: ReadonlyArray<[number, number, number]> = [
      [255, 238, 206], // 温白 (リビング/店舗)
      [255, 226, 174], // 淡黄白
      [226, 240, 255], // 淡青白 (オフィス蛍光灯)
      [246, 248, 255], // 白昼色
      [255, 212, 148], // 控えめな電球色
    ];

    for (let r = 0; r < rows; r += 1) {
      // 階ごとの点灯率に自然なばらつきを付与（完全に均一な格子に見えないようにする）
      const floorActivity = 0.42 + rand() * 0.30;
      for (let c = 0; c < cols; c += 1) {
        if (rand() > floorActivity) continue; // 約 40% は消灯（完全黒）

        // 窓開口部のみをセル中央に配置（外壁・サッシ・階間スラブ分の余白をしっかり確保）
        const padX = 7;
        const padTop = 7;
        const padBot = 9;
        const wx = c * cellW + padX;
        const wy = r * cellH + padTop;
        const ww = cellW - padX * 2; // 18px
        const wh = cellH - padTop - padBot; // 16px

        const tintRoll = rand();
        const tintIdx =
          tintRoll < 0.40
            ? 0
            : tintRoll < 0.68
              ? 1
              : tintRoll < 0.84
                ? 2
                : tintRoll < 0.92
                  ? 3
                  : 4;
        const [cr, cg, cb] = litPalette[tintIdx];
        const lum = 0.48 + rand() * 0.52;

        // 上部がやや明るく下部が少し落ち着く室内照明グラデーション
        const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        const topR = Math.min(255, Math.round(cr * lum));
        const topG = Math.min(255, Math.round(cg * lum));
        const topB = Math.min(255, Math.round(cb * lum));
        const botR = Math.round(topR * 0.72);
        const botG = Math.round(topG * 0.72);
        const botB = Math.round(topB * 0.72);
        grad.addColorStop(0.0, `rgb(${topR},${topG},${topB})`);
        grad.addColorStop(1.0, `rgb(${botR},${botG},${botB})`);
        ctx.fillStyle = grad;
        ctx.fillRect(wx, wy, ww, wh);

        // 一部の窓へ薄い中央サッシ線・半開ブラインドのニュアンスを付与
        if (rand() < 0.45) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
          ctx.fillRect(wx + Math.floor(ww * 0.5) - 1, wy, 2, wh);
        }
        if (rand() < 0.25) {
          const blindH = Math.floor(wh * (0.28 + rand() * 0.25));
          ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
          ctx.fillRect(wx, wy, ww, blindH);
        }
      }
    }
  }

  const tex = markShared(new THREE.CanvasTexture(canvas));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 3エリア横断共有 PBR テクスチャパックを生成する（エンジン起動につき1回のみ生成）。
 */
export function createSharedPbrTextures(
  maxAnisotropy: number,
): SharedPbrTexturePack {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  const archMaps = buildSharedArchitecturalSurfaceMaps(aniso);
  const curbColorMap = buildSharedCurbColorMap(aniso);
  const roadMarkingMaps = buildSharedRoadMarkingMaps(aniso);
  const galvanizedMetalMaps = buildSharedGalvanizedMetalMaps(aniso);
  const guardrailWaveMaps = buildSharedGuardrailWaveMaps(aniso);
  const buildingWindowEmissiveMap = buildSharedBuildingWindowEmissiveMap(aniso);

  const allTextures: THREE.Texture[] = [
    archMaps.normalMap,
    archMaps.roughnessMap,
    curbColorMap,
    roadMarkingMaps.colorMap,
    roadMarkingMaps.roughnessMap,
    galvanizedMetalMaps.normalMap,
    galvanizedMetalMaps.roughnessMap,
    guardrailWaveMaps.colorMap,
    guardrailWaveMaps.normalMap,
    guardrailWaveMaps.roughnessMap,
    buildingWindowEmissiveMap,
  ];

  let disposed = false;

  return {
    archConcreteNormalMap: archMaps.normalMap,
    groundSurfaceRoughnessMap: archMaps.roughnessMap,
    curbColorMap,
    roadMarkingMap: roadMarkingMaps.colorMap,
    roadMarkingRoughnessMap: roadMarkingMaps.roughnessMap,
    galvanizedMetalNormalMap: galvanizedMetalMaps.normalMap,
    galvanizedMetalRoughnessMap: galvanizedMetalMaps.roughnessMap,
    guardrailWaveColorMap: guardrailWaveMaps.colorMap,
    guardrailWaveNormalMap: guardrailWaveMaps.normalMap,
    guardrailWaveRoughnessMap: guardrailWaveMaps.roughnessMap,
    buildingWindowEmissiveMap,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
