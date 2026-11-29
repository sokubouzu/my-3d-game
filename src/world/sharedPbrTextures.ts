import * as THREE from 'three';
import { createNormalTextureFromHeight } from './vegetationSystem';

const SHARED_PBR_TAG = '__phase5G4aSharedPbr';

/**
 * PHASE 5-G4a: 3エリア横断で共有する軽量プロシージャル PBR テクスチャパック。
 *
 * M1 iPad Air (8GB / 60FPS) VRAM バジェット設計:
 * - archConcreteNormalMap    : 512x512 RGBA8 (+Mip) ≈ 1.333 MB
 * - groundSurfaceRoughnessMap: 512x512 RG8   (+Mip) ≈ 0.667 MB
 * - curbColorMap             : 512x128 RGBA8 (+Mip) ≈ 0.333 MB
 * - roadMarkingMap           : 256x256 RGBA8 (+Mip) ≈ 0.333 MB
 * - roadMarkingRoughnessMap  : 256x256 RG8   (+Mip) ≈ 0.167 MB
 * 合計追加 VRAM（ミップマップ込み）: 約 2.83 MB（ベース 2.125 MB、3MB 上限以内）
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
 * 3エリア横断共有 PBR テクスチャパックを生成する（エンジン起動につき1回のみ生成）。
 */
export function createSharedPbrTextures(
  maxAnisotropy: number,
): SharedPbrTexturePack {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  const archMaps = buildSharedArchitecturalSurfaceMaps(aniso);
  const curbColorMap = buildSharedCurbColorMap(aniso);
  const roadMarkingMaps = buildSharedRoadMarkingMaps(aniso);

  const allTextures: THREE.Texture[] = [
    archMaps.normalMap,
    archMaps.roughnessMap,
    curbColorMap,
    roadMarkingMaps.colorMap,
    roadMarkingMaps.roughnessMap,
  ];

  let disposed = false;

  return {
    archConcreteNormalMap: archMaps.normalMap,
    groundSurfaceRoughnessMap: archMaps.roughnessMap,
    curbColorMap,
    roadMarkingMap: roadMarkingMaps.colorMap,
    roadMarkingRoughnessMap: roadMarkingMaps.roughnessMap,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
