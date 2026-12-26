import {
  VEHICLE_ENGINE_AUDIO_PROFILES,
  type VehicleAudioProfile,
} from '../vehicle/vehicleConfig';
import {
  computeIslandAmbientMix,
  type IslandAmbientMix,
} from '../gameplay/islandTreasureLogic';
import type { TimeOfDayMode } from '../world/timeOfDay';

export type { VehicleAudioProfile };

export interface VehicleAudioFrame {
  isDriving: boolean;
  speedKmh: number;
  maxSpeedKmh: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  isReversing: boolean;
  profile: VehicleAudioProfile;
}

export interface SoundStateSnapshot {
  muted: boolean;
  unlocked: boolean;
}

type AudioContextCtor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

const MASTER_GAIN_LEVEL = 1.0;

// PHASE 5-Fix1: カスタムバイク用 5速ギア速度テーブル（1始まり: index 1..5）
const BIKE_GEAR_MIN_KMH = [0, 0, 22, 46, 72, 98] as const;
const BIKE_GEAR_MAX_KMH = [0, 34, 62, 90, 118, 148] as const;
const BIKE_GEAR_UPSHIFT_KMH = [0, 31, 58, 86, 113, 999] as const;
const BIKE_GEAR_DOWNSHIFT_KMH = [0, -1, 21, 44, 69, 94] as const;

