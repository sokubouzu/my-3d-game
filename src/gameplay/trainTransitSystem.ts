import type { TrainTransitSaveRecord } from '../systems/saveSystem';
import type { PaymentPracticeCompletionPayload } from '../ui/paymentPractice';
import type { TrainStationWorldPoint } from '../world/trainStationBuilder';
import { formatYen, type WalletSystem } from './wallet';

export type WorldAreaId = 'city' | 'takeshiba';
export type TrainPromptKind = 'none' | 'ticket_machine' | 'train_boarding';
export type TrainTransitPhase = 'idle' | 'fade_out' | 'loading_hold' | 'fade_in';

export const TRAIN_TICKET_FARE_YEN = 200;
export const TRAIN_TICKET_MAX_STACK = 9;
const TICKET_MACHINE_RANGE_SQ = 3.5 * 3.5;
const BOARDING_RANGE_SQ = 3.9 * 3.9;

const FADE_OUT_DURATION_SEC = 0.6;
const MIN_HOLD_DURATION_SEC = 0.85;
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
  /** 片道運賃（円） */
  ticketFareYen: number;
  /** 竹芝エリアゆき所持切符枚数 */
  toTakeshibaTickets: number;
  /** 中央駅ゆき所持切符枚数 */
  toCityTickets: number;
  /** 現在エリアから乗車するために必要な切符の所持枚数 */
  currentDirectionTickets: number;
  /** 竹芝エリアを訪問済みか */
  hasVisitedTakeshiba: boolean;
  /** 近接インタラクト種別 */
  nearbyKind: TrainPromptKind;
  /** 券売機モーダル開閉状態 */
  ticketModalOpen: boolean;
  /** 電車移動トランジション状態 */
  transitPhase: TrainTransitPhase;
  /** トランジション中か */
  isInTransit: boolean;
  /** トランジション暗転不透明度 (0..1) */
  transitFadeOpacity: number;
  /** トランジション見出し（例: '🚃 竹芝エリアへ出発します…'） */
  transitHeadline: string;
  /** トランジションサブ文言（例: 'まもなく 竹芝駅 に到着します' / '竹芝エリアを読み込み中…'） */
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
  readonly onPerformAreaSwitch: (targetArea: WorldAreaId) => void;
  readonly onPlayArrivalChime: () => void;
}

export const INITIAL_TRAIN_TRANSIT_STATUS: TrainTransitStatusSnapshot = {
  activeArea: 'city',
  activeAreaLabel: '中央シティ',
  currentStationName: '中央駅（竹芝線）',
  destinationAreaLabel: '竹芝エリア',
  ticketFareYen: TRAIN_TICKET_FARE_YEN,
  toTakeshibaTickets: 0,
  toCityTickets: 0,
  currentDirectionTickets: 0,
  hasVisitedTakeshiba: false,
  nearbyKind: 'none',
  ticketModalOpen: false,
  transitPhase: 'idle',
  isInTransit: false,
  transitFadeOpacity: 0,
  transitHeadline: '',
  transitSubline: '',
  isLoadingTakeshiba: false,
  toastMessage: null,
  toastSubText: null,
  toastTone: 'info',
};

/**
 * PHASE 6-TRAIN1a: 駅券売機・切符所持管理・電車往復トランジション制御システム。
 * - 毎フレーム update() はゼロアロケーション。
 * - `takeshiba_district_lite.glb` の初回遅延ロード完了をトランジション暗転中に安全待機してからエリア切替を実行する。
 */
export class TrainTransitSystem {
  private activeArea: WorldAreaId = 'city';
  private toTakeshibaTickets = 0;
  private toCityTickets = 0;
  private hasVisitedTakeshiba = false;

  private nearbyKind: TrainPromptKind = 'none';
  private ticketModalOpen = false;

