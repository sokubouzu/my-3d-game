import * as THREE from 'three';
import { createRadialGlowTexture } from './streetLights';

export interface ParkFountainHandle {
  group: THREE.Group;
  center: { x: number; z: number };
  update: (dt: number, rainAmount?: number) => void;
  setNightFactor: (factor: number) => void;
  dispose: () => void;
}

interface SplashParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  kind: 0 | 1 | 2; // 0 = 中央水柱頂部しぶき, 1 = ボウル越流ミスト, 2 = 水面着水跳ね返り
}

const PARTICLE_COUNT = 160;
const GRAVITY = -9.4;

const WATER_DAY_COLOR = new THREE.Color(0x1f6e86);
const WATER_NIGHT_COLOR = new THREE.Color(0x12475f);
const WATER_EMISSIVE_NIGHT = new THREE.Color(0x1da8dc);
const STREAM_DAY_COLOR = new THREE.Color(0xdcf4ff);
const STREAM_NIGHT_COLOR = new THREE.Color(0x74e5ff);
const PARTICLE_DAY_COLOR = new THREE.Color(0xeaf8ff);
const PARTICLE_NIGHT_COLOR = new THREE.Color(0x88ebff);
const LAMP_UNLIT_COLOR = new THREE.Color(0x28414a);
const LAMP_EMISSIVE_NIGHT = new THREE.Color(0x4be6ff);
const UNLIT_BLACK = new THREE.Color(0x000000);

/**
 * PHASE 5-F1: さくら中央公園のリアル多段石造噴水＆水面・流水・水しぶき・夜間水中ライトアップシステム。
 *
 * - 既存 GLB（aqua_park.glb / ocean_wave.glb）検査の結果、容量過大・不適合と判断し、
 *   M1 iPad Air (8GB) 60FPS 維持のため全メッシュ castShadow = false、テクスチャ最大 512px、
 *   粒子は固定長プール（160粒・1 Draw Call・ゼロアロケーション）で構築。
 * - 石造多段ボウル（LatheGeometry + 縁のモールディング + 外周装飾ピラスター InstancedMesh）と
 *   512px 石質 PBR テクスチャ（乾いた石材 + 水際/内壁の濡れた光沢石材 + 水底モザイク石床）。
 * - 水面は MeshPhysicalMaterial（clearcoat + IOR 1.333 + 環境マップ鏡面反射 + 2層反対方向 UV スクロール法線マップ
 *   + 半透明による水底の透け感 + 水底コースティクス揺らぎ + 着水波紋リング）。
 * - 中央水柱・上段/中段ボウル越流・外周内向きアーチ水流（2 Draw Call 結合メッシュ）＋
 *   動的 CanvasTexture 水しぶきパーティクル ＋ 夜間水中ライトアップ（昼夜切替連動・軽量 PointLight 1基）。
 */
