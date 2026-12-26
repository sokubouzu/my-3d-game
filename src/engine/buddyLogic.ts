/**
 * PHASE 6-BUDDY1: 近未来AI相棒ドローン「カッチョ」純粋ロジック（Three.js非依存・Node単体テスト対象）
 *
 * - 9種感情ステート・追従目標座標計算・地面/水面クリアランス保護・ワープ判定
 * - 40種以上の状況連動トーク選択＆カテゴリ別/全体クールダウン・優先割り込み制御
 * - なかよし度（Lv.1〜Lv.5・称号・特別セリフ解放）＆セーブデータ正規化
 * - 将来の ZERO FRONTIER 支援ドローン連携フック（BuddyExternalDirective）
 */

export const BUDDY_ID = 'kaccho' as const;
export const BUDDY_DISPLAY_NAME = 'カッチョ' as const;

export const BUDDY_WARP_DISTANCE_M = 18.0;
export const BUDDY_MIN_GROUND_CLEARANCE_M = 1.05;
export const BUDDY_GLOBAL_CHATTER_COOLDOWN_SEC = 7.0;
export const BUDDY_DEFAULT_SPEECH_DURATION_SEC = 4.6;
export const BUDDY_MAX_BOND_LEVEL = 5;

export const BUDDY_BOND_LEVEL_THRESHOLDS: readonly number[] = [
  0, // Lv.1
  25, // Lv.2
  70, // Lv.3
  140, // Lv.4
  240, // Lv.5
];

export const BUDDY_BOND_TITLES: readonly string[] = [
  'はじめましての あいぼう',
  'なかよし ドローン',
  'たよりになる パートナー',
  'こころつうじる しんゆう',
  'さいこうの ばでぃ',
];

export const BUDDY_EMOTIONS = [
  'normal',
  'happy',
  'excited',
  'surprised',
  'alert',
  'sleepy',
  'shy',
  'curious',
  'proud',
] as const;

export type BuddyEmotion = (typeof BUDDY_EMOTIONS)[number];

export type BuddyAreaId = 'city' | 'takeshiba' | 'island';
export type BuddyTimeOfDay = 'morning' | 'day' | 'sunset' | 'night';
export type BuddyWeather = 'sunny' | 'cloudy' | 'drizzle' | 'rain' | 'fog';

export type BuddyActivityMode =
  | 'foot'
  | 'vehicle'
  | 'watercraft'
  | 'fishing'
  | 'bench'
  | 'camera_exclusive';

export type BuddyKuroshioStage =
  | 'not_started'
  | 'act1_stone'
  | 'act2_binoculars'
  | 'act3_ready'
  | 'act4_buoys'
  | 'final_vault'
  | 'completed';

export type BuddyTreasureSensorBand =
  | 'off'
  | 'complete'
  | 'idle'
  | 'far'
  | 'close'
  | 'very_close';

export type BuddyVoiceKind =
  | 'pet'
  | 'happy'
  | 'talk'
  | 'greeting'
  | 'surprised'
  | 'excited'
  | 'alert'
  | 'sleepy'
  | 'levelUp';

export interface BuddySaveRecord {
  enabled: boolean;
  bondPoints: number;
  bondLevel: number;
  petCount: number;
}

/**
 * 将来の ZERO FRONTIER 支援ドローン連携用外部ディレクティブフック。
 */
export interface BuddyExternalDirective {
  overrideEmotion?: BuddyEmotion | null;
  lookAtTarget?: { x: number; y: number; z: number } | null;
  suppressChatter?: boolean;
  overrideTargetPos?: { x: number; y: number; z: number } | null;
}

export interface BuddyStatusSnapshot {
  enabled: boolean;
  emotion: BuddyEmotion;
  bondPoints: number;
  bondLevel: number;
  bondTitle: string;
  nextLevelPoints: number | null;
  petCount: number;
  speechText: string | null;
  speechEmotion: BuddyEmotion;
  speechSeq: number;
}

export interface BuddyVec3 {
  x: number;
  y: number;
  z: number;
}

export interface BuddyTargetInput {
  mode: BuddyActivityMode;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  groundY: number;
  waterY?: number;
  idleDurationSec: number;
  elapsedSec: number;
  petInteractionActive?: boolean;
  fishingAimYaw?: number;
  /** うみづり待機サイド (-1 = 左寄り, +1 = 右寄り) */
  fishingSide?: -1 | 1;
  externalDirective?: BuddyExternalDirective | null;
}

