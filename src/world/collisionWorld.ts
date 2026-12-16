export interface ObbCollider {
  id: string;
  /** 中心 X (m) */
  cx: number;
  /** 中心 Z (m) */
  cz: number;
  /** ローカル X 方向の半幅 (m) */
  halfW: number;
  /** ローカル Z 方向の半奥行 (m) */
  halfD: number;
  /** cos(rotationY) */
  cos: number;
  /** sin(rotationY) */
  sin: number;
  /** 下端 Y (m) */
  minY: number;
  /** 上端 Y (m) */
  maxY: number;
  /** true の場合は車両衝突のみ有効（徒歩プレイヤー・カメラ遮蔽は通過可能） */
  vehicleOnly?: boolean;
  /** PHASE 6-IMPACT1: true の場合は街具倒壊中などのため全衝突・センサー・回避を一時無効化 */
  disabled?: boolean;
}

export type WalkableSlopeAxis = 'none' | 'localX' | 'localZ';

export interface WalkableSurface {
  id: string;
  /** 中心 X (m) */
  cx: number;
  /** 中心 Z (m) */
  cz: number;
  /** ローカル X 方向の半幅 (m) */
  halfW: number;
  /** ローカル Z 方向の半奥行 (m) */
  halfD: number;
  /** cos(rotationY) */
  cos: number;
  /** sin(rotationY) */
  sin: number;
  /** ブロードフェーズ用外接半径 (m) */
  boundRadius: number;
  /** 傾斜方向（'none'=水平床, 'localX'=ローカルXスロープ, 'localZ'=ローカルZスロープ） */
  slopeAxis: WalkableSlopeAxis;
  /** 開始側上面高さ Y (m) */
  startY: number;
  /** 終端側上面高さ Y (m) */
  endY: number;
  /** 車両タイヤ高さを追従させるか（true=車道/駐車場/低段差床、false=階段/高床ポーチ） */
  allowVehicle: boolean;
}

export interface HorizontalCollisionResult {
  x: number;
  z: number;
  collided: boolean;
}

export interface VehicleCollisionResult {
  x: number;
  z: number;
  collided: boolean;
  /** 衝突押し出し方向（正規化法線 X） */
  normalX: number;
  /** 衝突押し出し方向（正規化法線 Z） */
  normalZ: number;
  /** 衝突が発生したワールド座標 X (m) */
  contactX: number;
  /** 衝突が発生したワールド座標 Z (m) */
  contactZ: number;
  /** 最も強く衝突したコライダー ID（外周壁の場合は 'world_boundary'、未衝突時は null） */
  hitColliderId: string | null;
  /** 5-Fix3: ワールド外周の移動可能範囲クランプ（見えない壁）に接触したか */
  hitWorldBoundary: boolean;
  /** 5-Fix3: 建物・ガードレール・他車両など実在する OBB 障害物に接触したか */
  hitObstacle: boolean;
  /** 5-Fix3: 実在する OBB 障害物のみから算出した押し出し法線 X */
  obstacleNormalX: number;
  /** 5-Fix3: 実在する OBB 障害物のみから算出した押し出し法線 Z */
  obstacleNormalZ: number;
  /** 5-Fix3: 実在する OBB 障害物との衝突点ワールド座標 X (m) */
  obstacleContactX: number;
  /** 5-Fix3: 実在する OBB 障害物との衝突点ワールド座標 Z (m) */
  obstacleContactZ: number;
  /** 5-Fix3: 実在する OBB 障害物の中で最も強く衝突したコライダー ID */
  obstacleColliderId: string | null;
  /** 5-Fix3: ワールド外周境界の内向き正規化法線 X */
  boundaryNormalX: number;
  /** 5-Fix3: ワールド外周境界の内向き正規化法線 Z */
  boundaryNormalZ: number;
}

export interface ObbBox2D {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
}

export interface ObbSeparationResult {
  overlapped: boolean;
  /** boxA を boxB から引き離す最小押し出しベクトル X */
  pushX: number;
  /** boxA を boxB から引き離す最小押し出しベクトル Z */
  pushZ: number;
  /** 最小侵入深度 (m) */
  penetration: number;
}

/**
 * 2D OBB 同士の分離軸定理 (SAT) による最小侵入深度 (MTV) 計算（ゼロアロケーション）。
 * 重なっている場合、boxA を boxB から引き離す最小押し出しベクトル (pushX, pushZ) を out へ書き込む。
 */
