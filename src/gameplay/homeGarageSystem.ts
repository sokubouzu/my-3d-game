import * as THREE from 'three';
import {
  MAX_GARAGE_SLOTS,
  clearGameSave,
  createDefaultSaveData,
  formatSaveTimestamp,
  loadGameSave,
  sanitizePlayerOutfitId,
  saveGameSave,
  type BankSaveRecord,
  type GameSaveDataV1,
  type HomeSpawnPreference,
  type IslandTreasureSaveRecord,
  type IslandWatercraftSaveRecord,
  type IslandFishingSaveRecord,
  type KuroshioMysterySaveRecord,
  type BuddySaveRecord,
  type KonbiniInventorySaveRecord,
  type MissionProgressRecord,
  type NpcRelationRecord,
  type PlayerOutfitId,
  type TrainTransitSaveRecord,
  type ZeroFrontierSaveRecord,
} from '../systems/saveSystem';
import {
  DRIVABLE_VEHICLES,
  type VehicleController,
  type VehicleType,
} from '../vehicle';
import type { CollisionWorld } from '../world/collisionWorld';
import {
  PLAYER_HOME_METRICS,
  type HomeGimmickKind,
  type PlayerHomeUpdateResult,
} from '../world/playerHomeBuilder';
import { getPlayerOutfitDef } from '../player/playerOutfitCatalog';
import {
  HOME_REFRESH_BUFF_DURATION_SEC,
  HOME_REFRESH_SPEED_MULTIPLIER,
  evaluateHomeShowerPhase,
  getHomeSeatSpec,
  type HomeSeatId,
} from '../world/playerHomeLifeConfig';
import type { TimeOfDayMode } from '../world/timeOfDay';
import type { WeatherMode } from '../world/weather';

export type HomePromptKind =
  | 'none'
  | 'bed'
  | 'garage_manage'
  | 'garage_store'
  | 'home_tv'
  | 'home_kitchen_faucet'
  | 'home_fridge'
  | 'home_toilet'
  | 'home_bath'
  | 'home_vanity_faucet'
  | 'home_seat'
  | 'home_seat_stand'
  | 'home_shower'
  | 'home_closet'
  | 'home_kuroshio_display';
export type HomeModalKind = 'none' | 'bed' | 'garage' | 'closet';

export function getHomeGimmickFromPrompt(prompt: HomePromptKind): HomeGimmickKind {
  switch (prompt) {
    case 'home_tv':
      return 'tv';
    case 'home_kitchen_faucet':
      return 'kitchen_faucet';
    case 'home_fridge':
      return 'fridge';
    case 'home_toilet':
      return 'toilet';
    case 'home_bath':
      return 'bath';
    case 'home_vanity_faucet':
      return 'vanity_faucet';
    default:
      return 'none';
  }
}

export interface HomeGarageSlotView {
  readonly index: number;
  readonly occupied: boolean;
  readonly isActive: boolean;
  readonly vehicleId: string | null;
  readonly displayName: string;
  readonly vehicleType: VehicleType | null;
  readonly savedAtLabel: string;
}

export interface HomeGarageStatusSnapshot {
  promptKind: HomePromptKind;
  promptLabel: string;
  promptSubLabel: string;
  activeModal: HomeModalKind;
  isInsideHome: boolean;
  isInsideGarage: boolean;
  isOnSecondFloor: boolean;
  isShoesOff: boolean;
  /** HOME-05: 自宅ソファ・書斎チェア着座状態 */
  isSittingOnHomeSeat: boolean;
  activeHomeSeatLabel: string | null;
  /** HOME-07B: 2F シャワー入浴演出＆リフレッシュバフ状態 */
  isShowerActive: boolean;
  showerProgress01: number;
  refreshBuffRemainingSec: number;
  refreshBuffDurationSec: number;
  /** HOME-12: 選択中プレイヤー服装ID */
  selectedOutfitId: PlayerOutfitId;
  /** ベッド休憩時の暗転フェード不透明度 (0..1) */
  restFadeOpacity: number;
  isRestingFade: boolean;
  hasSavedData: boolean;
  lastSavedAtLabel: string;
  spawnPreference: HomeSpawnPreference;
  slots: readonly HomeGarageSlotView[];
  storedCount: number;
  maxSlots: number;
  activeSlotIndex: number | null;
  /** 現在ガレージ内で保管可能な車両（乗車中または駐車中） */
  storableVehicleId: string | null;
  storableVehicleName: string | null;
  storableVehicleType: VehicleType | null;
  storableVehiclePaintable: boolean;
  storableAlreadySlotIndex: number | null;
  toastMessage: string | null;
  toastSubText: string | null;
  toastTone: 'save' | 'garage' | 'warn';
}

export interface HomeGarageActionContext {
  collisionWorld: CollisionWorld;
  vehicleControllers: readonly VehicleController[];
  activeVehicle: VehicleController | null;
  isDriving: boolean;
  timeOfDay: TimeOfDayMode;
  weather: WeatherMode;
  rainAmount: number;
  totalCoinsCollected: number;
  wantedLevel: number;
  onSetTimeOfDayImmediate: (mode: TimeOfDayMode) => void;
  onDismountForGarage: () => void;
  onPlaySaveChime: () => void;
}

const GARAGE_BLOCKED_VEHICLE_IDS = new Set<string>([
  'veh_city_bus_station',
  'veh_tourist_bus_station',
]);

let cachedGarageCompatibleIds: Set<string> | null = null;

function getGarageCompatibleIds(): ReadonlySet<string> {
  if (!cachedGarageCompatibleIds) {
    cachedGarageCompatibleIds = new Set<string>(
      DRIVABLE_VEHICLES.filter((cfg) => {
        if (GARAGE_BLOCKED_VEHICLE_IDS.has(cfg.id)) return false;
        const dims = cfg.placeholderDimensions;
        return dims.length <= 6.2 && dims.width <= 2.3 && dims.height <= 2.45;
      }).map((cfg) => cfg.id),
    );
  }
  return cachedGarageCompatibleIds;
}

export function isVehicleGarageCompatible(vc: VehicleController): boolean {
  if (GARAGE_BLOCKED_VEHICLE_IDS.has(vc.getId())) return false;
  const dims = vc.getDimensions();
  return dims.length <= 6.2 && dims.width <= 2.3 && dims.height <= 2.45;
}

/**
 * PHASE 5-HOME1: 主人公の自宅（ベッド休憩＆ローカルセーブ）＆マイガレージ（最大4スロット・展示1台・大型車ガード）統合管理システム。
 * - 追加 VRAM / ポリゴンゼロ（既存の共有 VehicleController を展示/格納切替し、1台限定車の重複増殖も防止）。
 * - 毎フレームの update() は完全ゼロアロケーション。
 */
export class HomeGarageSystem {
  private saveData: GameSaveDataV1;
  private hasSavedData: boolean;

  private promptKind: HomePromptKind = 'none';
  private promptLabel = '';
  private promptSubLabel = '';
  private activeModal: HomeModalKind = 'none';
  private isInsideHome = false;
  private isInsideGarage = false;
  private isOnSecondFloor = false;
  private isShoesOff = false;

