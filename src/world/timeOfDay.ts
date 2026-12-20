import * as THREE from 'three';
import type { WeatherLightingModifier } from './weather';

export type TimeOfDayMode = 'morning' | 'day' | 'sunset' | 'night';
export type AtmosphereAreaProfile = 'city' | 'takeshiba' | 'island';

export interface TimeOfDayPreset {
  mode: TimeOfDayMode;
  labelJa: string;
  labelEn: string;
  skyZenith: THREE.Color;
  skyHorizon: THREE.Color;
  skyGround: THREE.Color;
  /** 曇天・雨天時の空トーン基準 */
  overcastZenith: THREE.Color;
  overcastHorizon: THREE.Color;
  overcastFog: THREE.Color;
  /** 濃霧時の霧＆空一体色 */
  denseFogColor: THREE.Color;
  sunDiscColor: THREE.Color;
  sunDiscStrength: number;
  starStrength: number;
  fogColor: THREE.Color;
  fogDensity: number;
  dirColor: THREE.Color;
  dirIntensity: number;
  /** 操作対象からの太陽光/月光オフセットベクトル */
  sunOffset: THREE.Vector3;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
  envIntensity: number;
  /** PHASE 5-WTH1: ACESFilmic トーンマッピング基準露出 */
  exposure: number;
  /** 0 = 昼, 0.62 = 夕方, 1.0 = 夜（街灯・窓・信号の夜間発光強度） */
  nightFactor: number;
  /** 0 = 昼（消灯）, 0.82 = 夕方（点灯）, 1.0 = 夜（全灯） */
  headlightFactor: number;
}

export const TIME_OF_DAY_ORDER: readonly TimeOfDayMode[] = [
  'morning',
  'day',
  'sunset',
  'night',
];

export const TIME_OF_DAY_LABELS: Record<
  TimeOfDayMode,
  { ja: string; en: string }
> = {
  morning: { ja: '朝', en: 'MORNING' },
  day: { ja: '昼', en: 'DAY' },
  sunset: { ja: '夕方', en: 'SUNSET' },
  night: { ja: '夜', en: 'NIGHT' },
};

/** FIX-LIGHTING-TONE / FIX-STATION-LIGHTING: 昼・晴れ基準の単一ソース定数（renderer.ts / scene.ts / environment.ts と完全統一） */
export const DAY_DEFAULT_EXPOSURE = 1.20;
export const DAY_DEFAULT_DIR_INTENSITY = 2.75;
export const DAY_DEFAULT_HEMI_INTENSITY = 0.98;
export const DAY_DEFAULT_ENV_INTENSITY = 1.06;
export const DAY_DEFAULT_FOG_COLOR_HEX = 0xcce6fc;
export const DAY_DEFAULT_FOG_DENSITY = 0.00145;
/** 外部 HDRI 切替時用の予備 IBL 補正係数（単一校正済み PMREM 時は 1.0） */
const HDRI_IBL_COMPENSATION_SCALE = 1.28;

