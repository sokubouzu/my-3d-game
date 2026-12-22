/**
 * FIX-ISLAND2b-POLISH (PHASE 6-ISLAND2b-2):
 * しおかぜじま釣果3D魚モデル（全14種・5体型プロファイル）の純粋ジオメトリ生成モジュール。
 * - Three.js・DOM 依存ゼロ（Node --experimental-strip-types 単体テストで全14種の有限値・法線・体積符号を検証可能）。
 * - 座標系: 正面（吻先/口）= +Z、尾柄/尾びれ = -Z、背 = +Y、腹 = -Y、左 = +X、右 = -X。
 * - UV 規約: u=0（吻先）→ u=1（尾柄）、v=1（背中・CanvasTexture 上端）→ v=0（腹・CanvasTexture 下端）。
 */

export type FishArchetype =
  | 'fusiform'
  | 'deep_bream'
  | 'slender_ribbon'
  | 'flatfish'
  | 'squid';

export type FishTailStyle = 'forked' | 'lunate' | 'fan' | 'whip' | 'none';
export type FishDorsalStyle =
  | 'single_spiny'
  | 'double'
  | 'long_crest'
  | 'full_ribbon'
  | 'flat_fringe'
  | 'none';
export type FishEyeMode = 'lateral' | 'flatfish_top' | 'squid_collar';

export interface RawIndexedMeshData {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array;
}

export interface FishSculptSpec {
  readonly id: string;
  readonly archetype: FishArchetype;
  readonly length: number;
  readonly maxHalfHeightTop: number;
  readonly maxHalfHeightBottom: number;
  readonly maxHalfWidth: number;
  /** 最大体高・体幅の位置（0=吻先, 1=尾柄） */
  readonly peakU: number;
  /** 吻先の尖り具合（大きいほど鋭い） */
  readonly snoutSharpness: number;
  /** 額の盛り上がり係数（タイ・シイラ・マグロで大きめ） */
  readonly foreheadSteepness: number;
  /** 尾柄（びへい）の細まり（0.05..0.38） */
  readonly pedunclePinch: number;
  /** 口元のくぼみ量 */
  readonly mouthIndent: number;
  /** 鰓蓋（エラ蓋）の立体段差 */
  readonly gillRelief: number;
  /** 鰓蓋位置 (u) */
  readonly gillU: number;
  /** 尾びれ形状＆寸法 */
  readonly tailStyle: FishTailStyle;
  readonly tailLength: number;
  readonly tailHalfSpan: number;
  readonly tailForkDepth: number;
  /** 背びれ形状＆寸法 */
  readonly dorsalStyle: FishDorsalStyle;
  readonly dorsalHeight: number;
  readonly dorsalStartU: number;
  readonly dorsalEndU: number;
  /** 胸びれ寸法 */
  readonly pectoralLen: number;
  readonly pectoralWidth: number;
  readonly pectoralBaseU: number;
  readonly pectoralBaseV: number; // -1(bottom)..+1(top) normalized from belly to back
  readonly pectoralSweepOut: number;
  /** 腹びれ・尻びれ寸法 */
  readonly pelvicLen: number;
  readonly pelvicWidth: number;
  readonly analHeight: number;
  readonly analStartU: number;
  readonly analEndU: number;
  /** サバ・マグロ等の小離鰭（finlets） */
  readonly hasFinlets: boolean;
  readonly finletCount: number;
  readonly finletColorHex: string;
  /** 目の配置＆サイズ */
  readonly eyeMode: FishEyeMode;
  readonly eyeRadius: number;
  readonly eyeU: number;
  readonly eyeVFrac: number; // -0.5..+0.5 of local height
  /** 濡れた鱗 PBR */
  readonly metalness: number;
  readonly roughness: number;
  readonly finColorHex: string;
  readonly finOpacity: number;
  readonly irisHex: string;
  /** イカ専用パラメータ */
  readonly squidEmperaSpan?: number;
  readonly squidEmperaLen?: number;
  readonly squidArmLen?: number;
  readonly squidTentacleLen?: number;
}

