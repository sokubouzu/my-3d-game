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

import type { NpcRelationRecord } from '../systems/saveSystem';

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
  | 'general'
  | 'story';

export interface DialogueChoiceOption {
  readonly id: string;
  readonly label: string;
}

export interface DialogueChoice extends DialogueChoiceOption {
  readonly nextPages: readonly DialoguePage[];
  /** PHASE 5-NPC3b: 重要NPCの信頼度変化量（一般市民では未使用） */
  readonly trustDelta?: number;
  /** PHASE 5-NPC3b: 初回選択時のみ信頼度を付与するための一意フラグID */
  readonly grantFlag?: string;
  /** PHASE 5-NPC3b: 選択肢完了時にストーリー段階を進行させる目標ステージ */
  readonly advanceStageTo?: number;
  /** PHASE 5-NPC3b: フラグなし選択でクールダウン付き信頼度加算を行うか */
  readonly cooldownTrust?: boolean;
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
  /** PHASE 5-NPC3b: 特定重要NPC専用フィルタ */
  readonly npcIds?: readonly string[];
  /** PHASE 5-NPC3b: 必要信頼度 */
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
  readonly areaLabelOverride?: string;
  readonly timeOfDay: DialogueTimeBand;
  readonly weather: DialogueWeatherInput;
  readonly playerX: number;
  readonly playerZ: number;
  readonly cityRankLevel: number;
  readonly totalClears: number;
  /** PHASE 5-NPC3b: 実績連動・信頼度・タイムスタンプ拡張 */
  readonly deliveryClears?: number;
  readonly busClears?: number;
  readonly timeAttackClears?: number;
  readonly storedGarageCount?: number;
  readonly trustLevel?: number;
  readonly nowMs?: number;
  /** PHASE 6-ISLAND3d: 黒潮号ミステリー完結済みフラグ */
  readonly kuroshioCompleted?: boolean;
}

export interface DialogueCompletionReward {
  readonly advanceStageTo?: number;
  readonly grantFlag?: string;
  readonly trustDelta?: number;
}

export interface DialogueSelectionResult {
  readonly dialogueId: string;
  readonly category: DialogueCategory;
  readonly npcKind: DialogueNpcKind;
  readonly speakerName: string;
  readonly speakerSubtitle: string;
  readonly areaId: DialogueAreaId;
  readonly areaLabel: string;
  readonly pages: readonly DialoguePage[];
  readonly onCompleteReward?: DialogueCompletionReward;
}

export interface NpcDialogueStatusSnapshot {
  /** 徒歩で近接（約2.8m以内）に会話可能なNPCがいるか */
  readonly canTalk: boolean;
  readonly nearbyNpcId: string | null;
  readonly nearbyNpcKind: DialogueNpcKind;
  readonly nearbySpeakerName: string;
  readonly nearbyDistanceMeters: number;
  /** 会話UIが展開中か */
  readonly active: boolean;
  readonly activeNpcId: string | null;
  readonly activeNpcKind: DialogueNpcKind;
  readonly speakerName: string;
  readonly speakerSubtitle: string;
  readonly areaLabel: string;
  /** PHASE 5-NPC3b: 重要NPC会話時のみ表示する信頼度情報（一般市民は 0 / ''） */
  readonly trustValue: number;
  readonly trustLevelLabel: string;
  readonly storyStage: number;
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

export interface ImportantNpcProfile {
  readonly id: 'npc_tanaka' | 'npc_sato';
  readonly name: string;
  readonly roleLabel: string;
  readonly homeX: number;
  readonly homeZ: number;
  readonly homeYaw: number;
  readonly preferredModelId: string;
  readonly heightMeters: number;
}

export interface TrustLevelInfo {
  readonly level: number;
  readonly label: string;
}

/**
 * PHASE 5-NPC3b: 常駐する重要NPC 2名の単一定義（既存共有モデル再利用・追加GLBゼロ）。
 * - 田中: 西大通り北側歩道（自宅 lot_nw_milestone 玄関・ガレージ動線と自販機/標識を完全回避した安全歩道）
 * - 佐藤: 北大通り西側歩道（北通りコンビニ＆バス停前の見つけやすい安全歩道）
 */
export const IMPORTANT_NPC_PROFILES: readonly ImportantNpcProfile[] = [
  {
    id: 'npc_tanaka',
    name: '田中',
    roleLabel: '街の案内人・商店連絡役',
    homeX: -33.2,
    homeZ: -9.4,
    homeYaw: 0.25,
    preferredModelId: 'ch09',
    heightMeters: 1.74,
  },
  {
    id: 'npc_sato',
    name: '佐藤',
    roleLabel: 'ベテランドライバー・交通通',
    homeX: -9.2,
    homeZ: -56.5,
    homeYaw: Math.PI / 2,
    preferredModelId: 'ch01',
    heightMeters: 1.76,
  },
];

const IMPORTANT_NPC_BY_ID: ReadonlyMap<string, ImportantNpcProfile> = new Map(
  IMPORTANT_NPC_PROFILES.map((p) => [p.id, p]),
);

export function getImportantNpcProfile(
  npcId: string,
): ImportantNpcProfile | null {
  return IMPORTANT_NPC_BY_ID.get(npcId) ?? null;
}

export function isImportantNpcId(npcId: string): boolean {
  return IMPORTANT_NPC_BY_ID.has(npcId);
}

/** PHASE 5-NPC3b: 信頼度数値（0..100）から控えめな日本語ランク表記を算出する */
export function resolveTrustLevelInfo(trust: number): TrustLevelInfo {
  const safe = Number.isFinite(trust) ? Math.max(0, Math.floor(trust)) : 0;
  if (safe >= 10) return { level: 4, label: '信頼できる仲間' };
  if (safe >= 6) return { level: 3, label: '頼れるご近所' };
  if (safe >= 3) return { level: 2, label: '顔なじみ' };
  if (safe >= 1) return { level: 1, label: '顔見知り' };
  return { level: 0, label: 'はじめまして' };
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
  const important = getImportantNpcProfile(npcId);
  if (important) {
    return { name: important.name, subtitle: important.roleLabel };
  }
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
    npcKind: ctx.npcKind ?? 'citizen',
    speakerName: ctx.speakerNameOverride ?? defaultSpeaker.name,
    speakerSubtitle: ctx.speakerSubtitleOverride ?? defaultSpeaker.subtitle,
    areaId,
    areaLabel: ctx.areaLabelOverride ?? DIALOGUE_AREA_LABELS[areaId],
    pages: chosen.pages,
  };
}

