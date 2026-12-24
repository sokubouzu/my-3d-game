/**
 * PHASE 6-ISLAND3a / 3b / 3c: 大型歴史ミステリー『消えた黒潮号と、しおかぜじまの真実』純粋ロジックリーフモジュール。
 * - Three.js・DOM・他モジュールに一切依存しない（循環参照・TDZ 完全ゼロ、Node --experimental-strip-types 単体テスト直接実行可）。
 * - 既存の8種宝探し（islandTreasure）とは完全に独立したデータ構造＆セーブ領域で管理する。
 * - 3b で第3幕（うみづり封印ボトル・断片③「潮目」）＆第4幕（水上バイク×サメ海域の紅い封印海標3基・断片④「誓い」）を実装。
 * - 3c で最終幕（時系列紋章パズル・クロシオ船長の遺言・東京ベイ新聞号外＆速報・報奨金 ¥40,000 二重防止・『蒼海の羅針盤』永続能力・ゴールド仕様切替）を実装。
 * - 後続フェーズ（3d: 自宅テレビ・リビング展示・竹芝＆街中への波及）では `stage === 'completed'` と `completedAtIso` をそのまま参照可能。
 */

export type KuroshioStage =
  | 'not_started'
  | 'act1_stone'
  | 'act2_binoculars'
  | 'act3_ready'
  | 'act4_buoys'
  | 'final_vault'
  | 'completed';

export type KuroshioFragmentId = 'arashi' | 'todai' | 'shiome' | 'chikai';

export type KuroshioBuoyId =
  | 'buoy_shark_patrol'
  | 'buoy_cove_offshore'
  | 'buoy_lighthouse_offshore';

export interface KuroshioSealedBuoyDef {
  readonly id: KuroshioBuoyId;
  readonly index: 1 | 2 | 3;
  readonly name: string;
  readonly areaLabel: string;
  readonly x: number;
  readonly z: number;
  readonly triggerRadiusM: number;
  readonly nearJumpRampHint?: string;
}

export interface KuroshioBuoyTouchOutcome {
  readonly clearedNow: boolean;
  readonly allClearedNow: boolean;
  readonly touchedBuoy: KuroshioSealedBuoyDef | null;
  readonly boostGain: number;
  readonly clearedCount: number;
  readonly totalCount: number;
  readonly nextState: KuroshioMysterySaveRecord;
}

export interface KuroshioMysterySaveRecord {
  stage: KuroshioStage;
  discoveredClueIds: string[];
  foundFragments: KuroshioFragmentId[];
  clearedBuoyIds: string[];
  compassUnlocked: boolean;
  watercraftGoldSkin: boolean;
  rewardClaimed: boolean;
  completedAtIso?: string;
}

export type KuroshioInteractableKind =
  | 'none'
  | 'prologue_stand'
  | 'forest_stone'
  | 'cove_vault'
  | 'takeshiba_board'
  | 'city_news_vision';

export interface KuroshioNearbyInteractable {
  readonly kind: KuroshioInteractableKind;
  readonly label: string;
  readonly verb: string;
  readonly distanceMeters: number;
}

export interface KuroshioClueDef {
  readonly id: string;
  readonly npcRole: string;
  readonly speakerLabel: string;
  readonly areaLabel: string;
  readonly title: string;
  readonly summary: string;
  readonly dialogueLine: string;
  readonly dialogueSubLine: string;
  readonly choiceLabel: string;
}

export interface KuroshioFragmentDef {
  readonly id: KuroshioFragmentId;
  readonly order: 1 | 2 | 3 | 4;
  readonly shortName: string;
  readonly fullTitle: string;
  readonly icon: string;
  readonly emblemColor: string;
  readonly glowColorHex: number;
  readonly availableInPhase3a: boolean;
  readonly sourceLabel: string;
  readonly inscription: string;
  readonly summary: string;
  readonly lockedHint: string;
}

export interface KuroshioStageGuide {
  readonly stage: KuroshioStage;
  readonly actBadge: string;
  readonly title: string;
  readonly objective: string;
  readonly cipherTitle: string;
  readonly cipherLines: readonly string[];
  readonly hints: readonly [string, string, string];
  readonly nextPhaseNote?: string;
}

export interface KuroshioForestStoneOutcome {
  readonly outcome: 'not_started' | 'day_unreadable' | 'decoded_now' | 'already_decoded';
  readonly nextState: KuroshioMysterySaveRecord;
  readonly newlyFoundFragment: KuroshioFragmentId | null;
  readonly title: string;
  readonly subtitle: string;
  readonly bodyLines: readonly string[];
  readonly cipherTitle?: string;
  readonly cipherLines?: readonly string[];
}

export type KuroshioBinocularLockMode =
  | 'none'
  | 'foreshadow'
  | 'need_zoom'
  | 'locking'
  | 'decoded_now'
  | 'already_decoded';

export interface KuroshioBinocularLockInput {
  readonly stage: KuroshioStage;
  readonly camX: number;
  readonly camY: number;
  readonly camZ: number;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly zoom: 1 | 2 | 4;
  readonly dtSec: number;
  readonly prevHoldSec: number;
}

export interface KuroshioBinocularLockResult {
  readonly mode: KuroshioBinocularLockMode;
  readonly holdSec: number;
  readonly progress01: number;
  readonly angleDeg: number;
  readonly badgeLabel: string;
  readonly message: string;
  readonly subMessage: string;
}

export interface KuroshioVaultMessage {
  readonly foundCount: number;
  readonly totalCount: number;
  readonly title: string;
  readonly subtitle: string;
  readonly bodyLines: readonly string[];
}

export interface KuroshioPrologueContent {
  readonly title: string;
  readonly subtitle: string;
  readonly bodyLines: readonly string[];
  readonly cipherTitle: string;
  readonly cipherLines: readonly string[];
}

export interface KuroshioVaultPuzzleEvalResult {
  readonly complete: boolean;
  readonly solved: boolean;
  readonly correctPositionCount: number;
  readonly feedbackTitle: string;
  readonly feedbackMessage: string;
}

export interface KuroshioFinaleCompletionOutcome {
  readonly completedNow: boolean;
  readonly rewardYen: number;
  readonly nextState: KuroshioMysterySaveRecord;
}

export interface KuroshioSeaMasterPassives {
  readonly boostRegenMultiplier: number;
  readonly naburaCooldownMultiplier: number;
  readonly naburaDurationMultiplier: number;
  readonly fishingRareBonus: number;
  readonly watercraftSpeedMultiplier: number;
  readonly watercraftJumpMultiplier: number;
}

export const KUROSHIO_TOTAL_FRAGMENTS = 4;

/** PHASE 6-ISLAND3c: 最終幕報酬・永続能力・ゴールド仕様定数 */
export const KUROSHIO_COMPLETION_REWARD_YEN = 40000;
export const KUROSHIO_COMPASS_BOOST_REGEN_MUL = 1.2;
export const KUROSHIO_COMPASS_NABURA_COOLDOWN_MUL = 0.72;
export const KUROSHIO_COMPASS_NABURA_DURATION_MUL = 1.15;
export const KUROSHIO_COMPASS_FISHING_RARE_BONUS = 0.22;
export const KUROSHIO_GOLD_WATERCRAFT_SPEED_MUL = 1.07;
export const KUROSHIO_GOLD_WATERCRAFT_JUMP_MUL = 1.07;

/**
 * PHASE 6-ISLAND3c: 時系列推理・紋章パズル正解順（既存4断片本文から一意に導出）
 * 1. arashi（嵐）: 150年前の嵐の夜、飢饉の村へ米と薬を運んだ救済船『黒潮号』の航海
 * 2. shiome（潮目）: 同じ嵐の夜、村人を守るため自らおとりとなって入り江に船を沈め、3つの紅い海標をサメの縄張りに浮かべた
 * 3. todai（灯台）: 黒潮号に救われた村の少年が成長し、初代灯台守となって最後の鍵のボトルを海へ託した
 * 4. chikai（誓い）: 150年後の勇気ある者がサメの縄張りを越え、4つの紋章を灯して真実の扉を開ける誓い
 */
export const KUROSHIO_VAULT_PUZZLE_ANSWER: readonly [
  KuroshioFragmentId,
  KuroshioFragmentId,
  KuroshioFragmentId,
  KuroshioFragmentId,
] = ['arashi', 'shiome', 'todai', 'chikai'];

export const KUROSHIO_VAULT_PUZZLE_HINTS: readonly [string, string, string] = [
  'みつけた じゅんばん ではなく、「150ねんまえ に じっさい に おきた じゅんばん」に ならべよう！ さいしょ は あらし の よる、さいご は みらい（いま）の ちかい だよ。',
  '『嵐』と『潮目』は おなじ あらし の よる の できごと！ その あと、たすけられた しょうねん が おおきく なって『灯台』もり に なったよ。',
  '1ばんめ『嵐（あらし）』→ 2ばんめ『潮目（しおめ）』→ 3ばんめ『灯台（とうだい）』→ 4ばんめ『誓い（ちかい）』の じゅんばん に セットしよう！',
];

