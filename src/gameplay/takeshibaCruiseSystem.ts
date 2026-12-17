import type { PaymentPracticeCompletionPayload } from '../ui/paymentPractice';
import {
  TAKESHIBA_CRUISE_BOARDING_SPEC,
  TAKESHIBA_CRUISE_DURATION_SEC,
  TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC,
  TAKESHIBA_CRUISE_TICKET_FARE_YEN,
  TAKESHIBA_CRUISE_TICKET_MAX_STACK,
} from '../world/takeshibaBaysideConfig';
import { formatYen, type WalletSystem } from './wallet';

export type BaysideCruisePromptKind = 'none' | 'ticket_booth' | 'ship_boarding';
export type BaysideCruiseCameraMode = 'deck' | 'overview';

export interface BaysideCruiseStatusSnapshot {
  /** 所持している遊覧船乗船チケット枚数 */
  tickets: number;
  /** 乗船料（円） */
  ticketFareYen: number;
  /** 近接インタラクト種別 */
  nearbyKind: BaysideCruisePromptKind;
  /** 乗船券売所モーダル開閉状態 */
  ticketModalOpen: boolean;
  /** 東京湾周遊クルーズ乗船中か */
  isCruising: boolean;
  /** クルーズ進行率 (0..1) */
  progress01: number;
  /** 残り秒数（目安表示用） */
  remainingSec: number;
  /** クルーズ中のカメラ視点（① デッキ目線 / ② ふね全体ビュー） */
  cameraMode: BaysideCruiseCameraMode;
  /** 観光アナウンスバナー表示中か */
  announcementVisible: boolean;
  /** 観光アナウンス メイン文言（ひらがな併記） */
  announcementMain: string;
  /** 観光アナウンス サブ文言 */
  announcementSub: string;
  /** 軽量通知トースト */
  toastMessage: string | null;
  toastSubText: string | null;
  toastTone: 'info' | 'success' | 'warn';
}

export interface BaysideCruiseTicketPurchaseResult {
  readonly ok: boolean;
  readonly reason?: 'insufficient_funds' | 'max_stack';
  readonly fareYen: number;
  readonly bonusYen: number;
  readonly newTicketCount: number;
}

export interface BaysideCruiseBoardResult {
  readonly started: boolean;
  readonly reason?: 'no_ticket' | 'already_cruising';
}

export interface BaysideCruiseTickCallbacks {
  readonly onCruiseFinished: () => void;
}

export const INITIAL_BAYSIDE_CRUISE_STATUS: BaysideCruiseStatusSnapshot = {
  tickets: 0,
  ticketFareYen: TAKESHIBA_CRUISE_TICKET_FARE_YEN,
  nearbyKind: 'none',
  ticketModalOpen: false,
  isCruising: false,
  progress01: 0,
  remainingSec: 0,
  cameraMode: 'deck',
  announcementVisible: false,
  announcementMain: '',
  announcementSub: '',
  toastMessage: null,
  toastSubText: null,
  toastTone: 'info',
};

interface CruiseAnnouncementBand {
  readonly start01: number;
  readonly end01: number;
  readonly main: string;
  readonly sub: string;
}

const CRUISE_ANNOUNCEMENTS: readonly CruiseAnnouncementBand[] = [
  {
    start01: 0.0,
    end01: 0.16,
    main: 'たけしば こうを しゅっこう！',
    sub: 'とうきょうわん ゆうらんせん クルーズ スタート！',
  },
  {
    start01: 0.21,
    end01: 0.36,
    main: 'うみから みる すいぞくかん だよ！',
    sub: 'あおい やね と イルカすいそう が みえるね！',
  },
  {
    start01: 0.41,
    end01: 0.58,
    main: 'おおきな つりばし が みえてきたよ！',
    sub: 'とうきょうわん の レインボーブリッジ だよ！',
  },
  {
    start01: 0.63,
    end01: 0.8,
    main: 'うみから みる かんらんしゃ だよ！',
    sub: 'たけしば の まち が ぜんぶ みわたせるね！',
  },
  {
    start01: 0.85,
    end01: 1.0,
    main: 'もうすぐ みなとに もどるよ！',
    sub: 'たのしい とうきょうわん クルーズ だったね！',
  },
];

const TICKET_BOOTH_RANGE_SQ =
  TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC.interactRange *
  TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC.interactRange;