// ============================================================================
// PHASE 5-NPC3b: 重要NPC（田中・佐藤）信頼度ストア＆段階ストーリー会話ロジック
// ============================================================================

export const DEFAULT_TRUST_COOLDOWN_MS = 60_000;
const MAX_STORED_TRUST = 100;

export interface NpcRelationRewardInput {
  readonly incrementTalkCount?: boolean;
  readonly advanceStageTo?: number;
  readonly grantFlag?: string;
  readonly trustDelta?: number;
  readonly cooldownTrust?: boolean;
  readonly cooldownMs?: number;
  readonly nowMs?: number;
}

export interface NpcRelationRewardOutcome {
  readonly changed: boolean;
  readonly trustGained: number;
  readonly stageAdvanced: boolean;
  readonly flagAdded: boolean;
  readonly record: NpcRelationRecord;
}

function cloneRelationRecord(rec: NpcRelationRecord): NpcRelationRecord {
  return rec.lastTrustGainAt !== undefined
    ? {
        trust: rec.trust,
        talkCount: rec.talkCount,
        storyStage: rec.storyStage,
        seenFlags: [...rec.seenFlags],
        lastTrustGainAt: rec.lastTrustGainAt,
      }
    : {
        trust: rec.trust,
        talkCount: rec.talkCount,
        storyStage: rec.storyStage,
        seenFlags: [...rec.seenFlags],
      };
}

/**
 * PHASE 5-NPC3b: 重要NPCごとの信頼度・会話回数・ストーリー段階・既読フラグ管理ストア。
 * - 重複加算防止：一意フラグ（seenFlags）またはクールダウン（既定60秒）で連打による無限加算を遮断。
 * - 旧セーブ（npcRelations 未定義）読み込み時は安全に初期値補完。
 */
export class NpcRelationStore {
  private readonly records = new Map<string, NpcRelationRecord>();

  constructor(initial?: Record<string, NpcRelationRecord>) {
    if (initial) {
      this.loadFromSave(initial);
    }
  }

  public loadFromSave(saved?: Record<string, NpcRelationRecord>): void {
    this.records.clear();
    if (!saved) return;
    for (const [npcId, rec] of Object.entries(saved)) {
      if (!rec) continue;
      this.records.set(npcId, {
        trust: Math.max(0, Math.min(MAX_STORED_TRUST, Math.floor(rec.trust || 0))),
        talkCount: Math.max(0, Math.floor(rec.talkCount || 0)),
        storyStage: Math.max(0, Math.floor(rec.storyStage || 0)),
        seenFlags: Array.isArray(rec.seenFlags)
          ? Array.from(new Set(rec.seenFlags.filter((f) => typeof f === 'string')))
          : [],
        ...(typeof rec.lastTrustGainAt === 'number' &&
        Number.isFinite(rec.lastTrustGainAt) &&
        rec.lastTrustGainAt > 0
          ? { lastTrustGainAt: Math.floor(rec.lastTrustGainAt) }
          : {}),
      });
    }
  }

  public reset(): void {
    this.records.clear();
  }

  public getRelation(npcId: string): NpcRelationRecord {
    const existing = this.records.get(npcId);
    if (!existing) {
      return {
        trust: 0,
        talkCount: 0,
        storyStage: 0,
        seenFlags: [],
      };
    }
    return cloneRelationRecord(existing);
  }

  private getOrCreateMutable(npcId: string): NpcRelationRecord {
    let rec = this.records.get(npcId);
    if (!rec) {
      rec = {
        trust: 0,
        talkCount: 0,
        storyStage: 0,
        seenFlags: [],
      };
      this.records.set(npcId, rec);
    }
    return rec;
  }

