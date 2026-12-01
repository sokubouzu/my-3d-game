import * as THREE from 'three';
import { mergeSimpleGeometries } from '../world/infraGeometry';

export type PedestrianRainBehaviorKind =
  | 'umbrella'
  | 'raincoat'
  | 'hurrying_wet';

export interface PedestrianRainBehavior {
  kind: PedestrianRainBehaviorKind;
  /** 傘布またはカッパのカラー (HEX) */
  gearColorHex: number;
  /** ビニール傘 / 半透明白カッパなど半透明防水素材か */
  isTranslucent: boolean;
  /** 雨天時の巡航速度倍率（傘・カッパは通常〜微速、傘なしは 1.2〜1.3倍の急ぎ足） */
  rainSpeedMultiplier: number;
  /** 傘のわずかな傾き揺らぎ用個体位相 */
  swayPhase: number;
}

export interface UmbrellaPoseInput {
  visible: boolean;
  handX: number;
  handY: number;
  handZ: number;
  yaw: number;
  pitchTilt: number;
  rollTilt: number;
  scale: number;
  colorHex: number;
  isTranslucent: boolean;
}

export interface RaincoatPoseInput {
  visible: boolean;
  torsoX: number;
  torsoY: number;
  torsoZ: number;
  torsoYaw: number;
  torsoScaleX: number;
  torsoScaleY: number;
  torsoScaleZ: number;
  headX: number;
  headY: number;
  headZ: number;
  headQuat: THREE.Quaternion;
  headScale: number;
  colorHex: number;
  isTranslucent: boolean;
}

// 日本の街並みらしい傘バリエーション（ビニール傘・紺・黒・ベージュ・深紅）
const UMBRELLA_PALETTE: ReadonlyArray<{ hex: number; translucent: boolean }> = [
  { hex: 0xeef5fb, translucent: true }, // 半透明ビニール傘
  { hex: 0x1e3556, translucent: false }, // 紺
  { hex: 0x22262e, translucent: false }, // 黒
  { hex: 0xc9b495, translucent: false }, // ベージュ
  { hex: 0x8e2230, translucent: false }, // 深紅
];

// 日本らしいレインコートカラー（黄・紺・半透明白）
const RAINCOAT_PALETTE: ReadonlyArray<{ hex: number; translucent: boolean }> = [
  { hex: 0xe8b824, translucent: false }, // レインイエロー
  { hex: 0x223b5e, translucent: false }, // 防水ネイビー
  { hex: 0xe4eef6, translucent: true }, // 半透明ホワイト
];

// 既存10名の固定IDに対する決定的割り当て（傘5名=50%, カッパ2名=20%, 傘なし急ぎ足3名=30%）
const FIXED_ID_ASSIGNMENTS: Readonly<
  Record<
    string,
    { kind: PedestrianRainBehaviorKind; paletteIdx: number; hurrySpeed?: number }
  >
> = {
  ped_loop_cw: { kind: 'umbrella', paletteIdx: 0 }, // ビニール傘
  ped_west_ns: { kind: 'umbrella', paletteIdx: 1 }, // 紺傘
  ped_north_ew: { kind: 'umbrella', paletteIdx: 2 }, // 黒傘
  ped_north_promenade: { kind: 'umbrella', paletteIdx: 3 }, // ベージュ傘
  ped_station_plaza: { kind: 'umbrella', paletteIdx: 4 }, // 深紅傘
  ped_loop_ccw: { kind: 'raincoat', paletteIdx: 0 }, // 黄色カッパ
  ped_south_ew: { kind: 'raincoat', paletteIdx: 1 }, // 紺カッパ
  ped_east_ns: { kind: 'hurrying_wet', paletteIdx: 0, hurrySpeed: 1.24 },
  ped_south_promenade: { kind: 'hurrying_wet', paletteIdx: 1, hurrySpeed: 1.28 },
  ped_park_stroll: { kind: 'hurrying_wet', paletteIdx: 2, hurrySpeed: 1.22 },
};

