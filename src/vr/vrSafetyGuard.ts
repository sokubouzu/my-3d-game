/**
 * PHASE 7-ZF1: ZERO FRONTIER 安全分離・保護者確認・ステートマシン（純粋 TypeScript リーフモジュール）。
 * - Three.js・DOM・他モジュールへの実行時依存ゼロ（`./vrTypes.ts` のみ参照）。
 * - 街の通常プレイ（city/lobby/briefing/result/returning）では VR アクションを 100% 遮断し、
 *   stage 中も街エンティティ（city_npc / city_vehicle / city_building）への作用と古い runId を完全拒否する。
 * - `node --experimental-strip-types` で直接実行・単体テスト可能。
 */

import {
  VR_STAGE_CATALOG,
  VR_SUIT_BACK_IDS,
  VR_SUIT_COLOR_IDS,
  VR_SUIT_HEAD_IDS,
  VR_SUIT_SHOULDER_IDS,
  VR_ZCARD_CATALOG,
  VR_ZCARD_MAX_PENDING_DROPS,
  createDefaultVrSuitCustomSave,
  createDefaultVrWorldLinkSave,
  createDefaultZeroFrontierSave,
  type GuardianMathChallenge,
  type VrAccessMode,
  type VrActionCheckInput,
  type VrActionCheckResult,
  type VrActionKind,
  type VrCityReturnSnapshot,
  type VrDirectEntryCheckResult,
  type VrDiverRank,
  type VrPendingCardDrop,
  type VrResultOutcome,
  type VrResultSnapshot,
  type VrScenePhase,
  type VrStageEntryCheckResult,
  type VrStageId,
  type VrSuitBackPartId,
  type VrSuitColorId,
  type VrSuitCustomSaveData,
  type VrSuitHeadPartId,
  type VrSuitItemId,
  type VrSuitShoulderPartId,
  type VrTargetKind,
  type VrWorldLinkSaveData,
  type VrZCardDef,
  type VrZCardId,
  type ZeroFrontierSaveRecord,
} from './vrTypes.ts';

const VALID_ACCESS_MODES: ReadonlySet<string> = new Set<string>([
  'disabled',
  'family',
  'action',
]);

const VALID_STAGE_IDS: ReadonlySet<string> = new Set<string>([
  'practice_abstract',
  'chapter1_lab',
  'chapter1_boss_atlas',
  'sector02_cyber_takeshiba',
]);

const VALID_ACTIONS: ReadonlySet<string> = new Set<string>([
  'move',
  'interact_terminal',
  'basic_attack',
  'dodge_counter',
  'skill',
  'equip_item',
  'pause',
]);

const FAMILY_ALLOWED_ACTIONS: ReadonlySet<string> = new Set<string>([
  'move',
  'interact_terminal',
  'pause',
]);

const FORBIDDEN_CITY_TARGETS: ReadonlySet<string> = new Set<string>([
  'city_npc',
  'city_vehicle',
  'city_building',
]);

const VALID_VR_TARGETS: ReadonlySet<string> = new Set<string>([
  'none',
  'vr_terminal',
  'vr_dummy',
  'vr_drone',
]);

const MAX_SAVE_COUNT = 999_999;

interface GuardianChallengeTemplate {
  readonly id: string;
  readonly questionText: string;
  readonly expectedAnswer: number;
  readonly distractorOffsets: readonly number[];
}

const GUARDIAN_CHALLENGE_TEMPLATES: readonly GuardianChallengeTemplate[] = [
  {
    id: 'mul_7_8',
    questionText: '7 × 8 = ?',
    expectedAnswer: 56,
    distractorOffsets: [-8, -2, 7, 8, -7, 6],
  },
  {
    id: 'mul_8_9',
    questionText: '8 × 9 = ?',
    expectedAnswer: 72,
    distractorOffsets: [-9, -4, 6, 9, -8, 8],
  },
  {
    id: 'mul_6_7',
    questionText: '6 × 7 = ?',
    expectedAnswer: 42,
    distractorOffsets: [-6, -2, 6, 7, -7, 12],
  },
  {
    id: 'mul_9_6',
    questionText: '9 × 6 = ?',
    expectedAnswer: 54,
    distractorOffsets: [-9, -3, 6, 9, -6, 12],
  },
  {
    id: 'mul_7_9',
    questionText: '7 × 9 = ?',
    expectedAnswer: 63,
    distractorOffsets: [-7, -2, 7, 9, -9, 11],
  },
  {
    id: 'mul_8_6',
    questionText: '8 × 6 = ?',
    expectedAnswer: 48,
    distractorOffsets: [-8, -2, 6, 8, -6, 10],
  },
  {
    id: 'mul_7_7',
    questionText: '7 × 7 = ?',
    expectedAnswer: 49,
    distractorOffsets: [-7, -3, 7, 8, -5, 14],
  },
  {
    id: 'mul_8_8',
    questionText: '8 × 8 = ?',
    expectedAnswer: 64,
    distractorOffsets: [-8, -2, 8, 10, -6, 12],
  },
  {
    id: 'add_28_37',
    questionText: '28 + 37 = ?',
    expectedAnswer: 65,
    distractorOffsets: [-10, -2, 2, 10, -8, 8],
  },
  {
    id: 'add_36_48',
    questionText: '36 + 48 = ?',
    expectedAnswer: 84,
    distractorOffsets: [-10, -2, 4, 10, -6, 6],
  },
  {
    id: 'add_47_29',
    questionText: '47 + 29 = ?',
    expectedAnswer: 76,
    distractorOffsets: [-10, -3, 3, 10, -7, 8],
  },
  {
    id: 'add_58_26',
    questionText: '58 + 26 = ?',
    expectedAnswer: 84,
    distractorOffsets: [-10, -4, 2, 10, -8, 6],
  },
  {
    id: 'add_39_45',
    questionText: '39 + 45 = ?',
    expectedAnswer: 84,
    distractorOffsets: [-10, -2, 6, 10, -4, 8],
  },
  {
    id: 'add_64_27',
    questionText: '64 + 27 = ?',
    expectedAnswer: 91,
    distractorOffsets: [-10, -2, 2, 10, -7, 6],
  },
  {
    id: 'add_29_54',
    questionText: '29 + 54 = ?',
    expectedAnswer: 83,
    distractorOffsets: [-10, -4, 4, 10, -6, 8],
  },
  {
    id: 'add_46_38',
    questionText: '46 + 38 = ?',
    expectedAnswer: 84,
    distractorOffsets: [-10, -3, 3, 10, -6, 8],
  },
];