/** クロシオ船長と初代灯台守からの最後の遺言 */
export const KUROSHIO_CAPTAIN_WILL_CONTENT = {
  badge: '👑 しん の ほうもつこ かいじょう！',
  title: 'クロシオせんちょう の さいご の いごん',
  subtitle: '150ねん の とき を こえて とどいた、ほんとう の しんじつ',
  bodyLines: [
    '「とびら を ひらいた ゆうき ある もの よ、よくぞ 4つ の もんしょう の じゅんばん を みぬいて くれた。」',
    '「あらし の よる、われら『黒潮号』は むらびと の いのち を まもるため おとり と なり、ここ に ふね と きろく を のこした。」',
    '「そして われら に すくわれた しょうねん が、この しま の しょだい とうだいもり と なって、150ねんご の きみ へ みち を つないで くれたのだ。」',
    '「この『蒼海（そうかい）の 羅針盤（らしんばん）』と たから は、うみ と まち の みらい を ひらく きみ に たくす――」',
  ],
  signature: '―― 黒潮号 船長 クロシオ ＆ 初代灯台守 より',
} as const;

/** 『東京ベイ新聞・号外』紙面コンテンツ */
export const KUROSHIO_NEWSPAPER_EXTRA_CONTENT = {
  mastheadTitle: '東京ベイ新聞',
  mastheadKana: 'とうきょうベイ しんぶん',
  stampLabel: '号外',
  headline: '世紀の大発見！ 150年の謎「黒潮号の秘宝」ついに解明！',
  subheadline: '悪名高き海賊ではなく、嵐の東京湾を救った「命の運び屋」だった',
  leadParagraph:
    '【しおかぜじま発】明治のはじめ、大嵐の東京湾で姿を消した帆船「黒潮号（くろしおごう）」をめぐる150年来の謎が、このほど しおかぜじま で ついに解き明かされた。海賊と恐れられてきた乗組員たちは、実は飢饉に苦しむ村へ米と薬を届けた「命の救済船」だったという驚きの真実が明らかになり、島も街も大きな祝福ムードに包まれている。',
  articleParagraphs: [
    '発見者は、しおかぜじまに隠された4つの試練――①夜の森で青白く浮かび上がる石碑、②灯台の4倍双眼鏡でしか読めない沖合300°の真鍮プレート、③ナブラと夜の入り江に眠っていた封印ボトル、④ホオジロザメが守る沖合の3つの紅い海標――をすべて突破。',
    'さらに海賊の入り江奥「黒潮の封印石碑」の前で、150年前の出来事を「嵐 → 潮目 → 灯台 → 誓い」の正しい歴史順へと推理・セットし、重厚な鉄扉の封印を見事開錠した。扉の奥からは黄金の宝箱とともに、真鍮と蒼色ガラスで輝く伝説の『蒼海の羅針盤』が姿を現した。',
  ],
  museumSpeaker: '東京湾歴史博物館・館長',
  museumComment:
    '「150年前の東京湾の歴史を書き換える世紀の発見です！ 発見者には報奨金 40,000円 と、伝説の『蒼海の羅針盤』の永久保管権を贈呈します！」',
  rewards: [
    { icon: '💰', label: '報奨金 ¥40,000', sub: 'はっけん ほうしょうきん' },
    { icon: '🧭', label: '蒼海の羅針盤', sub: 'うみの たつじん パッシブ' },
    { icon: '🚤', label: 'クロシオ・ゴールド', sub: 'とくべつ すいじょうバイク' },
    { icon: '🎫', label: '船賃 永久無料', sub: 'たけしば⇄しま 英雄VIPパス' },
    { icon: '🗺️', label: 'クイック移動解放', sub: 'ぜんたいマップ から すぐ いどう' },
  ],
} as const;

/** 号外後のテレビ局風ニュース速報テロップ（約12秒） */
export const KUROSHIO_NEWS_TICKER_TEXT =
  '【速報】しおかぜじまで150年前の秘宝「黒潮号の真実」発見！ 東京湾歴史博物館が特別展示を発表 ―― 街のテレビや竹芝でも話題沸騰！';

/** 第3幕：うみづり連動『黒潮号の封印ボトル』定数 */
export const KUROSHIO_SEALED_BOTTLE_SPECIES_ID = 'kuroshio_sealed_bottle' as const;
export const KUROSHIO_ACT3_COVE_SPOT_ID = 'cove_rock' as const;

/** 第4幕：水上バイク×サメ海域『3つの紅い封印海標（ブイ）』定数 */
export const KUROSHIO_BUOY_TRIGGER_RADIUS_M = 5.5;
export const KUROSHIO_BUOY_BOOST_RECOVERY = 35;
export const KUROSHIO_TOTAL_BUOYS = 3;

/**
 * 紅い封印海標 3 基の事前検証済み沖合座標（深水海域・既存コース/ジャンプ台/障害ブイ/岩/桟橋/離れ岩から全離隔済み）
 * - buoy_shark_patrol (64, 38): サメ回遊楕円内 (dShark=20.6m), shore=+21.3m, minRing=14.4m, minRamp=15.2m
 * - buoy_cove_offshore (68, -24): 海賊の入り江沖 (dShark=42.0m), shore=+19.5m, minRing=24.1m, minBuoy=18.4m
 * - buoy_lighthouse_offshore (-16, -116): ramp_free_lighthouse (2,-116,-X向き) の正面着水ライン上, shore=+60.9m, minRing=23.4m
 */
export const KUROSHIO_SEALED_BUOYS: readonly KuroshioSealedBuoyDef[] = [
  {
    id: 'buoy_shark_patrol',
    index: 1,
    name: '第一の紅い海標（サメ回遊海域）',
    areaLabel: 'サメ かいゆう かいいき',
    x: 64.0,
    z: 38.0,
    triggerRadiusM: KUROSHIO_BUOY_TRIGGER_RADIUS_M,
  },
  {
    id: 'buoy_cove_offshore',
    index: 2,
    name: '第二の紅い海標（海賊の入り江沖）',
    areaLabel: 'かいぞく の いりえ おき',
    x: 68.0,
    z: -24.0,
    triggerRadiusM: KUROSHIO_BUOY_TRIGGER_RADIUS_M,
  },
  {
    id: 'buoy_lighthouse_offshore',
    index: 3,
    name: '第三の紅い海標（灯台沖ジャンプ海域）',
    areaLabel: 'とうだい おき ジャンプ かいいき',
    x: -16.0,
    z: -116.0,
    triggerRadiusM: KUROSHIO_BUOY_TRIGGER_RADIUS_M,
    nearJumpRampHint: 'とうだいおき ジャンプだい から だいジャンプ で ねらえるよ！',
  },
];

export const KUROSHIO_VALID_BUOY_IDS: ReadonlySet<string> = new Set<string>(
  KUROSHIO_SEALED_BUOYS.map((b) => b.id),
);

/** 第3幕：封印ボトル内部の羊皮紙（黒潮号船長と初代灯台守の記録） */
export const KUROSHIO_ACT3_SCROLL_CONTENT = {
  title: 'れきし だんぺん ③『潮目（しおめ）』を てに いれた！',
  subtitle: 'ふういん ボトル の なか の ふるい ようひし が あかした しんじつ',
  bodyLines: [
    '「あらし の よる、むらびと を まもるため われら は おとり と なり、いりえ へ ふね を しずめた。」',
    '「さいご の かいひょう 3つ は、うみ の まもりぬし［ホオジロザメ］の なわばり へ うかべて ある――」',
    '（くろしおごう の せんちょう と しょだい とうだいもり の きろく）',
  ],
  cipherTitle: 'だい4まく：おきあい の『あかい ふういん かいひょう（3つ）』',
  cipherLines: [
    'すいじょうバイク の『フリーライド』で おきあい へ でよう！',
    '① サメ かいゆう かいいき　② かいぞく の いりえ おき　③ とうだい おき ジャンプ かいいき',
    'あかい ビーコン の かいひょう に タッチする と ターボブースト が +35% かいふく！',
  ],
} as const;

/** 夜の森石碑が夜光鉱石で浮かび上がる夜間判定しきい値 */
export const KUROSHIO_NIGHT_FACTOR_THRESHOLD = 0.55;

/** 案内所横・序章展示スタンド「150ねんまえ の きろく」（事前座標検証済み・gy=1.40m 平坦） */
export const KUROSHIO_STAND_SPEC = {
  x: -11.4,
  z: 26.8,
  yaw: -0.28,
  interactRange: 3.1,
} as const;

/** 海賊の入り江・奥「黒潮の封印石碑（真の宝物庫）」（岩・木箱・樽・宝箱台座・釣り場と非干渉検証済み・gy=1.40m） */
export const KUROSHIO_VAULT_SPEC = {
  x: 39.2,
  z: -2.0,
  yaw: 0.18,
  interactRange: 3.6,
} as const;

