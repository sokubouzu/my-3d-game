import type { DialogueEntry } from './npcDialogues';
import {
  findKuroshioClueById,
  findKuroshioClueByNpcRole,
  type KuroshioStage,
} from '../gameplay/kuroshioMysteryLogic';

/**
 * FIX-ISLAND1a: しおかぜじま専用ひらがな会話カタログ。
 * - 案内係員 1 名（見どころ・帰り船・無料帰還救済・夕方/夜の灯台案内）
 * - 観光客 5 名（ビーチ・沖合ホオジロザメ・富士山＆灯台・海賊の入り江＆宝箱・桟橋＆海賊船）
 * - 時間帯（朝/昼/夕方/夜）バリエーションと共通フォールバックを備え、どの状態でも自然に会話できる。
 */
export const ISLAND_DIALOGUES: readonly DialogueEntry[] = [
  // =========================================================================
  // 1. しまの あんないがかり（3 パターン）
  // =========================================================================
  {
    id: 'isl_guide_welcome',
    npcKind: 'citizen',
    category: 'area',
    priority: 95,
    condition: { roles: ['island_guide'] },
    pages: [
      {
        text: 'しおかぜじま へ ようこそ！ ここは あおい うみ と しろい すなはま が じまん の しま だよ。なに が きになるかな？',
        choices: [
          {
            id: 'isl_guide_spots',
            label: '🏝️ おすすめ の ばしょ は？',
            nextPages: [
              {
                text: 'きた の たかだい の「しおかぜ とうだい」からは 大きな ふじさん が みえるよ！',
              },
              {
                text: 'ひがし の「かいぞくの いりえ」には いわ の もん の おく に ひみつ の たからばこ が あるんだって！',
              },
            ],
          },
          {
            id: 'isl_guide_return',
            label: '🚢 かえり の ふね に のりたい',
            nextPages: [
              {
                text: 'すぐ まえ の まどぐち で「たけしば ゆき きっぷ」が かえるよ！ おかね が たりない とき でも むりょう きっぷ を わたす から あんしん してね。',
              },
              {
                text: 'きっぷ を もったら、さんばし の さき に とまっている おおきな かいぞくせん へ むかってね！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'isl_guide_map_tip',
    npcKind: 'citizen',
    category: 'area',
    priority: 90,
    condition: { roles: ['island_guide'] },
    pages: [
      {
        text: 'たてもの の よこ に ある「しおかぜじま マップ」の かんばん を みたかな？ しま の みち が ひとめ で わかるよ！',
      },
      {
        text: 'やしの こみち を まっすぐ すすむと とうだい の いしだん と、かいぞくの いりえ へ の わかれみち に でるよ。',
      },
    ],
  },
  {
    id: 'isl_guide_evening',
    npcKind: 'citizen',
    category: 'time',
    priority: 96,
    condition: { roles: ['island_guide'], timeOfDay: ['sunset', 'night'] },
    pages: [
      {
        text: 'こんばんは！ ゆうぐれ や よる に なると、しま の ランタン と とうだい の ひかり が ぐるぐる まわって とっても きれい だよ！',
      },
      {
        text: 'かえりたく なったら、いつでも この あんないじょ の まどぐち で きっぷ を うけとってね。',
      },
    ],
  },

  // =========================================================================
  // 2. うみあそび の おねえさん（しろすな ビーチ）
  // =========================================================================
  {
    id: 'isl_beach_a_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 90,
    condition: { roles: ['island_tourist_beach_a'] },
    pages: [
      {
        text: 'わぁ、すな が サラサラ で まっしろ！ うみ の いろ も エメラルド みたいに キラキラ してるよ。',
      },
      {
        text: 'パラソル の した で ビーチボール や イス を ながめてる だけ で わくわく しちゃうね！',
      },
    ],
  },
  {
    id: 'isl_beach_a_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['island_tourist_beach_a'] },
    pages: [
      {
        text: 'なみおと が ざざーん って きもちいい ね。きみ も しおかぜ を たくさん あびて いってね！',
      },
    ],
  },

  // =========================================================================
  // 3. しゃしん を とる おにいさん（ビーチの しゃしんか・サメ情報）
  // =========================================================================
  {
    id: 'isl_beach_b_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 92,
    condition: { roles: ['island_tourist_beach_b'] },
    pages: [
      {
        text: 'おーっ、ひがし の おき の ほう を みてごらん！ ときどき おおきな ホオジロザメ が ゆっくり およいでる んだ！',
      },
      {
        text: 'すなはま から なら あんぜん に みられる から、いい しゃしん が とれそう だぞ。',
      },
    ],
  },
  {
    id: 'isl_beach_b_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['island_tourist_beach_b'] },
    pages: [
      {
        text: 'あおい うみ と ヤシ の き と しろい パラソル…… どこ を とっても えはがき みたい だね！',
      },
    ],
  },

  // =========================================================================
  // 4. けしき を みる おばあさん（しおかぜ とうだい）
  // =========================================================================
  {
    id: 'isl_lighthouse_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 92,
    condition: { roles: ['island_tourist_lighthouse'] },
    pages: [
      {
        text: 'ほら、とおく の そら を ごらん。おおきな ふじさん が くっきり みえる でしょう？',
      },
      {
        text: 'いしだん を のぼって きた かい が あったねぇ。ここ の かぜ は とっても すずしい よ。',
      },
    ],
  },
  {
    id: 'isl_lighthouse_night',
    npcKind: 'citizen',
    category: 'time',
    priority: 95,
    condition: { roles: ['island_tourist_lighthouse'], timeOfDay: ['sunset', 'night'] },
    pages: [
      {
        text: 'とうだい の ひかり が うみ の うえ を ぐるーっ と てらして、ふね が みち を まちがえない ように まもって くれている んだよ。',
      },
    ],
  },
  {
    id: 'isl_lighthouse_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 85,
    condition: { roles: ['island_tourist_lighthouse'] },
    pages: [
      {
        text: 'この たかだい から みおろす しろすな ビーチ と さんばし も、とっても すてき な けしき だねぇ。',
      },
    ],
  },

  // =========================================================================
  // 5. たんけんちゅう の おにいさん（やしの こみち・かいぞくの いりえ）
  // =========================================================================
  {
    id: 'isl_trail_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 92,
    condition: { roles: ['island_tourist_trail'] },
    pages: [
      {
        text: 'この さき の 大きな「いわ の もん」を くぐると、ひみつ の「かいぞくの いりえ」だよ！ どっち が きになる？',
        choices: [
          {
            id: 'isl_trail_chest',
            label: '🏴‍☠️ たからばこ を みにいく！',
            nextPages: [
              {
                text: 'いわ の かこい の いちばん おく の いしだい に、きらきら の たからばこ が おいて ある んだ！ まわり の きばこ や たる も ふんいき ばつぐん だぞ！',
              },
            ],
          },
          {
            id: 'isl_trail_palm',
            label: '🌴 やしの こみち が すき！',
            nextPages: [
              {
                text: 'とびいし の こみち を たどる と、うみ の おと と もりの かおり が どっち も たのしめる よね！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'isl_trail_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['island_tourist_trail'] },
    pages: [
      {
        text: 'かいぞくの いりえ の いわ は じめん に しっかり ねっこ を はった みたいな おおきな いわ なんだ。むかし の かいぞく も かくれてた のかな？',
      },
    ],
  },

  // =========================================================================
  // 6. ふね を まつ かんこうきゃく（しおかぜ さんばし）
  // =========================================================================
  {
    id: 'isl_pier_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 92,
    condition: { roles: ['island_tourist_pier'] },
    pages: [
      {
        text: 'もしもし、いま しおかぜじま の さんばし に いるよ！ とまってる かいぞくせん、すごく おおきくて かっこいい の！',
      },
      {
        text: 'たけしば に かえる とき は、まず あんないじょ で かえり の きっぷ を かって から ふね に のる んだって。',
      },
    ],
  },
  {
    id: 'isl_pier_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['island_tourist_pier'] },
    pages: [
      {
        text: 'そら で ウミネコ が くるくる とんでる よ。ここ の さんばし は うみ が ちかくて きもちいい ね！',
      },
    ],
  },

  // =========================================================================
  // 7. 観光客共通（時間帯連動・汎用フォールバック）
  // =========================================================================
  {
    id: 'isl_tour_time_day',
    npcKind: 'citizen',
    category: 'time',
    priority: 82,
    condition: {
      roles: [
        'island_tourist_beach_a',
        'island_tourist_beach_b',
        'island_tourist_lighthouse',
        'island_tourist_trail',
        'island_tourist_pier',
      ],
      timeOfDay: ['morning', 'day'],
    },
    pages: [
      {
        text: 'あおぞら の した の しおかぜじま、とっても ぽかぽか で たんけん びより だね！',
      },
    ],
  },
  // =========================================================================
  // 8. つりぐや の てんちょう（PHASE 6-ISLAND2b: 本格うみづりヒント）
  // =========================================================================
  {
    id: 'isl_fishing_master_welcome',
    npcKind: 'citizen',
    category: 'area',
    priority: 95,
    condition: { roles: ['island_fishing_master'] },
    pages: [
      {
        text: 'いらっしゃい！ しおかぜ つりぐや へ ようこそ！ レンタルざお や ほんかく マイざお、エサ・ルアー を そろえてるぞ。',
        choices: [
          {
            id: 'isl_fish_tip_spot',
            label: '🎣 おすすめ の スポット は？',
            nextPages: [
              {
                text: 'はじめてなら「もくぞう さんばし」！ アジ・サバ・キス が よく つれるぞ。',
              },
              {
                text: 'えんとうなら「しらさな ビーチ」、でんせつの クロマグロ や クエ を ねらうなら「かいぞくの いりえ いわば」だ！',
              },
            ],
          },
          {
            id: 'isl_fish_tip_nabura',
            label: '🌊 ナブラ って なに？',
            nextPages: [
              {
                text: 'うみ が しろく ばしゃばしゃ はねて、ウミネコ が まわる ばしょ が「ナブラ」だ！',
              },
              {
                text: 'そこに メタルジグ を なげこめば「ナブラ ちょくげき！」で ブリ・シイラ・クロマグロ の 大チャンス だぞ！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'isl_fishing_master_night',
    npcKind: 'citizen',
    category: 'time',
    priority: 96,
    condition: { roles: ['island_fishing_master'], timeOfDay: ['sunset', 'night'] },
    pages: [
      {
        text: 'ゆうがた〜よる は ギンピカ の「タチウオ」や「アオリイカ」、あめ の よる には いわば の「クエ」も ねらいめ だぞ！',
      },
      {
        text: 'つった さかな は となりの「うみべBBQキッチン」で やいて たべると、パワーアップ するから ためしてね！',
      },
    ],
  },
  {
    id: 'isl_fishing_master_aquarium',
    npcKind: 'citizen',
    category: 'area',
    priority: 88,
    condition: { roles: ['island_fishing_master'] },
    pages: [
      {
        text: 'つった さかな は「たけしば すいぞくかん」へ おくる こと も できるぞ！ はじめて の しゅるい は +30% ボーナス つき だ！',
      },
    ],
  },

  {
    id: 'isl_tour_time_sunset',
    npcKind: 'citizen',
    category: 'time',
    priority: 88,
    condition: {
      roles: [
        'island_tourist_beach_a',
        'island_tourist_beach_b',
        'island_tourist_lighthouse',
        'island_tourist_trail',
        'island_tourist_pier',
      ],
      timeOfDay: ['sunset'],
    },
    pages: [
      {
        text: 'ゆうやけ が うみ に とけて オレンジいろ に ひかってる よ。そろそろ ランタン に あかり が つくね！',
      },
    ],
  },
  {
    id: 'isl_tour_time_night',
    npcKind: 'citizen',
    category: 'time',
    priority: 89,
    condition: {
      roles: [
        'island_tourist_beach_a',
        'island_tourist_beach_b',
        'island_tourist_lighthouse',
        'island_tourist_trail',
        'island_tourist_pier',
      ],
      timeOfDay: ['night'],
    },
    pages: [
      {
        text: 'よる の しま は とうだい の ひかり と ランタン が あったかく て、ひる と は ちがった わくわく が あるね！',
      },
    ],
  },
  {
    id: 'isl_tour_general_fun',
    npcKind: 'citizen',
    category: 'general',
    priority: 74,
    condition: {
      roles: [
        'island_tourist_beach_a',
        'island_tourist_beach_b',
        'island_tourist_lighthouse',
        'island_tourist_trail',
        'island_tourist_pier',
      ],
    },
    pages: [
      {
        text: 'しおかぜじま は ビーチ も とうだい も かいぞくの いりえ も あって、いちにち じゅう あそべる すてき な しま だよ！',
      },
    ],
  },
];

/** しおかぜじま内での座標に応じたやさしいひらがなエリアラベルを返す */
export function resolveIslandAreaLabel(x: number, z: number): string {
  if (z >= 33.5 && x <= -26.0) {
    return 'しおかぜ さんばし';
  }
  if (x <= -11.0 && z >= 21.0 && z <= 35.0) {
    return 'しまの あんないじょ';
  }
  if (z <= -24.0) {
    return 'しおかぜ とうだい';
  }
  if (x >= 30.0 && z >= -12.0 && z <= 15.0) {
    return 'かいぞくの いりえ';
  }
  if (z >= 22.0) {
    return 'しろすな ビーチ';
  }
  return 'やしの こみち';
}

const ISLAND_TOURIST_ROLES: readonly string[] = [
  'island_tourist_beach_a',
  'island_tourist_beach_b',
  'island_tourist_lighthouse',
  'island_tourist_trail',
  'island_tourist_pier',
];

export interface IslandKuroshioDialogueContext {
  readonly stage: KuroshioStage;
  readonly discoveredClueIds: readonly string[];
}

/**
 * PHASE 6-ISLAND1b / 6-ISLAND3a: 未発見の宝物状況に応じた NPC ヒント台詞（全8種発見後は祝福コメント）と、
 * 島民4名の「黒潮号」歴史証言選択肢を既存カタログへ自然に合流させた会話リストを返す。
 */
export function getIslandDialoguesForTreasureState(
  discoveredIds: readonly string[],
  hintBuilder: (
    npcRole: string,
    discovered: readonly string[],
  ) => { isAllComplete: boolean; targetSpotLabel: string | null; hintText: string },
  kuroshioContext?: IslandKuroshioDialogueContext,
): readonly DialogueEntry[] {
  const guideHint = hintBuilder('island_guide', discoveredIds);
  const guideClue = findKuroshioClueByNpcRole('island_guide');
  const beachClue = findKuroshioClueByNpcRole('island_tourist_beach_b');
  const forestClue = findKuroshioClueByNpcRole('island_tourist_trail');
  const fishingClue = findKuroshioClueByNpcRole('island_fishing_master');
  const bottleClue = findKuroshioClueById('clue_fishing_bottle');
  const showBottleHint =
    kuroshioContext?.stage === 'act3_ready' ||
    kuroshioContext?.stage === 'act4_buoys';
  const isKuroshioCompleted = kuroshioContext?.stage === 'completed';
  const dynamicEntries: DialogueEntry[] = [];

  // PHASE 6-ISLAND3c: 黒潮号ミステリー完結後の全7島民・祝福台詞（宝探し・釣り・帰り船機能は完全維持）
  if (isKuroshioCompleted) {
    const beachAHint = hintBuilder('island_tourist_beach_a', discoveredIds);
    const beachBHint = hintBuilder('island_tourist_beach_b', discoveredIds);
    const trailHint = hintBuilder('island_tourist_trail', discoveredIds);
    const lhHint = hintBuilder('island_tourist_lighthouse', discoveredIds);
    const pierHint = hintBuilder('island_tourist_pier', discoveredIds);

    dynamicEntries.push(
      {
        id: `isl_guide_kuroshio_completed_${discoveredIds.length}`,
        npcKind: 'citizen',
        category: 'area',
        priority: 99,
        condition: { roles: ['island_guide'] },
        pages: [
          {
            text: 'おめでとう！ しおかぜじま の えいゆう さん！ 150ねんまえ の「黒潮号」の しんじつ が しんぶん の ごうがい に なったよ！ これからも しま と たけしば の ふね は「英雄VIPパス」で いつでも むりょう（¥0）だよ！',
            choices: [
              {
                id: 'isl_guide_treasure_hint_done',
                label: guideHint.isAllComplete
                  ? '👑 たから ぜんぶ みつけたよ！'
                  : '💎 たから の ヒント を きく',
                nextPages: [{ text: guideHint.hintText }],
              },
              {
                id: 'isl_guide_spots_done',
                label: '🏝️ しま の じまん の ばしょ は？',
                nextPages: [
                  {
                    text: 'すぐ よこ の「はっけん きねんボード」で 東京ベイ新聞・号外 が いつでも よめるよ！ かいぞくの いりえ の ほうもつこ も かがやいているよ！',
                  },
                ],
              },
              {
                id: 'isl_guide_return_done',
                label: '🚢 たけしば へ かえりたい',
                nextPages: [
                  {
                    text: 'まえ の まどぐち で「英雄VIPパス（¥0）」の きっぷ を うけとって、さんばし の ふね へ のってね！ ぜんたいマップ の らしんばん からも すぐ いけるよ！',
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'isl_fishing_master_kuroshio_completed',
        npcKind: 'citizen',
        category: 'area',
        priority: 99,
        condition: { roles: ['island_fishing_master'] },
        pages: [
          {
            text: 'おおっ、黒潮号 を ときあかした めいたんてい さん！ きみ が『蒼海の羅針盤』を もってる おかげ で、うみ の ナブラ も げんき が よくて おおもの の けはい が すごい ぞ！',
            choices: [
              {
                id: 'isl_fish_tip_spot_done',
                label: '🎣 おすすめ の スポット は？',
                nextPages: [
                  {
                    text: 'ナブラ が たつ タイミング が はやく なってるぞ！ でんせつ の クロマグロ や クエ を ねらう さいこう の チャンス だ！',
                  },
                ],
              },
              {
                id: 'isl_fish_tip_nabura_done',
                label: '🌊 ナブラ って なに？',
                nextPages: [
                  {
                    text: 'うみ が しろく はねて ウミネコ が まわる ばしょ が「ナブラ」だ！ メタルジグ を なげこんで おおもの を つりあげよう！',
                  },
                ],
              },
              ...(fishingClue
                ? [
                    {
                      id: 'kuroshio_clue_fishing',
                      label: '📜 初代灯台守 の おもいで',
                      nextPages: [
                        { text: fishingClue.dialogueLine },
                        {
                          text: '150ねんごし に、あの しょうねん の おもい が きみ に とどいたんだなぁ…… ありがとう！',
                        },
                      ],
                    },
                  ]
                : []),
            ],
          },
        ],
      },
      {
        id: `isl_pier_kuroshio_completed_${discoveredIds.length}`,
        npcKind: 'citizen',
        category: 'area',
        priority: 99,
        condition: { roles: ['island_tourist_pier'] },
        pages: [
          {
            text: 'ねぇねぇ きいて！『東京ベイ新聞』の ごうがい に「しおかぜじま で 150ねんまえ の ひほう はっけん！」って 大きく のってたの！ きみ が みつけた んでしょ？ すごいーっ！',
            choices: [
              {
                id: 'isl_pier_treasure_done',
                label: pierHint.isAllComplete
                  ? '👑 たから ぜんぶ みつけたよ！'
                  : '💎 たから の ヒント を きく',
                nextPages: [{ text: pierHint.hintText }],
              },
            ],
          },
        ],
      },
      {
        id: `isl_beach_a_kuroshio_completed_${discoveredIds.length}`,
        npcKind: 'citizen',
        category: 'area',
        priority: 99,
        condition: { roles: ['island_tourist_beach_a'] },
        pages: [
          {
            text: 'わぁ〜っ！ 黒潮号 は わるい かいぞくせん じゃ なくて、むらびと を すくった やさしい ふね だったんだね！ きみ の おかげ で しま の うみ が もっと キラキラ みえるよ！',
            choices: [
              {
                id: 'isl_beach_a_treasure_done',
                label: beachAHint.isAllComplete
                  ? '👑 たから ぜんぶ みつけたよ！'
                  : '💎 たから の ヒント を きく',
                nextPages: [{ text: beachAHint.hintText }],
              },
            ],
          },
        ],
      },
      {
        id: `isl_beach_b_kuroshio_completed_${discoveredIds.length}`,
        npcKind: 'citizen',
        category: 'area',
        priority: 99,
        condition: { roles: ['island_tourist_beach_b'] },
        pages: [
          {
            text: 'おおーっ、しおかぜじま の えいゆう だ！ ごうがい みたよ！ きんいろ に かがやく とくべつ な すいじょうバイク「クロシオ・ゴールド」も しゃしん に とらせてね！',
            choices: [
              {
                id: 'isl_beach_b_treasure_done',
                label: beachBHint.isAllComplete
                  ? '👑 たから ぜんぶ みつけたよ！'
                  : '💎 たから の ヒント を きく',
                nextPages: [{ text: beachBHint.hintText }],
              },
            ],
          },
        ],
      },
      {
        id: `isl_trail_kuroshio_completed_${discoveredIds.length}`,
        npcKind: 'citizen',
        category: 'area',
        priority: 99,
        condition: { roles: ['island_tourist_trail'] },
        pages: [
          {
            text: 'ほんとう に いりえ の ふういん せきひ が ひらいた んだな！ 嵐→潮目→灯台→誓い の じゅんばん を ときあかした なんて かっこよすぎるぞ！',
            choices: [
              {
                id: 'isl_trail_treasure_done',
                label: trailHint.isAllComplete
                  ? '👑 たから ぜんぶ みつけたよ！'
                  : '💎 たから の ヒント を きく',
                nextPages: [{ text: trailHint.hintText }],
              },
            ],
          },
        ],
      },
      {
        id: `isl_lighthouse_kuroshio_completed_${discoveredIds.length}`,
        npcKind: 'citizen',
        category: 'area',
        priority: 99,
        condition: { roles: ['island_tourist_lighthouse'] },
        pages: [
          {
            text: 'まぁ…… しょだい の とうだいもり さん が 150ねんまえ に たくした ちかい が、ついに きみ の て で とどいたんだねぇ。とうだい の ひかり も、きょう は とくべつ うれしそう に かがやいているよ。',
            choices: [
              {
                id: 'isl_lh_treasure_done',
                label: lhHint.isAllComplete
                  ? '👑 たから ぜんぶ みつけたよ！'
                  : '💎 たから の ヒント を きく',
                nextPages: [{ text: lhHint.hintText }],
              },
            ],
          },
        ],
      },
    );
  }

  // 案内所係員：宝探しヒント・おすすめ・帰り船に加え「150ねんまえ の くろしおごう」選択肢を統合
  dynamicEntries.push({
    id: `isl_guide_welcome_treasure_${discoveredIds.length}`,
    npcKind: 'citizen',
    category: 'area',
    priority: 98,
    condition: { roles: ['island_guide'] },
    pages: [
      {
        text: 'しおかぜじま へ ようこそ！ たからさがし や とうだい の そうがんきょう も たのしいよ。なに が きになるかな？',
        choices: [
          ...(guideClue
            ? [
                {
                  id: 'kuroshio_clue_guide',
                  label: guideClue.choiceLabel,
                  nextPages: [
                    { text: guideClue.dialogueLine },
                    { text: guideClue.dialogueSubLine },
                  ],
                },
              ]
            : []),
          {
            id: 'isl_guide_treasure_hint_choice',
            label: guideHint.isAllComplete
              ? '👑 ぜんぶ みつけたよ！'
              : '💎 たから の ヒント を きく',
            nextPages: [
              {
                text: guideHint.hintText,
              },
            ],
          },
          {
            id: 'isl_guide_spots',
            label: '🏝️ おすすめ の ばしょ は？',
            nextPages: [
              {
                text: 'きた の たかだい の「しおかぜ とうだい」にある そうがんきょう からは ふじさん や サメ が みえるよ！',
              },
              {
                text: 'ひがし の「かいぞくの いりえ」には いわ の もん の おく に でんせつの たからばこ が あるんだって！',
              },
            ],
          },
          {
            id: 'isl_guide_return',
            label: '🚢 かえり の ふね に のりたい',
            nextPages: [
              {
                text: 'すぐ まえ の まどぐち で「たけしば ゆき きっぷ」が かえるよ！ おかね が たりない とき でも むりょう きっぷ を わたす から あんしん してね。',
              },
              {
                text: 'きっぷ を もったら、さんばし の さき に とまっている おおきな かいぞくせん へ むかってね！',
              },
            ],
          },
        ],
      },
    ],
  });

  // ビーチの写真家（サメ＆宝ヒント＋黒潮号証言）
  if (beachClue) {
    const beachHint = hintBuilder('island_tourist_beach_b', discoveredIds);
    dynamicEntries.push({
      id: `isl_beach_b_kuroshio_${discoveredIds.length}`,
      npcKind: 'citizen',
      category: 'area',
      priority: 97,
      condition: { roles: ['island_tourist_beach_b'] },
      pages: [
        {
          text: 'おーっ、ひがし の おき に おおきな ホオジロザメ が およいでるぞ！ しゃしん を とって いたら ふしぎな はなし も きいたんだ。',
          choices: [
            {
              id: 'kuroshio_clue_beach',
              label: beachClue.choiceLabel,
              nextPages: [
                { text: beachClue.dialogueLine },
                { text: beachClue.dialogueSubLine },
              ],
            },
            {
              id: 'isl_beach_b_treasure',
              label: beachHint.isAllComplete
                ? '👑 たから ぜんぶ みつけたよ！'
                : '💎 たから の ヒント を きく',
              nextPages: [{ text: beachHint.hintText }],
            },
          ],
        },
      ],
    });
  }

  // 森・入り江の探検家（入り江＆宝ヒント＋夜の森石碑証言）
  if (forestClue) {
    const trailHint = hintBuilder('island_tourist_trail', discoveredIds);
    dynamicEntries.push({
      id: `isl_trail_kuroshio_${discoveredIds.length}`,
      npcKind: 'citizen',
      category: 'area',
      priority: 97,
      condition: { roles: ['island_tourist_trail'] },
      pages: [
        {
          text: 'やしの もり や かいぞく の いりえ を たんけんちゅう なんだ！ きみ は なに が きになる？',
          choices: [
            {
              id: 'kuroshio_clue_forest',
              label: forestClue.choiceLabel,
              nextPages: [
                { text: forestClue.dialogueLine },
                { text: forestClue.dialogueSubLine },
              ],
            },
            {
              id: 'isl_trail_treasure',
              label: trailHint.isAllComplete
                ? '👑 たから ぜんぶ みつけたよ！'
                : '💎 たから の ヒント を きく',
              nextPages: [{ text: trailHint.hintText }],
            },
          ],
        },
      ],
    });
  }

  // つりぐや店長（釣りスポット・ナブラ案内＋初代灯台守の北西300°証言＋第3幕封印ボトルヒント）
  if (fishingClue) {
    dynamicEntries.push({
      id: `isl_fishing_master_kuroshio_${showBottleHint ? 'act3' : 'base'}`,
      npcKind: 'citizen',
      category: 'area',
      priority: 98,
      condition: { roles: ['island_fishing_master'] },
      pages: [
        {
          text:
            kuroshioContext?.stage === 'act3_ready'
              ? 'おおっ、いい ところ に きたな！ さいきん、よる の いりえ いわば や ナブラ で きんいろ に ひかる ふるい ボトル が うわさ に なってるぞ！'
              : 'いらっしゃい！ しおかぜ つりぐや へ ようこそ！ 釣り の こと でも しま の むかしばなし でも きいてくれ。',
          choices: [
            ...(showBottleHint && bottleClue
              ? [
                  {
                    id: 'kuroshio_clue_bottle',
                    label: bottleClue.choiceLabel,
                    nextPages: [
                      { text: bottleClue.dialogueLine },
                      { text: bottleClue.dialogueSubLine },
                    ],
                  },
                ]
              : []),
            {
              id: 'kuroshio_clue_fishing',
              label: fishingClue.choiceLabel,
              nextPages: [
                { text: fishingClue.dialogueLine },
                { text: fishingClue.dialogueSubLine },
              ],
            },
            {
              id: 'isl_fish_tip_spot_k',
              label: '🎣 おすすめ の スポット は？',
              nextPages: [
                {
                  text: 'はじめてなら「もくぞう さんばし」！ えんとうなら「しらさな ビーチ」、おおもの なら「かいぞくの いりえ いわば」だ！',
                },
              ],
            },
            {
              id: 'isl_fish_tip_nabura_k',
              label: '🌊 ナブラ って なに？',
              nextPages: [
                {
                  text: 'うみ が しろく はねて ウミネコ が まわる ばしょ が「ナブラ」だ！ メタルジグ で おおもの チャンス だぞ！',
                },
              ],
            },
          ],
        },
      ],
    });
  }

  for (let i = 0; i < ISLAND_TOURIST_ROLES.length; i += 1) {
    const role = ISLAND_TOURIST_ROLES[i];
    const hint = hintBuilder(role, discoveredIds);
    dynamicEntries.push({
      id: `isl_treasure_hint_${role}_${discoveredIds.length}`,
      npcKind: 'citizen',
      category: 'area',
      priority: 94,
      condition: { roles: [role] },
      pages: [
        {
          text: hint.hintText,
        },
      ],
    });
  }

  return [...dynamicEntries, ...ISLAND_DIALOGUES];
}