  // HOME-05 / HOME-07B / HOME-12 状態
  private selectedOutfitId: PlayerOutfitId;
  private activeHomeSeatId: HomeSeatId | null = null;
  private activeHomeSeatLabel: string | null = null;
  private nearbySeatId: HomeSeatId | null = null;
  private showerActive = false;
  private showerElapsedSec = 0;
  private showerProgress01 = 0;
  private showerLastStep = -1;
  private refreshBuffRemainingSec = 0;
  private lastRefreshWholeSec = 0;

  // ガレージ内で保管対象として認識されている車両キャッシュ
  private storableVehicle: VehicleController | null = null;
  private largeVehicleWarnCooldownSec = 0;

  // ベッド休憩時の軽量暗転フェード状態
  private restPhase: 'idle' | 'fade_out' | 'hold' | 'fade_in' = 'idle';
  private restTimerSec = 0;
  private restFadeOpacity = 0;
  private pendingRestTargetTime: TimeOfDayMode | null = null;
  private pendingRestLabel = '';

  // 軽量通知トースト
  private toastMessage: string | null = null;
  private toastSubText: string | null = null;
  private toastTone: 'save' | 'garage' | 'warn' = 'save';
  private toastUntilMs = 0;

  private readonly tempVehPos = new THREE.Vector3();
  private progressionProvider: (() => MissionProgressRecord) | null = null;
  private npcRelationsProvider: (() => Record<string, NpcRelationRecord>) | null =
    null;
  private bankProvider: (() => BankSaveRecord) | null = null;
  private inventoryProvider: (() => KonbiniInventorySaveRecord) | null = null;
  private paymentPracticeProvider: (() => boolean) | null = null;
  private trainTransitProvider: (() => TrainTransitSaveRecord) | null = null;
  private islandTreasureProvider: (() => IslandTreasureSaveRecord) | null = null;
  private islandWatercraftProvider: (() => IslandWatercraftSaveRecord) | null = null;
  private islandFishingProvider: (() => IslandFishingSaveRecord) | null = null;
  private kuroshioMysteryProvider: (() => KuroshioMysterySaveRecord) | null = null;
  private buddyKacchoProvider: (() => BuddySaveRecord) | null = null;
  private zeroFrontierProvider: (() => ZeroFrontierSaveRecord) | null = null;

  constructor() {
    const loaded = loadGameSave(getGarageCompatibleIds());
    if (loaded) {
      this.saveData = loaded;
      this.hasSavedData = true;
    } else {
      this.saveData = createDefaultSaveData();
      this.hasSavedData = false;
    }
    this.selectedOutfitId = sanitizePlayerOutfitId(this.saveData.playerOutfitId);
  }

  public hasInitialSave(): boolean {
    return this.hasSavedData;
  }

  public getInitialSavedTimeOfDay(): TimeOfDayMode {
    return this.saveData.timeOfDay;
  }

  public getInitialSavedWeather(): WeatherMode {
    return this.saveData.weather;
  }

  public getInitialSpawnPreference(): HomeSpawnPreference {
    return this.saveData.spawnAtHome;
  }

  /** PHASE 5-LOOP1: 統合ローカルセーブ内の進行データ（未定義時は旧v1データからの後方互換マイグレーション） */
  public getInitialSavedProgression(): MissionProgressRecord | undefined {
    return this.saveData.progression;
  }

  /** PHASE 5-LOOP1: セーブ書き込み時に最新のミッション/アンロック/所持金進行状態を同梱するプロバイダ登録 */
  public setProgressionProvider(
    provider: (() => MissionProgressRecord) | null,
  ): void {
    this.progressionProvider = provider;
  }

  /** PHASE 5-NPC3b: 統合ローカルセーブ内の重要NPC信頼度＆会話記憶を取得（旧セーブ欠損時は安全に空オブジェクト） */
  public getInitialSavedNpcRelations(): Record<string, NpcRelationRecord> {
    return this.saveData.npcRelations ?? {};
  }

  /** PHASE 5-NPC3b: セーブ書き込み時に最新の重要NPC信頼度・会話記憶を同梱するプロバイダ登録 */
  public setNpcRelationsProvider(
    provider: (() => Record<string, NpcRelationRecord>) | null,
  ): void {
    this.npcRelationsProvider = provider;
  }

  /** PHASE 5-ATM1: 統合ローカルセーブ内の銀行口座データ（旧セーブ欠損時は undefined） */
  public getInitialSavedBank(): BankSaveRecord | undefined {
    return this.saveData.bank;
  }

  /** PHASE 5-ATM1: セーブ書き込み時に最新の銀行口座残高＆履歴を同梱するプロバイダ登録 */
  public setBankProvider(provider: (() => BankSaveRecord) | null): void {
    this.bankProvider = provider;
  }

  /** PHASE 5-KONBINI2: 統合ローカルセーブ内のコンビニ所持アイテム（旧セーブ欠損時は undefined） */
  public getInitialSavedInventory(): KonbiniInventorySaveRecord | undefined {
    return this.saveData.inventory;
  }

  /** PHASE 5-KONBINI2: セーブ書き込み時に最新のコンビニ所持アイテムを同梱するプロバイダ登録 */
  public setInventoryProvider(
    provider: (() => KonbiniInventorySaveRecord) | null,
  ): void {
    this.inventoryProvider = provider;
  }

  /** PHASE 5-KONBINI3b: 統合ローカルセーブ内の「けいさんモード」ON/OFF（旧セーブ欠損時は undefined） */
  public getInitialSavedPaymentPracticeEnabled(): boolean | undefined {
    return this.saveData.paymentPracticeEnabled;
  }

  /** PHASE 5-KONBINI3b: セーブ書き込み時に最新の「けいさんモード」ON/OFFを同梱するプロバイダ登録 */
  public setPaymentPracticeProvider(provider: (() => boolean) | null): void {
    this.paymentPracticeProvider = provider;
  }

  /** PHASE 6-TRAIN1a: 統合ローカルセーブ内の電車切符データ（旧セーブ欠損時は undefined） */
  public getInitialSavedTrainTransit(): TrainTransitSaveRecord | undefined {
    return this.saveData.trainTransit;
  }

  /** PHASE 6-TRAIN1a: セーブ書き込み時に最新の電車切符・竹芝訪問履歴を同梱するプロバイダ登録 */
  public setTrainTransitProvider(
    provider: (() => TrainTransitSaveRecord) | null,
  ): void {
    this.trainTransitProvider = provider;
  }

  /** PHASE 6-ISLAND1b: 統合ローカルセーブ内のしおかぜじま宝探しデータ（旧セーブ欠損時は undefined） */
  public getInitialSavedIslandTreasure(): IslandTreasureSaveRecord | undefined {
    return this.saveData.islandTreasure;
  }

  /** PHASE 6-ISLAND1b: セーブ書き込み時に最新のしおかぜじま宝探し記録を同梱するプロバイダ登録 */
  public setIslandTreasureProvider(
    provider: (() => IslandTreasureSaveRecord) | null,
  ): void {
    this.islandTreasureProvider = provider;
  }