/**
 * 作業ID 3-D / 5-Fix1: iPadOS Safari 対応・外部音声ファイル不要の手続き型 Web Audio エンジン。
 *
 * - エンジン音・カスタムバイク専用 V ツイン排気＆風切り音・走行音・スキッド音・街の環境音は
 *   初期化時に1回だけ常設ノードグラフを構築し、毎フレームは setTargetAtTime による
 *   パラメータ更新のみを行う（M1 iPad Air 60FPS 維持）。
 * - iPadOS Safari の音声制限解除のため、ユーザー操作の同期コールバック内で
 *   AudioContext 生成・resume()・短い確認チャイム音の oscillator.start() を一括実行し、
 *   ctx.state === 'running' になるまで再試行する。
 * - iPad 内蔵スピーカーは 80Hz 以下の超低音が聞こえにくいため、中音域（150Hz〜1200Hz）の
 *   倍音バランスとマスターゲイン＋軽量コンプレッサーを最適化している。
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // 共有ノイズバッファ（初期化時に1回のみ生成）
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  // 1. 街の環境音（常設）
  private ambientLfo: OscillatorNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;

  // 2. 四輪車両エンジン音＆ロードノイズ（常設）
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineHarmonicOsc: OscillatorNode | null = null;
  private engineOsc1Mix: GainNode | null = null;
  private engineOsc2Mix: GainNode | null = null;
  private engineHarmonicMix: GainNode | null = null;
  private engineHighpass: BiquadFilterNode | null = null;
  private engineMidBoost: BiquadFilterNode | null = null;
  private enginePulseLfo: OscillatorNode | null = null;
  private enginePulseGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private currentEngineProfile: VehicleAudioProfile | null = null;

  // 2a-bike. PHASE 5-Fix1: カスタムバイク専用 45° Vツイン排気＆オープンエア風切り音（常設）
  private bikePulseSource: AudioBufferSourceNode | null = null;
  private bikePulseGain: GainNode | null = null;
  private bikeGrowlOsc1: OscillatorNode | null = null;
  private bikeGrowlOsc2: OscillatorNode | null = null;
  private bikeGrowlGain: GainNode | null = null;
  private bikeLopeLfo: OscillatorNode | null = null;
  private bikeLopeGain: GainNode | null = null;
  private bikeDriveGain: GainNode | null = null;
  private bikeMufflerFilter: BiquadFilterNode | null = null;
  private bikeMasterGain: GainNode | null = null;
  private bikeWindSource: AudioBufferSourceNode | null = null;
  private bikeWindBandpass: BiquadFilterNode | null = null;
  private bikeWindGain: GainNode | null = null;
  private bikeGear = 1;
  private bikeRpmNorm = 0;
  private bikeShiftDipRemaining = 0;
  private bikeDecelBurble = 0;
  private bikePrevThrottle = 0;
  private bikeLastUpdateTime = -1;

  private roadSource: AudioBufferSourceNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;

  // 3. タイヤスキッド音（常設）
  private skidSource: AudioBufferSourceNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;

  // 4. 5-A / 5-WTH1: 雨音（小雨・本降り連続制御＋高域耳障り除去＋自然うねり＋車内こもりフィルタ）
  private rainActive = false;
  private rainIntensity = 0;
  private rainInsideVehicle = false;
  private rainLastAppliedIntensity = -1;
  private rainBodyHighpass: BiquadFilterNode | null = null;
  private rainBodyLowpass: BiquadFilterNode | null = null;
  private rainMasterLowpass: BiquadFilterNode | null = null;
  private rainHighShelf: BiquadFilterNode | null = null;
  private rainLfoDepth: GainNode | null = null;
  private rainPatterFilter: BiquadFilterNode | null = null;
  private rainPatterGain: GainNode | null = null;
  private rainMasterGain: GainNode | null = null;
  private rainLfo: OscillatorNode | null = null;
  private rainSwellLfo: OscillatorNode | null = null;
  private rainBodySource: AudioBufferSourceNode | null = null;
  private rainPatterSource: AudioBufferSourceNode | null = null;
  private rainStopTimerId: number | null = null;

  // 5. 5-C1: 警察パトカー・サイレン音バス（常設・距離減衰・ミュート連動・ゼロアロケーション）
  private sirenOsc1: OscillatorNode | null = null;
  private sirenOsc2: OscillatorNode | null = null;
  private sirenOsc2Gain: GainNode | null = null;
  private sirenHornFilter: BiquadFilterNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhaseSec = 0;

  // 6. 5-F1: 自転車専用チェーン駆動／フリーホイール空転チキチキ＆軽量タイヤ走行音バス（常設）
  private bicycleChainSource: AudioBufferSourceNode | null = null;
  private bicycleChainFilter: BiquadFilterNode | null = null;
  private bicycleChainGain: GainNode | null = null;
  private lastBellTimeMs = -1000;

  // 7. 5-F1: さくら中央公園・噴水の水音バス（常設・距離減衰・ゼロアロケーション）
  private fountainFlowSource: AudioBufferSourceNode | null = null;
  private fountainSplashSource: AudioBufferSourceNode | null = null;
  private fountainLfo: OscillatorNode | null = null;
  private fountainGain: GainNode | null = null;

  // 7b. 5-HOME3: 自宅水道・2Fレインシャワー常設水音バス（初期化時1回構築・ゼロアロケーション）
  private homeFaucetSource: AudioBufferSourceNode | null = null;
  private homeFaucetHissSource: AudioBufferSourceNode | null = null;
  private homeFaucetGain: GainNode | null = null;
  private homeShowerSource: AudioBufferSourceNode | null = null;
  private homeShowerMistSource: AudioBufferSourceNode | null = null;
  private homeShowerGain: GainNode | null = null;
  private lastShoeChangeTimeMs = -1000;
  private lastTvSwitchTimeMs = -1000;
  private lastFridgeDoorTimeMs = -1000;
  private lastToiletFlushTimeMs = -4000;
  private lastKonbiniChimeTimeMs = -4000;
  private lastHomeSeatTimeMs = -1000;
  private lastHomeShowerTimeMs = -2000;
  private lastOutfitChangeTimeMs = -1000;
  private lastFishingReelTickMs = -1000;
  private lastFishingDragWarnMs = -1000;

  // 8. 5-F2: 時間帯連動の鳥・夕暮れカラス・夜の虫の声環境音スケジューラ＆街歩きSEクールダウン
  private lastWildlifeTimeMode: TimeOfDayMode | null = null;
  private wildlifeEventTimerSec = 2.6;
  private lastDogBarkTimeMs = -1000;
  private lastPigeonFlushTimeMs = -1000;
  private lastHornTimeMs = -1000;

  // 状態管理
  private muted = false;
  private masterVolume01 = 1.0;
  private menuDuckMultiplier = 1.0;
  private unlocked = false;
  private unlockChimePlayed = false;
  private lastChimeTimeMs = -1000;
  private disposed = false;
  private silentUnlockBuffer: AudioBuffer | null = null;
  private onStateChange?: (state: SoundStateSnapshot) => void;

  // 足音・衝突・水はねクールダウン管理
  private footstepTimer = 0;
  private wasMovingOnFoot = false;
  private footstepAlternate = false;
  private lastImpactTimeMs = -1000;
  private lastPedestrianAlertTimeMs = -1000;
  private lastFootSplashTimeMs = -1000;
  private lastTireSplashTimeMs = -1000;

  // PHASE 6-TRAIN1b: 電車車内ビュー「ガタンゴトン」走行リズムタイマー
  private trainCabinPulseTimer = 0;
  // PHASE 6-BAYSIDE-OCEAN1: 竹芝港の波音・カモメ・遊覧船エンジン＆航行水音常設バス
  private oceanSurfSource: AudioBufferSourceNode | null = null;
  private oceanSurfLowpass: BiquadFilterNode | null = null;
  private oceanSurfLfo: OscillatorNode | null = null;
  private oceanSurfGain: GainNode | null = null;
  private cruiseEngineOsc1: OscillatorNode | null = null;
  private cruiseEngineOsc2: OscillatorNode | null = null;
  private cruiseEngineLfo: OscillatorNode | null = null;
  private cruiseEngineFilter: BiquadFilterNode | null = null;
  private cruiseEngineGain: GainNode | null = null;
  private cruiseWakeSource: AudioBufferSourceNode | null = null;
  private cruiseWakeFilter: BiquadFilterNode | null = null;
  private cruiseWakeGain: GainNode | null = null;
  private baySeagullTimerSec = 4.2;
  private lastDolphinSplashMs = -1000;
  private lastFireworkBurstMs = -1000;
  // PHASE 6-ISLAND1b: しおかぜじま専用環境音（波音＋海風＋ウミネコ）常設バス＆状態
  private islandSurfSource: AudioBufferSourceNode | null = null;
  private islandSurfLowpass: BiquadFilterNode | null = null;
  private islandSurfLfo: OscillatorNode | null = null;
  private islandSurfGain: GainNode | null = null;
  private islandWindSource: AudioBufferSourceNode | null = null;
  private islandWindBandpass: BiquadFilterNode | null = null;
  private islandWindLfo: OscillatorNode | null = null;
  private islandWindGain: GainNode | null = null;
  private islandGullTimerSec = 5.5;
  private readonly islandMixScratch: IslandAmbientMix = {
    surfWeight: 0,
    windWeight: 0,
    birdWeight: 0,
  };
  // PHASE 6-ISLAND2a: 水上バイク常設バス（速度・ブースト連動ジェットエンジン＋波切り水音）
  private watercraftEngOsc1: OscillatorNode | null = null;
  private watercraftEngOsc2: OscillatorNode | null = null;
  private watercraftEngFilter: BiquadFilterNode | null = null;
  private watercraftEngGain: GainNode | null = null;
  private watercraftSpraySource: AudioBufferSourceNode | null = null;
  private watercraftSprayFilter: BiquadFilterNode | null = null;
  private watercraftSprayGain: GainNode | null = null;

  // バックグラウンド遷移・AudioContext 状態監視・グローバル操作アンロックハンドラ
  private readonly handleVisibilityChange: () => void;
  private readonly handleContextStateChange: () => void;
  private readonly handleGlobalUserGesture: () => void;

  constructor(onStateChange?: (state: SoundStateSnapshot) => void) {
    this.onStateChange = onStateChange;

    this.handleContextStateChange = () => {
      this.syncUnlockedState();
    };

    // PHASE 5-QA: タブ非表示／復帰（iPadOS WebKit の 'suspended' / 'interrupted' 含む）時に
    // 確実に再アンロック待機状態（unlocked = false）へ戻し、次のタップで確実に音声が復帰するようにする
    this.handleVisibilityChange = () => {
      if (this.disposed) return;
      if (document.hidden) {
        this.stopIslandAmbientAudio();
        this.stopWatercraftAudio();
        if (this.unlocked) {
          this.unlocked = false;
          this.emitState();
        }
        if (this.ctx && (this.ctx.state as string) === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      } else {
        // タブ復帰時は必ず再アンロック待機状態へ戻し、次のユーザー操作（pointerdown / touchend /
        // touchstart / keydown）で同期 resume() ＋ 極小無音バッファ再生を確実に再実行させる
        if (this.unlocked) {
          this.unlocked = false;
          this.emitState();
        }
      }
    };

    // PHASE 5-QA: iPad Safari / Chrome WebKit 向け常設グローバルジェスチャーリスナー
    // ユーザー操作のたびに AudioContext.state !== 'running' ('suspended' / 'interrupted' / 未生成) を検知し
    // 同期的に resume() + 極小無音バッファ再生を実行して確実にアンロック・復帰する
    this.handleGlobalUserGesture = () => {
      if (this.disposed) return;
      if (!this.ctx || (this.ctx.state as string) !== 'running' || !this.unlocked) {
        this.unlock(false);
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      const gestureOpts: AddEventListenerOptions = {
        capture: true,
        passive: true,
      };
      window.addEventListener('pointerdown', this.handleGlobalUserGesture, gestureOpts);
      window.addEventListener('touchend', this.handleGlobalUserGesture, gestureOpts);
      window.addEventListener('touchstart', this.handleGlobalUserGesture, gestureOpts);
      window.addEventListener('keydown', this.handleGlobalUserGesture, gestureOpts);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null && (this.ctx.state as string) === 'running';
  }

  public getState(): SoundStateSnapshot {
    return {
      muted: this.muted,
      unlocked: this.isUnlocked(),
    };
  }

  /**
   * iPadOS Safari / Chrome (WebKit) の自動再生制限解除および interrupted/suspended 復帰。
   * ユーザー操作の同期コールバック内で AudioContext 生成・resume()・1サンプル無音バッファ再生を一括実行する。
   * ミュート ON 時は masterGain を 0 に保ったままアンロックのみ行う。
   */
  public unlock(playFeedbackChime = false): boolean {
    if (this.disposed) return false;

    const alreadyRunning =
      this.ctx !== null &&
      (this.ctx.state as string) === 'running' &&
      this.unlocked;
    if (alreadyRunning) {
      if (playFeedbackChime && !this.muted && this.ctx) {
        this.playConfirmationChime(this.ctx, true, true);
      }
      return true;
    }

    // 1. AudioContext 生成と常設ノードグラフ構築（同期）
    if (!this.ctx) {
      const Ctor = getAudioContextConstructor();
      if (!Ctor) return false;
      try {
        const created = new Ctor();
        created.addEventListener('statechange', this.handleContextStateChange);
        this.ctx = created;
        this.buildPersistentGraph(created);
      } catch {
        return false;
      }
    }

    const ctx = this.ctx;
    if (!ctx) return false;

    // ミュート状態・マスター音量を確実に反映（ミュート ON 時は音量を 0 に維持）
    if (this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.getEffectiveMasterGain(), now);
    }

    // 2. ctx.state が 'running' 以外（'suspended' / 'interrupted' 等）なら同期的に resume() を発行
    if ((ctx.state as string) !== 'running') {
      try {
        void ctx
          .resume()
          .then(() => {
            this.syncUnlockedState();
          })
          .catch(() => {
            this.syncUnlockedState();
          });
      } catch {
        // Safari / WebKit の状態遷移中例外を保護
      }
    }

    // 3. 同一同期ブロック内で極小無音バッファ（1サンプル）を再生し WebKit オーディオセッションを確実に起動
    this.playSilentUnlockBuffer(ctx);

    // 4. ミュート OFF かつ初回／明示フィードバック時のみ短い確認チャイム音（440Hz→660Hz）を発音
    if (!this.muted && this.masterVolume01 > 0.01 && (playFeedbackChime || !this.unlockChimePlayed)) {
      this.playConfirmationChime(ctx, true, playFeedbackChime);
      this.unlockChimePlayed = true;
    }

    // 5. running 状態を同期反映（未達の場合は次回タップで常設リスナーが再試行）
    this.syncUnlockedState();
    return this.isUnlocked();
  }

  public setMuted(nextMuted: boolean): boolean {
    const wasMuted = this.muted;
    this.muted = nextMuted;

    if (!this.muted) {
      // 音声ON切替時はフィードバック音が減衰されないよう即座にマスターゲインを復帰
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(this.getEffectiveMasterGain(), now);
      }
      // 確実なアンロック＋短いフィードバック音（440Hz→660Hz）を発音
      this.unlock(wasMuted || !this.unlockChimePlayed);
    } else {
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(0.0, now);
      }
      this.stopIslandAmbientAudio();
      this.stopWatercraftAudio();
      this.applyMasterGain();
    }

    this.emitState();
    return this.muted;
  }

  public toggleMute(): boolean {
    return this.setMuted(!this.muted);
  }

  /** PHASE 5-UI1: 設定パネルのマスター音量（0.0〜1.0）を常設 masterGain へ反映（新規ノード生成ゼロ） */
  public setMasterVolume(volume01: number): void {
    if (!Number.isFinite(volume01)) return;
    this.masterVolume01 = Math.max(0, Math.min(1, volume01));
    this.applyMasterGain();
  }

  public getMasterVolume(): number {
    return this.masterVolume01;
  }

  /** PHASE 6-BUDDY1: 既存アンロック済み AudioContext を相棒ボイス等へ安全共有する */
  public getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * PHASE 7-ZF1: 独立VR空間滞在中は街・海・雨・噴水・サイレンの全常設環境音を完全停止し、復帰時に自然復元する。
   */
  public setVrAudioSuspended(suspended: boolean): void {
    if (!this.ctx || this.disposed) return;
    const now = this.ctx.currentTime;
    if (suspended) {
      this.ambientGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.rainMasterGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.engineGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.bikeMasterGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.bikeWindGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.bicycleChainGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.roadGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.skidGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.sirenGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.fountainGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.homeFaucetGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.homeShowerGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.stopIslandAmbientAudio();
      this.stopWatercraftAudio();
      this.updateBayCruiseAudio(0, false);
      this.wasMovingOnFoot = false;
      this.footstepTimer = 0;
    } else {
      // 街復帰時に環境音を滑らかに復元（雨音・海音は次フレームの通常更新で自動復元）
      this.ambientGain?.gain.setTargetAtTime(0.038, now, 0.14);
      if (this.rainActive && this.rainIntensity > 0.01) {
        this.updateRainAudio(this.rainIntensity, this.rainInsideVehicle);
      }
    }
  }

  /**
   * PHASE 5-UI1: タイトル画面／ポーズ画面／プレイ中の連続音・雨音こもりフィルタをクリーンに制御する。
   * タイトル復帰やポーズ突入時のエンジン音・サイレン・水道音・車内こもりフィルタの異常残留を防止する。
   */
  public setMenuAudioMode(mode: 'title' | 'paused' | 'playing'): void {
    this.menuDuckMultiplier =
      mode === 'paused' ? 0.32 : mode === 'title' ? 0.72 : 1.0;
    this.applyMasterGain();

    if (mode === 'playing') return;

    // 足音トラッカーをリセット
    this.wasMovingOnFoot = false;
    this.footstepTimer = 0;

    if (!this.ctx || this.disposed) return;
    const now = this.ctx.currentTime;
    // 走行系・サイレン・自宅水道の全常設連続音バスを滑らかに無音化
    this.engineGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.bikeMasterGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.bikeWindGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.bicycleChainGain?.gain.setTargetAtTime(0.0001, now, 0.05);
    this.roadGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.skidGain?.gain.setTargetAtTime(0.0001, now, 0.04);
    this.sirenGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.homeFaucetGain?.gain.setTargetAtTime(0.0001, now, 0.05);
    this.homeShowerGain?.gain.setTargetAtTime(0.0001, now, 0.05);
    this.islandSurfGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.islandWindGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    if (mode === 'paused') {
      this.fountainGain?.gain.setTargetAtTime(0.0001, now, 0.08);
    }

    // 車内雨音こもりフィルタの残留を解除（屋外基準へ戻す）
    if (this.rainInsideVehicle) {
      this.updateRainAudio(this.rainIntensity, false);
    }
  }

  /**
   * 車両エンジン音・ロードノイズ・ブレーキスキッド音を毎フレーム滑らかに更新する（ゼロアロケーション）。
   */
  public updateVehicleAudio(frame: VehicleAudioFrame): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.unlocked || this.disposed) {
      return;
    }
    if (
      !this.engineOsc1 ||
      !this.engineOsc2 ||
      !this.engineHarmonicOsc ||
      !this.engineOsc1Mix ||
      !this.engineOsc2Mix ||
      !this.engineHarmonicMix ||
      !this.engineHighpass ||
      !this.engineMidBoost ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.enginePulseLfo ||
      !this.enginePulseGain ||
      !this.roadFilter ||
      !this.roadGain ||
      !this.skidFilter ||
      !this.skidGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;

    if (!frame.isDriving) {
      // 降車時は車・バイク・自転車すべての走行音・風切り音・スキッド音を滑らかに減衰停止
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.14);
      this.bikeMasterGain?.gain.setTargetAtTime(0.0001, now, 0.14);
      this.bikeWindGain?.gain.setTargetAtTime(0.0001, now, 0.12);
      this.bicycleChainGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.roadGain.gain.setTargetAtTime(0.0001, now, 0.12);
      this.skidGain.gain.setTargetAtTime(0.0001, now, 0.05);
      this.bikeGear = 1;
      this.bikeRpmNorm = 0;
      this.bikeShiftDipRemaining = 0;
      this.bikeDecelBurble = 0;
      this.bikePrevThrottle = 0;
      this.bikeLastUpdateTime = -1;
      return;
    }

    if (frame.profile === 'bicycle') {
      // PHASE 5-F1: 自転車乗車時はエンジン＆バイク排気バスを完全ミュートし、チェーン＆タイヤ走行音バスを駆動
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.05);
      this.bikeMasterGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.bikeWindGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      this.bikeLastUpdateTime = -1;
      this.updateBicycleAudio(frame, now);
      return;
    }

    // 自転車以外の車両乗車時は自転車チェーンバスをミュート
    this.bicycleChainGain?.gain.setTargetAtTime(0.0001, now, 0.05);

    if (frame.profile === 'bike') {
      // バイク乗車時: 四輪車エンジンバスをミュートし、専用 V ツイン排気＆風切り音バスを駆動
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.06);
      this.updateBikeAudio(frame, now);
      return;
    }

    // 四輪車（standard / sports）乗車時はバイク専用バスを確実にミュート
    this.bikeMasterGain?.gain.setTargetAtTime(0.0001, now, 0.06);
    this.bikeWindGain?.gain.setTargetAtTime(0.0001, now, 0.08);
    this.bikeLastUpdateTime = -1;

    const tuning = VEHICLE_ENGINE_AUDIO_PROFILES[frame.profile];

    // 車種プロファイルが変わったときのみ波形・倍音ミックス・固定フィルター特性を切替
    if (this.currentEngineProfile !== frame.profile) {
      this.engineOsc1.type = tuning.osc1Type;
      this.engineOsc2.type = tuning.osc2Type;
      this.engineHarmonicOsc.type = tuning.harmonicOscType;
      this.enginePulseLfo.type = 'sine';
      this.engineOsc1Mix.gain.setTargetAtTime(tuning.osc1Gain, now, 0.04);
      this.engineOsc2Mix.gain.setTargetAtTime(tuning.osc2Gain, now, 0.04);
      this.engineHarmonicMix.gain.setTargetAtTime(tuning.harmonicGain, now, 0.04);
      this.engineHighpass.frequency.setTargetAtTime(tuning.highpassFreq, now, 0.05);
      this.engineMidBoost.gain.setTargetAtTime(tuning.midBoostGainDb, now, 0.05);
      this.currentEngineProfile = frame.profile;
    }

    const maxKmh = Math.max(40, frame.maxSpeedKmh);
    const speedKmh = Math.max(0, frame.speedKmh);
    const speedNorm = Math.min(1, speedKmh / maxKmh);
    const throttle = Math.max(0, Math.min(1, frame.throttle));
    const brake = Math.max(0, Math.min(1, frame.brake));

    // 擬似オートマチックの回転数カーブ（滑らかな上昇＋アクセル踏み込みによる負荷ブースト）
    const revCurve = Math.pow(speedNorm, tuning.revExponent);
    const throttleBoost = throttle * tuning.throttleBoost;
    const revNorm = Math.min(tuning.maxRevNorm, revCurve + throttleBoost);

    // 車種別の基本周波数＆倍音設計（standard: 静かな実用車 / sports: 高回転スポーツカー）
    const baseFreq = tuning.idleFreq + (tuning.maxFreq - tuning.idleFreq) * revNorm;
    const freqTau = tuning.freqTau;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, freqTau);
    this.engineOsc2.frequency.setTargetAtTime(
      baseFreq * tuning.harmonic2Ratio,
      now,
      freqTau,
    );
    this.engineHarmonicOsc.frequency.setTargetAtTime(
      baseFreq * tuning.harmonic3Ratio,
      now,
      freqTau,
    );

    // アイドリング時の鼓動感
    const idlePulseRate =
      tuning.idlePulseBaseRate + speedNorm * tuning.idlePulseSpeedScale;
    const pulseFade = 1 - Math.min(1, speedNorm * 2.5);
    const idlePulseDepth = pulseFade * tuning.idlePulseDepth;
    this.enginePulseLfo.frequency.setTargetAtTime(idlePulseRate, now, 0.08);
    this.enginePulseGain.gain.setTargetAtTime(idlePulseDepth, now, 0.08);

    // ローパスフィルター開度（standard は 220Hz〜420Hz に抑制、sports は 680Hz〜2600Hz で伸びる）
    const filterFactor = Math.min(
      1,
      revNorm * tuning.filterRevWeight + throttle * tuning.filterThrottleWeight,
    );
    const targetFilterFreq =
      tuning.filterMin + (tuning.filterMax - tuning.filterMin) * filterFactor;
    this.engineFilter.frequency.setTargetAtTime(targetFilterFreq, now, 0.06);
    this.engineFilter.Q.setTargetAtTime(tuning.filterQ, now, 0.08);

    // エンジン音量（standard は全開時でも甲高く唸らず控えめに、sports は迫力維持）
    const targetEngineGain =
      tuning.engineBaseGain +
      throttle * tuning.engineThrottleGain +
      speedNorm * tuning.engineSpeedGain;
    this.engineGain.gain.setTargetAtTime(targetEngineGain, now, 0.06);

    // タイヤ走行音・風切りロードノイズ（standard では走行時の主体となるバランス）
    const roadNorm = Math.min(1, speedKmh / tuning.roadSpeedRefKmh);
    const targetRoadGain =
      roadNorm > 0.03
        ? Math.pow(roadNorm, tuning.roadExponent) * tuning.roadGainScale
        : 0.0001;
    const targetRoadFreq =
      tuning.roadFreqMin + (tuning.roadFreqMax - tuning.roadFreqMin) * roadNorm;
    this.roadFilter.frequency.setTargetAtTime(targetRoadFreq, now, 0.08);
    this.roadGain.gain.setTargetAtTime(targetRoadGain, now, 0.09);

    // 一定速度以上（>= 18 km/h）からの急ブレーキ／ハンドブレーキ時にタイヤスキッド音
    const isHardBraking =
      !frame.isReversing &&
      speedKmh >= 18 &&
      (frame.handbrake || brake >= 0.35);
    if (isHardBraking) {
      const skidIntensity = Math.min(
        1,
        ((speedKmh - 14) / 65) * (frame.handbrake ? 1.0 : brake),
      );
      const targetSkidGain = 0.15 + skidIntensity * 0.25;
      const targetSkidFreq = 920 + skidIntensity * 520;
      this.skidFilter.frequency.setTargetAtTime(targetSkidFreq, now, 0.04);
      this.skidGain.gain.setTargetAtTime(targetSkidGain, now, 0.03);
    } else {
      this.skidGain.gain.setTargetAtTime(0.0001, now, 0.055);
    }
  }

  /**
   * PHASE 5-Fix1: カスタムバイク（Harley Custom Bike）専用の V ツイン排気音・5速ギア変速・
   * 荒々しい吹け上がり・高速風切り音＆ロードノイズをゼロアロケーションで毎フレーム更新する。
   */
  private updateBikeAudio(frame: VehicleAudioFrame, now: number): void {
    if (
      !this.bikePulseSource ||
      !this.bikePulseGain ||
      !this.bikeGrowlOsc1 ||
      !this.bikeGrowlOsc2 ||
      !this.bikeGrowlGain ||
      !this.bikeLopeLfo ||
      !this.bikeLopeGain ||
      !this.bikeDriveGain ||
      !this.bikeMufflerFilter ||
      !this.bikeMasterGain ||
      !this.bikeWindBandpass ||
      !this.bikeWindGain ||
      !this.roadFilter ||
      !this.roadGain ||
      !this.skidFilter ||
      !this.skidGain
    ) {
      return;
    }

    const dt =
      this.bikeLastUpdateTime < 0
        ? 0.016
        : Math.max(0.001, Math.min(0.08, now - this.bikeLastUpdateTime));
    this.bikeLastUpdateTime = now;

    const speedKmh = Math.max(0, frame.speedKmh);
    const speedNorm = Math.min(1, speedKmh / 135);
    const throttle = Math.max(0, Math.min(1, frame.throttle));
    const brake = Math.max(0, Math.min(1, frame.brake));

    // 5速シーケンシャルギア（実速度連動＋ヒステリシスで自然なシフトアップ／ダウンを再現）
    // 1速: 0..34, 2速: 22..62, 3速: 46..90, 4速: 72..118, 5速: 98..148 km/h
    const baseUpshiftKmh = BIKE_GEAR_UPSHIFT_KMH[this.bikeGear];
    const downshiftKmh = BIKE_GEAR_DOWNSHIFT_KMH[this.bikeGear];
    // アクセル開度が浅いときは早めにシフトアップ、全開時は引っ張って伸びのある加速音に
    const upshiftThreshold = baseUpshiftKmh * (0.82 + 0.18 * throttle);

    if (
      !frame.isReversing &&
      this.bikeGear < 5 &&
      throttle > 0.12 &&
      speedKmh >= upshiftThreshold
    ) {
      this.bikeGear += 1;
      // シフトアップ瞬間の点火カット・排気抜けディップ（約95ms）
      this.bikeShiftDipRemaining = 0.095;
    } else if (this.bikeGear > 1 && speedKmh <= downshiftKmh) {
      this.bikeGear -= 1;
      this.bikeDecelBurble = Math.min(1, this.bikeDecelBurble + 0.45);
    }

    // 高回転・中高速からアクセルを戻したときの排気アフターバーブル（ゴボゴボ感）
    if (this.bikePrevThrottle - throttle > 0.18 && speedKmh > 22) {
      this.bikeDecelBurble = Math.min(1, this.bikeDecelBurble + 0.65);
    }
    this.bikePrevThrottle = throttle;

    if (this.bikeShiftDipRemaining > 0) {
      this.bikeShiftDipRemaining = Math.max(0, this.bikeShiftDipRemaining - dt);
    }
    if (this.bikeDecelBurble > 0) {
      this.bikeDecelBurble = Math.max(0, this.bikeDecelBurble - dt * 1.45);
    }

    const activeMinKmh = BIKE_GEAR_MIN_KMH[this.bikeGear];
    const activeMaxKmh = BIKE_GEAR_MAX_KMH[this.bikeGear];
    const gearSpan = Math.max(12, activeMaxKmh - activeMinKmh);
    const gearProgress = Math.max(
      0,
      Math.min(1.06, (speedKmh - activeMinKmh) / gearSpan),
    );

    // 停車・微速時のクラッチミート／空吹かし反応＋走行中のギア回転数
    const lowSpeedRev = speedKmh < 10 ? throttle * 0.42 * (1 - speedKmh / 10) : 0;
    const gearWeight = 0.84 + (this.bikeGear - 1) * 0.025;
    let targetRpm = Math.min(
      1.08,
      Math.max(lowSpeedRev, gearProgress * gearWeight + throttle * 0.24),
    );
    if (this.bikeShiftDipRemaining > 0) {
      // シフトアップ直後は新ギアの回転数へスパッと落として変速感を明確化
      targetRpm = Math.min(targetRpm, Math.max(0.28, gearProgress * 0.78));
    }

    // 吹け上がりは鋭く、回転落ちはフライホイール慣性を残す非対称スムージング
    const rpmRate = targetRpm >= this.bikeRpmNorm ? 13.5 : 6.2;
    this.bikeRpmNorm += (targetRpm - this.bikeRpmNorm) * Math.min(1, rpmRate * dt);
    const rpm = Math.max(0, Math.min(1.08, this.bikeRpmNorm));

    // 1. 45° Vツイン排気パルスループの再生速度（0.94x アイドル鼓動 -> 4.35x 高回転咆哮）
    const targetPlaybackRate = 0.94 + rpm * 3.35 + throttle * 0.14;
    const shiftTau = this.bikeShiftDipRemaining > 0 ? 0.025 : 0.04;
    this.bikePulseSource.playbackRate.setTargetAtTime(
      targetPlaybackRate,
      now,
      shiftTau,
    );

    // アイドリング時は V ツインパルス主体、高回転ではわずかに引き締めて咆哮へ繋げる
    const shiftCutScale = this.bikeShiftDipRemaining > 0 ? 0.48 : 1.0;
    const targetPulseMix = (0.98 - rpm * 0.22) * shiftCutScale;
    this.bikePulseGain.gain.setTargetAtTime(targetPulseMix, now, 0.03);

    // 2. 中高回転の荒々しい伸び・吸気/カムうなり（完全5度ハーモニック）
    const growlBaseHz = 42 + rpm * 168 + throttle * 16;
    this.bikeGrowlOsc1.frequency.setTargetAtTime(growlBaseHz, now, 0.035);
    this.bikeGrowlOsc2.frequency.setTargetAtTime(growlBaseHz * 1.504, now, 0.035);
    const targetGrowlGain =
      (0.075 + Math.pow(rpm, 1.15) * 0.27 + throttle * 0.16) * shiftCutScale;
    this.bikeGrowlGain.gain.setTargetAtTime(targetGrowlGain, now, 0.04);

    // 3. アイドリングの不規則ローピング＆減速バブル揺らぎ
    const idleFactor = 1 - Math.min(1, speedNorm * 2.4);
    const lopeFreq = 2.3 + rpm * 3.4 + this.bikeDecelBurble * 4.5;
    const lopeDepth = idleFactor * 0.068 + this.bikeDecelBurble * 0.055;
    this.bikeLopeLfo.frequency.setTargetAtTime(lopeFreq, now, 0.08);
    this.bikeLopeGain.gain.setTargetAtTime(lopeDepth, now, 0.06);

    // 4. サチュレーションドライブ＆マフラーレゾナンスフィルター（アクセル開度で豹変する排気音色）
    const targetDrive =
      0.56 + throttle * 0.94 + rpm * 0.44 + this.bikeDecelBurble * 0.24;
    this.bikeDriveGain.gain.setTargetAtTime(targetDrive, now, 0.045);

    const targetMufflerFreq =
      430 +
      Math.pow(rpm, 0.95) * 1680 +
      throttle * 980 +
      this.bikeDecelBurble * 260;
    this.bikeMufflerFilter.frequency.setTargetAtTime(targetMufflerFreq, now, 0.045);
    this.bikeMufflerFilter.Q.setTargetAtTime(1.75 + throttle * 0.75, now, 0.06);

    const targetBikeMaster =
      (0.35 + throttle * 0.16 + rpm * 0.1 + this.bikeDecelBurble * 0.04) *
      (this.bikeShiftDipRemaining > 0 ? 0.56 : 1.0);
    this.bikeMasterGain.gain.setTargetAtTime(targetBikeMaster, now, 0.035);

    // 5. 高速走行時のオープンエア風切り音（14km/h超から立ち上がり、80〜135km/hで爽快な疾走感）
    const windNorm = Math.max(0, Math.min(1, (speedKmh - 14) / 121));
    const targetWindGain =
      windNorm > 0.01 ? Math.pow(windNorm, 1.72) * 0.34 : 0.0001;
    const targetWindFreq = 360 + windNorm * 1120;
    this.bikeWindBandpass.frequency.setTargetAtTime(targetWindFreq, now, 0.07);
    this.bikeWindGain.gain.setTargetAtTime(targetWindGain, now, 0.08);

    // 6. 二輪タイヤ＆アスファルト路面ロードノイズ
    const roadNorm = Math.min(1, speedKmh / 135);
    const targetRoadGain =
      roadNorm > 0.03 ? Math.pow(roadNorm, 1.55) * 0.2 : 0.0001;
    const targetRoadFreq = 500 + roadNorm * 880;
    this.roadFilter.frequency.setTargetAtTime(targetRoadFreq, now, 0.08);
    this.roadGain.gain.setTargetAtTime(targetRoadGain, now, 0.09);

    // 7. 急ブレーキ時のタイヤスキッド音
    const isHardBraking =
      !frame.isReversing &&
      speedKmh >= 18 &&
      (frame.handbrake || brake >= 0.35);
    if (isHardBraking) {
      const skidIntensity = Math.min(
        1,
        ((speedKmh - 14) / 65) * (frame.handbrake ? 1.0 : brake),
      );
      const targetSkidGain = 0.14 + skidIntensity * 0.24;
      const targetSkidFreq = 980 + skidIntensity * 520;
      this.skidFilter.frequency.setTargetAtTime(targetSkidFreq, now, 0.04);
      this.skidGain.gain.setTargetAtTime(targetSkidGain, now, 0.03);
    } else {
      this.skidGain.gain.setTargetAtTime(0.0001, now, 0.055);
    }
  }

  /**
   * PHASE 5-F1: 自転車専用の軽いチェーン駆動／フリーホイール空転チキチキ＆軽量タイヤ走行音（ゼロアロケーション）。
   */
  private updateBicycleAudio(frame: VehicleAudioFrame, now: number): void {
    if (
      !this.bicycleChainSource ||
      !this.bicycleChainFilter ||
      !this.bicycleChainGain ||
      !this.roadFilter ||
      !this.roadGain ||
      !this.skidFilter ||
      !this.skidGain
    ) {
      return;
    }

    const speedKmh = Math.max(0, frame.speedKmh);
    const speedNorm = Math.min(1, speedKmh / 28);
    const throttle = Math.max(0, Math.min(1, frame.throttle));
    const brake = Math.max(0, Math.min(1, frame.brake));

    // 1. 舗装を軽やかに転がる細身タイヤのロード音（0km/h では完全無音）
    const targetRoadGain =
      speedNorm > 0.03 ? Math.pow(speedNorm, 1.15) * 0.15 : 0.0001;
    const targetRoadFreq = 680 + speedNorm * 820;
    this.roadFilter.frequency.setTargetAtTime(targetRoadFreq, now, 0.07);
    this.roadGain.gain.setTargetAtTime(targetRoadGain, now, 0.08);

    // 2. チェーン駆動（ペダル漕ぎ中の軽やかな歯車回転音）＆フリーホイール（惰性走行中のチキチキ音）
    if (speedKmh > 0.9) {
      const isCoasting = throttle <= 0.05 && !frame.isReversing;
      // 速度に応じたチキチキ／チェーン回転レート（0.55x .. 2.85x）
      const targetRate = 0.55 + speedNorm * 2.3;
      this.bicycleChainSource.playbackRate.setTargetAtTime(targetRate, now, 0.06);

      // 惰性時はやや明瞭な金属フリーホイールラチェット（2650Hz）、ペダル時は控えめなチェーン駆動（1650Hz）
      const targetFilterHz = isCoasting
        ? 2350 + speedNorm * 750
        : 1450 + speedNorm * 580;
      const targetFilterQ = isCoasting ? 2.1 : 1.15;
      const targetChainGain = isCoasting
        ? 0.055 + speedNorm * 0.13
        : 0.03 + speedNorm * 0.075 * (0.4 + 0.6 * throttle);
      this.bicycleChainFilter.frequency.setTargetAtTime(targetFilterHz, now, 0.06);
      this.bicycleChainFilter.Q.setTargetAtTime(targetFilterQ, now, 0.06);
      this.bicycleChainGain.gain.setTargetAtTime(targetChainGain, now, 0.06);
    } else {
      this.bicycleChainGain.gain.setTargetAtTime(0.0001, now, 0.06);
    }

    // 3. 自転車ブレーキ時の軽いリム擦れ音（車の激しいスキッド音は鳴らさない）
    const isBrakingFast = !frame.isReversing && speedKmh >= 10 && (frame.handbrake || brake >= 0.4);
    if (isBrakingFast) {
      const brakeIntensity = Math.min(1, (speedKmh - 8) / 20);
      this.skidFilter.frequency.setTargetAtTime(1650 + brakeIntensity * 450, now, 0.04);
      this.skidGain.gain.setTargetAtTime(0.035 + brakeIntensity * 0.05, now, 0.04);
    } else {
      this.skidGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
  }

  /**
   * PHASE 5-F1: 自転車の「チリンチリン♪」クラシック真鍮ベル音ワンショット（2連打・倍音合成）。
   */
  public playBicycleBell(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const nowMs = performance.now();
    if (nowMs - this.lastBellTimeMs < 240) return;
    this.lastBellTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const master = this.masterGain;

    // 2連打の「チリン・チリン♪」（0ms / 118ms、わずかに音程揺らぎを持たせて本物らしい響きに）
    const strikes: ReadonlyArray<[number, number, number]> = [
      [0.0, 2280, 0.34],
      [0.118, 2308, 0.38],
    ];
    const partials: ReadonlyArray<[number, number, number]> = [
      [1.0, 1.0, 0.92], // 基音ドーム響き
      [2.02, 0.42, 0.56], // 真鍮2次倍音
      [2.76, 0.24, 0.32], // ベル特有の非整数倍音（金属のキラメキ）
      [3.98, 0.11, 0.16], // 立ち上がり高域きらめき
    ];

    for (const [offsetSec, baseHz, strikeGain] of strikes) {
      const t0 = now + offsetSec;
      for (const [ratio, relAmp, decaySec] of partials) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseHz * ratio, t0);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(strikeGain * relAmp, t0 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + decaySec);

        osc.connect(g);
        g.connect(master);
        osc.start(t0);
        osc.stop(t0 + decaySec + 0.03);
      }
    }
  }

  /**
   * PHASE 5-F1: さくら中央公園・噴水の水音（距離減衰付き常設バス、ゼロアロケーション）。
   * 34m 以遠は無音、近づくにつれて心地よい流水と水しぶき音が立ち上がる。
   */
  public updateFountainAudio(distanceMeters: number): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.disposed ||
      !this.fountainGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const maxHearDist = 34.0;
    if (distanceMeters >= maxHearDist) {
      this.fountainGain.gain.setTargetAtTime(0.0001, now, 0.25);
      return;
    }

    const norm = Math.max(0, Math.min(1, 1 - (distanceMeters - 3.2) / (maxHearDist - 3.2)));
    // 滑らかな距離減衰（公園広場内では自然で心地よく、遠ざかるとスッと溶ける）
    const smoothAtten = norm * norm * (3 - 2 * norm);
    const targetGain = Math.max(0.0001, smoothAtten * 0.34);
    this.fountainGain.gain.setTargetAtTime(targetGain, now, 0.14);
  }

  /**
   * PHASE 5-F2: 犬をなでたときの嬉しい鳴き声（「ワンッ！ワンッ！」2連フォルマント合成）。
   */
  public playDogBark(happy = true): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const nowMs = performance.now();
    if (nowMs - this.lastDogBarkTimeMs < 320) return;
    this.lastDogBarkTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const master = this.masterGain;

    const barks: ReadonlyArray<[number, number, number]> = happy
      ? [
          [0.0, 410, 0.145],
          [0.21, 455, 0.17],
        ]
      : [[0.0, 340, 0.16]];

    for (const [offset, baseHz, dur] of barks) {
      const t0 = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseHz * 0.88, t0);
      osc.frequency.exponentialRampToValueAtTime(baseHz * 1.48, t0 + dur * 0.28);
      osc.frequency.exponentialRampToValueAtTime(baseHz * 0.72, t0 + dur);

      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(baseHz * 0.5, t0);
      subOsc.frequency.exponentialRampToValueAtTime(baseHz * 0.72, t0 + dur * 0.28);
      subOsc.frequency.exponentialRampToValueAtTime(baseHz * 0.42, t0 + dur);

      // 犬の喉・口腔フォルマント（740Hz＋1520Hz）
      const formant1 = ctx.createBiquadFilter();
      formant1.type = 'bandpass';
      formant1.frequency.setValueAtTime(740, t0);
      formant1.frequency.exponentialRampToValueAtTime(1020, t0 + dur * 0.3);
      formant1.frequency.exponentialRampToValueAtTime(560, t0 + dur);
      formant1.Q.setValueAtTime(2.4, t0);

      const formant2 = ctx.createBiquadFilter();
      formant2.type = 'bandpass';
      formant2.frequency.setValueAtTime(1550, t0);
      formant2.Q.setValueAtTime(3.0, t0);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.linearRampToValueAtTime(0.32, t0 + 0.016);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t0);
      g2.gain.linearRampToValueAtTime(0.16, t0 + 0.014);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.85);

      osc.connect(formant1);
      subOsc.connect(formant1);
      osc.connect(formant2);
      formant1.connect(g1);
      formant2.connect(g2);
      g1.connect(master);
      g2.connect(master);

      osc.start(t0);
      subOsc.start(t0);
      osc.stop(t0 + dur + 0.03);
      subOsc.stop(t0 + dur + 0.03);

      // 短い息づかいノイズアタック
      if (this.whiteNoiseBuffer) {
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = this.whiteNoiseBuffer;
        const nBp = ctx.createBiquadFilter();
        nBp.type = 'bandpass';
        nBp.frequency.setValueAtTime(1300, t0);
        nBp.Q.setValueAtTime(1.5, t0);
        const nG = ctx.createGain();
        nG.gain.setValueAtTime(0.0001, t0);
        nG.gain.linearRampToValueAtTime(0.11, t0 + 0.012);
        nG.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.6);
        nSrc.connect(nBp);
        nBp.connect(nG);
        nG.connect(master);
        nSrc.start(t0, Math.random() * 0.6, dur);
      }
    }
  }

  /**
   * PHASE 5-F2: 公園・駅前広場のハトがバサバサッと一斉に飛び立つ羽ばたき音。
   */
  public playPigeonFlush(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed ||
      !this.pinkNoiseBuffer
    ) {
      return;
    }

    const nowMs = performance.now();
    if (nowMs - this.lastPigeonFlushTimeMs < 550) return;
    this.lastPigeonFlushTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const master = this.masterGain;

    // 6連の羽ばたき風切りバースト（バサ・バサ・バサッ…と遠ざかる）
    for (let i = 0; i < 6; i += 1) {
      const t0 = now + i * 0.068 + Math.random() * 0.014;
      const amp = 0.28 * Math.pow(0.84, i);
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(540 + i * 75, t0);
      bp.Q.setValueAtTime(1.35, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(amp, t0 + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.088);

      src.connect(bp);
      bp.connect(g);
      g.connect(master);
      src.start(t0, (i * 0.23) % 1.4, 0.1);
    }
  }

  /**
   * PHASE 5-F2: 自販機ドリンク購入音（硬貨チャリン → 機構作動 → 缶落下「ガコンッ！ゴロッ」 → バフ付与チャイム）。
   */
  public playVendingPurchase(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const master = this.masterGain;

    // 1. 硬貨チャリン (0.00s)
    this.scheduleTone(ctx, 'sine', 3480, now, 0.075, 0.18);
    this.scheduleTone(ctx, 'sine', 5240, now + 0.018, 0.095, 0.11);

    // 2. 缶落下「ガコンッ！」 (0.14s)
    const tClunk = now + 0.14;
    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(195, tClunk);
    thud.frequency.exponentialRampToValueAtTime(64, tClunk + 0.11);
    const thudG = ctx.createGain();
    thudG.gain.setValueAtTime(0.0001, tClunk);
    thudG.gain.linearRampToValueAtTime(0.46, tClunk + 0.006);
    thudG.gain.exponentialRampToValueAtTime(0.0001, tClunk + 0.13);
    thud.connect(thudG);
    thudG.connect(master);
    thud.start(tClunk);
    thud.stop(tClunk + 0.145);

    // 金属シュート響き
    this.scheduleTone(ctx, 'triangle', 620, tClunk + 0.004, 0.085, 0.22);
    this.scheduleTone(ctx, 'sine', 1240, tClunk + 0.008, 0.07, 0.11);

    if (this.whiteNoiseBuffer) {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.whiteNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, tClunk);
      bp.Q.setValueAtTime(1.4, tClunk);
      const nG = ctx.createGain();
      nG.gain.setValueAtTime(0.0001, tClunk);
      nG.gain.linearRampToValueAtTime(0.24, tClunk + 0.006);
      nG.gain.exponentialRampToValueAtTime(0.0001, tClunk + 0.09);
      nSrc.connect(bp);
      bp.connect(nG);
      nG.connect(master);
      nSrc.start(tClunk, 0.1, 0.11);
    }

    // 3. 取り出し口転がり「ゴロッ」 (0.28s)
    const tRoll = now + 0.28;
    const rollOsc = ctx.createOscillator();
    rollOsc.type = 'triangle';
    rollOsc.frequency.setValueAtTime(148, tRoll);
    rollOsc.frequency.exponentialRampToValueAtTime(76, tRoll + 0.085);
    const rollG = ctx.createGain();
    rollG.gain.setValueAtTime(0.0001, tRoll);
    rollG.gain.linearRampToValueAtTime(0.26, tRoll + 0.008);
    rollG.gain.exponentialRampToValueAtTime(0.0001, tRoll + 0.1);
    rollOsc.connect(rollG);
    rollG.connect(master);
    rollOsc.start(tRoll);
    rollOsc.stop(tRoll + 0.115);

    // 4. 爽快リフレッシュバフ通知チャイム (0.40s)
    this.scheduleTone(ctx, 'triangle', 880, now + 0.4, 0.11, 0.2);
    this.scheduleTone(ctx, 'triangle', 1318.5, now + 0.47, 0.22, 0.24);
  }

  /**
   * PHASE 5-F2: フォトジェニック景観スポット初回発見時の爽やかな祝福アルペジオ音。
   */
  public playScenicDiscovery(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // E5 -> G#5 -> B5 -> E6 の開放感ある発見チャイム
    this.scheduleTone(ctx, 'triangle', 659.25, now, 0.15, 0.22);
    this.scheduleTone(ctx, 'triangle', 830.61, now + 0.075, 0.16, 0.24);
    this.scheduleTone(ctx, 'triangle', 987.77, now + 0.15, 0.2, 0.26);
    this.scheduleTone(ctx, 'triangle', 1318.51, now + 0.225, 0.46, 0.28);
    this.scheduleTone(ctx, 'sine', 2637.02, now + 0.24, 0.34, 0.09);
  }

  /**
   * PHASE 5-F2 / 5-VEH1: 車種別のリアルなクラクション音（歩行者・ハトへの合図連動）。
   * - bus: 低音の重厚なエアーホーン (220Hz + 277Hz)
   * - supercar / sports: 高音のキレのあるデュアルホーン (523Hz + 659Hz)
   * - classic: 温かみのあるクラシックデュアルホーン (330Hz + 415Hz)
   * - bike: 単音ホーン (485Hz)
   * - standard: 日本車標準デュアルホーン (400Hz + 505Hz)
   * - PHASE 5-LOOP1: アンロック済みカスタムホーン（sports / retro / melody）切替に対応（イベント時ワンショット）
   */
  public playCarHorn(
    profileOrIsBike: VehicleAudioProfile | boolean = false,
    customHorn: 'standard' | 'sports' | 'retro' | 'melody' = 'standard',
  ): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const nowMs = performance.now();
    if (nowMs - this.lastHornTimeMs < 360) return;
    this.lastHornTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const master = this.masterGain;

    // PHASE 5-LOOP1: メロディファンファーレホーン（軽快な3音ワンショット）
    if (customHorn === 'melody') {
      const notes = [523.25, 659.25, 783.99];
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1250, now);
      filter.Q.setValueAtTime(1.1, now);
      filter.connect(master);
      for (let i = 0; i < notes.length; i += 1) {
        const start = now + i * 0.085;
        const len = i === notes.length - 1 ? 0.2 : 0.078;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.22, start + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, start + len);
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(notes[i], start);
        osc.connect(g);
        g.connect(filter);
        osc.start(start);
        osc.stop(start + len + 0.02);
      }
      return;
    }

    const profile: VehicleAudioProfile =
      typeof profileOrIsBike === 'boolean'
        ? profileOrIsBike
          ? 'bike'
          : 'standard'
        : profileOrIsBike;

    let freqs: readonly number[];
    let dur: number;
    let bandpassHz: number;
    let peakGain: number;
    let oscType: OscillatorType = 'sawtooth';

    if (customHorn === 'sports') {
      freqs = [554.37, 698.46];
      dur = 0.24;
      bandpassHz = 1480;
      peakGain = 0.24;
    } else if (customHorn === 'retro') {
      freqs = [293.66, 369.99];
      dur = 0.34;
      bandpassHz = 760;
      peakGain = 0.25;
      oscType = 'triangle';
    } else if (profile === 'bus') {
      freqs = [220, 277.2];
      dur = 0.38;
      bandpassHz = 560;
      peakGain = 0.27;
    } else if (profile === 'supercar' || profile === 'sports') {
      freqs = [523.25, 659.25];
      dur = 0.24;
      bandpassHz = 1420;
      peakGain = 0.23;
    } else if (profile === 'classic') {
      freqs = [330, 415.3];
      dur = 0.31;
      bandpassHz = 820;
      peakGain = 0.24;
      oscType = 'triangle';
    } else if (profile === 'bike') {
      freqs = [485];
      dur = 0.2;
      bandpassHz = 1150;
      peakGain = 0.24;
    } else {
      freqs = [400, 505];
      dur = 0.26;
      bandpassHz = 940;
      peakGain = 0.22;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(bandpassHz, now);
    filter.Q.setValueAtTime(profile === 'bus' ? 0.95 : 1.15, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peakGain, now + 0.014);
    g.gain.setValueAtTime(peakGain * 0.9, now + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    filter.connect(g);
    g.connect(master);

    for (const hz of freqs) {
      const osc = ctx.createOscillator();
      osc.type = oscType;
      osc.frequency.setValueAtTime(hz, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  /** PHASE 5-LOOP1: 路線バス乗降完了時のドアベル風2音チャイム（ピンポーン、ワンショット） */
  public playBusStopChime(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'sine', 659.25, now, 0.22, 0.2);
    this.scheduleTone(ctx, 'triangle', 1318.51, now, 0.14, 0.07);
    this.scheduleTone(ctx, 'sine', 523.25, now + 0.19, 0.34, 0.22);
    this.scheduleTone(ctx, 'triangle', 1046.5, now + 0.19, 0.22, 0.08);
  }

  /** PHASE 6-TRAIN1a: 駅券売機のきっぷ発券チャイム＆取り出し音（ワンショット） */
  public playTrainTicketIssue(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'sine', 880, now, 0.09, 0.18);
    this.scheduleTone(ctx, 'sine', 1174.66, now + 0.075, 0.12, 0.2);
    this.scheduleTone(ctx, 'triangle', 1760, now + 0.16, 0.14, 0.11);
  }

  /** PHASE 6-TRAIN1a: 電車発車メロディ＋ドア閉め＆インバータ発進音（ワンショット） */
  public playTrainDeparture(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // 軽やかな4音発車メロディ（日本式ホームメロディ風）
    this.scheduleTone(ctx, 'sine', 523.25, now, 0.16, 0.18);
    this.scheduleTone(ctx, 'sine', 659.25, now + 0.14, 0.16, 0.18);
    this.scheduleTone(ctx, 'sine', 783.99, now + 0.28, 0.18, 0.2);
    this.scheduleTone(ctx, 'sine', 1046.5, now + 0.44, 0.36, 0.22);
    this.scheduleTone(ctx, 'triangle', 523.25, now + 0.44, 0.32, 0.08);

    // 発車時の低音インバータうなり（滑らかに上昇してフェードアウト）
    const motorOsc = ctx.createOscillator();
    const motorGain = ctx.createGain();
    motorOsc.type = 'sawtooth';
    motorOsc.frequency.setValueAtTime(74, now + 0.52);
    motorOsc.frequency.exponentialRampToValueAtTime(195, now + 1.48);

    const motorFilter = ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.setValueAtTime(340, now + 0.52);

    motorGain.gain.setValueAtTime(0.0001, now + 0.52);
    motorGain.gain.linearRampToValueAtTime(0.065, now + 0.78);
    motorGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);

    motorOsc.connect(motorFilter);
    motorFilter.connect(motorGain);
    motorGain.connect(this.masterGain);
    motorOsc.start(now + 0.52);
    motorOsc.stop(now + 1.58);
  }

  /** PHASE 6-TRAIN1a: 駅到着アナウンス前チャイム（ワンショット） */
  public playTrainArrival(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'sine', 783.99, now, 0.18, 0.2);
    this.scheduleTone(ctx, 'sine', 659.25, now + 0.16, 0.18, 0.18);
    this.scheduleTone(ctx, 'sine', 1046.5, now + 0.32, 0.42, 0.22);
    this.scheduleTone(ctx, 'triangle', 523.25, now + 0.32, 0.34, 0.07);
  }

  /** PHASE 6-TRAIN1b: 自動改札機通過時の「ピッ！」音（ワンショット） */
  public playTicketGatePass(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'sine', 1760, now, 0.055, 0.19);
    this.scheduleTone(ctx, 'sine', 2349.32, now + 0.048, 0.075, 0.2);
  }

  /** PHASE 6-TRAIN1b: 自動改札機未所持ブロック時のやさしい警告音（ワンショット） */
  public playTicketGateReject(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'triangle', 330, now, 0.11, 0.15);
    this.scheduleTone(ctx, 'triangle', 261.63, now + 0.13, 0.15, 0.15);
  }

  /** PHASE 6-TRAIN1b: 電車ドア閉め音（警告チャイム＋エア閉扉「プシュー」、ワンショット） */
  public playTrainDoorClose(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // 2音のドア閉め予告チャイム
    this.scheduleTone(ctx, 'sine', 987.77, now, 0.1, 0.14);
    this.scheduleTone(ctx, 'sine', 783.99, now + 0.11, 0.13, 0.14);

    // 柔らかい空気圧ドア閉扉「プシュー」
    if (this.pinkNoiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1150, now + 0.22);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.62);
      bp.Q.value = 1.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + 0.22);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.64);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      src.start(now + 0.22);
      src.stop(now + 0.66);
    }
  }

  /** PHASE 6-TRAIN1b: ホームへの電車入線・到着チャイム（ワンショット） */
  public playTrainApproachChime(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'sine', 659.25, now, 0.17, 0.17);
    this.scheduleTone(ctx, 'sine', 880.0, now + 0.15, 0.22, 0.18);
    this.scheduleTone(ctx, 'sine', 1174.66, now + 0.32, 0.34, 0.17);
  }

  /**
   * PHASE 6-TRAIN1b: 電車車内ビュー中の Web Audio 合成「ガタンゴトン」走行リズム音。
   * - 乗車中（active = true）のみ軽量ワンショットパルスを等間隔スケジュール。
   * - 非乗車時はタイマーを即時リセットし CPU/音声負荷ゼロを保つ。
   */
  public updateTrainCabinAudio(dt: number, active: boolean): void {
    if (!active) {
      this.trainCabinPulseTimer = 0;
      return;
    }
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const safeDt = Math.min(0.1, Math.max(0, dt));
    this.trainCabinPulseTimer -= safeDt;
    if (this.trainCabinPulseTimer > 0) return;
    // 約 1.12 秒ごとに 4 拍「ガ・タン・ゴ・トン」を再生
    this.trainCabinPulseTimer = 1.12;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const beats: ReadonlyArray<{ offset: number; f0: number; f1: number; amp: number }> = [
      { offset: 0.0, f0: 155, f1: 86, amp: 0.13 },
      { offset: 0.13, f0: 192, f1: 108, amp: 0.11 },
      { offset: 0.44, f0: 146, f1: 80, amp: 0.13 },
      { offset: 0.57, f0: 180, f1: 100, amp: 0.105 },
    ];

    for (let i = 0; i < beats.length; i += 1) {
      const b = beats[i];
      const t0 = now + b.offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(b.f0, t0);
      osc.frequency.exponentialRampToValueAtTime(b.f1, t0 + 0.085);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(b.amp, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.095);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.105);

      if (this.pinkNoiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this.pinkNoiseBuffer;
        const lp = ctx.createBiquadFilter();
        lp.type = 'bandpass';
        lp.frequency.setValueAtTime(360 + i * 35, t0);
        lp.Q.value = 1.4;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, t0);
        ng.gain.linearRampToValueAtTime(b.amp * 0.55, t0 + 0.01);
        ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
        noise.connect(lp);
        lp.connect(ng);
        ng.connect(this.masterGain);
        noise.start(t0);
        noise.stop(t0 + 0.09);
      }
    }
  }

  /**
   * PHASE 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1: 東京湾遊覧船の重厚な汽笛音（低音＋倍音和音＋空気立ち上がり＋湾内余韻）。
   */
  public playShipHorn(isArrival = false): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = isArrival ? 1.45 : 2.15;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.linearRampToValueAtTime(760, now + 0.24);
    filter.frequency.exponentialRampToValueAtTime(320, now + dur);
    filter.Q.value = 1.9;

    const midBody = ctx.createBiquadFilter();
    midBody.type = 'peaking';
    midBody.frequency.setValueAtTime(240, now);
    midBody.Q.value = 1.2;
    midBody.gain.setValueAtTime(4.5, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.27, now + 0.18);
    env.gain.setValueAtTime(0.24, now + dur * 0.68);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.32);

    filter.connect(midBody);
    midBody.connect(env);
    env.connect(this.masterGain);

    // 船舶ブラス和音（基音 + わずかにデチューンした第2汽笛 + 完全5度 + オクターブ倍音）
    const base = isArrival ? 123.47 : 110.0;
    const freqs = [base, base * 1.011, base * 1.498, base * 2.0, base * 2.502];
    const types: OscillatorType[] = [
      'sawtooth',
      'sawtooth',
      'sawtooth',
      'triangle',
      'sine',
    ];
    const gains = [0.42, 0.34, 0.28, 0.22, 0.12];
    for (let i = 0; i < freqs.length; i += 1) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = types[i];
      osc.frequency.setValueAtTime(freqs[i] * 0.982, now);
      osc.frequency.linearRampToValueAtTime(freqs[i], now + 0.16);
      osc.frequency.linearRampToValueAtTime(freqs[i] * 0.992, now + dur);
      g.gain.setValueAtTime(gains[i], now);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + dur + 0.36);
    }

    // 汽笛立ち上がりの圧縮空気「フワッ」成分
    if (this.pinkNoiseBuffer) {
      const air = ctx.createBufferSource();
      air.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920, now);
      bp.Q.value = 1.4;
      const ag = ctx.createGain();
      ag.gain.setValueAtTime(0.0001, now);
      ag.gain.linearRampToValueAtTime(0.055, now + 0.08);
      ag.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      air.connect(bp);
      bp.connect(ag);
      ag.connect(this.masterGain);
      air.start(now, Math.random() * 0.5);
      air.stop(now + 0.46);
    }
  }

  /**
   * PHASE 6-BAYSIDE2: 遊覧船 帰港着岸時の爽やかなマリンベル二連音。
   */
  public playCruiseArrivalBell(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const strikes = [
      { offset: 0.0, freq: 880 },
      { offset: 0.24, freq: 1174.7 },
    ];
    for (let i = 0; i < strikes.length; i += 1) {
      const st = strikes[i];
      const t0 = now + st.offset;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      overtone.type = 'triangle';
      osc.frequency.setValueAtTime(st.freq, t0);
      overtone.frequency.setValueAtTime(st.freq * 2.02, t0);

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);

      const overGain = ctx.createGain();
      overGain.gain.setValueAtTime(0.28, t0);

      osc.connect(g);
      overtone.connect(overGain);
      overGain.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      overtone.start(t0);
      osc.stop(t0 + 0.68);
      overtone.stop(t0 + 0.68);
    }
  }

  /**
   * PHASE 6-BAYSIDE-OCEAN1: 竹芝港の波音＋遠くのカモメ＋遊覧船エンジン脈動＆航行水音を連続制御。
   * - エリア離脱時・ミュート時は常設バスを滑らかに 0.0001 へ落とし、新規ノード生成ゼロ。
   */
  public updateBayCruiseAudio(
    dt: number,
    isCruising: boolean,
    isInTakeshiba = isCruising,
    cruiseSpeed01 = isCruising ? 0.85 : 0,
    nightFactor = 0,
  ): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.disposed
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const safeDt = Math.min(0.1, Math.max(0, dt));

    if (!isInTakeshiba || this.muted) {
      this.oceanSurfGain?.gain.setTargetAtTime(0.0001, now, 0.22);
      this.cruiseEngineGain?.gain.setTargetAtTime(0.0001, now, 0.18);
      this.cruiseWakeGain?.gain.setTargetAtTime(0.0001, now, 0.18);
      this.baySeagullTimerSec = 3.8;
      return;
    }

    // 1. 寄せては返す港の波音（常設ピンクノイズ＋0.14Hz LFOうねり）
    const targetSurfGain = isCruising ? 0.095 : 0.145;
    const targetSurfCutoff = isCruising ? 640 : 520;
    this.oceanSurfGain?.gain.setTargetAtTime(targetSurfGain, now, 0.25);
    this.oceanSurfLowpass?.frequency.setTargetAtTime(targetSurfCutoff, now, 0.3);

    // 2. クルーズ航行音（低音船体エンジン脈動＋波を切るザザーッ水音）
    if (isCruising) {
      const sp = Math.max(0.12, Math.min(1, cruiseSpeed01));
      const engFreq = 46 + sp * 26;
      this.cruiseEngineOsc1?.frequency.setTargetAtTime(engFreq, now, 0.18);
      this.cruiseEngineOsc2?.frequency.setTargetAtTime(engFreq * 1.503, now, 0.18);
      this.cruiseEngineLfo?.frequency.setTargetAtTime(3.2 + sp * 2.8, now, 0.2);
      this.cruiseEngineFilter?.frequency.setTargetAtTime(165 + sp * 145, now, 0.2);
      this.cruiseEngineGain?.gain.setTargetAtTime(0.048 + sp * 0.068, now, 0.18);

      this.cruiseWakeFilter?.frequency.setTargetAtTime(390 + sp * 680, now, 0.18);
      this.cruiseWakeGain?.gain.setTargetAtTime(0.032 + sp * 0.098, now, 0.18);
    } else {
      this.cruiseEngineGain?.gain.setTargetAtTime(0.0001, now, 0.2);
      this.cruiseWakeGain?.gain.setTargetAtTime(0.0001, now, 0.2);
    }

    // 3. 昼・夕方の竹芝港で時折聞こえる遠くのカモメの鳴き声（夜は静かに控える）
    if (nightFactor < 0.72) {
      this.baySeagullTimerSec -= safeDt;
      if (this.baySeagullTimerSec <= 0) {
        this.baySeagullTimerSec = 7.5 + Math.random() * 6.5;
        this.playDistantSeagullCry(1 - nightFactor * 0.65);
      }
    }
  }

  /** PHASE 6-BAYSIDE-OCEAN1: 港の遠くで鳴くカモメの自然な鳴き声（ワンショット） */
  private playDistantSeagullCry(levelScale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const cries = Math.random() < 0.55 ? 2 : 3;
    const baseHz = 1650 + Math.random() * 280;
    const amp = Math.max(0.015, Math.min(0.06, 0.045 * levelScale));

    let offset = 0;
    for (let i = 0; i < cries; i += 1) {
      const t0 = now + offset;
      const dur = 0.28 + Math.random() * 0.11;
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const p0 = baseHz * (1.0 - i * 0.05);
      osc.frequency.setValueAtTime(p0 * 0.92, t0);
      osc.frequency.exponentialRampToValueAtTime(p0 * 1.22, t0 + dur * 0.26);
      osc.frequency.exponentialRampToValueAtTime(p0 * 0.74, t0 + dur);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(p0 * 1.05, t0);
      bp.Q.setValueAtTime(2.6, t0);

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(amp, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
      offset += dur + 0.16 + Math.random() * 0.12;
    }
  }

  /**
   * PHASE 6-ISLAND1b: しおかぜじま専用環境音（波音・海風）を即時サイレント化する。
   */
  public stopIslandAmbientAudio(): void {
    this.islandGullTimerSec = 5.5;
    if (!this.ctx || this.disposed) return;
    const now = this.ctx.currentTime;
    if (this.islandSurfGain) {
      this.islandSurfGain.gain.cancelScheduledValues(now);
      this.islandSurfGain.gain.setTargetAtTime(0.0001, now, 0.12);
    }
    if (this.islandWindGain) {
      this.islandWindGain.gain.cancelScheduledValues(now);
      this.islandWindGain.gain.setTargetAtTime(0.0001, now, 0.12);
    }
  }

  /**
   * PHASE 6-ISLAND1b: しおかぜじま滞在時のみ再生する位置連動プロシージャル環境音。
   * - 砂浜・桟橋付近: 波音を強めにミックス
   * - ヤシの森・灯台高台: 海風とウミネコの鳴き声を強めにミックス
   */
  public updateIslandAmbientAudio(
    dt: number,
    active: boolean,
    playerX: number,
    playerZ: number,
    groundY: number,
    nightFactor: number,
  ): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.disposed
    ) {
      return;
    }
    if (!active || this.muted) {
      this.stopIslandAmbientAudio();
      return;
    }

    const mix = computeIslandAmbientMix(
      playerX,
      playerZ,
      groundY,
      this.islandMixScratch,
    );
    const now = this.ctx.currentTime;
    const safeDt = Math.min(0.1, Math.max(0, dt));

    const targetSurfGain = 0.055 + mix.surfWeight * 0.105;
    const targetSurfFreq = 380 + mix.surfWeight * 240;
    this.islandSurfGain?.gain.setTargetAtTime(targetSurfGain, now, 0.3);
    this.islandSurfLowpass?.frequency.setTargetAtTime(targetSurfFreq, now, 0.35);

    const targetWindGain = 0.018 + mix.windWeight * 0.052;
    const targetWindFreq = 340 + mix.windWeight * 240;
    this.islandWindGain?.gain.setTargetAtTime(targetWindGain, now, 0.35);
    this.islandWindBandpass?.frequency.setTargetAtTime(targetWindFreq, now, 0.4);

    // ランダム間隔の控えめなウミネコ（夜間は静かに控える）
    if (nightFactor < 0.78) {
      this.islandGullTimerSec -= safeDt;
      if (this.islandGullTimerSec <= 0) {
        const baseInterval = 11.5 - mix.birdWeight * 3.0;
        this.islandGullTimerSec = baseInterval + Math.random() * 8.5;
        const levelScale = mix.birdWeight * (1 - nightFactor * 0.7);
        this.playDistantSeagullCry(levelScale * 0.92);
      }
    }
  }

  /** PHASE 6-ISLAND1b: たからセンサーの距離段階別ソナー音（控えめで心地よい音色） */
  public playTreasureSonarPing(band: 'far' | 'close' | 'very_close'): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const freq = band === 'very_close' ? 1174.66 : band === 'close' ? 783.99 : 523.25;
    const gainPeak = band === 'very_close' ? 0.11 : band === 'close' ? 0.075 : 0.05;
    const dur = band === 'very_close' ? 0.18 : 0.24;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (band === 'very_close') {
      osc.frequency.setValueAtTime(1567.98, now + 0.07);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /** PHASE 6-ISLAND1b: 宝物発見・コンプリート時の明るいファンファーレ */
  public playTreasureDiscoveryFanfare(
    isGrandPrize: boolean,
    isAllComplete: boolean,
  ): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = isAllComplete
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
      : isGrandPrize
        ? [523.25, 659.25, 783.99, 1046.5]
        : [587.33, 739.99, 880.0];

    for (let i = 0; i < notes.length; i += 1) {
      const t0 = now + i * 0.095;
      const isLast = i === notes.length - 1;
      const dur = isLast ? 0.56 : 0.24;
      const osc = ctx.createOscillator();
      const over = ctx.createOscillator();
      const g = ctx.createGain();
      const og = ctx.createGain();
      osc.type = 'triangle';
      over.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], t0);
      over.frequency.setValueAtTime(notes[i] * 2, t0);
      og.gain.setValueAtTime(0.24, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(isLast ? 0.16 : 0.12, t0 + 0.016);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      over.connect(og);
      og.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      over.start(t0);
      osc.stop(t0 + dur + 0.03);
      over.stop(t0 + dur + 0.03);
    }
  }

  /** PHASE 6-ISLAND1b: そうがんきょう 開始/終了の軽量クリック音 */
  public playBinocularsToggle(entering: boolean): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(entering ? 320 : 480, now);
    osc.frequency.exponentialRampToValueAtTime(entering ? 620 : 280, now + 0.085);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** PHASE 6-ISLAND1b: そうがんきょう ズーム切替音 */
  public playBinocularsZoom(zoom: 1 | 2 | 4): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const base = zoom === 4 ? 760 : zoom === 2 ? 590 : 440;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.07, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  /** PHASE 6-ISLAND2a: 水上バイク常設バス（エンジン＋波切り音）を即時サイレント化 */
  public stopWatercraftAudio(): void {
    if (!this.ctx || this.disposed) return;
    const now = this.ctx.currentTime;
    if (this.watercraftEngGain) {
      this.watercraftEngGain.gain.cancelScheduledValues(now);
      this.watercraftEngGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
    if (this.watercraftSprayGain) {
      this.watercraftSprayGain.gain.cancelScheduledValues(now);
      this.watercraftSprayGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
  }

  /**
   * PHASE 6-ISLAND2a: 水上バイクの速度・ブースト・ドリフト連動エンジン音＆波切り水音を連続制御（ゼロアロケーション）。
   */
  public updateWatercraftAudio(
    active: boolean,
    speedMs: number,
    throttle01: number,
    isBoosting: boolean,
    driftIntensity: number,
    isAirborne = false,
  ): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.disposed
    ) {
      return;
    }
    if (!active || this.muted) {
      this.stopWatercraftAudio();
      return;
    }
    const now = this.ctx.currentTime;
    const spdNorm = Math.max(0, Math.min(1, Math.abs(speedMs) / 28.0));
    const thr = Math.max(0, Math.min(1, throttle01));
    const drift = Math.max(0, Math.min(1, driftIntensity));

    const airPitchMul = isAirborne ? 1.14 : 1.0;
    const baseFreq =
      (58 + spdNorm * 138 + thr * 28 + (isBoosting ? 46 : 0)) * airPitchMul;
    const engGain =
      0.045 + spdNorm * 0.095 + thr * 0.035 + (isBoosting ? 0.04 : 0);
    const engFilterFreq =
      260 + spdNorm * 950 + thr * 260 + (isBoosting ? 580 : 0);

    this.watercraftEngOsc1?.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.watercraftEngOsc2?.frequency.setTargetAtTime(baseFreq * 1.504, now, 0.06);
    this.watercraftEngFilter?.frequency.setTargetAtTime(engFilterFreq, now, 0.07);
    this.watercraftEngGain?.gain.setTargetAtTime(engGain, now, 0.08);

    const sprayBase = Math.min(
      0.24,
      0.004 + spdNorm * 0.13 + drift * 0.065 + (isBoosting ? 0.05 : 0),
    );
    const sprayGain = isAirborne ? sprayBase * 0.16 : sprayBase;
    const sprayFreq =
      420 + spdNorm * 820 + drift * 280 + (isBoosting ? 240 : 0);
    this.watercraftSprayFilter?.frequency.setTargetAtTime(sprayFreq, now, 0.08);
    this.watercraftSprayGain?.gain.setTargetAtTime(sprayGain, now, 0.09);
  }

  /** PHASE 6-ISLAND2a-4: 水上バイク ジャンプ離陸の風切り音＆上昇音 */
  public playWatercraftJumpTakeoff(boosted: boolean): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(boosted ? 280 : 220, now);
    osc.frequency.exponentialRampToValueAtTime(boosted ? 680 : 540, now + 0.24);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(boosted ? 0.13 : 0.095, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);

    if (this.pinkNoiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(460, now);
      bp.frequency.exponentialRampToValueAtTime(1850, now + 0.24);
      bp.Q.setValueAtTime(1.1, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(boosted ? 0.16 : 0.11, now + 0.03);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now, Math.random() * 0.3);
      src.stop(now + 0.3);
    }
  }

  /** PHASE 6-ISLAND2a-4: 水上バイク 着水時の迫力スプラッシュ＆船体衝撃音 */
  public playWatercraftJumpLand(intensity: number): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const k = Math.max(0.5, Math.min(2.0, intensity));

    // 船体インパクト低音
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.min(0.28, 0.13 * k), now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);

    if (this.pinkNoiseBuffer) {
      // 主スプラッシュ（ドボーン）
      const bodySrc = ctx.createBufferSource();
      bodySrc.buffer = this.pinkNoiseBuffer;
      const bodyBp = ctx.createBiquadFilter();
      bodyBp.type = 'bandpass';
      bodyBp.frequency.setValueAtTime(560, now);
      bodyBp.frequency.exponentialRampToValueAtTime(240, now + 0.44);
      bodyBp.Q.setValueAtTime(0.75, now);
      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.0001, now);
      bodyGain.gain.linearRampToValueAtTime(Math.min(0.28, 0.14 * k), now + 0.02);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.54);
      bodySrc.connect(bodyBp);
      bodyBp.connect(bodyGain);
      bodyGain.connect(this.masterGain);
      bodySrc.start(now, Math.random() * 0.4);
      bodySrc.stop(now + 0.56);

      // 飛沫ハイミスト（バシャーン！）
      const mistSrc = ctx.createBufferSource();
      mistSrc.buffer = this.pinkNoiseBuffer;
      const mistHp = ctx.createBiquadFilter();
      mistHp.type = 'highpass';
      mistHp.frequency.setValueAtTime(1450, now);
      const mistGain = ctx.createGain();
      mistGain.gain.setValueAtTime(0.0001, now);
      mistGain.gain.linearRampToValueAtTime(Math.min(0.18, 0.08 * k), now + 0.025);
      mistGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
      mistSrc.connect(mistHp);
      mistHp.connect(mistGain);
      mistGain.connect(this.masterGain);
      mistSrc.start(now, Math.random() * 0.4);
      mistSrc.stop(now + 0.48);
    }
  }

  /** PHASE 6-ISLAND2a: 海上リング通過音（コンボに応じて明るい音階が上昇） */
  public playWatercraftRingPass(combo: number): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const step = Math.max(0, Math.min(12, combo - 1));
    // 明るい長音階ペンタトニック風の半音オフセット（C D E G A C' D' E' G' A' C'' D'' E''）
    const semitones = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
    const baseHz = 523.25 * Math.pow(2, semitones[step] / 12);
    this.scheduleTone(ctx, 'sine', baseHz, now, 0.16, 0.2);
    this.scheduleTone(ctx, 'triangle', baseHz * 1.498, now + 0.045, 0.22, 0.16);
    if (combo >= 5) {
      this.scheduleTone(ctx, 'sine', baseHz * 2.0, now + 0.085, 0.24, 0.14);
    }
  }

  /** PHASE 6-ISLAND2a: ターボブースト点火ジェット音 */
  public playWatercraftBoostIgnite(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.28);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  /** PHASE 6-ISLAND2a: 障害ブイ・浅瀬・サメ接触時の衝撃＆しぶき音 */
  public playWatercraftHazardHit(isShark: boolean): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isShark ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(isShark ? 145 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(isShark ? 44 : 68, now + 0.26);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(isShark ? 0.26 : 0.18, now + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.34);

    if (this.pinkNoiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isShark ? 680 : 920, now);
      bp.Q.value = 0.9;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(isShark ? 0.22 : 0.14, now + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now, Math.random() * 0.4);
      src.stop(now + 0.4);
    }
  }

  /** PHASE 6-ISLAND2a: 海上リングチャレンジ完走ファンファーレ */
  public playWatercraftCourseFinish(rank: 'S' | 'A' | 'B' | 'C'): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes =
      rank === 'S'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : rank === 'A'
          ? [523.25, 659.25, 783.99, 1046.5]
          : [440, 554.37, 659.25];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleTone(ctx, 'sine', notes[i], now + i * 0.095, 0.34, 0.2);
      this.scheduleTone(ctx, 'triangle', notes[i] * 0.5, now + i * 0.095, 0.28, 0.08);
    }
  }

  /** FIX-ISLAND2a-POLISH: ホオジロザメ接近時の緊迫低音パルス警告音 */
  public playWatercraftSharkWarningPulse(urgency01: number): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const u = Math.max(0, Math.min(1, urgency01));
    const peak = 0.09 + u * 0.1;

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(54 + u * 10, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.22);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220 + u * 140, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(36, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.22);
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(peak * 0.85, now + 0.03);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.26);
  }

  /** PHASE 6-ISLAND2b: 釣りキャスト時の風切り音 */
  public playFishingCastWhoosh(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.whiteNoiseBuffer ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.34);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.38);
  }

  /** PHASE 6-ISLAND2b: ウキ着水・水しぶき音 */
  public playFishingSplash(intensity = 1.0): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.pinkNoiseBuffer ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const k = Math.max(0.35, Math.min(1.6, intensity));
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.24);
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16 * k, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.3);
    this.scheduleTone(ctx, 'sine', 290, now, 0.09, 0.08 * k);
  }

  /** PHASE 6-ISLAND2b: 前アタリ（チョン、チョン…）の小さなウキ音 */
  public playFishingNibblePlop(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.085);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** PHASE 6-ISLAND2b: 本アタリ「HIT!! いまだ！」合図＋水しぶき */
  public playFishingBiteHit(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    this.playFishingSplash(1.25);
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'triangle', 740, now, 0.11, 0.18);
    this.scheduleTone(ctx, 'triangle', 1108.73, now + 0.075, 0.18, 0.2);
  }

  /** PHASE 6-ISLAND2b: リール巻き上げカリカリ音（クールダウン約85ms） */
  public playFishingReelTick(tension01: number): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastFishingReelTickMs < 85) return;
    this.lastFishingReelTickMs = nowMs;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pitch = 1480 + Math.max(0, Math.min(1, tension01)) * 620;
    this.scheduleTone(ctx, 'square', pitch, now, 0.024, 0.045);
  }

  /** PHASE 6-ISLAND2b: 暴れ中の鋭いドラグ警告音（ジィィィ！） */
  public playFishingDragWarn(tension01: number): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastFishingDragWarnMs < 240) return;
    this.lastFishingDragWarnMs = nowMs;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const t = Math.max(0, Math.min(1, tension01));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(620 + t * 540, now);
    osc.frequency.linearRampToValueAtTime(520 + t * 480, now + 0.16);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.08 + t * 0.06, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  /** PHASE 6-ISLAND2b: 釣り上げファンファーレ（レア度連動） */
  public playFishingCatchFanfare(rarity: number): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes =
      rarity >= 5
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : rarity >= 3
          ? [523.25, 659.25, 783.99, 1046.5]
          : [440, 554.37, 659.25];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleTone(ctx, 'sine', notes[i], now + i * 0.085, 0.34, 0.18);
      this.scheduleTone(ctx, 'triangle', notes[i] * 0.5, now + i * 0.085, 0.28, 0.08);
    }
  }

  /** PHASE 6-ISLAND2b: 糸切れ・バラシ音 */
  public playFishingSnapFail(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'sawtooth', 420, now, 0.09, 0.14);
    this.scheduleTone(ctx, 'triangle', 260, now + 0.08, 0.22, 0.14);
    this.scheduleTone(ctx, 'sine', 180, now + 0.16, 0.26, 0.12);
  }

  /** PHASE 6-ISLAND2b: うみべBBQ調理「ジューッ！」焼き音 */
  public playBbqSizzle(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      !this.whiteNoiseBuffer ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2400, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.06, now + 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.88);
    this.scheduleTone(ctx, 'sine', 659.25, now + 0.45, 0.18, 0.12);
    this.scheduleTone(ctx, 'sine', 880, now + 0.58, 0.28, 0.14);
  }

  /** PHASE 6-ISLAND3a / 3b: 黒潮号ミステリー 発見・解読・海標解除・開門チャイムSE */
  public playKuroshioDiscoverySe(
    kind:
      | 'prologue'
      | 'clue'
      | 'stone_day'
      | 'act1_decode'
      | 'act2_decode'
      | 'act3_decode'
      | 'buoy_unlock'
      | 'act4_complete'
      | 'vault',
  ): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (kind === 'clue') {
      this.scheduleTone(ctx, 'sine', 587.33, now, 0.16, 0.12);
      this.scheduleTone(ctx, 'triangle', 880.0, now + 0.09, 0.26, 0.13);
      return;
    }
    if (kind === 'stone_day' || kind === 'vault') {
      this.scheduleTone(ctx, 'triangle', 196.0, now, 0.34, 0.13);
      this.scheduleTone(ctx, 'sine', 293.66, now + 0.14, 0.4, 0.1);
      return;
    }
    if (kind === 'prologue') {
      const notes = [329.63, 392.0, 493.88, 659.25];
      for (let i = 0; i < notes.length; i += 1) {
        this.scheduleTone(ctx, 'sine', notes[i], now + i * 0.12, 0.55, 0.12);
        this.scheduleTone(ctx, 'triangle', notes[i] * 0.5, now + i * 0.12, 0.45, 0.07);
      }
      return;
    }
    if (kind === 'act3_decode') {
      // 第3幕：神秘的な海のファンファーレ
      const notes = [392.0, 493.88, 587.33, 739.99, 987.77, 1174.66];
      for (let i = 0; i < notes.length; i += 1) {
        this.scheduleTone(ctx, 'sine', notes[i], now + i * 0.1, 0.68, 0.14);
        this.scheduleTone(ctx, 'triangle', notes[i] * 0.5, now + i * 0.1, 0.52, 0.075);
      }
      return;
    }
    if (kind === 'buoy_unlock') {
      // 第4幕：重い金属錠前が外れる解除音＋上昇トリアード
      const clank = ctx.createOscillator();
      const cg = ctx.createGain();
      clank.type = 'triangle';
      clank.frequency.setValueAtTime(220, now);
      clank.frequency.exponentialRampToValueAtTime(92, now + 0.18);
      cg.gain.setValueAtTime(0.0001, now);
      cg.gain.linearRampToValueAtTime(0.24, now + 0.015);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      clank.connect(cg);
      cg.connect(this.masterGain);
      clank.start(now);
      clank.stop(now + 0.26);
      this.scheduleTone(ctx, 'sine', 1320.0, now + 0.04, 0.22, 0.12);
      const notes = [523.25, 659.25, 783.99];
      for (let i = 0; i < notes.length; i += 1) {
        this.scheduleTone(ctx, 'sine', notes[i], now + 0.14 + i * 0.07, 0.42, 0.13);
      }
      return;
    }
    if (kind === 'act4_complete') {
      // 第4幕クリア：石扉振動＋島全体に響く重い開門チャイム
      const rumble = ctx.createOscillator();
      const rg = ctx.createGain();
      rumble.type = 'sine';
      rumble.frequency.setValueAtTime(72, now);
      rumble.frequency.exponentialRampToValueAtTime(48, now + 0.95);
      rg.gain.setValueAtTime(0.0001, now);
      rg.gain.linearRampToValueAtTime(0.22, now + 0.08);
      rg.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      rumble.connect(rg);
      rg.connect(this.masterGain);
      rumble.start(now);
      rumble.stop(now + 1.15);
      if (this.pinkNoiseBuffer) {
        const stone = ctx.createBufferSource();
        stone.buffer = this.pinkNoiseBuffer;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(220, now);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0001, now);
        sg.gain.linearRampToValueAtTime(0.14, now + 0.1);
        sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
        stone.connect(lp);
        lp.connect(sg);
        sg.connect(this.masterGain);
        stone.start(now);
        stone.stop(now + 1.0);
      }
      const notes = [261.63, 392.0, 523.25, 659.25, 1046.5];
      for (let i = 0; i < notes.length; i += 1) {
        this.scheduleTone(ctx, 'sine', notes[i], now + 0.18 + i * 0.13, 0.92, 0.15);
        this.scheduleTone(ctx, 'triangle', notes[i] * 0.5, now + 0.18 + i * 0.13, 0.72, 0.08);
      }
      return;
    }
    // act1_decode / act2_decode: 神秘的で誇らしい和音
    const notes =
      kind === 'act2_decode'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : [392.0, 493.88, 587.33, 783.99, 987.77];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleTone(ctx, 'sine', notes[i], now + i * 0.11, 0.62, 0.15);
      this.scheduleTone(ctx, 'triangle', notes[i] * 0.5, now + i * 0.11, 0.48, 0.08);
    }
  }

  /** PHASE 6-ISLAND3a: 双眼鏡 4x ロックオン解読ゲージ進行ピピッ音 */
  public playKuroshioBinocularLockTick(progress01: number): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const clamped = Math.max(0, Math.min(1, progress01));
    const freq = 660 + clamped * 520;
    this.scheduleTone(this.ctx, 'sine', freq, this.ctx.currentTime, 0.08, 0.09);
  }

  /** PHASE 6-ISLAND3c: 最終幕・時系列紋章パズル SE（tap / wrong / solve） */
  public playKuroshioPuzzleSe(kind: 'tap' | 'wrong' | 'solve'): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (kind === 'tap') {
      this.scheduleTone(ctx, 'triangle', 320, now, 0.075, 0.13);
      this.scheduleTone(ctx, 'sine', 640, now + 0.01, 0.06, 0.06);
      return;
    }
    if (kind === 'wrong') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(148, now);
      osc.frequency.linearRampToValueAtTime(102, now + 0.28);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.36);
      this.scheduleTone(ctx, 'triangle', 124, now + 0.12, 0.24, 0.12);
      return;
    }
    // solve: 4つの紋章が順番に黄金へ輝く上昇チャイム
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleTone(ctx, 'sine', notes[i], now + i * 0.16, 0.52, 0.16);
      this.scheduleTone(ctx, 'triangle', notes[i] * 2.0, now + i * 0.16, 0.32, 0.06);
    }
  }

  /** PHASE 6-ISLAND3c: 真の宝物庫 開錠シネマティック SE（4連錠前・重厚鉄扉・大発見ファンファーレ） */
  public playKuroshioVaultUnlockSe(phase: 'locks' | 'doors' | 'fanfare'): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (phase === 'locks') {
      for (let i = 0; i < 4; i += 1) {
        const t0 = now + i * 0.12;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(260 + i * 45, t0);
        osc.frequency.exponentialRampToValueAtTime(98, t0 + 0.14);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.22, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t0);
        osc.stop(t0 + 0.2);
        this.scheduleTone(ctx, 'sine', 980 + i * 160, t0 + 0.02, 0.14, 0.09);
      }
      return;
    }
    if (phase === 'doors') {
      const rumble = ctx.createOscillator();
      const rg = ctx.createGain();
      rumble.type = 'sine';
      rumble.frequency.setValueAtTime(76, now);
      rumble.frequency.exponentialRampToValueAtTime(42, now + 1.2);
      rg.gain.setValueAtTime(0.0001, now);
      rg.gain.linearRampToValueAtTime(0.24, now + 0.14);
      rg.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
      rumble.connect(rg);
      rg.connect(this.masterGain);
      rumble.start(now);
      rumble.stop(now + 1.4);
      if (this.pinkNoiseBuffer) {
        const grind = ctx.createBufferSource();
        grind.buffer = this.pinkNoiseBuffer;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(290, now);
        lp.frequency.linearRampToValueAtTime(160, now + 1.2);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0001, now);
        sg.gain.linearRampToValueAtTime(0.16, now + 0.15);
        sg.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
        grind.connect(lp);
        lp.connect(sg);
        sg.connect(this.masterGain);
        grind.start(now);
        grind.stop(now + 1.3);
      }
      return;
    }
    // fanfare: 重厚で感動的な大発見ファンファーレ
    const chordTimes = [0.0, 0.18, 0.36, 0.56, 0.88];
    const leadNotes = [392.0, 523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < leadNotes.length; i += 1) {
      const t0 = now + chordTimes[i];
      const dur = i === leadNotes.length - 1 ? 1.55 : 0.42;
      const amp = i === leadNotes.length - 1 ? 0.2 : 0.15;
      this.scheduleTone(ctx, 'triangle', leadNotes[i], t0, dur, amp);
      this.scheduleTone(ctx, 'sine', leadNotes[i] * 0.5, t0, dur, amp * 0.62);
      if (i === leadNotes.length - 1) {
        this.scheduleTone(ctx, 'sine', 1318.51, t0 + 0.04, 1.45, 0.12);
        this.scheduleTone(ctx, 'sine', 1567.98, t0 + 0.08, 1.45, 0.11);
      }
    }
  }

  /** PHASE 6-ISLAND3c: テレビ局風ニュース速報テロップの控えめな4音チャイム */
  public playNewsFlashChime(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = [1046.5, 1318.51, 1567.98, 2093.0];
    for (let i = 0; i < notes.length; i += 1) {
      this.scheduleTone(ctx, 'sine', notes[i], now + i * 0.11, 0.46, 0.095);
    }
  }

  /** PHASE 6-ISLAND3d: 自宅テレビ『ベイサイド・イブニングニュース』ジングル＆カット切替SE */
  public playTvNewsJingle(kind: 'open' | 'cut'): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (kind === 'open') {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      for (let i = 0; i < notes.length; i += 1) {
        this.scheduleTone(ctx, 'triangle', notes[i], now + i * 0.085, 0.36, 0.068);
        this.scheduleTone(ctx, 'sine', notes[i], now + i * 0.085, 0.42, 0.052);
      }
      return;
    }
    this.scheduleTone(ctx, 'sine', 880.0, now, 0.18, 0.048);
    this.scheduleTone(ctx, 'sine', 1174.66, now + 0.06, 0.22, 0.045);
  }

  /** FIX-ISLAND2a-POLISH: ホオジロザメ飛びかかり（大水柱＋咬みつき衝撃音） */
  public playWatercraftSharkBreachAttack(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1) 水柱爆発＆急潜航サブベース
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.46);
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.32, now + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.54);

    if (this.pinkNoiseBuffer) {
      const splash = ctx.createBufferSource();
      splash.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now);
      bp.frequency.exponentialRampToValueAtTime(1250, now + 0.18);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.85);
      bp.Q.value = 0.72;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.3, now + 0.04);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
      splash.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      splash.start(now, 0.12);
      splash.stop(now + 0.95);
    }

    // 2) 跳躍頂点〜着水付近での重い衝撃・咬みつき音 (+0.36s)
    const hitAt = now + 0.36;
    const bite = ctx.createOscillator();
    const bg = ctx.createGain();
    bite.type = 'sawtooth';
    bite.frequency.setValueAtTime(175, hitAt);
    bite.frequency.exponentialRampToValueAtTime(42, hitAt + 0.24);
    const blp = ctx.createBiquadFilter();
    blp.type = 'lowpass';
    blp.frequency.setValueAtTime(640, hitAt);
    bg.gain.setValueAtTime(0.0001, hitAt);
    bg.gain.linearRampToValueAtTime(0.26, hitAt + 0.015);
    bg.gain.exponentialRampToValueAtTime(0.0001, hitAt + 0.28);
    bite.connect(blp);
    blp.connect(bg);
    bg.connect(this.masterGain);
    bite.start(hitAt);
    bite.stop(hitAt + 0.3);

    if (this.pinkNoiseBuffer) {
      const crunch = ctx.createBufferSource();
      crunch.buffer = this.pinkNoiseBuffer;
      const cbp = ctx.createBiquadFilter();
      cbp.type = 'bandpass';
      cbp.frequency.setValueAtTime(980, hitAt);
      cbp.Q.value = 1.1;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, hitAt);
      cg.gain.linearRampToValueAtTime(0.24, hitAt + 0.012);
      cg.gain.exponentialRampToValueAtTime(0.0001, hitAt + 0.24);
      crunch.connect(cbp);
      cbp.connect(cg);
      cg.connect(this.masterGain);
      crunch.start(hitAt, 0.35);
      crunch.stop(hitAt + 0.26);
    }
  }

  /** FIX-ISLAND2a-POLISH: サメの危険ゾーンを振り切ったときの爽快 SE */
  public playWatercraftSharkEscape(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'sine', 587.33, now, 0.16, 0.18);
    this.scheduleTone(ctx, 'triangle', 587.33 * 1.5, now + 0.01, 0.14, 0.08);
    this.scheduleTone(ctx, 'sine', 880.0, now + 0.11, 0.26, 0.2);
    this.scheduleTone(ctx, 'triangle', 880.0 * 1.5, now + 0.12, 0.22, 0.09);
  }

  /** PHASE 6-BAYSIDE-OCEAN1: イルカの水面ジャンプ＆しぶき＋軽やかな鳴き声 */
  public playDolphinSplash(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastDolphinSplashMs < 360) return;
    this.lastDolphinSplashMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // ザバッという水しぶき
    if (this.pinkNoiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, now);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.48);
      bp.Q.value = 0.95;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now, Math.random() * 0.6);
      src.stop(now + 0.56);
    }

    // イルカの愛らしい高音ホイッスル（控えめ）
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const startHz = 2100 + Math.random() * 450;
    osc.frequency.setValueAtTime(startHz, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(startHz * 1.42, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(startHz * 0.92, now + 0.28);
    g.gain.setValueAtTime(0.0001, now + 0.04);
    g.gain.linearRampToValueAtTime(0.045, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now + 0.04);
    osc.stop(now + 0.33);
  }

  /** PHASE 6-BAYSIDE-OCEAN1: 巨大クジラの大ジャンプ着水＆豪快な水柱音 */
  public playWhaleSplash(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 水面を叩く重厚な低音インパクト
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(108, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.55);
    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.linearRampToValueAtTime(0.32, now + 0.025);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.68);

    // 大きく立ち上がるザバーッという2秒の水柱・泡音
    if (this.pinkNoiseBuffer) {
      const splash = ctx.createBufferSource();
      splash.buffer = this.pinkNoiseBuffer;
      splash.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, now);
      lp.frequency.exponentialRampToValueAtTime(340, now + 2.0);
      lp.Q.value = 0.7;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, now);
      sg.gain.linearRampToValueAtTime(0.28, now + 0.08);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 2.15);
      splash.connect(lp);
      lp.connect(sg);
      sg.connect(this.masterGain);
      splash.start(now, Math.random() * 0.5);
      splash.stop(now + 2.2);
    }
  }

  /** PHASE 6-BAYSIDE-OCEAN1: 巨大ザトウクジラの穏やかで神秘的な鳴き声（ホエールソング） */
  public playWhaleCall(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);
    lp.Q.value = 2.4;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.16, now + 0.35);
    env.gain.setValueAtTime(0.14, now + 1.45);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 2.45);

    lp.connect(env);
    env.connect(this.masterGain);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(185, now);
    osc1.frequency.exponentialRampToValueAtTime(310, now + 0.75);
    osc1.frequency.exponentialRampToValueAtTime(148, now + 2.35);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(370, now);
    osc2.frequency.exponentialRampToValueAtTime(618, now + 0.75);
    osc2.frequency.exponentialRampToValueAtTime(294, now + 2.35);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.28, now);

    osc1.connect(lp);
    osc2.connect(g2);
    g2.connect(lp);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 2.5);
    osc2.stop(now + 2.5);
  }

  /** PHASE 6-BAYSIDE-OCEAN1: 打ち上げ花火の打ち上げ音（「ヒューッ」） */
  public playFireworkLaunch(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const whistle = ctx.createOscillator();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(480 + Math.random() * 90, now);
    whistle.frequency.exponentialRampToValueAtTime(1750 + Math.random() * 240, now + 0.96);

    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.0001, now);
    wg.gain.linearRampToValueAtTime(0.055, now + 0.14);
    wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);
    whistle.connect(wg);
    wg.connect(this.masterGain);
    whistle.start(now);
    whistle.stop(now + 1.02);

    if (this.pinkNoiseBuffer) {
      const fizz = ctx.createBufferSource();
      fizz.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1200, now);
      bp.frequency.exponentialRampToValueAtTime(2600, now + 0.92);
      bp.Q.value = 1.8;
      const fg = ctx.createGain();
      fg.gain.setValueAtTime(0.0001, now);
      fg.gain.linearRampToValueAtTime(0.04, now + 0.1);
      fg.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
      fizz.connect(bp);
      bp.connect(fg);
      fg.connect(this.masterGain);
      fizz.start(now, Math.random() * 0.5);
      fizz.stop(now + 0.98);
    }
  }

  /** PHASE 6-BAYSIDE-OCEAN1: 打ち上げ花火の破裂音（「ドンッ」＋パチパチ余韻） */
  public playFireworkBurst(intensity01 = 0.85): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastFireworkBurstMs < 140) return;
    this.lastFireworkBurstMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const scale = Math.max(0.45, Math.min(1.15, intensity01));

    // 低音の胸に響く「ドンッ！」
    const boom = ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(118, now);
    boom.frequency.exponentialRampToValueAtTime(34, now + 0.42);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, now);
    bg.gain.linearRampToValueAtTime(0.32 * scale, now + 0.015);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    boom.connect(bg);
    bg.connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 0.7);

    // 炸裂ノイズ＆湾上の余韻
    if (this.pinkNoiseBuffer) {
      const burst = ctx.createBufferSource();
      burst.buffer = this.pinkNoiseBuffer;
      burst.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, now);
      lp.frequency.exponentialRampToValueAtTime(280, now + 1.55);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.24 * scale, now + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 1.65);
      burst.connect(lp);
      lp.connect(ng);
      ng.connect(this.masterGain);
      burst.start(now, Math.random() * 0.7);
      burst.stop(now + 1.7);
    }

    // パチパチ広がる星火のきらめき（軽い高域ノイズバースト2発）
    if (this.whiteNoiseBuffer) {
      for (let i = 0; i < 2; i += 1) {
        const t0 = now + 0.16 + i * 0.19;
        const cr = ctx.createBufferSource();
        cr.buffer = this.whiteNoiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(3400 + i * 700, t0);
        hp.Q.value = 1.6;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.0001, t0);
        cg.gain.linearRampToValueAtTime(0.065 * scale, t0 + 0.02);
        cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);
        cr.connect(hp);
        hp.connect(cg);
        cg.connect(this.masterGain);
        cr.start(t0, Math.random() * 0.5);
        cr.stop(t0 + 0.4);
      }
    }
  }

  /** PHASE 6-BAYSIDE-OCEAN1: クルーズ中のカメラシャッター音＋発見ごほうびチャイム */
  public playCameraShutter(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // カシャッ！（2連メカシャッタークリック）
    if (this.whiteNoiseBuffer) {
      for (const offset of [0.0, 0.055]) {
        const t0 = now + offset;
        const src = ctx.createBufferSource();
        src.buffer = this.whiteNoiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(offset === 0 ? 2900 : 2100, t0);
        bp.Q.value = 2.0;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.22, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.042);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.masterGain);
        src.start(t0, Math.random() * 0.4);
        src.stop(t0 + 0.05);
      }
    }

    // 明るい発見チャイム（ド→ミ→ソ）
    this.scheduleTone(ctx, 'sine', 659.25, now + 0.11, 0.11, 0.16);
    this.scheduleTone(ctx, 'sine', 880.0, now + 0.18, 0.14, 0.18);
    this.scheduleTone(ctx, 'sine', 1318.5, now + 0.26, 0.28, 0.19);
  }

  /** PHASE 5-LOOP1: ミッション受注・開始時の軽快な開始音（ワンショット） */
  public playMissionStart(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'triangle', 440, now, 0.09, 0.2);
    this.scheduleTone(ctx, 'triangle', 554.37, now + 0.065, 0.09, 0.22);
    this.scheduleTone(ctx, 'sine', 659.25, now + 0.13, 0.22, 0.24);
  }

  /** PHASE 5-LOOP1: ショップアンロック購入・カラー適用時の心地よいチャイム（ワンショット） */
  public playUnlockPurchase(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'triangle', 587.33, now, 0.09, 0.22);
    this.scheduleTone(ctx, 'triangle', 880.0, now + 0.075, 0.11, 0.24);
    this.scheduleTone(ctx, 'sine', 1174.66, now + 0.15, 0.32, 0.24);
  }

  /**
   * PHASE 5-F2: 時間帯連動の自然・街環境音スケジューラ（ゼロアロケーション更新）。
   * - 昼 (DAY): ときどき爽やかな小鳥のさえずり（公園付近ではやや賑やか）
   * - 夕方 (SUNSET): 時折「カー、カー」と夕暮れのカラスの鳴き声（切替直後にも自然に響く）
   * - 夜 (NIGHT): 静かな夜の街気配（風音控えめ）＋ 心地よい虫の声（スズムシ／コオロギ系）
   * - ミュートボタン・iPad WebKit アンロック・雨天時の自然減衰と完全連動。
   */
  public updateAmbientWildlife(
    dt: number,
    timeOfDay: TimeOfDayMode,
    rainAmount: number,
    nearPark: boolean,
  ): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.disposed
    ) {
      return;
    }

    // 時間帯に応じた街の風・背景環境音の静けさ調整（夜は落ち着いて静かに）
    if (this.ambientGain) {
      const targetAmbient =
        timeOfDay === 'night' ? 0.11 : timeOfDay === 'sunset' ? 0.15 : 0.18;
      this.ambientGain.gain.setTargetAtTime(targetAmbient, this.ctx.currentTime, 0.35);
    }

    if (this.muted) return;

    if (this.lastWildlifeTimeMode !== timeOfDay) {
      this.lastWildlifeTimeMode = timeOfDay;
      // 夕方へ切り替えた直後は約 1.6 秒で印象的なカラスの鳴き声を一度響かせる
      this.wildlifeEventTimerSec =
        timeOfDay === 'sunset'
          ? 1.6
          : timeOfDay === 'night'
            ? 2.2
            : timeOfDay === 'morning'
              ? 1.8
              : 2.8;
    }

    // 強い雨天時は小鳥・虫の声を自然に控える
    const clampedRain = Math.max(0, Math.min(1, rainAmount));
    if (clampedRain > 0.72) return;

    this.wildlifeEventTimerSec -= Math.min(dt, 0.05);
    if (this.wildlifeEventTimerSec > 0) return;

    const rainQuietScale = 1.0 - clampedRain * 0.55;

    if (timeOfDay === 'day' || timeOfDay === 'morning') {
      const morningBoost = timeOfDay === 'morning' ? 1.08 : 1.0;
      this.playDayBirdChirp((nearPark ? 1.0 : 0.74) * rainQuietScale * morningBoost);
      this.wildlifeEventTimerSec =
        (nearPark ? 4.0 : 5.8) + Math.random() * (nearPark ? 4.4 : 5.8);
    } else if (timeOfDay === 'sunset') {
      this.playSunsetCrowCaw(rainQuietScale);
      this.wildlifeEventTimerSec = 7.2 + Math.random() * 6.8;
    } else {
      this.playNightInsectChorus((nearPark ? 1.0 : 0.76) * rainQuietScale);
      this.wildlifeEventTimerSec = 4.2 + Math.random() * 4.4;
    }
  }

  /** PHASE 5-HOME1: セーブ完了・ガレージ保管時の柔らかい3音チャイム（操作時ワンショット） */
  public playSaveChime(): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    for (let i = 0; i < freqs.length; i += 1) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], now + i * 0.075);
      gain.gain.setValueAtTime(0.0001, now + i * 0.075);
      gain.gain.linearRampToValueAtTime(0.09, now + i * 0.075 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.075 + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.3);
    }
  }

  /**
   * PHASE 5-NPC3a: NPC会話の開始・ページ送り・選択肢決定・終了時の控えめなUI単発SE。
   * 既存常設 masterGain へのワンショット接続のみ（新規常設ノード生成ゼロ）。
   */
  public playDialogueUiSe(kind: 'open' | 'advance' | 'choice' | 'close'): void {
    if (
      !this.ctx ||
      !this.masterGain ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const playTone = (
      freqHz: number,
      delaySec: number,
      durSec: number,
      peakGain: number,
    ) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqHz, now + delaySec);
      gain.gain.setValueAtTime(0.0001, now + delaySec);
      gain.gain.linearRampToValueAtTime(peakGain, now + delaySec + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delaySec + durSec);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + delaySec);
      osc.stop(now + delaySec + durSec + 0.015);
    };

    if (kind === 'open') {
      playTone(440.0, 0, 0.13, 0.055);
      playTone(554.37, 0.055, 0.16, 0.052);
    } else if (kind === 'advance') {
      playTone(587.33, 0, 0.075, 0.042);
    } else if (kind === 'choice') {
      playTone(523.25, 0, 0.11, 0.048);
      playTone(659.25, 0.05, 0.14, 0.05);
    } else {
      playTone(493.88, 0, 0.095, 0.04);
      playTone(392.0, 0.055, 0.13, 0.036);
    }
  }

  /** 昼の小鳥のさえずり（スズメ・シジュウカラ風の軽快な2〜4音チープ） */
  private playDayBirdChirp(levelScale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const master = this.masterGain;

    const noteCount = 2 + Math.floor(Math.random() * 3); // 2..4音
    const baseHz = 2750 + Math.random() * 950;
    const gainLevel = Math.max(0.03, Math.min(0.15, 0.11 * levelScale));

    let cursor = 0;
    for (let i = 0; i < noteCount; i += 1) {
      const t0 = now + cursor;
      const dur = 0.068 + Math.random() * 0.048;
      const rise = i % 2 === 0;
      const fStart = baseHz * (rise ? 0.94 : 1.18) * (0.96 + Math.random() * 0.08);
      const fEnd = baseHz * (rise ? 1.24 : 0.88);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainLevel, t0 + dur * 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);

      cursor += dur + 0.055 + Math.random() * 0.085;
    }
  }

  /**
   * 夕方（SUNSET）の象徴的なカラスの鳴き声（「カー、カー…（カー）」）。
   * 声帯FM粗さ変調（~54Hz）＋2連フォルマントフィルタ（1020Hz / 1820Hz）で
   * 夕焼けの空から響く乾いたリアルな鳴き声を合成する。
   */
  private playSunsetCrowCaw(levelScale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const master = this.masterGain;

    const cawCount = Math.random() < 0.45 ? 3 : 2;
    const pitchBase = 555 + Math.random() * 75;
    const distAtten = (0.72 + Math.random() * 0.28) * levelScale;

    let offset = 0;
    for (let i = 0; i < cawCount; i += 1) {
      const t0 = now + offset;
      const dur = 0.36 + Math.random() * 0.09;
      const cawPitch = pitchBase * (1.0 - i * 0.035);
      const peakGain = 0.16 * distAtten * (1.0 - i * 0.12);

      // 声帯キャリア（ノコギリ波）＋声帯ガラつき FM 変調 (54Hz)
      const carrier = ctx.createOscillator();
      carrier.type = 'sawtooth';
      carrier.frequency.setValueAtTime(cawPitch * 0.94, t0);
      carrier.frequency.linearRampToValueAtTime(cawPitch * 1.1, t0 + dur * 0.26);
      carrier.frequency.exponentialRampToValueAtTime(cawPitch * 0.78, t0 + dur);

      const raspLfo = ctx.createOscillator();
      raspLfo.type = 'sine';
      raspLfo.frequency.setValueAtTime(52 + Math.random() * 10, t0);
      const raspDepth = ctx.createGain();
      raspDepth.gain.setValueAtTime(78, t0);
      raspLfo.connect(raspDepth);
      raspDepth.connect(carrier.frequency);

      // カラス特有の2連嘴フォルマント共鳴（1020Hz & 1820Hz）
      const formant1 = ctx.createBiquadFilter();
      formant1.type = 'bandpass';
      formant1.frequency.setValueAtTime(1020, t0);
      formant1.frequency.exponentialRampToValueAtTime(840, t0 + dur);
      formant1.Q.setValueAtTime(2.9, t0);

      const formant2 = ctx.createBiquadFilter();
      formant2.type = 'bandpass';
      formant2.frequency.setValueAtTime(1820, t0);
      formant2.frequency.exponentialRampToValueAtTime(1480, t0 + dur);
      formant2.Q.setValueAtTime(3.4, t0);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.linearRampToValueAtTime(peakGain, t0 + 0.045);
      g1.gain.setValueAtTime(peakGain * 0.85, t0 + dur * 0.64);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, t0);
      g2.gain.linearRampToValueAtTime(peakGain * 0.62, t0 + 0.04);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.92);

      carrier.connect(formant1);
      carrier.connect(formant2);
      formant1.connect(g1);
      formant2.connect(g2);
      g1.connect(master);
      g2.connect(master);

      carrier.start(t0);
      raspLfo.start(t0);
      carrier.stop(t0 + dur + 0.04);
      raspLfo.stop(t0 + dur + 0.04);

      offset += dur + 0.24 + Math.random() * 0.16;
    }
  }

  /** 夜（NIGHT）の静かな虫の声（スズムシ・コオロギ系の柔らかな高域トレモロ鳴き） */
  private playNightInsectChorus(levelScale: number): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const master = this.masterGain;

    const dur = 1.15 + Math.random() * 0.55;
    const baseHz = Math.random() < 0.5 ? 3920 : 4260;
    const tremoloHz = 24 + Math.random() * 8;
    const peakGain = Math.max(0.012, Math.min(0.055, 0.04 * levelScale));

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(baseHz, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(baseHz * 1.006, now);

    // 柔らかな鈴虫トレモロ（AM変調）
    const ampModNode = ctx.createGain();
    ampModNode.gain.setValueAtTime(0.55, now);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(tremoloHz, now);
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.setValueAtTime(0.45, now);
    lfo.connect(lfoDepth);
    lfoDepth.connect(ampModNode.gain);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.22);
    env.gain.setValueAtTime(peakGain * 0.9, now + dur - 0.28);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc1.connect(ampModNode);
    osc2.connect(ampModNode);
    ampModNode.connect(env);
    env.connect(master);

    osc1.start(now);
    osc2.start(now);
    lfo.start(now);
    osc1.stop(now + dur + 0.04);
    osc2.stop(now + dur + 0.04);
    lfo.stop(now + dur + 0.04);
  }

  /**
   * 徒歩移動中の足音テンポを更新し、Walk (~0.50s) / Run (~0.32s) 間隔で足音を鳴らす。
   * PHASE 5-HOME3: isIndoorSoft=true（自宅室内・靴脱ぎ状態）時はフローリング／畳の静音ソフトステップ音へ切替。
   * PHASE 5-KONBINI1: isIndoorHard=true（コンビニ店内ハードフロア）時は落ち着いた屋内タイル床靴音へ切替。
   * 足音が発生したフレームは true を返す（水たまり水しぶき同期用）。
   */
  public updateFootsteps(
    dt: number,
    isGrounded: boolean,
    horizontalSpeed: number,
    isRunning: boolean,
    isIndoorSoft = false,
    isIndoorHard = false,
  ): boolean {
    if (!isGrounded || horizontalSpeed < 0.35) {
      this.wasMovingOnFoot = false;
      this.footstepTimer = 0;
      return false;
    }

    const interval = isRunning ? 0.32 : 0.5;

    if (!this.wasMovingOnFoot) {
      // 歩き出し直後は少し早めに1歩目を鳴らす
      this.wasMovingOnFoot = true;
      this.footstepTimer = interval * 0.65;
    }

    this.footstepTimer += dt;
    if (this.footstepTimer >= interval) {
      this.footstepTimer -= interval;
      this.playFootstep(isRunning, isIndoorSoft, isIndoorHard);
      return true;
    }
    return false;
  }

  /** 足音ワンショット（屋外アスファルト / 自宅靴下ソフト / コンビニ屋内ハードタイル、iPad スピーカー中音域最適化） */
  public playFootstep(
    isRunning: boolean,
    isIndoorSoft = false,
    isIndoorHard = false,
  ): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    if (!this.whiteNoiseBuffer) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.footstepAlternate = !this.footstepAlternate;

    const jitter = 0.92 + Math.random() * 0.16;
    const sideTone = this.footstepAlternate ? 1.04 : 0.96;

    if (isIndoorSoft) {
      // PHASE 5-HOME3: 自宅室内（靴脱ぎ状態）のフローリング／畳ソフトステップ音
      const brushSrc = ctx.createBufferSource();
      brushSrc.buffer = this.pinkNoiseBuffer ?? this.whiteNoiseBuffer;

      const brushLp = ctx.createBiquadFilter();
      brushLp.type = 'lowpass';
      brushLp.frequency.setValueAtTime((isRunning ? 560 : 410) * jitter * sideTone, now);
      brushLp.Q.setValueAtTime(0.7, now);

      const brushGain = ctx.createGain();
      const peakBrush = isRunning ? 0.115 : 0.072;
      brushGain.gain.setValueAtTime(0.0001, now);
      brushGain.gain.linearRampToValueAtTime(peakBrush, now + 0.012);
      brushGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.078);

      brushSrc.connect(brushLp);
      brushLp.connect(brushGain);
      brushGain.connect(this.masterGain);
      const offset = Math.random() * Math.max(0.1, brushSrc.buffer.duration - 0.15);
      brushSrc.start(now, offset, 0.09);

      // 柔らかい木床・畳の低めソフトタップ（132Hz → 64Hz）
      const softOsc = ctx.createOscillator();
      softOsc.type = 'sine';
      softOsc.frequency.setValueAtTime((isRunning ? 142 : 122) * jitter, now);
      softOsc.frequency.exponentialRampToValueAtTime(62, now + 0.055);

      const softGain = ctx.createGain();
      const peakSoft = isRunning ? 0.19 : 0.125;
      softGain.gain.setValueAtTime(0.0001, now);
      softGain.gain.linearRampToValueAtTime(peakSoft, now + 0.009);
      softGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);

      softOsc.connect(softGain);
      softGain.connect(this.masterGain);
      softOsc.start(now);
      softOsc.stop(now + 0.074);
      return;
    }

    if (isIndoorHard) {
      // PHASE 5-KONBINI1: コンビニ店内のPタイル／ハードフロア靴音（アスファルト砂利感を抑えた落ち着いたクリアなタップ）
      const scuffSrc = ctx.createBufferSource();
      scuffSrc.buffer = this.pinkNoiseBuffer ?? this.whiteNoiseBuffer;

      const scuffBp = ctx.createBiquadFilter();
      scuffBp.type = 'bandpass';
      scuffBp.frequency.setValueAtTime((isRunning ? 1320 : 1080) * jitter * sideTone, now);
      scuffBp.Q.setValueAtTime(2.1, now);

      const scuffGain = ctx.createGain();
      const peakScuff = isRunning ? 0.14 : 0.095;
      scuffGain.gain.setValueAtTime(0.0001, now);
      scuffGain.gain.linearRampToValueAtTime(peakScuff, now + 0.005);
      scuffGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);

      scuffSrc.connect(scuffBp);
      scuffBp.connect(scuffGain);
      scuffGain.connect(this.masterGain);
      const offset = Math.random() * Math.max(0.1, scuffSrc.buffer.duration - 0.12);
      scuffSrc.start(now, offset, 0.06);

      const tileOsc = ctx.createOscillator();
      tileOsc.type = 'triangle';
      tileOsc.frequency.setValueAtTime((isRunning ? 290 : 245) * jitter * sideTone, now);
      tileOsc.frequency.exponentialRampToValueAtTime(115, now + 0.036);

      const tileGain = ctx.createGain();
      const peakTile = isRunning ? 0.24 : 0.175;
      tileGain.gain.setValueAtTime(0.0001, now);
      tileGain.gain.linearRampToValueAtTime(peakTile, now + 0.004);
      tileGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.044);

      tileOsc.connect(tileGain);
      tileGain.connect(this.masterGain);
      tileOsc.start(now);
      tileOsc.stop(now + 0.05);
      return;
    }

    // 1. 地面の擦れ・靴底のアタック（中音域バンドパスノイズ 680Hz〜1100Hz）
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.whiteNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(
      (isRunning ? 980 : 760) * jitter * sideTone,
      now,
    );
    filter.Q.setValueAtTime(1.2, now);

    const noiseGain = ctx.createGain();
    const peakNoise = isRunning ? 0.34 : 0.24;
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(peakNoise, now + 0.008);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);

    noiseSrc.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.masterGain);

    const offset = Math.random() * Math.max(0.1, this.whiteNoiseBuffer.duration - 0.15);
    noiseSrc.start(now, offset, 0.088);

    // 2. 靴底の着地タップ（iPad スピーカーで明確に鳴る 190Hz〜240Hz → 95Hz ピッチドロップ）
    const thudOsc = ctx.createOscillator();
    thudOsc.type = 'triangle';
    const startFreq = (isRunning ? 235 : 190) * jitter;
    thudOsc.frequency.setValueAtTime(startFreq, now);
    thudOsc.frequency.exponentialRampToValueAtTime(95, now + 0.052);

    const thudGain = ctx.createGain();
    const peakThud = isRunning ? 0.36 : 0.26;
    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.linearRampToValueAtTime(peakThud, now + 0.005);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.058);

    thudOsc.connect(thudGain);
    thudGain.connect(this.masterGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.064);
  }

  /**
   * PHASE 5-KONBINI1: 日本のコンビニ風・爽やかな2音電子入店チャイム（イベント発火単発SE・3.5秒クールダウン）。
   * - 消音時・未アンロック時・破棄済みでも安全にノーオペレーション。
   * - 新規常設 Web Audio ノードは一切追加しない。
   */
  public playKonbiniChime(): boolean {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return false;
    }
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastKonbiniChimeTimeMs < 3500) {
      return false;
    }
    this.lastKonbiniChimeTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    // 爽やかな2音電子チャイム（ピン・ポーン: A5 880.0Hz → F#5 739.99Hz、ベル倍音付き）
    const notes = [
      { start: 0.0, freq: 880.0, dur: 0.26, gain: 0.22 },
      { start: 0.17, freq: 739.99, dur: 0.38, gain: 0.24 },
    ];

    for (let i = 0; i < notes.length; i += 1) {
      const n = notes[i];
      const t0 = now + n.start;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, t0);

      const overtone = ctx.createOscillator();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(n.freq * 2.0, t0);

      const overGain = ctx.createGain();
      overGain.gain.setValueAtTime(0.0001, t0);
      overGain.gain.linearRampToValueAtTime(n.gain * 0.22, t0 + 0.008);
      overGain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur * 0.55);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(n.gain, t0 + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);

      osc.connect(env);
      overtone.connect(overGain);
      overGain.connect(env);
      env.connect(this.masterGain);

      osc.start(t0);
      osc.stop(t0 + n.dur + 0.02);
      overtone.start(t0);
      overtone.stop(t0 + n.dur * 0.6 + 0.02);
    }

    return true;
  }

  /**
   * PHASE 5-ATM1: コンビニ ATM 操作・取引確定用の軽量電子音 SE（イベント発火単発のみ・常設ノード増加0）。
   * - 消音時・未アンロック時・破棄済みでも無エラーで false を返す。
   */
  public playAtmBeep(kind: 'tap' | 'success' | 'error' = 'success'): boolean {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return false;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes =
      kind === 'tap'
        ? [{ start: 0, freq: 1174.66, dur: 0.055, gain: 0.14 }]
        : kind === 'error'
          ? [
              { start: 0, freq: 329.63, dur: 0.09, gain: 0.16 },
              { start: 0.095, freq: 246.94, dur: 0.14, gain: 0.16 },
            ]
          : [
              // 取引完了: ピッ・ポーン（C6 → E6 の清潔な電子確認音）
              { start: 0, freq: 1046.5, dur: 0.085, gain: 0.16 },
              { start: 0.085, freq: 1318.51, dur: 0.16, gain: 0.18 },
            ];

    for (let i = 0; i < notes.length; i += 1) {
      const n = notes[i];
      const t0 = now + n.start;
      const osc = ctx.createOscillator();
      osc.type = kind === 'error' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(n.freq, t0);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(n.gain, t0 + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);

      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + n.dur + 0.015);
    }

    return true;
  }

  /**
   * PHASE 5-KONBINI2: コンビニレジ操作・購入確定用の単発効果音 SE（常設ノード追加 0）。
   * - purchase: バーコードスキャン音（ピッ）＋軽やかなレジベル音（チーン）
   * - error: 残高不足・操作不可の低い2音ブザー
   * - tap: 軽い操作タップ音
   * - correct: けいさんモード正解時の明るいピンポン和音（PHASE 5-KONBINI3b）
   * - hint: けいさんモード不正解時のやさしい促し音（PHASE 5-KONBINI3b）
   */
  public playKonbiniRegisterSe(
    kind: 'purchase' | 'error' | 'tap' | 'correct' | 'hint' = 'purchase',
  ): boolean {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return false;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (kind === 'purchase') {
      // バーコード「ピッ」(2093Hz) → 明るいレジベル「チーン」(1568Hz + 3136Hz)
      const scanOsc = ctx.createOscillator();
      scanOsc.type = 'sine';
      scanOsc.frequency.setValueAtTime(2093.0, now);
      const scanEnv = ctx.createGain();
      scanEnv.gain.setValueAtTime(0.0001, now);
      scanEnv.gain.linearRampToValueAtTime(0.14, now + 0.006);
      scanEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);
      scanOsc.connect(scanEnv);
      scanEnv.connect(this.masterGain);
      scanOsc.start(now);
      scanOsc.stop(now + 0.08);

      const bellStart = now + 0.085;
      const bellOsc = ctx.createOscillator();
      bellOsc.type = 'sine';
      bellOsc.frequency.setValueAtTime(1567.98, bellStart);
      const bellOver = ctx.createOscillator();
      bellOver.type = 'triangle';
      bellOver.frequency.setValueAtTime(3135.96, bellStart);

      const overGain = ctx.createGain();
      overGain.gain.setValueAtTime(0.0001, bellStart);
      overGain.gain.linearRampToValueAtTime(0.07, bellStart + 0.008);
      overGain.gain.exponentialRampToValueAtTime(0.0001, bellStart + 0.16);

      const bellEnv = ctx.createGain();
      bellEnv.gain.setValueAtTime(0.0001, bellStart);
      bellEnv.gain.linearRampToValueAtTime(0.18, bellStart + 0.008);
      bellEnv.gain.exponentialRampToValueAtTime(0.0001, bellStart + 0.28);

      bellOsc.connect(bellEnv);
      bellOver.connect(overGain);
      overGain.connect(bellEnv);
      bellEnv.connect(this.masterGain);

      bellOsc.start(bellStart);
      bellOsc.stop(bellStart + 0.3);
      bellOver.start(bellStart);
      bellOver.stop(bellStart + 0.18);
      return true;
    }

    const notes =
      kind === 'tap'
        ? [{ start: 0, freq: 1174.66, dur: 0.05, gain: 0.13 }]
        : kind === 'correct'
          ? [
              { start: 0, freq: 880.0, dur: 0.09, gain: 0.15 },
              { start: 0.085, freq: 1174.66, dur: 0.11, gain: 0.16 },
              { start: 0.175, freq: 1567.98, dur: 0.2, gain: 0.17 },
            ]
          : kind === 'hint'
            ? [
                { start: 0, freq: 523.25, dur: 0.08, gain: 0.11 },
                { start: 0.085, freq: 440.0, dur: 0.11, gain: 0.1 },
              ]
            : [
                { start: 0, freq: 329.63, dur: 0.085, gain: 0.15 },
                { start: 0.09, freq: 246.94, dur: 0.13, gain: 0.15 },
              ];
    for (let i = 0; i < notes.length; i += 1) {
      const n = notes[i];
      const t0 = now + n.start;
      const osc = ctx.createOscillator();
      osc.type = kind === 'error' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(n.freq, t0);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(n.gain, t0 + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + n.dur + 0.015);
    }

    return true;
  }

  /**
   * PHASE 5-KONBINI2: コンビニ商品の飲食時単発効果音 SE（常設ノード追加 0）。
   * - food: 軽やかな2拍のもぐもぐ・満足トーン
   * - drink: 爽やかなごくりスイープ（エナジードリンク時は明るい上昇和音を付与）
   */
  public playKonbiniConsumeSe(
    category: 'food' | 'drink',
    isBoost = false,
  ): boolean {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return false;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (category === 'drink') {
      const gulps = [
        { start: 0.0, f0: 420, f1: 640, dur: 0.085, gain: 0.14 },
        { start: 0.11, f0: 490, f1: 760, dur: 0.095, gain: 0.15 },
      ];
      for (let i = 0; i < gulps.length; i += 1) {
        const g = gulps[i];
        const t0 = now + g.start;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(g.f0, t0);
        osc.frequency.exponentialRampToValueAtTime(g.f1, t0 + g.dur);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(g.gain, t0 + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + g.dur);
        osc.connect(env);
        env.connect(this.masterGain);
        osc.start(t0);
        osc.stop(t0 + g.dur + 0.015);
      }

      if (isBoost) {
        // エナジードリンク専用：爽快な上昇アルペジオ (C6 -> E6 -> G6)
        const boostNotes = [
          { start: 0.21, freq: 1046.5, dur: 0.1, gain: 0.14 },
          { start: 0.27, freq: 1318.51, dur: 0.11, gain: 0.15 },
          { start: 0.33, freq: 1567.98, dur: 0.18, gain: 0.16 },
        ];
        for (let i = 0; i < boostNotes.length; i += 1) {
          const n = boostNotes[i];
          const t0 = now + n.start;
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(n.freq, t0);
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, t0);
          env.gain.linearRampToValueAtTime(n.gain, t0 + 0.008);
          env.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);
          osc.connect(env);
          env.connect(this.masterGain);
          osc.start(t0);
          osc.stop(t0 + n.dur + 0.015);
        }
      }
      return true;
    }

    // food: 柔らかく軽やかな2拍の食事音＋ほっとする余韻
    const bites = [
      { start: 0.0, freq: 330, dur: 0.07, gain: 0.13 },
      { start: 0.095, freq: 440, dur: 0.08, gain: 0.14 },
      { start: 0.195, freq: 587.33, dur: 0.14, gain: 0.12 },
    ];
    for (let i = 0; i < bites.length; i += 1) {
      const b = bites[i];
      const t0 = now + b.start;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(b.freq, t0);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(b.gain, t0 + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + b.dur);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + b.dur + 0.015);
    }

    return true;
  }

  /**
   * PHASE 5-KONBINI3a: コンビニ買い物カゴ操作・未精算引き止め警告・警察通報の単発効果音 SE（常設ノード追加 0）。
   * - basket_add: カゴへ入れる軽快な上向きトーン
   * - basket_remove: 棚へ戻す穏やかな下向きトーン
   * - clerk_stop: 未精算退出時の店員引き止め単発警告音
   * - police_report: 逃走確定・通報時の緊急単発アラート音
   */
  public playKonbiniAlertSe(
    kind: 'basket_add' | 'basket_remove' | 'clerk_stop' | 'police_report',
  ): boolean {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return false;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (kind === 'basket_add' || kind === 'basket_remove') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const f0 = kind === 'basket_add' ? 660 : 620;
      const f1 = kind === 'basket_add' ? 920 : 440;
      const dur = 0.065;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.12, now + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.015);
      return true;
    }

    const notes =
      kind === 'clerk_stop'
        ? [
            { start: 0.0, freq: 987.77, dur: 0.09, gain: 0.16 },
            { start: 0.105, freq: 739.99, dur: 0.09, gain: 0.16 },
            { start: 0.21, freq: 987.77, dur: 0.13, gain: 0.17 },
          ]
        : [
            { start: 0.0, freq: 1174.66, dur: 0.085, gain: 0.18 },
            { start: 0.095, freq: 1567.98, dur: 0.085, gain: 0.19 },
            { start: 0.19, freq: 1174.66, dur: 0.085, gain: 0.18 },
            { start: 0.285, freq: 1567.98, dur: 0.15, gain: 0.2 },
          ];
    for (let i = 0; i < notes.length; i += 1) {
      const n = notes[i];
      const t0 = now + n.start;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, t0);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(n.gain, t0 + 0.007);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + n.dur + 0.015);
    }
    return true;
  }

  /**
   * PHASE 5-HOME3: 自宅水道（キッチン／洗面）＆2Fレインシャワーの常設連続水音更新（ゼロアロケーション・毎フレーム新規ノード生成0）。
   * 自宅28m以遠・停止・ミュート時は 0.0001 へ高速減衰し100%無音復帰する。
   */
  public updateHomeWaterAudio(faucetLevel01: number, showerLevel01: number): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.disposed
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const fLvl = this.muted ? 0 : Math.max(0, Math.min(1, faucetLevel01));
    const sLvl = this.muted ? 0 : Math.max(0, Math.min(1, showerLevel01));

    if (this.homeFaucetGain) {
      const targetF = fLvl > 0.005 ? fLvl * 0.26 : 0.0001;
      this.homeFaucetGain.gain.setTargetAtTime(targetF, now, fLvl > 0.005 ? 0.07 : 0.06);
    }
    if (this.homeShowerGain) {
      const targetS = sLvl > 0.005 ? sLvl * 0.28 : 0.0001;
      this.homeShowerGain.gain.setTargetAtTime(targetS, now, sLvl > 0.005 ? 0.1 : 0.08);
    }
  }

  /** PHASE 5-HOME3: 玄関で靴を脱ぐ／履くときの軽い布・スニーカー着脱SE */
  public playShoeChange(takingOff: boolean): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastShoeChangeTimeMs < 350) return;
    this.lastShoeChangeTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const buf = this.pinkNoiseBuffer ?? this.whiteNoiseBuffer;
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(takingOff ? 640 : 820, now);
      bp.Q.setValueAtTime(1.1, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, Math.random() * Math.max(0.1, buf.duration - 0.2), 0.18);
    }

    // 2回トントンと靴を揃える／履くソフトタップ
    for (let i = 0; i < 2; i += 1) {
      const t = now + i * 0.095;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const f0 = takingOff ? 185 - i * 24 : 155 + i * 28;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(75, t + 0.05);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.15, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.068);
    }
  }

  /** PHASE 5-HOME3: リビングTVの電源ON/チャンネル切替/OFFリモコン電子音 */
  public playTvSwitch(turningOn: boolean): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastTvSwitchTimeMs < 180) return;
    this.lastTvSwitchTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const gain = ctx.createGain();
    if (turningOn) {
      osc.frequency.setValueAtTime(587.3, now);
      osc.frequency.setValueAtTime(880.0, now + 0.055);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.17);
    } else {
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(310, now + 0.09);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.12);
    }
  }

  /** PHASE 5-HOME3: 冷蔵庫マグネットパッキン扉の開閉SE */
  public playFridgeDoor(opening: boolean): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastFridgeDoorTimeMs < 220) return;
    this.lastFridgeDoorTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const gain = ctx.createGain();
    if (opening) {
      // マグネットパッキンが外れる軽い「ポフッ」
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.095);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    } else {
      // パッキンが吸い付く重めの「ドスンッ」
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.085);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.115);
    }
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.125);
  }

  /** PHASE 5-HOME3: 1F 独立トイレのリアルな洗浄流水＋タンク給水ワンショットSE */
  public playToiletFlush(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastToiletFlushTimeMs < 2600) return;
    this.lastToiletFlushTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pink = this.pinkNoiseBuffer ?? this.whiteNoiseBuffer;
    const white = this.whiteNoiseBuffer ?? this.pinkNoiseBuffer;
    if (!pink || !white) return;

    // 1. 渦を巻くメイン洗浄水流（0.0s -> 2.4s、低〜中域周波数スイープ）
    const rushSrc = ctx.createBufferSource();
    rushSrc.buffer = pink;
    rushSrc.loop = true;

    const rushBp = ctx.createBiquadFilter();
    rushBp.type = 'bandpass';
    rushBp.frequency.setValueAtTime(620, now);
    rushBp.frequency.exponentialRampToValueAtTime(1180, now + 0.45);
    rushBp.frequency.exponentialRampToValueAtTime(420, now + 1.55);
    rushBp.frequency.exponentialRampToValueAtTime(260, now + 2.35);
    rushBp.Q.setValueAtTime(1.15, now);

    const rushGain = ctx.createGain();
    rushGain.gain.setValueAtTime(0.0001, now);
    rushGain.gain.linearRampToValueAtTime(0.32, now + 0.16);
    rushGain.gain.setValueAtTime(0.28, now + 0.95);
    rushGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.45);

    rushSrc.connect(rushBp);
    rushBp.connect(rushGain);
    rushGain.connect(this.masterGain);
    rushSrc.start(now, 0.1);
    rushSrc.stop(now + 2.5);

    // 2. 給水・しぶき高域（0.35s -> 2.7s、静かにタンクへ給水して止まる余韻）
    const fillSrc = ctx.createBufferSource();
    fillSrc.buffer = white;
    fillSrc.loop = true;

    const fillBp = ctx.createBiquadFilter();
    fillBp.type = 'bandpass';
    fillBp.frequency.setValueAtTime(2400, now + 0.15);
    fillBp.frequency.exponentialRampToValueAtTime(3200, now + 1.8);
    fillBp.Q.setValueAtTime(1.8, now);

    const fillGain = ctx.createGain();
    fillGain.gain.setValueAtTime(0.0001, now);
    fillGain.gain.linearRampToValueAtTime(0.075, now + 0.4);
    fillGain.gain.setValueAtTime(0.05, now + 1.9);
    fillGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.75);

    fillSrc.connect(fillBp);
    fillBp.connect(fillGain);
    fillGain.connect(this.masterGain);
    fillSrc.start(now, 0.4);
    fillSrc.stop(now + 2.8);
  }

  /** HOME-05: 自宅ソファ・書斎チェアへの着座・起立時のクッション音＆布擦れSE */
  public playHomeSeat(sittingDown: boolean): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastHomeSeatTimeMs < 260) return;
    this.lastHomeSeatTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const oscGain = ctx.createGain();
    if (sittingDown) {
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.exponentialRampToValueAtTime(64, now + 0.14);
      oscGain.gain.setValueAtTime(0.0001, now);
      oscGain.gain.linearRampToValueAtTime(0.16, now + 0.015);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    } else {
      osc.frequency.setValueAtTime(84, now);
      osc.frequency.exponentialRampToValueAtTime(132, now + 0.11);
      oscGain.gain.setValueAtTime(0.0001, now);
      oscGain.gain.linearRampToValueAtTime(0.12, now + 0.015);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.125);
    }
    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);

    const pink = this.pinkNoiseBuffer ?? this.whiteNoiseBuffer;
    if (pink) {
      const rustleSrc = ctx.createBufferSource();
      rustleSrc.buffer = pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(sittingDown ? 720 : 980, now);
      bp.Q.setValueAtTime(1.2, now);
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.0001, now);
      rg.gain.linearRampToValueAtTime(0.06, now + 0.025);
      rg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      rustleSrc.connect(bp);
      bp.connect(rg);
      rg.connect(this.masterGain);
      rustleSrc.start(now, 0.05);
      rustleSrc.stop(now + 0.19);
    }
  }

  /** HOME-07B: 2F シャワー入浴開始時の水栓クリック＆温水立ち上がりSE */
  public playHomeShowerStart(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastHomeShowerTimeMs < 800) return;
    this.lastHomeShowerTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. 混合栓レバーのカチッという操作音
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(1350, now);
    clickOsc.frequency.exponentialRampToValueAtTime(520, now + 0.045);
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.0001, now);
    clickGain.gain.linearRampToValueAtTime(0.14, now + 0.006);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    clickOsc.connect(clickGain);
    clickGain.connect(this.masterGain);
    clickOsc.start(now);
    clickOsc.stop(now + 0.07);

    // 2. パイプを通るお湯の立ち上がりスイープ
    const white = this.whiteNoiseBuffer ?? this.pinkNoiseBuffer;
    if (white) {
      const surgeSrc = ctx.createBufferSource();
      surgeSrc.buffer = white;
      surgeSrc.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(480, now + 0.04);
      bp.frequency.exponentialRampToValueAtTime(2100, now + 0.45);
      bp.Q.setValueAtTime(1.0, now);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, now + 0.03);
      sg.gain.linearRampToValueAtTime(0.12, now + 0.24);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
      surgeSrc.connect(bp);
      bp.connect(sg);
      sg.connect(this.masterGain);
      surgeSrc.start(now + 0.03, 0.15);
      surgeSrc.stop(now + 0.72);
    }
  }

  /** HOME-07B: シャワー完了時の清潔・リフレッシュ 3音チャイムSE */
  public playHomeShowerComplete(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastHomeShowerTimeMs < 800) return;
    this.lastHomeShowerTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = [659.25, 880.0, 1174.66]; // E5 -> A5 -> D6 の爽やかな上昇和音
    for (let i = 0; i < notes.length; i += 1) {
      const t0 = now + i * 0.095;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    }
  }

  /** HOME-12: クローゼット着替え決定時の衣擦れ＆決定トーンSE */
  public playOutfitChange(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastOutfitChangeTimeMs < 220) return;
    this.lastOutfitChangeTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const white = this.whiteNoiseBuffer ?? this.pinkNoiseBuffer;
    if (white) {
      const clothSrc = ctx.createBufferSource();
      clothSrc.buffer = white;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(2400, now + 0.14);
      bp.Q.setValueAtTime(1.4, now);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, now);
      cg.gain.linearRampToValueAtTime(0.085, now + 0.025);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      clothSrc.connect(bp);
      bp.connect(cg);
      cg.connect(this.masterGain);
      clothSrc.start(now, 0.2);
      clothSrc.stop(now + 0.19);
    }

    const chimeOsc = ctx.createOscillator();
    chimeOsc.type = 'triangle';
    chimeOsc.frequency.setValueAtTime(587.33, now + 0.04);
    chimeOsc.frequency.setValueAtTime(880.0, now + 0.12);
    const chimeGain = ctx.createGain();
    chimeGain.gain.setValueAtTime(0.0001, now + 0.04);
    chimeGain.gain.linearRampToValueAtTime(0.09, now + 0.06);
    chimeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    chimeOsc.connect(chimeGain);
    chimeGain.connect(this.masterGain);
    chimeOsc.start(now + 0.04);
    chimeOsc.stop(now + 0.27);
  }

  /**
   * PHASE 5-F3a: 水たまりを踏んだときの自然な水はね音（ピチャッ／バシャッ）。
   * 共有ホワイトノイズの周波数スイープ＋極短水泡チャープで構成。
   */
  public playFootPuddleSplash(intensity01 = 0.7, isRunning = false): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    if (!this.whiteNoiseBuffer) return;

    const nowMs = performance.now();
    if (nowMs - this.lastFootSplashTimeMs < 155) return;
    this.lastFootSplashTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const clamped = Math.max(0.25, Math.min(1.0, intensity01));
    const jitter = 0.9 + Math.random() * 0.2;

    // 1. 水膜の飛沫ノイズ（1.2kHz -> 2.7kHz へ立ち上がりつつ減衰する「ピチャッ」）
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.whiteNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime((isRunning ? 1450 : 1180) * jitter, now);
    bp.frequency.exponentialRampToValueAtTime((isRunning ? 2900 : 2350) * jitter, now + 0.065);
    bp.frequency.exponentialRampToValueAtTime(1100, now + 0.16);
    bp.Q.setValueAtTime(1.4, now);

    const nGain = ctx.createGain();
    const peak = (isRunning ? 0.34 : 0.24) * clamped;
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(peak, now + 0.012);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + (isRunning ? 0.19 : 0.145));

    noiseSrc.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.masterGain);
    const offset = Math.random() * Math.max(0.1, this.whiteNoiseBuffer.duration - 0.25);
    noiseSrc.start(now, offset, 0.21);

    // 2. 水面の小さな泡跳ねチャープ（420Hz -> 920Hz）
    const dropOsc = ctx.createOscillator();
    dropOsc.type = 'sine';
    dropOsc.frequency.setValueAtTime(420 * jitter, now);
    dropOsc.frequency.exponentialRampToValueAtTime(920 * jitter, now + 0.055);

    const dropGain = ctx.createGain();
    dropGain.gain.setValueAtTime(0.0001, now);
    dropGain.gain.linearRampToValueAtTime(0.11 * clamped, now + 0.008);
    dropGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.062);

    dropOsc.connect(dropGain);
    dropGain.connect(this.masterGain);
    dropOsc.start(now);
    dropOsc.stop(now + 0.07);
  }

  /**
   * PHASE 5-F3a: 車・バイク・自転車が水たまりを通過したときのタイヤ水はね音（シャーッ／ザバーッ）。
   */
  public playTirePuddleSplash(speedKmh: number, isTwoWheeled = false): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    if (!this.pinkNoiseBuffer || !this.whiteNoiseBuffer) return;

    const nowMs = performance.now();
    if (nowMs - this.lastTireSplashTimeMs < 230) return;
    this.lastTireSplashTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const speedNorm = Math.max(0.15, Math.min(1.0, Math.abs(speedKmh) / 75.0));
    const dur = 0.22 + (1.0 - speedNorm) * 0.14;
    const jitter = 0.92 + Math.random() * 0.16;

    // 1. 水幕を切るハイドロ・スプラッシュ（バンドパス・ホワイトノイズ「シャーッ」）
    const spraySrc = ctx.createBufferSource();
    spraySrc.buffer = this.whiteNoiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime((isTwoWheeled ? 1650 : 1250) * jitter, now);
    hp.frequency.exponentialRampToValueAtTime(
      (isTwoWheeled ? 2600 : 2150) * jitter + speedNorm * 650,
      now + dur * 0.35,
    );
    hp.frequency.exponentialRampToValueAtTime(860, now + dur);
    hp.Q.setValueAtTime(0.85, now);

    const sprayGain = ctx.createGain();
    const peak = (isTwoWheeled ? 0.24 : 0.36) * (0.35 + speedNorm * 0.65);
    sprayGain.gain.setValueAtTime(0.0001, now);
    sprayGain.gain.linearRampToValueAtTime(peak, now + 0.028);
    sprayGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    spraySrc.connect(hp);
    hp.connect(sprayGain);
    sprayGain.connect(this.masterGain);
    const offW = Math.random() * Math.max(0.1, this.whiteNoiseBuffer.duration - 0.45);
    spraySrc.start(now, offW, dur + 0.04);

    // 2. 四輪車の厚みある水圧ザバーッ成分（ピンクノイズ中低域）
    if (!isTwoWheeled) {
      const bodySrc = ctx.createBufferSource();
      bodySrc.buffer = this.pinkNoiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(720 + speedNorm * 520, now);

      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(0.0001, now);
      bGain.gain.linearRampToValueAtTime(0.26 * (0.35 + speedNorm * 0.65), now + 0.032);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.95);

      bodySrc.connect(lp);
      lp.connect(bGain);
      bGain.connect(this.masterGain);
      const offP = Math.random() * Math.max(0.1, this.pinkNoiseBuffer.duration - 0.45);
      bodySrc.start(now, offP, dur + 0.04);
    }
  }

  /** ジャンプ着地音ワンショット */
  public playLanding(impactSpeed: number): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    if (!this.whiteNoiseBuffer) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const intensity = Math.max(0.35, Math.min(1, impactSpeed / 9.0));

    // 中低音インパクト（215Hz → 88Hz）
    const thudOsc = ctx.createOscillator();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(215 + intensity * 45, now);
    thudOsc.frequency.exponentialRampToValueAtTime(88, now + 0.1);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.linearRampToValueAtTime(0.38 * intensity, now + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    thudOsc.connect(thudGain);
    thudGain.connect(this.masterGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.13);

    // 砂利・舗装の着地ノイズ
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.whiteNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920, now);
    filter.Q.setValueAtTime(0.9, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(0.3 * intensity, now + 0.01);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.115);

    noiseSrc.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.masterGain);

    const offset = Math.random() * Math.max(0.1, this.whiteNoiseBuffer.duration - 0.2);
    noiseSrc.start(now, offset, 0.135);
  }

  /** 建物・ガードレール・街灯・他車両との衝突音ワンショット（5-Fix3: 無傷デッドゾーン時は軽いコツン音のみ） */
  public playVehicleImpact(
    impactSpeed: number,
    incidence = 1.0,
    damage?: number,
  ): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    if (!this.whiteNoiseBuffer) return;

    const nowMs = performance.now();
    if (nowMs - this.lastImpactTimeMs < 200) return;
    this.lastImpactTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 5-Fix3: クリーピング〜徐行の無傷ゾーン（damage <= 0）は金属クラッシュ音を出さず軽いコツン音のみ
    if (damage !== undefined && damage <= 0) {
      const softGainLevel = Math.max(
        0.06,
        Math.min(0.16, (impactSpeed / 5.0) * 0.14),
      );
      const softOsc = ctx.createOscillator();
      softOsc.type = 'triangle';
      softOsc.frequency.setValueAtTime(155, now);
      softOsc.frequency.exponentialRampToValueAtTime(64, now + 0.085);

      const softGain = ctx.createGain();
      softGain.gain.setValueAtTime(0.0001, now);
      softGain.gain.linearRampToValueAtTime(softGainLevel, now + 0.005);
      softGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

      softOsc.connect(softGain);
      softGain.connect(this.masterGain);
      softOsc.start(now);
      softOsc.stop(now + 0.11);
      return;
    }

    const clampedInc = Math.max(0.25, Math.min(1, incidence));
    const intensity = Math.max(
      0.22,
      Math.min(1, (impactSpeed / 22.0) * (0.55 + 0.45 * clampedInc)),
    );

    // 1. ボディの低中音インパクト（240Hz → 72Hz）
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(240 + intensity * 75, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(72, now + 0.19);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.52 * intensity, now + 0.005);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(this.masterGain);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.26);

    // 2. 金属ボディの歪み・クラッシュリンギング（高次倍音ペア）
    const metalOsc1 = ctx.createOscillator();
    metalOsc1.type = 'sawtooth';
    metalOsc1.frequency.setValueAtTime(520 + intensity * 260, now);
    metalOsc1.frequency.exponentialRampToValueAtTime(195, now + 0.14);

    const metalFilter = ctx.createBiquadFilter();
    metalFilter.type = 'bandpass';
    metalFilter.frequency.setValueAtTime(1250 + intensity * 650, now);
    metalFilter.Q.setValueAtTime(3.2, now);

    const metalGain = ctx.createGain();
    metalGain.gain.setValueAtTime(0.0001, now);
    metalGain.gain.linearRampToValueAtTime(0.28 * intensity, now + 0.004);
    metalGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    metalOsc1.connect(metalFilter);
    metalFilter.connect(metalGain);
    metalGain.connect(this.masterGain);
    metalOsc1.start(now);
    metalOsc1.stop(now + 0.18);

    // 3. 金属・バンパー衝突クラッシュノイズ
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.whiteNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400 + intensity * 1200, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    filter.Q.setValueAtTime(0.85, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(0.46 * intensity, now + 0.004);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    noiseSrc.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.masterGain);

    const offset = Math.random() * Math.max(0.1, this.whiteNoiseBuffer.duration - 0.35);
    noiseSrc.start(now, offset, 0.29);
  }

  /**
   * 5-B: 車両発火カウントダウン（約2.5秒間）の緊急警告音（ピピピピ…）。
   * urgency01 (0..1) が高まるほど音程がわずかに上がり緊迫感を演出する。
   */
  public playFireWarningBeep(urgency01 = 0): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const u = Math.max(0, Math.min(1, urgency01));
    const baseFreq = 1120 + u * 340;

    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(baseFreq, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(baseFreq * 1.15, now);
    filter.Q.setValueAtTime(1.8, now);

    const gain = ctx.createGain();
    const dur = Math.max(0.055, 0.095 - u * 0.032);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.015);
  }

  /**
   * 5-B / 5-B2: 車両大爆発の衝撃音（重低音サブベース＋爆風ローパス轟音＋破片クラック、距離減衰付き）。
   */
  public playExplosion(distanceMeters = 0): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    if (!this.pinkNoiseBuffer || !this.whiteNoiseBuffer) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const atten = Math.max(0.16, Math.min(1, 1 / (1 + Math.max(0, distanceMeters - 6) * 0.03)));

    // 1a. 重低音サブベース・パンチ (84Hz -> 24Hz)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(84, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.62);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.95 * atten, now + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);

    subOsc.connect(subGain);
    subGain.connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.88);

    // 1b. 中低音ブラストドロップ (175Hz -> 36Hz、iPad 内蔵スピーカーでも迫力が出る帯域)
    const boomOsc = ctx.createOscillator();
    boomOsc.type = 'triangle';
    boomOsc.frequency.setValueAtTime(175, now);
    boomOsc.frequency.exponentialRampToValueAtTime(36, now + 0.54);

    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.0001, now);
    boomGain.gain.linearRampToValueAtTime(0.86 * atten, now + 0.012);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.76);

    boomOsc.connect(boomGain);
    boomGain.connect(this.masterGain);
    boomOsc.start(now);
    boomOsc.stop(now + 0.8);

    // 2. 轟音テール（ピンクノイズのローパス掃引 2400Hz -> 130Hz）
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = this.pinkNoiseBuffer;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.setValueAtTime(2400, now);
    rumbleFilter.frequency.exponentialRampToValueAtTime(130, now + 1.55);
    rumbleFilter.Q.setValueAtTime(1.25, now);

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.0001, now);
    rumbleGain.gain.linearRampToValueAtTime(0.88 * atten, now + 0.016);
    rumbleGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.72);

    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(this.masterGain);
    rumbleSrc.start(now, 0.1, 1.8);

    // 3. 破片・閃光の瞬間アタック（ホワイトノイズ高域）
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = this.whiteNoiseBuffer;

    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(2600, now);
    crackFilter.frequency.exponentialRampToValueAtTime(480, now + 0.36);
    crackFilter.Q.setValueAtTime(0.75, now);

    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.0001, now);
    crackGain.gain.linearRampToValueAtTime(0.6 * atten, now + 0.004);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    crackSrc.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(this.masterGain);
    crackSrc.start(now, 0.2, 0.42);
  }

  /**
   * 5-B2: 爆発で跳ね上がった車体が地面にドスンと落下する際の金属着地音（距離減衰付き）。
   */
  public playBlastThud(distanceMeters = 0): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    if (!this.whiteNoiseBuffer) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const atten = Math.max(0.12, Math.min(1, 1 / (1 + Math.max(0, distanceMeters - 6) * 0.04)));

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.55 * atten, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.whiteNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(760, now);
    filter.Q.setValueAtTime(1.1, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.32 * atten, now + 0.006);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    noiseSrc.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noiseSrc.start(now, 0.15, 0.24);
  }

  /**
   * 4-B: コイン獲得音（軽快な2音チャイム: B5 -> E6、iPad 内蔵スピーカー最適化・低遅延）。
   */
  public playCoinCollect(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1音目: B5 (987.77 Hz)
    this.scheduleTone(ctx, 'triangle', 987.77, now, 0.085, 0.28);
    this.scheduleTone(ctx, 'sine', 1975.53, now, 0.065, 0.09);

    // 2音目: E6 (1318.51 Hz) — 明るく伸びる2音目
    const t2 = now + 0.064;
    this.scheduleTone(ctx, 'triangle', 1318.51, t2, 0.25, 0.32);
    this.scheduleTone(ctx, 'sine', 2637.02, t2, 0.19, 0.11);
  }

  /**
   * 4-B: タイムアタック START / チェックポイント通過音。
   */
  public playCheckpointPass(isStart = false): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (isStart) {
      // START ゲート通過: 勢いのある3音スタートチャイム (C5 -> G5 -> C6)
      this.scheduleTone(ctx, 'triangle', 523.25, now, 0.09, 0.26);
      this.scheduleTone(ctx, 'triangle', 783.99, now + 0.065, 0.1, 0.28);
      this.scheduleTone(ctx, 'triangle', 1046.5, now + 0.13, 0.28, 0.34);
      this.scheduleTone(ctx, 'sine', 2093.0, now + 0.13, 0.22, 0.12);
    } else {
      // チェックポイント通過: 爽やかな上昇チャイム (E5 -> A5 -> C#6)
      this.scheduleTone(ctx, 'triangle', 659.25, now, 0.08, 0.24);
      this.scheduleTone(ctx, 'triangle', 880.0, now + 0.055, 0.1, 0.27);
      this.scheduleTone(ctx, 'sine', 1108.73, now + 0.11, 0.22, 0.26);
    }
  }

  /**
   * 4-B: タイムアタックゴール時のファンファーレ音（自己ベスト更新時は高音きらめき追加）。
   */
  public playTimeAttackGoal(isNewRecord = false): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 明るいファンファーレ・アルペジオ (C5 -> E5 -> G5 -> C6 和音)
    this.scheduleTone(ctx, 'triangle', 523.25, now, 0.12, 0.26);
    this.scheduleTone(ctx, 'triangle', 659.25, now + 0.09, 0.12, 0.28);
    this.scheduleTone(ctx, 'triangle', 783.99, now + 0.18, 0.14, 0.3);

    // ゴール和音（C5 + E5 + G5 + C6 の豊かな広がり）
    const chordStart = now + 0.28;
    this.scheduleTone(ctx, 'triangle', 523.25, chordStart, 0.62, 0.2);
    this.scheduleTone(ctx, 'triangle', 659.25, chordStart, 0.62, 0.2);
    this.scheduleTone(ctx, 'triangle', 783.99, chordStart, 0.62, 0.22);
    this.scheduleTone(ctx, 'triangle', 1046.5, chordStart, 0.72, 0.3);
    this.scheduleTone(ctx, 'sine', 1567.98, chordStart + 0.02, 0.56, 0.12);

    if (isNewRecord) {
      // 自己ベスト更新時の追加きらめき (E6 -> G6)
      this.scheduleTone(ctx, 'sine', 1318.51, chordStart + 0.18, 0.24, 0.2);
      this.scheduleTone(ctx, 'sine', 1567.98, chordStart + 0.3, 0.45, 0.24);
    }
  }

  /**
   * 4-B: 車体復帰（スタック脱出）時の軽快なフィードバック音。
   */
  public playVehicleRecover(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.11);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** ワンショット効果音用の軽量オシレーター再生ヘルパー */
  private scheduleTone(
    ctx: AudioContext,
    type: OscillatorType,
    freq: number,
    startTime: number,
    duration: number,
    peakGain: number,
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    const attack = Math.min(0.012, duration * 0.2);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  /**
   * PHASE 5-C1: 手続き型パトカーサイレン音（ホーン特性・距離減衰・ドップラー効果・複数台コーラス）を毎フレーム更新。
   * 既存の masterGain へ接続されているため、ミュートボタン・iPadOS Safari アンロック・バックグラウンド復帰へ完全連動。
   */
  public updatePoliceSiren(
    dt: number,
    active: boolean,
    nearestDistMeters: number,
    urgency01: number,
    closingSpeedMs: number,
    activeCruiserCount: number,
  ): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.unlocked ||
      this.disposed ||
      !this.sirenOsc1 ||
      !this.sirenOsc2 ||
      !this.sirenOsc2Gain ||
      !this.sirenHornFilter ||
      !this.sirenGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!active || nearestDistMeters > 125) {
      this.sirenGain.gain.setTargetAtTime(0.0001, now, 0.12);
      return;
    }

    const clampedUrgency = Math.max(0, Math.min(1, urgency01));
    const cycleHz = 0.28 + clampedUrgency * 0.32; // 通常ワイル ~0.28Hz -> 緊迫ワイル/イェルプ ~0.60Hz
    this.sirenPhaseSec += Math.min(dt, 0.05) * cycleHz;
    if (this.sirenPhaseSec > 1000) this.sirenPhaseSec -= 1000;

    // 滑らかな非対称サイン波スイープ（日本のパトカー風のゆっくり上がって余韻を残し下がるサイレン曲線）
    const theta = this.sirenPhaseSec * Math.PI * 2;
    const sweep = 0.5 - 0.5 * Math.cos(theta);
    const shaped = Math.pow(sweep, 0.85);

    const lowHz = 485 + clampedUrgency * 55;
    const highHz = 930 + clampedUrgency * 175;
    const doppler = Math.max(0.92, Math.min(1.09, 1 + closingSpeedMs / 340));
    const mainFreq = (lowHz + (highHz - lowHz) * shaped) * doppler;

    this.sirenOsc1.frequency.setTargetAtTime(mainFreq, now, 0.025);
    // 2台目のパトカー出動時（★3）はわずかに位相/ピッチをずらしたコーラス倍音を加える
    const secondSweep = 0.5 - 0.5 * Math.cos(theta + 1.15);
    const secondFreq = (lowHz * 0.992 + (highHz - lowHz) * secondSweep * 1.008) * doppler;
    this.sirenOsc2.frequency.setTargetAtTime(secondFreq, now, 0.03);
    this.sirenOsc2Gain.gain.setTargetAtTime(
      activeCruiserCount >= 2 ? 0.42 : 0.12,
      now,
      0.08,
    );

    // 遠距離ほど高域を落として街の奥から響くリアルな空気減衰を演出
    const distNorm = Math.max(0, Math.min(1, (nearestDistMeters - 10) / 110));
    const atten =
      nearestDistMeters <= 10
        ? 1.0
        : Math.max(
            0,
            1 / (1 + Math.pow((nearestDistMeters - 10) / 26, 1.38)) - distNorm * 0.06,
          );
    const targetGain = Math.max(
      0.0001,
      atten * (0.19 + clampedUrgency * 0.09),
    );
    const hornCenterHz = 1280 - distNorm * 460 + shaped * 180;
    this.sirenHornFilter.frequency.setTargetAtTime(hornCenterHz, now, 0.045);
    this.sirenGain.gain.setTargetAtTime(targetGain, now, 0.055);
  }

  /** PHASE 5-C1: 歩行者接触時の非グロテスクな驚き・警告 SE */
  public playPedestrianAlert(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastPedestrianAlertTimeMs < 240) return;
    this.lastPedestrianAlertTimeMs = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    // 短い驚きトーン（540Hz -> 780Hz）＋ 軽い注意ベル
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.18);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);

    this.scheduleTone(ctx, 'sine', 960, now + 0.06, 0.14, 0.16);
  }

  /** PHASE 5-C1: 手配レベル上昇時の警察無線＆警戒シグナル SE */
  public playWantedUp(level: number): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 短い無線スケルチノイズ
    if (this.whiteNoiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2100, now);
      bp.Q.setValueAtTime(2.6, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now, 0.1, 0.08);
    }

    // 緊迫感のある上昇ビープ（手配レベルに応じて音高が上がる）
    const baseHz = 520 + Math.max(0, level - 1) * 110;
    this.scheduleTone(ctx, 'sawtooth', baseHz, now + 0.04, 0.11, 0.14);
    this.scheduleTone(ctx, 'sawtooth', baseHz * 1.25, now + 0.16, 0.18, 0.17);
  }

  /** PHASE 5-C1: 逃走成功（手配解除）時の解放ジングル */
  public playEscapeSuccess(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.scheduleTone(ctx, 'triangle', 523.25, now, 0.14, 0.22); // C5
    this.scheduleTone(ctx, 'triangle', 659.25, now + 0.11, 0.16, 0.24); // E5
    this.scheduleTone(ctx, 'triangle', 783.99, now + 0.22, 0.28, 0.26); // G5
    this.scheduleTone(ctx, 'sine', 1046.5, now + 0.34, 0.42, 0.24); // C6
  }

  /** PHASE 5-C1: 確保（逮捕）成立時の重厚なスティング＋手錠クリック風 SE */
  public playArrested(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // 下降する緊張スティング
    this.scheduleTone(ctx, 'sawtooth', 392.0, now, 0.18, 0.2);
    this.scheduleTone(ctx, 'sawtooth', 311.13, now + 0.17, 0.22, 0.22);
    this.scheduleTone(ctx, 'triangle', 220.0, now + 0.36, 0.52, 0.28);
    // 金属ラッチ風の軽い二重クリック
    this.scheduleTone(ctx, 'square', 1650, now + 0.14, 0.025, 0.1);
    this.scheduleTone(ctx, 'square', 2100, now + 0.19, 0.03, 0.11);
  }

  /**
   * PHASE 5-C2: パトカー後部ドアが重く閉まるリアル効果音（Web Audio 手続き型合成）。
   * 重い鉄扉の低域衝撃＋ゴムパッキン圧縮ノイズ＋金属ラッチの「ガチャッ」を合成する。
   */
  public playCarDoorClose(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. 金属ラッチ噛み込み（「カチャッ」先行アタック）
    if (this.whiteNoiseBuffer) {
      const latchSrc = ctx.createBufferSource();
      latchSrc.buffer = this.whiteNoiseBuffer;
      const latchBp = ctx.createBiquadFilter();
      latchBp.type = 'bandpass';
      latchBp.frequency.setValueAtTime(2450, now);
      latchBp.Q.setValueAtTime(3.6, now);
      const latchGain = ctx.createGain();
      latchGain.gain.setValueAtTime(0.0001, now);
      latchGain.gain.linearRampToValueAtTime(0.32, now + 0.004);
      latchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
      latchSrc.connect(latchBp);
      latchBp.connect(latchGain);
      latchGain.connect(this.masterGain);
      latchSrc.start(now, 0.08, 0.055);
    }

    // 2. 重いドアパネルの低域ボディ衝撃（「バタン！」148Hz -> 44Hz）
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'triangle';
    thumpOsc.frequency.setValueAtTime(148, now + 0.014);
    thumpOsc.frequency.exponentialRampToValueAtTime(44, now + 0.16);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.0001, now + 0.012);
    thumpGain.gain.linearRampToValueAtTime(0.76, now + 0.02);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    thumpOsc.connect(thumpGain);
    thumpGain.connect(this.masterGain);
    thumpOsc.start(now + 0.012);
    thumpOsc.stop(now + 0.24);

    // 3. サブ低音の車室密閉圧（88Hz -> 32Hz）
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(88, now + 0.014);
    subOsc.frequency.exponentialRampToValueAtTime(32, now + 0.19);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now + 0.012);
    subGain.gain.linearRampToValueAtTime(0.62, now + 0.022);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    subOsc.connect(subGain);
    subGain.connect(this.masterGain);
    subOsc.start(now + 0.012);
    subOsc.stop(now + 0.26);

    // 4. ドア枠の密閉ダンプノイズ（ピンクノイズ・ローパス 520Hz -> 120Hz）
    if (this.pinkNoiseBuffer) {
      const bodyNoise = ctx.createBufferSource();
      bodyNoise.buffer = this.pinkNoiseBuffer;
      const bodyLp = ctx.createBiquadFilter();
      bodyLp.type = 'lowpass';
      bodyLp.frequency.setValueAtTime(520, now + 0.014);
      bodyLp.frequency.exponentialRampToValueAtTime(120, now + 0.19);
      const bodyNoiseGain = ctx.createGain();
      bodyNoiseGain.gain.setValueAtTime(0.0001, now + 0.014);
      bodyNoiseGain.gain.linearRampToValueAtTime(0.46, now + 0.024);
      bodyNoiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      bodyNoise.connect(bodyLp);
      bodyLp.connect(bodyNoiseGain);
      bodyNoiseGain.connect(this.masterGain);
      bodyNoise.start(now + 0.014, 0.2, 0.24);
    }

    // 5. ドアロック確定の短いクリック音（後追い 0.095s）
    this.scheduleTone(ctx, 'square', 1320, now + 0.095, 0.022, 0.09);
  }

  /**
   * PHASE 5-C2: パトカー連行発進時のエンジン加速＆路面離脱音（約 1.8 秒で自然フェードアウト）。
   */
  public playPoliceDeparture(): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = 1.85;

    // 重めのセダン V6/V8 エンジン加速スイープ（58Hz -> 136Hz -> ドップラー低下 102Hz）
    const engOsc1 = ctx.createOscillator();
    engOsc1.type = 'sawtooth';
    engOsc1.frequency.setValueAtTime(58, now);
    engOsc1.frequency.exponentialRampToValueAtTime(138, now + 1.15);
    engOsc1.frequency.exponentialRampToValueAtTime(104, now + dur);

    const engOsc2 = ctx.createOscillator();
    engOsc2.type = 'triangle';
    engOsc2.frequency.setValueAtTime(116, now);
    engOsc2.frequency.exponentialRampToValueAtTime(274, now + 1.15);
    engOsc2.frequency.exponentialRampToValueAtTime(206, now + dur);

    const engLp = ctx.createBiquadFilter();
    engLp.type = 'lowpass';
    engLp.frequency.setValueAtTime(280, now);
    engLp.frequency.exponentialRampToValueAtTime(760, now + 0.95);
    engLp.frequency.exponentialRampToValueAtTime(320, now + dur);
    engLp.Q.setValueAtTime(1.1, now);

    const engGain = ctx.createGain();
    engGain.gain.setValueAtTime(0.0001, now);
    engGain.gain.linearRampToValueAtTime(0.32, now + 0.22);
    engGain.gain.linearRampToValueAtTime(0.24, now + 1.05);
    engGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    engOsc1.connect(engLp);
    engOsc2.connect(engLp);
    engLp.connect(engGain);
    engGain.connect(this.masterGain);

    engOsc1.start(now);
    engOsc2.start(now);
    engOsc1.stop(now + dur + 0.04);
    engOsc2.stop(now + dur + 0.04);

    // タイヤが舗装を蹴って走り去るロードノイズ
    if (this.pinkNoiseBuffer) {
      const roadSrc = ctx.createBufferSource();
      roadSrc.buffer = this.pinkNoiseBuffer;
      const roadBp = ctx.createBiquadFilter();
      roadBp.type = 'bandpass';
      roadBp.frequency.setValueAtTime(360, now);
      roadBp.frequency.exponentialRampToValueAtTime(640, now + 0.9);
      roadBp.frequency.exponentialRampToValueAtTime(280, now + dur);
      roadBp.Q.setValueAtTime(0.85, now);

      const roadGain = ctx.createGain();
      roadGain.gain.setValueAtTime(0.0001, now);
      roadGain.gain.linearRampToValueAtTime(0.22, now + 0.3);
      roadGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      roadSrc.connect(roadBp);
      roadBp.connect(roadGain);
      roadGain.connect(this.masterGain);
      roadSrc.start(now, 0.35, dur + 0.05);
    }
  }

  /** PHASE 5-F3c-2: ブランコ吊り金具の控えめな金属きしみ音ワンショット */
  public playSwingCreak(intensity01 = 0.6): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const lvl = Math.max(0.15, Math.min(1, intensity01));

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const baseHz = 820 + Math.random() * 140;
    osc.frequency.setValueAtTime(baseHz, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 1.18, now + 0.065);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.92, now + 0.14);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(baseHz * 1.05, now);
    bp.Q.setValueAtTime(6.0, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055 * lvl, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

    osc.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** PHASE 5-F3c-2: ブランコ最下点通過時の爽やかな風切り音ワンショット */
  public playSwingWhoosh(intensity01 = 0.6): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed ||
      !this.pinkNoiseBuffer
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const lvl = Math.max(0.2, Math.min(1, intensity01));

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(320, now);
    bp.frequency.exponentialRampToValueAtTime(760 + lvl * 280, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(260, now + 0.34);
    bp.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14 * lvl, now + 0.11);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    const off = Math.random() * Math.max(0.1, this.pinkNoiseBuffer.duration - 0.5);
    src.start(now, off, 0.38);
  }

  /** PHASE 5-F3c-2: すべり台滑走時のシューッという滑走音ワンショット */
  public playSlideWhoosh(durationSec = 1.25, isConcrete = false): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed ||
      !this.pinkNoiseBuffer
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = Math.max(0.65, Math.min(2.2, durationSec));

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const startHz = isConcrete ? 620 : 880;
    const peakHz = isConcrete ? 1080 : 1420;
    bp.frequency.setValueAtTime(startHz, now);
    bp.frequency.exponentialRampToValueAtTime(peakHz, now + dur * 0.45);
    bp.frequency.exponentialRampToValueAtTime(380, now + dur);
    bp.Q.setValueAtTime(1.25, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.12);
    gain.gain.linearRampToValueAtTime(0.16, now + dur * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    const off = Math.random() * Math.max(0.1, this.pinkNoiseBuffer.duration - dur - 0.2);
    src.start(now, off, dur + 0.05);
  }

  /** PHASE 5-F3c-2: スプリング木馬のコイルばね弾み音ワンショット */
  public playSpringBounce(intensity01 = 0.65): void {
    if (
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain ||
      !this.unlocked ||
      this.muted ||
      this.disposed
    ) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const lvl = Math.max(0.2, Math.min(1, intensity01));

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135 + lvl * 35, now);
    osc.frequency.exponentialRampToValueAtTime(225 + lvl * 55, now + 0.065);
    osc.frequency.exponentialRampToValueAtTime(122, now + 0.19);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(680, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16 * lvl, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  /**
   * 5-A / 5-WTH1: 雨天（小雨・本降り）の強度と車内状態に応じて雨音を滑らかに制御する。
   * 毎フレーム呼ばれても変化時のみ Web Audio パラメータをスケジュール（ゼロアロケーション・新規ノード生成0）。
   */
  public updateRainAudio(
    rainIntensity: number,
    isInsideClosedVehicle = false,
  ): void {
    const clamped = Math.max(0, Math.min(1, rainIntensity));
    const active = clamped > 0.02;
    const cabinChanged = isInsideClosedVehicle !== this.rainInsideVehicle;
    const activeChanged = active !== this.rainActive;
    const intensityChanged =
      Math.abs(clamped - this.rainLastAppliedIntensity) > 0.015;

    this.rainIntensity = clamped;
    this.rainInsideVehicle = isInsideClosedVehicle;
    this.rainActive = active;

    if (activeChanged || cabinChanged || intensityChanged) {
      this.syncRainPlayback(cabinChanged);
    }
  }

  /**
   * 5-A 互換ラッパー: ブール指定で雨音のON/OFFを切り替える。
   */
  public setRainActive(active: boolean): void {
    this.updateRainAudio(active ? 1.0 : 0.0, this.rainInsideVehicle);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rainStopTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.rainStopTimerId);
      this.rainStopTimerId = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.handleGlobalUserGesture, true);
      window.removeEventListener('touchend', this.handleGlobalUserGesture, true);
      window.removeEventListener('touchstart', this.handleGlobalUserGesture, true);
      window.removeEventListener('keydown', this.handleGlobalUserGesture, true);
    }
    this.silentUnlockBuffer = null;

    const stopSafely = (node: { stop: () => void } | null) => {
      if (!node) return;
      try {
        node.stop();
      } catch {
        // 既に停止済み
      }
    };

    stopSafely(this.ambientSource);
    stopSafely(this.ambientLfo);
    stopSafely(this.engineOsc1);
    stopSafely(this.engineOsc2);
    stopSafely(this.engineHarmonicOsc);
    stopSafely(this.enginePulseLfo);
    stopSafely(this.bikePulseSource);
    stopSafely(this.bikeGrowlOsc1);
    stopSafely(this.bikeGrowlOsc2);
    stopSafely(this.bikeLopeLfo);
    stopSafely(this.bikeWindSource);
    stopSafely(this.roadSource);
    stopSafely(this.skidSource);
    stopSafely(this.rainBodySource);
    stopSafely(this.rainPatterSource);
    stopSafely(this.rainLfo);
    stopSafely(this.rainSwellLfo);
    stopSafely(this.sirenOsc1);
    stopSafely(this.sirenOsc2);
    stopSafely(this.bicycleChainSource);
    stopSafely(this.fountainFlowSource);
    stopSafely(this.fountainSplashSource);
    stopSafely(this.fountainLfo);
    stopSafely(this.homeFaucetSource);
    stopSafely(this.homeFaucetHissSource);
    stopSafely(this.homeShowerSource);
    stopSafely(this.homeShowerMistSource);
    stopSafely(this.oceanSurfSource);
    stopSafely(this.oceanSurfLfo);
    stopSafely(this.cruiseEngineOsc1);
    stopSafely(this.cruiseEngineOsc2);
    stopSafely(this.cruiseEngineLfo);
    stopSafely(this.cruiseWakeSource);
    stopSafely(this.islandSurfSource);
    stopSafely(this.islandSurfLfo);
    stopSafely(this.islandWindSource);
    stopSafely(this.islandWindLfo);
    stopSafely(this.watercraftEngOsc1);
    stopSafely(this.watercraftEngOsc2);
    stopSafely(this.watercraftSpraySource);
    this.rainBodySource = null;
    this.rainPatterSource = null;

    if (this.ctx) {
      const ctx = this.ctx;
      ctx.removeEventListener('statechange', this.handleContextStateChange);
      this.ctx = null;
      void ctx.close().catch(() => {});
    }
  }

  /**
   * PHASE 5-QA: iPadOS Safari / Chrome (WebKit) 向けの極小無音バッファ（1サンプル）同期再生。
   * ミュート状態に関わらず音量 0 の無音バッファを destination へ同期再生し、WebKit の
   * オーディオハードウェアアンロック／interrupted 復帰を確実化する。
   */
  private playSilentUnlockBuffer(ctx: AudioContext): void {
    try {
      if (!this.silentUnlockBuffer) {
        const sampleRate = Math.max(8000, Math.min(48000, ctx.sampleRate || 22050));
        this.silentUnlockBuffer = ctx.createBuffer(1, 1, sampleRate);
      }
      const src = ctx.createBufferSource();
      src.buffer = this.silentUnlockBuffer;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // 状態遷移中例外を保護
    }
  }

  /**
   * iPadOS Safari の同期アンロック兼・短い確認チャイム音（440Hz→660Hz）。
   * 同一ユーザー操作から touchstart / pointerdown / touchend が連続発火しても
   * 重複鳴動しないようデバウンスしつつ、ミュート OFF 時のみ確認チャイムを発音する。
   */
  private playConfirmationChime(
    ctx: AudioContext,
    audible: boolean,
    bypassDebounce: boolean,
  ): void {
    const nowMs = performance.now();
    const withinDebounce = !bypassDebounce && nowMs - this.lastChimeTimeMs < 180;
    const effectiveAudible = audible && !this.muted && !withinDebounce;

    if (!effectiveAudible) {
      return;
    }

    this.lastChimeTimeMs = nowMs;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.065);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      osc.connect(gain);
      gain.connect(this.masterGain ?? ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch {
      // 既に停止済み・例外時は無視
    }
  }

  private syncUnlockedState(): void {
    if (this.disposed) return;
    const isRunning =
      this.ctx !== null && (this.ctx.state as string) === 'running';
    if (isRunning) {
      this.applyMasterGain();
      this.syncRainPlayback();
    }
    if (this.unlocked === isRunning) return;
    this.unlocked = isRunning;
    this.emitState();
  }

  private getEffectiveMasterGain(): number {
    if (this.muted) return 0.0;
    return MASTER_GAIN_LEVEL * this.masterVolume01 * this.menuDuckMultiplier;
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.getEffectiveMasterGain();
    this.masterGain.gain.setTargetAtTime(target, now, 0.025);
  }

  private emitState(): void {
    this.onStateChange?.(this.getState());
  }

  /**
   * 初期化時に1回だけ全常設ノードを構築する（毎フレームの新規生成ゼロ）。
   */
  private buildPersistentGraph(ctx: AudioContext): void {
    const now = ctx.currentTime;

    // マスターゲイン＋軽量コンプレッサー（iPad スピーカーで音割れを防ぎつつ音圧確保）
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(this.getEffectiveMasterGain(), now);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-10, now);
    compressor.knee.setValueAtTime(12, now);
    compressor.ratio.setValueAtTime(4, now);
    compressor.attack.setValueAtTime(0.005, now);
    compressor.release.setValueAtTime(0.12, now);

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);
    this.masterGain = masterGain;

    // 共有ノイズバッファ生成（2.5秒ホワイトノイズ・3.0秒ピンクノイズ）
    this.whiteNoiseBuffer = createWhiteNoiseBuffer(ctx, 2.5);
    this.pinkNoiseBuffer = createPinkNoiseBuffer(ctx, 3.0);

    // --- 1. 街の環境音（遠い風と都市の気配、iPad スピーカーで聞こえる 150Hz〜1150Hz 帯域） ---
    const ambientSource = ctx.createBufferSource();
    ambientSource.buffer = this.pinkNoiseBuffer;
    ambientSource.loop = true;

    const ambientHighpass = ctx.createBiquadFilter();
    ambientHighpass.type = 'highpass';
    ambientHighpass.frequency.setValueAtTime(140, now);
    ambientHighpass.Q.setValueAtTime(0.7, now);

    const ambientWindFilter = ctx.createBiquadFilter();
    ambientWindFilter.type = 'lowpass';
    ambientWindFilter.frequency.setValueAtTime(860, now);
    ambientWindFilter.Q.setValueAtTime(0.8, now);

    const ambientLfo = ctx.createOscillator();
    ambientLfo.type = 'sine';
    ambientLfo.frequency.setValueAtTime(0.11, now);
    const ambientLfoDepth = ctx.createGain();
    ambientLfoDepth.gain.setValueAtTime(240, now);
    ambientLfo.connect(ambientLfoDepth);
    ambientLfoDepth.connect(ambientWindFilter.frequency);

    const ambientGain = ctx.createGain();
    ambientGain.gain.setValueAtTime(0.18, now);

    ambientSource.connect(ambientHighpass);
    ambientHighpass.connect(ambientWindFilter);
    ambientWindFilter.connect(ambientGain);
    ambientGain.connect(masterGain);

    ambientSource.start(now);
    ambientLfo.start(now);

    this.ambientSource = ambientSource;
    this.ambientLfo = ambientLfo;
    this.ambientGain = ambientGain;

    // --- 2. 車両エンジン音（初期プロファイル: standard＝静かな実用車、sports 乗車時に動的切替） ---
    const initialTuning = VEHICLE_ENGINE_AUDIO_PROFILES.standard;

    const engineOsc1 = ctx.createOscillator();
    engineOsc1.type = initialTuning.osc1Type;
    engineOsc1.frequency.setValueAtTime(initialTuning.idleFreq, now);

    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = initialTuning.osc2Type;
    engineOsc2.frequency.setValueAtTime(
      initialTuning.idleFreq * initialTuning.harmonic2Ratio,
      now,
    );

    const engineHarmonicOsc = ctx.createOscillator();
    engineHarmonicOsc.type = initialTuning.harmonicOscType;
    engineHarmonicOsc.frequency.setValueAtTime(
      initialTuning.idleFreq * initialTuning.harmonic3Ratio,
      now,
    );

    const osc1Mix = ctx.createGain();
    osc1Mix.gain.setValueAtTime(initialTuning.osc1Gain, now);
    const osc2Mix = ctx.createGain();
    osc2Mix.gain.setValueAtTime(initialTuning.osc2Gain, now);
    const harmonicMix = ctx.createGain();
    harmonicMix.gain.setValueAtTime(initialTuning.harmonicGain, now);

    const engineHighpass = ctx.createBiquadFilter();
    engineHighpass.type = 'highpass';
    engineHighpass.frequency.setValueAtTime(initialTuning.highpassFreq, now);
    engineHighpass.Q.setValueAtTime(0.7, now);

    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.setValueAtTime(initialTuning.filterMin, now);
    engineFilter.Q.setValueAtTime(initialTuning.filterQ, now);

    const engineMidBoost = ctx.createBiquadFilter();
    engineMidBoost.type = 'peaking';
    engineMidBoost.frequency.setValueAtTime(420, now);
    engineMidBoost.Q.setValueAtTime(1.0, now);
    engineMidBoost.gain.setValueAtTime(initialTuning.midBoostGainDb, now);

    const engineGain = ctx.createGain();
    engineGain.gain.setValueAtTime(0.0001, now);

    // アイドリング時の鼓動感用 LFO
    const enginePulseLfo = ctx.createOscillator();
    enginePulseLfo.type = 'sine';
    enginePulseLfo.frequency.setValueAtTime(initialTuning.idlePulseBaseRate, now);
    const enginePulseGain = ctx.createGain();
    enginePulseGain.gain.setValueAtTime(0.0, now);
    enginePulseLfo.connect(enginePulseGain);
    enginePulseGain.connect(engineGain.gain);

    engineOsc1.connect(osc1Mix);
    engineOsc2.connect(osc2Mix);
    engineHarmonicOsc.connect(harmonicMix);
    osc1Mix.connect(engineHighpass);
    osc2Mix.connect(engineHighpass);
    harmonicMix.connect(engineHighpass);
    engineHighpass.connect(engineFilter);
    engineFilter.connect(engineMidBoost);
    engineMidBoost.connect(engineGain);
    engineGain.connect(masterGain);

    engineOsc1.start(now);
    engineOsc2.start(now);
    engineHarmonicOsc.start(now);
    enginePulseLfo.start(now);

    this.engineOsc1 = engineOsc1;
    this.engineOsc2 = engineOsc2;
    this.engineHarmonicOsc = engineHarmonicOsc;
    this.engineOsc1Mix = osc1Mix;
    this.engineOsc2Mix = osc2Mix;
    this.engineHarmonicMix = harmonicMix;
    this.engineHighpass = engineHighpass;
    this.engineMidBoost = engineMidBoost;
    this.enginePulseLfo = enginePulseLfo;
    this.enginePulseGain = enginePulseGain;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;
    this.currentEngineProfile = 'standard';

    // --- 2a-bike. PHASE 5-Fix1: カスタムバイク（45° Vツイン）専用常設エンジン＆排気＆風切り音バス ---
    const bikePulseBuffer = createVTwinExhaustPulseBuffer(ctx);

    const bikePulseSource = ctx.createBufferSource();
    bikePulseSource.buffer = bikePulseBuffer;
    bikePulseSource.loop = true;
    bikePulseSource.playbackRate.setValueAtTime(0.95, now);

    const bikePulseGain = ctx.createGain();
    bikePulseGain.gain.setValueAtTime(0.95, now);

    // 高回転域の荒々しい伸び・カム/吸気うなりを重ねる 2 オシレーター（完全5度デチューン）
    const bikeGrowlOsc1 = ctx.createOscillator();
    bikeGrowlOsc1.type = 'sawtooth';
    bikeGrowlOsc1.frequency.setValueAtTime(44, now);

    const bikeGrowlOsc2 = ctx.createOscillator();
    bikeGrowlOsc2.type = 'triangle';
    bikeGrowlOsc2.frequency.setValueAtTime(44 * 1.504, now);

    const bikeGrowlOsc2SubMix = ctx.createGain();
    bikeGrowlOsc2SubMix.gain.setValueAtTime(0.68, now);

    const bikeGrowlGain = ctx.createGain();
    bikeGrowlGain.gain.setValueAtTime(0.08, now);

    // マフラー歪みドライブ＆非対称サチュレーター
    const bikeDriveGain = ctx.createGain();
    bikeDriveGain.gain.setValueAtTime(0.6, now);

    const bikeExhaustShaper = ctx.createWaveShaper();
    bikeExhaustShaper.curve = createExhaustSaturationCurve();
    bikeExhaustShaper.oversample = 'none'; // M1 iPad Air 軽量化

    const bikeHighpass = ctx.createBiquadFilter();
    bikeHighpass.type = 'highpass';
    bikeHighpass.frequency.setValueAtTime(54, now);
    bikeHighpass.Q.setValueAtTime(0.7, now);

    // iPad 内蔵スピーカーでも V ツインの腹に響く中低音パンチを出すピーキング EQ
    const bikeLowMidPunch = ctx.createBiquadFilter();
    bikeLowMidPunch.type = 'peaking';
    bikeLowMidPunch.frequency.setValueAtTime(168, now);
    bikeLowMidPunch.Q.setValueAtTime(1.1, now);
    bikeLowMidPunch.gain.setValueAtTime(5.5, now);

    const bikeMufflerFilter = ctx.createBiquadFilter();
    bikeMufflerFilter.type = 'lowpass';
    bikeMufflerFilter.frequency.setValueAtTime(460, now);
    bikeMufflerFilter.Q.setValueAtTime(1.8, now);

    const bikeMasterGain = ctx.createGain();
    bikeMasterGain.gain.setValueAtTime(0.0001, now);

    // アイドリング時の不規則ローピング＆エンブレ時のバブル揺らぎ用低速 LFO
    const bikeLopeLfo = ctx.createOscillator();
    bikeLopeLfo.type = 'sine';
    bikeLopeLfo.frequency.setValueAtTime(2.6, now);
    const bikeLopeGain = ctx.createGain();
    bikeLopeGain.gain.setValueAtTime(0.0, now);
    bikeLopeLfo.connect(bikeLopeGain);
    bikeLopeGain.connect(bikeMasterGain.gain);

    bikePulseSource.connect(bikePulseGain);
    bikePulseGain.connect(bikeDriveGain);

    bikeGrowlOsc1.connect(bikeGrowlGain);
    bikeGrowlOsc2.connect(bikeGrowlOsc2SubMix);
    bikeGrowlOsc2SubMix.connect(bikeGrowlGain);
    bikeGrowlGain.connect(bikeDriveGain);

    bikeDriveGain.connect(bikeExhaustShaper);
    bikeExhaustShaper.connect(bikeHighpass);
    bikeHighpass.connect(bikeLowMidPunch);
    bikeLowMidPunch.connect(bikeMufflerFilter);
    bikeMufflerFilter.connect(bikeMasterGain);
    bikeMasterGain.connect(masterGain);

    bikePulseSource.start(now);
    bikeGrowlOsc1.start(now);
    bikeGrowlOsc2.start(now);
    bikeLopeLfo.start(now);

    this.bikePulseSource = bikePulseSource;
    this.bikePulseGain = bikePulseGain;
    this.bikeGrowlOsc1 = bikeGrowlOsc1;
    this.bikeGrowlOsc2 = bikeGrowlOsc2;
    this.bikeGrowlGain = bikeGrowlGain;
    this.bikeLopeLfo = bikeLopeLfo;
    this.bikeLopeGain = bikeLopeGain;
    this.bikeDriveGain = bikeDriveGain;
    this.bikeMufflerFilter = bikeMufflerFilter;
    this.bikeMasterGain = bikeMasterGain;

    // バイク高速走行時のオープンエア風切り音（ピンクノイズ + ハイパス + 速度連動バンドパス）
    const bikeWindSource = ctx.createBufferSource();
    bikeWindSource.buffer = this.pinkNoiseBuffer;
    bikeWindSource.loop = true;

    const bikeWindHighpass = ctx.createBiquadFilter();
    bikeWindHighpass.type = 'highpass';
    bikeWindHighpass.frequency.setValueAtTime(260, now);
    bikeWindHighpass.Q.setValueAtTime(0.7, now);

    const bikeWindBandpass = ctx.createBiquadFilter();
    bikeWindBandpass.type = 'bandpass';
    bikeWindBandpass.frequency.setValueAtTime(380, now);
    bikeWindBandpass.Q.setValueAtTime(0.72, now);

    const bikeWindGain = ctx.createGain();
    bikeWindGain.gain.setValueAtTime(0.0001, now);

    bikeWindSource.connect(bikeWindHighpass);
    bikeWindHighpass.connect(bikeWindBandpass);
    bikeWindBandpass.connect(bikeWindGain);
    bikeWindGain.connect(masterGain);
    bikeWindSource.start(now, 0.45);

    this.bikeWindSource = bikeWindSource;
    this.bikeWindBandpass = bikeWindBandpass;
    this.bikeWindGain = bikeWindGain;

    // --- 2b. 車両ロードノイズ（走行時のタイヤ・風切り音） ---
    const roadSource = ctx.createBufferSource();
    roadSource.buffer = this.pinkNoiseBuffer;
    roadSource.loop = true;

    const roadFilter = ctx.createBiquadFilter();
    roadFilter.type = 'bandpass';
    roadFilter.frequency.setValueAtTime(initialTuning.roadFreqMin, now);
    roadFilter.Q.setValueAtTime(0.9, now);

    const roadGain = ctx.createGain();
    roadGain.gain.setValueAtTime(0.0001, now);

    roadSource.connect(roadFilter);
    roadFilter.connect(roadGain);
    roadGain.connect(masterGain);
    roadSource.start(now);

    this.roadSource = roadSource;
    this.roadFilter = roadFilter;
    this.roadGain = roadGain;

    // --- 3. 急ブレーキ時のタイヤスキッド音（常設） ---
    const skidSource = ctx.createBufferSource();
    skidSource.buffer = this.whiteNoiseBuffer;
    skidSource.loop = true;

    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.setValueAtTime(1100, now);
    skidFilter.Q.setValueAtTime(3.0, now);

    const skidGain = ctx.createGain();
    skidGain.gain.setValueAtTime(0.0001, now);

    skidSource.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(masterGain);
    skidSource.start(now);

    this.skidSource = skidSource;
    this.skidFilter = skidFilter;
    this.skidGain = skidGain;

    // --- 4. 5-A / 5-WTH1: 雨音フィルターバス（高域耳障り除去・自然うねり・小雨/本降り・車内こもり対応） ---
    const rainMasterGain = ctx.createGain();
    rainMasterGain.gain.setValueAtTime(0.0001, now);
    rainMasterGain.connect(masterGain);

    // マスター高域ロールオフ（3.5kHz〜8kHz の刺さるノイズを丸め、車内時はさらに低域寄りへ）
    const rainHighShelf = ctx.createBiquadFilter();
    rainHighShelf.type = 'highshelf';
    rainHighShelf.frequency.setValueAtTime(3200, now);
    rainHighShelf.gain.setValueAtTime(-9.5, now);

    const rainMasterLowpass = ctx.createBiquadFilter();
    rainMasterLowpass.type = 'lowpass';
    rainMasterLowpass.frequency.setValueAtTime(2800, now);
    rainMasterLowpass.Q.setValueAtTime(0.65, now);

    // 自然な数秒〜十数秒周期の緩やかな音量うねり（単調な「ザー」感を解消）
    const rainSwellGain = ctx.createGain();
    rainSwellGain.gain.setValueAtTime(1.0, now);

    const rainSwellLfo = ctx.createOscillator();
    rainSwellLfo.type = 'sine';
    rainSwellLfo.frequency.setValueAtTime(0.072, now); // 約13.9秒周期の自然な強弱
    const rainSwellDepth = ctx.createGain();
    rainSwellDepth.gain.setValueAtTime(0.11, now);
    rainSwellLfo.connect(rainSwellDepth);
    rainSwellDepth.connect(rainSwellGain.gain);
    rainSwellLfo.start(now);

    rainSwellGain.connect(rainMasterLowpass);
    rainMasterLowpass.connect(rainHighShelf);
    rainHighShelf.connect(rainMasterGain);

    // ベース雨音（ピンクノイズ: 180Hz〜1850Hz、中低域の厚み＋穏やかなカットオフLFO揺らぎ）
    const rainBodyHighpass = ctx.createBiquadFilter();
    rainBodyHighpass.type = 'highpass';
    rainBodyHighpass.frequency.setValueAtTime(180, now);
    rainBodyHighpass.Q.setValueAtTime(0.55, now);

    const rainBodyLowpass = ctx.createBiquadFilter();
    rainBodyLowpass.type = 'lowpass';
    rainBodyLowpass.frequency.setValueAtTime(1850, now);
    rainBodyLowpass.Q.setValueAtTime(0.65, now);

    const rainLfo = ctx.createOscillator();
    rainLfo.type = 'sine';
    rainLfo.frequency.setValueAtTime(0.095, now); // 約10.5秒周期の柔らかな帯域揺らぎ
    const rainLfoDepth = ctx.createGain();
    rainLfoDepth.gain.setValueAtTime(190, now);
    rainLfo.connect(rainLfoDepth);
    rainLfoDepth.connect(rainBodyLowpass.frequency);
    rainLfo.start(now);

    const rainBodyGain = ctx.createGain();
    rainBodyGain.gain.setValueAtTime(0.18, now);

    rainBodyHighpass.connect(rainBodyLowpass);
    rainBodyLowpass.connect(rainBodyGain);
    rainBodyGain.connect(rainSwellGain);

    // 繊細な雨粒ポツポツ感（ピンクノイズを1650Hzソフトバンドパスで整形しシャリシャリ感を除去）
    const rainPatterFilter = ctx.createBiquadFilter();
    rainPatterFilter.type = 'bandpass';
    rainPatterFilter.frequency.setValueAtTime(1650, now);
    rainPatterFilter.Q.setValueAtTime(1.8, now);

    const rainPatterGain = ctx.createGain();
    rainPatterGain.gain.setValueAtTime(0.028, now);

    rainPatterFilter.connect(rainPatterGain);
    rainPatterGain.connect(rainSwellGain);

    this.rainBodyHighpass = rainBodyHighpass;
    this.rainBodyLowpass = rainBodyLowpass;
    this.rainMasterLowpass = rainMasterLowpass;
    this.rainHighShelf = rainHighShelf;
    this.rainLfoDepth = rainLfoDepth;
    this.rainPatterFilter = rainPatterFilter;
    this.rainPatterGain = rainPatterGain;
    this.rainMasterGain = rainMasterGain;
    this.rainLfo = rainLfo;
    this.rainSwellLfo = rainSwellLfo;

    // --- 5. 5-C1: 警察パトカーサイレン常設バス（ホーン特性バンドパス＋ローパス、距離減衰・ミュート連動） ---
    const sirenOsc1 = ctx.createOscillator();
    sirenOsc1.type = 'sawtooth';
    sirenOsc1.frequency.setValueAtTime(520, now);

    const sirenOsc2 = ctx.createOscillator();
    sirenOsc2.type = 'triangle';
    sirenOsc2.frequency.setValueAtTime(524, now);

    const sirenOsc1Gain = ctx.createGain();
    sirenOsc1Gain.gain.setValueAtTime(0.68, now);

    const sirenOsc2Gain = ctx.createGain();
    sirenOsc2Gain.gain.setValueAtTime(0.15, now);

    const sirenHornFilter = ctx.createBiquadFilter();
    sirenHornFilter.type = 'bandpass';
    sirenHornFilter.frequency.setValueAtTime(1120, now);
    sirenHornFilter.Q.setValueAtTime(1.35, now);

    const sirenWarmLowpass = ctx.createBiquadFilter();
    sirenWarmLowpass.type = 'lowpass';
    sirenWarmLowpass.frequency.setValueAtTime(2600, now);
    sirenWarmLowpass.Q.setValueAtTime(0.7, now);

    const sirenGain = ctx.createGain();
    sirenGain.gain.setValueAtTime(0.0001, now);

    sirenOsc1.connect(sirenOsc1Gain);
    sirenOsc2.connect(sirenOsc2Gain);
    sirenOsc1Gain.connect(sirenHornFilter);
    sirenOsc2Gain.connect(sirenHornFilter);
    sirenHornFilter.connect(sirenWarmLowpass);
    sirenWarmLowpass.connect(sirenGain);
    sirenGain.connect(masterGain);

    sirenOsc1.start(now);
    sirenOsc2.start(now);

    this.sirenOsc1 = sirenOsc1;
    this.sirenOsc2 = sirenOsc2;
    this.sirenOsc2Gain = sirenOsc2Gain;
    this.sirenHornFilter = sirenHornFilter;
    this.sirenGain = sirenGain;

    // --- 6. 5-F1: 自転車チェーン駆動／フリーホイール空転チキチキ常設バス ---
    const bicycleChainBuffer = createBicycleChainTickBuffer(ctx);
    const bicycleChainSource = ctx.createBufferSource();
    bicycleChainSource.buffer = bicycleChainBuffer;
    bicycleChainSource.loop = true;
    bicycleChainSource.playbackRate.setValueAtTime(1.0, now);

    const bicycleChainFilter = ctx.createBiquadFilter();
    bicycleChainFilter.type = 'bandpass';
    bicycleChainFilter.frequency.setValueAtTime(2200, now);
    bicycleChainFilter.Q.setValueAtTime(1.6, now);

    const bicycleChainGain = ctx.createGain();
    bicycleChainGain.gain.setValueAtTime(0.0001, now);

    bicycleChainSource.connect(bicycleChainFilter);
    bicycleChainFilter.connect(bicycleChainGain);
    bicycleChainGain.connect(masterGain);
    bicycleChainSource.start(now);

    this.bicycleChainSource = bicycleChainSource;
    this.bicycleChainFilter = bicycleChainFilter;
    this.bicycleChainGain = bicycleChainGain;

    // --- 7. 5-F1: さくら中央公園・噴水の水音常設バス（距離減衰・ピンクノイズ流水＋ホワイトノイズ飛沫） ---
    const fountainGain = ctx.createGain();
    fountainGain.gain.setValueAtTime(0.0001, now);
    fountainGain.connect(masterGain);

    const fountainFlowSource = ctx.createBufferSource();
    fountainFlowSource.buffer = this.pinkNoiseBuffer;
    fountainFlowSource.loop = true;

    const fountainFlowHp = ctx.createBiquadFilter();
    fountainFlowHp.type = 'highpass';
    fountainFlowHp.frequency.setValueAtTime(340, now);
    fountainFlowHp.Q.setValueAtTime(0.65, now);

    const fountainFlowBp = ctx.createBiquadFilter();
    fountainFlowBp.type = 'bandpass';
    fountainFlowBp.frequency.setValueAtTime(980, now);
    fountainFlowBp.Q.setValueAtTime(0.62, now);

    const fountainFlowMix = ctx.createGain();
    fountainFlowMix.gain.setValueAtTime(0.72, now);

    fountainFlowSource.connect(fountainFlowHp);
    fountainFlowHp.connect(fountainFlowBp);
    fountainFlowBp.connect(fountainFlowMix);
    fountainFlowMix.connect(fountainGain);

    const fountainSplashSource = ctx.createBufferSource();
    fountainSplashSource.buffer = this.whiteNoiseBuffer;
    fountainSplashSource.loop = true;

    const fountainSplashBp = ctx.createBiquadFilter();
    fountainSplashBp.type = 'bandpass';
    fountainSplashBp.frequency.setValueAtTime(2750, now);
    fountainSplashBp.Q.setValueAtTime(1.15, now);

    const fountainSplashMix = ctx.createGain();
    fountainSplashMix.gain.setValueAtTime(0.26, now);

    fountainSplashSource.connect(fountainSplashBp);
    fountainSplashBp.connect(fountainSplashMix);
    fountainSplashMix.connect(fountainGain);

    // 緩やかな水勢揺らぎ LFO
    const fountainLfo = ctx.createOscillator();
    fountainLfo.type = 'sine';
    fountainLfo.frequency.setValueAtTime(0.24, now);
    const fountainLfoDepth = ctx.createGain();
    fountainLfoDepth.gain.setValueAtTime(190, now);
    fountainLfo.connect(fountainLfoDepth);
    fountainLfoDepth.connect(fountainFlowBp.frequency);

    fountainFlowSource.start(now, 0.25);
    fountainSplashSource.start(now, 0.6);
    fountainLfo.start(now);

    this.fountainFlowSource = fountainFlowSource;
    this.fountainSplashSource = fountainSplashSource;
    this.fountainLfo = fountainLfo;
    this.fountainGain = fountainGain;

    // --- 7b. 5-HOME3: 自宅水道（キッチン／洗面）＆2Fレインシャワー常設水音バス（毎フレーム生成ゼロ） ---
    const homeFaucetGain = ctx.createGain();
    homeFaucetGain.gain.setValueAtTime(0.0001, now);
    homeFaucetGain.connect(masterGain);

    const homeFaucetSource = ctx.createBufferSource();
    homeFaucetSource.buffer = this.pinkNoiseBuffer;
    homeFaucetSource.loop = true;
    const homeFaucetHp = ctx.createBiquadFilter();
    homeFaucetHp.type = 'highpass';
    homeFaucetHp.frequency.setValueAtTime(780, now);
    homeFaucetHp.Q.setValueAtTime(0.7, now);
    const homeFaucetBp = ctx.createBiquadFilter();
    homeFaucetBp.type = 'bandpass';
    homeFaucetBp.frequency.setValueAtTime(2150, now);
    homeFaucetBp.Q.setValueAtTime(1.05, now);
    homeFaucetSource.connect(homeFaucetHp);
    homeFaucetHp.connect(homeFaucetBp);
    homeFaucetBp.connect(homeFaucetGain);

    const homeFaucetHissSource = ctx.createBufferSource();
    homeFaucetHissSource.buffer = this.whiteNoiseBuffer;
    homeFaucetHissSource.loop = true;
    const homeFaucetHissBp = ctx.createBiquadFilter();
    homeFaucetHissBp.type = 'bandpass';
    homeFaucetHissBp.frequency.setValueAtTime(4200, now);
    homeFaucetHissBp.Q.setValueAtTime(1.5, now);
    const homeFaucetHissMix = ctx.createGain();
    homeFaucetHissMix.gain.setValueAtTime(0.24, now);
    homeFaucetHissSource.connect(homeFaucetHissBp);
    homeFaucetHissBp.connect(homeFaucetHissMix);
    homeFaucetHissMix.connect(homeFaucetGain);

    homeFaucetSource.start(now, 0.7);
    homeFaucetHissSource.start(now, 1.1);
    this.homeFaucetSource = homeFaucetSource;
    this.homeFaucetHissSource = homeFaucetHissSource;
    this.homeFaucetGain = homeFaucetGain;

    const homeShowerGain = ctx.createGain();
    homeShowerGain.gain.setValueAtTime(0.0001, now);
    homeShowerGain.connect(masterGain);

    const homeShowerSource = ctx.createBufferSource();
    homeShowerSource.buffer = this.pinkNoiseBuffer;
    homeShowerSource.loop = true;
    const homeShowerHp = ctx.createBiquadFilter();
    homeShowerHp.type = 'highpass';
    homeShowerHp.frequency.setValueAtTime(420, now);
    homeShowerHp.Q.setValueAtTime(0.65, now);
    const homeShowerLp = ctx.createBiquadFilter();
    homeShowerLp.type = 'lowpass';
    homeShowerLp.frequency.setValueAtTime(3100, now);
    homeShowerLp.Q.setValueAtTime(0.75, now);
    homeShowerSource.connect(homeShowerHp);
    homeShowerHp.connect(homeShowerLp);
    homeShowerLp.connect(homeShowerGain);

    const homeShowerMistSource = ctx.createBufferSource();
    homeShowerMistSource.buffer = this.whiteNoiseBuffer;
    homeShowerMistSource.loop = true;
    const homeShowerMistBp = ctx.createBiquadFilter();
    homeShowerMistBp.type = 'bandpass';
    homeShowerMistBp.frequency.setValueAtTime(2800, now);
    homeShowerMistBp.Q.setValueAtTime(0.9, now);
    const homeShowerMistMix = ctx.createGain();
    homeShowerMistMix.gain.setValueAtTime(0.28, now);
    homeShowerMistSource.connect(homeShowerMistBp);
    homeShowerMistBp.connect(homeShowerMistMix);
    homeShowerMistMix.connect(homeShowerGain);

    homeShowerSource.start(now, 1.45);
    homeShowerMistSource.start(now, 0.35);
    this.homeShowerSource = homeShowerSource;
    this.homeShowerMistSource = homeShowerMistSource;
    this.homeShowerGain = homeShowerGain;

    // --- 7c. PHASE 6-BAYSIDE-OCEAN1: 竹芝港の波音＆遊覧船エンジン・航行水音常設バス ---
    const oceanSurfSource = ctx.createBufferSource();
    oceanSurfSource.buffer = this.pinkNoiseBuffer;
    oceanSurfSource.loop = true;

    const oceanSurfHp = ctx.createBiquadFilter();
    oceanSurfHp.type = 'highpass';
    oceanSurfHp.frequency.setValueAtTime(110, now);
    oceanSurfHp.Q.setValueAtTime(0.6, now);

    const oceanSurfLowpass = ctx.createBiquadFilter();
    oceanSurfLowpass.type = 'lowpass';
    oceanSurfLowpass.frequency.setValueAtTime(520, now);
    oceanSurfLowpass.Q.setValueAtTime(0.85, now);

    const oceanSurfModGain = ctx.createGain();
    oceanSurfModGain.gain.setValueAtTime(0.72, now);

    // 約 7 秒周期で寄せては返す波のうねり（フィルターと音量の両方を優しく揺らす）
    const oceanSurfLfo = ctx.createOscillator();
    oceanSurfLfo.type = 'sine';
    oceanSurfLfo.frequency.setValueAtTime(0.145, now);
    const oceanSurfLfoFreqDepth = ctx.createGain();
    oceanSurfLfoFreqDepth.gain.setValueAtTime(210, now);
    const oceanSurfLfoAmpDepth = ctx.createGain();
    oceanSurfLfoAmpDepth.gain.setValueAtTime(0.28, now);
    oceanSurfLfo.connect(oceanSurfLfoFreqDepth);
    oceanSurfLfoFreqDepth.connect(oceanSurfLowpass.frequency);
    oceanSurfLfo.connect(oceanSurfLfoAmpDepth);
    oceanSurfLfoAmpDepth.connect(oceanSurfModGain.gain);

    const oceanSurfGain = ctx.createGain();
    oceanSurfGain.gain.setValueAtTime(0.0001, now);

    oceanSurfSource.connect(oceanSurfHp);
    oceanSurfHp.connect(oceanSurfLowpass);
    oceanSurfLowpass.connect(oceanSurfModGain);
    oceanSurfModGain.connect(oceanSurfGain);
    oceanSurfGain.connect(masterGain);

    oceanSurfSource.start(now, 0.72);
    oceanSurfLfo.start(now);
    this.oceanSurfSource = oceanSurfSource;
    this.oceanSurfLowpass = oceanSurfLowpass;
    this.oceanSurfLfo = oceanSurfLfo;
    this.oceanSurfGain = oceanSurfGain;

    // 遊覧船の心地よい低音船体エンジン脈動バス
    const cruiseEngineOsc1 = ctx.createOscillator();
    cruiseEngineOsc1.type = 'triangle';
    cruiseEngineOsc1.frequency.setValueAtTime(56, now);
    const cruiseEngineOsc2 = ctx.createOscillator();
    cruiseEngineOsc2.type = 'sawtooth';
    cruiseEngineOsc2.frequency.setValueAtTime(84, now);
    const cruiseOsc2Mix = ctx.createGain();
    cruiseOsc2Mix.gain.setValueAtTime(0.32, now);

    const cruiseEngineFilter = ctx.createBiquadFilter();
    cruiseEngineFilter.type = 'lowpass';
    cruiseEngineFilter.frequency.setValueAtTime(220, now);
    cruiseEngineFilter.Q.setValueAtTime(1.1, now);

    const cruiseEnginePulseGain = ctx.createGain();
    cruiseEnginePulseGain.gain.setValueAtTime(0.82, now);
    const cruiseEngineLfo = ctx.createOscillator();
    cruiseEngineLfo.type = 'sine';
    cruiseEngineLfo.frequency.setValueAtTime(4.8, now);
    const cruiseLfoDepth = ctx.createGain();
    cruiseLfoDepth.gain.setValueAtTime(0.18, now);
    cruiseEngineLfo.connect(cruiseLfoDepth);
    cruiseLfoDepth.connect(cruiseEnginePulseGain.gain);

    const cruiseEngineGain = ctx.createGain();
    cruiseEngineGain.gain.setValueAtTime(0.0001, now);

    cruiseEngineOsc1.connect(cruiseEngineFilter);
    cruiseEngineOsc2.connect(cruiseOsc2Mix);
    cruiseOsc2Mix.connect(cruiseEngineFilter);
    cruiseEngineFilter.connect(cruiseEnginePulseGain);
    cruiseEnginePulseGain.connect(cruiseEngineGain);
    cruiseEngineGain.connect(masterGain);

    cruiseEngineOsc1.start(now);
    cruiseEngineOsc2.start(now);
    cruiseEngineLfo.start(now);
    this.cruiseEngineOsc1 = cruiseEngineOsc1;
    this.cruiseEngineOsc2 = cruiseEngineOsc2;
    this.cruiseEngineLfo = cruiseEngineLfo;
    this.cruiseEngineFilter = cruiseEngineFilter;
    this.cruiseEngineGain = cruiseEngineGain;

    // 船体が波を切る「ザザーッ」という航行水音バス
    const cruiseWakeSource = ctx.createBufferSource();
    cruiseWakeSource.buffer = this.pinkNoiseBuffer;
    cruiseWakeSource.loop = true;
    const cruiseWakeFilter = ctx.createBiquadFilter();
    cruiseWakeFilter.type = 'bandpass';
    cruiseWakeFilter.frequency.setValueAtTime(760, now);
    cruiseWakeFilter.Q.setValueAtTime(0.72, now);
    const cruiseWakeGain = ctx.createGain();
    cruiseWakeGain.gain.setValueAtTime(0.0001, now);

    cruiseWakeSource.connect(cruiseWakeFilter);
    cruiseWakeFilter.connect(cruiseWakeGain);
    cruiseWakeGain.connect(masterGain);
    cruiseWakeSource.start(now, 1.18);
    this.cruiseWakeSource = cruiseWakeSource;
    this.cruiseWakeFilter = cruiseWakeFilter;
    this.cruiseWakeGain = cruiseWakeGain;

    // --- 7d. PHASE 6-ISLAND1b: しおかぜじま専用の波音＆穏やかな海風常設バス ---
    const islandSurfSource = ctx.createBufferSource();
    islandSurfSource.buffer = this.pinkNoiseBuffer;
    islandSurfSource.loop = true;
    const islandSurfHp = ctx.createBiquadFilter();
    islandSurfHp.type = 'highpass';
    islandSurfHp.frequency.setValueAtTime(95, now);
    islandSurfHp.Q.setValueAtTime(0.55, now);
    const islandSurfLowpass = ctx.createBiquadFilter();
    islandSurfLowpass.type = 'lowpass';
    islandSurfLowpass.frequency.setValueAtTime(460, now);
    islandSurfLowpass.Q.setValueAtTime(0.8, now);
    const islandSurfModGain = ctx.createGain();
    islandSurfModGain.gain.setValueAtTime(0.7, now);
    const islandSurfLfo = ctx.createOscillator();
    islandSurfLfo.type = 'sine';
    islandSurfLfo.frequency.setValueAtTime(0.125, now);
    const islandSurfLfoFreqDepth = ctx.createGain();
    islandSurfLfoFreqDepth.gain.setValueAtTime(200, now);
    const islandSurfLfoAmpDepth = ctx.createGain();
    islandSurfLfoAmpDepth.gain.setValueAtTime(0.28, now);
    islandSurfLfo.connect(islandSurfLfoFreqDepth);
    islandSurfLfoFreqDepth.connect(islandSurfLowpass.frequency);
    islandSurfLfo.connect(islandSurfLfoAmpDepth);
    islandSurfLfoAmpDepth.connect(islandSurfModGain.gain);
    const islandSurfGain = ctx.createGain();
    islandSurfGain.gain.setValueAtTime(0.0001, now);
    islandSurfSource.connect(islandSurfHp);
    islandSurfHp.connect(islandSurfLowpass);
    islandSurfLowpass.connect(islandSurfModGain);
    islandSurfModGain.connect(islandSurfGain);
    islandSurfGain.connect(masterGain);
    islandSurfSource.start(now, 0.35);
    islandSurfLfo.start(now);
    this.islandSurfSource = islandSurfSource;
    this.islandSurfLowpass = islandSurfLowpass;
    this.islandSurfLfo = islandSurfLfo;
    this.islandSurfGain = islandSurfGain;

    const islandWindSource = ctx.createBufferSource();
    islandWindSource.buffer = this.pinkNoiseBuffer;
    islandWindSource.loop = true;
    const islandWindBandpass = ctx.createBiquadFilter();
    islandWindBandpass.type = 'bandpass';
    islandWindBandpass.frequency.setValueAtTime(420, now);
    islandWindBandpass.Q.setValueAtTime(1.4, now);
    const islandWindModGain = ctx.createGain();
    islandWindModGain.gain.setValueAtTime(0.76, now);
    const islandWindLfo = ctx.createOscillator();
    islandWindLfo.type = 'sine';
    islandWindLfo.frequency.setValueAtTime(0.085, now);
    const islandWindLfoDepth = ctx.createGain();
    islandWindLfoDepth.gain.setValueAtTime(0.22, now);
    islandWindLfo.connect(islandWindLfoDepth);
    islandWindLfoDepth.connect(islandWindModGain.gain);
    const islandWindGain = ctx.createGain();
    islandWindGain.gain.setValueAtTime(0.0001, now);
    islandWindSource.connect(islandWindBandpass);
    islandWindBandpass.connect(islandWindModGain);
    islandWindModGain.connect(islandWindGain);
    islandWindGain.connect(masterGain);
    islandWindSource.start(now, 1.9);
    islandWindLfo.start(now);
    this.islandWindSource = islandWindSource;
    this.islandWindBandpass = islandWindBandpass;
    this.islandWindLfo = islandWindLfo;
    this.islandWindGain = islandWindGain;

    // --- 7e. PHASE 6-ISLAND2a: 水上バイク常設バス（速度連動ジェットエンジン＋波切り水音） ---
    const watercraftEngOsc1 = ctx.createOscillator();
    watercraftEngOsc1.type = 'sawtooth';
    watercraftEngOsc1.frequency.setValueAtTime(64, now);
    const watercraftEngOsc2 = ctx.createOscillator();
    watercraftEngOsc2.type = 'triangle';
    watercraftEngOsc2.frequency.setValueAtTime(96, now);
    const watercraftEngMix = ctx.createGain();
    watercraftEngMix.gain.setValueAtTime(0.55, now);
    const watercraftEngFilter = ctx.createBiquadFilter();
    watercraftEngFilter.type = 'lowpass';
    watercraftEngFilter.frequency.setValueAtTime(320, now);
    watercraftEngFilter.Q.setValueAtTime(1.6, now);
    const watercraftEngGain = ctx.createGain();
    watercraftEngGain.gain.setValueAtTime(0.0001, now);
    watercraftEngOsc1.connect(watercraftEngMix);
    watercraftEngOsc2.connect(watercraftEngMix);
    watercraftEngMix.connect(watercraftEngFilter);
    watercraftEngFilter.connect(watercraftEngGain);
    watercraftEngGain.connect(masterGain);
    watercraftEngOsc1.start(now);
    watercraftEngOsc2.start(now);
    this.watercraftEngOsc1 = watercraftEngOsc1;
    this.watercraftEngOsc2 = watercraftEngOsc2;
    this.watercraftEngFilter = watercraftEngFilter;
    this.watercraftEngGain = watercraftEngGain;

    const watercraftSpraySource = ctx.createBufferSource();
    watercraftSpraySource.buffer = this.pinkNoiseBuffer;
    watercraftSpraySource.loop = true;
    const watercraftSprayFilter = ctx.createBiquadFilter();
    watercraftSprayFilter.type = 'bandpass';
    watercraftSprayFilter.frequency.setValueAtTime(520, now);
    watercraftSprayFilter.Q.setValueAtTime(0.95, now);
    const watercraftSprayGain = ctx.createGain();
    watercraftSprayGain.gain.setValueAtTime(0.0001, now);
    watercraftSpraySource.connect(watercraftSprayFilter);
    watercraftSprayFilter.connect(watercraftSprayGain);
    watercraftSprayGain.connect(masterGain);
    watercraftSpraySource.start(now, 0.7);
    this.watercraftSpraySource = watercraftSpraySource;
    this.watercraftSprayFilter = watercraftSprayFilter;
    this.watercraftSprayGain = watercraftSprayGain;

    if (this.rainActive) {
      this.syncRainPlayback();
    }
  }

  private syncRainPlayback(isCabinTransition = false): void {
    if (
      this.disposed ||
      !this.ctx ||
      !this.rainMasterGain ||
      !this.rainBodyHighpass ||
      !this.rainBodyLowpass ||
      !this.rainMasterLowpass ||
      !this.rainHighShelf ||
      !this.rainLfoDepth ||
      !this.rainPatterFilter ||
      !this.rainPatterGain ||
      !this.pinkNoiseBuffer
    ) {
      return;
    }

    if (this.rainStopTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.rainStopTimerId);
      this.rainStopTimerId = null;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const intensity = Math.max(0, Math.min(1, this.rainIntensity));
    const inCabin = this.rainInsideVehicle;
    this.rainLastAppliedIntensity = intensity;

    if (this.rainActive && intensity > 0.02) {
      if (!this.rainBodySource) {
        const bodySrc = ctx.createBufferSource();
        bodySrc.buffer = this.pinkNoiseBuffer;
        bodySrc.loop = true;
        bodySrc.connect(this.rainBodyHighpass);
        bodySrc.start(now, 0.35);
        this.rainBodySource = bodySrc;
      }
      if (!this.rainPatterSource) {
        const patterSrc = ctx.createBufferSource();
        // 耳障りな白ノイズ高域を排除するため、位相をずらしたピンクノイズで穏やかな雨粒感を生成
        patterSrc.buffer = this.pinkNoiseBuffer;
        patterSrc.loop = true;
        patterSrc.connect(this.rainPatterFilter);
        patterSrc.start(now, 1.85);
        this.rainPatterSource = patterSrc;
      }

      // 小雨(0.34)→しとしと穏やか・低めゲイン、本降り(1.0)→厚みがありつつ聴き疲れしない適正レベル
      // 強度補間係数 t ∈ [0, 1]（0.34付近で ~0.18、1.0で 1.0）
      const heavyT = Math.max(0, Math.min(1, (intensity - 0.22) / 0.78));
      const outdoorMasterGain = 0.24 + intensity * 0.54; // 小雨(0.34)≈0.42, 本降り(1.0)=0.78（bodyGain 0.18乗算後 0.076〜0.140）
      const targetMasterGain = outdoorMasterGain * (inCabin ? 0.72 : 1.0);

      const outdoorBodyLp = 1220 + heavyT * 660; // 小雨≈1320Hz, 本降り=1880Hz
      const targetBodyLp = inCabin ? outdoorBodyLp * 0.48 : outdoorBodyLp;

      const targetMasterLp = inCabin ? 1050 : 2400 + heavyT * 550; // 屋外 2.4〜2.95kHz、車内 1.05kHz
      const targetShelfGain = inCabin ? -14.0 : -9.5;
      const targetLfoDepth = inCabin ? 80 : 140 + heavyT * 75;

      const outdoorPatterGain = 0.018 + intensity * 0.024; // 小雨≈0.026, 本降り=0.042
      const targetPatterGain = inCabin ? outdoorPatterGain * 0.52 : outdoorPatterGain;
      const targetPatterFreq = inCabin ? 1150 : 1550 + heavyT * 240;

      const tc = isCabinTransition ? 0.14 : 0.35;

      this.rainBodyLowpass.frequency.setTargetAtTime(targetBodyLp, now, tc);
      this.rainMasterLowpass.frequency.setTargetAtTime(targetMasterLp, now, tc);
      this.rainHighShelf.gain.setTargetAtTime(targetShelfGain, now, tc);
      this.rainLfoDepth.gain.setTargetAtTime(targetLfoDepth, now, tc);
      this.rainPatterFilter.frequency.setTargetAtTime(targetPatterFreq, now, tc);
      this.rainPatterGain.gain.setTargetAtTime(targetPatterGain, now, tc);
      this.rainMasterGain.gain.setTargetAtTime(targetMasterGain, now, tc);
    } else {
      this.rainMasterGain.gain.setTargetAtTime(0.0001, now, 0.26);

      if (this.rainBodySource || this.rainPatterSource) {
        if (typeof window !== 'undefined') {
          this.rainStopTimerId = window.setTimeout(() => {
            this.rainStopTimerId = null;
            if (!this.rainActive) {
              this.stopRainSources();
            }
          }, 950);
        } else {
          this.stopRainSources();
        }
      }
    }
  }

  private stopRainSources(): void {
    if (this.rainBodySource) {
      try {
        this.rainBodySource.stop();
        this.rainBodySource.disconnect();
      } catch {
        // 既に停止済み
      }
      this.rainBodySource = null;
    }
    if (this.rainPatterSource) {
      try {
        this.rainPatterSource.stop();
        this.rainPatterSource.disconnect();
      } catch {
        // 既に停止済み
      }
      this.rainPatterSource = null;
    }
  }
}

function createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  // Paul Kellet 近似ピンクノイズ（自然で柔らかい都市環境音・ロードノイズ向け）
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < sampleCount; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
    data[i] = Math.max(-1, Math.min(1, pink));
  }

  // ループ継ぎ目のプチノイズ防止（先頭・末尾 256 サンプルをクロスフェード）
  const fadeSamples = Math.min(256, Math.floor(sampleCount / 8));
  for (let i = 0; i < fadeSamples; i += 1) {
    const t = i / fadeSamples;
    const endIdx = sampleCount - fadeSamples + i;
    data[endIdx] = data[endIdx] * (1 - t) + data[i] * t;
  }

  return buffer;
}

/**
 * PHASE 5-Fix1: カスタムバイク（45° Vツイン2気筒）専用の排気パルス循環 AudioBuffer を生成する。
 *
 * - 720°（クランク2回転）の1燃焼サイクル内で、前気筒(0°)と後気筒(315°=0.4375周期)の
 *   不等間隔爆発（315°/405°）を再現し、ハーレー特有の「ドコッ・ドコッ…」という鼓動感を作る。
 * - 8サイクル分を1ループに収め、わずかなタイミング揺らぎと音量ローピングを織り込むことで
 *   単調な電子メトロノーム感を排除し、生々しいアイドリング脈動を実現。
 * - 端部の波形をモジュロ加算でラップするためループ境界のクリックノイズはゼロ。
 */
function createVTwinExhaustPulseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const refCycleHz = 7.2; // 基準アイドリング ~864 RPM（720°サイクル/秒）
  const numCycles = 8;
  const cycleSamples = Math.round(sampleRate / refCycleHz);
  const totalSamples = cycleSamples * numCycles;

  const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
  const data = buffer.getChannelData(0);

  // 決定論的疑似乱数（毎起動で安定した荒々しい排気ガスノイズ成分を合成）
  let rngState = 0x51a7c3f1;
  const nextRand = (): number => {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return (rngState / 0xffffffff) * 2 - 1;
  };

  // 各サイクルの有機的タイミング揺らぎ・音量ローピング（Vツイン特有のキャブ脈動）
  const jitterTable = [0.0, 0.014, -0.011, 0.017, -0.015, 0.009, -0.013, 0.008];
  const ampTable = [1.0, 0.91, 1.09, 0.94, 1.12, 0.88, 1.05, 0.95];

  const pulseDurationSec = 0.095;
  const pulseSamples = Math.min(totalSamples, Math.floor(pulseDurationSec * sampleRate));

  const addCombustionPulse = (
    startSample: number,
    baseFreqHz: number,
    gain: number,
    barkBright: number,
  ) => {
    let lpGas = 0;
    for (let i = 0; i < pulseSamples; i += 1) {
      const t = i / sampleRate;
      // 排気弁開放の鋭い立ち上がり (~2.8ms)
      const attack = 1 - Math.exp(-t / 0.0028);

      // 重低音パンチ（78〜84Hz）＋ iPad 内蔵スピーカーで明確に鳴る中低音倍音（155〜285Hz）
      const envLow = Math.exp(-t / 0.032);
      const envMid = Math.exp(-t / 0.02);
      const envBark = Math.exp(-t / 0.011);

      // 排気の圧力抜けによるわずかなピッチドロップ（ドコッという太いアタック）
      const pitchDrop = 1 + 0.34 * Math.exp(-t / 0.009);
      const phase1 = 2 * Math.PI * baseFreqHz * pitchDrop * t;
      const phase2 = 2 * Math.PI * baseFreqHz * 2.02 * pitchDrop * t;
      const phase3 = 2 * Math.PI * baseFreqHz * 3.12 * t;

      const body =
        Math.sin(phase1) * 0.58 * envLow +
        Math.sin(phase2 + 0.4) * 0.46 * envMid +
        Math.sin(phase3 + 1.1) * (0.24 * barkBright) * envBark;

      // マフラー内のガス噴出ノイズ（短い低域寄りチャッフ音）
      const rawNoise = nextRand();
      lpGas = lpGas * 0.68 + rawNoise * 0.32;
      const gasChuff = lpGas * 0.36 * Math.exp(-t / 0.013) * barkBright;

      const sample = attack * gain * (body + gasChuff);
      const idx = ((startSample + i) % totalSamples + totalSamples) % totalSamples;
      data[idx] += sample;
    }
  };

  for (let c = 0; c < numCycles; c += 1) {
    const cycleStart = c * cycleSamples;
    const j = jitterTable[c % jitterTable.length];
    const amp = ampTable[c % ampTable.length];

    // 前気筒（0°）: やや低く太い排気鼓動
    const frontStart = Math.round(cycleStart + j * cycleSamples);
    addCombustionPulse(frontStart, 76, 1.0 * amp, 0.95);

    // 後気筒（315° = 0.4375 周期、次の前気筒まで 405° = 0.5625 周期）: 少し締まった歯切れのよい排気
    const rearStart = Math.round(cycleStart + (0.4375 - j * 0.6) * cycleSamples);
    addCombustionPulse(rearStart, 84, 0.94 * amp, 1.12);
  }

  // ピーク正規化（0.92 へ揃えて WaveShaper のドライブ応答を安定化）
  let peak = 0.001;
  for (let i = 0; i < totalSamples; i += 1) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
  }
  const norm = 0.92 / peak;
  for (let i = 0; i < totalSamples; i += 1) {
    data[i] *= norm;
  }

  return buffer;
}

