/**
 * PHASE 5-UI1: ゲーム設定（画質・オーディオ・カメラ感度）の独立永続化モジュール。
 * 既存セーブデータ（my3dgame.save.v1）とは完全分離したキー（my3dgame.settings.v1）に保存し、
 * セーブ初期化（NEW GAME）でもユーザー設定を維持する。
 */

export const GAME_SETTINGS_STORAGE_KEY = 'my3dgame.settings.v1';
export const GAME_SETTINGS_VERSION = 1 as const;

export type QualityPreset = 'low' | 'standard' | 'high';
export type CameraSensitivityPreset = 'low' | 'standard' | 'high';

export interface GameSettingsV1 {
  version: typeof GAME_SETTINGS_VERSION;
  qualityPreset: QualityPreset;
  /** マスター音量 (0..100 の整数) */
  masterVolume: number;
  /** ミュート状態 */
  muted: boolean;
  /** カメラ視点感度 */
  cameraSensitivity: CameraSensitivityPreset;
  /** PHASE 5-KONBINI3b: コンビニレジ・券売機などの「けいさんモード（お金の計算練習）」ON/OFF */
  paymentPracticeMode: boolean;
}

export interface QualityPresetSpec {
  id: QualityPreset;
  labelJa: string;
  descriptionJa: string;
  defaultDpr: number;
  minDpr: number;
  maxDpr: number;
}

/**
 * M1 iPad Air (8GB / 60FPS基準) の画質プリセット定義。
 * 全プリセットでリアルタイム影（castShadow）の追加は一切行わない。
 */
export const QUALITY_PRESET_SPECS: Record<QualityPreset, QualityPresetSpec> = {
  low: {
    id: 'low',
    labelJa: '軽量',
    descriptionJa: '発熱・電池消費を抑えた省負荷モード（DPR 0.65〜0.85）',
    defaultDpr: 0.75,
    minDpr: 0.65,
    maxDpr: 0.85,
  },
  standard: {
    id: 'standard',
    labelJa: '標準',
    descriptionJa: 'iPad Air 60FPS 最適化基準（DPR 0.75〜1.25・推奨）',
    defaultDpr: 1.0,
    minDpr: 0.75,
    maxDpr: 1.25,
  },
  high: {
    id: 'high',
    labelJa: '高品質',
    descriptionJa: '高精細表示を優先（DPR 0.90〜1.50・負荷時は自動調整）',
    defaultDpr: 1.2,
    minDpr: 0.9,
    maxDpr: 1.5,
  },
};

export interface CameraSensitivitySpec {
  id: CameraSensitivityPreset;
  labelJa: string;
  multiplier: number;
}

export const CAMERA_SENSITIVITY_SPECS: Record<
  CameraSensitivityPreset,
  CameraSensitivitySpec
> = {
  low: {
    id: 'low',
    labelJa: '低',
    multiplier: 0.65,
  },
  standard: {
    id: 'standard',
    labelJa: '標準',
    multiplier: 1.0,
  },
  high: {
    id: 'high',
    labelJa: '高',
    multiplier: 1.45,
  },
};

const VALID_QUALITY_PRESETS = new Set<string>(['low', 'standard', 'high']);
const VALID_CAMERA_SENSITIVITIES = new Set<string>(['low', 'standard', 'high']);

export function createDefaultSettings(): GameSettingsV1 {
  return {
    version: GAME_SETTINGS_VERSION,
    qualityPreset: 'standard',
    masterVolume: 100,
    muted: false,
    cameraSensitivity: 'standard',
    paymentPracticeMode: false,
  };
}

export function clampMasterVolume(value: unknown, fallback = 100): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * 未知の入力オブジェクトを安全に検証・正規化して GameSettingsV1 へ変換する。
 * 破損データや欠損フィールドがあっても例外を投げずデフォルト値へフォールバックする。
 */
export function sanitizeSettings(raw: unknown): GameSettingsV1 {
  const defaults = createDefaultSettings();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const qualityPreset: QualityPreset =
    typeof obj.qualityPreset === 'string' &&
    VALID_QUALITY_PRESETS.has(obj.qualityPreset)
      ? (obj.qualityPreset as QualityPreset)
      : defaults.qualityPreset;

  const masterVolume = clampMasterVolume(obj.masterVolume, defaults.masterVolume);
  const muted = typeof obj.muted === 'boolean' ? obj.muted : defaults.muted;

  const cameraSensitivity: CameraSensitivityPreset =
    typeof obj.cameraSensitivity === 'string' &&
    VALID_CAMERA_SENSITIVITIES.has(obj.cameraSensitivity)
      ? (obj.cameraSensitivity as CameraSensitivityPreset)
      : defaults.cameraSensitivity;

  const paymentPracticeMode =
    typeof obj.paymentPracticeMode === 'boolean'
      ? obj.paymentPracticeMode
      : defaults.paymentPracticeMode;

  return {
    version: GAME_SETTINGS_VERSION,
    qualityPreset,
    masterVolume,
    muted,
    cameraSensitivity,
    paymentPracticeMode,
  };
}

export function loadGameSettings(): GameSettingsV1 {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultSettings();
    }
    const rawText = window.localStorage.getItem(GAME_SETTINGS_STORAGE_KEY);
    if (!rawText) {
      return createDefaultSettings();
    }
    const parsed: unknown = JSON.parse(rawText);
    return sanitizeSettings(parsed);
  } catch {
    return createDefaultSettings();
  }
}

export function saveGameSettings(settings: GameSettingsV1): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const normalized = sanitizeSettings(settings);
    window.localStorage.setItem(
      GAME_SETTINGS_STORAGE_KEY,
      JSON.stringify(normalized),
    );
    return true;
  } catch {
    return false;
  }
}
