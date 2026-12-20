import type { TrainTransitSaveRecord } from '../systems/saveSystem';
import type { PaymentPracticeCompletionPayload } from '../ui/paymentPractice';
import type {
  StationTrainState,
  TrainStationWorldPoint,
} from '../world/trainStationBuilder';
import { formatYen, type WalletSystem } from './wallet';

export type WorldAreaId = 'city' | 'takeshiba' | 'island';
export type TrainPromptKind =
  | 'none'
  | 'ticket_machine'
  | 'ticket_gate'
  | 'train_boarding';
export type TrainTransitPhase =
  | 'idle'
  | 'departing'
  | 'cabin_ride'
  | 'fade_to_dest'
  | 'fade_in';

export const TRAIN_TICKET_FARE_YEN = 200;
export const TRAIN_TICKET_MAX_STACK = 9;
const TICKET_MACHINE_RANGE_SQ = 3.5 * 3.5;
const TICKET_GATE_RANGE_SQ = 2.6 * 2.6;
const BOARDING_RANGE_SQ = 4.0 * 4.0;

const DEPARTING_DURATION_SEC = 1.75;
const DEPARTING_FADE_START_SEC = 1.15;
const CABIN_RIDE_DURATION_SEC = 6.5;
const CABIN_FADE_IN_SEC = 0.42;
const FADE_TO_DEST_DURATION_SEC = 0.55;
const FADE_IN_DURATION_SEC = 0.55;

export interface TrainTransitStatusSnapshot {
  /** 現在プレイヤーが滞在しているエリア */
  activeArea: WorldAreaId;
  /** 表示用エリア名 */
  activeAreaLabel: string;
  /** 現在エリアの駅名 */
  currentStationName: string;
  /** 乗車先の行き先名 */
  destinationAreaLabel: string;
  /** 現在エリアの切符表示ラベル（ひらがな） */
  currentTicketLabel: string;
  /** 片道運賃（円） */
  ticketFareYen: number;
  /** 竹芝エリアゆき所持切符枚数 */
  toTakeshibaTickets: number;
  /** 中央駅（もとのまち）ゆき所持切符枚数 */
  toCityTickets: number;
  /** 現在エリアから乗車するために必要な切符の所持枚数 */
  currentDirectionTickets: number;
  /** 竹芝エリアを訪問済みか */
  hasVisitedTakeshiba: boolean;
  /** 近接インタラクト種別 */
  nearbyKind: TrainPromptKind;
  /** 現在駅の動く電車状態 */
  stationTrainState: StationTrainState;
  /** 現在駅の自動改札が開いているか */
  isGateOpen: boolean;
  /** 券売機モーダル開閉状態 */
  ticketModalOpen: boolean;
  /** 電車移動トランジション状態 */
  transitPhase: TrainTransitPhase;
  /** トランジション中か */
  isInTransit: boolean;
  /** 車内・車窓3Dビュー表示中か */
  isCabinViewActive: boolean;
  /** 車内ビュー進行率 (0..1) */
  cabinProgress01: number;
  /** 車内ドア上・HUD 案内メイン文言 */
  cabinAnnouncementMain: string;
  /** 車内ドア上・HUD 案内サブ文言 */
  cabinAnnouncementSub: string;
  /** スキップ可能か */
  canSkipCabin: boolean;
  /** トランジション暗転不透明度 (0..1) */
  transitFadeOpacity: number;
  /** トランジション見出し */
  transitHeadline: string;
  /** トランジションサブ文言 */
  transitSubline: string;
  /** 初回竹芝遅延ロード中か */
  isLoadingTakeshiba: boolean;
  /** 軽量通知トースト */
  toastMessage: string | null;
  toastSubText: string | null;
  toastTone: 'info' | 'success' | 'warn';
}

export interface TrainTicketPurchaseResult {
  readonly ok: boolean;
  readonly reason?: 'insufficient_funds' | 'max_stack';
  readonly fareYen: number;
  readonly bonusYen: number;
  readonly newTicketCount: number;
}

