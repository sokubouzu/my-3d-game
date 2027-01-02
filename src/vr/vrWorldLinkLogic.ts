/**
 * PR #10B (UPGRADE-ZF8B-REAL-WORLD-LINK):
 * 現実の街＆自宅TV双方向連動 純粋ロジックリーフモジュール。
 * - Three.js・DOM への実行時依存ゼロ（循環参照・TDZ 完全ゼロ、Node --experimental-strip-types 対応）。
 * - 依存方向: vrWorldLinkLogic.ts -> vrCombatLogic.ts -> vrTypes.ts（非巡回 DAG）。
 * - VR 戦闘アクションを現実の街へ一切漏らさず、ニュース・噂会話・スーツ解放受け口（worldUnlockedIds）・円取引判定のみを提供する。
 */

import {
  computeGlobalDiverPopulation,
  computeOverallVrSuitTier,
  evaluateVrSuitItemUnlock,
  getVrSuitItemDef,
} from './vrCombatLogic.ts';
import type {
  VrDiverRank,
  VrSuitItemId,
  VrSuitTier,
  ZeroFrontierStatusSnapshot,
} from './vrTypes.ts';
import type { DialogueEntry } from '../data/npcDialogues.ts';

// =============================================================================
// 1. 共通定数：隠れブローカー販売カタログ＆無料裏話ヒント
// =============================================================================

export interface VrHiddenBrokerOfferSpec {
  readonly itemId: VrSuitItemId;
  readonly nameJa: string;
  readonly codeName: string;
  readonly tierLabelJa: string;
  readonly slotLabelJa: string;
  readonly priceYen: number;
  readonly pitchJa: string;
}

export const VR_HIDDEN_BROKER_OFFERS: readonly VrHiddenBrokerOfferSpec[] = [
  {
    itemId: 'head_dual_blade',
    nameJa: 'デュアル・ブレードアンテナ',
    codeName: 'DUAL BLADE',
    tierLabelJa: 'ELITE',
    slotLabelJa: '頭部パーツ',
    priceYen: 18_000,
    pitchJa: '左右へ鋭く伸びる双角アンテナ。本来 RANK D ＆ ZC が必要だが、現物なら今すぐ手に入る。',
  },
  {
    itemId: 'back_holo_wings',
    nameJa: 'ツイン・ホロエナジーウィング',
    codeName: 'HOLO WINGS',
    tierLabelJa: 'ELITE',
    slotLabelJa: '背面パーツ',
    priceYen: 48_000,
    pitchJa: 'RANK C クラスの光のブレード翼。Z-カード売却で貯めた円を使うなら最高の先行投資だぜ。',
  },
] as const;

export interface VrHiddenBrokerFreeTip {
  readonly id: string;
  readonly titleJa: string;
  readonly bodyJa: string;
}

export const VR_HIDDEN_BROKER_FREE_TIPS: readonly VrHiddenBrokerFreeTip[] = [
  {
    id: 'tip_monolith_cover',
    titleJa: '裏話①：モノリスで狙撃線を切れ',
    bodyJa:
      '電脳竹芝の狙撃レーザーは赤い予告線が見えたら電脳ビル裏（モノリス陰）へ滑り込め。遮蔽物を挟むと安全に反転のチャンスを作れるぜ。',
  },
  {
    id: 'tip_relay_priority',
    titleJa: '裏話②：データリレー2基を先に壊せ',
    bodyJa:
      '過電流 ATLAS-01 はデータリレーが生きている間バリアが硬い。先に 2 基を潰せば与ダメージが一気に跳ね上がるのが上位勢の常識だ。',
  },
  {
    id: 'tip_blaze_0300',
    titleJa: '裏話③：#2 BLAZE の 03:00 を破るコツ',
    bodyJa:
      'あいつ（ミナト・アカリ）の公式タイム 03:00 はブーストパッド連鎖と BREAK 中の必殺集中で削り切っている。カード枠を火力寄りに組むと届くぜ。',
  },
  {
    id: 'tip_zcard_yen',
    titleJa: '裏話④：Z-カード売却で現実の円を稼げ',
    bodyJa:
      'VR で拾った暗号化ドロップを発行して余剰カードを現実で売却すると、まとまった円になる。街の買い物にも俺のレアパーツにも使えるぜ。',
  },
] as const;