function hashStringFnv1a(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * 個体 ID に基づき雨天反応タイプを固定決定する（雨のたびにコロコロ変わらない）。
 */
export function assignPedestrianRainBehavior(
  id: string,
): PedestrianRainBehavior {
  const hash = hashStringFnv1a(id);
  const swayPhase = ((hash & 0xffff) / 0xffff) * Math.PI * 2;

  const fixed = FIXED_ID_ASSIGNMENTS[id];
  if (fixed) {
    if (fixed.kind === 'umbrella') {
      const p = UMBRELLA_PALETTE[fixed.paletteIdx % UMBRELLA_PALETTE.length];
      return {
        kind: 'umbrella',
        gearColorHex: p.hex,
        isTranslucent: p.translucent,
        rainSpeedMultiplier: 1.05,
        swayPhase,
      };
    }
    if (fixed.kind === 'raincoat') {
      const p = RAINCOAT_PALETTE[fixed.paletteIdx % RAINCOAT_PALETTE.length];
      return {
        kind: 'raincoat',
        gearColorHex: p.hex,
        isTranslucent: p.translucent,
        rainSpeedMultiplier: 1.08,
        swayPhase,
      };
    }
    return {
      kind: 'hurrying_wet',
      gearColorHex: 0xffffff,
      isTranslucent: false,
      rainSpeedMultiplier: fixed.hurrySpeed ?? 1.25,
      swayPhase,
    };
  }

  // 任意の追加 ID に対しても 50% 傘 / 23% カッパ / 27% 傘なし急ぎ足 を固定割り当て
  const bucket = hash % 100;
  if (bucket < 50) {
    const p = UMBRELLA_PALETTE[(hash >>> 8) % UMBRELLA_PALETTE.length];
    return {
      kind: 'umbrella',
      gearColorHex: p.hex,
      isTranslucent: p.translucent,
      rainSpeedMultiplier: 1.05,
      swayPhase,
    };
  }
  if (bucket < 73) {
    const p = RAINCOAT_PALETTE[(hash >>> 8) % RAINCOAT_PALETTE.length];
    return {
      kind: 'raincoat',
      gearColorHex: p.hex,
      isTranslucent: p.translucent,
      rainSpeedMultiplier: 1.08,
      swayPhase,
    };
  }
  const hurrySpeed = 1.2 + (((hash >>> 16) % 11) / 100); // 1.20 .. 1.30
  return {
    kind: 'hurrying_wet',
    gearColorHex: 0xffffff,
    isTranslucent: false,
    rainSpeedMultiplier: hurrySpeed,
    swayPhase,
  };
}

/**
 * 256×256 放射状 8本骨縫い目＆微細水膜テクスチャ（全傘インスタンスで共有、約 0.33MB w/ mip）。
 */
function createUmbrellaCanopyTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // ベースは明るい白（instanceColor の乗算を純粋に反映）
  ctx.fillStyle = '#f8fbff';
  ctx.fillRect(0, 0, size, size);

  // LatheGeometry UV: u = 0..1 (周方向 8パネル), v = 0..1 (頂点→縁)
  // わずかな布織り・縁のバイアステープ陰影
  const vGrad = ctx.createLinearGradient(0, 0, 0, size);
  vGrad.addColorStop(0.0, 'rgba(205, 218, 232, 0.28)');
  vGrad.addColorStop(0.18, 'rgba(255, 255, 255, 0.0)');
  vGrad.addColorStop(0.86, 'rgba(255, 255, 255, 0.02)');
  vGrad.addColorStop(0.95, 'rgba(170, 185, 200, 0.24)');
  vGrad.addColorStop(1.0, 'rgba(130, 146, 162, 0.34)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, size, size);

  // 8本の放射状パネル縫い目＋骨の陰影ライン
  for (let i = 0; i < 8; i += 1) {
    const x = Math.round((i / 8) * size);
    ctx.fillStyle = 'rgba(125, 138, 152, 0.36)';
    ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.fillRect((x + 2) % size, 0, 1, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  return tex;
}

/**
 * 8角ドーム型 LatheGeometry の傘布（原点=手元の握り位置、傘頂点 Y≈+0.78m、縁 Y≈+0.56m）。
 */
function createUmbrellaCanopyGeometry(): THREE.BufferGeometry {
  const canopyBaseY = 0.56;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.008, canopyBaseY + 0.225), // 石突付け根
    new THREE.Vector2(0.095, canopyBaseY + 0.212),
    new THREE.Vector2(0.21, canopyBaseY + 0.184),
    new THREE.Vector2(0.335, canopyBaseY + 0.138),
    new THREE.Vector2(0.45, canopyBaseY + 0.078),
    new THREE.Vector2(0.535, canopyBaseY + 0.022),
    new THREE.Vector2(0.575, canopyBaseY - 0.014), // 外縁リップ
  ];
  const geo = new THREE.LatheGeometry(profile, 8);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 傘の柄（中棒）・石突・内側8本親骨・J字フック持ち手を1ジオメトリへ統合（原点=握り中心）。
 */
function createUmbrellaFrameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. 金属シャフト（中棒）: y = -0.05 .. +0.855
  const shaft = new THREE.CylinderGeometry(0.0075, 0.0085, 0.905, 8);
  shaft.translate(0, 0.4025, 0);
  parts.push(shaft);

  // 2. 先端石突（フェルール）
  const ferrule = new THREE.CylinderGeometry(0.004, 0.011, 0.075, 8);
  ferrule.translate(0, 0.855, 0);
  parts.push(ferrule);

  // 3. 握りグリップ本体 + J字フック下部
  const grip = new THREE.CylinderGeometry(0.013, 0.013, 0.12, 8);
  grip.translate(0, -0.04, 0);
  parts.push(grip);

  const hook = new THREE.TorusGeometry(0.036, 0.011, 6, 10, Math.PI);
  hook.rotateZ(Math.PI);
  hook.translate(0.036, -0.1, 0);
  parts.push(hook);

  // 4. 下ろくろ（ランナー）＋ 内側8本ストレッチャー骨
  const runner = new THREE.CylinderGeometry(0.016, 0.016, 0.032, 8);
  runner.translate(0, 0.575, 0);
  parts.push(runner);

  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    const rib = new THREE.CylinderGeometry(0.0032, 0.0032, 0.34, 4);
    rib.rotateZ(Math.PI * 0.39);
    rib.translate(0.155, 0.635, 0);
    rib.rotateY(angle);
    parts.push(rib);
  }

  return mergeSimpleGeometries(parts, true);
}

