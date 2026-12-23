import type { PaymentPracticeCompletionPayload } from '../ui/paymentPractice';
import {
  TAKESHIBA_CRUISE_BOARDING_SPEC,
  TAKESHIBA_CRUISE_DURATION_SEC,
  TAKESHIBA_CRUISE_REWARD_DOLPHIN_YEN,
  TAKESHIBA_CRUISE_REWARD_NIGHT_PHOTO_YEN,
  TAKESHIBA_CRUISE_REWARD_NIGHT_VIEW_YEN,
  TAKESHIBA_CRUISE_REWARD_WHALE_YEN,
  TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC,
  TAKESHIBA_CRUISE_TICKET_FARE_YEN,
  TAKESHIBA_CRUISE_TICKET_MAX_STACK,
  getTakeshibaCruiseCourseSpec,
  type BaysideCruiseCourseId,
} from '../world/takeshibaBaysideConfig';
import {
  ISLAND_BOARDING_SPEC,
  ISLAND_FERRY_FARE_YEN,
  ISLAND_TICKET_DESK_SPEC,
  ISLAND_VOYAGE_DURATION_SEC,
} from '../world/islandAreaConfig';
import { formatYen, type WalletSystem } from './wallet';

export type BaysideCruisePromptKind =
  | 'none'
  | 'ticket_booth'
  | 'ship_boarding'
  | 'island_ticket_desk'
  | 'island_boarding';
export type BaysideCruiseCameraMode = 'deck' | 'overview';
export type BaysideCruiseModalContext = 'takeshiba_booth' | 'island_return';
export type IslandVoyageDirectionState = 'none' | 'to_island' | 'to_takeshiba';
export type BaysideCruiseEventWindow =
  | 'none'
  | 'dolphins'
  | 'whale'
  | 'fireworks';

export interface BaysideCruiseResultBanner {
  readonly courseId: BaysideCruiseCourseId;
  readonly courseIcon: string;
  readonly title: string;
  readonly subtitle: string;
  readonly rewardYen: number;
  readonly highlights: readonly string[];
  readonly totalDolphinDiscoveries: number;
  readonly totalWhaleDiscoveries: number;
  readonly totalNightPhotos: number;
}

export interface BaysideCruiseSaveInit {
  readonly cruiseTickets?: number;
  readonly cruiseWildlifeTickets?: number;
  readonly cruiseNightTickets?: number;
  readonly cruiseIslandFerryTickets?: number;
  readonly cruiseIslandReturnTickets?: number;
  readonly hasVisitedIsland?: boolean;
  readonly cruiseSelectedCourse?: BaysideCruiseCourseId;
  readonly cruiseDolphinDiscoveries?: number;
  readonly cruiseWhaleDiscoveries?: number;
  readonly cruiseNightPhotos?: number;
}

export interface BaysideCruiseStatusSnapshot {
  /** 所持している竹芝発の遊覧船・島航路チケット合計枚数 */
  tickets: number;
  /** コース別チケット所持数 */
  wildlifeTickets: number;
  nightTickets: number;
  islandFerryTickets: number;
  /** しおかぜじま → たけしば 帰り船チケット所持数 */
  islandReturnTickets: number;
  /** しおかぜじま訪問済みフラグ */
  hasVisitedIsland: boolean;
  /** 券売所で選択中／次に出航予定のコースID */
  selectedCourseId: BaysideCruiseCourseId;
  /** 次に乗船するコースID */
  nextBoardingCourseId: BaysideCruiseCourseId;
  /** 乗船料（円） */
  ticketFareYen: number;
  /** 近接インタラクト種別 */
  nearbyKind: BaysideCruisePromptKind;
  /** 乗船券売所モーダル開閉状態 */
  ticketModalOpen: boolean;
  /** 券売所モーダルの文脈（竹芝発 / 島からの帰還） */
  ticketModalContext: BaysideCruiseModalContext;
  /** 東京湾周遊クルーズ or 島往復航路 乗船中か */
  isCruising: boolean;
  /** 島往復フェリーの航海方向 */
  activeVoyageDirection: IslandVoyageDirectionState;
  /** 現在航行中のコースID */
  activeCourseId: BaysideCruiseCourseId | null;
  /** クルーズ進行率 (0..1) */
  progress01: number;
  /** 残り秒数（目安表示用） */
  remainingSec: number;
  /** クルーズ中のカメラ視点（① デッキ目線 / ② ふね全体ビュー） */
  cameraMode: BaysideCruiseCameraMode;
  /** 現在発生中の見どころイベント区間 */
  activeEventWindow: BaysideCruiseEventWindow;
  /** しゃしん撮影ボタンが押せる状態か */
  photoAvailable: boolean;
  /** しゃしん撮影ボタンのラベル */
  photoButtonLabel: string;
  /** 今航行での発見・撮影済みフラグ */
  foundDolphinsThisCruise: boolean;
  foundWhaleThisCruise: boolean;
  tookFireworksPhotoThisCruise: boolean;
  /** シャッターフラッシュ強度 (0..1) */
  photoFlashAlpha: number;
  /** 累計発見・記念写真回数 */
  totalDolphinDiscoveries: number;
  totalWhaleDiscoveries: number;
  totalNightPhotos: number;
  /** 観光アナウンスバナー表示中か */
  announcementVisible: boolean;
  /** 観光アナウンス メイン文言（ひらがな併記） */
  announcementMain: string;
  /** 観光アナウンス サブ文言 */
  announcementSub: string;
  /** 帰港後の結果・ご褒美バナー */
  resultBanner: BaysideCruiseResultBanner | null;
  /** 軽量通知トースト */
  toastMessage: string | null;
  toastSubText: string | null;
  toastTone: 'info' | 'success' | 'warn';
}

export interface BaysideCruiseTicketPurchaseResult {
  readonly ok: boolean;
  readonly reason?: 'insufficient_funds' | 'max_stack';
  readonly courseId: BaysideCruiseCourseId;
  readonly fareYen: number;
  readonly bonusYen: number;
  readonly newTicketCount: number;
}

