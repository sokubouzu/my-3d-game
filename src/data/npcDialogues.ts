/**
 * PHASE 5-NPC3a: 一般市民NPCの状況連動会話データ＆純粋選択・セッションロジック。
 *
 * 設計方針:
 * - Three.js / DOM 非依存の純粋 TypeScript モジュール（Node 22 で直接ユニットテスト可能）。
 * - 次フェーズ（PHASE 5-NPC3b: 重要NPC 田中・佐藤＆信頼度連動）をそのまま追記できる拡張性ある型設計。
 * - 時間帯（朝/昼/夕方/夜）・天候（晴れ系/小雨/大雨）・現在エリア（座標ベース軽量判定）・
 *   プレイヤー進行度（シティランク・累計クリア数）に応じて自然な日本語会話を出し分け、
 *   直近の会話ID履歴（グローバル＋NPC個別）で重複回避ローテーションを行う。
 */

export type DialogueNpcKind = 'citizen' | 'important';

export type DialogueTimeBand = 'morning' | 'day' | 'sunset' | 'night';

export type DialogueWeatherInput =
  | 'sunny'
  | 'cloudy'
  | 'drizzle'
  | 'rain'
  | 'fog';

export type DialogueWeatherBand = 'clear' | 'drizzle' | 'rain';

export type DialogueAreaId =
  | 'home_area'
  | 'park'
  | 'konbini'
  | 'temple_torii'
  | 'station_plaza'
  | 'east_street'
  | 'west_newtown'
  | 'main_avenue';

export type DialogueCategory =
  | 'area'
  | 'weather'
  | 'time'
  | 'progress'
  | 'general';

export interface DialogueChoiceOption {
  readonly id: string;
  readonly label: string;
}

export interface DialogueChoice extends DialogueChoiceOption {
  readonly nextPages: readonly DialoguePage[];
  /** PHASE 5-NPC3b 拡張用: 重要NPCの信頼度変化量（一般市民では未使用） */
  readonly trustDelta?: number;
}

export interface DialoguePage {
  readonly speaker?: string;
  readonly text: string;
  readonly choices?: readonly DialogueChoice[];
}

export interface DialogueCondition {
  readonly timeOfDay?: readonly DialogueTimeBand[];
  readonly weather?: readonly DialogueWeatherBand[];
  readonly areas?: readonly DialogueAreaId[];
  readonly minCityRank?: number;
  readonly maxCityRank?: number;
  readonly minTotalClears?: number;
  readonly roles?: readonly string[];
  /** PHASE 5-NPC3b 拡張用: 特定重要NPC専用フィルタ */
  readonly npcIds?: readonly string[];
  /** PHASE 5-NPC3b 拡張用: 必要信頼度 */
  readonly minTrustLevel?: number;
}

export interface DialogueEntry {
  readonly id: string;
  readonly npcKind: DialogueNpcKind;
  readonly category: DialogueCategory;
  /** 数値が高いほど状況一致時の優先度が高い */
  readonly priority: number;
  readonly condition?: DialogueCondition;
  readonly pages: readonly DialoguePage[];
}

export interface DialogueContext {
  readonly npcId: string;
  readonly npcKind?: DialogueNpcKind;
  readonly npcRole?: string;
  readonly speakerNameOverride?: string;
  readonly speakerSubtitleOverride?: string;
  readonly timeOfDay: DialogueTimeBand;
  readonly weather: DialogueWeatherInput;
  readonly playerX: number;
  readonly playerZ: number;
  readonly cityRankLevel: number;
  readonly totalClears: number;
  /** PHASE 5-NPC3b 拡張用 */
  readonly trustLevel?: number;
}

export interface DialogueSelectionResult {
  readonly dialogueId: string;
  readonly category: DialogueCategory;
  readonly speakerName: string;
  readonly speakerSubtitle: string;
  readonly areaId: DialogueAreaId;
  readonly areaLabel: string;
  readonly pages: readonly DialoguePage[];
}

export interface NpcDialogueStatusSnapshot {
  /** 徒歩で近接（約2.8m以内）に会話可能な市民NPCがいるか */
  readonly canTalk: boolean;
  readonly nearbyNpcId: string | null;
  readonly nearbySpeakerName: string;
  readonly nearbyDistanceMeters: number;
  /** 会話UIが展開中か */
  readonly active: boolean;
  readonly activeNpcId: string | null;
  readonly speakerName: string;
  readonly speakerSubtitle: string;
  readonly areaLabel: string;
  readonly text: string;
  readonly pageIndex: number;
  readonly totalPages: number;
  readonly choices: readonly DialogueChoiceOption[];
  readonly isLastPage: boolean;
}

export interface CitizenSpeakerInfo {
  readonly name: string;
  readonly subtitle: string;
}

export const DIALOGUE_AREA_LABELS: Readonly<Record<DialogueAreaId, string>> = {
  home_area: '自宅周辺・西ニュータウン',
  park: 'さくら中央公園付近',
  konbini: 'コンビニ前',
  temple_torii: '東側・日本寺院＆鳥居付近',
  station_plaza: '中央駅南口広場',
  east_street: '東側・日本商店街',
  west_newtown: '西側・新都心エリア',
  main_avenue: '中央大通り',
};

