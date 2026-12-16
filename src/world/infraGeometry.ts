import * as THREE from 'three';
import type { SharedPbrTexturePack } from './sharedPbrTextures';

export interface GuardrailSegmentSpec {
  id?: string;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  /** 支柱ピッチ (m), 省略時 3.0m */
  postSpacing?: number;
  /** 反射体 (デリネーター) を配置するか */
  hasReflector?: boolean;
  /** 反射体間隔: 2 = 1本おき (既定), 1 = 全支柱 */
  reflectorStep?: number;
}

export interface GuardrailSegmentBinding {
  id: string;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  beamIndex: number;
  endSleeveIndices: number[];
  postIndices: number[];
  reflectorIndices: number[];
}

export interface GuardrailBuildResult {
  beamInst: THREE.InstancedMesh;
  endSleeveInst: THREE.InstancedMesh | null;
  postInst: THREE.InstancedMesh;
  reflInst: THREE.InstancedMesh | null;
  reflectorMat: THREE.MeshStandardMaterial;
  drawCalls: number;
  beamCount: number;
  endSleeveCount: number;
  postCount: number;
  reflectorCount: number;
  segmentBindings: GuardrailSegmentBinding[];
}

/**
 * 複数の BufferGeometry を 1 つのインデックス付き BufferGeometry へ軽量結合する（外部依存なし）。
 * position / normal / uv 属性を揃えて結合し、disposeInputs=true 時は元ジオメトリを破棄する。
 */