  public applyReward(
    npcId: string,
    input: NpcRelationRewardInput,
  ): NpcRelationRewardOutcome {
    const rec = this.getOrCreateMutable(npcId);
    const nowMs =
      typeof input.nowMs === 'number' && Number.isFinite(input.nowMs)
        ? Math.floor(input.nowMs)
        : Date.now();
    let changed = false;
    let trustGained = 0;
    let stageAdvanced = false;
    let flagAdded = false;

    if (input.incrementTalkCount) {
      rec.talkCount += 1;
      changed = true;
    }

    if (
      typeof input.advanceStageTo === 'number' &&
      input.advanceStageTo > rec.storyStage
    ) {
      rec.storyStage = Math.floor(input.advanceStageTo);
      stageAdvanced = true;
      changed = true;
    }

    const delta =
      typeof input.trustDelta === 'number' &&
      Number.isFinite(input.trustDelta) &&
      input.trustDelta > 0
        ? Math.floor(input.trustDelta)
        : 0;

    if (input.grantFlag) {
      if (!rec.seenFlags.includes(input.grantFlag)) {
        rec.seenFlags.push(input.grantFlag);
        flagAdded = true;
        changed = true;
        if (delta > 0) {
          const nextTrust = Math.min(MAX_STORED_TRUST, rec.trust + delta);
          trustGained = nextTrust - rec.trust;
          rec.trust = nextTrust;
          if (trustGained > 0) {
            rec.lastTrustGainAt = nowMs;
          }
        }
      }
    } else if (delta > 0 && input.cooldownTrust) {
      const cooldownMs = Math.max(
        1000,
        input.cooldownMs ?? DEFAULT_TRUST_COOLDOWN_MS,
      );
      const last = rec.lastTrustGainAt ?? 0;
      if (last === 0 || nowMs - last >= cooldownMs) {
        const nextTrust = Math.min(MAX_STORED_TRUST, rec.trust + delta);
        trustGained = nextTrust - rec.trust;
        if (trustGained > 0) {
          rec.trust = nextTrust;
          rec.lastTrustGainAt = nowMs;
          changed = true;
        }
      }
    }

    return {
      changed,
      trustGained,
      stageAdvanced,
      flagAdded,
      record: cloneRelationRecord(rec),
    };
  }

  public exportForSave(): Record<string, NpcRelationRecord> {
    const out: Record<string, NpcRelationRecord> = {};
    for (const [npcId, rec] of this.records.entries()) {
      out[npcId] = cloneRelationRecord(rec);
    }
    return out;
  }
}

function getTimeGreetingPrefix(timeOfDay: DialogueTimeBand): string {
  switch (timeOfDay) {
    case 'morning':
      return 'おはようございます！朝の空気が気持ちいいですね。';
    case 'sunset':
      return 'お疲れさまです！夕焼けに染まる街並みもいい雰囲気ですね。';
    case 'night':
      return 'こんばんは！夜の街灯と提灯がきれいですね。';
    default:
      return 'こんにちは！今日もいいペースで街を歩いていますね。';
  }
}

function getWeatherComment(weather: DialogueWeatherInput): string {
  if (weather === 'rain') {
    return '本降りの雨で路面が滑りやすいので、運転も足元も気をつけてくださいね。';
  }
  if (weather === 'drizzle') {
    return 'しとしと小雨が降っていますね。雨上がりの匂いも悪くないですよ。';
  }
  if (weather === 'fog') {
    return '少し霧が出ていますね。見通しが落ちる場所はゆっくり進みましょう。';
  }
  if (weather === 'cloudy') {
    return '曇り空ですが涼しくて、散歩や配達にはちょうどいい陽気です。';
  }
  return '気持ちのいい晴れですね！遠くの富士山までくっきり見えますよ。';
}

function canUnlockTanakaStage2(
  ctx: DialogueContext,
  relation: NpcRelationRecord,
): boolean {
  if (relation.storyStage >= 2) return true;
  if (relation.storyStage < 1) return false;
  return (
    (ctx.deliveryClears ?? 0) >= 1 ||
    ctx.totalClears >= 2 ||
    ctx.cityRankLevel >= 2
  );
}

function canUnlockSatoStage2(
  ctx: DialogueContext,
  relation: NpcRelationRecord,
): boolean {
  if (relation.storyStage >= 2) return true;
  if (relation.storyStage < 1) return false;
  return (
    (ctx.busClears ?? 0) >= 1 ||
    (ctx.timeAttackClears ?? 0) >= 1 ||
    ctx.totalClears >= 2 ||
    ctx.cityRankLevel >= 2
  );
}

/**
 * PHASE 5-NPC3b: 重要NPC（田中・佐藤）の段階ストーリー会話ビルダー（Stage 0 / 1 / 2 + 選択肢分岐）。
 * 自由探索・自由運転・ミッション受注導線を一切奪わず、進行度・時間帯・天候に自然連動する。
 */