const BOARDING_RANGE_SQ =
  TAKESHIBA_CRUISE_BOARDING_SPEC.interactRange *
  TAKESHIBA_CRUISE_BOARDING_SPEC.interactRange;

/**
 * PHASE 6-BAYSIDE2: 竹芝ベイサイド 東京湾遊覧船クルーズ（乗船券売所・乗船・周遊・カメラ視点・帰港）制御システム。
 * - Three.js へ依存しない純粋状態機械（循環参照ゼロ・毎フレーム新規確保ゼロ）。
 */
export class TakeshibaCruiseSystem {
  private tickets = 0;
  private nearbyKind: BaysideCruisePromptKind = 'none';
  private ticketModalOpen = false;

  private isCruising = false;
  private elapsedCruiseSec = 0;
  private progress01 = 0;
  private cameraMode: BaysideCruiseCameraMode = 'deck';
  private lookYawOffset = 0;
  private lookPitchOffset = 0;
  private overviewDist = 23.0;

  private announcementVisible = false;
  private announcementMain = '';
  private announcementSub = '';

  private toastMessage: string | null = null;
  private toastSubText: string | null = null;
  private toastTone: 'info' | 'success' | 'warn' = 'info';
  private toastUntilMs = 0;

  constructor(initialTickets = 0) {
    this.tickets = Math.max(
      0,
      Math.min(TAKESHIBA_CRUISE_TICKET_MAX_STACK, Math.floor(initialTickets)),
    );
  }

  public getTicketCount(): number {
    return this.tickets;
  }

  public setTicketCount(count: number): void {
    this.tickets = Math.max(
      0,
      Math.min(TAKESHIBA_CRUISE_TICKET_MAX_STACK, Math.floor(count)),
    );
  }

  public getNearbyKind(): BaysideCruisePromptKind {
    return this.nearbyKind;
  }

  public isTicketModalOpen(): boolean {
    return this.ticketModalOpen;
  }

  public isCruiseActive(): boolean {
    return this.isCruising;
  }

  public getProgress01(): number {
    return this.progress01;
  }

  public getCameraMode(): BaysideCruiseCameraMode {
    return this.cameraMode;
  }

  public getLookYawOffset(): number {
    return this.lookYawOffset;
  }

  public getLookPitchOffset(): number {
    return this.lookPitchOffset;
  }

  public getOverviewDistance(): number {
    return this.overviewDist;
  }

  public showToast(
    message: string,
    subText: string | null = null,
    tone: 'info' | 'success' | 'warn' = 'info',
    durationMs = 2800,
  ): void {
    this.toastMessage = message;
    this.toastSubText = subText;
    this.toastTone = tone;
    this.toastUntilMs = performance.now() + durationMs;
  }

  public openTicketModal(): boolean {
    if (this.isCruising || this.ticketModalOpen) return false;
    this.ticketModalOpen = true;
    return true;
  }

  public closeTicketModal(): boolean {
    if (!this.ticketModalOpen) return false;
    this.ticketModalOpen = false;
    return true;
  }

  public purchaseTicketDirect(
    wallet: WalletSystem,
  ): BaysideCruiseTicketPurchaseResult {
    return this.purchaseTicketInternal(wallet, 0);
  }

  public purchaseTicketWithPractice(
    wallet: WalletSystem,
    payload: PaymentPracticeCompletionPayload,
  ): BaysideCruiseTicketPurchaseResult {
    const safeBonus = Math.max(0, Math.floor(payload.bonusYen));
    return this.purchaseTicketInternal(wallet, safeBonus);
  }

  private purchaseTicketInternal(
    wallet: WalletSystem,
    bonusYen: number,
  ): BaysideCruiseTicketPurchaseResult {
    const fareYen = TAKESHIBA_CRUISE_TICKET_FARE_YEN;
    if (this.tickets >= TAKESHIBA_CRUISE_TICKET_MAX_STACK) {
      this.showToast(
        '⚓ チケットは いっぱい もっているよ！',
        'さんばし の さき で ふねに のろう！',
        'info',
        2600,
      );
      return {
        ok: false,
        reason: 'max_stack',
        fareYen,
        bonusYen: 0,
        newTicketCount: this.tickets,
      };
    }
    if (!wallet.spend(fareYen)) {
      this.showToast(
        'おかねが たりないよ！',
        `ゆうらんせん は ${formatYen(fareYen)} だよ`,
        'warn',
        3000,
      );
      return {
        ok: false,
        reason: 'insufficient_funds',
        fareYen,
        bonusYen: 0,
        newTicketCount: this.tickets,
      };
    }

    if (bonusYen > 0) {
      wallet.addBonus(bonusYen);
    }
    this.tickets += 1;
    this.ticketModalOpen = false;
    this.showToast(
      '⚓ ゆうらんせん チケットを かったよ！',
      bonusYen > 0
        ? `けいさん ボーナス +${formatYen(bonusYen)}！ さんばし の さき から のろう！`
        : 'さんばし の さき で かいぞくせん に のろう！',
      'success',
      3600,
    );
    return {
      ok: true,
      fareYen,
      bonusYen,
      newTicketCount: this.tickets,
    };
  }