export const FISH_SCULPT_SPECS: Readonly<Record<string, FishSculptSpec>> = {
  // 1. 紡錘・青物／回遊魚型 (fusiform)
  maaji: {
    id: 'maaji',
    archetype: 'fusiform',
    length: 0.96,
    maxHalfHeightTop: 0.135,
    maxHalfHeightBottom: 0.125,
    maxHalfWidth: 0.095,
    peakU: 0.36,
    snoutSharpness: 0.72,
    foreheadSteepness: 1.05,
    pedunclePinch: 0.16,
    mouthIndent: 0.014,
    gillRelief: 0.012,
    gillU: 0.25,
    tailStyle: 'forked',
    tailLength: 0.23,
    tailHalfSpan: 0.17,
    tailForkDepth: 0.62,
    dorsalStyle: 'double',
    dorsalHeight: 0.095,
    dorsalStartU: 0.32,
    dorsalEndU: 0.80,
    pectoralLen: 0.25,
    pectoralWidth: 0.068,
    pectoralBaseU: 0.27,
    pectoralBaseV: -0.22,
    pectoralSweepOut: 0.58,
    pelvicLen: 0.11,
    pelvicWidth: 0.048,
    analHeight: 0.068,
    analStartU: 0.56,
    analEndU: 0.80,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#facc15',
    eyeMode: 'lateral',
    eyeRadius: 0.036,
    eyeU: 0.13,
    eyeVFrac: 0.16,
    metalness: 0.44,
    roughness: 0.22,
    finColorHex: '#b9c6b4',
    finOpacity: 0.82,
    irisHex: '#e2e8f0',
  },
  saba: {
    id: 'saba',
    archetype: 'fusiform',
    length: 1.04,
    maxHalfHeightTop: 0.12,
    maxHalfHeightBottom: 0.112,
    maxHalfWidth: 0.102,
    peakU: 0.38,
    snoutSharpness: 0.78,
    foreheadSteepness: 0.96,
    pedunclePinch: 0.14,
    mouthIndent: 0.014,
    gillRelief: 0.012,
    gillU: 0.24,
    tailStyle: 'forked',
    tailLength: 0.22,
    tailHalfSpan: 0.165,
    tailForkDepth: 0.66,
    dorsalStyle: 'double',
    dorsalHeight: 0.09,
    dorsalStartU: 0.32,
    dorsalEndU: 0.72,
    pectoralLen: 0.18,
    pectoralWidth: 0.062,
    pectoralBaseU: 0.26,
    pectoralBaseV: -0.18,
    pectoralSweepOut: 0.55,
    pelvicLen: 0.09,
    pelvicWidth: 0.042,
    analHeight: 0.056,
    analStartU: 0.58,
    analEndU: 0.74,
    hasFinlets: true,
    finletCount: 5,
    finletColorHex: '#cbd5e1',
    eyeMode: 'lateral',
    eyeRadius: 0.034,
    eyeU: 0.125,
    eyeVFrac: 0.16,
    metalness: 0.46,
    roughness: 0.21,
    finColorHex: '#7fa1b5',
    finOpacity: 0.78,
    irisHex: '#f1f5f9',
  },
  buri: {
    id: 'buri',
    archetype: 'fusiform',
    length: 1.18,
    maxHalfHeightTop: 0.158,
    maxHalfHeightBottom: 0.145,
    maxHalfWidth: 0.125,
    peakU: 0.37,
    snoutSharpness: 0.70,
    foreheadSteepness: 1.02,
    pedunclePinch: 0.14,
    mouthIndent: 0.018,
    gillRelief: 0.015,
    gillU: 0.25,
    tailStyle: 'lunate',
    tailLength: 0.28,
    tailHalfSpan: 0.23,
    tailForkDepth: 0.68,
    dorsalStyle: 'double',
    dorsalHeight: 0.11,
    dorsalStartU: 0.30,
    dorsalEndU: 0.80,
    pectoralLen: 0.24,
    pectoralWidth: 0.072,
    pectoralBaseU: 0.27,
    pectoralBaseV: -0.22,
    pectoralSweepOut: 0.60,
    pelvicLen: 0.13,
    pelvicWidth: 0.055,
    analHeight: 0.078,
    analStartU: 0.56,
    analEndU: 0.80,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#eab308',
    eyeMode: 'lateral',
    eyeRadius: 0.034,
    eyeU: 0.12,
    eyeVFrac: 0.16,
    metalness: 0.42,
    roughness: 0.22,
    finColorHex: '#d6c16d',
    finOpacity: 0.84,
    irisHex: '#fde047',
  },
  shiira: {
    id: 'shiira',
    archetype: 'fusiform',
    length: 1.24,
    maxHalfHeightTop: 0.215,
    maxHalfHeightBottom: 0.135,
    maxHalfWidth: 0.092,
    peakU: 0.18,
    snoutSharpness: 0.38,
    foreheadSteepness: 1.75,
    pedunclePinch: 0.12,
    mouthIndent: 0.02,
    gillRelief: 0.014,
    gillU: 0.22,
    tailStyle: 'lunate',
    tailLength: 0.32,
    tailHalfSpan: 0.26,
    tailForkDepth: 0.72,
    dorsalStyle: 'long_crest',
    dorsalHeight: 0.145,
    dorsalStartU: 0.11,
    dorsalEndU: 0.88,
    pectoralLen: 0.26,
    pectoralWidth: 0.068,
    pectoralBaseU: 0.24,
    pectoralBaseV: -0.26,
    pectoralSweepOut: 0.62,
    pelvicLen: 0.17,
    pelvicWidth: 0.052,
    analHeight: 0.09,
    analStartU: 0.44,
    analEndU: 0.86,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#22d3ee',
    eyeMode: 'lateral',
    eyeRadius: 0.034,
    eyeU: 0.105,
    eyeVFrac: 0.08,
    metalness: 0.48,
    roughness: 0.20,
    finColorHex: '#259eb0',
    finOpacity: 0.84,
    irisHex: '#fef08a',
  },
  kuromaguro: {
    id: 'kuromaguro',
    archetype: 'fusiform',
    length: 1.32,
    maxHalfHeightTop: 0.245,
    maxHalfHeightBottom: 0.225,
    maxHalfWidth: 0.195,
    peakU: 0.38,
    snoutSharpness: 0.74,
    foreheadSteepness: 1.08,
    pedunclePinch: 0.11,
    mouthIndent: 0.022,
    gillRelief: 0.02,
    gillU: 0.26,
    tailStyle: 'lunate',
    tailLength: 0.33,
    tailHalfSpan: 0.31,
    tailForkDepth: 0.72,
    dorsalStyle: 'double',
    dorsalHeight: 0.155,
    dorsalStartU: 0.31,
    dorsalEndU: 0.70,
    pectoralLen: 0.29,
    pectoralWidth: 0.085,
    pectoralBaseU: 0.27,
    pectoralBaseV: -0.18,
    pectoralSweepOut: 0.64,
    pelvicLen: 0.125,
    pelvicWidth: 0.056,
    analHeight: 0.12,
    analStartU: 0.56,
    analEndU: 0.72,
    hasFinlets: true,
    finletCount: 7,
    finletColorHex: '#facc15',
    eyeMode: 'lateral',
    eyeRadius: 0.038,
    eyeU: 0.12,
    eyeVFrac: 0.14,
    metalness: 0.52,
    roughness: 0.19,
    finColorHex: '#334e70',
    finOpacity: 0.88,
    irisHex: '#e2e8f0',
  },

  // 2. 体高のあるタイ／根魚型 (deep_bream)
  madai: {
    id: 'madai',
    archetype: 'deep_bream',
    length: 0.96,
    maxHalfHeightTop: 0.245,
    maxHalfHeightBottom: 0.195,
    maxHalfWidth: 0.105,
    peakU: 0.36,
    snoutSharpness: 0.58,
    foreheadSteepness: 1.32,
    pedunclePinch: 0.20,
    mouthIndent: 0.018,
    gillRelief: 0.016,
    gillU: 0.27,
    tailStyle: 'forked',
    tailLength: 0.24,
    tailHalfSpan: 0.20,
    tailForkDepth: 0.54,
    dorsalStyle: 'single_spiny',
    dorsalHeight: 0.125,
    dorsalStartU: 0.24,
    dorsalEndU: 0.84,
    pectoralLen: 0.26,
    pectoralWidth: 0.072,
    pectoralBaseU: 0.29,
    pectoralBaseV: -0.25,
    pectoralSweepOut: 0.55,
    pelvicLen: 0.14,
    pelvicWidth: 0.056,
    analHeight: 0.092,
    analStartU: 0.56,
    analEndU: 0.82,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#60a5fa',
    eyeMode: 'lateral',
    eyeRadius: 0.042,
    eyeU: 0.14,
    eyeVFrac: 0.20,
    metalness: 0.34,
    roughness: 0.25,
    finColorHex: '#e07a7c',
    finOpacity: 0.84,
    irisHex: '#f1f5f9',
  },
  kurodai: {
    id: 'kurodai',
    archetype: 'deep_bream',
    length: 0.94,
    maxHalfHeightTop: 0.23,
    maxHalfHeightBottom: 0.18,
    maxHalfWidth: 0.10,
    peakU: 0.38,
    snoutSharpness: 0.64,
    foreheadSteepness: 1.24,
    pedunclePinch: 0.21,
    mouthIndent: 0.016,
    gillRelief: 0.015,
    gillU: 0.27,
    tailStyle: 'forked',
    tailLength: 0.23,
    tailHalfSpan: 0.19,
    tailForkDepth: 0.50,
    dorsalStyle: 'single_spiny',
    dorsalHeight: 0.125,
    dorsalStartU: 0.24,
    dorsalEndU: 0.84,
    pectoralLen: 0.25,
    pectoralWidth: 0.072,
    pectoralBaseU: 0.29,
    pectoralBaseV: -0.25,
    pectoralSweepOut: 0.54,
    pelvicLen: 0.135,
    pelvicWidth: 0.056,
    analHeight: 0.092,
    analStartU: 0.55,
    analEndU: 0.82,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#475569',
    eyeMode: 'lateral',
    eyeRadius: 0.039,
    eyeU: 0.135,
    eyeVFrac: 0.18,
    metalness: 0.38,
    roughness: 0.24,
    finColorHex: '#596470',
    finOpacity: 0.86,
    irisHex: '#fde68a',
  },
  ishidai: {
    id: 'ishidai',
    archetype: 'deep_bream',
    length: 0.92,
    maxHalfHeightTop: 0.265,
    maxHalfHeightBottom: 0.225,
    maxHalfWidth: 0.096,
    peakU: 0.39,
    snoutSharpness: 0.62,
    foreheadSteepness: 1.38,
    pedunclePinch: 0.23,
    mouthIndent: 0.018,
    gillRelief: 0.015,
    gillU: 0.27,
    tailStyle: 'fan',
    tailLength: 0.21,
    tailHalfSpan: 0.18,
    tailForkDepth: 0.22,
    dorsalStyle: 'single_spiny',
    dorsalHeight: 0.125,
    dorsalStartU: 0.25,
    dorsalEndU: 0.85,
    pectoralLen: 0.22,
    pectoralWidth: 0.075,
    pectoralBaseU: 0.28,
    pectoralBaseV: -0.22,
    pectoralSweepOut: 0.56,
    pelvicLen: 0.13,
    pelvicWidth: 0.056,
    analHeight: 0.098,
    analStartU: 0.54,
    analEndU: 0.84,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#1f2937',
    eyeMode: 'lateral',
    eyeRadius: 0.036,
    eyeU: 0.135,
    eyeVFrac: 0.18,
    metalness: 0.30,
    roughness: 0.28,
    finColorHex: '#4b5563',
    finOpacity: 0.86,
    irisHex: '#cbd5e1',
  },
  kasago: {
    id: 'kasago',
    archetype: 'deep_bream',
    length: 0.88,
    maxHalfHeightTop: 0.185,
    maxHalfHeightBottom: 0.165,
    maxHalfWidth: 0.142,
    peakU: 0.32,
    snoutSharpness: 0.55,
    foreheadSteepness: 1.18,
    pedunclePinch: 0.24,
    mouthIndent: 0.022,
    gillRelief: 0.020,
    gillU: 0.31,
    tailStyle: 'fan',
    tailLength: 0.20,
    tailHalfSpan: 0.165,
    tailForkDepth: -0.18, // rounded fan
    dorsalStyle: 'single_spiny',
    dorsalHeight: 0.135,
    dorsalStartU: 0.24,
    dorsalEndU: 0.84,
    pectoralLen: 0.25,
    pectoralWidth: 0.115,
    pectoralBaseU: 0.31,
    pectoralBaseV: -0.22,
    pectoralSweepOut: 0.72,
    pelvicLen: 0.13,
    pelvicWidth: 0.068,
    analHeight: 0.09,
    analStartU: 0.58,
    analEndU: 0.82,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#dc2626',
    eyeMode: 'lateral',
    eyeRadius: 0.044,
    eyeU: 0.15,
    eyeVFrac: 0.24,
    metalness: 0.28,
    roughness: 0.30,
    finColorHex: '#b8422b',
    finOpacity: 0.88,
    irisHex: '#fbbf24',
  },
  kue: {
    id: 'kue',
    archetype: 'deep_bream',
    length: 1.24,
    maxHalfHeightTop: 0.235,
    maxHalfHeightBottom: 0.22,
    maxHalfWidth: 0.185,
    peakU: 0.35,
    snoutSharpness: 0.54,
    foreheadSteepness: 1.15,
    pedunclePinch: 0.26,
    mouthIndent: 0.032,
    gillRelief: 0.022,
    gillU: 0.32,
    tailStyle: 'fan',
    tailLength: 0.25,
    tailHalfSpan: 0.21,
    tailForkDepth: -0.22,
    dorsalStyle: 'single_spiny',
    dorsalHeight: 0.135,
    dorsalStartU: 0.26,
    dorsalEndU: 0.84,
    pectoralLen: 0.26,
    pectoralWidth: 0.12,
    pectoralBaseU: 0.31,
    pectoralBaseV: -0.26,
    pectoralSweepOut: 0.66,
    pelvicLen: 0.15,
    pelvicWidth: 0.072,
    analHeight: 0.105,
    analStartU: 0.58,
    analEndU: 0.84,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#4b3b2b',
    eyeMode: 'lateral',
    eyeRadius: 0.036,
    eyeU: 0.13,
    eyeVFrac: 0.24,
    metalness: 0.28,
    roughness: 0.32,
    finColorHex: '#594632',
    finOpacity: 0.90,
    irisHex: '#fde047',
  },

  // 3. 細長・砂浜／刀型 (slender_ribbon)
  shirogisu: {
    id: 'shirogisu',
    archetype: 'slender_ribbon',
    length: 0.98,
    maxHalfHeightTop: 0.088,
    maxHalfHeightBottom: 0.078,
    maxHalfWidth: 0.068,
    peakU: 0.36,
    snoutSharpness: 0.84,
    foreheadSteepness: 0.92,
    pedunclePinch: 0.22,
    mouthIndent: 0.011,
    gillRelief: 0.010,
    gillU: 0.26,
    tailStyle: 'forked',
    tailLength: 0.17,
    tailHalfSpan: 0.115,
    tailForkDepth: 0.42,
    dorsalStyle: 'double',
    dorsalHeight: 0.072,
    dorsalStartU: 0.30,
    dorsalEndU: 0.82,
    pectoralLen: 0.17,
    pectoralWidth: 0.052,
    pectoralBaseU: 0.27,
    pectoralBaseV: -0.18,
    pectoralSweepOut: 0.52,
    pelvicLen: 0.10,
    pelvicWidth: 0.04,
    analHeight: 0.05,
    analStartU: 0.52,
    analEndU: 0.82,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#e5e7eb',
    eyeMode: 'lateral',
    eyeRadius: 0.028,
    eyeU: 0.135,
    eyeVFrac: 0.22,
    metalness: 0.36,
    roughness: 0.23,
    finColorHex: '#efe2cb',
    finOpacity: 0.72,
    irisHex: '#fef3c7',
  },
  tachiuo: {
    id: 'tachiuo',
    archetype: 'slender_ribbon',
    length: 1.56,
    maxHalfHeightTop: 0.112,
    maxHalfHeightBottom: 0.095,
    maxHalfWidth: 0.036,
    peakU: 0.24,
    snoutSharpness: 0.88,
    foreheadSteepness: 0.92,
    pedunclePinch: 0.06,
    mouthIndent: 0.02,
    gillRelief: 0.010,
    gillU: 0.18,
    tailStyle: 'whip',
    tailLength: 0.38,
    tailHalfSpan: 0.025,
    tailForkDepth: 0,
    dorsalStyle: 'full_ribbon',
    dorsalHeight: 0.062,
    dorsalStartU: 0.14,
    dorsalEndU: 0.94,
    pectoralLen: 0.15,
    pectoralWidth: 0.042,
    pectoralBaseU: 0.19,
    pectoralBaseV: -0.25,
    pectoralSweepOut: 0.45,
    pelvicLen: 0,
    pelvicWidth: 0,
    analHeight: 0.0,
    analStartU: 0.5,
    analEndU: 0.5,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#cbd5e1',
    eyeMode: 'lateral',
    eyeRadius: 0.030,
    eyeU: 0.085,
    eyeVFrac: 0.16,
    metalness: 0.55,
    roughness: 0.18,
    finColorHex: '#d5e4f5',
    finOpacity: 0.66,
    irisHex: '#fef08a',
  },

  // 4. 扁平底魚型 (flatfish)
  hirame: {
    id: 'hirame',
    archetype: 'flatfish',
    length: 1.04,
    maxHalfHeightTop: 0.042,
    maxHalfHeightBottom: 0.036,
    maxHalfWidth: 0.31,
    peakU: 0.44,
    snoutSharpness: 0.65,
    foreheadSteepness: 1.0,
    pedunclePinch: 0.19,
    mouthIndent: 0.02,
    gillRelief: 0.010,
    gillU: 0.24,
    tailStyle: 'fan',
    tailLength: 0.21,
    tailHalfSpan: 0.17,
    tailForkDepth: -0.15,
    dorsalStyle: 'flat_fringe',
    dorsalHeight: 0.075,
    dorsalStartU: 0.12,
    dorsalEndU: 0.90,
    pectoralLen: 0.14,
    pectoralWidth: 0.056,
    pectoralBaseU: 0.28,
    pectoralBaseV: 0.5,
    pectoralSweepOut: 0.42,
    pelvicLen: 0,
    pelvicWidth: 0,
    analHeight: 0,
    analStartU: 0.5,
    analEndU: 0.5,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#8c6e4e',
    eyeMode: 'flatfish_top',
    eyeRadius: 0.027,
    eyeU: 0.14,
    eyeVFrac: 0.25,
    metalness: 0.28,
    roughness: 0.31,
    finColorHex: '#8f7252',
    finOpacity: 0.85,
    irisHex: '#fde047',
  },

  // 5. 頭足類リアル型 (squid)
  aoriika: {
    id: 'aoriika',
    archetype: 'squid',
    length: 0.72,
    maxHalfHeightTop: 0.128,
    maxHalfHeightBottom: 0.118,
    maxHalfWidth: 0.132,
    peakU: 0.46,
    snoutSharpness: 0.62,
    foreheadSteepness: 0.95,
    pedunclePinch: 0.42,
    mouthIndent: 0,
    gillRelief: 0.012,
    gillU: 0.84,
    tailStyle: 'none',
    tailLength: 0,
    tailHalfSpan: 0,
    tailForkDepth: 0,
    dorsalStyle: 'none',
    dorsalHeight: 0,
    dorsalStartU: 0,
    dorsalEndU: 0,
    pectoralLen: 0,
    pectoralWidth: 0,
    pectoralBaseU: 0,
    pectoralBaseV: 0,
    pectoralSweepOut: 0,
    pelvicLen: 0,
    pelvicWidth: 0,
    analHeight: 0,
    analStartU: 0,
    analEndU: 0,
    hasFinlets: false,
    finletCount: 0,
    finletColorHex: '#ffffff',
    eyeMode: 'squid_collar',
    eyeRadius: 0.044,
    eyeU: 0.82,
    eyeVFrac: 0.08,
    metalness: 0.30,
    roughness: 0.24,
    finColorHex: '#ebd6c5',
    finOpacity: 0.76,
    irisHex: '#38bdf8',
    squidEmperaSpan: 0.27,
    squidEmperaLen: 0.60,
    squidArmLen: 0.38,
    squidTentacleLen: 0.66,
  },
};