// =============================================================================
// 2. 自宅 TV『ZERO FRONTIER WORLD NEWS』放送生成
// =============================================================================

export interface ZeroFrontierTvScene {
  readonly id: string;
  readonly cutLabel: string;
  readonly cornerBadge: string;
  readonly speakerLabel: string;
  readonly headline: string;
  readonly bodyText: string;
  readonly telop: string;
  readonly locationTag: string;
  readonly visualMode: 'world_news' | 'takeshiba_sightings';
}

export interface ZeroFrontierTvBroadcast {
  readonly channelLabel: string;
  readonly programTitle: string;
  readonly badgeLabel: string;
  readonly headline: string;
  readonly bodyText: string;
  readonly populationHeaderJa: string;
  readonly populationHighlightJa: string;
  readonly rankLabelJa: string;
  readonly suitTierLabelJa: string;
  readonly telop: string;
  readonly sightingHints: readonly string[];
  readonly scenes: readonly ZeroFrontierTvScene[];
}

function formatDiverRankLabel(rank: VrDiverRank): string {
  switch (rank) {
    case 'UNRANKED':
      return 'UNRANKED';
    case 'RANK_E':
      return 'RANK E';
    case 'RANK_D':
      return 'RANK D';
    case 'RANK_C':
      return 'RANK C';
    case 'RANK_B':
      return 'RANK B';
    case 'RANK_A':
      return 'RANK A';
    case 'RANK_S':
      return 'RANK S';
  }
}

function formatSuitTierLabel(tier: VrSuitTier): string {
  switch (tier) {
    case 'standard':
      return 'STANDARD';
    case 'pro':
      return 'PRO';
    case 'elite':
      return 'ELITE';
    case 'icon':
      return 'ICON';
  }
}

function formatPopulationManHighlight(totalDivers: number): string {
  const man = Math.floor(Math.max(10_000_000, totalDivers) / 10_000);
  return `${man.toLocaleString('en-US')}万人突破`;
}

export type TvBroadcastSnapshotInput = Pick<
  ZeroFrontierStatusSnapshot,
  'diverProfile' | 'save' | 'suitCustom' | 'worldLink'
>;

