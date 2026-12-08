/**
 * PHASE 5-NPC1: Adobe Mixamo リアル3D人物 NPC カタログ（市民6素体＋警察SWAT）＆
 * 「6体だけ」に見せない 28 パターンの個性ある住民バリエーション定義。
 *
 * 格納先: public/assets/characters/npc/*.glb
 * - 市民6素体: claire.glb, Ch09_nonPBR.glb, Ch29_nonPBR.glb, Ch01_nonPBR.glb,
 *              Talking_On_Phone.glb, Ch42_nonPBR.glb
 * - 警察隊員:  Swat.glb
 */

export type PedestrianRigKind = 'mixamo' | 'quaternius';

export type PedestrianRole =
  | 'commuter'
  | 'shopper'
  | 'park_visitor'
  | 'caller'
  | 'jogger'
  | 'resident';

export type PedestrianAgeGroup = 'adult' | 'child';

export type PedestrianBuildKind = 'child' | 'slim' | 'standard' | 'stocky';

export type PedestrianHeadwearKind = 'none' | 'cap' | 'beanie' | 'headband';

export type PedestrianHairAddonKind = 'none' | 'ponytail' | 'bun' | 'bob_volume';

export type PedestrianEyewearKind = 'none' | 'glasses' | 'sunglasses';

/** PHASE 5-NPC4: 実世界の大人〜若者の自然な身長レンジ（基準比 0.94〜1.05 倍） */
export const PEDESTRIAN_HEIGHT_SCALE_MIN = 0.94;
export const PEDESTRIAN_HEIGHT_SCALE_MAX = 1.05;

/**
 * コロン（`:`）・記号・空白・大文字小文字を吸収するボーン名正規化キー。
 * `createNormalizedBoneLookup` と同一規約の純粋関数。
 */
export function normalizeBoneNameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export type PedestrianBagKind =
  | 'none'
  | 'backpack'
  | 'tote_bag'
  | 'briefcase'
  | 'shoulder_bag';

export type PedestrianHandPropKind = 'none' | 'smartphone' | 'coffee_cup';

export type PedestrianRecolorMode = 'separated_meshes' | 'atlas_shader' | 'none';

export interface PedestrianModelSpec {
  id: string;
  label: string;
  url: string;
  rigKind: PedestrianRigKind;
  gender: 'female' | 'male';
  style: 'casual' | 'business' | 'classy' | 'worker' | 'athletic' | 'police';
  /** 元 GLB バインドポーズの実測身長（m）— Talking_On_Phone 等の寸法差吸収用基準 */
  referenceBodyHeight: number;
  /** キャラクター本来の基準身長（m: 1.62〜1.76m、警察は 1.80m） */
  targetBaseHeightMeters: number;
  /** モデル自体が帽子・ヘルメットを内蔵しているか */
  hasBuiltInHat: boolean;
  /** 安全な色替えモード（分離メッシュ直接色替え vs 肌保護付きアトラスシェーダ vs 変更なし） */
  recolorMode: PedestrianRecolorMode;
  /** 追加ヘアシルエット（ポニーテール/お団子）を自然に馴染ませられるか */
  allowHairAddon: boolean;
  /** 小学生サイズ起用フラグ（互換維持） */
  canBeChild: boolean;
  /** 主に割り当てる住民ロール */
  preferredRoles: readonly PedestrianRole[];
  /** 実測三角形数（ログ/台帳整合用） */
  triangles: number;
}

export interface PedestrianWardrobePalette {
  label: string;
  roles: readonly PedestrianRole[];
  topHex: number;
  bottomHex: number;
  shoesHex: number;
  accentHex: number;
  /** 上着のティント強度（元テクスチャの布目・皺を維持する 0.45..0.78） */
  topStrength: number;
  /** ボトムスのティント強度 */
  bottomStrength: number;
  /** 髪色のティント強度 */
  hairStrength: number;
}

export interface PedestrianAccessoryLoadout {
  headwear: PedestrianHeadwearKind;
  headwearHex: number;
  hairAddon: PedestrianHairAddonKind;
  eyewear: PedestrianEyewearKind;
  /** 互換プロパティ（eyewear !== 'none'） */
  glasses: boolean;
  glassesHex: number;
  bag: PedestrianBagKind;
  bagHex: number;
  bagAccentHex: number;
  defaultHandProp: PedestrianHandPropKind;
}

export interface PedestrianVariation {
  /** 0..27 固有プロファイルインデックス */
  profileIndex: number;
  /** 見た目ラベル（ログ・デバッグ用） */
  profileLabel: string;
  modelSpec: PedestrianModelSpec;
  role: PedestrianRole;
  ageGroup: PedestrianAgeGroup;
  buildKind: PedestrianBuildKind;
  /** 最終身長 (m: 基準身長 × 0.94..1.06) */
  heightMeters: number;
  /** 個体ごとの身長倍率 (0.94..1.06) */
  heightScaleFactor: number;
  widthScale: number;
  depthScale: number;
  /** 肌の自然な明度微調整のみ（色相は絶対に変更しない: 0.96..1.04） */
  skinLumaFactor: number;
  skinHex: number;
  hairHex: number;
  wardrobe: PedestrianWardrobePalette;
  accessories: PedestrianAccessoryLoadout;
  /** 歩行速度の個体差倍率 (0.90..1.14) */
  speedFactor: number;
  /** 腕振り・歩調テンポの個体差倍率 (0.92..1.16) */
  cadenceFactor: number;
  /** 腕振り幅の個体差 */
  armSwingDelta: number;
}

/**
 * PHASE 5-NPC1: 市民6素体（Adobe Mixamo / 512px 最適化済み / mixamorig 互換 7/7）。
 */
