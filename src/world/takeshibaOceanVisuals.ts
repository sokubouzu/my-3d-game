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

function createSeededRand(initialSeed: number): () => number {
  let seed = initialSeed;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function finalizeSkylineTexture(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * 昼間でも精細な高層ビルらしさを表現する 512x512 ガラスカーテンウォール＆マリオン共通テクスチャ。
 */
function createDayCurtainWallTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#334458';
    ctx.fillRect(0, 0, size, size);

    const cols = 20;
    const rows = 40;
    const cw = size / cols;
    const rh = size / rows;
    const rand = createSeededRand(14831);

    for (let r = 0; r < rows; r += 1) {
      const y = r * rh;
      // スパンドレル（階間アルミパネル帯）
      ctx.fillStyle = r % 16 === 0 ? '#1f2b38' : '#263445';
      ctx.fillRect(0, y, size, Math.max(2, rh * 0.34));

      for (let c = 0; c < cols; c += 1) {
        const x = c * cw;
        const skyRef = 0.78 + rand() * 0.36;
        const cr = Math.min(130, Math.round(62 * skyRef));
        const cg = Math.min(156, Math.round(84 * skyRef));
        const cb = Math.min(188, Math.round(112 * skyRef));
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        ctx.fillRect(x + 1.5, y + rh * 0.34, cw - 3, rh * 0.62);
      }
    }
    // 縦マリオン細線
    ctx.fillStyle = '#1e2a38';
    for (let c = 0; c <= cols; c += 1) {
      ctx.fillRect(c * cw - 0.8, 0, 1.6, size);
    }
  }
  return finalizeSkylineTexture(canvas, anisotropy);
}

/**
 * 4種高精細 512x512 夜景ファサード emissiveMap 生成。
 * - 左下(0..16, size-16..size) & 左上(0..16, 0..16) の屋根参照コーナーは必ず純黒 #000000 を維持し、
 *   屋上面が黄色く発光する不具合を構造的に根絶する。
 */