export interface BuddyTargetResult {
  x: number;
  y: number;
  z: number;
  shouldHide: boolean;
  /** アイドル中にプレイヤー前へ回り込んで視線を合わせているか */
  isFrontCharming: boolean;
  /** 追従バネ剛性の推奨倍率（運転・水上バイク時は高速追従） */
  stiffnessScale: number;
}

export interface BuddyContextSnapshot {
  area: BuddyAreaId;
  timeOfDay: BuddyTimeOfDay;
  weather: BuddyWeather;
  mode: BuddyActivityMode;
  isInsideHome: boolean;
  sharkWarningLevel: number;
  treasureSensorBand: BuddyTreasureSensorBand;
  kuroshioStage: BuddyKuroshioStage;
  bondLevel: number;
  idleDurationSec: number;
}

export type BuddyChatterEventKind =
  | 'pet'
  | 'talk'
  | 'level_up'
  | 'area_city'
  | 'area_takeshiba'
  | 'area_island'
  | 'home_return'
  | 'time_morning'
  | 'time_day'
  | 'time_sunset'
  | 'time_night'
  | 'weather_rain'
  | 'weather_fog'
  | 'fishing_bite'
  | 'fishing_hit'
  | 'fishing_catch_normal'
  | 'fishing_catch_big'
  | 'watercraft_start'
  | 'watercraft_jump'
  | 'shark_alert'
  | 'treasure_sensor_hot'
  | 'treasure_found'
  | 'kuroshio_progress'
  | 'kuroshio_completed'
  | 'idle_chatter';

export interface BuddyChatterChoice {
  text: string;
  emotion: BuddyEmotion;
  voice: BuddyVoiceKind;
  durationSec: number;
  category: string;
  priority: boolean;
}

export interface BuddyChatterState {
  lastGlobalSpeakSec: number;
  categoryLastSpeakSec: Record<string, number>;
  categoryCursor: Record<string, number>;
}

interface BuddyLineSpec {
  text: string;
  emotion: BuddyEmotion;
  voice: BuddyVoiceKind;
  minBondLevel?: number;
}

// =============================================================================
// セーブ後方互換＆なかよし度計算
// =============================================================================

export function computeBuddyBondLevel(bondPoints: number): number {
  const safePts = Number.isFinite(bondPoints) ? Math.max(0, Math.floor(bondPoints)) : 0;
  let lv = 1;
  for (let i = BUDDY_BOND_LEVEL_THRESHOLDS.length - 1; i >= 0; i -= 1) {
    if (safePts >= BUDDY_BOND_LEVEL_THRESHOLDS[i]) {
      lv = i + 1;
      break;
    }
  }
  return Math.max(1, Math.min(BUDDY_MAX_BOND_LEVEL, lv));
}

export function getBuddyBondTitle(bondLevel: number): string {
  const idx = Math.max(
    0,
    Math.min(BUDDY_BOND_TITLES.length - 1, Math.floor(bondLevel) - 1),
  );
  return BUDDY_BOND_TITLES[idx];
}

export function getNextBondLevelThreshold(bondLevel: number): number | null {
  const safeLv = Math.max(1, Math.min(BUDDY_MAX_BOND_LEVEL, Math.floor(bondLevel)));
  if (safeLv >= BUDDY_MAX_BOND_LEVEL) return null;
  return BUDDY_BOND_LEVEL_THRESHOLDS[safeLv] ?? null;
}

export function createDefaultBuddySave(): BuddySaveRecord {
  return {
    enabled: true,
    bondPoints: 0,
    bondLevel: 1,
    petCount: 0,
  };
}

/**
 * 旧セーブデータ（buddyKaccho 未定義）や破損値から安全に初期値補完・正規化する。
 */
