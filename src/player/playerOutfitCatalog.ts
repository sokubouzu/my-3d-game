import type { PlayerOutfitId } from '../systems/saveSystem';

export type PlayerOutfitEyewearKind = 'none' | 'glasses' | 'sunglasses';

export interface PlayerOutfitDef {
  readonly id: PlayerOutfitId;
  readonly name: string;
  readonly subtitle: string;
  readonly styleBadge: string;
  readonly swatchPrimary: string;
  readonly swatchSecondary: string;
  readonly recolorEnabled: boolean;
  readonly topHex: number;
  readonly bottomHex: number;
  readonly shoesHex: number;
  readonly capHex: number;
  readonly packHex: number;
  readonly eyewear: PlayerOutfitEyewearKind;
  readonly scarfHex: number | null;
}

/**
 * HOME-12: 自宅2Fクローゼット着替えカタログ（6パターン）。
 * - `default` は元の `player.glb` テクスチャ＋アクセサリー非表示へ完全復元。
 * - カラー切替は既存 `Boy01_Body_MAT1` シェーダユニフォームで完結し追加 VRAM 0 MB。
 * - メガネ／サングラス／マフラーは共有軽量メッシュの visible 切替のみで制御。
 */
export const PLAYER_OUTFIT_CATALOG: readonly PlayerOutfitDef[] = [
  {
    id: 'default',
    name: 'スタンダード',
    subtitle: 'いつものパーカー＆スニーカー（標準服）',
    styleBadge: '標準',
    swatchPrimary: '#4b5563',
    swatchSecondary: '#dc2626',
    recolorEnabled: false,
    topHex: 0x4b5563,
    bottomHex: 0x2a2e35,
    shoesHex: 0xd1d5db,
    capHex: 0xdc2626,
    packHex: 0x283d62,
    eyewear: 'none',
    scarfHex: null,
  },
  {
    id: 'urban_navy',
    name: 'アーバンネイビー',
    subtitle: 'ネイビーパーカー＆チノパン・知的なメガネ',
    styleBadge: 'メガネ',
    swatchPrimary: '#274060',
    swatchSecondary: '#b59e7d',
    recolorEnabled: true,
    topHex: 0x274060,
    bottomHex: 0xb59e7d,
    shoesHex: 0xe5e7eb,
    capHex: 0x1e293b,
    packHex: 0x3b2f2f,
    eyewear: 'glasses',
    scarfHex: null,
  },
  {
    id: 'street_crimson',
    name: 'ストリートレッド',
    subtitle: 'クリムゾンパーカー＆黒パンツ・サングラス',
    styleBadge: 'サングラス',
    swatchPrimary: '#b92b27',
    swatchSecondary: '#2a2e35',
    recolorEnabled: true,
    topHex: 0xb92b27,
    bottomHex: 0x2a2e35,
    shoesHex: 0xe2e8f0,
    capHex: 0x1c1f26,
    packHex: 0x27272a,
    eyewear: 'sunglasses',
    scarfHex: null,
  },
  {
    id: 'resort_white',
    name: 'クリーンホワイト',
    subtitle: 'オフホワイト＆デニムの爽やかカジュアル',
    styleBadge: 'クリーン',
    swatchPrimary: '#e8e4dc',
    swatchSecondary: '#3b5f8c',
    recolorEnabled: true,
    topHex: 0xe8e4dc,
    bottomHex: 0x3b5f8c,
    shoesHex: 0x24354c,
    capHex: 0xc2a987,
    packHex: 0x8c6b48,
    eyewear: 'none',
    scarfHex: null,
  },
  {
    id: 'forest_outdoor',
    name: 'フォレストカーキ',
    subtitle: 'オリーブジャケット＆暖色マフラー',
    styleBadge: 'マフラー',
    swatchPrimary: '#4d6644',
    swatchSecondary: '#b45309',
    recolorEnabled: true,
    topHex: 0x4d6644,
    bottomHex: 0x5c4738,
    shoesHex: 0xd9d2c5,
    capHex: 0x2d422d,
    packHex: 0xb07d38,
    eyewear: 'none',
    scarfHex: 0xb45309,
  },
  {
    id: 'midnight_mode',
    name: 'ミッドナイトモード',
    subtitle: '都会派モノトーン＆サングラス・マフラー',
    styleBadge: 'フルカスタム',
    swatchPrimary: '#1f232b',
    swatchSecondary: '#64748b',
    recolorEnabled: true,
    topHex: 0x1f232b,
    bottomHex: 0x374151,
    shoesHex: 0xcbd5e1,
    capHex: 0x181b20,
    packHex: 0x1e293b,
    eyewear: 'sunglasses',
    scarfHex: 0x64748b,
  },
];

export function getPlayerOutfitDef(id: PlayerOutfitId): PlayerOutfitDef {
  for (let i = 0; i < PLAYER_OUTFIT_CATALOG.length; i += 1) {
    if (PLAYER_OUTFIT_CATALOG[i].id === id) {
      return PLAYER_OUTFIT_CATALOG[i];
    }
  }
  return PLAYER_OUTFIT_CATALOG[0];
}