export interface BaysideCruiseBoardResult {
  readonly started: boolean;
  readonly reason?: 'no_ticket' | 'already_cruising';
  readonly courseId?: BaysideCruiseCourseId;
  readonly voyageDirection?: IslandVoyageDirectionState;
  readonly shouldSwitchToNight?: boolean;
}

export interface BaysideCruisePhotoResult {
  readonly captured: boolean;
  readonly kind?: Exclude<BaysideCruiseEventWindow, 'none'>;
  readonly rewardYen: number;
}

export interface BaysideCruiseFinishResult {
  readonly finished: boolean;
  readonly courseId: BaysideCruiseCourseId | null;
  readonly rewardYen: number;
}

export interface BaysideCruiseTickCallbacks {
  readonly onCruiseFinished: () => void;
}

export const INITIAL_BAYSIDE_CRUISE_STATUS: BaysideCruiseStatusSnapshot = {
  tickets: 0,
  wildlifeTickets: 0,
  nightTickets: 0,
  islandFerryTickets: 0,
  islandReturnTickets: 0,
  hasVisitedIsland: false,
  selectedCourseId: 'wildlife',
  nextBoardingCourseId: 'wildlife',
  ticketFareYen: TAKESHIBA_CRUISE_TICKET_FARE_YEN,
  nearbyKind: 'none',
  ticketModalOpen: false,
  ticketModalContext: 'takeshiba_booth',
  isCruising: false,
  activeVoyageDirection: 'none',
  activeCourseId: null,
  progress01: 0,
  remainingSec: 0,
  cameraMode: 'deck',
  activeEventWindow: 'none',
  photoAvailable: false,
  photoButtonLabel: '',
  foundDolphinsThisCruise: false,
  foundWhaleThisCruise: false,
  tookFireworksPhotoThisCruise: false,
  photoFlashAlpha: 0,
  totalDolphinDiscoveries: 0,
  totalWhaleDiscoveries: 0,
  totalNightPhotos: 0,
  announcementVisible: false,
  announcementMain: '',
  announcementSub: '',
  resultBanner: null,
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

const WILDLIFE_ANNOUNCEMENTS: readonly CruiseAnnouncementBand[] = [
  {
    start01: 0.0,
    end01: 0.13,
    main: 'たけしば こうを しゅっこう！',
    sub: '🐬 イルカ・クジラ ウォッチングびん スタート！',
  },
  {
    start01: 0.16,
    end01: 0.45,
    main: '🐬 イルカの むれが きたよ！',
    sub: 'ふねの さゆう で ジャンプ！ しゃしんを とって はっけんしよう！',
  },
  {
    start01: 0.49,
    end01: 0.83,
    main: '🐳 おおきな クジラだ！！',
    sub: 'しょうめん おきあい に だいジャンプ と しおふき！ しゃしんを とろう！',
  },
  {
    start01: 0.86,
    end01: 1.0,
    main: 'もうすぐ みなとに もどるよ！',
    sub: 'イルカ や クジラ に あえて たのしかったね！',
  },
];

const NIGHT_FIREWORKS_ANNOUNCEMENTS: readonly CruiseAnnouncementBand[] = [
  {
    start01: 0.0,
    end01: 0.14,
    main: 'よるの とうきょうわん へ しゅっこう！',
    sub: '🎆 やけい＆はなび クルーズ スタート！',
  },
  {
    start01: 0.17,
    end01: 0.34,
    main: 'キラキラ とうきょうわん の やけい だよ！',
    sub: 'つりばし・かんらんしゃ・とうきょうタワー が うみに うつってるよ！',
  },
  {
    start01: 0.36,
    end01: 0.86,
    main: '🎆 おおぞらに うちあげはなび だ！！',
    sub: 'しょうめん よぞら に いろとりどりの はなび！ きねんしゃしん を とろう！',
  },
  {
    start01: 0.88,
    end01: 1.0,
    main: 'もうすぐ みなとに もどるよ！',
    sub: 'すてきな やけい と はなび だったね！',
  },
];

const TO_ISLAND_ANNOUNCEMENTS: readonly CruiseAnnouncementBand[] = [
  {
    start01: 0.0,
    end01: 0.35,
    main: '🏝️ しおかぜじま へ しゅっこう！',
    sub: 'あおい うみを わたって あたらしい しまへ いこう！',
  },
  {
    start01: 0.36,
    end01: 0.72,
    main: 'もうすぐ しまが みえてくるよ！',
    sub: 'しおかぜ とうだい と しろい すなはま が めじるし！',
  },
  {
    start01: 0.73,
    end01: 1.0,
    main: 'しおかぜじま の さんばし に とうちゃく！',
    sub: 'まもなく じょうりく するよ！',
  },
];

const TO_TAKESHIBA_ANNOUNCEMENTS: readonly CruiseAnnouncementBand[] = [
  {
    start01: 0.0,
    end01: 0.4,
    main: '🚢 たけしば へ しゅっこう！',
    sub: 'しおかぜじま を あとに とうきょうわん へ もどるよ！',
  },
  {
    start01: 0.41,
    end01: 0.8,
    main: 'たけしば の だいかんらんしゃ が みえてきた！',
    sub: 'あと すこし で みなと に つくよ！',
  },
  {
    start01: 0.81,
    end01: 1.0,
    main: 'たけしば ふなつきば に とうちゃく！',
    sub: 'おつかれさま！ また いつでも しまへ いけるよ！',
  },
];

const TICKET_BOOTH_RANGE_SQ =
  TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC.interactRange *
  TAKESHIBA_CRUISE_TICKET_BOOTH_SPEC.interactRange;
const BOARDING_RANGE_SQ =
  TAKESHIBA_CRUISE_BOARDING_SPEC.interactRange *
  TAKESHIBA_CRUISE_BOARDING_SPEC.interactRange;
const ISLAND_DESK_RANGE_SQ =
  ISLAND_TICKET_DESK_SPEC.interactRange * ISLAND_TICKET_DESK_SPEC.interactRange;
const ISLAND_BOARDING_RANGE_SQ =
  ISLAND_BOARDING_SPEC.interactRange * ISLAND_BOARDING_SPEC.interactRange;

function clampNonNeg(n: number | undefined, max: number): number {
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.floor(n));
}