export function findFishSculptSpec(speciesId: string): FishSculptSpec | null {
  return FISH_SCULPT_SPECS[speciesId] ?? null;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** 閉じた・開いた任意インデックスメッシュに対して面積加重スムース法線を再計算 */
function computeSmoothNormals(
  positions: Float32Array,
  indices: Uint16Array,
): Float32Array {
  const vertCount = positions.length / 3;
  const normals = new Float32Array(positions.length);

  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;

    const abx = positions[b] - positions[a];
    const aby = positions[b + 1] - positions[a + 1];
    const abz = positions[b + 2] - positions[a + 2];

    const acx = positions[c] - positions[a];
    const acy = positions[c + 1] - positions[a + 1];
    const acz = positions[c + 2] - positions[a + 2];

    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;

    normals[a] += nx;
    normals[a + 1] += ny;
    normals[a + 2] += nz;
    normals[b] += nx;
    normals[b + 1] += ny;
    normals[b + 2] += nz;
    normals[c] += nx;
    normals[c + 1] += ny;
    normals[c + 2] += nz;
  }

  for (let v = 0; v < vertCount; v += 1) {
    const o = v * 3;
    const nx = normals[o];
    const ny = normals[o + 1];
    const nz = normals[o + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6 && Number.isFinite(len)) {
      normals[o] = nx / len;
      normals[o + 1] = ny / len;
      normals[o + 2] = nz / len;
    } else {
      normals[o] = 0;
      normals[o + 1] = 1;
      normals[o + 2] = 0;
    }
  }
  return normals;
}