export function sanitizeBuddySave(raw: unknown): BuddySaveRecord {
  if (!raw || typeof raw !== 'object') {
    return createDefaultBuddySave();
  }
  const rec = raw as Record<string, unknown>;
  const enabled = typeof rec.enabled === 'boolean' ? rec.enabled : true;
  const bondPoints =
    typeof rec.bondPoints === 'number' &&
    Number.isFinite(rec.bondPoints) &&
    rec.bondPoints >= 0
      ? Math.min(99999, Math.floor(rec.bondPoints))
      : 0;
  const computedLevel = computeBuddyBondLevel(bondPoints);
  const rawLevel =
    typeof rec.bondLevel === 'number' &&
    Number.isFinite(rec.bondLevel) &&
    rec.bondLevel >= 1
      ? Math.min(BUDDY_MAX_BOND_LEVEL, Math.floor(rec.bondLevel))
      : 1;
  const bondLevel = Math.max(computedLevel, rawLevel);
  const petCount =
    typeof rec.petCount === 'number' &&
    Number.isFinite(rec.petCount) &&
    rec.petCount >= 0
      ? Math.min(99999, Math.floor(rec.petCount))
      : 0;

  return {
    enabled,
    bondPoints,
    bondLevel,
    petCount,
  };
}

export function applyBuddyBondGain(
  current: BuddySaveRecord,
  deltaPoints: number,
  incrementPetCount = false,
): {
  nextSave: BuddySaveRecord;
  leveledUp: boolean;
  newLevel: number;
  newTitle: string;
} {
  const safeDelta =
    Number.isFinite(deltaPoints) && deltaPoints > 0 ? Math.floor(deltaPoints) : 0;
  const nextPoints = Math.min(99999, Math.max(0, current.bondPoints + safeDelta));
  const prevLevel = Math.max(1, Math.min(BUDDY_MAX_BOND_LEVEL, current.bondLevel));
  const nextLevel = Math.max(prevLevel, computeBuddyBondLevel(nextPoints));
  const leveledUp = nextLevel > prevLevel;
  const nextSave: BuddySaveRecord = {
    enabled: current.enabled,
    bondPoints: nextPoints,
    bondLevel: nextLevel,
    petCount: current.petCount + (incrementPetCount ? 1 : 0),
  };
  return {
    nextSave,
    leveledUp,
    newLevel: nextLevel,
    newTitle: getBuddyBondTitle(nextLevel),
  };
}

export function createInitialBuddyStatusSnapshot(
  save?: BuddySaveRecord,
): BuddyStatusSnapshot {
  const s = save ? sanitizeBuddySave(save) : createDefaultBuddySave();
  return {
    enabled: s.enabled,
    emotion: 'normal',
    bondPoints: s.bondPoints,
    bondLevel: s.bondLevel,
    bondTitle: getBuddyBondTitle(s.bondLevel),
    nextLevelPoints: getNextBondLevelThreshold(s.bondLevel),
    petCount: s.petCount,
    speechText: null,
    speechEmotion: 'normal',
    speechSeq: 0,
  };
}

// =============================================================================
// 追従目標座標・地面クリアランス・ワープ判定・外部ディレクティブ
// =============================================================================

export function resolveEffectiveBuddyEmotion(
  baseEmotion: BuddyEmotion,
  directive?: BuddyExternalDirective | null,
): BuddyEmotion {
  if (directive && directive.overrideEmotion) {
    return directive.overrideEmotion;
  }
  return baseEmotion;
}

export function shouldBuddyWarp(
  buddyX: number,
  buddyY: number,
  buddyZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  thresholdMeters = BUDDY_WARP_DISTANCE_M,
): boolean {
  const dx = targetX - buddyX;
  const dy = targetY - buddyY;
  const dz = targetZ - buddyZ;
  return dx * dx + dy * dy + dz * dz > thresholdMeters * thresholdMeters;
}

/**
 * プレイヤー状態・エリア・アイドル時間に応じたカッチョの理想追従座標を算出する。
 * Three.js 右手系（前進 = (+sin(yaw), 0, +cos(yaw))、右 = (-cos(yaw), 0, +sin(yaw))）。
 * 常に floorY + 1.05m 以上へクランプして地面・水面めり込みを防止する。
 */