  public beginCruise(): BaysideCruiseBoardResult {
    if (this.isCruising) {
      return { started: false, reason: 'already_cruising' };
    }
    if (this.tickets <= 0) {
      this.showToast(
        '⚓ ゆうらんせん チケット が ひつようだよ！',
        `さんばし いりぐち の うりば で ${formatYen(TAKESHIBA_CRUISE_TICKET_FARE_YEN)} で かえるよ`,
        'warn',
        3200,
      );
      return { started: false, reason: 'no_ticket' };
    }

    this.tickets -= 1;
    this.ticketModalOpen = false;
    this.nearbyKind = 'none';
    this.isCruising = true;
    this.elapsedCruiseSec = 0;
    this.progress01 = 0;
    this.cameraMode = 'deck';
    this.lookYawOffset = 0;
    this.lookPitchOffset = -0.04;
    this.overviewDist = 23.0;
    this.syncAnnouncement(0);
    return { started: true };
  }

  public toggleCameraMode(): BaysideCruiseCameraMode {
    this.cameraMode = this.cameraMode === 'deck' ? 'overview' : 'deck';
    this.lookYawOffset = 0;
    this.lookPitchOffset = this.cameraMode === 'deck' ? -0.04 : 0.0;
    return this.cameraMode;
  }

  public applyLookDelta(deltaX: number, deltaY: number): void {
    if (!this.isCruising) return;
    const yawSens = 0.0046;
    const pitchSens = 0.0036;
    this.lookYawOffset -= deltaX * yawSens;
    if (this.cameraMode === 'deck') {
      // デッキ目線：左右 ±155°・上下見回し可能
      this.lookYawOffset = Math.max(-2.7, Math.min(2.7, this.lookYawOffset));
      this.lookPitchOffset = Math.max(
        -0.42,
        Math.min(0.62, this.lookPitchOffset - deltaY * pitchSens),
      );
    } else {
      // ふね全体ビュー：360°ぐるっとオービット可能
      while (this.lookYawOffset > Math.PI) this.lookYawOffset -= Math.PI * 2;
      while (this.lookYawOffset < -Math.PI) this.lookYawOffset += Math.PI * 2;
      this.lookPitchOffset = Math.max(
        -0.2,
        Math.min(0.42, this.lookPitchOffset + deltaY * pitchSens),
      );
    }
  }

  public applyZoomDelta(zoomDelta: number): void {
    if (!this.isCruising || this.cameraMode !== 'overview') return;
    this.overviewDist = Math.max(
      15.0,
      Math.min(34.0, this.overviewDist + zoomDelta * 0.015),
    );
  }

  public finishCruise(showArrivalToast = true): boolean {
    if (!this.isCruising) return false;
    this.isCruising = false;
    this.elapsedCruiseSec = 0;
    this.progress01 = 0;
    this.announcementVisible = false;
    this.announcementMain = '';
    this.announcementSub = '';
    if (showArrivalToast) {
      this.showToast(
        '⚓ たけしば みなとに とうちゃく！',
        'たのしい クルーズ だったね！ また のりに きてね！',
        'success',
        3400,
      );
    }
    return true;
  }

  public resetTransientState(clearTickets = false): void {
    this.nearbyKind = 'none';
    this.ticketModalOpen = false;
    this.isCruising = false;
    this.elapsedCruiseSec = 0;
    this.progress01 = 0;
    this.cameraMode = 'deck';
    this.lookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.announcementVisible = false;
    this.announcementMain = '';
    this.announcementSub = '';
    this.toastMessage = null;
    this.toastSubText = null;
    this.toastUntilMs = 0;
    if (clearTickets) {
      this.tickets = 0;
    }
  }

