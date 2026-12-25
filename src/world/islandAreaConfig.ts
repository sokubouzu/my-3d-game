/**
 * PHASE 6-ISLAND1a: しおかぜじま（潮風島）の単一ソース配置・地形・コライダー・航路・NPC 定数。
 * - Three.js や他モジュールに一切依存しない純粋 TypeScript リーフモジュール（循環参照・TDZ 完全ゼロ）。
 * - 3D 地形・桟橋・案内所・灯台・GLB 資産・当たり判定 OBB・NPC・ミニマップ・全体マップのすべてが
 *   このファイルの座標定義を参照するため、見た目・接地・当たり判定・マップ表示が完全一致する。
 */

export const ISLAND_ROOT_NAME = 'ShiokazeIslandRoot';

/**
 * 数値で厳格担保する海面・波頂点・歩行面の安全クリアランス定数 (m)。
 * - 海面基準 Y = -1.25m
 * - 最大波頂点振幅（沖合）= +0.22m（最悪波頂点 Y = -1.03m、岸辺・桟橋近傍は 0.30x 減衰で <= -1.184m）
 * - 木製桟橋上面 Y = 0.55m / 下面 Y = 0.27m（最悪波頂点とのクリアランス >= 1.30m）
 * - 白砂ビーチ歩行限界 Y >= 0.20m（最悪波頂点とのクリアランス >= 1.23m）
 */
export const ISLAND_WATER_Y = -1.25;
export const ISLAND_OCEAN_MAX_WAVE_AMPLITUDE_M = 0.22;
export const ISLAND_PIER_Y = 0.55;
export const ISLAND_PIER_UNDERSIDE_Y = ISLAND_PIER_Y - 0.28; // +0.27m
export const ISLAND_MIN_WALKABLE_SAND_Y = 0.2;

/** 往復航路運賃・ショート航海秒数 */
export const ISLAND_FERRY_FARE_YEN = 300;
export const ISLAND_VOYAGE_DURATION_SEC = 16.5;

