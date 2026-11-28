import { findNearestSafeRoadPose } from '../gameplay/vehicleRecovery';
import { CITY_METRICS, type CollisionWorld } from '../world/collisionWorld';

export interface RoadGraphNode {
  id: number;
  x: number;
  z: number;
  neighbors: number[];
  edgeLens: number[];
}

export interface PoliceSpawnPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface SpawnCandidate {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

/**
 * PHASE 5-C1: 市街地幹線・外周道路ループ・駅前ロータリー・西側新都心・東側日本商店街を
 * シームレスに結ぶ軽量道路ウェイポイントグラフ（ゼロアロケーション最短経路探索＋スポーン探索）。
 */
export class PoliceRoadGraph {
  private readonly nodes: RoadGraphNode[] = [];
  private readonly spawnCandidates: SpawnCandidate[] = [];

  // Dijkstra 用事前確保バッファ（毎フレーム/再探索時のアロケーションゼロ）
  private readonly distArr: Float64Array;
  private readonly prevArr: Int32Array;
  private readonly visitedArr: Uint8Array;

  constructor() {
    this.buildGraph();
    const count = this.nodes.length;
    this.distArr = new Float64Array(count);
    this.prevArr = new Int32Array(count);
    this.visitedArr = new Uint8Array(count);
  }

  private addNode(x: number, z: number): number {
    const id = this.nodes.length;
    this.nodes.push({ id, x, z, neighbors: [], edgeLens: [] });
    return id;
  }

  private connect(a: number, b: number): void {
    const na = this.nodes[a];
    const nb = this.nodes[b];
    if (!na || !nb || a === b) return;
    if (na.neighbors.includes(b)) return;
    const len = Math.hypot(nb.x - na.x, nb.z - na.z);
    na.neighbors.push(b);
    na.edgeLens.push(len);
    nb.neighbors.push(a);
    nb.edgeLens.push(len);

    // 道路エッジ沿いのスポーン候補を事前構築
    if (len > 1.0) {
      const tx = (nb.x - na.x) / len;
      const tz = (nb.z - na.z) / len;
      const steps = Math.max(1, Math.min(3, Math.floor(len / 24)));
      for (let s = 0; s <= steps; s += 1) {
        const t = steps === 0 ? 0.5 : s / steps;
        this.spawnCandidates.push({
          x: na.x + (nb.x - na.x) * t,
          z: na.z + (nb.z - na.z) * t,
          tx,
          tz,
        });
      }
    }
  }