export function buildZeroFrontierTvBroadcast(
  snapshot: TvBroadcastSnapshotInput,
): ZeroFrontierTvBroadcast {
  const { diverProfile, save, suitCustom, worldLink } = snapshot;
  const pop = computeGlobalDiverPopulation(diverProfile, save.totalDives);
  const populationHighlightJa = formatPopulationManHighlight(pop.totalDivers);
  const rankLabelJa = formatDiverRankLabel(diverProfile.diverRank);
  const suitTier = computeOverallVrSuitTier(suitCustom);
  const suitTierLabelJa = formatSuitTierLabel(suitTier);

  const hasAtlasClear = diverProfile.atlasClearCount > 0;
  const isRankCHigh =
    diverProfile.diverRank === 'RANK_C' ||
    diverProfile.diverRank === 'RANK_B' ||
    diverProfile.diverRank === 'RANK_A' ||
    diverProfile.diverRank === 'RANK_S';

  let badgeLabel = 'WORLD LIVE';
  let headline: string;
  let bodyText: string;

  if (suitTier === 'icon') {
    badgeLabel = 'ICON SPECIAL';
    headline = `【伝説級速報】ICON スーツ装備のダイバーが ${populationHighlightJa} の頂点へ！`;
    bodyText = `世界登録ダイバー ${pop.totalDivers.toLocaleString('en-US')}人（本日 +${pop.dailyNewDivers.toLocaleString('en-US')}人）が熱狂する ZERO FRONTIER リーグ！最高峰 ICON クラスのスーツを纏った最新映像に、竹芝アリーナ前でも歓声が上がっています。`;
  } else if (diverProfile.beatBlazeRecord) {
    badgeLabel = 'BREAKING NEWS';
    headline = `【快挙】世界 #2 BLAZE の電脳竹芝 03:00 記録をついに更新！`;
    bodyText = `登録人口 ${populationHighlightJa} のメジャーリーグに激震！高速機動の女王・ミナト・アカリ（BLAZE）の公式記録を突破した竹芝の新星ダイバーに、世界中のスポンサーとファンから注目が集まっています。`;
  } else if (isRankCHigh) {
    badgeLabel = 'LEAGUE NEWS';
    headline = `【注目】${rankLabelJa} 昇格！竹芝発のライジングスターが上位戦線へ`;
    bodyText = `世界登録ダイバーは ${populationHighlightJa} を記録中。電脳竹芝ベイサイドの本戦を制した ${rankLabelJa} ダイバーの活躍で、今日の竹芝ベイサイドはお祝いムードに包まれています。`;
  } else if (diverProfile.diverRank === 'RANK_D' || hasAtlasClear) {
    badgeLabel = 'HOT TOPIC';
    headline = `【速報】重装甲機 ATLAS-01 鎮圧成功！${rankLabelJa} ダイバー誕生`;
    bodyText = `世界 ${populationHighlightJa} が競う ZERO FRONTIER で、旧エネルギー研究所の最深部ボス ATLAS-01 の撃破が報告されました！次なる舞台は公開リーグ本戦『電脳竹芝ベイサイド』です。`;
  } else if (diverProfile.diverRank === 'RANK_E') {
    badgeLabel = 'WORLD NEWS';
    headline = `【特集】${populationHighlightJa} の頂点を目指す新人ダイバーが続々参戦！`;
    bodyText = `竹芝ベイサイドの ZERO FRONTIER ARENA では、新たに ${rankLabelJa} へ登録された有望なダイバーたちが熱い模擬戦に挑戦中。まずは ATLAS-01 撃破と RANK D 昇格が目標です。`;
  } else {
    badgeLabel = 'WORLD NEWS';
    headline = `【世界熱狂】ZERO FRONTIER 登録人口 ${populationHighlightJa}！`;
    bodyText = `竹芝の海沿いにそびえる『ZERO FRONTIER ARENA』から生中継！本日も +${pop.dailyNewDivers.toLocaleString('en-US')}人 が新規エントリー。まずはアリーナ受付から練習室や第1章へダイブしてみよう！`;
  }

  const blazeHint = worldLink.claimedBlazeShoulder
    ? '目撃情報：竹芝海沿いテラスで #2 BLAZE（ミナト・アカリ）が次の王者候補を応援中！'
    : worldLink.claimedBlazeColor
      ? '目撃情報：竹芝海沿いテラスの #2 BLAZE が、RANK D 達成または記録更新で予備の肩装甲を譲ると噂！'
      : '目撃情報：竹芝海沿いテラスに #2 BLAZE の姿！話しかけると特別な予備カラーがもらえるかも？';

  const crowHint =
    worldLink.brokerPurchasedIds.length >= VR_HIDDEN_BROKER_OFFERS.length
      ? '目撃情報：アリーナ裏通りの鑑定士クロウは、無料の世界ランカー攻略ヒントも語ってくれるらしい。'
      : '目撃情報：アリーナ裏通りで謎の Z-カード鑑定士『クロウ』が目撃される（円で希少スーツパーツ先行解放＆無料攻略ヒント）。';

  const sightingHints: readonly string[] = [blazeHint, crowHint];

  const telop = `【世界人口 ${populationHighlightJa}／本日 +${pop.dailyNewDivers.toLocaleString('en-US')}】 ★ ${blazeHint} ★ ${crowHint} ★ `;

  const scenes: readonly ZeroFrontierTvScene[] = [
    {
      id: 'zf_world_headline',
      cutLabel: 'カット 1 / 2',
      cornerBadge: 'ワールド リーグ 速報',
      speakerLabel: 'ZFスポーツキャスター・アオイ',
      headline,
      bodyText,
      telop,
      locationTag: 'ZERO FRONTIER GLOBAL STUDIO',
      visualMode: 'world_news',
    },
    {
      id: 'zf_takeshiba_sightings',
      cutLabel: 'カット 2 / 2',
      cornerBadge: '竹芝 目撃情報',
      speakerLabel: '竹芝フィールドレポーター',
      headline: '現実の竹芝で特別ダイバー＆隠れ鑑定士を目撃！',
      bodyText: `${blazeHint} さらに ${crowHint} 現実の街で見つけた限定スーツは、次回の VR ダイブ時にロビー格納庫で即装備できます！`,
      telop,
      locationTag: '竹芝ベイサイド // ARENA 裏通り',
      visualMode: 'takeshiba_sightings',
    },
  ];

  return {
    channelLabel: 'ZF-CH',
    programTitle: 'ZERO FRONTIER WORLD NEWS',
    badgeLabel,
    headline,
    bodyText,
    populationHeaderJa: pop.formattedHeaderJa,
    populationHighlightJa,
    rankLabelJa,
    suitTierLabelJa,
    telop,
    sightingHints,
    scenes,
  };
}