/** ヤシの森・西奥の巨岩付近「夜の森の隠し石碑」（shore_rock_w2 陰・木・岩・宝と非干渉検証済み・gy=1.57m） */
export const KUROSHIO_FOREST_STONE_SPEC = {
  x: -33.5,
  z: -18.5,
  yaw: 1.25,
  interactRange: 3.2,
} as const;

/**
 * 灯台 4x 双眼鏡ターゲット：沖合の離れ岩＆真鍮暗号プレート
 * - 灯台双眼鏡 (-5.6, 9.88, -29.2) から方位角 300°（北西：富士山 324° の左 24°）、距離 120.0m。
 * - 地形・樹木・灯台本体の遮蔽ゼロ、水上バイク全3コース・ブイ・ジャンプ台から 46.9m 以上離隔、サメ周回の反対海域。
 */
export const KUROSHIO_OFFSHORE_PLATE_SPEC = {
  x: -109.5,
  y: 2.35,
  z: -89.2,
  bearingDeg: 300,
  distanceFromBinoM: 120.0,
  rockYaw: 1.0472, // +Z 正面プレートを灯台双眼鏡 (-5.6, -29.2) へ正対
  lockAngleDeg4x: 4.5,
  guideAngleDeg1x2x: 7.5,
  lockDurationSec: 1.2,
} as const;

export const KUROSHIO_VALID_STAGES: ReadonlySet<string> = new Set<string>([
  'not_started',
  'act1_stone',
  'act2_binoculars',
  'act3_ready',
  'act4_buoys',
  'final_vault',
  'completed',
]);

export const KUROSHIO_VALID_FRAGMENT_IDS: ReadonlySet<string> = new Set<string>([
  'arashi',
  'todai',
  'shiome',
  'chikai',
]);

export const KUROSHIO_PROLOGUE_CONTENT: KuroshioPrologueContent = {
  title: '消えた 黒潮号 と、しおかぜじま の 真実',
  subtitle: '150ねんまえ の しんぶん きりぬき と、しょだい とうだいもり の うた',
  bodyLines: [
    '明治のはじめ、おおあらし の よる に とうきょうわん で すがたを けした はんせん『黒潮号（くろしおごう）』。',
    'よのなか では「かいぞく クロシオ が ぬすんだ たから を『かいぞく の いりえ』に かくした」と かたりつがれて きた。',
    'けれど、しおかぜじま の ふるい だいじょう には「おかしな きろく」が のこっているらしい……。',
    'てんじ スタンド の うらがわ に はさまれていた ふるい メモ に、しょだい とうだいもり が のこした だい1 の あんごうし が しるされていた！',
  ],
  cipherTitle: 'しょだい とうだいもり の あんごうし【いち】',
  cipherLines: [
    '「にし の もり、ヤシ の おく。おおきな いわ の かげ に 眠る いし を たずねよ。」',
    '「ひる の ひかり は こけ に かくれる。たいよう が しずみ、とうだい が ともる とき（よる）、',
    '　あおしろい 星 の もじ が、うみの 真実 を ものがたるであろう。」',
  ],
};

/** 島民4名の断片証言カタログ（噂と噛み合わない歴史の違和感） */
export const KUROSHIO_CLUE_CATALOG: readonly KuroshioClueDef[] = [
  {
    id: 'clue_guide_ledger',
    npcRole: 'island_guide',
    speakerLabel: 'しまの あんないがかり',
    areaLabel: 'しまの あんないじょ',
    title: 'ふるい だいじょう の いわかん',
    summary:
      '150ねんまえ の あらし の あと、しま の かいがん に ながれついた のは かいぞく の きんか では なく、ぬれた「こめだわら」と「くすりばこ」だった という きろく が のこっている。',
    dialogueLine:
      'じつはね、あんないじょ の ふるい だいじょう に ふしぎな きろく が あるの。150ねんまえ の あらし の あと、はま に ながれついた のは きんか じゃなくて「こめだわら」と「くすりばこ」だった んだって！',
    dialogueSubLine:
      '……よこ の『150ねんまえ の きろく』スタンド も、ぜひ しらべてみてね！',
    choiceLabel: '📜 150ねんまえ の くろしおごう',
  },
  {
    id: 'clue_beach_wreck',
    npcRole: 'island_tourist_beach_b',
    speakerLabel: 'しゃしん を とる おにいさん',
    areaLabel: 'しろすな ビーチ',
    title: 'くろしおごう の べつの うわさ',
    summary:
      'しま の ちょうろう から きいた はなし では、くろしおごう は おそわれる むらびと たち を たすけに いそぐ「いのち の きゅうさいせん」だった かも しれない らしい。',
    dialogueLine:
      'さっき しま の ちょうろう さん から おどろく はなし を きいたんだ。「くろしおごう は わるい かいぞくせん じゃなかった。うえて こまっていた むら へ たべもの を はこぶ ふね だった」って！',
    dialogueSubLine:
      'もし ほんとう なら、だれか が わざと わるい うわさ を ながした のかな……？',
    choiceLabel: '📜 くろしおごう の うわさ を きく',
  },
  {
    id: 'clue_forest_glow',
    npcRole: 'island_tourist_trail',
    speakerLabel: 'たんけんちゅう の おにいさん',
    areaLabel: 'やしの こみち・もり',
    title: 'よる の もり で ひかる いし',
    summary:
      'やしの もり の いちばん にしおく、海ぞいの おおきな いわ の かげ に ふるい せきひ が ある。ひる は こけ だらけ だけど、よる に あおく ひかる らしい。',
    dialogueLine:
      'やしの もり の にしおく、おおきな いわ の かげ で ふるい せきひ を みつけたんだ。ひるま は こけ だらけ で なにも よめない んだけど、よる に あおしろく ひかった って うわさ があるぞ！',
    dialogueSubLine:
      'じかんたい を「よる」に かえて みたら、もじ が うかびあがる かも しれないな！',
    choiceLabel: '📜 もり の ひかる せきひ の うわさ',
  },
  {
    id: 'clue_fishing_rock',
    npcRole: 'island_fishing_master',
    speakerLabel: 'つりぐや の てんちょう',
    areaLabel: 'しおかぜ つりぐや',
    title: 'ほくせい の はなれいわ',
    summary:
      'しょだい の とうだいもり は まいにち てんぼう台 から ふじさん の すこし ひだり（ほくせい 300° くらい）の おきあい に ある はなれいわ を じっと みていた らしい。',
    dialogueLine:
      'むかし の せんちょう から きいた んだけどな、しょだい の とうだいもり は まいにち とうだい の そうがんきょう で、ふじさん の すこし ひだり――「ほくせい 300ど」の おきあい の いわ を みてた らしいぞ。',
    dialogueSubLine:
      'ふつう の め じゃ とおすぎて みえない から、ばいりつ 4x の ズーム が いる かも なぁ。',
    choiceLabel: '📜 むかし の とうだいもり の はなし',
  },
  {
    id: 'clue_fishing_bottle',
    npcRole: 'island_fishing_master',
    speakerLabel: 'つりぐや の てんちょう',
    areaLabel: 'しおかぜ つりぐや',
    title: 'きんいろ に ひかる ふるい ボトル',
    summary:
      'よるの かいぞくの いりえ いわば か、さかな が はねる ナブラ に なげると、きんいろに ひかる ふるい ボトル が かかるらしい。どんな さお や エサ でも チャレンジ できる！',
    dialogueLine:
      'よるの いりえ いわば か、さかなが はねる ナブラ に なげると、きんいろに ひかる ふるい ボトルが かかるらしいぞ！',
    dialogueSubLine:
      'どんな さお や エサ でも かかる らしい が、あばれる とき は リール を とめて じょうず に まきあげて な！',
    choiceLabel: '🍾 きんいろ の ボトル の うわさ',
  },
];

export const KUROSHIO_VALID_CLUE_IDS: ReadonlySet<string> = new Set<string>(
  KUROSHIO_CLUE_CATALOG.map((c) => c.id),
);