export interface TrainTransitTickCallbacks {
  readonly onEnterCabinView: (targetArea: WorldAreaId) => void;
  readonly onExitCabinView: () => void;
  readonly onPerformAreaSwitch: (targetArea: WorldAreaId) => void;
  readonly onPlayArrivalChime: () => void;
}

export const INITIAL_TRAIN_TRANSIT_STATUS: TrainTransitStatusSnapshot = {
  activeArea: 'city',
  activeAreaLabel: 'もとのまち（中央シティ）',
  currentStationName: '中央駅（竹芝線）',
  destinationAreaLabel: 'たけしば（竹芝）',
  currentTicketLabel: 'たけしば いき',
  ticketFareYen: TRAIN_TICKET_FARE_YEN,
  toTakeshibaTickets: 0,
  toCityTickets: 0,
  currentDirectionTickets: 0,
  hasVisitedTakeshiba: false,
  nearbyKind: 'none',
  stationTrainState: 'away',
  isGateOpen: false,
  ticketModalOpen: false,
  transitPhase: 'idle',
  isInTransit: false,
  isCabinViewActive: false,
  cabinProgress01: 0,
  cabinAnnouncementMain: '',
  cabinAnnouncementSub: '',
  canSkipCabin: false,
  transitFadeOpacity: 0,
  transitHeadline: '',
  transitSubline: '',
  isLoadingTakeshiba: false,
  toastMessage: null,
  toastSubText: null,
  toastTone: 'info',
};

/**
 * PHASE 6-TRAIN1b: 駅券売機・自動改札・動く電車乗車・車内ビュー＆往復トランジション制御システム。
 * - 毎フレーム update() はゼロアロケーション。
 * - 初回竹芝乗車時に軽量プロシージャル竹芝ベイサイドエリアを裏で初期化完了させてからエリア切替を実行する。
 */
export class TrainTransitSystem {
  private activeArea: WorldAreaId = 'city';
  private toTakeshibaTickets = 0;
  private toCityTickets = 0;
  private hasVisitedTakeshiba = false;

  private nearbyKind: TrainPromptKind = 'none';
  private stationTrainState: StationTrainState = 'away';
  private isGateOpen = false;
  private ticketModalOpen = false;

  private transitPhase: TrainTransitPhase = 'idle';
  private transitTimerSec = 0;
  private transitFadeOpacity = 0;
  private cabinProgress01 = 0;
  private cabinSkipRequested = false;
  private cabinAnnouncementMain = '';
  private cabinAnnouncementSub = '';

  private pendingTargetArea: WorldAreaId | null = null;
  private pendingLoadReady = true;
  private pendingLoadFailed = false;
  private switchedAreaThisTrip = false;
  private transitHeadline = '';
  private transitSubline = '';
  private isLoadingTakeshiba = false;

  private toastMessage: string | null = null;
  private toastSubText: string | null = null;
  private toastTone: 'info' | 'success' | 'warn' = 'info';
  private toastUntilMs = 0;

  constructor(initialSave?: TrainTransitSaveRecord) {
    if (initialSave) {
      this.toTakeshibaTickets = Math.max(
        0,
        Math.min(
          TRAIN_TICKET_MAX_STACK,
          Math.floor(initialSave.toTakeshibaTickets),
        ),
      );
      this.toCityTickets = Math.max(
        0,
        Math.min(
          TRAIN_TICKET_MAX_STACK,
          Math.floor(initialSave.toCityTickets),
        ),
      );
      this.hasVisitedTakeshiba = initialSave.hasVisitedTakeshiba === true;
    }
  }

  public getActiveArea(): WorldAreaId {
    return this.activeArea;
  }

  public setActiveArea(area: WorldAreaId): void {
    this.activeArea = area;
    this.nearbyKind = 'none';
    this.ticketModalOpen = false;
  }