/** WeatherMode（5段階）を会話条件用の3段階（晴れ系/小雨/大雨）へ正規化する */
export function normalizeDialogueWeather(
  weather: DialogueWeatherInput,
): DialogueWeatherBand {
  if (weather === 'rain') return 'rain';
  if (weather === 'drizzle') return 'drizzle';
  return 'clear';
}

/**
 * 座標ベースの軽量エリア判定（毎フレーム新規確保ゼロ・O(1)）。
 * 既存ランドマーク配置（自宅 / コンビニ2店舗 / さくら中央公園 / 東側寺院＆鳥居 / 中央駅南口 / 東商店街 / 西新都心）と完全整合。
 */
export function detectDialogueArea(x: number, z: number): DialogueAreaId {
  // 1. 自宅周辺（lot_nw_milestone: [-41.8, -20.8] 周辺）
  if (x >= -64 && x <= -22 && z >= -40 && z <= -3) {
    return 'home_area';
  }

  // 2. コンビニ前（北通りコンビニ [-14.2, -58.0] / 南通りコンビニ [14.2, 69.5]）
  const dnX = x - -14.2;
  const dnZ = z - -58.0;
  if (dnX * dnX + dnZ * dnZ <= 19.5 * 19.5) {
    return 'konbini';
  }
  const dsX = x - 14.2;
  const dsZ = z - 69.5;
  if (dsX * dsX + dsZ * dsZ <= 19.5 * 19.5) {
    return 'konbini';
  }

  // 3. 東側・日本寺院＆鳥居付近（[91.5, -66.0] 周辺）
  if (x >= 72 && x <= 140 && z >= -95 && z <= -30) {
    return 'temple_torii';
  }

  // 4. さくら中央公園付近（噴水・売店・遊具エリア）
  if (x >= -12 && x <= 92 && z >= -138 && z <= -74) {
    return 'park';
  }

  // 5. 中央駅南口広場・バスターミナル付近
  if (x >= -46 && x <= 46 && z >= 76 && z <= 130) {
    return 'station_plaza';
  }

  // 6. 東側・日本商店街エリア
  if (x >= 128) {
    return 'east_street';
  }

  // 7. 西側・新都心商業エリア
  if (x <= -112) {
    return 'west_newtown';
  }

  return 'main_avenue';
}

