import type { CollisionWorld, ObbCollider } from '../world/collisionWorld';
import {
  EXPANDED_BENCH_PLACEMENTS,
  type BenchPlacement,
} from '../world/expandedWorld';

const CELL_SIZE = 10.0;
const INV_CELL_SIZE = 1.0 / CELL_SIZE;
const HASH_STRIDE = 4096;
const HASH_OFFSET = 2048;

function cellKey(cx: number, cz: number): number {
  return (cx + HASH_OFFSET) * HASH_STRIDE + (cz + HASH_OFFSET);
}

export interface GridColliderEntry {
  readonly col: ObbCollider;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly boundR: number;
  stamp: number;
}

export interface ForwardAvoidanceResult {
  /** 回避用の単位化前横ステアリング X */
  steerX: number;
  /** 回避用の単位化前横ステアリング Z */
  steerZ: number;
  /** 障害物接近による減速係数 (0.15..1.0) */
  speedFactor: number;
  /** 正面直近が塞がれているか */
  blockedAhead: boolean;
  /** 開けている側（+1 = 左側(+left), -1 = 右側(-left), 0 = 均等） */
  openSide: number;
}

export interface SafePointResult {
  x: number;
  z: number;
  adjusted: boolean;
}

export interface RealVendingMachineSpec {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  /** 歩行者が立つ開けた正面方向ベクトル X（単位） */
  readonly frontX: number;
  /** 歩行者が立つ開けた正面方向ベクトル Z（単位） */
  readonly frontZ: number;
  /** 歩行者が自販機正面に立つための安全な距離 (m) */
  readonly standDist: number;
}

/**
 * 街中の全13基の実 GLB 自動販売機（cityLayout.ts 3基 + japaneseProps.ts 10基）の正面・立ち位置定義。
 */
export const REAL_VENDING_MACHINES: readonly RealVendingMachineSpec[] = [
  // 内側コア街区（ペア GLB 3基：奥行 ~1.1m -> 中心から 1.25m 前方で安全に正面対面）
  { id: 'prop_vending_nw', x: -10.3, z: -14.0, frontX: 1, frontZ: 0, standDist: 1.32 },
  { id: 'prop_vending_se', x: 10.3, z: 14.0, frontX: -1, frontZ: 0, standDist: 1.32 },
  { id: 'prop_vending_sw', x: -10.3, z: 24.0, frontX: 1, frontZ: 0, standDist: 1.32 },
  // 拡張街区・公園・駅前広場（単体 GLB 10基：奥行 ~0.77m -> 中心から 1.15m 前方）
  { id: 'jp_vm_n_west', x: -10.35, z: -38.0, frontX: 1, frontZ: 0, standDist: 1.22 },
  { id: 'jp_vm_n_east', x: 10.35, z: -48.0, frontX: -1, frontZ: 0, standDist: 1.22 },
  { id: 'jp_vm_s_west', x: -10.35, z: 44.0, frontX: 1, frontZ: 0, standDist: 1.22 },
  { id: 'jp_vm_s_east', x: 10.35, z: 52.0, frontX: -1, frontZ: 0, standDist: 1.22 },
  { id: 'jp_vm_w_north', x: -36.0, z: -10.35, frontX: 0, frontZ: 1, standDist: 1.22 },
  { id: 'jp_vm_e_south', x: 38.0, z: 10.35, frontX: 0, frontZ: -1, standDist: 1.22 },
  { id: 'jp_vm_park_w', x: 13.4, z: -95.5, frontX: 1, frontZ: 0, standDist: 1.35 },
  { id: 'jp_vm_park_n', x: 61.5, z: -120.6, frontX: 0, frontZ: 1, standDist: 1.35 },
  { id: 'jp_vm_plaza_w', x: -29.8, z: 91.5, frontX: 1, frontZ: 0, standDist: 1.25 },
  { id: 'jp_vm_plaza_e', x: 28.0, z: 104.0, frontX: -1, frontZ: 0, standDist: 1.25 },
];