  public isInTransit(): boolean {
    return this.transitPhase !== 'idle';
  }

  public isCabinViewActive(): boolean {
    return this.transitPhase === 'cabin_ride';
  }

  public isDepartingPhase(): boolean {
    return this.transitPhase === 'departing';
  }

  public getCabinProgress01(): number {
    return this.cabinProgress01;
  }

  public getPendingTargetArea(): WorldAreaId | null {
    return this.pendingTargetArea;
  }

  public isTicketModalOpen(): boolean {
    return this.ticketModalOpen;
  }

  public getNearbyKind(): TrainPromptKind {
    return this.nearbyKind;
  }

  public getCurrentDirectionTicketCount(): number {
    return this.activeArea === 'city'
      ? this.toTakeshibaTickets
      : this.toCityTickets;
  }

  public exportSaveRecord(): TrainTransitSaveRecord {
    return {
      toTakeshibaTickets: this.toTakeshibaTickets,
      toCityTickets: this.toCityTickets,
      hasVisitedTakeshiba: this.hasVisitedTakeshiba,
    };
  }

  public resetToInitial(clearTickets = false): void {
    this.activeArea = 'city';
    this.nearbyKind = 'none';
    this.stationTrainState = 'away';
    this.isGateOpen = false;
    this.ticketModalOpen = false;
    this.transitPhase = 'idle';
    this.transitTimerSec = 0;
    this.transitFadeOpacity = 0;
    this.cabinProgress01 = 0;
    this.cabinSkipRequested = false;
    this.cabinAnnouncementMain = '';
    this.cabinAnnouncementSub = '';
    this.pendingTargetArea = null;
    this.pendingLoadReady = true;
    this.pendingLoadFailed = false;
    this.switchedAreaThisTrip = false;
    this.isLoadingTakeshiba = false;
    this.toastMessage = null;
    this.toastSubText = null;
    this.toastUntilMs = 0;
    if (clearTickets) {
      this.toTakeshibaTickets = 0;
      this.toCityTickets = 0;
      this.hasVisitedTakeshiba = false;
    }
  }

  public showToast(
    message: string,
    subText: string | null = null,
    tone: 'info' | 'success' | 'warn' = 'info',
    durationMs = 3000,
  ): void {
    this.toastMessage = message;
    this.toastSubText = subText;
    this.toastTone = tone;
    this.toastUntilMs = performance.now() + durationMs;
  }

  public openTicketModal(): boolean {
    if (this.transitPhase !== 'idle') return false;
    this.ticketModalOpen = true;
    return true;
  }

  public closeTicketModal(): boolean {
    if (!this.ticketModalOpen) return false;
    this.ticketModalOpen = false;
    return true;
  }

  public requestSkipCabin(): boolean {
    if (this.transitPhase !== 'cabin_ride') return false;
    this.cabinSkipRequested = true;
    return true;
  }