/**
 * PHASE 5-Fix1: マフラー排気の荒々しさと温かい偶数次倍音を生み出す非対称ソフトサチュレーション曲線。
 */
function createExhaustSaturationCurve(samples = 256): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT));
  const norm = Math.tanh(2.35);
  for (let i = 0; i < samples; i += 1) {
    const x = (i / (samples - 1)) * 2 - 1;
    const shaped = Math.tanh(x * 2.25 + 0.16 * x * x) / norm;
    curve[i] = Math.max(-1, Math.min(1, shaped));
  }
  return curve;
}

/**
 * PHASE 5-F1: 自転車の軽快なフリーホイール（チキチキ）＆チェーンリンク回転用のシームレス循環 AudioBuffer。
 * 16クリック分を1ループに収め、微小な強弱揺らぎを加えて自然な機械的リズムを再現する。
 */
function createBicycleChainTickBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const ticksPerLoop = 16;
  const baseTickHz = 18.0; // playbackRate 1.0 で毎秒18クリック（~12km/h 相当）
  const tickSamples = Math.max(64, Math.round(sampleRate / baseTickHz));
  const totalSamples = tickSamples * ticksPerLoop;

  const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
  const data = buffer.getChannelData(0);

  let rng = 0x39c5a1b7;
  const nextRand = (): number => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return (rng / 0xffffffff) * 2 - 1;
  };

  const clickDurSamples = Math.min(tickSamples, Math.floor(0.011 * sampleRate));

  for (let k = 0; k < ticksPerLoop; k += 1) {
    const start = k * tickSamples;
    const amp = 0.82 + 0.32 * (0.5 + 0.5 * nextRand());
    const ringHz = 2650 + nextRand() * 280;
    for (let i = 0; i < clickDurSamples; i += 1) {
      const t = i / sampleRate;
      const env = Math.exp(-t / 0.0022);
      const metal =
        Math.sin(2 * Math.PI * ringHz * t) * 0.58 +
        Math.sin(2 * Math.PI * ringHz * 1.62 * t) * 0.28 +
        nextRand() * 0.26 * Math.exp(-t / 0.0011);
      const idx = (start + i) % totalSamples;
      data[idx] += metal * env * amp;
    }
  }

  let peak = 0.001;
  for (let i = 0; i < totalSamples; i += 1) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
  }
  const scale = 0.85 / peak;
  for (let i = 0; i < totalSamples; i += 1) {
    data[i] *= scale;
  }
  return buffer;
}