export function computeObbObbSeparation(
  a: ObbBox2D,
  b: ObbBox2D,
  out: ObbSeparationResult,
  extraMargin = 0,
): boolean {
  out.overlapped = false;
  out.pushX = 0;
  out.pushZ = 0;
  out.penetration = 0;

  // ブロードフェーズ（外接円半径チェック）
  const aRad = Math.hypot(a.halfW, a.halfD) + extraMargin;
  const bRad = Math.hypot(b.halfW, b.halfD);
  const dx = a.cx - b.cx;
  const dz = a.cz - b.cz;
  const maxDist = aRad + bRad;
  if (dx * dx + dz * dz >= maxDist * maxDist) {
    return false;
  }

  // ローカル軸ベクトル: +X = (cos, -sin), +Z = (sin, cos)
  const ax0 = a.cos;
  const az0 = -a.sin;
  const ax1 = a.sin;
  const az1 = a.cos;

  const bx0 = b.cos;
  const bz0 = -b.sin;
  const bx1 = b.sin;
  const bz1 = b.cos;

  const aHW = a.halfW + extraMargin;
  const aHD = a.halfD + extraMargin;
  const bHW = b.halfW;
  const bHD = b.halfD;

  let minOverlap = Infinity;
  let bestAxisX = 0;
  let bestAxisZ = 0;

  // 4本の分離軸を検証（配列確保なし）
  for (let i = 0; i < 4; i += 1) {
    let axisX: number;
    let axisZ: number;
    if (i === 0) {
      axisX = ax0;
      axisZ = az0;
    } else if (i === 1) {
      axisX = ax1;
      axisZ = az1;
    } else if (i === 2) {
      axisX = bx0;
      axisZ = bz0;
    } else {
      axisX = bx1;
      axisZ = bz1;
    }

    const projA =
      aHW * Math.abs(ax0 * axisX + az0 * axisZ) +
      aHD * Math.abs(ax1 * axisX + az1 * axisZ);
    const projB =
      bHW * Math.abs(bx0 * axisX + bz0 * axisZ) +
      bHD * Math.abs(bx1 * axisX + bz1 * axisZ);
    const centerDist = dx * axisX + dz * axisZ;
    const overlap = projA + projB - Math.abs(centerDist);

    if (overlap <= 0) {
      return false;
    }

    if (overlap < minOverlap) {
      minOverlap = overlap;
      // boxB -> boxA 方向へ押し出す向きに揃える
      if (centerDist < 0) {
        bestAxisX = -axisX;
        bestAxisZ = -axisZ;
      } else {
        bestAxisX = axisX;
        bestAxisZ = axisZ;
      }
    }
  }

  out.overlapped = true;
  out.penetration = minOverlap;
  out.pushX = bestAxisX * minOverlap;
  out.pushZ = bestAxisZ * minOverlap;
  return true;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type ExternalGroundHeightProvider = (x: number, z: number) => number | null;

/** 街区レイアウトの道路・歩道・拡張エリア定数 (既存360m四方 + PHASE 5-G3a 西側新都心エリア) */
export const CITY_METRICS = {
  /** 内側コア市街地の半幅 (既存 160m 四方 -> 80m) */
  innerCityHalfSize: 80,
  /** 拡張マップ全体の半幅 (既存 360m 四方 -> 180m) */
  cityHalfSize: 180,
  /** プレイヤー・車両の基本移動可能半幅（既存互換用） */
  worldHalfExtent: 174,
  /** 幹線車道の半幅 (全幅 12m: 片側2車線相当) */
  roadHalfWidth: 6.0,
  /** 歩道外側までの半幅 (歩道幅 4m -> 6m..10m) */
  sidewalkOuterHalf: 10.0,
  /** 内側コア街区歩道の高さ (m) — 拡張道路・公園・広場は Y = 0 統一 */
  sidewalkHeight: 0.12,
  /** 歩道縁石の段差補間幅 (m) */
  curbSlopeWidth: 0.45,
  /** 外周道路ループの中心線半幅 (±134m) */
  outerRingHalfSpan: 134,
  /** 外周道路ループの四隅コーナー中心線半径 (m, 直線区間は -92..+92 = 184m、高速走行対応の緩やかカーブ) */
  outerRingCornerRadius: 42,
  /** 外周道路ループの車道半幅 (全幅 16m: 片側2車線 4.0m×2 のゆとりある幅員) */
  outerRingHalfWidth: 8.0,
  /** 外周道路ループの内側歩道幅 (m) */
  outerRingInnerSidewalkWidth: 3.5,
  /** 外周道路ループの外側歩道幅 (m) */
  outerRingOuterSidewalkWidth: 4.0,
  /** 北東拡張エリアの都市公園（さくら中央公園）矩形範囲 (Y = 0) */
  parkBounds: {
    minX: 14,
    maxX: 96,
    minZ: -120,
    maxZ: -84,
  },
  /** 南側拡張エリアの駅前ロータリー広場（中央駅南口ロータリー）設定 (Y = 0) */
  rotaryCenter: { x: 0, z: 104 },
  rotaryIslandRadius: 10.5,
  rotaryOuterRoadRadius: 20.5,
  plazaBounds: {
    minX: -44,
    maxX: 44,
    minZ: 80,
    maxZ: 122.5,
  },
  /**
   * PHASE 5-G3a: 西側「新都心・商業エリア」(ccity_building_set_1_opt.glb 等身大配置)。
   * - 元GLBのcm単位を厳密に0.01倍(m)へ変換し、rotationY = Math.PI, origin = (-552, 0, -71.5) で配置。
   * - 新都心メイン大通り (幅15m, Z∈[-7.5, +7.5]) が既存東西幹線 (Z=0) と一直線に接続する。
   */
  westNewTown: {
    originX: -552.0,
    originZ: -71.5,
    rotationY: Math.PI,
    minX: -724.0,
    maxX: -166.0,
    minZ: -81.0,
    maxZ: 153.0,
    avenueHalfWidth: 7.5,
    sidewalkHeight: 0.2,
    connectorStartX: -142.0,
    connectorEndX: -166.0,
    /** 主要南北交差ストリート中心 X 座標（信号交差点位置） */
    crossStreetXs: [-175.0, -265.0, -319.0, -409.0, -481.0, -553.0] as readonly number[],
  },
  /**
   * PHASE 5-G3b: 東側「日本商店街エリア」(japan_street_opt.glb 等身大配置)。
   * - 元GLBを等身大スケール (1.65倍)・Y=0厳密接地・Building_07接地補正済みで
   *   origin = (+192.0, 0, -4.31), rotationY = 0 に配置。
   * - 中央西口通り (Z∈[-4.18, +4.17], 幅約8.35m) が既存東西幹線 (Z=0) と一直線に接続し、
   *   商店街メイン通り (X≈+192.33, 幅約5.97m)・北横通り (Z≈-75.94)・南横通り (Z≈+27.69)・
   *   西側連絡通り (X≈+161.5) がシームレスに循環する。
   */
  eastJapanStreet: {
    originX: 192.0,
    originZ: -4.31,
    rotationY: 0,
    minX: 165.0,
    maxX: 231.0,
    minZ: -91.0,
    maxZ: 50.0,
    connectorStartX: 142.0,
    connectorEndX: 171.6,
    connectorHalfWidth: 4.2,
    frontageCenterX: 161.5,
    frontageHalfWidth: 4.25,
    mainStreetCenterX: 192.33,
    mainStreetHalfWidth: 2.98,
    northCrossZ: -75.94,
    northCrossHalfWidth: 4.58,
    southCrossZ: 27.69,
    southCrossHalfWidth: 4.15,
  },
  /** プレイヤー・車両・カメラの拡張ワールド移動可能境界 (西側新都心＋東側日本商店街全域まで開放) */
  worldBounds: {
    minX: -718,
    maxX: 242,
    minZ: -174,
    maxZ: 174,
  } satisfies WorldBounds,
} as const;

/**
 * 1-D / 5-G3a: 建物・車両・小物・地面の簡略化当たり判定（2D OBB + 地面高さ）を管理するモジュール。
 */
export class CollisionWorld {
  private readonly colliders = new Map<string, ObbCollider>();
  private colliderVersion = 0;
  private readonly walkableSurfaces = new Map<string, WalkableSurface>();
  private readonly externalGroundProviders: ExternalGroundHeightProvider[] = [];
  public readonly worldHalfExtent: number;
  public readonly worldBounds: WorldBounds;
  private readonly useCitySidewalkProfile: boolean;
  private readonly scratchVehicleObb: ObbBox2D = {
    cx: 0,
    cz: 0,
    halfW: 0.9,
    halfD: 2.2,
    cos: 1,
    sin: 0,
  };
  private readonly scratchSep: ObbSeparationResult = {
    overlapped: false,
    pushX: 0,
    pushZ: 0,
    penetration: 0,
  };

  constructor(
    worldHalfExtent: number = CITY_METRICS.worldHalfExtent,
    worldBounds?: WorldBounds,
    useCitySidewalkProfile = true,
  ) {
    this.worldHalfExtent = worldHalfExtent;
    this.useCitySidewalkProfile = useCitySidewalkProfile;
    this.worldBounds = worldBounds
      ? { ...worldBounds }
      : {
          minX: -worldHalfExtent,
          maxX: worldHalfExtent,
          minZ: -worldHalfExtent,
          maxZ: worldHalfExtent,
        };
  }

  /** 拡張エリア（西側新都心歩道等）の地面高さプロバイダを登録し、解除関数を返す */
  public addGroundHeightProvider(
    provider: ExternalGroundHeightProvider,
  ): () => void {
    this.externalGroundProviders.push(provider);
    return () => {
      const idx = this.externalGroundProviders.indexOf(provider);
      if (idx >= 0) {
        this.externalGroundProviders.splice(idx, 1);
      }
    };
  }

  /** OBB コライダーを登録または更新 */
  public upsertCollider(
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    minY: number,
    maxY: number,
    vehicleOnly = false,
  ): void {
    const halfW = Math.max(0.1, width * 0.5);
    const halfD = Math.max(0.1, depth * 0.5);
    const prevDisabled = this.colliders.get(id)?.disabled === true;
    this.colliders.set(id, {
      id,
      cx,
      cz,
      halfW,
      halfD,
      cos: Math.cos(rotationY),
      sin: Math.sin(rotationY),
      minY,
      maxY,
      vehicleOnly,
      disabled: prevDisabled,
    });
    this.colliderVersion += 1;
  }

  /** PHASE 6-IMPACT1: ID 指定でコライダー情報を取得 */
  public getCollider(id: string): ObbCollider | undefined {
    return this.colliders.get(id);
  }

  /** PHASE 6-IMPACT1: ID 指定でコライダーの有効／一時無効を切り替える（状態変化時のみ version 更新） */
  public setColliderEnabled(id: string, enabled: boolean): boolean {
    const col = this.colliders.get(id);
    if (!col) return false;
    const nextDisabled = !enabled;
    if ((col.disabled === true) === nextDisabled) return false;
    col.disabled = nextDisabled;
    this.colliderVersion += 1;
    return true;
  }

  /** コライダーを削除 */
  public removeCollider(id: string): void {
    if (this.colliders.delete(id)) {
      this.colliderVersion += 1;
    }
  }

  /** 登録済みコライダー数 */
  public getColliderCount(): number {
    return this.colliders.size;
  }

  /** PHASE 5-NPC2: コライダー集合の更新バージョン（2D空間ハッシュグリッド遅延同期用） */
  public getColliderVersion(): number {
    return this.colliderVersion;
  }

  /** PHASE 5-NPC2: 登録済みコライダーをゼロアロケーションで読み取り専用走査（一時無効化中はスキップ） */
  public forEachCollider(cb: (collider: ObbCollider) => void): void {
    for (const col of this.colliders.values()) {
      if (col.disabled) continue;
      cb(col);
    }
  }

  /**
   * PHASE 5-FIX4b: 住宅敷地床・玄関ポーチ・外階段スロープ等の軽量歩行可能サーフェスを登録または更新。
   * 毎フレームのメッシュレイキャストを行わず、ロード時実測データから O(1) 近傍判定で高さを返す。
   */
  public upsertWalkableSurface(
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    slopeAxis: WalkableSlopeAxis,
    startY: number,
    endY: number,
    allowVehicle = false,
  ): void {
    const halfW = Math.max(0.05, width * 0.5);
    const halfD = Math.max(0.05, depth * 0.5);
    this.walkableSurfaces.set(id, {
      id,
      cx,
      cz,
      halfW,
      halfD,
      cos: Math.cos(rotationY),
      sin: Math.sin(rotationY),
      boundRadius: Math.hypot(halfW, halfD),
      slopeAxis,
      startY,
      endY: slopeAxis === 'none' ? startY : endY,
      allowVehicle,
    });
  }

  /** 歩行可能サーフェスを削除 */
  public removeWalkableSurface(id: string): void {
    this.walkableSurfaces.delete(id);
  }

  /** 登録済み歩行可能サーフェス数 */
  public getWalkableSurfaceCount(): number {
    return this.walkableSurfaces.size;
  }

  /**
   * 指定 (x, z) における地面の高さを返す。
   * - 内側コア市街地の4街区（6 < |x| < 80 かつ 6 < |z| < 80）は Y = 0.12 の歩道高とし、縁石付近を滑らかに補間する。
   * - 外側拡張エリアでは登録済み外部プロバイダ（西側新都心の車道 Y=0 / 歩道 Y=0.20 等）を参照し、該当外は Y = 0。
   * - さらに登録済み歩行可能サーフェス（住宅敷地床・玄関ポーチ・外階段スロープ・2F床等）の最大上面高を統合する。
   * - PHASE 5-HOME2: options.currentY 指定時は 2階建て等の重畳フロアで上階へワープしないよう
   *   `surfY <= currentY + 0.58` の到達可能サーフェスのみを評価する。
   */
  public getGroundHeight(
    x: number,
    z: number,
    options?: { forVehicle?: boolean; currentY?: number },
  ): number {
    const forVehicle = options?.forVehicle === true;
    const currentY = options?.currentY;
    if (currentY !== undefined && Number.isFinite(currentY)) {
      return this.getGroundHeightAtY(x, z, currentY, forVehicle);
    }
    return this.getGroundHeightInternal(x, z, forVehicle, false, 0);
  }

  /**
   * PHASE 5-HOME2: 毎フレーム新規オブジェクト確保ゼロで現在高さ currentY を考慮した地面高さを返す。
   * 1F床・小上がり琉球畳・階段スロープ・2F床・バルコニーなど上下に重なる歩行可能サーフェスを安全に分離する。
   */
  public getGroundHeightAtY(
    x: number,
    z: number,
    currentY: number,
    forVehicle = false,
  ): number {
    return this.getGroundHeightInternal(x, z, forVehicle, true, currentY);
  }

  private getGroundHeightInternal(
    x: number,
    z: number,
    forVehicle: boolean,
    hasCurrentY: boolean,
    currentY: number,
  ): number {
    const ax = Math.abs(x);
    const az = Math.abs(z);
    const roadEdge = CITY_METRICS.roadHalfWidth;
    const innerOuterEdge = CITY_METRICS.innerCityHalfSize;
    const slope = CITY_METRICS.curbSlopeWidth;
    const h = CITY_METRICS.sidewalkHeight;

    let baseY = 0;
    if (
      !this.useCitySidewalkProfile ||
      ax <= roadEdge ||
      az <= roadEdge ||
      ax >= innerOuterEdge ||
      az >= innerOuterEdge
    ) {
      for (let i = 0; i < this.externalGroundProviders.length; i += 1) {
        const extY = this.externalGroundProviders[i](x, z);
        if (extY !== null) {
          baseY = extY;
          break;
        }
      }
    } else {
      const distFromRoad = Math.min(ax - roadEdge, az - roadEdge);
      const distFromOuter = Math.min(innerOuterEdge - ax, innerOuterEdge - az);
      const edgeDist = Math.min(distFromRoad, distFromOuter);
      baseY = edgeDist >= slope ? h : h * (edgeDist / slope);
    }

    if (this.walkableSurfaces.size === 0) {
      return baseY;
    }

    const maxReachableY = hasCurrentY ? currentY + 0.58 : Infinity;
    let bestY = baseY;

    for (const surf of this.walkableSurfaces.values()) {
      if (forVehicle && !surf.allowVehicle) continue;

      const dx = x - surf.cx;
      const dz = z - surf.cz;
      if (dx * dx + dz * dz > surf.boundRadius * surf.boundRadius) {
        continue;
      }

      // ワールド -> サーフェスローカル座標変換 (rotationY の逆回転)
      const localX = dx * surf.cos - dz * surf.sin;
      const localZ = dx * surf.sin + dz * surf.cos;
      if (Math.abs(localX) > surf.halfW || Math.abs(localZ) > surf.halfD) {
        continue;
      }

      let surfY = surf.startY;
      if (surf.slopeAxis === 'localX') {
        const t = Math.max(
          0,
          Math.min(1, (localX + surf.halfW) / (surf.halfW * 2)),
        );
        surfY = surf.startY + (surf.endY - surf.startY) * t;
      } else if (surf.slopeAxis === 'localZ') {
        const t = Math.max(
          0,
          Math.min(1, (localZ + surf.halfD) / (surf.halfD * 2)),
        );
        surfY = surf.startY + (surf.endY - surf.startY) * t;
      }

      if (hasCurrentY && surfY > maxReachableY) {
        continue;
      }

      if (surfY > bestY) {
        bestY = surfY;
      }
    }

    return bestY;
  }

  /**
   * プレイヤー円柱（半径 radius）と登録済み OBB コライダーの水平押し出し衝突解決。
   * 壁ずり移動が滑らかになるよう最大 3 回反復解決する。
   */
  public resolveHorizontalCollision(
    x: number,
    y: number,
    z: number,
    radius: number,
    playerHeight: number,
  ): HorizontalCollisionResult {
    let px = x;
    let pz = z;
    let collided = false;

    const playerTop = y + playerHeight;
    const stepAllowance = 0.28; // 低い縁石や段差は乗り越え可能

    for (let iter = 0; iter < 3; iter += 1) {
      let movedThisIter = false;

      for (const col of this.colliders.values()) {
        if (col.disabled || col.vehicleOnly) continue;
        // 垂直方向の重なり判定
        if (playerTop <= col.minY + 0.05 || y >= col.maxY - stepAllowance) {
          continue;
        }

        // ワールド -> OBB ローカル座標へ変換 (rotationY の逆回転)
        const dx = px - col.cx;
        const dz = pz - col.cz;
        const localX = dx * col.cos - dz * col.sin;
        const localZ = dx * col.sin + dz * col.cos;

        // ブロードフェーズ (半径込み AABB 判定)
        if (
          Math.abs(localX) >= col.halfW + radius ||
          Math.abs(localZ) >= col.halfD + radius
        ) {
          continue;
        }

        // OBB 上の最近接点
        const clampedX = Math.max(-col.halfW, Math.min(col.halfW, localX));
        const clampedZ = Math.max(-col.halfD, Math.min(col.halfD, localZ));

        const diffX = localX - clampedX;
        const diffZ = localZ - clampedZ;
        const distSq = diffX * diffX + diffZ * diffZ;

        if (distSq >= radius * radius) {
          continue;
        }

        let pushLocalX = 0;
        let pushLocalZ = 0;

        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          pushLocalX = (diffX / dist) * overlap;
          pushLocalZ = (diffZ / dist) * overlap;
        } else {
          // プレイヤー中心が OBB 内部に入り込んだ場合は最も近い辺へ押し出す
          const penX = col.halfW - Math.abs(localX) + radius;
          const penZ = col.halfD - Math.abs(localZ) + radius;
          if (penX < penZ) {
            pushLocalX = localX >= 0 ? penX : -penX;
          } else {
            pushLocalZ = localZ >= 0 ? penZ : -penZ;
          }
        }

        // ローカル押し出しベクトル -> ワールド空間へ戻す
        const pushWorldX = pushLocalX * col.cos + pushLocalZ * col.sin;
        const pushWorldZ = -pushLocalX * col.sin + pushLocalZ * col.cos;

        px += pushWorldX;
        pz += pushWorldZ;
        collided = true;
        movedThisIter = true;
      }

      if (!movedThisIter) {
        break;
      }
    }

    // ワールド外周境界クランプ（非対称拡張境界対応）
    const minX = this.worldBounds.minX + radius;
    const maxX = this.worldBounds.maxX - radius;
    const minZ = this.worldBounds.minZ + radius;
    const maxZ = this.worldBounds.maxZ - radius;
    if (px < minX) {
      px = minX;
      collided = true;
    } else if (px > maxX) {
      px = maxX;
      collided = true;
    }
    if (pz < minZ) {
      pz = minZ;
      collided = true;
    } else if (pz > maxZ) {
      pz = maxZ;
      collided = true;
    }

    return { x: px, z: pz, collided };
  }

  /**
   * 2-B: 車両用の3円（前・中・後）vs OBB 衝突解決。
   * 建物・他車両・小物・街区外周壁とのすり抜けを防ぎ、押し出し法線を返す。
   */
  public resolveVehicleCollision(
    x: number,
    z: number,
    yaw: number,
    width: number,
    length: number,
    ignoreId?: string,
  ): VehicleCollisionResult {
    let cx = x;
    let cz = z;
    let collided = false;
    let totalPushX = 0;
    let totalPushZ = 0;
    let bestHitWeight = 0;
    let contactX = x;
    let contactZ = z;
    let hitColliderId: string | null = null;

    // 5-Fix3: 実在する OBB 障害物とワールド外周境界（見えない壁）を厳密に分離集計
    let hitWorldBoundary = false;
    let hitObstacle = false;
    let obstaclePushX = 0;
    let obstaclePushZ = 0;
    let obstacleBestHitWeight = 0;
    let obstacleContactX = x;
    let obstacleContactZ = z;
    let obstacleColliderId: string | null = null;
    let boundaryPushX = 0;
    let boundaryPushZ = 0;

    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const radius = Math.max(0.45, width * 0.46);
    const longitudinalOffset = Math.max(0, length * 0.5 - radius);
    const offsets = [-longitudinalOffset, 0, longitudinalOffset];
    const minX = this.worldBounds.minX + radius;
    const maxX = this.worldBounds.maxX - radius;
    const minZ = this.worldBounds.minZ + radius;
    const maxZ = this.worldBounds.maxZ - radius;

    for (let iter = 0; iter < 3; iter += 1) {
      let movedThisIter = false;

      for (const offset of offsets) {
        let sx = cx + fwdX * offset;
        let sz = cz + fwdZ * offset;
        let spherePushX = 0;
        let spherePushZ = 0;

        for (const col of this.colliders.values()) {
          if (col.disabled) continue;
          if (ignoreId && col.id === ignoreId) continue;
          if (col.maxY < 0.25) continue;

          const dx = sx - col.cx;
          const dz = sz - col.cz;
          const localX = dx * col.cos - dz * col.sin;
          const localZ = dx * col.sin + dz * col.cos;

          if (
            Math.abs(localX) >= col.halfW + radius ||
            Math.abs(localZ) >= col.halfD + radius
          ) {
            continue;
          }

          const clampedX = Math.max(-col.halfW, Math.min(col.halfW, localX));
          const clampedZ = Math.max(-col.halfD, Math.min(col.halfD, localZ));

          const diffX = localX - clampedX;
          const diffZ = localZ - clampedZ;
          const distSq = diffX * diffX + diffZ * diffZ;
          if (distSq >= radius * radius) continue;

          let pushLocalX = 0;
          let pushLocalZ = 0;
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const overlap = radius - dist;
            pushLocalX = (diffX / dist) * overlap;
            pushLocalZ = (diffZ / dist) * overlap;
          } else {
            const penX = col.halfW - Math.abs(localX) + radius;
            const penZ = col.halfD - Math.abs(localZ) + radius;
            if (penX < penZ) {
              pushLocalX = localX >= 0 ? penX : -penX;
            } else {
              pushLocalZ = localZ >= 0 ? penZ : -penZ;
            }
          }

          const pushWorldX = pushLocalX * col.cos + pushLocalZ * col.sin;
          const pushWorldZ = -pushLocalX * col.sin + pushLocalZ * col.cos;
          const pushMag = Math.hypot(pushWorldX, pushWorldZ);
          const hitWorldX = col.cx + clampedX * col.cos + clampedZ * col.sin;
          const hitWorldZ = col.cz - clampedX * col.sin + clampedZ * col.cos;

          hitObstacle = true;
          obstaclePushX += pushWorldX;
          obstaclePushZ += pushWorldZ;
          if (pushMag > obstacleBestHitWeight) {
            obstacleBestHitWeight = pushMag;
            obstacleContactX = hitWorldX;
            obstacleContactZ = hitWorldZ;
            obstacleColliderId = col.id;
          }

          if (pushMag > bestHitWeight) {
            bestHitWeight = pushMag;
            // OBB 上の最近接点をワールド座標へ変換して衝突ポイントとする
            contactX = hitWorldX;
            contactZ = hitWorldZ;
            hitColliderId = col.id;
          }

          sx += pushWorldX;
          sz += pushWorldZ;
          spherePushX += pushWorldX;
          spherePushZ += pushWorldZ;
        }

        // 街区外周壁クランプ（非対称拡張境界対応）
        if (sx < minX) {
          const pen = minX - sx;
          hitWorldBoundary = true;
          boundaryPushX += pen;
          if (pen > bestHitWeight) {
            bestHitWeight = pen;
            contactX = this.worldBounds.minX;
            contactZ = sz;
            hitColliderId = 'world_boundary';
          }
          spherePushX += pen;
          sx = minX;
        } else if (sx > maxX) {
          const pen = sx - maxX;
          hitWorldBoundary = true;
          boundaryPushX -= pen;
          if (pen > bestHitWeight) {
            bestHitWeight = pen;
            contactX = this.worldBounds.maxX;
            contactZ = sz;
            hitColliderId = 'world_boundary';
          }
          spherePushX -= pen;
          sx = maxX;
        }
        if (sz < minZ) {
          const pen = minZ - sz;
          hitWorldBoundary = true;
          boundaryPushZ += pen;
          if (pen > bestHitWeight) {
            bestHitWeight = pen;
            contactX = sx;
            contactZ = this.worldBounds.minZ;
            hitColliderId = 'world_boundary';
          }
          spherePushZ += pen;
          sz = minZ;
        } else if (sz > maxZ) {
          const pen = sz - maxZ;
          hitWorldBoundary = true;
          boundaryPushZ -= pen;
          if (pen > bestHitWeight) {
            bestHitWeight = pen;
            contactX = sx;
            contactZ = this.worldBounds.maxZ;
            hitColliderId = 'world_boundary';
          }
          spherePushZ -= pen;
          sz = maxZ;
        }

        if (Math.abs(spherePushX) > 1e-6 || Math.abs(spherePushZ) > 1e-6) {
          cx += spherePushX;
          cz += spherePushZ;
          totalPushX += spherePushX;
          totalPushZ += spherePushZ;
          collided = true;
          movedThisIter = true;
        }
      }

      if (!movedThisIter) break;
    }

    // 3-B: 車体 OBB 同士（自車 vs AI車両・駐車車両・建物）の角めり込みを防ぐ SAT 最小侵入深度分離パス
    const vehObb = this.scratchVehicleObb;
    vehObb.halfW = Math.max(0.4, width * 0.48);
    vehObb.halfD = Math.max(0.4, length * 0.49);
    vehObb.cos = fwdZ;
    vehObb.sin = fwdX;
    const sep = this.scratchSep;

    for (let iter = 0; iter < 3; iter += 1) {
      let separated = false;
      vehObb.cx = cx;
      vehObb.cz = cz;

      for (const col of this.colliders.values()) {
        if (col.disabled) continue;
        if (ignoreId && col.id === ignoreId) continue;
        if (col.maxY < 0.25) continue;

        if (computeObbObbSeparation(vehObb, col, sep, 0.02)) {
          cx += sep.pushX;
          cz += sep.pushZ;
          vehObb.cx = cx;
          vehObb.cz = cz;
          totalPushX += sep.pushX;
          totalPushZ += sep.pushZ;
          obstaclePushX += sep.pushX;
          obstaclePushZ += sep.pushZ;
          collided = true;
          hitObstacle = true;
          separated = true;

          let approxContactX = cx;
          let approxContactZ = cz;
          const pLen = Math.hypot(sep.pushX, sep.pushZ);
          if (pLen > 1e-6) {
            const nx = sep.pushX / pLen;
            const nz = sep.pushZ / pLen;
            const localNX = nx * vehObb.cos - nz * vehObb.sin;
            const localNZ = nx * vehObb.sin + nz * vehObb.cos;
            const surfLocalX =
              -Math.sign(localNX) *
              Math.min(vehObb.halfW, Math.abs(localNX) * vehObb.halfW * 1.35);
            const surfLocalZ =
              -Math.sign(localNZ) *
              Math.min(vehObb.halfD, Math.abs(localNZ) * vehObb.halfD * 1.35);
            approxContactX = cx + surfLocalX * vehObb.cos + surfLocalZ * vehObb.sin;
            approxContactZ = cz - surfLocalX * vehObb.sin + surfLocalZ * vehObb.cos;
          }

          if (sep.penetration > obstacleBestHitWeight) {
            obstacleBestHitWeight = sep.penetration;
            obstacleContactX = approxContactX;
            obstacleContactZ = approxContactZ;
            obstacleColliderId = col.id;
          }

          if (sep.penetration > bestHitWeight) {
            bestHitWeight = sep.penetration;
            // 押し出し法線の逆向きにある車体表面近傍を衝突点として近似
            contactX = approxContactX;
            contactZ = approxContactZ;
            hitColliderId = col.id;
          }
        }
      }

      if (!separated) break;
    }

    const pushLen = Math.hypot(totalPushX, totalPushZ);
    const normalX = pushLen > 1e-6 ? totalPushX / pushLen : 0;
    const normalZ = pushLen > 1e-6 ? totalPushZ / pushLen : 0;

    const obsPushLen = Math.hypot(obstaclePushX, obstaclePushZ);
    const obstacleNormalX = obsPushLen > 1e-6 ? obstaclePushX / obsPushLen : 0;
    const obstacleNormalZ = obsPushLen > 1e-6 ? obstaclePushZ / obsPushLen : 0;

    const bndPushLen = Math.hypot(boundaryPushX, boundaryPushZ);
    const boundaryNormalX = bndPushLen > 1e-6 ? boundaryPushX / bndPushLen : 0;
    const boundaryNormalZ = bndPushLen > 1e-6 ? boundaryPushZ / bndPushLen : 0;

    return {
      x: cx,
      z: cz,
      collided,
      normalX,
      normalZ,
      contactX,
      contactZ,
      hitColliderId,
      hitWorldBoundary,
      hitObstacle,
      obstacleNormalX,
      obstacleNormalZ,
      obstacleContactX,
      obstacleContactZ,
      obstacleColliderId,
      boundaryNormalX,
      boundaryNormalZ,
    };
  }

  /**
   * 指定座標 (x, z) が障害物および街区境界から安全に空いているか判定する（降車位置検証用）。
   */
  public isPointClear(
    x: number,
    z: number,
    radius: number,
    ignoreId?: string,
  ): boolean {
    if (
      x < this.worldBounds.minX + radius ||
      x > this.worldBounds.maxX - radius ||
      z < this.worldBounds.minZ + radius ||
      z > this.worldBounds.maxZ - radius
    ) {
      return false;
    }

    for (const col of this.colliders.values()) {
      if (col.disabled || col.vehicleOnly) continue;
      if (ignoreId && col.id === ignoreId) continue;
      if (col.maxY < 0.28) continue;

      const dx = x - col.cx;
      const dz = z - col.cz;
      const localX = dx * col.cos - dz * col.sin;
      const localZ = dx * col.sin + dz * col.cos;

      if (
        Math.abs(localX) >= col.halfW + radius ||
        Math.abs(localZ) >= col.halfD + radius
      ) {
        continue;
      }

      const clampedX = Math.max(-col.halfW, Math.min(col.halfW, localX));
      const clampedZ = Math.max(-col.halfD, Math.min(col.halfD, localZ));
      const diffX = localX - clampedX;
      const diffZ = localZ - clampedZ;
      if (diffX * diffX + diffZ * diffZ < radius * radius) {
        return false;
      }
    }
    return true;
  }

  /**
   * 2-C: カメラ遮蔽回避用の 3D Ray vs OBB スラブ法レイキャスト。
   * 注視点 (origin) からカメラ方向 (dir, 正規化済み) へ距離 maxDistance のレイを飛ばし、
   * 建物・壁・駐車車両・街区外周壁に遮られる場合は最も近いヒット距離 (m) を返す（遮蔽なしは null）。
   */
  public raycastCameraOcclusion(
    originX: number,
    originY: number,
    originZ: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    maxDistance: number,
    ignoreId?: string,
    minObstacleHeight = 1.2,
  ): number | null {
    if (maxDistance <= 0.01) return null;

    let closestHit = maxDistance;
    let hasHit = false;
    const eps = 1e-6;

    // 1. 登録済み OBB コライダー（建物・駐車車両・自販機等）との 3D スラブ交差判定
    for (const col of this.colliders.values()) {
      if (col.disabled || col.vehicleOnly) continue;
      if (ignoreId && col.id === ignoreId) continue;
      if (col.maxY < minObstacleHeight) continue;

      const relX = originX - col.cx;
      const relZ = originZ - col.cz;
      const ox = relX * col.cos - relZ * col.sin;
      const oz = relX * col.sin + relZ * col.cos;
      const dx = dirX * col.cos - dirZ * col.sin;
      const dz = dirX * col.sin + dirZ * col.cos;

      let tMin = 0;
      let tMax = closestHit;

      // X スラブ [-halfW, +halfW]
      if (Math.abs(dx) < eps) {
        if (ox < -col.halfW || ox > col.halfW) continue;
      } else {
        const invDx = 1 / dx;
        let t1 = (-col.halfW - ox) * invDx;
        let t2 = (col.halfW - ox) * invDx;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      // Y スラブ [minY, maxY]
      if (Math.abs(dirY) < eps) {
        if (originY < col.minY || originY > col.maxY) continue;
      } else {
        const invDy = 1 / dirY;
        let t1 = (col.minY - originY) * invDy;
        let t2 = (col.maxY - originY) * invDy;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      // Z スラブ [-halfD, +halfD]
      if (Math.abs(dz) < eps) {
        if (oz < -col.halfD || oz > col.halfD) continue;
      } else {
        const invDz = 1 / dz;
        let t1 = (-col.halfD - oz) * invDz;
        let t2 = (col.halfD - oz) * invDz;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      // 注視点が外部にあり、レイ前方でヒットした場合のみ採用
      if (tMin > 0.02 && tMin < closestHit) {
        closestHit = tMin;
        hasHit = true;
      }
    }

    // 2. 街区外周境界壁との交差判定（非対称拡張境界対応・カメラの街区外はみ出し防止）
    if (Math.abs(dirX) >= eps) {
      const boundX = dirX > 0 ? this.worldBounds.maxX : this.worldBounds.minX;
      const t = (boundX - originX) / dirX;
      if (t > 0.02 && t < closestHit) {
        closestHit = t;
        hasHit = true;
      }
    }
    if (Math.abs(dirZ) >= eps) {
      const boundZ = dirZ > 0 ? this.worldBounds.maxZ : this.worldBounds.minZ;
      const t = (boundZ - originZ) / dirZ;
      if (t > 0.02 && t < closestHit) {
        closestHit = t;
        hasHit = true;
      }
    }

    return hasHit ? closestHit : null;
  }

  /**
   * PHASE 4-C: パトカー等の車両障害物回避用 2D 幅付き（膨張OBB）レイキャスト（ゼロアロケーション）。
   * - resolveVehicleCollision と同一の対象条件（maxY >= 0.25、電柱・標識・ガードレール・ボラード・
   *   vehicleOnly ガード・建物・外周境界すべて対象）で前方の実効クリアランス距離 (m) を返す。
   */
  public raycastVehicleSensor(
    originX: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    maxDistance: number,
    halfWidthMargin: number,
    ignoreId?: string,
    ignoreId2?: string,
  ): number {
    if (maxDistance <= 0.01) return 0;

    let closestHit = maxDistance;
    const eps = 1e-6;
    const halfRange = maxDistance * 0.5;
    const midX = originX + dirX * halfRange;
    const midZ = originZ + dirZ * halfRange;

    for (const col of this.colliders.values()) {
      if (col.disabled) continue;
      if (col.maxY < 0.25) continue;
      if (ignoreId && col.id === ignoreId) continue;
      if (ignoreId2 && col.id === ignoreId2) continue;

      const extW = col.halfW + halfWidthMargin;
      const extD = col.halfD + halfWidthMargin;
      const boundR = halfRange + extW + extD;
      const mdx = col.cx - midX;
      const mdz = col.cz - midZ;
      if (mdx * mdx + mdz * mdz > boundR * boundR) continue;

      // ワールド -> OBB ローカル座標へ変換 (rotationY の逆回転)
      const relX = originX - col.cx;
      const relZ = originZ - col.cz;
      const ox = relX * col.cos - relZ * col.sin;
      const oz = relX * col.sin + relZ * col.cos;
      const dx = dirX * col.cos - dirZ * col.sin;
      const dz = dirX * col.sin + dirZ * col.cos;

      let tMin = 0;
      let tMax = closestHit;

      if (Math.abs(dx) < eps) {
        if (ox < -extW || ox > extW) continue;
      } else {
        const invDx = 1 / dx;
        let t1 = (-extW - ox) * invDx;
        let t2 = (extW - ox) * invDx;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (Math.abs(dz) < eps) {
        if (oz < -extD || oz > extD) continue;
      } else {
        const invDz = 1 / dz;
        let t1 = (-extD - oz) * invDz;
        let t2 = (extD - oz) * invDz;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (tMin <= tMax && tMax > 0.12 && tMin < closestHit) {
        closestHit = tMin > 0 ? tMin : 0;
      }
    }

    const minX = this.worldBounds.minX + halfWidthMargin;
    const maxX = this.worldBounds.maxX - halfWidthMargin;
    const minZ = this.worldBounds.minZ + halfWidthMargin;
    const maxZ = this.worldBounds.maxZ - halfWidthMargin;

    if (dirX > eps) {
      const t = (maxX - originX) / dirX;
      if (t < closestHit) closestHit = t > 0 ? t : 0;
    } else if (dirX < -eps) {
      const t = (minX - originX) / dirX;
      if (t < closestHit) closestHit = t > 0 ? t : 0;
    }

    if (dirZ > eps) {
      const t = (maxZ - originZ) / dirZ;
      if (t < closestHit) closestHit = t > 0 ? t : 0;
    } else if (dirZ < -eps) {
      const t = (minZ - originZ) / dirZ;
      if (t < closestHit) closestHit = t > 0 ? t : 0;
    }

    return closestHit;
  }
}