export function mergeSimpleGeometries(
  geometries: readonly THREE.BufferGeometry[],
  disposeInputs = true,
): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;

  const prepared: Array<{
    pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    norm: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null;
    index: THREE.BufferAttribute | null;
    vertCount: number;
    indexCount: number;
  }> = [];

  for (const geo of geometries) {
    const pos = geo.getAttribute('position');
    if (!pos) continue;
    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    const norm = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv') ?? null;
    const index = geo.getIndex();
    const vertCount = pos.count;
    const indexCount = index ? index.count : vertCount;

    prepared.push({ pos, norm, uv, index, vertCount, indexCount });
    totalVerts += vertCount;
    totalIndices += indexCount;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices =
    totalVerts > 65535
      ? new Uint32Array(totalIndices)
      : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const item of prepared) {
    for (let v = 0; v < item.vertCount; v += 1) {
      const vo3 = (vOffset + v) * 3;
      positions[vo3] = item.pos.getX(v);
      positions[vo3 + 1] = item.pos.getY(v);
      positions[vo3 + 2] = item.pos.getZ(v);

      normals[vo3] = item.norm.getX(v);
      normals[vo3 + 1] = item.norm.getY(v);
      normals[vo3 + 2] = item.norm.getZ(v);

      const vo2 = (vOffset + v) * 2;
      if (item.uv) {
        uvs[vo2] = item.uv.getX(v);
        uvs[vo2 + 1] = item.uv.getY(v);
      } else {
        uvs[vo2] = 0;
        uvs[vo2 + 1] = 0;
      }
    }

    if (item.index) {
      for (let k = 0; k < item.indexCount; k += 1) {
        indices[iOffset + k] = item.index.getX(k) + vOffset;
      }
    } else {
      for (let k = 0; k < item.indexCount; k += 1) {
        indices[iOffset + k] = vOffset + k;
      }
    }

    vOffset += item.vertCount;
    iOffset += item.indexCount;
  }

  if (disposeInputs) {
    for (const geo of geometries) {
      geo.dispose();
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * 共有 512px 亜鉛メッキ鋼・塗装金属 PBR マップをマテリアルへ安全に適用する。
 */
export function applySharedMetalPbr(
  mat: THREE.MeshStandardMaterial,
  sharedPbr: SharedPbrTexturePack | undefined,
  normalStrength = 0.42,
  envMapIntensity = 0.86,
): THREE.MeshStandardMaterial {
  mat.envMapIntensity = envMapIntensity;
  if (sharedPbr) {
    mat.normalMap = sharedPbr.galvanizedMetalNormalMap;
    mat.normalScale.set(normalStrength, normalStrength);
    mat.roughnessMap = sharedPbr.galvanizedMetalRoughnessMap;
    mat.needsUpdate = true;
  }
  return mat;
}

// ===========================================================================
// 日本式 W 型波型ガードレール共通ジオメトリ・マテリアル
// ===========================================================================

// 日本式ガードレール (Gr-B / Gr-C 規格準拠) W型断面 9 ステーション:
// 全高 0.35m (y ∈ [-0.175, +0.175])、ビーム中心高さ Y = 0.58m -> 実高 0.405m .. 0.755m
const W_BEAM_HALF_H = 0.175;
const W_BEAM_HALF_THICK = 0.014;
const W_BEAM_CENTER_Y = 0.58;

// [y, xCenter, v(0=bottom..1=top)]
const W_BEAM_PROFILE: ReadonlyArray<readonly [number, number, number]> = [
  [-0.175, -0.016, 0.0],
  [-0.135, 0.036, 0.114],
  [-0.088, 0.036, 0.249],
  [-0.044, -0.012, 0.374],
  [0.0, -0.036, 0.5],
  [0.044, -0.012, 0.626],
  [0.088, 0.036, 0.751],
  [0.135, 0.036, 0.886],
  [0.175, -0.016, 1.0],
];

/**
 * 2D プロファイル点列から滑らかな法線 (+X 面向き) を事前算出する。
 */
function computeProfileNormals(): Array<readonly [number, number]> {
  const n = W_BEAM_PROFILE.length;
  const out: Array<readonly [number, number]> = [];
  for (let i = 0; i < n; i += 1) {
    const prev = W_BEAM_PROFILE[Math.max(0, i - 1)];
    const next = W_BEAM_PROFILE[Math.min(n - 1, i + 1)];
    const dy = next[0] - prev[0];
    const dx = next[1] - prev[1];
    // (dx, dy) が上向き接線 -> 右手 +X 側外向き法線は (dy, -dx)
    const len = Math.hypot(dy, dx) || 1;
    out.push([dy / len, -dx / len]);
  }
  return out;
}

const W_PROFILE_NORMALS = computeProfileNormals();

/**
 * 単位長 (z ∈ [-0.5, +0.5]) の日本式 W 型波型ガードレール押出ジオメトリを生成する（36 Tris）。
 * 表裏両面とも波型断面＋上下端の巻き縁を閉じた省ポリ構成。
 */
export function createGuardrailWBeamGeometry(): THREE.BufferGeometry {
  const n = W_BEAM_PROFILE.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushVertex = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
  ): number => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    normals.push(nx, ny, nz);
    uvs.push(u, v);
    return idx;
  };

  // 1. 表側 (+X 面): z0 = -0.5 -> z1 = +0.5
  const frontStart = positions.length / 3;
  for (let i = 0; i < n; i += 1) {
    const [py, px, pv] = W_BEAM_PROFILE[i];
    const [nx, ny] = W_PROFILE_NORMALS[i];
    pushVertex(px + W_BEAM_HALF_THICK, py, -0.5, nx, ny, 0, 0, pv);
    pushVertex(px + W_BEAM_HALF_THICK, py, 0.5, nx, ny, 0, 1, pv);
  }
  for (let i = 0; i < n - 1; i += 1) {
    const a = frontStart + i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // +X 向き反時計回り: (z=-0.5,y0) -> (z=-0.5,y1) -> (z=+0.5,y1)
    indices.push(a, c, d, a, d, b);
  }

  // 2. 裏側 (-X 面): 反対向き法線
  const backStart = positions.length / 3;
  for (let i = 0; i < n; i += 1) {
    const [py, px, pv] = W_BEAM_PROFILE[i];
    const [nx, ny] = W_PROFILE_NORMALS[i];
    pushVertex(px - W_BEAM_HALF_THICK, py, -0.5, -nx, -ny, 0, 0, pv);
    pushVertex(px - W_BEAM_HALF_THICK, py, 0.5, -nx, -ny, 0, 1, pv);
  }
  for (let i = 0; i < n - 1; i += 1) {
    const a = backStart + i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, d, c, a, b, d);
  }

  // 3. 上縁 (+Y) と下縁 (-Y) の巻き縁キャップ
  const topP = W_BEAM_PROFILE[n - 1];
  const t0 = pushVertex(topP[1] - W_BEAM_HALF_THICK, topP[0], -0.5, 0, 1, 0, 0, 1);
  const t1 = pushVertex(topP[1] + W_BEAM_HALF_THICK, topP[0], -0.5, 0, 1, 0, 0, 1);
  const t2 = pushVertex(topP[1] + W_BEAM_HALF_THICK, topP[0], 0.5, 0, 1, 0, 1, 1);
  const t3 = pushVertex(topP[1] - W_BEAM_HALF_THICK, topP[0], 0.5, 0, 1, 0, 1, 1);
  indices.push(t0, t3, t2, t0, t2, t1);

  const botP = W_BEAM_PROFILE[0];
  const b0 = pushVertex(botP[1] - W_BEAM_HALF_THICK, botP[0], -0.5, 0, -1, 0, 0, 0);
  const b1 = pushVertex(botP[1] + W_BEAM_HALF_THICK, botP[0], -0.5, 0, -1, 0, 0, 0);
  const b2 = pushVertex(botP[1] + W_BEAM_HALF_THICK, botP[0], 0.5, 0, -1, 0, 1, 0);
  const b3 = pushVertex(botP[1] - W_BEAM_HALF_THICK, botP[0], 0.5, 0, -1, 0, 1, 0);
  indices.push(b0, b1, b2, b0, b2, b3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 日本式ガードレール端部「袖ビーム（丸み端部キャップ）」ジオメトリを生成する。
 * z = 0 で W 型断面と隙間なく接続し、z = +0.20m にかけて滑らかな丸みを帯びて閉じる。
 */
export function createGuardrailEndSleeveGeometry(): THREE.BufferGeometry {
  const n = W_BEAM_PROFILE.length;
  const segs = 3;
  const protrude = 0.2;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushVertex = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
  ): number => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    normals.push(nx, ny, nz);
    uvs.push(u, v);
    return idx;
  };

  // 表側 (+X) を丸めながら +Z 先端へ収束
  const frontStart = positions.length / 3;
  for (let s = 0; s <= segs; s += 1) {
    const t = s / segs;
    const theta = t * (Math.PI * 0.5);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const z = sinT * protrude;
    const u = 0.5 + t * 0.14;
    for (let i = 0; i < n; i += 1) {
      const [py, px, pv] = W_BEAM_PROFILE[i];
      const [pnx, pny] = W_PROFILE_NORMALS[i];
      const x = (px + W_BEAM_HALF_THICK) * cosT;
      let nx = pnx * cosT;
      let ny = pny * cosT;
      let nz = sinT;
      const invL = 1 / (Math.hypot(nx, ny, nz) || 1);
      nx *= invL;
      ny *= invL;
      nz *= invL;
      pushVertex(x, py, z, nx, ny, nz, u, pv);
    }
  }
  for (let s = 0; s < segs; s += 1) {
    for (let i = 0; i < n - 1; i += 1) {
      const a = frontStart + s * n + i;
      const b = frontStart + (s + 1) * n + i;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  // 裏側 (-X) も対称に丸めて +Z 先端へ収束
  const backStart = positions.length / 3;
  for (let s = 0; s <= segs; s += 1) {
    const t = s / segs;
    const theta = t * (Math.PI * 0.5);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const z = sinT * protrude;
    const u = 0.5 + t * 0.14;
    for (let i = 0; i < n; i += 1) {
      const [py, px, pv] = W_BEAM_PROFILE[i];
      const [pnx, pny] = W_PROFILE_NORMALS[i];
      const x = (px - W_BEAM_HALF_THICK) * cosT;
      let nx = -pnx * cosT;
      let ny = -pny * cosT;
      let nz = sinT;
      const invL = 1 / (Math.hypot(nx, ny, nz) || 1);
      nx *= invL;
      ny *= invL;
      nz *= invL;
      pushVertex(x, py, z, nx, ny, nz, u, pv);
    }
  }
  for (let s = 0; s < segs; s += 1) {
    for (let i = 0; i < n - 1; i += 1) {
      const a = backStart + s * n + i;
      const b = backStart + (s + 1) * n + i;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, d, c, a, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 支柱キャップ＆根元カラーリング付きガードレール鋼管支柱（底面 Y=0、全高 0.815m）。
 */
export function createGuardrailPostGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 主鋼管（10角柱、底面 Y=0 .. 0.78m）
  const shaft = new THREE.CylinderGeometry(0.056, 0.062, 0.78, 10);
  shaft.translate(0, 0.39, 0);
  parts.push(shaft);

  // 上部ドーム型キャップ（雨水の浸入を防ぐ日本式支柱キャップ）
  const capRim = new THREE.CylinderGeometry(0.064, 0.064, 0.022, 10);
  capRim.translate(0, 0.788, 0);
  parts.push(capRim);

  const capDome = new THREE.CylinderGeometry(0.036, 0.062, 0.022, 10);
  capDome.translate(0, 0.808, 0);
  parts.push(capDome);

  // 根元カラーリング（路面接地部の補強フランジ）
  const baseCollar = new THREE.CylinderGeometry(0.072, 0.084, 0.045, 10);
  baseCollar.translate(0, 0.0225, 0);
  parts.push(baseCollar);

  return mergeSimpleGeometries(parts, true);
}

/**
 * ガードレール支柱上の視線誘導反射体（日本式円盤型アンバーデリネーター）。
 */
export function createGuardrailDelineatorGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 短い取付ネック
  const neck = new THREE.CylinderGeometry(0.018, 0.022, 0.04, 8);
  neck.translate(0, 0.02, 0);
  parts.push(neck);

  // 両面視認可能な斜め面取り付き円盤リフレクター（走行方向に対して全方位視認可能）
  const lens = new THREE.CylinderGeometry(0.052, 0.052, 0.048, 10);
  lens.rotateZ(Math.PI / 2);
  lens.translate(0, 0.072, 0);
  parts.push(lens);

  return mergeSimpleGeometries(parts, true);
}

/**
 * W 型ガードレール共有マテリアルを生成する。
 * InstancedBufferAttribute('aBeamLen') により任意長のランでも 2.0m 継手ピッチを歪みゼロで維持する。
 */
export function createGuardrailWBeamMaterial(
  sharedPbr: SharedPbrTexturePack | undefined,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: sharedPbr ? 0xffffff : 0xeef1f5,
    map: sharedPbr?.guardrailWaveColorMap ?? null,
    normalMap: sharedPbr?.guardrailWaveNormalMap ?? null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: sharedPbr?.guardrailWaveRoughnessMap ?? null,
    roughness: sharedPbr ? 1.0 : 0.38,
    metalness: 0.42,
    envMapIntensity: 0.86,
  });

  if (sharedPbr) {
    mat.customProgramCacheKey = () => 'phase5_g4c_guardrail_wbeam_v1';
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float aBeamLen;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv.x *= aBeamLen;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv.x *= aBeamLen;
#endif
#ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv.x *= aBeamLen;
#endif`,
        );
    };
    mat.needsUpdate = true;
  }

  return mat;
}