export const PEDESTRIAN_MODEL_SPECS: readonly PedestrianModelSpec[] = [
  {
    id: 'claire',
    label: 'Claire (Casual Female)',
    url: './assets/characters/npc/claire.glb',
    rigKind: 'mixamo',
    gender: 'female',
    style: 'casual',
    referenceBodyHeight: 1.80,
    targetBaseHeightMeters: 1.64,
    hasBuiltInHat: false,
    recolorMode: 'atlas_shader',
    allowHairAddon: true,
    canBeChild: false,
    preferredRoles: ['shopper', 'park_visitor', 'resident', 'caller'],
    triangles: 8181,
  },
  {
    id: 'ch09',
    label: 'Ch09 (Adult Male)',
    url: './assets/characters/npc/Ch09_nonPBR.glb',
    rigKind: 'mixamo',
    gender: 'male',
    style: 'business',
    referenceBodyHeight: 1.61,
    targetBaseHeightMeters: 1.73,
    hasBuiltInHat: false,
    recolorMode: 'atlas_shader',
    allowHairAddon: false,
    canBeChild: false,
    preferredRoles: ['commuter', 'resident', 'caller', 'park_visitor'],
    triangles: 31292,
  },
  {
    id: 'ch29',
    label: 'Ch29 (Adult Female)',
    url: './assets/characters/npc/Ch29_nonPBR.glb',
    rigKind: 'mixamo',
    gender: 'female',
    style: 'business',
    referenceBodyHeight: 1.60,
    targetBaseHeightMeters: 1.63,
    hasBuiltInHat: false,
    recolorMode: 'atlas_shader',
    allowHairAddon: true,
    canBeChild: false,
    preferredRoles: ['commuter', 'shopper', 'caller', 'park_visitor'],
    triangles: 37098,
  },
  {
    id: 'ch01',
    label: 'Ch01 (Casual/Business Male)',
    url: './assets/characters/npc/Ch01_nonPBR.glb',
    rigKind: 'mixamo',
    gender: 'male',
    style: 'casual',
    referenceBodyHeight: 1.77,
    targetBaseHeightMeters: 1.75,
    hasBuiltInHat: false,
    recolorMode: 'separated_meshes',
    allowHairAddon: false,
    canBeChild: false,
    preferredRoles: ['commuter', 'jogger', 'resident', 'caller'],
    triangles: 42818,
  },
  {
    id: 'talking_phone',
    label: 'Ch46 (Talking On Phone)',
    url: './assets/characters/npc/Talking_On_Phone.glb',
    rigKind: 'mixamo',
    gender: 'female',
    style: 'casual',
    referenceBodyHeight: 1.46,
    targetBaseHeightMeters: 1.65,
    hasBuiltInHat: false,
    recolorMode: 'atlas_shader',
    allowHairAddon: true,
    canBeChild: false,
    preferredRoles: ['caller', 'shopper', 'commuter', 'resident'],
    triangles: 24564,
  },
  {
    id: 'ch42',
    label: 'Ch42 (Athletic/Casual Female)',
    url: './assets/characters/npc/Ch42_nonPBR.glb',
    rigKind: 'mixamo',
    gender: 'female',
    style: 'athletic',
    referenceBodyHeight: 1.80,
    targetBaseHeightMeters: 1.68,
    hasBuiltInHat: false,
    recolorMode: 'separated_meshes',
    allowHairAddon: true,
    canBeChild: false,
    preferredRoles: ['jogger', 'park_visitor', 'shopper', 'resident'],
    triangles: 50187,
  },
];

/**
 * PHASE 5-NPC1: 警察隊員 NPC 専用モデル（Adobe Mixamo Swat.glb / 512px 最適化済み）。
 */
export const SWAT_OFFICER_MODEL_SPEC: PedestrianModelSpec = {
  id: 'swat_officer',
  label: 'SWAT Police Officer',
  url: './assets/characters/npc/Swat.glb',
  rigKind: 'mixamo',
  gender: 'male',
  style: 'police',
  referenceBodyHeight: 1.78,
  targetBaseHeightMeters: 1.80,
  hasBuiltInHat: true,
  recolorMode: 'none',
  allowHairAddon: false,
  canBeChild: false,
  preferredRoles: ['commuter'],
  triangles: 19450,
};

/** ロード全失敗時の安全フォールバック */
export const FALLBACK_MIXAMO_MODEL_SPEC: PedestrianModelSpec = {
  id: 'player_fallback',
  label: 'Fallback Mixamo Human',
  url: './assets/characters/player.glb',
  rigKind: 'mixamo',
  gender: 'male',
  style: 'casual',
  referenceBodyHeight: 1.70,
  targetBaseHeightMeters: 1.70,
  hasBuiltInHat: false,
  recolorMode: 'atlas_shader',
  allowHairAddon: false,
  canBeChild: false,
  preferredRoles: ['resident'],
  triangles: 8200,
};

/** 現実的な日本都市住民の髪色パレット（漆黒・ダークブラウン・栗茶・アッシュ・控えめなブラウン・白髪混じり） */
export const PEDESTRIAN_HAIR_PALETTE: readonly number[] = [
  0x171514, // 漆黒
  0x251d18, // ナチュラルブラック
  0x3b281e, // ダークブラウン
  0x543826, // 栗色ブラウン
  0x463d36, // アッシュブラウン
  0x6b4d33, // 柔らかライトブラウン
  0x522922, // 落ち着いたダークボルドー茶
  0x787470, // シニアグレー
];

