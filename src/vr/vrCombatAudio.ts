/**
 * PHASE 7-ZF2: ZERO FRONTIER 本格多層プロシージャル Web Audio 戦闘サウンドエンジン（純粋 Web Audio API）。
 *
 * - マスタリング＆空間バス:
 *   - `bgmBus` -> `bgmDuckFilter` (LPF 18000Hz / 反転ダッキング時 720Hz) -> `bgmDuckGain` -> Dry / Reverb Send
 *   - `seBus` -> Dry / Reverb Send (`seWetSend` によるクリスタル残響拡張付き)
 *   - プロシージャル 0.85s ステレオ IR (`ConvolverNode` + 190Hz HPF) を `AudioContext` 単位で1回生成・キャッシュ
 *   - `DynamicsCompressorNode` (`threshold -10dB, knee 12, ratio 6, attack 0.003, release 0.14`) -> `masterGain` -> `destination`
 * - 先読み Lookahead シーケンサー (`25ms` 周期 / `0.10s` 先読みウィンドウ / `ctx.currentTime` 高精度スケジュール):
 *   - 曲1: `'clean_lab_pulse'` (118 BPM, F Lydian / C Maj9, 8小節展開)
 *   - 曲2: `'zero_frontier_engage'` (134 BPM, D Minor -> Bb -> C -> Dm, 16小節ドラマチック展開)
 * - 全14種の多層プロシージャル SE（FM変調・デチューンユニゾン・フィルターエンベロープ・サブパンチ・ノイズアタック・ペンタトニック和音）
 * - iPad Safari / WebKit 安全性:
 *   - `'suspended' | 'interrupted'` 安全復帰、共有ノイズ/IRキャッシュ (WeakMap)、SE 24ボイス / BGM 40ボイス上限＆自動回収
 *   - `visibilitychange` 連動自動ミュート＆復帰、`stopAllImmediate()` / `dispose()` でタイマー・ノードリーク 0 件
 */

import type {
  IVrCombatAudioEngine,
  VrCombatBgmIntensityParams,
  VrCombatBgmTrackId,
  VrCombatRank,
  VrCombatSeKind,
  VrCombatSePayload,
  VrEnemyKind,
  VrRealSfxKey,
} from './vrCombatTypes.ts';
import {
  VR_PRELOAD_SFX_KEYS,
  buildVrSfxUrl,
  evaluateRealSfxPlaybackPlan,
} from './vrCombatLogic.ts';

export interface VrCombatAudioHost {
  readonly getAudioContext: () => AudioContext | null;
  readonly isAudioMuted: () => boolean;
  readonly getMasterVolume01?: () => number;
}

// =============================================================================
// 内部定数・型定義
// =============================================================================

const LOOKAHEAD_INTERVAL_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.1;
const MAX_SE_VOICES = 24;
const MAX_BGM_VOICES = 40;

const BGM_BASE_GAIN = 0.42;
const SE_BASE_GAIN = 0.88;
const BGM_REVERB_SEND_GAIN = 0.28;
const SE_REVERB_SEND_GAIN = 0.24;
const SE_WET_SEND_GAIN = 0.56;
const REVERB_RETURN_GAIN = 0.36;

const BGM_FILTER_NORMAL_HZ = 18000;
const BGM_FILTER_DUCK_HZ = 720;
const BGM_DUCK_HOLD_SEC = 0.12;
const BGM_DUCK_RELEASE_SEC = 0.22;
const BGM_DUCK_GAIN = 0.38;

const SHIELD_LOW_WARN_COOLDOWN_SEC = 2.4;
const EPS_GAIN = 0.0001;

/** D Major Pentatonic 上昇ルート（コンボ倍率 1.0 -> 1.5 に応じて 6 段階上昇） */
const REVERSAL_PENTATONIC_ROOTS_MIDI = [62, 64, 66, 69, 71, 74] as const;

type WaveShaperCurve = NonNullable<WaveShaperNode['curve']>;

interface SharedAudioBuffers {
  readonly whiteNoise: AudioBuffer;
  readonly pinkNoise: AudioBuffer;
  readonly reverbIr: AudioBuffer;
  readonly softSatCurve: WaveShaperCurve;
  readonly heavySatCurve: WaveShaperCurve;
}

interface TrackedVoice {
  readonly id: number;
  readonly createdAt: number;
  readonly priority: number;
  readonly sources: AudioScheduledSourceNode[];
  readonly nodes: AudioNode[];
  cleaned: boolean;
  cleanup: (immediate: boolean) => void;
}

interface CleanLabBarSpec {
  readonly bassMidi: number;
  readonly padMidis: readonly [number, number, number];
  readonly arpScale: readonly [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
}

interface EngageBarSpec {
  readonly bassMidi: number;
  readonly chordMidis: readonly [number, number, number, number];
  readonly isSectionB: boolean;
  readonly isFillBar: boolean;
}

interface LeadNoteEvent {
  readonly step: number;
  readonly midi: number;
  readonly lenSteps: number;
  readonly vel: number;
}

/** AudioContext 単位の共有ノイズ・リバーブ IR キャッシュ（WeakMap により解放漏れ 0） */
const SHARED_BUFFER_CACHE = new WeakMap<AudioContext, SharedAudioBuffers>();

// =============================================================================
// 音楽データ（曲1: CLEAN LAB PULSE / 曲2: ZERO FRONTIER // ENGAGE）
// =============================================================================

const CLEAN_LAB_BPM = 118;
const CLEAN_LAB_TOTAL_BARS = 8;

const CLEAN_LAB_BARS: readonly CleanLabBarSpec[] = [
  // Bar 0: Fmaj9 (F Lydian home)
  {
    bassMidi: 41,
    padMidis: [57, 64, 67],
    arpScale: [65, 69, 72, 76, 79, 76, 72, 69],
  },
  // Bar 1: G6/F (Lydian #4 shimmer)
  {
    bassMidi: 41,
    padMidis: [59, 64, 67],
    arpScale: [67, 71, 74, 76, 79, 76, 74, 71],
  },
  // Bar 2: Em7(add11)
  {
    bassMidi: 40,
    padMidis: [55, 62, 67],
    arpScale: [64, 67, 71, 74, 79, 74, 71, 67],
  },
  // Bar 3: Am9
  {
    bassMidi: 45,
    padMidis: [60, 64, 71],
    arpScale: [69, 72, 76, 79, 83, 79, 76, 72],
  },
  // Bar 4: Fmaj9#11
  {
    bassMidi: 41,
    padMidis: [57, 64, 71],
    arpScale: [65, 69, 71, 76, 81, 76, 72, 69],
  },
  // Bar 5: Dm9
  {
    bassMidi: 38,
    padMidis: [57, 60, 64],
    arpScale: [62, 65, 69, 72, 76, 72, 69, 65],
  },
  // Bar 6: Cmaj9/E
  {
    bassMidi: 40,
    padMidis: [60, 62, 67],
    arpScale: [64, 67, 72, 74, 79, 76, 74, 71],
  },
  // Bar 7: G13sus4 turnaround
  {
    bassMidi: 43,
    padMidis: [60, 62, 69],
    arpScale: [67, 72, 74, 77, 81, 79, 76, 74],
  },
];

const CLEAN_LAB_ARP_INDICES = [
  0, 2, 4, 3, 1, 4, 6, 5, 0, 3, 4, 7, 2, 5, 4, 6,
] as const;

const CLEAN_LAB_ARP_VELS = [
  0.94, 0.56, 0.82, 0.46, 0.88, 0.52, 0.78, 0.5, 0.92, 0.55, 0.84, 0.48, 0.86,
  0.58, 0.78, 0.64,
] as const;

const ENGAGE_BPM = 134;
const ENGAGE_TOTAL_BARS = 16;

// PR #7: ストーリー導入シアター専用 緊迫シンセ BGM（108 BPM / C minor - Phrygian / 8小節）
const STORY_TENSION_BPM = 108;
const STORY_TENSION_TOTAL_BARS = 8;

interface StoryTensionBarSpec {
  readonly bassMidi: number;
  readonly padMidis: readonly [number, number, number];
  readonly radarMidi: number;
}

const STORY_TENSION_BARS: readonly StoryTensionBarSpec[] = [
  { bassMidi: 36, padMidis: [48, 51, 55], radarMidi: 84 }, // Cm
  { bassMidi: 36, padMidis: [48, 51, 56], radarMidi: 79 }, // Ab/C
  { bassMidi: 34, padMidis: [46, 50, 53], radarMidi: 82 }, // Bb
  { bassMidi: 31, padMidis: [46, 50, 55], radarMidi: 79 }, // Gm
  { bassMidi: 36, padMidis: [48, 51, 55], radarMidi: 87 }, // Cm
  { bassMidi: 37, padMidis: [49, 53, 56], radarMidi: 84 }, // Db (Phrygian tension)
  { bassMidi: 41, padMidis: [48, 53, 56], radarMidi: 80 }, // Fm
  { bassMidi: 43, padMidis: [48, 50, 55], radarMidi: 79 }, // G7sus4
];

const ENGAGE_BARS: readonly EngageBarSpec[] = [
  // Section A (Bars 0-7): D Minor -> Bb -> C -> Dm -> F -> Gm7 -> A7sus4
  { bassMidi: 38, chordMidis: [62, 65, 69, 74], isSectionB: false, isFillBar: false },
  { bassMidi: 38, chordMidis: [62, 65, 69, 76], isSectionB: false, isFillBar: false },
  { bassMidi: 34, chordMidis: [58, 62, 65, 70], isSectionB: false, isFillBar: false },
  { bassMidi: 36, chordMidis: [60, 64, 67, 72], isSectionB: false, isFillBar: false },
  { bassMidi: 38, chordMidis: [62, 65, 69, 74], isSectionB: false, isFillBar: false },
  { bassMidi: 41, chordMidis: [65, 69, 72, 77], isSectionB: false, isFillBar: false },
  { bassMidi: 43, chordMidis: [62, 67, 70, 74], isSectionB: false, isFillBar: false },
  { bassMidi: 33, chordMidis: [64, 69, 73, 76], isSectionB: false, isFillBar: true },
  // Section B (Bars 8-15): Climax soaring cyber chorus
  { bassMidi: 34, chordMidis: [62, 65, 69, 74], isSectionB: true, isFillBar: false },
  { bassMidi: 36, chordMidis: [64, 67, 72, 76], isSectionB: true, isFillBar: false },
  { bassMidi: 38, chordMidis: [65, 69, 74, 76], isSectionB: true, isFillBar: false },
  { bassMidi: 41, chordMidis: [65, 69, 72, 76], isSectionB: true, isFillBar: false },
  { bassMidi: 43, chordMidis: [65, 67, 70, 74], isSectionB: true, isFillBar: false },
  { bassMidi: 34, chordMidis: [62, 65, 70, 74], isSectionB: true, isFillBar: false },
  { bassMidi: 36, chordMidis: [64, 67, 74, 76], isSectionB: true, isFillBar: false },
  { bassMidi: 38, chordMidis: [62, 65, 69, 74], isSectionB: true, isFillBar: true },
];

/** 16分音符オクターブ・シンセベースパターン（0 = ルート, 12 = +1oct, -1 = 休符） */
const ENGAGE_BASS_OFFSETS = [
  0, 0, 12, 0, 0, 12, 0, 12, 0, 0, 12, 0, 12, 0, 12, 10,
] as const;

/** Section A / B 全16小節サイバーリードメロディ */
const ENGAGE_LEAD_BY_BAR: readonly (readonly LeadNoteEvent[])[] = [
  // Bar 0 (Dm)
  [
    { step: 0, midi: 74, lenSteps: 3, vel: 0.9 },
    { step: 3, midi: 77, lenSteps: 3, vel: 0.85 },
    { step: 6, midi: 76, lenSteps: 2, vel: 0.82 },
    { step: 10, midi: 72, lenSteps: 2, vel: 0.78 },
    { step: 12, midi: 74, lenSteps: 4, vel: 0.92 },
  ],
  // Bar 1 (Dm)
  [
    { step: 0, midi: 74, lenSteps: 2, vel: 0.85 },
    { step: 2, midi: 76, lenSteps: 2, vel: 0.82 },
    { step: 4, midi: 77, lenSteps: 4, vel: 0.9 },
    { step: 8, midi: 81, lenSteps: 4, vel: 0.95 },
    { step: 12, midi: 79, lenSteps: 4, vel: 0.86 },
  ],
  // Bar 2 (Bb)
  [
    { step: 0, midi: 77, lenSteps: 3, vel: 0.9 },
    { step: 3, midi: 74, lenSteps: 3, vel: 0.84 },
    { step: 6, midi: 70, lenSteps: 4, vel: 0.86 },
    { step: 12, midi: 74, lenSteps: 4, vel: 0.88 },
  ],
  // Bar 3 (C)
  [
    { step: 0, midi: 76, lenSteps: 3, vel: 0.92 },
    { step: 3, midi: 79, lenSteps: 3, vel: 0.9 },
    { step: 6, midi: 76, lenSteps: 4, vel: 0.85 },
    { step: 12, midi: 72, lenSteps: 4, vel: 0.84 },
  ],
  // Bar 4 (Dm)
  [
    { step: 0, midi: 74, lenSteps: 3, vel: 0.92 },
    { step: 3, midi: 77, lenSteps: 3, vel: 0.88 },
    { step: 6, midi: 81, lenSteps: 4, vel: 0.96 },
    { step: 12, midi: 79, lenSteps: 2, vel: 0.85 },
    { step: 14, midi: 77, lenSteps: 2, vel: 0.85 },
  ],
  // Bar 5 (F)
  [
    { step: 0, midi: 81, lenSteps: 3, vel: 0.95 },
    { step: 3, midi: 84, lenSteps: 3, vel: 0.96 },
    { step: 6, midi: 81, lenSteps: 4, vel: 0.88 },
    { step: 10, midi: 79, lenSteps: 2, vel: 0.82 },
    { step: 12, midi: 77, lenSteps: 4, vel: 0.88 },
  ],
  // Bar 6 (Gm7)
  [
    { step: 0, midi: 79, lenSteps: 3, vel: 0.92 },
    { step: 3, midi: 82, lenSteps: 3, vel: 0.94 },
    { step: 6, midi: 81, lenSteps: 4, vel: 0.9 },
    { step: 12, midi: 79, lenSteps: 4, vel: 0.86 },
  ],
  // Bar 7 (A7 turnaround)
  [
    { step: 0, midi: 81, lenSteps: 4, vel: 0.96 },
    { step: 4, midi: 79, lenSteps: 2, vel: 0.86 },
    { step: 6, midi: 76, lenSteps: 2, vel: 0.84 },
    { step: 8, midi: 73, lenSteps: 4, vel: 0.92 },
    { step: 12, midi: 76, lenSteps: 4, vel: 0.94 },
  ],
  // Bar 8 (Section B: BbMaj7)
  [
    { step: 0, midi: 77, lenSteps: 4, vel: 0.96 },
    { step: 4, midi: 81, lenSteps: 2, vel: 0.92 },
    { step: 6, midi: 79, lenSteps: 2, vel: 0.88 },
    { step: 8, midi: 77, lenSteps: 4, vel: 0.92 },
    { step: 12, midi: 74, lenSteps: 4, vel: 0.88 },
  ],
  // Bar 9 (C)
  [
    { step: 0, midi: 79, lenSteps: 4, vel: 0.96 },
    { step: 4, midi: 81, lenSteps: 2, vel: 0.92 },
    { step: 6, midi: 84, lenSteps: 4, vel: 0.98 },
    { step: 12, midi: 79, lenSteps: 4, vel: 0.9 },
  ],
  // Bar 10 (Dm9)
  [
    { step: 0, midi: 81, lenSteps: 6, vel: 1.0 },
    { step: 6, midi: 79, lenSteps: 2, vel: 0.88 },
    { step: 8, midi: 77, lenSteps: 4, vel: 0.92 },
    { step: 12, midi: 76, lenSteps: 4, vel: 0.88 },
  ],
  // Bar 11 (F)
  [
    { step: 0, midi: 77, lenSteps: 3, vel: 0.92 },
    { step: 3, midi: 81, lenSteps: 3, vel: 0.94 },
    { step: 6, midi: 84, lenSteps: 6, vel: 0.98 },
    { step: 12, midi: 81, lenSteps: 4, vel: 0.9 },
  ],
  // Bar 12 (Gm9)
  [
    { step: 0, midi: 82, lenSteps: 4, vel: 0.96 },
    { step: 4, midi: 81, lenSteps: 2, vel: 0.9 },
    { step: 6, midi: 79, lenSteps: 2, vel: 0.88 },
    { step: 8, midi: 82, lenSteps: 4, vel: 0.96 },
    { step: 12, midi: 84, lenSteps: 4, vel: 0.98 },
  ],
  // Bar 13 (Bb)
  [
    { step: 0, midi: 86, lenSteps: 6, vel: 1.0 },
    { step: 6, midi: 84, lenSteps: 2, vel: 0.9 },
    { step: 8, midi: 82, lenSteps: 4, vel: 0.94 },
    { step: 12, midi: 81, lenSteps: 4, vel: 0.92 },
  ],
  // Bar 14 (Cadd9)
  [
    { step: 0, midi: 84, lenSteps: 4, vel: 0.98 },
    { step: 4, midi: 86, lenSteps: 4, vel: 1.0 },
    { step: 8, midi: 88, lenSteps: 4, vel: 1.0 },
    { step: 12, midi: 84, lenSteps: 4, vel: 0.94 },
  ],
  // Bar 15 (Dm climax turnaround)
  [
    { step: 0, midi: 86, lenSteps: 6, vel: 1.0 },
    { step: 6, midi: 81, lenSteps: 2, vel: 0.9 },
    { step: 8, midi: 79, lenSteps: 2, vel: 0.88 },
    { step: 10, midi: 77, lenSteps: 2, vel: 0.88 },
    { step: 12, midi: 76, lenSteps: 2, vel: 0.9 },
    { step: 14, midi: 74, lenSteps: 2, vel: 0.94 },
  ],
];

const ENGAGE_ARP_STEPS = [
  0, 1, 2, 3, 2, 1, 3, 2, 0, 2, 3, 1, 2, 3, 1, 3,
] as const;

// =============================================================================
// ユーティリティ関数
// =============================================================================

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** 決定的 PRNG（共有ノイズ＆IR生成の品質均一化用） */
function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** AudioContext ごとに1回だけ共有ノイズ＆0.85sステレオIRを生成してキャッシュ */
function getOrCreateSharedBuffers(ctx: AudioContext): SharedAudioBuffers {
  const cached = SHARED_BUFFER_CACHE.get(ctx);
  if (cached) return cached;

  const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
  const noiseLen = Math.floor(sampleRate * 1.0);
  const rand = createMulberry32(0x7f2a9c51);

  // 1. ホワイトノイズ (1.0s)
  const whiteNoise = ctx.createBuffer(1, noiseLen, sampleRate);
  const whiteData = whiteNoise.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) {
    whiteData[i] = rand() * 2 - 1;
  }

  // 2. ピンク風ノイズ (1.0s, Paul Kellet フィルタ近似)
  const pinkNoise = ctx.createBuffer(1, noiseLen, sampleRate);
  const pinkData = pinkNoise.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let maxPink = 0.001;
  for (let i = 0; i < noiseLen; i++) {
    const w = rand() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    pinkData[i] = sample;
    const abs = Math.abs(sample);
    if (abs > maxPink) maxPink = abs;
  }
  const pinkNorm = 0.92 / maxPink;
  for (let i = 0; i < noiseLen; i++) {
    pinkData[i] *= pinkNorm;
  }

  // 3. クリーンSF空間ステレオ IR (0.85s, 初期反射タップ + 滑らかな高域減衰指数テイル)
  const irDurSec = 0.85;
  const irLen = Math.floor(sampleRate * irDurSec);
  const reverbIr = ctx.createBuffer(2, irLen, sampleRate);
  const irL = reverbIr.getChannelData(0);
  const irR = reverbIr.getChannelData(1);

  // 初期反射タップ（透明感ある左右デコリレーション幾何空間）
  const earlyTaps: readonly {
    readonly timeSec: number;
    readonly gainL: number;
    readonly gainR: number;
  }[] = [
    { timeSec: 0.011, gainL: 0.42, gainR: 0.14 },
    { timeSec: 0.017, gainL: 0.16, gainR: 0.38 },
    { timeSec: 0.025, gainL: 0.3, gainR: -0.22 },
    { timeSec: 0.036, gainL: -0.18, gainR: 0.28 },
    { timeSec: 0.049, gainL: 0.22, gainR: 0.18 },
    { timeSec: 0.064, gainL: -0.15, gainR: -0.19 },
  ];
  for (let t = 0; t < earlyTaps.length; t++) {
    const tap = earlyTaps[t];
    const idx = Math.floor(tap.timeSec * sampleRate);
    if (idx >= 0 && idx < irLen) {
      irL[idx] += tap.gainL;
      irR[idx] += tap.gainR;
    }
  }

  // 後期残響テイル（時間経過とともに高域が柔らかく溶けるワンポールLPF付き指数減衰）
  let lpL = 0;
  let lpR = 0;
  const attackSamples = Math.max(1, Math.floor(0.014 * sampleRate));
  for (let i = 0; i < irLen; i++) {
    const u = i / irLen;
    const attackEnv = i < attackSamples ? i / attackSamples : 1;
    const decayEnv = Math.exp(-5.4 * u) * (1 - u * 0.25) * attackEnv;
    // 時間経過でわずかに丸くなる高域ダンピング係数
    const damp = 0.28 + 0.52 * u;
    const nL = rand() * 2 - 1;
    const nR = rand() * 2 - 1;
    lpL = lpL * damp + nL * (1 - damp);
    lpR = lpR * damp + nR * (1 - damp);
    irL[i] += lpL * decayEnv * 0.48;
    irR[i] += lpR * decayEnv * 0.48;
  }

  // 4. サチュレーション／ウェーブシェイパー用共有ソフトクリップ曲線（iPad スピーカー音圧強化＆クリッピング防止）
  const buildSatCurve = (drive: number): WaveShaperCurve => {
    const samples = 256;
    const curve = new Float32Array(samples);
    const norm = Math.tanh(drive);
    for (let i = 0; i < samples; i += 1) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  };
  const softSatCurve = buildSatCurve(2.2);
  const heavySatCurve = buildSatCurve(4.4);

  const bundle: SharedAudioBuffers = {
    whiteNoise,
    pinkNoise,
    reverbIr,
    softSatCurve,
    heavySatCurve,
  };
  SHARED_BUFFER_CACHE.set(ctx, bundle);
  return bundle;
}

function createSafeShaper(
  ctx: AudioContext,
  curve: WaveShaperCurve,
): AudioNode {
  if (typeof ctx.createWaveShaper === 'function') {
    const shaper = ctx.createWaveShaper();
    shaper.curve = curve;
    shaper.oversample = '2x';
    return shaper;
  }
  const fallback = ctx.createGain();
  fallback.gain.value = 1;
  return fallback;
}

function createSafePanner(ctx: AudioContext, pan: number): AudioNode {
  const clamped = clamp(pan, -1, 1);
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamped;
    return panner;
  }
  const fallback = ctx.createGain();
  fallback.gain.value = 1;
  return fallback;
}

function safeDisconnect(node: AudioNode | null): void {
  if (!node) return;
  try {
    node.disconnect();
  } catch {
    // すでに切断済みでも無視
  }
}

function safeStopSource(src: AudioScheduledSourceNode): void {
  try {
    src.stop(0);
  } catch {
    // 未開始・終了済みでも無視
  }
}

// =============================================================================
// メイン実装クラス: VrCombatAudioEngine
// =============================================================================

export class VrCombatAudioEngine implements IVrCombatAudioEngine {
  private readonly host: VrCombatAudioHost;