const PRESETS: Record<TimeOfDayMode, TimeOfDayPreset> = {
  morning: {
    mode: 'morning',
    labelJa: '朝',
    labelEn: 'MORNING',
    skyZenith: new THREE.Color(0x3a7bd5),
    skyHorizon: new THREE.Color(0xf4dbc4),
    skyGround: new THREE.Color(0x8a95a3),
    overcastZenith: new THREE.Color(0x7d8a9c),
    overcastHorizon: new THREE.Color(0xb8bec8),
    overcastFog: new THREE.Color(0xaab4c0),
    denseFogColor: new THREE.Color(0xd2dae0),
    sunDiscColor: new THREE.Color(0xffe7b8),
    sunDiscStrength: 1.2,
    starStrength: 0.0,
    fogColor: new THREE.Color(0xdce4f0),
    fogDensity: 0.0019,
    dirColor: new THREE.Color(0xffe4bc),
    dirIntensity: 2.15,
    sunOffset: new THREE.Vector3(34, 15, -14),
    hemiSkyColor: new THREE.Color(0xc2dcff),
    hemiGroundColor: new THREE.Color(0x7a828d),
    hemiIntensity: 0.78,
    envIntensity: 0.86,
    exposure: 1.14,
    nightFactor: 0.06,
    headlightFactor: 0.0,
  },
  day: {
    mode: 'day',
    labelJa: '昼',
    labelEn: 'DAY',
    skyZenith: new THREE.Color(0x2674d8),
    skyHorizon: new THREE.Color(0xd8eefc),
    skyGround: new THREE.Color(0x9aa9b8),
    overcastZenith: new THREE.Color(0x7c8a99),
    overcastHorizon: new THREE.Color(0xb2bcc7),
    overcastFog: new THREE.Color(0xa6b1bd),
    denseFogColor: new THREE.Color(0xc8d3dc),
    sunDiscColor: new THREE.Color(0xfff7df),
    sunDiscStrength: 1.05,
    starStrength: 0.0,
    fogColor: new THREE.Color(DAY_DEFAULT_FOG_COLOR_HEX),
    fogDensity: DAY_DEFAULT_FOG_DENSITY,
    dirColor: new THREE.Color(0xfff7e8),
    dirIntensity: DAY_DEFAULT_DIR_INTENSITY,
    sunOffset: new THREE.Vector3(26, 26, 16),
    hemiSkyColor: new THREE.Color(0xb6deff),
    hemiGroundColor: new THREE.Color(0x8a929c),
    hemiIntensity: DAY_DEFAULT_HEMI_INTENSITY,
    envIntensity: DAY_DEFAULT_ENV_INTENSITY,
    exposure: DAY_DEFAULT_EXPOSURE,
    nightFactor: 0.0,
    headlightFactor: 0.0,
  },
  sunset: {
    mode: 'sunset',
    labelJa: '夕方',
    labelEn: 'SUNSET',
    skyZenith: new THREE.Color(0x2e3b6e),
    skyHorizon: new THREE.Color(0xf07a42),
    skyGround: new THREE.Color(0x52363a),
    overcastZenith: new THREE.Color(0x4c4c5d),
    overcastHorizon: new THREE.Color(0x9b7e7c),
    overcastFog: new THREE.Color(0x8c7372),
    denseFogColor: new THREE.Color(0xb58e7e),
    sunDiscColor: new THREE.Color(0xffb35c),
    sunDiscStrength: 1.35,
    starStrength: 0.12,
    fogColor: new THREE.Color(0xd87b52),
    fogDensity: 0.0029,
    dirColor: new THREE.Color(0xff9b54),
    dirIntensity: 1.48,
    sunOffset: new THREE.Vector3(-34, 12, -16),
    hemiSkyColor: new THREE.Color(0xffb07c),
    hemiGroundColor: new THREE.Color(0x4c3c48),
    hemiIntensity: 0.68,
    envIntensity: 0.56,
    exposure: 1.05,
    nightFactor: 0.62,
    headlightFactor: 0.82,
  },
  night: {
    mode: 'night',
    labelJa: '夜',
    labelEn: 'NIGHT',
    skyZenith: new THREE.Color(0x091126),
    skyHorizon: new THREE.Color(0x1c3158),
    skyGround: new THREE.Color(0x141f33),
    overcastZenith: new THREE.Color(0x101829),
    overcastHorizon: new THREE.Color(0x223048),
    overcastFog: new THREE.Color(0x1b283f),
    denseFogColor: new THREE.Color(0x273752),
    sunDiscColor: new THREE.Color(0xd2e4ff),
    sunDiscStrength: 0.95,
    starStrength: 1.0,
    fogColor: new THREE.Color(0x14223d),
    fogDensity: 0.0029,
    dirColor: new THREE.Color(0xa2c4fa),
    dirIntensity: 0.76,
    sunOffset: new THREE.Vector3(22, 26, -24),
    hemiSkyColor: new THREE.Color(0x4a6aa8),
    hemiGroundColor: new THREE.Color(0x2a364c),
    hemiIntensity: 0.82,
    envIntensity: 0.38,
    exposure: 1.08,
    nightFactor: 1.0,
    headlightFactor: 1.0,
  },
};

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalDir;
  void main() {
    vLocalDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunStrength;
  varying vec3 vLocalDir;

  void main() {
    vec3 dir = normalize(vLocalDir);
    float h = dir.y;

    vec3 col;
    if (h >= 0.0) {
      float t = pow(clamp(h, 0.0, 1.0), 0.55);
      col = mix(uHorizonColor, uZenithColor, t);
    } else {
      float t = clamp(-h * 3.0, 0.0, 1.0);
      col = mix(uHorizonColor, uGroundColor, t);
    }

    // 太陽・月のグローディスク
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float sunGlow = pow(sunDot, 12.0) * 0.38 * uSunStrength;
    float sunCore = smoothstep(0.9965, 0.9992, sunDot) * 1.1 * uSunStrength;
    col += uSunColor * (sunGlow + sunCore);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * PHASE 5-FIX4a: 夜空の星用 64x64 放射状ソフト円形グラデーション＋中心輝点テクスチャ。
 * 四角いブロック星を廃止し、丸く自然な点光源の瞬きを表現する（約 21KB VRAM）。
 */
function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half - 1);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.16, 'rgba(255, 255, 255, 0.94)');
    grad.addColorStop(0.36, 'rgba(232, 242, 255, 0.42)');
    grad.addColorStop(0.65, 'rgba(190, 214, 255, 0.10)');
    grad.addColorStop(1.0, 'rgba(160, 195, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * PHASE 5-FIX4a: 上半球に自然な色温度・等級ばらつきを持つ星空ジオメトリを生成する。
 */
function createStarFieldGeometry(starCount: number, radius: number): THREE.BufferGeometry {
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);

  // 決定論的 LCG で毎起動安定した美しい星空配置を生成
  let seed = 48271;
  const nextRand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 自然な恒星色パレット（純白・淡青白・微暖色）
  const palette: ReadonlyArray<[number, number, number]> = [
    [1.0, 1.0, 1.0], // 純白
    [0.86, 0.93, 1.0], // 淡青白 (B/A型)
    [0.78, 0.88, 1.0], // 青白
    [1.0, 0.96, 0.88], // 淡黄白 (F/G型)
    [1.0, 0.89, 0.74], // 微暖色 (K型)
  ];

  for (let i = 0; i < starCount; i += 1) {
    // 地平線付近 (y < 0.09) を避け、上半球へ面積一様分布
    const sinElev = 0.09 + nextRand() * 0.905;
    const cosElev = Math.sqrt(Math.max(0, 1 - sinElev * sinElev));
    const azimuth = nextRand() * Math.PI * 2;

    const x = Math.cos(azimuth) * cosElev * radius;
    const y = sinElev * radius;
    const z = Math.sin(azimuth) * cosElev * radius;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    // 低高度は地平もやで自然に減衰 + べき乗分布で1等星〜微光星の輝度差を演出
    const horizonFade = THREE.MathUtils.smoothstep(sinElev, 0.09, 0.36);
    const magRoll = nextRand();
    const brightness = (0.28 + Math.pow(magRoll, 2.3) * 0.72) * horizonFade;

    const tintRoll = nextRand();
    const tintIdx =
      tintRoll < 0.42
        ? 0
        : tintRoll < 0.68
          ? 1
          : tintRoll < 0.80
            ? 2
            : tintRoll < 0.93
              ? 3
              : 4;
    const [tr, tg, tb] = palette[tintIdx];

    colors[i * 3] = tr * brightness;
    colors[i * 3 + 1] = tg * brightness;
    colors[i * 3 + 2] = tb * brightness;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * PHASE 5-WTH1: 晴天・夕方の太陽ディスク＋柔らかい太陽光グロー用 128x128 放射状テクスチャ（約 85KB VRAM）。
 * Poly Haven HDRI 背景表示中も太陽光方向を直感的に視認可能にし、曇り/小雨/本降り/霧/夜間は非表示（0 DC）。
 */
function createSunGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 254, 246, 1.0)');
    grad.addColorStop(0.09, 'rgba(255, 250, 232, 0.96)');
    grad.addColorStop(0.16, 'rgba(255, 238, 198, 0.58)');
    grad.addColorStop(0.34, 'rgba(255, 224, 168, 0.22)');
    grad.addColorStop(0.64, 'rgba(255, 212, 148, 0.06)');
    grad.addColorStop(1.0, 'rgba(255, 204, 136, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface TimeOfDayCallbacks {
  setDayHdriBackgroundVisible: (visible: boolean) => boolean;
  setToneMappingExposure?: (exposure: number) => void;
}

/**
 * 3-G / 5-A / 5-WTH1: 昼 / 夕方 / 夜 の時間帯切替および天候モディファイア連動の環境トランジション制御。
 * - スカイドーム（1ドローコール・トーンマップ一致シェーダ）・太陽グロー（晴天/夕方のみ+1DC）・
 *   FogExp2・太陽光/月光・環境光・IBL強度・露出をゼロアロケーションで補間し、
 *   晴れ・曇り・小雨・本降り・霧の全15組み合わせを破綻なく表現する。
 */
export class TimeOfDayController {
  private readonly scene: THREE.Scene;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly callbacks: TimeOfDayCallbacks;

  private readonly skyDome: THREE.Mesh;
  private readonly skyGeo: THREE.SphereGeometry;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly sunGlowTex: THREE.CanvasTexture;
  private readonly sunGlowMat: THREE.SpriteMaterial;
  private readonly sunGlowSprite: THREE.Sprite;
  private readonly starField: THREE.Points;
  private readonly starGeo: THREE.BufferGeometry;
  private readonly starMat: THREE.PointsMaterial;
  private readonly starTex: THREE.CanvasTexture;

  private mode: TimeOfDayMode = 'day';
  private isTransitioning = false;

  // ゼロアロケーション補間用の時間帯ベース現在値
  private readonly curZenith = PRESETS.day.skyZenith.clone();
  private readonly curHorizon = PRESETS.day.skyHorizon.clone();
  private readonly curGround = PRESETS.day.skyGround.clone();
  private readonly curOvercastZenith = PRESETS.day.overcastZenith.clone();
  private readonly curOvercastHorizon = PRESETS.day.overcastHorizon.clone();
  private readonly curOvercastFog = PRESETS.day.overcastFog.clone();
  private readonly curDenseFogColor = PRESETS.day.denseFogColor.clone();
  private readonly curSunDisc = PRESETS.day.sunDiscColor.clone();
  private curSunDiscStrength = PRESETS.day.sunDiscStrength;
  private curStarStrength = PRESETS.day.starStrength;

  private readonly curFogColor = PRESETS.day.fogColor.clone();
  private curFogDensity = PRESETS.day.fogDensity;

  private readonly curDirColor = PRESETS.day.dirColor.clone();
  private curDirIntensity = PRESETS.day.dirIntensity;
  private readonly curSunOffset = PRESETS.day.sunOffset.clone();
  private readonly curSunDir = PRESETS.day.sunOffset.clone().normalize();

  private readonly curHemiSky = PRESETS.day.hemiSkyColor.clone();
  private readonly curHemiGround = PRESETS.day.hemiGroundColor.clone();
  private curHemiIntensity = PRESETS.day.hemiIntensity;
  private curEnvIntensity = PRESETS.day.envIntensity;
  private curExposure = PRESETS.day.exposure;

  private curNightFactor = PRESETS.day.nightFactor;
  private curHeadlightFactor = PRESETS.day.headlightFactor;
  private effectiveHeadlightFactor = PRESETS.day.headlightFactor;

  // 天候合成後の最終出力カラー（ゼロアロケーション再利用）
  private readonly outZenith = PRESETS.day.skyZenith.clone();
  private readonly outHorizon = PRESETS.day.skyHorizon.clone();
  private readonly outGround = PRESETS.day.skyGround.clone();
  private readonly outFogColor = PRESETS.day.fogColor.clone();
  private readonly outDirColor = PRESETS.day.dirColor.clone();
  private readonly outHemiSky = PRESETS.day.hemiSkyColor.clone();
  private readonly outHemiGround = PRESETS.day.hemiGroundColor.clone();
  private readonly bgColor = PRESETS.day.skyHorizon.clone();

  private lastWeatherSig = -1;
  private hasLoadedHdri = false;
  private areaProfile: AtmosphereAreaProfile = 'city';
  private readonly takeshibaMarineFogTint = new THREE.Color(0x94c2e6);

  constructor(
    scene: THREE.Scene,
    dirLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    callbacks: TimeOfDayCallbacks,
  ) {
    this.scene = scene;
    this.dirLight = dirLight;
    this.hemiLight = hemiLight;
    this.callbacks = callbacks;

    this.skyGeo = new THREE.SphereGeometry(2400, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: {
        uZenithColor: { value: this.outZenith },
        uHorizonColor: { value: this.outHorizon },
        uGroundColor: { value: this.outGround },
        uSunDir: { value: this.curSunDir },
        uSunColor: { value: this.curSunDisc },
        uSunStrength: { value: this.curSunDiscStrength },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });

    this.skyDome = new THREE.Mesh(this.skyGeo, this.skyMat);
    this.skyDome.name = 'TimeOfDaySkyDome';
    this.skyDome.renderOrder = -10;
    this.skyDome.frustumCulled = false;

    // PHASE 5-WTH1: 晴天・夕方の太陽ディスク＋柔らかグロー（HDRI表示時も視認可能、castShadow=false）
    this.sunGlowTex = createSunGlowSpriteTexture();
    this.sunGlowMat = new THREE.SpriteMaterial({
      map: this.sunGlowTex,
      color: PRESETS.day.sunDiscColor.getHex(),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: true,
    });
    this.sunGlowSprite = new THREE.Sprite(this.sunGlowMat);
    this.sunGlowSprite.name = 'TimeOfDaySunGlow';
    this.sunGlowSprite.scale.set(670, 670, 1);
    this.sunGlowSprite.renderOrder = -8;
    this.sunGlowSprite.frustumCulled = false;
    this.sunGlowSprite.castShadow = false;
    this.scene.add(this.sunGlowSprite);

    // PHASE 5-FIX4a / 5-CITY2: 64px 放射状円形グラデーション＋中心輝点の軽量星空 Points（富士山遠景より外側の半径2320mへ拡大）
    this.starTex = createStarSpriteTexture();
    this.starGeo = createStarFieldGeometry(540, 2320);
    this.starMat = new THREE.PointsMaterial({
      map: this.starTex,
      size: 4.6,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      alphaTest: 0.02,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: true,
    });
    this.starField = new THREE.Points(this.starGeo, this.starMat);
    this.starField.name = 'TimeOfDayStarField';
    this.starField.renderOrder = -9;
    this.starField.frustumCulled = false;
    this.starField.castShadow = false;
    this.starField.visible = false;
    this.skyDome.add(this.starField);

    this.scene.add(this.skyDome);

    this.applyCurrentState(null);
  }

  public getMode(): TimeOfDayMode {
    return this.mode;
  }

  public getNightFactor(): number {
    return this.curNightFactor;
  }

  public getHeadlightFactor(): number {
    return this.effectiveHeadlightFactor;
  }

  public getSunOffset(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.curSunOffset);
  }

  /** PHASE 5-CITY2: 富士山など遠景大気遠近法向けの現在フォグ/地平線カラー取得（ゼロアロケーション） */
  public getFogColor(out: THREE.Color): THREE.Color {
    return out.copy(this.outFogColor);
  }

  public setMode(nextMode: TimeOfDayMode): void {
    if (this.mode === nextMode) return;
    this.mode = nextMode;
    this.isTransitioning = true;
    // 朝・夕方・夜へ移行開始時点でシェーダスカイドームを有効化
    if (nextMode !== 'day') {
      this.callbacks.setDayHdriBackgroundVisible(false);
      this.skyDome.visible = true;
    }
  }

  /** PHASE 5-HOME1: 暗転フェード中や起動時セーブ復元時に補間なしで即時時間帯切替を行う */
  public setModeImmediate(
    nextMode: TimeOfDayMode,
    weatherMod?: WeatherLightingModifier | null,
  ): void {
    this.mode = nextMode;
    this.isTransitioning = false;
    const target = PRESETS[nextMode];
    this.curZenith.copy(target.skyZenith);
    this.curHorizon.copy(target.skyHorizon);
    this.curGround.copy(target.skyGround);
    this.curOvercastZenith.copy(target.overcastZenith);
    this.curOvercastHorizon.copy(target.overcastHorizon);
    this.curOvercastFog.copy(target.overcastFog);
    this.curDenseFogColor.copy(target.denseFogColor);
    this.curSunDisc.copy(target.sunDiscColor);
    this.curSunDiscStrength = target.sunDiscStrength;
    this.curStarStrength = target.starStrength;
    this.curFogColor.copy(target.fogColor);
    this.curFogDensity = target.fogDensity;
    this.curDirColor.copy(target.dirColor);
    this.curDirIntensity = target.dirIntensity;
    this.curSunOffset.copy(target.sunOffset);
    this.curHemiSky.copy(target.hemiSkyColor);
    this.curHemiGround.copy(target.hemiGroundColor);
    this.curHemiIntensity = target.hemiIntensity;
    this.curEnvIntensity = target.envIntensity;
    this.curExposure = target.exposure;
    this.curNightFactor = target.nightFactor;
    this.curHeadlightFactor = target.headlightFactor;
    this.lastWeatherSig = -1;
    this.applyCurrentState(weatherMod ?? null);
  }

  public cycleMode(): TimeOfDayMode {
    const idx = TIME_OF_DAY_ORDER.indexOf(this.mode);
    const next = TIME_OF_DAY_ORDER[(idx + 1) % TIME_OF_DAY_ORDER.length];
    this.setMode(next);
    return next;
  }

  public update(
    dt: number,
    cameraPos: THREE.Vector3,
    weatherMod?: WeatherLightingModifier | null,
  ): void {
    // スカイドームをカメラ中心へ追従
    this.skyDome.position.copy(cameraPos);

    let needsApply = false;

    if (this.isTransitioning) {
      needsApply = true;
      const target = PRESETS[this.mode];
      const alpha = 1 - Math.exp(-Math.max(0.001, dt) * 4.8);

      this.curZenith.lerp(target.skyZenith, alpha);
      this.curHorizon.lerp(target.skyHorizon, alpha);
      this.curGround.lerp(target.skyGround, alpha);
      this.curOvercastZenith.lerp(target.overcastZenith, alpha);
      this.curOvercastHorizon.lerp(target.overcastHorizon, alpha);
      this.curOvercastFog.lerp(target.overcastFog, alpha);
      this.curDenseFogColor.lerp(target.denseFogColor, alpha);
      this.curSunDisc.lerp(target.sunDiscColor, alpha);
      this.curSunDiscStrength +=
        (target.sunDiscStrength - this.curSunDiscStrength) * alpha;
      this.curStarStrength +=
        (target.starStrength - this.curStarStrength) * alpha;

      this.curFogColor.lerp(target.fogColor, alpha);
      this.curFogDensity += (target.fogDensity - this.curFogDensity) * alpha;

      this.curDirColor.lerp(target.dirColor, alpha);
      this.curDirIntensity +=
        (target.dirIntensity - this.curDirIntensity) * alpha;
      this.curSunOffset.lerp(target.sunOffset, alpha);

      this.curHemiSky.lerp(target.hemiSkyColor, alpha);
      this.curHemiGround.lerp(target.hemiGroundColor, alpha);
      this.curHemiIntensity +=
        (target.hemiIntensity - this.curHemiIntensity) * alpha;
      this.curEnvIntensity +=
        (target.envIntensity - this.curEnvIntensity) * alpha;
      this.curExposure += (target.exposure - this.curExposure) * alpha;

      this.curNightFactor += (target.nightFactor - this.curNightFactor) * alpha;
      this.curHeadlightFactor +=
        (target.headlightFactor - this.curHeadlightFactor) * alpha;

      // 収束判定
      const diff =
        Math.abs(target.nightFactor - this.curNightFactor) +
        Math.abs(target.headlightFactor - this.curHeadlightFactor) +
        Math.abs(target.dirIntensity - this.curDirIntensity) +
        Math.abs(target.exposure - this.curExposure) +
        Math.abs(target.fogDensity - this.curFogDensity) * 100;

      if (diff < 0.0025) {
        this.curZenith.copy(target.skyZenith);
        this.curHorizon.copy(target.skyHorizon);
        this.curGround.copy(target.skyGround);
        this.curOvercastZenith.copy(target.overcastZenith);
        this.curOvercastHorizon.copy(target.overcastHorizon);
        this.curOvercastFog.copy(target.overcastFog);
        this.curDenseFogColor.copy(target.denseFogColor);
        this.curSunDisc.copy(target.sunDiscColor);
        this.curSunDiscStrength = target.sunDiscStrength;
        this.curStarStrength = target.starStrength;
        this.curFogColor.copy(target.fogColor);
        this.curFogDensity = target.fogDensity;
        this.curDirColor.copy(target.dirColor);
        this.curDirIntensity = target.dirIntensity;
        this.curSunOffset.copy(target.sunOffset);
        this.curHemiSky.copy(target.hemiSkyColor);
        this.curHemiGround.copy(target.hemiGroundColor);
        this.curHemiIntensity = target.hemiIntensity;
        this.curEnvIntensity = target.envIntensity;
        this.curExposure = target.exposure;
        this.curNightFactor = target.nightFactor;
        this.curHeadlightFactor = target.headlightFactor;
        this.isTransitioning = false;
      }
    }

    if (weatherMod) {
      const sig =
        weatherMod.overcastAmount +
        weatherMod.rainAmount * 2.13 +
        weatherMod.fogAmount * 4.37 +
        weatherMod.fogDensityScale * 0.71 +
        weatherMod.denseFogBlend * 7.11 +
        weatherMod.exposureScale * 11.3 +
        (weatherMod.allowDayHdriBg ? 16 : 0) +
        (weatherMod.isTransitioning ? 32 : 0);
      if (
        weatherMod.isTransitioning ||
        Math.abs(sig - this.lastWeatherSig) > 1e-5
      ) {
        this.lastWeatherSig = sig;
        needsApply = true;
      }
    }

    if (needsApply) {
      this.applyCurrentState(weatherMod ?? null);
    }

    // 太陽グロースプライトをカメラ中心の太陽方向（富士山遠景より遠方の2100m）へゼロアロケーション追従
    if (this.sunGlowSprite.visible) {
      this.sunGlowSprite.position.set(
        cameraPos.x + this.curSunDir.x * 2100,
        cameraPos.y + this.curSunDir.y * 2100,
        cameraPos.z + this.curSunDir.z * 2100,
      );
    }
  }

  private applyCurrentState(
    weatherMod: WeatherLightingModifier | null,
  ): void {
    const overcast = weatherMod ? weatherMod.overcastAmount : 0;
    const fogAmt = weatherMod ? weatherMod.fogAmount : 0;
    const skyBright = weatherMod ? weatherMod.skyBrightnessScale : 1;
    const dirScale = weatherMod ? weatherMod.dirIntensityScale : 1;
    const hemiScale = weatherMod ? weatherMod.hemiIntensityScale : 1;
    const envScale = weatherMod ? weatherMod.envIntensityScale : 1;
    const sunDiscScale = weatherMod ? weatherMod.sunDiscScale : 1;
    const starScale = weatherMod ? weatherMod.starScale : 1;
    const fogDensityScale = weatherMod ? weatherMod.fogDensityScale : 1;
    const denseFogBlend = weatherMod ? weatherMod.denseFogBlend : 0;
    const denseFogTarget = weatherMod ? weatherMod.denseFogTargetDensity : 0.0185;
    const headlightFloor = weatherMod ? weatherMod.headlightFloor : 0;
    const exposureScale = weatherMod ? weatherMod.exposureScale : 1;

    // 1. 空色・フォグ色を時間帯ベースに天候トーンを掛け合わせて合成
    this.outZenith
      .copy(this.curZenith)
      .lerp(this.curOvercastZenith, overcast)
      .multiplyScalar(skyBright);
    this.outHorizon
      .copy(this.curHorizon)
      .lerp(this.curOvercastHorizon, overcast)
      .multiplyScalar(skyBright);
    this.outGround
      .copy(this.curGround)
      .lerp(this.curOvercastFog, overcast * 0.7)
      .multiplyScalar(skyBright);

    this.outFogColor
      .copy(this.curFogColor)
      .lerp(this.curOvercastFog, overcast)
      .multiplyScalar(0.25 + 0.75 * skyBright);

    // FIX-BAYSIDE-QUALITY1: 竹芝エリア・クルーズ中は東京湾の遠景吊り橋が白飛びして溶けないよう
    // 晴天〜朝の地平線・フォグ色を澄んだ湾岸ブルー寄りへ控えめに整える（元の街は一切変更しない）
    const isTakeshibaBay =
      this.areaProfile === 'takeshiba' || this.areaProfile === 'island';
    if (isTakeshibaBay) {
      const clearDayWeight =
        (1 - overcast) * (1 - fogAmt) * (1 - this.curNightFactor);
      if (clearDayWeight > 0.001) {
        this.outFogColor.lerp(
          this.takeshibaMarineFogTint,
          clearDayWeight * 0.28,
        );
        this.outHorizon.lerp(
          this.takeshibaMarineFogTint,
          clearDayWeight * 0.14,
        );
      }
    }

    // 霧モード時は空全体とフォグ色を自然になじませ、視界が霧に包まれる表現へ
    if (fogAmt > 0.001) {
      this.outFogColor.lerp(this.curDenseFogColor, fogAmt);
      this.outZenith.lerp(this.outFogColor, fogAmt * 0.92);
      this.outHorizon.lerp(this.outFogColor, fogAmt * 0.98);
      this.outGround.lerp(this.outFogColor, fogAmt * 0.95);
    }

    this.curSunDir.copy(this.curSunOffset).normalize();
    this.skyMat.uniforms.uSunStrength.value =
      this.curSunDiscStrength * sunDiscScale;

    // PHASE 5-WTH1 / 5-CITY2: 晴天・夕方の太陽ディスク＋柔らかい太陽光グロー（距離2100mに合わせて見かけ角を維持）
    const daytimeSunMask = Math.max(0, 1.0 - this.curNightFactor * 1.15);
    const sunSpriteOpacity = Math.min(
      0.95,
      sunDiscScale * daytimeSunMask * (this.mode === 'sunset' ? 0.62 : 0.92),
    );
    this.sunGlowSprite.visible = sunSpriteOpacity > 0.02;
    if (this.sunGlowSprite.visible) {
      this.sunGlowMat.color.copy(this.curSunDisc);
      this.sunGlowMat.opacity = sunSpriteOpacity;
      const sunScale = this.mode === 'sunset' ? 778 : 670;
      this.sunGlowSprite.scale.set(sunScale, sunScale, 1);
    }

    const effectiveStarStrength = this.curStarStrength * starScale;
    this.starMat.opacity = effectiveStarStrength;
    this.starField.visible = effectiveStarStrength > 0.01;

    // FIX-LIGHTING-TONE: 昼・晴れを含め全時間帯・全天候で統一シェーダスカイドームを維持する。
    // 非同期で読み込まれる partly_cloudy HDRI 背景へ突然切り替わって空・全体トーンが曇天寄りへ暗転する現象を防止し、
    // Poly Haven HDRI は scene.environment (PBR IBL 反射) 専用として活用する。
    this.callbacks.setDayHdriBackgroundVisible(false);
    this.bgColor.copy(this.outHorizon);
    this.scene.background = this.bgColor;
    this.skyDome.visible = true;

    // 2. FogExp2 密度＆カラー更新（常時 FogExp2 を維持しシェーダ再コンパイルを回避）
    const areaFogMul = isTakeshibaBay
      ? 0.58 + 0.08 * this.curNightFactor
      : 1.0;
    const areaDenseFogMul = isTakeshibaBay ? 0.78 : 1.0;
    const baseDensity = this.curFogDensity * fogDensityScale * areaFogMul;
    const effectiveDenseTarget = denseFogTarget * areaDenseFogMul;
    const finalDensity =
      baseDensity + (effectiveDenseTarget - baseDensity) * denseFogBlend;

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.outFogColor);
      this.scene.fog.density = finalDensity;
    } else {
      this.scene.fog = new THREE.FogExp2(
        this.outFogColor.getHex(),
        finalDensity,
      );
    }

    // 3. 太陽光/月光・環境光・IBL強度・露出へ天候モディファイアを適用
    // FIX-NIGHT-LIGHTING: 夜間は曇天・雨天時でも月光/夜空拡散光が極端に落ち込んで真っ暗にならないよう下限を保護（昼間は影響ゼロ）
    const effectiveDirScale =
      dirScale + (Math.max(dirScale, 0.58) - dirScale) * this.curNightFactor;
    const effectiveHemiScale =
      hemiScale + (Math.max(hemiScale, 1.0) - hemiScale) * this.curNightFactor;

    this.outDirColor.copy(this.curDirColor).lerp(this.outHorizon, overcast * 0.35);
    this.dirLight.visible = true;
    this.dirLight.color.copy(this.outDirColor);
    this.dirLight.intensity = this.curDirIntensity * effectiveDirScale;

    this.outHemiSky
      .copy(this.curHemiSky)
      .lerp(this.outHorizon, Math.min(1, overcast * 0.45 + fogAmt * 0.5));
    this.outHemiGround
      .copy(this.curHemiGround)
      .lerp(this.outFogColor, fogAmt * 0.35);
    this.hemiLight.visible = true;
    this.hemiLight.color.copy(this.outHemiSky);
    this.hemiLight.groundColor.copy(this.outHemiGround);
    this.hemiLight.intensity = this.curHemiIntensity * effectiveHemiScale;

    const hdriIblScale = this.hasLoadedHdri ? HDRI_IBL_COMPENSATION_SCALE : 1.0;
    this.scene.environmentIntensity = this.curEnvIntensity * envScale * hdriIblScale;

    // 夜間は天候による減光露出を弱め、星空・窓発光・街灯の視認性を保護
    if (this.callbacks.setToneMappingExposure) {
      const effectiveExpScale =
        1.0 + (exposureScale - 1.0) * (1.0 - this.curNightFactor * 0.75);
      // 竹芝湾岸の晴天白飛びのみを穏やかに抑制（昼 0.92× → 夜 1.00×、元の街は 1.00× 固定）
      const baysideExpScale = isTakeshibaBay
        ? 1.0 - 0.08 * (1 - this.curNightFactor) * (1 - overcast * 0.5)
        : 1.0;
      this.callbacks.setToneMappingExposure(
        this.curExposure * effectiveExpScale * baysideExpScale,
      );
    }

    this.effectiveHeadlightFactor = Math.max(
      this.curHeadlightFactor,
      headlightFloor,
    );
  }

  /** FIX-BAYSIDE-QUALITY1: エリア別フォグ・露出プロファイル（city / takeshiba）を切替 */
  public setAreaAtmosphereProfile(profile: AtmosphereAreaProfile): void {
    if (this.areaProfile === profile) return;
    this.areaProfile = profile;
    this.lastWeatherSig = -1;
  }

  /** FIX-LIGHTING-TONE: 画面遷移・リサイズ・復帰・HDRIロード完了時にライティング＆露出を単一ソースへ強制同期する */
  public forceSync(
    weatherMod?: WeatherLightingModifier | null,
    hasLoadedHdri?: boolean,
  ): void {
    if (hasLoadedHdri !== undefined) {
      this.hasLoadedHdri = hasLoadedHdri;
    }
    this.lastWeatherSig = -1;
    this.applyCurrentState(weatherMod ?? null);
  }

  /** HDRI ロード完了時など、環境側の IBL・背景状態を再同期したいときに呼び出す */
  public syncBackgroundVisibility(
    hasLoadedHdri: boolean,
    weatherMod?: WeatherLightingModifier | null,
  ): void {
    this.forceSync(weatherMod ?? null, hasLoadedHdri);
  }

  public dispose(): void {
    this.scene.remove(this.sunGlowSprite);
    this.sunGlowMat.dispose();
    this.sunGlowTex.dispose();
    this.skyDome.remove(this.starField);
    this.starGeo.dispose();
    this.starMat.dispose();
    this.starTex.dispose();
    this.scene.remove(this.skyDome);
    this.skyGeo.dispose();
    this.skyMat.dispose();
  }
}