// =============================================================================
// 3. 竹芝の街 NPC ランク別噂・歓声セリフ
// =============================================================================

export type TakeshibaNpcVrTierKey =
  | 'UNRANKED'
  | 'RANK_E'
  | 'RANK_D'
  | 'RANK_C'
  | 'BLAZE_BEATEN';

export interface TakeshibaNpcVrLine {
  readonly tierKey: TakeshibaNpcVrTierKey;
  readonly speakerTagJa: string;
  readonly text: string;
  readonly followUpText: string;
}

const TAKESHIBA_VR_LINES_BY_TIER: Readonly<
  Record<TakeshibaNpcVrTierKey, readonly Omit<TakeshibaNpcVrLine, 'tierKey'>[]>
> = {
  UNRANKED: [
    {
      speakerTagJa: 'アリーナの うわさ',
      text: 'ねぇねぇ、東側の『VRアリーナ』みた？ せかいで 1,000まんにん いじょう が あそんでる『ZERO FRONTIER』の ほんきょち なんだって！',
      followUpText:
        'うみぞいテラスに 有名ダイバーの オフすがた が いたって うわさも きいたよ！',
    },
    {
      speakerTagJa: 'うみべの ニュースばなし',
      text: 'テレビで #2 BLAZE の こうそくバトルを みたよ！ あんなふうに そらを かける スーツ、いつか みてみたいな。',
      followUpText: 'アリーナの うらどおりには ふしぎな かんていし が いるらしいよ？',
    },
  ],
  RANK_E: [
    {
      speakerTagJa: 'しんじん ダイバーへの おうえん',
      text: 'あっ、きみ『RANK E』の しんじん ダイバーだよね！ すごいなぁ、ぼくも いっしょうけんめい おうえんしてるよ！',
      followUpText: 'つぎの もくひょうは ボスきかい ATLAS-01 の げきは かな？ がんばって！',
    },
    {
      speakerTagJa: 'まちの おうえん',
      text: '竹芝から『RANK E』の とうろくダイバーが でたって きいたよ！ まずは うみぞいの テラスで いきぬきして いってね！',
      followUpText: 'ときどき あの #2 BLAZE も おさんぽ しに くるらしいよ。',
    },
  ],
  RANK_D: [
    {
      speakerTagJa: 'ATLAS-01 げきは の うわさ',
      text: 'うわぁ！ きみが『ATLAS-01』を たおした うわさの『RANK D』ダイバー！？ 本物に あえて うれしいな！',
      followUpText: '電脳竹芝の本戦も、このまま ぶっちぎって きてね！',
    },
    {
      speakerTagJa: 'アリーナまえ の おどろき',
      text: 'おっきな 4ほんあしの ロボ『ATLAS-01』を ちんあつしたんだってね！ 竹芝の みんなが その はなしで もちきりだよ！',
      followUpText:
        '海沿いのテラスにいる #2 BLAZE も、きみの せいちょうを きっと みてくれてるはず！',
    },
  ],
  RANK_C: [
    {
      speakerTagJa: '竹芝の ヒーロー！',
      text: 'きゃーっ！『RANK C』の 竹芝のヒーローだ！ 電脳竹芝ベイサイドの中継、かぞくみんなで みてたよ！',
      followUpText: 'せかい 1,000まんにん の うわてへ、もっともっと かけあがってね！',
    },
    {
      speakerTagJa: 'まちじゅうの かんせい',
      text: 'おいおい、本物の『RANK C』エースダイバーじゃないか！ きみの かつやく、テレビの そくほうにも でてたぜ！',
      followUpText: 'こんどは #2 BLAZE の 03:00 きろく にも ちょうせん してみるのかい？',
    },
  ],
  BLAZE_BEATEN: [
    {
      speakerTagJa: '伝説の チャレンジャー！',
      text: 'うそっ、せかい #2『BLAZE』の きろくを やぶった 竹芝のヒーロー！？ 中継を みて とびあがっちゃったよ！',
      followUpText: 'つぎは せかい #1『ZERO』の せなかが みえてきたね！ サイン ほしいなぁ！',
    },
    {
      speakerTagJa: 'せかいニュースの しゅやく',
      text: 'きみの 03:00 とっぱ の ニュース、いま せかいじゅうで ながれてるぞ！ 竹芝が ほこる さいこうの エースだ！',
      followUpText:
        'うみぞいの ミナト・アカリ（BLAZE）に あいに いったら、きっと よろこぶと おもうよ！',
    },
  ],
};