let autoChallengeCounter = 0;

function isValidAccessMode(raw: unknown): raw is VrAccessMode {
  return typeof raw === 'string' && VALID_ACCESS_MODES.has(raw);
}

function isValidStageId(raw: unknown): raw is VrStageId {
  return typeof raw === 'string' && VALID_STAGE_IDS.has(raw);
}

function isValidAction(raw: unknown): raw is VrActionKind {
  return typeof raw === 'string' && VALID_ACTIONS.has(raw);
}

function sanitizeNonNegativeInt(raw: unknown, maxVal = MAX_SAVE_COUNT): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return 0;
  }
  return Math.min(maxVal, Math.floor(raw));
}

function cloneReturnSnapshot(
  snapshot: VrCityReturnSnapshot,
): VrCityReturnSnapshot {
  return {
    area: snapshot.area,
    playerX: snapshot.playerX,
    playerY: snapshot.playerY,
    playerZ: snapshot.playerZ,
    playerYaw: snapshot.playerYaw,
    controlMode: snapshot.controlMode,
    vehicleId: snapshot.vehicleId,
    timeOfDay: snapshot.timeOfDay,
    weather: snapshot.weather,
    walletBalanceAtEntryRef: snapshot.walletBalanceAtEntryRef,
  };
}

function isTruthyQueryValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized !== '0' &&
    normalized !== 'false' &&
    normalized !== 'off' &&
    normalized !== 'no' &&
    normalized !== 'none'
  );
}

/**
 * アクセスモードを安全側へ正規化する。
 * 欠落・null・undefined・未知文字列は必ず `'family'` へフォールバックする。
 */
export function sanitizeVrAccessMode(raw: unknown): VrAccessMode {
  if (isValidAccessMode(raw)) {
    return raw;
  }
  return 'family';
}

const VALID_DIVER_RANKS: ReadonlySet<string> = new Set<string>([
  'UNRANKED',
  'RANK_E',
  'RANK_D',
  'RANK_C',
  'RANK_B',
  'RANK_A',
  'RANK_S',
]);

const ZCARD_BY_ID: ReadonlyMap<string, VrZCardDef> = new Map(
  VR_ZCARD_CATALOG.map((card) => [card.id, card]),
);

const MAX_SAVE_ZC = 9_999_999;
const MAX_CARD_STACK = 999;

function sanitizeDiverRankValue(raw: unknown): VrDiverRank {
  if (typeof raw === 'string' && VALID_DIVER_RANKS.has(raw)) {
    return raw as VrDiverRank;
  }
  return 'UNRANKED';
}

function getEquipSlotLimitForRank(rank: VrDiverRank): number {
  switch (rank) {
    case 'UNRANKED':
      return 1;
    case 'RANK_E':
    case 'RANK_D':
      return 2;
    case 'RANK_C':
    case 'RANK_B':
    case 'RANK_A':
      return 3;
    case 'RANK_S':
      return 4;
  }
}

function sanitizeOwnedCardsRecord(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return out;
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  for (let i = 0; i < entries.length; i += 1) {
    const [cardId, countRaw] = entries[i];
    if (!ZCARD_BY_ID.has(cardId)) continue;
    const count = sanitizeNonNegativeInt(countRaw, MAX_CARD_STACK);
    if (count > 0) {
      out[cardId] = count;
    }
  }
  return out;
}

function sanitizePendingDropsList(raw: unknown): VrPendingCardDrop[] {
  if (!Array.isArray(raw)) return [];
  const out: VrPendingCardDrop[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length && out.length < VR_ZCARD_MAX_PENDING_DROPS; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const cardId = typeof obj.cardId === 'string' ? obj.cardId : '';
    const cardDef = ZCARD_BY_ID.get(cardId);
    if (!cardDef) continue;
    const rawDropId =
      typeof obj.dropId === 'string' && obj.dropId.trim().length > 0
        ? obj.dropId.trim().slice(0, 64)
        : `drop_sanitized_${i}_${cardDef.id}`;
    if (seenIds.has(rawDropId)) continue;
    seenIds.add(rawDropId);
    out.push({
      dropId: rawDropId,
      cardId: cardDef.id,
      rarity: cardDef.rarity,
    });
  }
  return out;
}

function sanitizeEquippedCardIdsList(
  raw: unknown,
  ownedCards: Readonly<Record<string, number>>,
  diverRank: VrDiverRank,
): VrZCardId[] {
  if (!Array.isArray(raw)) return [];
  const maxSlots = getEquipSlotLimitForRank(diverRank);
  const out: VrZCardId[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < maxSlots; i += 1) {
    const item = raw[i];
    if (typeof item !== 'string') continue;
    if (!ZCARD_BY_ID.has(item) || seen.has(item)) continue;
    if ((ownedCards[item] ?? 0) <= 0) continue;
    seen.add(item);
    out.push(item as VrZCardId);
  }
  return out;
}