export function computeBuddyTargetPosition(
  input: BuddyTargetInput,
  out?: BuddyTargetResult,
): BuddyTargetResult {
  const result: BuddyTargetResult = out ?? {
    x: 0,
    y: 0,
    z: 0,
    shouldHide: false,
    isFrontCharming: false,
    stiffnessScale: 1.0,
  };

  const floorY = Math.max(
    Number.isFinite(input.groundY) ? input.groundY : 0,
    input.waterY !== undefined && Number.isFinite(input.waterY)
      ? input.waterY
      : -9999,
  );
  const minSafeY = floorY + BUDDY_MIN_GROUND_CLEARANCE_M;

  if (input.mode === 'camera_exclusive') {
    result.x = input.playerX;
    result.y = Math.max(minSafeY, input.playerY + 1.55);
    result.z = input.playerZ;
    result.shouldHide = true;
    result.isFrontCharming = false;
    result.stiffnessScale = 1.0;
    return result;
  }

  result.shouldHide = false;
  result.isFrontCharming = false;
  result.stiffnessScale = 1.0;

  if (input.externalDirective?.overrideTargetPos) {
    const ov = input.externalDirective.overrideTargetPos;
    result.x = ov.x;
    result.y = Math.max(minSafeY, ov.y);
    result.z = ov.z;
    result.stiffnessScale = 1.35;
    return result;
  }

  const yaw = input.playerYaw;
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  // プレイヤー右肩方向（画面右）
  const rightX = -Math.cos(yaw);
  const rightZ = Math.sin(yaw);

  if (input.petInteractionActive) {
    // なでる演出中：プレイヤーの目の前（約1.1m前方・目線高さ）へふわっと寄る
    result.x = input.playerX + fwdX * 1.1 + rightX * 0.08;
    result.z = input.playerZ + fwdZ * 1.1 + rightZ * 0.08;
    result.y = Math.max(minSafeY, input.playerY + 1.38);
    result.isFrontCharming = true;
    result.stiffnessScale = 1.75;
    return result;
  }

  switch (input.mode) {
    case 'vehicle': {
      // 車・バイク運転中：右斜め上を高速並走
      result.x = input.playerX + rightX * 1.7 + fwdX * -0.8;
      result.z = input.playerZ + rightZ * 1.7 + fwdZ * -0.8;
      result.y = Math.max(minSafeY, input.playerY + 1.9);
      result.stiffnessScale = 2.4;
      break;
    }
    case 'watercraft': {
      // 水上バイク中：波飛沫を邪魔しない右斜め後ろ上空を並走
      result.x = input.playerX + rightX * 1.45 + fwdX * -1.35;
      result.z = input.playerZ + rightZ * 1.45 + fwdZ * -1.35;
      const baseWater = Math.max(input.playerY, floorY);
      result.y = Math.max(minSafeY, baseWater + 2.05);
      result.stiffnessScale = 2.5;
      break;
    }
    case 'fishing': {
      // うみづり中：カメラとウキの視界を塞がない左右の安全な見守り位置へ待機
      const aimYaw = input.fishingAimYaw ?? yaw;
      const fFwdX = Math.sin(aimYaw);
      const fFwdZ = Math.cos(aimYaw);
      const fRightX = -Math.cos(aimYaw);
      const fRightZ = Math.sin(aimYaw);
      const side = input.fishingSide === -1 ? -1 : 1;
      result.x = input.playerX + fRightX * (1.42 * side) + fFwdX * 0.48;
      result.z = input.playerZ + fRightZ * (1.42 * side) + fFwdZ * 0.48;
      result.y = Math.max(minSafeY, Math.max(input.playerY, floorY) + 1.56);
      result.stiffnessScale = 1.1;
      break;
    }
    case 'bench': {
      // ベンチ着席中：斜め前でまったり寄り添い
      const sway = Math.sin(input.elapsedSec * 0.85) * 0.14;
      result.x = input.playerX + rightX * (0.82 + sway) + fwdX * 0.58;
      result.z = input.playerZ + rightZ * (0.82 + sway) + fwdZ * 0.58;
      result.y = Math.max(minSafeY, input.playerY + 1.32);
      result.isFrontCharming = true;
      result.stiffnessScale = 0.9;
      break;
    }
    case 'foot':
    default: {
      // 通常徒歩・ダッシュ：右肩斜め後ろ (+0.68m, -0.78m, +1.55m)
      let localRight = 0.68;
      let localFwd = -0.78;
      let extraHeight = 1.55;

      // 停止アイドル中（3.5秒経過後）：時々斜め前へふわっと回り込んで視線を合わせたり小さく旋回
      if (input.idleDurationSec > 3.5) {
        const cycleSec = (input.idleDurationSec - 3.5) % 12.0;
        if (cycleSec < 4.8) {
          // プレイヤー斜め前へふわっと回り込む愛嬌ポーズ
          const blend =
            cycleSec < 0.9
              ? cycleSec / 0.9
              : cycleSec > 3.9
                ? (4.8 - cycleSec) / 0.9
                : 1.0;
          const smooth = blend * blend * (3 - 2 * blend);
          localRight = 0.68 + (0.62 - 0.68) * smooth;
          localFwd = -0.78 + (0.88 - -0.78) * smooth;
          extraHeight = 1.55 - 0.12 * smooth;
          result.isFrontCharming = smooth > 0.45;
        } else if (cycleSec >= 6.8 && cycleSec < 10.6) {
          // 周囲を小さくふわっと旋回してキョロキョロ
          const orbitPhase = ((cycleSec - 6.8) / 3.8) * Math.PI * 2;
          localRight = 0.68 + Math.cos(orbitPhase) * 0.24;
          localFwd = -0.58 + Math.sin(orbitPhase) * 0.34;
          extraHeight = 1.58 + Math.sin(orbitPhase * 2) * 0.08;
        }
      }

      result.x = input.playerX + rightX * localRight + fwdX * localFwd;
      result.z = input.playerZ + rightZ * localRight + fwdZ * localFwd;
      result.y = Math.max(minSafeY, Math.max(input.playerY, floorY) + extraHeight);
      result.stiffnessScale = 1.0;
      break;
    }
  }

  return result;
}

