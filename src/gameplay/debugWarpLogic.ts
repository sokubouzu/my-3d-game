/**
 * PHASE 6-ISLAND2a-4: 開発・実機テスト用「エリアワープ」および「URL直行」の純粋 TypeScript リーフモジュール。
 * - Three.js・DOM・scene.ts に一切依存しない（循環参照・TDZ ゼロ、Node --experimental-strip-types 単体テスト直接実行可）。
 * - 通常 URL（クエリパラメータ無し）では parseDebugWarpFromQuery が null を返し、既存挙動を一切変更しない。
 */

export type DebugWarpTargetId =
  | 'city'
  | 'takeshiba'
  | 'island_pier'
  | 'island_fishing'
  | 'island_watercraft'
  | 'island_lighthouse';

export type DebugWarpAreaId = 'city' | 'takeshiba' | 'island';

export type DebugWarpIslandSpot = 'pier' | 'fishing' | 'watercraft' | 'lighthouse';

export interface DebugWarpTargetSpec {
  readonly id: DebugWarpTargetId;
  readonly label: string;
  readonly shortDesc: string;
  readonly area: DebugWarpAreaId;
  readonly spot?: DebugWarpIslandSpot;
}

export const DEBUG_WARP_TARGETS: readonly DebugWarpTargetSpec[] = [
  {
    id: 'city',
    label: 'もとのまち',
    shortDesc: '自宅前・安全スポーン',
    area: 'city',
  },
  {
    id: 'takeshiba',
    label: 'たけしば',
    shortDesc: '竹芝プロムナード・船着き場',
    area: 'takeshiba',
  },
  {
    id: 'island_pier',
    label: 'しま・さんばし',
    shortDesc: 'しおかぜじま桟橋・案内所前',
    area: 'island',
    spot: 'pier',
  },
  {
    id: 'island_fishing',
    label: 'しま・つりぐや',
    shortDesc: 'しおかぜ つりぐや・うみべBBQ前',
    area: 'island',
    spot: 'fishing',
  },
  {
    id: 'island_watercraft',
    label: 'しま・バイクまえ',
    shortDesc: '水上バイク係留ドック前',
    area: 'island',
    spot: 'watercraft',
  },
  {
    id: 'island_lighthouse',
    label: 'しま・とうだい',
    shortDesc: '灯台・双眼鏡デッキ付近',
    area: 'island',
    spot: 'lighthouse',
  },
];

export function findDebugWarpTargetSpec(
  id: DebugWarpTargetId,
): DebugWarpTargetSpec {
  for (let i = 0; i < DEBUG_WARP_TARGETS.length; i += 1) {
    if (DEBUG_WARP_TARGETS[i].id === id) {
      return DEBUG_WARP_TARGETS[i];
    }
  }
  return DEBUG_WARP_TARGETS[0];
}

/**
 * URL クエリ文字列（例: "?area=island&spot=watercraft"）から直行ワープ先を解析する。
 * パラメータ未指定または未知の area の場合は null を返す。
 */
export function parseDebugWarpFromQuery(search: string): DebugWarpTargetId | null {
  const trimmed = search.trim();
  if (!trimmed) return null;
  const query = trimmed.startsWith('?') ? trimmed.slice(1) : trimmed;
  if (!query) return null;

  const params = new URLSearchParams(query);
  const area = (params.get('area') ?? '').trim().toLowerCase();
  if (!area) return null;

  if (area === 'city') return 'city';
  if (area === 'takeshiba') return 'takeshiba';
  if (area === 'island') {
    const spot = (params.get('spot') ?? '').trim().toLowerCase();
    if (spot === 'fishing') return 'island_fishing';
    if (spot === 'watercraft') return 'island_watercraft';
    if (spot === 'lighthouse') return 'island_lighthouse';
    return 'island_pier';
  }
  return null;
}