/**
 * PHASE 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1 / 6-ISLAND1a:
 * 竹芝ベイサイド 東京湾遊覧船＆しおかぜじま往復航路制御システム。
 * - Three.js へ依存しない純粋状態機械（循環参照ゼロ・毎フレーム新規確保ゼロ）。
 */
export class TakeshibaCruiseSystem {
  private wildlifeTickets = 0;
  private nightTickets = 0;
  private islandFerryTickets = 0;
  private islandReturnTickets = 0;
  private hasVisitedIsland = false;
  private selectedCourseId: BaysideCruiseCourseId = 'wildlife';
  private preferredBoardingCourseId: BaysideCruiseCourseId = 'wildlife';

  private nearbyKind: BaysideCruisePromptKind = 'none';
  private ticketModalOpen = false;
  private ticketModalContext: BaysideCruiseModalContext = 'takeshiba_booth';

  private isCruising = false;
  private activeVoyageDirection: IslandVoyageDirectionState = 'none';
  private activeCourseId: BaysideCruiseCourseId | null = null;
  private activeDurationSec = TAKESHIBA_CRUISE_DURATION_SEC;
  private elapsedCruiseSec = 0;
  private progress01 = 0;
  private cameraMode: BaysideCruiseCameraMode = 'deck';
  private lookYawOffset = 0;
  private lookPitchOffset = 0;
  private overviewDist = 23.0;

  private activeEventWindow: BaysideCruiseEventWindow = 'none';
  private foundDolphinsThisCruise = false;
  private foundWhaleThisCruise = false;
  private tookFireworksPhotoThisCruise = false;
  private photoFlashAlpha = 0;

  private totalDolphinDiscoveries = 0;
  private totalWhaleDiscoveries = 0;
  private totalNightPhotos = 0;

  private announcementVisible = false;
  private announcementMain = '';
  private announcementSub = '';

  private resultBanner: BaysideCruiseResultBanner | null = null;
  private resultBannerUntilMs = 0;

  private toastMessage: string | null = null;
  private toastSubText: string | null = null;
  private toastTone: 'info' | 'success' | 'warn' = 'info';
  private toastUntilMs = 0;

  constructor(initial?: number | BaysideCruiseSaveInit) {
    if (typeof initial === 'number') {
      this.wildlifeTickets = clampNonNeg(
        initial,
        TAKESHIBA_CRUISE_TICKET_MAX_STACK,
      );
    } else if (initial) {
      const hasSplit =
        initial.cruiseWildlifeTickets !== undefined ||
        initial.cruiseNightTickets !== undefined ||
        initial.cruiseIslandFerryTickets !== undefined;
      if (hasSplit) {
        this.wildlifeTickets = clampNonNeg(
          initial.cruiseWildlifeTickets,
          TAKESHIBA_CRUISE_TICKET_MAX_STACK,
        );
        const remain1 = Math.max(
          0,
          TAKESHIBA_CRUISE_TICKET_MAX_STACK - this.wildlifeTickets,
        );
        this.nightTickets = clampNonNeg(initial.cruiseNightTickets, remain1);
        const remain2 = Math.max(0, remain1 - this.nightTickets);
        this.islandFerryTickets = clampNonNeg(
          initial.cruiseIslandFerryTickets,
          remain2,
        );
      } else {
        // 旧セーブ（cruiseTickets のみ保存）を 100% 後方互換で引き継ぐ
        this.wildlifeTickets = clampNonNeg(
          initial.cruiseTickets,
          TAKESHIBA_CRUISE_TICKET_MAX_STACK,
        );
      }
      this.islandReturnTickets = clampNonNeg(
        initial.cruiseIslandReturnTickets,
        TAKESHIBA_CRUISE_TICKET_MAX_STACK,
      );
      this.hasVisitedIsland = initial.hasVisitedIsland === true;
      if (
        initial.cruiseSelectedCourse === 'wildlife' ||
        initial.cruiseSelectedCourse === 'night_fireworks' ||
        initial.cruiseSelectedCourse === 'island_ferry'
      ) {
        this.selectedCourseId = initial.cruiseSelectedCourse;
        this.preferredBoardingCourseId = initial.cruiseSelectedCourse;
      }
      this.totalDolphinDiscoveries = clampNonNeg(
        initial.cruiseDolphinDiscoveries,
        9999,
      );
      this.totalWhaleDiscoveries = clampNonNeg(
        initial.cruiseWhaleDiscoveries,
        9999,
      );
      this.totalNightPhotos = clampNonNeg(initial.cruiseNightPhotos, 9999);
    }
  }

  public getTicketCount(): number {
    return this.wildlifeTickets + this.nightTickets + this.islandFerryTickets;
  }

  public getWildlifeTicketCount(): number {
    return this.wildlifeTickets;
  }

  public getNightTicketCount(): number {
    return this.nightTickets;
  }

  public getIslandFerryTicketCount(): number {
    return this.islandFerryTickets;
  }

  public getIslandReturnTicketCount(): number {
    return this.islandReturnTickets;
  }

  public markIslandVisited(): void {
    this.hasVisitedIsland = true;
  }

  public setTicketCount(count: number): void {
    this.wildlifeTickets = clampNonNeg(count, TAKESHIBA_CRUISE_TICKET_MAX_STACK);
    this.nightTickets = 0;
    this.islandFerryTickets = 0;
  }

  public getSelectedCourseId(): BaysideCruiseCourseId {
    return this.selectedCourseId;
  }

  public selectCourse(courseId: BaysideCruiseCourseId): boolean {
    if (this.selectedCourseId === courseId) return false;
    this.selectedCourseId = courseId;
    return true;
  }