/**
 * 指定点 (px, pz) から OBB 表面までの符号付き距離（内部は負値）をゼロアロケーションで算出。
 */
function signedDistPointToObb(px: number, pz: number, col: ObbCollider): number {
  const dx = px - col.cx;
  const dz = pz - col.cz;
  const localX = dx * col.cos - dz * col.sin;
  const localZ = dx * col.sin + dz * col.cos;

  const qx = Math.abs(localX) - col.halfW;
  const qz = Math.abs(localZ) - col.halfD;

  if (qx <= 0 && qz <= 0) {
    return Math.max(qx, qz);
  }
  const ox = qx > 0 ? qx : 0;
  const oz = qz > 0 ? qz : 0;
  return Math.hypot(ox, oz);
}

/**
 * PHASE 5-NPC2: 歩行者 NPC 専用 10m セル 2D 空間ハッシュグリッド。
 * - `CollisionWorld.getColliderVersion()` に連動してレイアウト確定時にのみ再構築（実行時毎フレーム再構築 0）。
 * - 毎フレームのレイキャスト・オブジェクト確保を一切行わず、`queryStamp` で O(1) 近傍 OBB 回避を実行する。
 */
export class PedestrianSpatialGrid {
  private readonly collisionWorld: CollisionWorld;
  private readonly cells = new Map<number, GridColliderEntry[]>();
  private entries: GridColliderEntry[] = [];
  private syncedVersion = -1;
  private queryStamp = 0;

  constructor(collisionWorld: CollisionWorld) {
    this.collisionWorld = collisionWorld;
    this.syncIfDirty();
  }

  /** コライダー集合が更新されていればグリッドを再構築し、更新があった場合 true を返す */
  public syncIfDirty(): boolean {
    const v = this.collisionWorld.getColliderVersion();
    if (v === this.syncedVersion) return false;
    this.syncedVersion = v;

    this.cells.clear();
    const nextEntries: GridColliderEntry[] = [];

    this.collisionWorld.forEachCollider((col) => {
      if (col.vehicleOnly) return;
      if (col.maxY < 0.28) return;
      // AI交通車両の動的コライダーは別途 vehicleObstacles で精密回避するため静的グリッドから除外
      if (
        col.id.startsWith('traffic_') ||
        col.id.startsWith('police_patrol_')
      ) {
        return;
      }

      const absCos = Math.abs(col.cos);
      const absSin = Math.abs(col.sin);
      const extX = col.halfW * absCos + col.halfD * absSin;
      const extZ = col.halfW * absSin + col.halfD * absCos;
      const minX = col.cx - extX;
      const maxX = col.cx + extX;
      const minZ = col.cz - extZ;
      const maxZ = col.cz + extZ;

      const entry: GridColliderEntry = {
        col,
        minX,
        maxX,
        minZ,
        maxZ,
        boundR: Math.hypot(col.halfW, col.halfD),
        stamp: 0,
      };
      nextEntries.push(entry);

      const minCx = Math.floor(minX * INV_CELL_SIZE);
      const maxCx = Math.floor(maxX * INV_CELL_SIZE);
      const minCz = Math.floor(minZ * INV_CELL_SIZE);
      const maxCz = Math.floor(maxZ * INV_CELL_SIZE);

      for (let cx = minCx; cx <= maxCx; cx += 1) {
        for (let cz = minCz; cz <= maxCz; cz += 1) {
          const k = cellKey(cx, cz);
          let bucket = this.cells.get(k);
          if (!bucket) {
            bucket = [];
            this.cells.set(k, bucket);
          }
          bucket.push(entry);
        }
      }
    });

    this.entries = nextEntries;
    return true;
  }

  public getSyncedVersion(): number {
    return this.syncedVersion;
  }

  public getEntryCount(): number {
    return this.entries.length;
  }