  /**
   * 券売機での切符購入（通常ワンタップ／けいさんモード正解ボーナス両対応）。
   */
  public purchaseTicket(
    wallet: WalletSystem,
    practicePayload?: PaymentPracticeCompletionPayload,
  ): TrainTicketPurchaseResult {
    const isCity = this.activeArea === 'city';
    const currentCount = isCity ? this.toTakeshibaTickets : this.toCityTickets;
    if (currentCount >= TRAIN_TICKET_MAX_STACK) {
      this.showToast(
        'きっぷは これいじょう もてません',
        `さいだい ${TRAIN_TICKET_MAX_STACK} まい まで もてます`,
        'warn',
        2600,
      );
      return {
        ok: false,
        reason: 'max_stack',
        fareYen: TRAIN_TICKET_FARE_YEN,
        bonusYen: 0,
        newTicketCount: currentCount,
      };
    }

    if (!wallet.spend(TRAIN_TICKET_FARE_YEN)) {
      const shortfall = Math.max(0, TRAIN_TICKET_FARE_YEN - wallet.getBalance());
      this.showToast(
        `おかねが たりないよ（あと ${formatYen(shortfall)}）`,
        'コインや コンビニの ATM で おかねを よういしてね！',
        'warn',
        3400,
      );
      return {
        ok: false,
        reason: 'insufficient_funds',
        fareYen: TRAIN_TICKET_FARE_YEN,
        bonusYen: 0,
        newTicketCount: currentCount,
      };
    }

    let bonusYen = 0;
    if (practicePayload && practicePayload.bonusYen > 0) {
      bonusYen = wallet.addBonus(practicePayload.bonusYen);
    }

    if (isCity) {
      this.toTakeshibaTickets += 1;
    } else {
      this.toCityTickets += 1;
    }
    const nextCount = isCity ? this.toTakeshibaTickets : this.toCityTickets;
    const destLabel = isCity ? 'たけしば いき' : 'もとのまち いき';
    this.showToast(
      `🎫 ${destLabel} の きっぷを かったよ！（${nextCount}まい）`,
      bonusYen > 0
        ? `けいさん ボーナス +${formatYen(bonusYen)}！ つぎは ② かいさつぐち へ すすもう！`
        : 'つぎは ② かいさつぐち を とおって ホームへ すすもう！',
      'success',
      3800,
    );

    return {
      ok: true,
      fareYen: TRAIN_TICKET_FARE_YEN,
      bonusYen,
      newTicketCount: nextCount,
    };
  }

  /**
   * 竹芝エリア滞在中に所持金不足（< ¥200）かつ帰還きっぷ 0 枚となった場合の
   * ソフトロック防止用・無料帰還パス発行（いつでも元の街へ戻れることを保証）。
   */
  public issueEmergencyReturnPass(wallet: WalletSystem): boolean {
    if (this.activeArea !== 'takeshiba') return false;
    if (this.toCityTickets > 0) return false;
    if (wallet.getBalance() >= TRAIN_TICKET_FARE_YEN) return false;
    this.toCityTickets = 1;
    this.showToast(
      '🎫 もとのまち いき むりょうきっぷを もらったよ！',
      '② かいさつぐち を とおって でんしゃに のろう！',
      'success',
      3400,
    );
    return true;
  }

  /**
   * 停車中の電車乗車ポイントから「発車演出 → 車内・車窓ビュー → 到着」シーケンスを開始する。
   */
  public beginBoardingTransit(
    trainState: StationTrainState,
    ensureTargetLoaded?: () => Promise<void>,
  ): { started: boolean; reason?: 'no_ticket' | 'train_not_stopped' | 'busy' } {
    if (this.transitPhase !== 'idle' || this.activeArea === 'island') {
      return { started: false, reason: 'busy' };
    }
    const isCity = this.activeArea === 'city';
    const tickets = isCity ? this.toTakeshibaTickets : this.toCityTickets;
    if (tickets <= 0) {
      const dest = isCity ? 'たけしば いき' : 'もとのまち いき';
      this.showToast(
        `🎫 ${dest} の きっぷを かってね！`,
        `① きっぷうりば（${formatYen(TRAIN_TICKET_FARE_YEN)}）で かえるよ`,
        'warn',
        3400,
      );
      return { started: false, reason: 'no_ticket' };
    }

    if (trainState !== 'stopped' && trainState !== 'arrived_stay') {
      this.showToast(
        '🚃 でんしゃが まもなく つきます',
        'ホームで すこし まってね！',
        'info',
        2600,
      );
      return { started: false, reason: 'train_not_stopped' };
    }

    // 切符を 1 枚消費して発車
    if (isCity) {
      this.toTakeshibaTickets -= 1;
    } else {
      this.toCityTickets -= 1;
    }
    const targetArea: WorldAreaId = isCity ? 'takeshiba' : 'city';
    this.ticketModalOpen = false;
    this.nearbyKind = 'none';
    this.pendingTargetArea = targetArea;
    this.transitPhase = 'departing';
    this.transitTimerSec = 0;
    this.transitFadeOpacity = 0;
    this.cabinProgress01 = 0;
    this.cabinSkipRequested = false;
    this.switchedAreaThisTrip = false;
    this.pendingLoadFailed = false;

    if (targetArea === 'takeshiba') {
      this.transitHeadline = '🚃 たけしば いき はっしゃします！';
      this.transitSubline = 'ドアが しまります ごちゅういください';
      this.cabinAnnouncementMain = 'つぎは たけしば（竹芝）';
      this.cabinAnnouncementSub = 'たけしばせん うんてんちゅう';
    } else {
      this.transitHeadline = '🚃 もとのまち いき はっしゃします！';
      this.transitSubline = 'ドアが しまります ごちゅういください';
      this.cabinAnnouncementMain = 'つぎは もとのまち（中央駅）';
      this.cabinAnnouncementSub = 'ちゅうおうえき いき うんてんちゅう';
    }

    if (ensureTargetLoaded) {
      this.pendingLoadReady = false;
      this.isLoadingTakeshiba = targetArea === 'takeshiba';
      ensureTargetLoaded()
        .then(() => {
          this.pendingLoadReady = true;
          this.isLoadingTakeshiba = false;
        })
        .catch((err: unknown) => {
          console.warn('[TrainTransit] Failed to lazy-load destination:', err);
          this.pendingLoadFailed = true;
          this.pendingLoadReady = true;
          this.isLoadingTakeshiba = false;
        });
    } else {
      this.pendingLoadReady = true;
      this.isLoadingTakeshiba = false;
    }

    return { started: true };
  }