export function buildImportantNpcDialogue(
  ctx: DialogueContext,
  relation: NpcRelationRecord,
): DialogueSelectionResult | null {
  const profile = getImportantNpcProfile(ctx.npcId);
  if (!profile) return null;

  const areaId = detectDialogueArea(ctx.playerX, ctx.playerZ);
  const areaLabel = DIALOGUE_AREA_LABELS[areaId];
  const timeGreeting = getTimeGreetingPrefix(ctx.timeOfDay);
  const weatherNote = getWeatherComment(ctx.weather);

  if (profile.id === 'npc_tanaka') {
    // --- 田中 Stage 0: 初回出会い（街の案内・自宅＆ガレージ・配達＆名所紹介） ---
    if (relation.storyStage === 0) {
      return {
        dialogueId: 'tanaka_story_stage0',
        category: 'story',
        npcKind: 'important',
        speakerName: profile.name,
        speakerSubtitle: profile.roleLabel,
        areaId,
        areaLabel,
        onCompleteReward: {
          advanceStageTo: 1,
          grantFlag: 'tanaka_stage0_intro',
          trustDelta: 1,
        },
        pages: [
          {
            text: `${timeGreeting}はじめまして、この辺りの案内役をしている田中といいます。すぐそこの和モダンなマイホームへ引っ越してこられた方ですよね！`,
          },
          {
            text: '自宅のベッドで休憩すれば朝・昼・夕・夜を切り替えつつセーブできますし、隣りのガレージにお気に入りの車やバイクを保管することもできますよ。',
          },
          {
            text: '街には北と南のコンビニ、さくら中央公園、東側の日本寺院に提灯商店街、遠くには富士山まで見どころがいっぱいです。まずはどこから回りますか？',
            choices: [
              {
                id: 'tanaka_s0_explore',
                label: '街の名所や配達仕事を回ってみる！',
                advanceStageTo: 1,
                grantFlag: 'tanaka_stage0_intro',
                trustDelta: 1,
                nextPages: [
                  {
                    text: 'いいですね！画面のミッションメニューからコンビニ配達を引き受ければ、街の地理を覚えながら報酬も稼げますよ。',
                  },
                  {
                    text: '北大通りのコンビニ前には交通通の佐藤さんもいるので、車やバスの話を聞きたくなったらぜひ寄ってみてください。またいつでも声をかけてくださいね！',
                  },
                ],
              },
              {
                id: 'tanaka_s0_home',
                label: 'まずは自宅やガレージをのんびり見てみるよ',
                advanceStageTo: 1,
                grantFlag: 'tanaka_stage0_intro',
                trustDelta: 1,
                nextPages: [
                  {
                    text: 'それが一番です！リビングのテレビや2階の浴室までこだわった造りなので、ゆっくりくつろいでくださいね。',
                  },
                  {
                    text: '街歩きや配達のヒントが必要になったらいつでもここで待っています。これからよろしくお願いします！',
                  },
                ],
              },
            ],
          },
        ],
      };
    }

    // --- 田中 Stage 2: 実績連動（配達クリア／累計クリア／シティランク上昇後） ---
    if (canUnlockTanakaStage2(ctx, relation)) {
      const isFirstUnlock = relation.storyStage < 2;
      const deliveryCount = ctx.deliveryClears ?? 0;
      const openingText = isFirstUnlock
        ? `おおっ、お噂はかねがね聞いていますよ！シティランク Lv.${ctx.cityRankLevel}${
            deliveryCount > 0 ? `、配達も${deliveryCount}回達成` : ''
          }とは頼もしいですね！商店街のみんなもすっかり顔を覚えていますよ。`
        : `${timeGreeting}シティランク Lv.${ctx.cityRankLevel}の活躍ぶり、頼もしいですね。${weatherNote}`;

      return {
        dialogueId: isFirstUnlock
          ? 'tanaka_story_stage2_unlock'
          : 'tanaka_story_stage2_repeat',
        category: 'story',
        npcKind: 'important',
        speakerName: profile.name,
        speakerSubtitle: profile.roleLabel,
        areaId,
        areaLabel,
        onCompleteReward: isFirstUnlock
          ? {
              advanceStageTo: 2,
              grantFlag: 'tanaka_stage2_unlocked',
              trustDelta: 2,
            }
          : undefined,
        pages: [
          {
            text: openingText,
            choices: [
              {
                id: 'tanaka_s2_custom',
                label: '愛車カスタムや自宅の楽しみ方を聞く',
                advanceStageTo: 2,
                grantFlag: 'tanaka_s2_custom_tip',
                trustDelta: 1,
                nextPages: [
                  {
                    text: '報酬が貯まってきたら、ミッション画面のカスタム欄でボディペイントやクラクション音色を増やすのがおすすめですよ！',
                  },
                  {
                    text: 'マイカー呼び出し特典を解放しておくと、自宅ガレージに預けた愛車を街のどこからでも呼び寄せられて散策がぐっと快適になります。',
                  },
                ],
              },
              {
                id: 'tanaka_s2_future',
                label: '街のこれからやお店の噂を聞く',
                advanceStageTo: 2,
                grantFlag: 'tanaka_s2_future_shops',
                trustDelta: 1,
                nextPages: [
                  {
                    text: '東側の日本商店街や北・南のコンビニ周辺は、夕暮れから夜にかけて提灯やネオンが灯って特に賑やかになるんです。',
                  },
                  {
                    text: '商店街の旦那衆も「これから新しいお店や寄り道スポットがもっと増えたらいいね」と話していましたよ。あなたみたいな顔なじみがいると街も活気づきますね！',
                  },
                ],
              },
              {
                id: 'tanaka_s2_bye',
                label: 'また顔を出すよ',
                advanceStageTo: 2,
                cooldownTrust: true,
                trustDelta: 1,
                nextPages: [
                  {
                    text: 'ええ、いつでも大歓迎です！無理せず自分のペースで、この街の暮らしを楽しんでくださいね。',
                  },
                ],
              },
              ...(ctx.kuroshioCompleted
                ? [
                    {
                      id: 'tanaka_kuroshio_hero',
                      label: '🏆 黒潮号の大発見について話す',
                      advanceStageTo: 2,
                      cooldownTrust: true,
                      trustDelta: 1,
                      nextPages: [
                        {
                          text: 'おおっ、東側商店街のお店にも『東京ベイ新聞・号外』がずらっと貼られて大盛り上がりですよ！150年前の黒潮号が命を救った船だったなんて感動しました。',
                        },
                        {
                          text: '自宅リビングにも『蒼海の羅針盤』と額装の号外が飾ってあるそうですね！この街の自慢の英雄として、これからも頼りにしていますよ！',
                        },
                      ],
                    },
                  ]
                : []),
            ],
          },
        ],
      };
    }

    // --- 田中 Stage 1: 再会・街の活動中（3択分岐） ---
    return {
      dialogueId: 'tanaka_story_stage1',
      category: 'story',
      npcKind: 'important',
      speakerName: profile.name,
      speakerSubtitle: profile.roleLabel,
      areaId,
      areaLabel,
      pages: [
        {
          text: `${timeGreeting}${weatherNote} 何か知りたいことはありますか？`,
          choices: [
            {
              id: 'tanaka_s1_jobs',
              label: '仕事のヒントを聞く',
              grantFlag: 'tanaka_s1_jobs',
              trustDelta: 1,
              nextPages: [
                {
                  text: 'まずは「街なかクイック配達」から試すのが手軽ですよ。北通りコンビニ、この自宅前、中央駅南口広場を結ぶルートなので徒歩や自転車でも回れます！',
                },
                {
                  text: '配達やバス運行を重ねるとシティランクが上がっていきます。ひと段落したら自宅ベッドでセーブしておくのもお忘れなく！',
                },
              ],
            },
            {
              id: 'tanaka_s1_spots',
              label: '街の噂・名所を聞く',
              grantFlag: 'tanaka_s1_spots',
              trustDelta: 1,
              nextPages: [
                {
                  text: '北東の「さくら中央公園」は噴水や遊具が揃っていて、ブランコや滑り台でも実際に遊べるんですよ。東へ抜ければ朱色の鳥居と日本寺院、さらに先に提灯商店街があります。',
                },
                {
                  text: '晴れた日の見晴らしのいい通りからは大きな富士山も見えますし、街角のワンちゃんをなでたり自販機で一息つくのもおすすめです。',
                },
              ],
            },
            ...(ctx.kuroshioCompleted
              ? [
                  {
                    id: 'tanaka_kuroshio_hero',
                    label: '🏆 黒潮号の大発見について話す',
                    cooldownTrust: true,
                    trustDelta: 1,
                    nextPages: [
                      {
                        text: 'おおっ、東側商店街のお店にも『東京ベイ新聞・号外』がずらっと貼られて大盛り上がりですよ！150年前の黒潮号が命を救った船だったなんて感動しました。',
                      },
                      {
                        text: '自宅リビングにも『蒼海の羅針盤』と額装の号外が飾ってあるそうですね！この街の自慢の英雄として、これからも頼りにしていますよ！',
                      },
                    ],
                  },
                ]
              : []),
            {
              id: 'tanaka_s1_later',
              label: 'また話すよ',
              nextPages: [
                {
                  text: 'はい、いってらっしゃい！街で面白い発見があったら、また聞かせてくださいね。',
                },
              ],
            },
          ],
        },
      ],
    };
  }

  // =========================================================================
  // 佐藤（npc_sato）：ベテランドライバー・交通通（北通りコンビニ＆バス停前）
  // =========================================================================
  if (profile.id === 'npc_sato') {
    // --- 佐藤 Stage 0: 初回出会い（安全運転・バス運行・タイムアタック・希少車紹介） ---
    if (relation.storyStage === 0) {
      return {
        dialogueId: 'sato_story_stage0',
        category: 'story',
        npcKind: 'important',
        speakerName: profile.name,
        speakerSubtitle: profile.roleLabel,
        areaId,
        areaLabel,
        onCompleteReward: {
          advanceStageTo: 1,
          grantFlag: 'sato_stage0_intro',
          trustDelta: 1,
        },
        pages: [
          {
            text: `${timeGreeting}おっ、新しい顔だね。俺は佐藤、この街の道路とバス路線を知り尽くしてるベテランドライバーさ。`,
          },
          {
            text: 'この北通りコンビニ前は市内循環バスの大事な停留所なんだ。車やバイクで流すのも最高だけど、路線バスや観光バスを運転して定時停車に挑戦するのも奥が深いぞ。',
          },
          {
            text: 'それに外周道路のタイムアタックや、街に1台だけ停まってる希少なスポーツカー＆クラシックカーの話もある。運転まわりで気になることはあるかい？',
            choices: [
              {
                id: 'sato_s0_drive',
                label: '安全運転やバス運行に挑戦してみたい！',
                advanceStageTo: 1,
                grantFlag: 'sato_stage0_intro',
                trustDelta: 1,
                nextPages: [
                  {
                    text: 'いい心がけだ！街なかでは速度モードをエコや街乗りにしておくと、信号や横断歩道でもピタッと気持ちよく止まれるぞ。',
                  },
                  {
                    text: 'バス停ゾーンではゆっくり減速して停車すると安全運転ボーナスも狙える。走ってみてコツが欲しくなったら、またここで声をかけてくれ！',
                  },
                ],
              },
              {
                id: 'sato_s0_cars',
                label: '1台限定の希少車やカスタムが気になる！',
                advanceStageTo: 1,
                grantFlag: 'sato_stage0_intro',
                trustDelta: 1,
                nextPages: [
                  {
                    text: 'へへっ、車好きなら見逃せないよな！この街のどこかにスーパーカーとクラシックカーが1台ずつ駐まっているんだ。見つけたら自宅ガレージに収めるのも粋だぞ。',
                  },
                  {
                    text: '稼いだお金でペイントやホーンもカスタムできるからな。詳しい話が聞きたくなったら、いつでもこのバス停前へ来な！',
                  },
                ],
              },
            ],
          },
        ],
      };
    }

    // --- 佐藤 Stage 2: 実績連動（バス運行／タイムアタック／累計クリア／シティランク上昇後） ---
    if (canUnlockSatoStage2(ctx, relation)) {
      const isFirstUnlock = relation.storyStage < 2;
      const busClears = ctx.busClears ?? 0;
      const taClears = ctx.timeAttackClears ?? 0;
      const achievementNote =
        busClears > 0 && taClears > 0
          ? `バス運行${busClears}回にタイムアタック${taClears}回`
          : busClears > 0
            ? `バス運行を${busClears}回も完璧にこなした`
            : taClears > 0
              ? `タイムアタックを${taClears}回も走り切った`
              : `シティランク Lv.${ctx.cityRankLevel}まで腕を上げた`;

      const openingText = isFirstUnlock
        ? `おおっ、見事なハンドルさばきだったな！${achievementNote}って話はもうドライバー仲間のあいだで広まってるぞ。すっかり一人前のプロだ！`
        : `${timeGreeting}相変わらずいい目をしてるな、ベテランの仲間入りだ。${weatherNote}`;

      return {
        dialogueId: isFirstUnlock
          ? 'sato_story_stage2_unlock'
          : 'sato_story_stage2_repeat',
        category: 'story',
        npcKind: 'important',
        speakerName: profile.name,
        speakerSubtitle: profile.roleLabel,
        areaId,
        areaLabel,
        onCompleteReward: isFirstUnlock
          ? {
              advanceStageTo: 2,
              grantFlag: 'sato_stage2_unlocked',
              trustDelta: 2,
            }
          : undefined,
        pages: [
          {
            text: openingText,
            choices: [
              {
                id: 'sato_s2_rare',
                label: '1台限定の希少車＆愛車カスタムの秘話を聞く',
                advanceStageTo: 2,
                grantFlag: 'sato_s2_rare_cars',
                trustDelta: 1,
                nextPages: [
                  {
                    text: '街に1台ずつのスーパーカーとクラシックカーは、塗装を変えるだけでガラッと表情が変わるんだ。パールホワイトやミッドナイトブルーにすると夜の街灯に映えるぞ。',
                  },
                  {
                    text: '自宅ガレージの4スロットにお気に入りを並べて、気分に合わせてホーンの音色まで選ぶのが俺たちドライバーの密かな楽しみさ！',
                  },
                ],
              },
              {
                id: 'sato_s2_pro',
                label: 'プロ流のコーナリング＆定時運行術を聞く',
                advanceStageTo: 2,
                grantFlag: 'sato_s2_pro_drive',
                trustDelta: 1,
                nextPages: [
                  {
                    text: '外周道路の高速コーナーは進入前にアクセルを少し抜いて、クリップを過ぎた瞬間からじわっと加速すると車体がブレないんだ。雨の日は特に早めのブレーキが効くぞ。',
                  },
                  {
                    text: 'バスの車体は長いからな、交差点では少し大きめに回って歩行者や信号を確認する。それだけで無事故の安全運転ボーナスが安定して取れるようになるさ！',
                  },
                ],
              },
              {
                id: 'sato_s2_bye',
                label: '安全運転で行ってくるよ',
                advanceStageTo: 2,
                cooldownTrust: true,
                trustDelta: 1,
                nextPages: [
                  {
                    text: 'おう、その意気だ！いい風を切って走ってきな。またいつでも寄ってくれよ！',
                  },
                ],
              },
              ...(ctx.kuroshioCompleted
                ? [
                    {
                      id: 'sato_kuroshio_hero',
                      label: '🏆 黒潮号の大発見について話す',
                      advanceStageTo: 2,
                      cooldownTrust: true,
                      trustDelta: 1,
                      nextPages: [
                        {
                          text: '見たぞ！さくら中央駅前のニュースビジョンが赤と金の速報に切り替わってるじゃないか！テレビの特番までやってて本当にすごいな！',
                        },
                        {
                          text: '英雄VIPパスで竹芝からしおかぜじまへの船が永久無料になったんだってな。これからも安全運転で、海も街も思いっきり楽しめよ！',
                        },
                      ],
                    },
                  ]
                : []),
            ],
          },
        ],
      };
    }

    // --- 佐藤 Stage 1: 再会・街の活動中（3択分岐） ---
    return {
      dialogueId: 'sato_story_stage1',
      category: 'story',
      npcKind: 'important',
      speakerName: profile.name,
      speakerSubtitle: profile.roleLabel,
      areaId,
      areaLabel,
      pages: [
        {
          text: `${timeGreeting}${weatherNote} 今日もハンドルの調子はどうだい？`,
          choices: [
            {
              id: 'sato_s1_driving',
              label: '運転・バス運行・タイムアタックのコツを聞く',
              grantFlag: 'sato_s1_driving',
              trustDelta: 1,
              nextPages: [
                {
                  text: 'バス運行は中央駅南口のターミナルから路線バスや観光バスに乗り込めばすぐ始められるぞ。停留所マークの中でしっかり減速停車するのがポイントだ。',
                },
                {
                  text: 'スピード勝負なら外周道路のタイムアタックだな。速度モードをスポーツに切り替えれば本来の加速力を引き出せるぞ！',
                },
              ],
            },
            {
              id: 'sato_s1_cars',
              label: '希少車やマイカーカスタムの話を聞く',
              grantFlag: 'sato_s1_cars',
              trustDelta: 1,
              nextPages: [
                {
                  text: 'この街には1台限定のスーパーカーとクラシックカーが隠れた名車みたいに駐まっているんだ。大通りや新都心・広場あたりを探してみると面白いぞ。',
                },
                {
                  text: 'お気に入りの車は西ニュータウンの自宅ガレージに4台まで保管できる。ミッション報酬でボディカラーやホーンを解放して自分仕様に仕上げてみな！',
                },
              ],
            },
            ...(ctx.kuroshioCompleted
              ? [
                  {
                    id: 'sato_kuroshio_hero',
                    label: '🏆 黒潮号の大発見について話す',
                    cooldownTrust: true,
                    trustDelta: 1,
                    nextPages: [
                      {
                        text: '見たぞ！さくら中央駅前のニュースビジョンが赤と金の速報に切り替わってるじゃないか！テレビの特番までやってて本当にすごいな！',
                      },
                      {
                        text: '英雄VIPパスで竹芝からしおかぜじまへの船が永久無料になったんだってな。これからも安全運転で、海も街も思いっきり楽しめよ！',
                      },
                    ],
                  },
                ]
              : []),
            {
              id: 'sato_s1_later',
              label: 'また話すよ',
              nextPages: [
                {
                  text: 'よし、気をつけてな！信号と横断歩道には目を配っていけよ。',
                },
              ],
            },
          ],
        },
      ],
    };
  }

  return null;
}

