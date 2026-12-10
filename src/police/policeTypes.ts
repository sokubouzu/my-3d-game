import type { TrafficObstacle } from '../traffic/trafficVehicle';

export type WantedLevel = 0 | 1 | 2 | 3;

/**
 * PHASE 5-C1 警察追跡ステートマシン。
 * - clear: 通常（★0）
 * - chasing: 🚨 追跡中（視認中・接近中）
 * - searching: 🔍 捜索中（視線切れ・逃げ切りカウントダウン中）
 * - arresting: ⚠️ 確保進行中（至近距離かつ低速・約3秒継続で確保）
 * - arrested: 🚔 確保成立（PHASE 5-C1 は仮通知＋罰金精算＋撤収 / PHASE 5-C2 は連行シネマティック演出を差し込み可能）
 */
export type PolicePursuitPhase =
  | 'clear'
  | 'chasing'
  | 'searching'
  | 'arresting'
  | 'arrested';

export type PoliceOffenseKind =
  | 'pedestrian_hit'
  | 'traffic_crash'
  | 'police_collision'
  | 'konbini_shoplifting';

/** リポジトリ内既存の街区配置済みパトカー GLB（ジオメトリ・マテリアルを cityBuilder と共有） */
export const POLICE_CRUISER_GLB_URL =
  './assets/vehicles/thunderbolt_96_interceptor_-_low_poly_model.glb';
export const POLICE_CRUISER_ASSET_PATH =
  'public/assets/vehicles/thunderbolt_96_interceptor_-_low_poly_model.glb';

export const WANTED_LEVEL_LABELS: Record<WantedLevel, string> = {
  0: '通常',
  1: '警戒',
  2: '追跡',
  3: '厳重追跡',
};

/** 手配レベル別の逮捕罰金額 */
export const WANTED_FINE_BY_LEVEL: Record<WantedLevel, number> = {
  0: 0,
  1: 500,
  2: 1500,
  3: 3000,
};

/** 視線が切れてから手配解除（逃走成功）までの捜索時間（秒） */
export const POLICE_SEARCH_DURATION_SEC = 18.0;

/** パトカー至近距離＆低速維持で確保成立となるまでの時間（秒） */
export const POLICE_ARREST_DURATION_SEC = 3.0;

/**
 * PHASE 5-C2（連行シネマティック演出）接続用の逮捕コンテキスト。
 * 確保成立時にパトカー・プレイヤー・車両・罰金精算結果をまとめて引き渡す。
 */
export interface PoliceArrestContext {
  wantedLevel: WantedLevel;
  arrestingCruiserId: string;
  cruiserPosition: { x: number; y: number; z: number };
  cruiserYaw: number;
  playerPosition: { x: number; y: number; z: number };
  wasDriving: boolean;
  vehicleId: string | null;
  fineAmount: number;
  paidAmount: number;
  remainingBalance: number;
  wasShortfall: boolean;
  timestampMs: number;
}

/**
 * PHASE 5-C2 連行シネマティック演出用ハンドラフック。
 * - `'handled'` を返した場合、PoliceSystem は `'arrested'` 状態を維持し、
 *   演出完了後に呼び出し側が `completeArrestResolution()` を呼ぶまでパトカー撤収を待機する。
 * - `'default'` を返した場合（または未登録時）は PHASE 5-C1 既定の仮通知＋即座の撤収を実行する。
 */
export type PoliceArrestSequenceHandler = (
  context: PoliceArrestContext,
) => 'handled' | 'default';

export type PoliceLifecycleEvent =
  | {
      type: 'wanted_up';
      level: WantedLevel;
      offense: PoliceOffenseKind;
      reinforcementsSpawned: boolean;
    }
  | {
      type: 'phase_changed';
      from: PolicePursuitPhase;
      to: PolicePursuitPhase;
      wantedLevel: WantedLevel;
    }
  | {
      type: 'escaped';
      previousLevel: WantedLevel;
    }
  | {
      type: 'arrested';
      context: PoliceArrestContext;
      handledBySequence: boolean;
    };

export interface PoliceStatusSnapshot {
  wantedLevel: WantedLevel;
  wantedLabel: string;
  phase: PolicePursuitPhase;
  searchRemainingSec: number;
  searchDurationSec: number;
  arrestProgress01: number;
  arrestRemainingSec: number;
  activeCruiserCount: number;
  templateReady: boolean;
  lastArrestContext: PoliceArrestContext | null;
}

export interface PoliceAudioSnapshot {
  sirenActive: boolean;
  nearestDistanceMeters: number;
  urgency01: number;
  closingSpeedMs: number;
  activeCruiserCount: number;
}

export interface PolicePursuitUpdateInput {
  dt: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerSpeedMs: number;
  playerYaw: number;
  isDriving: boolean;
  activeVehicleId: string | null;
  otherObstacles: readonly TrafficObstacle[];
}

/**
 * PHASE 5-C2: 逮捕・パトカー連行シネマティックの進行フェーズ。
 * - inactive: 通常プレイ中
 * - pullover: ① 確保・パトカー横付け停車＆強制降車 (0.0〜1.5s)
 * - escort: ② 警官による連行〜パトカー後部座席へ乗車 (1.5〜4.5s)
 * - departure: ③ ドア閉鎖音・赤色灯＆サイレン連行発進 (4.5〜6.5s)
 * - result: ④ 暗転・罰金リザルト画面表示 (6.5s〜、タップ/キーで続行または自動復帰)
 * - recovering: 安全歩道へ復帰＆フェードイン (約0.45s)
 */
export type ArrestCinematicStage =
  | 'inactive'
  | 'pullover'
  | 'escort'
  | 'departure'
  | 'result'
  | 'recovering';

export interface ArrestCinematicStatusSnapshot {
  active: boolean;
  stage: ArrestCinematicStage;
  elapsedSec: number;
  letterbox01: number;
  fadeBlack01: number;
  showResult: boolean;
  canSkipResult: boolean;
  resultAutoContinueSec: number;
  context: PoliceArrestContext | null;
}

