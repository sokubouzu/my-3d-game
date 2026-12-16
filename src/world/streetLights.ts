import * as THREE from 'three';
import { CITY_METRICS, type CollisionWorld } from './collisionWorld';
import {
  applySharedMetalPbr,
  mergeSimpleGeometries,
} from './infraGeometry';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import type { PropImpactSystem } from './propImpactSystem';

export interface StreetLightPlacement {
  id: string;
  x: number;
  z: number;
  /** 設置地面高さ (内側歩道 0.12m / 外周道路 0m / 西接続歩道スロープ) */
  baseY: number;
  /** アーム（+Xローカル方向）を車道中心へ向ける Y 軸回転 (rad) */
  yaw: number;
  /** 既存エリア側でコライダー管理済みの接続アプローチ街灯は false */
  skipCollider?: boolean;
}

const SW_Y = CITY_METRICS.sidewalkHeight;
const RING_OUTER_POST =
  CITY_METRICS.outerRingHalfSpan + CITY_METRICS.outerRingHalfWidth + 0.9;
const RING_CORNER_CENTER =
  CITY_METRICS.outerRingHalfSpan - CITY_METRICS.outerRingCornerRadius;
const RING_CORNER_POST =
  RING_CORNER_CENTER +
  (CITY_METRICS.outerRingCornerRadius + CITY_METRICS.outerRingHalfWidth + 0.95) *
    Math.SQRT1_2;

/**
 * 西側新都心接続歩道（X=-146 Y=0.003 -> X=-166.2 Y=0.200）の厳密スロープ高さを算出する。
 */
function westConnectorSidewalkY(px: number): number {
  const swXEast = -146.0;
  const swXWest = CITY_METRICS.westNewTown.connectorEndX - 0.2;
  const t = Math.max(0, Math.min(1, (swXEast - px) / (swXEast - swXWest)));
  return 0.003 + (CITY_METRICS.westNewTown.sidewalkHeight - 0.003) * t;
}

/**
 * 内側市街地（18基・歩道 Y=0.12）＋ 拡張幹線延長（9基・Y=0）＋ 外周道路ループ（36基・Y=0）の計63基の街灯。
 * PHASE 5-G4b の接地影 (AOデカール) 単一ソースと完全同期し、既存34基のID・座標はそのまま維持しつつ
 * FIX-NIGHT-LIGHTING で真っ暗な空白区間を InstancedMesh 共有のまま補完配置する。
 */