/**
 * 旧セーブデータ（undefined / null / 破損オブジェクト）から後方互換で安全な
 * ZeroFrontierSaveRecord を復元する。
 * `accessMode === 'action'` かつ `guardianUnlocked !== true` の不整合は安全側（`'family'`）へ戻す。
 */
export function sanitizeZeroFrontierSave(raw: unknown): ZeroFrontierSaveRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultZeroFrontierSave();
  }
  const obj = raw as Record<string, unknown>;
  let accessMode = sanitizeVrAccessMode(obj.accessMode);
  const guardianUnlocked =
    typeof obj.guardianUnlocked === 'boolean' ? obj.guardianUnlocked : false;

  // 保護者確認未通過のまま action モードになっている不整合データは安全側へフォールバック
  if (accessMode === 'action' && !guardianUnlocked) {
    accessMode = 'family';
  }

  const totalDives = sanitizeNonNegativeInt(obj.totalDives);
  const unlockedPracticeClear =
    typeof obj.unlockedPracticeClear === 'boolean'
      ? obj.unlockedPracticeClear
      : false;
  const bestPracticeScore = sanitizeNonNegativeInt(obj.bestPracticeScore);
  const bestPracticeTimeMs =
    typeof obj.bestPracticeTimeMs === 'number' &&
    Number.isFinite(obj.bestPracticeTimeMs) &&
    obj.bestPracticeTimeMs > 0
      ? Math.round(obj.bestPracticeTimeMs)
      : null;
  const chapter1Cleared =
    typeof obj.chapter1Cleared === 'boolean' ? obj.chapter1Cleared : false;

  const record: ZeroFrontierSaveRecord = {
    accessMode,
    guardianUnlocked,
    totalDives,
    unlockedPracticeClear,
    bestPracticeScore,
    bestPracticeTimeMs,
    chapter1Cleared,
  };

  const resolvedRank = sanitizeDiverRankValue(obj.diverRank);
  if (obj.diverRank !== undefined) {
    record.diverRank = resolvedRank;
  }
  if (obj.bestScore !== undefined) {
    record.bestScore = sanitizeNonNegativeInt(obj.bestScore);
  }
  if (obj.clearCount !== undefined) {
    record.clearCount = sanitizeNonNegativeInt(obj.clearCount);
  }
  if (obj.totalReversals !== undefined) {
    record.totalReversals = sanitizeNonNegativeInt(obj.totalReversals);
  }
  if (obj.hasSeenSector01Intro !== undefined) {
    record.hasSeenSector01Intro = obj.hasSeenSector01Intro === true;
  }

  if (obj.zc !== undefined) {
    record.zc = sanitizeNonNegativeInt(obj.zc, MAX_SAVE_ZC);
  }
  const sanitizedOwned =
    obj.ownedCards !== undefined ? sanitizeOwnedCardsRecord(obj.ownedCards) : undefined;
  if (sanitizedOwned !== undefined) {
    record.ownedCards = sanitizedOwned;
  }
  if (obj.pendingDrops !== undefined) {
    record.pendingDrops = sanitizePendingDropsList(obj.pendingDrops);
  }
  if (obj.equippedCardIds !== undefined) {
    record.equippedCardIds = sanitizeEquippedCardIdsList(
      obj.equippedCardIds,
      sanitizedOwned ?? {},
      resolvedRank,
    );
  }
  if (obj.fastestAtlasSec !== undefined) {
    record.fastestAtlasSec =
      typeof obj.fastestAtlasSec === 'number' &&
      Number.isFinite(obj.fastestAtlasSec) &&
      obj.fastestAtlasSec > 0
        ? Math.min(86_400, Math.round(obj.fastestAtlasSec * 100) / 100)
        : null;
  }
  if (obj.atlasClearCount !== undefined) {
    record.atlasClearCount = sanitizeNonNegativeInt(obj.atlasClearCount);
  }
  if (obj.hasSeenBossAtlasIntro !== undefined) {
    record.hasSeenBossAtlasIntro = obj.hasSeenBossAtlasIntro === true;
  }
  if (obj.fastestSector02Sec !== undefined) {
    record.fastestSector02Sec =
      typeof obj.fastestSector02Sec === 'number' &&
      Number.isFinite(obj.fastestSector02Sec) &&
      obj.fastestSector02Sec > 0
        ? Math.min(86_400, Math.round(obj.fastestSector02Sec * 100) / 100)
        : null;
  }
  if (obj.sector02ClearCount !== undefined) {
    record.sector02ClearCount = sanitizeNonNegativeInt(obj.sector02ClearCount);
  }
  if (obj.hasSeenSector02Intro !== undefined) {
    record.hasSeenSector02Intro = obj.hasSeenSector02Intro === true;
  }
  if (obj.beatBlazeRecord !== undefined) {
    record.beatBlazeRecord = obj.beatBlazeRecord === true;
  }
  if (obj.seenStoryMissionIds !== undefined) {
    record.seenStoryMissionIds = sanitizeSeenStoryMissionIds(
      obj.seenStoryMissionIds,
    );
  }
  if (obj.suitCustom !== undefined) {
    record.suitCustom = sanitizeVrSuitCustomSave(obj.suitCustom);
  }
  if (obj.worldLink !== undefined) {
    record.worldLink = sanitizeVrWorldLinkSave(obj.worldLink);
  }

  return record;
}