function createSkylineNightEmissiveTexture(
  variant: 'office_cool' | 'tawaman_warm' | 'hotel_mixed' | 'waterfront_low',
  anisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    if (variant === 'office_cool') {
      const rand = createSeededRand(21943);
      const cols = 24;
      const rows = 48;
      const cw = size / cols;
      const rh = size / rows;
      const palette = ['#dceeff', '#f0f7ff', '#b8e4ff', '#d4e8fb', '#ffeec9'];

      for (let r = 1; r < rows - 2; r += 1) {
        // 避難階・機械階（消灯の濃い横ライン）
        if (r === 16 || r === 32) continue;
        // 深夜オフィスらしい連続フロア点灯帯
        const floorActivity = rand();
        const litProb =
          floorActivity > 0.72 ? 0.88 : floorActivity > 0.34 ? 0.48 : 0.08;
        const floorTone = palette[Math.floor(rand() * (rand() < 0.82 ? 4 : 5))];
        for (let c = 1; c < cols; c += 1) {
          if (rand() > litProb) continue;
          const blind = 0.45 + rand() * 0.55;
          ctx.globalAlpha = blind;
          ctx.fillStyle = floorTone;
          const winH = rh * 0.56;
          ctx.fillRect(c * cw + 2, r * rh + rh * 0.24, cw - 4, winH);
        }
      }
      // 1〜2F ロビーの明るい吹き抜け
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#fff0cc';
      for (let c = 1; c < cols - 1; c += 1) {
        ctx.fillRect(c * cw + 2, (rows - 2) * rh + 2, cw - 4, rh * 1.45);
      }
      // 屋上冠パラペット LED ライン
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#c8e8ff';
      ctx.fillRect(18, 4, size - 24, 5);
      ctx.globalAlpha = 1.0;
    } else if (variant === 'tawaman_warm') {
      const rand = createSeededRand(38117);
      const cols = 16;
      const rows = 52;
      const cw = size / cols;
      const rh = size / rows;
      const warmPalette = ['#ffe3a6', '#ffd07e', '#fff3d8', '#ffd89c'];

      for (let r = 1; r < rows - 2; r += 1) {
        if (r === 24) continue; // 共用スカイラウンジ下段の陰影
        for (let c = 1; c < cols; c += 1) {
          // タワマンは約38%が自然に点灯＋まれにテレビの青白い光
          if (rand() > 0.38) continue;
          const isTv = rand() < 0.09;
          ctx.globalAlpha = 0.52 + rand() * 0.48;
          ctx.fillStyle = isTv
            ? '#cbe4ff'
            : warmPalette[Math.floor(rand() * warmPalette.length)];
          ctx.fillRect(c * cw + 4, r * rh + 2, cw - 8, rh * 0.56);
        }
      }
      // 1F エントランス暖色ロビー
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#ffe5ad';
      for (let c = 1; c < cols - 1; c += 2) {
        ctx.fillRect(c * cw + 3, (rows - 2) * rh + 1, cw * 1.4, rh * 1.3);
      }
      // 控えめな屋上冠リム
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = '#ffe0a8';
      ctx.fillRect(20, 5, size - 28, 4);
      ctx.globalAlpha = 1.0;
    } else if (variant === 'hotel_mixed') {
      const rand = createSeededRand(54907);
      const cols = 20;
      const rows = 34;
      const cw = size / cols;
      const rh = size / rows;
      const hotelPalette = ['#ffe0a0', '#ffc97a', '#fff4d9', '#ffd796'];

      // 最上階スカイラウンジ（連続パノラマ窓）
      ctx.globalAlpha = 0.94;
      ctx.fillStyle = '#fff1cf';
      for (let c = 1; c < cols - 1; c += 1) {
        ctx.fillRect(c * cw + 2, rh * 1.1, cw - 4, rh * 0.72);
      }
      // 客室階（シャンパン／電球色）
      for (let r = 3; r < rows - 4; r += 1) {
        for (let c = 1; c < cols; c += 1) {
          if (rand() > 0.48) continue;
          ctx.globalAlpha = 0.42 + rand() * 0.56;
          ctx.fillStyle = hotelPalette[Math.floor(rand() * hotelPalette.length)];
          ctx.fillRect(c * cw + 2.5, r * rh + rh * 0.25, cw - 5, rh * 0.54);
        }
      }
      // 低層ポディウム 3 層の商業リテール発光
      for (let r = rows - 4; r < rows - 1; r += 1) {
        ctx.globalAlpha = r === rows - 2 ? 0.95 : 0.76;
        ctx.fillStyle = r === rows - 2 ? '#fff2cf' : '#ffdda1';
        for (let c = 1; c < cols - 1; c += 1) {
          ctx.fillRect(c * cw + 2, r * rh + 3, cw - 4, rh * 0.68);
        }
      }
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#ffdf9a';
      ctx.fillRect(18, 4, size - 24, 4);
      ctx.globalAlpha = 1.0;
    } else {
      // waterfront_low（中層ベイサイドオフィス・倉庫・プロムナード商業）
      const rand = createSeededRand(71293);
      const cols = 18;
      const rows = 18;
      const cw = size / cols;
      const rh = size / rows;
      for (let r = 1; r < rows - 2; r += 1) {
        const isLitFloor = rand() > 0.28;
        if (!isLitFloor) continue;
        const cool = rand() < 0.64;
        ctx.fillStyle = cool ? '#d8ecff' : '#ffe3ad';
        for (let c = 1; c < cols; c += 1) {
          if (rand() > 0.68) continue;
          ctx.globalAlpha = 0.45 + rand() * 0.5;
          ctx.fillRect(c * cw + 2, r * rh + rh * 0.28, cw - 4, rh * 0.46);
        }
      }
      // 1F ウォーターフロント・カフェ／ショップ帯
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#ffe6b0';
      for (let c = 1; c < cols - 1; c += 1) {
        if (rand() < 0.14) continue;
        ctx.fillRect(c * cw + 2, (rows - 2) * rh + 4, cw - 4, rh * 1.15);
      }
      ctx.globalAlpha = 1.0;
    }

    // 屋根・底面 UV (0.01, 0.01) が絶対に発光しないよう四隅のセーフゾーンを純黒で上書き
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillRect(0, size - 16, 16, 16);
  }
  return finalizeSkylineTexture(canvas, anisotropy);
}

/**
 * ゆっくり点滅する赤い航空障害灯用 64x64 グローテクスチャ。
 */
function createAviationBeaconGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, 0, h, h, h - 1);
    grad.addColorStop(0.0, 'rgba(255, 240, 235, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 70, 58, 0.96)');
    grad.addColorStop(0.52, 'rgba(255, 28, 28, 0.48)');
    grad.addColorStop(0.82, 'rgba(220, 0, 0, 0.12)');
    grad.addColorStop(1.0, 'rgba(200, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * 側面のみファサード UV [vMin..vMax] を割り当て、天面・底面を純黒コーナー (0.01, 0.01) に逃がす建築ボックス部品。
 */
function createArchitecturalBoxPart(
  w: number,
  h: number,
  d: number,
  cx: number,
  cy: number,
  cz: number,
  vMin: number,
  vMax: number,
  uScale: number,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const norm = g.attributes.normal;
  const uv = g.attributes.uv;
  if (norm && uv) {
    for (let i = 0; i < norm.count; i += 1) {
      if (Math.abs(norm.getY(i)) > 0.5) {
        uv.setXY(i, 0.01, 0.01);
      } else {
        const u = uv.getX(i);
        const v = uv.getY(i);
        uv.setXY(i, 0.05 + u * uScale * 0.9, vMin + v * (vMax - vMin));
      }
    }
    uv.needsUpdate = true;
  }
  g.translate(cx, cy, cz);
  return g;
}

/**
 * 3面直交クロスカード（航空障害灯グロー用）。
 */
function createBeaconCrossedCardGeometry(size: number): THREE.BufferGeometry {
  const pXY = new THREE.PlaneGeometry(size, size);
  const pYZ = new THREE.PlaneGeometry(size, size);
  pYZ.rotateY(Math.PI * 0.5);
  const pXZ = new THREE.PlaneGeometry(size, size);
  pXZ.rotateX(Math.PI * 0.5);
  return mergeSimpleGeometries([pXY, pYZ, pXZ], true);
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
const _windowLitColor = new THREE.Color(0xffffff);
const _towerWarmGlow = new THREE.Color(0xff6622);
const _towerDeckGlow = new THREE.Color(0xffd9a6);
const _towerGlassGlow = new THREE.Color(0xfff3cf);
const _shoreWarmGlow = new THREE.Color(0xffe0a8);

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
  // 2. 対岸の東京ベイサイド 3層摩天楼スカイライン＆精細東京タワー＆点滅航空障害灯
  //    - 4 建築タイプ × 共有 512px 昼カーテンウォール + 4種 512px 夜景 emissiveMap（4 DC）
  //    - 対岸護岸 + 72 多色ウォーターフロント光粒（2 DC）
  //    - 東京タワー（赤白トラス + 展望台ガラス照明、3 DC）
  //    - ゆっくり点滅する赤い航空障害灯（2 位相、fog:false、夜間のみ 2 DC）
  // =========================================================================
  const skylineGroup = new THREE.Group();
  skylineGroup.name = 'TakeshibaOppositeShoreSkyline';
  group.add(skylineGroup);

  const dayCurtainMap = trackTex(createDayCurtainWallTexture(aniso));
  const facadeVariants = [
    'office_cool',
    'tawaman_warm',
    'hotel_mixed',
    'waterfront_low',
  ] as const;
  type SkylineVariantKey = (typeof facadeVariants)[number];

  const skylineMats: THREE.MeshStandardMaterial[] = [];
  const skylineVariantGeos: THREE.BufferGeometry[] = [];

  for (let v = 0; v < facadeVariants.length; v += 1) {
    const key: SkylineVariantKey = facadeVariants[v];
    const emissiveTex = trackTex(createSkylineNightEmissiveTexture(key, aniso));
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: key === 'office_cool' ? 0x6f87a0 : key === 'tawaman_warm' ? 0x867e7a : 0x768292,
        map: dayCurtainMap,
        emissive: 0x000000,
        emissiveMap: emissiveTex,
        emissiveIntensity: 0,
        roughness: key === 'office_cool' ? 0.44 : 0.62,
        metalness: key === 'office_cool' ? 0.34 : 0.2,
        envMapIntensity: 0.62,
      }),
    );
    skylineMats.push(mat);

    const parts: THREE.BufferGeometry[] = [];
    if (key === 'office_cool') {
      // オフィス超高層：メインシャフト＋セットバック上段＋ペントハウス＋スリムアンテナ
      parts.push(
        createArchitecturalBoxPart(1.0, 0.78, 1.0, 0, 0.39, 0, 0.02, 0.78, 1.0),
        createArchitecturalBoxPart(0.78, 0.16, 0.78, 0, 0.86, 0, 0.78, 0.99, 0.78),
        createArchitecturalBoxPart(0.48, 0.06, 0.48, 0, 0.97, 0, 0.0, 0.02, 0.1),
        makeCylGeo(0.018, 0.032, 0.16, 6, 0, 1.08, 0),
      );
    } else if (key === 'tawaman_warm') {
      // タワーマンション：スリム高層＋クラウン段差＋ヘリパッドパラペット
      parts.push(
        createArchitecturalBoxPart(1.0, 0.88, 0.92, 0, 0.44, 0, 0.02, 0.88, 1.0),
        createArchitecturalBoxPart(0.84, 0.08, 0.78, 0, 0.92, 0, 0.88, 0.99, 0.84),
        createArchitecturalBoxPart(0.64, 0.04, 0.62, 0, 0.98, 0, 0.0, 0.02, 0.1),
      );
    } else if (key === 'hotel_mixed') {
      // 複合ホテル：広い低層商業ポディウム＋上層ホテルタワー＋最上階スカイラウンジ
      parts.push(
        createArchitecturalBoxPart(1.16, 0.24, 1.08, 0, 0.12, 0, 0.01, 0.26, 1.0),
        createArchitecturalBoxPart(0.86, 0.68, 0.82, 0, 0.58, 0, 0.26, 0.9, 0.86),
        createArchitecturalBoxPart(0.78, 0.08, 0.74, 0, 0.96, 0, 0.9, 0.995, 0.78),
      );
    } else {
      // ウォーターフロント中層：オフィス/商業ブロック＋屋上パラペット＋機械室
      parts.push(
        createArchitecturalBoxPart(1.0, 0.86, 1.0, 0, 0.43, 0, 0.02, 0.96, 1.0),
        createArchitecturalBoxPart(1.04, 0.06, 1.04, 0, 0.89, 0, 0.0, 0.02, 0.1),
        createArchitecturalBoxPart(0.42, 0.08, 0.42, 0.12, 0.96, -0.08, 0.0, 0.02, 0.1),
      );
    }
    skylineVariantGeos.push(trackGeo(mergeSimpleGeometries(parts, true)));
  }

  interface SkylineTowerDef {
    readonly x: number;
    readonly z: number;
    readonly w: number;
    readonly h: number;
    readonly d: number;
    readonly rotY: number;
    readonly shade: number;
    readonly hasBeacon: boolean;
    readonly beaconAtCorners: boolean;
  }

  const buckets: SkylineTowerDef[][] = [[], [], [], []];
  const rand = createSeededRand(918273);

  const pushTower = (variantIdx: number, def: SkylineTowerDef): void => {
    buckets[variantIdx].push(def);
  };

  // レイヤー1：前列ウォーターフロント中層帯（Z ∈ [-278, -296], h = 16..40m）
  for (let i = 0; i < 28; i += 1) {
    const t = i / 27;
    const x = -285 + t * 600 + (rand() - 0.5) * 14;
    // 東京タワー周辺（X ≈ -96）の視界コリドーを確保
    if (Math.abs(x + 96) < 20) continue;
    const h = 16 + rand() * 24;
    const w = 13 + rand() * 14;
    const d = 11 + rand() * 10;
    const z = -278 - rand() * 18;
    const rotY = (rand() - 0.5) * 0.14;
    const variantIdx = rand() < 0.65 ? 3 : 2;
    pushTower(variantIdx, {
      x,
      z,
      w,
      h,
      d,
      rotY,
      shade: 0.8 + rand() * 0.28,
      hasBeacon: false,
      beaconAtCorners: false,
    });
  }

  // レイヤー2：中列メトロポリタン高層帯（Z ∈ [-300, -338], h = 42..92m）
  for (let i = 0; i < 32; i += 1) {
    const t = i / 31;
    const x = -295 + t * 620 + (rand() - 0.5) * 16;
    if (Math.abs(x + 96) < 19) continue;
    const clusterPeak =
      Math.exp(-Math.pow((x - 32) / 96, 2)) * 0.72 +
      Math.exp(-Math.pow((x + 178) / 76, 2)) * 0.55 +
      Math.exp(-Math.pow((x - 196) / 86, 2)) * 0.6;
    const h = 42 + clusterPeak * 34 + rand() * 22;
    const w = 14 + rand() * 13;
    const d = 13 + rand() * 12;
    const z = -300 - rand() * 38;
    const rotY = (rand() - 0.5) * 0.18;
    const r = rand();
    const variantIdx = r < 0.36 ? 0 : r < 0.68 ? 1 : 2;
    pushTower(variantIdx, {
      x,
      z,
      w,
      h,
      d,
      rotY,
      shade: 0.76 + rand() * 0.32,
      hasBeacon: h > 64,
      beaconAtCorners: variantIdx === 1 && h > 72,
    });
  }

  // レイヤー3：後列超高層ランドマーク帯（Z ∈ [-342, -396], h = 84..142m）
  for (let i = 0; i < 24; i += 1) {
    const t = i / 23;
    const x = -300 + t * 630 + (rand() - 0.5) * 18;
    if (Math.abs(x + 96) < 22) continue;
    const clusterPeak =
      Math.exp(-Math.pow((x - 24) / 110, 2)) * 0.8 +
      Math.exp(-Math.pow((x + 185) / 82, 2)) * 0.62 +
      Math.exp(-Math.pow((x - 210) / 90, 2)) * 0.68;
    const h = 84 + clusterPeak * 36 + rand() * 24;
    const w = 16 + rand() * 14;
    const d = 14 + rand() * 13;
    const z = -342 - rand() * 54;
    const rotY = (rand() - 0.5) * 0.2;
    const variantIdx = rand() < 0.56 ? 0 : 1;
    pushTower(variantIdx, {
      x,
      z,
      w,
      h,
      d,
      rotY,
      shade: 0.74 + rand() * 0.34,
      hasBeacon: true,
      beaconAtCorners: variantIdx === 1,
    });
  }

  const dummy = new THREE.Object3D();
  const instColor = new THREE.Color();
  const beaconCoordsA: Array<{ x: number; y: number; z: number }> = [];
  const beaconCoordsB: Array<{ x: number; y: number; z: number }> = [];

  for (let v = 0; v < facadeVariants.length; v += 1) {
    const list = buckets[v];
    if (list.length === 0) continue;
    const inst = new THREE.InstancedMesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >(skylineVariantGeos[v], skylineMats[v], list.length);
    inst.name = `TakeshibaSkyline_${facadeVariants[v]}_Inst`;
    inst.castShadow = false;
    inst.receiveShadow = false;

    for (let i = 0; i < list.length; i += 1) {
      const tw = list[i];
      dummy.position.set(tw.x, TAKESHIBA_WATER_Y + 2.0, tw.z);
      dummy.rotation.set(0, tw.rotY, 0);
      dummy.scale.set(tw.w, tw.h, tw.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      instColor.setRGB(tw.shade * 0.92, tw.shade * 0.96, tw.shade);
      inst.setColorAt(i, instColor);

      if (tw.hasBeacon) {
        const targetArr = (v + i) % 2 === 0 ? beaconCoordsA : beaconCoordsB;
        if (v === 0) {
          // オフィスタワーはアンテナ先端に赤色航空障害灯
          targetArr.push({
            x: tw.x,
            y: TAKESHIBA_WATER_Y + 2.0 + tw.h * 1.165,
            z: tw.z,
          });
        } else if (tw.beaconAtCorners) {
          const hw = tw.w * 0.42;
          const hd = tw.d * 0.38;
          const cosR = Math.cos(tw.rotY);
          const sinR = Math.sin(tw.rotY);
          targetArr.push({
            x: tw.x + hw * cosR - hd * sinR,
            y: TAKESHIBA_WATER_Y + 2.0 + tw.h * 0.99,
            z: tw.z - hw * sinR + hd * cosR,
          });
          targetArr.push({
            x: tw.x - hw * cosR - hd * sinR,
            y: TAKESHIBA_WATER_Y + 2.0 + tw.h * 0.99,
            z: tw.z + hw * sinR + hd * cosR,
          });
        } else {
          targetArr.push({
            x: tw.x,
            y: TAKESHIBA_WATER_Y + 2.0 + tw.h * 1.01,
            z: tw.z,
          });
        }
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    skylineGroup.add(inst);
  }

  // 対岸の護岸土台（ビル群の足元を締める低層ライン・1 DC）
  const farShoreBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26313d,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.06,
      envMapIntensity: 0.45,
    }),
  );
  const farShoreMesh = new THREE.Mesh(
    trackGeo(makeBoxGeo(680, 4.4, 146, 12, TAKESHIBA_WATER_Y + 1.8, -342)),
    farShoreBaseMat,
  );
  farShoreMesh.name = 'TakeshibaFarShoreLine';
  farShoreMesh.castShadow = false;
  skylineGroup.add(farShoreMesh);

  // 夜間のみ点灯する対岸ウォーターフロントの多色な光の粒（72 基・1 DC InstancedMesh）
  const shoreLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );
  const shoreLightCount = 72;
  const shoreLightInst = new THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >(
    trackGeo(new THREE.BoxGeometry(2.4, 0.85, 0.8)),
    shoreLightMat,
    shoreLightCount,
  );
  shoreLightInst.name = 'TakeshibaFarShoreLightsInst';
  shoreLightInst.castShadow = false;
  shoreLightInst.visible = false;
  const shoreLightPalette = [0xffcf78, 0xfff0c9, 0x9ed8ff, 0xffe0a6];
  for (let i = 0; i < shoreLightCount; i += 1) {
    const lx = -282 + (i / (shoreLightCount - 1)) * 588;
    dummy.position.set(lx, TAKESHIBA_WATER_Y + 4.35, -269.5);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.75 + (i % 3) * 0.25, 1.0, 1.0);
    dummy.updateMatrix();
    shoreLightInst.setMatrixAt(i, dummy.matrix);
    instColor.setHex(shoreLightPalette[i % shoreLightPalette.length]);
    shoreLightInst.setColorAt(i, instColor);
  }
  shoreLightInst.instanceMatrix.needsUpdate = true;
  if (shoreLightInst.instanceColor) shoreLightInst.instanceColor.needsUpdate = true;
  skylineGroup.add(shoreLightInst);

  // 東京タワー風ランドマーク（曲線エッフェル調トラス＋赤白塗り分け＋展望台ガラス照明・3 DC）
  const towerX = -96;
  const towerZ = -296;
  const towerBaseY = TAKESHIBA_WATER_Y + 2.0;

  const towerRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd94326,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.44,
      metalness: 0.36,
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
  const towerDeckGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4d63,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.45,
      envMapIntensity: 0.9,
    }),
  );

  const towerRedParts: THREE.BufferGeometry[] = [];
  const towerWhiteParts: THREE.BufferGeometry[] = [];
  const towerGlassParts: THREE.BufferGeometry[] = [];

  const appendTowerLegSegment = (
    target: THREE.BufferGeometry[],
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    rTop: number,
    rBot: number,
  ): void => {
    const start = new THREE.Vector3(ax, ay, az);
    const end = new THREE.Vector3(bx, by, bz);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 0.01) return;
    const center = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const cyl = new THREE.CylinderGeometry(rTop, rBot, len, 6);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize(),
    );
    cyl.applyQuaternion(q);
    cyl.translate(center.x, center.y, center.z);
    target.push(cyl);
  };

  // 4本脚の2段カーブテーパー（±13.5m -> ±6.6m at Y=28m -> ±4.4m at Y=52m）
  const legCorners: ReadonlyArray<readonly [number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (let i = 0; i < legCorners.length; i += 1) {
    const [sx, sz] = legCorners[i];
    appendTowerLegSegment(
      towerRedParts,
      sx * 13.5, 0, sz * 13.5,
      sx * 6.6, 28, sz * 6.6,
      1.35, 2.25,
    );
    appendTowerLegSegment(
      towerRedParts,
      sx * 6.6, 28, sz * 6.6,
      sx * 4.4, 52, sz * 4.4,
      0.95, 1.35,
    );
  }
  // アーチ状クロス梁＋X字ブレース
  towerRedParts.push(
    makeBoxGeo(17.5, 2.0, 1.9, 0, 16, 9.2),
    makeBoxGeo(17.5, 2.0, 1.9, 0, 16, -9.2),
    makeBoxGeo(1.9, 2.0, 17.5, 9.2, 16, 0),
    makeBoxGeo(1.9, 2.0, 17.5, -9.2, 16, 0),
    makeBoxGeo(12.2, 1.4, 1.4, 0, 32, 6.2),
    makeBoxGeo(12.2, 1.4, 1.4, 0, 32, -6.2),
    makeBoxGeo(1.4, 1.4, 12.2, 6.2, 32, 0),
    makeBoxGeo(1.4, 1.4, 12.2, -6.2, 32, 0),
  );
  for (const side of [-1, 1]) {
    appendTowerLegSegment(towerRedParts, -6.4, 28, side * 6.4, 4.4, 50, side * 4.4, 0.34, 0.34);
    appendTowerLegSegment(towerRedParts, 6.4, 28, side * 6.4, -4.4, 50, side * 4.4, 0.34, 0.34);
    appendTowerLegSegment(towerRedParts, side * 6.4, 28, -6.4, side * 4.4, 50, 4.4, 0.34, 0.34);
    appendTowerLegSegment(towerRedParts, side * 6.4, 28, 6.4, side * 4.4, 50, -4.4, 0.34, 0.34);
  }

  // 赤白インターナショナルオレンジ＆ホワイト交互タワー胴体（Y = 52..138m）
  towerWhiteParts.push(makeCylGeo(3.6, 5.2, 22, 4, 0, 65, 0, 0, Math.PI * 0.25, 0));
  towerRedParts.push(makeCylGeo(2.3, 3.6, 20, 4, 0, 86, 0, 0, Math.PI * 0.25, 0));
  towerWhiteParts.push(makeCylGeo(1.15, 2.0, 16, 6, 0, 109, 0));
  towerRedParts.push(makeCylGeo(0.24, 0.95, 21, 6, 0, 127.5, 0));

  // 2段展望台フレーム（メインデッキ Y=51 / トップデッキ Y=98）
  towerWhiteParts.push(
    makeBoxGeo(12.6, 1.3, 12.6, 0, 48.8, 0),
    makeBoxGeo(12.4, 1.2, 12.4, 0, 53.6, 0),
    makeBoxGeo(7.6, 1.0, 7.6, 0, 96.2, 0),
    makeBoxGeo(7.2, 1.0, 7.2, 0, 100.0, 0),
  );
  // 展望台ガラス照明帯＋最上部クラウンライトリング
  towerGlassParts.push(
    makeBoxGeo(11.6, 3.6, 11.6, 0, 51.2, 0),
    makeBoxGeo(6.8, 2.9, 6.8, 0, 98.1, 0),
    makeCylGeo(2.9, 3.1, 0.9, 12, 0, 101.0, 0),
  );

  const towerRedMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(towerRedParts, true)),
    towerRedMat,
  );
  towerRedMesh.name = 'TakeshibaTokyoTowerRed';
  towerRedMesh.position.set(towerX, towerBaseY, towerZ);
  towerRedMesh.castShadow = false;
  skylineGroup.add(towerRedMesh);

  const towerWhiteMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(towerWhiteParts, true)),
    towerWhiteMat,
  );
  towerWhiteMesh.name = 'TakeshibaTokyoTowerWhite';
  towerWhiteMesh.position.set(towerX, towerBaseY, towerZ);
  towerWhiteMesh.castShadow = false;
  skylineGroup.add(towerWhiteMesh);

  const towerDeckGlassMesh = new THREE.Mesh(
    trackGeo(mergeSimpleGeometries(towerGlassParts, true)),
    towerDeckGlassMat,
  );
  towerDeckGlassMesh.name = 'TakeshibaTokyoTowerDeckGlass';
  towerDeckGlassMesh.position.set(towerX, towerBaseY, towerZ);
  towerDeckGlassMesh.castShadow = false;
  skylineGroup.add(towerDeckGlassMesh);

  // 東京タワー先端＆上段デッキ隅の赤色航空障害灯
  beaconCoordsA.push({ x: towerX, y: towerBaseY + 138.5, z: towerZ });
  beaconCoordsB.push(
    { x: towerX + 3.7, y: towerBaseY + 100.8, z: towerZ + 3.7 },
    { x: towerX - 3.7, y: towerBaseY + 100.8, z: towerZ + 3.7 },
  );

  // ゆっくり点滅する赤い航空障害灯（2位相・fog:false・toneMapped:false・depthWrite:false・夜間のみ2 DC）
  const beaconGlowTex = trackTex(createAviationBeaconGlowTexture());
  const beaconCardGeo = trackGeo(createBeaconCrossedCardGeometry(3.8));

  const createBeaconInst = (
    name: string,
    coords: ReadonlyArray<{ x: number; y: number; z: number }>,
  ): {
    inst: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    mat: THREE.MeshBasicMaterial;
  } => {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2828,
        map: beaconGlowTex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    const inst = new THREE.InstancedMesh<
      THREE.BufferGeometry,
      THREE.MeshBasicMaterial
    >(beaconCardGeo, mat, Math.max(1, coords.length));
    inst.name = name;
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.frustumCulled = false;
    inst.visible = false;
    for (let i = 0; i < coords.length; i += 1) {
      const bc = coords[i];
      dummy.position.set(bc.x, bc.y, bc.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(i === coords.length - 1 && name.endsWith('_A') ? 1.45 : 1.0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    skylineGroup.add(inst);
    return { inst, mat };
  };

  const beaconA = createBeaconInst('TakeshibaSkylineBeacons_A', beaconCoordsA);
  const beaconB = createBeaconInst('TakeshibaSkylineBeacons_B', beaconCoordsB);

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

    // 対岸 4 タイプ高層ビルの精細な窓明かり（emissive は白乗算でテクスチャ本来の色温度を再現）
    if (nightLit > 0.01) {
      for (let v = 0; v < skylineMats.length; v += 1) {
        const mat = skylineMats[v];
        const shade = 0.28 - nightLit * 0.16;
        mat.color.setRGB(shade * 0.86, shade * 0.94, shade * 1.12);
        mat.emissive.copy(_windowLitColor);
        mat.emissiveIntensity = nightLit * (v === 0 ? 1.55 : v === 2 ? 1.48 : 1.4);
      }

      towerRedMat.emissive.copy(_towerWarmGlow);
      towerRedMat.emissiveIntensity = nightLit * 1.45;
      towerWhiteMat.emissive.copy(_towerDeckGlow);
      towerWhiteMat.emissiveIntensity = nightLit * 1.05;
      towerDeckGlassMat.emissive.copy(_towerGlassGlow);
      towerDeckGlassMat.emissiveIntensity = nightLit * 1.9;

      shoreLightInst.visible = true;
      shoreLightMat.emissive.copy(_shoreWarmGlow);
      shoreLightMat.emissiveIntensity = nightLit * 1.7;

      beaconA.inst.visible = true;
      beaconB.inst.visible = true;
    } else {
      for (let v = 0; v < skylineMats.length; v += 1) {
        const mat = skylineMats[v];
        if (v === 0) mat.color.setHex(0x6f87a0);
        else if (v === 1) mat.color.setHex(0x867e7a);
        else mat.color.setHex(0x768292);
        mat.emissive.copy(_unlitBlack);
        mat.emissiveIntensity = 0;
      }

      towerRedMat.emissive.copy(_unlitBlack);
      towerRedMat.emissiveIntensity = 0;
      towerWhiteMat.emissive.copy(_unlitBlack);
      towerWhiteMat.emissiveIntensity = 0;
      towerDeckGlassMat.emissive.copy(_unlitBlack);
      towerDeckGlassMat.emissiveIntensity = 0;

      shoreLightInst.visible = false;
      shoreLightMat.emissive.copy(_unlitBlack);
      shoreLightMat.emissiveIntensity = 0;

      beaconA.inst.visible = false;
      beaconB.inst.visible = false;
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

    // ゆっくり点滅する赤い航空障害灯（約 0.55Hz、A/B 交互位相）
    if (beaconA.inst.visible) {
      const waveA = 0.5 + 0.5 * Math.sin(elapsedSec * 3.45);
      const waveB = 0.5 + 0.5 * Math.sin(elapsedSec * 3.45 + Math.PI);
      const pulseA = Math.pow(waveA, 1.6);
      const pulseB = Math.pow(waveB, 1.6);
      beaconA.mat.opacity = 0.14 + 0.86 * pulseA;
      beaconB.mat.opacity = 0.14 + 0.86 * pulseB;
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