  public getNextBoardingCourseId(): BaysideCruiseCourseId {
    if (
      this.preferredBoardingCourseId === 'island_ferry' &&
      this.islandFerryTickets > 0
    ) {
      return 'island_ferry';
    }
    if (
      this.preferredBoardingCourseId === 'night_fireworks' &&
      this.nightTickets > 0
    ) {
      return 'night_fireworks';
    }
    if (
      this.preferredBoardingCourseId === 'wildlife' &&
      this.wildlifeTickets > 0
    ) {
      return 'wildlife';
    }
    if (this.islandFerryTickets > 0) return 'island_ferry';
    if (this.nightTickets > 0) return 'night_fireworks';
    if (this.wildlifeTickets > 0) return 'wildlife';
    return this.selectedCourseId;
  }

  public getActiveCourseId(): BaysideCruiseCourseId | null {
    return this.activeCourseId;
  }

  public getActiveVoyageDirection(): IslandVoyageDirectionState {
    return this.activeVoyageDirection;
  }

  public getTicketModalContext(): BaysideCruiseModalContext {
    return this.ticketModalContext;
  }

  public exportSaveFields(): Required<BaysideCruiseSaveInit> {
    return {
      cruiseTickets: this.getTicketCount(),
      cruiseWildlifeTickets: this.wildlifeTickets,
      cruiseNightTickets: this.nightTickets,
      cruiseIslandFerryTickets: this.islandFerryTickets,
      cruiseIslandReturnTickets: this.islandReturnTickets,
      hasVisitedIsland: this.hasVisitedIsland,
      cruiseSelectedCourse: this.selectedCourseId,
      cruiseDolphinDiscoveries: this.totalDolphinDiscoveries,
      cruiseWhaleDiscoveries: this.totalWhaleDiscoveries,
      cruiseNightPhotos: this.totalNightPhotos,
    };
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

  public isPhotoAvailable(): boolean {
    if (!this.isCruising) return false;
    if (this.activeEventWindow === 'dolphins') {
      return !this.foundDolphinsThisCruise;
    }
    if (this.activeEventWindow === 'whale') {
      return !this.foundWhaleThisCruise;
    }
    if (this.activeEventWindow === 'fireworks') {
      return !this.tookFireworksPhotoThisCruise;
    }
    return false;
  }

  public showToast(
    message: string,
    subText: string | null = null,
    tone: 'info' | 'success' | 'warn' = 'info',
    durationMs = 2800,
    nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now(),
  ): void {
    this.toastMessage = message;
    this.toastSubText = subText;
    this.toastTone = tone;
    this.toastUntilMs = nowMs + durationMs;
  }

  public dismissResultBanner(): boolean {
    if (!this.resultBanner) return false;
    this.resultBanner = null;
    this.resultBannerUntilMs = 0;
    return true;
  }

  public openTicketModal(): boolean {
    if (this.isCruising || this.ticketModalOpen) return false;
    this.ticketModalContext = 'takeshiba_booth';
    this.ticketModalOpen = true;
    this.resultBanner = null;
    return true;
  }

  public openIslandTicketModal(): boolean {
    if (this.isCruising || this.ticketModalOpen) return false;
    this.ticketModalContext = 'island_return';
    this.ticketModalOpen = true;
    this.resultBanner = null;
    return true;
  }

  public closeTicketModal(): boolean {
    if (!this.ticketModalOpen) return false;
    this.ticketModalOpen = false;
    return true;
  }

  public purchaseTicketDirect(
    wallet: WalletSystem,
    courseId?: BaysideCruiseCourseId,
    heroVipFreeFerry = false,
  ): BaysideCruiseTicketPurchaseResult {
    return this.purchaseTicketInternal(
      wallet,
      0,
      courseId ?? this.selectedCourseId,
      heroVipFreeFerry,
    );
  }

  public purchaseTicketWithPractice(
    wallet: WalletSystem,
    payload: PaymentPracticeCompletionPayload,
    courseId?: BaysideCruiseCourseId,
    heroVipFreeFerry = false,
  ): BaysideCruiseTicketPurchaseResult {
    const safeBonus = Math.max(0, Math.floor(payload.bonusYen));
    return this.purchaseTicketInternal(
      wallet,
      safeBonus,
      courseId ?? this.selectedCourseId,
      heroVipFreeFerry,
    );
  }

  public purchaseIslandReturnTicketDirect(
    wallet: WalletSystem,
    heroVipFreeFerry = false,
  ): BaysideCruiseTicketPurchaseResult {
    return this.purchaseIslandReturnInternal(wallet, 0, heroVipFreeFerry);
  }

  public purchaseIslandReturnTicketWithPractice(
    wallet: WalletSystem,
    payload: PaymentPracticeCompletionPayload,
    heroVipFreeFerry = false,
  ): BaysideCruiseTicketPurchaseResult {
    return this.purchaseIslandReturnInternal(
      wallet,
      Math.max(0, Math.floor(payload.bonusYen)),
      heroVipFreeFerry,
    );
  }

  private purchaseIslandReturnInternal(
    wallet: WalletSystem,
    bonusYen: number,
    heroVipFreeFerry = false,
  ): BaysideCruiseTicketPurchaseResult {
    const fareYen = heroVipFreeFerry ? 0 : ISLAND_FERRY_FARE_YEN;
    if (this.islandReturnTickets >= TAKESHIBA_CRUISE_TICKET_MAX_STACK) {
      return {
        ok: false,
        reason: 'max_stack',
        courseId: 'island_ferry',
        fareYen,
        bonusYen: 0,
        newTicketCount: this.islandReturnTickets,
      };
    }
    if (fareYen > 0 && !wallet.spend(fareYen)) {
      this.showToast(
        'おかねが たりないよ！',
        'あんないじょ の「むりょう きっぷ」で たけしば へ かえれるよ！',
        'warn',
        3400,
      );
      return {
        ok: false,
        reason: 'insufficient_funds',
        courseId: 'island_ferry',
        fareYen,
        bonusYen: 0,
        newTicketCount: this.islandReturnTickets,
      };
    }
    if (bonusYen > 0 && fareYen > 0) wallet.addBonus(bonusYen);
    this.islandReturnTickets += 1;
    this.ticketModalOpen = false;
    this.showToast(
      heroVipFreeFerry
        ? '👑 英雄VIPパス（¥0）で たけしば ゆき きっぷを うけとったよ！'
        : '🚢 たけしば ゆき ふねのきっぷ を かったよ！',
      heroVipFreeFerry
        ? '蒼海の羅針盤 の とくてん で いつでも むりょう！ さんばし へ すすもう！'
        : bonusYen > 0
          ? `けいさん ボーナス +${formatYen(bonusYen)}！ さんばし の さき で のろう！`
          : 'さんばし の さき で たけしば へ かえろう！',
      'success',
      3800,
    );
    return {
      ok: true,
      courseId: 'island_ferry',
      fareYen,
      bonusYen: fareYen > 0 ? bonusYen : 0,
      newTicketCount: this.islandReturnTickets,
    };
  }

  /**
   * ソフトロック防止：島で所持金不足（< ¥300）かつ帰還きっぷ 0 枚のとき無料帰還きっぷを 1 枚発行する。
   */
  public issueFreeIslandReturnTicket(wallet: WalletSystem): boolean {
    if (this.islandReturnTickets > 0) return false;
    if (wallet.getBalance() >= ISLAND_FERRY_FARE_YEN) return false;
    this.islandReturnTickets = 1;
    this.ticketModalOpen = false;
    this.showToast(
      '🆓 たけしば ゆき むりょう きっぷを もらったよ！',
      'さんばし の さき で ふねに のって かえろう！',
      'success',
      3800,
    );
    return true;
  }

  private purchaseTicketInternal(
    wallet: WalletSystem,
    bonusYen: number,
    courseId: BaysideCruiseCourseId,
    heroVipFreeFerry = false,
  ): BaysideCruiseTicketPurchaseResult {
    const spec = getTakeshibaCruiseCourseSpec(courseId);
    const isVipFree = heroVipFreeFerry && courseId === 'island_ferry';
    const fareYen = isVipFree ? 0 : spec.fareYen;
    if (this.getTicketCount() >= TAKESHIBA_CRUISE_TICKET_MAX_STACK) {
      this.showToast(
        '⚓ チケットは いっぱい もっているよ！',
        'さんばし の さき で ふねに のろう！',
        'info',
        2600,
      );
      return {
        ok: false,
        reason: 'max_stack',
        courseId,
        fareYen,
        bonusYen: 0,
        newTicketCount: this.getTicketCount(),
      };
    }
    if (fareYen > 0 && !wallet.spend(fareYen)) {
      this.showToast(
        'おかねが たりないよ！',
        `${spec.shortTitleJa} は ${formatYen(fareYen)} だよ`,
        'warn',
        3000,
      );
      return {
        ok: false,
        reason: 'insufficient_funds',
        courseId,
        fareYen,
        bonusYen: 0,
        newTicketCount: this.getTicketCount(),
      };
    }

    if (bonusYen > 0 && fareYen > 0) {
      wallet.addBonus(bonusYen);
    }
    if (courseId === 'night_fireworks') {
      this.nightTickets += 1;
    } else if (courseId === 'island_ferry') {
      this.islandFerryTickets += 1;
    } else {
      this.wildlifeTickets += 1;
    }
    this.selectedCourseId = courseId;
    this.preferredBoardingCourseId = courseId;
    this.ticketModalOpen = false;
    this.showToast(
      isVipFree
        ? '👑 英雄VIPパス（¥0）で しおかぜじま ゆき きっぷを うけとったよ！'
        : `${spec.icon} ${spec.shortTitleJa} チケットを かったよ！`,
      isVipFree
        ? '蒼海の羅針盤 の とくてん で いつでも むりょう！ さんばし へ しゅっぱつ！'
        : bonusYen > 0
          ? `けいさん ボーナス +${formatYen(bonusYen)}！ さんばし の さき から のろう！`
          : spec.autoSwitchToNight
            ? 'さんばし で のると じどうで よる の やけいクルーズ に なるよ！'
            : courseId === 'island_ferry'
              ? 'さんばし の さき で しおかぜじま へ しゅっぱつ！'
              : 'さんばし の さき で かいぞくせん に のろう！',
      'success',
      3800,
    );
    return {
      ok: true,
      courseId,
      fareYen,
      bonusYen: fareYen > 0 ? bonusYen : 0,
      newTicketCount: this.getTicketCount(),
    };
  }

  public beginCruise(): BaysideCruiseBoardResult {
    if (this.isCruising) {
      return { started: false, reason: 'already_cruising' };
    }
    if (this.getTicketCount() <= 0) {
      this.showToast(
        '⚓ ゆうらんせん チケット が ひつようだよ！',
        `さんばし いりぐち の うりば で ${formatYen(TAKESHIBA_CRUISE_TICKET_FARE_YEN)} で かえるよ`,
        'warn',
        3200,
      );
      return { started: false, reason: 'no_ticket' };
    }

    const courseId = this.getNextBoardingCourseId();
    if (courseId === 'night_fireworks') {
      this.nightTickets = Math.max(0, this.nightTickets - 1);
    } else if (courseId === 'island_ferry') {
      this.islandFerryTickets = Math.max(0, this.islandFerryTickets - 1);
    } else {
      this.wildlifeTickets = Math.max(0, this.wildlifeTickets - 1);
    }
    const spec = getTakeshibaCruiseCourseSpec(courseId);
    const voyageDir: IslandVoyageDirectionState =
      courseId === 'island_ferry' ? 'to_island' : 'none';

    this.ticketModalOpen = false;
    this.nearbyKind = 'none';
    this.resultBanner = null;
    this.isCruising = true;
    this.activeCourseId = courseId;
    this.activeVoyageDirection = voyageDir;
    this.activeDurationSec =
      courseId === 'island_ferry' ? ISLAND_VOYAGE_DURATION_SEC : spec.durationSec;
    this.elapsedCruiseSec = 0;
    this.progress01 = 0;
    this.cameraMode = voyageDir === 'none' ? 'deck' : 'overview';
    this.lookYawOffset = 0;
    this.lookPitchOffset = voyageDir === 'none' ? 0.04 : 0.02;
    this.overviewDist = voyageDir === 'none' ? 23.0 : 28.0;

    this.activeEventWindow = 'none';
    this.foundDolphinsThisCruise = false;
    this.foundWhaleThisCruise = false;
    this.tookFireworksPhotoThisCruise = false;
    this.photoFlashAlpha = 0;

    this.syncEventWindowAndAnnouncement(0);
    return {
      started: true,
      courseId,
      voyageDirection: voyageDir,
      shouldSwitchToNight: spec.autoSwitchToNight,
    };
  }

  public beginIslandReturnVoyage(): BaysideCruiseBoardResult {
    if (this.isCruising) {
      return { started: false, reason: 'already_cruising' };
    }
    if (this.islandReturnTickets <= 0) {
      this.showToast(
        '🚢 たけしば ゆき の きっぷ が ひつようだよ！',
        'しまの あんないじょ で かえるよ（むりょう きゅうさい あり）',
        'warn',
        3400,
      );
      return { started: false, reason: 'no_ticket' };
    }
    this.islandReturnTickets = Math.max(0, this.islandReturnTickets - 1);
    this.ticketModalOpen = false;
    this.nearbyKind = 'none';
    this.resultBanner = null;
    this.isCruising = true;
    this.activeCourseId = 'island_ferry';
    this.activeVoyageDirection = 'to_takeshiba';
    this.activeDurationSec = ISLAND_VOYAGE_DURATION_SEC;
    this.elapsedCruiseSec = 0;
    this.progress01 = 0;
    this.cameraMode = 'overview';
    this.lookYawOffset = 0;
    this.lookPitchOffset = 0.02;
    this.overviewDist = 28.0;
    this.activeEventWindow = 'none';
    this.photoFlashAlpha = 0;
    this.syncEventWindowAndAnnouncement(0);
    return {
      started: true,
      courseId: 'island_ferry',
      voyageDirection: 'to_takeshiba',
      shouldSwitchToNight: false,
    };
  }

  public skipSeaVoyage(): IslandVoyageDirectionState {
    if (!this.isCruising || this.activeVoyageDirection === 'none') return 'none';
    const dir = this.activeVoyageDirection;
    this.isCruising = false;
    this.activeCourseId = null;
    this.activeVoyageDirection = 'none';
    this.elapsedCruiseSec = 0;
    this.progress01 = 0;
    this.announcementVisible = false;
    this.announcementMain = '';
    this.announcementSub = '';
    return dir;
  }

  public captureCruisePhoto(): BaysideCruisePhotoResult {
    if (!this.isPhotoAvailable()) {
      return { captured: false, rewardYen: 0 };
    }
    const kind = this.activeEventWindow;
    if (kind === 'dolphins') {
      this.foundDolphinsThisCruise = true;
      this.totalDolphinDiscoveries += 1;
      this.photoFlashAlpha = 1.0;
      this.showToast(
        '📸 イルカの むれ を はっけん！',
        `おれいボーナス +${formatYen(TAKESHIBA_CRUISE_REWARD_DOLPHIN_YEN)} ゲット！`,
        'success',
        3000,
      );
      return {
        captured: true,
        kind: 'dolphins',
        rewardYen: TAKESHIBA_CRUISE_REWARD_DOLPHIN_YEN,
      };
    }
    if (kind === 'whale') {
      this.foundWhaleThisCruise = true;
      this.totalWhaleDiscoveries += 1;
      this.photoFlashAlpha = 1.0;
      this.showToast(
        '📸 おおきな クジラ を はっけん！！',
        `すごい！ おれいボーナス +${formatYen(TAKESHIBA_CRUISE_REWARD_WHALE_YEN)} ゲット！`,
        'success',
        3200,
      );
      return {
        captured: true,
        kind: 'whale',
        rewardYen: TAKESHIBA_CRUISE_REWARD_WHALE_YEN,
      };
    }
    if (kind === 'fireworks') {
      this.tookFireworksPhotoThisCruise = true;
      this.totalNightPhotos += 1;
      this.photoFlashAlpha = 1.0;
      this.showToast(
        '📸 うちあげはなび の きねんしゃしん！',
        `きれいにとれたね！ ボーナス +${formatYen(TAKESHIBA_CRUISE_REWARD_NIGHT_PHOTO_YEN)} ゲット！`,
        'success',
        3200,
      );
      return {
        captured: true,
        kind: 'fireworks',
        rewardYen: TAKESHIBA_CRUISE_REWARD_NIGHT_PHOTO_YEN,
      };
    }
    return { captured: false, rewardYen: 0 };
  }

  public toggleCameraMode(): BaysideCruiseCameraMode {
    this.cameraMode = this.cameraMode === 'deck' ? 'overview' : 'deck';
    this.lookYawOffset = 0;
    this.lookPitchOffset = this.cameraMode === 'deck' ? 0.04 : 0.0;
    return this.cameraMode;
  }

  public applyLookDelta(deltaX: number, deltaY: number): void {
    if (!this.isCruising) return;
    const yawSens = 0.0046;
    const pitchSens = 0.0036;
    this.lookYawOffset -= deltaX * yawSens;
    if (this.cameraMode === 'deck') {
      this.lookYawOffset = Math.max(-2.7, Math.min(2.7, this.lookYawOffset));
      this.lookPitchOffset = Math.max(
        -0.45,
        Math.min(0.78, this.lookPitchOffset - deltaY * pitchSens),
      );
    } else {
      while (this.lookYawOffset > Math.PI) this.lookYawOffset -= Math.PI * 2;
      while (this.lookYawOffset < -Math.PI) this.lookYawOffset += Math.PI * 2;
      this.lookPitchOffset = Math.max(
        -0.65,
        Math.min(0.5, this.lookPitchOffset + deltaY * pitchSens),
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

  public finishCruise(
    showArrivalSummary = true,
    wallet?: WalletSystem,
    completedNaturally = false,
    nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now(),
  ): BaysideCruiseFinishResult {
    if (!this.isCruising) {
      return { finished: false, courseId: null, rewardYen: 0 };
    }
    const finishedCourse = this.activeCourseId ?? 'wildlife';
    const spec = getTakeshibaCruiseCourseSpec(finishedCourse);

    let rewardYen = 0;
    const highlights: string[] = [];

    if (finishedCourse === 'wildlife') {
      if (this.foundDolphinsThisCruise) {
        rewardYen += TAKESHIBA_CRUISE_REWARD_DOLPHIN_YEN;
        highlights.push(
          `🐬 イルカの むれ はっけん！（+${formatYen(TAKESHIBA_CRUISE_REWARD_DOLPHIN_YEN)}）`,
        );
      } else {
        highlights.push('🐬 イルカ：つぎは しゃしんボタンを おしてみよう！');
      }
      if (this.foundWhaleThisCruise) {
        rewardYen += TAKESHIBA_CRUISE_REWARD_WHALE_YEN;
        highlights.push(
          `🐳 おおきな クジラ はっけん！（+${formatYen(TAKESHIBA_CRUISE_REWARD_WHALE_YEN)}）`,
        );
      } else {
        highlights.push('🐳 クジラ：おきあいの ジャンプを ねらってみよう！');
      }
    } else if (finishedCourse === 'night_fireworks') {
      const earnedViewBonus = completedNaturally || this.progress01 >= 0.7;
      if (earnedViewBonus) {
        rewardYen += TAKESHIBA_CRUISE_REWARD_NIGHT_VIEW_YEN;
        highlights.push(
          `🌃 やけい＆はなび かんしょうボーナス（+${formatYen(TAKESHIBA_CRUISE_REWARD_NIGHT_VIEW_YEN)}）`,
        );
      }
      if (this.tookFireworksPhotoThisCruise) {
        rewardYen += TAKESHIBA_CRUISE_REWARD_NIGHT_PHOTO_YEN;
        highlights.push(
          `📸 うちあげはなび きねんしゃしん（+${formatYen(TAKESHIBA_CRUISE_REWARD_NIGHT_PHOTO_YEN)}）`,
        );
      } else {
        highlights.push('📸 つぎは はなびの きねんしゃしん も とってみよう！');
      }
    }

    if (wallet && rewardYen > 0) {
      wallet.addBonus(rewardYen);
    }

    this.isCruising = false;
    this.activeCourseId = null;
    this.activeVoyageDirection = 'none';
    this.elapsedCruiseSec = 0;
    this.progress01 = 0;
    this.activeEventWindow = 'none';
    this.photoFlashAlpha = 0;
    this.announcementVisible = false;
    this.announcementMain = '';
    this.announcementSub = '';

    if (showArrivalSummary && finishedCourse !== 'island_ferry') {
      this.resultBanner = {
        courseId: finishedCourse,
        courseIcon: spec.icon,
        title: `${spec.icon} ${spec.shortTitleJa} クルーズ かんりょう！`,
        subtitle:
          rewardYen > 0
            ? `おれいボーナス ${formatYen(rewardYen)} を ゲットしたよ！`
            : 'たけしば みなとに とうちゃく！ また のりに きてね！',
        rewardYen,
        highlights,
        totalDolphinDiscoveries: this.totalDolphinDiscoveries,
        totalWhaleDiscoveries: this.totalWhaleDiscoveries,
        totalNightPhotos: this.totalNightPhotos,
      };
      this.resultBannerUntilMs = nowMs + 8500;
    }

    return {
      finished: true,
      courseId: finishedCourse,
      rewardYen,
    };
  }

  public resetTransientState(clearTickets = false): void {
    this.nearbyKind = 'none';
    this.ticketModalOpen = false;
    this.ticketModalContext = 'takeshiba_booth';
    this.isCruising = false;
    this.activeVoyageDirection = 'none';
    this.activeCourseId = null;
    this.elapsedCruiseSec = 0;
    this.progress01 = 0;
    this.cameraMode = 'deck';
    this.lookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.activeEventWindow = 'none';
    this.foundDolphinsThisCruise = false;
    this.foundWhaleThisCruise = false;
    this.tookFireworksPhotoThisCruise = false;
    this.photoFlashAlpha = 0;
    this.announcementVisible = false;
    this.announcementMain = '';
    this.announcementSub = '';
    this.resultBanner = null;
    this.resultBannerUntilMs = 0;
    this.toastMessage = null;
    this.toastSubText = null;
    this.toastUntilMs = 0;
    if (clearTickets) {
      this.wildlifeTickets = 0;
      this.nightTickets = 0;
      this.islandFerryTickets = 0;
      this.islandReturnTickets = 0;
      this.hasVisitedIsland = false;
      this.selectedCourseId = 'wildlife';
      this.preferredBoardingCourseId = 'wildlife';
      this.totalDolphinDiscoveries = 0;
      this.totalWhaleDiscoveries = 0;
      this.totalNightPhotos = 0;
    }
  }

  private syncEventWindowAndAnnouncement(p: number): boolean {
    const course = this.activeCourseId ?? 'wildlife';
    let nextWindow: BaysideCruiseEventWindow = 'none';
    if (this.activeVoyageDirection === 'none') {
      if (course === 'wildlife') {
        if (p >= 0.16 && p <= 0.45) {
          nextWindow = 'dolphins';
        } else if (p >= 0.49 && p <= 0.83) {
          nextWindow = 'whale';
        }
      } else if (course === 'night_fireworks' && p >= 0.36 && p <= 0.86) {
        nextWindow = 'fireworks';
      }
    }

    const bands =
      this.activeVoyageDirection === 'to_island'
        ? TO_ISLAND_ANNOUNCEMENTS
        : this.activeVoyageDirection === 'to_takeshiba'
          ? TO_TAKESHIBA_ANNOUNCEMENTS
          : course === 'night_fireworks'
            ? NIGHT_FIREWORKS_ANNOUNCEMENTS
            : WILDLIFE_ANNOUNCEMENTS;

    let nextVisible = false;
    let nextMain = '';
    let nextSub = '';
    for (let i = 0; i < bands.length; i += 1) {
      const band = bands[i];
      if (p >= band.start01 && p <= band.end01) {
        nextVisible = true;
        nextMain = band.main;
        nextSub = band.sub;
        break;
      }
    }

    const changed =
      nextWindow !== this.activeEventWindow ||
      nextVisible !== this.announcementVisible ||
      nextMain !== this.announcementMain ||
      nextSub !== this.announcementSub;

    this.activeEventWindow = nextWindow;
    this.announcementVisible = nextVisible;
    this.announcementMain = nextMain;
    this.announcementSub = nextSub;
    return changed;
  }

  /**
   * 毎フレーム更新（竹芝エリア用・ゼロアロケーション）。UI 再描画が必要な場合のみ true を返す。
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

    if (this.resultBanner !== null && nowMs >= this.resultBannerUntilMs) {
      this.resultBanner = null;
      this.resultBannerUntilMs = 0;
      changed = true;
    }

    if (this.photoFlashAlpha > 0) {
      const prevFlash = this.photoFlashAlpha;
      this.photoFlashAlpha = Math.max(
        0,
        this.photoFlashAlpha - Math.min(0.05, Math.max(0, dt)) * 3.0,
      );
      if (
        (prevFlash > 0 && this.photoFlashAlpha === 0) ||
        Math.abs(prevFlash - this.photoFlashAlpha) > 0.08
      ) {
        changed = true;
      }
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
      if (this.resultBanner !== null) {
        this.resultBanner = null;
        this.resultBannerUntilMs = 0;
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
        this.elapsedCruiseSec / this.activeDurationSec,
      );
      if (this.syncEventWindowAndAnnouncement(this.progress01)) {
        changed = true;
      }
      if (this.elapsedCruiseSec >= this.activeDurationSec) {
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

  /**
   * 毎フレーム更新（しおかぜじま滞在中・往復航路中用・ゼロアロケーション）。
   */
  public updateForIsland(
    dt: number,
    nowMs: number,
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

    if (this.isCruising && this.activeVoyageDirection !== 'none') {
      if (this.nearbyKind !== 'none') {
        this.nearbyKind = 'none';
        changed = true;
      }
      const safeDt = Math.min(0.05, Math.max(0, dt));
      this.elapsedCruiseSec += safeDt;
      this.progress01 = Math.min(
        1,
        this.elapsedCruiseSec / this.activeDurationSec,
      );
      if (this.syncEventWindowAndAnnouncement(this.progress01)) {
        changed = true;
      }
      if (this.elapsedCruiseSec >= this.activeDurationSec) {
        callbacks.onCruiseFinished();
        return true;
      }
      return changed;
    }

    let nextNearby: BaysideCruisePromptKind = 'none';
    if (canInteractOnFoot && !this.ticketModalOpen) {
      const ddx = playerX - ISLAND_TICKET_DESK_SPEC.x;
      const ddz = playerZ - ISLAND_TICKET_DESK_SPEC.z;
      const deskDistSq = ddx * ddx + ddz * ddz;

      const bdx = playerX - ISLAND_BOARDING_SPEC.interactX;
      const bdz = playerZ - ISLAND_BOARDING_SPEC.interactZ;
      const boardDistSq = bdx * bdx + bdz * bdz;

      if (deskDistSq <= ISLAND_DESK_RANGE_SQ && deskDistSq <= boardDistSq) {
        nextNearby = 'island_ticket_desk';
      } else if (boardDistSq <= ISLAND_BOARDING_RANGE_SQ) {
        nextNearby = 'island_boarding';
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
      ? Math.max(0, Math.ceil(this.activeDurationSec - this.elapsedCruiseSec))
      : 0;
    const photoAvail = this.isPhotoAvailable();
    let photoLabel = '';
    if (photoAvail) {
      if (this.activeEventWindow === 'dolphins') {
        photoLabel = '📸 イルカの しゃしんをとる！（はっけん！）';
      } else if (this.activeEventWindow === 'whale') {
        photoLabel = '📸 クジラの しゃしんをとる！（はっけん！）';
      } else if (this.activeEventWindow === 'fireworks') {
        photoLabel = '📸 はなびの きねんしゃしんをとる！';
      }
    }

    return {
      tickets: this.getTicketCount(),
      wildlifeTickets: this.wildlifeTickets,
      nightTickets: this.nightTickets,
      islandFerryTickets: this.islandFerryTickets,
      islandReturnTickets: this.islandReturnTickets,
      hasVisitedIsland: this.hasVisitedIsland,
      selectedCourseId: this.selectedCourseId,
      nextBoardingCourseId: this.getNextBoardingCourseId(),
      ticketFareYen: TAKESHIBA_CRUISE_TICKET_FARE_YEN,
      nearbyKind: this.nearbyKind,
      ticketModalOpen: this.ticketModalOpen,
      ticketModalContext: this.ticketModalContext,
      isCruising: this.isCruising,
      activeVoyageDirection: this.activeVoyageDirection,
      activeCourseId: this.activeCourseId,
      progress01: this.progress01,
      remainingSec: remaining,
      cameraMode: this.cameraMode,
      activeEventWindow: this.activeEventWindow,
      photoAvailable: photoAvail,
      photoButtonLabel: photoLabel,
      foundDolphinsThisCruise: this.foundDolphinsThisCruise,
      foundWhaleThisCruise: this.foundWhaleThisCruise,
      tookFireworksPhotoThisCruise: this.tookFireworksPhotoThisCruise,
      photoFlashAlpha: this.photoFlashAlpha,
      totalDolphinDiscoveries: this.totalDolphinDiscoveries,
      totalWhaleDiscoveries: this.totalWhaleDiscoveries,
      totalNightPhotos: this.totalNightPhotos,
      announcementVisible: this.announcementVisible,
      announcementMain: this.announcementMain,
      announcementSub: this.announcementSub,
      resultBanner: this.resultBanner,
      toastMessage: this.toastMessage,
      toastSubText: this.toastSubText,
      toastTone: this.toastTone,
    };
  }
}