/** 歴史断片カタログ（全4種：3aで「arashi」「todai」、3bで「shiome」「chikai」すべて獲得可能） */
export const KUROSHIO_FRAGMENT_CATALOG: readonly KuroshioFragmentDef[] = [
  {
    id: 'arashi',
    order: 1,
    shortName: '嵐（あらし）',
    fullTitle: 'れきし だんぺん ①：嵐 の よる の 真実',
    icon: '🌊',
    emblemColor: '#38bdf8',
    glowColorHex: 0x38bdf8,
    availableInPhase3a: true,
    sourceLabel: 'だい1まく：よる の もり の かくし せきひ',
    inscription:
      '「われわれ は かいぞく ではない。あらし の よる、ききん に くるしむ むら へ こめ と くすり を はこんでいた――」',
    summary:
      '黒潮号の乗組員は略奪者ではなく、嵐の夜も休まず港から港へ食料と薬を届けた救済船の仲間たちだった。',
    lockedHint: 'よる の やしの もり の おく、おおきな いわ の かげ を しらべよう。',
  },
  {
    id: 'todai',
    order: 2,
    shortName: '灯台（とうだい）',
    fullTitle: 'れきし だんぺん ②：しょだい とうだいもり の ちかい',
    icon: '🗼',
    emblemColor: '#f59e0b',
    glowColorHex: 0xfbbf24,
    availableInPhase3a: true,
    sourceLabel: 'だい2まく：とうだい 4x そうがんきょう おきあい プレート',
    inscription:
      '「わたし は くろしおごう に すくわれた むら の しょうねん だ。さいご の かぎ の ボトル は、さかな が むれる『ナブラ』か しずかな『よる の いりえ』へ たくした――」',
    summary:
      '黒潮号に命を救われた少年が成長し、二度と船を嵐で失わせないよう、しおかぜじまの初代灯台守となった。',
    lockedHint: 'とうだい の そうがんきょう で、ほくせい の おきあい を 4x ズームで のぞいてみよう。',
  },
  {
    id: 'shiome',
    order: 3,
    shortName: '潮目（しおめ）',
    fullTitle: 'れきし だんぺん ③：ふういん ボトル の きろく',
    icon: '🍾',
    emblemColor: '#2dd4bf',
    glowColorHex: 0x2dd4bf,
    availableInPhase3a: true,
    sourceLabel: 'だい3まく：うみづり『くろしおごう の ふういんボトル』',
    inscription:
      '「あらし の よる、むらびと を まもるため われら は おとり と なり、いりえ へ ふね を しずめた。さいご の かいひょう 3つ は、うみ の まもりぬし［ホオジロザメ］の なわばり へ うかべて ある――」',
    summary:
      '黒潮号の船長たちは追っ手から島民を守るため自らおとりとなって入り江に船を沈め、最後の鍵を海の3つの紅い海標へ託した。',
    lockedHint: 'ナブラ ちょくげき、または『よる』の『かいぞくの いりえ いわば』へ キャストしよう！',
  },
  {
    id: 'chikai',
    order: 4,
    shortName: '誓い（ちかい）',
    fullTitle: 'れきし だんぺん ④：しおさい の さいご の ちかい',
    icon: '⚓',
    emblemColor: '#fb7185',
    glowColorHex: 0xfb7185,
    availableInPhase3a: true,
    sourceLabel: 'だい4まく：すいじょうバイク×サメ かいいき『あかい ふういん かいひょう 3つ』',
    inscription:
      '「サメ の なわばり を こえる ゆうき ある もの よ。4つ の もんしょう を ともした とき、しおかぜじま の しんじつ の とびら は ひらくであろう――」',
    summary:
      'ホオジロザメが守る3つの紅い海標を突破したことで、海賊の入り江奥の『黒潮の封印石碑』に刻まれた4つの紋章すべてが点灯した。',
    lockedHint: 'すいじょうバイク の フリーライド で、おきあい の『あかい ふういん かいひょう（3つ）』に タッチしよう！',
  },
];

const STAGE_GUIDES_MAP: Readonly<Record<KuroshioStage, KuroshioStageGuide>> = {
  not_started: {
    stage: 'not_started',
    actBadge: 'じょしょう',
    title: 'はじまり：150ねんまえ の きろく',
    objective: 'しまの あんないじょ の よこ に ある『150ねんまえ の きろく』スタンド を しらべよう！',
    cipherTitle: 'いま は まだ うわさ の まま……',
    cipherLines: [
      '「かいぞく クロシオ の たから が、しおかぜじま の いりえ に ねむっている――」',
      'しまの あんないじょ の よこ の てんじ スタンド か、あんないがかり さん に はなしかけると、',
      '『くろしお の ぼうけん てちょう』の じょしょう が はじまるよ！',
    ],
    hints: [
      'さんばし を あがった すぐ さき の「しまの あんないじょ」へ いってみよう。',
      'あんないじょ の ひがし側（ビーチ へ むかう かど）に、きいろい ランタン が ついた てんじ スタンド が あるよ。',
      'スタンド に ちかづいて「E/F」か「しらべる」ボタンを おすか、あんないがかり さん の『150ねんまえ の くろしおごう』を えらぼう！',
    ],
  },
  act1_stone: {
    stage: 'act1_stone',
    actBadge: 'だい1まく',
    title: 'ちえ と かんさつ：よる の もり の かくし せきひ',
    objective: 'あんごうし を よみとき、ヤシ の もり の おく に ねむる せきひ を『よる』に しらべよう！',
    cipherTitle: 'しょだい とうだいもり の あんごうし【いち】',
    cipherLines: KUROSHIO_PROLOGUE_CONTENT.cipherLines,
    hints: [
      'あんごうし に ある「にし の もり、ヤシ の おく」へ むかって みよう。たいよう が しずむ『よる』が カギ だよ！',
      'ヤシ の もり の いちばん にし側（うみぞい の おおきな いわ の かげ）に、こけむした せきひ が たっているよ。',
      'みぎうえ の じかんたい ボタンで『よる』に きりかえると せきひ が あおしろく ひかるよ。ちかづいて しらべよう！',
    ],
  },
  act2_binoculars: {
    stage: 'act2_binoculars',
    actBadge: 'だい2まく',
    title: 'め と ほうかく すいり：おきあい の あんごう プレート',
    objective: 'しおかぜ とうだい の そうがんきょう を つかい、最大ズーム『4x』で おきあい の プレート を よみとろう！',
    cipherTitle: 'しょだい とうだいもり の あんごうし【に】',
    cipherLines: [
      '「たかだい の とうだい へ のぼり、ふたつの め（そうがんきょう）を のぞけ。」',
      '「そら を そびえる『ふじさん』を みつけたら、そこから すこし ひだり――',
      '　『ほくせい 300ど』の うみ に うかぶ、ちいさな はなれいわ を 4ばい（4x）の まなこ で みつめよ。」',
    ],
    hints: [
      'きた の たかだい の「しおかぜ とうだい」てんぼうデッキ に ある そうがんきょう を のぞこう。',
      'まず「ふじさん（324ど くらい）」を みつけて、そこから すこし ひだり（300ど・ほくせい）の すいへいせん すれすれ を さがしてみよう。',
      '「300ど」付近 に ちいさな いわ と 光る プレート が みえるよ！『4x』ボタンを おして、ちゅうおう の まる に 約1.2びょう あわせつづけよう！',
    ],
  },
  act3_ready: {
    stage: 'act3_ready',
    actBadge: 'だい3まく',
    title: 'うみ の しれん：くろしおごう の ふういん ボトル',
    objective: 'うみづり で『ナブラ』へ ちょくげき、または『よる』の『かいぞくの いりえ いわば』へ なげて ボトル を つりあげよう！',
    cipherTitle: 'しょだい とうだいもり の にっし【しょうねん の 記憶】',
    cipherLines: [
      '「わたし は くろしおごう に すくわれた むら の しょうねん だ。」',
      '「あらし の よる の 真実 と、ちかい の かけら を わすれない よう、',
      '　さいご の かぎ の ボトル は、さかな が むれる『ナブラ』か しずかな『よる の いりえ』へ たくした――」',
    ],
    hints: [
      'うみづり の さお（むりょう たけざお でも OK）を かりて、「きんいろ の はもん」が きらめく うみ を さがそう！',
      'さかな が はねる「ナブラ（どの スポット・じかんたい でも OK）」か、じかん を『よる』に した「かいぞくの いりえ いわば」へ なげると かならず かかるよ！',
      'ほんアタリ したら まきはじめよう！ つよい ちょうりゅう で あばれている あいだ は リール を とめ、おちついた とき に ゆっくり まきあげれば つりあげられるよ！',
    ],
  },
  act4_buoys: {
    stage: 'act4_buoys',
    actBadge: 'だい4まく',
    title: 'ゆうき の とっぱ：3つ の あかい ふういん かいひょう',
    objective: 'すいじょうバイク の フリーライド で、おきあいの『あかい ふういん かいひょう（3つ）』を サメに きをつけて タッチしよう！',
    cipherTitle: 'くろしおごう の せんちょう の まきもの',
    cipherLines: KUROSHIO_ACT3_SCROLL_CONTENT.cipherLines,
    hints: [
      'さんばし の すいじょうバイク から『フリーライド』で うみ へ でよう！（リングチャレンジ中 は ひょうじ されないよ）',
      'あかく て きんいろ に ひかる おおきな はしら（ビーコン）と、ミニマップ の あかい マーク を めざそう！ ① サメかいいき ② いりえ おき ③ とうだい おき の 3つ だ。',
      'かいひょう に タッチする と ターボブースト が +35% かいふく！ サメ が せまったら ブースト で いっきに ふりきろう！（とうだい おき の かいひょう は ジャンプだい から とんで ねらえるよ！）',
    ],
  },
  final_vault: {
    stage: 'final_vault',
    actBadge: 'さいしゅうまく！',
    title: '4つ の もんしょう が すべて ともった！',
    objective: 'かいぞく の いりえ おく の『ふういん せきひ』を しらべて、時系列パズル に いどもう！',
    cipherTitle: 'さいご の とびら：4つ の できごと の じゅんばん',
    cipherLines: [
      '『嵐・灯台・潮目・誓い』――4つ の ひかり が ひとつ に つながった。',
      '「150ねんまえ に ほんとう に おきた じゅんばん」へ ならべかえて、しん の ほうもつこ を ひらこう！',
    ],
    hints: KUROSHIO_VAULT_PUZZLE_HINTS,
  },
  completed: {
    stage: 'completed',
    actBadge: 'かんけつ！',
    title: '消えた 黒潮号 と、しおかぜじま の 真実',
    objective: 'すべての れきし の 真実 を ときあかしたよ！ 蒼海の羅針盤 の ちから を かつよう しよう！',
    cipherTitle: 'かんけつ の きろく ＆ えいゆう の とくてん',
    cipherLines: [
      '💰 発見報奨金 ¥40,000 うけとりずみ！',
      '🧭 ぜんたいマップ クイック移動解放・船賃永久無料（英雄VIPパス）',
      '🚤 クロシオ・ゴールド（特別水上バイク）・うみづり＆ブースト恩恵UP！',
    ],
    hints: [
      'この てちょう や あんないじょ の きねんボード から いつでも「東京ベイ新聞・号外」を よみかえせるよ！',
      'かいぞく の いりえ の ひらかれた ほうもつこ で「クロシオ船長 の 最後の遺言」を いつでも みられるよ。',
      'しおかぜじま の 8しゅ たからさがし や うみづり、ゴールド すいじょうバイク も たのしんでね！',
    ],
  },
};