// =============================================================================
// 45種以上の状況連動トークライブラリ＆クールダウン・優先割り込み制御
// =============================================================================

export const BUDDY_DIALOGUE_CATALOG: Readonly<
  Record<string, readonly BuddyLineSpec[]>
> = {
  pet: [
    { text: 'えへへっ、くすぐったいよ〜♪', emotion: 'happy', voice: 'pet' },
    { text: 'わぁい！なでてくれて ありがとう！', emotion: 'happy', voice: 'pet' },
    { text: 'ぴぽぱ♪ げんき 100パーセントに なったよ！', emotion: 'excited', voice: 'pet' },
    { text: 'てれるなぁ… でも もっと なでてほしいかも！', emotion: 'shy', voice: 'pet' },
    {
      text: 'きみと いっしょだと、まいにちが ワクワクだよ！',
      emotion: 'happy',
      voice: 'pet',
      minBondLevel: 2,
    },
    {
      text: 'ぼくの センサーが「だいすき！」って なってるよ♪',
      emotion: 'shy',
      voice: 'pet',
      minBondLevel: 3,
    },
    {
      text: 'どんな ぼうけんも、きみの となりが いちばん あんしんだね！',
      emotion: 'proud',
      voice: 'pet',
      minBondLevel: 4,
    },
    {
      text: 'せかいで いちばんの ばでぃ！これからも ずっと いっしょだよ♪',
      emotion: 'excited',
      voice: 'pet',
      minBondLevel: 5,
    },
  ],
  level_up: [
    {
      text: 'きらーん！なかよしどが あがったよ！もっと なかよくなれたね♪',
      emotion: 'proud',
      voice: 'levelUp',
    },
  ],
  area_city: [
    { text: 'いつもの まちに かえってきたね！きょうは どこへ いこうか？', emotion: 'happy', voice: 'greeting' },
    { text: 'にぎやかな まちだね！くるまや ひとに きをつけて あるこう♪', emotion: 'normal', voice: 'talk' },
    { text: 'こうえんや しょうてんがい、よりみちするのも たのしいよね！', emotion: 'curious', voice: 'talk' },
  ],
  area_takeshiba: [
    { text: 'たけしば ベイサイドだ！うみかぜが とっても きもちいいね♪', emotion: 'excited', voice: 'greeting' },
    { text: 'おおきな ふねが みえるよ！ゆうらんせんに のってみる？', emotion: 'curious', voice: 'talk' },
    { text: 'みなとの けしき、キラキラしてて サイコーだね！', emotion: 'happy', voice: 'talk' },
  ],
  area_island: [
    { text: 'しおかぜじまに とうちゃく！ぼうけんの においが するよっ！', emotion: 'excited', voice: 'greeting' },
    { text: 'あおい うみに しろい すなはま！たからさがしも つりも たのしみ♪', emotion: 'happy', voice: 'talk' },
    { text: 'しまの ひみつ、ぼくと いっしょに いっぱい みつけようね！', emotion: 'curious', voice: 'talk' },
  ],
  home_return: [
    { text: 'おかえりなさい！マイホームは やっぱり おちつくね♪', emotion: 'happy', voice: 'greeting' },
    { text: 'ただいま〜！すこし やすんだり、ガレージを のぞいてみる？', emotion: 'normal', voice: 'talk' },
  ],
  time_morning: [
    { text: 'おはよう！あさの くうきが すんでて きもちいいね♪', emotion: 'happy', voice: 'greeting' },
    { text: 'さあ あたらしい いちにちの はじまり！いっしょに たのしもう！', emotion: 'excited', voice: 'talk' },
  ],
  time_day: [
    { text: 'ぽかぽか いいおてんき！おさんぽびより だね♪', emotion: 'happy', voice: 'talk' },
    { text: 'おひさまが まぶしいね！ぼくの ボディも ピカピカだよ！', emotion: 'proud', voice: 'talk' },
  ],
  time_sunset: [
    { text: 'わぁ、そらが オレンジいろ！ぼくの ぼうしと おそろいだね♪', emotion: 'happy', voice: 'talk' },
    { text: 'ゆうやけが きれいだよ… なんだか あったかい きもちになるね。', emotion: 'shy', voice: 'talk' },
  ],
  time_night: [
    { text: 'よるの ほしぞらと あかりが きれい！ぼくの LEDも よく ひかるよ♪', emotion: 'curious', voice: 'talk' },
    { text: 'ふわぁ… よるは すこし ねむくなっちゃうかも… でも がんばるよ！', emotion: 'sleepy', voice: 'sleepy' },
  ],
  weather_rain: [
    { text: 'あめが ふってきたね！ぼくは ぼうすい だから へっちゃらだよ♪', emotion: 'proud', voice: 'talk' },
    { text: 'ぽつぽつ あめのおと、きいてると ちょっと たのしいね！', emotion: 'curious', voice: 'talk' },
  ],
  weather_fog: [
    { text: 'きり が でてきたよ！まえが みえにくいから ゆっくり いこうね。', emotion: 'curious', voice: 'talk' },
    { text: 'まっしろな きり の なか、なんだか ふしぎな せかい みたい！', emotion: 'surprised', voice: 'talk' },
  ],
  fishing_bite: [
    { text: 'あっ！ウキが しずんだよ！いまが チャンス！', emotion: 'surprised', voice: 'surprised' },
    { text: 'きたきたっ！おさかなが つっついてるよ！', emotion: 'excited', voice: 'excited' },
  ],
  fishing_hit: [
    { text: 'ヒットだぁー！がんばれ がんばれ、まきあげろー！', emotion: 'excited', voice: 'excited' },
    { text: 'すごい ひき だね！いとが きれないように きをつけて！', emotion: 'surprised', voice: 'excited' },
  ],
  fishing_catch_normal: [
    { text: 'やったね！おさかな ゲットだよ♪ すごいすごい！', emotion: 'happy', voice: 'happy' },
    { text: 'わぁい、つれたー！ぴちぴち げんきな おさかなだね！', emotion: 'excited', voice: 'happy' },
  ],
  fishing_catch_big: [
    { text: 'うわぁーっ！おおもの だぁ！！ぼくの センサーも びっくりだよ！', emotion: 'proud', voice: 'levelUp' },
    { text: 'すごすぎるよっ！でんせつ級の ナイスフィッシュだね！！', emotion: 'excited', voice: 'levelUp' },
  ],
  watercraft_start: [
    { text: 'すいじょうバイク だぁ！なみの うえを ぶっとばそう♪', emotion: 'excited', voice: 'excited' },
    { text: 'ぼくも そらから ぜんりょく へいそう するからねっ！', emotion: 'proud', voice: 'excited' },
  ],
  watercraft_jump: [
    { text: 'わぁーっ！とんだ とんだ！カッコいい ジャンプだねっ！', emotion: 'excited', voice: 'excited' },
    { text: 'ナイスエア！！そらまで とどきそうだったよ！', emotion: 'proud', voice: 'happy' },
  ],
  shark_alert: [
    { text: 'きけん！！ホオジロザメが ちかづいてるよ！はやく にげてっ！', emotion: 'alert', voice: 'alert' },
    { text: 'ピピッ！サメの せびれ を けんち！ブーストで ふりきろう！', emotion: 'alert', voice: 'alert' },
  ],
  treasure_sensor_hot: [
    { text: 'ピピピッ！たからセンサーが つよく はんのう してるよ！すぐちかくかも！', emotion: 'curious', voice: 'surprised' },
    { text: 'あやしい ひかり を はっけん！まわりを よく しらべてみよう！', emotion: 'excited', voice: 'talk' },
  ],
  treasure_found: [
    { text: 'やったぁ！おたから はっけんだよ！さすがだねっ！', emotion: 'proud', voice: 'levelUp' },
    { text: 'キラッキラだぁ！ずかんが また ひとつ ふえたね♪', emotion: 'excited', voice: 'happy' },
  ],
  kuroshio_progress: [
    { text: 'すごい！くろしおごうの ひみつに また いっぽ ちかづいたよ！', emotion: 'excited', voice: 'surprised' },
    { text: 'れきしの てがかり だね！てちょうに しっかり きろく しておこう！', emotion: 'curious', voice: 'talk' },
  ],
  kuroshio_completed: [
    { text: 'くろしおごうの しんじつを ときあかしたんだね！きみは ほんとうの えいゆうだよ！', emotion: 'proud', voice: 'levelUp' },
    { text: 'あの だいぼうけん、ぼく ずーっと わすれないよ！さいこうの おもいでだね♪', emotion: 'happy', voice: 'happy' },
  ],
  idle_chatter: [
    { text: 'ねーねー、つぎは なにして あそぶ？ぼく いつでも じゅんびOKだよ！', emotion: 'curious', voice: 'talk' },
    { text: 'ちょっと ひとやすみ かな？ぷかぷか うかぶのも きもちいいね♪', emotion: 'normal', voice: 'talk' },
    { text: 'ふぁぁ… のんびり してたら すこし おねむに なっちゃった…', emotion: 'sleepy', voice: 'sleepy' },
    {
      text: 'きみと いっしょなら、のんびり してるだけでも じゅうぶん たのしいよ♪',
      emotion: 'shy',
      voice: 'happy',
      minBondLevel: 3,
    },
  ],
};