  /** PHASE 6-ISLAND2a: 統合ローカルセーブ内のしおかぜじま水上バイク記録（旧セーブ欠損時は undefined） */
  public getInitialSavedIslandWatercraft(): IslandWatercraftSaveRecord | undefined {
    return this.saveData.islandWatercraft;
  }

  /** PHASE 6-ISLAND2a: セーブ書き込み時に最新のしおかぜじま水上バイク記録を同梱するプロバイダ登録 */
  public setIslandWatercraftProvider(
    provider: (() => IslandWatercraftSaveRecord) | null,
  ): void {
    this.islandWatercraftProvider = provider;
  }

  /** PHASE 6-ISLAND2b: 統合ローカルセーブ内のしおかぜじまうみづり記録（旧セーブ欠損時は undefined） */
  public getInitialSavedIslandFishing(): IslandFishingSaveRecord | undefined {
    return this.saveData.islandFishing;
  }

  /** PHASE 6-ISLAND2b: セーブ書き込み時に最新のしおかぜじまうみづり・水族館納品記録を同梱するプロバイダ登録 */
  public setIslandFishingProvider(
    provider: (() => IslandFishingSaveRecord) | null,
  ): void {
    this.islandFishingProvider = provider;
  }

  /** PHASE 6-ISLAND3a: 統合ローカルセーブ内の黒潮号ミステリー進行記録（旧セーブ欠損時は undefined） */
  public getInitialSavedKuroshioMystery(): KuroshioMysterySaveRecord | undefined {
    return this.saveData.kuroshioMystery;
  }

  /** PHASE 6-ISLAND3a: セーブ書き込み時に最新の黒潮号ミステリー進行記録を同梱するプロバイダ登録 */
  public setKuroshioMysteryProvider(
    provider: (() => KuroshioMysterySaveRecord) | null,
  ): void {
    this.kuroshioMysteryProvider = provider;
  }

  /** PHASE 6-BUDDY1: 統合ローカルセーブ内の相棒ドローン「カッチョ」設定＆なかよし度記録 */
  public getInitialSavedBuddyKaccho(): BuddySaveRecord | undefined {
    return this.saveData.buddyKaccho;
  }

  /** PHASE 6-BUDDY1: セーブ書き込み時に最新の相棒ドローン「カッチョ」記録を同梱するプロバイダ登録 */
  public setBuddyKacchoProvider(
    provider: (() => BuddySaveRecord) | null,
  ): void {
    this.buddyKacchoProvider = provider;
  }

  /** PHASE 7-ZF1: 統合ローカルセーブ内の ZERO FRONTIER プロフィール（旧セーブ欠損時は undefined） */
  public getInitialSavedZeroFrontier(): ZeroFrontierSaveRecord | undefined {
    return this.saveData.zeroFrontier;
  }

  /** PHASE 7-ZF1: セーブ書き込み時に最新の ZERO FRONTIER プロフィールを同梱するプロバイダ登録 */
  public setZeroFrontierProvider(
    provider: (() => ZeroFrontierSaveRecord) | null,
  ): void {
    this.zeroFrontierProvider = provider;
  }

  /** PHASE 5-LOOP1 / 5-NPC3b: ミッション完了・アンロック購入・重要NPC会話進展時に my3dgame.save.v1 へ即時永続化 */
  public saveProgressionImmediate(
    timeOfDay: TimeOfDayMode,
    weather: WeatherMode,
    totalCoinsCollected: number,
  ): boolean {
    return this.persistCurrentState(timeOfDay, weather, totalCoinsCollected);
  }

  /** PHASE 5-LOOP1: マイカー呼び出し対象となるガレージ愛車の vehicleId（展示中優先・なければ先頭スロット） */
  public getCallableGarageVehicleId(): { vehicleId: string; displayName: string } | null {
    const slots = this.saveData.garage.slots;
    const activeIdx = this.saveData.garage.activeSlotIndex;
    if (activeIdx !== null && slots[activeIdx]) {
      const rec = slots[activeIdx]!;
      return { vehicleId: rec.vehicleId, displayName: rec.displayName };
    }
    for (let i = 0; i < MAX_GARAGE_SLOTS; i += 1) {
      const rec = slots[i];
      if (rec) {
        return { vehicleId: rec.vehicleId, displayName: rec.displayName };
      }
    }
    return null;
  }

  public isModalOpen(): boolean {
    return this.activeModal !== 'none';
  }

  public isClosetModalOpen(): boolean {
    return this.activeModal === 'closet';
  }

  public isRestFadeActive(): boolean {
    return this.restPhase !== 'idle';
  }

  public getPromptKind(): HomePromptKind {
    return this.promptKind;
  }

  /**
   * 車両のロード前・ロード直後に、街初期スポーン／ガレージ展示／ガレージ格納（非表示）のどれにするかを返す。
   */
  public getInitialVehicleDisposition(
    vehicleId: string,
  ): 'street' | 'garage_active' | 'garage_hidden' {
    const slots = this.saveData.garage.slots;
    for (let i = 0; i < MAX_GARAGE_SLOTS; i += 1) {
      const s = slots[i];
      if (s && s.vehicleId === vehicleId) {
        return i === this.saveData.garage.activeSlotIndex
          ? 'garage_active'
          : 'garage_hidden';
      }
    }
    return 'street';
  }

  /**
   * 非同期ロード完了した VehicleController へセーブ済みガレージ状態を適用する。
   */
  public applySavedGarageStateOnVehicleLoad(
    vc: VehicleController,
    rainAmount: number,
  ): void {
    const disp = this.getInitialVehicleDisposition(vc.getId());
    if (disp === 'garage_active') {
      const bay = PLAYER_HOME_METRICS.garageBayPose;
      vc.setGarageStored(false);
      vc.repairAndRespawn(bay.x, bay.y, bay.z, bay.yaw, rainAmount);
    } else if (disp === 'garage_hidden') {
      vc.setGarageStored(true);
    }
  }

  public showToast(
    message: string,
    subText: string | null = null,
    tone: 'save' | 'garage' | 'warn' = 'save',
    durationMs = 3400,
  ): void {
    this.toastMessage = message;
    this.toastSubText = subText;
    this.toastTone = tone;
    this.toastUntilMs = performance.now() + durationMs;
  }