/**
 * 複数のガードレール線分（平坦・傾斜の両対応）から W 型波型ビーム・丸み袖ビーム・
 * キャップ付亜鉛メッキ支柱・デリネーター反射体を最大 4 DC の InstancedMesh で一括構築する。
 * 全メッシュ castShadow = false、既存 OBB コリジョンは呼び出し側で完全維持する。
 */
export function buildGuardrailInstancedMeshes(
  parent: THREE.Group,
  segments: readonly GuardrailSegmentSpec[],
  sharedPbr: SharedPbrTexturePack | undefined,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  ownedInstancedMeshes?: THREE.InstancedMesh[],
  options?: {
    beamColorHex?: number;
    postColorHex?: number;
    reflectorEmissiveHex?: number;
    namePrefix?: string;
  },
): GuardrailBuildResult {
  const prefix = options?.namePrefix ?? 'Guardrail';

  const whiteSteelMat = trackMat(createGuardrailWBeamMaterial(sharedPbr));
  if (options?.beamColorHex !== undefined && !sharedPbr) {
    whiteSteelMat.color.setHex(options.beamColorHex);
  }

  const postMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: options?.postColorHex ?? 0xc8d0d8,
        roughness: sharedPbr ? 0.96 : 0.46,
        metalness: 0.62,
      }),
      sharedPbr,
      0.46,
      0.86,
    ),
  );

  const reflectorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb703,
      emissive: new THREE.Color(options?.reflectorEmissiveHex ?? 0x000000),
      emissiveIntensity: 0,
      roughness: 0.22,
      metalness: 0.12,
      envMapIntensity: 0.92,
    }),
  );

  interface BeamEntry {
    cx: number;
    cy: number;
    cz: number;
    len: number;
    ry: number;
    rx: number;
  }
  interface EndSleeveEntry {
    x: number;
    y: number;
    z: number;
    ry: number;
    rx: number;
  }
  interface PostEntry {
    x: number;
    y: number;
    z: number;
    ry: number;
    reflector: boolean;
    bindingIdx: number;
  }

  const beams: BeamEntry[] = [];
  const posts: PostEntry[] = [];
  const segmentBindings: GuardrailSegmentBinding[] = [];
  const rawEndpoints: Array<{
    x: number;
    y: number;
    z: number;
    ry: number;
    rx: number;
    segIdx: number;
    bindingIdx: number;
  }> = [];

  for (let sIdx = 0; sIdx < segments.length; sIdx += 1) {
    const seg = segments[sIdx];
    const dx = seg.x1 - seg.x0;
    const dy = seg.y1 - seg.y0;
    const dz = seg.z1 - seg.z0;
    const horizLen = Math.hypot(dx, dz);
    const len3D = Math.hypot(horizLen, dy);
    if (len3D < 0.4) continue;

    const ry = Math.atan2(dx, dz);
    // ローカル +Z (0,0,1) を +X 軸周りに rx 回転 -> (0, -sin(rx), cos(rx)) なので +dy には -atan2(dy, horizLen)
    const rx = Math.abs(dy) > 1e-4 ? -Math.atan2(dy, horizLen) : 0;

    const cx = (seg.x0 + seg.x1) * 0.5;
    const cy = (seg.y0 + seg.y1) * 0.5;
    const cz = (seg.z0 + seg.z1) * 0.5;

    const beamIndex = beams.length;
    beams.push({ cx, cy, cz, len: len3D + 0.06, ry, rx });

    let bindingIdx = -1;
    let binding: GuardrailSegmentBinding | null = null;
    if (seg.id) {
      bindingIdx = segmentBindings.length;
      binding = {
        id: seg.id,
        x0: seg.x0,
        y0: seg.y0,
        z0: seg.z0,
        x1: seg.x1,
        y1: seg.y1,
        z1: seg.z1,
        beamIndex,
        endSleeveIndices: [],
        postIndices: [],
        reflectorIndices: [],
      };
      segmentBindings.push(binding);
    }

    rawEndpoints.push(
      { x: seg.x0, y: seg.y0, z: seg.z0, ry: ry + Math.PI, rx: -rx, segIdx: sIdx, bindingIdx },
      { x: seg.x1, y: seg.y1, z: seg.z1, ry, rx, segIdx: sIdx, bindingIdx },
    );

    const spacing = seg.postSpacing ?? 3.0;
    const postCount = Math.max(2, Math.round(horizLen / spacing) + 1);
    const reflStep = seg.reflectorStep ?? 2;
    for (let i = 0; i < postCount; i += 1) {
      const t = i / (postCount - 1);
      const postIdx = posts.length;
      posts.push({
        x: seg.x0 + dx * t,
        y: seg.y0 + dy * t,
        z: seg.z0 + dz * t,
        ry,
        reflector: Boolean(seg.hasReflector) && i % reflStep === 0,
        bindingIdx,
      });
      if (binding) {
        binding.postIndices.push(postIdx);
      }
    }
  }

  // 他線分の端点と 0.20m 以内で連続接続する頂点（外周カーブ等）は袖ビームを省き、開放端のみ丸み袖ビームを配置
  const endSleeves: EndSleeveEntry[] = [];
  for (let i = 0; i < rawEndpoints.length; i += 1) {
    const ep = rawEndpoints[i];
    let connected = false;
    for (let j = 0; j < rawEndpoints.length; j += 1) {
      if (i === j || rawEndpoints[j].segIdx === ep.segIdx) continue;
      const o = rawEndpoints[j];
      const d2 = (ep.x - o.x) * (ep.x - o.x) + (ep.z - o.z) * (ep.z - o.z);
      if (d2 < 0.04) {
        connected = true;
        break;
      }
    }
    if (!connected) {
      if (ep.bindingIdx >= 0) {
        segmentBindings[ep.bindingIdx].endSleeveIndices.push(endSleeves.length);
      }
      endSleeves.push({ x: ep.x, y: ep.y, z: ep.z, ry: ep.ry, rx: ep.rx });
    }
  }

  // 1. W 型波型ビーム (1 DC)
  const beamGeo = trackGeo(createGuardrailWBeamGeometry());
  const beamLenAttr = new Float32Array(Math.max(1, beams.length));
  for (let i = 0; i < beams.length; i += 1) {
    beamLenAttr[i] = Math.max(0.5, beams[i].len * 0.5); // 2.0m 継手スパン
  }
  beamGeo.setAttribute(
    'aBeamLen',
    new THREE.InstancedBufferAttribute(beamLenAttr, 1),
  );

  const beamInst = new THREE.InstancedMesh(
    beamGeo,
    whiteSteelMat,
    Math.max(1, beams.length),
  );
  beamInst.name = `${prefix}_WBeams`;
  beamInst.castShadow = false;
  beamInst.receiveShadow = true;
  beamInst.frustumCulled = false;

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';

  for (let i = 0; i < beams.length; i += 1) {
    const b = beams[i];
    dummy.position.set(b.cx, b.cy + W_BEAM_CENTER_Y, b.cz);
    dummy.rotation.set(b.rx, b.ry, 0);
    dummy.scale.set(1, 1, b.len);
    dummy.updateMatrix();
    beamInst.setMatrixAt(i, dummy.matrix);
  }
  beamInst.count = beams.length;
  beamInst.instanceMatrix.needsUpdate = true;
  parent.add(beamInst);
  ownedInstancedMeshes?.push(beamInst);

  let drawCalls = beams.length > 0 ? 1 : 0;

  // 2. 開放端の丸み袖ビーム (1 DC, 同一 whiteSteelMat & 同一シェーダ共有)
  let endSleeveInst: THREE.InstancedMesh | null = null;
  if (endSleeves.length > 0) {
    const sleeveGeo = trackGeo(createGuardrailEndSleeveGeometry());
    const sleeveLenAttr = new Float32Array(endSleeves.length).fill(1.0);
    sleeveGeo.setAttribute(
      'aBeamLen',
      new THREE.InstancedBufferAttribute(sleeveLenAttr, 1),
    );

    endSleeveInst = new THREE.InstancedMesh(
      sleeveGeo,
      whiteSteelMat,
      endSleeves.length,
    );
    endSleeveInst.name = `${prefix}_EndSleeves`;
    endSleeveInst.castShadow = false;
    endSleeveInst.receiveShadow = true;
    endSleeveInst.frustumCulled = false;

    for (let i = 0; i < endSleeves.length; i += 1) {
      const es = endSleeves[i];
      const off = 0.025;
      dummy.position.set(
        es.x + Math.sin(es.ry) * off,
        es.y + W_BEAM_CENTER_Y,
        es.z + Math.cos(es.ry) * off,
      );
      dummy.rotation.set(es.rx, es.ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      endSleeveInst.setMatrixAt(i, dummy.matrix);
    }
    endSleeveInst.instanceMatrix.needsUpdate = true;
    parent.add(endSleeveInst);
    ownedInstancedMeshes?.push(endSleeveInst);
    drawCalls += 1;
  }

  // 3. 亜鉛メッキ鋼管支柱＋キャップ＋根元カラー (1 DC)
  const postGeo = trackGeo(createGuardrailPostGeometry());
  const postInst = new THREE.InstancedMesh(
    postGeo,
    postMat,
    Math.max(1, posts.length),
  );
  postInst.name = `${prefix}_Posts`;
  postInst.castShadow = false;
  postInst.receiveShadow = true;
  postInst.frustumCulled = false;

  for (let i = 0; i < posts.length; i += 1) {
    const p = posts[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.count = posts.length;
  postInst.instanceMatrix.needsUpdate = true;
  parent.add(postInst);
  ownedInstancedMeshes?.push(postInst);
  if (posts.length > 0) drawCalls += 1;

  // 4. 視線誘導デリネーター反射体 (1 DC)
  const reflPosts: PostEntry[] = [];
  for (let i = 0; i < posts.length; i += 1) {
    const p = posts[i];
    if (p.reflector) {
      if (p.bindingIdx >= 0) {
        segmentBindings[p.bindingIdx].reflectorIndices.push(reflPosts.length);
      }
      reflPosts.push(p);
    }
  }
  let reflInst: THREE.InstancedMesh | null = null;
  if (reflPosts.length > 0) {
    const reflGeo = trackGeo(createGuardrailDelineatorGeometry());
    reflInst = new THREE.InstancedMesh(reflGeo, reflectorMat, reflPosts.length);
    reflInst.name = `${prefix}_Delineators`;
    reflInst.castShadow = false;
    reflInst.receiveShadow = false;
    reflInst.frustumCulled = false;

    for (let i = 0; i < reflPosts.length; i += 1) {
      const p = reflPosts[i];
      dummy.position.set(p.x, p.y + 0.815, p.z);
      dummy.rotation.set(0, p.ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      reflInst.setMatrixAt(i, dummy.matrix);
    }
    reflInst.instanceMatrix.needsUpdate = true;
    parent.add(reflInst);
    ownedInstancedMeshes?.push(reflInst);
    drawCalls += 1;
  }

  return {
    beamInst,
    endSleeveInst,
    postInst,
    reflInst,
    reflectorMat,
    drawCalls,
    beamCount: beams.length,
    endSleeveCount: endSleeves.length,
    postCount: posts.length,
    reflectorCount: reflPosts.length,
    segmentBindings,
  };
}

export { W_BEAM_HALF_H };