export const STREET_LIGHT_PLACEMENTS: readonly StreetLightPlacement[] = [
  // 内側市街地：北側通り (Z < 0)
  { id: 'street_light_n1', x: -6.45, z: -18, baseY: SW_Y, yaw: 0 },
  { id: 'street_light_n2', x: 6.45, z: -28, baseY: SW_Y, yaw: Math.PI },
  { id: 'street_light_n3', x: -6.45, z: -44, baseY: SW_Y, yaw: 0 },
  { id: 'street_light_n4', x: 6.45, z: -58, baseY: SW_Y, yaw: Math.PI },
  { id: 'street_light_n5', x: -6.45, z: -72, baseY: SW_Y, yaw: 0 },
  // 内側市街地：南側通り (Z > 0)
  { id: 'street_light_s1', x: 6.45, z: 18, baseY: SW_Y, yaw: Math.PI },
  { id: 'street_light_s2', x: -6.45, z: 28, baseY: SW_Y, yaw: 0 },
  { id: 'street_light_s3', x: 6.45, z: 44, baseY: SW_Y, yaw: Math.PI },
  { id: 'street_light_s4', x: -6.45, z: 58, baseY: SW_Y, yaw: 0 },
  { id: 'street_light_s5', x: 6.45, z: 72, baseY: SW_Y, yaw: Math.PI },
  // 内側市街地：西側通り (X < 0)
  { id: 'street_light_w1', x: -18, z: 6.45, baseY: SW_Y, yaw: Math.PI / 2 },
  { id: 'street_light_w2', x: -34, z: -6.45, baseY: SW_Y, yaw: -Math.PI / 2 },
  { id: 'street_light_w3', x: -54, z: 6.45, baseY: SW_Y, yaw: Math.PI / 2 },
  { id: 'street_light_w4', x: -70, z: -6.45, baseY: SW_Y, yaw: -Math.PI / 2 },
  // 内側市街地：東側通り (X > 0)
  { id: 'street_light_e1', x: 18, z: -6.45, baseY: SW_Y, yaw: -Math.PI / 2 },
  { id: 'street_light_e2', x: 34, z: 6.45, baseY: SW_Y, yaw: Math.PI / 2 },
  { id: 'street_light_e3', x: 54, z: -6.45, baseY: SW_Y, yaw: -Math.PI / 2 },
  { id: 'street_light_e4', x: 70, z: 6.45, baseY: SW_Y, yaw: Math.PI / 2 },

  // 拡張幹線延長道路（80m〜121m 歩道帯 Y=0、旧空白区間の補完）
  { id: 'street_light_ext_n1', x: -6.65, z: -92, baseY: 0, yaw: 0 },
  { id: 'street_light_ext_n2', x: 6.65, z: -106, baseY: 0, yaw: Math.PI },
  { id: 'street_light_ext_n3', x: -6.65, z: -118, baseY: 0, yaw: 0 },
  { id: 'street_light_ext_w1', x: -92, z: 6.65, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_ext_w2', x: -106, z: -6.65, baseY: 0, yaw: -Math.PI / 2 },
  { id: 'street_light_ext_w3', x: -118, z: 6.65, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_ext_e1', x: 92, z: -6.65, baseY: 0, yaw: -Math.PI / 2 },
  { id: 'street_light_ext_e2', x: 106, z: 6.65, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_ext_e3', x: 118, z: -6.65, baseY: 0, yaw: -Math.PI / 2 },

  // 外周道路ループ：北直線 (アームを +Z 方向へ -> yaw = -PI/2、約20〜24m間隔へ補完)
  { id: 'street_light_rn_w0', x: -92, z: -RING_OUTER_POST, baseY: 0, yaw: -Math.PI / 2 },
  { id: 'street_light_rn1', x: -72, z: -RING_OUTER_POST, baseY: 0, yaw: -Math.PI / 2 },
  { id: 'street_light_rn_m1', x: -48, z: -RING_OUTER_POST, baseY: 0, yaw: -Math.PI / 2 },
  { id: 'street_light_rn2', x: -24, z: -RING_OUTER_POST, baseY: 0, yaw: -Math.PI / 2 },
  { id: 'street_light_rn3', x: 24, z: -RING_OUTER_POST, baseY: 0, yaw: -Math.PI / 2 },
  { id: 'street_light_rn_m2', x: 48, z: -RING_OUTER_POST, baseY: 0, yaw: -Math.PI / 2 },
  { id: 'street_light_rn4', x: 72, z: -RING_OUTER_POST, baseY: 0, yaw: -Math.PI / 2 },
  { id: 'street_light_rn_e0', x: 92, z: -RING_OUTER_POST, baseY: 0, yaw: -Math.PI / 2 },
  // 外周道路ループ：南直線 (アームを -Z 方向へ -> yaw = +PI/2)
  { id: 'street_light_rs_w0', x: -92, z: RING_OUTER_POST, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_rs1', x: -72, z: RING_OUTER_POST, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_rs_m1', x: -48, z: RING_OUTER_POST, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_rs2', x: -24, z: RING_OUTER_POST, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_rs3', x: 24, z: RING_OUTER_POST, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_rs_m2', x: 48, z: RING_OUTER_POST, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_rs4', x: 72, z: RING_OUTER_POST, baseY: 0, yaw: Math.PI / 2 },
  { id: 'street_light_rs_e0', x: 92, z: RING_OUTER_POST, baseY: 0, yaw: Math.PI / 2 },
  // 外周道路ループ：西直線 (アームを +X 方向へ -> yaw = 0)
  { id: 'street_light_rw_n0', x: -RING_OUTER_POST, z: -92, baseY: 0, yaw: 0 },
  { id: 'street_light_rw1', x: -RING_OUTER_POST, z: -72, baseY: 0, yaw: 0 },
  { id: 'street_light_rw_m1', x: -RING_OUTER_POST, z: -48, baseY: 0, yaw: 0 },
  { id: 'street_light_rw2', x: -RING_OUTER_POST, z: -24, baseY: 0, yaw: 0 },
  { id: 'street_light_rw3', x: -RING_OUTER_POST, z: 24, baseY: 0, yaw: 0 },
  { id: 'street_light_rw_m2', x: -RING_OUTER_POST, z: 48, baseY: 0, yaw: 0 },
  { id: 'street_light_rw4', x: -RING_OUTER_POST, z: 72, baseY: 0, yaw: 0 },
  { id: 'street_light_rw_s0', x: -RING_OUTER_POST, z: 92, baseY: 0, yaw: 0 },
  // 外周道路ループ：東直線 (アームを -X 方向へ -> yaw = PI)
  { id: 'street_light_re_n0', x: RING_OUTER_POST, z: -92, baseY: 0, yaw: Math.PI },
  { id: 'street_light_re1', x: RING_OUTER_POST, z: -72, baseY: 0, yaw: Math.PI },
  { id: 'street_light_re_m1', x: RING_OUTER_POST, z: -48, baseY: 0, yaw: Math.PI },
  { id: 'street_light_re2', x: RING_OUTER_POST, z: -24, baseY: 0, yaw: Math.PI },
  { id: 'street_light_re3', x: RING_OUTER_POST, z: 24, baseY: 0, yaw: Math.PI },
  { id: 'street_light_re_m2', x: RING_OUTER_POST, z: 48, baseY: 0, yaw: Math.PI },
  { id: 'street_light_re4', x: RING_OUTER_POST, z: 72, baseY: 0, yaw: Math.PI },
  { id: 'street_light_re_s0', x: RING_OUTER_POST, z: 92, baseY: 0, yaw: Math.PI },
  // 外周道路ループ：四隅コーナー中央 (アームをコーナー中心向き)
  { id: 'street_light_rc_ne', x: RING_CORNER_POST, z: -RING_CORNER_POST, baseY: 0, yaw: (-3 * Math.PI) / 4 },
  { id: 'street_light_rc_se', x: RING_CORNER_POST, z: RING_CORNER_POST, baseY: 0, yaw: (3 * Math.PI) / 4 },
  { id: 'street_light_rc_sw', x: -RING_CORNER_POST, z: RING_CORNER_POST, baseY: 0, yaw: Math.PI / 4 },
  { id: 'street_light_rc_nw', x: -RING_CORNER_POST, z: -RING_CORNER_POST, baseY: 0, yaw: -Math.PI / 4 },
];

/**
 * PHASE 5-G4c: 東西接続アプローチ街灯4基（西新都心接続2基＋東商店街接続2基）を
 * StreetLightSystem の共有 InstancedMesh（4 DC）へ統合し、追加VRAMゼロで昼夜点灯・路面ライトプール・
 * 512px亜鉛メッキ鋼PBR・LEDスリット灯具を全38基で完全統一する。
 * ※ コライダーは既存 westNewTown.ts / eastJapanStreet.ts 側の登録をそのまま保護する。
 */
export const CONNECTOR_STREET_LIGHT_PLACEMENTS: readonly StreetLightPlacement[] = [
  // 西側「新都心」接続アプローチ街灯2基 (X=-155.5, Z=±8.55)
  {
    id: 'wnt_conn_lamp_n',
    x: -155.5,
    z: -(CITY_METRICS.westNewTown.avenueHalfWidth + 1.05),
    baseY: westConnectorSidewalkY(-155.5),
    yaw: -Math.PI / 2,
    skipCollider: true,
  },
  {
    id: 'wnt_conn_lamp_s',
    x: -155.5,
    z: CITY_METRICS.westNewTown.avenueHalfWidth + 1.05,
    baseY: westConnectorSidewalkY(-155.5),
    yaw: Math.PI / 2,
    skipCollider: true,
  },
  // 東側「日本商店街」接続アプローチ街灯2基 (X=+153.5, Z=±6.75)
  {
    id: 'ejs_conn_lamp_n',
    x: 153.5,
    z: -6.75,
    baseY: 0,
    yaw: -Math.PI / 2,
    skipCollider: true,
  },
  {
    id: 'ejs_conn_lamp_s',
    x: 153.5,
    z: 6.75,
    baseY: 0,
    yaw: Math.PI / 2,
    skipCollider: true,
  },
];

const LAMP_DAY_COLOR = new THREE.Color(0xdbe3eb);
const LAMP_NIGHT_EMISSIVE = new THREE.Color(0xffdfa6);
const LAMP_UNLIT_EMISSIVE = new THREE.Color(0x000000);

/** FIX-NIGHT-LIGHTING: プレイヤー最寄り街灯へ動的割当する影なし PointLight の同時点灯上限（M1 iPad Air 60FPS 優先） */
const DYNAMIC_POINT_LIGHT_COUNT = 4;
const DYNAMIC_LIGHT_RANGE = 26;
const DYNAMIC_LIGHT_DECAY = 1.45;
const DYNAMIC_LIGHT_BASE_INTENSITY = 34;
const DYNAMIC_LIGHT_FULL_FADE_DIST = 30;
const DYNAMIC_LIGHT_MAX_DIST = 44;

/**
 * 3-G / 4-A / PHASE 5-G4c / FIX-NIGHT-LIGHTING: M1 iPad Air 60FPS 維持設計の街灯（ストリートライト）システム。
 * - 内側18基＋拡張幹線9基＋外周36基＋東西接続アプローチ4基（計67基）をわずか 4 InstancedMesh (4 DC) で一括描画。
 * - 共有512px亜鉛メッキ鋼PBR・根元アンカーフランジ/点検口ディテール・ヒートシンク付きLED灯具・
 *   256x64 LEDスリット配列テクスチャを適用（castShadow = false）。
 * - ランプ emissive 発光＋加算ハロー＋柔らかな路面ライトプールを主軸に、プレイヤー最寄り最大4灯のみ
 *   影なし動的 PointLight（castShadow = false）をゼロアロケーション割当し、昼間は完全消灯・更新停止する。
 */
export class StreetLightSystem {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;
  private readonly root: THREE.Group;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly instancedMeshes: THREE.InstancedMesh[] = [];
  private readonly colliderIds: string[] = [];

  private readonly lampLensMat: THREE.MeshStandardMaterial;
  private readonly haloSpriteMat: THREE.SpriteMaterial;
  private readonly groundPoolMat: THREE.MeshBasicMaterial;
  private readonly haloSprites: THREE.Sprite[] = [];
  private readonly groundPoolInst: THREE.InstancedMesh;

  /** プレイヤー最寄り最大4灯へ動的割当する常設 PointLight プール（castShadow = false・昼間は intensity=0） */
  private readonly dynamicLights: THREE.PointLight[] = [];
  private readonly lampHeadX: Float32Array;
  private readonly lampHeadY: Float32Array;
  private readonly lampHeadZ: Float32Array;
  private readonly lampFallen: Uint8Array;
  private readonly nearestIndices = new Int32Array(DYNAMIC_POINT_LIGHT_COUNT);
  private readonly nearestDistSq = new Float32Array(DYNAMIC_POINT_LIGHT_COUNT);

  private lastNightFactor = -1;
  private lastFocusX = 0;
  private lastFocusZ = 0;

  constructor(
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    sharedPbr?: SharedPbrTexturePack,
    propImpactSystem?: PropImpactSystem,
  ) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;
    this.root = new THREE.Group();
    this.root.name = 'JapaneseStreetLights';

    const poleMat = applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x67707a,
        roughness: sharedPbr ? 0.92 : 0.44,
        metalness: 0.72,
      }),
      sharedPbr,
      0.48,
      0.88,
    );
    const housingMat = applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x3f464e,
        roughness: sharedPbr ? 0.94 : 0.5,
        metalness: 0.56,
      }),
      sharedPbr,
      0.34,
      0.84,
    );

    // 5-G4c: LED灯具下面のスリット配列テクスチャ (256x64)
    const ledSlitTex = createStreetLampLedSlitTexture(256, 64);
    this.lampLensMat = new THREE.MeshStandardMaterial({
      color: LAMP_DAY_COLOR.clone(),
      map: ledSlitTex,
      emissive: LAMP_UNLIT_EMISSIVE.clone(),
      emissiveMap: ledSlitTex,
      emissiveIntensity: 0,
      roughness: 0.24,
      metalness: 0.08,
      envMapIntensity: 0.88,
    });

    const haloTex = createRadialGlowTexture(
      128,
      'rgba(255, 244, 212, 1.0)',
      'rgba(255, 204, 130, 0.46)',
      'rgba(255, 160, 64, 0.0)',
    );
    const poolTex = createRadialGlowTexture(
      128,
      'rgba(255, 232, 182, 0.78)',
      'rgba(255, 202, 128, 0.30)',
      'rgba(255, 168, 86, 0.0)',
    );
    this.textures.push(ledSlitTex, haloTex, poolTex);

    this.haloSpriteMat = new THREE.SpriteMaterial({
      map: haloTex,
      color: 0xffe6b8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    });

    this.groundPoolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      color: 0xffd9a0,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.materials.push(
      poleMat,
      housingMat,
      this.lampLensMat,
      this.haloSpriteMat,
      this.groundPoolMat,
    );

    const poleH = 5.6;

    // 1. 支柱＋根元アンカーフランジ＆ボルト＋点検カバー＋アーム＋取付ガセットを 1 ジオメトリへ統合 (1 DC)
    const poleAssemblyGeo = createStreetLampPoleAssemblyGeometry(poleH);
    // 2. ヒートシンクフィン付き日本式薄型LED灯具フード (1 DC)
    const headGeo = createStreetLampHeadGeometry();
    // 3. 発光LEDスリット下面パネル (1 DC)
    const lensGeo = new THREE.PlaneGeometry(0.54, 0.23);
    lensGeo.rotateX(Math.PI / 2);
    // 4. 路面ライトプール（柔らかな光輪を広めに投影・1 DC InstancedMesh）
    const poolGeo = new THREE.PlaneGeometry(10.8, 10.8);
    poolGeo.rotateX(-Math.PI / 2);

    this.geometries.push(poleAssemblyGeo, headGeo, lensGeo, poolGeo);

    const allPlacements: readonly StreetLightPlacement[] = [
      ...STREET_LIGHT_PLACEMENTS,
      ...CONNECTOR_STREET_LIGHT_PLACEMENTS,
    ];
    const count = allPlacements.length; // 63 + 4 = 67 基

    this.lampHeadX = new Float32Array(count);
    this.lampHeadY = new Float32Array(count);
    this.lampHeadZ = new Float32Array(count);
    this.lampFallen = new Uint8Array(count);

    const poleAssemblyInst = new THREE.InstancedMesh(
      poleAssemblyGeo,
      poleMat,
      count,
    );
    poleAssemblyInst.name = 'StreetLampPolesAndArms';
    poleAssemblyInst.castShadow = false;
    poleAssemblyInst.receiveShadow = true;
    poleAssemblyInst.frustumCulled = false;

    const headInst = new THREE.InstancedMesh(headGeo, housingMat, count);
    headInst.name = 'StreetLampLedHeads';
    headInst.castShadow = false;
    headInst.receiveShadow = true;
    headInst.frustumCulled = false;

    const lensInst = new THREE.InstancedMesh(lensGeo, this.lampLensMat, count);
    lensInst.name = 'StreetLampLedLenses';
    lensInst.castShadow = false;
    lensInst.receiveShadow = false;
    lensInst.frustumCulled = false;

    this.groundPoolInst = new THREE.InstancedMesh(
      poolGeo,
      this.groundPoolMat,
      count,
    );
    this.groundPoolInst.name = 'StreetLampGroundPools';
    this.groundPoolInst.castShadow = false;
    this.groundPoolInst.receiveShadow = false;
    this.groundPoolInst.frustumCulled = false;
    this.groundPoolInst.visible = false;

    this.instancedMeshes.push(
      poleAssemblyInst,
      headInst,
      lensInst,
      this.groundPoolInst,
    );

    const dummy = new THREE.Object3D();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const baseQuat = new THREE.Quaternion();
    const localOffset = new THREE.Vector3();

    for (let i = 0; i < count; i += 1) {
      const spec = allPlacements[i];
      baseQuat.setFromAxisAngle(yAxis, spec.yaw);

      // 支柱＋根元フランジ＋アーム一式（ローカル Y=0 が接地底面）
      dummy.position.set(spec.x, spec.baseY, spec.z);
      dummy.quaternion.copy(baseQuat);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleAssemblyInst.setMatrixAt(i, dummy.matrix);

      // LED 灯具フード（アーム先端）
      localOffset.set(1.66, poleH + 0.34, 0).applyQuaternion(baseQuat);
      const headX = spec.x + localOffset.x;
      const headY = spec.baseY + localOffset.y;
      const headZ = spec.z + localOffset.z;
      dummy.position.set(headX, headY, headZ);
      dummy.quaternion.copy(baseQuat);
      dummy.updateMatrix();
      headInst.setMatrixAt(i, dummy.matrix);

      // 動的 PointLight 配置用の灯具直下座標をキャッシュ
      this.lampHeadX[i] = headX;
      this.lampHeadY[i] = spec.baseY + poleH + 0.05;
      this.lampHeadZ[i] = headZ;

      // LED 発光ディフューザー下面（灯具底面 poleH+0.306 の直下 4mm に面一配置）
      localOffset.set(1.66, poleH + 0.302, 0).applyQuaternion(baseQuat);
      dummy.position.set(
        spec.x + localOffset.x,
        spec.baseY + localOffset.y,
        spec.z + localOffset.z,
      );
      dummy.quaternion.copy(baseQuat);
      dummy.updateMatrix();
      lensInst.setMatrixAt(i, dummy.matrix);

      // 疑似光彩ハロー（加算ブレンドスプライト・夜間のみ可視）
      localOffset.set(1.66, poleH + 0.24, 0).applyQuaternion(baseQuat);
      const halo = new THREE.Sprite(this.haloSpriteMat);
      halo.position.set(
        spec.x + localOffset.x,
        spec.baseY + localOffset.y,
        spec.z + localOffset.z,
      );
      halo.scale.set(2.75, 2.75, 1);
      halo.visible = false;
      this.root.add(halo);
      this.haloSprites.push(halo);

      // 路面ライトプール（灯具直下の車道 Y=0.026）
      localOffset.set(1.85, 0, 0).applyQuaternion(baseQuat);
      dummy.position.set(
        spec.x + localOffset.x,
        0.026,
        spec.z + localOffset.z,
      );
      dummy.quaternion.identity();
      dummy.updateMatrix();
      this.groundPoolInst.setMatrixAt(i, dummy.matrix);

      // 支柱の当たり判定登録（接続4基は東西モジュール側で登録済みのため skipCollider）
      if (!spec.skipCollider) {
        this.collisionWorld.upsertCollider(
          spec.id,
          spec.x,
          spec.z,
          0.26,
          0.26,
          0,
          spec.baseY,
          spec.baseY + poleH,
        );
        this.colliderIds.push(spec.id);
      }
    }

    poleAssemblyInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    lensInst.instanceMatrix.needsUpdate = true;
    this.groundPoolInst.instanceMatrix.needsUpdate = true;

    this.root.add(
      poleAssemblyInst,
      headInst,
      lensInst,
      this.groundPoolInst,
    );

    // FIX-NIGHT-LIGHTING: 常設の影なし PointLight 4灯プール（シェーダ再コンパイル回避・昼間は intensity=0）
    for (let i = 0; i < DYNAMIC_POINT_LIGHT_COUNT; i += 1) {
      const pt = new THREE.PointLight(
        0xffdea8,
        0,
        DYNAMIC_LIGHT_RANGE,
        DYNAMIC_LIGHT_DECAY,
      );
      pt.position.set(0, poleH + 0.05, 0);
      pt.castShadow = false;
      this.root.add(pt);
      this.dynamicLights.push(pt);
    }

    this.scene.add(this.root);
    this.setNightFactor(0);

    if (propImpactSystem) {
      for (let i = 0; i < count; i += 1) {
        const spec = allPlacements[i];
        const halo = this.haloSprites[i];
        propImpactSystem.registerProp({
          colliderId: spec.id,
          category: 'lamp',
          tier: 'medium',
          kind: 'pole_fall',
          pivotX: spec.x,
          pivotY: spec.baseY,
          pivotZ: spec.z,
          heightMeters: poleH,
          instancedParts: [
            { mesh: poleAssemblyInst, index: i },
            { mesh: headInst, index: i },
            { mesh: lensInst, index: i },
            { mesh: this.groundPoolInst, index: i, hideWhenFallen: true },
          ],
          spriteParts: halo ? [{ sprite: halo, fadeWhenFallen: true }] : undefined,
          onStateChange: (state) => {
            this.lampFallen[i] = state === 'upright' ? 0 : 1;
            if (this.lastNightFactor > 0.03) {
              this.assignNearestLights(
                this.lastFocusX,
                this.lastFocusZ,
                this.lastNightFactor,
              );
            }
          },
        });
      }
    }
  }

  public setNightFactor(factor: number): void {
    const clamped = Math.max(0, Math.min(1, factor));
    if (Math.abs(clamped - this.lastNightFactor) < 0.004) return;
    this.lastNightFactor = clamped;

    const isLit = clamped > 0.03;

    if (isLit) {
      this.lampLensMat.emissive.copy(LAMP_NIGHT_EMISSIVE);
      this.lampLensMat.emissiveIntensity = clamped * 2.45;
    } else {
      this.lampLensMat.emissive.copy(LAMP_UNLIT_EMISSIVE);
      this.lampLensMat.emissiveIntensity = 0;
    }

    this.haloSpriteMat.opacity = clamped * 0.64;
    this.groundPoolMat.opacity = clamped * 0.4;
    this.groundPoolInst.visible = isLit;

    for (let i = 0; i < this.haloSprites.length; i += 1) {
      this.haloSprites[i].visible = isLit;
    }

    if (!isLit) {
      for (let i = 0; i < this.dynamicLights.length; i += 1) {
        this.dynamicLights[i].intensity = 0;
      }
    } else {
      this.assignNearestLights(this.lastFocusX, this.lastFocusZ, clamped);
    }
  }

  /**
   * 夜間のみ、プレイヤー（または運転車両）最寄りの最大4灯へ影なし PointLight をゼロアロケーション割当する。
   * 昼間（nightFactor <= 0.03）は即時リターンして更新を完全スキップする。
   */
  public updateNearestLights(focusX: number, focusZ: number): void {
    this.lastFocusX = focusX;
    this.lastFocusZ = focusZ;
    if (this.lastNightFactor <= 0.03) return;
    this.assignNearestLights(focusX, focusZ, this.lastNightFactor);
  }

  private assignNearestLights(
    focusX: number,
    focusZ: number,
    nightFactor: number,
  ): void {
    const kCount = this.dynamicLights.length;
    const total = this.lampHeadX.length;
    const maxDistSq = DYNAMIC_LIGHT_MAX_DIST * DYNAMIC_LIGHT_MAX_DIST;

    for (let k = 0; k < kCount; k += 1) {
      this.nearestIndices[k] = -1;
      this.nearestDistSq[k] = maxDistSq;
    }

    for (let i = 0; i < total; i += 1) {
      if (this.lampFallen[i] !== 0) continue;
      const dx = this.lampHeadX[i] - focusX;
      const dz = this.lampHeadZ[i] - focusZ;
      const dSq = dx * dx + dz * dz;
      if (dSq >= this.nearestDistSq[kCount - 1]) continue;

      let insertPos = kCount - 1;
      while (insertPos > 0 && dSq < this.nearestDistSq[insertPos - 1]) {
        this.nearestDistSq[insertPos] = this.nearestDistSq[insertPos - 1];
        this.nearestIndices[insertPos] = this.nearestIndices[insertPos - 1];
        insertPos -= 1;
      }
      this.nearestDistSq[insertPos] = dSq;
      this.nearestIndices[insertPos] = i;
    }

    const fadeSpan = DYNAMIC_LIGHT_MAX_DIST - DYNAMIC_LIGHT_FULL_FADE_DIST;
    const baseIntensity = nightFactor * DYNAMIC_LIGHT_BASE_INTENSITY;

    for (let k = 0; k < kCount; k += 1) {
      const idx = this.nearestIndices[k];
      const pt = this.dynamicLights[k];
      if (idx < 0) {
        pt.intensity = 0;
        continue;
      }
      pt.position.set(
        this.lampHeadX[idx],
        this.lampHeadY[idx],
        this.lampHeadZ[idx],
      );
      const dist = Math.sqrt(this.nearestDistSq[k]);
      const distFade =
        dist <= DYNAMIC_LIGHT_FULL_FADE_DIST
          ? 1
          : Math.max(0, 1 - (dist - DYNAMIC_LIGHT_FULL_FADE_DIST) / fadeSpan);
      pt.intensity = baseIntensity * distFade;
    }
  }

  public dispose(): void {
    for (const id of this.colliderIds) {
      this.collisionWorld.removeCollider(id);
    }
    this.colliderIds.length = 0;
    this.scene.remove(this.root);
    for (const inst of this.instancedMeshes) inst.dispose();
    this.instancedMeshes.length = 0;
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) {
      if (!isSharedPbrTexture(tex)) tex.dispose();
    }
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
    this.haloSprites.length = 0;
    this.dynamicLights.length = 0;
  }
}

