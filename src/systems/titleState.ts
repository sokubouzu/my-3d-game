import {
  MAX_GARAGE_SLOTS,
  formatSaveTimestamp,
  type GameSaveDataV1,
} from './saveSystem';
import { computeCityRank } from '../gameplay/missionLoopSystem';
import type { TimeOfDayMode } from '../world/timeOfDay';
import type { WeatherMode } from '../world/weather';

/**
 * PHASE 5-UI1: アプリ全体の画面モード（タイトル／プレイ中／ポーズ）
 */
export type AppScreenMode = 'title' | 'playing' | 'paused';

export type ScreenTransitionAction =
  | 'continue_game'
  | 'new_game'
  | 'open_pause'
  | 'resume_game'
  | 'return_to_title';

export interface TitleSaveSummary {
  hasSave: boolean;
  updatedAtLabel: string;
  walletBalance: number;
  cityRankLevel: number;
  cityRankTitle: string;
  garageStoredCount: number;
  maxGarageSlots: number;
  coinTotalCollected: number;
  timeOfDay: TimeOfDayMode;
  weather: WeatherMode;
}

export function createEmptyTitleSaveSummary(): TitleSaveSummary {
  const baseRank = computeCityRank(0, 0);
  return {
    hasSave: false,
    updatedAtLabel: '未セーブ',
    walletBalance: 1000,
    cityRankLevel: baseRank.current.level,
    cityRankTitle: baseRank.current.title,
    garageStoredCount: 0,
    maxGarageSlots: MAX_GARAGE_SLOTS,
    coinTotalCollected: 0,
    timeOfDay: 'day',
    weather: 'sunny',
  };
}

/**
 * 既存セーブ（my3dgame.save.v1、旧 5-HOME1 の progression 未定義データ含む）から
 * タイトル画面の「つづきから」概要表示用データを安全に抽出する。
 */
export function extractTitleSaveSummary(
  save: GameSaveDataV1 | null,
): TitleSaveSummary {
  if (!save) {
    return createEmptyTitleSaveSummary();
  }

  let garageStoredCount = 0;
  for (let i = 0; i < save.garage.slots.length; i += 1) {
    if (save.garage.slots[i] !== null) {
      garageStoredCount += 1;
    }
  }

  const prog = save.progression;
  const walletBalance = prog ? prog.walletBalance : 1000;
  const totalClears = prog
    ? prog.deliveryClears + prog.busClears + prog.timeAttackClears
    : 0;
  const totalEarnedYen = prog ? prog.totalEarnedYen : 0;
  const rankInfo = computeCityRank(totalClears, totalEarnedYen);

  return {
    hasSave: true,
    updatedAtLabel: formatSaveTimestamp(save.updatedAtIso),
    walletBalance,
    cityRankLevel: rankInfo.current.level,
    cityRankTitle: rankInfo.current.title,
    garageStoredCount,
    maxGarageSlots: MAX_GARAGE_SLOTS,
    coinTotalCollected: save.coinSummary?.totalCollected ?? 0,
    timeOfDay: save.timeOfDay,
    weather: save.weather,
  };
}

/**
 * 画面モードの純粋状態遷移関数（ユニットテスト検証用および制御の一貫性保証）。
 */
export function transitionAppScreenMode(
  current: AppScreenMode,
  action: ScreenTransitionAction,
): AppScreenMode {
  switch (action) {
    case 'continue_game':
    case 'new_game':
      return 'playing';
    case 'open_pause':
      return current === 'playing' ? 'paused' : current;
    case 'resume_game':
      return current === 'paused' ? 'playing' : current;
    case 'return_to_title':
      return 'title';
    default:
      return current;
  }
}