  /**
   * 点 (x, z) が半径 radius のマージン込みで静的障害物から安全に離れているかを O(1) で判定。
   */
  public isPointClearFast(
    x: number,
    z: number,
    radius: number,
    ignoreId?: string,
  ): boolean {
    const bounds = this.collisionWorld.worldBounds;
    if (
      x < bounds.minX + radius ||
      x > bounds.maxX - radius ||
      z < bounds.minZ + radius ||
      z > bounds.maxZ - radius
    ) {
      return false;
    }

    const minCx = Math.floor((x - radius) * INV_CELL_SIZE);
    const maxCx = Math.floor((x + radius) * INV_CELL_SIZE);
    const minCz = Math.floor((z - radius) * INV_CELL_SIZE);
    const maxCz = Math.floor((z + radius) * INV_CELL_SIZE);

    this.queryStamp += 1;
    const stamp = this.queryStamp;

    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cz = minCz; cz <= maxCz; cz += 1) {
        const bucket = this.cells.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const entry = bucket[i];
          if (entry.stamp === stamp) continue;
          entry.stamp = stamp;
          if (ignoreId && entry.col.id === ignoreId) continue;
          if (
            x + radius < entry.minX ||
            x - radius > entry.maxX ||
            z + radius < entry.minZ ||
            z - radius > entry.maxZ
          ) {
            continue;
          }
          if (signedDistPointToObb(x, z, entry.col) < radius) {
            return false;
          }
        }
      }
    }
    return true;
  }

  /**
   * 点 (px, pz) から最も近い静的 OBB 表面までの最小距離（安全余裕）を O(1) 計測（最大 cap）。
   */
  private measurePointClearance(
    px: number,
    pz: number,
    searchR: number,
    ignoreId?: string,
  ): number {
    const minCx = Math.floor((px - searchR) * INV_CELL_SIZE);
    const maxCx = Math.floor((px + searchR) * INV_CELL_SIZE);
    const minCz = Math.floor((pz - searchR) * INV_CELL_SIZE);
    const maxCz = Math.floor((pz + searchR) * INV_CELL_SIZE);

    this.queryStamp += 1;
    const stamp = this.queryStamp;
    let best = searchR;

    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cz = minCz; cz <= maxCz; cz += 1) {
        const bucket = this.cells.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const entry = bucket[i];
          if (entry.stamp === stamp) continue;
          entry.stamp = stamp;
          if (ignoreId && entry.col.id === ignoreId) continue;
          if (
            px + best < entry.minX ||
            px - best > entry.maxX ||
            pz + best < entry.minZ ||
            pz - best > entry.maxZ
          ) {
            continue;
          }
          const d = signedDistPointToObb(px, pz, entry.col);
          if (d < best) {
            best = d;
            if (best <= -0.5) return best;
          }
        }
      }
    }
    return best;
  }

  /**
   * PHASE 5-NPC2: 前方 1.4〜2.2m の静的障害物（自販機・電柱・ボラード・ベンチ・木・建物角）を
   * 空間グリッドからゼロアロケーションで検知し、左右の広い隙間へ滑らかに回避ステアリングを算出する。
   */
  public evaluateForwardAvoidance(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    pedRadius: number,
    lookAheadM: number,
    out: ForwardAvoidanceResult,
    ignoreColliderId?: string,
  ): void {
    out.steerX = 0;
    out.steerZ = 0;
    out.speedFactor = 1.0;
    out.blockedAhead = false;
    out.openSide = 0;

    // 左手垂直ベクトル（+X=左 の進行方向基準: fwd=(dirX, dirZ) -> left=(dirZ, -dirX)）
    const leftX = dirZ;
    const leftZ = -dirX;

    const midX = x + dirX * (lookAheadM * 0.52);
    const midZ = z + dirZ * (lookAheadM * 0.52);
    const probeR = lookAheadM * 0.62 + pedRadius + 0.45;

    const minCx = Math.floor((midX - probeR) * INV_CELL_SIZE);
    const maxCx = Math.floor((midX + probeR) * INV_CELL_SIZE);
    const minCz = Math.floor((midZ - probeR) * INV_CELL_SIZE);
    const maxCz = Math.floor((midZ + probeR) * INV_CELL_SIZE);

    this.queryStamp += 1;
    const stamp = this.queryStamp;

    const corridorMargin = pedRadius + 0.24;
    let closestThreatT = lookAheadM + 1.0;
    let threatDetected = false;
    let repulseLeft = 0;

    // 前方 3 サンプル点（0.65m, 1.35m, lookAheadM）で OBB 近接をチェック
    const s1 = Math.min(0.68, lookAheadM * 0.36);
    const s2 = Math.min(1.38, lookAheadM * 0.70);
    const s3 = lookAheadM;

    const p1x = x + dirX * s1;
    const p1z = z + dirZ * s1;
    const p2x = x + dirX * s2;
    const p2z = z + dirZ * s2;
    const p3x = x + dirX * s3;
    const p3z = z + dirZ * s3;

    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cz = minCz; cz <= maxCz; cz += 1) {
        const bucket = this.cells.get(cellKey(cx, cz));
        if (!bucket) continue;

        for (let i = 0; i < bucket.length; i += 1) {
          const entry = bucket[i];
          if (entry.stamp === stamp) continue;
          entry.stamp = stamp;

          const col = entry.col;
          if (ignoreColliderId && col.id === ignoreColliderId) continue;

          if (
            midX + probeR < entry.minX ||
            midX - probeR > entry.maxX ||
            midZ + probeR < entry.minZ ||
            midZ - probeR > entry.maxZ
          ) {
            continue;
          }

          const d1 = signedDistPointToObb(p1x, p1z, col);
          const d2 = signedDistPointToObb(p2x, p2z, col);
          const d3 = signedDistPointToObb(p3x, p3z, col);
          const minD = d1 < d2 ? (d1 < d3 ? d1 : d3) : d2 < d3 ? d2 : d3;

          if (minD >= corridorMargin) continue;

          threatDetected = true;
          const hitT = d1 < corridorMargin ? s1 : d2 < corridorMargin ? s2 : s3;
          if (hitT < closestThreatT) {
            closestThreatT = hitT;
          }

          // 障害物中心が左右どちら側にあるか（逆方向へ反発力を加算）
          const relX = col.cx - x;
          const relZ = col.cz - z;
          const sideDot = relX * leftX + relZ * leftZ;
          const urgency = Math.max(
            0.25,
            1.0 - (hitT - 0.3) / Math.max(0.5, lookAheadM),
          );
          const penWeight = Math.min(
            1.6,
            (corridorMargin - minD) / Math.max(0.2, corridorMargin),
          );
          // 障害物が左側にあれば右(-1)、右側にあれば左(+1)へ寄せる
          const pushSign = sideDot >= 0 ? -1 : 1;
          repulseLeft += pushSign * urgency * (0.65 + penWeight * 0.85);
        }
      }
    }

    if (!threatDetected) return;

    // 左右どちらの隙間が広いかを直接クリアランス計測（+left vs -left の 0.85m & 1.55m オフセット）
    const probeFwd = Math.min(lookAheadM * 0.72, Math.max(0.85, closestThreatT));
    const baseProbeX = x + dirX * probeFwd;
    const baseProbeZ = z + dirZ * probeFwd;

    const leftClearNear = this.measurePointClearance(
      baseProbeX + leftX * 0.88,
      baseProbeZ + leftZ * 0.88,
      1.6,
      ignoreColliderId,
    );
    const leftClearFar = this.measurePointClearance(
      baseProbeX + leftX * 1.55,
      baseProbeZ + leftZ * 1.55,
      1.6,
      ignoreColliderId,
    );
    const rightClearNear = this.measurePointClearance(
      baseProbeX - leftX * 0.88,
      baseProbeZ - leftZ * 0.88,
      1.6,
      ignoreColliderId,
    );
    const rightClearFar = this.measurePointClearance(
      baseProbeX - leftX * 1.55,
      baseProbeZ - leftZ * 1.55,
      1.6,
      ignoreColliderId,
    );

    const leftScore = Math.min(leftClearNear, 1.3) * 0.65 + Math.min(leftClearFar, 1.3) * 0.35;
    const rightScore =
      Math.min(rightClearNear, 1.3) * 0.65 + Math.min(rightClearFar, 1.3) * 0.35;

    let chosenSide: number;
    if (Math.abs(leftScore - rightScore) > 0.14) {
      chosenSide = leftScore > rightScore ? 1 : -1;
    } else {
      chosenSide = repulseLeft >= 0 ? 1 : -1;
    }

    out.openSide = chosenSide;
    const proximity = Math.max(
      0.22,
      Math.min(1.0, 1.0 - (closestThreatT - 0.45) / Math.max(0.5, lookAheadM - 0.3)),
    );
    const steerMag = 0.65 + proximity * 1.25;
    out.steerX = leftX * chosenSide * steerMag;
    out.steerZ = leftZ * chosenSide * steerMag;

    if (closestThreatT <= 0.82) {
      out.blockedAhead = true;
      out.speedFactor = Math.max(0.32, 0.72 - proximity * 0.35);
    } else {
      out.speedFactor = Math.max(0.58, 1.0 - proximity * 0.32);
    }
  }

  /**
   * PHASE 5-NPC2: 全 POI / ウェイポイント座標をコライダー外側の安全な立ち位置（約 0.85〜1.10m 手前）へ自動スナップ。
   */
  public snapPoiToSafeStandPoint(
    x: number,
    z: number,
    lookYaw: number,
    pedRadius: number,
    out: SafePointResult,
  ): boolean {
    const safeClear = pedRadius + 0.24; // 合計 ~0.58m 余裕
    out.x = x;
    out.z = z;
    out.adjusted = false;

    if (this.isPointClearFast(x, z, safeClear)) {
      return false;
    }

    // まず最も深く重なっている / 近接している OBB を特定
    const searchR = safeClear + 0.8;
    const minCx = Math.floor((x - searchR) * INV_CELL_SIZE);
    const maxCx = Math.floor((x + searchR) * INV_CELL_SIZE);
    const minCz = Math.floor((z - searchR) * INV_CELL_SIZE);
    const maxCz = Math.floor((z + searchR) * INV_CELL_SIZE);

    this.queryStamp += 1;
    const stamp = this.queryStamp;
    let worstCol: ObbCollider | null = null;
    let worstDist = safeClear;

    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cz = minCz; cz <= maxCz; cz += 1) {
        const bucket = this.cells.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const entry = bucket[i];
          if (entry.stamp === stamp) continue;
          entry.stamp = stamp;
          const d = signedDistPointToObb(x, z, entry.col);
          if (d < worstDist) {
            worstDist = d;
            worstCol = entry.col;
          }
        }
      }
    }

    // 1. lookYaw の逆方向（POI正面の手前 0.90..1.15m）を最優先候補として試す
    const backX = -Math.sin(lookYaw);
    const backZ = -Math.cos(lookYaw);
    for (let step = 0; step < 5; step += 1) {
      const dist = 0.55 + step * 0.35;
      const cx = x + backX * dist;
      const cz = z + backZ * dist;
      if (this.isPointClearFast(cx, cz, safeClear)) {
        out.x = cx;
        out.z = cz;
        out.adjusted = true;
        return true;
      }
    }

    // 2. 重なっている OBB の中心から外側方向（正面手前 0.95m）へ押し出し
    if (worstCol) {
      const dx = x - worstCol.cx;
      const dz = z - worstCol.cz;
      const localX = dx * worstCol.cos - dz * worstCol.sin;
      const localZ = dx * worstCol.sin + dz * worstCol.cos;
      const penX = worstCol.halfW - Math.abs(localX);
      const penZ = worstCol.halfD - Math.abs(localZ);

      let pushLX = 0;
      let pushLZ = 0;
      const desiredOut = 0.92;
      if (penX < penZ) {
        pushLX = (localX >= 0 ? 1 : -1) * (worstCol.halfW + desiredOut) - localX;
      } else {
        pushLZ = (localZ >= 0 ? 1 : -1) * (worstCol.halfD + desiredOut) - localZ;
      }
      const candX = x + pushLX * worstCol.cos + pushLZ * worstCol.sin;
      const candZ = z - pushLX * worstCol.sin + pushLZ * worstCol.cos;
      if (this.isPointClearFast(candX, candZ, safeClear)) {
        out.x = candX;
        out.z = candZ;
        out.adjusted = true;
        return true;
      }
    }

    // 3. 12方向放射探索（0.85m / 1.4m / 2.1m）で最も近い安全な立ち位置を発見
    const radii = [0.85, 1.35, 1.95, 2.65];
    for (let rIdx = 0; rIdx < radii.length; rIdx += 1) {
      const r = radii[rIdx];
      for (let a = 0; a < 12; a += 1) {
        const ang = (a / 12) * Math.PI * 2;
        const candX = x + Math.sin(ang) * r;
        const candZ = z + Math.cos(ang) * r;
        if (this.isPointClearFast(candX, candZ, safeClear)) {
          out.x = candX;
          out.z = candZ;
          out.adjusted = true;
          return true;
        }
      }
    }

    return false;
  }

  /**
   * スタック脱出用の横ステップ迂回座標を空間グリッドからゼロアロケーションで見つける。
   */
  public findDetourPoint(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    pedRadius: number,
    preferSide: number,
    out: SafePointResult,
  ): boolean {
    const leftX = dirZ;
    const leftZ = -dirX;
    const firstSide = preferSide < 0 ? -1 : 1;
    const safeR = pedRadius + 0.16;

    // 候補: 横へ 1.35m..2.1m + 前方へ 0.8m..1.8m（失敗時は逆サイド→斜め後方へ）
    for (let sTry = 0; sTry < 2; sTry += 1) {
      const side = sTry === 0 ? firstSide : -firstSide;
      const latCandidates = [1.35, 1.95, 0.95];
      const fwdCandidates = [1.45, 0.65, -0.55];
      for (let li = 0; li < latCandidates.length; li += 1) {
        for (let fi = 0; fi < fwdCandidates.length; fi += 1) {
          const cx = x + leftX * side * latCandidates[li] + dirX * fwdCandidates[fi];
          const cz = z + leftZ * side * latCandidates[li] + dirZ * fwdCandidates[fi];
          if (this.isPointClearFast(cx, cz, safeR)) {
            out.x = cx;
            out.z = cz;
            out.adjusted = true;
            return true;
          }
        }
      }
    }

    out.x = x - dirX * 1.1;
    out.z = z - dirZ * 1.1;
    out.adjusted = false;
    return false;
  }

  /**
   * 指定座標に最も近い実在 GLB 自販機を探し、安全な正面立ち位置と向き角を算出する。
   */
  public findNearestVendingStand(
    x: number,
    z: number,
    maxDistM: number,
    pedRadius: number,
    outPos: SafePointResult,
  ): { machine: RealVendingMachineSpec; lookYaw: number } | null {
    let best: RealVendingMachineSpec | null = null;
    let bestDistSq = maxDistM * maxDistM;

    for (let i = 0; i < REAL_VENDING_MACHINES.length; i += 1) {
      const vm = REAL_VENDING_MACHINES[i];
      const dx = vm.x - x;
      const dz = vm.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = vm;
      }
    }

    if (!best) return null;

    const rawStandX = best.x + best.frontX * best.standDist;
    const rawStandZ = best.z + best.frontZ * best.standDist;
    const lookYaw = Math.atan2(-best.frontX, -best.frontZ);

    outPos.x = rawStandX;
    outPos.z = rawStandZ;
    outPos.adjusted = false;

    if (!this.isPointClearFast(rawStandX, rawStandZ, pedRadius + 0.14)) {
      this.snapPoiToSafeStandPoint(rawStandX, rawStandZ, lookYaw, pedRadius, outPos);
    }

    return {
      machine: best,
      lookYaw: Math.atan2(best.x - outPos.x, best.z - outPos.z),
    };
  }
}

