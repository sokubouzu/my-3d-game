/**
 * INFRA-QUALITY-GUARD: 3D 配置の接地計算・海面クリアランス検証を担う純粋数学リーフモジュール。
 * - Three.js や他モジュールに一切依存しない（循環参照・TDZ 完全ゼロ、Node 単体テスト直接実行可）。
 * - 回転規約は Three.js の Y 軸回転および collisionWorld.ts / islandAreaConfig.ts と完全一致:
 *   wx = x + lx * cos(yaw) + lz * sin(yaw)
 *   wz = z - lx * sin(yaw) + lz * cos(yaw)
 */

export type GroundHeightSampler = (x: number, z: number) => number;

export interface FootprintGroundSample {
  /** フットプリント 9 点（中心＋4辺中点＋四隅）の最小地面高さ (m) */
  readonly minY: number;
  /** フットプリント 9 点の最大地面高さ (m) */
  readonly maxY: number;
  /** 中心点 (x, z) の地面高さ (m) */
  readonly centerY: number;
  /** 斜面の高低差 maxY - minY (m) */
  readonly slopeSpan: number;
}

export interface GroundedPlacementOptions {
  /** 最小地面高さからさらに地中へ埋め込む基準深さ (m, >= 0, 既定 0) */
  readonly embedDepth?: number;
  /** 傾斜差 slopeSpan に応じて追加する埋め込み係数 (>= 0, 既定 0) */
  readonly slopeEmbedFactor?: number;
  /** slopeSpan * slopeEmbedFactor による追加埋め込み量の上限 (m, >= 0) */
  readonly maxExtraSlopeEmbed?: number;
  /** 接地計算後の最終 Y 微調整オフセット (m, 既定 0) */
  readonly yOffset?: number;
  /** 任意: 最悪波頂点 Y (m)。指定時は海面クリアランス検証を実行する */
  readonly seaWaveMaxY?: number;
  /** 任意: seaWaveMaxY に対して要求する最小安全クリアランス (m, 既定 0) */
  readonly minSeaClearance?: number;
}

export interface GroundedPlacementResult {
  /** 確定配置 Y 座標 (m) */
  readonly y: number;
  /** 実際に適用した合計埋め込み深さ (m) */
  readonly embedApplied: number;
  /** 算出元フットプリント情報 */
  readonly footprint: FootprintGroundSample;
  /** seaWaveMaxY 指定時の (y - seaWaveMaxY)、未指定時は null */
  readonly seaClearance: number | null;
  /** 海面クリアランスが安全基準を満たすか（seaWaveMaxY 未指定時は true） */
  readonly isSeaClearanceSafe: boolean;
}

const FOOTPRINT_UNIT_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

/**
 * オブジェクトの中心＋4辺中点＋四隅（計 9 点）の地面高さをサンプリングし、
 * 斜面でも端が宙に浮かない基準高さ情報を返す。
 */
export function sampleFootprintMinGroundY(
  sampleGroundY: GroundHeightSampler,
  x: number,
  z: number,
  halfW: number,
  halfD: number,
  yawRad = 0,
): FootprintGroundSample {
  const hw = Math.max(0, halfW);
  const hd = Math.max(0, halfD);
  const cos = Math.cos(yawRad);
  const sin = Math.sin(yawRad);

  let centerY = 0;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < FOOTPRINT_UNIT_OFFSETS.length; i += 1) {
    const [ux, uz] = FOOTPRINT_UNIT_OFFSETS[i];
    const lx = ux * hw;
    const lz = uz * hd;
    const wx = x + lx * cos + lz * sin;
    const wz = z - lx * sin + lz * cos;
    const gy = sampleGroundY(wx, wz);

    if (i === 0) centerY = gy;
    if (gy < minY) minY = gy;
    if (gy > maxY) maxY = gy;
  }

  return {
    minY,
    maxY,
    centerY,
    slopeSpan: maxY - minY,
  };
}

/**
 * フットプリント最小地面高さから埋め込み深さ・傾斜連動埋め込みを適用した確定 Y 座標と、
 * 任意の海面波頂点クリアランス検証結果を返す。
 */
export function computeGroundedPlacementY(
  footprint: FootprintGroundSample,
  options: GroundedPlacementOptions = {},
): GroundedPlacementResult {
  const baseEmbed = Math.max(0, options.embedDepth ?? 0);
  const slopeFactor = Math.max(0, options.slopeEmbedFactor ?? 0);
  const rawSlopeExtra = Math.max(0, footprint.slopeSpan) * slopeFactor;
  const slopeExtra =
    options.maxExtraSlopeEmbed !== undefined
      ? Math.min(Math.max(0, options.maxExtraSlopeEmbed), rawSlopeExtra)
      : rawSlopeExtra;
  const embedApplied = baseEmbed + slopeExtra;
  const yOffset = options.yOffset ?? 0;
  const y = footprint.minY - embedApplied + yOffset;

  const hasWaveCheck =
    options.seaWaveMaxY !== undefined && Number.isFinite(options.seaWaveMaxY);
  const seaClearance = hasWaveCheck ? y - (options.seaWaveMaxY as number) : null;
  const minRequired = options.minSeaClearance ?? 0;
  const isSeaClearanceSafe =
    seaClearance === null ? true : seaClearance >= minRequired;

  return {
    y,
    embedApplied,
    footprint,
    seaClearance,
    isSeaClearanceSafe,
  };
}
