import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import {
  HOME6_FRIDGE_SYNC,
  HOME6_KITCHEN_FAUCET_SYNC,
  HOME_FIXTURE_LIBRARY_MANIFEST,
  type HomeFixtureAssetId,
  type HomeFixturePlacementSpec,
} from './playerHomeFixturesConfig';

/**
 * PHASE 5-HOME5 / 5-HOME6: 自宅・将来のホテル/住宅施設間でジオメトリ＆テクスチャを 100% 共有再利用できる
 * 共通住宅設備・家電 GLB ライブラリローダー（M1 iPad Air 8GB / 60FPS 最適化基準）。
 *
 * - すべてのメッシュで castShadow = false 強制（リアルタイム影追加 0）
 * - KHR_materials_transmission 完全無効化（WebGL2 二重パス防止）
 * - 同一モデル（例: 1F/2F エアコン室内機）の複数配置は Geometry / Material / Texture を 100% 共有
 * - washing_machine_lite.glb 内の 20m 余剰地面板（Object_5 / ground）を除外してから実測 Box3 算出
 * - kitchen_sink_lite.glb の蛇口を西ボウル側へ自然旋回、refrigerator GLB はロード時 Union-Find 分離で両開きヒンジ化
 */
export interface HomeFixtureTemplate {
  readonly id: HomeFixtureAssetId;
  readonly templateRoot: THREE.Object3D;
  readonly rawMinX: number;
  readonly rawMaxX: number;
  readonly rawMinY: number;
  readonly rawMaxY: number;
  readonly rawMinZ: number;
  readonly rawMaxZ: number;
  readonly rawCenterX: number;
  readonly rawCenterY: number;
  readonly rawCenterZ: number;
  readonly maxTexturePx: number;
  readonly meshCount: number;
}

const fixtureTemplateCache = new Map<
  HomeFixtureAssetId,
  Promise<HomeFixtureTemplate | null>
>();