/** カタログ内の全セリフ件数（テスト・品質検証用） */
export function countTotalBuddyDialogueLines(): number {
  let total = 0;
  const keys = Object.keys(BUDDY_DIALOGUE_CATALOG);
  for (let i = 0; i < keys.length; i += 1) {
    total += BUDDY_DIALOGUE_CATALOG[keys[i]].length;
  }
  return total;
}

const PRIORITY_EVENTS = new Set<BuddyChatterEventKind>([
  'pet',
  'talk',
  'level_up',
  'fishing_catch_big',
  'shark_alert',
  'treasure_found',
  'kuroshio_progress',
  'kuroshio_completed',
]);

const CATEGORY_COOLDOWN_SEC: Readonly<Record<string, number>> = {
  pet: 0.4,
  talk: 0.4,
  level_up: 0.1,
  shark_alert: 4.5,
  fishing_bite: 5.0,
  fishing_hit: 5.0,
  fishing_catch_normal: 3.0,
  fishing_catch_big: 1.0,
  watercraft_jump: 6.5,
  watercraft_start: 18.0,
  treasure_sensor_hot: 24.0,
  treasure_found: 1.0,
  kuroshio_progress: 1.0,
  kuroshio_completed: 2.0,
  area_city: 16.0,
  area_takeshiba: 16.0,
  area_island: 16.0,
  home_return: 16.0,
  time_morning: 40.0,
  time_day: 40.0,
  time_sunset: 40.0,
  time_night: 40.0,
  weather_rain: 36.0,
  weather_fog: 36.0,
  idle_chatter: 28.0,
};