const VALID_SUIT_COLOR_IDS: ReadonlySet<string> = new Set<string>(
  VR_SUIT_COLOR_IDS,
);
const VALID_SUIT_HEAD_IDS: ReadonlySet<string> = new Set<string>(
  VR_SUIT_HEAD_IDS,
);
const VALID_SUIT_SHOULDER_IDS: ReadonlySet<string> = new Set<string>(
  VR_SUIT_SHOULDER_IDS,
);
const VALID_SUIT_BACK_IDS: ReadonlySet<string> = new Set<string>(
  VR_SUIT_BACK_IDS,
);
const VALID_SUIT_ITEM_IDS: ReadonlySet<string> = new Set<string>([
  ...VR_SUIT_COLOR_IDS,
  ...VR_SUIT_HEAD_IDS,
  ...VR_SUIT_SHOULDER_IDS,
  ...VR_SUIT_BACK_IDS,
]);

function sanitizeSuitItemIdList(raw: unknown): VrSuitItemId[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: VrSuitItemId[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (typeof item !== 'string') continue;
    if (!VALID_SUIT_ITEM_IDS.has(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item as VrSuitItemId);
  }
  return out;
}

/**
 * PR #10A: VRスーツ・カスタマイズセーブを既知 ID のみへ厳密サニタイズする（旧セーブ互換・不正 ID 初期値フォールバック）。
 */
export function sanitizeVrSuitCustomSave(raw: unknown): VrSuitCustomSaveData {
  const defaults = createDefaultVrSuitCustomSave();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const colorId: VrSuitColorId =
    typeof obj.colorId === 'string' && VALID_SUIT_COLOR_IDS.has(obj.colorId)
      ? (obj.colorId as VrSuitColorId)
      : defaults.colorId;
  const headId: VrSuitHeadPartId =
    typeof obj.headId === 'string' && VALID_SUIT_HEAD_IDS.has(obj.headId)
      ? (obj.headId as VrSuitHeadPartId)
      : defaults.headId;
  const shoulderId: VrSuitShoulderPartId =
    typeof obj.shoulderId === 'string' &&
    VALID_SUIT_SHOULDER_IDS.has(obj.shoulderId)
      ? (obj.shoulderId as VrSuitShoulderPartId)
      : defaults.shoulderId;
  const backId: VrSuitBackPartId =
    typeof obj.backId === 'string' && VALID_SUIT_BACK_IDS.has(obj.backId)
      ? (obj.backId as VrSuitBackPartId)
      : defaults.backId;

  return {
    colorId,
    headId,
    shoulderId,
    backId,
    purchasedIds: sanitizeSuitItemIdList(obj.purchasedIds),
    worldUnlockedIds: sanitizeSuitItemIdList(obj.worldUnlockedIds),
  };
}

/**
 * PR #10B: 現実の街双方向連動セーブフラグを厳密サニタイズする（旧セーブ互換・不正 ID 除外・重複排除）。
 */
export function sanitizeVrWorldLinkSave(raw: unknown): VrWorldLinkSaveData {
  const defaults = createDefaultVrWorldLinkSave();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  return {
    metOffBlaze: obj.metOffBlaze === true,
    claimedBlazeColor: obj.claimedBlazeColor === true,
    claimedBlazeShoulder: obj.claimedBlazeShoulder === true,
    metHiddenBroker: obj.metHiddenBroker === true,
    brokerPurchasedIds: sanitizeSuitItemIdList(obj.brokerPurchasedIds),
  };
}

/**
 * 視聴済みストーリーミッション ID 配列を既知ステージ ID（'chapter1_sim' -> 'chapter1_lab' 正規化）の重複なし配列へサニタイズする。
 */
export function sanitizeSeenStoryMissionIds(raw: unknown): VrStageId[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: VrStageId[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (typeof item !== 'string') continue;
    const normalized = item === 'chapter1_sim' ? 'chapter1_lab' : item;
    if (!VALID_STAGE_IDS.has(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized as VrStageId);
  }
  return out;
}

/**
 * 指定アクセスモードで VR ステージへの入場が許可されるか判定する。
 */
export function canEnterVrStage(
  accessMode: VrAccessMode,
  stageId: VrStageId,
): VrStageEntryCheckResult {
  if (!isValidStageId(stageId)) {
    return { allowed: false, reason: 'invalid_stage' };
  }
  const safeMode = sanitizeVrAccessMode(accessMode);
  if (safeMode === 'disabled') {
    return { allowed: false, reason: 'mode_disabled' };
  }
  if (
    (stageId === 'chapter1_lab' ||
      stageId === 'chapter1_boss_atlas' ||
      stageId === 'sector02_cyber_takeshiba') &&
    safeMode !== 'action'
  ) {
    return { allowed: false, reason: 'requires_action_mode' };
  }
  return { allowed: true, reason: 'ok' };
}

/**
 * VR アクションの実行可否を多層ゲートで判定する。
 * - `phase !== 'stage'` はどのモードでも 100% 拒否（街への作用 0 件）
 * - 無効または不一致の `runId` は 100% 拒否
 * - 街エンティティ対象（`city_npc` / `city_vehicle` / `city_building`）は 100% 拒否
 * - `disabled` は全拒否、`family` は練習室での移動/端末/ポーズのみ許可、`action` は VR 内全アクション許可
 */
export function canExecuteVrAction(
  input: VrActionCheckInput,
): VrActionCheckResult {
  if (input.phase !== 'stage') {
    return { allowed: false, reason: 'inactive_phase' };
  }
  if (
    typeof input.activeRunId !== 'number' ||
    typeof input.eventRunId !== 'number' ||
    !Number.isInteger(input.activeRunId) ||
    !Number.isInteger(input.eventRunId) ||
    input.activeRunId <= 0 ||
    input.eventRunId !== input.activeRunId
  ) {
    return { allowed: false, reason: 'stale_run_id' };
  }

  const targetKey = String(input.targetKind);
  if (FORBIDDEN_CITY_TARGETS.has(targetKey)) {
    return { allowed: false, reason: 'forbidden_city_target' };
  }

  const safeMode = sanitizeVrAccessMode(input.accessMode);
  if (safeMode === 'disabled') {
    return { allowed: false, reason: 'mode_disabled' };
  }

  if (input.stageId === null || !isValidStageId(input.stageId)) {
    return { allowed: false, reason: 'invalid_stage' };
  }

  if (!isValidAction(input.action)) {
    return { allowed: false, reason: 'mode_restricted' };
  }

  if (!VALID_VR_TARGETS.has(targetKey)) {
    return { allowed: false, reason: 'forbidden_city_target' };
  }

  if (safeMode === 'family') {
    if (
      input.stageId === 'chapter1_lab' ||
      input.stageId === 'chapter1_boss_atlas' ||
      input.stageId === 'sector02_cyber_takeshiba' ||
      targetKey === 'vr_drone' ||
      !FAMILY_ALLOWED_ACTIONS.has(input.action)
    ) {
      return { allowed: false, reason: 'mode_restricted' };
    }
    return { allowed: true, reason: 'ok' };
  }

  // safeMode === 'action'
  return { allowed: true, reason: 'ok' };
}

/**
 * URL クエリによる VR ステージ直接侵入試行を検知・無条件ブロックする。
 * `?area=takeshiba&spot=vr_arena` のような竹芝アリーナ前への通常ワープは許可する。
 */
export function evaluateDirectVrUrlEntry(
  search: string,
  accessMode: VrAccessMode,
): VrDirectEntryCheckResult {
  const safeMode = sanitizeVrAccessMode(accessMode);
  if (typeof search !== 'string' || search.trim().length === 0) {
    return {
      attemptedVrBypass: false,
      allowed: true,
      blockedReason: null,
      fallbackArea: null,
      fallbackSpot: null,
    };
  }

  const qIndex = search.indexOf('?');
  const rawQuery = qIndex >= 0 ? search.slice(qIndex + 1) : search;
  const params = new URLSearchParams(rawQuery);

  let bypassDetected = false;
  let detectedParam = '';

  params.forEach((rawValue, rawKey) => {
    if (bypassDetected) return;
    const key = rawKey.trim().toLowerCase();
    const value = rawValue.trim().toLowerCase();

    if (key === 'area') {
      if (
        value === 'vr' ||
        value === 'zero_frontier' ||
        value === 'zero-frontier' ||
        value.startsWith('vr_') ||
        value.startsWith('vr-')
      ) {
        bypassDetected = true;
        detectedParam = `area=${rawValue}`;
      }
      return;
    }

    if (
      key === 'vrstage' ||
      key === 'vr_stage' ||
      key === 'vr-stage' ||
      key === 'vrdive' ||
      key === 'vr_dive' ||
      key === 'vrscene' ||
      key === 'vr_scene' ||
      key === 'zerofrontier' ||
      key === 'zero_frontier'
    ) {
      if (value === '' || isTruthyQueryValue(value)) {
        bypassDetected = true;
        detectedParam = `${rawKey}=${rawValue}`;
      }
      return;
    }

    if (key === 'vr') {
      if (value === '' || isTruthyQueryValue(value)) {
        bypassDetected = true;
        detectedParam = `${rawKey}=${rawValue}`;
      }
      return;
    }

    if (key === 'stage') {
      if (
        value === 'practice_abstract' ||
        value === 'chapter1_lab' ||
        value === 'chapter1_boss_atlas' ||
        value === 'sector02_cyber_takeshiba' ||
        value === 'vr' ||
        value.startsWith('vr_') ||
        value.startsWith('vr-') ||
        value.startsWith('practice') ||
        value.startsWith('chapter1') ||
        value.startsWith('chapter2') ||
        value.startsWith('sector02') ||
        value.startsWith('boss')
      ) {
        bypassDetected = true;
        detectedParam = `stage=${rawValue}`;
      }
      return;
    }

    if (key === 'phase') {
      if (
        value === 'stage' ||
        value === 'briefing' ||
        value === 'result' ||
        value === 'lobby'
      ) {
        bypassDetected = true;
        detectedParam = `phase=${rawValue}`;
      }
      return;
    }

    if (key === 'spot' || key === 'warp') {
      // 竹芝アリーナ前（spot=vr_arena）への通常ワープは VR ステージ直行ではないため許可
      if (value === 'vr_arena') {
        return;
      }
      if (
        value === 'practice_abstract' ||
        value === 'chapter1_lab' ||
        value === 'chapter1_boss_atlas' ||
        value === 'sector02_cyber_takeshiba' ||
        value === 'vr_stage' ||
        value === 'vr_practice' ||
        value === 'vr_lab' ||
        value === 'vr_boss' ||
        value === 'vr_sector02'
      ) {
        bypassDetected = true;
        detectedParam = `${rawKey}=${rawValue}`;
      }
    }
  });

  if (!bypassDetected) {
    return {
      attemptedVrBypass: false,
      allowed: true,
      blockedReason: null,
      fallbackArea: null,
      fallbackSpot: null,
    };
  }

  const modeHint =
    safeMode === 'disabled'
      ? 'VRむこう せっていのため、'
      : safeMode === 'family'
        ? 'ファミリー せっていのため、'
        : 'あんぜん ルールのため、';

  return {
    attemptedVrBypass: true,
    allowed: false,
    blockedReason: `${modeHint}URLからの VR ステージちょくせつ しんにゅう（${detectedParam}）は ブロックされました。たけしば VRアリーナの うけつけから にゅうじょう してください。`,
    fallbackArea: 'city',
    fallbackSpot: null,
  };
}

/**
 * 保護者確認用の計算問題（掛け算または2桁足し算・重複なし4択）を生成する。
 */
export function createGuardianMathChallenge(
  seed?: number,
): GuardianMathChallenge {
  const numericSeed =
    typeof seed === 'number' && Number.isFinite(seed)
      ? Math.abs(Math.floor(seed))
      : Math.abs(Date.now() + (autoChallengeCounter += 1) * 7919);

  const templateIndex = numericSeed % GUARDIAN_CHALLENGE_TEMPLATES.length;
  const template = GUARDIAN_CHALLENGE_TEMPLATES[templateIndex];

  const uniqueChoices: number[] = [template.expectedAnswer];
  const used = new Set<number>([template.expectedAnswer]);

  const offsetStart =
    Math.floor(numericSeed / GUARDIAN_CHALLENGE_TEMPLATES.length) %
    template.distractorOffsets.length;

  for (let i = 0; i < template.distractorOffsets.length && uniqueChoices.length < 4; i += 1) {
    const offset =
      template.distractorOffsets[
        (offsetStart + i) % template.distractorOffsets.length
      ];
    const candidate = template.expectedAnswer + offset;
    if (candidate > 0 && !used.has(candidate)) {
      used.add(candidate);
      uniqueChoices.push(candidate);
    }
  }

  let fallbackDelta = 1;
  while (uniqueChoices.length < 4) {
    const candidate = template.expectedAnswer + fallbackDelta;
    if (candidate > 0 && !used.has(candidate)) {
      used.add(candidate);
      uniqueChoices.push(candidate);
    }
    fallbackDelta += 1;
  }

  // 決定的な Fisher-Yates シャッフルで正解位置を分散
  let state = (numericSeed * 1_664_525 + 1_013_904_223) >>> 0;
  for (let i = uniqueChoices.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    const j = state % (i + 1);
    const tmp = uniqueChoices[i];
    uniqueChoices[i] = uniqueChoices[j];
    uniqueChoices[j] = tmp;
  }

  return {
    id: `${template.id}_${numericSeed % 100_000}`,
    questionText: template.questionText,
    expectedAnswer: template.expectedAnswer,
    choices: uniqueChoices,
  };
}

/**
 * 保護者確認用の計算問題の回答を検証する。
 */
export function verifyGuardianMathAnswer(
  challenge: GuardianMathChallenge,
  answer: number,
): boolean {
  if (
    !challenge ||
    typeof challenge.expectedAnswer !== 'number' ||
    !Number.isFinite(challenge.expectedAnswer)
  ) {
    return false;
  }
  if (typeof answer !== 'number' || !Number.isFinite(answer)) {
    return false;
  }
  return answer === challenge.expectedAnswer;
}

/**
 * 練習室のクリア経過時間（ミリ秒）からスコア（100〜1000点）を算出する。
 */
export function computePracticeScore(elapsedMs: number): number {
  const safeMs =
    typeof elapsedMs === 'number' && Number.isFinite(elapsedMs)
      ? Math.max(0, elapsedMs)
      : 60_000;
  const penalty = Math.max(0, safeMs - 10_000) / 100;
  return Math.max(100, Math.min(1000, Math.round(1000 - penalty)));
}

/**
 * ステージ ID に対応する日本語タイトルを返す。未指定・未知時は空文字。
 */
export function getVrStageTitleJa(stageId: VrStageId | null): string {
  if (stageId === null) {
    return '';
  }
  for (let i = 0; i < VR_STAGE_CATALOG.length; i += 1) {
    if (VR_STAGE_CATALOG[i].id === stageId) {
      return VR_STAGE_CATALOG[i].titleJa;
    }
  }
  return '';
}

/**
 * ZERO FRONTIER VR セッションの安全遷移・runId 発行・保護者モード管理を行う純粋ステートマシン。
 */
export class VrSafetyStateMachine {
  private phase: VrScenePhase = 'city';
  private save: ZeroFrontierSaveRecord;
  private activeRunId = 0;
  private nextRunSeq = 0;
  private activeStageId: VrStageId | null = null;
  private returnSnapshot: VrCityReturnSnapshot | null = null;
  private readonly listeners = new Set<
    (phase: VrScenePhase, runId: number) => void
  >();

  constructor(initialSave?: unknown) {
    this.save = sanitizeZeroFrontierSave(initialSave);
  }

  getPhase(): VrScenePhase {
    return this.phase;
  }

  getAccessMode(): VrAccessMode {
    return this.save.accessMode;
  }

  isGuardianUnlocked(): boolean {
    return this.save.guardianUnlocked;
  }

  getActiveRunId(): number {
    return this.activeRunId;
  }

  getActiveStageId(): VrStageId | null {
    return this.activeStageId;
  }

  getSaveRecord(): ZeroFrontierSaveRecord {
    const out: ZeroFrontierSaveRecord = {
      accessMode: this.save.accessMode,
      guardianUnlocked: this.save.guardianUnlocked,
      totalDives: this.save.totalDives,
      unlockedPracticeClear: this.save.unlockedPracticeClear,
      bestPracticeScore: this.save.bestPracticeScore,
      bestPracticeTimeMs: this.save.bestPracticeTimeMs,
      chapter1Cleared: this.save.chapter1Cleared,
    };
    if (this.save.diverRank !== undefined) {
      out.diverRank = this.save.diverRank;
    }
    if (this.save.bestScore !== undefined) {
      out.bestScore = this.save.bestScore;
    }
    if (this.save.clearCount !== undefined) {
      out.clearCount = this.save.clearCount;
    }
    if (this.save.totalReversals !== undefined) {
      out.totalReversals = this.save.totalReversals;
    }
    if (this.save.hasSeenSector01Intro !== undefined) {
      out.hasSeenSector01Intro = this.save.hasSeenSector01Intro;
    }
    if (this.save.zc !== undefined) {
      out.zc = this.save.zc;
    }
    if (this.save.ownedCards !== undefined) {
      out.ownedCards = { ...this.save.ownedCards };
    }
    if (this.save.pendingDrops !== undefined) {
      out.pendingDrops = this.save.pendingDrops.map((d) => ({ ...d }));
    }
    if (this.save.equippedCardIds !== undefined) {
      out.equippedCardIds = [...this.save.equippedCardIds];
    }
    if (this.save.fastestAtlasSec !== undefined) {
      out.fastestAtlasSec = this.save.fastestAtlasSec;
    }
    if (this.save.atlasClearCount !== undefined) {
      out.atlasClearCount = this.save.atlasClearCount;
    }
    if (this.save.hasSeenBossAtlasIntro !== undefined) {
      out.hasSeenBossAtlasIntro = this.save.hasSeenBossAtlasIntro;
    }
    if (this.save.seenStoryMissionIds !== undefined) {
      out.seenStoryMissionIds = [...this.save.seenStoryMissionIds];
    }
    if (this.save.suitCustom !== undefined) {
      out.suitCustom = {
        colorId: this.save.suitCustom.colorId,
        headId: this.save.suitCustom.headId,
        shoulderId: this.save.suitCustom.shoulderId,
        backId: this.save.suitCustom.backId,
        purchasedIds: [...this.save.suitCustom.purchasedIds],
        worldUnlockedIds: [...this.save.suitCustom.worldUnlockedIds],
      };
    }
    if (this.save.worldLink !== undefined) {
      out.worldLink = {
        metOffBlaze: this.save.worldLink.metOffBlaze,
        claimedBlazeColor: this.save.worldLink.claimedBlazeColor,
        claimedBlazeShoulder: this.save.worldLink.claimedBlazeShoulder,
        metHiddenBroker: this.save.worldLink.metHiddenBroker,
        brokerPurchasedIds: [...this.save.worldLink.brokerPurchasedIds],
      };
    }
    return out;
  }

  getReturnSnapshot(): VrCityReturnSnapshot | null {
    return this.returnSnapshot
      ? cloneReturnSnapshot(this.returnSnapshot)
      : null;
  }

  getListenerCount(): number {
    return this.listeners.size;
  }

  subscribe(listener: (phase: VrScenePhase, runId: number) => void): () => void {
    this.listeners.add(listener);
    let subscribed = true;
    return () => {
      if (!subscribed) return;
      subscribed = false;
      this.listeners.delete(listener);
    };
  }

  restoreFromSave(rawSave: unknown): ZeroFrontierSaveRecord {
    this.save = sanitizeZeroFrontierSave(rawSave);
    return this.getSaveRecord();
  }

  openLobby(): boolean {
    if (this.phase !== 'city') {
      return false;
    }
    this.phase = 'lobby';
    this.notifyListeners();
    return true;
  }

  closeLobby(): boolean {
    if (this.phase !== 'lobby' && this.phase !== 'briefing') {
      return false;
    }
    this.phase = 'city';
    this.activeRunId = 0;
    this.activeStageId = null;
    this.returnSnapshot = null;
    this.notifyListeners();
    return true;
  }

  requestModeChange(
    nextMode: VrAccessMode,
    guardianPassed: boolean,
  ): { changed: boolean; requiresGuardian: boolean; accessMode: VrAccessMode } {
    if (!isValidAccessMode(nextMode)) {
      return {
        changed: false,
        requiresGuardian: false,
        accessMode: this.save.accessMode,
      };
    }

    if (nextMode === this.save.accessMode) {
      return {
        changed: false,
        requiresGuardian: false,
        accessMode: this.save.accessMode,
      };
    }

    if (nextMode === 'action') {
      if (!guardianPassed) {
        return {
          changed: false,
          requiresGuardian: true,
          accessMode: this.save.accessMode,
        };
      }
      this.save.accessMode = 'action';
      this.save.guardianUnlocked = true;
      return {
        changed: true,
        requiresGuardian: false,
        accessMode: 'action',
      };
    }

    // disabled / family（制限側）への変更は保護者確認不要で即適用
    this.save.accessMode = nextMode;
    return {
      changed: true,
      requiresGuardian: false,
      accessMode: nextMode,
    };
  }

  enterStage(
    stageId: VrStageId,
    snapshot: VrCityReturnSnapshot,
  ): { ok: boolean; runId: number; reason: string } {
    const entryCheck = canEnterVrStage(this.save.accessMode, stageId);
    if (!entryCheck.allowed) {
      return {
        ok: false,
        runId: 0,
        reason: entryCheck.reason,
      };
    }

    if (
      this.phase !== 'city' &&
      this.phase !== 'lobby' &&
      this.phase !== 'briefing'
    ) {
      return {
        ok: false,
        runId: this.activeRunId,
        reason: 'invalid_phase',
      };
    }

    this.nextRunSeq += 1;
    this.activeRunId = this.nextRunSeq;
    this.activeStageId = stageId;
    this.returnSnapshot = cloneReturnSnapshot(snapshot);
    this.phase = 'stage';
    this.save.totalDives = Math.min(MAX_SAVE_COUNT, this.save.totalDives + 1);
    this.notifyListeners();

    return {
      ok: true,
      runId: this.activeRunId,
      reason: 'ok',
    };
  }

  restartStage(): { ok: boolean; runId: number; reason: string } {
    if (
      (this.phase !== 'stage' && this.phase !== 'result') ||
      this.activeStageId === null
    ) {
      return {
        ok: false,
        runId: this.activeRunId,
        reason: 'invalid_phase',
      };
    }

    const entryCheck = canEnterVrStage(
      this.save.accessMode,
      this.activeStageId,
    );
    if (!entryCheck.allowed) {
      return {
        ok: false,
        runId: this.activeRunId,
        reason: entryCheck.reason,
      };
    }

    this.nextRunSeq += 1;
    this.activeRunId = this.nextRunSeq;
    this.phase = 'stage';
    this.save.totalDives = Math.min(MAX_SAVE_COUNT, this.save.totalDives + 1);
    this.notifyListeners();

    return {
      ok: true,
      runId: this.activeRunId,
      reason: 'ok',
    };
  }

  completeStage(
    outcome: VrResultOutcome,
    elapsedMs: number,
    practiceScore?: number,
  ): VrResultSnapshot | null {
    if (
      this.phase !== 'stage' ||
      this.activeStageId === null ||
      this.activeRunId <= 0
    ) {
      return null;
    }

    const safeElapsedMs =
      typeof elapsedMs === 'number' &&
      Number.isFinite(elapsedMs) &&
      elapsedMs >= 0
        ? Math.round(elapsedMs)
        : 0;

    const resolvedScore =
      typeof practiceScore === 'number' &&
      Number.isFinite(practiceScore) &&
      practiceScore >= 0
        ? Math.round(practiceScore)
        : outcome === 'clear'
          ? computePracticeScore(safeElapsedMs)
          : 0;

    let isNewBestScore = false;
    if (outcome === 'clear') {
      if (this.activeStageId === 'practice_abstract') {
        this.save.unlockedPracticeClear = true;
        if (resolvedScore > this.save.bestPracticeScore) {
          this.save.bestPracticeScore = Math.min(MAX_SAVE_COUNT, resolvedScore);
          isNewBestScore = true;
        }
        if (
          safeElapsedMs > 0 &&
          (this.save.bestPracticeTimeMs === null ||
            safeElapsedMs < this.save.bestPracticeTimeMs)
        ) {
          this.save.bestPracticeTimeMs = safeElapsedMs;
        }
      } else if (
        this.activeStageId === 'chapter1_lab' ||
        this.activeStageId === 'chapter1_boss_atlas'
      ) {
        if (!this.save.chapter1Cleared) {
          isNewBestScore = true;
        }
        this.save.chapter1Cleared = true;
      }
    }

    const mockRewardLabel =
      outcome === 'clear'
        ? this.activeStageId === 'practice_abstract'
          ? 'れんしゅうクリア きろく（かりリザルト・しょじきん へんこうなし）'
          : this.activeStageId === 'chapter1_boss_atlas'
            ? 'ATLAS-01 鎮圧完了（ZC＆暗号化データ獲得・街の円変更なし）'
            : this.activeStageId === 'sector02_cyber_takeshiba'
              ? '電脳竹芝ベイサイド 試走制圧完了（ZC＆暗号化データ獲得・街の円変更なし）'
              : '第1章テスト室 とうは（かりリザルト・しょじきん へんこうなし）'
        : 'ちゅうだん（きろく・しょじきん へんこうなし）';

    const result: VrResultSnapshot = {
      runId: this.activeRunId,
      stageId: this.activeStageId,
      stageTitleJa: getVrStageTitleJa(this.activeStageId),
      outcome,
      elapsedMs: safeElapsedMs,
      practiceScore: resolvedScore,
      mockRewardLabel,
      isNewBestScore,
    };

    this.phase = 'result';
    this.notifyListeners();
    return result;
  }

  beginReturnToCity(): VrCityReturnSnapshot | null {
    if (this.phase === 'city') {
      return null;
    }

    const snapshot = this.returnSnapshot
      ? cloneReturnSnapshot(this.returnSnapshot)
      : null;

    if (this.phase === 'returning') {
      return snapshot;
    }

    this.phase = 'returning';
    this.activeRunId = 0;
    this.activeStageId = null;
    this.notifyListeners();
    return snapshot;
  }

  completeReturnToCity(): void {
    const needsNotify =
      this.phase !== 'city' ||
      this.activeRunId !== 0 ||
      this.activeStageId !== null;
    this.phase = 'city';
    this.activeRunId = 0;
    this.activeStageId = null;
    this.returnSnapshot = null;
    if (needsNotify) {
      this.notifyListeners();
    }
  }

  returnToLobbyFromResult(): boolean {
    if (this.phase !== 'result') {
      return false;
    }
    this.phase = 'lobby';
    this.activeRunId = 0;
    this.activeStageId = null;
    this.notifyListeners();
    return true;
  }

  checkAction(
    action: VrActionKind,
    targetKind: VrTargetKind,
    eventRunId?: number,
  ): VrActionCheckResult {
    const resolvedEventRunId =
      eventRunId === undefined ? this.activeRunId : eventRunId;
    return canExecuteVrAction({
      phase: this.phase,
      activeRunId: this.activeRunId,
      eventRunId: resolvedEventRunId,
      accessMode: this.save.accessMode,
      stageId: this.activeStageId,
      action,
      targetKind,
    });
  }

  dispose(): void {
    this.listeners.clear();
    this.phase = 'city';
    this.activeRunId = 0;
    this.activeStageId = null;
    this.returnSnapshot = null;
  }

  private notifyListeners(): void {
    if (this.listeners.size === 0) return;
    const snapshot = Array.from(this.listeners);
    for (let i = 0; i < snapshot.length; i += 1) {
      snapshot[i](this.phase, this.activeRunId);
    }
  }
}