function refineHotelFixtureMaterial(
  assetId: HomeFixtureAssetId,
  mat: THREE.MeshStandardMaterial,
): void {
  const matName = mat.name || '';
  const lowerName = matName.toLowerCase();

  // KHR_materials_transmission を完全無効化（WebGL2 全シーン二重パス防止）
  const phys = mat as THREE.MeshPhysicalMaterial;
  if (typeof phys.transmission === 'number' && phys.transmission > 0) {
    phys.transmission = 0;
    phys.transmissionMap = null;
    phys.thickness = 0;
    phys.ior = 1.5;
  }

  if (assetId === 'modern_bedroom_bed__3d_model_lite') {
    if (matName === 'Material.146') {
      // 掛け布団・アクセントクッション：元GLBの過剰 metalness(0.472) を除去して柔らかいホテルファブリックへ
      mat.metalness = 0.0;
      mat.roughness = 0.78;
      mat.envMapIntensity = 0.75;
    } else if (matName === 'Material.010') {
      // マットレス・枕リネン
      mat.metalness = 0.0;
      mat.roughness = Math.max(0.72, mat.roughness);
      mat.envMapIntensity = 0.75;
    } else {
      // ベッドフレーム・ヘッドボード
      mat.metalness = Math.min(0.08, mat.metalness);
      mat.roughness = Math.max(0.45, mat.roughness);
      mat.envMapIntensity = 0.82;
    }
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'toilet__bathroom_3d_model_lite') {
    if (matName === 'Material.107') {
      // 白陶器便器＆タンク：ホテルライクな光沢白陶器
      mat.metalness = 0.02;
      mat.roughness = 0.16;
      mat.envMapIntensity = 0.95;
    } else if (matName === 'Material.109') {
      mat.metalness = 0.04;
      mat.roughness = 0.28;
      mat.envMapIntensity = 0.88;
    } else if (matName === 'Material.106' || matName === 'Material.093') {
      // クローム洗浄ボタン
      mat.metalness = 0.9;
      mat.roughness = 0.18;
      mat.envMapIntensity = 1.15;
    } else if (matName === 'Material.108') {
      // 便器内封水
      mat.metalness = 0.05;
      mat.roughness = 0.08;
      mat.envMapIntensity = 1.1;
    } else {
      mat.envMapIntensity = 0.85;
    }
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'modern_basin_with_cabinet_lite') {
    if (matName === 'Ceramics') {
      // 元GLBは baseColor=0.01 & metallic=1 で黒潰れするため、五つ星ホテル調の白陶器ベッセルボウルへ正規化
      mat.color.setHex(0xf4f6f8);
      mat.metalness = 0.04;
      mat.roughness = 0.14;
      mat.envMapIntensity = 1.0;
    } else if (matName === 'Material.008') {
      // 下部メタルフレーム脚：黒潰れ防止のダークブロンズ金属
      mat.color.setHex(0x282c34);
      mat.metalness = 0.65;
      mat.roughness = 0.34;
      mat.envMapIntensity = 0.9;
    } else if (matName === 'Material.011') {
      mat.color.setHex(0x2e323a);
      mat.metalness = 0.25;
      mat.roughness = 0.58;
      mat.envMapIntensity = 0.82;
    } else if (matName === 'Material.006') {
      // 大理石調カウンター天板
      mat.metalness = 0.06;
      mat.roughness = 0.18;
      mat.alphaTest = 0;
      mat.envMapIntensity = 0.95;
    } else if (matName === 'Material.003') {
      // ウォールナット木製引き出し
      mat.metalness = 0.0;
      mat.roughness = 0.54;
      mat.envMapIntensity = 0.85;
    } else if (matName === 'Material.004') {
      mat.metalness = 0.0;
      mat.roughness = 0.46;
      mat.alphaTest = 0;
      mat.envMapIntensity = 0.85;
    } else {
      mat.envMapIntensity = 0.85;
    }
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'freestanding_bathtub_in_white_acrylic_finish_lite') {
    // 独立型ホワイトアクリルバスタブ：滑らかな光沢アクリル
    mat.color.setHex(0xfafbfc);
    mat.metalness = 0.03;
    mat.roughness = 0.14;
    mat.envMapIntensity = 1.0;
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'washing_machine_lite') {
    if (lowerName === 'glass') {
      mat.transparent = true;
      mat.depthWrite = false;
      mat.opacity = 0.44;
      mat.roughness = 0.12;
      mat.metalness = 0.1;
      mat.envMapIntensity = 1.1;
    } else {
      mat.envMapIntensity = 0.86;
    }
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'air_conditioner_lite') {
    if (matName === 'White') {
      mat.roughness = 0.24;
      mat.metalness = 0.04;
      mat.envMapIntensity = 0.92;
    } else if (matName === 'Green') {
      mat.emissive.setHex(0x22c55e);
      mat.emissiveIntensity = 0.5;
      mat.roughness = 0.3;
      mat.envMapIntensity = 0.85;
    } else {
      mat.roughness = Math.min(0.68, mat.roughness);
      mat.envMapIntensity = 0.82;
    }
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'small_kitchen_with_oven_lite') {
    // 単一メッシュキャビネットの alphaMode=BLEND + KHR_materials_transmission を完全不透明化し、
    // WebGL2 透過ソート崩れ＆二重パスを根絶しつつオーブン時計の発光のみ控えめに維持
    mat.transparent = false;
    mat.depthWrite = true;
    mat.alphaTest = 0;
    mat.opacity = 1.0;
    if (mat.emissiveMap) {
      mat.emissiveIntensity = 0.35;
    }
    mat.envMapIntensity = 0.86;
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'kitchen_sink_lite') {
    // ヘアラインステンレスボウル＆クロームグースネック水栓（1024px PBR マップ完備）
    mat.envMapIntensity = 1.05;
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'refrigerator_3d_model_-_kitchen_appliance_lite') {
    if (matName === 'enoxe') {
      // ブラッシュドステンレス外装＆扉
      mat.metalness = 0.82;
      mat.roughness = 0.3;
      mat.envMapIntensity = 1.05;
    } else if (matName === 'Material.010') {
      // 扉パッキン・ダークトリム
      mat.color.setHex(0x20242c);
      mat.metalness = 0.24;
      mat.roughness = 0.56;
      mat.envMapIntensity = 0.84;
    } else if (matName === 'Material.008') {
      // サテンダークメタルハンドル＆ディスペンサー枠
      mat.color.setHex(0x4b5563);
      mat.metalness = 0.72;
      mat.roughness = 0.28;
      mat.envMapIntensity = 0.98;
    } else if (matName === 'Material.018') {
      // クロームハンドルエンドキャップ
      mat.metalness = 0.88;
      mat.roughness = 0.18;
      mat.envMapIntensity = 1.1;
    } else if (matName === 'Material.005') {
      // 操作パネル枠 LED：元GLBの過発光マゼンタ(10x)を落ち着いたクールブルーLEDへ正規化
      mat.color.setHex(0x0f172a);
      mat.emissive.setHex(0x38bdf8);
      mat.emissiveIntensity = 0.65;
      mat.metalness = 0.2;
      mat.roughness = 0.24;
      mat.envMapIntensity = 0.9;
    } else if (matName === 'Material.004') {
      // デジタル温度表示テキスト：読みやすいアイスブルー発光へ正規化
      mat.color.setHex(0xe0f2fe);
      mat.emissive.setHex(0x7dd3fc);
      mat.emissiveIntensity = 1.05;
      mat.metalness = 0.1;
      mat.roughness = 0.2;
      mat.envMapIntensity = 0.85;
    } else {
      mat.envMapIntensity = 0.88;
    }
    mat.needsUpdate = true;
    return;
  }

  // toilet_paper_holder_-_12mb_lite（PBR マップ完備）等
  mat.envMapIntensity = 0.88;
  mat.needsUpdate = true;
}