  private transitPhase: TrainTransitPhase = 'idle';
  private transitTimerSec = 0;
  private transitFadeOpacity = 0;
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
        Math.min(TRAIN_TICKET_MAX_STACK, Math.floor(initialSave.toTakeshibaTickets)),
      );
      this.toCityTickets = Math.max(
        0,
        Math.min(TRAIN_TICKET_MAX_STACK, Math.floor(initialSave.toCityTickets)),
      );
      this.hasVisitedTakeshiba = initialSave.hasVisitedTakeshiba === true;
    }
  }

  public getActiveArea(): WorldAreaId {
    return this.activeArea;
  }

  public isInTransit(): boolean {
    return this.transitPhase !== 'idle';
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
    this.ticketModalOpen = false;
    this.transitPhase = 'idle';
    this.transitTimerSec = 0;
    this.transitFadeOpacity = 0;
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
        'きっぷはこれ以上持てません',
        `最大 ${TRAIN_TICKET_MAX_STACK} 枚まで所持できます`,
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
        `所持金が足りません（あと ${formatYen(shortfall)} 不足）`,
        'コイン収集・ミッション・コンビニATMで現金を用意してください',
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
    const destLabel = isCity ? '竹芝エリアゆき' : '中央駅ゆき';
    this.showToast(
      `🎫 ${destLabel}切符を購入しました！（所持 ${nextCount}枚）`,
      bonusYen > 0
        ? `けいさん正解ボーナス +${formatYen(bonusYen)} 獲得！ホームの電車ドアから乗車できます`
        : 'ホームの電車ドア（乗車口）へ進むと発車できます',
      'success',
      3400,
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
      '🎫 無料帰還パスを発行しました！',
      'ホームの電車ドア（乗車口）から中央駅へ戻れます',
      'success',
      3200,
    );
    return true;
  }

  /**
   * 電車ドア乗車ポイントから往復トランジションを開始する。
   * 初回の竹芝行きでは ensureTargetLoaded() を暗転裏で並列実行し、完了後に安全切替する。
   */
  public beginBoardingTransit(
    ensureTargetLoaded?: () => Promise<void>,
  ): { started: boolean; reason?: 'no_ticket' | 'busy' } {
    if (this.transitPhase !== 'idle') {
      return { started: false, reason: 'busy' };
    }
    const isCity = this.activeArea === 'city';
    const tickets = isCity ? this.toTakeshibaTickets : this.toCityTickets;
    if (tickets <= 0) {
      const dest = isCity ? '竹芝エリアゆき' : '中央駅ゆき';
      this.showToast(
        `🎫 ${dest}のきっぷが必要です`,
        `ホーム近くの券売機で切符（${formatYen(TRAIN_TICKET_FARE_YEN)}）を購入してください`,
        'warn',
        3400,
      );
      return { started: false, reason: 'no_ticket' };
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
    this.transitPhase = 'fade_out';
    this.transitTimerSec = 0;
    this.transitFadeOpacity = 0;
    this.switchedAreaThisTrip = false;
    this.pendingLoadFailed = false;

    if (targetArea === 'takeshiba') {
      this.transitHeadline = '🚃 竹芝線 発車します…';
      this.transitSubline = 'まもなく 竹芝駅 に到着します';
    } else {
      this.transitHeadline = '🚃 中央駅ゆき 発車します…';
      this.transitSubline = 'まもなく 中央駅 に到着します';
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
    boardingPos: TrainStationWorldPoint | null,
    callbacks: TrainTransitTickCallbacks,
  ): boolean {
    let changed = false;

    if (this.toastMessage !== null && nowMs > this.toastUntilMs) {
      this.toastMessage = null;
      this.toastSubText = null;
      changed = true;
    }

    // 1. トランジション演出フェーズ進行
    if (this.transitPhase !== 'idle') {
      this.transitTimerSec += dt;
      if (this.transitPhase === 'fade_out') {
        const p = Math.min(1, this.transitTimerSec / FADE_OUT_DURATION_SEC);
        this.transitFadeOpacity = p;
        changed = true;
        if (p >= 1) {
          this.transitPhase = 'loading_hold';
          this.transitTimerSec = 0;
        }
      } else if (this.transitPhase === 'loading_hold') {
        this.transitFadeOpacity = 1;
        if (this.isLoadingTakeshiba) {
          const nextSub = '竹芝エリアを読み込み中…（初回のみ）';
          if (this.transitSubline !== nextSub) {
            this.transitSubline = nextSub;
            changed = true;
          }
        }
        if (
          this.pendingLoadReady &&
          this.transitTimerSec >= MIN_HOLD_DURATION_SEC
        ) {
          if (this.pendingLoadFailed && this.pendingTargetArea) {
            // ロード失敗時は元のエリアへ安全復帰＆切符返還
            if (this.pendingTargetArea === 'takeshiba') {
              this.toTakeshibaTickets = Math.min(
                TRAIN_TICKET_MAX_STACK,
                this.toTakeshibaTickets + 1,
              );
            }
            this.showToast(
              '竹芝エリアの読み込みに失敗しました',
              'きっぷを返還しました。しばらくしてから再度お試しください',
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
            this.transitSubline =
              this.activeArea === 'takeshiba'
                ? '竹芝駅 に到着しました'
                : '中央駅 に到着しました';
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
          this.pendingTargetArea = null;
          this.showToast(
            arrivedArea === 'takeshiba'
              ? '🌊 竹芝エリアに到着しました！'
              : '🏙️ 中央駅に到着しました！',
            arrivedArea === 'takeshiba'
              ? '帰るときは竹芝駅の券売機＆電車からいつでも戻れます'
              : '元の街へ戻りました',
            'info',
            3400,
          );
        }
      }
      return changed;
    }

    // 2. 近接インタラクト判定（券売機・電車乗車口）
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
    return {
      activeArea: this.activeArea,
      activeAreaLabel: isCity ? '中央シティ' : '竹芝エリア',
      currentStationName: isCity ? '中央駅（竹芝線）' : '竹芝駅',
      destinationAreaLabel: isCity ? '竹芝エリア' : '中央シティ',
      ticketFareYen: TRAIN_TICKET_FARE_YEN,
      toTakeshibaTickets: this.toTakeshibaTickets,
      toCityTickets: this.toCityTickets,
      currentDirectionTickets: isCity
        ? this.toTakeshibaTickets
        : this.toCityTickets,
      hasVisitedTakeshiba: this.hasVisitedTakeshiba,
      nearbyKind: this.nearbyKind,
      ticketModalOpen: this.ticketModalOpen,
      transitPhase: this.transitPhase,
      isInTransit: this.transitPhase !== 'idle',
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