function hashStringDeterministic(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SPEAKER_BY_ROLE: Readonly<
  Record<string, readonly CitizenSpeakerInfo[]>
> = {
  commuter: [
    { name: '通勤中の会社員', subtitle: '街の住人' },
    { name: '駅へ向かう通行人', subtitle: '通勤中' },
    { name: 'スーツ姿の住人', subtitle: '街の住人' },
  ],
  shopper: [
    { name: '買い物中の住民', subtitle: '街の住人' },
    { name: '商店街の通行人', subtitle: '買い物中' },
    { name: '街の住人', subtitle: 'お買い物帰り' },
  ],
  park_visitor: [
    { name: '散歩中の住民', subtitle: '街の住人' },
    { name: '公園の来訪者', subtitle: '散歩中' },
    { name: '近所の散歩客', subtitle: 'のんびり散歩' },
  ],
  caller: [
    { name: '街の住人', subtitle: '通りすがり' },
    { name: '通行人', subtitle: '街歩き中' },
  ],
  jogger: [
    { name: 'ランニング中の住民', subtitle: 'ジョギング中' },
    { name: '運動中の市民', subtitle: 'ランニング中' },
  ],
  resident: [
    { name: '近所の住人', subtitle: '街の住人' },
    { name: '街の住人', subtitle: '地元の人' },
    { name: '通行人', subtitle: '散歩中' },
  ],
};

const DEFAULT_SPEAKERS: readonly CitizenSpeakerInfo[] = [
  { name: '街の住人', subtitle: '一般市民' },
  { name: '通行人', subtitle: '一般市民' },
  { name: '散歩中の住民', subtitle: '一般市民' },
];

/** NPC ID とロールから自然で一貫した日本語話者名を決定する（毎フレーム乱数ブレなし） */
export function resolveCitizenSpeakerInfo(
  npcId: string,
  npcRole?: string,
): CitizenSpeakerInfo {
  const list =
    (npcRole ? SPEAKER_BY_ROLE[npcRole] : undefined) ?? DEFAULT_SPEAKERS;
  const idx = hashStringDeterministic(npcId) % list.length;
  return list[idx] ?? DEFAULT_SPEAKERS[0];
}

/**
 * PHASE 5-NPC3a: 一般市民NPC 会話テーブル（計22パターン・15パターン以上に2択分岐を実装）。
 * 2〜3ページの読みやすい構成で、時間帯・天候・エリア・進行度・日常雑談を網羅。
 */
export const CITIZEN_DIALOGUES: readonly DialogueEntry[] = [
  // =========================================================================
  // 1. 時間帯連動（朝・昼・夕方・夜）
  // =========================================================================
  {
    id: 'time_morning_fresh',
    npcKind: 'citizen',
    category: 'time',
    priority: 72,
    condition: { timeOfDay: ['morning'] },
    pages: [
      {
        text: 'おはようございます！朝のうちは空気も澄んでいて、歩いているだけで気持ちがいいですね。',
      },
      {
        text: '今の時間帯はさくら中央公園の噴水まわりも静かで、散歩にはぴったりですよ。',
        choices: [
          {
            id: 'ask_morning_spot',
            label: '朝の散歩スポットを聞く',
            nextPages: [
              {
                text: '公園の桜並木を抜けて東側の鳥居まで歩くと、朝日と木漏れ日が本当にきれいなんです。',
              },
              {
                text: '帰りにコンビニで温かい飲み物を買うのが私のお気に入りコースですよ。',
              },
            ],
          },
          {
            id: 'wish_good_day',
            label: 'いってらっしゃい',
            nextPages: [
              {
                text: 'ありがとうございます！あなたも良い一日をお過ごしくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'time_day_sunny_walk',
    npcKind: 'citizen',
    category: 'time',
    priority: 68,
    condition: { timeOfDay: ['day'], weather: ['clear'] },
    pages: [
      {
        text: 'こんにちは！日差しがちょうどよくて、絶好のお出かけ日和ですね。',
      },
      {
        text: '昼間は通りも賑やかで、路線バスや買い物客が行き交うのを見ているだけでも楽しいですよ。',
        choices: [
          {
            id: 'ask_city_rec',
            label: '街のおすすめを聞く',
            nextPages: [
              {
                text: 'のんびりするならさくら中央公園のベンチ、活気を味わうなら東側の商店街がおすすめですよ！',
              },
              {
                text: '晴れた日は遠くの富士山もくっきり見えるので、大通りから見上げてみてください。',
              },
            ],
          },
          {
            id: 'say_thanks',
            label: '気をつけてね',
            nextPages: [
              {
                text: 'ありがとう！あなたも水分補給を忘れずに、街歩きを楽しんでくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'time_sunset_fuji',
    npcKind: 'citizen',
    category: 'time',
    priority: 76,
    condition: { timeOfDay: ['sunset'] },
    pages: [
      {
        text: '夕焼けがきれいな時間になりましたね。街全体がオレンジ色に染まって、なんだかほっとします。',
      },
      {
        text: 'そろそろ街灯や商店街の提灯にも明かりが灯り始める頃ですよ。',
        choices: [
          {
            id: 'ask_fuji_view',
            label: '夕焼けのおすすめ場所は？',
            nextPages: [
              {
                text: '中央大通りの開けた場所や駅前広場からだと、夕日に照らされた富士山がよく見えるんです。',
              },
              {
                text: '写真に撮りたくなるくらい見事なので、暗くなる前にぜひ眺めてみてください。',
              },
            ],
          },
          {
            id: 'agree_sunset',
            label: 'きれいな夕焼けだね',
            nextPages: [
              {
                text: '本当に。一日頑張ったあとにこの景色を見ると、疲れもすっと軽くなりますね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'time_night_lights',
    npcKind: 'citizen',
    category: 'time',
    priority: 76,
    condition: { timeOfDay: ['night'] },
    pages: [
      {
        text: 'こんばんは。夜になると通りも落ち着いて、ビルの窓明かりや星空が映えますね。',
      },
      {
        text: '遅い時間は視界も暗くなるので、車を運転するときも歩くときも気をつけたいところです。',
        choices: [
          {
            id: 'ask_night_street',
            label: '夜の商店街について聞く',
            nextPages: [
              {
                text: '東側の日本商店街は、夜になると和紙の提灯がふわっと灯ってすごく雰囲気があるんですよ。',
              },
              {
                text: 'さくら中央公園の噴水もライトアップされているので、夜の寄り道にぴったりです。',
              },
            ],
          },
          {
            id: 'say_take_care',
            label: '気をつけて帰ってね',
            nextPages: [
              {
                text: 'ご親切にありがとうございます。あなたも夜道には気をつけてお帰りくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 2. 天候連動（小雨・大雨・晴れ系）
  // =========================================================================
  {
    id: 'weather_drizzle_umbrella',
    npcKind: 'citizen',
    category: 'weather',
    priority: 82,
    condition: { weather: ['drizzle'] },
    pages: [
      {
        text: 'しとしとと小雨が降ってきましたね。このくらいだと傘をさすか迷う人も多いみたいです。',
      },
      {
        text: '路面がうっすら濡れて光っているのも、なんだか風情がありますよね。',
        choices: [
          {
            id: 'ask_shelter',
            label: '雨宿りできる場所は？',
            nextPages: [
              {
                text: '中央駅の大きなキャノピーの下やバス停のシェルター、公園の東屋なら濡れずに一休みできますよ。',
              },
              {
                text: '自宅が近いなら、お家でゆっくりテレビを見ながら雨が上がるのを待つのもいいですね。',
              },
            ],
          },
          {
            id: 'care_wet',
            label: '濡れないように気をつけてね',
            nextPages: [
              {
                text: 'ありがとうございます！冷えないうちに用事を済ませて帰ろうと思います。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'weather_rain_heavy',
    npcKind: 'citizen',
    category: 'weather',
    priority: 88,
    condition: { weather: ['rain'] },
    pages: [
      {
        text: 'うわあ、けっこう本降りになってきましたね！足元の水たまりで靴が濡れそうです。',
      },
      {
        text: 'こんな大雨の日は車のブレーキも効きにくくなるので、横断歩道も慎重に渡らないと。',
        choices: [
          {
            id: 'ask_rain_bus',
            label: 'バスの運行はどう？',
            nextPages: [
              {
                text: '路線バスは大通りを元気に走っていましたよ。雨の日は駅前バスターミナルが頼もしいですね。',
              },
              {
                text: '運転するときは水しぶきに気をつけて、ゆっくり安全運転で行ってくださいね。',
              },
            ],
          },
          {
            id: 'wish_safe_rain',
            label: '気をつけてね',
            nextPages: [
              {
                text: 'ありがとう！あなたも風邪をひかないよう、屋根のある場所で一息ついてくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'weather_rain_puddles',
    npcKind: 'citizen',
    category: 'weather',
    priority: 74,
    condition: { weather: ['drizzle', 'rain'] },
    pages: [
      {
        text: '雨の日にコンビニの明かりや自販機の光が路面に映るの、ちょっと綺麗ですよね。',
      },
      {
        text: 'ただ、急いで走ると水たまりで跳ねちゃうので、今日はのんびり歩くことにしています。',
      },
    ],
  },
  {
    id: 'weather_clear_breeze',
    npcKind: 'citizen',
    category: 'weather',
    priority: 62,
    condition: { weather: ['clear'] },
    pages: [
      {
        text: '今日は雨が降っていなくて歩きやすいですね！外周道路のあたりも気持ちいい風が吹いています。',
      },
      {
        text: '自転車で街を一周している人もよく見かけますよ。',
        choices: [
          {
            id: 'ask_drive_route',
            label: 'ドライブのおすすめは？',
            nextPages: [
              {
                text: '外周道路を一周すると、公園・駅前・東側の商店街・西側の新都心まで全部眺められて爽快ですよ！',
              },
              {
                text: '安全運転で流すだけでも、この街の広さを実感できると思います。',
              },
            ],
          },
          {
            id: 'agree_weather',
            label: 'いい天気だね',
            nextPages: [
              {
                text: 'ほんとですね。こんな日はつい寄り道したくなっちゃいます。',
              },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 3. 現在エリア連動（自宅周辺・公園・コンビニ・寺院＆鳥居・駅前・東商店街・西新都心・大通り）
  // =========================================================================
  {
    id: 'area_home_neighborhood',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { areas: ['home_area'] },
    pages: [
      {
        text: 'あ、この近くの和モダンなお家に住んでいる方ですよね？ガレージもあって素敵なお住まいですね！',
      },
      {
        text: '西ニュータウンのこの辺りは通りに出やすいのに静かで、暮らしやすいって評判なんですよ。',
        choices: [
          {
            id: 'ask_home_tips',
            label: '近所の便利な場所は？',
            nextPages: [
              {
                text: '少し北へ行けばコンビニがありますし、東へ進めばすぐさくら中央公園に出られますよ。',
              },
              {
                text: '自宅のベッドで休むと時間帯も変えられるみたいなので、気分転換にも良さそうですね。',
              },
            ],
          },
          {
            id: 'greet_neighbor',
            label: 'これからもよろしく',
            nextPages: [
              {
                text: 'こちらこそ！ご近所同士、見かけたらまた気軽に声をかけてくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'area_park_sakura',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { areas: ['park'] },
    pages: [
      {
        text: 'さくら中央公園はいつ来ても落ち着きますね。噴水の水音と桜の木に癒やされます。',
      },
      {
        text: 'ブランコやすべり台、スプリング木馬もあって、子どもから大人まで楽しめる公園なんですよ。',
        choices: [
          {
            id: 'ask_park_highlights',
            label: '公園の見どころを聞く',
            nextPages: [
              {
                text: '中央の石造りの噴水と、その近くのベンチからの眺めが一番のお気に入りです！',
              },
              {
                text: 'たまに可愛い犬がお散歩していることもあるので、見かけたらそっとなでてあげてください。',
              },
            ],
          },
          {
            id: 'wish_relax',
            label: 'ゆっくりしていってね',
            nextPages: [
              {
                text: 'ありがとう！あなたもベンチや遊具で、のんびり息抜きしていってくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'area_konbini_front',
    npcKind: 'citizen',
    category: 'area',
    priority: 86,
    condition: { areas: ['konbini'] },
    pages: [
      {
        text: '大通り沿いにコンビニがあると本当に助かりますね。ついふらっと立ち寄ってしまいます。',
      },
      {
        text: 'すぐそばの自販機でドリンクを買うと、少し足取りが軽くなる気がするんですよね。',
        choices: [
          {
            id: 'ask_konbini_item',
            label: 'おすすめの商品を聞く',
            nextPages: [
              {
                text: 'やっぱり淹れたてのコーヒーと温かい肉まんですね！配達の合間に寄る人も多いみたいですよ。',
              },
            ],
          },
          {
            id: 'bye_konbini',
            label: 'またね',
            nextPages: [
              {
                text: 'はい、またお会いしましょう！忘れ物がないように気をつけてくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'area_temple_torii',
    npcKind: 'citizen',
    category: 'area',
    priority: 88,
    condition: { areas: ['temple_torii'] },
    pages: [
      {
        text: 'この朱色の鳥居をくぐると、大通りの賑やかさが嘘みたいに静かになりますよね。',
      },
      {
        text: '石灯籠と桜に囲まれた日本寺院は、この街で一番心が落ち着く場所なんです。',
        choices: [
          {
            id: 'ask_temple_story',
            label: 'この寺院について聞く',
            nextPages: [
              {
                text: '昔から地元の人たちが大切にしてきたお寺で、夕方や朝のお参りが特に人気なんですよ。',
              },
              {
                text: '東側の商店街にもすぐ抜けられるので、散策コースとしてちょうどいいんです。',
              },
            ],
          },
          {
            id: 'agree_quiet',
            label: '静かでいい場所だね',
            nextPages: [
              {
                text: 'ええ、忙しい日ほどここへ来て深呼吸すると、気持ちがすっと整う気がします。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'area_station_plaza',
    npcKind: 'citizen',
    category: 'area',
    priority: 84,
    condition: { areas: ['station_plaza'] },
    pages: [
      {
        text: '中央駅の南口広場は広々としていて、待ち合わせにもぴったりですね。時計塔が目印になります。',
      },
      {
        text: 'バスターミナルから市内循環バスも出ているので、人の行き来が一番多いエリアですよ。',
        choices: [
          {
            id: 'ask_bus_info',
            label: 'バス路線のことを聞く',
            nextPages: [
              {
                text: '駅前を出発して、両方のコンビニやさくら中央公園の前を通るルートが人気みたいですね。',
              },
              {
                text: '大きなバスを停留所にぴったり停める運転手さんを見ると、いつもすごいなあと思います。',
              },
            ],
          },
          {
            id: 'see_off',
            label: 'いってらっしゃい',
            nextPages: [
              {
                text: 'ありがとうございます！駅前のロータリーは車も多いので気をつけてくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'area_east_street',
    npcKind: 'citizen',
    category: 'area',
    priority: 84,
    condition: { areas: ['east_street'] },
    pages: [
      {
        text: '東側の日本商店街へようこそ！昔ながらのお店や提灯が並んでいて、歩くだけでもワクワクしますよね。',
      },
      {
        text: '道が少し細めなので、車より徒歩や自転車でのんびり巡るのがおすすめです。',
        choices: [
          {
            id: 'ask_east_rec',
            label: '商店街のおすすめは？',
            nextPages: [
              {
                text: '夕方から夜にかけて提灯に明かりが灯る景色が一番の見どころですよ！',
              },
              {
                text: '奥まで歩くと赤いポストや味のある看板もあって、懐かしい気持ちになります。',
              },
            ],
          },
          {
            id: 'will_stroll',
            label: 'また歩いてみるよ',
            nextPages: [
              {
                text: 'ぜひぜひ！路地ごとに雰囲気が違うので、お気に入りのお店を探してみてくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'area_west_newtown',
    npcKind: 'citizen',
    category: 'area',
    priority: 80,
    condition: { areas: ['west_newtown'] },
    pages: [
      {
        text: '西側の新都心エリアはビルが高くて、中央の住宅街とはまた違った都会的な雰囲気ですね。',
      },
      {
        text: '道幅も広いので、ドライブで通り抜けるとすごく気持ちがいいんですよ。',
      },
    ],
  },
  {
    id: 'area_main_avenue',
    npcKind: 'citizen',
    category: 'area',
    priority: 66,
    condition: { areas: ['main_avenue'] },
    pages: [
      {
        text: '中央大通りはどのエリアへ行くにも分かりやすくて、街の背骨みたいな道ですね。',
      },
      {
        text: '信号を守って渡る人や、ゆっくり走るバスを見ていると、平和ないい街だなあと思います。',
      },
    ],
  },

  // =========================================================================
  // 4. プレイヤー進行度連動（シティランク・ミッションクリア数）
  // =========================================================================
  {
    id: 'progress_newcomer_welcome',
    npcKind: 'citizen',
    category: 'progress',
    priority: 64,
    condition: { maxCityRank: 1 },
    pages: [
      {
        text: 'この街にはもう慣れましたか？歩くだけでもいろんな発見がある街なんですよ。',
      },
      {
        text: 'もし街で仕事をしてみたくなったら、右上のミッションメニューから配達やバス運行に挑戦できるみたいです。',
        choices: [
          {
            id: 'ask_first_step',
            label: '最初に何をすればいい？',
            nextPages: [
              {
                text: 'まずは街なかクイック配達や、公園まわりの景観スポット巡りから始めると道も覚えやすいですよ！',
              },
              {
                text: '報酬が貯まったら、愛車のカスタムペイントやスペシャルホーンを試すのも楽しそうですね。',
              },
            ],
          },
          {
            id: 'explore_first',
            label: 'いろいろ歩いてみるよ',
            nextPages: [
              {
                text: 'それが一番です！自分のペースで気ままに楽しんでくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'progress_rank_rising',
    npcKind: 'citizen',
    category: 'progress',
    priority: 78,
    condition: { minCityRank: 2 },
    pages: [
      {
        text: 'あ、最近あちこちで活躍している噂の方ですよね！配達や運転がすごく丁寧だって話題になってますよ。',
      },
      {
        text: '街の人たちの間でもすっかり頼りにされていますね。',
        choices: [
          {
            id: 'ask_next_goal',
            label: '次の目標を聞く',
            nextPages: [
              {
                text: '長距離の広域エクスプレス便や、路線バス運行をクリアするとシティランクもさらに上がるみたいです！',
              },
              {
                text: 'マイガレージにお気に入りの車を並べるのも憧れますよね。',
              },
            ],
          },
          {
            id: 'keep_going',
            label: 'まだまだ頑張るよ',
            nextPages: [
              {
                text: '頼もしいですね！無理しすぎず、これからも街を盛り上げてください。応援しています！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'progress_veteran_driver',
    npcKind: 'citizen',
    category: 'progress',
    priority: 82,
    condition: { minTotalClears: 3 },
    pages: [
      {
        text: '何度もミッションをこなしているベテランさんですよね！街の地理はもう完璧なんじゃないですか？',
      },
      {
        text: '忙しい合間には、自宅のバルコニーや公園の噴水でゆっくり息抜きするのもお忘れなく。',
      },
    ],
  },

  // =========================================================================
  // 5. 通常・日常会話（重複回避の厚み＆街の生活感）
  // =========================================================================
  {
    id: 'general_daily_greeting',
    npcKind: 'citizen',
    category: 'general',
    priority: 52,
    pages: [
      {
        text: 'こんにちは！こうやって立ち話をするのも、街歩きならではの楽しみですよね。',
      },
      {
        text: 'この街は新しい建物と昔ながらの和の風景が並んでいるところが気に入っているんです。',
        choices: [
          {
            id: 'ask_city_vibe',
            label: '最近この街どう？',
            nextPages: [
              {
                text: '最近はコンビニも増えて便利になりましたし、東側の寺院や桜並木もますます綺麗になりましたよ。',
              },
            ],
          },
          {
            id: 'be_careful',
            label: '気をつけてね',
            nextPages: [
              {
                text: 'ありがとうございます！あなたも楽しい時間を過ごしてくださいね。',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'general_dog_lovers',
    npcKind: 'citizen',
    category: 'general',
    priority: 50,
    pages: [
      {
        text: 'この街で元気にお散歩しているワンちゃんたち、もう見かけましたか？',
      },
      {
        text: 'そっと近づいてなでてあげるとすごく嬉しそうにするので、見かけるたび癒やされています。',
      },
    ],
  },
  {
    id: 'general_bicycle_cruise',
    npcKind: 'citizen',
    category: 'general',
    priority: 50,
    pages: [
      {
        text: 'レトロな自転車で風を切って走るのも気持ち良さそうですよね。',
      },
      {
        text: '車だとちょっと入りにくい公園のそばや商店街の入口も、自転車ならすいっと行けて便利です。',
      },
    ],
  },
  {
    id: 'general_bus_and_cars',
    npcKind: 'citizen',
    category: 'general',
    priority: 54,
    pages: [
      {
        text: 'この街には路線バスや観光バスだけじゃなく、珍しいスポーツカーやクラシックカーも停まっているんですよ。',
      },
      {
        text: '車好きの人にとっては、街を歩くだけでもちょっとしたモーターショー気分ですね。',
        choices: [
          {
            id: 'ask_supercar',
            label: '珍しい車の噂を聞く',
            nextPages: [
              {
                text: 'スーパーカーやクラシックカーは街にそれぞれ1台だけの特別な車みたいですよ！',
              },
              {
                text: '見つけたら自宅のマイガレージに大切に保管しておくのも良さそうですね。',
              },
            ],
          },
          {
            id: 'safe_drive',
            label: '安全運転で行くよ',
            nextPages: [
              {
                text: 'それが一番です！スピードを出しすぎるとパトカーも来ちゃいますからね、お互い気をつけましょう。',
              },
            ],
          },
        ],
      },
    ],
  },
];

function matchesDialogueCondition(
  entry: DialogueEntry,
  ctx: DialogueContext,
  areaId: DialogueAreaId,
  weatherBand: DialogueWeatherBand,
): boolean {
  const npcKind = ctx.npcKind ?? 'citizen';
  if (entry.npcKind !== npcKind) return false;

  const cond = entry.condition;
  if (!cond) return true;

  if (cond.npcIds && !cond.npcIds.includes(ctx.npcId)) return false;
  if (cond.timeOfDay && !cond.timeOfDay.includes(ctx.timeOfDay)) return false;
  if (cond.weather && !cond.weather.includes(weatherBand)) return false;
  if (cond.areas && !cond.areas.includes(areaId)) return false;
  if (cond.minCityRank !== undefined && ctx.cityRankLevel < cond.minCityRank) {
    return false;
  }
  if (cond.maxCityRank !== undefined && ctx.cityRankLevel > cond.maxCityRank) {
    return false;
  }
  if (
    cond.minTotalClears !== undefined &&
    ctx.totalClears < cond.minTotalClears
  ) {
    return false;
  }
  if (cond.roles && (!ctx.npcRole || !cond.roles.includes(ctx.npcRole))) {
    return false;
  }
  if (
    cond.minTrustLevel !== undefined &&
    (ctx.trustLevel ?? 0) < cond.minTrustLevel
  ) {
    return false;
  }
  return true;
}

export interface DialogueHistoryState {
  recentGlobalIds: string[];
  recentByNpcId: Record<string, string[]>;
  selectionCount: number;
}

const MAX_RECENT_GLOBAL = 6;
const MAX_RECENT_PER_NPC = 4;

export function createDialogueHistoryState(): DialogueHistoryState {
  return {
    recentGlobalIds: [],
    recentByNpcId: {},
    selectionCount: 0,
  };
}

function pushRing(arr: string[], id: string, maxLen: number): void {
  const existingIdx = arr.indexOf(id);
  if (existingIdx >= 0) {
    arr.splice(existingIdx, 1);
  }
  arr.push(id);
  while (arr.length > maxLen) {
    arr.shift();
  }
}

/**
 * 状況一致候補から重複回避ローテーション付きで1件を選択し、履歴を更新する純粋関数。
 * - 直近グローバル履歴・同一NPC履歴の両方にない候補を最優先。
 * - 状況一致（エリア/天候/時間帯/進行度）を自然に優先しつつ、連続会話でも同じ文言に偏らない。
 */
export function selectNpcDialogue(
  ctx: DialogueContext,
  history: DialogueHistoryState,
  catalog: readonly DialogueEntry[] = CITIZEN_DIALOGUES,
): DialogueSelectionResult {
  const areaId = detectDialogueArea(ctx.playerX, ctx.playerZ);
  const weatherBand = normalizeDialogueWeather(ctx.weather);

  const matching: DialogueEntry[] = [];
  for (let i = 0; i < catalog.length; i += 1) {
    const entry = catalog[i];
    if (matchesDialogueCondition(entry, ctx, areaId, weatherBand)) {
      matching.push(entry);
    }
  }

  const pool = matching.length > 0 ? matching : catalog;
  const npcRecent = history.recentByNpcId[ctx.npcId] ?? [];
  const globalRecent = history.recentGlobalIds;
  const lastNpcId = npcRecent.length > 0 ? npcRecent[npcRecent.length - 1] : null;
  const lastGlobalId =
    globalRecent.length > 0 ? globalRecent[globalRecent.length - 1] : null;

  // Tier 0: 同一NPC履歴にもグローバル直近履歴にも含まれない候補
  const tier0: DialogueEntry[] = [];
  // Tier 1: 同一NPC履歴に含まれない候補
  const tier1: DialogueEntry[] = [];
  // Tier 2: 直前と異なる候補
  const tier2: DialogueEntry[] = [];

  for (let i = 0; i < pool.length; i += 1) {
    const e = pool[i];
    const inNpc = npcRecent.includes(e.id);
    const inGlobal = globalRecent.includes(e.id);
    if (!inNpc && !inGlobal) {
      tier0.push(e);
    }
    if (!inNpc) {
      tier1.push(e);
    }
    if (e.id !== lastNpcId && e.id !== lastGlobalId) {
      tier2.push(e);
    }
  }

  const activeTier =
    tier0.length > 0
      ? tier0
      : tier1.length > 0
        ? tier1
        : tier2.length > 0
          ? tier2
          : pool;

  // 優先度降順で並べ、最上位帯（maxPriority - 8 以内）から決定論的にローテーション選出
  const sorted = [...activeTier].sort((a, b) => b.priority - a.priority);
  const maxPriority = sorted[0]?.priority ?? 0;
  const topBand: DialogueEntry[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i].priority >= maxPriority - 8) {
      topBand.push(sorted[i]);
    }
  }

  const pickPool = topBand.length > 0 ? topBand : sorted;
  const seed =
    hashStringDeterministic(ctx.npcId) + history.selectionCount * 3;
  const chosen = pickPool[seed % pickPool.length] ?? pool[0];

  // 履歴記録
  history.selectionCount += 1;
  pushRing(history.recentGlobalIds, chosen.id, MAX_RECENT_GLOBAL);
  if (!history.recentByNpcId[ctx.npcId]) {
    history.recentByNpcId[ctx.npcId] = [];
  }
  pushRing(history.recentByNpcId[ctx.npcId], chosen.id, MAX_RECENT_PER_NPC);

  const defaultSpeaker = resolveCitizenSpeakerInfo(ctx.npcId, ctx.npcRole);
  return {
    dialogueId: chosen.id,
    category: chosen.category,
    speakerName: ctx.speakerNameOverride ?? defaultSpeaker.name,
    speakerSubtitle: ctx.speakerSubtitleOverride ?? defaultSpeaker.subtitle,
    areaId,
    areaLabel: DIALOGUE_AREA_LABELS[areaId],
    pages: chosen.pages,
  };
}

export type DialogueAdvanceOutcome = 'next_page' | 'awaiting_choice' | 'ended';

/**
 * 会話セッション管理コントローラ（毎フレームアロケーションゼロ・状態遷移のみ更新）。
 */
export class NpcDialogueSession {
  private readonly history: DialogueHistoryState = createDialogueHistoryState();
  private active = false;
  private activeNpcId: string | null = null;
  private speakerName = '';
  private speakerSubtitle = '';
  private areaLabel = '';
  private activePages: readonly DialoguePage[] = [];
  private pageIndex = 0;

  public isActive(): boolean {
    return this.active;
  }

  public getActiveNpcId(): string | null {
    return this.active ? this.activeNpcId : null;
  }

  public resetHistory(): void {
    this.history.recentGlobalIds.length = 0;
    this.history.recentByNpcId = {};
    this.history.selectionCount = 0;
  }

  public start(
    ctx: DialogueContext,
    catalog: readonly DialogueEntry[] = CITIZEN_DIALOGUES,
  ): DialogueSelectionResult {
    const selected = selectNpcDialogue(ctx, this.history, catalog);
    this.active = true;
    this.activeNpcId = ctx.npcId;
    this.speakerName = selected.speakerName;
    this.speakerSubtitle = selected.speakerSubtitle;
    this.areaLabel = selected.areaLabel;
    this.activePages = selected.pages;
    this.pageIndex = 0;
    return selected;
  }

  public advance(): DialogueAdvanceOutcome {
    if (!this.active) return 'ended';
    const curPage = this.activePages[this.pageIndex];
    if (curPage && curPage.choices && curPage.choices.length > 0) {
      return 'awaiting_choice';
    }
    if (this.pageIndex + 1 < this.activePages.length) {
      this.pageIndex += 1;
      return 'next_page';
    }
    this.close();
    return 'ended';
  }

  public selectChoice(choiceIndex: number): boolean {
    if (!this.active) return false;
    const curPage = this.activePages[this.pageIndex];
    const choices = curPage?.choices;
    if (!choices || choiceIndex < 0 || choiceIndex >= choices.length) {
      return false;
    }
    const chosen = choices[choiceIndex];
    if (!chosen || chosen.nextPages.length === 0) {
      this.close();
      return true;
    }
    this.activePages = chosen.nextPages;
    this.pageIndex = 0;
    return true;
  }

  public close(): boolean {
    const wasActive = this.active;
    this.active = false;
    this.activeNpcId = null;
    this.speakerName = '';
    this.speakerSubtitle = '';
    this.areaLabel = '';
    this.activePages = [];
    this.pageIndex = 0;
    return wasActive;
  }

  public buildStatusSnapshot(
    canTalk: boolean,
    nearbyNpcId: string | null,
    nearbySpeakerName: string,
    nearbyDistanceMeters: number,
  ): NpcDialogueStatusSnapshot {
    const curPage = this.active ? this.activePages[this.pageIndex] : undefined;
    const rawChoices = curPage?.choices;
    const choices: DialogueChoiceOption[] = rawChoices
      ? rawChoices.map((c) => ({ id: c.id, label: c.label }))
      : [];
    const totalPages = this.active ? this.activePages.length : 0;
    const isLastPage =
      this.active &&
      choices.length === 0 &&
      this.pageIndex + 1 >= totalPages;

    return {
      canTalk: !this.active && canTalk,
      nearbyNpcId: !this.active && canTalk ? nearbyNpcId : null,
      nearbySpeakerName: !this.active && canTalk ? nearbySpeakerName : '',
      nearbyDistanceMeters:
        !this.active && canTalk ? nearbyDistanceMeters : Infinity,
      active: this.active,
      activeNpcId: this.active ? this.activeNpcId : null,
      speakerName: curPage?.speaker ?? this.speakerName,
      speakerSubtitle: this.speakerSubtitle,
      areaLabel: this.areaLabel,
      text: curPage?.text ?? '',
      pageIndex: this.active ? this.pageIndex : 0,
      totalPages,
      choices,
      isLastPage,
    };
  }
}

export const INITIAL_NPC_DIALOGUE_STATUS: NpcDialogueStatusSnapshot = {
  canTalk: false,
  nearbyNpcId: null,
  nearbySpeakerName: '',
  nearbyDistanceMeters: Infinity,
  active: false,
  activeNpcId: null,
  speakerName: '',
  speakerSubtitle: '',
  areaLabel: '',
  text: '',
  pageIndex: 0,
  totalPages: 0,
  choices: [],
  isLastPage: false,
};