/** 魚種プロファイルから正規化断面高さ (top, bottom) と幅 (width) を評価 */
export function evaluateFishCrossSection(
  spec: FishSculptSpec,
  u: number,
): { topH: number; botH: number; halfW: number; centerY: number } {
  const tu = clamp(u, 0, 1);

  if (spec.archetype === 'squid') {
    // 外套膜（マントル）：+Z(u=0)が尖った先端、-Z(u=1)が開口部カラー
    const tip = Math.pow(Math.max(0.001, Math.sin(Math.min(1, tu / 0.56) * Math.PI * 0.5)), 0.72);
    const collar = tu > 0.56 ? 1.0 - Math.pow((tu - 0.56) / 0.44, 1.8) * 0.36 : 1.0;
    const mantle = tu < 0.56 ? tip : collar;
    const topH = spec.maxHalfHeightTop * mantle;
    const botH = spec.maxHalfHeightBottom * mantle;
    const halfW = spec.maxHalfWidth * mantle;
    return { topH, botH, halfW, centerY: 0 };
  }

  const p = spec.peakU;
  let envTop = 0;
  let envBot = 0;
  let envW = 0;

  if (tu <= p) {
    const t = tu / Math.max(0.05, p);
    const snoutBase = Math.pow(Math.max(0, Math.sin(t * Math.PI * 0.5)), spec.snoutSharpness);
    const foreheadBoost =
      spec.foreheadSteepness > 1.0
        ? Math.pow(Math.sin(t * Math.PI * 0.5), 1.0 / spec.foreheadSteepness)
        : snoutBase;
    envTop = foreheadBoost;
    envBot = Math.pow(Math.max(0, Math.sin(t * Math.PI * 0.5)), spec.snoutSharpness * 0.92 + 0.08);
    envW = Math.pow(Math.max(0, Math.sin(t * Math.PI * 0.5)), 0.76);
  } else {
    const t = (tu - p) / Math.max(0.05, 1 - p);
    const taperExp = spec.archetype === 'slender_ribbon' ? 1.25 : spec.archetype === 'flatfish' ? 1.05 : 1.48;
    const curve = Math.pow(Math.max(0, Math.cos(t * Math.PI * 0.5)), taperExp);
    const pinch = spec.pedunclePinch;
    envTop = pinch + (1 - pinch) * curve;
    envBot = pinch * 0.95 + (1 - pinch * 0.95) * curve;
    envW = pinch * 0.72 + (1 - pinch * 0.72) * Math.pow(Math.max(0, Math.cos(t * Math.PI * 0.5)), 1.28);
  }

  // 尾柄（u=0.84..0.98）でのキュッとした絞り込み（青物・マグロらしさ）
  let pedFactor = 1.0;
  if (spec.archetype === 'fusiform' && tu > 0.78) {
    const pt = (tu - 0.78) / 0.22;
    pedFactor = 1.0 - Math.sin(pt * Math.PI) * 0.14;
  }

  // わずかな背中の弓なり（自然な立体感）
  const arch =
    spec.archetype === 'flatfish'
      ? 0
      : spec.archetype === 'deep_bream'
        ? Math.sin(tu * Math.PI) * 0.018
        : Math.sin(tu * Math.PI) * 0.01;

  const topH = Math.max(0.004, spec.maxHalfHeightTop * envTop * pedFactor);
  const botH = Math.max(0.004, spec.maxHalfHeightBottom * envBot * pedFactor);
  const halfW = Math.max(0.003, spec.maxHalfWidth * envW * pedFactor);
  return { topH, botH, halfW, centerY: arch };
}