type FridgePartBucket = 'body' | 'right' | 'left';

interface TriangleBucketAccum {
  positions: number[];
  normals: number[];
  uvs: number[];
  hasUv: boolean;
}

/**
 * PHASE 5-HOME6: refrigerator_3d_model_-_kitchen_appliance_lite.glb（9メッシュ・1,963 tris）を
 * ロード時1回だけ Union-Find 連結島＆Z境界で「外殻本体 / 右開き扉ピボット / 左開き扉ピボット」へ
 * 非破壊分離し、元マテリアル＆テクスチャを 100% 共有した両開きヒンジ階層を構築する。
 */
function buildRefrigeratorDoubleDoorHierarchy(sceneRoot: THREE.Object3D): boolean {
  sceneRoot.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(sceneRoot.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  const sourceMeshes: THREE.Mesh[] = [];
  sceneRoot.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry && !Array.isArray(obj.material)) {
      sourceMeshes.push(obj);
    }
  });
  if (sourceMeshes.length === 0) return false;

  const buckets: Record<FridgePartBucket, Map<THREE.Material, TriangleBucketAccum>> = {
    body: new Map(),
    right: new Map(),
    left: new Map(),
  };

  const getAccum = (
    bucket: FridgePartBucket,
    mat: THREE.Material,
    hasUv: boolean,
  ): TriangleBucketAccum => {
    let acc = buckets[bucket].get(mat);
    if (!acc) {
      acc = { positions: [], normals: [], uvs: [], hasUv };
      buckets[bucket].set(mat, acc);
    }
    return acc;
  };

  const pushTri = (
    bucket: FridgePartBucket,
    mat: THREE.Material,
    pos: THREE.BufferAttribute,
    norm: THREE.BufferAttribute,
    uv: THREE.BufferAttribute | null,
    i0: number,
    i1: number,
    i2: number,
  ): void => {
    const offX =
      bucket === 'right'
        ? HOME6_FRIDGE_SYNC.rightDoorHingeRawX
        : bucket === 'left'
          ? HOME6_FRIDGE_SYNC.leftDoorHingeRawX
          : 0;
    const offZ =
      bucket === 'right'
        ? HOME6_FRIDGE_SYNC.rightDoorHingeRawZ
        : bucket === 'left'
          ? HOME6_FRIDGE_SYNC.leftDoorHingeRawZ
          : 0;

    const acc = getAccum(bucket, mat, uv !== null);
    const idxs = [i0, i1, i2];
    for (let k = 0; k < 3; k += 1) {
      const vi = idxs[k];
      acc.positions.push(pos.getX(vi) - offX, pos.getY(vi), pos.getZ(vi) - offZ);
      acc.normals.push(norm.getX(vi), norm.getY(vi), norm.getZ(vi));
      if (acc.hasUv) {
        if (uv) {
          acc.uvs.push(uv.getX(vi), uv.getY(vi));
        } else {
          acc.uvs.push(0, 0);
        }
      }
    }
  };

  let bodyTriCount = 0;
  let rightTriCount = 0;
  let leftTriCount = 0;

  for (let mIdx = 0; mIdx < sourceMeshes.length; mIdx += 1) {
    const mesh = sourceMeshes[mIdx];
    const mat = mesh.material as THREE.Material;
    const cloned = mesh.geometry.clone();
    relMat.multiplyMatrices(rootInv, mesh.matrixWorld);
    cloned.applyMatrix4(relMat);
    const flipped = relMat.determinant() < 0;
    if (!cloned.getAttribute('normal') || flipped) {
      if (flipped) {
        const idxAttr = cloned.getIndex();
        if (idxAttr) {
          const arr = idxAttr.array as Uint16Array | Uint32Array;
          for (let j = 0; j + 2 < arr.length; j += 3) {
            const tmp = arr[j + 1];
            arr[j + 1] = arr[j + 2];
            arr[j + 2] = tmp;
          }
          idxAttr.needsUpdate = true;
        }
      }
      cloned.computeVertexNormals();
    }

    const pos = cloned.getAttribute('position') as THREE.BufferAttribute | undefined;
    const norm = cloned.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const uv = (cloned.getAttribute('uv') as THREE.BufferAttribute | undefined) ?? null;
    if (!pos || !norm) {
      cloned.dispose();
      continue;
    }

    const indexAttr = cloned.getIndex();
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(pos.count / 3);
    const getVertIdx = (k: number): number => (indexAttr ? indexAttr.getX(k) : k);

    // Object_4 は外殻(44 tris)・右扉(119 tris)・左扉(150 tris)の3連結島を Union-Find で厳密分離
    let islandBucketByVert: Map<number, FridgePartBucket> | null = null;
    let findRoot: ((v: number) => number) | null = null;

    if (mesh.name === 'Object_4') {
      const nVerts = pos.count;
      const parent = new Int32Array(nVerts);
      for (let i = 0; i < nVerts; i += 1) parent[i] = i;
      const find = (a: number): number => {
        let cur = a;
        while (parent[cur] !== cur) {
          parent[cur] = parent[parent[cur]];
          cur = parent[cur];
        }
        return cur;
      };
      const union = (a: number, b: number): void => {
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent[ra] = rb;
      };
      const weldMap = new Map<string, number>();
      for (let i = 0; i < nVerts; i += 1) {
        const key = `${Math.round(pos.getX(i) * 200)},${Math.round(pos.getY(i) * 200)},${Math.round(pos.getZ(i) * 200)}`;
        const prev = weldMap.get(key);
        if (prev !== undefined) {
          union(i, prev);
        } else {
          weldMap.set(key, i);
        }
      }
      for (let t = 0; t < triCount; t += 1) {
        const i0 = getVertIdx(t * 3);
        const i1 = getVertIdx(t * 3 + 1);
        const i2 = getVertIdx(t * 3 + 2);
        union(i0, i1);
        union(i1, i2);
      }

      const islandStats = new Map<
        number,
        { minX: number; minZ: number; maxZ: number }
      >();
      for (let i = 0; i < nVerts; i += 1) {
        const r = find(i);
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        let st = islandStats.get(r);
        if (!st) {
          st = { minX: vx, minZ: vz, maxZ: vz };
          islandStats.set(r, st);
        } else {
          if (vx < st.minX) st.minX = vx;
          if (vz < st.minZ) st.minZ = vz;
          if (vz > st.maxZ) st.maxZ = vz;
        }
      }

      islandBucketByVert = new Map<number, FridgePartBucket>();
      for (const [r, st] of islandStats.entries()) {
        if (st.minX < -7.0) {
          islandBucketByVert.set(r, 'body');
        } else if ((st.minZ + st.maxZ) * 0.5 < HOME6_FRIDGE_SYNC.doorSplitMidRawZ) {
          islandBucketByVert.set(r, 'right');
        } else {
          islandBucketByVert.set(r, 'left');
        }
      }
      findRoot = find;
    }

    for (let t = 0; t < triCount; t += 1) {
      const i0 = getVertIdx(t * 3);
      const i1 = getVertIdx(t * 3 + 1);
      const i2 = getVertIdx(t * 3 + 2);
      let bucket: FridgePartBucket;
      if (islandBucketByVert && findRoot) {
        bucket = islandBucketByVert.get(findRoot(i0)) ?? 'body';
      } else {
        const avgZ = (pos.getZ(i0) + pos.getZ(i1) + pos.getZ(i2)) / 3;
        bucket = avgZ < HOME6_FRIDGE_SYNC.doorSplitMidRawZ ? 'right' : 'left';
      }
      if (bucket === 'body') bodyTriCount += 1;
      else if (bucket === 'right') rightTriCount += 1;
      else leftTriCount += 1;

      pushTri(bucket, mat, pos, norm, uv, i0, i1, i2);
    }

    cloned.dispose();
  }

  if (bodyTriCount === 0 || rightTriCount === 0 || leftTriCount === 0) {
    return false;
  }

  // 元ツリーをクリーン除去・ジオメトリ破棄（マテリアル＆テクスチャはそのまま共有再利用）
  for (let i = 0; i < sourceMeshes.length; i += 1) {
    sourceMeshes[i].geometry.dispose();
  }
  while (sceneRoot.children.length > 0) {
    sceneRoot.remove(sceneRoot.children[0]);
  }

  const buildGroupFromMap = (
    groupName: string,
    matMap: Map<THREE.Material, TriangleBucketAccum>,
  ): THREE.Group => {
    const grp = new THREE.Group();
    grp.name = groupName;
    let partIndex = 0;
    for (const [mat, acc] of matMap.entries()) {
      if (acc.positions.length === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
      if (acc.hasUv && acc.uvs.length > 0) {
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uvs, 2));
      }
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const partMesh = new THREE.Mesh(geo, mat);
      partMesh.name = `${groupName}_${mat.name || partIndex}`;
      partMesh.castShadow = false;
      partMesh.receiveShadow = true;
      partMesh.frustumCulled = true;
      grp.add(partMesh);
      partIndex += 1;
    }
    return grp;
  };

  const bodyGroup = buildGroupFromMap(HOME6_FRIDGE_SYNC.bodyGroupName, buckets.body);
  const rightDoorPivot = buildGroupFromMap(
    HOME6_FRIDGE_SYNC.rightDoorPivotName,
    buckets.right,
  );
  rightDoorPivot.position.set(
    HOME6_FRIDGE_SYNC.rightDoorHingeRawX,
    0,
    HOME6_FRIDGE_SYNC.rightDoorHingeRawZ,
  );
  const leftDoorPivot = buildGroupFromMap(
    HOME6_FRIDGE_SYNC.leftDoorPivotName,
    buckets.left,
  );
  leftDoorPivot.position.set(
    HOME6_FRIDGE_SYNC.leftDoorHingeRawX,
    0,
    HOME6_FRIDGE_SYNC.leftDoorHingeRawZ,
  );

  sceneRoot.add(bodyGroup);
  sceneRoot.add(rightDoorPivot);
  sceneRoot.add(leftDoorPivot);
  sceneRoot.updateMatrixWorld(true);
  return true;
}

