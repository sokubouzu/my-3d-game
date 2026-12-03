import * as THREE from 'three';
import { createRadialGlowTexture } from '../world/streetLights';
import type { VehicleType } from './vehicleConfig';
import type { VehicleDimensions } from './vehicleModel';

export interface VehicleLightLayout {
  /** 前照灯形状（'box' = 角型 / 'round' = 丸型レンズ） */
  frontShape?: 'box' | 'round';
  /** 前照灯ローカル配置（+X 左側、右側は -X 対称） */
  frontOffset: { x: number; y: number; z: number };
  /** 前照灯寸法（round の場合は width を直径として使用） */
  frontSize: { width: number; height: number; depth: number };
  /** 前照灯 X 軸チルト角 (rad, 負 = レンズ面上向き傾斜) */
  frontTiltX?: number;
  /** 前照灯 Y 軸追従角 (rad, +X 左側基準・右側は反転) */
  frontYaw?: number;
  /** 前照灯ハロー Z オフセットおよびスケール */
  frontHaloOffsetZ?: number;
  frontHaloScale?: readonly [number, number];
  /** テールランプローカル配置（+X 左側、右側は -X 対称） */
  rearOffset: { x: number; y: number; z: number };
  /** テールランプ寸法 */
  rearSize: { width: number; height: number; depth: number };
  /** テールランプ Y 軸追従角 (rad, +X 左側基準・右側は反転) */
  rearYaw?: number;
  /** テールランプハロー Z オフセットおよびスケール */
  rearHaloOffsetZ?: number;
  rearHaloScale?: readonly [number, number];
  /** 消灯かつ正常時（昼間）は補助発光メッシュを非表示にし、GLB 本来のレンズを見せる */
  hideMeshWhenOff?: boolean;
  /**
   * 5-Fix2: GLB 内蔵の自発光フロントライト系マテリアル名一覧。
   * 指定した場合、昼消灯・夕方/夜点灯・破損点滅/消灯を VehicleLightRig と自動同期する。
   */
  nativeFrontMaterialNames?: readonly string[];
  /**
   * 5-Fix2: GLB 内蔵の自発光リアライト/リフレクター系マテリアル名一覧。
   */
  nativeRearMaterialNames?: readonly string[];
}

export interface VehicleLightRig {
  group: THREE.Group;
  /** VehicleLightRig が発光制御を直接所有する GLB 内蔵ライトマテリアル一覧 */
  managedNativeMaterials: ReadonlySet<THREE.Material>;
  /** 0 = 消灯（昼）, 0.8 = 夕方, 1.0 = 夜（全灯） */
  setIntensity: (factor: number) => void;
  /**
   * 5-B: 損傷によるヘッドライト・テールランプの出力倍率を設定する (0 = 消灯/破損, 1 = 正常)。
   * バイクの場合は leftMul と rightMul の平均を単一ヘッドライトへ適用する。
   */
  setDamageMultipliers: (
    leftHeadMul: number,
    rightHeadMul: number,
    tailMul: number,
  ) => void;
  /** PHASE 5-VEH1: ブレーキ灯の点灯・消灯（昼間ブレーキ時も明るく赤色点灯） */
  setBraking: (braking: boolean) => void;
  dispose: () => void;
}

const HEADLIGHT_DAY_COLOR = new THREE.Color(0xc8d2dc);
const HEADLIGHT_BROKEN_COLOR = new THREE.Color(0x2b2d30);
const HEADLIGHT_EMISSIVE = new THREE.Color(0xfff4d8);
const TAILLIGHT_DAY_COLOR = new THREE.Color(0x6e1818);
const TAILLIGHT_EMISSIVE = new THREE.Color(0xff1e24);
const BLACK_COLOR = new THREE.Color(0x000000);

/**
 * 3-G / 5-B / 5-B2 / 5-Fix2: 車両（乗用車・スポーツカー・スーパーカー・AI交通車両）およびバイク共通の
 * ヘッドライト（白〜淡い暖色）＆テールランプ（赤）発光メッシュ＋軽量ハロー演出リグ。
 * - 車体の正規化寸法（+Z 前方、Y=0 接地）または車種別 VehicleLightLayout に合わせて精密配置する。
 * - 5-B にて左右ヘッドライト独立の損傷点滅・消灯（破損レンズ暗化）に対応。
 * - 5-B2 にてスポーツカー等の丸型・曲面レンズへ埋め込みフィットさせ、昼間消灯時の不自然な飛び出しを解消。
 * - 5-Fix2 にて GLB 内蔵の自発光 LED レンズ（head_light / tail_light 等）の昼夜・破損同期にも対応。
 */