export function pickTakeshibaNpcVrLine(
  snapshot: Pick<ZeroFrontierStatusSnapshot, 'diverProfile' | 'suitCustom'>,
  seed: number,
): TakeshibaNpcVrLine {
  const profile = snapshot.diverProfile;
  let tierKey: TakeshibaNpcVrTierKey = 'UNRANKED';
  if (profile.beatBlazeRecord) {
    tierKey = 'BLAZE_BEATEN';
  } else if (
    profile.diverRank === 'RANK_C' ||
    profile.diverRank === 'RANK_B' ||
    profile.diverRank === 'RANK_A' ||
    profile.diverRank === 'RANK_S'
  ) {
    tierKey = 'RANK_C';
  } else if (profile.diverRank === 'RANK_D' || profile.atlasClearCount > 0) {
    tierKey = 'RANK_D';
  } else if (profile.diverRank === 'RANK_E') {
    tierKey = 'RANK_E';
  }

  const pool = TAKESHIBA_VR_LINES_BY_TIER[tierKey];
  const safeSeed = Number.isFinite(seed) ? Math.abs(Math.floor(seed)) : 0;
  const picked = pool[safeSeed % pool.length];
  return {
    tierKey,
    speakerTagJa: picked.speakerTagJa,
    text: picked.text,
    followUpText: picked.followUpText,
  };
}

/**
 * 既存の竹芝 NPC 会話カタログ（TAKESHIBA_DIALOGUES）へ自然に追加するランク連動 DialogueEntry 配列を返す。
 */
export function buildTakeshibaVrRankDialogueEntries(
  snapshot: Pick<ZeroFrontierStatusSnapshot, 'diverProfile' | 'suitCustom'>,
  seed: number,
): readonly DialogueEntry[] {
  const line = pickTakeshibaNpcVrLine(snapshot, seed);
  const arenaEntry: DialogueEntry = {
    id: `tk_zf_arena_rank_${line.tierKey}`,
    npcKind: 'citizen',
    category: 'area',
    priority: 96,
    condition: {
      roles: ['vr_spectator_hype', 'vr_spectator_dodge', 'vr_spectator_hologram'],
    },
    pages: [
      { text: line.text },
      { text: line.followUpText },
    ],
  };

  if (line.tierKey === 'UNRANKED') {
    return [arenaEntry];
  }

  const streetEntry: DialogueEntry = {
    id: `tk_zf_street_rank_${line.tierKey}`,
    npcKind: 'citizen',
    category: 'area',
    priority: 91,
    condition: {
      roles: [
        'tourist_family',
        'tourist_stalls',
        'tourist_waterfront',
        'tourist_plaza',
        'tourist_ferris',
        'tourist_aquarium',
        'tourist_seated',
        'staff_takoyaki',
        'staff_crepe',
        'staff_softcream',
        'staff_market',
      ],
    },
    pages: [
      { text: line.text },
      { text: line.followUpText },
    ],
  };

  return [arenaEntry, streetEntry];
}

// =============================================================================
// 4. 竹芝海沿い：オフの『#2 ミナト・アカリ（BLAZE）』段階遭遇＆報酬判定
// =============================================================================

export type OffBlazeEncounterStage =
  | 'first_gift'
  | 'second_gift'
  | 'hint_next_rank'
  | 'all_claimed';

export interface OffBlazeEncounterResult {
  readonly stage: OffBlazeEncounterStage;
  readonly speakerNameJa: string;
  readonly badgeJa: string;
  readonly dialogueLines: readonly string[];
  readonly grantItemId: VrSuitItemId | null;
  readonly grantItemNameJa: string | null;
  readonly buttonLabelJa: string | null;
  readonly colorUnlocked: boolean;
  readonly shoulderUnlocked: boolean;
}