export function createDefaultKuroshioMysterySave(): KuroshioMysterySaveRecord {
  return {
    stage: 'not_started',
    discoveredClueIds: [],
    foundFragments: [],
    clearedBuoyIds: [],
    compassUnlocked: false,
    watercraftGoldSkin: false,
    rewardClaimed: false,
  };
}

export function cloneKuroshioMysterySave(
  state: KuroshioMysterySaveRecord,
): KuroshioMysterySaveRecord {
  const cloned: KuroshioMysterySaveRecord = {
    stage: state.stage,
    discoveredClueIds: [...state.discoveredClueIds],
    foundFragments: [...state.foundFragments],
    clearedBuoyIds: [...state.clearedBuoyIds],
    compassUnlocked: state.compassUnlocked,
    watercraftGoldSkin: state.watercraftGoldSkin,
    rewardClaimed: state.rewardClaimed === true,
  };
  if (state.completedAtIso) {
    cloned.completedAtIso = state.completedAtIso;
  }
  return cloned;
}

/**
 * 旧セーブデータ（欠損）や破損値・重複ID・未知IDを例外なく正規化する後方互換サニタイザー。
 * 既存 islandTreasure のデータには一切影響しない。
 */
export function sanitizeKuroshioMysterySave(
  raw: unknown,
): KuroshioMysterySaveRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultKuroshioMysterySave();
  }
  const obj = raw as Record<string, unknown>;

  const stage: KuroshioStage =
    typeof obj.stage === 'string' && KUROSHIO_VALID_STAGES.has(obj.stage)
      ? (obj.stage as KuroshioStage)
      : 'not_started';

  const clueSeen = new Set<string>();
  const discoveredClueIds: string[] = [];
  if (Array.isArray(obj.discoveredClueIds)) {
    for (let i = 0; i < obj.discoveredClueIds.length; i += 1) {
      const id = obj.discoveredClueIds[i];
      if (
        typeof id === 'string' &&
        KUROSHIO_VALID_CLUE_IDS.has(id) &&
        !clueSeen.has(id)
      ) {
        clueSeen.add(id);
        discoveredClueIds.push(id);
      }
    }
  }

  const fragSeen = new Set<string>();
  const foundFragments: KuroshioFragmentId[] = [];
  if (Array.isArray(obj.foundFragments)) {
    for (let i = 0; i < obj.foundFragments.length; i += 1) {
      const id = obj.foundFragments[i];
      if (
        typeof id === 'string' &&
        KUROSHIO_VALID_FRAGMENT_IDS.has(id) &&
        !fragSeen.has(id)
      ) {
        fragSeen.add(id);
        foundFragments.push(id as KuroshioFragmentId);
      }
    }
  }

  const buoySeen = new Set<string>();
  const clearedBuoyIds: string[] = [];
  if (Array.isArray(obj.clearedBuoyIds)) {
    for (let i = 0; i < obj.clearedBuoyIds.length; i += 1) {
      const id = obj.clearedBuoyIds[i];
      if (
        typeof id === 'string' &&
        KUROSHIO_VALID_BUOY_IDS.has(id) &&
        !buoySeen.has(id)
      ) {
        buoySeen.add(id);
        clearedBuoyIds.push(id);
      }
    }
  }

  const completedAtIso =
    typeof obj.completedAtIso === 'string' &&
    obj.completedAtIso.length > 0 &&
    obj.completedAtIso.length <= 64
      ? obj.completedAtIso
      : undefined;

  const rewardClaimed =
    typeof obj.rewardClaimed === 'boolean'
      ? obj.rewardClaimed
      : stage === 'completed';

  const result: KuroshioMysterySaveRecord = {
    stage,
    discoveredClueIds,
    foundFragments,
    clearedBuoyIds,
    compassUnlocked: obj.compassUnlocked === true,
    watercraftGoldSkin: obj.watercraftGoldSkin === true,
    rewardClaimed,
  };
  if (completedAtIso !== undefined) {
    result.completedAtIso = completedAtIso;
  }
  return result;
}

export function getKuroshioStageGuide(stage: KuroshioStage): KuroshioStageGuide {
  return STAGE_GUIDES_MAP[stage];
}

export function findKuroshioClueById(clueId: string): KuroshioClueDef | null {
  for (let i = 0; i < KUROSHIO_CLUE_CATALOG.length; i += 1) {
    if (KUROSHIO_CLUE_CATALOG[i].id === clueId) return KUROSHIO_CLUE_CATALOG[i];
  }
  return null;
}

export function findKuroshioClueByNpcRole(npcRole: string): KuroshioClueDef | null {
  for (let i = 0; i < KUROSHIO_CLUE_CATALOG.length; i += 1) {
    if (KUROSHIO_CLUE_CATALOG[i].npcRole === npcRole) {
      return KUROSHIO_CLUE_CATALOG[i];
    }
  }
  return null;
}

export function findKuroshioFragmentById(
  id: KuroshioFragmentId,
): KuroshioFragmentDef {
  for (let i = 0; i < KUROSHIO_FRAGMENT_CATALOG.length; i += 1) {
    if (KUROSHIO_FRAGMENT_CATALOG[i].id === id) {
      return KUROSHIO_FRAGMENT_CATALOG[i];
    }
  }
  return KUROSHIO_FRAGMENT_CATALOG[0];
}

export function isKuroshioStageAtLeast(
  stage: KuroshioStage,
  target: KuroshioStage,
): boolean {
  const order: Readonly<Record<KuroshioStage, number>> = {
    not_started: 0,
    act1_stone: 1,
    act2_binoculars: 2,
    act3_ready: 3,
    act4_buoys: 4,
    final_vault: 5,
    completed: 6,
  };
  return order[stage] >= order[target];
}

/** 序章を開始して stage='act1_stone' へ遷移（冪等） */
export function startKuroshioPrologue(
  state: KuroshioMysterySaveRecord,
): { startedNow: boolean; nextState: KuroshioMysterySaveRecord } {
  const safe = sanitizeKuroshioMysterySave(state);
  if (safe.stage !== 'not_started') {
    return { startedNow: false, nextState: safe };
  }
  safe.stage = 'act1_stone';
  return { startedNow: true, nextState: safe };
}

/** 島民の断片証言を手帳へ記録（重複・未知IDは安全に無視、ステージ順序飛びなし） */
export function recordKuroshioClue(
  state: KuroshioMysterySaveRecord,
  clueId: string,
): { addedNow: boolean; clue: KuroshioClueDef | null; nextState: KuroshioMysterySaveRecord } {
  const safe = sanitizeKuroshioMysterySave(state);
  const clue = findKuroshioClueById(clueId);
  if (!clue) {
    return { addedNow: false, clue: null, nextState: safe };
  }
  if (safe.discoveredClueIds.includes(clue.id)) {
    return { addedNow: false, clue, nextState: safe };
  }
  safe.discoveredClueIds.push(clue.id);
  return { addedNow: true, clue, nextState: safe };
}

/**
 * 第1幕：夜の森の隠し石碑を調べたときの判定・状態遷移。
 * - 序章前（not_started）は伏線メッセージのみ返し順序飛び防止。
 * - 昼間（isNight=false）は判読不可で「よる になってから みてみよう」案内。
 * - 夜間（isNight=true）かつ act1_stone で『嵐』を獲得し act2_binoculars へ進行！
 */