export type DialogueAdvanceOutcome = 'next_page' | 'awaiting_choice' | 'ended';

/**
 * 会話セッション管理コントローラ（毎フレームアロケーションゼロ・状態遷移のみ更新）。
 * PHASE 5-NPC3b: 重要NPCの段階ストーリー進行・信頼度管理・セーブ連動を統合。
 */
export class NpcDialogueSession {
  private readonly history: DialogueHistoryState = createDialogueHistoryState();
  private readonly relations: NpcRelationStore = new NpcRelationStore();
  private active = false;
  private activeNpcId: string | null = null;
  private activeNpcKind: DialogueNpcKind = 'citizen';
  private speakerName = '';
  private speakerSubtitle = '';
  private areaLabel = '';
  private activePages: readonly DialoguePage[] = [];
  private pageIndex = 0;
  private pendingCompleteReward: DialogueCompletionReward | null = null;
  private relationsDirty = false;

  public isActive(): boolean {
    return this.active;
  }

  public getActiveNpcId(): string | null {
    return this.active ? this.activeNpcId : null;
  }

  public loadRelations(saved?: Record<string, NpcRelationRecord>): void {
    this.relations.loadFromSave(saved);
    this.relationsDirty = false;
  }

  public exportRelations(): Record<string, NpcRelationRecord> {
    return this.relations.exportForSave();
  }