/**
 * 街灯の支柱・根元フランジ＆アンカーボルト・点検蓋・テーパーアーム・補強ガセットを
 * 1 ジオメトリへ結合する（底面 Y=0、アームは +X 方向）。
 */
function createStreetLampPoleAssemblyGeometry(
  poleH: number,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // テーパー亜鉛メッキ鋼管支柱（10角）
  const pole = new THREE.CylinderGeometry(0.058, 0.095, poleH, 10);
  pole.translate(0, poleH * 0.5, 0);
  parts.push(pole);

  // 根元アンカーベースプレート（八角フランジ）
  const anchorPlate = new THREE.CylinderGeometry(0.19, 0.205, 0.04, 8);
  anchorPlate.translate(0, 0.02, 0);
  parts.push(anchorPlate);

  // 4本アンカーボルト頭
  for (const [bx, bz] of [
    [0.135, 0.135],
    [-0.135, 0.135],
    [0.135, -0.135],
    [-0.135, -0.135],
  ]) {
    const bolt = new THREE.CylinderGeometry(0.018, 0.018, 0.045, 6);
    bolt.translate(bx, 0.048, bz);
    parts.push(bolt);
  }

  // テーパー根元補強カバー（日本式道路照明の根巻きカバー）
  const baseCollar = new THREE.CylinderGeometry(0.115, 0.165, 0.24, 10);
  baseCollar.translate(0, 0.15, 0);
  parts.push(baseCollar);

  // 安定器点検口プレート（地上 0.72m 付近の微細な張り出し蓋）
  const hatch = new THREE.BoxGeometry(0.025, 0.3, 0.09);
  hatch.translate(-0.088, 0.72, 0);
  parts.push(hatch);

  // 支柱頂部キャップ＋アーム取付カラー
  const topCollar = new THREE.CylinderGeometry(0.072, 0.074, 0.16, 10);
  topCollar.translate(0, poleH - 0.04, 0);
  parts.push(topCollar);

  const topCap = new THREE.CylinderGeometry(0.042, 0.072, 0.055, 10);
  topCap.translate(0, poleH + 0.06, 0);
  parts.push(topCap);

  // 車道張り出しテーパーアーム（+X 方向、わずかな仰角）
  const arm = new THREE.CylinderGeometry(0.036, 0.05, 1.75, 8);
  arm.rotateZ(-Math.PI * 0.43);
  arm.translate(0.82, poleH + 0.16, 0);
  parts.push(arm);

  // アーム根元ガセット補強リブ
  const gusset = new THREE.BoxGeometry(0.26, 0.09, 0.032);
  gusset.rotateZ(0.24);
  gusset.translate(0.16, poleH - 0.02, 0);
  parts.push(gusset);

  return mergeSimpleGeometries(parts, true);
}