  // AudioContext ＆ 常設マスタリング・空間バス
  private ctx: AudioContext | null = null;
  private sharedBuffers: SharedAudioBuffers | null = null;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private bgmBus: GainNode | null = null;
  private bgmDuckFilter: BiquadFilterNode | null = null;
  private bgmDuckGain: GainNode | null = null;
  private bgmReverbSend: GainNode | null = null;
  private seBus: GainNode | null = null;
  private seReverbSend: GainNode | null = null;
  private seWetSend: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbHighpass: BiquadFilterNode | null = null;
  private reverbReturnGain: GainNode | null = null;

  // 音量・ミュート・ライフサイクル状態
  private syncedMuted = false;
  private syncedMasterVolume01 = 1.0;
  private hasSyncedMaster = false;
  private lastAppliedMasterGain = -1;
  private paused = false;
  private tabHidden = false;
  private disposed = false;

  // BGM シーケンサー状態
  private bgmActive = false;
  private currentTrackId: VrCombatBgmTrackId | null = null;
  private currentStep = 0;
  private nextStepTime = 0;
  private sequencerTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStopTimeout: ReturnType<typeof setTimeout> | null = null;

  // 動的アレンジ強度（Wave / Combo / LowShield）
  private waveIndex = 1;
  private totalWaves = 3;
  private comboMultiplier = 1.0;
  private lowShield = false;
  private targetIntensity01 = 0.0;
  private currentIntensity01 = 0.0;

  // ボイス管理・スロットル保護
  private nextVoiceId = 1;
  private readonly activeSeVoices = new Set<TrackedVoice>();
  private readonly activeBgmVoices = new Set<TrackedVoice>();
  private readonly lastSeTimeByKind = new Map<VrCombatSeKind, number>();
  private lastShieldLowWarnTime = -Infinity;
  private pulseHitStreak = 0;
  private lastPulseHitTime = -Infinity;

  // PR #2.5: 実録 MP3 AudioBuffer キャッシュ＆同時発音・デバウンス管理
  private readonly decodedSfxBuffers = new Map<VrRealSfxKey, AudioBuffer>();
  private readonly inFlightSfxLoads = new Set<VrRealSfxKey>();
  private readonly lastRealSfxTime = new Map<VrRealSfxKey, number>();
  private readonly activeRealSfxCount = new Map<VrRealSfxKey, number>();
  private mechStepVariantIndex = 0;
  private collapseVariantIndex = 0;
  private realSfxPreloadStartedForCtx: AudioContext | null = null;
  private sfxPitchCounter = 0;
  // PR #7: 将来 vr_story_bgm.mp3 が置かれた場合に差し替え可能な拡張口（通常は Web Audio シンセ即時再生）
  private customStoryBgmBuffer: AudioBuffer | null = null;
  private storyBgmBufferSource: AudioBufferSourceNode | null = null;

  // タブ可視性リスナー管理
  private visibilityListenerAttached = false;
  private readonly handleVisibilityChange = (): void => {
    if (this.disposed) return;
    const isHidden =
      typeof document !== 'undefined' && Boolean(document.hidden);
    if (isHidden === this.tabHidden) return;
    this.tabHidden = isHidden;

    if (isHidden) {
      this.clearSequencerTimer();
      this.clearBgmStopTimeout();
      this.fadeMasterForVisibility(false);
      this.stopVoiceSet(this.activeBgmVoices, true);
    } else {
      this.fadeMasterForVisibility(true);
      if (this.bgmActive && !this.paused && this.currentTrackId) {
        this.unlockAndResume();
        const ctx = this.ensureGraph();
        if (ctx && this.bgmBus) {
          const now = ctx.currentTime;
          this.bgmBus.gain.cancelScheduledValues(now);
          this.bgmBus.gain.setValueAtTime(EPS_GAIN, now);
          this.bgmBus.gain.linearRampToValueAtTime(BGM_BASE_GAIN, now + 0.1);
          this.nextStepTime = now + 0.04;
          this.startSequencerLoop();
        }
      }
    }
  };

  constructor(host: VrCombatAudioHost) {
    this.host = host;
    this.syncedMuted = this.safeReadHostMuted();
    this.syncedMasterVolume01 = this.safeReadHostVolume();
    this.tabHidden =
      typeof document !== 'undefined' ? Boolean(document.hidden) : false;

    if (
      typeof document !== 'undefined' &&
      typeof document.addEventListener === 'function'
    ) {
      document.addEventListener(
        'visibilitychange',
        this.handleVisibilityChange,
      );
      this.visibilityListenerAttached = true;
    }
  }

  // ===========================================================================
  // パブリック API（IVrCombatAudioEngine 完全準拠）
  // ===========================================================================