export interface BenchSeatReservation {
  readonly bench: BenchPlacement;
  /** ベンチ前の到着・立ち上がり安全位置 X */
  readonly approachX: number;
  /** ベンチ前の到着・立ち上がり安全位置 Z */
  readonly approachZ: number;
  /** ベンチ座面中央の着座ルート X */
  readonly seatX: number;
  /** ベンチ座面中央の着座ルート Z */
  readonly seatZ: number;
  /** 着座時の正面ヨー角 (rad) */
  readonly facingYaw: number;
}

/**
 * PHASE 5-NPC2: さくら中央公園10脚＋駅前広場4脚（計14脚）のベンチ占有管理。
 * - 1ベンチにつき最大1名（NPC同士・プレイヤーとの重複着座を完全防止）。
 */
export class BenchOccupancyManager {
  private readonly seats: readonly BenchSeatReservation[];
  private readonly occupantByIndex: Array<string | null>;
  private playerBenchId: string | null = null;
  private playerX = 9999;
  private playerZ = 9999;

  constructor(benches: readonly BenchPlacement[] = EXPANDED_BENCH_PLACEMENTS) {
    this.seats = benches.map((bench) => {
      const fwdX = Math.sin(bench.yaw);
      const fwdZ = Math.cos(bench.yaw);
      return {
        bench,
        approachX: bench.x + fwdX * 0.96,
        approachZ: bench.z + fwdZ * 0.96,
        // lockHorizontalHips=true の座りクリップでは Hips がルート直上にあるため、
        // 座面中央（localZ ≈ +0.08m）に腰が乗る位置へ配置（太ももが前方へ伸び、足先はベンチ前で接地）
        seatX: bench.x + fwdX * 0.14,
        seatZ: bench.z + fwdZ * 0.14,
        facingYaw: bench.yaw,
      };
    });
    this.occupantByIndex = new Array<string | null>(this.seats.length).fill(null);
  }