export function evaluateOffBlazeEncounter(
  snapshot: Pick<
    ZeroFrontierStatusSnapshot,
    'diverProfile' | 'economy' | 'suitCustom' | 'worldLink'
  >,
): OffBlazeEncounterResult {
  const { diverProfile, suitCustom, worldLink } = snapshot;
  const colorClaimed =
    worldLink.claimedBlazeColor ||
    suitCustom.worldUnlockedIds.includes('blaze_crimson');
  const shoulderClaimed =
    worldLink.claimedBlazeShoulder ||
    suitCustom.worldUnlockedIds.includes('shoulder_blade_fins');

  const isRankDOrHigher =
    diverProfile.diverRank === 'RANK_D' ||
    diverProfile.diverRank === 'RANK_C' ||
    diverProfile.diverRank === 'RANK_B' ||
    diverProfile.diverRank === 'RANK_A' ||
    diverProfile.diverRank === 'RANK_S';
  const meetsSecondGiftCond = isRankDOrHigher || diverProfile.beatBlazeRecord;

  if (!colorClaimed) {
    const def = getVrSuitItemDef('blaze_crimson');
    return {
      stage: 'first_gift',
      speakerNameJa: 'ミナト・アカリ（オフの BLAZE）',
      badgeJa: 'WORLD #2 // FIRST MEET GIFT',
      dialogueLines: [
        '「あっ……もしかして、アリーナで見かけたダイバー？ 海風にあたりながら休憩してたんだ。」',
        '「現実で会うと照れるな…これ、私の予備カラー。使っていいよ！」',
      ],
      grantItemId: 'blaze_crimson',
      grantItemNameJa: def ? def.nameJa : 'ブレイズ・クリムゾン',
      buttonLabelJa: '🎁 予備カラーを受け取って解放！（無料）',
      colorUnlocked: false,
      shoulderUnlocked: shoulderClaimed,
    };
  }

  if (meetsSecondGiftCond && !shoulderClaimed) {
    const def = getVrSuitItemDef('shoulder_blade_fins');
    return {
      stage: 'second_gift',
      speakerNameJa: 'ミナト・アカリ（オフの BLAZE）',
      badgeJa: 'WORLD #2 // RANK D+ BONUS',
      dialogueLines: [
        diverProfile.beatBlazeRecord
          ? '「私の電脳竹芝 03:00 記録を破るなんて、正直ビックリしたよ！ 最高のライバルだね。」'
          : '「RANK D 到達おめでとう！ あの ATLAS-01 を鎮圧するなんて、噂通りの実力だね。」',
        '「お祝いに、私の予備の『ブレード・フィン肩装甲』も譲るよ。VR の格納庫で装備してみて！」',
      ],
      grantItemId: 'shoulder_blade_fins',
      grantItemNameJa: def ? def.nameJa : 'ブレード・フィン肩装甲',
      buttonLabelJa: '🎁 ブレード・フィン肩装甲を受け取る！（無料）',
      colorUnlocked: true,
      shoulderUnlocked: false,
    };
  }

  if (!meetsSecondGiftCond) {
    return {
      stage: 'hint_next_rank',
      speakerNameJa: 'ミナト・アカリ（オフの BLAZE）',
      badgeJa: 'WORLD #2 // NEXT GOAL',
      dialogueLines: [
        '「予備カラーのブレイズ・クリムゾン、似合ってる？ 次は RANK D 昇格（ATLAS-01 撃破）か、私の電脳竹芝 03:00 記録に挑戦してみて！」',
        '「達成してまたここに会いに来たら、とっておきの肩装甲をプレゼントするよ！」',
      ],
      grantItemId: null,
      grantItemNameJa: null,
      buttonLabelJa: null,
      colorUnlocked: true,
      shoulderUnlocked: shoulderClaimed,
    };
  }

  return {
    stage: 'all_claimed',
    speakerNameJa: 'ミナト・アカリ（オフの BLAZE）',
    badgeJa: 'WORLD #2 // RIVAL CHEER',
    dialogueLines: [
      '「両方ともバッチリ使いこなしてるね！ でも、世界 #1 の『ZERO（カミシロ・レン）』はまだ遥か先にいるよ。」',
      '「1,000万人を超えるダイバーの頂点へ……私も負けないから、電脳竹芝でまた競おう！」',
    ],
    grantItemId: null,
    grantItemNameJa: null,
    buttonLabelJa: null,
    colorUnlocked: true,
    shoulderUnlocked: true,
  };
}