/**
 * 1) 本格流線型 3D 魚体メッシュ（26×18 断面ロフト＋口元くぼみ＋鰓蓋段差）
 */
export function generateFishBodyGeometryData(spec: FishSculptSpec): RawIndexedMeshData {
  const segU = 26;
  const segV = 18; // ring vertices = segV + 1 (UV seam closed)
  const ringCols = segV + 1;
  const vertCount = (segU + 1) * ringCols;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let i = 0; i <= segU; i += 1) {
    const u = i / segU;
    const z = (0.5 - u) * spec.length;
    const cs = evaluateFishCrossSection(spec, u);

    // 鰓蓋（エラ蓋）の立体段差
    const gillDist = u - spec.gillU;
    const gillBump =
      spec.gillRelief > 0
        ? Math.exp(-(gillDist * gillDist) / 0.0011) * (gillDist < 0 ? 1.0 : 0.45) * spec.gillRelief
        : 0;

    for (let j = 0; j <= segV; j += 1) {
      const frac = j / segV;
      const theta = frac * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // 断面形状：背中をわずかにシャープに、腹を丸く（魚らしい逆涙滴断面）
      const verticalShape =
        cosT >= 0
          ? Math.pow(cosT, spec.archetype === 'flatfish' ? 0.72 : 0.88)
          : -Math.pow(-cosT, spec.archetype === 'flatfish' ? 0.75 : 1.05);
      const sideBulge = Math.sign(sinT) * Math.pow(Math.abs(sinT), spec.archetype === 'flatfish' ? 0.78 : 0.92);

      let x = sideBulge * cs.halfW;
      let y = cs.centerY + (verticalShape >= 0 ? verticalShape * cs.topH : verticalShape * cs.botH);
      let pz = z;

      // 鰓蓋リッジ（側面のみ外へ少し張り出し立体陰影を作る）
      if (gillBump > 0 && spec.archetype !== 'squid') {
        const lateralMask = Math.pow(Math.abs(sinT), 1.3);
        // 上部から下部へ少し弧を描く鰓蓋カーブ
        const curvedMask = lateralMask * (0.65 + 0.35 * Math.cos((cosT - 0.1) * 1.4));
        x += Math.sign(sinT) * gillBump * curvedMask;
      }

      // 吻先の口元くぼみ（前方 u < 0.09、垂直中心付近）
      if (spec.mouthIndent > 0 && u < 0.09 && spec.archetype !== 'squid') {
        const uMask = 1 - u / 0.09;
        const mouthBand = Math.exp(-Math.pow((cosT + 0.12) / 0.22, 2));
        pz -= spec.mouthIndent * uMask * mouthBand;
      }

      // 尾端・吻先の閉鎖（極点での法線乱れを抑えるため微小半径 0.002m を保持）
      if (i === 0 && spec.archetype !== 'squid') {
        x *= 0.08;
        y = cs.centerY + (y - cs.centerY) * 0.16;
      } else if (i === 0 && spec.archetype === 'squid') {
        x *= 0.06;
        y *= 0.06;
      } else if (i === segU && spec.archetype !== 'squid') {
        x *= 0.25;
      }

      const vi = i * ringCols + j;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = pz;

      // UV: u=0 吻先 -> u=1 尾柄, v=1 背中(Canvas上) -> v=0 腹(Canvas下)
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = spec.archetype === 'flatfish'
        ? 0.5 + 0.5 * verticalShape
        : 0.5 + 0.5 * cosT;
    }
  }

  const triCount = segU * segV * 2;
  const indices = new Uint16Array(triCount * 3);
  let ptr = 0;
  for (let i = 0; i < segU; i += 1) {
    for (let j = 0; j < segV; j += 1) {
      const p00 = i * ringCols + j;
      const p01 = p00 + 1;
      const p10 = (i + 1) * ringCols + j;
      const p11 = p10 + 1;

      indices[ptr++] = p00;
      indices[ptr++] = p01;
      indices[ptr++] = p11;

      indices[ptr++] = p00;
      indices[ptr++] = p11;
      indices[ptr++] = p10;
    }
  }

  const normals = computeSmoothNormals(positions, indices);
  return { positions, normals, uvs, indices };
}

/**
 * 2) カスタム尾びれメッシュ（ローカル原点 = 尾柄付け根、-Z 方向へ伸びる）
 *    forked（二股）/ lunate（三日月）/ fan（丸扇）/ whip（鞭状）
 */