export function createBuddyChatterState(): BuddyChatterState {
  return {
    lastGlobalSpeakSec: -999,
    categoryLastSpeakSec: {},
    categoryCursor: {},
  };
}

/**
 * 「はなす」ボタン押下時に、現在状況に最もふさわしいトークカテゴリを解決する。
 */
export function resolveTalkCategoryForContext(
  ctx: BuddyContextSnapshot,
  talkStepIndex: number,
): string {
  if (ctx.sharkWarningLevel >= 0.25) {
    return 'shark_alert';
  }
  if (ctx.isInsideHome) {
    return 'home_return';
  }
  if (ctx.area === 'island') {
    if (ctx.kuroshioStage === 'completed' && talkStepIndex % 3 === 0) {
      return 'kuroshio_completed';
    }
    if (
      ctx.kuroshioStage !== 'not_started' &&
      ctx.kuroshioStage !== 'completed' &&
      talkStepIndex % 3 === 0
    ) {
      return 'kuroshio_progress';
    }
    if (
      (ctx.treasureSensorBand === 'close' ||
        ctx.treasureSensorBand === 'very_close') &&
      talkStepIndex % 2 === 0
    ) {
      return 'treasure_sensor_hot';
    }
    if (talkStepIndex % 2 === 0) {
      return 'area_island';
    }
  }
  if (ctx.weather === 'rain' || ctx.weather === 'drizzle') {
    if (talkStepIndex % 2 === 1) return 'weather_rain';
  }
  if (ctx.weather === 'fog') {
    if (talkStepIndex % 2 === 1) return 'weather_fog';
  }
  if (talkStepIndex % 3 === 1) {
    if (ctx.timeOfDay === 'morning') return 'time_morning';
    if (ctx.timeOfDay === 'sunset') return 'time_sunset';
    if (ctx.timeOfDay === 'night') return 'time_night';
    return 'time_day';
  }
  if (ctx.area === 'takeshiba') return 'area_takeshiba';
  if (ctx.area === 'island') return 'area_island';
  return 'area_city';
}