  /**
   * 毎フレーム更新（ゼロアロケーション）：プロンプト判定・大型車ガード・ベッド暗転フェード進行。
   * 戻り値: HUD再描画が必要な変化があったか
   */
  public update(
    dt: number,
    homeState: PlayerHomeUpdateResult,
    isOnFoot: boolean,
    isDriving: boolean,
    activeVehicle: VehicleController | null,
    vehicleControllers: readonly VehicleController[],
    isBusyOtherMode: boolean,
    ctx: {
      timeOfDay: TimeOfDayMode;
      weather: WeatherMode;
      totalCoinsCollected: number;
      onSetTimeOfDayImmediate: (mode: TimeOfDayMode) => void;
      onPlaySaveChime: () => void;
    },
  ): {
    stateChanged: boolean;
    canOpenGarageShutter: boolean;
    showerJustCompleted: boolean;
    showerIntensity01: number;
  } {
    const clampedDt = Math.min(dt, 0.05);
    let stateChanged = false;

    if (this.largeVehicleWarnCooldownSec > 0) {
      this.largeVehicleWarnCooldownSec = Math.max(
        0,
        this.largeVehicleWarnCooldownSec - clampedDt,
      );
    }

    if (this.toastMessage !== null && performance.now() > this.toastUntilMs) {
      this.toastMessage = null;
      this.toastSubText = null;
      stateChanged = true;
    }

    // HOME-07B: リフレッシュ状態（移動スピードUP）カウントダウン
    if (this.refreshBuffRemainingSec > 0) {
      this.refreshBuffRemainingSec = Math.max(
        0,
        this.refreshBuffRemainingSec - clampedDt,
      );
      const nextWhole = Math.ceil(this.refreshBuffRemainingSec);
      if (nextWhole !== this.lastRefreshWholeSec) {
        this.lastRefreshWholeSec = nextWhole;
        stateChanged = true;
      }
    }

    // HOME-07B: シャワー入浴演出（4.2秒）の進行・完了処理
    let showerJustCompleted = false;
    let showerIntensity01 = 0;
    if (this.showerActive) {
      this.showerElapsedSec += clampedDt;
      const showerEval = evaluateHomeShowerPhase(this.showerElapsedSec);
      this.showerProgress01 = showerEval.progress01;
      showerIntensity01 = showerEval.intensity01;
      const step = Math.floor(showerEval.progress01 * 25);
      if (step !== this.showerLastStep) {
        this.showerLastStep = step;
        stateChanged = true;
      }
      if (showerEval.completed) {
        this.showerActive = false;
        this.showerElapsedSec = 0;
        this.showerProgress01 = 0;
        this.showerLastStep = -1;
        this.refreshBuffRemainingSec = HOME_REFRESH_BUFF_DURATION_SEC;
        this.lastRefreshWholeSec = Math.ceil(HOME_REFRESH_BUFF_DURATION_SEC);
        showerJustCompleted = true;
        stateChanged = true;
        this.showToast(
          '✨ シャワーでさっぱりリフレッシュ！',
          '濡れリセット＆移動スピードUP（60秒）',
          'save',
          3600,
        );
      }
    }

    // ベッド休憩の軽量暗転フェード進行
    if (this.restPhase !== 'idle') {
      this.restTimerSec += clampedDt;
      if (this.restPhase === 'fade_out') {
        const dur = 0.3;
        this.restFadeOpacity = Math.min(1, this.restTimerSec / dur);
        stateChanged = true;
        if (this.restTimerSec >= dur) {
          this.restFadeOpacity = 1;
          this.restPhase = 'hold';
          this.restTimerSec = 0;
          if (this.pendingRestTargetTime) {
            ctx.onSetTimeOfDayImmediate(this.pendingRestTargetTime);
            this.persistCurrentState(
              this.pendingRestTargetTime,
              ctx.weather,
              ctx.totalCoinsCollected,
            );
            ctx.onPlaySaveChime();
          }
        }
      } else if (this.restPhase === 'hold') {
        if (this.restTimerSec >= 0.16) {
          this.restPhase = 'fade_in';
          this.restTimerSec = 0;
        }
      } else if (this.restPhase === 'fade_in') {
        const dur = 0.38;
        this.restFadeOpacity = Math.max(0, 1 - this.restTimerSec / dur);
        stateChanged = true;
        if (this.restTimerSec >= dur) {
          this.restFadeOpacity = 0;
          this.restPhase = 'idle';
          this.restTimerSec = 0;
          if (this.pendingRestLabel) {
            this.showToast(
              `${this.pendingRestLabel}まで休んでセーブしました`,
              'ローカルセーブを更新しました',
              'save',
              3600,
            );
          }
          this.pendingRestTargetTime = null;
          this.pendingRestLabel = '';
        }
      }
    }

    if (
      this.isInsideHome !== homeState.isInsideHome ||
      this.isInsideGarage !== homeState.isInsideGarage ||
      this.isOnSecondFloor !== homeState.isOnSecondFloor ||
      this.isShoesOff !== homeState.isShoesOff
    ) {
      this.isInsideHome = homeState.isInsideHome;
      this.isInsideGarage = homeState.isInsideGarage;
      this.isOnSecondFloor = homeState.isOnSecondFloor;
      this.isShoesOff = homeState.isShoesOff;
      stateChanged = true;
    }

    // 大型車ガード判定（バスがガレージ車路へ入ろうとした場合はシャッターを閉鎖維持＆優しいトースト案内）
    let canOpenGarageShutter = true;
    const driveZone = PLAYER_HOME_METRICS.garageDrivewayZone;
    const parkZone = PLAYER_HOME_METRICS.garageParkDetectBounds;

    if (isDriving && activeVehicle) {
      activeVehicle.getPosition(this.tempVehPos);
      const inDriveway =
        this.tempVehPos.x >= driveZone.minX &&
        this.tempVehPos.x <= driveZone.maxX &&
        this.tempVehPos.z >= driveZone.minZ &&
        this.tempVehPos.z <= driveZone.maxZ;
      if (!isVehicleGarageCompatible(activeVehicle)) {
        canOpenGarageShutter = false;
        if (inDriveway && this.largeVehicleWarnCooldownSec <= 0) {
          this.largeVehicleWarnCooldownSec = 4.2;
          this.showToast(
            `🚌 ${activeVehicle.getDisplayName()}は大型車両のためガレージに入りません`,
            '乗用車・スーパーカー・クラシックカー・バイク・自転車に対応しています',
            'warn',
            3800,
          );
          stateChanged = true;
        }
      }
    }

    // ガレージ内で保管・ペイント対象となる車両を探索（ゼロアロケーション・ベイ中心最寄り優先）
    let detectedStorable: VehicleController | null = null;
    if (isDriving && activeVehicle && isVehicleGarageCompatible(activeVehicle)) {
      activeVehicle.getPosition(this.tempVehPos);
      if (
        this.tempVehPos.x >= parkZone.minX &&
        this.tempVehPos.x <= parkZone.maxX &&
        this.tempVehPos.z >= parkZone.minZ &&
        this.tempVehPos.z <= parkZone.maxZ
      ) {
        detectedStorable = activeVehicle;
      }
    } else {
      const bay = PLAYER_HOME_METRICS.garageBayPose;
      let bestDistSq = Infinity;
      for (let i = 0; i < vehicleControllers.length; i += 1) {
        const vc = vehicleControllers[i];
        if (vc.isGarageStored() || !vc.isDrivable()) continue;
        if (!isVehicleGarageCompatible(vc)) continue;
        vc.getPosition(this.tempVehPos);
        if (
          this.tempVehPos.x >= parkZone.minX &&
          this.tempVehPos.x <= parkZone.maxX &&
          this.tempVehPos.z >= parkZone.minZ &&
          this.tempVehPos.z <= parkZone.maxZ
        ) {
          const dx = this.tempVehPos.x - bay.x;
          const dz = this.tempVehPos.z - bay.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            detectedStorable = vc;
          }
        }
      }
    }