/**
 * 軽量防水レインコート胴体シェル（Aライン裾〜丸肩〜立ち襟の LatheGeometry、楕円断面）。
 * 原点 Y=0 が胴体中心（肩 Y≈+0.34m, 裾 Y≈-0.46m）。
 */
function createRaincoatBodyGeometry(): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.325, -0.45), // 裾（下端わずかに内巻き）
    new THREE.Vector2(0.335, -0.41), // 裾フレア
    new THREE.Vector2(0.305, -0.22), // 腰回り
    new THREE.Vector2(0.278, -0.02), // 腹部
    new THREE.Vector2(0.272, 0.15), // 胸部
    new THREE.Vector2(0.258, 0.25), // 肩外縁
    new THREE.Vector2(0.188, 0.315), // 肩傾斜
    new THREE.Vector2(0.128, 0.345), // 首元
    new THREE.Vector2(0.132, 0.395), // 防水立ち襟
    new THREE.Vector2(0.118, 0.405),
  ];
  const geo = new THREE.LatheGeometry(profile, 16);
  // 人間の体幹比率に合わせて前後厚みをややスリム化（横幅1.0, 奥行き0.82）
  geo.scale(1.0, 1.0, 0.82);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 頭部ボーンに追従する軽量レインコートフード（顔面側が開口し、ひさし縁付き）。
 * 原点 Y=0 は頭部中心付近（基準頭半径 ~0.135m）。
 */
function createRaincoatHoodGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 頭頂〜後頭部〜側頭部を覆う丸いフード本体（正面 +Z の顔部分だけ開口）
  // phiStart = -0.15π .. +1.15π 等を回転調整し、+Z 側に顔開口を向ける
  const dome = new THREE.SphereGeometry(
    0.168,
    14,
    10,
    -Math.PI * 0.16,
    Math.PI * 1.32,
    0.0,
    Math.PI * 0.72,
  );
  // SphereGeometry の phi ∈ [-0.16π, +1.16π] の欠損開口は phi=1.5π (-Z 方向)。
  // Y軸180°回転で開口部を正面 +Z（顔側）へ向け、頭頂・後頭部(-Z)・側頭部(±X)を覆う。
  dome.rotateY(Math.PI);
  dome.scale(1.04, 1.08, 1.12);
  dome.translate(0, 0.03, -0.018);
  parts.push(dome);

  // 額の上の小さな雨除けツバ（ひさし）
  const brim = new THREE.CylinderGeometry(
    0.155,
    0.175,
    0.045,
    12,
    1,
    true,
    -Math.PI * 0.38,
    Math.PI * 0.76,
  );
  brim.rotateX(0.32);
  brim.translate(0, 0.125, 0.075);
  parts.push(brim);

  return mergeSimpleGeometries(parts, true);
}

/**
 * PHASE 5-F3a: 全歩行者 NPC で共有する軽量 InstancedMesh 雨具レンダラー。
 * - 傘（布 1 DC + 柄/骨 1 DC = 計 2 DC）
 * - フード付きレインコート（胴体 1 DC + 頭部追従フード 1 DC = 計 2 DC）
 * - 晴・曇・霧（雨具非アクティブ時）はすべて visible = false（0 DC）。
 * - castShadow = false・コライダー追加 0・毎フレームゼロアロケーション。
 */
export class PedestrianRainGearRenderer {
  private readonly scene: THREE.Scene;
  private readonly maxCount: number;

  private readonly umbrellaCanopyTex: THREE.CanvasTexture;
  private readonly umbrellaCanopyGeo: THREE.BufferGeometry;
  private readonly umbrellaFrameGeo: THREE.BufferGeometry;
  private readonly raincoatBodyGeo: THREE.BufferGeometry;
  private readonly raincoatHoodGeo: THREE.BufferGeometry;

  private readonly umbrellaCanopyMat: THREE.MeshStandardMaterial;
  private readonly umbrellaFrameMat: THREE.MeshStandardMaterial;
  private readonly raincoatMat: THREE.MeshStandardMaterial;

  private readonly umbrellaCanopyInst: THREE.InstancedMesh;
  private readonly umbrellaFrameInst: THREE.InstancedMesh;
  private readonly raincoatBodyInst: THREE.InstancedMesh;
  private readonly raincoatHoodInst: THREE.InstancedMesh;

  private readonly umbrellaStyleAttr: THREE.InstancedBufferAttribute;
  private readonly raincoatStyleAttr: THREE.InstancedBufferAttribute;
  private readonly umbrellaStyleArray: Float32Array;
  private readonly raincoatStyleArray: Float32Array;

  private activeUmbrellaCount = 0;
  private activeRaincoatCount = 0;

