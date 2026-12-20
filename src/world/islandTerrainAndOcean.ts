import * as THREE from 'three';
import type { SharedPbrTexturePack } from './sharedPbrTextures';
import type { TakeshibaOceanAtmosphereInput } from './takeshibaOceanVisuals';
import {
  ISLAND_OCEAN_MAX_WAVE_AMPLITUDE_M,
  ISLAND_TRAIL_POLYLINES,
  ISLAND_WATER_Y,
  getIslandShoreSignedDist,
  sampleIslandGroundY,
} from './islandAreaConfig';
import type { IslandTextureBundle } from './islandTextures';

export interface IslandTerrainAndOceanHandle {
  readonly group: THREE.Group;
  readonly update: (dt: number) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly syncAtmosphere: (input: TakeshibaOceanAtmosphereInput) => void;
  readonly getElapsedSec: () => number;
  readonly dispose: () => void;
}

const ISLAND_OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uMaxWaveAmp;

  varying vec3 vWorldPos;
  varying vec3 vBaseNormal;
  varying float vWaveCrest;
  varying float vShoreDist;

  float approxIslandShoreDist(vec2 p) {
    float r = length(p);
    float theta = atan(p.y, p.x);
    float base = 51.0;
    float northHeadland = 5.5 * cos(theta + 1.5707963);
    float organicLobe =
      3.6 * cos(theta * 2.0 - 0.35) +
      2.4 * sin(theta * 3.0 + 0.85) -
      1.6 * cos(theta * 5.0 + 0.4);
    float southDiff = atan(sin(theta - 1.5707963), cos(theta - 1.5707963));
    float southBay = -5.2 * exp(-(southDiff * southDiff) / 0.28);
    float eastDiff = atan(sin(theta - 0.06), cos(theta - 0.06));
    float eastCove = -3.8 * exp(-(eastDiff * eastDiff) / 0.14);
    float swDiff = atan(sin(theta - 2.3), cos(theta - 2.3));
    float swPierCut = -4.5 * exp(-(swDiff * swDiff) / 0.12);
    float shoreR = clamp(base + northHeadland + organicLobe + southBay + eastCove + swPierCut, 41.5, 58.5);
    return r - shoreR;
  }

  float evalAmpScale(vec2 p, float shoreSigned) {
    bool inPierZone = (p.x > -45.0 && p.x < -23.0 && p.y > 31.0 && p.y < 62.0);
    float rawOffshore = inPierZone
      ? max(0.0, (p.y - 56.0) / 22.0)
      : clamp(shoreSigned / 24.0, 0.0, 1.0);
    return 0.25 + 0.75 * rawOffshore;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec2 p = wp.xz;
    float shoreSigned = approxIslandShoreDist(p);
    float ampScale = evalAmpScale(p, shoreSigned);

    float ph1 = p.x * 0.044 + p.y * 0.029 + uTime * 1.12;
    float ph2 = -p.x * 0.028 + p.y * 0.058 + uTime * 1.42;
    float ph3 = p.x * 0.088 - p.y * 0.074 + uTime * 1.95;
    float ph4 = p.x * 0.130 + p.y * 0.105 - uTime * 2.35;

    float h = (
      sin(ph1) * 0.095 +
      sin(ph2) * 0.068 +
      cos(ph3) * 0.036 +
      sin(ph4) * 0.020
    ) * ampScale;

    h = clamp(h, -uMaxWaveAmp, uMaxWaveAmp);
    wp.y += h;

    float dhdx = (
      cos(ph1) * 0.095 * 0.044 +
      cos(ph2) * 0.068 * (-0.028) -
      sin(ph3) * 0.036 * 0.088 +
      cos(ph4) * 0.020 * 0.130
    ) * ampScale;
    float dhdz = (
      cos(ph1) * 0.095 * 0.029 +
      cos(ph2) * 0.068 * 0.058 +
      sin(ph3) * 0.036 * 0.074 +
      cos(ph4) * 0.020 * 0.105
    ) * ampScale;

    vWorldPos = wp.xyz;
    vBaseNormal = normalize(vec3(-dhdx * 1.8, 1.0, -dhdz * 1.8));
    vWaveCrest = clamp((h / max(0.001, uMaxWaveAmp)) * 0.5 + 0.5, 0.0, 1.0);
    vShoreDist = shoreSigned;

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ISLAND_OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uNormalMap;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizonColor;
  uniform vec3 uSkyZenithColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform float uNightFactor;
  uniform float uSunsetFactor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorldPos;
  varying vec3 vBaseNormal;
  varying float vWaveCrest;
  varying float vShoreDist;

  void main() {
    vec2 uvA = vWorldPos.xz * 0.022 + vec2(uTime * 0.022, uTime * 0.014);
    vec2 uvB = vWorldPos.xz * 0.052 + vec2(-uTime * 0.028, uTime * 0.024);
    vec2 uvC = vWorldPos.xz * 0.11 + vec2(uTime * 0.016, -uTime * 0.036);

    vec3 nA = texture2D(uNormalMap, uvA).rgb * 2.0 - 1.0;
    vec3 nB = texture2D(uNormalMap, uvB).rgb * 2.0 - 1.0;
    vec3 nC = texture2D(uNormalMap, uvC).rgb * 2.0 - 1.0;

    float camDist = length(cameraPosition - vWorldPos);
    float detailFade = 1.0 - smoothstep(45.0, 280.0, camDist);

    vec2 pertXZ = (nA.xy * 0.42 + nB.xy * 0.34 + nC.xy * (0.24 * detailFade)) * 0.56;
    vec3 N = normalize(vec3(vBaseNormal.x + pertXZ.x, vBaseNormal.y, vBaseNormal.z + pertXZ.y));

    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = max(dot(N, V), 0.001);
    float fresnel = 0.03 + 0.92 * pow(1.0 - ndotv, 4.0);

    // 南国エメラルド・ターコイズ浅瀬 → 深い紺碧の外洋
    float shallowMix = 1.0 - smoothstep(-2.0, 42.0, vShoreDist);
    vec3 waterBody = mix(uDeepColor, uShallowColor, shallowMix * 0.85);

    float crestSubsurface = smoothstep(0.55, 0.96, vWaveCrest) * (1.0 - uNightFactor * 0.82);
    waterBody += vec3(0.03, 0.16, 0.18) * crestSubsurface * 0.52;

    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 1.4 + 0.12, 0.0, 1.0);
    vec3 skyReflect = mix(uSkyHorizonColor, uSkyZenithColor, skyGrad);
    vec3 col = mix(waterBody, skyReflect, clamp(fresnel * 0.78, 0.06, 0.85));

    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float ndoth = max(dot(N, H), 0.0);
    float broadGlint = pow(ndoth, 20.0) * (0.24 + uSunsetFactor * 0.55);
    float sharpGlint = pow(ndoth, 150.0) * (1.42 - uNightFactor * 0.6);
    float sparkle = pow(ndoth, 48.0) * clamp(nB.x * nC.y * 2.5 + 0.5, 0.0, 1.0) * (0.5 - uNightFactor * 0.25);
    col += uSunColor * (broadGlint + sharpGlint + sparkle);

    // 岸辺の寄せ波＆白波フォーム
    float surfZone = 1.0 - smoothstep(-1.0, 10.5, abs(vShoreDist - 3.2));
    float surfWave = sin(vShoreDist * 1.95 - uTime * 2.25 + nA.x * 2.8);
    float foamBand = smoothstep(0.45, 0.9, surfWave) * surfZone;
    float edgeLine = (1.0 - smoothstep(0.0, 1.8, abs(vShoreDist - 1.2))) * (0.58 + 0.42 * nB.y);
    float whitecap =
      smoothstep(0.84, 0.98, vWaveCrest) *
      smoothstep(0.24, 0.68, nB.x * 0.5 + 0.5) *
      smoothstep(14.0, 42.0, vShoreDist) *
      0.32;
    float foamAmt = clamp(edgeLine * 0.72 + foamBand * 0.56 + whitecap, 0.0, 0.88);
    vec3 foamColor = mix(vec3(0.95, 0.98, 1.0), vec3(0.22, 0.30, 0.42), uNightFactor * 0.78);
    col = mix(col, foamColor, foamAmt * (0.9 - uSunsetFactor * 0.14));

    float fogFactor = 1.0 - exp(-pow(uFogDensity * camDist, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) {
    return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  }
  const t = clamp01(((px - ax) * vx + (pz - az) * vz) / lenSq);
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function distToTrails(x: number, z: number): number {
  let bestSq = Infinity;
  for (let p = 0; p < ISLAND_TRAIL_POLYLINES.length; p += 1) {
    const line = ISLAND_TRAIL_POLYLINES[p];
    for (let i = 0; i < line.length - 1; i += 1) {
      const a = line[i];
      const b = line[i + 1];
      const dSq = distToSegmentSq(x, z, a.x, a.z, b.x, b.z);
      if (dSq < bestSq) bestSq = dSq;
    }
  }
  return Math.sqrt(bestSq);
}

/**
 * PHASE 6-ISLAND1a: しおかぜじまマルチバイオーム地形＋南国リアル海面＋散策路オーバーレイを構築する。
 */
export function buildIslandTerrainAndOcean(
  parent: THREE.Group,
  texBundle: IslandTextureBundle,
  sharedPbr: SharedPbrTexturePack | undefined,
): IslandTerrainAndOceanHandle {
  const group = new THREE.Group();
  group.name = 'IslandTerrainAndOcean';
  parent.add(group);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // 1) マルチバイオーム地形メッシュ（112×112、156m四方）
  const segs = 112;
  const span = 156.0;
  const terrainGeo = new THREE.PlaneGeometry(span, span, segs, segs);
  terrainGeo.rotateX(-Math.PI * 0.5);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i += 1) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    // 桟橋下の海底は砂浜のまま自然に沈める
    let y = sampleIslandGroundY(x, z);
    if (x >= -40.5 && x <= -27.5 && z >= 34.0 && z <= 56.5) {
      const sinkT = clamp01((z - 32.0) / 14.0);
      y = -0.35 * (1 - sinkT) + -2.65 * sinkT;
    }
    posAttr.setY(i, y);
  }
  terrainGeo.computeVertexNormals();

  const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cSubmerged = new THREE.Color('#3ca29f');
  const cWetSand = new THREE.Color('#b69e7d');
  const cDrySand = new THREE.Color('#ebe2cf');
  const cGrass = new THREE.Color('#4d8341');
  const cForest = new THREE.Color('#396832');
  const cTrail = new THREE.Color('#c8b896');
  const cCliff = new THREE.Color('#696662');
  const cCove = new THREE.Color('#8d8373');
  const cScratch = new THREE.Color();

  for (let i = 0; i < posAttr.count; i += 1) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const ny = normAttr.getY(i);
    const shoreSigned = getIslandShoreSignedDist(x, z);

    // ベース色決定（海底 → 濡れ砂 → 白砂ビーチ → 芝生＆森）
    if (y < ISLAND_WATER_Y + 0.05) {
      cScratch.copy(cSubmerged);
    } else if (shoreSigned > -3.2) {
      const wetT = clamp01((shoreSigned + 3.2) / 3.6);
      cScratch.copy(cDrySand).lerp(cWetSand, wetT * 0.72);
    } else {
      // 南側ビーチ広め、北・中央は豊かな南国緑地
      const southBeachMask =
        clamp01((z - 15.0) / 10.0) * (1 - clamp01((Math.abs(x - 5.0) - 24.0) / 14.0));
      const innerSandBand = 1 - clamp01((-shoreSigned - 3.2) / 9.5);
      const sandWeight = clamp01(Math.max(southBeachMask, innerSandBand * 0.88));
      const forestPatch =
        0.5 + 0.5 * Math.sin(x * 0.12 + 0.5) * Math.cos(z * 0.11 - 0.3);
      cScratch.copy(cGrass).lerp(cForest, forestPatch * 0.55);
      cScratch.lerp(cDrySand, sandWeight);
    }

    // 東側「海賊の入り江」の砂利・岩床トーン
    const coveDist = Math.hypot((x - 41.5) * 0.85, z - 2.0);
    if (coveDist < 13.5) {
      const coveW = 1 - clamp01((coveDist - 5.5) / 8.0);
      cScratch.lerp(cCove, coveW * 0.78);
    }

    // 小道ライン
    const trailDist = distToTrails(x, z);
    if (trailDist < 2.9 && y > ISLAND_WATER_Y + 0.6) {
      const trailW = 1 - clamp01((trailDist - 1.1) / 1.8);
      cScratch.lerp(cTrail, trailW * 0.65);
    }

    // 急斜面（灯台岬の崖）は岩肌トーンへ
    if (ny < 0.84) {
      const rockW = clamp01((0.84 - ny) / 0.24);
      cScratch.lerp(cCliff, rockW);
    }

    colors[i * 3] = cScratch.r;
    colors[i * 3 + 1] = cScratch.g;
    colors[i * 3 + 2] = cScratch.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geos.push(terrainGeo);

  const terrainMat = new THREE.MeshStandardMaterial({
    map: texBundle.coralSand.map,
    normalMap: texBundle.coralSand.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.74,
  });
  mats.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'IslandMultiBiomeTerrain';
  terrainMesh.castShadow = false;
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2) 自然石の飛び石トレイル（InstancedMesh 1 DC）
  const stepPositions: Array<{ x: number; z: number; yaw: number; sx: number; sz: number }> = [];
  for (let p = 0; p < ISLAND_TRAIL_POLYLINES.length; p += 1) {
    const line = ISLAND_TRAIL_POLYLINES[p];
    for (let i = 0; i < line.length - 1; i += 1) {
      const a = line[i];
      const b = line[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const count = Math.max(1, Math.floor(segLen / 1.85));
      for (let k = 0; k < count; k += 1) {
        const t = (k + 0.5) / count;
        const sx = a.x + (b.x - a.x) * t;
        const sz = a.z + (b.z - a.z) * t;
        // 灯台スロープ区間 (Z ∈ [-27, -7]) は階段ステップ側で描画するため除外
        if (Math.abs(sx) < 5.0 && sz < -6.5 && sz > -28.0) continue;
        stepPositions.push({
          x: sx + (((i * 7 + k * 13) % 5) - 2) * 0.08,
          z: sz + (((i * 5 + k * 11) % 5) - 2) * 0.08,
          yaw: yaw + (((k % 3) - 1) * 0.14),
          sx: 1.05 + ((k * 3) % 3) * 0.18,
          sz: 0.72 + ((k * 5) % 2) * 0.16,
        });
      }
    }
  }
  if (stepPositions.length > 0) {
    const stepGeo = new THREE.CylinderGeometry(0.68, 0.76, 0.14, 7);
    geos.push(stepGeo);
    const stepMat = new THREE.MeshStandardMaterial({
      map: texBundle.dressedStone.map,
      normalMap: texBundle.dressedStone.normalMap,
      roughness: 0.88,
      metalness: 0.0,
      color: 0xd8d3c8,
      envMapIntensity: 0.76,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    mats.push(stepMat);
    const stepInst = new THREE.InstancedMesh(stepGeo, stepMat, stepPositions.length);
    stepInst.name = 'IslandSteppingStones';
    stepInst.castShadow = false;
    stepInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < stepPositions.length; i += 1) {
      const sp = stepPositions[i];
      const gy = sampleIslandGroundY(sp.x, sp.z);
      dummy.position.set(sp.x, gy - 0.015, sp.z);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.scale.set(sp.sx, 1, sp.sz);
      dummy.updateMatrix();
      stepInst.setMatrixAt(i, dummy.matrix);
    }
    stepInst.instanceMatrix.needsUpdate = true;
    group.add(stepInst);
  }

  // 3) 南国エメラルド海面シェーダー（半径約 650m）
  const oceanGeo = new THREE.PlaneGeometry(1300, 1300, 96, 96);
  oceanGeo.rotateX(-Math.PI * 0.5);
  geos.push(oceanGeo);

  const oceanUniforms = {
    uTime: { value: 0 },
    uMaxWaveAmp: { value: ISLAND_OCEAN_MAX_WAVE_AMPLITUDE_M },
    uNormalMap: { value: texBundle.oceanNormalMap },
    uSunDir: { value: new THREE.Vector3(0.45, 0.58, -0.68).normalize() },
    uSunColor: { value: new THREE.Color('#fff4db') },
    uSkyHorizonColor: { value: new THREE.Color('#9fd6f4') },
    uSkyZenithColor: { value: new THREE.Color('#2c78bd') },
    uDeepColor: { value: new THREE.Color('#0a4d78') },
    uShallowColor: { value: new THREE.Color('#19b4a8') },
    uNightFactor: { value: 0 },
    uSunsetFactor: { value: 0 },
    uFogColor: { value: new THREE.Color('#c8e6fa') },
    uFogDensity: { value: 0.00105 },
  };

  const oceanMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    vertexShader: ISLAND_OCEAN_VERTEX_SHADER,
    fragmentShader: ISLAND_OCEAN_FRAGMENT_SHADER,
    side: THREE.FrontSide,
    depthWrite: true,
  });
  mats.push(oceanMat);

  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.name = 'IslandOceanSurface';
  oceanMesh.position.y = ISLAND_WATER_Y;
  oceanMesh.frustumCulled = false;
  group.add(oceanMesh);

  let elapsedSec = 0;

  return {
    group,
    update: (dt: number) => {
      elapsedSec += Math.max(0, Math.min(0.1, dt));
      oceanUniforms.uTime.value = elapsedSec;
    },
    setNightFactor: (factor: number) => {
      const nf = clamp01(factor);
      oceanUniforms.uNightFactor.value = nf;
      oceanUniforms.uDeepColor.value.setRGB(
        0.04 * (1 - nf * 0.72),
        0.30 * (1 - nf * 0.74),
        0.47 * (1 - nf * 0.58),
      );
      oceanUniforms.uShallowColor.value.setRGB(
        0.10 * (1 - nf * 0.75),
        0.70 * (1 - nf * 0.72),
        0.66 * (1 - nf * 0.62),
      );
      oceanUniforms.uSunColor.value.setRGB(
        1.0 * (1 - nf * 0.55) + 0.35 * nf,
        0.95 * (1 - nf * 0.45) + 0.32 * nf,
        0.85 * (1 - nf * 0.3) + 0.42 * nf,
      );
    },
    syncAtmosphere: (input: TakeshibaOceanAtmosphereInput) => {
      oceanUniforms.uNightFactor.value = clamp01(input.nightFactor);
      oceanUniforms.uSunsetFactor.value = clamp01(input.sunsetFactor);
      oceanUniforms.uSunDir.value.copy(input.sunDir);
      if (oceanUniforms.uSunDir.value.lengthSq() > 1e-6) {
        oceanUniforms.uSunDir.value.normalize();
      }
      oceanUniforms.uFogColor.value.copy(input.fogColor);
      oceanUniforms.uFogDensity.value = Math.max(0.0004, Math.min(0.006, input.fogDensity));
      const nf = oceanUniforms.uNightFactor.value;
      const sf = oceanUniforms.uSunsetFactor.value;
      oceanUniforms.uSkyHorizonColor.value.setRGB(
        0.62 * (1 - nf) + 0.92 * sf * 0.5 + 0.08 * nf,
        0.84 * (1 - nf) + 0.52 * sf * 0.4 + 0.14 * nf,
        0.96 * (1 - nf) + 0.36 * sf * 0.25 + 0.26 * nf,
      );
      oceanUniforms.uSkyZenithColor.value.setRGB(
        0.17 * (1 - nf) + 0.04 * nf,
        0.47 * (1 - nf) + 0.09 * nf,
        0.74 * (1 - nf) + 0.20 * nf,
      );
    },
    getElapsedSec: () => elapsedSec,
    dispose: () => {
      for (let i = 0; i < geos.length; i += 1) geos[i].dispose();
      for (let i = 0; i < mats.length; i += 1) mats[i].dispose();
      group.removeFromParent();
    },
  };
}