/**
 * 日本式薄型 LED 街灯フード（コブラヘッド形状＋上面放熱ヒートシンクフィン＋後部ナックル）。
 */
function createStreetLampHeadGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 主灯具本体（薄型テーパー）
  const mainBody = new THREE.BoxGeometry(0.62, 0.078, 0.28);
  mainBody.translate(0, 0.005, 0);
  parts.push(mainBody);

  // 上面カウル（流線型カバー）
  const topCrown = new THREE.BoxGeometry(0.52, 0.034, 0.22);
  topCrown.translate(-0.02, 0.052, 0);
  parts.push(topCrown);

  // 放熱ヒートシンクフィン 3本
  for (const fz of [-0.07, 0, 0.07]) {
    const fin = new THREE.BoxGeometry(0.42, 0.018, 0.018);
    fin.translate(-0.03, 0.074, fz);
    parts.push(fin);
  }

  // 後部アーム接続ナックル
  const knuckle = new THREE.CylinderGeometry(0.044, 0.048, 0.14, 8);
  knuckle.rotateZ(Math.PI / 2);
  knuckle.translate(-0.34, -0.005, 0);
  parts.push(knuckle);

  return mergeSimpleGeometries(parts, true);
}

/**
 * 5-G4c: LED 街灯下面の光学スリット・モジュール配列テクスチャ (256x64)。
 * 昼間はアルミ放熱枠とレンズスリットが見え、夜間は emissiveMap により LED 配列が立体的に点灯する。
 */