export function createVehicleLightRig(
  type: VehicleType,
  dimensions: VehicleDimensions,
  layout?: VehicleLightLayout,
  model?: THREE.Object3D,
): VehicleLightRig {
  const group = new THREE.Group();
  group.name = 'VehicleLightRig';

  const managedNativeMaterials = new Set<THREE.Material>();
  const nativeFrontEntries: Array<{
    mat: THREE.MeshStandardMaterial;
    baseEmissive: THREE.Color;
  }> = [];
  const nativeRearEntries: Array<{
    mat: THREE.MeshStandardMaterial;
    baseEmissive: THREE.Color;
    isReflector: boolean;
  }> = [];

  if (
    model &&
    ((layout?.nativeFrontMaterialNames &&
      layout.nativeFrontMaterialNames.length > 0) ||
      (layout?.nativeRearMaterialNames &&
        layout.nativeRearMaterialNames.length > 0))
  ) {
    const frontNames = new Set(layout?.nativeFrontMaterialNames ?? []);
    const rearNames = new Set(layout?.nativeRearMaterialNames ?? []);
    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        if (managedNativeMaterials.has(m)) continue;
        if (frontNames.has(m.name)) {
          managedNativeMaterials.add(m);
          const baseEmissive =
            m.emissive.r + m.emissive.g + m.emissive.b > 0.01
              ? m.emissive.clone()
              : HEADLIGHT_EMISSIVE.clone();
          nativeFrontEntries.push({ mat: m, baseEmissive });
        } else if (rearNames.has(m.name)) {
          managedNativeMaterials.add(m);
          const baseEmissive =
            m.emissive.r + m.emissive.g + m.emissive.b > 0.01
              ? m.emissive.clone()
              : TAILLIGHT_EMISSIVE.clone();
          nativeRearEntries.push({
            mat: m,
            baseEmissive,
            isReflector: /reflector/i.test(m.name),
          });
        }
      }
    });
  }

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const leftHeadlightMat = new THREE.MeshStandardMaterial({
    color: HEADLIGHT_DAY_COLOR.clone(),
    emissive: BLACK_COLOR.clone(),
    emissiveIntensity: 0,
    roughness: 0.18,
    metalness: 0.1,
  });
  const rightHeadlightMat = new THREE.MeshStandardMaterial({
    color: HEADLIGHT_DAY_COLOR.clone(),
    emissive: BLACK_COLOR.clone(),
    emissiveIntensity: 0,
    roughness: 0.18,
    metalness: 0.1,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: TAILLIGHT_DAY_COLOR.clone(),
    emissive: BLACK_COLOR.clone(),
    emissiveIntensity: 0,
    roughness: 0.22,
    metalness: 0.1,
  });

  const headHaloTex = createRadialGlowTexture(
    64,
    'rgba(255, 250, 232, 1.0)',
    'rgba(255, 238, 192, 0.45)',
    'rgba(255, 224, 150, 0.0)',
  );
  const tailHaloTex = createRadialGlowTexture(
    64,
    'rgba(255, 72, 72, 0.95)',
    'rgba(255, 28, 36, 0.4)',
    'rgba(220, 0, 16, 0.0)',
  );
  textures.push(headHaloTex, tailHaloTex);

  const leftHeadHaloMat = new THREE.SpriteMaterial({
    map: headHaloTex,
    color: 0xfff3d4,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const rightHeadHaloMat = new THREE.SpriteMaterial({
    map: headHaloTex,
    color: 0xfff3d4,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const tailHaloMat = new THREE.SpriteMaterial({
    map: tailHaloTex,
    color: 0xff2c34,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });

  materials.push(
    leftHeadlightMat,
    rightHeadlightMat,
    taillightMat,
    leftHeadHaloMat,
    rightHeadHaloMat,
    tailHaloMat,
  );

  const leftHeadMeshes: THREE.Mesh[] = [];
  const rightHeadMeshes: THREE.Mesh[] = [];
  const tailMeshes: THREE.Mesh[] = [];
  const leftHeadHalos: THREE.Sprite[] = [];
  const rightHeadHalos: THREE.Sprite[] = [];
  const tailHalos: THREE.Sprite[] = [];
  const hideMeshWhenOff = Boolean(layout?.hideMeshWhenOff);

  const { width, height, length } = dimensions;

  if (type === 'bike' || type === 'bicycle') {
    // バイク・自転車: 前方中央の丸型ヘッドライト + 後方中央のテールランプ／リフレクター
    const isBicycle = type === 'bicycle';
    const headRadius = isBicycle ? 0.036 : 0.085;
    const headGeo = new THREE.SphereGeometry(headRadius, 12, 10);
    headGeo.scale(1.0, 1.0, 0.45);
    const tailGeo = isBicycle
      ? new THREE.BoxGeometry(0.05, 0.04, 0.025)
      : new THREE.BoxGeometry(0.11, 0.055, 0.045);
    geometries.push(headGeo, tailGeo);

    const frontZ = layout ? layout.frontOffset.z : length * 0.36;
    const frontY = layout ? layout.frontOffset.y : height * 0.65;
    const headMesh = new THREE.Mesh(headGeo, leftHeadlightMat);
    headMesh.position.set(0, frontY, frontZ);
    headMesh.visible = !hideMeshWhenOff;
    group.add(headMesh);
    leftHeadMeshes.push(headMesh);

    const headHaloScale = layout?.frontHaloScale ?? (isBicycle ? [0.46, 0.46] : [0.82, 0.82]);
    const headHalo = new THREE.Sprite(leftHeadHaloMat);
    headHalo.position.set(0, frontY, frontZ + (layout?.frontHaloOffsetZ ?? 0.08));
    headHalo.scale.set(headHaloScale[0], headHaloScale[1], 1);
    headHalo.visible = false;
    group.add(headHalo);
    leftHeadHalos.push(headHalo);

    const rearZ = layout ? layout.rearOffset.z : -length * 0.43;
    const rearY = layout ? layout.rearOffset.y : height * 0.56;
    const tailMesh = new THREE.Mesh(tailGeo, taillightMat);
    tailMesh.position.set(0, rearY, rearZ);
    tailMesh.visible = !hideMeshWhenOff;
    group.add(tailMesh);
    tailMeshes.push(tailMesh);

    const tailHaloScale = layout?.rearHaloScale ?? (isBicycle ? [0.3, 0.24] : [0.55, 0.42]);
    const tailHalo = new THREE.Sprite(tailHaloMat);
    tailHalo.position.set(0, rearY, rearZ + (layout?.rearHaloOffsetZ ?? -0.06));
    tailHalo.scale.set(tailHaloScale[0], tailHaloScale[1], 1);
    tailHalo.visible = false;
    group.add(tailHalo);
    tailHalos.push(tailHalo);
  } else {
    // 四輪乗用車・スポーツカー・AI交通車両: 左右独立ヘッドライト + 左右テールランプ
    const isLowSports = height < 1.45;
    const frontShape = layout?.frontShape ?? 'box';

    let headGeo: THREE.BufferGeometry;
    if (frontShape === 'round' && layout) {
      const radius = Math.max(0.05, layout.frontSize.width * 0.5);
      const depth = Math.max(0.014, layout.frontSize.depth);
      const cyl = new THREE.CylinderGeometry(radius, radius, depth, 16);
      cyl.rotateX(Math.PI * 0.5);
      headGeo = cyl;
    } else {
      headGeo = new THREE.BoxGeometry(
        layout ? layout.frontSize.width : Math.max(0.2, width * 0.14),
        layout ? layout.frontSize.height : Math.max(0.09, height * 0.075),
        layout ? layout.frontSize.depth : 0.06,
      );
    }

    const tailGeo = new THREE.BoxGeometry(
      layout ? layout.rearSize.width : Math.max(0.22, width * 0.16),
      layout ? layout.rearSize.height : Math.max(0.08, height * 0.07),
      layout ? layout.rearSize.depth : 0.055,
    );
    geometries.push(headGeo, tailGeo);

    const headX = layout ? layout.frontOffset.x : width * 0.34;
    const headY = layout ? layout.frontOffset.y : height * (isLowSports ? 0.44 : 0.42);
    const headZ = layout ? layout.frontOffset.z : length * 0.482;
    const headTiltX = layout?.frontTiltX ?? 0;
    const headYaw = layout?.frontYaw ?? 0;
    const headHaloOffsetZ = layout?.frontHaloOffsetZ ?? 0.1;
    const headHaloScale = layout?.frontHaloScale ?? [0.95, 0.72];

    const tailX = layout ? layout.rearOffset.x : width * 0.35;
    const tailY = layout ? layout.rearOffset.y : height * (isLowSports ? 0.48 : 0.47);
    const tailZ = layout ? layout.rearOffset.z : -length * 0.482;
    const tailYaw = layout?.rearYaw ?? 0;
    const tailHaloOffsetZ = layout?.rearHaloOffsetZ ?? -0.08;
    const tailHaloScale = layout?.rearHaloScale ?? [0.76, 0.52];

    // +X = 左側, -X = 右側
    const sides: ReadonlyArray<{
      side: number;
      headMat: THREE.MeshStandardMaterial;
      haloMat: THREE.SpriteMaterial;
      headList: THREE.Mesh[];
      haloList: THREE.Sprite[];
    }> = [
      {
        side: 1,
        headMat: leftHeadlightMat,
        haloMat: leftHeadHaloMat,
        headList: leftHeadMeshes,
        haloList: leftHeadHalos,
      },
      {
        side: -1,
        headMat: rightHeadlightMat,
        haloMat: rightHeadHaloMat,
        headList: rightHeadMeshes,
        haloList: rightHeadHalos,
      },
    ];

    for (const s of sides) {
      const headMesh = new THREE.Mesh(headGeo, s.headMat);
      headMesh.position.set(s.side * headX, headY, headZ);
      if (headTiltX !== 0) {
        headMesh.rotation.x = headTiltX;
      }
      if (headYaw !== 0) {
        headMesh.rotation.y = s.side * headYaw;
      }
      headMesh.visible = !hideMeshWhenOff;
      group.add(headMesh);
      s.headList.push(headMesh);

      const headHalo = new THREE.Sprite(s.haloMat);
      headHalo.position.set(s.side * headX, headY, headZ + headHaloOffsetZ);
      headHalo.scale.set(headHaloScale[0], headHaloScale[1], 1);
      headHalo.visible = false;
      group.add(headHalo);
      s.haloList.push(headHalo);

      const tailMesh = new THREE.Mesh(tailGeo, taillightMat);
      tailMesh.position.set(s.side * tailX, tailY, tailZ);
      if (tailYaw !== 0) {
        tailMesh.rotation.y = s.side * tailYaw;
      }
      tailMesh.visible = !hideMeshWhenOff;
      group.add(tailMesh);
      tailMeshes.push(tailMesh);

      const tailHalo = new THREE.Sprite(tailHaloMat);
      tailHalo.position.set(s.side * tailX, tailY, tailZ + tailHaloOffsetZ);
      tailHalo.scale.set(tailHaloScale[0], tailHaloScale[1], 1);
      tailHalo.visible = false;
      group.add(tailHalo);
      tailHalos.push(tailHalo);
    }
  }

  let baseFactor = -1;
  let leftMul = 1;
  let rightMul = 1;
  let tailMul = 1;
  let isBraking = false;

  const applyHeadChannel = (
    mat: THREE.MeshStandardMaterial,
    haloMat: THREE.SpriteMaterial,
    meshes: THREE.Mesh[],
    halos: THREE.Sprite[],
    effective: number,
    damageMul: number,
  ): void => {
    const isBroken = damageMul < 0.08;
    mat.color.copy(isBroken ? HEADLIGHT_BROKEN_COLOR : HEADLIGHT_DAY_COLOR);
    const isLit = effective > 0.03;
    if (isLit) {
      mat.emissive.copy(HEADLIGHT_EMISSIVE);
      mat.emissiveIntensity = 1.4 + effective * 2.8;
    } else {
      mat.emissive.copy(BLACK_COLOR);
      mat.emissiveIntensity = 0;
    }
    const showMesh = !hideMeshWhenOff || isLit || isBroken;
    for (let i = 0; i < meshes.length; i += 1) {
      meshes[i].visible = showMesh;
    }
    haloMat.opacity = effective * 0.85;
    for (let i = 0; i < halos.length; i += 1) {
      halos[i].visible = isLit;
    }
  };

  const applyAll = (): void => {
    const f = Math.max(0, Math.min(1, baseFactor));
    if (type === 'bike' || type === 'bicycle') {
      const bikeMul = Math.max(0, Math.min(1, (leftMul + rightMul) * 0.5));
      applyHeadChannel(
        leftHeadlightMat,
        leftHeadHaloMat,
        leftHeadMeshes,
        leftHeadHalos,
        f * bikeMul,
        bikeMul,
      );
    } else {
      applyHeadChannel(
        leftHeadlightMat,
        leftHeadHaloMat,
        leftHeadMeshes,
        leftHeadHalos,
        f * leftMul,
        leftMul,
      );
      applyHeadChannel(
        rightHeadlightMat,
        rightHeadHaloMat,
        rightHeadMeshes,
        rightHeadHalos,
        f * rightMul,
        rightMul,
      );
    }

    const avgHeadEff = f * Math.max(0, Math.min(1, (leftMul + rightMul) * 0.5));
    for (let i = 0; i < nativeFrontEntries.length; i += 1) {
      const entry = nativeFrontEntries[i];
      if (avgHeadEff > 0.03) {
        entry.mat.emissive.copy(entry.baseEmissive);
        entry.mat.emissiveIntensity = 1.2 + avgHeadEff * 3.6;
      } else {
        entry.mat.emissive.copy(BLACK_COLOR);
        entry.mat.emissiveIntensity = 0;
      }
    }

    const tailBase = isBraking ? Math.max(f, 0.92) : f;
    const brakeBoost = isBraking ? 1.32 : 1.0;
    const tailEff = tailBase * tailMul;
    const tailLit = tailEff > 0.03;
    if (tailLit) {
      taillightMat.emissive.copy(TAILLIGHT_EMISSIVE);
      taillightMat.emissiveIntensity = (1.2 + tailEff * 2.4) * brakeBoost;
    } else {
      taillightMat.emissive.copy(BLACK_COLOR);
      taillightMat.emissiveIntensity = 0;
    }
    const showTailMesh = !hideMeshWhenOff || tailLit;
    for (let i = 0; i < tailMeshes.length; i += 1) {
      tailMeshes[i].visible = showTailMesh;
    }
    tailHaloMat.opacity = Math.min(0.95, tailEff * (isBraking ? 0.88 : 0.72));
    for (let i = 0; i < tailHalos.length; i += 1) {
      tailHalos[i].visible = tailLit;
    }

    for (let i = 0; i < nativeRearEntries.length; i += 1) {
      const entry = nativeRearEntries[i];
      if (tailLit) {
        entry.mat.emissive.copy(entry.baseEmissive);
        entry.mat.emissiveIntensity =
          (entry.isReflector ? 0.45 + tailEff * 1.4 : 1.15 + tailEff * 2.85) *
          brakeBoost;
      } else {
        entry.mat.emissive.copy(BLACK_COLOR);
        entry.mat.emissiveIntensity = 0;
      }
    }
  };

  const setIntensity = (factor: number): void => {
    const clamped = Math.max(0, Math.min(1, factor));
    if (Math.abs(clamped - baseFactor) < 0.005) return;
    baseFactor = clamped;
    applyAll();
  };

  const setDamageMultipliers = (
    nextLeftHeadMul: number,
    nextRightHeadMul: number,
    nextTailMul: number,
  ): void => {
    const nl = Math.max(0, Math.min(1, nextLeftHeadMul));
    const nr = Math.max(0, Math.min(1, nextRightHeadMul));
    const nt = Math.max(0, Math.min(1, nextTailMul));
    if (
      Math.abs(nl - leftMul) < 0.01 &&
      Math.abs(nr - rightMul) < 0.01 &&
      Math.abs(nt - tailMul) < 0.01
    ) {
      return;
    }
    leftMul = nl;
    rightMul = nr;
    tailMul = nt;
    applyAll();
  };

  const setBraking = (braking: boolean): void => {
    if (isBraking === braking) return;
    isBraking = braking;
    applyAll();
  };

  const dispose = (): void => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
    geometries.length = 0;
    materials.length = 0;
    textures.length = 0;
    leftHeadMeshes.length = 0;
    rightHeadMeshes.length = 0;
    tailMeshes.length = 0;
    leftHeadHalos.length = 0;
    rightHeadHalos.length = 0;
    tailHalos.length = 0;
    nativeFrontEntries.length = 0;
    nativeRearEntries.length = 0;
    managedNativeMaterials.clear();
  };

  setIntensity(0);

  return {
    group,
    managedNativeMaterials,
    setIntensity,
    setDamageMultipliers,
    setBraking,
    dispose,
  };
}