/** 現実的で落ち着いた街着カラーパレット（16種：黒・茶・濃紺・ベージュ・オリーブ・ワインレッド・グレー・白系 等） */
export const PEDESTRIAN_WARDROBE_PALETTE: readonly PedestrianWardrobePalette[] = [
  {
    label: 'navy_business',
    roles: ['commuter', 'caller'],
    topHex: 0x1e2e47,
    bottomHex: 0x1b2330,
    shoesHex: 0x1a191b,
    accentHex: 0x6f262c,
    topStrength: 0.70,
    bottomStrength: 0.72,
    hairStrength: 0.74,
  },
  {
    label: 'charcoal_suit',
    roles: ['commuter', 'caller'],
    topHex: 0x3a404a,
    bottomHex: 0x262b33,
    shoesHex: 0x221d1a,
    accentHex: 0x284e75,
    topStrength: 0.68,
    bottomStrength: 0.72,
    hairStrength: 0.74,
  },
  {
    label: 'beige_trench',
    roles: ['commuter', 'shopper', 'caller'],
    topHex: 0xc2ab8e,
    bottomHex: 0x2a303b,
    shoesHex: 0x3b2a1e,
    accentHex: 0x5c3e28,
    topStrength: 0.66,
    bottomStrength: 0.70,
    hairStrength: 0.72,
  },
  {
    label: 'offwhite_denim',
    roles: ['shopper', 'park_visitor', 'resident'],
    topHex: 0xe2ddd4,
    bottomHex: 0x2c486b,
    shoesHex: 0xd5d2cb,
    accentHex: 0x69482e,
    topStrength: 0.64,
    bottomStrength: 0.70,
    hairStrength: 0.74,
  },
  {
    label: 'olive_jacket',
    roles: ['park_visitor', 'resident', 'shopper'],
    topHex: 0x4b5d40,
    bottomHex: 0x272a30,
    shoesHex: 0x342a22,
    accentHex: 0x8f7553,
    topStrength: 0.68,
    bottomStrength: 0.72,
    hairStrength: 0.74,
  },
  {
    label: 'wine_red_knit',
    roles: ['shopper', 'caller', 'park_visitor'],
    topHex: 0x782936,
    bottomHex: 0x2d2b30,
    shoesHex: 0x241e1d,
    accentHex: 0xd4c3ab,
    topStrength: 0.68,
    bottomStrength: 0.70,
    hairStrength: 0.74,
  },
  {
    label: 'slate_blue_casual',
    roles: ['commuter', 'resident', 'caller'],
    topHex: 0x3c5875,
    bottomHex: 0xae9a80,
    shoesHex: 0x362b23,
    accentHex: 0x232d3b,
    topStrength: 0.68,
    bottomStrength: 0.68,
    hairStrength: 0.72,
  },
  {
    label: 'warm_brown_cardigan',
    roles: ['park_visitor', 'shopper', 'resident'],
    topHex: 0x6d4e39,
    bottomHex: 0x33373e,
    shoesHex: 0x2a211b,
    accentHex: 0xd9cbb6,
    topStrength: 0.68,
    bottomStrength: 0.70,
    hairStrength: 0.74,
  },
  {
    label: 'black_monotone',
    roles: ['commuter', 'caller', 'shopper'],
    topHex: 0x24262b,
    bottomHex: 0x373b42,
    shoesHex: 0x1c1d21,
    accentHex: 0x9aa0a8,
    topStrength: 0.72,
    bottomStrength: 0.68,
    hairStrength: 0.74,
  },
  {
    label: 'sage_park_stroll',
    roles: ['park_visitor', 'resident', 'shopper'],
    topHex: 0x667c6a,
    bottomHex: 0xc2b59e,
    shoesHex: 0x453b31,
    accentHex: 0x4a3b2c,
    topStrength: 0.66,
    bottomStrength: 0.66,
    hairStrength: 0.72,
  },
  {
    label: 'heather_gray_sport',
    roles: ['jogger', 'park_visitor', 'resident'],
    topHex: 0x8e959e,
    bottomHex: 0x232833,
    shoesHex: 0xd8dce2,
    accentHex: 0x29629c,
    topStrength: 0.66,
    bottomStrength: 0.72,
    hairStrength: 0.74,
  },
  {
    label: 'sport_navy_teal',
    roles: ['jogger'],
    topHex: 0x26546e,
    bottomHex: 0x1f242c,
    shoesHex: 0xd06a3c,
    accentHex: 0x438ca8,
    topStrength: 0.70,
    bottomStrength: 0.74,
    hairStrength: 0.74,
  },
  {
    label: 'sport_crimson_charcoal',
    roles: ['jogger'],
    topHex: 0x9c383e,
    bottomHex: 0x252930,
    shoesHex: 0xdfe3e8,
    accentHex: 0x2d323b,
    topStrength: 0.68,
    bottomStrength: 0.74,
    hairStrength: 0.74,
  },
  {
    label: 'sport_mint_gray',
    roles: ['jogger', 'park_visitor'],
    topHex: 0x56827c,
    bottomHex: 0x2e343d,
    shoesHex: 0xe6e6e0,
    accentHex: 0x2b3e47,
    topStrength: 0.68,
    bottomStrength: 0.72,
    hairStrength: 0.72,
  },
  {
    label: 'terracotta_shopper',
    roles: ['shopper', 'resident'],
    topHex: 0xa45b42,
    bottomHex: 0x2d3c52,
    shoesHex: 0x3b2c22,
    accentHex: 0xd9ccb8,
    topStrength: 0.66,
    bottomStrength: 0.70,
    hairStrength: 0.74,
  },
  {
    label: 'cream_knit_commuter',
    roles: ['commuter', 'caller', 'shopper'],
    topHex: 0xd5cab8,
    bottomHex: 0x28303d,
    shoesHex: 0x2b231e,
    accentHex: 0x6b3a2e,
    topStrength: 0.64,
    bottomStrength: 0.72,
    hairStrength: 0.74,
  },
  {
    label: 'burgundy_coat_denim',
    roles: ['shopper', 'park_visitor', 'resident'],
    topHex: 0x6b2232,
    bottomHex: 0x2b4566,
    shoesHex: 0x2b211c,
    accentHex: 0xc9b59c,
    topStrength: 0.68,
    bottomStrength: 0.72,
    hairStrength: 0.74,
  },
  {
    label: 'white_shirt_charcoal',
    roles: ['commuter', 'resident', 'caller'],
    topHex: 0xe8e6e0,
    bottomHex: 0x333942,
    shoesHex: 0x1d1e22,
    accentHex: 0x243b59,
    topStrength: 0.64,
    bottomStrength: 0.72,
    hairStrength: 0.74,
  },
];

interface DeterministicProfileRecipe {
  label: string;
  modelId: string;
  role: PedestrianRole;
  wardrobeLabel: string;
  hairIdx: number;
  heightScale: number;
  widthScale: number;
  skinLuma: number;
  headwear: PedestrianHeadwearKind;
  headwearHex: number;
  hairAddon: PedestrianHairAddonKind;
  eyewear: PedestrianEyewearKind;
  glassesHex: number;
  bag: PedestrianBagKind;
  bagHex: number;
  bagAccentHex: number;
  defaultHandProp: PedestrianHandPropKind;
  speedFactor: number;
  cadenceFactor: number;
}