export function inspectKuroshioForestStone(
  state: KuroshioMysterySaveRecord,
  isNight: boolean,
): KuroshioForestStoneOutcome {
  const safe = sanitizeKuroshioMysterySave(state);

  if (safe.stage === 'not_started') {
    return {
      outcome: 'not_started',
      nextState: safe,
      newlyFoundFragment: null,
      title: 'こけむした ふるい せきひ',
      subtitle: 'ヤシ の もり の おく',
      bodyLines: [
        'おおきな いわ の かげ に、なにか の もじ が ほられた ふるい せきひ が たっている。',
        'いま は まだ よく わからない。まずは「しまの あんないじょ」の よこ の『150ねんまえ の きろく』を しらべてみよう！',
      ],
    };
  }

  if (safe.foundFragments.includes('arashi') || isKuroshioStageAtLeast(safe.stage, 'act2_binoculars')) {
    const arashi = findKuroshioFragmentById('arashi');
    return {
      outcome: 'already_decoded',
      nextState: safe,
      newlyFoundFragment: null,
      title: arashi.fullTitle,
      subtitle: 'かいどくずみ の せきひ',
      bodyLines: [
        arashi.inscription,
        arashi.summary,
      ],
      cipherTitle: STAGE_GUIDES_MAP.act2_binoculars.cipherTitle,
      cipherLines: STAGE_GUIDES_MAP.act2_binoculars.cipherLines,
    };
  }

  if (!isNight) {
    return {
      outcome: 'day_unreadable',
      nextState: safe,
      newlyFoundFragment: null,
      title: 'よめない ふるい せきひ',
      subtitle: 'ひる の ひかり では こけ に かくれている……',
      bodyLines: [
        'ふるい せきひ だ…… よく よめない。',
        'あんごうし の とおり、たいよう が しずんで『よる』に なってから もういちど みてみよう。',
        '（みぎうえ の じかんたい ボタン で『よる』に きりかえる と なにか が かわるかも？）',
      ],
    };
  }

  // 夜間・第1幕クリア！
  safe.foundFragments.push('arashi');
  safe.stage = 'act2_binoculars';
  const arashi = findKuroshioFragmentById('arashi');
  return {
    outcome: 'decoded_now',
    nextState: safe,
    newlyFoundFragment: 'arashi',
    title: 'れきし だんぺん ①『嵐（あらし）』を みつけた！',
    subtitle: 'よる の もり に あおしろく うかびあがった しんじつ',
    bodyLines: [
      arashi.inscription,
      arashi.summary,
      'せきひ の うらがわ に、しょだい とうだいもり が のこした だい2 の あんごうし が きざまれていた！',
    ],
    cipherTitle: STAGE_GUIDES_MAP.act2_binoculars.cipherTitle,
    cipherLines: STAGE_GUIDES_MAP.act2_binoculars.cipherLines,
  };
}

/**
 * 第2幕：灯台双眼鏡での沖合暗号プレート照準・ロックオン判定（ゼロアロケーション純粋計算）。
 * - 視線ベクトル規約（islandBinocularsLogic.ts と完全一致）:
 *   fx = -sin(yaw)*cos(pitch), fy = sin(pitch), fz = -cos(yaw)*cos(pitch)
 */
export function evaluateKuroshioBinocularsLockOn(
  input: KuroshioBinocularLockInput,
): KuroshioBinocularLockResult {
  const cosP = Math.cos(input.pitchRad);
  const fx = -Math.sin(input.yawRad) * cosP;
  const fy = Math.sin(input.pitchRad);
  const fz = -Math.cos(input.yawRad) * cosP;

  const dx = KUROSHIO_OFFSHORE_PLATE_SPEC.x - input.camX;
  const dy = KUROSHIO_OFFSHORE_PLATE_SPEC.y - input.camY;
  const dz = KUROSHIO_OFFSHORE_PLATE_SPEC.z - input.camZ;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) {
    return {
      mode: 'none',
      holdSec: 0,
      progress01: 0,
      angleDeg: 180,
      badgeLabel: '',
      message: '',
      subMessage: '',
    };
  }
  const dot = Math.max(-1, Math.min(1, (dx * fx + dy * fy + dz * fz) / len));
  const angleDeg = Math.round(((Math.acos(dot) * 180) / Math.PI) * 10) / 10;

  // 第2幕到達前：順序飛び防止の伏線メッセージのみ表示
  if (!isKuroshioStageAtLeast(input.stage, 'act2_binoculars')) {
    if (input.zoom === 4 && angleDeg <= KUROSHIO_OFFSHORE_PLATE_SPEC.lockAngleDeg4x) {
      return {
        mode: 'foreshadow',
        holdSec: 0,
        progress01: 0,
        angleDeg,
        badgeLabel: '❓ ふしぎな プレート',
        message: 'ふしぎな ふるい プレート だ… まだ いみ が わからない',
        subMessage: 'まずは しまの なぞ（あんないじょ → よる の もり）から といていこう！',
      };
    }
    return {
      mode: 'none',
      holdSec: 0,
      progress01: 0,
      angleDeg,
      badgeLabel: '',
      message: '',
      subMessage: '',
    };
  }

  // 第2幕クリア済み：再閲覧メッセージ
  if (isKuroshioStageAtLeast(input.stage, 'act3_ready')) {
    if (input.zoom === 4 && angleDeg <= KUROSHIO_OFFSHORE_PLATE_SPEC.lockAngleDeg4x) {
      return {
        mode: 'already_decoded',
        holdSec: 0,
        progress01: 1,
        angleDeg,
        badgeLabel: '✅ かいどくずみ',
        message: 'しょだい とうだいもり の しんちゅう あんごう プレート',
        subMessage: '『灯台（とうだい）』の だんぺん は かいぞく てちょう に きろくずみ だよ！',
      };
    }
    return {
      mode: 'none',
      holdSec: 0,
      progress01: 0,
      angleDeg,
      badgeLabel: '',
      message: '',
      subMessage: '',
    };
  }

  // 第2幕進行中（stage === 'act2_binoculars'）
  if (input.zoom !== 4) {
    if (angleDeg <= KUROSHIO_OFFSHORE_PLATE_SPEC.guideAngleDeg1x2x) {
      return {
        mode: 'need_zoom',
        holdSec: Math.max(0, input.prevHoldSec - input.dtSec * 1.5),
        progress01: 0,
        angleDeg,
        badgeLabel: '🔎 ズーム が 必要！',
        message:
          'なにか 光る プレート が 岩に うめこまれている！ もっと ズーム（4x）して よみとろう！',
        subMessage: 'うえ の『4x』ボタン を おして みよう！',
      };
    }
    return {
      mode: 'none',
      holdSec: Math.max(0, input.prevHoldSec - input.dtSec * 2.0),
      progress01: 0,
      angleDeg,
      badgeLabel: '',
      message: '',
      subMessage: '',
    };
  }

  // 4x ズーム時：中央 4.5° 以内で 1.2秒ロックオン
  if (angleDeg <= KUROSHIO_OFFSHORE_PLATE_SPEC.lockAngleDeg4x) {
    const nextHold = Math.min(
      KUROSHIO_OFFSHORE_PLATE_SPEC.lockDurationSec,
      input.prevHoldSec + Math.max(0, input.dtSec),
    );
    const progress01 = Math.max(
      0,
      Math.min(1, nextHold / KUROSHIO_OFFSHORE_PLATE_SPEC.lockDurationSec),
    );
    if (nextHold >= KUROSHIO_OFFSHORE_PLATE_SPEC.lockDurationSec) {
      return {
        mode: 'decoded_now',
        holdSec: nextHold,
        progress01: 1,
        angleDeg,
        badgeLabel: '✨ かいどく せいこう！',
        message: 'あんごう プレート の もじ を よみとった！',
        subMessage: 'れきし だんぺん ②『灯台（とうだい）』を てに いれた！',
      };
    }
    return {
      mode: 'locking',
      holdSec: nextHold,
      progress01,
      angleDeg,
      badgeLabel: '🔍 かいどくちゅう……',
      message: 'そのまま ゆっくり あわせつづけて！',
      subMessage: `よみとり ${Math.round(progress01 * 100)}%`,
    };
  }

  // 4x で少し外れた場合はゲージを滑らかに減少
  const decayed = Math.max(0, input.prevHoldSec - Math.max(0, input.dtSec) * 1.35);
  return {
    mode: decayed > 0.02 ? 'locking' : 'none',
    holdSec: decayed,
    progress01: Math.max(
      0,
      Math.min(1, decayed / KUROSHIO_OFFSHORE_PLATE_SPEC.lockDurationSec),
    ),
    angleDeg,
    badgeLabel: decayed > 0.02 ? '🔍 すこし ずれたよ' : '',
    message: decayed > 0.02 ? 'ちゅうおう の きいろい てん に あわせよう！' : '',
    subMessage: decayed > 0.02 ? `よみとり ${Math.round((decayed / KUROSHIO_OFFSHORE_PLATE_SPEC.lockDurationSec) * 100)}%` : '',
  };
}

