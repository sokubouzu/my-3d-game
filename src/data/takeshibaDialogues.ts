import type { DialogueEntry } from './npcDialogues';

/**
 * PHASE 6-BAYSIDE-LIFE1: 竹芝ベイサイドエリア専用 NPC 会話カタログ（全 32 パターン）。
 * - 店員 5 名（たこやき・クレープ＆ドリンク・ソフトクリーム・たけしばマーケット・きっぷうりば）と
 *   観光客 14 名（親子・水族館・観覧車・屋台・海辺・ベンチ/テラス席休憩・駅前）の役割および
 *   時間帯（昼／夕方／夜）に連動し、子どもにも読みやすいひらがな併記の温かい会話を提供する。
 * - `NpcDialogueSession` の直近履歴ローテーションにより、連続で話しかけても同じセリフばかりにならない。
 */
export const TAKESHIBA_DIALOGUES: readonly DialogueEntry[] = [
  // =========================================================================
  // 1. あつあつ たこやき屋台 店員（3 パターン）
  // =========================================================================
  {
    id: 'tk_staff_takoyaki_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 92,
    condition: { roles: ['staff_takoyaki'] },
    pages: [
      {
        text: 'いらっしゃい！ できたての たこやき、いい においでしょ？ そとは カリッと、なかは トロトロだよ！',
        choices: [
          {
            id: 'tk_tako_sauce',
            label: 'ソースと マヨネーズが すき！',
            nextPages: [
              {
                text: 'お目が高いね！ あまから ソースに たっぷり マヨネーズ、仕上げに あおのりを かけると さいこうだよ！',
              },
            ],
          },
          {
            id: 'tk_tako_hot',
            label: 'あつあつで おいしそう！',
            nextPages: [
              {
                text: 'ゆげが たってる うちが いちばん おいしいんだ。まえの テラスせきに すわって ゆっくり たべてね！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_staff_takoyaki_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 90,
    condition: { roles: ['staff_takoyaki'] },
    pages: [
      {
        text: 'へい らっしゃい！ ほら、てっぱんの うえで くるくる 焼けてるよ。うみかぜを あびながら たべる たこやきは かくべつだね！',
      },
      {
        text: 'すぐ まえの パラソルつきの イスにも すわれるから、ひとやすみ して いってね！',
      },
    ],
  },
  {
    id: 'tk_staff_takoyaki_night',
    npcKind: 'citizen',
    category: 'time',
    priority: 94,
    condition: { roles: ['staff_takoyaki'], timeOfDay: ['sunset', 'night'] },
    pages: [
      {
        text: 'こんばんは！ ちょうちんに あかりが つくと、おまつり みたいで わくわくするでしょ？',
      },
      {
        text: 'すずしい うみかぜの なかで、あつあつの たこやきを ハフハフ しながら みる 夜景は さいこうだよ！',
      },
    ],
  },

  // =========================================================================
  // 2. クレープ ＆ ドリンク屋台 店員（3 パターン）
  // =========================================================================
  {
    id: 'tk_staff_crepe_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 92,
    condition: { roles: ['staff_crepe'] },
    pages: [
      {
        text: 'いらっしゃいませ！ いちごクリームと チョコバナナ、どっちの クレープが すき？',
        choices: [
          {
            id: 'tk_crepe_ichigo',
            label: 'いちご クリーム！',
            nextPages: [
              {
                text: 'まっかな いちごと ふわふわ クリームの くみあわせ、たけしばの にんき ナンバーワンだよ！',
              },
            ],
          },
          {
            id: 'tk_crepe_choco',
            label: 'チョコ バナナ！',
            nextPages: [
              {
                text: 'あまい バナナと たっぷり チョコソース、やきたて 生地に ぴったりで おいしいよね！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_staff_crepe_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 90,
    condition: { roles: ['staff_crepe'] },
    pages: [
      {
        text: 'こんにちは！ まあるい てっぱんで うすく やいた クレープと、つめたい うみソーダを よういしてるよ！',
      },
      {
        text: 'たくさん あるいて のどが かわいたら、カラフルな ドリンクで リフレッシュしてね。',
      },
    ],
  },
  {
    id: 'tk_staff_crepe_evening',
    npcKind: 'citizen',
    category: 'time',
    priority: 94,
    condition: { roles: ['staff_crepe'], timeOfDay: ['sunset', 'night'] },
    pages: [
      {
        text: 'ゆうぐれの うみを みながら あまい クレープを たべるのって、とっても すてきな じかんだよ！',
      },
    ],
  },

  // =========================================================================
  // 3. うみべの ソフトクリーム屋台 店員（3 パターン）
  // =========================================================================
  {
    id: 'tk_staff_soft_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 92,
    condition: { roles: ['staff_softcream'] },
    pages: [
      {
        text: 'いらっしゃい！ つめたくて あまい ソフトクリームは いかが？ みずいろの「うみラムネ」が とくべつ にんきだよ！',
        choices: [
          {
            id: 'tk_soft_ramune',
            label: 'うみラムネあじ が きになる！',
            nextPages: [
              {
                text: 'シュワッと さわやかな うみラムネ、とうきょうわんの そらと うみに ぴったりの いろだよ！',
              },
            ],
          },
          {
            id: 'tk_soft_vanilla',
            label: '王道の バニラが すき！',
            nextPages: [
              {
                text: '濃厚な バニラと サクサクの ワッフルコーン、ぜったい まちがいない おいしさだよね！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_staff_soft_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 90,
    condition: { roles: ['staff_softcream'] },
    pages: [
      {
        text: 'やっほー！ ソフトクリームの ほかにも、ふわふわの かきごおりと ソーダも あるよ！',
      },
      {
        text: 'とける まえに パラソルの したの テラスせきで ゆっくり たべてね！',
      },
    ],
  },
  {
    id: 'tk_staff_soft_evening',
    npcKind: 'citizen',
    category: 'time',
    priority: 93,
    condition: { roles: ['staff_softcream'], timeOfDay: ['sunset', 'night'] },
    pages: [
      {
        text: 'すずしく なってきた じかんの ソフトクリームも おいしいよ！ かんらんしゃの 光を みながら どうぞ！',
      },
    ],
  },

  // =========================================================================
  // 4. おみやげ「たけしばマーケット」店員（3 パターン）
  // =========================================================================
  {
    id: 'tk_staff_market_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 92,
    condition: { roles: ['staff_market'] },
    pages: [
      {
        text: 'いらっしゃいませ！ うみの ぬいぐるみ、おみやげに にんきだよ！ イルカ・ペンギン・クジラ・カメが そろってるの！',
        choices: [
          {
            id: 'tk_mkt_plush',
            label: 'どの ぬいぐるみが にんき？',
            nextPages: [
              {
                text: 'みずいろの イルカと まるっこい ペンギンが とくに だいにんき！ ショーウィンドウにも ならんでるよ！',
              },
            ],
          },
          {
            id: 'tk_mkt_sweets',
            label: 'おかし の おみやげも ある？',
            nextPages: [
              {
                text: 'とうきょうわん クッキーや かんらんしゃ チョコ、イルカまんじゅうも おすすめ！ みんなに よろこばれるよ！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_staff_market_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 90,
    condition: { roles: ['staff_market'] },
    pages: [
      {
        text: 'たけしばマーケットへ ようこそ！ ガラスの なかの ミニチュア 帆船ボトルや マリン マグカップも みていってね！',
      },
      {
        text: 'そとの たなには カラフルな 浮き輪や ビーチボールも ならべて あるよ。',
      },
    ],
  },
  {
    id: 'tk_staff_market_3',
    npcKind: 'citizen',
    category: 'area',
    priority: 88,
    condition: { roles: ['staff_market'] },
    pages: [
      {
        text: 'すいぞくかんや ゆうらんせんの おもいでに、たけしばマーケットの おみやげは いかがですか？',
      },
    ],
  },

  // =========================================================================
  // 5. 遊覧船 きっぷうりば 係員（3 パターン）
  // =========================================================================
  {
    id: 'tk_staff_ticket_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 92,
    condition: { roles: ['staff_ticket'] },
    pages: [
      {
        text: 'ゆうらんせんは ここから のれるよ！ とうきょうわんの かぜが きもちいいよ！',
      },
      {
        text: 'きっぷを かったら、まっすぐ さんばしの さきに ある 大きな かいぞくせんへ むかってね！',
      },
    ],
  },
  {
    id: 'tk_staff_ticket_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 90,
    condition: { roles: ['staff_ticket'] },
    pages: [
      {
        text: 'ようこそ とうきょうわん クルーズへ！ おおきな つりばしの すぐ ちかくまで ぐるっと めぐれるんだよ。',
      },
      {
        text: 'ふねの うえからは かんらんしゃや 灯台も ばっちり みえるから、カメラを ぐるぐる まわして みてね！',
      },
    ],
  },
  {
    id: 'tk_staff_ticket_night',
    npcKind: 'citizen',
    category: 'time',
    priority: 94,
    condition: { roles: ['staff_ticket'], timeOfDay: ['sunset', 'night'] },
    pages: [
      {
        text: 'ゆうがたや よるの ナイトクルーズは とくべつ きれいだよ！ つりばしと かんらんしゃの 光が うみに うつるんだ。',
      },
    ],
  },

  // =========================================================================
  // 6. 観光客 NPC：役割・場所連動（12 パターン）
  // =========================================================================
  {
    id: 'tk_tour_family_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['tourist_family'] },
    pages: [
      {
        text: 'みてみて！ さんばしに とまってる かいぞくせん、すごく おおきくて かっこいいね！',
      },
      {
        text: 'あとで きっぷを かって、いっしょに ゆうらんせんに のろうねって はなしてるんだ！',
      },
    ],
  },
  {
    id: 'tk_tour_family_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 84,
    condition: { roles: ['tourist_family'] },
    pages: [
      {
        text: 'そらを とんでる カモメさん、すいーっと きもちよさそう！ ここは うみかぜが すずしくて いいね。',
      },
    ],
  },
  {
    id: 'tk_tour_aquarium_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['tourist_aquarium'] },
    pages: [
      {
        text: 'たけしば すいぞくかんの おおきな ガラスすいそう、あおくて キラキラ してたよ！',
      },
      {
        text: 'かえりに たけしばマーケットで イルカの ぬいぐるみを みていこうと おもってるんだ。',
      },
    ],
  },
  {
    id: 'tk_tour_aquarium_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 84,
    condition: { roles: ['tourist_aquarium'] },
    pages: [
      {
        text: 'そとの イルカすいそうの モニュメント、しゃしんを とるのに ぴったりな ばしょだね！',
      },
    ],
  },
  {
    id: 'tk_tour_ferris_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['tourist_ferris'] },
    pages: [
      {
        text: 'うわぁ、かんらんしゃ すごく たかいなぁ！ てっぺんから とうきょうわんを みおろしたら きもちよさそう！',
      },
    ],
  },
  {
    id: 'tk_tour_ferris_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 84,
    condition: { roles: ['tourist_ferris'] },
    pages: [
      {
        text: 'ゴンドラが ゆっくり まわってるのを みてると、なんだか のんびり した きぶんに なるね。',
      },
    ],
  },
  {
    id: 'tk_tour_stalls_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['tourist_stalls'] },
    pages: [
      {
        text: 'たこやきに クレープに ソフトクリーム…… どれも おいしそうな においで まよっちゃうよ！',
      },
      {
        text: 'まずは あつあつの たこやきを たべて、デザートに ソフトクリームに しようかな？',
      },
    ],
  },
  {
    id: 'tk_tour_stalls_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 84,
    condition: { roles: ['tourist_stalls'] },
    pages: [
      {
        text: 'やたいの おみせ、なかまで あかるくて にぎやかだね！ てんいんさんも えがおで うれしいな。',
      },
    ],
  },
  {
    id: 'tk_tour_waterfront_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['tourist_waterfront'] },
    pages: [
      {
        text: 'うみの むこうの おおきな つりばし、かっこいいよね！ たまに おきを タグボートが とおるのも みえるよ。',
      },
    ],
  },
  {
    id: 'tk_tour_waterfront_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 84,
    condition: { roles: ['tourist_waterfront'] },
    pages: [
      {
        text: 'ウッドデッキを あるくと、木の ぬくもりと しおかぜが すごく きもちいいね！',
      },
    ],
  },
  {
    id: 'tk_tour_seated_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { roles: ['tourist_seated'] },
    pages: [
      {
        text: 'ふぅ〜、ベンチや テラスの イスに すわって のんびり するの、さいこうだよ！',
      },
      {
        text: 'となりの あいてる せきにも すわれるから、きみも すこし ひとやすみ してみなよ。',
      },
    ],
  },
  {
    id: 'tk_tour_seated_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 84,
    condition: { roles: ['tourist_seated'] },
    pages: [
      {
        text: 'ここで うみの けしきを ながめてると、じかんが ゆっくり ながれる きが するんだ。',
      },
    ],
  },
  {
    id: 'tk_tour_plaza_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 84,
    condition: { roles: ['tourist_plaza'] },
    pages: [
      {
        text: 'でんしゃに のって たけしばへ あそびに きたんだ！ すいぞくかんも やたいも あって たのしいね。',
      },
    ],
  },

  // =========================================================================
  // 7. 観光客 NPC：時間帯連動（昼／夕方／夜・全観光客共通 4 パターン）
  // =========================================================================
  {
    id: 'tk_tour_time_day',
    npcKind: 'citizen',
    category: 'time',
    priority: 82,
    condition: {
      roles: [
        'tourist_family',
        'tourist_aquarium',
        'tourist_ferris',
        'tourist_stalls',
        'tourist_waterfront',
        'tourist_seated',
        'tourist_plaza',
      ],
      timeOfDay: ['morning', 'day'],
    },
    pages: [
      {
        text: 'ひるの とうきょうわんは あおぞらと うみが キラキラ してて、おさんぽ 日和だね！',
      },
    ],
  },
  {
    id: 'tk_tour_time_sunset',
    npcKind: 'citizen',
    category: 'time',
    priority: 88,
    condition: {
      roles: [
        'tourist_family',
        'tourist_aquarium',
        'tourist_ferris',
        'tourist_stalls',
        'tourist_waterfront',
        'tourist_seated',
        'tourist_plaza',
      ],
      timeOfDay: ['sunset'],
    },
    pages: [
      {
        text: 'ゆうやけの オレンジいろが うみに うつって、とっても きれい！ もうすぐ 街灯も つくね。',
      },
    ],
  },
  {
    id: 'tk_tour_time_night',
    npcKind: 'citizen',
    category: 'time',
    priority: 89,
    condition: {
      roles: [
        'tourist_family',
        'tourist_aquarium',
        'tourist_ferris',
        'tourist_stalls',
        'tourist_waterfront',
        'tourist_seated',
        'tourist_plaza',
      ],
      timeOfDay: ['night'],
    },
    pages: [
      {
        text: 'よるの たけしばは かんらんしゃと つりばしが ライトアップ されて、まるで 宝石ばこ みたいだね！',
      },
    ],
  },
  {
    id: 'tk_tour_general_fun',
    npcKind: 'citizen',
    category: 'general',
    priority: 76,
    condition: {
      roles: [
        'tourist_family',
        'tourist_aquarium',
        'tourist_ferris',
        'tourist_stalls',
        'tourist_waterfront',
        'tourist_seated',
        'tourist_plaza',
      ],
    },
    pages: [
      {
        text: 'たけしばは うみも みえるし、おいしい やたいや おみやげ屋さんも あって だいすきな ばしょだよ！',
      },
    ],
  },

  // =========================================================================
  // 8. PHASE 7-ZF1: ZERO FRONTIER ARENA 受付スタッフ ＆ 見物客 NPC 会話
  // =========================================================================
  {
    id: 'tk_vr_reception_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 96,
    condition: { roles: ['vr_reception_staff'] },
    pages: [
      {
        text: 'ようこそ ZERO FRONTIER ARENA へ！ いま まちじゅうで だい人気の VRアクション たいけんしせつ だよ！',
      },
      {
        text: 'うけつけ ボタン（E/F）から「ちゅうしょう れんしゅうしつ」に 0円で にゅうじょう できるから、ぜひ あそんでみてね！',
      },
    ],
  },
  {
    id: 'tk_vr_fan_hype_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 94,
    condition: { roles: ['vr_spectator_hype'] },
    pages: [
      {
        text: 'ゼロ フロンティア、いま まちじゅうで だいにんき なんだって！ この たてもの、テレビで みたより ずっと おおきいね！',
      },
      {
        text: 'ちゅうおうえきの まえにも かっこいい こくちボード が でてたから、でんしゃで とんで きちゃったよ！',
      },
    ],
  },
  {
    id: 'tk_vr_fan_hype_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 90,
    condition: { roles: ['vr_spectator_hype'] },
    pages: [
      {
        text: 'なかの しけんしつ は まっしろで シアンの ひかりが キラキラ してるらしいよ！ ぼくも れんしゅうしつ に はいってみようかな！',
      },
    ],
  },
  {
    id: 'tk_vr_fan_dodge_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 94,
    condition: { roles: ['vr_spectator_dodge'] },
    pages: [
      {
        text: 'ジャスト かいひの『はんてん』が きまると さいこうだよ！ ともだち みんな その はなしで もりあがってるんだ！',
      },
      {
        text: 'まずは ファミリーモード の れんしゅうしつ で あんぜんに たいけん できるんだって。すごいね！',
      },
    ],
  },
  {
    id: 'tk_vr_fan_dodge_2',
    npcKind: 'citizen',
    category: 'area',
    priority: 90,
    condition: { roles: ['vr_spectator_dodge'] },
    pages: [
      {
        text: 'いりぐちの よこの ガラスの なか、みてみて！ あおく ひかる VRダイブポッド が 4だいも ならんでるよ！',
      },
    ],
  },
  {
    id: 'tk_vr_fan_holo_1',
    npcKind: 'citizen',
    category: 'area',
    priority: 94,
    condition: { roles: ['vr_spectator_hologram'] },
    pages: [
      {
        text: 'おくじょうの ホログラム、とおくの まちや かんらんしゃ からも みえるくらい キラキラ してて すてきだね！',
      },
      {
        text: 'ゆうがたや よるに なると シアンの ネオンが うみに うつって、まるで みらいとし みたいだよ！',
      },
    ],
  },
];

/** 竹芝エリア内での座標に応じたやさしい日本語エリアラベルを返す */
export function resolveTakeshibaAreaLabel(x: number, z: number): string {
  if (x >= 73.8 && z >= 22.0) {
    return 'ZERO FRONTIER ARENA まえ';
  }
  if (z < -43.5 && x >= -19.0 && x <= 5.0) {
    return 'たけしば ふなつきば';
  }
  if (z < -22.0) {
    return 'たけしば ウッドデッキ';
  }
  if (x >= 8.0 && z >= 30.0 && z <= 47.0) {
    return 'たけしば やたいどおり';
  }
  if (x <= -24.0 && z >= 20.0) {
    return 'たけしば マーケットまえ';
  }
  if (x <= -22.0 && z < 20.0) {
    return 'すいぞくかん ひろば';
  }
  if (x >= 24.0 && z < 18.0) {
    return 'かんらんしゃ・テラスまえ';
  }
  return 'たけしば ベイサイド';
}