  public syncPlayerState(
    playerBenchId: string | null,
    playerX: number,
    playerZ: number,
  ): void {
    this.playerBenchId = playerBenchId;
    this.playerX = playerX;
    this.playerZ = playerZ;
  }

  /** 指定座標付近（maxDistM 以内）の空きベンチを1脚予約する */
  public tryReserveNearest(
    citizenId: string,
    x: number,
    z: number,
    maxDistM = 11.0,
  ): BenchSeatReservation | null {
    // すでに予約中ならそのまま返す
    for (let i = 0; i < this.seats.length; i += 1) {
      if (this.occupantByIndex[i] === citizenId) {
        return this.seats[i];
      }
    }

    let bestIdx = -1;
    let bestDistSq = maxDistM * maxDistM;

    for (let i = 0; i < this.seats.length; i += 1) {
      if (this.occupantByIndex[i] !== null) continue;
      const seat = this.seats[i];
      if (this.playerBenchId && seat.bench.id === this.playerBenchId) continue;

      // プレイヤーがベンチ至近距離（1.5m以内）にいる場合は遠慮する
      const pdx = seat.bench.x - this.playerX;
      const pdz = seat.bench.z - this.playerZ;
      if (pdx * pdx + pdz * pdz < 1.55 * 1.55) continue;

      const dx = seat.approachX - x;
      const dz = seat.approachZ - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) return null;
    this.occupantByIndex[bestIdx] = citizenId;
    return this.seats[bestIdx];
  }

  public release(citizenId: string): void {
    for (let i = 0; i < this.occupantByIndex.length; i += 1) {
      if (this.occupantByIndex[i] === citizenId) {
        this.occupantByIndex[i] = null;
      }
    }
  }

  public isOccupiedByPlayer(benchId: string): boolean {
    return this.playerBenchId === benchId;
  }
}