/** 第2幕完了：『灯台』断片を獲得し stage='act3_ready' へ進行（冪等・順序保護） */
export function completeKuroshioAct2Binoculars(
  state: KuroshioMysterySaveRecord,
): { completedNow: boolean; nextState: KuroshioMysterySaveRecord } {
  const safe = sanitizeKuroshioMysterySave(state);
  if (safe.stage !== 'act2_binoculars') {
    return { completedNow: false, nextState: safe };
  }
  if (!safe.foundFragments.includes('todai')) {
    safe.foundFragments.push('todai');
  }
  safe.stage = 'act3_ready';
  return { completedNow: true, nextState: safe };
}

/** 第3幕：『黒潮号の封印ボトル』確定ヒット条件判定（運任せなし） */
export function isKuroshioAct3BottleConditionMet(
  stage: KuroshioStage,
  spotId: string,
  timeOfDay: string,
  naburaDirectHit: boolean,
): boolean {
  if (stage !== 'act3_ready') return false;
  if (naburaDirectHit) return true;
  return spotId === KUROSHIO_ACT3_COVE_SPOT_ID && timeOfDay === 'night';
}

/** 第3幕完了：『潮目（shiome）』断片を獲得し stage='act4_buoys' へ進行（冪等・順序保護） */
export function completeKuroshioAct3Bottle(
  state: KuroshioMysterySaveRecord,
): { completedNow: boolean; nextState: KuroshioMysterySaveRecord } {
  const safe = sanitizeKuroshioMysterySave(state);
  if (safe.stage !== 'act3_ready') {
    return { completedNow: false, nextState: safe };
  }
  if (!safe.foundFragments.includes('shiome')) {
    safe.foundFragments.push('shiome');
  }
  safe.stage = 'act4_buoys';
  return { completedNow: true, nextState: safe };
}

/** 第4幕：紅い封印海標（ブイ）の表示・判定を有効化するか（フリーライド中のみ） */
export function isKuroshioAct4BuoysActive(
  stage: KuroshioStage,
  watercraftMode: string,
  isWatercraftChallenge: boolean,
): boolean {
  return (
    stage === 'act4_buoys' &&
    !isWatercraftChallenge &&
    watercraftMode === 'free_ride'
  );
}

/** 第4幕：最寄りの未解除『紅い封印海標』を返す（ミニマップ＆HUD誘導用） */
export function findNearestUnclearedKuroshioBuoy(
  x: number,
  z: number,
  clearedBuoyIds: readonly string[],
): { buoy: KuroshioSealedBuoyDef; distanceMeters: number } | null {
  let bestBuoy: KuroshioSealedBuoyDef | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < KUROSHIO_SEALED_BUOYS.length; i += 1) {
    const buoy = KUROSHIO_SEALED_BUOYS[i];
    if (clearedBuoyIds.includes(buoy.id)) continue;
    const dist = Math.hypot(x - buoy.x, z - buoy.z);
    if (dist < bestDist) {
      bestDist = dist;
      bestBuoy = buoy;
    }
  }
  if (!bestBuoy) return null;
  return { buoy: bestBuoy, distanceMeters: bestDist };
}

/**
 * 第4幕：水上バイクでの『紅い封印海標』タッチ解除判定（高さ不問でジャンプ滞空中も通過OK）。
 * - 解除時は clearedBuoyIds へ記録し、ブースト +35% 回復を返す。
 * - 3基すべて解除で『誓い（chikai）』獲得＆ stage='final_vault' へ遷移。
 */
export function evaluateKuroshioBuoyTouch(
  state: KuroshioMysterySaveRecord,
  craftX: number,
  craftZ: number,
  isFreeRideActive: boolean,
): KuroshioBuoyTouchOutcome {
  const safe = sanitizeKuroshioMysterySave(state);
  const totalCount = KUROSHIO_SEALED_BUOYS.length;
  if (!isFreeRideActive || safe.stage !== 'act4_buoys') {
    return {
      clearedNow: false,
      allClearedNow: false,
      touchedBuoy: null,
      boostGain: 0,
      clearedCount: safe.clearedBuoyIds.length,
      totalCount,
      nextState: safe,
    };
  }

  for (let i = 0; i < KUROSHIO_SEALED_BUOYS.length; i += 1) {
    const buoy = KUROSHIO_SEALED_BUOYS[i];
    if (safe.clearedBuoyIds.includes(buoy.id)) continue;
    const dist = Math.hypot(craftX - buoy.x, craftZ - buoy.z);
    if (dist <= buoy.triggerRadiusM) {
      safe.clearedBuoyIds.push(buoy.id);
      const clearedCount = safe.clearedBuoyIds.length;
      let allClearedNow = false;
      if (clearedCount >= totalCount) {
        allClearedNow = true;
        if (!safe.foundFragments.includes('chikai')) {
          safe.foundFragments.push('chikai');
        }
        safe.stage = 'final_vault';
      }
      return {
        clearedNow: true,
        allClearedNow,
        touchedBuoy: buoy,
        boostGain: KUROSHIO_BUOY_BOOST_RECOVERY,
        clearedCount,
        totalCount,
        nextState: safe,
      };
    }
  }

  return {
    clearedNow: false,
    allClearedNow: false,
    touchedBuoy: null,
    boostGain: 0,
    clearedCount: safe.clearedBuoyIds.length,
    totalCount,
    nextState: safe,
  };
}

/**
 * PHASE 6-ISLAND3c: 海賊の入り江奥・時系列推理 4スロット紋章パズル判定。
 * - 不正解時は正しい場所にある個数（0〜4）だけを返却して親子で推理・再挑戦できる。
 */
export function evaluateKuroshioVaultPuzzle(
  slots: readonly (KuroshioFragmentId | null)[],
): KuroshioVaultPuzzleEvalResult {
  if (slots.length !== KUROSHIO_TOTAL_FRAGMENTS) {
    return {
      complete: false,
      solved: false,
      correctPositionCount: 0,
      feedbackTitle: '4つ の もんしょう を セットしよう',
      feedbackMessage: 'すべての わく に もんしょう を いれてから、おしてみよう！',
    };
  }
  const seen = new Set<string>();
  for (let i = 0; i < KUROSHIO_TOTAL_FRAGMENTS; i += 1) {
    const id = slots[i];
    if (typeof id !== 'string' || !KUROSHIO_VALID_FRAGMENT_IDS.has(id) || seen.has(id)) {
      return {
        complete: false,
        solved: false,
        correctPositionCount: 0,
        feedbackTitle: '4つ ぜんぶ の もんしょう を いれよう',
        feedbackMessage: '『嵐・灯台・潮目・誓い』を 1つずつ セットしてね！',
      };
    }
    seen.add(id);
  }

  let correctPositionCount = 0;
  for (let i = 0; i < KUROSHIO_TOTAL_FRAGMENTS; i += 1) {
    if (slots[i] === KUROSHIO_VAULT_PUZZLE_ANSWER[i]) {
      correctPositionCount += 1;
    }
  }

  if (correctPositionCount === KUROSHIO_TOTAL_FRAGMENTS) {
    return {
      complete: true,
      solved: true,
      correctPositionCount: KUROSHIO_TOTAL_FRAGMENTS,
      feedbackTitle: '✨ 4つ の もんしょう が かがやきはじめた！',
      feedbackMessage: '150ねんまえ の ただしい れきし の じゅんばん が かんせい した！',
    };
  }

  return {
    complete: true,
    solved: false,
    correctPositionCount,
    feedbackTitle: 'なにか じゅんばん が ちがう ようだ…',
    feedbackMessage:
      correctPositionCount === 0
        ? '4つのうち 0つ が ただしい ばしょ に あるよ。だんぺん の ぶんしょう を よみかえして もういちど！'
        : `4つのうち ${correctPositionCount}つ は ただしい ばしょ に ある！`,
  };
}

/**
 * PHASE 6-ISLAND3c: 最終幕クリア確定＆報奨金 ¥40,000 二重付与防止ガード。
 */
export function completeKuroshioFinale(
  state: KuroshioMysterySaveRecord,
  nowIso?: string,
): KuroshioFinaleCompletionOutcome {
  const safe = sanitizeKuroshioMysterySave(state);
  const allFragments: KuroshioFragmentId[] = ['arashi', 'todai', 'shiome', 'chikai'];
  for (let i = 0; i < allFragments.length; i += 1) {
    if (!safe.foundFragments.includes(allFragments[i])) {
      safe.foundFragments.push(allFragments[i]);
    }
  }

  if (safe.rewardClaimed) {
    safe.stage = 'completed';
    safe.compassUnlocked = true;
    if (!safe.completedAtIso && nowIso) {
      safe.completedAtIso = nowIso;
    }
    return {
      completedNow: false,
      rewardYen: 0,
      nextState: safe,
    };
  }

  safe.stage = 'completed';
  safe.rewardClaimed = true;
  safe.compassUnlocked = true;
  safe.watercraftGoldSkin = true;
  safe.completedAtIso = nowIso ?? new Date().toISOString();
  return {
    completedNow: true,
    rewardYen: KUROSHIO_COMPLETION_REWARD_YEN,
    nextState: safe,
  };
}