  public unlockAndResume(): void {
    if (this.disposed) return;
    const ctx = this.ensureGraph();
    if (!ctx) return;

    this.preloadCoreRealSfx(ctx);

    const state = ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Safari の非ジェスチャ文脈での拒否を安全に吸収
          });
        }
      } catch {
        // 念のため同期例外も吸収
      }
    }

    this.applyEffectiveMasterGain(false);

    if (
      this.bgmActive &&
      !this.paused &&
      !this.tabHidden &&
      this.currentTrackId &&
      this.sequencerTimer === null
    ) {
      this.nextStepTime = ctx.currentTime + 0.035;
      this.startSequencerLoop();
    }
  }

  public preloadSfxKey(key: VrRealSfxKey): void {
    if (this.disposed) return;
    const ctx = this.ensureGraph();
    if (!ctx) return;
    this.loadSingleRealSfx(ctx, key);
  }

  public startBgm(trackId: VrCombatBgmTrackId, initialWave?: number): void {
    if (this.disposed) return;

    this.clearBgmStopTimeout();
    this.clearSequencerTimer();
    this.stopVoiceSet(this.activeBgmVoices, true);
    this.stopStoryBgmBuffer();

    this.currentTrackId = trackId;
    this.bgmActive = true;
    this.currentStep = 0;

    if (typeof initialWave === 'number' && Number.isFinite(initialWave)) {
      this.waveIndex = Math.max(1, Math.floor(initialWave));
      this.recomputeTargetIntensity();
      this.currentIntensity01 = this.targetIntensity01;
    }

    const ctx = this.ensureGraph();
    if (!ctx || !this.bgmBus || !this.bgmDuckFilter || !this.bgmDuckGain) {
      return;
    }

    this.unlockAndResume();
    const now = ctx.currentTime;

    // ダッキング状態をクリーン初期化
    this.bgmDuckFilter.frequency.cancelScheduledValues(now);
    this.bgmDuckFilter.frequency.setValueAtTime(BGM_FILTER_NORMAL_HZ, now);
    this.bgmDuckGain.gain.cancelScheduledValues(now);
    this.bgmDuckGain.gain.setValueAtTime(1.0, now);

    this.bgmBus.gain.cancelScheduledValues(now);
    if (this.paused || this.tabHidden) {
      this.bgmBus.gain.setValueAtTime(0, now);
      return;
    }

    this.bgmBus.gain.setValueAtTime(EPS_GAIN, now);
    this.bgmBus.gain.linearRampToValueAtTime(BGM_BASE_GAIN, now + 0.12);

    this.nextStepTime = now + 0.035;
    this.startSequencerLoop();
  }

  public stopBgm(immediate = false): void {
    this.bgmActive = false;
    this.currentTrackId = null;
    this.clearSequencerTimer();
    this.clearBgmStopTimeout();

    if (!this.ctx || !this.bgmBus) {
      this.stopVoiceSet(this.activeBgmVoices, true);
      return;
    }

    const now = this.ctx.currentTime;
    this.bgmBus.gain.cancelScheduledValues(now);

    if (immediate) {
      this.bgmBus.gain.setValueAtTime(0, now);
      this.stopVoiceSet(this.activeBgmVoices, true);
      return;
    }

    const curGain = Math.max(EPS_GAIN, this.bgmBus.gain.value);
    this.bgmBus.gain.setValueAtTime(curGain, now);
    this.bgmBus.gain.linearRampToValueAtTime(0, now + 0.16);

    this.bgmStopTimeout = setTimeout(() => {
      this.bgmStopTimeout = null;
      if (!this.bgmActive) {
        this.stopVoiceSet(this.activeBgmVoices, true);
        this.stopStoryBgmBuffer();
      }
    }, 190);
  }

  /** 将来 `public/assets/audio/vr/vr_story_bgm.mp3` が置かれた場合に差し替え可能な拡張口 */
  public setStoryBgmCustomBuffer(buffer: AudioBuffer | null): void {
    this.customStoryBgmBuffer = buffer;
  }

  public startStoryBgm(): void {
    if (this.disposed) return;

    this.clearBgmStopTimeout();
    this.clearSequencerTimer();
    this.stopVoiceSet(this.activeBgmVoices, true);
    this.stopStoryBgmBuffer();

    this.currentTrackId = 'story_tension';
    this.bgmActive = true;
    this.currentStep = 0;

    const ctx = this.ensureGraph();
    if (!ctx || !this.bgmBus || !this.bgmDuckFilter || !this.bgmDuckGain) {
      return;
    }

    this.unlockAndResume();
    const now = ctx.currentTime;

    this.bgmDuckFilter.frequency.cancelScheduledValues(now);
    this.bgmDuckFilter.frequency.setValueAtTime(BGM_FILTER_NORMAL_HZ, now);
    this.bgmDuckGain.gain.cancelScheduledValues(now);
    this.bgmDuckGain.gain.setValueAtTime(1.0, now);

    this.bgmBus.gain.cancelScheduledValues(now);
    if (this.paused || this.tabHidden) {
      this.bgmBus.gain.setValueAtTime(0, now);
      return;
    }

    this.bgmBus.gain.setValueAtTime(EPS_GAIN, now);
    this.bgmBus.gain.linearRampToValueAtTime(BGM_BASE_GAIN * 0.92, now + 0.25);

    if (this.customStoryBgmBuffer) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = this.customStoryBgmBuffer;
        src.loop = true;
        src.connect(this.bgmBus);
        src.start(now);
        this.storyBgmBufferSource = src;
        return;
      } catch {
        this.stopStoryBgmBuffer();
      }
    }

    this.nextStepTime = now + 0.035;
    this.startSequencerLoop();
  }

  public stopStoryBgm(fadeSec = 0.35): void {
    if (this.currentTrackId !== 'story_tension') {
      return;
    }
    this.bgmActive = false;
    this.currentTrackId = null;
    this.clearSequencerTimer();
    this.clearBgmStopTimeout();

    const safeFade = Math.max(0.05, Number.isFinite(fadeSec) ? fadeSec : 0.35);
    if (!this.ctx || !this.bgmBus) {
      this.stopVoiceSet(this.activeBgmVoices, true);
      this.stopStoryBgmBuffer();
      return;
    }

    const now = this.ctx.currentTime;
    const curGain = Math.max(EPS_GAIN, this.bgmBus.gain.value);
    this.bgmBus.gain.cancelScheduledValues(now);
    this.bgmBus.gain.setValueAtTime(curGain, now);
    this.bgmBus.gain.linearRampToValueAtTime(0, now + safeFade);

    const delayMs = Math.ceil(safeFade * 1000) + 40;
    this.bgmStopTimeout = setTimeout(() => {
      this.bgmStopTimeout = null;
      if (!this.bgmActive) {
        this.stopVoiceSet(this.activeBgmVoices, true);
        this.stopStoryBgmBuffer();
      }
    }, delayMs);
  }

  private stopStoryBgmBuffer(): void {
    const src = this.storyBgmBufferSource;
    if (!src) return;
    this.storyBgmBufferSource = null;
    safeStopSource(src);
    safeDisconnect(src);
  }

  public setPaused(paused: boolean): void {
    if (this.disposed) return;
    if (this.paused === paused) return;
    this.paused = paused;

    const ctx = this.ctx;
    if (paused) {
      this.clearSequencerTimer();
      this.clearBgmStopTimeout();
      if (ctx && this.bgmBus) {
        const now = ctx.currentTime;
        const cur = Math.max(EPS_GAIN, this.bgmBus.gain.value);
        this.bgmBus.gain.cancelScheduledValues(now);
        this.bgmBus.gain.setValueAtTime(cur, now);
        this.bgmBus.gain.linearRampToValueAtTime(0, now + 0.06);
        this.bgmStopTimeout = setTimeout(() => {
          this.bgmStopTimeout = null;
          if (this.paused) {
            this.stopVoiceSet(this.activeBgmVoices, true);
          }
        }, 80);
      } else {
        this.stopVoiceSet(this.activeBgmVoices, true);
      }
      return;
    }

    // ポーズ解除
    this.clearBgmStopTimeout();
    if (this.bgmActive && !this.tabHidden && this.currentTrackId) {
      const activeCtx = this.ensureGraph();
      if (activeCtx && this.bgmBus) {
        this.unlockAndResume();
        const now = activeCtx.currentTime;
        this.bgmBus.gain.cancelScheduledValues(now);
        this.bgmBus.gain.setValueAtTime(EPS_GAIN, now);
        this.bgmBus.gain.linearRampToValueAtTime(BGM_BASE_GAIN, now + 0.09);
        this.nextStepTime = now + 0.035;
        this.startSequencerLoop();
      }
    }
  }

  public setBgmIntensity(params: VrCombatBgmIntensityParams): void {
    if (this.disposed) return;
    this.waveIndex = Math.max(1, Math.floor(params.waveIndex));
    this.totalWaves = Math.max(1, Math.floor(params.totalWaves));
    this.comboMultiplier = clamp(params.comboMultiplier, 1.0, 2.0);
    this.lowShield = Boolean(params.lowShield);
    this.recomputeTargetIntensity();
  }

  public triggerReversalDucking(): void {
    if (this.disposed || this.tabHidden) return;
    const ctx = this.ensureGraph();
    if (!ctx || !this.bgmDuckFilter || !this.bgmDuckGain) return;

    const now = ctx.currentTime;
    const filterFreq = this.bgmDuckFilter.frequency;
    const duckGain = this.bgmDuckGain.gain;

    const safeStartHz = clamp(
      filterFreq.value,
      BGM_FILTER_DUCK_HZ,
      BGM_FILTER_NORMAL_HZ,
    );
    const safeStartGain = clamp(duckGain.value, BGM_DUCK_GAIN, 1.0);

    const dropEnd = now + 0.018;
    const holdEnd = dropEnd + BGM_DUCK_HOLD_SEC;
    const recoverEnd = holdEnd + BGM_DUCK_RELEASE_SEC;

    filterFreq.cancelScheduledValues(now);
    filterFreq.setValueAtTime(safeStartHz, now);
    filterFreq.exponentialRampToValueAtTime(BGM_FILTER_DUCK_HZ, dropEnd);
    filterFreq.setValueAtTime(BGM_FILTER_DUCK_HZ, holdEnd);
    filterFreq.exponentialRampToValueAtTime(BGM_FILTER_NORMAL_HZ, recoverEnd);

    duckGain.cancelScheduledValues(now);
    duckGain.setValueAtTime(safeStartGain, now);
    duckGain.linearRampToValueAtTime(BGM_DUCK_GAIN, dropEnd);
    duckGain.setValueAtTime(BGM_DUCK_GAIN, holdEnd);
    duckGain.linearRampToValueAtTime(1.0, recoverEnd);
  }

  public playSe(event: VrCombatSePayload): void {
    if (this.disposed || this.tabHidden) return;
    if (this.isEffectivelyMuted()) return;

    const ctx = this.ensureGraph();
    if (!ctx || !this.seBus || !this.seWetSend || !this.sharedBuffers) return;

    const state = ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      this.unlockAndResume();
    }

    const now = ctx.currentTime;

    // 連射スロットル ＆ 低シールド警告クールダウン保護
    if (event.kind === 'shield_low_warn') {
      if (now - this.lastShieldLowWarnTime < SHIELD_LOW_WARN_COOLDOWN_SEC) {
        return;
      }
      this.lastShieldLowWarnTime = now;
    } else {
      const minGapSec = this.getSeThrottleSec(event.kind);
      if (minGapSec > 0) {
        const last = this.lastSeTimeByKind.get(event.kind) ?? -Infinity;
        if (now - last < minGapSec) {
          return;
        }
        this.lastSeTimeByKind.set(event.kind, now);
      }
    }

    switch (event.kind) {
      case 'pulse_fire': {
        const key = event.empowered ? 'vr_counter_shot' : 'vr_pulse_shot';
        const res = this.tryPlayRealSfx(ctx, now, key, { priority: 5 });
        if (res === 'fallback') {
          this.playSePulseFire(ctx, now);
        }
        break;
      }
      case 'pulse_hit': {
        const armored = Boolean(event.armored);
        const res = this.tryPlayRealSfx(ctx, now, 'vr_hit_confirm', {
          priority: 5,
          gainScale: armored ? 0.85 : 1.0,
          rateScale: armored ? 0.86 : 1.0,
        });
        if (res === 'fallback') {
          this.playSePulseHit(ctx, now, armored);
        }
        break;
      }
      case 'cluster_boom': {
        const dist = event.distanceM ?? 8;
        const att = clamp(1.12 - dist / 26, 0.35, 1.0);
        const res = this.tryPlayRealSfx(ctx, now, 'vr_cluster_boom', {
          priority: 7,
          gainScale: att,
        });
        if (res === 'fallback') {
          this.playSeEnemyProjectileImpact(ctx, now, dist, false);
        }
        break;
      }
      case 'dodge_step': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_step_boost', {
          priority: 6,
        });
        if (res === 'fallback') {
          this.playSeDodgeStep(ctx, now);
        }
        break;
      }
      case 'telegraph_charge': {
        const heavy = Boolean(event.heavy);
        const res = this.tryPlayRealSfx(ctx, now, 'vr_enemy_charge', {
          priority: 6,
          gainScale: heavy ? 1.08 : 0.85,
          rateScale: heavy ? 0.9 : 1.06,
        });
        if (res === 'fallback') {
          this.playSeTelegraphCharge(ctx, now, heavy);
        }
        break;
      }
      case 'reversal_window_cue': {
        // 既存の高音クリスタル金属シンセを維持しつつ、居合抜き実録音を軽めに重ねて視認・聴覚反応を最大化
        this.playSeReversalWindowCue(ctx, now);
        this.tryPlayRealSfx(ctx, now, 'vr_reversal_slash', {
          priority: 8,
          gainScale: 0.42,
          rateScale: 1.12,
        });
        break;
      }
      case 'reversal_success': {
        const combo = event.comboMultiplier ?? 1.0;
        const heavy = Boolean(event.heavy) || (event.energyGain ?? 0) >= 50;
        const comboStep = Math.round(clamp((combo - 1.0) / 0.1, 0, 5));
        const slashRes = this.tryPlayRealSfx(ctx, now, 'vr_reversal_slash', {
          priority: 10,
          gainScale: heavy ? 0.92 : 0.72,
          rateScale: 1.0 + comboStep * 0.02,
          forceWet: true,
        });
        const chargeRes = this.tryPlayRealSfx(ctx, now, 'vr_reversal_charge', {
          priority: 9,
          delaySec: 0.02,
          gainScale: heavy ? 0.95 : 0.8,
          rateScale: 1.0 + comboStep * 0.025,
          forceWet: true,
        });
        const gainRes = this.tryPlayRealSfx(ctx, now, 'vr_reversal_gain', {
          priority: 9,
          delaySec: 0.085,
          gainScale: heavy ? 0.95 : 0.82,
          rateScale: 1.0 + comboStep * 0.03,
          forceWet: true,
        });
        if (
          slashRes === 'fallback' &&
          chargeRes === 'fallback' &&
          gainRes === 'fallback'
        ) {
          this.playSeReversalSuccess(ctx, now, combo, heavy);
        }
        break;
      }
      case 'nova_ready':
        this.playSeNovaReady(ctx, now);
        break;
      case 'zero_nova_cast': {
        // ゼロ・ノヴァ発動：vr_nova_release + vr_nova_blast の2層大迫力再生（未ロード時は既存シンセへ完全フォールバック）
        const relRes = this.tryPlayRealSfx(ctx, now, 'vr_nova_release', {
          priority: 12,
          gainScale: 1.0,
          forceWet: true,
        });
        const blastRes = this.tryPlayRealSfx(ctx, now, 'vr_nova_blast', {
          priority: 12,
          delaySec: 0.055,
          gainScale: 1.0,
          forceWet: true,
        });
        if (relRes === 'fallback' && blastRes === 'fallback') {
          this.playSeZeroNovaCast(ctx, now);
        }
        break;
      }
      case 'nova_hit': {
        const hitRes = this.tryPlayRealSfx(ctx, now, 'vr_nova_hit', {
          priority: 11,
          delaySec: 0.08,
          gainScale: 1.0,
          forceWet: true,
        });
        if (hitRes === 'fallback') {
          this.playSePulseHit(ctx, now, false);
        }
        break;
      }
      case 'enemy_defeat': {
        const enemyKind = event.enemyKind ?? 'sec_drone_01';
        if (enemyKind === 'sentinel_02') {
          // ウォーカー撃破：大爆発 + 巨大ロボット倒壊の2層再生
          const walkerRes = this.tryPlayRealSfx(ctx, now, 'vr_defeat_walker', {
            priority: 11,
            forceWet: true,
          });
          const collapseRes = this.tryPlayRealSfx(
            ctx,
            now,
            'vr_mech_collapse',
            {
              priority: 10,
              delaySec: 0.14,
              forceWet: true,
            },
          );
          if (walkerRes === 'fallback' && collapseRes === 'fallback') {
            this.playSeEnemyDefeat(ctx, now, enemyKind);
          }
        } else if (enemyKind === 'sec_drone_01') {
          const droneRes = this.tryPlayRealSfx(ctx, now, 'vr_defeat_drone', {
            priority: 9,
            forceWet: true,
          });
          if (droneRes === 'fallback') {
            this.playSeEnemyDefeat(ctx, now, enemyKind);
          }
        } else {
          this.playSeEnemyDefeat(ctx, now, enemyKind);
        }
        break;
      }
      case 'player_hit': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_player_hit', {
          priority: 10,
          gainScale: event.heavy ? 1.12 : 1.0,
        });
        if (res === 'fallback') {
          this.playSePlayerHit(ctx, now);
        }
        if (event.heavy) {
          this.playSePlayerHitHeavySub(ctx, now);
        }
        break;
      }
      case 'shield_low_warn':
        this.playSeShieldLowWarn(ctx, now);
        break;
      case 'terminal_activate':
        this.playSeTerminalActivate(ctx, now);
        break;
      case 'result_fanfare':
        this.playSeResultFanfare(
          ctx,
          now,
          event.outcome ?? 'victory',
          event.rank,
        );
        break;
      case 'vr_ui_click':
        this.playSeUiClick(ctx, now);
        break;
      case 'sentinel_footstep': {
        const dist = event.distanceM ?? 8;
        const att = clamp(1.12 - dist / 22, 0.22, 1.0);
        const stepKeys: readonly VrRealSfxKey[] = [
          'vr_mech_step_1',
          'vr_mech_step_2',
          'vr_mech_step_3',
        ];
        const stepKey = stepKeys[this.mechStepVariantIndex % stepKeys.length];
        this.mechStepVariantIndex =
          (this.mechStepVariantIndex + 1) % stepKeys.length;
        const res = this.tryPlayRealSfx(ctx, now, stepKey, {
          priority: 4,
          gainScale: att,
        });
        if (res === 'fallback') {
          this.playSeSentinelFootstep(ctx, now, dist);
        }
        break;
      }
      case 'enemy_plasma_fire': {
        const heavy = Boolean(event.heavy);
        const key: VrRealSfxKey = heavy ? 'vr_cannon_fire' : 'vr_drone_fire';
        const res = this.tryPlayRealSfx(ctx, now, key, {
          priority: heavy ? 7 : 6,
        });
        if (res === 'fallback') {
          this.playSeEnemyPlasmaFire(ctx, now, heavy);
        }
        break;
      }
      case 'enemy_projectile_impact': {
        const dist = event.distanceM ?? 10;
        const heavy = Boolean(event.heavy);
        const att = clamp(1.15 - dist / 24, 0.25, 1.0) * (heavy ? 1.05 : 0.78);
        const res = this.tryPlayRealSfx(ctx, now, 'vr_impact_boom', {
          priority: heavy ? 8 : 6,
          gainScale: att,
          rateScale: heavy ? 0.94 : 1.08,
        });
        if (res === 'fallback') {
          this.playSeEnemyProjectileImpact(ctx, now, dist, heavy);
        }
        break;
      }
      case 'evo_pick': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_evo_pick', {
          priority: 9,
          forceWet: true,
        });
        if (res === 'fallback') {
          this.playSeTerminalActivate(ctx, now);
        }
        break;
      }
      case 'evo_chrono': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_evo_chrono', {
          priority: 9,
          forceWet: true,
        });
        if (res === 'fallback') {
          this.playSeReversalWindowCue(ctx, now);
        }
        break;
      }
      case 'evo_bolt': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_evo_bolt', {
          priority: 7,
          forceWet: true,
        });
        if (res === 'fallback') {
          this.playSePulseHit(ctx, now, false);
        }
        break;
      }
      case 'evo_heal': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_evo_heal', {
          priority: 8,
          forceWet: true,
        });
        if (res === 'fallback') {
          this.playSeNovaReady(ctx, now);
        }
        break;
      }
      case 'ui_confirm': {
        const key: VrRealSfxKey = event.heavy
          ? 'vr_ui_confirm_14'
          : 'vr_ui_confirm_10';
        const res = this.tryPlayRealSfx(ctx, now, key, {
          priority: 6,
        });
        if (res === 'fallback') {
          this.playSeUiClick(ctx, now);
        }
        break;
      }
      case 'shop_register': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_shop_register', {
          priority: 8,
        });
        if (res === 'fallback') {
          this.playSeTerminalActivate(ctx, now);
        }
        break;
      }
      case 'card_issue_start': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_card_display_1', {
          priority: 9,
          forceWet: true,
        });
        if (res === 'fallback') {
          this.playSeReversalWindowCue(ctx, now);
        }
        break;
      }
      case 'card_issue_reveal': {
        const rarity = event.cardRarity ?? 'N';
        if (rarity === 'LEGEND' || rarity === 'SSR') {
          const gleamRes = this.tryPlayRealSfx(ctx, now, 'vr_card_gleam_3', {
            priority: 11,
            forceWet: true,
          });
          const getRes = this.tryPlayRealSfx(ctx, now, 'vr_item_get_2', {
            priority: 10,
            delaySec: 0.14,
            forceWet: true,
          });
          const cheerKey: VrRealSfxKey =
            rarity === 'LEGEND' ? 'vr_stadium_cheer' : 'vr_cheer_applause';
          this.tryPlayRealSfx(ctx, now, cheerKey, {
            priority: 9,
            delaySec: 0.24,
            forceWet: true,
          });
          if (gleamRes === 'fallback' && getRes === 'fallback') {
            this.playSeResultFanfare(ctx, now, 'victory', 'S');
          }
        } else if (rarity === 'SR') {
          const gleamRes = this.tryPlayRealSfx(ctx, now, 'vr_card_gleam_3', {
            priority: 10,
            forceWet: true,
          });
          const getRes = this.tryPlayRealSfx(ctx, now, 'vr_item_get_2', {
            priority: 9,
            delaySec: 0.12,
            forceWet: true,
          });
          if (gleamRes === 'fallback' && getRes === 'fallback') {
            this.playSeTerminalActivate(ctx, now);
          }
        } else {
          const gleamRes = this.tryPlayRealSfx(ctx, now, 'vr_card_gleam_1', {
            priority: 9,
            forceWet: true,
          });
          if (gleamRes === 'fallback') {
            this.playSeNovaReady(ctx, now);
          }
        }
        break;
      }
      case 'card_tri_missile': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_missile', {
          priority: 11,
          forceWet: true,
        });
        if (res === 'fallback') {
          this.playSeZeroNovaCast(ctx, now);
        }
        break;
      }
      case 'card_plasma_blade': {
        const iaiRes = this.tryPlayRealSfx(ctx, now, 'vr_reversal_slash', {
          priority: 12,
          forceWet: true,
        });
        const gleamRes = this.tryPlayRealSfx(ctx, now, 'vr_card_gleam_3', {
          priority: 11,
          delaySec: 0.03,
          forceWet: true,
        });
        const slashRes = this.tryPlayRealSfx(ctx, now, 'vr_melee_hit_4', {
          priority: 12,
          delaySec: 0.06,
          forceWet: true,
        });
        if (
          iaiRes === 'fallback' &&
          gleamRes === 'fallback' &&
          slashRes === 'fallback'
        ) {
          this.playSeReversalSuccess(ctx, now, 1.4, true);
        }
        break;
      }
      case 'card_atlas_buster': {
        const cannonRes = this.tryPlayRealSfx(ctx, now, 'vr_cannon_fire_2', {
          priority: 12,
          forceWet: true,
        });
        const blastRes = this.tryPlayRealSfx(ctx, now, 'vr_nova_blast', {
          priority: 11,
          delaySec: 0.04,
          gainScale: 0.85,
          forceWet: true,
        });
        if (cannonRes === 'fallback' && blastRes === 'fallback') {
          this.playSeZeroNovaCast(ctx, now);
        }
        break;
      }
      case 'card_zero_infinity': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_warp', {
          priority: 10,
          forceWet: true,
        });
        if (res === 'fallback') {
          this.playSeNovaReady(ctx, now);
        }
        break;
      }
      case 'boost_pad_trigger': {
        const res = this.tryPlayRealSfx(ctx, now, 'vr_warp', {
          priority: 10,
          forceWet: true,
        });
        if (res === 'fallback') {
          this.playSeDodgeStep(ctx, now);
          this.playSeNovaReady(ctx, now + 0.03);
        }
        break;
      }
      // PR #4: ATLAS-01 ボス専用オンデマンド実録効果音（未ロード時は既存シンセへ安全フォールバック）
      case 'boss_intro_warning': {
        const sirenRes = this.tryPlayRealSfx(ctx, now, 'vr_space_base_siren', {
          priority: 11,
          forceWet: true,
        });
        const bootRes = this.tryPlayRealSfx(ctx, now, 'vr_mech_boot_2', {
          priority: 11,
          delaySec: 0.28,
          forceWet: true,
        });
        if (sirenRes === 'fallback' && bootRes === 'fallback') {
          this.playSeTelegraphCharge(ctx, now, true);
          this.playSeShieldLowWarn(ctx, now + 0.12);
        }
        break;
      }
      case 'boss_phase2_alarm': {
        const alarmRes = this.tryPlayRealSfx(ctx, now, 'vr_alarm_siren', {
          priority: 11,
          forceWet: true,
        });
        if (alarmRes === 'fallback') {
          this.playSeShieldLowWarn(ctx, now);
          this.playSeTelegraphCharge(ctx, now + 0.08, true);
        }
        break;
      }
      case 'boss_laser_sweep': {
        const beamRes = this.tryPlayRealSfx(ctx, now, 'vr_cannon_fire_2', {
          priority: 11,
          forceWet: true,
        });
        if (beamRes === 'fallback') {
          this.playSeEnemyPlasmaFire(ctx, now, true);
        }
        break;
      }
      case 'boss_slam_impact': {
        const dist = event.distanceM ?? 8;
        const att = clamp(1.18 - dist / 26, 0.35, 1.0);
        const boomRes = this.tryPlayRealSfx(ctx, now, 'vr_impact_boom', {
          priority: 11,
          gainScale: att * 1.08,
          rateScale: 0.88,
          forceWet: true,
        });
        const armRes = this.tryPlayRealSfx(ctx, now, 'vr_giant_mech_arm_3', {
          priority: 10,
          delaySec: 0.04,
          gainScale: att,
          forceWet: true,
        });
        if (boomRes === 'fallback' && armRes === 'fallback') {
          this.playSeEnemyProjectileImpact(ctx, now, dist, true);
        }
        break;
      }
      case 'boss_missile_launch': {
        const misRes = this.tryPlayRealSfx(ctx, now, 'vr_missile', {
          priority: 9,
          forceWet: true,
        });
        if (misRes === 'fallback') {
          this.playSeEnemyPlasmaFire(ctx, now, false);
        }
        break;
      }
      case 'boss_armor_break': {
        const glassRes = this.tryPlayRealSfx(ctx, now, 'vr_glass_shatter_1', {
          priority: 12,
          forceWet: true,
        });
        const rockRes = this.tryPlayRealSfx(ctx, now, 'vr_rock_split', {
          priority: 12,
          delaySec: 0.05,
          forceWet: true,
        });
        if (glassRes === 'fallback' && rockRes === 'fallback') {
          this.playSeZeroNovaCast(ctx, now);
          this.playSeReversalSuccess(ctx, now + 0.04, 1.5, true);
        }
        break;
      }
      case 'boss_defeat_climax': {
        const walkRes = this.tryPlayRealSfx(ctx, now, 'vr_defeat_walker', {
          priority: 12,
          forceWet: true,
        });
        const colRes = this.tryPlayRealSfx(ctx, now, 'vr_mech_collapse', {
          priority: 12,
          delaySec: 0.16,
          forceWet: true,
        });
        const cheerRes = this.tryPlayRealSfx(ctx, now, 'vr_stadium_cheer', {
          priority: 11,
          delaySec: 0.42,
          forceWet: true,
        });
        if (
          walkRes === 'fallback' &&
          colRes === 'fallback' &&
          cheerRes === 'fallback'
        ) {
          this.playSeEnemyDefeat(ctx, now, 'boss_atlas_01');
          this.playSeResultFanfare(ctx, now + 0.25, 'victory', 'S');
        }
        break;
      }
      // PR #6: 狙撃ドローン・暴走データリレー破壊・公開マッチ大歓声（オンデマンド未ロード時シンセフォールバック）
      case 'sniper_lock_cue': {
        const radarRes = this.tryPlayRealSfx(ctx, now, 'vr_radar_detector', {
          priority: 8,
          gainScale: 0.9,
          rateScale: 1.08,
        });
        if (radarRes === 'fallback') {
          this.playSeReversalWindowCue(ctx, now);
        }
        break;
      }
      case 'sniper_fire': {
        const sniperRes = this.tryPlayRealSfx(ctx, now, 'vr_heavy_sniper_fire', {
          priority: 10,
          gainScale: 1.0,
          forceWet: true,
        });
        if (sniperRes === 'fallback') {
          this.playSeEnemyPlasmaFire(ctx, now, true);
        }
        break;
      }
      case 'relay_destroy': {
        const glassRes = this.tryPlayRealSfx(ctx, now, 'vr_glass_shatter_1', {
          priority: 11,
          forceWet: true,
        });
        if (glassRes === 'fallback') {
          this.playSeEnemyProjectileImpact(ctx, now, 6, true);
        }
        break;
      }
      case 'relay_all_break': {
        const splitRes = this.tryPlayRealSfx(ctx, now, 'vr_rock_split', {
          priority: 12,
          forceWet: true,
        });
        this.tryPlayRealSfx(ctx, now, 'vr_glass_shatter_1', {
          priority: 11,
          delaySec: 0.08,
          forceWet: true,
        });
        if (splitRes === 'fallback') {
          this.playSeZeroNovaCast(ctx, now);
        }
        break;
      }
      case 'audience_cheer': {
        const key: VrRealSfxKey = event.heavy
          ? 'vr_stadium_cheer'
          : event.rank === 'S'
            ? 'vr_big_applause'
            : 'vr_cheer_applause';
        const cheerRes = this.tryPlayRealSfx(ctx, now, key, {
          priority: 8,
          gainScale: event.heavy ? 0.95 : 0.78,
          forceWet: true,
        });
        if (cheerRes === 'fallback') {
          this.playSeNovaReady(ctx, now);
        }
        break;
      }
      // PR #7: フルダイブ突入（vr_warp.mp3 ＋ 上昇サイバースイープ重畳）＆ カッチョ着信 2 音チャイム
      case 'vr_dive_warp': {
        const isFull = event.heavy !== false;
        this.tryPlayRealSfx(ctx, now, 'vr_warp', {
          priority: 12,
          gainScale: isFull ? 1.0 : 0.88,
          rateScale: isFull ? 0.94 : 1.15,
          forceWet: true,
        });
        this.playSeDiveWarpSweep(ctx, now, isFull);
        break;
      }
      case 'kaccho_chime': {
        this.playSeKacchoChime(ctx, now);
        break;
      }
      // PR #9: 破壊可能建造物8基＆主ビル外壁ネオンパネル6枚 実録崩落音（未ロード時は既存シンセフォールバック）
      case 'destructible_hit': {
        const hitRes = this.tryPlayRealSfx(ctx, now, 'vr_hit_confirm', {
          priority: 5,
          gainScale: 0.65,
          rateScale: 0.82,
        });
        if (hitRes === 'fallback') {
          this.playSePulseHit(ctx, now, true);
        }
        break;
      }
      case 'destructible_break_large': {
        const lgKey: VrRealSfxKey =
          this.collapseVariantIndex % 2 === 0
            ? 'vr_structure_collapse_lg_1'
            : 'vr_structure_collapse_lg_2';
        this.collapseVariantIndex += 1;
        const lgRes = this.tryPlayRealSfx(ctx, now, lgKey, {
          priority: 10,
          gainScale: 0.92,
          forceWet: true,
        });
        this.tryPlayRealSfx(ctx, now, 'vr_rock_split', {
          priority: 9,
          delaySec: 0.04,
          gainScale: 0.65,
          forceWet: true,
        });
        if (lgRes === 'fallback') {
          this.playSeEnemyProjectileImpact(ctx, now, 5, true);
        }
        break;
      }
      case 'destructible_break_small': {
        const smKey: VrRealSfxKey =
          this.collapseVariantIndex % 2 === 0
            ? 'vr_structure_collapse_sm_1'
            : 'vr_structure_collapse_sm_2';
        this.collapseVariantIndex += 1;
        const smRes = this.tryPlayRealSfx(ctx, now, smKey, {
          priority: 9,
          gainScale: 0.88,
          forceWet: true,
        });
        this.tryPlayRealSfx(ctx, now, 'vr_glass_shatter_1', {
          priority: 8,
          delaySec: 0.03,
          gainScale: 0.52,
          forceWet: true,
        });
        if (smRes === 'fallback') {
          this.playSeEnemyProjectileImpact(ctx, now, 7, false);
        }
        break;
      }
      case 'destructible_break_glass': {
        const glassRes = this.tryPlayRealSfx(ctx, now, 'vr_glass_shatter_1', {
          priority: 10,
          gainScale: 0.9,
          forceWet: true,
        });
        this.tryPlayRealSfx(ctx, now, 'vr_structure_collapse_sm_1', {
          priority: 8,
          delaySec: 0.05,
          gainScale: 0.58,
          forceWet: true,
        });
        if (glassRes === 'fallback') {
          this.playSeReversalWindowCue(ctx, now);
        }
        break;
      }
    }
  }

  public syncMasterAudio(muted: boolean, masterVolume01: number): void {
    const nextMuted = Boolean(muted);
    const nextVol = clamp(masterVolume01, 0, 1);
    const unchanged =
      this.hasSyncedMaster &&
      this.syncedMuted === nextMuted &&
      Math.abs(this.syncedMasterVolume01 - nextVol) < 1e-4;
    this.syncedMuted = nextMuted;
    this.syncedMasterVolume01 = nextVol;
    this.hasSyncedMaster = true;

    if (!this.ctx || !this.masterGain) return;
    const target = this.computeEffectiveMasterGain();
    if (unchanged && Math.abs(target - this.lastAppliedMasterGain) < 1e-4) {
      return;
    }
    this.applyEffectiveMasterGain(false);
  }

  public stopAllImmediate(): void {
    this.bgmActive = false;
    this.currentTrackId = null;
    this.clearSequencerTimer();
    this.clearBgmStopTimeout();
    this.stopVoiceSet(this.activeBgmVoices, true);
    this.stopStoryBgmBuffer();
    this.stopVoiceSet(this.activeSeVoices, true);
    this.lastSeTimeByKind.clear();
    this.lastRealSfxTime.clear();
    this.activeRealSfxCount.clear();
    this.lastShieldLowWarnTime = -Infinity;
    this.pulseHitStreak = 0;
    this.lastPulseHitTime = -Infinity;
    this.collapseVariantIndex = 0;

    if (this.ctx && this.bgmBus && this.bgmDuckFilter && this.bgmDuckGain) {
      const now = this.ctx.currentTime;
      this.bgmBus.gain.cancelScheduledValues(now);
      this.bgmBus.gain.setValueAtTime(0, now);
      this.bgmDuckFilter.frequency.cancelScheduledValues(now);
      this.bgmDuckFilter.frequency.setValueAtTime(BGM_FILTER_NORMAL_HZ, now);
      this.bgmDuckGain.gain.cancelScheduledValues(now);
      this.bgmDuckGain.gain.setValueAtTime(1.0, now);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAllImmediate();

    if (
      this.visibilityListenerAttached &&
      typeof document !== 'undefined' &&
      typeof document.removeEventListener === 'function'
    ) {
      document.removeEventListener(
        'visibilitychange',
        this.handleVisibilityChange,
      );
      this.visibilityListenerAttached = false;
    }

    this.teardownGraph();
  }

  // ===========================================================================
  // マスタリング＆空間バス構築・ライフサイクル管理
  // ===========================================================================

  private ensureGraph(): AudioContext | null {
    if (this.disposed) return null;
    const hostCtx = this.host.getAudioContext();
    if (!hostCtx || hostCtx.state === 'closed') {
      if (this.ctx) {
        this.teardownGraph();
      }
      return null;
    }

    if (this.ctx === hostCtx && this.masterGain) {
      return hostCtx;
    }

    // AudioContext が切り替わった場合は旧グラフを完全解体
    if (this.ctx && this.ctx !== hostCtx) {
      this.stopVoiceSet(this.activeBgmVoices, true);
      this.stopVoiceSet(this.activeSeVoices, true);
      this.teardownGraph();
    }

    this.ctx = hostCtx;
    this.sharedBuffers = getOrCreateSharedBuffers(hostCtx);

    // マスターリミッター / コンプレッサー（音割れ防止＆iPad内蔵スピーカーでの音圧強化）
    const compressor = hostCtx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 10;
    compressor.ratio.value = 6.5;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.12;

    const masterGain = hostCtx.createGain();
    const initMasterGain = this.computeEffectiveMasterGain();
    masterGain.gain.value = initMasterGain;
    this.lastAppliedMasterGain = initMasterGain;

    compressor.connect(masterGain);
    masterGain.connect(hostCtx.destination);

    // 空間リバーブ（0.85s ステレオ IR + 低域濁り防止 190Hz HPF）
    const reverbConvolver = hostCtx.createConvolver();
    reverbConvolver.normalize = true;
    reverbConvolver.buffer = this.sharedBuffers.reverbIr;

    const reverbHighpass = hostCtx.createBiquadFilter();
    reverbHighpass.type = 'highpass';
    reverbHighpass.frequency.value = 190;
    reverbHighpass.Q.value = 0.7;

    const reverbReturnGain = hostCtx.createGain();
    reverbReturnGain.gain.value = REVERB_RETURN_GAIN;

    reverbConvolver.connect(reverbHighpass);
    reverbHighpass.connect(reverbReturnGain);
    reverbReturnGain.connect(compressor);

    // BGM バス: bgmBus -> bgmDuckFilter -> bgmDuckGain -> Dry & Reverb Send
    const bgmBus = hostCtx.createGain();
    bgmBus.gain.value = 0;

    const bgmDuckFilter = hostCtx.createBiquadFilter();
    bgmDuckFilter.type = 'lowpass';
    bgmDuckFilter.frequency.value = BGM_FILTER_NORMAL_HZ;
    bgmDuckFilter.Q.value = 0.85;

    const bgmDuckGain = hostCtx.createGain();
    bgmDuckGain.gain.value = 1.0;

    const bgmReverbSend = hostCtx.createGain();
    bgmReverbSend.gain.value = BGM_REVERB_SEND_GAIN;

    bgmBus.connect(bgmDuckFilter);
    bgmDuckFilter.connect(bgmDuckGain);
    bgmDuckGain.connect(compressor);
    bgmDuckGain.connect(bgmReverbSend);
    bgmReverbSend.connect(reverbConvolver);

    // SE バス: seBus -> Dry & Reverb Send + 空間強調用 seWetSend
    const seBus = hostCtx.createGain();
    seBus.gain.value = SE_BASE_GAIN;

    const seReverbSend = hostCtx.createGain();
    seReverbSend.gain.value = SE_REVERB_SEND_GAIN;

    const seWetSend = hostCtx.createGain();
    seWetSend.gain.value = SE_WET_SEND_GAIN;

    seBus.connect(compressor);
    seBus.connect(seReverbSend);
    seReverbSend.connect(reverbConvolver);
    seWetSend.connect(reverbConvolver);

    this.masterCompressor = compressor;
    this.masterGain = masterGain;
    this.reverbConvolver = reverbConvolver;
    this.reverbHighpass = reverbHighpass;
    this.reverbReturnGain = reverbReturnGain;
    this.bgmBus = bgmBus;
    this.bgmDuckFilter = bgmDuckFilter;
    this.bgmDuckGain = bgmDuckGain;
    this.bgmReverbSend = bgmReverbSend;
    this.seBus = seBus;
    this.seReverbSend = seReverbSend;
    this.seWetSend = seWetSend;

    return hostCtx;
  }

  private teardownGraph(): void {
    safeDisconnect(this.bgmBus);
    safeDisconnect(this.bgmDuckFilter);
    safeDisconnect(this.bgmDuckGain);
    safeDisconnect(this.bgmReverbSend);
    safeDisconnect(this.seBus);
    safeDisconnect(this.seReverbSend);
    safeDisconnect(this.seWetSend);
    safeDisconnect(this.reverbConvolver);
    safeDisconnect(this.reverbHighpass);
    safeDisconnect(this.reverbReturnGain);
    safeDisconnect(this.masterCompressor);
    safeDisconnect(this.masterGain);

    this.bgmBus = null;
    this.bgmDuckFilter = null;
    this.bgmDuckGain = null;
    this.bgmReverbSend = null;
    this.seBus = null;
    this.seReverbSend = null;
    this.seWetSend = null;
    this.reverbConvolver = null;
    this.reverbHighpass = null;
    this.reverbReturnGain = null;
    this.masterCompressor = null;
    this.masterGain = null;
    this.sharedBuffers = null;
    this.ctx = null;
    this.lastAppliedMasterGain = -1;
    this.decodedSfxBuffers.clear();
    this.inFlightSfxLoads.clear();
    this.lastRealSfxTime.clear();
    this.activeRealSfxCount.clear();
    this.realSfxPreloadStartedForCtx = null;
  }

  private safeReadHostMuted(): boolean {
    try {
      return Boolean(this.host.isAudioMuted());
    } catch {
      return false;
    }
  }

  private safeReadHostVolume(): number {
    try {
      if (typeof this.host.getMasterVolume01 === 'function') {
        return clamp(this.host.getMasterVolume01(), 0, 1);
      }
    } catch {
      // フォールバック
    }
    return 1.0;
  }

  private isEffectivelyMuted(): boolean {
    return (
      this.disposed ||
      this.tabHidden ||
      this.syncedMuted ||
      this.safeReadHostMuted()
    );
  }

  private computeEffectiveMasterGain(): number {
    if (this.isEffectivelyMuted()) return 0;
    const vol = this.hasSyncedMaster
      ? this.syncedMasterVolume01
      : this.safeReadHostVolume();
    return clamp(vol, 0, 1);
  }

  private applyEffectiveMasterGain(immediate: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.computeEffectiveMasterGain();
    this.lastAppliedMasterGain = target;
    this.masterGain.gain.cancelScheduledValues(now);
    if (immediate || target === 0) {
      this.masterGain.gain.setValueAtTime(
        Math.max(0, this.masterGain.gain.value),
        now,
      );
      this.masterGain.gain.linearRampToValueAtTime(target, now + 0.02);
    } else {
      this.masterGain.gain.setTargetAtTime(target, now, 0.02);
    }
  }

  private fadeMasterForVisibility(visible: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    const cur = clamp(this.masterGain.gain.value, 0, 1);
    this.masterGain.gain.setValueAtTime(cur, now);
    const target = visible ? this.computeEffectiveMasterGain() : 0;
    this.lastAppliedMasterGain = target;
    this.masterGain.gain.linearRampToValueAtTime(
      target,
      now + (visible ? 0.06 : 0.025),
    );
  }

  private clearSequencerTimer(): void {
    if (this.sequencerTimer !== null) {
      clearInterval(this.sequencerTimer);
      this.sequencerTimer = null;
    }
  }

  private clearBgmStopTimeout(): void {
    if (this.bgmStopTimeout !== null) {
      clearTimeout(this.bgmStopTimeout);
      this.bgmStopTimeout = null;
    }
  }

  private recomputeTargetIntensity(): void {
    const waveNorm =
      this.totalWaves > 1
        ? clamp((this.waveIndex - 1) / (this.totalWaves - 1), 0, 1)
        : 0;
    const comboNorm = clamp((this.comboMultiplier - 1.0) / 0.5, 0, 1);
    const shieldBoost = this.lowShield ? 0.14 : 0;
    this.targetIntensity01 = clamp(
      waveNorm * 0.55 + comboNorm * 0.38 + shieldBoost,
      0,
      1,
    );
  }

  // ===========================================================================
  // ボイス登録・同時発音数上限管理・確実 disconnect
  // ===========================================================================

  private registerVoice(
    pool: 'se' | 'bgm',
    priority: number,
    sources: AudioScheduledSourceNode[],
    nodes: AudioNode[],
    primaryEndSource: AudioScheduledSourceNode,
    onCleanup?: () => void,
  ): void {
    const set = pool === 'se' ? this.activeSeVoices : this.activeBgmVoices;
    const limit = pool === 'se' ? MAX_SE_VOICES : MAX_BGM_VOICES;

    // 上限超過時は最も優先度が低く古いボイスを自動回収
    while (set.size >= limit) {
      let victim: TrackedVoice | null = null;
      for (const candidate of set) {
        if (
          !victim ||
          candidate.priority < victim.priority ||
          (candidate.priority === victim.priority &&
            candidate.createdAt < victim.createdAt)
        ) {
          victim = candidate;
        }
      }
      if (!victim) break;
      victim.cleanup(true);
    }

    const voice: TrackedVoice = {
      id: this.nextVoiceId++,
      createdAt: this.ctx ? this.ctx.currentTime : 0,
      priority,
      sources,
      nodes,
      cleaned: false,
      cleanup: (immediate: boolean) => {
        if (voice.cleaned) return;
        voice.cleaned = true;
        set.delete(voice);
        if (immediate) {
          for (let i = 0; i < voice.sources.length; i++) {
            safeStopSource(voice.sources[i]);
          }
        }
        for (let i = 0; i < voice.sources.length; i++) {
          voice.sources[i].onended = null;
          safeDisconnect(voice.sources[i]);
        }
        for (let i = 0; i < voice.nodes.length; i++) {
          safeDisconnect(voice.nodes[i]);
        }
        if (onCleanup) {
          onCleanup();
        }
      },
    };

    set.add(voice);
    primaryEndSource.onended = () => {
      voice.cleanup(false);
    };
  }

  private stopVoiceSet(set: Set<TrackedVoice>, immediate: boolean): void {
    if (set.size === 0) return;
    const snapshot = Array.from(set);
    for (let i = 0; i < snapshot.length; i++) {
      snapshot[i].cleanup(immediate);
    }
    set.clear();
  }

  private resolveRealSfxBaseUrl(): string {
    try {
      const rawBase =
        typeof import.meta.env.BASE_URL === 'string' &&
        import.meta.env.BASE_URL.length > 0
          ? import.meta.env.BASE_URL
          : './';
      return rawBase;
    } catch {
      return './';
    }
  }

  private preloadCoreRealSfx(ctx: AudioContext): void {
    if (this.disposed) return;
    if (this.realSfxPreloadStartedForCtx === ctx) return;
    if (
      typeof fetch !== 'function' ||
      typeof ctx.decodeAudioData !== 'function'
    ) {
      return;
    }
    this.realSfxPreloadStartedForCtx = ctx;
    for (let i = 0; i < VR_PRELOAD_SFX_KEYS.length; i += 1) {
      this.loadSingleRealSfx(ctx, VR_PRELOAD_SFX_KEYS[i]);
    }
  }

  private loadSingleRealSfx(ctx: AudioContext, key: VrRealSfxKey): void {
    if (this.disposed || this.ctx !== ctx) return;
    if (this.decodedSfxBuffers.has(key) || this.inFlightSfxLoads.has(key)) {
      return;
    }
    if (
      typeof fetch !== 'function' ||
      typeof ctx.decodeAudioData !== 'function'
    ) {
      return;
    }

    this.inFlightSfxLoads.add(key);
    const url = buildVrSfxUrl(this.resolveRealSfxBaseUrl(), key);

    fetch(url)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.arrayBuffer();
      })
      .then((arrayBuf) => {
        if (this.disposed || this.ctx !== ctx) return null;
        return ctx.decodeAudioData(arrayBuf.slice(0));
      })
      .then((decoded) => {
        if (!decoded || this.disposed || this.ctx !== ctx) return;
        this.decodedSfxBuffers.set(key, decoded);
      })
      .catch(() => {
        // ネットワーク失敗・デコード失敗時は無音/例外を起こさず既存プロシージャルシンセへ安全フォールバック
      })
      .finally(() => {
        this.inFlightSfxLoads.delete(key);
      });
  }

  private tryPlayRealSfx(
    ctx: AudioContext,
    now: number,
    key: VrRealSfxKey,
    options?: {
      readonly priority?: number;
      readonly gainScale?: number;
      readonly rateScale?: number;
      readonly delaySec?: number;
      readonly forceWet?: boolean;
    },
  ): 'played' | 'fallback' | 'debounced' {
    if (!this.seBus || !this.seWetSend) return 'fallback';

    const decoded = this.decodedSfxBuffers.get(key) ?? null;
    const lastPlayed = this.lastRealSfxTime.get(key) ?? -Infinity;
    const activeCount = this.activeRealSfxCount.get(key) ?? 0;

    const plan = evaluateRealSfxPlaybackPlan({
      key,
      nowSec: now,
      lastPlayedAtSec: lastPlayed,
      activeCountForKey: activeCount,
      hasDecodedBuffer: decoded !== null,
    });

    if (plan.mode === 'debounced') {
      return 'debounced';
    }
    if (plan.mode === 'fallback_synth' || decoded === null) {
      this.loadSingleRealSfx(ctx, key);
      return 'fallback';
    }

    this.lastRealSfxTime.set(key, now);
    this.activeRealSfxCount.set(key, activeCount + 1);

    const src = ctx.createBufferSource();
    src.buffer = decoded;

    // 連射・ヒット・足音の耳疲れを防ぐ微小ピッチ揺らぎ
    this.sfxPitchCounter = (this.sfxPitchCounter + 1) % 17;
    const jitterT = ((this.sfxPitchCounter * 7) % 17) / 16;
    const baseRate =
      plan.spec.pitchMin + (plan.spec.pitchMax - plan.spec.pitchMin) * jitterT;
    src.playbackRate.value = clamp(
      baseRate * (options?.rateScale ?? 1.0),
      0.65,
      1.5,
    );

    const gainNode = ctx.createGain();
    gainNode.gain.value = clamp(
      plan.spec.gain * (options?.gainScale ?? 1.0),
      0.01,
      1.25,
    );

    src.connect(gainNode);
    gainNode.connect(this.seBus);
    if (plan.spec.sendWet || options?.forceWet) {
      gainNode.connect(this.seWetSend);
    }

    const startTime = now + Math.max(0, options?.delaySec ?? 0);
    this.registerVoice(
      'se',
      options?.priority ?? 6,
      [src],
      [gainNode],
      src,
      () => {
        const cur = this.activeRealSfxCount.get(key) ?? 0;
        if (cur <= 1) {
          this.activeRealSfxCount.delete(key);
        } else {
          this.activeRealSfxCount.set(key, cur - 1);
        }
      },
    );

    src.start(startTime);
    return 'played';
  }

  private getSeThrottleSec(kind: VrCombatSeKind): number {
    switch (kind) {
      case 'pulse_fire':
        return 0.045;
      case 'pulse_hit':
        return 0.035;
      case 'dodge_step':
        return 0.085;
      case 'telegraph_charge':
        return 0.1;
      case 'reversal_window_cue':
        return 0.075;
      case 'reversal_success':
        return 0.04;
      case 'nova_ready':
        return 0.35;
      case 'zero_nova_cast':
        return 0.28;
      case 'nova_hit':
        return 0.07;
      case 'cluster_boom':
        return 0.06;
      case 'enemy_defeat':
        return 0.055;
      case 'player_hit':
        return 0.11;
      case 'shield_low_warn':
        return SHIELD_LOW_WARN_COOLDOWN_SEC;
      case 'terminal_activate':
        return 0.2;
      case 'result_fanfare':
        return 0.28;
      case 'vr_ui_click':
        return 0.03;
      case 'sentinel_footstep':
        return 0.14;
      case 'enemy_plasma_fire':
        return 0.055;
      case 'enemy_projectile_impact':
        return 0.045;
      case 'evo_pick':
        return 0.12;
      case 'evo_chrono':
        return 0.12;
      case 'evo_bolt':
        return 0.1;
      case 'evo_heal':
        return 0.14;
      case 'ui_confirm':
        return 0.05;
      case 'shop_register':
        return 0.1;
      case 'card_issue_start':
        return 0.1;
      case 'card_issue_reveal':
        return 0.1;
      case 'card_tri_missile':
        return 0.08;
      case 'card_plasma_blade':
        return 0.15;
      case 'card_atlas_buster':
        return 0.2;
      case 'card_zero_infinity':
        return 0.12;
      case 'boss_intro_warning':
        return 0.4;
      case 'boss_phase2_alarm':
        return 0.4;
      case 'boss_laser_sweep':
        return 0.25;
      case 'boss_slam_impact':
        return 0.18;
      case 'boss_missile_launch':
        return 0.08;
      case 'boss_armor_break':
        return 0.2;
      case 'boss_defeat_climax':
        return 0.4;
      case 'boost_pad_trigger':
        return 0.12;
      case 'sniper_lock_cue':
        return 0.25;
      case 'sniper_fire':
        return 0.15;
      case 'relay_destroy':
        return 0.12;
      case 'relay_all_break':
        return 0.25;
      case 'audience_cheer':
        return 0.5;
      case 'vr_dive_warp':
        return 0.25;
      case 'kaccho_chime':
        return 0.15;
      case 'destructible_hit':
        return 0.06;
      case 'destructible_break_large':
      case 'destructible_break_small':
      case 'destructible_break_glass':
        return 0.07;
      default:
        return 0.08;
    }
  }

  // ===========================================================================
  // 先読み Lookahead バトル BGM シーケンサー
  // ===========================================================================

  private startSequencerLoop(): void {
    this.clearSequencerTimer();
    this.schedulerTick();
    this.sequencerTimer = setInterval(() => {
      this.schedulerTick();
    }, LOOKAHEAD_INTERVAL_MS);
  }

  private schedulerTick(): void {
    if (
      this.disposed ||
      this.paused ||
      this.tabHidden ||
      !this.bgmActive ||
      !this.currentTrackId
    ) {
      return;
    }

    const ctx = this.ctx;
    if (!ctx || !this.bgmBus || !this.sharedBuffers) return;
    if (ctx.state !== 'running') return;

    const desiredMaster = this.computeEffectiveMasterGain();
    if (desiredMaster !== this.lastAppliedMasterGain) {
      this.applyEffectiveMasterGain(false);
    }

    // 強度を滑らかに追従させる
    this.currentIntensity01 +=
      (this.targetIntensity01 - this.currentIntensity01) * 0.18;

    const now = ctx.currentTime;
    // バックグラウンド等による大幅な時計遅延を安全補正
    if (this.nextStepTime < now - 0.15) {
      this.nextStepTime = now + 0.03;
    }

    const trackId = this.currentTrackId;
    const bpm =
      trackId === 'clean_lab_pulse'
        ? CLEAN_LAB_BPM
        : trackId === 'story_tension'
          ? STORY_TENSION_BPM
          : ENGAGE_BPM;
    const stepDurSec = 60 / bpm / 4;
    const totalSteps =
      (trackId === 'clean_lab_pulse'
        ? CLEAN_LAB_TOTAL_BARS
        : trackId === 'story_tension'
          ? STORY_TENSION_TOTAL_BARS
          : ENGAGE_TOTAL_BARS) * 16;

    let guard = 0;
    while (this.nextStepTime < now + SCHEDULE_AHEAD_SEC && guard < 8) {
      if (trackId === 'clean_lab_pulse') {
        this.scheduleCleanLabStep(ctx, this.currentStep, this.nextStepTime, stepDurSec);
      } else if (trackId === 'story_tension') {
        this.scheduleStoryTensionStep(
          ctx,
          this.currentStep,
          this.nextStepTime,
          stepDurSec,
        );
      } else {
        this.scheduleEngageStep(ctx, this.currentStep, this.nextStepTime, stepDurSec);
      }
      this.nextStepTime += stepDurSec;
      this.currentStep = (this.currentStep + 1) % totalSteps;
      guard++;
    }
  }

  // ---------------------------------------------------------------------------
  // 曲1: CLEAN LAB PULSE（118 BPM / F Lydian 〜 C Maj9 / 透明系クリーンSF）
  // ---------------------------------------------------------------------------

  private scheduleCleanLabStep(
    ctx: AudioContext,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    const barIdx = Math.floor(step / 16) % CLEAN_LAB_TOTAL_BARS;
    const stepInBar = step % 16;
    const bar = CLEAN_LAB_BARS[barIdx];
    const intensity = this.currentIntensity01;

    // 1. 柔らかな 2ボイス・デチューン・ウォームシンセパッド（小節頭）
    if (stepInBar === 0) {
      this.triggerCleanLabPad(ctx, time, bar.padMidis, stepDur * 16, intensity);
    }

    // 2. クリスタル FM プラック・アルペジオ（16分音符の幾何学パターン）
    const scaleIdx = CLEAN_LAB_ARP_INDICES[stepInBar];
    const vel = CLEAN_LAB_ARP_VELS[stepInBar];
    const arpMidi = bar.arpScale[scaleIdx];
    const arpPan = stepInBar % 2 === 0 ? -0.28 : 0.28;
    this.triggerCrystalFmPluck(
      ctx,
      time,
      midiToFreq(arpMidi),
      stepDur * 1.45,
      vel * (0.14 + intensity * 0.04),
      arpPan,
      2.6 + intensity * 0.9,
    );

    // 3. 動的アレンジ: 高域キラキラオクターブアルペジオ（intensity > 0.20 で段階解放）
    if (
      intensity > 0.2 &&
      (stepInBar === 2 ||
        stepInBar === 6 ||
        stepInBar === 10 ||
        stepInBar === 14 ||
        (intensity > 0.55 && stepInBar === 15))
    ) {
      const sparkleGain = clamp((intensity - 0.2) / 0.65, 0, 1) * 0.085;
      const sparklePan = stepInBar % 4 === 2 ? 0.42 : -0.42;
      this.triggerCrystalFmPluck(
        ctx,
        time,
        midiToFreq(arpMidi + 12),
        stepDur * 1.8,
        sparkleGain,
        sparklePan,
        3.5,
      );
    }

    // 4. クリーンサブベース（温かく丸いシンセベース・シンコペーション）
    if (
      stepInBar === 0 ||
      stepInBar === 6 ||
      stepInBar === 10 ||
      (intensity > 0.4 && stepInBar === 14)
    ) {
      const octShift = stepInBar === 10 ? 12 : 0;
      this.triggerCleanLabBass(
        ctx,
        time,
        midiToFreq(bar.bassMidi + octShift),
        stepDur * (stepInBar === 0 ? 4.5 : 2.6),
        0.24 + intensity * 0.05,
        intensity,
      );
    }

    // 5. ソフト電子キック
    if (
      stepInBar === 0 ||
      stepInBar === 8 ||
      (barIdx % 2 === 1 && stepInBar === 14)
    ) {
      const kickAccent = stepInBar === 14 ? 0.72 : 1.0;
      this.triggerBgmKick(ctx, time, 0.34 * kickAccent, false);
    }

    // 6. ガラス質リムクリック
    if (
      stepInBar === 4 ||
      stepInBar === 12 ||
      ((barIdx === 3 || barIdx === 7) && stepInBar === 15)
    ) {
      this.triggerCleanLabRimClick(ctx, time, stepInBar === 15 ? 0.1 : 0.16);
    }

    // 7. シェイカーハイハット（8分ベース + intensity で 16分刻み解放）
    if (stepInBar % 2 === 0) {
      const open = stepInBar === 6 || stepInBar === 14;
      this.triggerBgmHiHat(ctx, time, open ? 0.095 : 0.065, open, true);
    } else if (intensity > 0.15) {
      const subHatGain = clamp((intensity - 0.15) / 0.65, 0, 1) * 0.055;
      this.triggerBgmHiHat(ctx, time, subHatGain, false, true);
    }
  }

  // ---------------------------------------------------------------------------
  // 曲2: ZERO FRONTIER // ENGAGE（134 BPM / D Minor 疾走サイバーアクション）
  // ---------------------------------------------------------------------------

  private scheduleEngageStep(
    ctx: AudioContext,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    const barIdx = Math.floor(step / 16) % ENGAGE_TOTAL_BARS;
    const stepInBar = step % 16;
    const bar = ENGAGE_BARS[barIdx];
    const intensity = this.currentIntensity01;

    // 1. 唸るノコギリ波＋サブサイン2層シンセベースライン（16分オクターブグルーヴ）
    const bassOff = ENGAGE_BASS_OFFSETS[stepInBar];
    // フィル小節末尾のブレイクでダイナミクスを演出
    const isBreakQuiet = bar.isFillBar && bar.isSectionB && stepInBar >= 12;
    if (!isBreakQuiet) {
      const isOffbeat = stepInBar % 4 === 2;
      const accent = isOffbeat ? 1.05 : stepInBar % 4 === 0 ? 0.88 : 0.78;
      this.triggerEngageSynthBass(
        ctx,
        time,
        bar.bassMidi,
        bassOff,
        stepDur * 0.88,
        0.24 * accent,
        intensity,
      );
    }

    // 2. ワイド・サイバーコードパッド（Section B または高強度時の小節頭）
    if (stepInBar === 0 && (bar.isSectionB || intensity > 0.35)) {
      const padLevel = bar.isSectionB ? 0.12 : 0.075 * intensity;
      this.triggerEngagePadChord(
        ctx,
        time,
        bar.chordMidis,
        stepDur * 15.5,
        padLevel,
        intensity,
      );
    }

    // 3. パンチのあるピッチスイープ電子キック
    if (!isBreakQuiet) {
      const isKickStep =
        stepInBar === 0 ||
        stepInBar === 4 ||
        stepInBar === 8 ||
        stepInBar === 12 ||
        (barIdx % 2 === 1 && stepInBar === 14 && intensity > 0.25);
      if (isKickStep) {
        const vel = stepInBar === 14 ? 0.76 : 1.0;
        this.triggerBgmKick(ctx, time, 0.44 * vel, true);
      }
    }

    // 4. スナッピーなノイズ＆ボディ2層スネア（＋Bar 7 / 15 ドラマチックフィル）
    let snareVel = 0;
    if (stepInBar === 4 || stepInBar === 12) {
      snareVel = 0.28;
    } else if (bar.isFillBar && !bar.isSectionB && (stepInBar === 14 || stepInBar === 15)) {
      snareVel = stepInBar === 15 ? 0.28 : 0.21;
    } else if (
      bar.isFillBar &&
      bar.isSectionB &&
      (stepInBar === 10 || stepInBar === 13 || stepInBar === 14 || stepInBar === 15)
    ) {
      snareVel = 0.2 + (stepInBar - 10) * 0.025;
    }
    if (snareVel > 0) {
      this.triggerBgmSnare(ctx, time, snareVel);
    }

    // 5. 16分オープン／クローズハイハット（intensity で 16分密度が劇的に加速）
    if (stepInBar % 4 === 2) {
      this.triggerBgmHiHat(ctx, time, 0.115, true, false);
    } else if (stepInBar % 2 === 0) {
      this.triggerBgmHiHat(ctx, time, 0.07, false, false);
    } else if (intensity > 0.12) {
      const sixteenthGain = clamp((intensity - 0.12) / 0.55, 0, 1) * 0.068;
      this.triggerBgmHiHat(ctx, time, sixteenthGain, false, false);
    }

    // 6. 高速キラキラ・サイバーアルペジオ（Wave / Combo 上昇で一気に輝く）
    const arpLayerGain =
      (bar.isSectionB ? 0.075 : 0.04) + intensity * 0.085;
    if (arpLayerGain > 0.045) {
      const chordToneIdx = ENGAGE_ARP_STEPS[stepInBar];
      const baseChordMidi = bar.chordMidis[chordToneIdx];
      const octaveLift =
        intensity > 0.58 && stepInBar % 4 === 3 ? 12 : 0;
      const arpPan = stepInBar % 2 === 0 ? -0.36 : 0.36;
      this.triggerCrystalFmPluck(
        ctx,
        time,
        midiToFreq(baseChordMidi + octaveLift),
        stepDur * 1.15,
        arpLayerGain,
        arpPan,
        2.8 + intensity * 1.4,
      );
    }

    // 7. 高揚感あふれるメロディアス・サイバーリード（全16小節展開）
    const leadNotes = ENGAGE_LEAD_BY_BAR[barIdx];
    for (let i = 0; i < leadNotes.length; i++) {
      const note = leadNotes[i];
      if (note.step === stepInBar) {
        const leadGain =
          note.vel *
          (bar.isSectionB ? 0.165 : 0.125 + intensity * 0.035);
        this.triggerEngageCyberLead(
          ctx,
          time,
          midiToFreq(note.midi),
          stepDur * note.lenSteps * 0.94,
          leadGain,
          intensity,
          bar.isSectionB,
        );
      }
    }

    // 8. 低シールド時の緊張感あるサブパルスアクセント（邪魔にならず緊迫感を演出）
    if (this.lowShield && (stepInBar === 3 || stepInBar === 11)) {
      this.triggerCrystalFmPluck(
        ctx,
        time,
        midiToFreq(bar.chordMidis[0] + 12),
        stepDur * 0.8,
        0.042,
        stepInBar === 3 ? -0.5 : 0.5,
        1.8,
      );
    }
  }

  // ===========================================================================
  // BGM 楽器シンセサイザー群（すべて bgmBus 経由・自動回収登録）
  // ===========================================================================

  private triggerCrystalFmPluck(
    ctx: AudioContext,
    time: number,
    freq: number,
    dur: number,
    gainLevel: number,
    pan: number,
    modIndex: number,
  ): void {
    if (!this.bgmBus) return;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const env = ctx.createGain();
    const panner = createSafePanner(ctx, pan);

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 3.0, time);

    modGain.gain.setValueAtTime(freq * modIndex * 0.55, time);
    modGain.gain.exponentialRampToValueAtTime(
      Math.max(1, freq * 0.04),
      time + Math.min(0.11, dur * 0.65),
    );

    env.gain.setValueAtTime(EPS_GAIN, time);
    env.gain.linearRampToValueAtTime(gainLevel, time + 0.005);
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, time + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(panner);
    panner.connect(this.bgmBus);

    const stopAt = time + dur + 0.02;
    carrier.start(time);
    mod.start(time);
    carrier.stop(stopAt);
    mod.stop(stopAt);

    this.registerVoice(
      'bgm',
      2,
      [carrier, mod],
      [modGain, env, panner],
      carrier,
    );
  }

  private triggerCleanLabPad(
    ctx: AudioContext,
    time: number,
    midis: readonly [number, number, number],
    dur: number,
    intensity: number,
  ): void {
    if (!this.bgmBus) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const startCut = 880 + intensity * 520;
    const peakCut = 1480 + intensity * 750;
    filter.frequency.setValueAtTime(startCut, time);
    filter.frequency.linearRampToValueAtTime(peakCut, time + dur * 0.55);
    filter.frequency.linearRampToValueAtTime(startCut, time + dur);
    filter.Q.value = 0.8;

    const env = ctx.createGain();
    const level = 0.052 + intensity * 0.014;
    env.gain.setValueAtTime(EPS_GAIN, time);
    env.gain.linearRampToValueAtTime(level, time + 0.32);
    env.gain.linearRampToValueAtTime(level * 0.92, time + dur - 0.35);
    env.gain.linearRampToValueAtTime(EPS_GAIN, time + dur + 0.14);

    filter.connect(env);
    env.connect(this.bgmBus);

    const sources: OscillatorNode[] = [];
    const nodes: AudioNode[] = [filter, env];
    const stopAt = time + dur + 0.18;

    for (let i = 0; i < midis.length; i++) {
      const f = midiToFreq(midis[i]);
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = 'triangle';
      oscB.type = 'sawtooth';
      oscA.frequency.setValueAtTime(f, time);
      oscB.frequency.setValueAtTime(f, time);
      oscA.detune.setValueAtTime(-7, time);
      oscB.detune.setValueAtTime(7, time);

      const sawTrim = ctx.createGain();
      sawTrim.gain.value = 0.32;
      oscA.connect(filter);
      oscB.connect(sawTrim);
      sawTrim.connect(filter);

      oscA.start(time);
      oscB.start(time);
      oscA.stop(stopAt);
      oscB.stop(stopAt);

      sources.push(oscA, oscB);
      nodes.push(sawTrim);
    }

    this.registerVoice('bgm', 1, sources, nodes, sources[0]);
  }

  private triggerCleanLabBass(
    ctx: AudioContext,
    time: number,
    freq: number,
    dur: number,
    gainLevel: number,
    intensity: number,
  ): void {
    if (!this.bgmBus) return;
    const sub = ctx.createOscillator();
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, time);
    body.type = 'triangle';
    body.frequency.setValueAtTime(freq * 2, time);
    bodyGain.gain.value = 0.38;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420 + intensity * 380, time);
    filter.frequency.exponentialRampToValueAtTime(220, time + dur * 0.85);
    filter.Q.value = 1.1;

    env.gain.setValueAtTime(EPS_GAIN, time);
    env.gain.linearRampToValueAtTime(gainLevel, time + 0.012);
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, time + dur);

    sub.connect(filter);
    body.connect(bodyGain);
    bodyGain.connect(filter);
    filter.connect(env);
    env.connect(this.bgmBus);

    const stopAt = time + dur + 0.02;
    sub.start(time);
    body.start(time);
    sub.stop(stopAt);
    body.stop(stopAt);

    this.registerVoice('bgm', 3, [sub, body], [bodyGain, filter, env], sub);
  }

  private triggerCleanLabRimClick(
    ctx: AudioContext,
    time: number,
    gainLevel: number,
  ): void {
    if (!this.bgmBus) return;
    const osc = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480, time);
    osc.frequency.exponentialRampToValueAtTime(620, time + 0.022);

    bp.type = 'bandpass';
    bp.frequency.value = 1550;
    bp.Q.value = 2.4;

    env.gain.setValueAtTime(EPS_GAIN, time);
    env.gain.linearRampToValueAtTime(gainLevel, time + 0.002);
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, time + 0.042);

    osc.connect(bp);
    bp.connect(env);
    env.connect(this.bgmBus);

    osc.start(time);
    osc.stop(time + 0.05);
    this.registerVoice('bgm', 2, [osc], [bp, env], osc);
  }

  private triggerEngageSynthBass(
    ctx: AudioContext,
    time: number,
    rootMidi: number,
    octaveOffset: number,
    dur: number,
    gainLevel: number,
    intensity: number,
  ): void {
    if (!this.bgmBus) return;

    // 層1: 唸るノコギリ波（+1oct で iPad スピーカーでも強烈に抜ける中低音）
    const sawFreq = midiToFreq(rootMidi + 12 + octaveOffset);
    const saw1 = ctx.createOscillator();
    saw1.type = 'sawtooth';
    saw1.frequency.setValueAtTime(sawFreq, time);
    saw1.detune.setValueAtTime(-5, time);

    const saw2 = ctx.createOscillator();
    saw2.type = 'sawtooth';
    saw2.frequency.setValueAtTime(sawFreq, time);
    saw2.detune.setValueAtTime(5 + intensity * 4, time);

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    const peakCutoff = 920 + intensity * 1850;
    lpf.frequency.setValueAtTime(peakCutoff, time);
    lpf.frequency.exponentialRampToValueAtTime(
      260 + intensity * 180,
      time + Math.min(0.11, dur * 0.9),
    );
    lpf.Q.value = 3.2 + intensity * 1.4;

    const sawEnv = ctx.createGain();
    sawEnv.gain.setValueAtTime(EPS_GAIN, time);
    sawEnv.gain.linearRampToValueAtTime(gainLevel * 0.62, time + 0.006);
    sawEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, time + dur);

    saw1.connect(lpf);
    saw2.connect(lpf);
    lpf.connect(sawEnv);
    sawEnv.connect(this.bgmBus);

    // 層2: サブサイン（フィルター共振をバイパスして盤石の低域パンチ）
    const subFreq = midiToFreq(rootMidi + (octaveOffset >= 12 ? 12 : 0));
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(subFreq, time);

    const subEnv = ctx.createGain();
    subEnv.gain.setValueAtTime(EPS_GAIN, time);
    subEnv.gain.linearRampToValueAtTime(gainLevel * 0.85, time + 0.007);
    subEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, time + dur);

    sub.connect(subEnv);
    subEnv.connect(this.bgmBus);

    const stopAt = time + dur + 0.015;
    saw1.start(time);
    saw2.start(time);
    sub.start(time);
    saw1.stop(stopAt);
    saw2.stop(stopAt);
    sub.stop(stopAt);

    this.registerVoice(
      'bgm',
      4,
      [saw1, saw2, sub],
      [lpf, sawEnv, subEnv],
      sub,
    );
  }

  private triggerEngagePadChord(
    ctx: AudioContext,
    time: number,
    midis: readonly [number, number, number, number],
    dur: number,
    gainLevel: number,
    intensity: number,
  ): void {
    if (!this.bgmBus) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100 + intensity * 900, time);
    filter.frequency.linearRampToValueAtTime(1900 + intensity * 1200, time + dur * 0.6);
    filter.Q.value = 0.9;

    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS_GAIN, time);
    env.gain.linearRampToValueAtTime(gainLevel * 0.34, time + 0.14);
    env.gain.linearRampToValueAtTime(gainLevel * 0.28, time + dur - 0.18);
    env.gain.linearRampToValueAtTime(EPS_GAIN, time + dur + 0.08);

    filter.connect(env);
    env.connect(this.bgmBus);

    const sources: OscillatorNode[] = [];
    const stopAt = time + dur + 0.1;
    for (let i = 0; i < midis.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midis[i]), time);
      osc.detune.setValueAtTime(i % 2 === 0 ? -6 : 6, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(stopAt);
      sources.push(osc);
    }

    this.registerVoice('bgm', 1, sources, [filter, env], sources[0]);
  }

  private triggerEngageCyberLead(
    ctx: AudioContext,
    time: number,
    freq: number,
    dur: number,
    gainLevel: number,
    intensity: number,
    isSectionB: boolean,
  ): void {
    if (!this.bgmBus) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = createSafePanner(ctx, isSectionB ? 0.08 : -0.06);

    osc1.type = 'sawtooth';
    osc2.type = isSectionB ? 'square' : 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-8 - intensity * 4, time);
    osc2.detune.setValueAtTime(8 + intensity * 4, time);

    // 長めの音符にわずかなビブラート感を与える
    const sources: OscillatorNode[] = [osc1, osc2];
    const nodes: AudioNode[] = [filter, env, panner];
    if (dur >= 0.28) {
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      vib.type = 'sine';
      vib.frequency.setValueAtTime(5.6, time);
      vibGain.gain.setValueAtTime(0, time);
      vibGain.gain.linearRampToValueAtTime(freq * 0.006, time + 0.18);
      vib.connect(vibGain);
      vibGain.connect(osc1.frequency);
      vibGain.connect(osc2.frequency);
      vib.start(time);
      vib.stop(time + dur + 0.04);
      sources.push(vib);
      nodes.push(vibGain);
    }

    filter.type = 'lowpass';
    const cutStart = 1800 + intensity * 2400 + (isSectionB ? 900 : 0);
    filter.frequency.setValueAtTime(cutStart, time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(850, cutStart * 0.48),
      time + dur,
    );
    filter.Q.value = 2.0;

    env.gain.setValueAtTime(EPS_GAIN, time);
    env.gain.linearRampToValueAtTime(gainLevel, time + 0.012);
    env.gain.linearRampToValueAtTime(
      gainLevel * 0.78,
      time + Math.max(0.03, dur * 0.72),
    );
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, time + dur + 0.03);

    const osc2Trim = ctx.createGain();
    osc2Trim.gain.value = isSectionB ? 0.52 : 0.72;
    nodes.push(osc2Trim);

    osc1.connect(filter);
    osc2.connect(osc2Trim);
    osc2Trim.connect(filter);
    filter.connect(env);
    env.connect(panner);
    panner.connect(this.bgmBus);

    const stopAt = time + dur + 0.04;
    osc1.start(time);
    osc2.start(time);
    osc1.stop(stopAt);
    osc2.stop(stopAt);

    this.registerVoice('bgm', 5, sources, nodes, osc1);
  }

  private triggerBgmKick(
    ctx: AudioContext,
    time: number,
    gainLevel: number,
    punchy: boolean,
  ): void {
    if (!this.bgmBus) return;
    const body = ctx.createOscillator();
    const env = ctx.createGain();

    body.type = 'sine';
    body.frequency.setValueAtTime(punchy ? 168 : 118, time);
    body.frequency.exponentialRampToValueAtTime(punchy ? 48 : 44, time + (punchy ? 0.045 : 0.055));

    const dur = punchy ? 0.16 : 0.14;
    env.gain.setValueAtTime(EPS_GAIN, time);
    env.gain.linearRampToValueAtTime(gainLevel, time + 0.003);
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, time + dur);

    body.connect(env);
    env.connect(this.bgmBus);

    const sources: AudioScheduledSourceNode[] = [body];
    const nodes: AudioNode[] = [env];

    // iPad スピーカーでも輪郭がはっきりする極短アタッククリック
    if (punchy) {
      const click = ctx.createOscillator();
      const clickEnv = ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(1900, time);
      click.frequency.exponentialRampToValueAtTime(240, time + 0.011);
      clickEnv.gain.setValueAtTime(gainLevel * 0.28, time);
      clickEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, time + 0.013);
      click.connect(clickEnv);
      clickEnv.connect(this.bgmBus);
      click.start(time);
      click.stop(time + 0.018);
      sources.push(click);
      nodes.push(clickEnv);
    }

    body.start(time);
    body.stop(time + dur + 0.015);
    this.registerVoice('bgm', 4, sources, nodes, body);
  }

  private triggerBgmSnare(
    ctx: AudioContext,
    time: number,
    gainLevel: number,
  ): void {
    if (!this.bgmBus || !this.sharedBuffers) return;
    // 層1: スナッピーノイズ
    const noise = ctx.createBufferSource();
    noise.buffer = this.sharedBuffers.whiteNoise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1750;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3800;
    bp.Q.value = 0.85;
    const noiseEnv = ctx.createGain();
    noiseEnv.gain.setValueAtTime(EPS_GAIN, time);
    noiseEnv.gain.linearRampToValueAtTime(gainLevel * 0.82, time + 0.003);
    noiseEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, time + 0.125);

    noise.connect(hp);
    hp.connect(bp);
    bp.connect(noiseEnv);
    noiseEnv.connect(this.bgmBus);

    // 層2: スネアボディ
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(235, time);
    body.frequency.exponentialRampToValueAtTime(142, time + 0.055);
    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(EPS_GAIN, time);
    bodyEnv.gain.linearRampToValueAtTime(gainLevel * 0.72, time + 0.002);
    bodyEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, time + 0.075);

    body.connect(bodyEnv);
    bodyEnv.connect(this.bgmBus);

    const offset = Math.random() * 0.7;
    noise.start(time, offset, 0.14);
    body.start(time);
    body.stop(time + 0.085);

    this.registerVoice(
      'bgm',
      3,
      [noise, body],
      [hp, bp, noiseEnv, bodyEnv],
      noise,
    );
  }

  private triggerBgmHiHat(
    ctx: AudioContext,
    time: number,
    gainLevel: number,
    open: boolean,
    shakerStyle: boolean,
  ): void {
    if (!this.bgmBus || !this.sharedBuffers) return;
    const src = ctx.createBufferSource();
    src.buffer = shakerStyle
      ? this.sharedBuffers.pinkNoise
      : this.sharedBuffers.whiteNoise;

    const filter = ctx.createBiquadFilter();
    if (shakerStyle) {
      filter.type = 'bandpass';
      filter.frequency.value = open ? 6200 : 7400;
      filter.Q.value = 1.4;
    } else {
      filter.type = 'highpass';
      filter.frequency.value = open ? 7200 : 8600;
    }

    const dur = open ? (shakerStyle ? 0.095 : 0.13) : 0.032;
    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS_GAIN, time);
    env.gain.linearRampToValueAtTime(
      gainLevel,
      time + (shakerStyle ? 0.007 : 0.002),
    );
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, time + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.bgmBus);

    const offset = Math.random() * 0.75;
    src.start(time, offset, dur + 0.015);
    this.registerVoice('bgm', 1, [src], [filter, env], src);
  }

  // ===========================================================================
  // 全14種の多層プロシージャル戦闘 SE
  // ===========================================================================

  /**
   * 1. プレイヤー射撃音（シネマティックSF 3層合成）:
   *  層1: 硬質な金属クリック（高域アタック）
   *  層2: バンドパスノイズのプラズマ電磁音＋微細サチュレーション
   *  層3: 胸に響くキック低音（90Hz→32Hz＋iPad用倍音ボディ）
   *  発射ごとの微細ピッチ揺らぎで機械的な連射感を排除
   */
  private playSePulseFire(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.seWetSend || !this.sharedBuffers) return;

    const pitchScale = 0.965 + Math.random() * 0.07;
    const pan = (Math.random() * 2 - 1) * 0.14;
    const panner = createSafePanner(ctx, pan);
    panner.connect(this.seBus);

    // 層1: 硬質な金属ボルトクリック（高域アタック 14ms）
    const clickNoise = ctx.createBufferSource();
    clickNoise.buffer = this.sharedBuffers.whiteNoise;
    const clickBp = ctx.createBiquadFilter();
    clickBp.type = 'bandpass';
    clickBp.frequency.setValueAtTime(4600 * pitchScale, now);
    clickBp.frequency.exponentialRampToValueAtTime(2400 * pitchScale, now + 0.014);
    clickBp.Q.value = 2.6;
    const clickEnv = ctx.createGain();
    clickEnv.gain.setValueAtTime(EPS_GAIN, now);
    clickEnv.gain.linearRampToValueAtTime(0.32, now + 0.0015);
    clickEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.018);

    clickNoise.connect(clickBp);
    clickBp.connect(clickEnv);
    clickEnv.connect(panner);

    // 層2: バンドパスノイズのプラズマ電磁放電＋サチュレーション
    const plasmaNoise = ctx.createBufferSource();
    plasmaNoise.buffer = this.sharedBuffers.pinkNoise;
    const plasmaBp = ctx.createBiquadFilter();
    plasmaBp.type = 'bandpass';
    plasmaBp.frequency.setValueAtTime(3200 * pitchScale, now);
    plasmaBp.frequency.exponentialRampToValueAtTime(580 * pitchScale, now + 0.088);
    plasmaBp.Q.value = 1.9;

    const plasmaCore = ctx.createOscillator();
    plasmaCore.type = 'sawtooth';
    plasmaCore.frequency.setValueAtTime(520 * pitchScale, now);
    plasmaCore.frequency.exponentialRampToValueAtTime(145 * pitchScale, now + 0.075);
    const plasmaCoreTrim = ctx.createGain();
    plasmaCoreTrim.gain.value = 0.24;

    const plasmaShaper = createSafeShaper(ctx, this.sharedBuffers.softSatCurve);
    const plasmaEnv = ctx.createGain();
    plasmaEnv.gain.setValueAtTime(EPS_GAIN, now);
    plasmaEnv.gain.linearRampToValueAtTime(0.30, now + 0.003);
    plasmaEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.098);

    plasmaNoise.connect(plasmaBp);
    plasmaCore.connect(plasmaCoreTrim);
    plasmaCoreTrim.connect(plasmaBp);
    plasmaBp.connect(plasmaShaper);
    plasmaShaper.connect(plasmaEnv);
    plasmaEnv.connect(panner);
    plasmaEnv.connect(this.seWetSend);

    // 層3: 胸に響くキック低音（90Hz -> 32Hz ＋ iPad 内蔵スピーカー向け 180Hz 倍音ボディ）
    const kickSub = ctx.createOscillator();
    kickSub.type = 'sine';
    kickSub.frequency.setValueAtTime(90 * pitchScale, now);
    kickSub.frequency.exponentialRampToValueAtTime(32 * pitchScale, now + 0.095);

    const kickPunch = ctx.createOscillator();
    kickPunch.type = 'triangle';
    kickPunch.frequency.setValueAtTime(185 * pitchScale, now);
    kickPunch.frequency.exponentialRampToValueAtTime(64 * pitchScale, now + 0.068);
    const kickPunchTrim = ctx.createGain();
    kickPunchTrim.gain.value = 0.42;

    const kickEnv = ctx.createGain();
    kickEnv.gain.setValueAtTime(EPS_GAIN, now);
    kickEnv.gain.linearRampToValueAtTime(0.42, now + 0.003);
    kickEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.115);

    kickSub.connect(kickEnv);
    kickPunch.connect(kickPunchTrim);
    kickPunchTrim.connect(kickEnv);
    kickEnv.connect(panner);

    clickNoise.start(now, Math.random() * 0.75, 0.022);
    plasmaNoise.start(now, Math.random() * 0.7, 0.11);
    plasmaCore.start(now);
    kickSub.start(now);
    kickPunch.start(now);

    plasmaCore.stop(now + 0.105);
    kickSub.stop(now + 0.125);
    kickPunch.stop(now + 0.125);

    this.registerVoice(
      'se',
      2,
      [clickNoise, plasmaNoise, plasmaCore, kickSub, kickPunch],
      [
        panner,
        clickBp,
        clickEnv,
        plasmaBp,
        plasmaCoreTrim,
        plasmaShaper,
        plasmaEnv,
        kickPunchTrim,
        kickEnv,
      ],
      kickSub,
    );
  }

  /**
   * 2. 敵装甲への命中音:
   *  - 硬質な金属インパクト（非整数倍音クラン＋低中域ボディ衝撃）＋高域スパーク
   *  - 連続ヒット時はわずかに音程を上げて爽快な手応えを演出
   */
  private playSePulseHit(ctx: AudioContext, now: number, armored: boolean): void {
    if (!this.seBus || !this.sharedBuffers) return;

    if (now - this.lastPulseHitTime <= 0.85) {
      this.pulseHitStreak = Math.min(8, this.pulseHitStreak + 1);
    } else {
      this.pulseHitStreak = 0;
    }
    this.lastPulseHitTime = now;

    const streakPitch = 1.0 + this.pulseHitStreak * 0.032;
    const jitter = (0.975 + Math.random() * 0.05) * streakPitch;

    // 層1: 硬質な金属装甲インパクト（ボディ衝撃＋非整数倍音金属共鳴）
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime((armored ? 210 : 285) * jitter, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(
      (armored ? 72 : 108) * jitter,
      now + 0.068,
    );

    const metalCarrier = ctx.createOscillator();
    const metalMod = ctx.createOscillator();
    const metalModGain = ctx.createGain();
    metalCarrier.type = 'sine';
    metalCarrier.frequency.setValueAtTime((armored ? 680 : 940) * jitter, now);
    metalCarrier.frequency.exponentialRampToValueAtTime(
      (armored ? 440 : 620) * jitter,
      now + 0.078,
    );
    metalMod.type = 'square';
    metalMod.frequency.setValueAtTime((armored ? 1840 : 2420) * jitter, now);
    metalModGain.gain.setValueAtTime(armored ? 760 : 540, now);
    metalModGain.gain.exponentialRampToValueAtTime(24, now + 0.065);

    const metalBp = ctx.createBiquadFilter();
    metalBp.type = 'bandpass';
    metalBp.frequency.value = (armored ? 1480 : 2250) * jitter;
    metalBp.Q.value = armored ? 2.4 : 1.7;

    const impactShaper = createSafeShaper(ctx, this.sharedBuffers.softSatCurve);
    const impactEnv = ctx.createGain();
    impactEnv.gain.setValueAtTime(EPS_GAIN, now);
    impactEnv.gain.linearRampToValueAtTime(armored ? 0.30 : 0.32, now + 0.002);
    impactEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.092);

    metalMod.connect(metalModGain);
    metalModGain.connect(metalCarrier.frequency);
    bodyOsc.connect(impactShaper);
    metalCarrier.connect(metalBp);
    metalBp.connect(impactShaper);
    impactShaper.connect(impactEnv);
    impactEnv.connect(this.seBus);

    // 層2: 高域スパーク放電クラック
    const spark = ctx.createBufferSource();
    spark.buffer = this.sharedBuffers.whiteNoise;
    const sparkHp = ctx.createBiquadFilter();
    sparkHp.type = 'bandpass';
    sparkHp.frequency.setValueAtTime((armored ? 3600 : 5100) * jitter, now);
    sparkHp.frequency.exponentialRampToValueAtTime(2100 * jitter, now + 0.055);
    sparkHp.Q.value = 1.9;

    const sparkEnv = ctx.createGain();
    sparkEnv.gain.setValueAtTime(EPS_GAIN, now);
    sparkEnv.gain.linearRampToValueAtTime(armored ? 0.24 : 0.21, now + 0.0015);
    sparkEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.064);

    spark.connect(sparkHp);
    sparkHp.connect(sparkEnv);
    sparkEnv.connect(this.seBus);

    bodyOsc.start(now);
    metalCarrier.start(now);
    metalMod.start(now);
    spark.start(now, Math.random() * 0.78, 0.07);

    bodyOsc.stop(now + 0.10);
    metalCarrier.stop(now + 0.10);
    metalMod.stop(now + 0.10);

    this.registerVoice(
      'se',
      3,
      [bodyOsc, metalCarrier, metalMod, spark],
      [metalModGain, metalBp, impactShaper, impactEnv, sparkHp, sparkEnv],
      metalCarrier,
    );
  }

  /** 3. 回避ステップ: バンドパス風切り「シュッ」＋低域サブスラスター推進ブースト「ヴンッ」 */
  private playSeDodgeStep(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.sharedBuffers) return;

    // 層1: 風切りノイズスイープ
    const noise = ctx.createBufferSource();
    noise.buffer = this.sharedBuffers.pinkNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.exponentialRampToValueAtTime(3400, now + 0.055);
    bp.frequency.exponentialRampToValueAtTime(980, now + 0.17);
    bp.Q.value = 1.65;

    const noiseEnv = ctx.createGain();
    noiseEnv.gain.setValueAtTime(EPS_GAIN, now);
    noiseEnv.gain.linearRampToValueAtTime(0.36, now + 0.02);
    noiseEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.18);

    noise.connect(bp);
    bp.connect(noiseEnv);
    noiseEnv.connect(this.seBus);

    // 層2: 低域サブスラスター推進ブースト
    const sub = ctx.createOscillator();
    const mid = ctx.createOscillator();
    const midTrim = ctx.createGain();
    const thrustEnv = ctx.createGain();

    sub.type = 'sine';
    sub.frequency.setValueAtTime(165, now);
    sub.frequency.exponentialRampToValueAtTime(58, now + 0.145);

    mid.type = 'triangle';
    mid.frequency.setValueAtTime(330, now);
    mid.frequency.exponentialRampToValueAtTime(135, now + 0.12);
    midTrim.gain.value = 0.42;

    thrustEnv.gain.setValueAtTime(EPS_GAIN, now);
    thrustEnv.gain.linearRampToValueAtTime(0.32, now + 0.01);
    thrustEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.16);

    sub.connect(thrustEnv);
    mid.connect(midTrim);
    midTrim.connect(thrustEnv);
    thrustEnv.connect(this.seBus);

    noise.start(now, Math.random() * 0.6, 0.195);
    sub.start(now);
    mid.start(now);
    sub.stop(now + 0.175);
    mid.stop(now + 0.175);

    this.registerVoice(
      'se',
      5,
      [noise, sub, mid],
      [bp, noiseEnv, midTrim, thrustEnv],
      noise,
    );
  }

  /** 4. 予告波チャージ開始: 低域パルスうなり＋上昇テンションスイープ（heavy 時はさらに重厚） */
  private playSeTelegraphCharge(
    ctx: AudioContext,
    now: number,
    heavy: boolean,
  ): void {
    if (!this.seBus || !this.seWetSend) return;
    const dur = heavy ? 0.72 : 0.56;
    const baseHz = heavy ? 64 : 88;

    // 層1: 低域パルスうなり（独立 tremoloGain に LFO を掛けてエンベロープ終端のクリックを完全排除）
    const growl1 = ctx.createOscillator();
    const growl2 = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const tremoloGain = ctx.createGain();
    const lpf = ctx.createBiquadFilter();
    const growlEnv = ctx.createGain();

    growl1.type = 'sawtooth';
    growl2.type = 'triangle';
    growl1.frequency.setValueAtTime(baseHz, now);
    growl1.frequency.linearRampToValueAtTime(baseHz * 1.48, now + dur);
    growl2.frequency.setValueAtTime(baseHz * 1.03, now);
    growl2.frequency.linearRampToValueAtTime(baseHz * 1.52, now + dur);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(heavy ? 8.5 : 11.5, now);
    lfo.frequency.linearRampToValueAtTime(heavy ? 18 : 22, now + dur);
    lfoGain.gain.value = 0.24;
    tremoloGain.gain.value = 0.76;

    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(240, now);
    lpf.frequency.exponentialRampToValueAtTime(heavy ? 1480 : 1280, now + dur);
    lpf.Q.value = 3.6;

    growlEnv.gain.setValueAtTime(EPS_GAIN, now);
    growlEnv.gain.linearRampToValueAtTime(heavy ? 0.25 : 0.18, now + 0.04);
    growlEnv.gain.linearRampToValueAtTime(heavy ? 0.27 : 0.19, now + dur * 0.78);
    growlEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + dur);

    lfo.connect(lfoGain);
    lfoGain.connect(tremoloGain.gain);
    growl1.connect(lpf);
    growl2.connect(lpf);
    lpf.connect(tremoloGain);
    tremoloGain.connect(growlEnv);
    growlEnv.connect(this.seBus);

    // 層2: 上昇テンション FM スイープ
    const riser = ctx.createOscillator();
    const riserMod = ctx.createOscillator();
    const riserModGain = ctx.createGain();
    const riserEnv = ctx.createGain();

    riser.type = 'sine';
    riser.frequency.setValueAtTime(heavy ? 200 : 275, now);
    riser.frequency.exponentialRampToValueAtTime(heavy ? 1160 : 980, now + dur);

    riserMod.type = 'sine';
    riserMod.frequency.setValueAtTime(heavy ? 400 : 550, now);
    riserMod.frequency.exponentialRampToValueAtTime(1680, now + dur);
    riserModGain.gain.setValueAtTime(42, now);
    riserModGain.gain.linearRampToValueAtTime(heavy ? 370 : 250, now + dur);

    riserEnv.gain.setValueAtTime(EPS_GAIN, now);
    riserEnv.gain.linearRampToValueAtTime(heavy ? 0.17 : 0.14, now + dur * 0.85);
    riserEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + dur + 0.03);

    riserMod.connect(riserModGain);
    riserModGain.connect(riser.frequency);
    riser.connect(riserEnv);
    riserEnv.connect(this.seBus);
    riserEnv.connect(this.seWetSend);

    const stopAt = now + dur + 0.05;
    growl1.start(now);
    growl2.start(now);
    lfo.start(now);
    riser.start(now);
    riserMod.start(now);

    growl1.stop(stopAt);
    growl2.stop(stopAt);
    lfo.stop(stopAt);
    riser.stop(stopAt);
    riserMod.stop(stopAt);

    this.registerVoice(
      'se',
      5,
      [growl1, growl2, lfo, riser, riserMod],
      [lfoGain, tremoloGain, lpf, growlEnv, riserModGain, riserEnv],
      riser,
    );
  }

  /** 5. ジャスト反転ウィンドウ突入合図: 鋭い高音金属音「キィン！」 */
  private playSeReversalWindowCue(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.seWetSend) return;

    // 層1: 2倍音ペアの高音クリスタル・金属ピング（E7 + E8 で射撃音・BGMに一切埋もれない）
    const f1 = midiToFreq(100); // E7 ≈ 2637.0Hz
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc2Trim = ctx.createGain();
    const env1 = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(f1 * 1.04, now);
    osc1.frequency.exponentialRampToValueAtTime(f1, now + 0.018);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(f1 * 2.0, now);
    osc2Trim.gain.value = 0.34;

    env1.gain.setValueAtTime(EPS_GAIN, now);
    env1.gain.linearRampToValueAtTime(0.32, now + 0.002);
    env1.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.24);

    osc1.connect(env1);
    osc2.connect(osc2Trim);
    osc2Trim.connect(env1);
    env1.connect(this.seBus);
    env1.connect(this.seWetSend);

    // 層2: 非整数倍音ベル FM（硬質な刀・金属リングの「キィン！」アタック）
    const bellCarrier = ctx.createOscillator();
    const bellMod = ctx.createOscillator();
    const bellModGain = ctx.createGain();
    const bellEnv = ctx.createGain();

    const bellBase = midiToFreq(95); // B6 ≈ 1975.5Hz
    bellCarrier.type = 'sine';
    bellCarrier.frequency.setValueAtTime(bellBase, now);
    bellMod.type = 'sine';
    bellMod.frequency.setValueAtTime(bellBase * 2.756, now);

    bellModGain.gain.setValueAtTime(bellBase * 2.35, now);
    bellModGain.gain.exponentialRampToValueAtTime(24, now + 0.085);

    bellEnv.gain.setValueAtTime(EPS_GAIN, now);
    bellEnv.gain.linearRampToValueAtTime(0.24, now + 0.0018);
    bellEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.21);

    bellMod.connect(bellModGain);
    bellModGain.connect(bellCarrier.frequency);
    bellCarrier.connect(bellEnv);
    bellEnv.connect(this.seBus);
    bellEnv.connect(this.seWetSend);

    const stopAt = now + 0.26;
    osc1.start(now);
    osc2.start(now);
    bellCarrier.start(now);
    bellMod.start(now);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    bellCarrier.stop(stopAt);
    bellMod.stop(stopAt);

    this.registerVoice(
      'se',
      8,
      [osc1, osc2, bellCarrier, bellMod],
      [osc2Trim, env1, bellModGain, bellEnv],
      osc1,
    );
  }

  /**
   * 6. 反転成功（最重要・最高快感の3層サウンド）:
   *  ① 瞬間サブベース時間圧縮逆回転風スイープ「ギュインッ！」
   *  ② コンボ倍率 (1.0 -> 1.5) で D ペンタトニック段階上昇するクリスタル FM Maj9 和音
   *  ③ エネルギー吸収キラキラ高速高域粒立ちアルペジオ（PERFECT / heavy 時はさらにリッチ倍音追加）
   */
  private playSeReversalSuccess(
    ctx: AudioContext,
    now: number,
    comboMultiplier: number,
    heavy: boolean,
  ): void {
    if (!this.seBus || !this.seWetSend || !this.sharedBuffers) return;

    const comboStep = Math.round(clamp((comboMultiplier - 1.0) / 0.1, 0, 5));
    const rootMidi = REVERSAL_PENTATONIC_ROOTS_MIDI[comboStep];

    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];

    // --- 層1: 瞬間サブベース時間圧縮逆回転風スイープ「ギュインッ！」 ---
    const revSub = ctx.createOscillator();
    const revSubEnv = ctx.createGain();
    revSub.type = 'sine';
    revSub.frequency.setValueAtTime(60, now);
    revSub.frequency.exponentialRampToValueAtTime(265, now + 0.072);
    revSub.frequency.exponentialRampToValueAtTime(46, now + 0.29);

    revSubEnv.gain.setValueAtTime(EPS_GAIN, now);
    revSubEnv.gain.exponentialRampToValueAtTime(heavy ? 0.44 : 0.36, now + 0.072);
    revSubEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.32);

    revSub.connect(revSubEnv);
    revSubEnv.connect(this.seBus);
    revSub.start(now);
    revSub.stop(now + 0.34);
    sources.push(revSub);
    nodes.push(revSubEnv);

    // 逆回転風ノイズ吸引スイープ
    const revNoise = ctx.createBufferSource();
    revNoise.buffer = this.sharedBuffers.pinkNoise;
    const revBp = ctx.createBiquadFilter();
    revBp.type = 'bandpass';
    revBp.frequency.setValueAtTime(420, now);
    revBp.frequency.exponentialRampToValueAtTime(4800, now + 0.074);
    revBp.Q.value = 2.2;
    const revNoiseEnv = ctx.createGain();
    revNoiseEnv.gain.setValueAtTime(EPS_GAIN, now);
    revNoiseEnv.gain.exponentialRampToValueAtTime(0.28, now + 0.072);
    revNoiseEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.115);

    revNoise.connect(revBp);
    revBp.connect(revNoiseEnv);
    revNoiseEnv.connect(this.seBus);
    revNoise.start(now, Math.random() * 0.6, 0.13);
    sources.push(revNoise);
    nodes.push(revBp, revNoiseEnv);

    // --- 層2: 澄み切ったクリスタル FM Maj9 / ペンタトニック和音 ---
    const chordStart = now + 0.052;
    const chordIntervals = heavy
      ? [-12, 0, 7, 12, 14, 16, 19, 24]
      : [0, 7, 12, 14, 16, 19];
    const chordDur = heavy ? 0.72 : 0.58;
    let lastChordOsc: OscillatorNode = revSub;

    for (let i = 0; i < chordIntervals.length; i++) {
      const f = midiToFreq(rootMidi + chordIntervals[i]);
      const t0 = chordStart + i * 0.008;
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const env = ctx.createGain();
      const panVal =
        chordIntervals.length > 1
          ? -0.45 + (i / (chordIntervals.length - 1)) * 0.9
          : 0;
      const panner = createSafePanner(ctx, panVal);

      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(f, t0);
      mod.type = 'sine';
      mod.frequency.setValueAtTime(f * (i % 2 === 0 ? 2.0 : 3.0), t0);

      modGain.gain.setValueAtTime(f * (heavy ? 1.55 : 1.25), t0);
      modGain.gain.exponentialRampToValueAtTime(
        Math.max(1, f * 0.04),
        t0 + 0.18,
      );

      const noteGain = (heavy ? 0.135 : 0.145) * (i === 0 ? 1.1 : 0.92);
      env.gain.setValueAtTime(EPS_GAIN, t0);
      env.gain.linearRampToValueAtTime(noteGain, t0 + 0.008);
      env.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + chordDur);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(env);
      env.connect(panner);
      panner.connect(this.seBus);
      panner.connect(this.seWetSend);

      const stopAt = t0 + chordDur + 0.03;
      carrier.start(t0);
      mod.start(t0);
      carrier.stop(stopAt);
      mod.stop(stopAt);

      sources.push(carrier, mod);
      nodes.push(modGain, env, panner);
      lastChordOsc = carrier;
    }

    // --- 層3: エネルギー吸収キラキラ高速高域粒立ちアルペジオ ---
    const sparkleIntervals = heavy
      ? [12, 14, 16, 19, 21, 24, 26, 28]
      : [12, 14, 16, 19, 21, 24];
    const sparkleStart = now + 0.095;
    let longestSource: AudioScheduledSourceNode = lastChordOsc;

    for (let i = 0; i < sparkleIntervals.length; i++) {
      const f = midiToFreq(rootMidi + sparkleIntervals[i]);
      const t0 = sparkleStart + i * 0.032;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const panner = createSafePanner(
        ctx,
        Math.sin(i * 1.45) * 0.55,
      );

      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 1.015, t0 + 0.14);

      env.gain.setValueAtTime(EPS_GAIN, t0);
      env.gain.linearRampToValueAtTime(heavy ? 0.11 : 0.095, t0 + 0.004);
      env.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + 0.22);

      osc.connect(env);
      env.connect(panner);
      panner.connect(this.seBus);
      panner.connect(this.seWetSend);

      const stopAt = t0 + 0.24;
      osc.start(t0);
      osc.stop(stopAt);
      sources.push(osc);
      nodes.push(env, panner);
      if (i === sparkleIntervals.length - 1) {
        longestSource = osc;
      }
    }

    // --- 層4: 空間放電スパーククラック（反転解放のキレを強調） ---
    const dischargeStart = now + 0.056;
    for (let s = 0; s < 2; s += 1) {
      const dt0 = dischargeStart + s * 0.045;
      const crack = ctx.createBufferSource();
      crack.buffer = this.sharedBuffers.whiteNoise;
      const crackBp = ctx.createBiquadFilter();
      crackBp.type = 'bandpass';
      crackBp.frequency.setValueAtTime(5200 - s * 900, dt0);
      crackBp.frequency.exponentialRampToValueAtTime(1600, dt0 + 0.065);
      crackBp.Q.value = 2.4;
      const crackEnv = ctx.createGain();
      crackEnv.gain.setValueAtTime(EPS_GAIN, dt0);
      crackEnv.gain.linearRampToValueAtTime(heavy ? 0.24 : 0.18, dt0 + 0.002);
      crackEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, dt0 + 0.072);
      const crackPan = createSafePanner(ctx, s === 0 ? -0.42 : 0.42);

      crack.connect(crackBp);
      crackBp.connect(crackEnv);
      crackEnv.connect(crackPan);
      crackPan.connect(this.seBus);
      crack.start(dt0, Math.random() * 0.7, 0.08);
      sources.push(crack);
      nodes.push(crackBp, crackEnv, crackPan);
    }

    // 最後の和音の方が遅く終わる場合はそちらを onended 基準に
    const endTrigger =
      chordStart + chordDur > sparkleStart + sparkleIntervals.length * 0.032 + 0.24
        ? lastChordOsc
        : longestSource;

    this.registerVoice('se', 10, sources, nodes, endTrigger);
  }

  /** 7. ZERO NOVA 発動可能: エネルギー100%到達時の凛とした4音上昇クリスタルチャイム */
  private playSeNovaReady(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.seWetSend) return;
    const notes = [74, 78, 81, 86] as const; // D5 -> F#5 -> A5 -> D6
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    let endOsc: OscillatorNode | null = null;

    for (let i = 0; i < notes.length; i++) {
      const f = midiToFreq(notes[i]);
      const t0 = now + i * 0.062;
      const isLast = i === notes.length - 1;
      const dur = isLast ? 0.58 : 0.28;

      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const env = ctx.createGain();
      const panner = createSafePanner(ctx, -0.3 + i * 0.2);

      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(f, t0);
      mod.type = 'sine';
      mod.frequency.setValueAtTime(f * 2.0, t0);

      modGain.gain.setValueAtTime(f * 1.15, t0);
      modGain.gain.exponentialRampToValueAtTime(10, t0 + 0.14);

      env.gain.setValueAtTime(EPS_GAIN, t0);
      env.gain.linearRampToValueAtTime(isLast ? 0.22 : 0.17, t0 + 0.005);
      env.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + dur);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(env);
      env.connect(panner);
      panner.connect(this.seBus);
      panner.connect(this.seWetSend);

      const stopAt = t0 + dur + 0.025;
      carrier.start(t0);
      mod.start(t0);
      carrier.stop(stopAt);
      mod.stop(stopAt);

      sources.push(carrier, mod);
      nodes.push(modGain, env, panner);
      endOsc = carrier;
    }

    if (endOsc) {
      this.registerVoice('se', 9, sources, nodes, endOsc);
    }
  }

  /** 8. ZERO NOVA 発動: 0.05s真空吸い込みタメ -> 地響きサブ爆発ドーム波 + ワイドコード + スタン放電 */
  private playSeZeroNovaCast(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.seWetSend || !this.sharedBuffers) return;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];

    // Phase 1 (0.00 -> 0.055s): 真空吸い込みタメ
    const implosion = ctx.createBufferSource();
    implosion.buffer = this.sharedBuffers.pinkNoise;
    const impFilter = ctx.createBiquadFilter();
    impFilter.type = 'bandpass';
    impFilter.frequency.setValueAtTime(2400, now);
    impFilter.frequency.exponentialRampToValueAtTime(220, now + 0.052);
    impFilter.Q.value = 1.8;
    const impEnv = ctx.createGain();
    impEnv.gain.setValueAtTime(0.04, now);
    impEnv.gain.exponentialRampToValueAtTime(0.32, now + 0.05);
    impEnv.gain.linearRampToValueAtTime(EPS_GAIN, now + 0.056);

    implosion.connect(impFilter);
    impFilter.connect(impEnv);
    impEnv.connect(this.seBus);
    implosion.start(now, Math.random() * 0.5, 0.065);
    sources.push(implosion);
    nodes.push(impFilter, impEnv);

    // Phase 2 (+0.055s): 地響きサブベース大爆発ドーム波
    const blastT = now + 0.055;
    const subBoom = ctx.createOscillator();
    const subHarm = ctx.createOscillator();
    const subHarmTrim = ctx.createGain();
    const boomEnv = ctx.createGain();

    subBoom.type = 'sine';
    subBoom.frequency.setValueAtTime(148, blastT);
    subBoom.frequency.exponentialRampToValueAtTime(34, blastT + 0.58);

    // iPad スピーカーでも圧巻の地響きが伝わる倍音ボディ
    subHarm.type = 'triangle';
    subHarm.frequency.setValueAtTime(296, blastT);
    subHarm.frequency.exponentialRampToValueAtTime(68, blastT + 0.44);
    subHarmTrim.gain.value = 0.45;

    boomEnv.gain.setValueAtTime(EPS_GAIN, blastT);
    boomEnv.gain.linearRampToValueAtTime(0.48, blastT + 0.008);
    boomEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, blastT + 0.68);

    subBoom.connect(boomEnv);
    subHarm.connect(subHarmTrim);
    subHarmTrim.connect(boomEnv);
    boomEnv.connect(this.seBus);

    subBoom.start(blastT);
    subHarm.start(blastT);
    subBoom.stop(blastT + 0.72);
    subHarm.stop(blastT + 0.72);
    sources.push(subBoom, subHarm);
    nodes.push(subHarmTrim, boomEnv);

    // 爆発ノイズ衝撃波
    const shockNoise = ctx.createBufferSource();
    shockNoise.buffer = this.sharedBuffers.pinkNoise;
    const shockLpf = ctx.createBiquadFilter();
    shockLpf.type = 'lowpass';
    shockLpf.frequency.setValueAtTime(4200, blastT);
    shockLpf.frequency.exponentialRampToValueAtTime(240, blastT + 0.52);
    const shockEnv = ctx.createGain();
    shockEnv.gain.setValueAtTime(EPS_GAIN, blastT);
    shockEnv.gain.linearRampToValueAtTime(0.38, blastT + 0.008);
    shockEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, blastT + 0.56);

    shockNoise.connect(shockLpf);
    shockLpf.connect(shockEnv);
    shockEnv.connect(this.seBus);
    shockEnv.connect(this.seWetSend);
    shockNoise.start(blastT, Math.random() * 0.4, 0.58);
    sources.push(shockNoise);
    nodes.push(shockLpf, shockEnv);

    // Phase 3 (+0.065s): 壮大なワイドサイバーシンセコード拡散
    const chordT = now + 0.065;
    const chordMidis = [50, 57, 62, 66, 74, 76] as const; // D3, A3, D4, F#4, D5, E5
    const chordLpf = ctx.createBiquadFilter();
    chordLpf.type = 'lowpass';
    chordLpf.frequency.setValueAtTime(480, chordT);
    chordLpf.frequency.exponentialRampToValueAtTime(6400, chordT + 0.14);
    chordLpf.frequency.exponentialRampToValueAtTime(1400, chordT + 0.92);
    chordLpf.Q.value = 1.6;

    const chordEnv = ctx.createGain();
    chordEnv.gain.setValueAtTime(EPS_GAIN, chordT);
    chordEnv.gain.linearRampToValueAtTime(0.24, chordT + 0.035);
    chordEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, chordT + 0.98);

    chordLpf.connect(chordEnv);
    chordEnv.connect(this.seBus);
    chordEnv.connect(this.seWetSend);
    nodes.push(chordLpf, chordEnv);

    let endOsc: OscillatorNode = subBoom;
    for (let i = 0; i < chordMidis.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(chordMidis[i]), chordT);
      osc.detune.setValueAtTime(i % 2 === 0 ? -9 : 9, chordT);
      osc.connect(chordLpf);
      osc.start(chordT);
      osc.stop(chordT + 1.02);
      sources.push(osc);
      endOsc = osc;
    }

    // Phase 4 (+0.12s..+0.48s): 敵スタン放電スパーク
    for (let s = 0; s < 5; s++) {
      const st = now + 0.12 + s * 0.075;
      const sparkOsc = ctx.createOscillator();
      const sparkEnv = ctx.createGain();
      const sparkPan = createSafePanner(ctx, s % 2 === 0 ? -0.58 : 0.58);

      sparkOsc.type = 'sawtooth';
      const baseSpark = 1650 + s * 220;
      sparkOsc.frequency.setValueAtTime(baseSpark, st);
      sparkOsc.frequency.exponentialRampToValueAtTime(baseSpark * 0.35, st + 0.045);

      sparkEnv.gain.setValueAtTime(EPS_GAIN, st);
      sparkEnv.gain.linearRampToValueAtTime(0.095, st + 0.003);
      sparkEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, st + 0.052);

      sparkOsc.connect(sparkEnv);
      sparkEnv.connect(sparkPan);
      sparkPan.connect(this.seBus);
      sparkOsc.start(st);
      sparkOsc.stop(st + 0.06);
      sources.push(sparkOsc);
      nodes.push(sparkEnv, sparkPan);
    }

    this.registerVoice('se', 10, sources, nodes, endOsc);
  }

  /**
   * 9. 敵撃破大爆発:
   *  - ホログラム練習ターゲット: 透明感のあるクリスタル破砕＋軽快なサブポップ
   *  - ドローン／ウォーカー:
   *    ① t=0.00s: トドメの甲高い装甲破砕音（金属破裂クラック＋高域スパーク）
   *    ② t=+0.04s: 地響きのような重低音大爆発（WaveShaper サチュレーション＋ローパスノイズ掃引＋55Hz→20Hzサブドロップ＋iPad用中低域パンチ）
   *    ③ t=+0.13s..: 左右ステレオ破片クラックル（ウォーカーは一回り重厚で長い残響）
   */
  private playSeEnemyDefeat(
    ctx: AudioContext,
    now: number,
    enemyKind: VrEnemyKind,
  ): void {
    if (!this.seBus || !this.seWetSend || !this.sharedBuffers) return;
    const isHeavy =
      enemyKind === 'sentinel_02' || enemyKind === 'boss_atlas_01';
    const isHolo = enemyKind === 'hologram_target';

    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];

    if (isHolo) {
      // ファミリー練習用ホログラムターゲット：爽快なクリスタル破砕＋軽快サブポップ
      const shatter = ctx.createBufferSource();
      shatter.buffer = this.sharedBuffers.whiteNoise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(4800, now);
      bp.frequency.exponentialRampToValueAtTime(1600, now + 0.16);
      bp.Q.value = 1.6;
      const shEnv = ctx.createGain();
      shEnv.gain.setValueAtTime(EPS_GAIN, now);
      shEnv.gain.linearRampToValueAtTime(0.26, now + 0.003);
      shEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.19);
      shatter.connect(bp);
      bp.connect(shEnv);
      shEnv.connect(this.seBus);
      shEnv.connect(this.seWetSend);
      shatter.start(now, Math.random() * 0.65, 0.21);
      sources.push(shatter);
      nodes.push(bp, shEnv);

      const pop = ctx.createOscillator();
      const popEnv = ctx.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(165, now);
      pop.frequency.exponentialRampToValueAtTime(52, now + 0.18);
      popEnv.gain.setValueAtTime(EPS_GAIN, now);
      popEnv.gain.linearRampToValueAtTime(0.32, now + 0.004);
      popEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.22);
      pop.connect(popEnv);
      popEnv.connect(this.seBus);
      pop.start(now);
      pop.stop(now + 0.24);
      sources.push(pop);
      nodes.push(popEnv);

      const chime = ctx.createOscillator();
      const chimeEnv = ctx.createGain();
      chime.type = 'triangle';
      chime.frequency.setValueAtTime(midiToFreq(86), now + 0.03);
      chime.frequency.exponentialRampToValueAtTime(midiToFreq(93), now + 0.18);
      chimeEnv.gain.setValueAtTime(EPS_GAIN, now + 0.03);
      chimeEnv.gain.linearRampToValueAtTime(0.14, now + 0.036);
      chimeEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.26);
      chime.connect(chimeEnv);
      chimeEnv.connect(this.seBus);
      chimeEnv.connect(this.seWetSend);
      chime.start(now + 0.03);
      chime.stop(now + 0.29);
      sources.push(chime);
      nodes.push(chimeEnv);

      this.registerVoice('se', 7, sources, nodes, chime);
      return;
    }

    // --- 段階1 (t=0.00s): トドメの甲高い装甲破砕・コア臨界クラック ---
    const crackNoise = ctx.createBufferSource();
    crackNoise.buffer = this.sharedBuffers.whiteNoise;
    const crackHp = ctx.createBiquadFilter();
    crackHp.type = 'bandpass';
    crackHp.frequency.setValueAtTime(isHeavy ? 2800 : 3500, now);
    crackHp.frequency.exponentialRampToValueAtTime(1100, now + 0.065);
    crackHp.Q.value = 2.0;
    const crackEnv = ctx.createGain();
    crackEnv.gain.setValueAtTime(EPS_GAIN, now);
    crackEnv.gain.linearRampToValueAtTime(isHeavy ? 0.44 : 0.36, now + 0.002);
    crackEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.075);

    crackNoise.connect(crackHp);
    crackHp.connect(crackEnv);
    crackEnv.connect(this.seBus);
    crackNoise.start(now, Math.random() * 0.7, 0.085);
    sources.push(crackNoise);
    nodes.push(crackHp, crackEnv);

    // 金属装甲破砕 FM シャッター（甲高い金属裂断音）
    const shatterCar = ctx.createOscillator();
    const shatterMod = ctx.createOscillator();
    const shatterModGain = ctx.createGain();
    const shatterEnv = ctx.createGain();
    shatterCar.type = 'triangle';
    shatterCar.frequency.setValueAtTime(isHeavy ? 1180 : 1480, now);
    shatterCar.frequency.exponentialRampToValueAtTime(340, now + 0.085);
    shatterMod.type = 'square';
    shatterMod.frequency.setValueAtTime(isHeavy ? 2950 : 3420, now);
    shatterModGain.gain.setValueAtTime(1600, now);
    shatterModGain.gain.exponentialRampToValueAtTime(60, now + 0.075);
    shatterEnv.gain.setValueAtTime(EPS_GAIN, now);
    shatterEnv.gain.linearRampToValueAtTime(isHeavy ? 0.32 : 0.26, now + 0.002);
    shatterEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.095);

    shatterMod.connect(shatterModGain);
    shatterModGain.connect(shatterCar.frequency);
    shatterCar.connect(shatterEnv);
    shatterEnv.connect(this.seBus);
    shatterCar.start(now);
    shatterMod.start(now);
    shatterCar.stop(now + 0.105);
    shatterMod.stop(now + 0.105);
    sources.push(shatterCar, shatterMod);
    nodes.push(shatterModGain, shatterEnv);

    // --- 段階2 (t=+0.04s): 地響き大爆発（サチュレーション＋ローパスノイズ掃引＋55Hz→20Hzサブドロップ） ---
    const blastT = now + 0.04;
    const blastDur = isHeavy ? 1.05 : 0.68;

    // 爆発ノイズ本体（ピンクノイズ → WaveShaper 飽和 → 低域掃引ローパス）
    const boomNoise = ctx.createBufferSource();
    boomNoise.buffer = this.sharedBuffers.pinkNoise;
    const boomDrive = ctx.createGain();
    boomDrive.gain.value = isHeavy ? 2.4 : 1.85;
    const boomShaper = createSafeShaper(ctx, this.sharedBuffers.heavySatCurve);
    const boomLpf = ctx.createBiquadFilter();
    boomLpf.type = 'lowpass';
    boomLpf.frequency.setValueAtTime(isHeavy ? 2800 : 3200, blastT);
    boomLpf.frequency.exponentialRampToValueAtTime(isHeavy ? 130 : 180, blastT + blastDur * 0.88);
    boomLpf.Q.value = 1.4;
    const boomEnv = ctx.createGain();
    boomEnv.gain.setValueAtTime(EPS_GAIN, blastT);
    boomEnv.gain.linearRampToValueAtTime(isHeavy ? 0.54 : 0.44, blastT + 0.008);
    boomEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, blastT + blastDur);

    boomNoise.connect(boomDrive);
    boomDrive.connect(boomShaper);
    boomShaper.connect(boomLpf);
    boomLpf.connect(boomEnv);
    boomEnv.connect(this.seBus);
    boomEnv.connect(this.seWetSend);
    boomNoise.start(blastT, Math.random() * 0.25, Math.min(0.98, blastDur));
    sources.push(boomNoise);
    nodes.push(boomDrive, boomShaper, boomLpf, boomEnv);

    // 重低音 55Hz→20Hz サブドロップ ＋ iPad 内蔵スピーカーで体幹に響く 150Hz→44Hz パンチボディ
    const subDrop = ctx.createOscillator();
    subDrop.type = 'sine';
    subDrop.frequency.setValueAtTime(isHeavy ? 55 : 68, blastT);
    subDrop.frequency.exponentialRampToValueAtTime(isHeavy ? 20 : 24, blastT + (isHeavy ? 0.78 : 0.48));

    const midPunch = ctx.createOscillator();
    midPunch.type = 'triangle';
    midPunch.frequency.setValueAtTime(isHeavy ? 148 : 176, blastT);
    midPunch.frequency.exponentialRampToValueAtTime(isHeavy ? 40 : 52, blastT + (isHeavy ? 0.44 : 0.28));
    const midPunchTrim = ctx.createGain();
    midPunchTrim.gain.value = 0.52;

    const subShaper = createSafeShaper(ctx, this.sharedBuffers.softSatCurve);
    const subEnv = ctx.createGain();
    subEnv.gain.setValueAtTime(EPS_GAIN, blastT);
    subEnv.gain.linearRampToValueAtTime(isHeavy ? 0.56 : 0.45, blastT + 0.008);
    subEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, blastT + (isHeavy ? 0.88 : 0.54));

    subDrop.connect(subShaper);
    midPunch.connect(midPunchTrim);
    midPunchTrim.connect(subShaper);
    subShaper.connect(subEnv);
    subEnv.connect(this.seBus);

    const subStop = blastT + (isHeavy ? 0.92 : 0.58);
    subDrop.start(blastT);
    midPunch.start(blastT);
    subDrop.stop(subStop);
    midPunch.stop(subStop);
    sources.push(subDrop, midPunch);
    nodes.push(midPunchTrim, subShaper, subEnv);

    // --- 段階3 (+0.13s..): 飛び散る赤熱破片＆二次小爆発クラック ---
    const debrisCount = isHeavy ? 3 : 2;
    let endSource: AudioScheduledSourceNode = subDrop;
    let longestStop = subStop;

    for (let d = 0; d < debrisCount; d += 1) {
      const dt0 = blastT + 0.095 + d * (isHeavy ? 0.11 : 0.08);
      const deb = ctx.createBufferSource();
      deb.buffer = this.sharedBuffers.whiteNoise;
      const debBp = ctx.createBiquadFilter();
      debBp.type = 'bandpass';
      debBp.frequency.setValueAtTime(1600 + d * 620, dt0);
      debBp.frequency.exponentialRampToValueAtTime(480, dt0 + 0.12);
      debBp.Q.value = 1.8;
      const debEnv = ctx.createGain();
      debEnv.gain.setValueAtTime(EPS_GAIN, dt0);
      debEnv.gain.linearRampToValueAtTime(isHeavy ? 0.22 : 0.16, dt0 + 0.004);
      debEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, dt0 + 0.15);
      const debPan = createSafePanner(ctx, d % 2 === 0 ? -0.45 : 0.45);

      deb.connect(debBp);
      debBp.connect(debEnv);
      debEnv.connect(debPan);
      debPan.connect(this.seBus);
      debPan.connect(this.seWetSend);
      deb.start(dt0, Math.random() * 0.7, 0.17);
      sources.push(deb);
      nodes.push(debBp, debEnv, debPan);
      if (dt0 + 0.17 > longestStop) {
        longestStop = dt0 + 0.17;
        endSource = deb;
      }
    }

    this.registerVoice('se', 9, sources, nodes, endSource);
  }

  /** 10. プレイヤー被弾: シールドが衝撃を受け止める重めの電磁バリアガード音（高域ローパス丸め） */
  private playSePlayerHit(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.sharedBuffers) return;

    // 層1: 重めのバリア衝撃サブ
    const sub = ctx.createOscillator();
    const subEnv = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(148, now);
    sub.frequency.exponentialRampToValueAtTime(46, now + 0.16);
    subEnv.gain.setValueAtTime(EPS_GAIN, now);
    subEnv.gain.linearRampToValueAtTime(0.38, now + 0.005);
    subEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.19);
    sub.connect(subEnv);
    subEnv.connect(this.seBus);

    // 層2: 電磁フォースフィールド共鳴（耳に刺さらない 1450Hz ローパス上限）
    const field = ctx.createOscillator();
    const fieldMod = ctx.createOscillator();
    const fieldModGain = ctx.createGain();
    const lpf = ctx.createBiquadFilter();
    const fieldEnv = ctx.createGain();

    field.type = 'triangle';
    field.frequency.setValueAtTime(265, now);
    field.frequency.exponentialRampToValueAtTime(142, now + 0.18);

    fieldMod.type = 'sine';
    fieldMod.frequency.setValueAtTime(44, now);
    fieldModGain.gain.value = 65;

    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(1450, now);
    lpf.frequency.exponentialRampToValueAtTime(480, now + 0.2);

    fieldEnv.gain.setValueAtTime(EPS_GAIN, now);
    fieldEnv.gain.linearRampToValueAtTime(0.26, now + 0.006);
    fieldEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.22);

    fieldMod.connect(fieldModGain);
    fieldModGain.connect(field.frequency);
    field.connect(lpf);
    lpf.connect(fieldEnv);
    fieldEnv.connect(this.seBus);

    // 層3: 丸めた電磁衝撃ノイズ
    const noise = ctx.createBufferSource();
    noise.buffer = this.sharedBuffers.pinkNoise;
    const noiseLpf = ctx.createBiquadFilter();
    noiseLpf.type = 'lowpass';
    noiseLpf.frequency.value = 1280;
    const noiseEnv = ctx.createGain();
    noiseEnv.gain.setValueAtTime(0.24, now);
    noiseEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.11);

    noise.connect(noiseLpf);
    noiseLpf.connect(noiseEnv);
    noiseEnv.connect(this.seBus);

    sub.start(now);
    field.start(now);
    fieldMod.start(now);
    noise.start(now, Math.random() * 0.6, 0.12);

    sub.stop(now + 0.21);
    field.stop(now + 0.24);
    fieldMod.stop(now + 0.24);

    this.registerVoice(
      'se',
      8,
      [sub, field, fieldMod, noise],
      [subEnv, fieldModGain, lpf, fieldEnv, noiseLpf, noiseEnv],
      field,
    );
  }

  /** 10b. 大ダメージ（15以上）時の追加重低音衝撃パンチ（耳に優しく存在感あるサブ thump） */
  private playSePlayerHitHeavySub(ctx: AudioContext, now: number): void {
    if (!this.seBus) return;
    const sub = ctx.createOscillator();
    const lpf = ctx.createBiquadFilter();
    const env = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.19);
    lpf.type = 'lowpass';
    lpf.frequency.value = 340;
    env.gain.setValueAtTime(EPS_GAIN, now);
    env.gain.linearRampToValueAtTime(0.32, now + 0.008);
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.24);
    sub.connect(lpf);
    lpf.connect(env);
    env.connect(this.seBus);
    sub.start(now);
    sub.stop(now + 0.26);
    this.registerVoice('se', 10, [sub], [lpf, env], sub);
  }

  /** 11. シールド低下警告: 落ち着いた2音パルス警告（内部クールダウン 2.4秒、2.6秒間隔で再生） */
  private playSeShieldLowWarn(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.seWetSend) return;
    const tones = [
      { timeOffset: 0, midi: 74, dur: 0.13 }, // D5
      { timeOffset: 0.165, midi: 69, dur: 0.17 }, // A4
    ] as const;

    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    let endOsc: OscillatorNode | null = null;

    for (let i = 0; i < tones.length; i++) {
      const t0 = now + tones[i].timeOffset;
      const f = midiToFreq(tones[i].midi);
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const harmTrim = ctx.createGain();
      const lpf = ctx.createBiquadFilter();
      const env = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      harm.type = 'sine';
      harm.frequency.setValueAtTime(f * 2.0, t0);
      harmTrim.gain.value = 0.22;

      lpf.type = 'lowpass';
      lpf.frequency.value = 1850;

      env.gain.setValueAtTime(EPS_GAIN, t0);
      env.gain.linearRampToValueAtTime(0.14, t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + tones[i].dur);

      osc.connect(lpf);
      harm.connect(harmTrim);
      harmTrim.connect(lpf);
      lpf.connect(env);
      env.connect(this.seBus);
      env.connect(this.seWetSend);

      const stopAt = t0 + tones[i].dur + 0.02;
      osc.start(t0);
      harm.start(t0);
      osc.stop(stopAt);
      harm.stop(stopAt);

      sources.push(osc, harm);
      nodes.push(harmTrim, lpf, env);
      endOsc = osc;
    }

    if (endOsc) {
      this.registerVoice('se', 6, sources, nodes, endOsc);
    }
  }

  /** 12. 制御端末起動: 未来的な制御システム復旧アルペジオジングル＋エネルギー充填上昇ハーモニクス */
  private playSeTerminalActivate(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.seWetSend) return;
    const arpMidis = [72, 76, 79, 83, 86] as const; // Cmaj9 上昇
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    let endSource: AudioScheduledSourceNode | null = null;

    // 層1: 復旧クリスタルアルペジオ
    for (let i = 0; i < arpMidis.length; i++) {
      const t0 = now + i * 0.052;
      const f = midiToFreq(arpMidis[i]);
      const isLast = i === arpMidis.length - 1;
      const dur = isLast ? 0.52 : 0.24;

      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const env = ctx.createGain();
      const pan = createSafePanner(ctx, -0.32 + i * 0.16);

      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(f, t0);
      mod.type = 'sine';
      mod.frequency.setValueAtTime(f * 2.0, t0);
      modGain.gain.setValueAtTime(f * 0.85, t0);
      modGain.gain.exponentialRampToValueAtTime(10, t0 + 0.12);

      env.gain.setValueAtTime(EPS_GAIN, t0);
      env.gain.linearRampToValueAtTime(isLast ? 0.2 : 0.16, t0 + 0.006);
      env.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + dur);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(env);
      env.connect(pan);
      pan.connect(this.seBus);
      pan.connect(this.seWetSend);

      const stopAt = t0 + dur + 0.025;
      carrier.start(t0);
      mod.start(t0);
      carrier.stop(stopAt);
      mod.stop(stopAt);
      sources.push(carrier, mod);
      nodes.push(modGain, env, pan);
      endSource = carrier;
    }

    // 層2: エネルギー充填上昇ハーモニクス
    const charge1 = ctx.createOscillator();
    const charge2 = ctx.createOscillator();
    const chargeLpf = ctx.createBiquadFilter();
    const chargeEnv = ctx.createGain();

    charge1.type = 'triangle';
    charge2.type = 'sawtooth';
    charge1.frequency.setValueAtTime(261.63, now);
    charge1.frequency.exponentialRampToValueAtTime(523.25, now + 0.42);
    charge2.frequency.setValueAtTime(392.0, now);
    charge2.frequency.exponentialRampToValueAtTime(783.99, now + 0.42);

    const charge2Trim = ctx.createGain();
    charge2Trim.gain.value = 0.35;

    chargeLpf.type = 'lowpass';
    chargeLpf.frequency.setValueAtTime(600, now);
    chargeLpf.frequency.exponentialRampToValueAtTime(3800, now + 0.42);

    chargeEnv.gain.setValueAtTime(EPS_GAIN, now);
    chargeEnv.gain.linearRampToValueAtTime(0.14, now + 0.1);
    chargeEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.52);

    charge1.connect(chargeLpf);
    charge2.connect(charge2Trim);
    charge2Trim.connect(chargeLpf);
    chargeLpf.connect(chargeEnv);
    chargeEnv.connect(this.seBus);
    chargeEnv.connect(this.seWetSend);

    charge1.start(now);
    charge2.start(now);
    charge1.stop(now + 0.55);
    charge2.stop(now + 0.55);
    sources.push(charge1, charge2);
    nodes.push(charge2Trim, chargeLpf, chargeEnv);

    if (endSource) {
      this.registerVoice('se', 8, sources, nodes, endSource);
    }
  }

  /** 13. リザルトファンファーレ: victory（Sランク特別スパークル付き）/ defeat / aborted */
  private playSeResultFanfare(
    ctx: AudioContext,
    now: number,
    outcome: 'victory' | 'defeat' | 'aborted',
    rank: VrCombatRank | undefined,
  ): void {
    if (!this.seBus || !this.seWetSend) return;

    if (outcome === 'aborted') {
      const notes = [
        { offset: 0, midi: 79, dur: 0.16 }, // G5
        { offset: 0.12, midi: 74, dur: 0.28 }, // D5
      ] as const;
      const sources: AudioScheduledSourceNode[] = [];
      const nodes: AudioNode[] = [];
      let endOsc: OscillatorNode | null = null;
      for (let i = 0; i < notes.length; i++) {
        const t0 = now + notes[i].offset;
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToFreq(notes[i].midi), t0);
        env.gain.setValueAtTime(EPS_GAIN, t0);
        env.gain.linearRampToValueAtTime(0.17, t0 + 0.008);
        env.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + notes[i].dur);
        osc.connect(env);
        env.connect(this.seBus);
        env.connect(this.seWetSend);
        osc.start(t0);
        osc.stop(t0 + notes[i].dur + 0.02);
        sources.push(osc);
        nodes.push(env);
        endOsc = osc;
      }
      if (endOsc) {
        this.registerVoice('se', 8, sources, nodes, endOsc);
      }
      return;
    }

    if (outcome === 'defeat') {
      // 落ち込みすぎず「よし、もう1回！」と思える落ち着いたクールダウン和音
      const chords: readonly {
        readonly offset: number;
        readonly dur: number;
        readonly midis: readonly number[];
      }[] = [
        { offset: 0.0, dur: 0.34, midis: [62, 65, 69, 76] }, // Dm9
        { offset: 0.3, dur: 0.34, midis: [60, 64, 67, 74] }, // Cadd9
        { offset: 0.6, dur: 0.68, midis: [57, 62, 64, 69] }, // Asus4 (前向き解決感)
      ];
      const sources: AudioScheduledSourceNode[] = [];
      const nodes: AudioNode[] = [];
      let endOsc: OscillatorNode | null = null;

      for (let c = 0; c < chords.length; c++) {
        const ch = chords[c];
        const t0 = now + ch.offset;
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.setValueAtTime(1650, t0);
        lpf.frequency.exponentialRampToValueAtTime(720, t0 + ch.dur);
        const env = ctx.createGain();
        env.gain.setValueAtTime(EPS_GAIN, t0);
        env.gain.linearRampToValueAtTime(0.12, t0 + 0.025);
        env.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + ch.dur);
        lpf.connect(env);
        env.connect(this.seBus);
        env.connect(this.seWetSend);
        nodes.push(lpf, env);

        for (let i = 0; i < ch.midis.length; i++) {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(midiToFreq(ch.midis[i]), t0);
          osc.detune.setValueAtTime(i % 2 === 0 ? -4 : 4, t0);
          osc.connect(lpf);
          osc.start(t0);
          osc.stop(t0 + ch.dur + 0.03);
          sources.push(osc);
          endOsc = osc;
        }
      }
      if (endOsc) {
        this.registerVoice('se', 9, sources, nodes, endOsc);
      }
      return;
    }

    // outcome === 'victory': 達成感あふれる華やかなシンセブラス＆クリスタル勝利ファンファーレ
    const phrases: readonly {
      readonly offset: number;
      readonly dur: number;
      readonly midis: readonly number[];
      readonly isFinale: boolean;
    }[] = [
      { offset: 0.0, dur: 0.16, midis: [62, 69, 74], isFinale: false }, // D
      { offset: 0.14, dur: 0.16, midis: [67, 71, 74], isFinale: false }, // G/D
      { offset: 0.28, dur: 0.18, midis: [69, 73, 76], isFinale: false }, // A
      { offset: 0.45, dur: 0.98, midis: [50, 62, 66, 69, 74, 78, 81], isFinale: true }, // Grand Dmaj7/9
    ];

    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    let longestSource: AudioScheduledSourceNode | null = null;
    let longestEndTime = 0;

    for (let p = 0; p < phrases.length; p++) {
      const ph = phrases[p];
      const t0 = now + ph.offset;
      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(750, t0);
      lpf.frequency.exponentialRampToValueAtTime(
        ph.isFinale ? 4600 : 3400,
        t0 + 0.065,
      );
      lpf.frequency.exponentialRampToValueAtTime(1750, t0 + ph.dur);
      lpf.Q.value = 1.1;

      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS_GAIN, t0);
      env.gain.linearRampToValueAtTime(ph.isFinale ? 0.14 : 0.125, t0 + 0.018);
      env.gain.linearRampToValueAtTime(
        ph.isFinale ? 0.12 : 0.1,
        t0 + Math.max(0.04, ph.dur * 0.65),
      );
      env.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + ph.dur);

      lpf.connect(env);
      env.connect(this.seBus);
      env.connect(this.seWetSend);
      nodes.push(lpf, env);

      const stopAt = t0 + ph.dur + 0.03;
      for (let i = 0; i < ph.midis.length; i++) {
        const f = midiToFreq(ph.midis[i]);
        const oscA = ctx.createOscillator();
        const oscB = ctx.createOscillator();
        oscA.type = 'sawtooth';
        oscB.type = 'triangle';
        oscA.frequency.setValueAtTime(f, t0);
        oscB.frequency.setValueAtTime(f, t0);
        oscA.detune.setValueAtTime(-7, t0);
        oscB.detune.setValueAtTime(7, t0);

        oscA.connect(lpf);
        oscB.connect(lpf);
        oscA.start(t0);
        oscB.start(t0);
        oscA.stop(stopAt);
        oscB.stop(stopAt);
        sources.push(oscA, oscB);
        if (stopAt >= longestEndTime) {
          longestEndTime = stopAt;
          longestSource = oscA;
        }
      }
    }

    // S ランク達成時: きらびやかな高域スパークル装飾和音を追加！
    if (rank === 'S') {
      const sSparkles = [90, 93, 95, 98, 100, 102] as const; // F#6..F#7
      const startSparkle = now + 0.48;
      for (let i = 0; i < sSparkles.length; i++) {
        const t0 = startSparkle + i * 0.068;
        const f = midiToFreq(sSparkles[i]);
        const carrier = ctx.createOscillator();
        const mod = ctx.createOscillator();
        const modGain = ctx.createGain();
        const env = ctx.createGain();
        const pan = createSafePanner(ctx, -0.55 + i * 0.22);

        carrier.type = 'sine';
        carrier.frequency.setValueAtTime(f, t0);
        mod.type = 'sine';
        mod.frequency.setValueAtTime(f * 2.0, t0);
        modGain.gain.setValueAtTime(f * 0.9, t0);
        modGain.gain.exponentialRampToValueAtTime(10, t0 + 0.16);

        env.gain.setValueAtTime(EPS_GAIN, t0);
        env.gain.linearRampToValueAtTime(0.115, t0 + 0.006);
        env.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + 0.56);

        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(env);
        env.connect(pan);
        pan.connect(this.seBus);
        pan.connect(this.seWetSend);

        const stopAt = t0 + 0.59;
        carrier.start(t0);
        mod.start(t0);
        carrier.stop(stopAt);
        mod.stop(stopAt);
        sources.push(carrier, mod);
        nodes.push(modGain, env, pan);
        if (stopAt >= longestEndTime) {
          longestEndTime = stopAt;
          longestSource = carrier;
        }
      }
    }

    if (longestSource) {
      this.registerVoice('se', 10, sources, nodes, longestSource);
    }
  }

  /** 14. VR UI クリック: 透明感あるガラス系 SF クリック音 */
  private playSeUiClick(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.seWetSend || !this.sharedBuffers) return;

    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const harmTrim = ctx.createGain();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1318.5, now); // E6
    osc.frequency.exponentialRampToValueAtTime(1975.5, now + 0.032); // B6

    harm.type = 'sine';
    harm.frequency.setValueAtTime(2637.0, now);
    harmTrim.gain.value = 0.25;

    env.gain.setValueAtTime(EPS_GAIN, now);
    env.gain.linearRampToValueAtTime(0.17, now + 0.002);
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.055);

    osc.connect(env);
    harm.connect(harmTrim);
    harmTrim.connect(env);
    env.connect(this.seBus);
    env.connect(this.seWetSend);

    const tick = ctx.createBufferSource();
    tick.buffer = this.sharedBuffers.whiteNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3400;
    bp.Q.value = 2.4;
    const tickEnv = ctx.createGain();
    tickEnv.gain.setValueAtTime(0.085, now);
    tickEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.011);

    tick.connect(bp);
    bp.connect(tickEnv);
    tickEnv.connect(this.seBus);

    osc.start(now);
    harm.start(now);
    tick.start(now, Math.random() * 0.8, 0.015);
    osc.stop(now + 0.062);
    harm.stop(now + 0.062);

    this.registerVoice(
      'se',
      4,
      [osc, harm, tick],
      [harmTrim, env, bp, tickEnv],
      osc,
    );
  }

  /** 15. SENTINEL-02 重装ウォーカー足音: 油圧サーボ＋鉄足メタリック接地＋地響きサブドスン（距離減衰付き） */
  private playSeSentinelFootstep(
    ctx: AudioContext,
    now: number,
    distanceM: number,
  ): void {
    if (!this.seBus || !this.sharedBuffers) return;
    const dist = Number.isFinite(distanceM) ? Math.max(0, distanceM) : 10;
    if (dist > 24) return;
    const atten = clamp(1 - dist / 24, 0.16, 1.0);
    const gainScale = atten * atten;
    const jitter = 0.94 + Math.random() * 0.12;

    // 層1: 地響き重低音サブドスン（84Hz→24Hz + iPad用160Hz倍音ボディ）
    const sub = ctx.createOscillator();
    const punch = ctx.createOscillator();
    const punchTrim = ctx.createGain();
    const subEnv = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(84 * jitter, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.21);

    punch.type = 'triangle';
    punch.frequency.setValueAtTime(162 * jitter, now);
    punch.frequency.exponentialRampToValueAtTime(52, now + 0.12);
    punchTrim.gain.value = 0.44;

    subEnv.gain.setValueAtTime(EPS_GAIN, now);
    subEnv.gain.linearRampToValueAtTime(0.52 * gainScale, now + 0.009);
    subEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.26);

    sub.connect(subEnv);
    punch.connect(punchTrim);
    punchTrim.connect(subEnv);
    subEnv.connect(this.seBus);

    // 層2: 鉄足メタリック床衝撃（バンドパスピンクノイズ）
    const thud = ctx.createBufferSource();
    thud.buffer = this.sharedBuffers.pinkNoise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(580 * jitter, now);
    lp.frequency.exponentialRampToValueAtTime(115, now + 0.16);
    const thudEnv = ctx.createGain();
    thudEnv.gain.setValueAtTime(EPS_GAIN, now);
    thudEnv.gain.linearRampToValueAtTime(0.34 * gainScale, now + 0.005);
    thudEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.18);

    thud.connect(lp);
    lp.connect(thudEnv);
    thudEnv.connect(this.seBus);

    // 層3: 油圧アクチュエータ／金属サーボ圧縮音（高域短スチーム）
    const hydro = ctx.createBufferSource();
    hydro.buffer = this.sharedBuffers.whiteNoise;
    const hydroBp = ctx.createBiquadFilter();
    hydroBp.type = 'bandpass';
    hydroBp.frequency.setValueAtTime(2150 * jitter, now);
    hydroBp.frequency.exponentialRampToValueAtTime(860 * jitter, now + 0.09);
    hydroBp.Q.value = 3.1;
    const hydroEnv = ctx.createGain();
    hydroEnv.gain.setValueAtTime(EPS_GAIN, now);
    hydroEnv.gain.linearRampToValueAtTime(0.14 * gainScale, now + 0.012);
    hydroEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.105);

    hydro.connect(hydroBp);
    hydroBp.connect(hydroEnv);
    hydroEnv.connect(this.seBus);

    sub.start(now);
    punch.start(now);
    thud.start(now, Math.random() * 0.65, 0.2);
    hydro.start(now, Math.random() * 0.75, 0.12);
    sub.stop(now + 0.28);
    punch.stop(now + 0.16);

    this.registerVoice(
      'se',
      5,
      [sub, punch, thud, hydro],
      [punchTrim, subEnv, lp, thudEnv, hydroBp, hydroEnv],
      sub,
    );
  }

  /** 16. ウォーカーツイン砲撃／ドローンエネルギー弾 重厚発射音（サチュレーション＋砲身キック） */
  private playSeEnemyPlasmaFire(
    ctx: AudioContext,
    now: number,
    heavy: boolean,
  ): void {
    if (!this.seBus || !this.seWetSend || !this.sharedBuffers) return;
    const jitter = 0.96 + Math.random() * 0.08;

    // 層1: 砲身電磁放電バースト（ピンクノイズ＋ノコギリ波 → WaveShaper 飽和 → フィルター掃引）
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime((heavy ? 380 : 620) * jitter, now);
    osc.frequency.exponentialRampToValueAtTime((heavy ? 88 : 165) * jitter, now + 0.17);

    const burstNoise = ctx.createBufferSource();
    burstNoise.buffer = this.sharedBuffers.pinkNoise;
    const noiseTrim = ctx.createGain();
    noiseTrim.gain.value = heavy ? 0.85 : 0.55;

    const shaper = createSafeShaper(ctx, this.sharedBuffers.softSatCurve);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 3100 : 3800, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 320 : 480, now + 0.19);
    filter.Q.value = 2.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS_GAIN, now);
    env.gain.linearRampToValueAtTime(heavy ? 0.42 : 0.28, now + 0.005);
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, now + (heavy ? 0.23 : 0.17));

    osc.connect(shaper);
    burstNoise.connect(noiseTrim);
    noiseTrim.connect(shaper);
    shaper.connect(filter);
    filter.connect(env);
    env.connect(this.seBus);
    env.connect(this.seWetSend);

    // 層2: 砲撃サブキック（150Hz→38Hz）
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime((heavy ? 148 : 195) * jitter, now);
    sub.frequency.exponentialRampToValueAtTime(heavy ? 38 : 68, now + 0.16);
    const subEnv = ctx.createGain();
    subEnv.gain.setValueAtTime(EPS_GAIN, now);
    subEnv.gain.linearRampToValueAtTime(heavy ? 0.44 : 0.24, now + 0.004);
    subEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + (heavy ? 0.22 : 0.15));

    sub.connect(subEnv);
    subEnv.connect(this.seBus);

    const stopAt = now + (heavy ? 0.25 : 0.19);
    osc.start(now);
    sub.start(now);
    burstNoise.start(now, Math.random() * 0.6, heavy ? 0.24 : 0.18);
    osc.stop(stopAt);
    sub.stop(stopAt);

    this.registerVoice(
      'se',
      7,
      [osc, sub, burstNoise],
      [noiseTrim, shaper, filter, env, subEnv],
      osc,
    );
  }

  /**
   * 17. 敵砲弾の床・壁着弾爆発音（「ドカン！」距離減衰付き）:
   *  - 紙一重で避けた横で着弾炸裂する臨場感を iPad スピーカーでも迫力満点に再現
   */
  private playSeEnemyProjectileImpact(
    ctx: AudioContext,
    now: number,
    distanceM: number,
    heavy: boolean,
  ): void {
    if (!this.seBus || !this.seWetSend || !this.sharedBuffers) return;
    const dist = Number.isFinite(distanceM) ? Math.max(0, distanceM) : 12;
    const maxAudibleDist = heavy ? 30 : 22;
    if (dist > maxAudibleDist) return;

    const atten = clamp(1 - dist / maxAudibleDist, 0.18, 1.0);
    const gainScale = Math.pow(atten, 1.35) * (heavy ? 1.0 : 0.65);
    const jitter = 0.94 + Math.random() * 0.12;
    const dur = heavy ? 0.64 : 0.38;

    // 層1: 衝撃着弾クラック（床・壁への直撃アタック）
    const crack = ctx.createBufferSource();
    crack.buffer = this.sharedBuffers.whiteNoise;
    const crackBp = ctx.createBiquadFilter();
    crackBp.type = 'bandpass';
    crackBp.frequency.setValueAtTime((heavy ? 2400 : 3200) * jitter, now);
    crackBp.frequency.exponentialRampToValueAtTime(520, now + 0.085);
    crackBp.Q.value = 1.6;
    const crackEnv = ctx.createGain();
    crackEnv.gain.setValueAtTime(EPS_GAIN, now);
    crackEnv.gain.linearRampToValueAtTime(0.38 * gainScale, now + 0.002);
    crackEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.095);

    crack.connect(crackBp);
    crackBp.connect(crackEnv);
    crackEnv.connect(this.seBus);

    // 層2: 「ドカン！」サチュレーション爆風（ピンクノイズ → WaveShaper → ローパス掃引）
    const blast = ctx.createBufferSource();
    blast.buffer = this.sharedBuffers.pinkNoise;
    const blastDrive = ctx.createGain();
    blastDrive.gain.value = heavy ? 2.1 : 1.5;
    const blastShaper = createSafeShaper(ctx, this.sharedBuffers.heavySatCurve);
    const blastLpf = ctx.createBiquadFilter();
    blastLpf.type = 'lowpass';
    blastLpf.frequency.setValueAtTime((heavy ? 2200 : 2600) * jitter, now);
    blastLpf.frequency.exponentialRampToValueAtTime(140, now + dur * 0.85);
    blastLpf.Q.value = 1.3;
    const blastEnv = ctx.createGain();
    blastEnv.gain.setValueAtTime(EPS_GAIN, now);
    blastEnv.gain.linearRampToValueAtTime(0.48 * gainScale, now + 0.006);
    blastEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + dur);

    blast.connect(blastDrive);
    blastDrive.connect(blastShaper);
    blastShaper.connect(blastLpf);
    blastLpf.connect(blastEnv);
    blastEnv.connect(this.seBus);
    blastEnv.connect(this.seWetSend);

    // 層3: 重低音着弾サブドロップ（72Hz→24Hz + iPad用 144Hz→48Hz ボディ）
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime((heavy ? 72 : 95) * jitter, now);
    sub.frequency.exponentialRampToValueAtTime(heavy ? 24 : 36, now + dur * 0.72);

    const mid = ctx.createOscillator();
    mid.type = 'triangle';
    mid.frequency.setValueAtTime((heavy ? 152 : 190) * jitter, now);
    mid.frequency.exponentialRampToValueAtTime(46, now + dur * 0.45);
    const midTrim = ctx.createGain();
    midTrim.gain.value = 0.48;

    const subEnv = ctx.createGain();
    subEnv.gain.setValueAtTime(EPS_GAIN, now);
    subEnv.gain.linearRampToValueAtTime(0.50 * gainScale, now + 0.005);
    subEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + dur * 0.86);

    sub.connect(subEnv);
    mid.connect(midTrim);
    midTrim.connect(subEnv);
    subEnv.connect(this.seBus);

    crack.start(now, Math.random() * 0.7, 0.11);
    blast.start(now, Math.random() * 0.3, dur + 0.02);
    sub.start(now);
    mid.start(now);
    sub.stop(now + dur + 0.03);
    mid.stop(now + dur * 0.65);

    this.registerVoice(
      'se',
      8,
      [crack, blast, sub, mid],
      [
        crackBp,
        crackEnv,
        blastDrive,
        blastShaper,
        blastLpf,
        blastEnv,
        midTrim,
        subEnv,
      ],
      sub,
    );
  }

  /**
   * PR #7: ストーリー導入シアター専用 緊迫シンセ BGM（重低音8分パルスベース＋不穏マイナーパッド＋高音レーダーパルス）
   */
  private scheduleStoryTensionStep(
    ctx: AudioContext,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    if (!this.bgmBus || !this.bgmReverbSend) return;

    const barIdx = Math.floor(step / 16) % STORY_TENSION_TOTAL_BARS;
    const stepInBar = step % 16;
    const bar = STORY_TENSION_BARS[barIdx];

    // 1. 不穏なマイナーテンションパッド（小節頭・ゆっくり立ち上がり残響バスへ）
    if (stepInBar === 0) {
      const padDur = stepDur * 16.5;
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(520, time);
      padFilter.frequency.linearRampToValueAtTime(740, time + padDur * 0.55);
      padFilter.frequency.linearRampToValueAtTime(480, time + padDur);
      padFilter.Q.value = 1.2;

      const padEnv = ctx.createGain();
      padEnv.gain.setValueAtTime(EPS_GAIN, time);
      padEnv.gain.linearRampToValueAtTime(0.095, time + 0.35);
      padEnv.gain.setValueAtTime(0.09, time + padDur * 0.72);
      padEnv.gain.linearRampToValueAtTime(EPS_GAIN, time + padDur);

      const sources: AudioScheduledSourceNode[] = [];
      const nodes: AudioNode[] = [padFilter, padEnv];
      for (let i = 0; i < bar.padMidis.length; i += 1) {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(bar.padMidis[i]), time);
        osc.detune.setValueAtTime((i - 1) * 7, time);
        const trim = ctx.createGain();
        trim.gain.value = i === 0 ? 0.52 : 0.24;
        osc.connect(trim);
        trim.connect(padFilter);
        osc.start(time);
        osc.stop(time + padDur + 0.04);
        sources.push(osc);
        nodes.push(trim);
      }
      padFilter.connect(padEnv);
      padEnv.connect(this.bgmBus);
      padEnv.connect(this.bgmReverbSend);
      this.registerVoice('bgm', 3, sources, nodes, sources[0]);
    }

    // 2. 重低音 8 分パルスベース（偶数16分ステップ）
    if (stepInBar % 2 === 0) {
      const bassDur = stepDur * 1.65;
      const accent = stepInBar % 4 === 0 ? 1.0 : 0.72;
      const bassOsc = ctx.createOscillator();
      bassOsc.type = 'sawtooth';
      bassOsc.frequency.setValueAtTime(midiToFreq(bar.bassMidi), time);

      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(midiToFreq(bar.bassMidi), time);

      const subTrim = ctx.createGain();
      subTrim.gain.value = 0.62;

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(140, time);
      lpf.frequency.exponentialRampToValueAtTime(420 * accent, time + 0.014);
      lpf.frequency.exponentialRampToValueAtTime(125, time + bassDur);
      lpf.Q.value = 2.8;

      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS_GAIN, time);
      env.gain.linearRampToValueAtTime(0.22 * accent, time + 0.008);
      env.gain.exponentialRampToValueAtTime(EPS_GAIN, time + bassDur);

      bassOsc.connect(lpf);
      subOsc.connect(subTrim);
      subTrim.connect(lpf);
      lpf.connect(env);
      env.connect(this.bgmBus);

      bassOsc.start(time);
      subOsc.start(time);
      bassOsc.stop(time + bassDur + 0.03);
      subOsc.stop(time + bassDur + 0.03);

      this.registerVoice(
        'bgm',
        4,
        [bassOsc, subOsc],
        [subTrim, lpf, env],
        bassOsc,
      );
    }

    // 3. 軽い高音レーダーパルス（緊張感のある探索ソナー）
    if (stepInBar === 4 || stepInBar === 10 || stepInBar === 14) {
      const pingDur = 0.16;
      const offsetSemi = stepInBar === 14 ? 3 : stepInBar === 10 ? -2 : 0;
      const ping = ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(
        midiToFreq(bar.radarMidi + offsetSemi),
        time,
      );

      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS_GAIN, time);
      env.gain.linearRampToValueAtTime(
        stepInBar === 4 ? 0.055 : 0.04,
        time + 0.006,
      );
      env.gain.exponentialRampToValueAtTime(EPS_GAIN, time + pingDur);

      const pan = createSafePanner(
        ctx,
        stepInBar === 4 ? -0.35 : stepInBar === 10 ? 0.35 : 0.0,
      );

      ping.connect(env);
      env.connect(pan);
      pan.connect(this.bgmReverbSend);
      pan.connect(this.bgmBus);

      ping.start(time);
      ping.stop(time + pingDur + 0.02);

      this.registerVoice('bgm', 2, [ping], [env, pan], ping);
    }
  }

  /**
   * PR #7: フルダイブ突入 低音→高音 サイバースイープ音（`vr_warp.mp3` に重ねて空間ダイブ感を強化）
   */
  private playSeDiveWarpSweep(
    ctx: AudioContext,
    now: number,
    isFull: boolean,
  ): void {
    if (!this.seBus || !this.seWetSend) return;
    const dur = isFull ? 1.45 : 0.35;
    const gainScale = isFull ? 1.0 : 0.82;

    const sweep = ctx.createOscillator();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(110, now);
    sweep.frequency.exponentialRampToValueAtTime(1480, now + dur);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(62, now);
    sub.frequency.exponentialRampToValueAtTime(220, now + dur);

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(240, now);
    lpf.frequency.exponentialRampToValueAtTime(4200, now + dur);
    lpf.Q.value = 3.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS_GAIN, now);
    env.gain.linearRampToValueAtTime(0.16 * gainScale, now + dur * 0.65);
    env.gain.exponentialRampToValueAtTime(EPS_GAIN, now + dur + 0.09);

    const subTrim = ctx.createGain();
    subTrim.gain.value = 0.7;

    sweep.connect(lpf);
    sub.connect(subTrim);
    subTrim.connect(lpf);
    lpf.connect(env);
    env.connect(this.seBus);
    env.connect(this.seWetSend);

    // 同期100%閃光ピーク時の明るいハーモニックチャイム
    const chime = ctx.createOscillator();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(1046.5, now + dur * 0.82);
    chime.frequency.exponentialRampToValueAtTime(2093.0, now + dur + 0.14);
    const chimeEnv = ctx.createGain();
    chimeEnv.gain.setValueAtTime(EPS_GAIN, now);
    chimeEnv.gain.setValueAtTime(EPS_GAIN, now + dur * 0.8);
    chimeEnv.gain.linearRampToValueAtTime(0.11 * gainScale, now + dur);
    chimeEnv.gain.exponentialRampToValueAtTime(EPS_GAIN, now + dur + 0.24);
    chime.connect(chimeEnv);
    chimeEnv.connect(this.seWetSend);
    chimeEnv.connect(this.seBus);

    sweep.start(now);
    sub.start(now);
    chime.start(now);
    sweep.stop(now + dur + 0.11);
    sub.stop(now + dur + 0.11);
    chime.stop(now + dur + 0.26);

    this.registerVoice(
      'se',
      11,
      [sweep, sub, chime],
      [lpf, subTrim, env, chimeEnv],
      chime,
    );
  }

  /**
   * PR #7: カッチョ助言バブル用の軽い着信ピコ音（耳障りでない短い 2 音チャイム）
   */
  private playSeKacchoChime(ctx: AudioContext, now: number): void {
    if (!this.seBus || !this.seWetSend) return;

    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const e1 = ctx.createGain();
    const e2 = ctx.createGain();

    o1.type = 'sine';
    o1.frequency.setValueAtTime(1318.5, now); // E6
    e1.gain.setValueAtTime(EPS_GAIN, now);
    e1.gain.linearRampToValueAtTime(0.075, now + 0.004);
    e1.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.075);

    o2.type = 'sine';
    o2.frequency.setValueAtTime(1975.5, now + 0.055); // B6
    e2.gain.setValueAtTime(EPS_GAIN, now);
    e2.gain.setValueAtTime(EPS_GAIN, now + 0.055);
    e2.gain.linearRampToValueAtTime(0.085, now + 0.06);
    e2.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.165);

    o1.connect(e1);
    o2.connect(e2);
    e1.connect(this.seBus);
    e2.connect(this.seBus);
    e2.connect(this.seWetSend);

    o1.start(now);
    o2.start(now + 0.055);
    o1.stop(now + 0.085);
    o2.stop(now + 0.18);

    this.registerVoice('se', 6, [o1, o2], [e1, e2], o2);
  }
}

export function createVrCombatAudioEngine(
  host: VrCombatAudioHost,
): IVrCombatAudioEngine {
  return new VrCombatAudioEngine(host);
}
