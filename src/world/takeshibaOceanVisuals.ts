import * as THREE from 'three';
import { mergeSimpleGeometries } from './infraGeometry';
import { createNormalTextureFromHeight } from './normalTextureUtil';
import {
  samplePeriodicNoise,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import {
  TAKESHIBA_OCEAN_MAX_WAVE_AMPLITUDE_M,
  TAKESHIBA_WATER_Y,
} from './takeshibaBaysideConfig';

export interface TakeshibaOceanAtmosphereInput {
  readonly nightFactor: number;
  readonly sunsetFactor: number;
  readonly sunDir: THREE.Vector3;
  readonly fogColor: THREE.Color;
  readonly fogDensity: number;
}

export interface TakeshibaOceanVisualsHandle {
  readonly group: THREE.Group;
  readonly update: (dt: number) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly syncAtmosphere: (input: TakeshibaOceanAtmosphereInput) => void;
  readonly setFireworkFlash: (
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
    intensity: number,
  ) => void;
  readonly getElapsedSec: () => number;
  readonly dispose: () => void;
}

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uMaxWaveAmp;

  varying vec3 vWorldPos;
  varying vec3 vBaseNormal;
  varying float vWaveCrest;
  varying float vShoreDist;

  float computeShoreDistance(vec2 p) {
    // 北岸護岸 (Z = -44, X in [-74, 74])、東岸護岸 (X = 74, Z in [-44, 59])、
    // 桟橋 (X in [-18, 4], Z in [-64, -44]) までの概算最短水平距離 (m)
    float dLandX = max(max(-74.0 - p.x, p.x - 74.0), 0.0);
    float dLandZ = max(max(-44.0 - p.y, p.y - 90.0), 0.0);
    float dLand = length(vec2(dLandX, dLandZ));

    float dPierX = max(max(-18.0 - p.x, p.x - 4.0), 0.0);
    float dPierZ = max(max(-64.0 - p.y, p.y - (-44.0)), 0.0);
    float dPier = length(vec2(dPierX, dPierZ));

    return min(dLand, dPier);
  }

  float evalWaveAmpScale(vec2 p) {
    float distNorth = max(0.0, -44.0 - p.y);
    float distEast = max(0.0, p.x - 74.0);
    bool inPierZone = (p.x > -22.0 && p.x < 8.0 && p.y > -68.0);
    float rawOffshore = inPierZone
      ? max(0.0, (-64.0 - p.y) / 24.0)
      : min(1.0, max(distNorth, distEast) / 26.0);
    return 0.28 + 0.72 * clamp(rawOffshore, 0.0, 1.0);
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec2 p = wp.xz;
    float ampScale = evalWaveAmpScale(p);

    float ph1 = p.x * 0.048 + p.y * 0.032 + uTime * 1.15;
    float ph2 = -p.x * 0.031 + p.y * 0.064 + uTime * 1.48;
    float ph3 = p.x * 0.095 - p.y * 0.082 + uTime * 2.05;
    float ph4 = p.x * 0.140 + p.y * 0.110 - uTime * 2.45;

    float h = (
      sin(ph1) * 0.105 +
      sin(ph2) * 0.072 +
      cos(ph3) * 0.038 +
      sin(ph4) * 0.022
    ) * ampScale;

    // 桟橋・ウッドデッキ下面 (-0.258m / -0.084m) への貫通をシェーダー側でも厳格クランプ
    h = clamp(h, -uMaxWaveAmp, uMaxWaveAmp);
    wp.y += h;

    float dhdx = (
      cos(ph1) * 0.105 * 0.048 +
      cos(ph2) * 0.072 * (-0.031) -
      sin(ph3) * 0.038 * 0.095 +
      cos(ph4) * 0.022 * 0.140
    ) * ampScale;

    float dhdz = (
      cos(ph1) * 0.105 * 0.032 +
      cos(ph2) * 0.072 * 0.064 +
      sin(ph3) * 0.038 * 0.082 +
      cos(ph4) * 0.022 * 0.110
    ) * ampScale;

    vWorldPos = wp.xyz;
    vBaseNormal = normalize(vec3(-dhdx * 1.85, 1.0, -dhdz * 1.85));
    vWaveCrest = clamp((h / max(0.001, uMaxWaveAmp)) * 0.5 + 0.5, 0.0, 1.0);
    vShoreDist = computeShoreDistance(p);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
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
  uniform vec3 uFireworkPos;
  uniform vec3 uFireworkColor;
  uniform float uFireworkIntensity;

  varying vec3 vWorldPos;
  varying vec3 vBaseNormal;
  varying float vWaveCrest;
  varying float vShoreDist;

  void main() {
    // 2方向交差スクロールの細密波紋法線（大うねり＋細かな海風さざ波）
    vec2 uvA = vWorldPos.xz * 0.024 + vec2(uTime * 0.026, uTime * 0.017);
    vec2 uvB = vWorldPos.xz * 0.056 + vec2(-uTime * 0.034, uTime * 0.029);
    vec2 uvC = vWorldPos.xz * 0.115 + vec2(uTime * 0.018, -uTime * 0.041);

    vec3 nA = texture2D(uNormalMap, uvA).rgb * 2.0 - 1.0;
    vec3 nB = texture2D(uNormalMap, uvB).rgb * 2.0 - 1.0;
    vec3 nC = texture2D(uNormalMap, uvC).rgb * 2.0 - 1.0;

    float camDist = length(cameraPosition - vWorldPos);
    float detailFade = 1.0 - smoothstep(45.0, 260.0, camDist);

    vec2 pertXZ =
      (nA.xy * 0.44 + nB.xy * 0.34 + nC.xy * (0.22 * detailFade)) * 0.58;
    vec3 N = normalize(vec3(
      vBaseNormal.x + pertXZ.x,
      vBaseNormal.y,
      vBaseNormal.z + pertXZ.y
    ));

    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = max(dot(N, V), 0.001);
    float fresnel = 0.03 + 0.92 * pow(1.0 - ndotv, 4.1);

    // 沿岸浅瀬〜東京湾沖の深みグラデーション
    float shallowMix = 1.0 - smoothstep(2.0, 58.0, vShoreDist);
    vec3 waterBody = mix(uDeepColor, uShallowColor, shallowMix * 0.62);

    // 波の頂点透過感（昼の太陽下でわずかにターコイズの透け感）
    float crestSubsurface =
      smoothstep(0.56, 0.96, vWaveCrest) * (1.0 - uNightFactor * 0.85);
    waterBody += vec3(0.02, 0.11, 0.13) * crestSubsurface * 0.45;

    // 空の映り込み（フレネル連動）
    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 1.4 + 0.12, 0.0, 1.0);
    vec3 skyReflect = mix(uSkyHorizonColor, uSkyZenithColor, skyGrad);
    vec3 col = mix(waterBody, skyReflect, clamp(fresnel * 0.84, 0.06, 0.88));

    // 太陽光・夕日・月光のキラキラ反射（広い光の道＋鋭い波面ハイライト）
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float ndoth = max(dot(N, H), 0.0);
    float broadGlint = pow(ndoth, 22.0) * (0.26 + uSunsetFactor * 0.55);
    float sharpGlint = pow(ndoth, 160.0) * (1.45 - uNightFactor * 0.62);
    float sparkleNoise = clamp(nB.x * nC.y * 2.6 + 0.5, 0.0, 1.0);
    float microSparkle = pow(ndoth, 52.0) * sparkleNoise * (0.55 - uNightFactor * 0.25);
    col += uSunColor * (broadGlint + sharpGlint + microSparkle);

    // 夜間・夕暮れの都市夜景・吊り橋・観覧車・東京タワー・護岸灯の水面映り込み
    float nightGlowMask = smoothstep(0.16, 0.92, uNightFactor);
    if (nightGlowMask > 0.005) {
      float rippleShimmer = 0.58 + 0.42 * sin(vWorldPos.z * 0.52 + nA.x * 7.5 + uTime * 2.3);
      float rippleShimmer2 = 0.55 + 0.45 * cos(vWorldPos.x * 0.44 + nB.y * 8.0 - uTime * 1.9);

      // 1) レインボーブリッジ風吊り橋ライトアップの光の帯 (Z ≈ -172)
      float bridgeBandZ = exp(-pow((vWorldPos.z + 170.0) / 46.0, 2.0));
      float bridgeSpanX = smoothstep(225.0, 120.0, abs(vWorldPos.x));
      float bridgeSpec = pow(max(0.0, 1.0 - abs(N.x) * 1.8), 2.0);
      col += vec3(0.52, 0.64, 0.88) *
        (bridgeBandZ * bridgeSpanX * bridgeSpec * rippleShimmer * 0.34 * nightGlowMask);

      // 2) 対岸の東京ベイサイド高層ビル夜景 (Z ≈ -285)
      float skylineBandZ = exp(-pow((vWorldPos.z + 258.0) / 72.0, 2.0));
      float skylineSpanX = smoothstep(280.0, 150.0, abs(vWorldPos.x));
      vec3 skylineTint = mix(
        vec3(0.95, 0.72, 0.38),
        vec3(0.38, 0.76, 0.98),
        0.5 + 0.5 * sin(vWorldPos.x * 0.055)
      );
      col += skylineTint *
        (skylineBandZ * skylineSpanX * rippleShimmer2 * 0.28 * nightGlowMask);

      // 3) 東京タワー風ランドマークのオレンジ赤の光の道 (X ≈ -96, Z ≈ -296)
      float towerColX = exp(-pow((vWorldPos.x + 96.0) / 28.0, 2.0));
      float towerColZ = smoothstep(-60.0, -290.0, vWorldPos.z) *
        (1.0 - smoothstep(-295.0, -350.0, vWorldPos.z));
      col += vec3(1.0, 0.34, 0.14) *
        (towerColX * towerColZ * rippleShimmer * 0.36 * nightGlowMask);

      // 4) 大観覧車のネオン反射 (X ≈ 43, Z ≈ -8)
      float ferrisDist = length(vWorldPos.xz - vec2(43.0, -52.0));
      float ferrisGlow = exp(-ferrisDist * 0.024);
      vec3 ferrisTint = mix(
        vec3(0.95, 0.42, 0.72),
        vec3(0.32, 0.82, 1.0),
        0.5 + 0.5 * sin(uTime * 0.65 + vWorldPos.x * 0.08)
      );
      col += ferrisTint * (ferrisGlow * rippleShimmer2 * 0.30 * nightGlowMask);

      // 5) 竹芝ウッドデッキ＆桟橋街灯の暖色映り込み
      float shoreGlow = exp(-vShoreDist * 0.095);
      col += vec3(0.98, 0.68, 0.32) * (shoreGlow * rippleShimmer * 0.22 * nightGlowMask);
    }

    // 打ち上げ花火の閃光が海面にカラフルに照り返る演出
    if (uFireworkIntensity > 0.01) {
      vec2 fwDelta = vWorldPos.xz - uFireworkPos.xz;
      float fwDist = length(fwDelta);
      float fwSpread = exp(-fwDist * 0.0115);
      float fwRipple = 0.55 + 0.45 * sin(fwDist * 0.28 - uTime * 4.2 + nA.x * 6.0);
      col += uFireworkColor * (fwSpread * fwRipple * uFireworkIntensity * 0.85);
    }

    // 岸壁・桟橋際の寄せ波ライン＆白波フォーム（0追加DC・Zファイティングなし）
    float surfWave = sin(vShoreDist * 2.15 - uTime * 2.45 + nA.x * 2.6);
    float foamBand1 = smoothstep(0.45, 0.92, surfWave) * (1.0 - smoothstep(0.35, 3.8, vShoreDist));
    float edgeLine = (1.0 - smoothstep(0.0, 0.85, vShoreDist)) * (0.62 + 0.38 * nB.y);
    float crestWhitecap =
      smoothstep(0.84, 0.98, vWaveCrest) *
      smoothstep(0.22, 0.68, nB.x * 0.5 + 0.5) *
      smoothstep(10.0, 34.0, vShoreDist) *
      0.34;
    float foamAmount = clamp(edgeLine * 0.78 + foamBand1 * 0.54 + crestWhitecap, 0.0, 0.88);
    vec3 foamColor = mix(
      vec3(0.90, 0.96, 1.0),
      vec3(0.98, 0.82, 0.68),
      uSunsetFactor * 0.55
    );
    foamColor = mix(foamColor, vec3(0.36, 0.48, 0.66), uNightFactor * 0.68);
    col = mix(col, foamColor, foamAmount);

    // FogExp2 相当の距離フォグで地平線へ自然に溶け込ませる
    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.96));

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createHighDetailBayWaterNormalTexture(anisotropy: number): THREE.DataTexture {
  const size = 512;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      // 複数方向の海面うねり＋風さざ波を周期シームレスに合成
      const swellA = Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.24;
      const swellB = Math.cos((u * 3 - v * 5) * Math.PI * 2) * 0.19;
      const rippleA = samplePeriodicNoise(u, v, 10, 10, 1217) * 0.30;
      const rippleB = samplePeriodicNoise(u, v, 24, 24, 1559) * 0.18;
      const micro = samplePeriodicNoise(u, v, 48, 48, 1987) * 0.09;
      heights[row + x] =
        0.5 + (swellA + swellB) * 0.34 + (rippleA + rippleB + micro - 0.28);
    }
  }
  const tex = createNormalTextureFromHeight(heights, size, 1.85, anisotropy, 1, 1);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createFallbackSkylineWindowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    const cols = 12;
    const rows = 24;
    const cw = size / cols;
    const rh = size / rows;
    let seed = 48271;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const palette = ['#fff3c4', '#fde68a', '#bae6fd', '#e0f2fe', '#fed7aa'];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (nextRand() < 0.44) continue;
        ctx.fillStyle = palette[Math.floor(nextRand() * palette.length)];
        ctx.fillRect(c * cw + 3, r * rh + 2, cw - 6, rh - 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeBoxGeo(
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

function makeCylGeo(
  rt: number,
  rb: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, segs);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

const _dayDeep = new THREE.Color(0x0b4363);
const _sunsetDeep = new THREE.Color(0x162b4d);
const _nightDeep = new THREE.Color(0x040f24);

const _dayShallow = new THREE.Color(0x1b7c9e);
const _sunsetShallow = new THREE.Color(0x285673);
const _nightShallow = new THREE.Color(0x0a1e3a);

const _daySkyHorizon = new THREE.Color(0xcde8fb);
const _sunsetSkyHorizon = new THREE.Color(0xf4864b);
const _nightSkyHorizon = new THREE.Color(0x16294b);

const _daySkyZenith = new THREE.Color(0x2572d4);
const _sunsetSkyZenith = new THREE.Color(0x2d3a6d);
const _nightSkyZenith = new THREE.Color(0x071024);

const _daySunColor = new THREE.Color(0xfff6dc);
const _sunsetSunColor = new THREE.Color(0xff9b48);
const _nightMoonColor = new THREE.Color(0x9dc2f5);

const _unlitBlack = new THREE.Color(0x000000);
const _windowLitColor = new THREE.Color(0xffe7b8);
const _towerWarmGlow = new THREE.Color(0xff5a26);
const _towerDeckGlow = new THREE.Color(0xfff1c9);
const _beaconRedGlow = new THREE.Color(0xff2b2b);
const _shoreWarmGlow = new THREE.Color(0xffd482);

/**
 * PHASE 6-BAYSIDE-OCEAN1: 竹芝エリアのリアル波海面シェーダー（1 DC）＆
 * 対岸の東京ベイサイド高層ビル夜景＆東京タワー風ランドマーク（計 5〜6 DC・iPad Air 60FPS 維持）。
 */
export function buildTakeshibaOceanVisuals(
  parent: THREE.Object3D,
  maxAnisotropy: number,
  sharedPbr?: SharedPbrTexturePack,
): TakeshibaOceanVisualsHandle {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const group = new THREE.Group();
  group.name = 'TakeshibaOceanAndSkylineVisuals';
  parent.add(group);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTexs.push(t);
    return t;
  };

  // =========================================================================
  // 1. リアル波海面（512px 2方向交差スクロール法線＋頂点波うねり＋岸辺白波＋夜景反射）
  // =========================================================================
  const normalMap = trackTex(createHighDetailBayWaterNormalTexture(aniso));

  const oceanUniforms = {
    uTime: { value: 0 },
    uMaxWaveAmp: { value: TAKESHIBA_OCEAN_MAX_WAVE_AMPLITUDE_M },
    uNormalMap: { value: normalMap },
    uSunDir: { value: new THREE.Vector3(0.42, 0.55, -0.72).normalize() },
    uSunColor: { value: _daySunColor.clone() },
    uSkyHorizonColor: { value: _daySkyHorizon.clone() },
    uSkyZenithColor: { value: _daySkyZenith.clone() },
    uDeepColor: { value: _dayDeep.clone() },
    uShallowColor: { value: _dayShallow.clone() },
    uNightFactor: { value: 0 },
    uSunsetFactor: { value: 0 },
    uFogColor: { value: new THREE.Color(0xcce6fc) },
    uFogDensity: { value: 0.00145 },
    uFireworkPos: { value: new THREE.Vector3(0, 54, -200) },
    uFireworkColor: { value: new THREE.Color(0xffcc66) },
    uFireworkIntensity: { value: 0 },
  };

  const oceanMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
      transparent: false,
      depthWrite: true,
    }),
  );

  // 76x76 セグメントで滑らかな波うねりと iPad Air 60FPS を両立
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(1020, 1020, 76, 76));
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.name = 'TakeshibaRealisticBayOcean';
  oceanMesh.position.set(110, TAKESHIBA_WATER_Y, -170);
  oceanMesh.castShadow = false;
  oceanMesh.receiveShadow = false;
  group.add(oceanMesh);

  // =========================================================================
  // 2. 対岸の東京ベイサイド高層ビル群＆東京タワー風ランドマーク（計 5 DC）
  // =========================================================================
  const skylineGroup = new THREE.Group();
  skylineGroup.name = 'TakeshibaOppositeShoreSkyline';
  group.add(skylineGroup);

  const windowEmissiveMap =
    sharedPbr?.buildingWindowEmissiveMap ??
    trackTex(createFallbackSkylineWindowTexture());

  const skylineBuildingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38495e,
      emissive: 0x000000,
      emissiveMap: windowEmissiveMap,
      emissiveIntensity: 0,
      roughness: 0.62,
      metalness: 0.24,
      envMapIntensity: 0.55,
    }),
  );

  // 決定論的高層ビル配置（吊り橋の向こう Z ∈ [-346, -280]、X ∈ [-275, +305]）
  interface SkylineTowerDef {
    readonly x: number;
    readonly z: number;
    readonly w: number;
    readonly h: number;
    readonly d: number;
    readonly shade: number;
    readonly hasBeacon: boolean;
  }

  const towers: SkylineTowerDef[] = [];
  let rng = 918273;
  const rand = (): number => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  for (let i = 0; i < 46; i += 1) {
    const t = i / 45;
    const x = -270 + t * 570 + (rand() - 0.5) * 14;
    // 東京タワー周辺（X ≈ -96）は少しスペースを空けてシルエットを引き立てる
    if (Math.abs(x + 96) < 16) continue;
    const clusterPeak =
      Math.exp(-Math.pow((x - 35) / 105, 2)) * 0.72 +
      Math.exp(-Math.pow((x + 175) / 75, 2)) * 0.55 +
      Math.exp(-Math.pow((x - 195) / 80, 2)) * 0.5;
    const h = 30 + clusterPeak * 68 + rand() * 34;
    const w = 12 + rand() * 14;
    const d = 12 + rand() * 12;
    const z = -282 - rand() * 58;
    const shade = 0.76 + rand() * 0.34;
    towers.push({
      x,
      z,
      w,
      h,
      d,
      shade,
      hasBeacon: h > 64,
    });
  }

  const towerBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const skylineInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(towerBoxGeo, skylineBuildingMat, towers.length);
  skylineInst.name = 'TakeshibaSkylineTowersInst';
  skylineInst.castShadow = false;
  skylineInst.receiveShadow = false;

  const dummy = new THREE.Object3D();
  const instColor = new THREE.Color();
  const beaconCoords: Array<{ x: number; y: number; z: number }> = [];

  for (let i = 0; i < towers.length; i += 1) {
    const tw = towers[i];
    dummy.position.set(tw.x, TAKESHIBA_WATER_Y + tw.h * 0.5, tw.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(tw.w, tw.h, tw.d);
    dummy.updateMatrix();
    skylineInst.setMatrixAt(i, dummy.matrix);
    instColor.setRGB(tw.shade * 0.88, tw.shade * 0.94, tw.shade);
    skylineInst.setColorAt(i, instColor);
    if (tw.hasBeacon) {
      beaconCoords.push({
        x: tw.x,
        y: TAKESHIBA_WATER_Y + tw.h + 1.1,
        z: tw.z,
      });
    }
  }
  skylineInst.instanceMatrix.needsUpdate = true;
  if (skylineInst.instanceColor) skylineInst.instanceColor.needsUpdate = true;
  skylineGroup.add(skylineInst);

  // 対岸の護岸土台（ビル群の足元を締める低層ライン・1 DC）
  const farShoreBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a3542,
      roughness: 0.9,
      metalness: 0.05,
      envMapIntensity: 0.45,
    }),
  );
  const farShoreMesh = new THREE.Mesh(
    trackGeo(makeBoxGeo(660, 4.4, 78, 12, TAKESHIBA_WATER_Y + 1.8, -314)),
    farShoreBaseMat,
  );
  farShoreMesh.name = 'TakeshibaFarShoreLine';
  farShoreMesh.castShadow = false;
  skylineGroup.add(farShoreMesh);

  // 夜間のみ点灯する対岸ウォーターフロントの光の粒（1 DC InstancedMesh）
  const shoreLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe4aa,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );
  const shoreLightCount = 52;
  const shoreLightInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(
    trackGeo(new THREE.BoxGeometry(2.6, 0.9, 0.8)),
    shoreLightMat,
    shoreLightCount,
  );
  shoreLightInst.name = 'TakeshibaFarShoreLightsInst';
  shoreLightInst.castShadow = false;
  shoreLightInst.visible = false;
  for (let i = 0; i < shoreLightCount; i += 1) {
    const lx = -268 + (i / (shoreLightCount - 1)) * 560;
    dummy.position.set(lx, TAKESHIBA_WATER_Y + 4.4, -274.5);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    shoreLightInst.setMatrixAt(i, dummy.matrix);
  }
  shoreLightInst.instanceMatrix.needsUpdate = true;
  skylineGroup.add(shoreLightInst);

  // 東京タワー風ランドマーク（赤白の象徴的シルエット＋夜間オレンジライトアップ・2 DC）
  const towerX = -96;
  const towerZ = -296;
  const towerBaseY = TAKESHIBA_WATER_Y + 2.0;

  const towerRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd94326,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.45,
      metalness: 0.35,
      envMapIntensity: 0.72,
    }),
  );
  const towerWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.42,
      metalness: 0.28,
      envMapIntensity: 0.72,
    }),
  );

  const towerRedParts: THREE.BufferGeometry[] = [];
  const towerWhiteParts: THREE.BufferGeometry[] = [];

  // 4本脚の下部トラス（赤→白→赤の段構成）
  const legCorners: ReadonlyArray<readonly [number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (let i = 0; i < legCorners.length; i += 1) {
    const [sx, sz] = legCorners[i];
    const start = new THREE.Vector3(sx * 12.5, 0, sz * 12.5);
    const mid = new THREE.Vector3(sx * 4.4, 52, sz * 4.4);
    const dir = new THREE.Vector3().subVectors(mid, start);
    const len = dir.length();
    const center = new THREE.Vector3().addVectors(start, mid).multiplyScalar(0.5);
    const cyl = new THREE.CylinderGeometry(1.15, 2.25, len, 6);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize(),
    );
    cyl.applyQuaternion(q);
    cyl.translate(center.x, center.y, center.z);
    towerRedParts.push(cyl);
  }
  // 下部アーチクロス梁
  towerRedParts.push(
    makeBoxGeo(16.0, 2.4, 2.2, 0, 19, 8.6),
    makeBoxGeo(16.0, 2.4, 2.2, 0, 19, -8.6),
    makeBoxGeo(2.2, 2.4, 16.0, 8.6, 19, 0),
    makeBoxGeo(2.2, 2.4, 16.0, -8.6, 19, 0),
  );
  // 白帯中段トラス
  towerWhiteParts.push(makeCylGeo(3.6, 5.4, 24, 4, 0, 64, 0, 0, Math.PI * 0.25, 0));
  // 赤帯上段トラス
  towerRedParts.push(makeCylGeo(2.3, 3.6, 22, 4, 0, 87, 0, 0, Math.PI * 0.25, 0));
  // 白帯アンテナ下部
  towerWhiteParts.push(makeCylGeo(1.1, 2.0, 16, 6, 0, 106, 0));
  // 赤先端スピア
  towerRedParts.push(makeCylGeo(0.28, 0.95, 18, 6, 0, 123, 0));
  // メインデッキ＆トップデッキ（展望台）
  towerWhiteParts.push(
    makeBoxGeo(11.8, 4.8, 11.8, 0, 52, 0),
    makeBoxGeo(7.2, 3.8, 7.2, 0, 96, 0),
  );

  const towerRedMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(towerRedParts, true)),
    towerRedMat,
  );
  towerRedMesh.position.set(towerX, towerBaseY, towerZ);
  towerRedMesh.castShadow = false;
  skylineGroup.add(towerRedMesh);

  const towerWhiteMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(towerWhiteParts, true)),
    towerWhiteMat,
  );
  towerWhiteMesh.position.set(towerX, towerBaseY, towerZ);
  towerWhiteMesh.castShadow = false;
  skylineGroup.add(towerWhiteMesh);

  // 東京タワー先端の航空障害灯もビーコン InstancedMesh へ統合（1 DC）
  beaconCoords.push({ x: towerX, y: towerBaseY + 132.5, z: towerZ });

  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );
  const beaconInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(
    trackGeo(new THREE.SphereGeometry(0.95, 6, 5)),
    beaconMat,
    Math.max(1, beaconCoords.length),
  );
  beaconInst.name = 'TakeshibaSkylineBeaconsInst';
  beaconInst.castShadow = false;
  beaconInst.visible = false;
  for (let i = 0; i < beaconCoords.length; i += 1) {
    const bc = beaconCoords[i];
    dummy.position.set(bc.x, bc.y, bc.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    beaconInst.setMatrixAt(i, dummy.matrix);
  }
  beaconInst.instanceMatrix.needsUpdate = true;
  skylineGroup.add(beaconInst);

  // =========================================================================
  // 3. 時間帯・天候・花火フラッシュ同期＆フレーム更新
  // =========================================================================
  let elapsedSec = 0;
  let currentNightFactor = 0;
  let currentSunsetFactor = 0;

  const applyOceanPalette = (): void => {
    const nf = currentNightFactor;
    const sf = currentSunsetFactor;

    // 昼 → 夕方 → 夜の滑らかな3点色ブレンド
    oceanUniforms.uDeepColor.value
      .copy(_dayDeep)
      .lerp(_sunsetDeep, sf)
      .lerp(_nightDeep, nf);
    oceanUniforms.uShallowColor.value
      .copy(_dayShallow)
      .lerp(_sunsetShallow, sf)
      .lerp(_nightShallow, nf);
    oceanUniforms.uSkyHorizonColor.value
      .copy(_daySkyHorizon)
      .lerp(_sunsetSkyHorizon, sf)
      .lerp(_nightSkyHorizon, nf);
    oceanUniforms.uSkyZenithColor.value
      .copy(_daySkyZenith)
      .lerp(_sunsetSkyZenith, sf)
      .lerp(_nightSkyZenith, nf);
    oceanUniforms.uSunColor.value
      .copy(_daySunColor)
      .lerp(_sunsetSunColor, sf)
      .lerp(_nightMoonColor, nf);
    oceanUniforms.uNightFactor.value = nf;
    oceanUniforms.uSunsetFactor.value = sf;
  };

  const setNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    const nf = currentNightFactor;
    const nightLit = Math.max(0, (nf - 0.18) / 0.82);

    applyOceanPalette();

    // 対岸ビル窓明かり＆東京タワー夜間ライトアップ
    if (nightLit > 0.01) {
      skylineBuildingMat.color.setRGB(
        0.22 - nightLit * 0.12,
        0.28 - nightLit * 0.15,
        0.37 - nightLit * 0.18,
      );
      skylineBuildingMat.emissive.copy(_windowLitColor);
      skylineBuildingMat.emissiveIntensity = nightLit * 1.45;

      towerRedMat.emissive.copy(_towerWarmGlow);
      towerRedMat.emissiveIntensity = nightLit * 1.65;
      towerWhiteMat.emissive.copy(_towerDeckGlow);
      towerWhiteMat.emissiveIntensity = nightLit * 1.35;

      shoreLightInst.visible = true;
      shoreLightMat.emissive.copy(_shoreWarmGlow);
      shoreLightMat.emissiveIntensity = nightLit * 1.8;

      beaconInst.visible = true;
      beaconMat.emissive.copy(_beaconRedGlow);
      beaconMat.emissiveIntensity = 0.8 + nightLit * 1.9;
    } else {
      skylineBuildingMat.color.setRGB(0.24, 0.31, 0.4);
      skylineBuildingMat.emissive.copy(_unlitBlack);
      skylineBuildingMat.emissiveIntensity = 0;

      towerRedMat.emissive.copy(_unlitBlack);
      towerRedMat.emissiveIntensity = 0;
      towerWhiteMat.emissive.copy(_unlitBlack);
      towerWhiteMat.emissiveIntensity = 0;

      shoreLightInst.visible = false;
      shoreLightMat.emissive.copy(_unlitBlack);
      shoreLightMat.emissiveIntensity = 0;

      beaconInst.visible = false;
      beaconMat.emissive.copy(_unlitBlack);
      beaconMat.emissiveIntensity = 0;
    }
  };

  const syncAtmosphere = (input: TakeshibaOceanAtmosphereInput): void => {
    currentSunsetFactor = Math.max(0, Math.min(1, input.sunsetFactor));
    if (input.sunDir.lengthSq() > 1e-6) {
      oceanUniforms.uSunDir.value.copy(input.sunDir).normalize();
    }
    oceanUniforms.uFogColor.value.copy(input.fogColor);
    oceanUniforms.uFogDensity.value = Math.max(0.0005, input.fogDensity);
    setNightFactor(input.nightFactor);
  };

  const setFireworkFlash = (
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
    intensity: number,
  ): void => {
    oceanUniforms.uFireworkPos.value.set(x, y, z);
    oceanUniforms.uFireworkColor.value.copy(color);
    oceanUniforms.uFireworkIntensity.value = Math.max(0, Math.min(1.6, intensity));
  };

  const update = (dt: number): void => {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    elapsedSec += safeDt;
    oceanUniforms.uTime.value = elapsedSec;

    if (beaconInst.visible) {
      const pulse = 0.6 + 0.4 * Math.sin(elapsedSec * 3.1);
      beaconMat.emissiveIntensity = (0.75 + currentNightFactor * 1.95) * pulse;
    }
  };

  setNightFactor(0);

  return {
    group,
    update,
    setNightFactor,
    syncAtmosphere,
    setFireworkFlash,
    getElapsedSec: () => elapsedSec,
    dispose: () => {
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