function pickLineFromCategory(
  state: BuddyChatterState,
  category: string,
  bondLevel: number,
): BuddyLineSpec | null {
  const pool = BUDDY_DIALOGUE_CATALOG[category];
  if (!pool || pool.length === 0) return null;

  const eligible: BuddyLineSpec[] = [];
  for (let i = 0; i < pool.length; i += 1) {
    const item = pool[i];
    if (item.minBondLevel === undefined || bondLevel >= item.minBondLevel) {
      eligible.push(item);
    }
  }
  if (eligible.length === 0) return pool[0];

  const cursor = state.categoryCursor[category] ?? 0;
  const chosen = eligible[cursor % eligible.length];
  state.categoryCursor[category] = cursor + 1;
  return chosen;
}

/**
 * 状況別トークの選択およびクールダウン・優先割り込み制御を実行する。
 * 発話不可（クールダウン中・外部抑制中）の場合は null を返す。
 */
export function trySelectBuddyChatter(
  state: BuddyChatterState,
  event: BuddyChatterEventKind,
  context: BuddyContextSnapshot,
  nowSec: number,
  directive?: BuddyExternalDirective | null,
  customTextOverride?: string | null,
): BuddyChatterChoice | null {
  const priority = PRIORITY_EVENTS.has(event);

  if (directive?.suppressChatter && !priority) {
    return null;
  }

  const category =
    event === 'talk'
      ? resolveTalkCategoryForContext(
          context,
          state.categoryCursor['__talk_cycle'] ?? 0,
        )
      : event;

  if (event === 'talk') {
    state.categoryCursor['__talk_cycle'] =
      (state.categoryCursor['__talk_cycle'] ?? 0) + 1;
  }

  // 非優先イベントは全体最小間隔（7秒以上）とカテゴリ別クールダウンを厳守
  const catCooldown = CATEGORY_COOLDOWN_SEC[event] ?? 20.0;
  const lastCatSec = state.categoryLastSpeakSec[event] ?? -999;

  if (nowSec - lastCatSec < catCooldown) {
    return null;
  }
  if (!priority && nowSec - state.lastGlobalSpeakSec < BUDDY_GLOBAL_CHATTER_COOLDOWN_SEC) {
    return null;
  }

  const picked = pickLineFromCategory(state, category, context.bondLevel);
  if (!picked) return null;

  state.lastGlobalSpeakSec = nowSec;
  state.categoryLastSpeakSec[event] = nowSec;

  const effectiveEmotion = resolveEffectiveBuddyEmotion(picked.emotion, directive);
  return {
    text:
      customTextOverride && customTextOverride.length > 0
        ? customTextOverride
        : picked.text,
    emotion: effectiveEmotion,
    voice: event === 'talk' ? 'talk' : picked.voice,
    durationSec:
      event === 'level_up' || event === 'kuroshio_completed'
        ? 5.6
        : event === 'shark_alert'
          ? 3.8
          : BUDDY_DEFAULT_SPEECH_DURATION_SEC,
    category,
    priority,
  };
}