  /**
   * 毎フレーム更新（ゼロアロケーション）。状態が変化したフレームで true を返す。
   */
  public update(
    dt: number,
    nowMs: number,
    canInteractOnFoot: boolean,
    playerX: number,
    playerY: number,
    playerZ: number,
    ticketPos: TrainStationWorldPoint | null,
    gatePos: TrainStationWorldPoint | null,
    boardingPos: TrainStationWorldPoint | null,
    stationTrainState: StationTrainState,
    isGateOpen: boolean,
    callbacks: TrainTransitTickCallbacks,
  ): boolean {
    let changed = false;

    if (
      stationTrainState !== this.stationTrainState ||
      isGateOpen !== this.isGateOpen
    ) {
      this.stationTrainState = stationTrainState;
      this.isGateOpen = isGateOpen;
      changed = true;
    }

    if (this.toastMessage !== null && nowMs > this.toastUntilMs) {
      this.toastMessage = null;
      this.toastSubText = null;
      changed = true;
    }

    // 1. 発車 → 車内ビュー → 目的地切替 → 到着フェードイン 進行
    if (this.transitPhase !== 'idle') {
      this.transitTimerSec += dt;

      if (this.transitPhase === 'departing') {
        if (this.transitTimerSec >= DEPARTING_FADE_START_SEC) {
          const fadeSpan = Math.max(
            0.1,
            DEPARTING_DURATION_SEC - DEPARTING_FADE_START_SEC,
          );
          const p = Math.min(
            1,
            (this.transitTimerSec - DEPARTING_FADE_START_SEC) / fadeSpan,
          );
          this.transitFadeOpacity = p;
          changed = true;
        }
        if (this.transitTimerSec >= DEPARTING_DURATION_SEC) {
          this.transitPhase = 'cabin_ride';
          this.transitTimerSec = 0;
          this.cabinProgress01 = 0;
          this.transitFadeOpacity = 1;
          if (this.pendingTargetArea) {
            callbacks.onEnterCabinView(this.pendingTargetArea);
          }
          changed = true;
        }
      } else if (this.transitPhase === 'cabin_ride') {
        const p = Math.min(1, this.transitTimerSec / CABIN_RIDE_DURATION_SEC);
        this.cabinProgress01 = p;
        // 車内ビュー開始直後の短いフェードイン
        if (this.transitTimerSec < CABIN_FADE_IN_SEC) {
          this.transitFadeOpacity =
            1 - Math.min(1, this.transitTimerSec / CABIN_FADE_IN_SEC);
        } else {
          this.transitFadeOpacity = 0;
        }

        const isToTakeshiba = this.pendingTargetArea === 'takeshiba';
        const soonPhase = p >= 0.58;
        const nextMain = isToTakeshiba
          ? soonPhase
            ? 'まもなく たけしば（竹芝）'
            : 'つぎは たけしば（竹芝）'
          : soonPhase
            ? 'まもなく もとのまち（中央駅）'
            : 'つぎは もとのまち（中央駅）';
        const nextSub =
          this.cabinSkipRequested && !this.pendingLoadReady
            ? 'たけしば エリアを よみこみちゅう…'
            : soonPhase
              ? 'まもなく とうちゃくします！'
              : isToTakeshiba
                ? 'たけしばせん うんてんちゅう'
                : 'ちゅうおうえき いき うんてんちゅう';

        if (
          nextMain !== this.cabinAnnouncementMain ||
          nextSub !== this.cabinAnnouncementSub
        ) {
          this.cabinAnnouncementMain = nextMain;
          this.cabinAnnouncementSub = nextSub;
        }
        changed = true;

        const readyToFinish =
          (p >= 1 || this.cabinSkipRequested) && this.pendingLoadReady;
        if (readyToFinish) {
          this.transitPhase = 'fade_to_dest';
          this.transitTimerSec = 0;
          this.transitFadeOpacity = 0;
          this.transitHeadline = isToTakeshiba
            ? '🌊 たけしばえき に とうちゃく！'
            : '🏙️ もとのまち（中央駅）に とうちゃく！';
          this.transitSubline = 'ドアが ひらきます ホームへ おりよう';
          changed = true;
        }
      } else if (this.transitPhase === 'fade_to_dest') {
        const p = Math.min(1, this.transitTimerSec / FADE_TO_DEST_DURATION_SEC);
        this.transitFadeOpacity = p;
        changed = true;
        if (p >= 1 && this.pendingLoadReady) {
          callbacks.onExitCabinView();
          if (this.pendingLoadFailed && this.pendingTargetArea) {
            if (this.pendingTargetArea === 'takeshiba') {
              this.toTakeshibaTickets = Math.min(
                TRAIN_TICKET_MAX_STACK,
                this.toTakeshibaTickets + 1,
              );
            }
            this.showToast(
              'たけしば エリアの よみこみに しっぱいしました',
              'きっぷを かえしたよ。もういちど ためしてね',
              'warn',
              4000,
            );
          } else if (this.pendingTargetArea && !this.switchedAreaThisTrip) {
            this.activeArea = this.pendingTargetArea;
            if (this.activeArea === 'takeshiba') {
              this.hasVisitedTakeshiba = true;
            }
            this.switchedAreaThisTrip = true;
            callbacks.onPerformAreaSwitch(this.activeArea);
            callbacks.onPlayArrivalChime();
          }
          this.transitPhase = 'fade_in';
          this.transitTimerSec = 0;
          changed = true;
        }
      } else if (this.transitPhase === 'fade_in') {
        const p = Math.min(1, this.transitTimerSec / FADE_IN_DURATION_SEC);
        this.transitFadeOpacity = 1 - p;
        changed = true;
        if (p >= 1) {
          const arrivedArea = this.activeArea;
          this.transitPhase = 'idle';
          this.transitTimerSec = 0;
          this.transitFadeOpacity = 0;
          this.cabinProgress01 = 0;
          this.cabinSkipRequested = false;
          this.pendingTargetArea = null;
          this.showToast(
            arrivedArea === 'takeshiba'
              ? '🌊 たけしばえき に ついたよ！'
              : '🏙️ もとのまち（中央駅）に ついたよ！',
            arrivedArea === 'takeshiba'
              ? 'かいさつを でて あそぼう！かえるときも きっぷ→かいさつ→でんしゃ で もどれるよ'
              : 'ただいま！また いつでも たけしば へ いけるよ',
            'success',
            4000,
          );
        }
      }
      return changed;
    }

    // 2. 近接インタラクト判定（券売機・自動改札・電車乗車口）
    let nextNearby: TrainPromptKind = 'none';
    if (canInteractOnFoot && !this.ticketModalOpen) {
      let bestDistSq = Infinity;
      if (ticketPos && Math.abs(playerY - ticketPos.y) <= 1.25) {
        const dx = playerX - ticketPos.x;
        const dz = playerZ - ticketPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= TICKET_MACHINE_RANGE_SQ && dSq < bestDistSq) {
          bestDistSq = dSq;
          nextNearby = 'ticket_machine';
        }
      }
      if (gatePos && Math.abs(playerY - gatePos.y) <= 1.25 && !isGateOpen) {
        const dx = playerX - gatePos.x;
        const dz = playerZ - gatePos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= TICKET_GATE_RANGE_SQ && dSq < bestDistSq) {
          bestDistSq = dSq;
          nextNearby = 'ticket_gate';
        }
      }
      if (boardingPos && Math.abs(playerY - boardingPos.y) <= 1.25) {
        const dx = playerX - boardingPos.x;
        const dz = playerZ - boardingPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= BOARDING_RANGE_SQ && dSq < bestDistSq) {
          bestDistSq = dSq;
          nextNearby = 'train_boarding';
        }
      }
    }

    if (nextNearby !== this.nearbyKind) {
      this.nearbyKind = nextNearby;
      changed = true;
    }

    return changed;
  }

  public getStatus(): TrainTransitStatusSnapshot {
    const isCity = this.activeArea === 'city';
    const isIsland = this.activeArea === 'island';
    return {
      activeArea: this.activeArea,
      activeAreaLabel: isCity
        ? 'もとのまち（中央シティ）'
        : isIsland
          ? 'しおかぜじま（潮風島）'
          : 'たけしば（竹芝エリア）',
      currentStationName: isCity
        ? '中央駅（竹芝線）'
        : isIsland
          ? 'しおかぜじま 桟橋'
          : '竹芝駅',
      destinationAreaLabel: isCity
        ? 'たけしば（竹芝）'
        : isIsland
          ? 'たけしば（ふね）'
          : 'もとのまち（中央駅）',
      currentTicketLabel: isCity
        ? 'たけしば いき'
        : isIsland
          ? 'たけしば ゆき ふね'
          : 'もとのまち いき',
      ticketFareYen: TRAIN_TICKET_FARE_YEN,
      toTakeshibaTickets: this.toTakeshibaTickets,
      toCityTickets: this.toCityTickets,
      currentDirectionTickets: isCity
        ? this.toTakeshibaTickets
        : isIsland
          ? 0
          : this.toCityTickets,
      hasVisitedTakeshiba: this.hasVisitedTakeshiba,
      nearbyKind: this.nearbyKind,
      stationTrainState: this.stationTrainState,
      isGateOpen: this.isGateOpen,
      ticketModalOpen: this.ticketModalOpen,
      transitPhase: this.transitPhase,
      isInTransit: this.transitPhase !== 'idle',
      isCabinViewActive: this.transitPhase === 'cabin_ride',
      cabinProgress01: this.cabinProgress01,
      cabinAnnouncementMain: this.cabinAnnouncementMain,
      cabinAnnouncementSub: this.cabinAnnouncementSub,
      canSkipCabin: this.transitPhase === 'cabin_ride',
      transitFadeOpacity: this.transitFadeOpacity,
      transitHeadline: this.transitHeadline,
      transitSubline: this.transitSubline,
      isLoadingTakeshiba: this.isLoadingTakeshiba,
      toastMessage: this.toastMessage,
      toastSubText: this.toastSubText,
      toastTone: this.toastTone,
    };
  }
}