export interface IslandRect2D {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface IslandPoint2D {
  readonly x: number;
  readonly z: number;
}

export interface IslandPointPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export const ISLAND_WORLD_BOUNDS: IslandRect2D = {
  minX: -66.0,
  maxX: 66.0,
  minZ: -64.0,
  maxZ: 62.0,
};

/** 南西の木造桟橋（竹芝から着岸・乗船・帰還する拠点） */
export const ISLAND_PIER_RECT: IslandRect2D = {
  minX: -40.0,
  maxX: -28.0,
  minZ: 34.0,
  maxZ: 56.0,
};

/**
 * FIX-NPC1-POLISH: 南西木造桟橋の陸上接続スロープ板の単一ソース寸法。
 * 見た目板上面・CollisionWorld 歩行面・sampleIslandWalkableY のすべてがこの定義を共有し、
 * 足元めり込み (最大 -28.3cm) を 0mm へ根治する。
 */
export const ISLAND_PIER_SLOPE_SPEC = {
  minX: ISLAND_PIER_RECT.minX + 0.42, // -39.58
  maxX: ISLAND_PIER_RECT.maxX - 0.42, // -28.42
  minZ: 27.5,
  maxZ: 33.82,
  thickness: 0.2,
  endY: ISLAND_PIER_Y, // 0.55m (桟橋甲板上面と面一・Z方向4cm分離でZファイティングゼロ)
} as const;

/** 連続海岸線ガードの陸側安全マージン＆桟橋歩行安全範囲 */
export const ISLAND_SHORE_CLAMP_MARGIN_M = 0.35;
export const ISLAND_PIER_WALK_MIN_X = ISLAND_PIER_RECT.minX + 0.38; // -39.62
export const ISLAND_PIER_WALK_MAX_X = ISLAND_PIER_RECT.maxX - 0.38; // -28.38
export const ISLAND_PIER_WALK_MIN_Z = 25.5;
export const ISLAND_PIER_WALK_MAX_Z = ISLAND_PIER_RECT.maxZ - 0.45; // 55.55

/** しまの案内所（南西：桟橋を上がった正面東寄り） */
export const ISLAND_INFO_CENTER_RECT: IslandRect2D = {
  minX: -23.0,
  maxX: -14.0,
  minZ: 24.5,
  maxZ: 31.0,
};

/** しまの案内所 単一ソース寸法（木製デッキ・正面段差・本体コライダー・カウンター・係員床Y） */
export const ISLAND_INFO_CENTER_LAYOUT = {
  baseY: 1.4,
  stoneTopY: 1.55,
  deckTopY: 1.67,
  frontStepTopY: 1.535,
  counterTopY: 2.67, // deckTopY + 1.00m
  deckMinX: -23.55,
  deckMaxX: -13.45,
  deckMinZ: 24.0,
  deckMaxZ: 32.75,
  stepMinX: -21.5,
  stepMaxX: -15.5,
  stepMinZ: 32.75,
  stepMaxZ: 33.45,
  // 本体／カウンター背面コライダー（正面デッキ Z ∈ [31.08, 32.75] を完全開放）
  colliderMinX: -23.0,
  colliderMaxX: -14.0,
  colliderMinZ: 24.5,
  colliderMaxZ: 31.08,
} as const;

/** 案内所横の外置き「しおかぜじま マップ」看板の単一ソース配置 */
export const ISLAND_MAP_BOARD_POS = {
  x: -25.8,
  z: 28.2,
  yaw: 0.28,
} as const;

/** 北側高台「しおかぜ灯台」中心座標 */
export const ISLAND_LIGHTHOUSE_POS: IslandPoint2D = {
  x: 0.0,
  z: -43.0,
};

/** 北側高台「しおかぜ灯台」基礎・玄関ポーチ・3段石段・ドア敷居の単一ソース寸法 */
export const ISLAND_LIGHTHOUSE_LAYOUT = {
  baseY: 8.2,
  centerX: ISLAND_LIGHTHOUSE_POS.x,
  centerZ: ISLAND_LIGHTHOUSE_POS.z,
  plinthHeight: 2.1,
  plinthTopLocalY: 1.5,
  vestibuleWidth: 2.4,
  vestibuleFrontLocalZ: 4.3, // world Z = -38.70
  doorThresholdLocalY: 0.54, // world Y = 8.74
  steps: [
    { id: 'island_lh_step_1', localZMin: 5.35, localZMax: 5.85, width: 2.5, topLocalY: 0.18 },
    { id: 'island_lh_step_2', localZMin: 4.85, localZMax: 5.35, width: 2.46, topLocalY: 0.36 },
    { id: 'island_lh_step_3', localZMin: 4.3, localZMax: 4.85, width: 2.42, topLocalY: 0.54 },
  ] as const,
} as const;

/** 北側高台 絶景展望デッキ（灯台の手前・南側） */
export const ISLAND_DECK_RECT: IslandRect2D = {
  minX: -7.5,
  maxX: 7.5,
  minZ: -35.5,
  maxZ: -27.5,
};

/** 北側高台 絶景展望デッキの木製床上面 Y (m)（islandStructuresAndProps.ts の箱天端 lhBaseY - 0.08 + 0.14 と完全一致） */
export const ISLAND_DECK_TOP_Y = ISLAND_LIGHTHOUSE_LAYOUT.baseY + 0.06; // 8.26m

/** 案内所窓口インタラクト（たけしば ゆき きっぷ購入＆無料帰還救済） */
export const ISLAND_TICKET_DESK_SPEC = {
  x: -18.5,
  y: ISLAND_INFO_CENTER_LAYOUT.deckTopY,
  z: 32.0,
  interactRange: 4.6,
} as const;

/** 桟橋先端の乗船口＆上陸安全スポーン地点 */
export const ISLAND_BOARDING_SPEC = {
  interactX: -34.0,
  interactY: ISLAND_PIER_Y,
  interactZ: 53.0,
  interactRange: 5.5,
  disembarkX: -34.0,
  disembarkY: ISLAND_PIER_Y,
  disembarkZ: 47.0,
  disembarkYaw: Math.PI,
} as const;

export const ISLAND_ARRIVAL_SPAWN_POSE: IslandPointPose = {
  x: ISLAND_BOARDING_SPEC.disembarkX,
  y: ISLAND_BOARDING_SPEC.disembarkY,
  z: ISLAND_BOARDING_SPEC.disembarkZ,
  yaw: ISLAND_BOARDING_SPEC.disembarkYaw,
};

/** 桟橋横に着岸待機する海賊船（pirate_ship.glb）の停泊基準 */
export const ISLAND_DOCKED_SHIP_POSE = {
  x: -34.0,
  z: 62.5,
  yaw: Math.PI * 0.5,
  length: 20.5,
  beam: 6.6,
} as const;

/**
 * 角度 theta（atan2(z, x)）における島の歩行可能海岸線半径 (m) を返す。
 * 約 50m〜58m の有機的な島シルエット（南の穏やかな白砂ビーチ湾・東の海賊の入り江・北の灯台岬）。
 */
export function getIslandShoreRadiusAtAngle(theta: number): number {
  const base = 51.0;
  const northHeadland = 5.5 * Math.cos(theta + Math.PI * 0.5);
  const organicLobe =
    3.6 * Math.cos(theta * 2.0 - 0.35) +
    2.4 * Math.sin(theta * 3.0 + 0.85) -
    1.6 * Math.cos(theta * 5.0 + 0.4);
  // 南のビーチ湾（theta ≈ +PI/2）を少し内側に穏やかに湾入させる
  const southDiff = Math.atan2(
    Math.sin(theta - Math.PI * 0.5),
    Math.cos(theta - Math.PI * 0.5),
  );
  const southBay = -5.2 * Math.exp(-(southDiff * southDiff) / 0.28);
  // 東側の海賊の入り江（theta ≈ 0.04）を軽く湾入させて巨岩・宝箱を映えさせる
  const eastDiff = Math.atan2(Math.sin(theta - 0.06), Math.cos(theta - 0.06));
  const eastCove = -3.8 * Math.exp(-(eastDiff * eastDiff) / 0.14);
  // 南西の桟橋入江（theta ≈ 2.27 rad）をややフラットに引き込んで桟橋と自然接続
  const swDiff = Math.atan2(Math.sin(theta - 2.3), Math.cos(theta - 2.3));
  const swPierCut = -4.5 * Math.exp(-(swDiff * swDiff) / 0.12);

  return Math.max(
    41.5,
    Math.min(58.5, base + northHeadland + organicLobe + southBay + eastCove + swPierCut),
  );
}

/**
 * 座標 (x, z) から島の歩行可能海岸線までの符号付き距離 (m)。
 * 負 = 陸側、0 = 砂浜歩行境界線、正 = 海側。
 */
export function getIslandShoreSignedDist(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const theta = Math.atan2(z, x);
  return r - getIslandShoreRadiusAtAngle(theta);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * しおかぜじま全体の解析的ハイトフィールド (m)。
 * 3D 地形メッシュ・CollisionWorld 接地・OBB・NPC・GLB 配置のすべてがこの関数を単一ソースとして使用する。
 */
export function sampleIslandGroundY(x: number, z: number): number {
  // 1) 南西の木造桟橋エリア（完全平坦 Y = 0.55m）
  if (
    x >= ISLAND_PIER_RECT.minX &&
    x <= ISLAND_PIER_RECT.maxX &&
    z >= ISLAND_PIER_RECT.minZ &&
    z <= ISLAND_PIER_RECT.maxZ
  ) {
    return ISLAND_PIER_Y;
  }

  const shoreSigned = getIslandShoreSignedDist(x, z);

  // 2) 基本の島の高さ（中心から海岸線へなだらかに低下、海岸線外は海底 -2.8m へ沈降）
  let h = 1.65;

  // 中央の森の穏やかな起伏
  h +=
    Math.sin(x * 0.085 + 0.4) * Math.cos(z * 0.078 - 0.2) * 0.42 +
    Math.sin(x * 0.14 - z * 0.12) * 0.16;

  // 南側白砂ビーチ（Z > 16）を海に向けて緩やかな砂浜スロープに整形
  const beachFactor = smoothstep(14.0, 32.0, z) * (1 - smoothstep(28.0, 44.0, Math.abs(x - 6.0)));
  h = h * (1 - beachFactor * 0.65) + 0.92 * (beachFactor * 0.65);

  // しまの案内所テラス（平坦 Y = 1.15m で基礎・カウンター・NPC 接地を完全安定化）
  const infoDistX = Math.max(0, Math.abs(x - -18.5) - 6.5);
  const infoDistZ = Math.max(0, Math.abs(z - 28.0) - 6.2);
  const infoDist = Math.hypot(infoDistX, infoDistZ);
  const infoBlend = 1 - smoothstep(0.0, 4.5, infoDist);
  h = h * (1 - infoBlend) + 1.15 * infoBlend;

  // 東側「海賊の入り江」の平坦な砂利・岩床（Y ≈ 0.95m .. 1.25m）
  const coveDist = Math.hypot((x - 39.5) * 0.85, z - 2.0);
  const coveBlend = 1 - smoothstep(6.0, 14.5, coveDist);
  h = h * (1 - coveBlend) + 1.05 * coveBlend;
  // 宝箱の石台まわり
  const chestDist = Math.hypot(x - 44.5, z - 2.0);
  const chestBlend = 1 - smoothstep(2.0, 4.2, chestDist);
  h = h * (1 - chestBlend) + 1.25 * chestBlend;

  // 北側「しおかぜ灯台」高台プラトー（Y = 8.2m、広い円形岬）
  const hillDist = Math.hypot(x - 0.0, (z + 39.0) * 1.05);
  const hillPlateau = 1 - smoothstep(12.2, 23.5, hillDist);
  h = Math.max(h, 1.4 + hillPlateau * 6.8);

  // 展望デッキ＆灯台足元の完全平坦化（Y = 8.2m）
  const topFlatX = Math.max(0, Math.abs(x) - 8.5);
  const topFlatZ = Math.max(0, Math.abs(z + 37.5) - 9.5);
  const topFlatDist = Math.hypot(topFlatX, topFlatZ);
  const topFlatBlend = 1 - smoothstep(0.0, 4.5, topFlatDist);
  h = h * (1 - topFlatBlend) + 8.2 * topFlatBlend;

  // 灯台高台へ登る南側アプローチスロープ（X ∈ [-5.2, 5.2], Z ∈ [-28, -6]、勾配 <= 18°）
  if (z >= -29.0 && z <= -4.0) {
    const lateral = Math.abs(x);
    const rampMask = 1 - smoothstep(3.6, 6.2, lateral);
    if (rampMask > 0.001) {
      const rampT = smoothstep(-5.5, -27.5, z);
      const rampY = 1.65 + rampT * (8.2 - 1.65);
      h = h * (1 - rampMask) + rampY * rampMask;
    }
  }

  // 海岸線縁の滑らかな砂浜〜海底スロープ
  if (shoreSigned > -9.5) {
    const edgeT = smoothstep(-9.5, 0.0, shoreSigned);
    // 歩行可能海岸線 (shoreSigned = 0) でも必ず >= ISLAND_MIN_WALKABLE_SAND_Y (0.20m) 以上を担保
    const nearWaterH = 0.28 + 0.14 * (1 - smoothstep(-2.0, 0.0, shoreSigned));
    // 高台岬の北岸は急峻な海食崖として残す
    const cliffProtect = (1 - smoothstep(14.0, 26.0, hillDist)) * 0.6;
    // 案内所テラス＋正面デッキ＋段差の南西角が海岸スロープで削られないよう平坦保護
    const infoCoreX = Math.max(0, Math.abs(x - -18.5) - 5.4);
    const infoCoreZ = Math.max(0, Math.abs(z - 28.4) - 5.2);
    const infoCoreDist = Math.hypot(infoCoreX, infoCoreZ);
    const infoProtect =
      (1 - smoothstep(0.0, 2.8, infoCoreDist)) *
      (1 - smoothstep(-1.4, -0.2, shoreSigned));
    const shoreProtect = Math.max(cliffProtect, infoProtect);
    const blendedEdge =
      h * (1 - edgeT * (1 - shoreProtect)) + nearWaterH * (edgeT * (1 - shoreProtect));
    h = blendedEdge;
  }

  if (shoreSigned > 0.0) {
    const seaDropT = smoothstep(0.0, 12.0, shoreSigned);
    const submergedH = Math.min(h, 0.28) * (1 - seaDropT) + -2.85 * seaDropT;
    h = submergedH;
  }

  // 桟橋付け根ランプ（Z ∈ [28.5, 34.0], X ∈ [-40.0, -28.0]）：陸地から桟橋 Y = 0.55m へ段差なく接続
  if (
    x >= ISLAND_PIER_RECT.minX - 0.5 &&
    x <= ISLAND_PIER_RECT.maxX + 0.5 &&
    z >= 27.5 &&
    z <= ISLAND_PIER_RECT.minZ + 0.5
  ) {
    const rampX =
      1 -
      smoothstep(
        5.5,
        6.6,
        Math.abs(x - (ISLAND_PIER_RECT.minX + ISLAND_PIER_RECT.maxX) * 0.5),
      );
    const rampZ = smoothstep(27.5, ISLAND_PIER_RECT.minZ, z);
    const mix = rampX * rampZ;
    h = h * (1 - mix) + ISLAND_PIER_Y * mix;
  }

  return h;
}

let cachedPierSlopeStartY: number | null = null;

/**
 * FIX-NPC1-POLISH: 桟橋陸上接続スロープ北端 (Z=27.5) の開始上面高さ Y (m) を返す。
 */
export function getIslandPierSlopeStartY(): number {
  if (cachedPierSlopeStartY === null) {
    const pCx = (ISLAND_PIER_RECT.minX + ISLAND_PIER_RECT.maxX) * 0.5;
    cachedPierSlopeStartY = sampleIslandGroundY(pCx, ISLAND_PIER_SLOPE_SPEC.minZ);
  }
  return cachedPierSlopeStartY;
}

/**
 * FIX-NPC1-POLISH: 桟橋陸上接続スロープ板の上面 Y 座標 (m) を単一ソースで返す。
 */
export function sampleIslandPierSlopeTopY(z: number): number {
  const startY = getIslandPierSlopeStartY();
  const endY = ISLAND_PIER_SLOPE_SPEC.endY;
  if (z <= ISLAND_PIER_SLOPE_SPEC.minZ) return startY;
  if (z >= ISLAND_PIER_SLOPE_SPEC.maxZ) return endY;
  const t =
    (z - ISLAND_PIER_SLOPE_SPEC.minZ) /
    (ISLAND_PIER_SLOPE_SPEC.maxZ - ISLAND_PIER_SLOPE_SPEC.minZ);
  return startY + (endY - startY) * t;
}

/**
 * FIX-ISLAND3a-NPC / FIX-NPC1-POLISH:
 * 桟橋・桟橋陸上接続スロープ・案内所デッキ／正面段差・灯台展望デッキ・灯台入口石段・陸地地形を統合した
 * しおかぜじま単一ソースの歩行面高さ (m) を返す（ゼロアロケーション）。
 */
export function sampleIslandWalkableY(x: number, z: number): number {
  if (
    x >= ISLAND_PIER_RECT.minX &&
    x <= ISLAND_PIER_RECT.maxX &&
    z >= ISLAND_PIER_RECT.minZ &&
    z <= ISLAND_PIER_RECT.maxZ
  ) {
    return ISLAND_PIER_Y;
  }
  if (
    x >= ISLAND_PIER_SLOPE_SPEC.minX &&
    x <= ISLAND_PIER_SLOPE_SPEC.maxX &&
    z >= ISLAND_PIER_SLOPE_SPEC.minZ &&
    z <= ISLAND_PIER_RECT.minZ
  ) {
    const slopeY = sampleIslandPierSlopeTopY(z);
    const groundY = sampleIslandGroundY(x, z);
    return slopeY > groundY ? slopeY : groundY;
  }
  if (
    x >= ISLAND_INFO_CENTER_LAYOUT.deckMinX &&
    x <= ISLAND_INFO_CENTER_LAYOUT.deckMaxX &&
    z >= ISLAND_INFO_CENTER_LAYOUT.deckMinZ &&
    z <= ISLAND_INFO_CENTER_LAYOUT.deckMaxZ
  ) {
    return ISLAND_INFO_CENTER_LAYOUT.deckTopY;
  }
  if (
    x >= ISLAND_INFO_CENTER_LAYOUT.stepMinX &&
    x <= ISLAND_INFO_CENTER_LAYOUT.stepMaxX &&
    z >= ISLAND_INFO_CENTER_LAYOUT.stepMinZ &&
    z <= ISLAND_INFO_CENTER_LAYOUT.stepMaxZ
  ) {
    return ISLAND_INFO_CENTER_LAYOUT.frontStepTopY;
  }
  if (
    x >= ISLAND_DECK_RECT.minX &&
    x <= ISLAND_DECK_RECT.maxX &&
    z >= ISLAND_DECK_RECT.minZ &&
    z <= ISLAND_DECK_RECT.maxZ
  ) {
    return ISLAND_DECK_TOP_Y;
  }
  for (let i = 0; i < ISLAND_LIGHTHOUSE_LAYOUT.steps.length; i += 1) {
    const st = ISLAND_LIGHTHOUSE_LAYOUT.steps[i];
    if (
      Math.abs(x - ISLAND_LIGHTHOUSE_POS.x) <= st.width * 0.5 &&
      z >= ISLAND_LIGHTHOUSE_POS.z + st.localZMin &&
      z <= ISLAND_LIGHTHOUSE_POS.z + st.localZMax
    ) {
      return ISLAND_LIGHTHOUSE_LAYOUT.baseY + st.topLocalY;
    }
  }
  return sampleIslandGroundY(x, z);
}

/**
 * FIX-ISLAND3a-NPC: NPC の足元立ち高さ (m) を単一ソースで算出する。
 * 初期配置で明示 floorY が指定されている場合はそれを優先し、それ以外および移動中は sampleIslandWalkableY を使用する。
 */
export function resolveIslandNpcFloorY(
  spec: Pick<IslandNpcSpec, 'x' | 'z' | 'floorY'>,
  x = spec.x,
  z = spec.z,
): number {
  if (spec.floorY !== undefined && x === spec.x && z === spec.z) {
    return spec.floorY;
  }
  return sampleIslandWalkableY(x, z);
}

export interface IslandShoreClampResult {
  x: number;
  z: number;
  clamped: boolean;
}

/**
 * 座標 (x, z) が木造桟橋または陸側接続スロープの安全歩行範囲内かどうかを判定する。
 */
export function isPointInIslandPierWalkZone(x: number, z: number): boolean {
  return (
    x >= ISLAND_PIER_WALK_MIN_X &&
    x <= ISLAND_PIER_WALK_MAX_X &&
    z >= ISLAND_PIER_WALK_MIN_Z &&
    z <= ISLAND_PIER_WALK_MAX_Z
  );
}

/**
 * FIX-ISLAND1a-2: しおかぜじま滞在中のプレイヤーを深い海へ絶対に入れさせないゼロアロケーション連続ガード。
 * - 桟橋・接続スロープの安全歩行範囲内はそのまま許可。
 * - 桟橋脇や先端から海側へ出た場合は桟橋安全矩形内へクランプ。
 * - それ以外の全海岸線では getIslandShoreRadiusAtAngle(theta) - margin および最低砂浜高 >= 0.20m を二重担保。
 */
export function clampIslandPlayerToSafeLand(
  x: number,
  z: number,
  out: IslandShoreClampResult,
): boolean {
  // Case 1: 桟橋・スロープ歩行安全範囲内
  if (isPointInIslandPierWalkZone(x, z)) {
    out.x = x;
    out.z = z;
    out.clamped = false;
    return false;
  }

  // Case 2: 桟橋周辺で手すり脇・先端から海へ出ようとした場合
  if (
    z >= 31.4 &&
    z <= ISLAND_PIER_RECT.maxZ + 6.0 &&
    x >= ISLAND_PIER_RECT.minX - 6.0 &&
    x <= ISLAND_PIER_RECT.maxX + 6.0
  ) {
    const shoreSigned = getIslandShoreSignedDist(x, z);
    if (
      shoreSigned <= -ISLAND_SHORE_CLAMP_MARGIN_M &&
      sampleIslandGroundY(x, z) >= ISLAND_MIN_WALKABLE_SAND_Y
    ) {
      out.x = x;
      out.z = z;
      out.clamped = false;
      return false;
    }
    const pastTip =
      z > ISLAND_PIER_WALK_MAX_Z &&
      x >= ISLAND_PIER_RECT.minX - 2.0 &&
      x <= ISLAND_PIER_RECT.maxX + 2.0;
    const besidePierRail =
      z >= 33.6 &&
      ((x < ISLAND_PIER_WALK_MIN_X && x >= ISLAND_PIER_RECT.minX - 2.5) ||
        (x > ISLAND_PIER_WALK_MAX_X && x <= ISLAND_PIER_RECT.maxX + 2.5));
    if (pastTip || besidePierRail) {
      out.x = Math.max(ISLAND_PIER_WALK_MIN_X, Math.min(ISLAND_PIER_WALK_MAX_X, x));
      out.z = Math.max(ISLAND_PIER_WALK_MIN_Z, Math.min(ISLAND_PIER_WALK_MAX_Z, z));
      out.clamped = true;
      return true;
    }
  }

  // Case 3: 一般海岸線＆水深二重ガード
  const r = Math.hypot(x, z);
  const theta = Math.atan2(z, x);
  const maxSafeR = Math.max(
    10.0,
    getIslandShoreRadiusAtAngle(theta) - ISLAND_SHORE_CLAMP_MARGIN_M,
  );
  let cx = x;
  let cz = z;
  let clamped = false;
  if (r > maxSafeR && r > 1e-5) {
    const scale = maxSafeR / r;
    cx *= scale;
    cz *= scale;
    clamped = true;
  }

  for (let iter = 0; iter < 8; iter += 1) {
    if (sampleIslandGroundY(cx, cz) >= ISLAND_MIN_WALKABLE_SAND_Y) {
      break;
    }
    const cr = Math.hypot(cx, cz);
    if (cr <= 1.0) break;
    const nr = Math.max(0, cr - 0.5);
    const scale = nr / cr;
    cx *= scale;
    cz *= scale;
    clamped = true;
  }

  out.x = cx;
  out.z = cz;
  out.clamped = clamped;
  return clamped;
}

/**
 * CPU 側でシェーダーと同一のしおかぜじま波高 (m) をサンプリングする軽量関数（ゼロアロケーション）。
 */
export function sampleIslandOceanWaveOffset(
  worldX: number,
  worldZ: number,
  timeSec: number,
): number {
  const shoreSigned = getIslandShoreSignedDist(worldX, worldZ);
  const inPierZone =
    worldX > ISLAND_PIER_RECT.minX - 5.0 &&
    worldX < ISLAND_PIER_RECT.maxX + 5.0 &&
    worldZ > ISLAND_PIER_RECT.minZ - 3.0 &&
    worldZ < ISLAND_PIER_RECT.maxZ + 6.0;
  const rawOffshore = inPierZone
    ? Math.max(0, (worldZ - ISLAND_PIER_RECT.maxZ) / 22.0)
    : Math.max(0, Math.min(1, shoreSigned / 24.0));
  const ampScale = 0.25 + 0.75 * rawOffshore;

  const w1 = Math.sin(worldX * 0.044 + worldZ * 0.029 + timeSec * 1.12) * 0.095;
  const w2 = Math.sin(-worldX * 0.028 + worldZ * 0.058 + timeSec * 1.42) * 0.068;
  const w3 = Math.cos(worldX * 0.088 - worldZ * 0.074 + timeSec * 1.95) * 0.036;
  const w4 = Math.sin(worldX * 0.13 + worldZ * 0.105 - timeSec * 2.35) * 0.02;
  const disp = (w1 + w2 + w3 + w4) * ampScale;
  return Math.max(
    -ISLAND_OCEAN_MAX_WAVE_AMPLITUDE_M,
    Math.min(ISLAND_OCEAN_MAX_WAVE_AMPLITUDE_M, disp),
  );
}

export type IslandFacilityKind =
  | 'pier'
  | 'info_center'
  | 'lighthouse'
  | 'deck'
  | 'cove'
  | 'beach';

export interface IslandBuildingRect {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly maxY: number;
  readonly kind: IslandFacilityKind;
  readonly label: string;
}

/** 全体マップ・ミニマップ用の主要構造物フットプリント */
export const ISLAND_BUILDING_COLLIDERS: readonly IslandBuildingRect[] = [
  {
    id: 'island_info_center',
    minX: ISLAND_INFO_CENTER_RECT.minX,
    maxX: ISLAND_INFO_CENTER_RECT.maxX,
    minZ: ISLAND_INFO_CENTER_RECT.minZ,
    maxZ: ISLAND_INFO_CENTER_RECT.maxZ,
    maxY: 5.5,
    kind: 'info_center',
    label: 'しまの あんないじょ',
  },
  {
    id: 'island_lighthouse_tower',
    minX: -4.4,
    maxX: 4.4,
    minZ: -47.4,
    maxZ: -38.6,
    maxY: 28.0,
    kind: 'lighthouse',
    label: 'しおかぜ とうだい',
  },
  {
    id: 'island_observation_deck',
    minX: ISLAND_DECK_RECT.minX,
    maxX: ISLAND_DECK_RECT.maxX,
    minZ: ISLAND_DECK_RECT.minZ,
    maxZ: ISLAND_DECK_RECT.maxZ,
    maxY: 9.6,
    kind: 'deck',
    label: 'てんぼう デッキ',
  },
  {
    id: 'island_pirate_cove_arch',
    minX: 38.0,
    maxX: 49.5,
    minZ: -6.5,
    maxZ: 10.5,
    maxY: 7.5,
    kind: 'cove',
    label: 'かいぞく の いりえ',
  },
];

/** 2D マップ用海岸線ポリゴン（28頂点、getIslandShoreRadiusAtAngle と完全同期） */
export const ISLAND_OUTLINE_POLYGON: readonly IslandPoint2D[] = (() => {
  const pts: IslandPoint2D[] = [];
  const count = 28;
  for (let i = 0; i < count; i += 1) {
    const theta = (i / count) * Math.PI * 2;
    const r = getIslandShoreRadiusAtAngle(theta);
    pts.push({
      x: Math.round(Math.cos(theta) * r * 10) / 10,
      z: Math.round(Math.sin(theta) * r * 10) / 10,
    });
  }
  return pts;
})();

/** 3D 散策路・2D マップで共用する小道ポリライン */
export const ISLAND_TRAIL_POLYLINES: ReadonlyArray<readonly IslandPoint2D[]> = [
  // 桟橋 → 案内所 → 白砂ビーチ
  [
    { x: -34.0, z: 28.5 },
    { x: -27.8, z: 29.4 },
    { x: -23.0, z: 33.5 },
    { x: -18.5, z: 34.2 },
    { x: -8.0, z: 31.0 },
    { x: 6.0, z: 27.5 },
    { x: 20.0, z: 26.5 },
  ],
  // 案内所北 → 中央の森 → 灯台スロープ → 展望デッキ
  [
    { x: -18.5, z: 23.5 },
    { x: -11.5, z: 12.0 },
    { x: -3.0, z: 2.0 },
    { x: 0.0, z: -7.0 },
    { x: 0.0, z: -18.0 },
    { x: 0.0, z: -28.0 },
  ],
  // 中央の森 → 東側 海賊の入り江
  [
    { x: -3.0, z: 2.0 },
    { x: 10.0, z: 3.5 },
    { x: 22.0, z: 2.5 },
    { x: 34.0, z: 2.0 },
    { x: 42.0, z: 2.0 },
  ],
];

export interface IslandPropPlacement {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

/** 南側白砂ビーチ：beach_umbrella.glb（6基） */
export const ISLAND_UMBRELLA_PLACEMENTS: readonly IslandPropPlacement[] = [
  { x: -6.5, z: 35.5, yaw: 0.25, scale: 1.0 },
  { x: 2.5, z: 36.8, yaw: 1.4, scale: 1.05 },
  { x: 11.5, z: 35.8, yaw: -0.7, scale: 0.96 },
  { x: 20.5, z: 33.0, yaw: 2.1, scale: 1.04 },
  { x: -1.5, z: 28.0, yaw: 0.85, scale: 0.98 },
  { x: 15.0, z: 26.8, yaw: -1.55, scale: 1.0 },
];

/** 南側白砂ビーチ：beach_chair.glb（8脚） */
export const ISLAND_CHAIR_PLACEMENTS: readonly IslandPropPlacement[] = [
  { x: -8.0, z: 36.2, yaw: 0.12, scale: 1.0 },
  { x: -5.0, z: 36.0, yaw: -0.18, scale: 1.0 },
  { x: 1.0, z: 37.5, yaw: 0.08, scale: 1.0 },
  { x: 4.0, z: 37.4, yaw: -0.12, scale: 1.0 },
  { x: 10.0, z: 36.5, yaw: 0.24, scale: 1.0 },
  { x: 13.0, z: 36.4, yaw: -0.14, scale: 1.0 },
  { x: 19.0, z: 33.8, yaw: 0.35, scale: 1.0 },
  { x: 22.0, z: 33.4, yaw: 0.05, scale: 1.0 },
];

/** 南側白砂ビーチ：beach_ball.glb（4個） */
export const ISLAND_BALL_PLACEMENTS: readonly IslandPropPlacement[] = [
  { x: -2.5, z: 38.0, yaw: 0.4, scale: 1.0 },
  { x: 7.4, z: 37.2, yaw: 1.9, scale: 0.92 },
  { x: 16.5, z: 34.5, yaw: -0.8, scale: 1.08 },
  { x: 8.5, z: 30.8, yaw: 2.5, scale: 0.95 },
];

/**
 * gray_big_rock.glb（幅 1.0 基準）の実測比率（底面空洞・開放リム対策の単一ソース定数）。
 */
export const ISLAND_ROCK_DEPTH_RATIO = 0.808;
export const ISLAND_ROCK_HEIGHT_RATIO = 0.4245;
export const ISLAND_ROCK_MAX_RIM_RATIO = 0.149;

export interface IslandRockPlacement {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch?: number;
  readonly roll?: number;
  readonly targetWidth: number;
  readonly embedDepth: number;
  readonly yOffset?: number;
  readonly addCollider: boolean;
  readonly colliderScale?: number;
  readonly colliderWidthScale?: number;
  readonly colliderDepthScale?: number;
}

export interface IslandRockFootprintGround {
  readonly centerY: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface IslandRockResolvedTransform {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly baseY: number;
  readonly embedOffset: number;
  readonly scaleFactor: number;
  readonly ground: IslandRockFootprintGround;
  readonly colliderWidth: number;
  readonly colliderDepth: number;
  readonly colliderMinY: number;
  readonly colliderMaxY: number;
}

/**
 * gray_big_rock.glb（海賊の入り江・岩の門・灯台崖・海岸磯場 計15基）。
 * - FIX-ISLAND1a: 底面空洞の浮遊アーチ岩（cove_rock_arch_cap）を完全廃止し、
 *   入口は左右2基の巨岩を深く地面に埋めて並べる「岩の門（ゲート）」構成へ変更。
 */
export const ISLAND_ROCK_PLACEMENTS: readonly IslandRockPlacement[] = [
  // 海賊の入り江：北・東・南を囲む巨岩群
  { id: 'cove_rock_n1', x: 41.2, z: -8.2, yaw: 0.4, targetWidth: 11.2, embedDepth: 2.0, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'cove_rock_n2', x: 48.2, z: -4.2, yaw: 1.5, targetWidth: 9.8, embedDepth: 1.8, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'cove_rock_e1', x: 51.0, z: 2.2, yaw: 2.3, targetWidth: 11.4, embedDepth: 2.1, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'cove_rock_s1', x: 48.2, z: 9.2, yaw: -0.8, targetWidth: 10.0, embedDepth: 1.8, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'cove_rock_s2', x: 40.8, z: 11.8, yaw: 0.9, targetWidth: 9.4, embedDepth: 1.7, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  // 海賊の入り江 入口「岩の門（ゲート）」：左右2基の巨岩を深く地面に埋めて配置（頭上浮遊アーチ岩を完全廃止）
  { id: 'cove_rock_gate_n', x: 34.8, z: -5.8, yaw: 1.85, targetWidth: 8.6, embedDepth: 1.6, addCollider: true, colliderWidthScale: 0.8, colliderDepthScale: 0.66 },
  { id: 'cove_rock_gate_s', x: 34.4, z: 9.6, yaw: -1.35, targetWidth: 8.4, embedDepth: 1.6, addCollider: true, colliderWidthScale: 0.8, colliderDepthScale: 0.66 },

  // 北側「しおかぜ灯台」高台の崖擁壁ロック（斜面足元へ深く接地埋め込み）
  { id: 'cliff_rock_w1', x: -20.0, z: -34.0, yaw: 0.7, targetWidth: 11.2, embedDepth: 2.0, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'cliff_rock_w2', x: -18.5, z: -48.5, yaw: 2.1, targetWidth: 10.8, embedDepth: 2.0, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'cliff_rock_n1', x: 0.0, z: -54.8, yaw: -0.5, targetWidth: 12.2, embedDepth: 2.2, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'cliff_rock_e1', x: 18.8, z: -46.5, yaw: 1.2, targetWidth: 11.2, embedDepth: 2.0, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'cliff_rock_e2', x: 20.0, z: -33.5, yaw: -1.8, targetWidth: 10.6, embedDepth: 1.9, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },

  // 西岸・南東磯場の風景ロック
  { id: 'shore_rock_w1', x: -46.2, z: 8.0, yaw: 0.4, targetWidth: 9.8, embedDepth: 1.8, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'shore_rock_w2', x: -41.5, z: -18.5, yaw: 2.6, targetWidth: 10.4, embedDepth: 1.9, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
  { id: 'shore_rock_se', x: 35.5, z: 27.5, yaw: -0.9, targetWidth: 8.8, embedDepth: 1.6, addCollider: true, colliderWidthScale: 0.82, colliderDepthScale: 0.68 },
];

/**
 * 岩の設置フットプリント周囲 9 点（中心＋4辺＋4隅）の地面高さをサンプリングする。
 * 斜面でも底面の隙間や中空リムが露出しないよう最小高 minY を基準に埋め込み計算する。
 */
export function sampleIslandRockFootprintGround(
  x: number,
  z: number,
  targetWidth: number,
  yaw: number,
): IslandRockFootprintGround {
  const rx = targetWidth * 0.5;
  const rz = targetWidth * ISLAND_ROCK_DEPTH_RATIO * 0.5;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);

  const offsets: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [rx, 0],
    [-rx, 0],
    [0, rz],
    [0, -rz],
    [rx * 0.75, rz * 0.75],
    [-rx * 0.75, rz * 0.75],
    [rx * 0.75, -rz * 0.75],
    [-rx * 0.75, -rz * 0.75],
  ];

  let centerY = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < offsets.length; i += 1) {
    const [lx, lz] = offsets[i];
    const wx = x + lx * cos + lz * sin;
    const wz = z - lx * sin + lz * cos;
    const gy = sampleIslandGroundY(wx, wz);
    if (i === 0) centerY = gy;
    if (gy < minY) minY = gy;
    if (gy > maxY) maxY = gy;
  }
  return { centerY, minY, maxY };
}

/**
 * 岩 1 基の接地埋め込み済み描画姿勢と実寸 OBB コライダー寸法を単一ソースで算出する。
 */
export function resolveIslandRockTransform(
  rp: IslandRockPlacement,
): IslandRockResolvedTransform {
  const ground = sampleIslandRockFootprintGround(rp.x, rp.z, rp.targetWidth, rp.yaw);
  const embedOffset = Math.max(
    1.25,
    Math.min(2.25, Math.max(rp.embedDepth, rp.targetWidth * 0.185)),
  );
  const baseY = ground.minY - embedOffset + (rp.yOffset ?? 0);
  const scaleFactor = rp.targetWidth / 10.0;
  const colliderWidth =
    rp.targetWidth * (rp.colliderWidthScale ?? rp.colliderScale ?? 0.82);
  const colliderDepth = rp.targetWidth * (rp.colliderDepthScale ?? 0.68);
  const colliderMinY = ground.minY - 3.0;
  const colliderMaxY = Math.max(
    ground.maxY + 2.5,
    baseY + rp.targetWidth * ISLAND_ROCK_HEIGHT_RATIO + 1.0,
  );
  return {
    id: rp.id,
    x: rp.x,
    z: rp.z,
    yaw: rp.yaw,
    baseY,
    embedOffset,
    scaleFactor,
    ground,
    colliderWidth,
    colliderDepth,
    colliderMinY,
    colliderMaxY,
  };
}

/** 海賊の宝箱（tresure_chest.glb — 東側入り江の奥にシンボリック配置） */
export const ISLAND_TREASURE_CHEST_PLACEMENT = {
  x: 44.5,
  z: 2.0,
  yaw: -Math.PI * 0.5,
  targetWidth: 1.35,
} as const;

/** 沖合を回遊するホオジロザメ（great_white_shark.glb）の軌道・喫水・泳ぎ揺れ定義 */
export const ISLAND_SHARK_ORBIT = {
  centerX: 69.0,
  centerZ: 18.0,
  radiusX: 20.0,
  radiusZ: 31.0,
  speedRadSec: 0.145,
  targetLengthMeters: 5.0,
  submergeOffsetY: -1.1,
  // 実測全長 5.0m 時 height=1.661m → 0.665 喫水で腹が -1.10m、胴体中心 -0.40m、背びれ先端 +0.56m が水面から突出
  submergeHeightRatio: 0.665,
  diveAmplitudeMeters: 0.13,
  diveSpeedRadSec: 0.52,
  diveCenterOffsetMeters: -0.02,
  swaySpeedRadSec: 2.9,
  swayYawAmplitudeRad: 0.055,
  swayRollAmplitudeRad: 0.045,
  bankRollBiasRad: 0.08,
} as const;

export interface IslandSharkPoseYOut {
  rootY: number;
  bellyBottomY: number;
  dorsalTipY: number;
  waterlineLocalY: number;
  divePitchRad: number;
}

/**
 * サメの正規化全高と水面高から、胴体大部分が水面下に沈み背びれ・尾びれ先端が水面を切る
 * リアルな水深 Y と潜航ピッチ角を計算する（ゼロアロケーション）。
 */
export function computeIslandSharkPoseY(
  waterSurfaceY: number,
  sharkNormalizedHeight: number,
  timeSec: number,
  out: IslandSharkPoseYOut,
): IslandSharkPoseYOut {
  const safeH = Math.max(0.4, sharkNormalizedHeight);
  const baseSubmerge = safeH * ISLAND_SHARK_ORBIT.submergeHeightRatio;
  const phase = timeSec * ISLAND_SHARK_ORBIT.diveSpeedRadSec;
  const diveOffset =
    ISLAND_SHARK_ORBIT.diveCenterOffsetMeters +
    Math.sin(phase) * ISLAND_SHARK_ORBIT.diveAmplitudeMeters;
  const rootY = waterSurfaceY - baseSubmerge + diveOffset;
  out.rootY = rootY;
  out.bellyBottomY = rootY;
  out.dorsalTipY = rootY + safeH;
  out.waterlineLocalY = waterSurfaceY - rootY;
  out.divePitchRad = -Math.cos(phase) * 0.045;
  return out;
}

/** 遠景の富士山（既存 public/assets/buildings/mount_fuji_volcano_wide_area_model_-_japan.glb 共有） */
export const ISLAND_MOUNT_FUJI_SPEC = {
  x: -290.0,
  z: -420.0,
  y: ISLAND_WATER_Y - 1.5,
  yaw: 0.45,
  targetWidthMeters: 520.0,
} as const;

export interface IslandTreeSpec {
  readonly x: number;
  readonly z: number;
  readonly kind: 'palm' | 'broadleaf';
  readonly scale: number;
  readonly yaw: number;
}

/** ヤシ（26本）＋多層広葉樹（22本）の自然配置（小道・建物・スロープ・ビーチ中心を開放） */
export const ISLAND_TREES: readonly IslandTreeSpec[] = [
  // 南西桟橋・案内所まわりヤシ
  { x: -34.0, z: 22.0, kind: 'palm', scale: 1.04, yaw: 0.5 },
  { x: -27.0, z: 18.0, kind: 'palm', scale: 0.96, yaw: 1.7 },
  { x: -26.5, z: 38.0, kind: 'palm', scale: 1.08, yaw: 2.6 },
  { x: -12.0, z: 21.0, kind: 'palm', scale: 1.02, yaw: 0.2 },
  // ビーチ背後のヤシ並木
  { x: -9.5, z: 24.5, kind: 'palm', scale: 1.1, yaw: -0.7 },
  { x: 3.0, z: 22.0, kind: 'palm', scale: 0.98, yaw: 1.2 },
  { x: 12.0, z: 20.5, kind: 'palm', scale: 1.12, yaw: 2.3 },
  { x: 22.5, z: 21.5, kind: 'palm', scale: 1.04, yaw: -1.4 },
  { x: 28.5, z: 25.0, kind: 'palm', scale: 0.96, yaw: 0.9 },
  { x: -13.0, z: 35.5, kind: 'palm', scale: 1.0, yaw: 1.9 },
  // 中央の森ヤシ
  { x: -21.0, z: 8.5, kind: 'palm', scale: 1.14, yaw: 0.3 },
  { x: -12.0, z: -2.0, kind: 'palm', scale: 1.05, yaw: 2.8 },
  { x: 10.5, z: 11.5, kind: 'palm', scale: 1.08, yaw: -0.5 },
  { x: 16.5, z: -5.5, kind: 'palm', scale: 1.02, yaw: 1.1 },
  { x: 26.0, z: -9.5, kind: 'palm', scale: 1.12, yaw: 2.0 },
  { x: 27.5, z: 14.0, kind: 'palm', scale: 0.95, yaw: -1.9 },
  // 西岸・北西ヤシ
  { x: -37.0, z: 6.0, kind: 'palm', scale: 1.1, yaw: 0.7 },
  { x: -34.5, z: -6.0, kind: 'palm', scale: 1.0, yaw: -1.1 },
  { x: -26.0, z: -15.0, kind: 'palm', scale: 1.08, yaw: 2.4 },
  { x: -15.5, z: -19.5, kind: 'palm', scale: 0.96, yaw: 0.1 },
  // 東・北東ヤシ
  { x: 14.5, z: -20.0, kind: 'palm', scale: 1.04, yaw: 1.5 },
  { x: 24.0, z: -21.5, kind: 'palm', scale: 1.08, yaw: -0.4 },
  { x: 32.0, z: -18.0, kind: 'palm', scale: 0.98, yaw: 2.7 },
  { x: -38.0, z: 19.0, kind: 'palm', scale: 1.0, yaw: 0.8 },
  { x: 20.0, z: 13.0, kind: 'palm', scale: 0.94, yaw: -2.2 },
  { x: -4.5, z: 16.5, kind: 'palm', scale: 1.06, yaw: 1.3 },

  // 中央・外周の常緑広葉樹
  { x: -28.0, z: 4.0, kind: 'broadleaf', scale: 1.08, yaw: 0.4 },
  { x: -24.0, z: -4.5, kind: 'broadleaf', scale: 0.96, yaw: 1.8 },
  { x: -17.5, z: -8.0, kind: 'broadleaf', scale: 1.12, yaw: 2.9 },
  { x: -11.5, z: -13.0, kind: 'broadleaf', scale: 1.0, yaw: -0.8 },
  { x: -10.5, z: 5.5, kind: 'broadleaf', scale: 0.94, yaw: 1.1 },
  { x: -5.5, z: 10.5, kind: 'broadleaf', scale: 1.06, yaw: 2.2 },
  { x: 7.5, z: -4.0, kind: 'broadleaf', scale: 1.1, yaw: -0.3 },
  { x: 10.5, z: -12.5, kind: 'broadleaf', scale: 1.02, yaw: 1.6 },
  { x: 18.5, z: -14.0, kind: 'broadleaf', scale: 1.08, yaw: 2.5 },
  { x: 22.0, z: 10.5, kind: 'broadleaf', scale: 0.98, yaw: -1.6 },
  { x: 15.5, z: 16.5, kind: 'broadleaf', scale: 1.04, yaw: 0.7 },
  { x: 4.5, z: 14.0, kind: 'broadleaf', scale: 1.0, yaw: 2.0 },
  { x: -28.0, z: -24.0, kind: 'broadleaf', scale: 1.14, yaw: -0.9 },
  { x: -20.5, z: -29.0, kind: 'broadleaf', scale: 0.98, yaw: 1.4 },
  { x: 20.0, z: -29.5, kind: 'broadleaf', scale: 1.06, yaw: 2.7 },
  { x: 29.0, z: -25.0, kind: 'broadleaf', scale: 1.0, yaw: -0.2 },
  { x: -33.5, z: 12.5, kind: 'broadleaf', scale: 1.04, yaw: 1.9 },
  { x: -16.5, z: 16.0, kind: 'broadleaf', scale: 0.96, yaw: -1.3 },
  { x: 29.5, z: -2.5, kind: 'broadleaf', scale: 1.05, yaw: 0.6 },
  { x: 30.5, z: 8.5, kind: 'broadleaf', scale: 0.95, yaw: 2.4 },
  { x: -10.0, z: -25.0, kind: 'broadleaf', scale: 1.02, yaw: -0.7 },
  { x: 9.5, z: -25.5, kind: 'broadleaf', scale: 1.08, yaw: 1.0 },
];

/** ランタン街灯配置（桟橋・案内所・小道・灯台デッキ・海賊の入り江） */
export const ISLAND_LANTERNS: readonly IslandPoint2D[] = [
  { x: -39.0, z: 36.0 },
  { x: -29.0, z: 36.0 },
  { x: -39.0, z: 50.0 },
  { x: -29.0, z: 50.0 },
  { x: -24.2, z: 31.0 },
  { x: -13.0, z: 30.8 },
  { x: -8.5, z: 12.0 },
  { x: -2.8, z: -2.0 },
  { x: 3.8, z: -13.5 },
  { x: -3.8, z: -22.5 },
  { x: -6.8, z: -34.2 },
  { x: 6.8, z: -34.2 },
  { x: 18.0, z: 3.8 },
  { x: 36.5, z: 0.2 },
  { x: 42.2, z: 4.4 },
];

export type IslandNpcDialogueRole =
  | 'island_guide'
  | 'island_fishing_master'
  | 'island_tourist_beach_a'
  | 'island_tourist_beach_b'
  | 'island_tourist_lighthouse'
  | 'island_tourist_trail'
  | 'island_tourist_pier';

export interface IslandNpcSpec {
  readonly id: string;
  readonly name: string;
  readonly speakerSubtitle: string;
  readonly dialogueRole: IslandNpcDialogueRole;
  readonly role: 'guide' | 'tourist';
  readonly preferredModelId: 'claire' | 'ch09' | 'ch29' | 'ch01' | 'talking_phone' | 'ch42';
  readonly targetHeightMeters: number;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** 建物内部床などハイトフィールド以外の明示的な立ち高さ (m) */
  readonly floorY?: number;
  readonly waypoints?: readonly IslandPoint2D[];
  readonly speed?: number;
}

/** しおかぜじま NPC 7 名（案内係員・つりぐや店長＋観光客 5 名） */
export const ISLAND_NPCS: readonly IslandNpcSpec[] = [
  {
    id: 'island_guide_staff',
    name: 'しまの あんないがかり',
    speakerSubtitle: 'しまの あんないじょ',
    dialogueRole: 'island_guide',
    role: 'guide',
    preferredModelId: 'claire',
    targetHeightMeters: 1.66,
    x: -18.5,
    z: 30.15,
    yaw: 0.0,
    floorY: ISLAND_INFO_CENTER_LAYOUT.deckTopY,
  },
  {
    id: 'island_tourist_beach_a',
    name: 'うみあそび の おねえさん',
    speakerSubtitle: 'しろすな ビーチ',
    dialogueRole: 'island_tourist_beach_a',
    role: 'tourist',
    preferredModelId: 'ch29',
    targetHeightMeters: 1.64,
    x: -3.8,
    z: 34.5,
    yaw: 0.6,
    speed: 1.05,
    waypoints: [
      { x: -3.8, z: 34.5 },
      { x: 6.5, z: 33.8 },
      { x: 14.0, z: 31.2 },
      { x: 5.5, z: 30.0 },
    ],
  },
  {
    id: 'island_tourist_beach_b',
    name: 'しゃしん を とる おにいさん',
    speakerSubtitle: 'ビーチの しゃしんか',
    dialogueRole: 'island_tourist_beach_b',
    role: 'tourist',
    preferredModelId: 'ch01',
    targetHeightMeters: 1.74,
    x: 18.2,
    z: 36.2,
    yaw: -0.9,
  },
  {
    id: 'island_tourist_lighthouse',
    name: 'けしき を みる おばあさん',
    speakerSubtitle: 'しおかぜ とうだい',
    dialogueRole: 'island_tourist_lighthouse',
    role: 'tourist',
    preferredModelId: 'ch42',
    targetHeightMeters: 1.58,
    x: -2.8,
    z: -31.0,
    yaw: 0.22,
    floorY: ISLAND_DECK_TOP_Y,
  },
  {
    id: 'island_tourist_trail',
    name: 'たんけんちゅう の おにいさん',
    speakerSubtitle: 'やしの こみち・いりえ',
    dialogueRole: 'island_tourist_trail',
    role: 'tourist',
    preferredModelId: 'ch09',
    targetHeightMeters: 1.76,
    x: 12.0,
    z: 3.0,
    yaw: Math.PI * 0.5,
    speed: 1.12,
    waypoints: [
      { x: 10.0, z: 3.2 },
      { x: 25.0, z: 2.2 },
      { x: 32.0, z: 2.0 },
      { x: 22.0, z: 2.8 },
    ],
  },
  {
    id: 'island_tourist_pier',
    name: 'ふね を まつ かんこうきゃく',
    speakerSubtitle: 'しおかぜ さんばし',
    dialogueRole: 'island_tourist_pier',
    role: 'tourist',
    preferredModelId: 'talking_phone',
    targetHeightMeters: 1.54,
    x: -30.5,
    z: 42.5,
    yaw: -Math.PI * 0.35,
    floorY: ISLAND_PIER_Y,
  },
  {
    id: 'island_fishing_master',
    name: 'つりぐや の てんちょう',
    speakerSubtitle: 'しおかぜ つりぐや',
    dialogueRole: 'island_fishing_master',
    role: 'guide',
    preferredModelId: 'ch09',
    targetHeightMeters: 1.72,
    x: -28.35,
    z: 25.45,
    yaw: -0.22,
  },
];

/**
 * PHASE 6-ISLAND1b: しおかぜ灯台 展望デッキ「観光用そうがんきょう」の単一ソース配置。
 * - デッキ南西角に接地し、海・白砂ビーチ・桟橋・富士山・海賊の入り江・沖合サメを見渡せる。
 */
export const ISLAND_BINOCULARS_SPEC = {
  x: -5.6,
  z: -29.2,
  deckOffsetY: 0.06,
  eyeHeightOffset: 1.44,
  yaw: 0.42,
  interactRange: 2.5,
  initialLookYaw: 2.65,
  initialLookPitch: -0.06,
} as const;

export interface IslandBenchPlacement {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly deckOffsetY: number;
}

/** PHASE 6-ISLAND1b: 島内木製ベンチ 3 基（乾いた陸地・障害物非干渉を確認済み） */
export const ISLAND_BENCH_PLACEMENTS: readonly IslandBenchPlacement[] = [
  {
    id: 'island_bench_pier_plaza',
    label: 'あんないじょ まえ ベンチ',
    x: -11.6,
    z: 29.6,
    yaw: 0.15,
    deckOffsetY: 0,
  },
  {
    id: 'island_bench_lighthouse_deck',
    label: 'とうだい てんぼう ベンチ',
    x: 4.4,
    z: -31.8,
    yaw: 0.0,
    deckOffsetY: 0.06,
  },
  {
    id: 'island_bench_forest_trail',
    label: 'やしの こみち ベンチ',
    x: -8.0,
    z: 15.2,
    yaw: 0.45,
    deckOffsetY: 0,
  },
];

/** PHASE 6-ISLAND1b: 島内着座可能シート（ビーチチェア8脚＋木製ベンチ3基＝計11席） */
export interface IslandSeatSpec {
  readonly id: string;
  readonly kind: 'beach_chair' | 'bench';
  readonly label: string;
  readonly x: number;
  readonly z: number;
  readonly facingYaw: number;
  readonly seatRootX: number;
  readonly seatRootZ: number;
  readonly seatOffsetY: number;
  readonly reclinePitchRad: number;
  readonly standX: number;
  readonly standZ: number;
  readonly deckOffsetY: number;
}

let cachedIslandSeats: readonly IslandSeatSpec[] | null = null;

/**
 * しおかぜじま全 11 席（ビーチチェア 8 脚＋木製ベンチ 3 基）の単一ソース定義を遅延生成する。
 * - beach_chair.glb は正規化後、背もたれがローカル -X・座面最低点が X∈[0.05,0.25] (Y≈0.27m)・前方が +X のため、
 *   inst.rotation.y = p.yaw 時は facingYaw = p.yaw + PI/2。
 * - 起立先はパラソル・隣接チェア・海を回避した陸側安全オフセット（right * 1.22m）を採用。
 */
export function getIslandSeats(): readonly IslandSeatSpec[] {
  if (cachedIslandSeats) return cachedIslandSeats;
  const seats: IslandSeatSpec[] = [];
  const clampScratch: IslandShoreClampResult = { x: 0, z: 0, clamped: false };

  for (let i = 0; i < ISLAND_CHAIR_PLACEMENTS.length; i += 1) {
    const ch = ISLAND_CHAIR_PLACEMENTS[i];
    const facingYaw = ch.yaw + Math.PI * 0.5;
    const fwdX = Math.sin(facingYaw);
    const fwdZ = Math.cos(facingYaw);
    const rightX = Math.cos(facingYaw);
    const rightZ = -Math.sin(facingYaw);
    let standX = ch.x + rightX * 1.22;
    let standZ = ch.z + rightZ * 1.22;
    if (clampIslandPlayerToSafeLand(standX, standZ, clampScratch)) {
      standX = clampScratch.x;
      standZ = clampScratch.z;
    }
    seats.push({
      id: `island_chair_${i}`,
      kind: 'beach_chair',
      label: 'ビーチチェア',
      x: ch.x,
      z: ch.z,
      facingYaw,
      seatRootX: ch.x + fwdX * 0.46,
      seatRootZ: ch.z + fwdZ * 0.46,
      seatOffsetY: -0.11,
      reclinePitchRad: -0.22,
      standX,
      standZ,
      deckOffsetY: 0,
    });
  }

  for (let i = 0; i < ISLAND_BENCH_PLACEMENTS.length; i += 1) {
    const bn = ISLAND_BENCH_PLACEMENTS[i];
    const fwdX = Math.sin(bn.yaw);
    const fwdZ = Math.cos(bn.yaw);
    let standX = bn.x + fwdX * 1.05;
    let standZ = bn.z + fwdZ * 1.05;
    if (clampIslandPlayerToSafeLand(standX, standZ, clampScratch)) {
      standX = clampScratch.x;
      standZ = clampScratch.z;
    }
    seats.push({
      id: bn.id,
      kind: 'bench',
      label: bn.label,
      x: bn.x,
      z: bn.z,
      facingYaw: bn.yaw,
      seatRootX: bn.x + fwdX * 0.4,
      seatRootZ: bn.z + fwdZ * 0.4,
      // FIX-NPC1-POLISH: 展望デッキ歩行面コライダー (ISLAND_DECK_TOP_Y = 8.26m) が getGroundHeight から直接返るため二重加算を防止
      seatOffsetY: 0,
      reclinePitchRad: 0,
      standX,
      standZ,
      deckOffsetY: bn.deckOffsetY,
    });
  }

  cachedIslandSeats = seats;
  return cachedIslandSeats;
}

export function findIslandSeatById(seatId: string): IslandSeatSpec | null {
  const seats = getIslandSeats();
  for (let i = 0; i < seats.length; i += 1) {
    if (seats[i].id === seatId) return seats[i];
  }
  return null;
}