export function generateCaudalFinGeometryData(spec: FishSculptSpec): RawIndexedMeshData | null {
  if (spec.tailStyle === 'none' || spec.tailLength <= 0) return null;

  if (spec.tailStyle === 'whip') {
    const segLen = 8;
    const positions = new Float32Array((segLen + 1) * 2 * 3);
    const uvs = new Float32Array((segLen + 1) * 2 * 2);
    const indices = new Uint16Array(segLen * 6);
    for (let i = 0; i <= segLen; i += 1) {
      const t = i / segLen;
      const z = -t * spec.tailLength;
      const h = (1 - t) * 0.032 + 0.002;
      const idx0 = i * 2;
      positions[idx0 * 3] = 0;
      positions[idx0 * 3 + 1] = h;
      positions[idx0 * 3 + 2] = z;
      uvs[idx0 * 2] = 0.05;
      uvs[idx0 * 2 + 1] = t;

      const idx1 = idx0 + 1;
      positions[idx1 * 3] = 0;
      positions[idx1 * 3 + 1] = -h;
      positions[idx1 * 3 + 2] = z;
      uvs[idx1 * 2] = 0.95;
      uvs[idx1 * 2 + 1] = t;
    }
    let p = 0;
    for (let i = 0; i < segLen; i += 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices[p++] = a;
      indices[p++] = b;
      indices[p++] = d;
      indices[p++] = a;
      indices[p++] = d;
      indices[p++] = c;
    }
    const normals = computeSmoothNormals(positions, indices);
    return { positions, normals, uvs, indices };
  }

  const segY = 12; // vertical divisions from bottom lobe (-1) to top lobe (+1)
  const segX = 4; // root -> trailing edge
  const cols = segY + 1;
  const vertCount = (segX + 1) * cols;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  const rootHalfH = spec.archetype === 'flatfish'
    ? spec.maxHalfWidth * spec.pedunclePinch * 0.9
    : Math.max(0.02, ((spec.maxHalfHeightTop + spec.maxHalfHeightBottom) * 0.5) * spec.pedunclePinch * 0.95);

  for (let i = 0; i <= segX; i += 1) {
    const t = i / segX; // 0=root, 1=trailing tip
    for (let j = 0; j <= segY; j += 1) {
      const s = (j / segY) * 2 - 1; // -1..+1
      const absS = Math.abs(s);

      // 外縁の広がり（lunate は大きく湾曲して尖る）
      const spanCurve =
        spec.tailStyle === 'lunate'
          ? Math.pow(t, 0.72)
          : spec.tailStyle === 'fan'
            ? Math.sin(t * Math.PI * 0.5)
            : t;
      const halfH = rootHalfH + (spec.tailHalfSpan - rootHalfH) * spanCurve;
      const yCoord = s * halfH;

      // 後縁の切れ込み：正=深いフォーク/三日月、負=丸い扇型
      let backReach = spec.tailLength;
      if (spec.tailForkDepth >= 0) {
        const lobePower = spec.tailStyle === 'lunate' ? 1.85 : 1.35;
        const notch = (1 - Math.pow(absS, lobePower)) * spec.tailForkDepth * spec.tailLength;
        backReach = Math.max(spec.tailLength * 0.16, spec.tailLength - notch);
      } else {
        const bulge = Math.sqrt(Math.max(0, 1 - absS * absS)) * Math.abs(spec.tailForkDepth) * spec.tailLength;
        backReach = spec.tailLength * 0.78 + bulge;
      }

      const zCoord = -t * backReach;
      // わずかな3D立体反り（ヒラメは水平配置なので回転させる）
      const xWobble = Math.sin(s * Math.PI) * 0.006 * t;

      const vi = i * cols + j;
      if (spec.archetype === 'flatfish') {
        positions[vi * 3] = yCoord;
        positions[vi * 3 + 1] = xWobble;
        positions[vi * 3 + 2] = zCoord;
      } else {
        positions[vi * 3] = xWobble;
        positions[vi * 3 + 1] = yCoord;
        positions[vi * 3 + 2] = zCoord;
      }
      uvs[vi * 2] = j / segY;
      uvs[vi * 2 + 1] = t; // 0=base(opaque rays), 1=tip(soft fade)
    }
  }

  const indices = new Uint16Array(segX * segY * 6);
  let p = 0;
  for (let i = 0; i < segX; i += 1) {
    for (let j = 0; j < segY; j += 1) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[p++] = a;
      indices[p++] = b;
      indices[p++] = d;
      indices[p++] = a;
      indices[p++] = d;
      indices[p++] = c;
    }
  }
  const normals = computeSmoothNormals(positions, indices);
  return { positions, normals, uvs, indices };
}