  private buildGraph(): void {
    const ring = CITY_METRICS.outerRingHalfSpan; // 134
    const straight = ring - CITY_METRICS.outerRingCornerRadius; // 92
    const cornerDiag = straight + CITY_METRICS.outerRingCornerRadius * Math.SQRT1_2; // ~121.7
    const rotC = CITY_METRICS.rotaryCenter; // (0, 104)
    const rotR =
      (CITY_METRICS.rotaryIslandRadius + CITY_METRICS.rotaryOuterRoadRadius) *
      0.5; // 15.5
    const wnt = CITY_METRICS.westNewTown;
    const ejs = CITY_METRICS.eastJapanStreet;

    // 1. 中央十字幹線
    const center = this.addNode(0, 0);
    const nMid1 = this.addNode(0, -45);
    const nMid2 = this.addNode(0, -92);
    const nJunc = this.addNode(0, -ring);

    const sMid1 = this.addNode(0, 45);
    const sRotN = this.addNode(rotC.x, rotC.z - rotR);
    const sRotE = this.addNode(rotC.x + rotR, rotC.z);
    const sRotS = this.addNode(rotC.x, rotC.z + rotR);
    const sRotW = this.addNode(rotC.x - rotR, rotC.z);
    const sJunc = this.addNode(0, ring);

    const wMid1 = this.addNode(-45, 0);
    const wMid2 = this.addNode(-92, 0);
    const wJunc = this.addNode(-ring, 0);

    const eMid1 = this.addNode(45, 0);
    const eMid2 = this.addNode(92, 0);
    const eJunc = this.addNode(ring, 0);

    this.connect(center, nMid1);
    this.connect(nMid1, nMid2);
    this.connect(nMid2, nJunc);

    this.connect(center, sMid1);
    this.connect(sMid1, sRotN);
    this.connect(sRotN, sRotE);
    this.connect(sRotE, sRotS);
    this.connect(sRotS, sRotW);
    this.connect(sRotW, sRotN);
    this.connect(sRotS, sJunc);

    this.connect(center, wMid1);
    this.connect(wMid1, wMid2);
    this.connect(wMid2, wJunc);

    this.connect(center, eMid1);
    this.connect(eMid1, eMid2);
    this.connect(eMid2, eJunc);

    // 2. 外周道路ループ（直線＋四隅R42カーブ）
    const rnW1 = this.addNode(-46, -ring);
    const rnW2 = this.addNode(-straight, -ring);
    const rcNW = this.addNode(-cornerDiag, -cornerDiag);
    const rwN2 = this.addNode(-ring, -straight);
    const rwN1 = this.addNode(-ring, -46);

    const rwS1 = this.addNode(-ring, 46);
    const rwS2 = this.addNode(-ring, straight);
    const rcSW = this.addNode(-cornerDiag, cornerDiag);
    const rsW2 = this.addNode(-straight, ring);
    const rsW1 = this.addNode(-46, ring);

    const rsE1 = this.addNode(46, ring);
    const rsE2 = this.addNode(straight, ring);
    const rcSE = this.addNode(cornerDiag, cornerDiag);
    const reS2 = this.addNode(ring, straight);
    const reS1 = this.addNode(ring, 46);

    const reN1 = this.addNode(ring, -46);
    const reN2 = this.addNode(ring, -straight);
    const rcNE = this.addNode(cornerDiag, -cornerDiag);
    const rnE2 = this.addNode(straight, -ring);
    const rnE1 = this.addNode(46, -ring);

    const ringLoop = [
      nJunc,
      rnE1,
      rnE2,
      rcNE,
      reN2,
      reN1,
      eJunc,
      reS1,
      reS2,
      rcSE,
      rsE2,
      rsE1,
      sJunc,
      rsW1,
      rsW2,
      rcSW,
      rwS2,
      rwS1,
      wJunc,
      rwN1,
      rwN2,
      rcNW,
      rnW2,
      rnW1,
    ];
    for (let i = 0; i < ringLoop.length; i += 1) {
      this.connect(ringLoop[i], ringLoop[(i + 1) % ringLoop.length]);
    }

    // 3. PHASE 5-G3a: 西側「新都心・商業エリア」接続道路・東西大通り・南北6交差ストリート
    let prevWestId = this.addNode(-154, 0);
    this.connect(wJunc, prevWestId);
    for (let i = 0; i < wnt.crossStreetXs.length; i += 1) {
      const sx = wnt.crossStreetXs[i];
      const mainId = this.addNode(sx, 0);
      this.connect(prevWestId, mainId);
      const northId = this.addNode(sx, wnt.minZ + 20);
      const southMidId = this.addNode(sx, 62);
      const southEndId = this.addNode(sx, wnt.maxZ - 20);
      this.connect(mainId, northId);
      this.connect(mainId, southMidId);
      this.connect(southMidId, southEndId);
      prevWestId = mainId;
    }
    const westFar1 = this.addNode(-635, 0);
    const westFar2 = this.addNode(wnt.minX + 18, 0);
    this.connect(prevWestId, westFar1);
    this.connect(westFar1, westFar2);

    // 4. PHASE 5-G3b: 東側「日本商店街エリア」接続道路・西側連絡通り・メイン通り・南北横通り
    const eConn = this.addNode(151, 0);
    const eFrontC = this.addNode(ejs.frontageCenterX, 0);
    const eFrontNMid = this.addNode(ejs.frontageCenterX, -38);
    const eFrontN = this.addNode(ejs.frontageCenterX, ejs.northCrossZ);
    const eFrontS = this.addNode(ejs.frontageCenterX, ejs.southCrossZ);

    const eMainC = this.addNode(ejs.mainStreetCenterX, 0);
    const eMainNMid = this.addNode(ejs.mainStreetCenterX, -38);
    const eMainN = this.addNode(ejs.mainStreetCenterX, ejs.northCrossZ);
    const eMainS = this.addNode(ejs.mainStreetCenterX, ejs.southCrossZ);

    const eNorthSpur = this.addNode(212, ejs.northCrossZ);
    const eSouthSpur = this.addNode(212, ejs.southCrossZ);

    this.connect(eJunc, eConn);
    this.connect(eConn, eFrontC);
    this.connect(eFrontC, eMainC);
    this.connect(eFrontC, eFrontNMid);
    this.connect(eFrontNMid, eFrontN);
    this.connect(eFrontC, eFrontS);
    this.connect(eMainC, eMainNMid);
    this.connect(eMainNMid, eMainN);
    this.connect(eMainC, eMainS);
    this.connect(eFrontN, eMainN);
    this.connect(eFrontS, eMainS);
    this.connect(eMainN, eNorthSpur);
    this.connect(eMainS, eSouthSpur);
  }

