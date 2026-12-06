/**
 * PHASE 5-F3a: 雨天時の簡易屋根下判定（プレイヤー濡れ乾燥・歩行者雨具制御で共有）。
 * - 毎フレームの Raycaster は一切使用せず、実配置済み構造物（中央駅キャノピー・バスシェルター2基・
 *   ガソリンスタンドキャノピー・さくら中央公園東屋2基）の軽量 2D XZ 範囲チェック O(1) で判定する。
 * - コライダー変更なし・ゼロアロケーション。
 */

interface RoofRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface RoofCircle {
  readonly cx: number;
  readonly cz: number;
  readonly radiusSq: number;
}

const SHELTER_RECTS: readonly RoofRect[] = [
  // 中央駅南口エントランスキャノピー（cx=-33.5, cz=104, 庇前縁 x=-27.88, z=104±11.8）
  { minX: -34.2, maxX: -27.7, minZ: 92.1, maxZ: 115.9 },
  // 駅前ロータリー東側 バスシェルター北 (26.5, 95.5) 屋根範囲
  { minX: 25.2, maxX: 27.7, minZ: 92.7, maxZ: 98.3 },
  // 駅前ロータリー東側 バスシェルター南 (26.5, 112.5) 屋根範囲
  { minX: 25.2, maxX: 27.7, minZ: 109.7, maxZ: 115.3 },
  // 外周西道路沿い ガソリンスタンド キャノピー (-101, -76, yaw=PI, 給油ドライブイン屋根下)
  { minX: -112.5, maxX: -96.5, minZ: -84.5, maxZ: -67.5 },
  // PHASE 5-HOME1: 主人公の自宅1F室内＆玄関庇＆マイガレージ屋根下
  { minX: -45.7, maxX: -32.3, minZ: -27.7, maxZ: -17.9 },
  { minX: -41.7, maxX: -37.5, minZ: -18.2, maxZ: -16.3 },
  { minX: -52.1, maxX: -45.5, minZ: -27.7, maxZ: -18.7 },
];

const SHELTER_CIRCLES: readonly RoofCircle[] = [
  // さくら中央公園 東屋（南西）(33.5, -95.2)
  { cx: 33.5, cz: -95.2, radiusSq: 2.65 * 2.65 },
  // さくら中央公園 東屋（南東）(75.0, -95.2)
  { cx: 75.0, cz: -95.2, radiusSq: 2.65 * 2.65 },
];

/**
 * 指定ワールド XZ 座標が屋根・キャノピーの下にあるかどうかを O(1) で判定する。
 */
export function isPositionUnderRoof(x: number, z: number): boolean {
  for (let i = 0; i < SHELTER_RECTS.length; i += 1) {
    const r = SHELTER_RECTS[i];
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return true;
    }
  }
  for (let i = 0; i < SHELTER_CIRCLES.length; i += 1) {
    const c = SHELTER_CIRCLES[i];
    const dx = x - c.cx;
    const dz = z - c.cz;
    if (dx * dx + dz * dz <= c.radiusSq) {
      return true;
    }
  }
  return false;
}