export function buildParkFountain(
  parent: THREE.Group,
  centerX: number,
  centerZ: number,
  maxAnisotropy: number,
): ParkFountainHandle {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const group = new THREE.Group();
  group.name = 'SakuraParkRealisticFountain';
  group.position.set(centerX, 0, centerZ);
  parent.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // =========================================================================
  // 1. 512px 石質 PBR テクスチャセット（乾石・濡れ石で共有し VRAM を極小化）
  // =========================================================================
  const stoneSet = createCarvedStonePbrTextures(aniso);
  trackTex(stoneSet.colorMap);
  trackTex(stoneSet.normalMap);
  trackTex(stoneSet.roughnessMap);

  const basinFloorTex = trackTex(createBasinFloorTexture(aniso));
  const waterNormalA = trackTex(createSeamlessWaterNormalTexture(512, aniso, 1));
  const waterNormalB = trackTex(createSeamlessWaterNormalTexture(512, aniso, 2));
  const streamTex = trackTex(createWaterStreamTexture(aniso));
  const rippleRingTex = trackTex(createSplashRippleRingTexture(aniso));
  const causticTex = trackTex(createUnderwaterCausticTexture(aniso));
  const dropletTex = trackTex(createWaterDropletParticleTexture());
  const underwaterGlowTex = trackTex(
    createRadialGlowTexture(
      128,
      'rgba(145, 245, 255, 0.95)',
      'rgba(45, 200, 245, 0.45)',
      'rgba(10, 120, 190, 0.0)',
    ),
  );

  // 乾いた切り出し花崗岩／石灰岩マテリアル（外周壁・台座）
  const dryStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8d3c9,
      map: stoneSet.colorMap,
      normalMap: stoneSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: stoneSet.roughnessMap,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.95,
    }),
  );

  // 濡れた石材マテリアル（内壁・ボウル内面・縁の水濡れ・中央支柱 — 低粗さ＆高環境反射）
  const wetStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8d959b,
      map: stoneSet.colorMap,
      normalMap: stoneSet.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: stoneSet.roughnessMap,
      roughness: 0.24,
      metalness: 0.09,
      envMapIntensity: 1.45,
    }),
  );

  // 水底モザイク石床（半透明水面の奥にうっすら透けて見える底面）
  const basinFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x628c99,
      map: basinFloorTex,
      normalMap: stoneSet.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.35,
      metalness: 0.08,
      emissive: UNLIT_BLACK.clone(),
      emissiveIntensity: 0,
    }),
  );

  // 青銅ブロンズ製ノズル・吐水口・水中灯具フレーム
  const bronzeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b5e54,
      roughness: 0.32,
      metalness: 0.76,
      envMapIntensity: 1.3,
    }),
  );

  // =========================================================================
  // 2. 石造りの多段ボウル＆縁のモールディング造形（LatheGeometry + InstancedMesh）
  // =========================================================================
  // 2-A. 外周石造水盤（段付き台座 → くびれモールディング → 外壁 → 丸縁コーピング → 空洞内壁）
  const outerBasinProfile: THREE.Vector2[] = [
    new THREE.Vector2(2.98, 0.0),
    new THREE.Vector2(2.98, 0.09),
    new THREE.Vector2(2.88, 0.13),
    new THREE.Vector2(2.82, 0.18),
    new THREE.Vector2(2.74, 0.22),
    new THREE.Vector2(2.74, 0.48),
    new THREE.Vector2(2.84, 0.52),
    new THREE.Vector2(2.92, 0.56),
    new THREE.Vector2(2.93, 0.62),
    new THREE.Vector2(2.88, 0.66),
    new THREE.Vector2(2.44, 0.66),
    new THREE.Vector2(2.38, 0.62),
    new THREE.Vector2(2.38, 0.55),
  ];
  const outerBasinGeo = trackGeo(new THREE.LatheGeometry(outerBasinProfile, 36));
  scaleLatheUvs(outerBasinGeo, 6.0, 1.4);
  const outerBasinMesh = new THREE.Mesh(outerBasinGeo, dryStoneMat);
  outerBasinMesh.castShadow = false;
  outerBasinMesh.receiveShadow = true;
  group.add(outerBasinMesh);

  // 外周水盤の濡れた内縁＆水中内壁（水際が黒っぽく濡れて光る表現）
  const wetInnerWallProfile: THREE.Vector2[] = [
    new THREE.Vector2(2.46, 0.662),
    new THREE.Vector2(2.375, 0.618),
    new THREE.Vector2(2.375, 0.14),
    new THREE.Vector2(2.26, 0.14),
  ];
  const wetInnerWallGeo = trackGeo(new THREE.LatheGeometry(wetInnerWallProfile, 36));
  scaleLatheUvs(wetInnerWallGeo, 5.0, 1.0);
  const wetInnerWallMesh = new THREE.Mesh(wetInnerWallGeo, wetStoneMat);
  wetInnerWallMesh.castShadow = false;
  wetInnerWallMesh.receiveShadow = true;
  group.add(wetInnerWallMesh);

  // 水底（Y = 0.145m、半透明水面の奥に透ける石タイル底）
  const basinFloorGeo = trackGeo(new THREE.CircleGeometry(2.38, 36));
  basinFloorGeo.rotateX(-Math.PI / 2);
  const basinFloorMesh = new THREE.Mesh(basinFloorGeo, basinFloorMat);
  basinFloorMesh.position.y = 0.145;
  basinFloorMesh.castShadow = false;
  basinFloorMesh.receiveShadow = true;
  group.add(basinFloorMesh);

  // 外周の彫刻石ピラスター（8基・1 Draw Call InstancedMesh）
  const pilasterGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.44, 0.18));
  const pilasterInst = new THREE.InstancedMesh(pilasterGeo, dryStoneMat, 8);
  pilasterInst.castShadow = false;
  pilasterInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 2.79, 0.34, Math.sin(a) * 2.79);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pilasterInst.setMatrixAt(i, dummy.matrix);
  }
  pilasterInst.instanceMatrix.needsUpdate = true;
  group.add(pilasterInst);

  // 2-B. 中央下部台座＋優雅な曲線バラスター柱＋中段石造ボウル（濡れた石質）
  const lowerTierProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.84, 0.14),
    new THREE.Vector2(0.84, 0.24),
    new THREE.Vector2(0.72, 0.32),
    new THREE.Vector2(0.62, 0.44),
    new THREE.Vector2(0.54, 0.56),
    new THREE.Vector2(0.46, 0.68),
    new THREE.Vector2(0.36, 0.88),
    new THREE.Vector2(0.32, 1.06),
    new THREE.Vector2(0.38, 1.24),
    new THREE.Vector2(0.56, 1.36),
    new THREE.Vector2(0.92, 1.46),
    new THREE.Vector2(1.22, 1.56),
    new THREE.Vector2(1.31, 1.63),
    new THREE.Vector2(1.31, 1.69),
    new THREE.Vector2(1.24, 1.71),
    new THREE.Vector2(1.18, 1.67),
    new THREE.Vector2(1.12, 1.55),
    new THREE.Vector2(0.76, 1.46),
    new THREE.Vector2(0.38, 1.44),
  ];
  const lowerTierGeo = trackGeo(new THREE.LatheGeometry(lowerTierProfile, 32));
  scaleLatheUvs(lowerTierGeo, 3.0, 2.0);
  const lowerTierMesh = new THREE.Mesh(lowerTierGeo, wetStoneMat);
  lowerTierMesh.castShadow = false;
  lowerTierMesh.receiveShadow = true;
  group.add(lowerTierMesh);

  // 2-C. 上段バラスター柱＋上段石造ボウル
  const upperTierProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.38, 1.44),
    new THREE.Vector2(0.34, 1.64),
    new THREE.Vector2(0.24, 1.84),
    new THREE.Vector2(0.21, 2.02),
    new THREE.Vector2(0.26, 2.15),
    new THREE.Vector2(0.42, 2.24),
    new THREE.Vector2(0.64, 2.33),
    new THREE.Vector2(0.71, 2.40),
    new THREE.Vector2(0.71, 2.45),
    new THREE.Vector2(0.65, 2.465),
    new THREE.Vector2(0.60, 2.43),
    new THREE.Vector2(0.54, 2.33),
    new THREE.Vector2(0.26, 2.28),
    new THREE.Vector2(0.18, 2.28),
  ];
  const upperTierGeo = trackGeo(new THREE.LatheGeometry(upperTierProfile, 28));
  scaleLatheUvs(upperTierGeo, 2.2, 1.6);
  const upperTierMesh = new THREE.Mesh(upperTierGeo, wetStoneMat);
  upperTierMesh.castShadow = false;
  upperTierMesh.receiveShadow = true;
  group.add(upperTierMesh);

  // 2-D. 頂部フィニアル（蓮蕾造形）＆青銅マルチジェットノズル
  const finialProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.19, 2.28),
    new THREE.Vector2(0.22, 2.38),
    new THREE.Vector2(0.17, 2.48),
    new THREE.Vector2(0.11, 2.58),
    new THREE.Vector2(0.14, 2.64),
    new THREE.Vector2(0.08, 2.71),
    new THREE.Vector2(0.035, 2.75),
    new THREE.Vector2(0.0, 2.75),
  ];
  const finialGeo = trackGeo(new THREE.LatheGeometry(finialProfile, 18));
  const finialMesh = new THREE.Mesh(finialGeo, bronzeMat);
  finialMesh.castShadow = false;
  finialMesh.receiveShadow = true;
  group.add(finialMesh);

  // 外周縁の小型青銅アクセントノズル（8基・InstancedMesh 1DC）
  const rimSpoutGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.042, 0.14, 8));
  const rimSpoutInst = new THREE.InstancedMesh(rimSpoutGeo, bronzeMat, 8);
  rimSpoutInst.castShadow = false;
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    dummy.position.set(Math.cos(a) * 2.34, 0.62, Math.sin(a) * 2.34);
    dummy.rotation.set(0, -a, 0.62);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rimSpoutInst.setMatrixAt(i, dummy.matrix);
  }
  rimSpoutInst.instanceMatrix.needsUpdate = true;
  group.add(rimSpoutInst);

  // =========================================================================
  // 3. リアルな水面マテリアル（2層UVスクロール動的法線＋半透明＋鏡面反射＋水底コースティクス）
  // =========================================================================
  const waterSurfaceMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: WATER_DAY_COLOR.clone(),
      emissive: UNLIT_BLACK.clone(),
      emissiveIntensity: 0,
      roughness: 0.06,
      metalness: 0.1,
      ior: 1.333,
      reflectivity: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.85,
      normalMap: waterNormalA,
      normalScale: new THREE.Vector2(0.46, 0.46),
      clearcoatNormalMap: waterNormalB,
      clearcoatNormalScale: new THREE.Vector2(0.38, 0.38),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );

  // 主水盤水面 (Y = 0.545m, 半径 2.38m)
  const mainWaterGeo = trackGeo(new THREE.CircleGeometry(2.38, 36));
  mainWaterGeo.rotateX(-Math.PI / 2);
  const mainWaterMesh = new THREE.Mesh(mainWaterGeo, waterSurfaceMat);
  mainWaterMesh.position.y = 0.545;
  mainWaterMesh.renderOrder = 2;
  mainWaterMesh.castShadow = false;
  mainWaterMesh.receiveShadow = true;
  group.add(mainWaterMesh);

  // 中段ボウル水面 (Y = 1.64m, 半径 1.19m)
  const midWaterGeo = trackGeo(new THREE.CircleGeometry(1.19, 28));
  midWaterGeo.rotateX(-Math.PI / 2);
  const midWaterMesh = new THREE.Mesh(midWaterGeo, waterSurfaceMat);
  midWaterMesh.position.y = 1.64;
  midWaterMesh.renderOrder = 2;
  midWaterMesh.castShadow = false;
  group.add(midWaterMesh);

  // 上段ボウル水面 (Y = 2.415m, 半径 0.61m)
  const topWaterGeo = trackGeo(new THREE.CircleGeometry(0.61, 22));
  topWaterGeo.rotateX(-Math.PI / 2);
  const topWaterMesh = new THREE.Mesh(topWaterGeo, waterSurfaceMat);
  topWaterMesh.position.y = 2.415;
  topWaterMesh.renderOrder = 2;
  topWaterMesh.castShadow = false;
  group.add(topWaterMesh);

  // 水底コースティクス揺らぎオーバーレイ（水底直上 Y = 0.156m）
  const causticMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: causticTex,
      color: 0x8ae6ff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const causticGeo = trackGeo(new THREE.CircleGeometry(2.32, 32));
  causticGeo.rotateX(-Math.PI / 2);
  const causticMesh = new THREE.Mesh(causticGeo, causticMat);
  causticMesh.position.y = 0.156;
  causticMesh.renderOrder = 1;
  group.add(causticMesh);

  // 水面着水リング（中段越流・外周ジェット着水点の白い泡＆波紋、Y = 0.552m）
  const rippleRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: rippleRingTex,
      color: 0xdff6ff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
  );
  const rippleRingGeo = trackGeo(new THREE.RingGeometry(0.95, 2.18, 36));
  rippleRingGeo.rotateX(-Math.PI / 2);
  const rippleRingMesh = new THREE.Mesh(rippleRingGeo, rippleRingMat);
  rippleRingMesh.position.y = 0.552;
  rippleRingMesh.renderOrder = 3;
  group.add(rippleRingMesh);

  // =========================================================================
  // 4. 弧を描いて落ちる水柱・越流水流メッシュ（結合 2 Draw Call・UVスクロール）
  // =========================================================================
  const waterStreamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: STREAM_DAY_COLOR.clone(),
      map: streamTex,
      emissive: UNLIT_BLACK.clone(),
      emissiveIntensity: 0,
      roughness: 0.14,
      metalness: 0.06,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // 4-A. 中央水柱プルーム（頂部ノズル Y=2.70 基点 -> 頂点 Y=3.74 へ勢いよく噴き上がる細長水柱）
  const plumeProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.048, 0.0),
    new THREE.Vector2(0.056, 0.32),
    new THREE.Vector2(0.072, 0.66),
    new THREE.Vector2(0.115, 0.90),
    new THREE.Vector2(0.035, 1.04),
  ];
  const plumeGeo = trackGeo(new THREE.LatheGeometry(plumeProfile, 14));
  scaleLatheUvs(plumeGeo, 2.0, 2.2);
  const plumeMesh = new THREE.Mesh(plumeGeo, waterStreamMat);
  plumeMesh.position.y = 2.70;
  plumeMesh.renderOrder = 4;
  plumeMesh.castShadow = false;
  group.add(plumeMesh);

  // 4-B. 上段→中段(8本)・中段→主水盤(12本)・外周ノズル→中央向きアーチ(8本)の全28本水流を1ジオメトリへ統合
  const mergedArcsGeo = trackGeo(buildMergedFountainArcsGeometry());
  const mergedArcsMesh = new THREE.Mesh(mergedArcsGeo, waterStreamMat);
  mergedArcsMesh.renderOrder = 4;
  mergedArcsMesh.castShadow = false;
  group.add(mergedArcsMesh);

  // =========================================================================
  // 5. 水しぶきパーティクル（動的 CanvasTexture・固定長160粒プール・1 Draw Call）
  // =========================================================================
  const particles: SplashParticle[] = [];
  const particlePositions = new Float32Array(PARTICLE_COUNT * 3);
  const particleGeo = trackGeo(new THREE.BufferGeometry());
  const particlePosAttr = new THREE.BufferAttribute(particlePositions, 3);
  particlePosAttr.setUsage(THREE.DynamicDrawUsage);
  particleGeo.setAttribute('position', particlePosAttr);

  const particleMat = trackMat(
    new THREE.PointsMaterial({
      map: dropletTex,
      color: PARTICLE_DAY_COLOR.clone(),
      size: 0.24,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    }),
  );
  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  particlePoints.renderOrder = 5;
  group.add(particlePoints);

  let rngSeed = 0x2f6e2b1d;
  const rand = (): number => {
    rngSeed = (Math.imul(rngSeed, 1664525) + 1013904223) >>> 0;
    return rngSeed / 0xffffffff;
  };

  const resetParticle = (p: SplashParticle, randomInitialAge: boolean): void => {
    const a = rand() * Math.PI * 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);

    if (p.kind === 0) {
      // 中央水柱から放射状に弧を描いて舞い落ちる水滴
      p.x = cosA * (0.02 + rand() * 0.04);
      p.y = 2.74 + rand() * 0.14;
      p.z = sinA * (0.02 + rand() * 0.04);
      const radialSpeed = 0.28 + rand() * 0.56;
      p.vx = cosA * radialSpeed;
      p.vy = 3.55 + rand() * 1.15;
      p.vz = sinA * radialSpeed;
      p.life = 0.78 + rand() * 0.34;
    } else if (p.kind === 1) {
      // 上段・中段ボウル縁からこぼれ落ちる細かなミスト水滴
      const isUpper = rand() < 0.4;
      const r = isUpper ? 0.68 : 1.28;
      p.x = cosA * r;
      p.y = isUpper ? 2.41 : 1.65;
      p.z = sinA * r;
      const outSpeed = (isUpper ? 0.62 : 0.85) + rand() * 0.34;
      p.vx = cosA * outSpeed;
      p.vy = 0.22 + rand() * 0.32;
      p.vz = sinA * outSpeed;
      p.life = 0.44 + rand() * 0.24;
    } else {
      // 主水盤の着水リングから弾ける細かい水しぶき
      const r = 1.48 + rand() * 0.46;
      p.x = cosA * r;
      p.y = 0.55;
      p.z = sinA * r;
      const sprayOut = (rand() - 0.5) * 0.65;
      p.vx = cosA * sprayOut + (rand() - 0.5) * 0.25;
      p.vy = 1.05 + rand() * 0.95;
      p.vz = sinA * sprayOut + (rand() - 0.5) * 0.25;
      p.life = 0.28 + rand() * 0.22;
    }

    p.age = randomInitialAge ? rand() * p.life : 0;
    if (p.age > 0) {
      p.x += p.vx * p.age;
      p.y += p.vy * p.age + 0.5 * GRAVITY * p.age * p.age;
      p.z += p.vz * p.age;
      p.vy += GRAVITY * p.age;
      if (p.y < 0.54) p.y = 0.54;
    }
  };

  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    const kind: 0 | 1 | 2 = i < 64 ? 0 : i < 112 ? 1 : 2;
    const p: SplashParticle = {
      x: 0,
      y: 0.6,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 1,
      kind,
    };
    resetParticle(p, true);
    particles.push(p);
    particlePositions[i * 3] = p.x;
    particlePositions[i * 3 + 1] = p.y;
    particlePositions[i * 3 + 2] = p.z;
  }
  particlePosAttr.needsUpdate = true;

  // =========================================================================
  // 6. 夜間水中ライトアップ（6灯水中スポット筐体＋ハロー＋軽量 PointLight 1基・castShadow=false）
  // =========================================================================
  const lampLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: LAMP_UNLIT_COLOR.clone(),
      emissive: UNLIT_BLACK.clone(),
      emissiveIntensity: 0,
      roughness: 0.16,
      metalness: 0.1,
    }),
  );
  const lampHousingGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.1, 0.08, 10));
  const lampLensGeo = trackGeo(new THREE.CircleGeometry(0.072, 10));
  lampLensGeo.rotateX(-Math.PI / 2);

  const lampHousingInst = new THREE.InstancedMesh(lampHousingGeo, bronzeMat, 6);
  const lampLensInst = new THREE.InstancedMesh(lampLensGeo, lampLensMat, 6);
  lampHousingInst.castShadow = false;
  lampLensInst.castShadow = false;

  const underwaterGlowMat = trackMat(
    new THREE.SpriteMaterial({
      map: underwaterGlowTex,
      color: 0x45e2ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    }),
  );
  const underwaterGlowSprites: THREE.Sprite[] = [];

  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const lx = Math.cos(a) * 1.12;
    const lz = Math.sin(a) * 1.12;

    dummy.position.set(lx, 0.2, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampHousingInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 0.242, lz);
    dummy.updateMatrix();
    lampLensInst.setMatrixAt(i, dummy.matrix);

    const glow = new THREE.Sprite(underwaterGlowMat);
    glow.position.set(lx, 0.56, lz);
    glow.scale.set(1.35, 1.35, 1);
    glow.visible = false;
    glow.renderOrder = 3;
    group.add(glow);
    underwaterGlowSprites.push(glow);
  }
  lampHousingInst.instanceMatrix.needsUpdate = true;
  lampLensInst.instanceMatrix.needsUpdate = true;
  group.add(lampHousingInst, lampLensInst);

  // 中央上向きの水中ライトアップ代表光源（1基のみ・castShadow = false・昼は強度0）
  const fountainUnderwaterLight = new THREE.PointLight(0x3ad8ff, 0, 16, 1.55);
  fountainUnderwaterLight.position.set(0, 1.05, 0);
  fountainUnderwaterLight.castShadow = false;
  group.add(fountainUnderwaterLight);

  // =========================================================================
  // 7. 毎フレーム更新（UVスクロール波紋・水流・しぶきプール・夜間揺らぎ）
  // =========================================================================
  let animClock = 0;
  let currentNightFactor = 0;
  let lastNightFactor = -1;

  const setNightFactor = (factor: number): void => {
    const clamped = Math.max(0, Math.min(1, factor));
    currentNightFactor = clamped;
    if (Math.abs(clamped - lastNightFactor) < 0.004) return;
    lastNightFactor = clamped;

    const isLit = clamped > 0.03;

    waterSurfaceMat.color.copy(WATER_DAY_COLOR).lerp(WATER_NIGHT_COLOR, clamped * 0.7);
    waterStreamMat.color.copy(STREAM_DAY_COLOR).lerp(STREAM_NIGHT_COLOR, clamped * 0.75);
    particleMat.color.copy(PARTICLE_DAY_COLOR).lerp(PARTICLE_NIGHT_COLOR, clamped * 0.8);

    if (isLit) {
      waterSurfaceMat.emissive.copy(WATER_EMISSIVE_NIGHT);
      waterSurfaceMat.emissiveIntensity = clamped * 0.38;
      waterStreamMat.emissive.copy(WATER_EMISSIVE_NIGHT);
      waterStreamMat.emissiveIntensity = clamped * 0.58;
      basinFloorMat.emissive.copy(WATER_EMISSIVE_NIGHT);
      basinFloorMat.emissiveIntensity = clamped * 0.42;
      lampLensMat.emissive.copy(LAMP_EMISSIVE_NIGHT);
      lampLensMat.emissiveIntensity = clamped * 2.4;
      causticMat.opacity = 0.22 + clamped * 0.28;
    } else {
      waterSurfaceMat.emissive.copy(UNLIT_BLACK);
      waterSurfaceMat.emissiveIntensity = 0;
      waterStreamMat.emissive.copy(UNLIT_BLACK);
      waterStreamMat.emissiveIntensity = 0;
      basinFloorMat.emissive.copy(UNLIT_BLACK);
      basinFloorMat.emissiveIntensity = 0;
      lampLensMat.emissive.copy(UNLIT_BLACK);
      lampLensMat.emissiveIntensity = 0;
      causticMat.opacity = 0.22;
    }

    underwaterGlowMat.opacity = clamped * 0.52;
    for (let i = 0; i < underwaterGlowSprites.length; i += 1) {
      underwaterGlowSprites[i].visible = isLit;
    }
    fountainUnderwaterLight.intensity = clamped * 22;
  };

  setNightFactor(0);

  const update = (dt: number, rainAmount = 0): void => {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    animClock += clampedDt;

    // 1. 2層反対方向 UV スクロール動的法線マップ（自然な波紋干渉）
    const speedMul = 1 + rainAmount * 0.45;
    waterNormalA.offset.x = (waterNormalA.offset.x + clampedDt * 0.095 * speedMul) % 1;
    waterNormalA.offset.y = (waterNormalA.offset.y + clampedDt * 0.068 * speedMul) % 1;
    waterNormalB.offset.x = (waterNormalB.offset.x - clampedDt * 0.072 * speedMul + 1) % 1;
    waterNormalB.offset.y = (waterNormalB.offset.y + clampedDt * 0.112 * speedMul) % 1;

    // 雨天時は波紋法線コントラストをわずかに強める
    const normalStr = 0.44 + rainAmount * 0.18;
    waterSurfaceMat.normalScale.set(normalStr, normalStr);
    waterSurfaceMat.clearcoatNormalScale.set(normalStr * 0.84, normalStr * 0.84);

    // 2. 落ちる水流テクスチャの高速スクロール & 着水リング・水底コースティクスの揺らぎ
    streamTex.offset.y = (streamTex.offset.y - clampedDt * 1.85 + 1) % 1;
    causticTex.offset.x = (causticTex.offset.x + clampedDt * 0.055) % 1;
    causticTex.offset.y = (causticTex.offset.y - clampedDt * 0.042 + 1) % 1;

    rippleRingMesh.rotation.y += clampedDt * 0.16;
    const rippleBreath = 1 + Math.sin(animClock * 3.4) * 0.018;
    rippleRingMesh.scale.set(rippleBreath, 1, rippleBreath);
    rippleRingMat.opacity = 0.44 + 0.1 * Math.sin(animClock * 4.2) + rainAmount * 0.08;

    // 3. 中央水柱のわずかな脈動（生きている水圧感）
    const plumePulse = 0.96 + 0.05 * Math.sin(animClock * 6.8) + 0.025 * Math.sin(animClock * 11.3);
    plumeMesh.scale.set(1, plumePulse, 1);

    // 夜間の水中ライトアップに柔らかな水面反射揺らぎを加える
    if (currentNightFactor > 0.03) {
      const shimmer = 0.92 + 0.08 * Math.sin(animClock * 5.2);
      fountainUnderwaterLight.intensity = currentNightFactor * 22 * shimmer;
    }

    // 4. 水しぶきパーティクル 160粒の重力軌道＆プール再利用更新（ゼロアロケーション）
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const p = particles[i];
      p.age += clampedDt;
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.z += p.vz * clampedDt;
      p.vy += GRAVITY * clampedDt;

      if (p.age >= p.life || p.y < 0.54) {
        resetParticle(p, false);
      }

      const base = i * 3;
      particlePositions[base] = p.x;
      particlePositions[base + 1] = p.y;
      particlePositions[base + 2] = p.z;
    }
    particlePosAttr.needsUpdate = true;
  };

  return {
    group,
    center: { x: centerX, z: centerZ },
    update,
    setNightFactor,
    dispose: () => {
      parent.remove(group);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
      underwaterGlowSprites.length = 0;
    },
  };
}

