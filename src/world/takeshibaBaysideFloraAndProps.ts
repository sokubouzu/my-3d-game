import * as THREE from 'three';
import type { CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr, mergeSimpleGeometries } from './infraGeometry';
import type { SharedPbrTexturePack } from './sharedPbrTextures';
import {
  buildRealisticInstancedTrees,
  type VegetationTreePlacement,
} from './vegetationSystem';
import {
  TAKESHIBA_BASE_GROUND_Y,
  TAKESHIBA_BENCHES,
  TAKESHIBA_BOLLARDS,
  TAKESHIBA_MAIN_BOULEVARD_RECT,
  TAKESHIBA_PARASOL_TABLES,
  TAKESHIBA_PROMENADE_Y,
  TAKESHIBA_RAILING_SEGMENTS,
  TAKESHIBA_STREETLAMPS,
  TAKESHIBA_TREES,
  sampleTakeshibaGroundY,
} from './takeshibaBaysideConfig';
import type { TakeshibaBaysideTextureBundle } from './takeshibaBaysideTextures';

export interface TakeshibaFloraAndPropsMaterials {
  readonly steelWhiteMat: THREE.MeshStandardMaterial;
  readonly steelNavyMat: THREE.MeshStandardMaterial;
  readonly castIronMat: THREE.MeshStandardMaterial;
  readonly concreteSeawallMat: THREE.MeshStandardMaterial;
  readonly coastalWoodMat: THREE.MeshStandardMaterial;
  readonly darkTimberMat: THREE.MeshStandardMaterial;
  readonly commercialStoneMat: THREE.MeshStandardMaterial;
}

export interface TakeshibaFloraAndPropsOptions {
  readonly group: THREE.Group;
  readonly collisionWorld: CollisionWorld;
  readonly aniso: number;
  readonly sharedPbr: SharedPbrTexturePack | undefined;
  readonly texBundle: TakeshibaBaysideTextureBundle;
  readonly mats: TakeshibaFloraAndPropsMaterials;
  readonly lampHaloTex: THREE.Texture;
  readonly contactAoTex: THREE.Texture;
  readonly trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  readonly trackMat: <T extends THREE.Material>(m: T) => T;
  readonly trackTex: <T extends THREE.Texture>(t: T) => T;
  readonly registerNightEmissive: (
    mat: THREE.MeshStandardMaterial,
    hex: number,
    dayIntensity: number,
    nightIntensity: number,
  ) => void;
}