// =============================================================================
// 5. アリーナ裏手：隠れ Z-カードブローカー『鑑定士クロウ』円取引判定
// =============================================================================

export type HiddenBrokerOfferBlockReason =
  | 'ok'
  | 'already_unlocked'
  | 'insufficient_yen';

export interface HiddenBrokerOfferItemStatus {
  readonly itemId: VrSuitItemId;
  readonly nameJa: string;
  readonly codeName: string;
  readonly tierLabelJa: string;
  readonly slotLabelJa: string;
  readonly priceYen: number;
  readonly pitchJa: string;
  readonly alreadyUnlocked: boolean;
  readonly canPurchase: boolean;
  readonly missingYen: number;
  readonly blockReason: HiddenBrokerOfferBlockReason;
}

export interface HiddenBrokerOfferEvaluation {
  readonly speakerNameJa: string;
  readonly badgeJa: string;
  readonly greetingJa: string;
  readonly playerYen: number;
  readonly offers: readonly HiddenBrokerOfferItemStatus[];
  readonly freeTips: readonly VrHiddenBrokerFreeTip[];
}

export function evaluateHiddenBrokerOffer(
  snapshot: Pick<
    ZeroFrontierStatusSnapshot,
    'diverProfile' | 'economy' | 'suitCustom' | 'worldLink'
  >,
  playerYen: number,
): HiddenBrokerOfferEvaluation {
  const safeYen =
    typeof playerYen === 'number' && Number.isFinite(playerYen) && playerYen > 0
      ? Math.floor(playerYen)
      : 0;

  const offers: HiddenBrokerOfferItemStatus[] = VR_HIDDEN_BROKER_OFFERS.map(
    (spec) => {
      const unlockStatus = evaluateVrSuitItemUnlock({
        itemId: spec.itemId,
        profile: snapshot.diverProfile,
        economy: snapshot.economy,
        suitCustom: snapshot.suitCustom,
      });
      const alreadyUnlocked =
        unlockStatus.unlocked ||
        snapshot.worldLink.brokerPurchasedIds.includes(spec.itemId);

      if (alreadyUnlocked) {
        return {
          itemId: spec.itemId,
          nameJa: spec.nameJa,
          codeName: spec.codeName,
          tierLabelJa: spec.tierLabelJa,
          slotLabelJa: spec.slotLabelJa,
          priceYen: spec.priceYen,
          pitchJa: spec.pitchJa,
          alreadyUnlocked: true,
          canPurchase: false,
          missingYen: 0,
          blockReason: 'already_unlocked',
        };
      }

      if (safeYen < spec.priceYen) {
        return {
          itemId: spec.itemId,
          nameJa: spec.nameJa,
          codeName: spec.codeName,
          tierLabelJa: spec.tierLabelJa,
          slotLabelJa: spec.slotLabelJa,
          priceYen: spec.priceYen,
          pitchJa: spec.pitchJa,
          alreadyUnlocked: false,
          canPurchase: false,
          missingYen: spec.priceYen - safeYen,
          blockReason: 'insufficient_yen',
        };
      }

      return {
        itemId: spec.itemId,
        nameJa: spec.nameJa,
        codeName: spec.codeName,
        tierLabelJa: spec.tierLabelJa,
        slotLabelJa: spec.slotLabelJa,
        priceYen: spec.priceYen,
        pitchJa: spec.pitchJa,
        alreadyUnlocked: false,
        canPurchase: true,
        missingYen: 0,
        blockReason: 'ok',
      };
    },
  );

  const allSoldOut = offers.every((o) => o.alreadyUnlocked);

  return {
    speakerNameJa: '鑑定士クロウ',
    badgeJa: 'HIDDEN Z-CARD BROKER',
    greetingJa: allSoldOut
      ? '「俺の隠し在庫はもう全部あんたのものだ。あとは無料の世界ランカー裏話でも聞いていきな。」'
      : '「……いい目をしてるな。ここはアリーナ裏の秘密の窓口だ。現実の円があるなら希少パーツを先行解放してやろう。裏話だけならタダだぜ。」',
    playerYen: safeYen,
    offers,
    freeTips: VR_HIDDEN_BROKER_FREE_TIPS,
  };
}