/**
 * PHASE 5-HOME6-FIX1: 回転した親ノードを持つ GLB（例: modern_bedroom_bed__3d_model_lite の布団 Plane.012_2、
 * toilet__bathroom_3d_model_lite の便器本体 Object_4）で THREE.Box3().setFromObject()（既定 precise=false）が
 * ローカル AABB の 8 頂点変換により存在しない床下余白を生成し空中浮遊を起こす不具合を根絶するため、
 * ロード時 1 回のみ全実頂点を mesh.matrixWorld で変換して厳密な実測 Box3 を算出する（毎フレーム確保 0）。
 */
function computePreciseVertexBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const posAttr = obj.geometry?.getAttribute('position');
    if (!posAttr) return;
    const matWorld = obj.matrixWorld;
    for (let i = 0; i < posAttr.count; i += 1) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(matWorld);
      box.expandByPoint(v);
    }
  });
  return box;
}

function sanitizeHomeFixtureTemplate(
  id: HomeFixtureAssetId,
  sceneRoot: THREE.Object3D,
  maxAnisotropy: number,
): HomeFixtureTemplate {
  const meta = HOME_FIXTURE_LIBRARY_MANIFEST[id];
  const excludedMeshSet = new Set<string>(meta.excludedMeshNames);
  const excludedMatSet = new Set<string>(
    meta.excludedMaterialNames.map((n) => n.toLowerCase()),
  );
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  // 1. 余剰地面板等の除外対象メッシュを切り離す（Box3 汚染と不要描画を防止）
  const toRemove: THREE.Object3D[] = [];
  sceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (excludedMeshSet.has(obj.name)) {
      toRemove.push(obj);
      return;
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      const mName = (mats[i]?.name || '').toLowerCase();
      if (mName && excludedMatSet.has(mName)) {
        toRemove.push(obj);
        return;
      }
    }
  });
  for (let i = 0; i < toRemove.length; i += 1) {
    const rm = toRemove[i];
    rm.parent?.remove(rm);
    if (rm instanceof THREE.Mesh) {
      rm.geometry?.dispose();
    }
  }

  // 2. PHASE 5-HOME6: 流し台蛇口のボウル向け自然旋回 ＆ 冷蔵庫の両開きヒンジ階層構築
  if (id === 'kitchen_sink_lite') {
    const faucetNode = sceneRoot.getObjectByName(HOME6_KITCHEN_FAUCET_SYNC.faucetNodeName);
    if (faucetNode) {
      faucetNode.rotation.y = HOME6_KITCHEN_FAUCET_SYNC.faucetSwivelRad;
    }
  }

  const box = computePreciseVertexBounds(sceneRoot);

  if (id === 'refrigerator_3d_model_-_kitchen_appliance_lite') {
    buildRefrigeratorDoubleDoorHierarchy(sceneRoot);
  }

  const seenMats = new Set<THREE.Material>();
  let maxTexturePx = 0;
  let meshCount = 0;

  const inspectTex = (tex: THREE.Texture | null | undefined): void => {
    if (!tex) return;
    tex.anisotropy = aniso;
    const img = tex.image as { width?: number; height?: number } | undefined;
    if (img) {
      const w = typeof img.width === 'number' ? img.width : 0;
      const h = typeof img.height === 'number' ? img.height : 0;
      if (w > maxTexturePx) maxTexturePx = w;
      if (h > maxTexturePx) maxTexturePx = h;
    }
  };

  sceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount += 1;
    obj.castShadow = false;
    obj.frustumCulled = true;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    let isTransparentGlass = false;

    for (let i = 0; i < mats.length; i += 1) {
      const mat = mats[i];
      if (!mat) continue;
      if ((mat.name || '').toLowerCase() === 'glass') {
        isTransparentGlass = true;
      }
      if (seenMats.has(mat)) continue;
      seenMats.add(mat);

      if (mat instanceof THREE.MeshStandardMaterial) {
        inspectTex(mat.map);
        inspectTex(mat.normalMap);
        inspectTex(mat.roughnessMap);
        inspectTex(mat.metalnessMap);
        inspectTex(mat.aoMap);
        inspectTex(mat.emissiveMap);
        refineHotelFixtureMaterial(id, mat);
      }
    }

    obj.receiveShadow = !isTransparentGlass;
  });

  const validBox =
    Number.isFinite(box.min.x) &&
    Number.isFinite(box.max.x) &&
    Number.isFinite(box.min.y) &&
    Number.isFinite(box.max.y) &&
    Number.isFinite(box.min.z) &&
    Number.isFinite(box.max.z);

  const rawMinX = validBox ? box.min.x : meta.rawMinX;
  const rawMaxX = validBox ? box.max.x : meta.rawMaxX;
  const rawMinY = validBox ? box.min.y : meta.rawMinY;
  const rawMaxY = validBox ? box.max.y : meta.rawMaxY;
  const rawMinZ = validBox ? box.min.z : meta.rawMinZ;
  const rawMaxZ = validBox ? box.max.z : meta.rawMaxZ;

  return {
    id,
    templateRoot: sceneRoot,
    rawMinX,
    rawMaxX,
    rawMinY,
    rawMaxY,
    rawMinZ,
    rawMaxZ,
    rawCenterX: (rawMinX + rawMaxX) * 0.5,
    rawCenterY: (rawMinY + rawMaxY) * 0.5,
    rawCenterZ: (rawMinZ + rawMaxZ) * 0.5,
    maxTexturePx: maxTexturePx > 0 ? maxTexturePx : meta.maxTexturePx,
    meshCount,
  };
}