  // ゼロアロケーション更新用スクラッチ
  private readonly dummy = new THREE.Object3D();
  private readonly colorScratch = new THREE.Color();
  private readonly scaleVec = new THREE.Vector3();
  private readonly posVec = new THREE.Vector3();
  private readonly quatScratch = new THREE.Quaternion();
  private readonly eulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(scene: THREE.Scene, maxPedestrians: number, maxAnisotropy: number) {
    this.scene = scene;
    this.maxCount = Math.max(1, maxPedestrians);

    this.umbrellaCanopyTex = createUmbrellaCanopyTexture(maxAnisotropy);
    this.umbrellaCanopyGeo = createUmbrellaCanopyGeometry();
    this.umbrellaFrameGeo = createUmbrellaFrameGeometry();
    this.raincoatBodyGeo = createRaincoatBodyGeometry();
    this.raincoatHoodGeo = createRaincoatHoodGeometry();

    // インスタンス別透過度＆ビニール艶属性（ビニール傘=半透明+強反射、布傘=不透明+濡れ艶を1DCで両立）
    this.umbrellaStyleArray = new Float32Array(this.maxCount * 2);
    this.umbrellaStyleAttr = new THREE.InstancedBufferAttribute(
      this.umbrellaStyleArray,
      2,
    );
    this.umbrellaStyleAttr.setUsage(THREE.DynamicDrawUsage);
    this.umbrellaCanopyGeo.setAttribute('aRainGearStyle', this.umbrellaStyleAttr);

    this.raincoatStyleArray = new Float32Array(this.maxCount * 2);
    this.raincoatStyleAttr = new THREE.InstancedBufferAttribute(
      this.raincoatStyleArray,
      2,
    );
    this.raincoatStyleAttr.setUsage(THREE.DynamicDrawUsage);
    this.raincoatBodyGeo.setAttribute('aRainGearStyle', this.raincoatStyleAttr);
    this.raincoatHoodGeo.setAttribute('aRainGearStyle', this.raincoatStyleAttr);

    const configureTranslucentGearShader = (
      mat: THREE.MeshStandardMaterial,
      cacheKey: string,
    ) => {
      mat.customProgramCacheKey = () => cacheKey;
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
attribute vec2 aRainGearStyle;
varying vec2 vRainGearStyle;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
vRainGearStyle = aRainGearStyle;`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
varying vec2 vRainGearStyle;`,
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
diffuseColor.a *= vRainGearStyle.x;`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.14, vRainGearStyle.y);`,
          );
      };
      mat.needsUpdate = true;
    };

    this.umbrellaCanopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.umbrellaCanopyTex,
      roughness: 0.34,
      metalness: 0.04,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1.0,
      depthWrite: true,
    });
    configureTranslucentGearShader(
      this.umbrellaCanopyMat,
      'phase5f3a-umbrella-canopy-v1',
    );

    this.umbrellaFrameMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      roughness: 0.3,
      metalness: 0.72,
      envMapIntensity: 1.2,
    });

    this.raincoatMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.04,
      envMapIntensity: 1.42,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1.0,
      depthWrite: true,
    });
    configureTranslucentGearShader(
      this.raincoatMat,
      'phase5f3a-raincoat-shell-v1',
    );

    const makeInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      name: string,
    ): THREE.InstancedMesh => {
      const inst = new THREE.InstancedMesh(geo, mat, this.maxCount);
      inst.name = name;
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      inst.count = 0;
      inst.visible = false;
      this.scene.add(inst);
      return inst;
    };

    this.umbrellaCanopyInst = makeInst(
      this.umbrellaCanopyGeo,
      this.umbrellaCanopyMat,
      'PedestrianUmbrellaCanopies',
    );
    this.umbrellaFrameInst = makeInst(
      this.umbrellaFrameGeo,
      this.umbrellaFrameMat,
      'PedestrianUmbrellaFrames',
    );
    this.raincoatBodyInst = makeInst(
      this.raincoatBodyGeo,
      this.raincoatMat,
      'PedestrianRaincoatBodies',
    );
    this.raincoatHoodInst = makeInst(
      this.raincoatHoodGeo,
      this.raincoatMat,
      'PedestrianRaincoatHoods',
    );
  }

  public beginFrame(): void {
    this.activeUmbrellaCount = 0;
    this.activeRaincoatCount = 0;
  }

  public pushUmbrella(pose: UmbrellaPoseInput): void {
    if (!pose.visible || pose.scale <= 0.02) return;
    const idx = this.activeUmbrellaCount;
    if (idx >= this.maxCount) return;

    this.eulerScratch.set(pose.pitchTilt, pose.yaw, pose.rollTilt, 'YXZ');
    this.quatScratch.setFromEuler(this.eulerScratch);
    this.posVec.set(pose.handX, pose.handY, pose.handZ);
    this.scaleVec.setScalar(pose.scale);
    this.dummy.matrix.compose(this.posVec, this.quatScratch, this.scaleVec);

    this.umbrellaCanopyInst.setMatrixAt(idx, this.dummy.matrix);
    this.umbrellaFrameInst.setMatrixAt(idx, this.dummy.matrix);

    this.colorScratch.setHex(pose.colorHex);
    this.umbrellaCanopyInst.setColorAt(idx, this.colorScratch);

    this.umbrellaStyleArray[idx * 2] = pose.isTranslucent ? 0.62 : 0.99;
    this.umbrellaStyleArray[idx * 2 + 1] = pose.isTranslucent ? 1.0 : 0.0;
    this.activeUmbrellaCount = idx + 1;
  }

  public pushRaincoat(pose: RaincoatPoseInput): void {
    if (!pose.visible || pose.torsoScaleY <= 0.02) return;
    const idx = this.activeRaincoatCount;
    if (idx >= this.maxCount) return;

    // 1. 胴体コートシェル
    this.eulerScratch.set(0, pose.torsoYaw, 0, 'YXZ');
    this.quatScratch.setFromEuler(this.eulerScratch);
    this.posVec.set(pose.torsoX, pose.torsoY, pose.torsoZ);
    this.scaleVec.set(pose.torsoScaleX, pose.torsoScaleY, pose.torsoScaleZ);
    this.dummy.matrix.compose(this.posVec, this.quatScratch, this.scaleVec);
    this.raincoatBodyInst.setMatrixAt(idx, this.dummy.matrix);

    // 2. 頭部追従フード
    this.posVec.set(pose.headX, pose.headY, pose.headZ);
    this.scaleVec.setScalar(pose.headScale);
    this.dummy.matrix.compose(this.posVec, pose.headQuat, this.scaleVec);
    this.raincoatHoodInst.setMatrixAt(idx, this.dummy.matrix);

    this.colorScratch.setHex(pose.colorHex);
    this.raincoatBodyInst.setColorAt(idx, this.colorScratch);
    this.raincoatHoodInst.setColorAt(idx, this.colorScratch);

    this.raincoatStyleArray[idx * 2] = pose.isTranslucent ? 0.78 : 0.99;
    this.raincoatStyleArray[idx * 2 + 1] = pose.isTranslucent ? 0.7 : 0.25;
    this.activeRaincoatCount = idx + 1;
  }

  public endFrame(): void {
    const uCount = this.activeUmbrellaCount;
    this.umbrellaCanopyInst.count = uCount;
    this.umbrellaFrameInst.count = uCount;
    const showUmbrella = uCount > 0;
    this.umbrellaCanopyInst.visible = showUmbrella;
    this.umbrellaFrameInst.visible = showUmbrella;
    if (showUmbrella) {
      this.umbrellaCanopyInst.instanceMatrix.needsUpdate = true;
      this.umbrellaFrameInst.instanceMatrix.needsUpdate = true;
      if (this.umbrellaCanopyInst.instanceColor) {
        this.umbrellaCanopyInst.instanceColor.needsUpdate = true;
      }
      this.umbrellaStyleAttr.needsUpdate = true;
    }

    const rCount = this.activeRaincoatCount;
    this.raincoatBodyInst.count = rCount;
    this.raincoatHoodInst.count = rCount;
    const showRaincoat = rCount > 0;
    this.raincoatBodyInst.visible = showRaincoat;
    this.raincoatHoodInst.visible = showRaincoat;
    if (showRaincoat) {
      this.raincoatBodyInst.instanceMatrix.needsUpdate = true;
      this.raincoatHoodInst.instanceMatrix.needsUpdate = true;
      if (this.raincoatBodyInst.instanceColor) {
        this.raincoatBodyInst.instanceColor.needsUpdate = true;
      }
      if (this.raincoatHoodInst.instanceColor) {
        this.raincoatHoodInst.instanceColor.needsUpdate = true;
      }
      this.raincoatStyleAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.scene.remove(this.umbrellaCanopyInst);
    this.scene.remove(this.umbrellaFrameInst);
    this.scene.remove(this.raincoatBodyInst);
    this.scene.remove(this.raincoatHoodInst);

    this.umbrellaCanopyInst.dispose();
    this.umbrellaFrameInst.dispose();
    this.raincoatBodyInst.dispose();
    this.raincoatHoodInst.dispose();

    this.umbrellaCanopyGeo.dispose();
    this.umbrellaFrameGeo.dispose();
    this.raincoatBodyGeo.dispose();
    this.raincoatHoodGeo.dispose();

    this.umbrellaCanopyMat.dispose();
    this.umbrellaFrameMat.dispose();
    this.raincoatMat.dispose();
    this.umbrellaCanopyTex.dispose();
  }
}