  public getRelation(npcId: string): NpcRelationRecord {
    return this.relations.getRelation(npcId);
  }

  /** 直近の会話開始・選択・完了で信頼度または会話記憶が変化したかを返し、フラグを消費する */
  public consumeRelationsDirty(): boolean {
    const dirty = this.relationsDirty;
    this.relationsDirty = false;
    return dirty;
  }

  public resetHistory(): void {
    this.history.recentGlobalIds.length = 0;
    this.history.recentByNpcId = {};
    this.history.selectionCount = 0;
  }

  public resetRelations(): void {
    this.relations.reset();
    this.relationsDirty = false;
  }

  public start(
    ctx: DialogueContext,
    catalog: readonly DialogueEntry[] = CITIZEN_DIALOGUES,
  ): DialogueSelectionResult {
    const isImportant =
      ctx.npcKind === 'important' || isImportantNpcId(ctx.npcId);

    let selected: DialogueSelectionResult;
    if (isImportant) {
      const relationBefore = this.relations.getRelation(ctx.npcId);
      const built = buildImportantNpcDialogue(ctx, relationBefore);
      if (built) {
        selected = built;
        const startOutcome = this.relations.applyReward(ctx.npcId, {
          incrementTalkCount: true,
          nowMs: ctx.nowMs,
        });
        if (startOutcome.changed) {
          this.relationsDirty = true;
        }
      } else {
        selected = selectNpcDialogue(ctx, this.history, catalog);
      }
    } else {
      selected = selectNpcDialogue(ctx, this.history, catalog);
    }

    this.active = true;
    this.activeNpcId = ctx.npcId;
    this.activeNpcKind = selected.npcKind;
    this.speakerName = selected.speakerName;
    this.speakerSubtitle = selected.speakerSubtitle;
    this.areaLabel = selected.areaLabel;
    this.activePages = selected.pages;
    this.pageIndex = 0;
    this.pendingCompleteReward = selected.onCompleteReward ?? null;
    return selected;
  }

