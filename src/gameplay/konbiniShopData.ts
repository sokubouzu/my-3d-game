/**
 * PHASE 5-KONBINI2: 北通りコンビニ（city2_konbini_north）の商品カタログ定義。
 * - Three.js 依存を持たない純粋 TypeScript データモジュール（Node 22 直接テスト対応）。
 * - ショップ UI・購入精算・アイテム消費・セーブ検証から単一ソースとして参照する。
 */

export type KonbiniItemCategory = 'food' | 'drink';

export type KonbiniItemId =
  | 'salmon_onigiri'
  | 'green_tea'
  | 'fresh_coffee'
  | 'karaage_skewer'
  | 'energy_drink'
  | 'makunouchi_bento';

export interface KonbiniShopItemDef {
  readonly id: KonbiniItemId;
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

export const KONBINI_ENERGY_BOOST_DURATION_SEC = 30.0;
export const KONBINI_ENERGY_BOOST_MULTIPLIER = 1.18;
export const KONBINI_MAX_STACK_PER_ITEM = 99;

export const KONBINI_SHOP_ITEMS: readonly KonbiniShopItemDef[] = [
  {
    id: 'salmon_onigiri',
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

export const KONBINI_SHOP_ITEM_MAP: ReadonlyMap<KonbiniItemId, KonbiniShopItemDef> =
  new Map(KONBINI_SHOP_ITEMS.map((item) => [item.id, item]));

export const VALID_KONBINI_ITEM_IDS: ReadonlySet<string> = new Set(
  KONBINI_SHOP_ITEMS.map((item) => item.id),
);

export function getKonbiniShopItem(itemId: string): KonbiniShopItemDef | null {
  return KONBINI_SHOP_ITEM_MAP.get(itemId as KonbiniItemId) ?? null;
}