    if (detectedStorable !== this.storableVehicle) {
      this.storableVehicle = detectedStorable;
      stateChanged = true;
    }

    // コンテキストプロンプト決定（既存ベッド・ガレージ・着座・シャワー・クローゼットと同一UI枠を共用・競合なし）
    let nextPrompt: HomePromptKind = 'none';
    let nextLabel = '';
    let nextSub = '';
    let nextNearbySeatId: HomeSeatId | null = null;

    if (this.showerActive) {
      nextPrompt = 'none';
    } else if (this.activeHomeSeatId !== null) {
      if (
        !isBusyOtherMode &&
        this.activeModal === 'none' &&
        this.restPhase === 'idle'
      ) {
        nextPrompt = 'home_seat_stand';
        nextLabel = '🧍 立ち上がる';
        nextSub = this.activeHomeSeatLabel ?? '自宅';
      }
    } else if (!isBusyOtherMode && this.activeModal === 'none' && this.restPhase === 'idle') {
      if (isOnFoot && homeState.isNearBed) {
        nextPrompt = 'bed';
        nextLabel = '🛏️ 休む・セーブ';
        nextSub = '2F ベッド (E / F)';
      } else if (
        isDriving &&
        activeVehicle &&
        detectedStorable === activeVehicle &&
        Math.abs(activeVehicle.getSpeed()) <= 4.5
      ) {
        nextPrompt = 'garage_store';
        nextLabel = '🚗 ガレージに保管';
        nextSub = `${activeVehicle.getDisplayName()} を保管`;
      } else if (isOnFoot && homeState.nearbyGimmick !== 'none') {
        switch (homeState.nearbyGimmick) {
          case 'tv':
            nextPrompt = 'home_tv';
            if (homeState.kuroshioCompleted) {
              nextLabel = '📺 ニュース特番を見る';
              nextSub = 'ベイサイド・イブニングニュース 緊急特別番組 (E / F)';
            } else {
              nextLabel = '📺 ニュース番組を見る';
              nextSub = 'ベイサイド・イブニングニュース (E / F)';
            }
            break;
          case 'kuroshio_display':
            nextPrompt = 'home_kuroshio_display';
            nextLabel = '🧭 羅針盤と号外を見る';
            nextSub = '博物館寄贈・記念展示 (E / F)';
            break;
          case 'kitchen_faucet':
            nextPrompt = 'home_kitchen_faucet';
            nextLabel = homeState.kitchenFaucetOn
              ? '🚰 水道を止める'
              : '🚰 水道を出す';
            nextSub = 'キッチン流し台 (E / F)';
            break;
          case 'fridge':
            nextPrompt = 'home_fridge';
            nextLabel = homeState.fridgeOpen
              ? '🧊 冷蔵庫を閉める'
              : '🧊 冷蔵庫を開ける';
            nextSub = 'キッチン冷蔵庫 (E / F)';
            break;
          case 'toilet':
            nextPrompt = 'home_toilet';
            nextLabel = '🚽 水を流す';
            nextSub = '1F 独立トイレ (E / F)';
            break;
          case 'bath':
            nextPrompt = 'home_bath';
            nextLabel = homeState.bathOn
              ? '🛁 お湯＆シャワー OFF'
              : '🛁 お湯＆シャワー ON';
            nextSub = '2F ホテル浴室 (E / F)';
            break;
          case 'vanity_faucet':
            nextPrompt = 'home_vanity_faucet';
            nextLabel = homeState.vanityFaucetOn
              ? '🧼 洗面台の水を止める'
              : '🧼 洗面台の水を出す';
            nextSub = '2F 洗面化粧台 (E / F)';
            break;
          case 'seat_sofa': {
            const spec = getHomeSeatSpec('home_1f_sofa');
            nextPrompt = 'home_seat';
            nextNearbySeatId = 'home_1f_sofa';
            nextLabel = spec.actionLabel;
            nextSub = '1F リビング (E / F)';
            break;
          }
          case 'seat_chair': {
            const spec = getHomeSeatSpec('home_2f_study_chair');
            nextPrompt = 'home_seat';
            nextNearbySeatId = 'home_2f_study_chair';
            nextLabel = spec.actionLabel;
            nextSub = '2F 書斎 (E / F)';
            break;
          }
          case 'shower':
            nextPrompt = 'home_shower';
            nextLabel = '🚿 シャワーを浴びる';
            nextSub = '2F 浴室・リフレッシュ (E / F)';
            break;
          case 'closet':
            nextPrompt = 'home_closet';
            nextLabel = '👔 着替える';
            nextSub = '2F クローゼット (E / F)';
            break;
          default:
            break;
        }
      } else if (isOnFoot && homeState.isNearGaragePanel) {
        nextPrompt = 'garage_manage';
        nextLabel = '🔧 ガレージ管理';
        nextSub = 'マイガレージ (E / F)';
      }
    }

    this.nearbySeatId = nextPrompt === 'home_seat' ? nextNearbySeatId : null;

    if (
      nextPrompt !== this.promptKind ||
      nextLabel !== this.promptLabel ||
      nextSub !== this.promptSubLabel
    ) {
      this.promptKind = nextPrompt;
      this.promptLabel = nextLabel;
      this.promptSubLabel = nextSub;
      stateChanged = true;
    }