/** 汎用リボン状ヒレ（背びれ・尻びれ・小離鰭・ヒラメ縁ヒレ）を体表輪郭へ密着生成 */
function buildContourRibbonFin(
  spec: FishSculptSpec,
  uStart: number,
  uEnd: number,
  segU: number,
  heightFn: (t: number) => number,
  isTop: boolean,
  sideSign = 0, // 0=vertical dorsal/anal, +-1=flatfish lateral fringe
  rakeBack = 0.05,
): RawIndexedMeshData {
  const vertCount = (segU + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(segU * 6);

  for (let i = 0; i <= segU; i += 1) {
    const t = i / segU;
    const u = uStart + (uEnd - uStart) * t;
    const zBase = (0.5 - u) * spec.length;
    const cs = evaluateFishCrossSection(spec, u);
    const h = Math.max(0.002, heightFn(t));

    const viBase = i * 2;
    const viTip = viBase + 1;

    if (sideSign !== 0) {
      // ヒラメの外周縁取りヒレ（左右側面）
      positions[viBase * 3] = sideSign * cs.halfW * 0.92;
      positions[viBase * 3 + 1] = 0;
      positions[viBase * 3 + 2] = zBase;

      positions[viTip * 3] = sideSign * (cs.halfW * 0.92 + h);
      positions[viTip * 3 + 1] = Math.sin(t * Math.PI * 5) * 0.004;
      positions[viTip * 3 + 2] = zBase - rakeBack * 0.35;
    } else {
      const yRoot = isTop ? cs.centerY + cs.topH * 0.9 : cs.centerY - cs.botH * 0.9;
      positions[viBase * 3] = 0;
      positions[viBase * 3 + 1] = yRoot;
      positions[viBase * 3 + 2] = zBase;

      positions[viTip * 3] = 0;
      positions[viTip * 3 + 1] = isTop ? yRoot + h : yRoot - h;
      positions[viTip * 3 + 2] = zBase - rakeBack * (0.4 + 0.6 * t);
    }

    uvs[viBase * 2] = t;
    uvs[viBase * 2 + 1] = 0.0;
    uvs[viTip * 2] = t;
    uvs[viTip * 2 + 1] = 1.0;
  }

  let p = 0;
  for (let i = 0; i < segU; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices[p++] = a;
    indices[p++] = c;
    indices[p++] = d;
    indices[p++] = a;
    indices[p++] = d;
    indices[p++] = b;
  }
  const normals = computeSmoothNormals(positions, indices);
  return { positions, normals, uvs, indices };
}

/** 複数ヒレの RawIndexedMeshData を 1 つのバッファへ結合（DC 削減） */
export function mergeRawMeshData(parts: readonly RawIndexedMeshData[]): RawIndexedMeshData {
  let totalVerts = 0;
  let totalIdx = 0;
  for (let k = 0; k < parts.length; k += 1) {
    totalVerts += parts[k].positions.length / 3;
    totalIdx += parts[k].indices.length;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint16Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (let k = 0; k < parts.length; k += 1) {
    const part = parts[k];
    positions.set(part.positions, vOff * 3);
    normals.set(part.normals, vOff * 3);
    uvs.set(part.uvs, vOff * 2);
    for (let j = 0; j < part.indices.length; j += 1) {
      indices[iOff + j] = part.indices[j] + vOff;
    }
    vOff += part.positions.length / 3;
    iOff += part.indices.length;
  }
  return { positions, normals, uvs, indices };
}

/**
 * 3) 背びれ・尻びれ・腹びれ・小離鰭を 1 メッシュへ結合生成（body に追従する静的ヒレ群）
 */
export function generateBodyFinsGeometryData(spec: FishSculptSpec): RawIndexedMeshData | null {
  const parts: RawIndexedMeshData[] = [];

  if (spec.dorsalStyle === 'double') {
    const splitU = spec.dorsalStartU + (spec.dorsalEndU - spec.dorsalStartU) * 0.44;
    const gap = 0.03;
    parts.push(
      buildContourRibbonFin(
        spec,
        spec.dorsalStartU,
        Math.max(spec.dorsalStartU + 0.08, splitU - gap),
        8,
        (t) => spec.dorsalHeight * Math.sin(Math.pow(t, 0.55) * Math.PI),
        true,
        0,
        0.045,
      ),
    );
    parts.push(
      buildContourRibbonFin(
        spec,
        Math.min(spec.dorsalEndU - 0.08, splitU + gap),
        spec.dorsalEndU,
        8,
        (t) => spec.dorsalHeight * 0.72 * Math.sin(Math.pow(t, 0.45) * Math.PI),
        true,
        0,
        0.035,
      ),
    );
  } else if (spec.dorsalStyle === 'single_spiny') {
    parts.push(
      buildContourRibbonFin(
        spec,
        spec.dorsalStartU,
        spec.dorsalEndU,
        14,
        (t) => {
          const base = Math.sin(Math.pow(t, 0.52) * Math.PI);
          const spineRipple = 0.9 + 0.1 * Math.abs(Math.sin(t * Math.PI * 10));
          return spec.dorsalHeight * (0.25 + 0.75 * base) * spineRipple;
        },
        true,
        0,
        0.055,
      ),
    );
  } else if (spec.dorsalStyle === 'long_crest') {
    parts.push(
      buildContourRibbonFin(
        spec,
        spec.dorsalStartU,
        spec.dorsalEndU,
        18,
        (t) => spec.dorsalHeight * (0.35 + 0.65 * Math.pow(Math.sin(Math.pow(t, 0.45) * Math.PI), 0.7)),
        true,
        0,
        0.04,
      ),
    );
  } else if (spec.dorsalStyle === 'full_ribbon') {
    parts.push(
      buildContourRibbonFin(
        spec,
        spec.dorsalStartU,
        spec.dorsalEndU,
        22,
        (t) => spec.dorsalHeight * (1 - t * 0.58) * (0.88 + 0.12 * Math.sin(t * Math.PI * 14)),
        true,
        0,
        0.025,
      ),
    );
  } else if (spec.dorsalStyle === 'flat_fringe') {
    // ヒラメ：左右に広がる長い背びれ＆尻びれの縁取り
    parts.push(
      buildContourRibbonFin(
        spec,
        spec.dorsalStartU,
        spec.dorsalEndU,
        16,
        (t) => spec.dorsalHeight * Math.sin(t * Math.PI),
        true,
        1,
        0.02,
      ),
    );
    parts.push(
      buildContourRibbonFin(
        spec,
        spec.dorsalStartU + 0.04,
        spec.dorsalEndU,
        16,
        (t) => spec.dorsalHeight * 0.92 * Math.sin(t * Math.PI),
        true,
        -1,
        0.02,
      ),
    );
  }

  // 尻びれ（Anal fin）
  if (spec.analHeight > 0.005 && spec.analEndU > spec.analStartU) {
    parts.push(
      buildContourRibbonFin(
        spec,
        spec.analStartU,
        spec.analEndU,
        8,
        (t) => spec.analHeight * Math.sin(Math.pow(t, 0.48) * Math.PI),
        false,
        0,
        0.04,
      ),
    );
  }

  // 腹びれ（Paired pelvic fins）
  if (spec.pelvicLen > 0.01 && spec.archetype !== 'flatfish' && spec.archetype !== 'squid') {
    for (const side of [-1, 1] as const) {
      const cs = evaluateFishCrossSection(spec, 0.36);
      const z0 = (0.5 - 0.36) * spec.length;
      const y0 = cs.centerY - cs.botH * 0.86;
      const x0 = side * cs.halfW * 0.25;
      const pos = new Float32Array([
        x0, y0, z0,
        x0 + side * spec.pelvicWidth * 0.35, y0 - spec.pelvicLen * 0.82, z0 - spec.pelvicLen * 0.52,
        x0 + side * spec.pelvicWidth * 0.2, y0 - spec.pelvicLen * 0.45, z0 - spec.pelvicLen * 0.85,
        x0, y0 + 0.008, z0 - spec.pelvicWidth * 0.9,
      ]);
      const uv = new Float32Array([0, 0, 0.2, 1, 0.8, 1, 1, 0]);
      const idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
      parts.push({ positions: pos, normals: computeSmoothNormals(pos, idx), uvs: uv, indices: idx });
    }
  }

  if (parts.length === 0) return null;
  return mergeRawMeshData(parts);
}

/**
 * 3b) サバ・クロマグロ等の小離鰭（finlets）を独立メッシュ化（黄色い小離鰭を別色で鮮やかに描画）
 */
export function generateFinletsGeometryData(
  spec: FishSculptSpec,
): RawIndexedMeshData | null {
  if (!spec.hasFinlets || spec.finletCount <= 0) return null;
  const parts: RawIndexedMeshData[] = [];
  const startU = spec.id === 'kuromaguro' ? 0.72 : 0.75;
  const endU = 0.92;
  for (let k = 0; k < spec.finletCount; k += 1) {
    const u = startU + ((endU - startU) * k) / Math.max(1, spec.finletCount - 1);
    for (const isTop of [true, false]) {
      parts.push(
        buildContourRibbonFin(
          spec,
          u - 0.012,
          u + 0.012,
          1,
          () => (spec.id === 'kuromaguro' ? 0.032 : 0.018),
          isTop,
          0,
          0.012,
        ),
      );
    }
  }
  return parts.length > 0 ? mergeRawMeshData(parts) : null;
}

/**
 * 4) 胸びれ（左右個別ピボットで軽くパタパタ揺らせる）
 */
export function generatePectoralFinGeometryData(
  spec: FishSculptSpec,
  sideSign: 1 | -1,
): RawIndexedMeshData | null {
  if (spec.pectoralLen <= 0.01 || spec.archetype === 'squid') return null;

  const segU = 4;
  const segV = 4;
  const cols = segV + 1;
  const positions = new Float32Array((segU + 1) * cols * 3);
  const uvs = new Float32Array((segU + 1) * cols * 2);

  for (let i = 0; i <= segU; i += 1) {
    const t = i / segU; // 0=base at gill, 1=fin tip
    const chord = spec.pectoralWidth * (0.45 + 0.55 * Math.sin(Math.pow(t, 0.55) * Math.PI * 0.85));
    const reachZ = -t * spec.pectoralLen * 0.88;
    const reachX = sideSign * Math.pow(t, 0.82) * spec.pectoralLen * spec.pectoralSweepOut;
    const droopY = -t * spec.pectoralLen * 0.16;

    for (let j = 0; j <= segV; j += 1) {
      const s = j / segV; // 0=leading upper edge, 1=trailing lower edge
      const vi = i * cols + j;
      if (spec.archetype === 'flatfish') {
        positions[vi * 3] = (s - 0.5) * chord;
        positions[vi * 3 + 1] = Math.abs(reachX) * 0.65;
        positions[vi * 3 + 2] = reachZ * 0.8;
      } else {
        positions[vi * 3] = reachX;
        positions[vi * 3 + 1] = droopY + (0.5 - s) * chord * (0.5 + 0.5 * t);
        positions[vi * 3 + 2] = reachZ - s * chord * 0.25;
      }
      uvs[vi * 2] = s;
      uvs[vi * 2 + 1] = t;
    }
  }

  const indices = new Uint16Array(segU * segV * 6);
  let p = 0;
  for (let i = 0; i < segU; i += 1) {
    for (let j = 0; j < segV; j += 1) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[p++] = a;
      indices[p++] = b;
      indices[p++] = d;
      indices[p++] = a;
      indices[p++] = d;
      indices[p++] = c;
    }
  }
  const normals = computeSmoothNormals(positions, indices);
  return { positions, normals, uvs, indices };
}

/**
 * 5) アオリイカ専用：大きく波打つエンペラ（外套膜両翼ヒレ）
 */
export function generateSquidEmperaGeometryData(spec: FishSculptSpec): RawIndexedMeshData {
  const span = spec.squidEmperaSpan ?? 0.27;
  const len = spec.squidEmperaLen ?? 0.60;
  const parts: RawIndexedMeshData[] = [];

  for (const side of [-1, 1] as const) {
    const segU = 14;
    const segV = 4;
    const cols = segV + 1;
    const positions = new Float32Array((segU + 1) * cols * 3);
    const uvs = new Float32Array((segU + 1) * cols * 2);

    for (let i = 0; i <= segU; i += 1) {
      const t = i / segU; // 0=nose (+Z), 1=toward collar (-Z)
      const u = 0.04 + t * (len / spec.length);
      const z = (0.5 - u) * spec.length;
      const cs = evaluateFishCrossSection(spec, u);
      const wingW = span * Math.sin(Math.pow(t, 0.78) * Math.PI);

      for (let j = 0; j <= segV; j += 1) {
        const s = j / segV; // 0=attached to mantle, 1=outer undulating rim
        const waveY = Math.sin(t * Math.PI * 3.5) * 0.016 * s;
        const vi = i * cols + j;
        positions[vi * 3] = side * (cs.halfW * 0.72 + wingW * s);
        positions[vi * 3 + 1] = waveY;
        positions[vi * 3 + 2] = z;
        uvs[vi * 2] = t;
        uvs[vi * 2 + 1] = s;
      }
    }

    const indices = new Uint16Array(segU * segV * 6);
    let p = 0;
    for (let i = 0; i < segU; i += 1) {
      for (let j = 0; j < segV; j += 1) {
        const a = i * cols + j;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices[p++] = a;
        indices[p++] = b;
        indices[p++] = d;
        indices[p++] = a;
        indices[p++] = d;
        indices[p++] = c;
      }
    }
    parts.push({ positions, normals: computeSmoothNormals(positions, indices), uvs, indices });
  }
  return mergeRawMeshData(parts);
}

/**
 * 6) アオリイカ専用：8本の腕＋2本の長い触腕（ローカル原点 = 頭部開口 -Z 方向へ伸びる）
 */
export function generateSquidTentaclesGeometryData(spec: FishSculptSpec): RawIndexedMeshData {
  const armLen = spec.squidArmLen ?? 0.38;
  const tentLen = spec.squidTentacleLen ?? 0.66;
  const parts: RawIndexedMeshData[] = [];

  const totalArms = 10; // 8 normal + 2 long feeding tentacles (index 3 and 7)
  for (let a = 0; a < totalArms; a += 1) {
    const isLong = a === 3 || a === 7;
    const angle = (a / totalArms) * Math.PI * 2;
    const baseR = 0.055;
    const len = isLong ? tentLen : armLen * (0.86 + (a % 3) * 0.08);
    const segLen = 6;
    const radSeg = 4;
    const cols = radSeg + 1;
    const positions = new Float32Array((segLen + 1) * cols * 3);
    const uvs = new Float32Array((segLen + 1) * cols * 2);

    const bx = Math.cos(angle) * baseR;
    const by = Math.sin(angle) * baseR;

    for (let i = 0; i <= segLen; i += 1) {
      const t = i / segLen;
      const spread = 1 + t * (isLong ? 0.55 : 0.92);
      const sway = Math.sin(t * Math.PI * 2.1 + a * 0.9) * (isLong ? 0.036 : 0.022) * t;
      const cx = bx * spread + Math.cos(angle + 1.2) * sway;
      const cy = by * spread + Math.sin(angle + 1.2) * sway;
      const cz = -t * len;

      // 長い触腕は先端がわずかにヘラ状（club）に膨らむ
      const club = isLong && t > 0.72 ? 1.0 + Math.sin(((t - 0.72) / 0.28) * Math.PI) * 1.1 : 1.0;
      const radius = (isLong ? 0.011 : 0.015) * (1 - t * 0.78) * club + 0.002;

      for (let j = 0; j <= radSeg; j += 1) {
        const phi = (j / radSeg) * Math.PI * 2;
        const vi = i * cols + j;
        positions[vi * 3] = cx + Math.cos(phi) * radius;
        positions[vi * 3 + 1] = cy + Math.sin(phi) * radius;
        positions[vi * 3 + 2] = cz;
        uvs[vi * 2] = j / radSeg;
        uvs[vi * 2 + 1] = t;
      }
    }

    const indices = new Uint16Array(segLen * radSeg * 6);
    let p = 0;
    for (let i = 0; i < segLen; i += 1) {
      for (let j = 0; j < radSeg; j += 1) {
        const v0 = i * cols + j;
        const v1 = v0 + 1;
        const v2 = v0 + cols;
        const v3 = v2 + 1;
        indices[p++] = v0;
        indices[p++] = v1;
        indices[p++] = v3;
        indices[p++] = v0;
        indices[p++] = v3;
        indices[p++] = v2;
      }
    }
    parts.push({ positions, normals: computeSmoothNormals(positions, indices), uvs, indices });
  }

  return mergeRawMeshData(parts);
}

/** 検証・スモークテスト用：指定魚種の全メッシュデータをまとめて生成 */
export function buildAllSpeciesMeshData(speciesId: string): {
  spec: FishSculptSpec;
  body: RawIndexedMeshData;
  caudal: RawIndexedMeshData | null;
  bodyFins: RawIndexedMeshData | null;
  finlets: RawIndexedMeshData | null;
  pectoralLeft: RawIndexedMeshData | null;
  pectoralRight: RawIndexedMeshData | null;
  squidEmpera: RawIndexedMeshData | null;
  squidTentacles: RawIndexedMeshData | null;
} | null {
  const spec = findFishSculptSpec(speciesId);
  if (!spec) return null;
  return {
    spec,
    body: generateFishBodyGeometryData(spec),
    caudal: generateCaudalFinGeometryData(spec),
    bodyFins: generateBodyFinsGeometryData(spec),
    finlets: generateFinletsGeometryData(spec),
    pectoralLeft: generatePectoralFinGeometryData(spec, 1),
    pectoralRight: generatePectoralFinGeometryData(spec, -1),
    squidEmpera: spec.archetype === 'squid' ? generateSquidEmperaGeometryData(spec) : null,
    squidTentacles: spec.archetype === 'squid' ? generateSquidTentaclesGeometryData(spec) : null,
  };
}