export interface TakeshibaFloraAndPropsNightRefs {
  readonly lampHaloInst: THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >;
  readonly lampHaloMat: THREE.MeshBasicMaterial;
  readonly aoMat: THREE.MeshBasicMaterial;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function makeBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeCyl(
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/**
 * 2D アトラス矩形 (u0..u1, v0..v1, v=1 が上端) を貼った箱ジオメトリ（各面に指定UVを割当）。
 */
function makeAtlasUvBox(
  w: number,
  h: number,
  d: number,
  frontRect: readonly [number, number, number, number],
  sideRect: readonly [number, number, number, number],
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // BoxGeometry face order: +X(0..3), -X(4..7), +Y(8..11), -Y(12..15), +Z(16..19), -Z(20..23)
  for (let face = 0; face < 6; face += 1) {
    const [u0, v0, u1, v1] = face === 4 ? frontRect : sideRect;
    const base = face * 4;
    uv.setXY(base + 0, u0, v1);
    uv.setXY(base + 1, u1, v1);
    uv.setXY(base + 2, u0, v0);
    uv.setXY(base + 3, u1, v0);
  }
  uv.needsUpdate = true;
  return g;
}

function makeAtlasPlane(
  w: number,
  h: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  return g;
}

/**
 * 曲線テーパーのリアルなヤシ幹ジオメトリ（環状節UV・根張り・上端クラウンシャフト付き）を生成する。
 */
export function createRealisticPalmTrunkGeometry(): THREE.BufferGeometry {
  const rings = 12;
  const radialSegs = 9;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const totalH = 5.65;
  for (let r = 0; r <= rings; r += 1) {
    const t = r / rings;
    const y = -0.05 + t * totalH;
    // 自然な海風しなりカーブ
    const cx = Math.sin(t * Math.PI * 0.72) * 0.42 + t * t * 0.24;
    const cz = Math.sin(t * Math.PI) * 0.14;
    // 根元の広がり → 中央の緩やかな細まり → 樹冠直下の葉鞘ふくらみ
    const baseFlare = t < 0.15 ? (1 - t / 0.15) * 0.08 : 0;
    const crownBulb = t > 0.88 ? Math.sin(((t - 0.88) / 0.12) * Math.PI) * 0.06 : 0;
    const rad = 0.23 - t * 0.075 + baseFlare + crownBulb;

    for (let s = 0; s <= radialSegs; s += 1) {
      const u = s / radialSegs;
      const theta = u * Math.PI * 2;
      const nx = Math.cos(theta);
      const nz = Math.sin(theta);
      // わずかな環状節のうねり
      const rib = 1.0 + Math.sin(t * Math.PI * 16) * 0.035;
      positions.push(cx + nx * rad * rib, y, cz + nz * rad * rib);
      normals.push(nx, 0.08, nz);
      uvs.push(u, t);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < rings; r += 1) {
    for (let s = 0; s < radialSegs; s += 1) {
      const i0 = r * stride + s;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 1枚の弓なりに垂れる立体V字断面ヤシ羽状葉ジオメトリ（長さ・アーチ角度指定）を生成する。
 */
function createArchedPalmFrondPiece(
  length: number,
  width: number,
  riseHeight: number,
  droopEnd: number,
  yaw: number,
  roll: number,
  crownX: number,
  crownY: number,
  crownZ: number,
): THREE.BufferGeometry {
  const segsL = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segsL; i += 1) {
    const t = i / segsL; // 0=根元, 1=先端
    const z = t * length;
    // 放物線アーチ：根元で立ち上がり中盤から優美に垂れる
    const y = Math.sin(t * Math.PI * 0.78) * riseHeight - t * t * droopEnd;
    const halfW = width * 0.5;
    // 葉軸をわずかに高く、左右の羽片をV字に垂らす立体断面
    const vDrop = 0.09 + t * 0.12;

    positions.push(-halfW, y - vDrop, z);
    uvs.push(0.0, t);
    positions.push(0, y + 0.02, z);
    uvs.push(0.5, t);
    positions.push(halfW, y - vDrop, z);
    uvs.push(1.0, t);
  }

  for (let i = 0; i < segsL; i += 1) {
    const row = i * 3;
    const next = row + 3;
    indices.push(row, next, row + 1, row + 1, next, next + 1);
    indices.push(row + 1, next + 1, row + 2, row + 2, next + 1, next + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  if (roll !== 0) geo.rotateZ(roll);
  geo.rotateY(yaw);
  geo.translate(crownX, crownY, crownZ);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 15枚の多段弓状ヤシ葉クラウン（下段垂れ葉7枚＋中段アーチ葉5枚＋上段若葉3枚）を統合する。
 */
export function createRealisticPalmCanopyGeometry(): THREE.BufferGeometry {
  const crownX = Math.sin(Math.PI * 0.72) * 0.42 + 0.24;
  const crownY = 5.52;
  const crownZ = 0.0;
  const pieces: THREE.BufferGeometry[] = [];

  // 下段：大きく弧を描いて海風に揺れる 7 枚
  for (let i = 0; i < 7; i += 1) {
    const yaw = (i / 7) * Math.PI * 2 + 0.12;
    const roll = ((i % 2 === 0 ? 1 : -1) * 0.09);
    pieces.push(
      createArchedPalmFrondPiece(2.85, 1.48, 0.72, 1.38, yaw, roll, crownX, crownY - 0.08, crownZ),
    );
  }
  // 中段：張り出しのある 5 枚
  for (let i = 0; i < 5; i += 1) {
    const yaw = (i / 5) * Math.PI * 2 + 0.48;
    pieces.push(
      createArchedPalmFrondPiece(2.45, 1.32, 1.28, 0.84, yaw, 0.04, crownX, crownY + 0.04, crownZ),
    );
  }
  // 上段：中心から伸び上がる若葉 3 枚
  for (let i = 0; i < 3; i += 1) {
    const yaw = (i / 3) * Math.PI * 2 + 0.95;
    pieces.push(
      createArchedPalmFrondPiece(1.65, 0.96, 1.52, 0.28, yaw, -0.05, crownX, crownY + 0.14, crownZ),
    );
  }

  return mergeSimpleGeometries(pieces, true);
}

/**
 * プランター足元の立体交差アルファ低木クラスタ（3枚の微カーブ交差カード）を生成する。
 */
export function createCoastalShrubClusterGeometry(): THREE.BufferGeometry {
  const cards: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i += 1) {
    const p = new THREE.PlaneGeometry(0.92, 0.68, 2, 2);
    const pos = p.attributes.position;
    for (let k = 0; k < pos.count; k += 1) {
      const px = pos.getX(k);
      const py = pos.getY(k);
      const bend = (1 - (px / 0.46) * (px / 0.46)) * 0.08;
      pos.setZ(k, bend);
      pos.setY(k, py + 0.3);
    }
    p.rotateY((i / 3) * Math.PI + 0.2);
    p.computeVertexNormals();
    cards.push(p);
  }
  return mergeSimpleGeometries(cards, true);
}

/**
 * PHASE 6-BAYSIDE-VISUAL:
 * 竹芝ベイサイドエリアの植栽（リアル広葉樹＋羽状ヤシ＋石材プランター＆低木）および
 * リアル街具（マリン街灯・係船ボラード・木製＋鋳鉄ベンチ・スカラップパラソル・
 * 分別ゴミ箱・木製手すり付きステンレス柵・排水グレーチング・接地影AO）を一括構築する。
 * - 全既存 OBB コライダー ID・位置・寸法を 100% 維持。
 */
export function buildTakeshibaFloraAndProps(
  opts: TakeshibaFloraAndPropsOptions,
): TakeshibaFloraAndPropsNightRefs {
  const {
    group,
    collisionWorld,
    aniso,
    sharedPbr,
    texBundle,
    mats,
    lampHaloTex,
    contactAoTex,
    trackGeo,
    trackMat,
    trackTex,
    registerNightEmissive,
  } = opts;

  // =========================================================================
  // 1. 海辺の転落防止柵（木製笠木＋ステンレス支柱/水平レール）＆ 石積み外周壁
  // =========================================================================
  const railMetalParts: THREE.BufferGeometry[] = [];
  const railWoodParts: THREE.BufferGeometry[] = [];
  const wallStoneParts: THREE.BufferGeometry[] = [];
  const wallCapParts: THREE.BufferGeometry[] = [];

  for (let i = 0; i < TAKESHIBA_RAILING_SEGMENTS.length; i += 1) {
    const seg = TAKESHIBA_RAILING_SEGMENTS[i];
    const dx = seg.x1 - seg.x0;
    const dz = seg.z1 - seg.z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.1) continue;
    const cx = (seg.x0 + seg.x1) * 0.5;
    const cz = (seg.z0 + seg.z1) * 0.5;
    const rotY = Math.atan2(-dz, dx);
    const groundY = sampleTakeshibaGroundY(cx, cz);

    if (seg.kind === 'perimeter_wall') {
      // 石材パネル外周壁＋御影石笠石＋6mピッチ控柱ピラスター
      wallStoneParts.push(
        makeBox(len, 1.52, 0.52, cx, groundY + 0.76, cz, 0, rotY, 0),
      );
      wallCapParts.push(
        makeBox(len + 0.1, 0.16, 0.64, cx, groundY + 1.58, cz, 0, rotY, 0),
      );
      const pilCount = Math.max(2, Math.round(len / 6.5) + 1);
      for (let p = 0; p < pilCount; p += 1) {
        const t = p / (pilCount - 1);
        const px = seg.x0 + dx * t;
        const pz = seg.z0 + dz * t;
        wallCapParts.push(makeBox(0.68, 1.72, 0.68, px, groundY + 0.86, pz, 0, rotY, 0));
      }
      collisionWorld.upsertCollider(
        `bayside_${seg.id}`,
        cx,
        cz,
        len + 0.3,
        0.65,
        rotY,
        groundY,
        groundY + 2.4,
        false,
      );
    } else if (seg.kind === 'track_fence') {
      // 線路沿い安全フェンス：基礎コンクリート縁＋ダークスチール支柱＆格子桟
      const h = 1.48;
      wallCapParts.push(makeBox(len, 0.18, 0.22, cx, groundY + 0.09, cz, 0, rotY, 0));
      railMetalParts.push(makeBox(len, 0.07, 0.07, cx, groundY + h, cz, 0, rotY, 0));
      railMetalParts.push(makeBox(len, 0.045, 0.045, cx, groundY + h * 0.68, cz, 0, rotY, 0));
      railMetalParts.push(makeBox(len, 0.045, 0.045, cx, groundY + h * 0.34, cz, 0, rotY, 0));
      const postCount = Math.max(2, Math.round(len / 2.6) + 1);
      for (let p = 0; p < postCount; p += 1) {
        const t = p / (postCount - 1);
        const px = seg.x0 + dx * t;
        const pz = seg.z0 + dz * t;
        railMetalParts.push(makeBox(0.14, 0.03, 0.14, px, groundY + 0.195, pz));
        railMetalParts.push(makeBox(0.075, h - 0.18, 0.075, px, groundY + 0.18 + (h - 0.18) * 0.5, pz));
      }
      collisionWorld.upsertCollider(
        `bayside_${seg.id}`,
        cx,
        cz,
        len + 0.25,
        0.42,
        rotY,
        groundY - 0.5,
        groundY + 2.2,
        false,
      );
    } else {
      // 北岸・東岸・桟橋ウォーターフロント柵：
      // ステンレス丸柱＋ベースフランジ＋3段ワイヤーテンションバー＋温かみのある天然木トップ笠木
      const h = 1.12;
      railWoodParts.push(makeBox(len + 0.06, 0.075, 0.12, cx, groundY + h + 0.02, cz, 0, rotY, 0));
      railMetalParts.push(makeBox(len, 0.035, 0.035, cx, groundY + h - 0.06, cz, 0, rotY, 0));
      railMetalParts.push(makeBox(len, 0.028, 0.028, cx, groundY + h * 0.68, cz, 0, rotY, 0));
      railMetalParts.push(makeBox(len, 0.028, 0.028, cx, groundY + h * 0.44, cz, 0, rotY, 0));
      railMetalParts.push(makeBox(len, 0.028, 0.028, cx, groundY + h * 0.2, cz, 0, rotY, 0));
      const postCount = Math.max(2, Math.round(len / 2.6) + 1);
      for (let p = 0; p < postCount; p += 1) {
        const t = p / (postCount - 1);
        const px = seg.x0 + dx * t;
        const pz = seg.z0 + dz * t;
        railMetalParts.push(makeCyl(0.09, 0.1, 0.035, 8, px, groundY + 0.0175, pz));
        railMetalParts.push(makeCyl(0.042, 0.046, h, 8, px, groundY + h * 0.5, pz));
      }
      collisionWorld.upsertCollider(
        `bayside_${seg.id}`,
        cx,
        cz,
        len + 0.25,
        0.42,
        rotY,
        groundY - 0.5,
        groundY + 2.2,
        false,
      );
    }
  }

  if (railMetalParts.length > 0) {
    const m = new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(railMetalParts, true)),
      mats.steelWhiteMat,
    );
    m.receiveShadow = true;
    group.add(m);
  }
  if (railWoodParts.length > 0) {
    const m = new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(railWoodParts, true)),
      mats.darkTimberMat,
    );
    m.receiveShadow = true;
    group.add(m);
  }
  if (wallStoneParts.length > 0) {
    const wallMesh = new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(wallStoneParts, true)),
      mats.commercialStoneMat,
    );
    wallMesh.receiveShadow = true;
    group.add(wallMesh);
  }
  if (wallCapParts.length > 0) {
    const capMesh = new THREE.Mesh(
      trackGeo(mergeSimpleGeometries(wallCapParts, true)),
      mats.concreteSeawallMat,
    );
    capMesh.receiveShadow = true;
    group.add(capMesh);
  }