  private syncAnnouncement(p: number): boolean {
    let nextVisible = false;
    let nextMain = '';
    let nextSub = '';
    for (let i = 0; i < CRUISE_ANNOUNCEMENTS.length; i += 1) {
      const band = CRUISE_ANNOUNCEMENTS[i];
      if (p >= band.start01 && p <= band.end01) {
        nextVisible = true;
        nextMain = band.main;
        nextSub = band.sub;
        break;
      }
    }
    const changed =
      nextVisible !== this.announcementVisible ||
      nextMain !== this.announcementMain ||
      nextSub !== this.announcementSub;
    this.announcementVisible = nextVisible;
    this.announcementMain = nextMain;
    this.announcementSub = nextSub;
    return changed;
  }

  /**
   * 毎フレーム更新（ゼロアロケーション）。UI 再描画が必要な場合のみ true を返す。
   */
  public update(
    dt: number,
    nowMs: number,
    isInTakeshiba: boolean,
    canInteractOnFoot: boolean,
    playerX: number,
    playerZ: number,
    callbacks: BaysideCruiseTickCallbacks,
  ): boolean {
    let changed = false;

    if (this.toastMessage !== null && nowMs >= this.toastUntilMs) {
      this.toastMessage = null;
      this.toastSubText = null;
      changed = true;
    }

    if (!isInTakeshiba) {
      if (this.nearbyKind !== 'none') {
        this.nearbyKind = 'none';
        changed = true;
      }
      if (this.ticketModalOpen) {
        this.ticketModalOpen = false;
        changed = true;
      }
      if (this.isCruising) {
        this.finishCruise(false);
        changed = true;
      }
      return changed;
    }

    if (this.isCruising) {
      if (this.nearbyKind !== 'none') {
        this.nearbyKind = 'none';
        changed = true;
      }
      const safeDt = Math.min(0.05, Math.max(0, dt));
      this.elapsedCruiseSec += safeDt;
      this.progress01 = Math.min(
        1,
        this.elapsedCruiseSec / TAKESHIBA_CRUISE_DURATION_SEC,
      );
      if (this.syncAnnouncement(this.progress01)) {
        changed = true;
      }
      if (this.elapsedCruiseSec >= TAKESHIBA_CRUISE_DURATION_SEC) {
        this.finishCruise(true);
        callbacks.onCruiseFinished();
        return true;
      }
      return changed;
    }

    // 徒歩近接判定（乗船券売所 / 桟橋先端のりば）
    let nextNearby: BaysideCruisePromptKind = 'none';
    if (canInteractOnFoot && !this.ticketModalOpen) {
      const bdx = playerX - TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC.interactX;
      const bdz = playerZ - TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC.interactZ;
      const boothDistSq = bdx * bdx + bdz * bdz;

      const sdx = playerX - TAKESHIBA_CRUISE_BOARDING_SPEC.interactX;
      const sdz = playerZ - TAKESHIBA_CRUISE_BOARDING_SPEC.interactZ;
      const boardDistSq = sdx * sdx + sdz * sdz;

      if (boothDistSq <= TICKET_BOOTH_RANGE_SQ && boothDistSq <= boardDistSq) {
        nextNearby = 'ticket_booth';
      } else if (boardDistSq <= BOARDING_RANGE_SQ) {
        nextNearby = 'ship_boarding';
      }
    }

    if (nextNearby !== this.nearbyKind) {
      this.nearbyKind = nextNearby;
      changed = true;
    }

    return changed;
  }

  public getStatus(): BaysideCruiseStatusSnapshot {
    const remaining = this.isCruising
      ? Math.max(
          0,
          Math.ceil(TAKESHIBA_CRUISE_DURATION_SEC - this.elapsedCruiseSec),
        )
      : 0;
    return {
      tickets: this.tickets,
      ticketFareYen: TAKESHIBA_CRUISE_TICKET_FARE_YEN,
      nearbyKind: this.nearbyKind,
      ticketModalOpen: this.ticketModalOpen,
      isCruising: this.isCruising,
      progress01: this.progress01,
      remainingSec: remaining,
      cameraMode: this.cameraMode,
      announcementVisible: this.announcementVisible,
      announcementMain: this.announcementMain,
      announcementSub: this.announcementSub,
      toastMessage: this.toastMessage,
      toastSubText: this.toastSubText,
      toastTone: this.toastTone,
    };
  }
}