// ===========================================================================
// ジオメトリ構築ユーティリティ
// ===========================================================================

function scaleLatheUvs(geo: THREE.BufferGeometry, uScale: number, vScale: number): void {
  const uv = geo.getAttribute('uv');
  if (!uv) return;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  }
  uv.needsUpdate = true;
}

/**
 * 噴水の全28本の放物線水流（上段→中段 8本・中段→水盤 12本・外周縁→内側アーチ 8本）を
 * 単一 BufferGeometry（1 Draw Call）へ統合生成する。
 */
function buildMergedFountainArcsGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addParabolicStream = (
    angle: number,
    r0: number,
    y0: number,
    r1: number,
    y1: number,
    arcLift: number,
    width0: number,
    width1: number,
    segments: number,
  ): void => {
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    // 接線（横幅）ベクトル
    const tx = -sinA;
    const tz = cosA;

    const baseVertex = positions.length / 3;

    // 十字交差の2枚リボンでどの角度から見ても細い板に見えない立体水流にする
    for (let pass = 0; pass < 2; pass += 1) {
      const passStart = baseVertex + pass * (segments + 1) * 2;
      for (let s = 0; s <= segments; s += 1) {
        const t = s / segments;
        const r = r0 + (r1 - r0) * t;
        // 放物線（上向きアーチまたは自由落下カーブ）
        const y =
          y0 * (1 - t) + y1 * t + arcLift * 4 * t * (1 - t);
        const cx = cosA * r;
        const cz = sinA * r;
        const halfW = (width0 + (width1 - width0) * t) * 0.5;

        let ox: number;
        let oy: number;
        let oz: number;
        let nx: number;
        let ny: number;
        let nz: number;
        if (pass === 0) {
          ox = tx * halfW;
          oy = 0;
          oz = tz * halfW;
          nx = cosA;
          ny = 0.35;
          nz = sinA;
        } else {
          // 2枚目は径方向にわずかに厚みを持たせて斜め視線でも立体感を維持
          ox = cosA * halfW * 0.65;
          oy = halfW * 0.45;
          oz = sinA * halfW * 0.65;
          nx = tx;
          ny = 0.25;
          nz = tz;
        }
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;

        positions.push(cx - ox, y - oy, cz - oz);
        normals.push(nx, ny, nz);
        uvs.push(0, t * 2.0);

        positions.push(cx + ox, y + oy, cz + oz);
        normals.push(nx, ny, nz);
        uvs.push(1, t * 2.0);
      }

      for (let s = 0; s < segments; s += 1) {
        const a = passStart + s * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }
  };

  // 1. 上段ボウル縁 (r=0.68, y=2.42) -> 中段ボウル水面 (r=1.02, y=1.63) へ落ちる8本
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    addParabolicStream(a, 0.68, 2.42, 1.03, 1.63, 0.14, 0.065, 0.11, 8);
  }

  // 2. 中段ボウル縁 (r=1.28, y=1.66) -> 主水盤水面 (r=1.84, y=0.54) へ弧を描いて落ちる12本
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    addParabolicStream(a, 1.28, 1.66, 1.84, 0.54, 0.22, 0.08, 0.15, 10);
  }

  // 3. 外周縁の8基の青銅ノズルから中央へ弧を描くアクセントジェット (r=2.32 -> 1.50, 頂点 y=1.28)
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    addParabolicStream(a, 2.32, 0.64, 1.50, 0.54, 0.68, 0.042, 0.085, 10);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