/**
 * 28パターンの決定的住民レシピ（市民6素体 × 6ロール × 豊富な色/帽子/髪型/メガネ/バッグ/持ち物組み合わせ）。
 * どの2人を並べてもクローンに見えないよう、モデル・服装・小物・身長を均等分散している。
 */
const DETERMINISTIC_CITIZEN_RECIPES: readonly DeterministicProfileRecipe[] = [
  // --- 1..6: Commuter (通勤・ビジネス 6名) ---
  {
    label: 'commuter_ch09_navy_briefcase',
    modelId: 'ch09',
    role: 'commuter',
    wardrobeLabel: 'navy_business',
    hairIdx: 0,
    heightScale: 1.02,
    widthScale: 1.01,
    skinLuma: 1.0,
    headwear: 'none',
    headwearHex: 0x22262e,
    hairAddon: 'none',
    eyewear: 'glasses',
    glassesHex: 0x222429,
    bag: 'briefcase',
    bagHex: 0x23201e,
    bagAccentHex: 0x9b8964,
    defaultHandProp: 'none',
    speedFactor: 1.08,
    cadenceFactor: 1.06,
  },
  {
    label: 'commuter_ch29_beige_tote',
    modelId: 'ch29',
    role: 'commuter',
    wardrobeLabel: 'beige_trench',
    hairIdx: 2,
    heightScale: 0.99,
    widthScale: 0.98,
    skinLuma: 1.02,
    headwear: 'none',
    headwearHex: 0x2e323b,
    hairAddon: 'bun',
    eyewear: 'none',
    glassesHex: 0x3b2c20,
    bag: 'tote_bag',
    bagHex: 0x5c3e29,
    bagAccentHex: 0xc2a878,
    defaultHandProp: 'none',
    speedFactor: 1.05,
    cadenceFactor: 1.04,
  },
  {
    label: 'commuter_ch01_charcoal_pack',
    modelId: 'ch01',
    role: 'commuter',
    wardrobeLabel: 'charcoal_suit',
    hairIdx: 1,
    heightScale: 1.04,
    widthScale: 1.02,
    skinLuma: 0.98,
    headwear: 'none',
    headwearHex: 0x232830,
    hairAddon: 'none',
    eyewear: 'glasses',
    glassesHex: 0x454a52,
    bag: 'backpack',
    bagHex: 0x1e242e,
    bagAccentHex: 0x3b4554,
    defaultHandProp: 'none',
    speedFactor: 1.10,
    cadenceFactor: 1.08,
  },
  {
    label: 'commuter_claire_black_coffee',
    modelId: 'claire',
    role: 'commuter',
    wardrobeLabel: 'black_monotone',
    hairIdx: 3,
    heightScale: 0.97,
    widthScale: 0.98,
    skinLuma: 1.01,
    headwear: 'headband',
    headwearHex: 0x292b30,
    hairAddon: 'ponytail',
    eyewear: 'none',
    glassesHex: 0x2a2420,
    bag: 'tote_bag',
    bagHex: 0x242830,
    bagAccentHex: 0x8b7e6b,
    defaultHandProp: 'coffee_cup',
    speedFactor: 1.04,
    cadenceFactor: 1.05,
  },
  {
    label: 'commuter_talking_cream_briefcase',
    modelId: 'talking_phone',
    role: 'commuter',
    wardrobeLabel: 'cream_knit_commuter',
    hairIdx: 4,
    heightScale: 1.01,
    widthScale: 0.99,
    skinLuma: 1.0,
    headwear: 'none',
    headwearHex: 0x333740,
    hairAddon: 'none',
    eyewear: 'glasses',
    glassesHex: 0x4f3524,
    bag: 'briefcase',
    bagHex: 0x463022,
    bagAccentHex: 0xbda470,
    defaultHandProp: 'none',
    speedFactor: 1.07,
    cadenceFactor: 1.05,
  },
  {
    label: 'commuter_ch09_slate_pack',
    modelId: 'ch09',
    role: 'commuter',
    wardrobeLabel: 'slate_blue_casual',
    hairIdx: 1,
    heightScale: 0.98,
    widthScale: 1.03,
    skinLuma: 0.97,
    headwear: 'none',
    headwearHex: 0x202c3d,
    hairAddon: 'none',
    eyewear: 'sunglasses',
    glassesHex: 0x181a1f,
    bag: 'backpack',
    bagHex: 0x2c3645,
    bagAccentHex: 0x566478,
    defaultHandProp: 'none',
    speedFactor: 1.06,
    cadenceFactor: 1.04,
  },

  // --- 7..11: Shopper (買い物客 5名) ---
  {
    label: 'shopper_claire_wine_tote',
    modelId: 'claire',
    role: 'shopper',
    wardrobeLabel: 'wine_red_knit',
    hairIdx: 2,
    heightScale: 0.96,
    widthScale: 0.97,
    skinLuma: 1.02,
    headwear: 'beanie',
    headwearHex: 0xc9b99e,
    hairAddon: 'none',
    eyewear: 'none',
    glassesHex: 0x3b2c20,
    bag: 'tote_bag',
    bagHex: 0xd6cbb8,
    bagAccentHex: 0x782936,
    defaultHandProp: 'none',
    speedFactor: 0.95,
    cadenceFactor: 0.96,
  },
  {
    label: 'shopper_ch29_offwhite_tote',
    modelId: 'ch29',
    role: 'shopper',
    wardrobeLabel: 'offwhite_denim',
    hairIdx: 5,
    heightScale: 1.02,
    widthScale: 0.99,
    skinLuma: 1.0,
    headwear: 'headband',
    headwearHex: 0x82303b,
    hairAddon: 'ponytail',
    eyewear: 'sunglasses',
    glassesHex: 0x2e211a,
    bag: 'tote_bag',
    bagHex: 0x304a6b,
    bagAccentHex: 0xd6c6a8,
    defaultHandProp: 'none',
    speedFactor: 0.94,
    cadenceFactor: 0.95,
  },
  {
    label: 'shopper_ch42_terracotta_pack',
    modelId: 'ch42',
    role: 'shopper',
    wardrobeLabel: 'terracotta_shopper',
    hairIdx: 3,
    heightScale: 0.95,
    widthScale: 0.98,
    skinLuma: 1.01,
    headwear: 'cap',
    headwearHex: 0xd4ccb8,
    hairAddon: 'none',
    eyewear: 'none',
    glassesHex: 0x222429,
    bag: 'backpack',
    bagHex: 0x5c4330,
    bagAccentHex: 0x87684f,
    defaultHandProp: 'none',
    speedFactor: 0.98,
    cadenceFactor: 0.98,
  },
  {
    label: 'shopper_ch01_olive_tote',
    modelId: 'ch01',
    role: 'shopper',
    wardrobeLabel: 'olive_jacket',
    hairIdx: 4,
    heightScale: 1.00,
    widthScale: 1.01,
    skinLuma: 0.99,
    headwear: 'beanie',
    headwearHex: 0x2d3238,
    hairAddon: 'none',
    eyewear: 'glasses',
    glassesHex: 0x382a1e,
    bag: 'tote_bag',
    bagHex: 0x3d4d38,
    bagAccentHex: 0x998468,
    defaultHandProp: 'none',
    speedFactor: 0.97,
    cadenceFactor: 0.97,
  },
  {
    label: 'shopper_talking_brown_tote',
    modelId: 'talking_phone',
    role: 'shopper',
    wardrobeLabel: 'warm_brown_cardigan',
    hairIdx: 6,
    heightScale: 0.98,
    widthScale: 1.0,
    skinLuma: 1.02,
    headwear: 'none',
    headwearHex: 0x45352b,
    hairAddon: 'bun',
    eyewear: 'none',
    glassesHex: 0x2a2420,
    bag: 'tote_bag',
    bagHex: 0x8f6b48,
    bagAccentHex: 0x4a3524,
    defaultHandProp: 'coffee_cup',
    speedFactor: 0.93,
    cadenceFactor: 0.95,
  },

  // --- 12..16: Park Visitor (公園リラックス 5名) ---
  {
    label: 'park_claire_sage_coffee',
    modelId: 'claire',
    role: 'park_visitor',
    wardrobeLabel: 'sage_park_stroll',
    hairIdx: 3,
    heightScale: 1.01,
    widthScale: 0.98,
    skinLuma: 1.01,
    headwear: 'none',
    headwearHex: 0x5b6b59,
    hairAddon: 'ponytail',
    eyewear: 'none',
    glassesHex: 0x332b24,
    bag: 'tote_bag',
    bagHex: 0xc9b99b,
    bagAccentHex: 0x5c6e58,
    defaultHandProp: 'coffee_cup',
    speedFactor: 0.92,
    cadenceFactor: 0.93,
  },
  {
    label: 'park_ch09_brown_coffee',
    modelId: 'ch09',
    role: 'park_visitor',
    wardrobeLabel: 'warm_brown_cardigan',
    hairIdx: 7,
    heightScale: 0.97,
    widthScale: 1.03,
    skinLuma: 0.98,
    headwear: 'cap',
    headwearHex: 0x364538,
    hairAddon: 'none',
    eyewear: 'glasses',
    glassesHex: 0x5c5347,
    bag: 'none',
    bagHex: 0x383c42,
    bagAccentHex: 0x6b6052,
    defaultHandProp: 'coffee_cup',
    speedFactor: 0.90,
    cadenceFactor: 0.92,
  },
  {
    label: 'park_ch42_mint_pack',
    modelId: 'ch42',
    role: 'park_visitor',
    wardrobeLabel: 'sport_mint_gray',
    hairIdx: 2,
    heightScale: 1.03,
    widthScale: 0.97,
    skinLuma: 1.0,
    headwear: 'headband',
    headwearHex: 0xe6e2d8,
    hairAddon: 'ponytail',
    eyewear: 'sunglasses',
    glassesHex: 0x202226,
    bag: 'backpack',
    bagHex: 0x33474a,
    bagAccentHex: 0x769994,
    defaultHandProp: 'coffee_cup',
    speedFactor: 0.95,
    cadenceFactor: 0.96,
  },
  {
    label: 'park_ch29_beige_relax',
    modelId: 'ch29',
    role: 'park_visitor',
    wardrobeLabel: 'beige_trench',
    hairIdx: 5,
    heightScale: 0.95,
    widthScale: 0.98,
    skinLuma: 1.03,
    headwear: 'beanie',
    headwearHex: 0x6e323c,
    hairAddon: 'none',
    eyewear: 'none',
    glassesHex: 0x2b2420,
    bag: 'tote_bag',
    bagHex: 0x4d3a2c,
    bagAccentHex: 0xbda688,
    defaultHandProp: 'coffee_cup',
    speedFactor: 0.91,
    cadenceFactor: 0.93,
  },
  {
    label: 'park_ch01_offwhite_stroll',
    modelId: 'ch01',
    role: 'park_visitor',
    wardrobeLabel: 'offwhite_denim',
    hairIdx: 0,
    heightScale: 0.99,
    widthScale: 1.0,
    skinLuma: 0.99,
    headwear: 'cap',
    headwearHex: 0x243652,
    hairAddon: 'none',
    eyewear: 'none',
    glassesHex: 0x1e2024,
    bag: 'backpack',
    bagHex: 0x3e4c3a,
    bagAccentHex: 0x7a6549,
    defaultHandProp: 'none',
    speedFactor: 0.94,
    cadenceFactor: 0.95,
  },

  // --- 17..20: Caller (スマホ通話・待ち合わせ 4名) ---
  {
    label: 'caller_talking_navy',
    modelId: 'talking_phone',
    role: 'caller',
    wardrobeLabel: 'navy_business',
    hairIdx: 1,
    heightScale: 1.00,
    widthScale: 0.98,
    skinLuma: 1.01,
    headwear: 'none',
    headwearHex: 0x22262e,
    hairAddon: 'ponytail',
    eyewear: 'none',
    glassesHex: 0x2a2420,
    bag: 'tote_bag',
    bagHex: 0x242a36,
    bagAccentHex: 0x8c7b65,
    defaultHandProp: 'smartphone',
    speedFactor: 0.96,
    cadenceFactor: 0.96,
  },
  {
    label: 'caller_ch09_black_sunglasses',
    modelId: 'ch09',
    role: 'caller',
    wardrobeLabel: 'black_monotone',
    hairIdx: 0,
    heightScale: 1.05,
    widthScale: 1.02,
    skinLuma: 0.98,
    headwear: 'none',
    headwearHex: 0x222429,
    hairAddon: 'none',
    eyewear: 'sunglasses',
    glassesHex: 0x15171c,
    bag: 'briefcase',
    bagHex: 0x1f2126,
    bagAccentHex: 0x858a94,
    defaultHandProp: 'smartphone',
    speedFactor: 0.98,
    cadenceFactor: 0.98,
  },
  {
    label: 'caller_ch29_wine_glasses',
    modelId: 'ch29',
    role: 'caller',
    wardrobeLabel: 'wine_red_knit',
    hairIdx: 4,
    heightScale: 0.97,
    widthScale: 0.99,
    skinLuma: 1.0,
    headwear: 'none',
    headwearHex: 0x3b2c32,
    hairAddon: 'bun',
    eyewear: 'glasses',
    glassesHex: 0x6b472b,
    bag: 'tote_bag',
    bagHex: 0x612632,
    bagAccentHex: 0xd9c5a9,
    defaultHandProp: 'smartphone',
    speedFactor: 0.95,
    cadenceFactor: 0.97,
  },
  {
    label: 'caller_ch01_slate_pack',
    modelId: 'ch01',
    role: 'caller',
    wardrobeLabel: 'slate_blue_casual',
    hairIdx: 2,
    heightScale: 0.96,
    widthScale: 1.01,
    skinLuma: 1.01,
    headwear: 'cap',
    headwearHex: 0x2c3038,
    hairAddon: 'none',
    eyewear: 'none',
    glassesHex: 0x222429,
    bag: 'backpack',
    bagHex: 0x2b323d,
    bagAccentHex: 0x5c687a,
    defaultHandProp: 'smartphone',
    speedFactor: 0.99,
    cadenceFactor: 1.0,
  },

  // --- 21..24: Jogger (ジョガー・散歩 4名) ---
  {
    label: 'jogger_ch42_crimson_ponytail',
    modelId: 'ch42',
    role: 'jogger',
    wardrobeLabel: 'sport_crimson_charcoal',
    hairIdx: 1,
    heightScale: 1.02,
    widthScale: 0.96,
    skinLuma: 1.0,
    headwear: 'headband',
    headwearHex: 0x242830,
    hairAddon: 'ponytail',
    eyewear: 'none',
    glassesHex: 0x1c1e22,
    bag: 'none',
    bagHex: 0x22262e,
    bagAccentHex: 0x8f2929,
    defaultHandProp: 'none',
    speedFactor: 1.12,
    cadenceFactor: 1.14,
  },
  {
    label: 'jogger_ch01_navy_cap',
    modelId: 'ch01',
    role: 'jogger',
    wardrobeLabel: 'sport_navy_teal',
    hairIdx: 0,
    heightScale: 1.05,
    widthScale: 0.99,
    skinLuma: 0.97,
    headwear: 'cap',
    headwearHex: 0x1e3854,
    hairAddon: 'none',
    eyewear: 'sunglasses',
    glassesHex: 0x181b20,
    bag: 'none',
    bagHex: 0x22262e,
    bagAccentHex: 0x3b7899,
    defaultHandProp: 'none',
    speedFactor: 1.14,
    cadenceFactor: 1.15,
  },
  {
    label: 'jogger_claire_gray_cap',
    modelId: 'claire',
    role: 'jogger',
    wardrobeLabel: 'heather_gray_sport',
    hairIdx: 5,
    heightScale: 0.98,
    widthScale: 0.97,
    skinLuma: 1.01,
    headwear: 'cap',
    headwearHex: 0x7c2b35,
    hairAddon: 'none',
    eyewear: 'none',
    glassesHex: 0x222429,
    bag: 'none',
    bagHex: 0x2a2f38,
    bagAccentHex: 0x88929e,
    defaultHandProp: 'none',
    speedFactor: 1.10,
    cadenceFactor: 1.12,
  },
  {
    label: 'jogger_ch42_mint_headband',
    modelId: 'ch42',
    role: 'jogger',
    wardrobeLabel: 'sport_mint_gray',
    hairIdx: 3,
    heightScale: 0.99,
    widthScale: 0.96,
    skinLuma: 1.02,
    headwear: 'headband',
    headwearHex: 0x3a6e68,
    hairAddon: 'bun',
    eyewear: 'none',
    glassesHex: 0x222429,
    bag: 'none',
    bagHex: 0x2a3638,
    bagAccentHex: 0x5c8c86,
    defaultHandProp: 'none',
    speedFactor: 1.11,
    cadenceFactor: 1.13,
  },

  // --- 25..28: Resident (住宅街の住人 4名) ---
  {
    label: 'resident_ch09_olive_beanie',
    modelId: 'ch09',
    role: 'resident',
    wardrobeLabel: 'olive_jacket',
    hairIdx: 2,
    heightScale: 0.96,
    widthScale: 1.04,
    skinLuma: 0.99,
    headwear: 'beanie',
    headwearHex: 0x454a3d,
    hairAddon: 'none',
    eyewear: 'none',
    glassesHex: 0x332b24,
    bag: 'backpack',
    bagHex: 0x3d362e,
    bagAccentHex: 0x756654,
    defaultHandProp: 'none',
    speedFactor: 0.96,
    cadenceFactor: 0.97,
  },
  {
    label: 'resident_claire_terracotta_tote',
    modelId: 'claire',
    role: 'resident',
    wardrobeLabel: 'terracotta_shopper',
    hairIdx: 6,
    heightScale: 1.03,
    widthScale: 0.99,
    skinLuma: 1.0,
    headwear: 'none',
    headwearHex: 0x6b4738,
    hairAddon: 'bun',
    eyewear: 'glasses',
    glassesHex: 0x543826,
    bag: 'tote_bag',
    bagHex: 0xc2b296,
    bagAccentHex: 0x8f4d38,
    defaultHandProp: 'none',
    speedFactor: 0.95,
    cadenceFactor: 0.96,
  },
  {
    label: 'resident_talking_sage_coffee',
    modelId: 'talking_phone',
    role: 'resident',
    wardrobeLabel: 'sage_park_stroll',
    hairIdx: 4,
    heightScale: 0.95,
    widthScale: 1.0,
    skinLuma: 1.02,
    headwear: 'beanie',
    headwearHex: 0x2c3c4f,
    hairAddon: 'none',
    eyewear: 'none',
    glassesHex: 0x2c2520,
    bag: 'backpack',
    bagHex: 0x2f3b4a,
    bagAccentHex: 0x788a9e,
    defaultHandProp: 'coffee_cup',
    speedFactor: 0.94,
    cadenceFactor: 0.95,
  },
  {
    label: 'resident_ch01_gray_glasses',
    modelId: 'ch01',
    role: 'resident',
    wardrobeLabel: 'heather_gray_sport',
    hairIdx: 7,
    heightScale: 0.98,
    widthScale: 1.02,
    skinLuma: 0.98,
    headwear: 'none',
    headwearHex: 0x3b3f47,
    hairAddon: 'none',
    eyewear: 'glasses',
    glassesHex: 0x2b2e36,
    bag: 'tote_bag',
    bagHex: 0x343b45,
    bagAccentHex: 0x8c95a3,
    defaultHandProp: 'none',
    speedFactor: 0.95,
    cadenceFactor: 0.96,
  },

  // --- 29..36: PHASE 5-NPC4 増員住民（自宅周辺・コンビニ・日本寺院＆参道・公園・東側大通り 8名） ---
  {
    label: 'home_claire_burgundy_shoulder',
    modelId: 'claire',
    role: 'resident',
    wardrobeLabel: 'burgundy_coat_denim',
    hairIdx: 2,
    heightScale: 0.96,
    widthScale: 0.98,
    skinLuma: 1.01,
    headwear: 'none',
    headwearHex: 0x3b2c2a,
    hairAddon: 'bob_volume',
    eyewear: 'glasses',
    glassesHex: 0x3b2c20,
    bag: 'shoulder_bag',
    bagHex: 0x5c3e29,
    bagAccentHex: 0xc2a878,
    defaultHandProp: 'none',
    speedFactor: 0.95,
    cadenceFactor: 0.96,
  },
  {
    label: 'west_ch09_whiteshirt_shoulder',
    modelId: 'ch09',
    role: 'resident',
    wardrobeLabel: 'white_shirt_charcoal',
    hairIdx: 1,
    heightScale: 1.02,
    widthScale: 1.01,
    skinLuma: 0.99,
    headwear: 'cap',
    headwearHex: 0x1e2e47,
    hairAddon: 'none',
    eyewear: 'none',
    glassesHex: 0x222429,
    bag: 'shoulder_bag',
    bagHex: 0x283242,
    bagAccentHex: 0x6b7c94,
    defaultHandProp: 'coffee_cup',
    speedFactor: 0.98,
    cadenceFactor: 0.98,
  },
  {
    label: 'konbini_s_ch29_olive_bob',
    modelId: 'ch29',
    role: 'shopper',
    wardrobeLabel: 'olive_jacket',
    hairIdx: 4,
    heightScale: 0.94,
    widthScale: 0.97,
    skinLuma: 1.02,
    headwear: 'none',
    headwearHex: 0x4b5d40,
    hairAddon: 'bob_volume',
    eyewear: 'none',
    glassesHex: 0x2a2420,
    bag: 'shoulder_bag',
    bagHex: 0xb8a386,
    bagAccentHex: 0x4f3e2d,
    defaultHandProp: 'none',
    speedFactor: 0.94,
    cadenceFactor: 0.95,
  },
  {
    label: 'konbini_n_ch01_navy_beanie',
    modelId: 'ch01',
    role: 'shopper',
    wardrobeLabel: 'navy_business',
    hairIdx: 0,
    heightScale: 1.04,
    widthScale: 1.02,
    skinLuma: 0.98,
    headwear: 'beanie',
    headwearHex: 0x3a404a,
    hairAddon: 'none',
    eyewear: 'glasses',
    glassesHex: 0x202329,
    bag: 'backpack',
    bagHex: 0x232830,
    bagAccentHex: 0x6c7582,
    defaultHandProp: 'coffee_cup',
    speedFactor: 0.99,
    cadenceFactor: 1.0,
  },
  {
    label: 'temple_talking_beige_bob',
    modelId: 'talking_phone',
    role: 'park_visitor',
    wardrobeLabel: 'beige_trench',
    hairIdx: 0,
    heightScale: 0.97,
    widthScale: 0.99,
    skinLuma: 1.01,
    headwear: 'none',
    headwearHex: 0x6d4e39,
    hairAddon: 'bob_volume',
    eyewear: 'none',
    glassesHex: 0x3b2c20,
    bag: 'shoulder_bag',
    bagHex: 0x4a3524,
    bagAccentHex: 0xc2ab8e,
    defaultHandProp: 'none',
    speedFactor: 0.91,
    cadenceFactor: 0.93,
  },
  {
    label: 'temple_ch42_sage_cap',
    modelId: 'ch42',
    role: 'resident',
    wardrobeLabel: 'sage_park_stroll',
    hairIdx: 3,
    heightScale: 1.01,
    widthScale: 0.97,
    skinLuma: 1.0,
    headwear: 'cap',
    headwearHex: 0xc9b99e,
    hairAddon: 'none',
    eyewear: 'sunglasses',
    glassesHex: 0x24201c,
    bag: 'backpack',
    bagHex: 0x4b5d40,
    bagAccentHex: 0xc2b59e,
    defaultHandProp: 'none',
    speedFactor: 0.95,
    cadenceFactor: 0.96,
  },
  {
    label: 'park_sw_claire_offwhite_bun',
    modelId: 'claire',
    role: 'park_visitor',
    wardrobeLabel: 'offwhite_denim',
    hairIdx: 5,
    heightScale: 0.95,
    widthScale: 0.98,
    skinLuma: 1.02,
    headwear: 'headband',
    headwearHex: 0x2c486b,
    hairAddon: 'bun',
    eyewear: 'none',
    glassesHex: 0x2a2420,
    bag: 'shoulder_bag',
    bagHex: 0x2c486b,
    bagAccentHex: 0xe2ddd4,
    defaultHandProp: 'coffee_cup',
    speedFactor: 0.93,
    cadenceFactor: 0.94,
  },
  {
    label: 'ave_e_ch01_whiteshirt_briefcase',
    modelId: 'ch01',
    role: 'commuter',
    wardrobeLabel: 'white_shirt_charcoal',
    hairIdx: 2,
    heightScale: 1.05,
    widthScale: 1.01,
    skinLuma: 0.99,
    headwear: 'none',
    headwearHex: 0x1e2e47,
    hairAddon: 'none',
    eyewear: 'glasses',
    glassesHex: 0x2b2e36,
    bag: 'briefcase',
    bagHex: 0x23201e,
    bagAccentHex: 0x9b8964,
    defaultHandProp: 'none',
    speedFactor: 1.07,
    cadenceFactor: 1.05,
  },
];