  private applyPendingCompletionReward(nowMs?: number): void {
    if (!this.pendingCompleteReward || !this.activeNpcId) return;
    const reward = this.pendingCompleteReward;
    this.pendingCompleteReward = null;
    if (this.activeNpcKind !== 'important') return;
    const outcome = this.relations.applyReward(this.activeNpcId, {
      advanceStageTo: reward.advanceStageTo,
      grantFlag: reward.grantFlag,
      trustDelta: reward.trustDelta,
      nowMs,
    });
    if (outcome.changed) {
      this.relationsDirty = true;
    }
  }

  public advance(nowMs?: number): DialogueAdvanceOutcome {
    if (!this.active) return 'ended';
    const curPage = this.activePages[this.pageIndex];
    if (curPage && curPage.choices && curPage.choices.length > 0) {
      return 'awaiting_choice';
    }
    if (this.pageIndex + 1 < this.activePages.length) {
      this.pageIndex += 1;
      return 'next_page';
    }
    this.applyPendingCompletionReward(nowMs);
    this.close();
    return 'ended';
  }

  public selectChoice(choiceIndex: number, nowMs?: number): boolean {
    if (!this.active) return false;
    const curPage = this.activePages[this.pageIndex];
    const choices = curPage?.choices;
    if (!choices || choiceIndex < 0 || choiceIndex >= choices.length) {
      return false;
    }
    const chosen = choices[choiceIndex];
    if (!chosen) return false;

    if (this.activeNpcKind === 'important' && this.activeNpcId) {
      if (
        chosen.grantFlag ||
        chosen.advanceStageTo !== undefined ||
        (chosen.cooldownTrust && (chosen.trustDelta ?? 0) > 0)
      ) {
        const outcome = this.relations.applyReward(this.activeNpcId, {
          advanceStageTo: chosen.advanceStageTo,
          grantFlag: chosen.grantFlag,
          trustDelta: chosen.trustDelta,
          cooldownTrust: chosen.cooldownTrust,
          nowMs,
        });
        if (outcome.changed) {
          this.relationsDirty = true;
        }
      }
    }

    if (chosen.nextPages.length === 0) {
      this.applyPendingCompletionReward(nowMs);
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
    this.activeNpcKind = 'citizen';
    this.speakerName = '';
    this.speakerSubtitle = '';
    this.areaLabel = '';
    this.activePages = [];
    this.pageIndex = 0;
    this.pendingCompleteReward = null;
    return wasActive;
  }

  public buildStatusSnapshot(
    canTalk: boolean,
    nearbyNpcId: string | null,
    nearbySpeakerName: string,
    nearbyDistanceMeters: number,
    nearbyNpcKind: DialogueNpcKind = 'citizen',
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

    let trustValue = 0;
    let trustLevelLabel = '';
    let storyStage = 0;
    if (this.active && this.activeNpcKind === 'important' && this.activeNpcId) {
      const rel = this.relations.getRelation(this.activeNpcId);
      trustValue = rel.trust;
      trustLevelLabel = resolveTrustLevelInfo(rel.trust).label;
      storyStage = rel.storyStage;
    }

    return {
      canTalk: !this.active && canTalk,
      nearbyNpcId: !this.active && canTalk ? nearbyNpcId : null,
      nearbyNpcKind: !this.active && canTalk ? nearbyNpcKind : 'citizen',
      nearbySpeakerName: !this.active && canTalk ? nearbySpeakerName : '',
      nearbyDistanceMeters:
        !this.active && canTalk ? nearbyDistanceMeters : Infinity,
      active: this.active,
      activeNpcId: this.active ? this.activeNpcId : null,
      activeNpcKind: this.active ? this.activeNpcKind : 'citizen',
      speakerName: curPage?.speaker ?? this.speakerName,
      speakerSubtitle: this.speakerSubtitle,
      areaLabel: this.areaLabel,
      trustValue,
      trustLevelLabel,
      storyStage,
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
  nearbyNpcKind: 'citizen',
  nearbySpeakerName: '',
  nearbyDistanceMeters: Infinity,
  active: false,
  activeNpcId: null,
  activeNpcKind: 'citizen',
  speakerName: '',
  speakerSubtitle: '',
  areaLabel: '',
  trustValue: 0,
  trustLevelLabel: '',
  storyStage: 0,
  text: '',
  pageIndex: 0,
  totalPages: 0,
  choices: [],
  isLastPage: false,
};
