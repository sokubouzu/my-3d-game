/**
 * PHASE 5-KONBINI2 / 5-KONBINI3a: 北通りコンビニ（city2_konbini_north）の商品カタログ＆陳列棚ゾーン定義。
 * - Three.js 依存を持たない純粋 TypeScript データモジュール（Node 22 直接テスト対応）。
 * - 棚パネル・買い物カゴ・レジ精算（次フェーズ 5-KONBINI3b 計算練習モード含む）・アイテム消費・セーブ検証から単一ソースとして参照する。
 */

export type KonbiniItemCategory = 'food' | 'drink';

export type KonbiniShelfZoneId = 'cooler' | 'food_shelf' | 'hot_coffee';

export type KonbiniItemId =
  | 'salmon_onigiri'
  | 'green_tea'
  | 'fresh_coffee'
  | 'karaage_skewer'
  | 'energy_drink'
  | 'makunouchi_bento';

export interface KonbiniShopItemDef {
  readonly id: KonbiniItemId;
  readonly shelfZoneId: KonbiniShelfZoneId;
  readonly name: string;
  readonly priceYen: number;
  readonly category: KonbiniItemCategory;
  readonly actionLabel: '食べる' | '飲む';
  readonly icon: string;
  readonly description: string;
  readonly useMessage: string;
  /** 移動速度ブースト持続時間（秒）。0 の場合は効果なし */
  readonly speedBoostDurationSec: number;
  /** 移動速度ブースト倍率（例: 1.18 = +18%）。1.0 の場合は効果なし */
  readonly speedBoostMultiplier: number;
}

export interface KonbiniShelfZoneDef {
  readonly id: KonbiniShelfZoneId;
  readonly name: string;
  readonly promptLabel: string;
  readonly promptSubLabel: string;
  readonly icon: string;
  readonly description: string;
  readonly itemIds: readonly KonbiniItemId[];
}

export const KONBINI_ENERGY_BOOST_DURATION_SEC = 30.0;
export const KONBINI_ENERGY_BOOST_MULTIPLIER = 1.18;
export const KONBINI_MAX_STACK_PER_ITEM = 99;
/** PHASE 5-KONBINI3a: 買い物カゴの安全上限（1品あたり最大9個・カゴ合計最大20点） */
export const KONBINI_BASKET_MAX_PER_ITEM = 9;
export const KONBINI_BASKET_MAX_TOTAL_ITEMS = 20;

export const KONBINI_SHOP_ITEMS: readonly KonbiniShopItemDef[] = [
  {
    id: 'salmon_onigiri',
    shelfZoneId: 'food_shelf',
    name: '鮭おにぎり',
    priceYen: 180,
    category: 'food',
    actionLabel: '食べる',
    icon: '🍙',
    description: 'ふっくらご飯と塩鮭の定番おにぎり',
    useMessage: '鮭おにぎりを食べてほっと一息ついた！',
    speedBoostDurationSec: 0,
    speedBoostMultiplier: 1.0,
  },
  {
    id: 'green_tea',
    shelfZoneId: 'cooler',
    name: '緑茶 500ml',
    priceYen: 150,
    category: 'drink',
    actionLabel: '飲む',
    icon: '🍵',
    description: 'すっきり飲みやすい国産茶葉の緑茶',
    useMessage: '冷たい緑茶でのどを潤した！',
    speedBoostDurationSec: 0,
    speedBoostMultiplier: 1.0,
  },
  {
    id: 'fresh_coffee',
    shelfZoneId: 'hot_coffee',
    name: '淹れたてコーヒー',
    priceYen: 200,
    category: 'drink',
    actionLabel: '飲む',
    icon: '☕',
    description: 'レジ横マシンで淹れた香り高い一杯',
    useMessage: '淹れたてコーヒーの香りでリフレッシュした！',
    speedBoostDurationSec: 0,
    speedBoostMultiplier: 1.0,
  },
  {
    id: 'karaage_skewer',
    shelfZoneId: 'hot_coffee',
    name: 'からあげ串',
    priceYen: 250,
    category: 'food',
    actionLabel: '食べる',
    icon: '🍗',
    description: '外はカリッとジューシーなホットスナック',
    useMessage: 'アツアツのからあげ串をおいしく食べた！',
    speedBoostDurationSec: 0,
    speedBoostMultiplier: 1.0,
  },
  {
    id: 'energy_drink',
    shelfZoneId: 'cooler',
    name: 'エナジードリンク',
    priceYen: 300,
    category: 'drink',
    actionLabel: '飲む',
    icon: '⚡',
    description: '30秒間だけ徒歩・ダッシュ移動速度が少しアップ（+18%）',
    useMessage: 'エナジードリンクを飲んだ！30秒間、移動速度が少しアップ！',
    speedBoostDurationSec: KONBINI_ENERGY_BOOST_DURATION_SEC,
    speedBoostMultiplier: KONBINI_ENERGY_BOOST_MULTIPLIER,
  },
  {
    id: 'makunouchi_bento',
    shelfZoneId: 'food_shelf',
    name: '幕の内弁当',
    priceYen: 580,
    category: 'food',
    actionLabel: '食べる',
    icon: '🍱',
    description: '焼き魚・玉子焼き・煮物が入った満足弁当',
    useMessage: '幕の内弁当をしっかり食べて元気が出た！',
    speedBoostDurationSec: 0,
    speedBoostMultiplier: 1.0,
  },
] as const;