/**
 * 共通住宅設備・家電 GLB を非同期ロードし、モジュールキャッシュへ保持する。
 * 同一 ID に対する複数回呼び出しは同一テンプレートのジオメトリ・マテリアル・テクスチャを共有する。
 */
export function loadHomeFixtureTemplate(
  id: HomeFixtureAssetId,
  maxAnisotropy: number,
): Promise<HomeFixtureTemplate | null> {
  const existing = fixtureTemplateCache.get(id);
  if (existing) return existing;

  const meta = HOME_FIXTURE_LIBRARY_MANIFEST[id];
  const loader = getGltfLoader();

  const promise = new Promise<HomeFixtureTemplate | null>((resolve) => {
    loader.load(
      meta.url,
      (gltf) => {
        const tpl = sanitizeHomeFixtureTemplate(id, gltf.scene, maxAnisotropy);
        resolve(tpl);
      },
      undefined,
      (err) => {
        console.warn(`[PHASE 5-HOME5] Failed to load shared home fixture ${id}:`, err);
        resolve(null);
      },
    );
  });

  fixtureTemplateCache.set(id, promise);
  return promise;
}

/**
 * キャッシュ済みテンプレートからジオメトリ・マテリアル・テクスチャを 100% 共有する
 * インスタンスを生成し、原点がズレた GLB でも指定の床接地・壁付け・中央揃えへ 0mm 精度で整列させる。
 */