/** PHASE 6-ISLAND3c: 水上バイク特別カラー『クロシオ・ゴールド仕様』のON/OFF切替 */
export function toggleKuroshioWatercraftGoldSkin(
  state: KuroshioMysterySaveRecord,
  enabled?: boolean,
): { changed: boolean; nextState: KuroshioMysterySaveRecord } {
  const safe = sanitizeKuroshioMysterySave(state);
  if (safe.stage !== 'completed' && !safe.compassUnlocked) {
    return { changed: false, nextState: safe };
  }
  const nextValue =
    typeof enabled === 'boolean' ? enabled : !safe.watercraftGoldSkin;
  if (safe.watercraftGoldSkin === nextValue) {
    return { changed: false, nextState: safe };
  }
  safe.watercraftGoldSkin = nextValue;
  return { changed: true, nextState: safe };
}

/** PHASE 6-ISLAND3c: 『蒼海の羅針盤』解放時は竹芝⇄しおかぜじま船賃を永久 ¥0（英雄VIPパス）にする */
export function getKuroshioIslandFerryFareYen(
  compassUnlocked: boolean,
  baseFareYen: number,
): number {
  return compassUnlocked ? 0 : Math.max(0, Math.floor(baseFareYen));
}

/** PHASE 6-ISLAND3c: 『蒼海の羅針盤』＆『クロシオ・ゴールド仕様』の性能恩恵倍率 */
export function getKuroshioSeaMasterPassives(
  compassUnlocked: boolean,
  watercraftGoldSkin: boolean,
): KuroshioSeaMasterPassives {
  const goldActive = compassUnlocked && watercraftGoldSkin;
  return {
    boostRegenMultiplier: compassUnlocked ? KUROSHIO_COMPASS_BOOST_REGEN_MUL : 1.0,
    naburaCooldownMultiplier: compassUnlocked ? KUROSHIO_COMPASS_NABURA_COOLDOWN_MUL : 1.0,
    naburaDurationMultiplier: compassUnlocked ? KUROSHIO_COMPASS_NABURA_DURATION_MUL : 1.0,
    fishingRareBonus: compassUnlocked ? KUROSHIO_COMPASS_FISHING_RARE_BONUS : 0.0,
    watercraftSpeedMultiplier: goldActive ? KUROSHIO_GOLD_WATERCRAFT_SPEED_MUL : 1.0,
    watercraftJumpMultiplier: goldActive ? KUROSHIO_GOLD_WATERCRAFT_JUMP_MUL : 1.0,
  };
}

/** 海賊の入り江・奥『黒潮の封印石碑』を調べたときの現在状況メッセージ */
export function getKuroshioVaultInspectionMessage(
  state: KuroshioMysterySaveRecord,
): KuroshioVaultMessage {
  const safe = sanitizeKuroshioMysterySave(state);
  const foundCount = safe.foundFragments.length;
  const totalCount = KUROSHIO_TOTAL_FRAGMENTS;

  if (safe.stage === 'completed') {
    return {
      foundCount: totalCount,
      totalCount,
      title: 'ひらかれた 黒潮 の ほうもつこ',
      subtitle: '黄金のたからばこ と『蒼海の羅針盤』が しずかに かがやいている',
      bodyLines: [
        '150ねんまえ の ふういん は とけ、とびら は ひらかれている。',
        'クロシオせんちょう と しょだい とうだいもり の さいご の いごん と、東京ベイ新聞・号外 を いつでも よみかえせるよ！',
      ],
    };
  }
  if (foundCount === 0) {
    return {
      foundCount,
      totalCount,
      title: '黒潮 の ふういん せきひ（0 / 4）',
      subtitle: 'かたく とざされた こだい の いし とびら',
      bodyLines: [
        '4つ の もんしょう（嵐・灯台・潮目・誓い）が きざまれた、おおきな ふういん の とびら だ。',
        'いま は すべて の もんしょう が くらくて ひかって いない。',
        'しまじゅう に かくされた 4つ の れきし だんぺん を あつめれば、この とびら が ひらく に ちがいない！',
      ],
    };
  }
  if (foundCount === 1) {
    return {
      foundCount,
      totalCount,
      title: '黒潮 の ふういん せきひ（1 / 4）',
      subtitle: '1つ目 の もんしょう が あおく ひかっている！',
      bodyLines: [
        'とびら の『嵐（あらし）』の もんしょう が、やさしく あおく もえている！',
        'まだ のこり 3つ の もんしょう が くらくて しずか だ。つぎ は とうだい から おきあい を さぐって みよう！',
      ],
    };
  }
  if (foundCount === 2) {
    return {
      foundCount,
      totalCount,
      title: '黒潮 の ふういん せきひ（2 / 4）',
      subtitle: '2つ の もんしょう が きらめき はじめた！',
      bodyLines: [
        '『嵐（あらし）』と『灯台（とうだい）』の もんしょう が、しずかに ひかりを かえしあっている！',
        'とびら の おく から、かすかに ふるい かいちゅうどけい みたいな おと が きこえる きがする……。',
        'つぎ は うみづり で、ナブラ か『よる』の『かいぞくの いりえ いわば』から『ふういんボトル』を さがしてみよう！',
      ],
    };
  }
  if (foundCount === 3) {
    return {
      foundCount,
      totalCount,
      title: '黒潮 の ふういん せきひ（3 / 4）',
      subtitle: 'あと 1つ で ふういん が とける！',
      bodyLines: [
        '『嵐・灯台・潮目』の 3つ の もんしょう が まぶしく かがやいている！',
        'すいじょうバイク の フリーライド で、サメ の なわばり の『あかい ふういん かいひょう（3つ）』を タッチして こよう！',
      ],
    };
  }
  return {
    foundCount,
    totalCount,
    title: '黒潮 の ふういん せきひ（4 / 4）',
    subtitle: 'すべて の もんしょう が おうごん と あおいろ に かがやいている！',
    bodyLines: [
      '4つの もんしょう が すべて ともった！',
      '「150ねんまえ に おきた できごと の じゅんばん」へ もんしょう を ならべかえて、しん の ほうもつこ を ひらこう！',
    ],
  };
}

/** 徒歩中のプレイヤー近接 Kuroshio オブジェクトを判定する（ゼロアロケーション） */
export function findNearbyKuroshioInteractable(
  playerX: number,
  playerZ: number,
  stage: KuroshioStage,
): KuroshioNearbyInteractable {
  let bestKind: KuroshioInteractableKind = 'none';
  let bestLabel = '';
  let bestVerb = '';
  let bestDist = Infinity;

  const dStand = Math.hypot(
    playerX - KUROSHIO_STAND_SPEC.x,
    playerZ - KUROSHIO_STAND_SPEC.z,
  );
  if (dStand <= KUROSHIO_STAND_SPEC.interactRange && dStand < bestDist) {
    bestDist = dStand;
    bestKind = 'prologue_stand';
    bestLabel =
      stage === 'completed'
        ? '黒潮号 はっけん きねんボード'
        : '150ねんまえ の きろく';
    bestVerb =
      stage === 'completed'
        ? 'ごうがい を よむ'
        : stage === 'not_started'
          ? 'きろく を よむ'
          : 'きろく を みなおす';
  }

  const dStone = Math.hypot(
    playerX - KUROSHIO_FOREST_STONE_SPEC.x,
    playerZ - KUROSHIO_FOREST_STONE_SPEC.z,
  );
  if (dStone <= KUROSHIO_FOREST_STONE_SPEC.interactRange && dStone < bestDist) {
    bestDist = dStone;
    bestKind = 'forest_stone';
    bestLabel = 'もりの ふるい せきひ';
    bestVerb = 'せきひ を しらべる';
  }

  const dVault = Math.hypot(
    playerX - KUROSHIO_VAULT_SPEC.x,
    playerZ - KUROSHIO_VAULT_SPEC.z,
  );
  if (dVault <= KUROSHIO_VAULT_SPEC.interactRange && dVault < bestDist) {
    bestDist = dVault;
    bestKind = 'cove_vault';
    bestLabel =
      stage === 'completed'
        ? 'ひらかれた 黒潮のほうもつこ'
        : 'くろしお の ふういん せきひ';
    bestVerb =
      stage === 'completed'
        ? 'いごん・きろく を みる'
        : stage === 'final_vault'
          ? 'ふういん を とく（パズル）'
          : 'ふういん を しらべる';
  }

  return {
    kind: bestKind,
    label: bestLabel,
    verb: bestVerb,
    distanceMeters: bestDist,
  };
}