export const KONBINI_SHELF_ZONES: readonly KonbiniShelfZoneDef[] = [
  {
    id: 'cooler',
    name: '冷蔵ケース',
    promptLabel: '🧺 冷蔵ケースを見る',
    promptSubLabel: '緑茶 500ml・エナジードリンク',
    icon: '🧊',
    description: '冷たいドリンクが並ぶ業務用3ドア冷蔵ケース',
    itemIds: ['green_tea', 'energy_drink'],
  },
  {
    id: 'food_shelf',
    name: '食品棚',
    promptLabel: '🧺 食品棚を見る',
    promptSubLabel: '鮭おにぎり・幕の内弁当',
    icon: '🍱',
    description: 'おにぎりやお弁当が並ぶ中央陳列棚',
    itemIds: ['salmon_onigiri', 'makunouchi_bento'],
  },
  {
    id: 'hot_coffee',
    name: 'ホット＆コーヒー',
    promptLabel: '🧺 ホットコーナーを見る',
    promptSubLabel: '淹れたてコーヒー・からあげ串',
    icon: '☕',
    description: 'レジ横・カウンター付近のコーヒー＆ホットスナック棚',
    itemIds: ['fresh_coffee', 'karaage_skewer'],
  },
] as const;

export const KONBINI_SHOP_ITEM_MAP: ReadonlyMap<KonbiniItemId, KonbiniShopItemDef> =
  new Map(KONBINI_SHOP_ITEMS.map((item) => [item.id, item]));

export const KONBINI_SHELF_ZONE_MAP: ReadonlyMap<
  KonbiniShelfZoneId,
  KonbiniShelfZoneDef
> = new Map(KONBINI_SHELF_ZONES.map((zone) => [zone.id, zone]));

export const VALID_KONBINI_ITEM_IDS: ReadonlySet<string> = new Set(
  KONBINI_SHOP_ITEMS.map((item) => item.id),
);

export function getKonbiniShopItem(itemId: string): KonbiniShopItemDef | null {
  return KONBINI_SHOP_ITEM_MAP.get(itemId as KonbiniItemId) ?? null;
}

export function getKonbiniShelfZone(
  zoneId: string | null | undefined,
): KonbiniShelfZoneDef | null {
  if (!zoneId) return null;
  return KONBINI_SHELF_ZONE_MAP.get(zoneId as KonbiniShelfZoneId) ?? null;
}

export function getKonbiniItemsByShelfZone(
  zoneId: KonbiniShelfZoneId,
): KonbiniShopItemDef[] {
  const zone = KONBINI_SHELF_ZONE_MAP.get(zoneId);
  if (!zone) return [];
  const list: KonbiniShopItemDef[] = [];
  for (let i = 0; i < zone.itemIds.length; i += 1) {
    const item = KONBINI_SHOP_ITEM_MAP.get(zone.itemIds[i]);
    if (item) list.push(item);
  }
  return list;
}