/** 定義済み市民外見レシピ総数（36パターン） */
export const DETERMINISTIC_CITIZEN_RECIPE_COUNT =
  DETERMINISTIC_CITIZEN_RECIPES.length;

/**
 * 住民 count 人分のバリエーションプランを決定的に生成する（36種類の個性あるプロファイル保証）。
 * - 利用可能なロード済みモデル一覧（availableSpecs）に基づき、ロード失敗モデルがあれば自動で代替素体へフォールバック。
 * - 各個体は 0.94〜1.05 倍の自然な身長差、肌色保護カラーパレット、髪型/帽子/メガネ/バッグ/持ち物を持つ。
 */
export function createPedestrianVariationPlan(
  count: number,
  availableSpecs: readonly PedestrianModelSpec[],
  roles?: readonly PedestrianRole[],
): PedestrianVariation[] {
  const safeSpecs =
    availableSpecs.length > 0 ? availableSpecs : [FALLBACK_MIXAMO_MODEL_SPEC];
  const specById = new Map<string, PedestrianModelSpec>();
  for (let i = 0; i < safeSpecs.length; i += 1) {
    specById.set(safeSpecs[i].id, safeSpecs[i]);
  }
  const wardrobeByLabel = new Map<string, PedestrianWardrobePalette>();
  for (let i = 0; i < PEDESTRIAN_WARDROBE_PALETTE.length; i += 1) {
    wardrobeByLabel.set(
      PEDESTRIAN_WARDROBE_PALETTE[i].label,
      PEDESTRIAN_WARDROBE_PALETTE[i],
    );
  }

  const plan: PedestrianVariation[] = [];
  for (let i = 0; i < count; i += 1) {
    const recipe =
      DETERMINISTIC_CITIZEN_RECIPES[i % DETERMINISTIC_CITIZEN_RECIPES.length];
    const desiredRole = roles?.[i] ?? recipe.role;
    const modelSpec =
      specById.get(recipe.modelId) ?? safeSpecs[i % safeSpecs.length];
    const wardrobe =
      wardrobeByLabel.get(recipe.wardrobeLabel) ??
      PEDESTRIAN_WARDROBE_PALETTE[i % PEDESTRIAN_WARDROBE_PALETTE.length];
    const hairHex =
      PEDESTRIAN_HAIR_PALETTE[recipe.hairIdx % PEDESTRIAN_HAIR_PALETTE.length];

    const heightScaleFactor = Math.max(
      PEDESTRIAN_HEIGHT_SCALE_MIN,
      Math.min(PEDESTRIAN_HEIGHT_SCALE_MAX, recipe.heightScale),
    );
    const heightMeters =
      Math.round(modelSpec.targetBaseHeightMeters * heightScaleFactor * 100) /
      100;

    // 帽子あり・髪型追加不可モデルでは追加ヘアシルエットを自動無効化して干渉を防止
    const hairAddon: PedestrianHairAddonKind =
      modelSpec.allowHairAddon &&
      (recipe.headwear === 'none' || recipe.headwear === 'headband')
        ? recipe.hairAddon
        : 'none';

    const headwear: PedestrianHeadwearKind = modelSpec.hasBuiltInHat
      ? 'none'
      : recipe.headwear;

    const buildKind: PedestrianBuildKind =
      recipe.widthScale <= 0.97
        ? 'slim'
        : recipe.widthScale >= 1.03
          ? 'stocky'
          : 'standard';

    plan.push({
      profileIndex: i,
      profileLabel: recipe.label,
      modelSpec,
      role: desiredRole,
      ageGroup: 'adult',
      buildKind,
      heightMeters,
      heightScaleFactor,
      widthScale: recipe.widthScale,
      depthScale: 0.98 + (recipe.widthScale - 0.98) * 0.65,
      skinLumaFactor: recipe.skinLuma,
      skinHex: 0xefc5a4,
      hairHex,
      wardrobe,
      accessories: {
        headwear,
        headwearHex: recipe.headwearHex,
        hairAddon,
        eyewear: recipe.eyewear,
        glasses: recipe.eyewear !== 'none',
        glassesHex: recipe.glassesHex,
        bag: recipe.bag,
        bagHex: recipe.bagHex,
        bagAccentHex: recipe.bagAccentHex,
        defaultHandProp: recipe.defaultHandProp,
      },
      speedFactor: recipe.speedFactor,
      cadenceFactor: recipe.cadenceFactor,
      armSwingDelta: ((i % 5) - 2) * 0.03,
    });
  }

  return plan;
}