    return {
      stateChanged,
      canOpenGarageShutter,
      showerJustCompleted,
      showerIntensity01,
    };
  }

  /**
   * 現在のコンテキストプロンプト（ベッド／ガレージ管理／ガレージ保管）を開く。
   */
  public triggerPromptAction(wantedLevel: number): boolean {
    if (this.activeModal !== 'none' || this.restPhase !== 'idle') return false;
    if (this.promptKind === 'bed') {
      if (wantedLevel > 0) {
        this.showToast(
          '🚨 警察追跡中はベッドで休めません',
          '手配を解除してから休んでください',
          'warn',
          3200,
        );
        return true;
      }
      this.activeModal = 'bed';
      return true;
    }
    if (
      this.promptKind === 'garage_manage' ||
      this.promptKind === 'garage_store'
    ) {
      this.activeModal = 'garage';
      return true;
    }
    return false;
  }

  public closeModal(): void {
    this.activeModal = 'none';
  }

  // =========================================================================
  // HOME-05 / HOME-07B / HOME-12: 自宅着座・シャワー・クローゼット着替え API
  // =========================================================================
  public isSittingOnHomeSeat(): boolean {
    return this.activeHomeSeatId !== null;
  }

  public getActiveHomeSeatId(): HomeSeatId | null {
    return this.activeHomeSeatId;
  }

  public getNearbySeatId(): HomeSeatId | null {
    return this.nearbySeatId;
  }

  public enterHomeSeat(seatId: HomeSeatId, label: string): void {
    this.activeHomeSeatId = seatId;
    this.activeHomeSeatLabel = label;
    this.nearbySeatId = null;
  }

  public exitHomeSeat(): void {
    this.activeHomeSeatId = null;
    this.activeHomeSeatLabel = null;
  }

  public isShowerActive(): boolean {
    return this.showerActive;
  }

  public startShowerSequence(wantedLevel: number): boolean {
    if (
      this.showerActive ||
      this.activeModal !== 'none' ||
      this.restPhase !== 'idle' ||
      this.activeHomeSeatId !== null
    ) {
      return false;
    }
    if (wantedLevel > 0) {
      this.showToast(
        '🚨 警察追跡中はシャワーを使えません',
        '手配を解除してから入浴してください',
        'warn',
        3200,
      );
      return false;
    }
    this.showerActive = true;
    this.showerElapsedSec = 0;
    this.showerProgress01 = 0;
    this.showerLastStep = 0;
    return true;
  }

  public cancelShowerSequence(): void {
    this.showerActive = false;
    this.showerElapsedSec = 0;
    this.showerProgress01 = 0;
    this.showerLastStep = -1;
  }

  public getRefreshBuffRemainingSec(): number {
    return this.refreshBuffRemainingSec;
  }

  public getPlayerSpeedMultiplier(): number {
    return this.refreshBuffRemainingSec > 0
      ? HOME_REFRESH_SPEED_MULTIPLIER
      : 1.0;
  }

  public getSelectedOutfitId(): PlayerOutfitId {
    return this.selectedOutfitId;
  }

  public openClosetModal(wantedLevel: number): boolean {
    if (
      this.activeModal !== 'none' ||
      this.restPhase !== 'idle' ||
      this.showerActive ||
      this.activeHomeSeatId !== null
    ) {
      return false;
    }
    if (wantedLevel > 0) {
      this.showToast(
        '🚨 警察追跡中は着替えできません',
        '手配を解除してから着替えてください',
        'warn',
        3200,
      );
      return false;
    }
    this.activeModal = 'closet';
    return true;
  }

  public selectPlayerOutfit(
    outfitId: PlayerOutfitId,
    timeOfDay: TimeOfDayMode,
    weather: WeatherMode,
    totalCoinsCollected: number,
  ): PlayerOutfitId {
    const safeId = sanitizePlayerOutfitId(outfitId);
    const def = getPlayerOutfitDef(safeId);
    this.selectedOutfitId = safeId;
    this.saveData.playerOutfitId = safeId;
    this.activeModal = 'none';
    this.persistCurrentState(timeOfDay, weather, totalCoinsCollected);
    this.showToast(
      `👔 「${def.name}」に着替えました`,
      def.subtitle,
      'save',
      3200,
    );
    return safeId;
  }

  public setSpawnPreference(
    pref: HomeSpawnPreference,
    timeOfDay: TimeOfDayMode,
    weather: WeatherMode,
    totalCoinsCollected: number,
  ): void {
    this.saveData.spawnAtHome = pref;
    if (this.hasSavedData) {
      this.persistCurrentState(timeOfDay, weather, totalCoinsCollected);
    }
  }

  /**
   * ベッドで指定時間帯まで休む＆ローカルセーブ（暗転フェード付き）。
   */
  public restToTimeOfDay(
    targetMode: TimeOfDayMode,
    labelWithClock: string,
    wantedLevel: number,
  ): boolean {
    if (wantedLevel > 0) {
      this.activeModal = 'none';
      this.showToast(
        '🚨 警察追跡中はベッドで休めません',
        '手配を解除してから休んでください',
        'warn',
        3200,
      );
      return false;
    }
    if (this.saveData.spawnAtHome === 'city_center' && !this.hasSavedData) {
      // 初回自宅セーブ時は次回起動を自宅玄関前から再開しやすい既定へ自動セット
      this.saveData.spawnAtHome = 'home_front';
    }
    this.activeModal = 'none';
    this.pendingRestTargetTime = targetMode;
    this.pendingRestLabel = labelWithClock;
    this.restPhase = 'fade_out';
    this.restTimerSec = 0;
    this.restFadeOpacity = 0;
    return true;
  }

  /**
   * 現在の時刻・天候・ガレージ状態のまま即時セーブする。
   */
  public saveNow(
    timeOfDay: TimeOfDayMode,
    weather: WeatherMode,
    totalCoinsCollected: number,
    onPlaySaveChime: () => void,
  ): boolean {
    if (this.saveData.spawnAtHome === 'city_center' && !this.hasSavedData) {
      this.saveData.spawnAtHome = 'home_front';
    }
    const ok = this.persistCurrentState(timeOfDay, weather, totalCoinsCollected);
    this.activeModal = 'none';
    if (ok) {
      onPlaySaveChime();
      this.showToast(
        '💾 現在の状態をセーブしました',
        `保存時刻: ${formatSaveTimestamp(this.saveData.updatedAtIso)}`,
        'save',
        3200,
      );
    } else {
      this.showToast(
        '⚠️ ローカルセーブを書き込めませんでした',
        'ブラウザのストレージ設定をご確認ください',
        'warn',
        3600,
      );
    }
    return ok;
  }

  /**
   * 現在ガレージ内にある対象車両を指定スロット（または空きスロット）へ保管＆即時ローカルセーブ。
   */
  public storeCurrentVehicleInSlot(
    slotIndex: number | null,
    ctx: HomeGarageActionContext,
  ): boolean {
    const targetVc =
      ctx.isDriving && ctx.activeVehicle
        ? ctx.activeVehicle
        : this.storableVehicle;
    if (!targetVc) {
      this.showToast(
        '🚗 保管できる車両がガレージ内にありません',
        '乗用車・バイク・自転車でガレージ内へ入ってから操作してください',
        'warn',
        3400,
      );
      return false;
    }
    if (!isVehicleGarageCompatible(targetVc)) {
      this.showToast(
        `🚌 ${targetVc.getDisplayName()}は大型車両のためガレージに入りません`,
        '個人車両（乗用車・スポーツカー・バイク・自転車）をご利用ください',
        'warn',
        3600,
      );
      return false;
    }
    if (!targetVc.isDrivable()) {
      this.showToast(
        '🔥 炎上・大破中の車両は保管できません',
        '復帰した車両でガレージへお越しください',
        'warn',
        3400,
      );
      return false;
    }

    const vehicleId = targetVc.getId();
    const slots = this.saveData.garage.slots;
    const existingIdx = slots.findIndex((s) => s !== null && s.vehicleId === vehicleId);

    let destIndex = slotIndex;
    if (destIndex === null || destIndex < 0 || destIndex >= MAX_GARAGE_SLOTS) {
      if (existingIdx >= 0) {
        destIndex = existingIdx;
      } else {
        const emptyIdx = slots.findIndex((s) => s === null);
        destIndex = emptyIdx >= 0 ? emptyIdx : 0;
      }
    }

    // 乗車中であれば安全にガレージ内の車両横へ降車させる
    if (ctx.isDriving && ctx.activeVehicle === targetVc) {
      ctx.onDismountForGarage();
    }

    // 同一車両が別スロットに既登録なら重複を避けて移動
    if (existingIdx >= 0 && existingIdx !== destIndex) {
      slots[existingIdx] = null;
    }

    // 上書き先の旧車両が別車種であれば街の初期位置へ安全復帰
    const overwritten = slots[destIndex];
    if (overwritten && overwritten.vehicleId !== vehicleId) {
      this.releaseVehicleBackToStreet(
        overwritten.vehicleId,
        ctx.vehicleControllers,
        ctx.collisionWorld,
        ctx.rainAmount,
      );
    }

    // 現在展示中だった別スロット車両は格納（非表示・0 DC）へ切替
    const prevActiveIdx = this.saveData.garage.activeSlotIndex;
    if (prevActiveIdx !== null && prevActiveIdx !== destIndex) {
      const prevRec = slots[prevActiveIdx];
      if (prevRec && prevRec.vehicleId !== vehicleId) {
        const prevVc = this.findVehicleById(prevRec.vehicleId, ctx.vehicleControllers);
        if (prevVc) {
          prevVc.setGarageStored(true);
        }
      }
    }

    // 新規保管車両をガレージ展示ベイへピカピカに整列配置
    const bay = PLAYER_HOME_METRICS.garageBayPose;
    targetVc.setGarageStored(false);
    targetVc.repairAndRespawn(bay.x, bay.y, bay.z, bay.yaw, ctx.rainAmount);

    const nowIso = new Date().toISOString();
    slots[destIndex] = {
      vehicleId,
      displayName: targetVc.getDisplayName(),
      vehicleType: targetVc.getType(),
      savedAtIso: nowIso,
    };
    this.saveData.garage.activeSlotIndex = destIndex;

    this.persistCurrentState(ctx.timeOfDay, ctx.weather, ctx.totalCoinsCollected);
    ctx.onPlaySaveChime();
    this.activeModal = 'none';
    this.showToast(
      `🚗 ${targetVc.getDisplayName()} をスロット ${destIndex + 1} に保管しました`,
      '愛車データをローカルセーブしました',
      'garage',
      3600,
    );
    return true;
  }

  /**
   * 保管済みスロットを選択し、ガレージ内の展示車両（1台のみ）を入れ替えて呼び出す。
   */
  public activateGarageSlot(
    slotIndex: number,
    ctx: HomeGarageActionContext,
  ): boolean {
    if (slotIndex < 0 || slotIndex >= MAX_GARAGE_SLOTS) return false;
    const rec = this.saveData.garage.slots[slotIndex];
    if (!rec) return false;

    const targetVc = this.findVehicleById(rec.vehicleId, ctx.vehicleControllers);
    if (!targetVc) {
      this.showToast(
        '⏳ 車両モデルの読み込み中です',
        '数秒後にもう一度お試しください',
        'warn',
        2600,
      );
      return false;
    }

    if (ctx.isDriving && ctx.activeVehicle) {
      ctx.onDismountForGarage();
    }

    // 他のスロット車両はすべて非表示格納（展示は常に最大1台＝追加VRAM/DCゼロ）
    for (let i = 0; i < MAX_GARAGE_SLOTS; i += 1) {
      if (i === slotIndex) continue;
      const other = this.saveData.garage.slots[i];
      if (!other) continue;
      const otherVc = this.findVehicleById(other.vehicleId, ctx.vehicleControllers);
      if (otherVc) {
        otherVc.setGarageStored(true);
      }
    }

    // もし未登録の車がガレージ内に停まっていた場合は安全に前の道路脇へ避けて重なりを防ぐ
    const bay = PLAYER_HOME_METRICS.garageBayPose;
    const parkZone = PLAYER_HOME_METRICS.garageParkDetectBounds;
    for (let i = 0; i < ctx.vehicleControllers.length; i += 1) {
      const otherVc = ctx.vehicleControllers[i];
      if (otherVc === targetVc || otherVc.isGarageStored()) continue;
      otherVc.getPosition(this.tempVehPos);
      if (
        this.tempVehPos.x >= parkZone.minX &&
        this.tempVehPos.x <= parkZone.maxX &&
        this.tempVehPos.z >= parkZone.minZ &&
        this.tempVehPos.z <= parkZone.maxZ
      ) {
        const road = PLAYER_HOME_METRICS.homeDrivewayRoadPose;
        otherVc.respawnAt(road.x, road.y, road.z, road.yaw);
      }
    }

    targetVc.setGarageStored(false);
    targetVc.repairAndRespawn(bay.x, bay.y, bay.z, bay.yaw, ctx.rainAmount);
    this.saveData.garage.activeSlotIndex = slotIndex;

    this.persistCurrentState(ctx.timeOfDay, ctx.weather, ctx.totalCoinsCollected);
    ctx.onPlaySaveChime();
    this.activeModal = 'none';
    this.showToast(
      `🔧 ${rec.displayName} をガレージへ呼び出しました`,
      'そのまま乗り込んで街へ出発できます',
      'garage',
      3400,
    );
    return true;
  }

  /**
   * 指定スロットの保管を解除し、格納中だった車両を元の街位置へ戻す。
   */
  public clearGarageSlot(
    slotIndex: number,
    ctx: HomeGarageActionContext,
  ): boolean {
    if (slotIndex < 0 || slotIndex >= MAX_GARAGE_SLOTS) return false;
    const rec = this.saveData.garage.slots[slotIndex];
    if (!rec) return false;

    const slots = this.saveData.garage.slots;
    slots[slotIndex] = null;

    // 格納中だった車両を元の街スポットへ安全復帰
    const vc = this.findVehicleById(rec.vehicleId, ctx.vehicleControllers);
    if (vc && vc.isGarageStored()) {
      this.releaseVehicleBackToStreet(
        rec.vehicleId,
        ctx.vehicleControllers,
        ctx.collisionWorld,
        ctx.rainAmount,
      );
    }

    if (this.saveData.garage.activeSlotIndex === slotIndex) {
      let nextActive: number | null = null;
      for (let i = 0; i < MAX_GARAGE_SLOTS; i += 1) {
        if (slots[i] !== null) {
          nextActive = i;
          break;
        }
      }
      this.saveData.garage.activeSlotIndex = nextActive;
      if (nextActive !== null) {
        const nextRec = slots[nextActive];
        if (nextRec) {
          const nextVc = this.findVehicleById(nextRec.vehicleId, ctx.vehicleControllers);
          if (nextVc && nextVc.isGarageStored()) {
            const bay = PLAYER_HOME_METRICS.garageBayPose;
            nextVc.setGarageStored(false);
            nextVc.repairAndRespawn(bay.x, bay.y, bay.z, bay.yaw, ctx.rainAmount);
          }
        }
      }
    }

    this.persistCurrentState(ctx.timeOfDay, ctx.weather, ctx.totalCoinsCollected);
    this.showToast(
      `スロット ${slotIndex + 1}（${rec.displayName}）の保管を解除しました`,
      null,
      'garage',
      3000,
    );
    return true;
  }

  /**
   * ローカルセーブを初期化し、格納中車両を街の初期位置へ安全復帰する。
   */
  public resetAllSaveData(ctx: HomeGarageActionContext): void {
    const slots = this.saveData.garage.slots;
    for (let i = 0; i < MAX_GARAGE_SLOTS; i += 1) {
      const rec = slots[i];
      if (!rec) continue;
      this.releaseVehicleBackToStreet(
        rec.vehicleId,
        ctx.vehicleControllers,
        ctx.collisionWorld,
        ctx.rainAmount,
      );
    }
    clearGameSave();
    this.saveData = createDefaultSaveData();
    this.hasSavedData = false;
    this.activeModal = 'none';
    this.selectedOutfitId = 'default';
    this.activeHomeSeatId = null;
    this.activeHomeSeatLabel = null;
    this.nearbySeatId = null;
    this.showerActive = false;
    this.showerElapsedSec = 0;
    this.showerProgress01 = 0;
    this.showerLastStep = -1;
    this.refreshBuffRemainingSec = 0;
    this.lastRefreshWholeSec = 0;
    this.showToast(
      '🗑️ セーブデータを初期化しました',
      '次回起動時は初期状態から開始します',
      'warn',
      3600,
    );
  }

  /** FIX-GARAGE-PAINT: 現在ガレージ内に入庫している車両コントローラを返す */
  public getStorableVehicle(): VehicleController | null {
    return this.storableVehicle;
  }

  public getStatus(): HomeGarageStatusSnapshot {
    const slots: HomeGarageSlotView[] = [];
    let storedCount = 0;
    for (let i = 0; i < MAX_GARAGE_SLOTS; i += 1) {
      const rec = this.saveData.garage.slots[i];
      if (rec) {
        storedCount += 1;
        slots.push({
          index: i,
          occupied: true,
          isActive: this.saveData.garage.activeSlotIndex === i,
          vehicleId: rec.vehicleId,
          displayName: rec.displayName,
          vehicleType: rec.vehicleType,
          savedAtLabel: formatSaveTimestamp(rec.savedAtIso),
        });
      } else {
        slots.push({
          index: i,
          occupied: false,
          isActive: false,
          vehicleId: null,
          displayName: '',
          vehicleType: null,
          savedAtLabel: '',
        });
      }
    }

    let storableAlreadySlotIndex: number | null = null;
    if (this.storableVehicle) {
      const sid = this.storableVehicle.getId();
      const idx = this.saveData.garage.slots.findIndex(
        (s) => s !== null && s.vehicleId === sid,
      );
      if (idx >= 0) storableAlreadySlotIndex = idx;
    }

    return {
      promptKind: this.promptKind,
      promptLabel: this.promptLabel,
      promptSubLabel: this.promptSubLabel,
      activeModal: this.activeModal,
      isInsideHome: this.isInsideHome,
      isInsideGarage: this.isInsideGarage,
      isOnSecondFloor: this.isOnSecondFloor,
      isShoesOff: this.isShoesOff,
      isSittingOnHomeSeat: this.activeHomeSeatId !== null,
      activeHomeSeatLabel: this.activeHomeSeatLabel,
      isShowerActive: this.showerActive,
      showerProgress01: this.showerProgress01,
      refreshBuffRemainingSec: this.refreshBuffRemainingSec,
      refreshBuffDurationSec: HOME_REFRESH_BUFF_DURATION_SEC,
      selectedOutfitId: this.selectedOutfitId,
      restFadeOpacity: this.restFadeOpacity,
      isRestingFade: this.restPhase !== 'idle',
      hasSavedData: this.hasSavedData,
      lastSavedAtLabel: formatSaveTimestamp(this.saveData.updatedAtIso),
      spawnPreference: this.saveData.spawnAtHome,
      slots,
      storedCount,
      maxSlots: MAX_GARAGE_SLOTS,
      activeSlotIndex: this.saveData.garage.activeSlotIndex,
      storableVehicleId: this.storableVehicle?.getId() ?? null,
      storableVehicleName: this.storableVehicle?.getDisplayName() ?? null,
      storableVehicleType: this.storableVehicle?.getType() ?? null,
      storableVehiclePaintable: this.storableVehicle?.hasPaintableBody() ?? false,
      storableAlreadySlotIndex,
      toastMessage: this.toastMessage,
      toastSubText: this.toastSubText,
      toastTone: this.toastTone,
    };
  }

  private persistCurrentState(
    timeOfDay: TimeOfDayMode,
    weather: WeatherMode,
    totalCoinsCollected: number,
  ): boolean {
    this.saveData.timeOfDay = timeOfDay;
    this.saveData.weather = weather;
    this.saveData.updatedAtIso = new Date().toISOString();
    this.saveData.playerOutfitId = this.selectedOutfitId;
    this.saveData.coinSummary = {
      totalCollected: Math.max(0, Math.floor(totalCoinsCollected)),
    };
    if (this.progressionProvider) {
      this.saveData.progression = this.progressionProvider();
    }
    if (this.npcRelationsProvider) {
      this.saveData.npcRelations = this.npcRelationsProvider();
    }
    if (this.bankProvider) {
      this.saveData.bank = this.bankProvider();
    }
    if (this.inventoryProvider) {
      this.saveData.inventory = this.inventoryProvider();
    }
    if (this.paymentPracticeProvider) {
      this.saveData.paymentPracticeEnabled = this.paymentPracticeProvider();
    }
    if (this.trainTransitProvider) {
      this.saveData.trainTransit = this.trainTransitProvider();
    }
    if (this.islandTreasureProvider) {
      this.saveData.islandTreasure = this.islandTreasureProvider();
    }
    if (this.islandWatercraftProvider) {
      this.saveData.islandWatercraft = this.islandWatercraftProvider();
    }
    if (this.islandFishingProvider) {
      this.saveData.islandFishing = this.islandFishingProvider();
    }
    if (this.kuroshioMysteryProvider) {
      this.saveData.kuroshioMystery = this.kuroshioMysteryProvider();
    }
    if (this.buddyKacchoProvider) {
      this.saveData.buddyKaccho = this.buddyKacchoProvider();
    }
    if (this.zeroFrontierProvider) {
      this.saveData.zeroFrontier = this.zeroFrontierProvider();
    }
    const ok = saveGameSave(this.saveData);
    if (ok) {
      this.hasSavedData = true;
    }
    return ok;
  }

  private findVehicleById(
    vehicleId: string,
    vehicleControllers: readonly VehicleController[],
  ): VehicleController | null {
    for (let i = 0; i < vehicleControllers.length; i += 1) {
      if (vehicleControllers[i].getId() === vehicleId) {
        return vehicleControllers[i];
      }
    }
    return null;
  }

  private releaseVehicleBackToStreet(
    vehicleId: string,
    vehicleControllers: readonly VehicleController[],
    collisionWorld: CollisionWorld,
    rainAmount: number,
  ): void {
    const vc = this.findVehicleById(vehicleId, vehicleControllers);
    if (!vc) return;
    const init = vc.getInitialSpawnPose();
    const gy = Math.max(0, collisionWorld.getGroundHeight(init.x, init.z));
    vc.setGarageStored(false);
    vc.repairAndRespawn(init.x, gy, init.z, init.yaw, rainAmount);
  }
}