// ===========================================================================
// 512px 以下プロシージャル PBR テクスチャ群（石材・水底・動的法線マップ・水流・しぶき）
// ===========================================================================

function createCarvedStonePbrTextures(maxAniso: number): {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;

  const heightField = new Float32Array(size * size);
  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const nImg = nCtx.createImageData(size, size);

  const hash2 = (x: number, y: number): number => {
    const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return h - Math.floor(h);
  };

  // タイル可能な周期値ノイズ
  const smoothNoise = (u: number, v: number, period: number): number => {
    const gx = u * period;
    const gy = v * period;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const ix0 = ((x0 % period) + period) % period;
    const iy0 = ((y0 % period) + period) % period;
    const ix1 = (ix0 + 1) % period;
    const iy1 = (iy0 + 1) % period;
    const a = hash2(ix0, iy0);
    const b = hash2(ix1, iy0);
    const c = hash2(ix0, iy1);
    const d = hash2(ix1, iy1);
    return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
  };

  const rows = 4;
  const cols = 4;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const rowF = v * rows;
    const rowIdx = Math.floor(rowF);
    const rowFrac = rowF - rowIdx;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const stagger = (rowIdx % 2) * 0.5;
      const colF = (u * cols + stagger) % cols;
      const colIdx = Math.floor(colF);
      const colFrac = colF - colIdx;

      // 切り石ブロックごとの微妙な色調差
      const blockTone = (hash2(colIdx + 17, rowIdx + 31) - 0.5) * 18;

      // 目地溝（面取り付き）
      const distEdgeY = Math.min(rowFrac, 1 - rowFrac);
      const distEdgeX = Math.min(colFrac, 1 - colFrac);
      const grooveY = distEdgeY < 0.04 ? (0.04 - distEdgeY) / 0.04 : 0;
      const grooveX = distEdgeX < 0.025 ? (0.025 - distEdgeX) / 0.025 : 0;
      const groove = Math.max(grooveY, grooveX);

      // 花崗岩の多層結晶粒＆風化シミ
      const n1 = smoothNoise(u, v, 8);
      const n2 = smoothNoise(u, v, 24);
      const n3 = smoothNoise(u, v, 64);
      const speckle = hash2(x, y);
      const crystal = (n1 * 0.45 + n2 * 0.35 + n3 * 0.2 - 0.5) * 28;
      const mica = speckle > 0.92 ? 14 : speckle < 0.09 ? -18 : 0;
      // 下部にわずかな水垢・湿り風化グラデーション
      const dampStain = (1 - Math.abs(v - 0.5) * 2) * (n1 - 0.48) * 16;

      const baseR = 198 + blockTone + crystal + mica + dampStain - groove * 48;
      const baseG = 194 + blockTone + crystal + mica + dampStain - groove * 46;
      const baseB = 185 + blockTone * 0.9 + crystal + mica + dampStain * 0.8 - groove * 42;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.max(60, Math.min(242, Math.round(baseR)));
      cImg.data[idx + 1] = Math.max(60, Math.min(240, Math.round(baseG)));
      cImg.data[idx + 2] = Math.max(58, Math.min(234, Math.round(baseB)));
      cImg.data[idx + 3] = 255;

      const roughVal = Math.max(
        130,
        Math.min(248, Math.round(202 + (n2 - 0.5) * 34 + groove * 38 - (speckle > 0.9 ? 28 : 0))),
      );
      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;

      heightField[y * size + x] =
        n1 * 0.25 + n2 * 0.35 + n3 * 0.25 + speckle * 0.06 - groove * 0.85;
    }
  }

  // Sobel 微分でタンジェント空間法線マップを生成
  const strength = 2.6;
  for (let y = 0; y < size; y += 1) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx =
        (heightField[ym * size + xp] + 2 * heightField[y * size + xp] + heightField[yp * size + xp]) -
        (heightField[ym * size + xm] + 2 * heightField[y * size + xm] + heightField[yp * size + xm]);
      const dy =
        (heightField[yp * size + xm] + 2 * heightField[yp * size + x] + heightField[yp * size + xp]) -
        (heightField[ym * size + xm] + 2 * heightField[ym * size + x] + heightField[ym * size + xp]);
      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = maxAniso;

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAniso;

  return { colorMap, normalMap, roughnessMap };
}