function createStreetLampLedSlitTexture(
  width: number,
  height: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 暗灰色のアルミガスケット枠
    ctx.fillStyle = '#2c323a';
    ctx.fillRect(0, 0, width, height);

    // 内側リフレクター盤
    ctx.fillStyle = '#5c6670';
    ctx.fillRect(6, 5, width - 12, height - 10);

    // 2行 × 6列の LED 光学レンズスリットモジュール
    const cols = 6;
    const rows = 2;
    const padX = 12;
    const padY = 9;
    const gapX = 6;
    const gapY = 6;
    const cellW = (width - padX * 2 - gapX * (cols - 1)) / cols;
    const cellH = (height - padY * 2 - gapY * (rows - 1)) / rows;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const cx = padX + c * (cellW + gapX);
        const cy = padY + r * (cellH + gapY);

        // モジュール凹枠
        ctx.fillStyle = '#39414a';
        ctx.fillRect(cx - 1, cy - 1, cellW + 2, cellH + 2);

        // 発光スリット本体（中央が明るいレンズグラデーション）
        const grad = ctx.createLinearGradient(cx, cy, cx, cy + cellH);
        grad.addColorStop(0.0, '#d8dee6');
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(1.0, '#d8dee6');
        ctx.fillStyle = grad;
        ctx.fillRect(cx + 1, cy + 1, cellW - 2, cellH - 2);

        // モジュール内の 3 連マイクロレンズ区切りスリット
        ctx.fillStyle = 'rgba(42, 48, 56, 0.42)';
        const subW = (cellW - 2) / 3;
        ctx.fillRect(cx + 1 + subW, cy + 1, 1.5, cellH - 2);
        ctx.fillRect(cx + 1 + subW * 2, cy + 1, 1.5, cellH - 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

export function createRadialGlowTexture(
  size: number,
  innerColor: string,
  midColor: string,
  outerColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, innerColor);
    grad.addColorStop(0.32, midColor);
    grad.addColorStop(1.0, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