  public findNearestNodeId(x: number, z: number): number {
    let bestId = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.nodes.length; i += 1) {
      const n = this.nodes[i];
      const dx = n.x - x;
      const dz = n.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestId = i;
      }
    }
    return bestId;
  }

  /**
   * 道路グラフ上で (fromX, fromZ) -> (toX, toZ) へ向かう次の目標ウェイポイント座標を out へ書き込む。
   * 目標ノードが近傍または同一の場合は (toX, toZ) 自体を返す。
   */
  public computeNextWaypoint(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    out: { x: number; z: number },
  ): void {
    const startId = this.findNearestNodeId(fromX, fromZ);
    const goalId = this.findNearestNodeId(toX, toZ);

    if (startId === goalId) {
      out.x = toX;
      out.z = toZ;
      return;
    }

    const count = this.nodes.length;
    const dist = this.distArr;
    const prev = this.prevArr;
    const visited = this.visitedArr;

    for (let i = 0; i < count; i += 1) {
      dist[i] = Infinity;
      prev[i] = -1;
      visited[i] = 0;
    }
    dist[startId] = 0;

    for (let step = 0; step < count; step += 1) {
      let u = -1;
      let bestD = Infinity;
      for (let i = 0; i < count; i += 1) {
        if (visited[i] === 0 && dist[i] < bestD) {
          bestD = dist[i];
          u = i;
        }
      }
      if (u < 0 || u === goalId) break;
      visited[u] = 1;

      const node = this.nodes[u];
      for (let j = 0; j < node.neighbors.length; j += 1) {
        const v = node.neighbors[j];
        if (visited[v] !== 0) continue;
        const alt = bestD + node.edgeLens[j];
        if (alt < dist[v]) {
          dist[v] = alt;
          prev[v] = u;
        }
      }
    }

    if (prev[goalId] < 0) {
      out.x = toX;
      out.z = toZ;
      return;
    }

    // goalId から startId の直後ノードまで逆辿り
    let cur = goalId;
    let nextAfterStart = goalId;
    let guard = 0;
    while (cur !== startId && cur >= 0 && guard < count) {
      guard += 1;
      nextAfterStart = cur;
      cur = prev[cur];
    }

    // startNode 自体にまだ十分近づいていなければ、まず startNode へ誘導（建物の角を切らないため）
    const startNode = this.nodes[startId];
    const nextNode = this.nodes[nextAfterStart];
    const distToStart = Math.hypot(startNode.x - fromX, startNode.z - fromZ);
    const distToNext = Math.hypot(nextNode.x - fromX, nextNode.z - fromZ);
    const segLen = Math.hypot(
      nextNode.x - startNode.x,
      nextNode.z - startNode.z,
    );

    if (distToStart > 10.0 && distToStart + 6.0 < distToNext && distToNext > segLen * 0.78) {
      out.x = startNode.x;
      out.z = startNode.z;
    } else {
      out.x = nextNode.x;
      out.z = nextNode.z;
    }
  }

  /**
   * プレイヤーから一定距離離れた安全な道路上にパトカーのスポーン位置＆向きを選定する。
   */
  public findSpawnPose(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    collisionWorld: CollisionWorld,
    avoidPositions: ReadonlyArray<{ x: number; z: number }>,
    preferredDist = 56,
    minDist = 38,
    maxDist = 92,
  ): PoliceSpawnPose {
    const clearRadius = 2.45;
    const minCruiserSepSq = 18 * 18;
    const playerFwdX = Math.sin(playerYaw);
    const playerFwdZ = Math.cos(playerYaw);

    let bestScore = Infinity;
    let bestX = 0;
    let bestZ = 0;
    let bestYaw = 0;
    let found = false;

    const evaluateRange = (rangeMin: number, rangeMax: number) => {
      for (let i = 0; i < this.spawnCandidates.length; i += 1) {
        const c = this.spawnCandidates[i];
        const dx = c.x - playerX;
        const dz = c.z - playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist < rangeMin || dist > rangeMax) continue;

        let tooCloseToOther = false;
        for (let j = 0; j < avoidPositions.length; j += 1) {
          const ox = c.x - avoidPositions[j].x;
          const oz = c.z - avoidPositions[j].z;
          if (ox * ox + oz * oz < minCruiserSepSq) {
            tooCloseToOther = true;
            break;
          }
        }
        if (tooCloseToOther) continue;

        // 道路方向をプレイヤーへ向かう向きに揃える
        const toPlayerX = -dx;
        const toPlayerZ = -dz;
        const alignSign = toPlayerX * c.tx + toPlayerZ * c.tz >= 0 ? 1 : -1;
        const dirX = c.tx * alignSign;
        const dirZ = c.tz * alignSign;

        // 左側通行オフセット（幅の狭い商店街メイン通り付近は中央）
        const nearNarrowMain =
          Math.abs(c.x - CITY_METRICS.eastJapanStreet.mainStreetCenterX) < 5 &&
          c.z > CITY_METRICS.eastJapanStreet.northCrossZ - 4 &&
          c.z < CITY_METRICS.eastJapanStreet.southCrossZ + 4;
        const laneOffset = nearNarrowMain ? 0 : 1.9;
        const leftX = dirZ;
        const leftZ = -dirX;
        const spawnX = c.x + leftX * laneOffset;
        const spawnZ = c.z + leftZ * laneOffset;

        if (!collisionWorld.isPointClear(spawnX, spawnZ, clearRadius)) {
          continue;
        }

        // 距離適合スコア＋わずかにプレイヤー前方/側面を優遇して視認しやすくする
        const distPenalty = Math.abs(dist - preferredDist);
        const dirDot = (dx / dist) * playerFwdX + (dz / dist) * playerFwdZ;
        const angleBonus = dirDot > -0.2 ? -6.0 * Math.max(0, dirDot) : 4.0;
        const jitter = ((i * 37) % 11) * 0.45;
        const score = distPenalty + angleBonus + jitter;

        if (score < bestScore) {
          bestScore = score;
          bestX = spawnX;
          bestZ = spawnZ;
          bestYaw = Math.atan2(dirX, dirZ);
          found = true;
        }
      }
    };

    evaluateRange(minDist, maxDist);
    if (!found) {
      evaluateRange(24, 130);
    }

    if (found) {
      const groundY = Math.max(0, collisionWorld.getGroundHeight(bestX, bestZ));
      return { x: bestX, y: groundY, z: bestZ, yaw: bestYaw };
    }

    // 最終フォールバック: プレイヤー前方 45m 付近の最近接安全道路
    const probeX = playerX + playerFwdX * 45;
    const probeZ = playerZ + playerFwdZ * 45;
    const safe = findNearestSafeRoadPose(
      probeX,
      probeZ,
      playerYaw + Math.PI,
      2.1,
      4.7,
      '',
      collisionWorld,
    );
    return { x: safe.x, y: safe.y, z: safe.z, yaw: safe.yaw };
  }
}