export function instantiateSharedHomeFixture(
  template: HomeFixtureTemplate,
  spec: HomeFixturePlacementSpec,
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = spec.id;

  const cloned = template.templateRoot.clone(true);
  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.frustumCulled = true;
    }
  });
  cloned.scale.set(spec.scaleX, spec.scaleY, spec.scaleZ);

  const offsetX =
    spec.alignX === 'min'
      ? -template.rawMinX * spec.scaleX
      : spec.alignX === 'max'
        ? -template.rawMaxX * spec.scaleX
        : -template.rawCenterX * spec.scaleX;
  const offsetY =
    spec.alignY === 'min'
      ? -template.rawMinY * spec.scaleY
      : spec.alignY === 'max'
        ? -template.rawMaxY * spec.scaleY
        : -template.rawCenterY * spec.scaleY;
  const offsetZ =
    spec.alignZ === 'min'
      ? -template.rawMinZ * spec.scaleZ
      : spec.alignZ === 'max'
        ? -template.rawMaxZ * spec.scaleZ
        : -template.rawCenterZ * spec.scaleZ;

  cloned.position.set(offsetX, offsetY, offsetZ);

  wrapper.add(cloned);
  wrapper.position.set(spec.x, spec.y, spec.z);
  wrapper.rotation.set(0, spec.rotY, 0);
  wrapper.updateMatrixWorld(true);

  return wrapper;
}