/**
 * 水盤底面の放射状石タイル＆自然な水深陰影テクスチャ（512px）
 */
function createBasinFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const grad = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.5);
  grad.addColorStop(0, '#274d5c');
  grad.addColorStop(0.45, '#346677');
  grad.addColorStop(0.82, '#4a7a88');
  grad.addColorStop(1, '#315460');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // 同心石タイル目地
  ctx.strokeStyle = 'rgba(20, 42, 50, 0.45)';
  ctx.lineWidth = 2;
  for (let r = 46; r < size * 0.49; r += 36) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 46, cy + Math.sin(a) * 46);
    ctx.lineTo(cx + Math.cos(a) * size * 0.49, cy + Math.sin(a) * size * 0.49);
    ctx.stroke();
  }

  // 自然な水底の石粒斑点
  let seed = 918273;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 650; i += 1) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 1.2 + rand() * 3.2;
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(145, 205, 218, ${0.06 + rand() * 0.1})`
        : `rgba(18, 44, 54, ${0.08 + rand() * 0.14})`;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * 完全シームレス・タイル可能な水面波紋法線マップ（512px）。
 * 整数周期の多方向正弦波干渉から厳密に微分算出するため、UV スクロール時の継ぎ目が一切生じない。
 */
export function createSeamlessWaterNormalTexture(
  size: number,
  maxAniso: number,
  variant: 1 | 2,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const waves: ReadonlyArray<[number, number, number, number]> =
    variant === 1
      ? [
          [3, 2, 0.28, 0.3],
          [-2, 4, 0.22, 1.7],
          [5, -3, 0.16, 2.8],
          [7, 6, 0.11, 0.9],
          [-6, 9, 0.08, 4.1],
          [11, -8, 0.055, 2.2],
          [-13, -10, 0.04, 5.0],
        ]
      : [
          [-3, 3, 0.25, 1.1],
          [4, 2, 0.21, 2.6],
          [-5, -4, 0.15, 0.4],
          [8, -5, 0.11, 3.8],
          [-9, 7, 0.075, 1.9],
          [12, 9, 0.05, 4.5],
          [-14, 11, 0.038, 0.7],
        ];

  const twoPi = Math.PI * 2;
  const slopeGain = 0.22;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      let dhdu = 0;
      let dhdv = 0;
      for (let w = 0; w < waves.length; w += 1) {
        const [fx, fy, amp, phase] = waves[w];
        const arg = twoPi * (fx * u + fy * v) + phase;
        const c = Math.cos(arg);
        dhdu += amp * fx * c;
        dhdv += amp * fy * c;
      }
      const nx = -dhdu * slopeGain;
      const ny = -dhdv * slopeGain;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(variant === 1 ? 2.4 : 3.2, variant === 1 ? 2.4 : 3.2);
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * 弧を描いて落ちる流水の縦筋・白泡テクスチャ（256x256、縦方向完全シームレス）
 */
function createWaterStreamTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // 端を柔らかく透かし、中央に密度の高い白泡水流筋を配置
  const hGrad = ctx.createLinearGradient(0, 0, size, 0);
  hGrad.addColorStop(0.0, 'rgba(200, 240, 255, 0.0)');
  hGrad.addColorStop(0.22, 'rgba(220, 246, 255, 0.55)');
  hGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.92)');
  hGrad.addColorStop(0.78, 'rgba(220, 246, 255, 0.55)');
  hGrad.addColorStop(1.0, 'rgba(200, 240, 255, 0.0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, size, size);

  let seed = 42019;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 85; i += 1) {
    const sx = size * (0.16 + rand() * 0.68);
    const sy = rand() * size;
    const sw = 2 + rand() * 7;
    const sh = 26 + rand() * 72;
    const alpha = 0.22 + rand() * 0.52;
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
    // 縦方向シームレスラップ描画
    ctx.fillRect(sx, sy, sw, sh);
    if (sy + sh > size) {
      ctx.fillRect(sx, sy - size, sw, sh);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * 水盤着水点の同心波紋・白い飛沫リングテクスチャ（256x256）
 */
function createSplashRippleRingTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // 同心波紋リング（外周ジェット着水 r≈1.50m と中段越流着水 r≈1.84m に一致）
  const rings: ReadonlyArray<[number, number, number]> = [
    [size * 0.30, 8, 0.42],
    [size * 0.36, 12, 0.55],
    [size * 0.42, 10, 0.48],
    [size * 0.47, 5, 0.22],
  ];
  for (const [radius, lw, alpha] of rings) {
    ctx.strokeStyle = `rgba(232, 250, 255, ${alpha})`;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 泡の粒点描
  let seed = 77315;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 240; i += 1) {
    const a = rand() * Math.PI * 2;
    const r = size * (0.28 + rand() * 0.19);
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.18 + rand() * 0.45).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, 1.2 + rand() * 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * 水底の揺らめくコースティクス（光網）テクスチャ（256x256・シームレス）
 */
function createUnderwaterCausticTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const w1 = Math.sin(twoPi * (3 * u + 2 * v));
      const w2 = Math.sin(twoPi * (-2 * u + 4 * v + 0.35));
      const w3 = Math.sin(twoPi * (5 * u - 3 * v + 0.7));
      const ridge = 1 - Math.min(1, Math.abs(w1 + w2 + w3) * 0.72);
      const glow = Math.pow(ridge, 3.2);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(145 * glow);
      img.data[idx + 1] = Math.round(235 * glow);
      img.data[idx + 2] = Math.round(255 * glow);
      img.data[idx + 3] = Math.round(255 * glow);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * 水しぶきパーティクル用ソフト水滴 CanvasTexture（64x64）
 */
export function createWaterDropletParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  const grad = ctx.createRadialGradient(c, c, 2, c, c, c);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.32, 'rgba(220, 248, 255, 0.78)');
  grad.addColorStop(0.68, 'rgba(150, 224, 248, 0.24)');
  grad.addColorStop(1.0, 'rgba(120, 210, 245, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