  // =========================================================================
  // 2. 港の係船ボラード（アンカーボルト付き角ベース＋鋳鉄マッシュルーム双頭 1 DC）
  // =========================================================================
  const bollardParts: THREE.BufferGeometry[] = [
    // 角型鋼製ベースプレート＋四隅アンカーボルト
    makeBox(0.54, 0.05, 0.54, 0, 0.025, 0),
    makeCyl(0.024, 0.024, 0.04, 6, -0.2, 0.06, -0.2),
    makeCyl(0.024, 0.024, 0.04, 6, 0.2, 0.06, -0.2),
    makeCyl(0.024, 0.024, 0.04, 6, -0.2, 0.06, 0.2),
    makeCyl(0.024, 0.024, 0.04, 6, 0.2, 0.06, 0.2),
    // 鋳鉄ボラード本体（LatheGeometry）
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0.04),
        new THREE.Vector2(0.24, 0.04),
        new THREE.Vector2(0.21, 0.14),
        new THREE.Vector2(0.145, 0.2),
        new THREE.Vector2(0.138, 0.5),
        new THREE.Vector2(0.23, 0.59),
        new THREE.Vector2(0.235, 0.69),
        new THREE.Vector2(0.16, 0.74),
        new THREE.Vector2(0.01, 0.76),
      ],
      12,
    ),
    // ロープ掛け横ピン（ホーン）
    makeCyl(0.045, 0.045, 0.56, 8, 0, 0.44, 0, 0, 0, Math.PI * 0.5),
  ];
  const bollardGeo = trackGeo(mergeSimpleGeometries(bollardParts, true));
  const bollardInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(bollardGeo, mats.castIronMat, TAKESHIBA_BOLLARDS.length);
  bollardInst.name = 'TakeshibaHarborBollards';
  bollardInst.castShadow = false;
  bollardInst.receiveShadow = true;
  for (let i = 0; i < TAKESHIBA_BOLLARDS.length; i += 1) {
    const b = TAKESHIBA_BOLLARDS[i];
    const gy = sampleTakeshibaGroundY(b.x, b.z);
    _dummy.position.set(b.x, gy, b.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    bollardInst.setMatrixAt(i, _dummy.matrix);
    collisionWorld.upsertCollider(
      `bayside_bollard_${i}`,
      b.x,
      b.z,
      0.55,
      0.55,
      0,
      gy,
      gy + 0.9,
      false,
    );
  }
  bollardInst.instanceMatrix.needsUpdate = true;
  group.add(bollardInst);

  // =========================================================================
  // 3. 海辺のリアルベンチ（曲面スラット木板 4+3枚 1 DC ＋ 肘掛け付き鋳鉄脚 1 DC）
  // =========================================================================
  const benchWoodGeo = trackGeo(
    mergeSimpleGeometries(
      [
        // 座面スラット 4 本（わずかに人間工学的カーブ）
        makeBox(2.04, 0.045, 0.105, 0, 0.455, 0.185, 0.06, 0, 0),
        makeBox(2.04, 0.045, 0.105, 0, 0.448, 0.06, 0.02, 0, 0),
        makeBox(2.04, 0.045, 0.105, 0, 0.448, -0.065, -0.02, 0, 0),
        makeBox(2.04, 0.045, 0.105, 0, 0.46, -0.185, -0.07, 0, 0),
        // 背もたれスラット 3 本
        makeBox(2.04, 0.105, 0.042, 0, 0.62, -0.255, -0.18, 0, 0),
        makeBox(2.04, 0.105, 0.042, 0, 0.755, -0.28, -0.18, 0, 0),
        makeBox(2.04, 0.105, 0.042, 0, 0.89, -0.305, -0.18, 0, 0),
      ],
      true,
    ),
  );
  const benchFrameParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.84, 0.84]) {
    // 接地ボルトパッド
    benchFrameParts.push(makeBox(0.11, 0.028, 0.56, sx, 0.014, -0.02));
    // 前脚・後脚・背もたれ受け支柱
    benchFrameParts.push(makeBox(0.065, 0.44, 0.075, sx, 0.22, 0.19, -0.06, 0, 0));
    benchFrameParts.push(makeBox(0.065, 0.44, 0.075, sx, 0.22, -0.2, 0.06, 0, 0));
    benchFrameParts.push(makeBox(0.055, 0.48, 0.06, sx, 0.68, -0.25, -0.18, 0, 0));
    // 座面受け横バー＋曲線アームレスト
    benchFrameParts.push(makeBox(0.06, 0.055, 0.48, sx, 0.42, 0));
    benchFrameParts.push(makeBox(0.065, 0.045, 0.44, sx, 0.64, -0.01));
    benchFrameParts.push(makeBox(0.055, 0.21, 0.055, sx, 0.53, 0.19));
  }
  // 脚間補強ストレッチャー
  benchFrameParts.push(makeBox(1.68, 0.045, 0.045, 0, 0.22, -0.02));
  const benchLegGeo = trackGeo(mergeSimpleGeometries(benchFrameParts, true));

  const benchWoodInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(benchWoodGeo, mats.coastalWoodMat, TAKESHIBA_BENCHES.length);
  const benchLegInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(benchLegGeo, mats.castIronMat, TAKESHIBA_BENCHES.length);
  benchWoodInst.name = 'TakeshibaBenchWoodSlats';
  benchLegInst.name = 'TakeshibaBenchCastIronFrames';
  benchWoodInst.castShadow = false;
  benchWoodInst.receiveShadow = true;
  benchLegInst.castShadow = false;
  benchLegInst.receiveShadow = true;

  for (let i = 0; i < TAKESHIBA_BENCHES.length; i += 1) {
    const bn = TAKESHIBA_BENCHES[i];
    const gy = sampleTakeshibaGroundY(bn.x, bn.z);
    _dummy.position.set(bn.x, gy, bn.z);
    _dummy.rotation.set(0, bn.yaw, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    benchWoodInst.setMatrixAt(i, _dummy.matrix);
    benchLegInst.setMatrixAt(i, _dummy.matrix);
    collisionWorld.upsertCollider(
      `bayside_bench_${i}`,
      bn.x,
      bn.z,
      2.1,
      0.72,
      bn.yaw,
      gy,
      gy + 1.1,
      false,
    );
  }
  benchWoodInst.instanceMatrix.needsUpdate = true;
  benchLegInst.instanceMatrix.needsUpdate = true;
  group.add(benchWoodInst, benchLegInst);

  // =========================================================================
  // 4. パラソル付きテラス席（鋳鉄テーブル脚＆8本骨＋スカラップ布傘＋木製天板＆ビストロチェア）
  // =========================================================================
  const tableMetalParts: THREE.BufferGeometry[] = [
    // 重厚な鋳鉄円盤ベース＋フルート支柱＋傘ポール＋頂部フィニアル
    makeCyl(0.32, 0.42, 0.06, 12, 0, 0.03, 0),
    makeCyl(0.065, 0.085, 0.72, 10, 0, 0.4, 0),
    makeCyl(0.032, 0.036, 2.66, 8, 0, 1.38, 0),
    makeCyl(0.015, 0.055, 0.14, 8, 0, 2.82, 0),
  ];
  // 傘の内側スチール親骨 8 本
  for (let r = 0; r < 8; r += 1) {
    const a = (r / 8) * Math.PI * 2;
    const rib = makeBox(0.025, 0.025, 1.56, 0, 0, 0.78, 0.34, 0, 0);
    rib.rotateY(a);
    rib.translate(0, 2.7, 0);
    tableMetalParts.push(rib);
  }
  const tableMetalGeo = trackGeo(mergeSimpleGeometries(tableMetalParts, true));

  // 木製丸テーブル天板（縁モールディング付き）
  const tableWoodGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeCyl(0.76, 0.76, 0.055, 16, 0, 0.78, 0),
        makeCyl(0.79, 0.78, 0.03, 16, 0, 0.76, 0),
      ],
      true,
    ),
  );

  // ふっくらドーム型8面スカラップパラソル（LatheGeometry + 軒先フリル垂れ）
  const parasolGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.02, 2.78),
        new THREE.Vector2(0.42, 2.7),
        new THREE.Vector2(0.95, 2.55),
        new THREE.Vector2(1.44, 2.34),
        new THREE.Vector2(1.66, 2.2),
        new THREE.Vector2(1.68, 2.04),
      ],
      8,
    ),
  );

  // ビストロチェア（木製スラット座面＆背もたれ / 鋼管脚）
  const chairWoodGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeBox(0.44, 0.036, 0.13, 0, 0.46, -0.14),
        makeBox(0.44, 0.036, 0.13, 0, 0.46, 0.0),
        makeBox(0.44, 0.036, 0.13, 0, 0.46, 0.14),
        makeBox(0.44, 0.14, 0.035, 0, 0.66, -0.21, -0.12, 0, 0),
        makeBox(0.44, 0.14, 0.035, 0, 0.82, -0.23, -0.12, 0, 0),
      ],
      true,
    ),
  );
  const chairMetalGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeCyl(0.018, 0.02, 0.46, 6, -0.19, 0.23, 0.19),
        makeCyl(0.018, 0.02, 0.46, 6, 0.19, 0.23, 0.19),
        makeCyl(0.018, 0.02, 0.86, 6, -0.19, 0.43, -0.21),
        makeCyl(0.018, 0.02, 0.86, 6, 0.19, 0.43, -0.21),
        makeBox(0.38, 0.024, 0.024, 0, 0.18, 0.19),
        makeBox(0.38, 0.024, 0.024, 0, 0.18, -0.21),
      ],
      true,
    ),
  );

  const parasolMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texBundle.wovenAwningMap,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
      envMapIntensity: 0.76,
    }),
  );

  const tableMetalInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(tableMetalGeo, mats.castIronMat, TAKESHIBA_PARASOL_TABLES.length);
  const tableWoodInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(tableWoodGeo, mats.coastalWoodMat, TAKESHIBA_PARASOL_TABLES.length);
  const parasolInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(parasolGeo, parasolMat, TAKESHIBA_PARASOL_TABLES.length);
  const chairWoodInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(chairWoodGeo, mats.coastalWoodMat, TAKESHIBA_PARASOL_TABLES.length * 2);
  const chairMetalInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(chairMetalGeo, mats.castIronMat, TAKESHIBA_PARASOL_TABLES.length * 2);

  tableMetalInst.castShadow = false;
  tableWoodInst.castShadow = false;
  parasolInst.castShadow = false;
  chairWoodInst.castShadow = false;
  chairMetalInst.castShadow = false;

  // 落ち着いたリゾートカラーのパレット（白飛びしない現実的彩度）
  const parasolPalette = [0x0369a1, 0xb45309, 0x9f1239, 0x0f766e];
  for (let i = 0; i < TAKESHIBA_PARASOL_TABLES.length; i += 1) {
    const pt = TAKESHIBA_PARASOL_TABLES[i];
    const gy = sampleTakeshibaGroundY(pt.x, pt.z);
    _dummy.position.set(pt.x, gy, pt.z);
    _dummy.rotation.set(0, (i * 0.45) % (Math.PI * 2), 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    tableMetalInst.setMatrixAt(i, _dummy.matrix);
    tableWoodInst.setMatrixAt(i, _dummy.matrix);
    parasolInst.setMatrixAt(i, _dummy.matrix);
    _color.setHex(parasolPalette[pt.colorIndex % parasolPalette.length]);
    parasolInst.setColorAt(i, _color);

    _dummy.position.set(pt.x - 1.02, gy, pt.z);
    _dummy.rotation.set(0, Math.PI * 0.5, 0);
    _dummy.updateMatrix();
    chairWoodInst.setMatrixAt(i * 2, _dummy.matrix);
    chairMetalInst.setMatrixAt(i * 2, _dummy.matrix);

    _dummy.position.set(pt.x + 1.02, gy, pt.z);
    _dummy.rotation.set(0, -Math.PI * 0.5, 0);
    _dummy.updateMatrix();
    chairWoodInst.setMatrixAt(i * 2 + 1, _dummy.matrix);
    chairMetalInst.setMatrixAt(i * 2 + 1, _dummy.matrix);

    collisionWorld.upsertCollider(
      `bayside_parasol_table_${i}`,
      pt.x,
      pt.z,
      2.35,
      1.65,
      0,
      gy,
      gy + 1.2,
      false,
    );
  }
  tableMetalInst.instanceMatrix.needsUpdate = true;
  tableWoodInst.instanceMatrix.needsUpdate = true;
  parasolInst.instanceMatrix.needsUpdate = true;
  if (parasolInst.instanceColor) parasolInst.instanceColor.needsUpdate = true;
  chairWoodInst.instanceMatrix.needsUpdate = true;
  chairMetalInst.instanceMatrix.needsUpdate = true;
  group.add(tableMetalInst, tableWoodInst, parasolInst, chairWoodInst, chairMetalInst);

  // =========================================================================
  // 5. 海辺のリアル建築街灯 28 基（鋳鉄台座＆ボルト＋曲アーム＋傘付きマリンランタン）
  // =========================================================================
  const lampMetalParts: THREE.BufferGeometry[] = [];
  // ベースプレート＋4本アンカーボルト＋段付き鋳鉄ペデスタル＋フルート柱（LatheGeometry）
  lampMetalParts.push(makeCyl(0.25, 0.27, 0.05, 8, 0, 0.025, 0));
  for (let b = 0; b < 4; b += 1) {
    const ba = (b / 4) * Math.PI * 2 + Math.PI * 0.25;
    lampMetalParts.push(
      makeCyl(0.018, 0.018, 0.04, 6, Math.cos(ba) * 0.2, 0.06, Math.sin(ba) * 0.2),
    );
  }
  lampMetalParts.push(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.22, 0.04),
        new THREE.Vector2(0.18, 0.14),
        new THREE.Vector2(0.165, 0.58),
        new THREE.Vector2(0.185, 0.64),
        new THREE.Vector2(0.12, 0.76),
        new THREE.Vector2(0.095, 2.2),
        new THREE.Vector2(0.115, 2.28),
        new THREE.Vector2(0.088, 2.36),
        new THREE.Vector2(0.072, 4.18),
        new THREE.Vector2(0.11, 4.26),
        new THREE.Vector2(0.085, 4.42),
        new THREE.Vector2(0.02, 4.56),
      ],
      10,
    ),
  );
  // 点検ハッチカバープレート
  lampMetalParts.push(makeBox(0.12, 0.34, 0.04, 0, 0.96, 0.12));

  // 左右の優美な曲線マリンアーム＋ランタン傘（シェード）＋3本ケージ支柱
  for (const sx of [-1, 1]) {
    // 2段曲線アーム＋装飾スクロールブレース
    lampMetalParts.push(makeCyl(0.032, 0.038, 0.42, 6, sx * 0.2, 4.26, 0, 0, 0, -sx * 1.15));
    lampMetalParts.push(makeCyl(0.03, 0.032, 0.44, 6, sx * 0.46, 4.44, 0, 0, 0, -sx * 0.58));
    lampMetalParts.push(makeCyl(0.02, 0.022, 0.42, 6, sx * 0.24, 4.02, 0, 0, 0, -sx * 0.68));
    // ランタン受けギャラリー
    const lx = sx * 0.56;
    lampMetalParts.push(makeCyl(0.14, 0.085, 0.1, 10, lx, 4.54, 0));
    // ランタン上傘シェード＋フィニアル宝珠
    const shade = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.28, 4.92),
        new THREE.Vector2(0.24, 4.98),
        new THREE.Vector2(0.13, 5.08),
        new THREE.Vector2(0.06, 5.14),
        new THREE.Vector2(0.01, 5.24),
      ],
      10,
    );
    shade.translate(lx, 0, 0);
    lampMetalParts.push(shade);
    // 3本のランタンガード支柱
    for (let k = 0; k < 3; k += 1) {
      const ka = (k / 3) * Math.PI * 2;
      lampMetalParts.push(
        makeCyl(
          0.012,
          0.012,
          0.38,
          5,
          lx + Math.cos(ka) * 0.17,
          4.75,
          Math.sin(ka) * 0.17,
        ),
      );
    }
  }
  const lampPoleGeo = trackGeo(mergeSimpleGeometries(lampMetalParts, true));

  // 左右の縦長ティアドロップ型乳白ガラスランタンカバー（LatheGeometry）
  const lampGlobeParts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    const g = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.08, 4.58),
        new THREE.Vector2(0.145, 4.66),
        new THREE.Vector2(0.165, 4.78),
        new THREE.Vector2(0.14, 4.9),
        new THREE.Vector2(0.06, 4.95),
      ],
      10,
    );
    g.translate(sx * 0.56, 0, 0);
    lampGlobeParts.push(g);
  }
  const lampGlobeGeo = trackGeo(mergeSimpleGeometries(lampGlobeParts, true));

  const lampGlobeMat = trackMat(
    // quality-guard-ignore: 夜間発光する乳白ガラス街灯グローブ（直後の registerNightEmissive で発光制御）
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.18,
      metalness: 0.1,
      envMapIntensity: 0.94,
    }),
  );
  registerNightEmissive(lampGlobeMat, 0xffdf99, 0.05, 1.95);

  const lampHaloGeo = trackGeo(new THREE.PlaneGeometry(7.6, 7.6));
  lampHaloGeo.rotateX(-Math.PI / 2);
  const lampHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: lampHaloTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );

  const lampPoleInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(lampPoleGeo, mats.steelNavyMat, TAKESHIBA_STREETLAMPS.length);
  const lampGlobeInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(lampGlobeGeo, lampGlobeMat, TAKESHIBA_STREETLAMPS.length);
  const lampHaloInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >(lampHaloGeo, lampHaloMat, TAKESHIBA_STREETLAMPS.length);
  lampPoleInst.name = 'TakeshibaMaritimeStreetLamps';
  lampGlobeInst.name = 'TakeshibaMaritimeLampLanterns';
  lampPoleInst.castShadow = false;
  lampPoleInst.receiveShadow = true;
  lampGlobeInst.castShadow = false;
  lampHaloInst.visible = false;

  for (let i = 0; i < TAKESHIBA_STREETLAMPS.length; i += 1) {
    const lm = TAKESHIBA_STREETLAMPS[i];
    const gy = sampleTakeshibaGroundY(lm.x, lm.z);
    // 東岸・メインプロムナード沿いは通り方向にアームを整列
    const yaw = lm.x > 65 || Math.abs(lm.x + 19.2) < 1 || Math.abs(lm.x - 5.2) < 1
      ? Math.PI * 0.5
      : 0;
    _dummy.position.set(lm.x, gy, lm.z);
    _dummy.rotation.set(0, yaw, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    lampPoleInst.setMatrixAt(i, _dummy.matrix);
    lampGlobeInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(lm.x, gy + 0.025, lm.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.updateMatrix();
    lampHaloInst.setMatrixAt(i, _dummy.matrix);

    collisionWorld.upsertCollider(
      `bayside_lamp_${i}`,
      lm.x,
      lm.z,
      0.46,
      0.46,
      0,
      gy,
      gy + 4.8,
      false,
    );
  }
  lampPoleInst.instanceMatrix.needsUpdate = true;
  lampGlobeInst.instanceMatrix.needsUpdate = true;
  lampHaloInst.instanceMatrix.needsUpdate = true;
  group.add(lampPoleInst, lampGlobeInst, lampHaloInst);

  // =========================================================================
  // 6. 海辺のリアル植栽（元の街共有リアル広葉樹＋羽状ヤシ＋石材プランター＆低木）
  // =========================================================================
  // 6-A. 多段石材プランター（ベース幅木＋石材パネル胴体＋面取り御影石笠石）＋ 培養土ベッド
  // POLISH-ZF1-WIDE-AND-PLAZA: 旧実装は胴体天面(0.31+0.21=0.52)と培養土天面(0.47+0.05=0.52)が同一Y=0.52で
  // Z-fighting を起こしていたため、胴体天面を Y=0.50（笠石下端と厳密接合）へ下げ、培養土天面を Y=0.555
  // （胴体天面比 +0.055m 分離・笠石天面 0.610 より 5.5cm 低く収容）へ引き上げてチカチカを完全根治する。
  const planterStoneGeo = trackGeo(
    mergeSimpleGeometries(
      [
        makeBox(2.04, 0.1, 2.04, 0, 0.05, 0),
        makeBox(1.88, 0.4, 1.88, 0, 0.3, 0),
        // 四辺の御影石笠石フレーム（中央の培養土を囲む立体縁：Y∈[0.50, 0.61]、内寸 1.60×1.60）
        makeBox(2.08, 0.11, 0.24, 0, 0.555, -0.92),
        makeBox(2.08, 0.11, 0.24, 0, 0.555, 0.92),
        makeBox(0.24, 0.11, 1.64, -0.92, 0.555, 0),
        makeBox(0.24, 0.11, 1.64, 0.92, 0.555, 0),
      ],
      true,
    ),
  );
  const planterSoilGeo = trackGeo(makeBox(1.62, 0.08, 1.62, 0, 0.515, 0));
  const planterSoilMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.planterSoilMap,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.68,
    }),
  );

  const planterInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(planterStoneGeo, mats.commercialStoneMat, TAKESHIBA_TREES.length);
  const planterSoilInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(planterSoilGeo, planterSoilMat, TAKESHIBA_TREES.length);
  planterInst.name = 'TakeshibaStonePlanters';
  planterSoilInst.name = 'TakeshibaPlanterSoilBeds';
  planterInst.castShadow = false;
  planterInst.receiveShadow = true;
  planterSoilInst.castShadow = false;
  planterSoilInst.receiveShadow = true;

  // 6-B. 元の街のリアル広葉樹（多層カーブ葉カード＋樹皮PBR分岐幹）をそのまま再利用！
  const broadleafPlacements: VegetationTreePlacement[] = [];
  const broadleafTints = [0xecf6e2, 0xe0f0d6, 0xf2f7e4, 0xd8ebd0];
  const palmTrees = TAKESHIBA_TREES.filter((t) => t.kind === 'palm');

  // 6-C. リアル海辺ヤシの木（環状節カーブ幹＋15枚弓状羽状葉アルファカットアウト）
  const palmTrunkGeo = trackGeo(createRealisticPalmTrunkGeometry());
  const palmCanopyGeo = trackGeo(createRealisticPalmCanopyGeometry());
  const palmBarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.palmBark.map,
      normalMap: texBundle.palmBark.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
  );
  const palmFrondMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.palmFrond.map,
      normalMap: texBundle.palmFrond.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.74,
      metalness: 0.0,
      alphaTest: 0.4,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.78,
    }),
  );
  const palmTrunkInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(palmTrunkGeo, palmBarkMat, Math.max(1, palmTrees.length));
  const palmCanopyInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(palmCanopyGeo, palmFrondMat, Math.max(1, palmTrees.length));
  palmTrunkInst.name = 'TakeshibaRealisticPalmTrunks';
  palmCanopyInst.name = 'TakeshibaRealisticPalmFronds';
  palmTrunkInst.castShadow = false;
  palmTrunkInst.receiveShadow = true;
  palmCanopyInst.castShadow = false;
  palmCanopyInst.receiveShadow = true;

  // 6-D. プランター足元＆緑地ポケットの海辺低木（アルファカットアウト 1 DC InstancedMesh）
  const shrubGeo = trackGeo(createCoastalShrubClusterGeometry());
  const shrubMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.shrubFoliageMap,
      roughness: 0.84,
      metalness: 0.0,
      alphaTest: 0.4,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.76,
    }),
  );
  const shrubSpots: Array<{ x: number; y: number; z: number; yaw: number; scale: number; tint: number }> = [];
  const shrubTints = [0xeaf5e2, 0xdcecd4, 0xf3f7e6, 0xd4e6cc];

  let palmIdx = 0;
  for (let i = 0; i < TAKESHIBA_TREES.length; i += 1) {
    const tr = TAKESHIBA_TREES[i];
    const gy = sampleTakeshibaGroundY(tr.x, tr.z);
    _dummy.position.set(tr.x, gy, tr.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    planterInst.setMatrixAt(i, _dummy.matrix);
    planterSoilInst.setMatrixAt(i, _dummy.matrix);

    // 各プランター内の四隅に海辺低木を 3 株配置（土面 Y=0.555 に根元を軽く埋め込み自然に彩る）
    for (let s = 0; s < 3; s += 1) {
      const a = (s / 3) * Math.PI * 2 + i * 0.7;
      shrubSpots.push({
        x: tr.x + Math.cos(a) * 0.48,
        y: gy + 0.535,
        z: tr.z + Math.sin(a) * 0.48,
        yaw: a + 0.5,
        scale: 0.72 + ((i + s) % 3) * 0.1,
        tint: shrubTints[(i + s) % shrubTints.length],
      });
    }

    if (tr.kind === 'palm') {
      const scXZ = tr.scale * (0.94 + ((i * 23) % 13) * 0.01);
      const scY = tr.scale * (0.95 + ((i * 37) % 11) * 0.01);
      _dummy.position.set(tr.x, gy + 0.51, tr.z);
      _dummy.rotation.set(0, (i * 1.47) % (Math.PI * 2), 0);
      _dummy.scale.set(scXZ, scY, scXZ);
      _dummy.updateMatrix();
      palmTrunkInst.setMatrixAt(palmIdx, _dummy.matrix);
      palmCanopyInst.setMatrixAt(palmIdx, _dummy.matrix);
      _color.setHex(broadleafTints[i % broadleafTints.length]);
      palmCanopyInst.setColorAt(palmIdx, _color);
      palmIdx += 1;
    } else {
      broadleafPlacements.push({
        id: `bayside_broadleaf_tree_${i}`,
        x: tr.x,
        z: tr.z,
        baseY: gy + 0.51,
        scale: tr.scale * 0.94,
        yaw: (i * 1.37) % (Math.PI * 2),
        hasPit: false,
        species: i % 2 === 0 ? 'broadleaf' : 'zelkova',
        tintHex: broadleafTints[i % broadleafTints.length],
      });
    }

    // 既存プランター OBB コライダー完全維持
    collisionWorld.upsertCollider(
      `bayside_planter_${i}`,
      tr.x,
      tr.z,
      2.05,
      2.05,
      0,
      gy,
      gy + 3.2,
      false,
    );
  }

  // 芝生ポケット・水族館前花壇沿いの低木アクセント（歩道・コライダー非干渉）
  const extraShrubCoords: ReadonlyArray<readonly [number, number, number]> = [
    [-69.0, -14.0, 1.15],
    [-66.5, -2.0, 1.05],
    [-68.5, 18.0, 1.2],
    [-66.0, 36.0, 1.1],
    [-25.5, -12.0, 1.05],
    [-26.0, 1.5, 1.0],
    [28.5, -11.5, 1.1],
    [28.5, 4.5, 1.05],
    [-51.5, 9.0, 0.95],
    [-36.5, 9.0, 0.95],
  ];
  for (let i = 0; i < extraShrubCoords.length; i += 1) {
    const [sx, sz, sc] = extraShrubCoords[i];
    shrubSpots.push({
      x: sx,
      y: sampleTakeshibaGroundY(sx, sz) + 0.02,
      z: sz,
      yaw: i * 1.13,
      scale: sc,
      tint: shrubTints[i % shrubTints.length],
    });
  }

  planterInst.instanceMatrix.needsUpdate = true;
  planterSoilInst.instanceMatrix.needsUpdate = true;
  palmTrunkInst.count = palmIdx;
  palmCanopyInst.count = palmIdx;
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmCanopyInst.instanceMatrix.needsUpdate = true;
  if (palmCanopyInst.instanceColor) palmCanopyInst.instanceColor.needsUpdate = true;
  group.add(planterInst, planterSoilInst, palmTrunkInst, palmCanopyInst);

  if (broadleafPlacements.length > 0) {
    const noopCollider = () => {
      // プランター OBB (bayside_planter_*) が既に登録済みのため二重コライダーを防ぐ
    };
    buildRealisticInstancedTrees(
      group,
      broadleafPlacements,
      aniso,
      trackGeo,
      trackMat,
      trackTex,
      noopCollider,
    );
  }

  const shrubInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(shrubGeo, shrubMat, shrubSpots.length);
  shrubInst.name = 'TakeshibaCoastalShrubs';
  shrubInst.castShadow = false;
  shrubInst.receiveShadow = true;
  for (let i = 0; i < shrubSpots.length; i += 1) {
    const sh = shrubSpots[i];
    _dummy.position.set(sh.x, sh.y, sh.z);
    _dummy.rotation.set(0, sh.yaw, 0);
    _dummy.scale.setScalar(sh.scale);
    _dummy.updateMatrix();
    shrubInst.setMatrixAt(i, _dummy.matrix);
    _color.setHex(sh.tint);
    shrubInst.setColorAt(i, _color);
  }
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  group.add(shrubInst);

  // =========================================================================
  // 7. 日本式海辺分別ゴミ箱（8基 1 DC InstancedMesh・共有アトラス BL/BR 象限）
  // =========================================================================
  const binSpots: ReadonlyArray<readonly [number, number, number]> = [
    [-20.5, 45.2, Math.PI * 0.5],
    [6.8, 45.2, -Math.PI * 0.5],
    [-26.2, -38.5, 0],
    [12.2, -38.5, 0],
    [44.2, -38.5, 0],
    [68.5, -10.2, -Math.PI * 0.5],
    [9.4, 39.2, Math.PI],
    [36.2, 39.2, Math.PI],
  ];
  const binBodyGeo = makeAtlasUvBox(
    0.86,
    0.96,
    0.44,
    [0.01, 0.01, 0.49, 0.49],
    [0.51, 0.01, 0.99, 0.49],
  );
  binBodyGeo.translate(0, 0.5, 0);
  const binHoodGeo = makeAtlasUvBox(
    0.9,
    0.1,
    0.48,
    [0.51, 0.01, 0.99, 0.49],
    [0.51, 0.01, 0.99, 0.49],
  );
  binHoodGeo.translate(0, 1.02, 0);
  const binGeo = trackGeo(mergeSimpleGeometries([binBodyGeo, binHoodGeo], true));
  const propAtlasMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        map: texBundle.propAtlasMap,
        roughness: 0.62,
        metalness: 0.32,
      }),
      sharedPbr,
      0.22,
      0.84,
    ),
  );
  const binInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(binGeo, propAtlasMat, binSpots.length);
  binInst.name = 'TakeshibaRecycleBins';
  binInst.castShadow = false;
  binInst.receiveShadow = true;
  for (let i = 0; i < binSpots.length; i += 1) {
    const [bx, bz, yaw] = binSpots[i];
    const gy = sampleTakeshibaGroundY(bx, bz);
    _dummy.position.set(bx, gy, bz);
    _dummy.rotation.set(0, yaw, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    binInst.setMatrixAt(i, _dummy.matrix);
  }
  binInst.instanceMatrix.needsUpdate = true;
  group.add(binInst);

  // =========================================================================
  // 8. プロムナード排水グレーチング側溝（純粋視覚レイヤー 1 DC・コライダーなし）
  // =========================================================================
  const gratingGeo = trackGeo(makeAtlasPlane(0.42, 4.0, 0.01, 0.51, 0.49, 0.99));
  gratingGeo.rotateX(-Math.PI / 2);
  const gratingMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.propAtlasMap,
      normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.54,
      metalness: 0.62,
      envMapIntensity: 0.84,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const gratingSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  // メインストリート左右端 (X = -19.8, +5.8) の排水側溝
  for (let z = -19.0; z <= 41.0; z += 4.0) {
    gratingSpots.push({ x: TAKESHIBA_MAIN_BOULEVARD_RECT.minX + 0.24, y: TAKESHIBA_PROMENADE_Y + 0.004, z, yaw: 0 });
    gratingSpots.push({ x: TAKESHIBA_MAIN_BOULEVARD_RECT.maxX - 0.24, y: TAKESHIBA_PROMENADE_Y + 0.004, z, yaw: 0 });
  }
  // 北岸ウッドデッキ境界 (Z = -21.75) の横断排水側溝
  for (let x = -56.0; x <= 56.0; x += 4.0) {
    gratingSpots.push({ x, y: TAKESHIBA_BASE_GROUND_Y + 0.009, z: -21.76, yaw: Math.PI * 0.5 });
  }
  const gratingInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(gratingGeo, gratingMat, gratingSpots.length);
  gratingInst.name = 'TakeshibaDrainageGratings';
  gratingInst.castShadow = false;
  gratingInst.receiveShadow = true;
  for (let i = 0; i < gratingSpots.length; i += 1) {
    const gr = gratingSpots[i];
    _dummy.position.set(gr.x, gr.y, gr.z);
    _dummy.rotation.set(0, gr.yaw, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    gratingInst.setMatrixAt(i, _dummy.matrix);
  }
  gratingInst.instanceMatrix.needsUpdate = true;
  group.add(gratingInst);

  // =========================================================================
  // 9. 街具のベイク接地影 AO デカール（1 DC InstancedMesh）
  // =========================================================================
  const aoCount =
    TAKESHIBA_BENCHES.length +
    TAKESHIBA_PARASOL_TABLES.length +
    TAKESHIBA_TREES.length +
    TAKESHIBA_STREETLAMPS.length +
    binSpots.length;
  const aoGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactAoTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const aoInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >(aoGeo, aoMat, aoCount);
  let aoIdx = 0;
  for (let i = 0; i < TAKESHIBA_BENCHES.length; i += 1) {
    const bn = TAKESHIBA_BENCHES[i];
    const gy = sampleTakeshibaGroundY(bn.x, bn.z);
    _dummy.position.set(bn.x, gy + 0.015, bn.z);
    _dummy.rotation.set(0, bn.yaw, 0);
    _dummy.scale.set(2.4, 1, 1.15);
    _dummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx, _dummy.matrix);
    aoIdx += 1;
  }
  for (let i = 0; i < TAKESHIBA_PARASOL_TABLES.length; i += 1) {
    const pt = TAKESHIBA_PARASOL_TABLES[i];
    const gy = sampleTakeshibaGroundY(pt.x, pt.z);
    _dummy.position.set(pt.x, gy + 0.015, pt.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(3.2, 1, 3.2);
    _dummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx, _dummy.matrix);
    aoIdx += 1;
  }
  for (let i = 0; i < TAKESHIBA_TREES.length; i += 1) {
    const tr = TAKESHIBA_TREES[i];
    const gy = sampleTakeshibaGroundY(tr.x, tr.z);
    _dummy.position.set(tr.x, gy + 0.015, tr.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(2.8, 1, 2.8);
    _dummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx, _dummy.matrix);
    aoIdx += 1;
  }
  for (let i = 0; i < TAKESHIBA_STREETLAMPS.length; i += 1) {
    const lm = TAKESHIBA_STREETLAMPS[i];
    const gy = sampleTakeshibaGroundY(lm.x, lm.z);
    _dummy.position.set(lm.x, gy + 0.015, lm.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1.1, 1, 1.1);
    _dummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx, _dummy.matrix);
    aoIdx += 1;
  }
  for (let i = 0; i < binSpots.length; i += 1) {
    const [bx, bz, yaw] = binSpots[i];
    const gy = sampleTakeshibaGroundY(bx, bz);
    _dummy.position.set(bx, gy + 0.015, bz);
    _dummy.rotation.set(0, yaw, 0);
    _dummy.scale.set(1.2, 1, 0.78);
    _dummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx, _dummy.matrix);
    aoIdx += 1;
  }
  aoInst.instanceMatrix.needsUpdate = true;
  group.add(aoInst);

  return {
    lampHaloInst,
    lampHaloMat,
    aoMat,
  };
}
