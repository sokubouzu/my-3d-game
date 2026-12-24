import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import {
  CITY_METRICS,
  type CollisionWorld,
  type WalkableSlopeAxis,
} from './collisionWorld';
import {
  HOME_TV_CHANNEL_TITLES,
  HomeTvScreenController,
  type HomeTvChannel,
  type HomeTvLiveContext,
} from './homeTvScreen';
import { mergeSimpleGeometries } from './infraGeometry';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import {
  instantiateSharedFurniture,
  loadFurnitureTemplate,
  type FurnitureTemplate,
} from './furnitureLibrary';
import {
  FURNITURE_ASSET_IDS,
  HOME_CC0_FURNITURE_PLACEMENTS,
  HOME_REPLACED_PRIMITIVE_NODE_NAMES,
  HOME_TV_REALIGN_DELTA_Y,
  type FurnitureAssetId,
} from './playerHomeFurnitureConfig';
import {
  instantiateSharedHomeFixture,
  loadHomeFixtureTemplate,
  type HomeFixtureTemplate,
} from './homeFixturesLibrary';
import {
  HOME5_BATH_WATER_SYNC,
  HOME5_OBB_OVERRIDES,
  HOME5_REPLACED_PRIMITIVE_NODE_NAMES,
  HOME5_VANITY_FAUCET_SYNC,
  HOME5_WASH_TOWEL_REALIGN,
  HOME6_FRIDGE_ITEM_REALIGN,
  HOME6_FRIDGE_SYNC,
  HOME6_KITCHEN_FAUCET_SYNC,
  HOME6_KITCHEN_PROP_REALIGN,
  HOME6_OBB_OVERRIDES,
  HOME6_REPLACED_PRIMITIVE_NODE_NAMES,
  HOME_ALL_FIXTURE_PLACEMENTS,
  HOME_FIXTURE_ASSET_IDS,
  type HomeFixtureAssetId,
} from './playerHomeFixturesConfig';
import {
  HOME_CLOSET_SPEC,
  HOME_SEAT_SPECS,
  HOME_SHOWER_SPEC,
  getHomeSeatSpec,
  type HomeSeatId,
} from './playerHomeLifeConfig';
import { createWaterDropletParticleTexture } from './parkFountain';
import { HOME_KUROSHIO_DISPLAY_SPEC } from '../gameplay/kuroshioWorldReactionLogic';
import {
  buildHomeKuroshioDisplay,
  type HomeKuroshioDisplayHandle,
} from './homeKuroshioDisplay';

export type { HomeTvChannel, HomeTvLiveContext };

export type HomeGimmickKind =
  | 'none'
  | 'tv'
  | 'kitchen_faucet'
  | 'fridge'
  | 'toilet'
  | 'bath'
  | 'vanity_faucet'
  | 'seat_sofa'
  | 'seat_chair'
  | 'shower'
  | 'closet'
  | 'kuroshio_display';

export interface HomeSeatWorldPose {
  readonly seatId: HomeSeatId;
  readonly label: string;
  readonly seatRootX: number;
  readonly seatRootY: number;
  readonly seatRootZ: number;
  readonly standX: number;
  readonly standY: number;
  readonly standZ: number;
  readonly facingYaw: number;
  readonly cameraPreferredYaw: number;
}

export interface HomeShowerWorldPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly cameraPreferredYaw: number;
}

export interface HomeGimmickTriggerResult {
  kind: HomeGimmickKind;
  toastMessage: string;
  toastSubText: string | null;
  soundEvent:
    | 'none'
    | 'tv_on'
    | 'tv_off'
    | 'faucet_on'
    | 'faucet_off'
    | 'fridge_open'
    | 'fridge_close'
    | 'toilet_flush'
    | 'bath_on'
    | 'bath_off';
}

export interface HomeMinimapRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly garageMinX: number;
  readonly garageMaxX: number;
  readonly garageMinZ: number;
  readonly garageMaxZ: number;
  readonly iconX: number;
  readonly iconZ: number;
}

export interface PlayerHomeMetrics {
  readonly lotOrigin: { readonly x: number; readonly y: number; readonly z: number };
  readonly lotBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly baseY: number;
  };
  readonly houseInteriorBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly floorY: number;
    readonly ceilingY: number;
    readonly floor2FY: number;
    readonly ceiling2FY: number;
  };
  readonly houseAtriumBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly garageInteriorBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly floorY: number;
    readonly ceilingY: number;
  };
  readonly garageBayPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly garageDrivewayZone: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly garageParkDetectBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly garagePanelPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly garageInteriorPanelPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly garageSafeDismountPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly frontDoorCenter: { readonly x: number; readonly y: number; readonly z: number };
  readonly balconyDoorCenter: { readonly x: number; readonly y: number; readonly z: number };
  readonly homeFrontSpawnPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly homeDrivewayRoadPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly homeBedInteractPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly homeBedSpawnPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly minimapRect: HomeMinimapRect;
}

const SW_Y = CITY_METRICS.sidewalkHeight; // 0.12
const LOT_ORIGIN_X = -41.8;
const LOT_ORIGIN_Z = -20.8;

const HOME_GLB_URL = './assets/buildings/player_home_luxury_v3.glb';

// 距離カリング設定（自宅中心から約 28m 以内のみ 1F/2F 内装・生活ギミックを表示・更新、遠方走行中は 0 DC）
const HOME_CENTER_WORLD_X = LOT_ORIGIN_X + 2.0; // -39.8
const HOME_CENTER_WORLD_Z = LOT_ORIGIN_Z - 1.1; // -21.9
const INTERIOR_SHOW_DIST_SQ = 28.0 * 28.0;
const INTERIOR_HIDE_DIST_SQ = 30.0 * 30.0;

// ドア・シャッター・冷蔵庫の実測スライド量／ヒンジ回転角（v3 GLB ローカル基準）
const ENTRANCE_DOOR_SLIDE_X = 1.48;
const BALCONY_DOOR_SLIDE_X = 2.45;
const SHUTTER_TOP_LOCAL_Y = 2.82;
const TOILET_DOOR_OPEN_RAD = 1.58; // 1Fトイレ内西壁沿いへ開く（便器・ペーパーホルダー非干渉）
const WASHROOM_DOOR_OPEN_RAD = -1.55; // 2F洗面所：洗濯機(Z[-5.10,-4.45])干渉ゼロの2F廊下側へ開く
const BATH_DOOR_OPEN_RAD = -1.58; // 2F浴室：南壁沿い内側へ開く（浴槽・椅子非干渉）
const FRIDGE_DOOR_OPEN_RAD = 1.71; // 冷蔵庫上扉：前面右開き（棚・牛乳・ドリンク・果物・LED視認）

// 静的結合（batchGroupByMaterial）から必ず除外する動的制御ノード名
const DYNAMIC_NODE_EXCLUDE_NAMES = new Set<string>([
  'TV_Screen_Dynamic',
  'Genkan_Player_Shoes',
  'Bath_Water_Surface',
  'Door_Entrance_Sliding',
  'Door_Balcony_Sliding',
  'Door_Toilet_1F',
  'Door_Washroom_2F',
  'Door_Bath_2F',
  'Door_Fridge_Upper',
  'Garage_Shutter',
]);

// PHASE 5-HOME4 / 5-HOME5 / 5-HOME6: 動的ノード＋置換対象の旧図形家具・水回り・キッチン・冷蔵庫ノードを静的結合から厳密除外
const BATCH_EXCLUDE_NAMES = new Set<string>([
  ...DYNAMIC_NODE_EXCLUDE_NAMES,
  ...HOME_REPLACED_PRIMITIVE_NODE_NAMES,
  ...HOME5_REPLACED_PRIMITIVE_NODE_NAMES,
  ...HOME6_REPLACED_PRIMITIVE_NODE_NAMES,
]);

const HOME6_KITCHEN_PROP_REALIGN_SET = new Set<string>(HOME6_KITCHEN_PROP_REALIGN.nodeNames);
const HOME6_FRIDGE_ITEM_REALIGN_SET = new Set<string>(HOME6_FRIDGE_ITEM_REALIGN.nodeNames);

/**
 * PHASE 5-HOME3: 西ニュータウン住宅区画（lot_nw_milestone）へ配置する
 * 2階建て高級和モダン自宅（player_home_luxury_v3.glb）＆マイガレージの単一基準座標定義。
 * すべての室内1F/2F判定・ガレージ判定・ミニマップ・セーブ復帰・雨宿り判定がこの単一ソースを参照する。
 */
export const PLAYER_HOME_METRICS: PlayerHomeMetrics = {
  lotOrigin: { x: LOT_ORIGIN_X, y: SW_Y, z: LOT_ORIGIN_Z },
  lotBounds: {
    minX: -52.4,
    maxX: -31.2,
    minZ: -29.4,
    maxZ: -12.2,
    baseY: SW_Y,
  },
  houseInteriorBounds: {
    minX: LOT_ORIGIN_X - 4.08, // -45.88
    maxX: LOT_ORIGIN_X + 8.28, // -33.52
    minZ: LOT_ORIGIN_Z - 6.28, // -27.08
    maxZ: LOT_ORIGIN_Z + 4.08, // -16.72
    floorY: SW_Y + 0.32, // 0.44 (1F LDK)
    ceilingY: SW_Y + 3.15, // 3.27 (1F 天井下端)
    floor2FY: SW_Y + 3.42, // 3.54 (2F フロア)
    ceiling2FY: SW_Y + 6.14, // 6.26 (2F 天井下端)
  },
  houseAtriumBounds: {
    minX: LOT_ORIGIN_X + 4.55, // -37.25
    maxX: LOT_ORIGIN_X + 8.28, // -33.52
    minZ: LOT_ORIGIN_Z - 2.18, // -22.98
    maxZ: LOT_ORIGIN_Z + 4.08, // -16.72
  },
  garageInteriorBounds: {
    minX: LOT_ORIGIN_X - 9.74, // -51.54
    maxX: LOT_ORIGIN_X - 4.32, // -46.12
    minZ: LOT_ORIGIN_Z - 4.94, // -25.74
    maxZ: LOT_ORIGIN_Z + 3.86, // -16.94
    floorY: SW_Y + 0.06, // 0.18
    ceilingY: SW_Y + 3.02, // 3.14
  },
  garageBayPose: {
    x: LOT_ORIGIN_X - 7.1, // -48.9
    y: SW_Y + 0.06, // 0.18
    z: LOT_ORIGIN_Z - 0.2, // -21.0
    yaw: 0, // 南向き (+Z) でそのまま西大通りへ発進可能
  },
  garageDrivewayZone: {
    minX: LOT_ORIGIN_X - 10.0, // -51.8
    maxX: LOT_ORIGIN_X - 4.2, // -46.0
    minZ: LOT_ORIGIN_Z - 5.0, // -25.8
    maxZ: LOT_ORIGIN_Z + 8.4, // -12.4
  },
  garageParkDetectBounds: {
    minX: LOT_ORIGIN_X - 9.95, // -51.75
    maxX: LOT_ORIGIN_X - 4.15, // -45.95
    minZ: LOT_ORIGIN_Z - 5.1, // -25.9
    maxZ: LOT_ORIGIN_Z + 5.6, // -15.2（シャッター開口直前のアプローチまで入庫対象として認識）
  },
  garagePanelPos: {
    x: LOT_ORIGIN_X - 4.45, // -46.25
    y: SW_Y,
    z: LOT_ORIGIN_Z + 4.15, // -16.65
  },
  garageInteriorPanelPos: {
    x: LOT_ORIGIN_X - 4.45, // -46.25
    y: SW_Y + 0.06,
    z: LOT_ORIGIN_Z - 1.8, // -22.6
  },
  garageSafeDismountPose: {
    x: LOT_ORIGIN_X - 5.1, // -46.9
    y: SW_Y + 0.06, // 0.18
    z: LOT_ORIGIN_Z - 0.4, // -21.2
    yaw: -Math.PI * 0.5,
  },
  frontDoorCenter: {
    x: LOT_ORIGIN_X + 2.5, // -39.3
    y: SW_Y + 0.16, // 0.28
    z: LOT_ORIGIN_Z + 4.2, // -16.6
  },
  balconyDoorCenter: {
    x: LOT_ORIGIN_X - 1.8, // -43.6
    y: SW_Y + 3.42, // 3.54
    z: LOT_ORIGIN_Z + 4.2, // -16.6
  },
  homeFrontSpawnPose: {
    x: LOT_ORIGIN_X + 2.5, // -39.3
    y: SW_Y,
    z: LOT_ORIGIN_Z + 7.2, // -13.6 (玄関ポーチ前アプローチ上)
    yaw: 0, // 南の大通り向き
  },
  homeDrivewayRoadPose: {
    x: LOT_ORIGIN_X - 7.1, // -48.9
    y: 0,
    z: -3.2, // 西大通り北側車線（ガレージ正面）
    yaw: Math.PI, // 北向き（ガレージ方向）
  },
  homeBedInteractPos: {
    x: LOT_ORIGIN_X - 1.6, // -43.4
    y: SW_Y + 3.42, // 3.54 (2F 主寝室ベッド前)
    z: LOT_ORIGIN_Z - 1.45, // -22.25
  },
  homeBedSpawnPose: {
    x: LOT_ORIGIN_X - 1.6, // -43.4
    y: SW_Y + 3.42, // 3.54 (2F 主寝室ベッド前ラグ上)
    z: LOT_ORIGIN_Z - 0.65, // -21.45
    yaw: 0, // 南側バルコニー窓向き
  },
  minimapRect: {
    minX: LOT_ORIGIN_X - 10.0, // -51.8
    maxX: LOT_ORIGIN_X + 8.5, // -33.3
    minZ: LOT_ORIGIN_Z - 6.5, // -27.3
    maxZ: LOT_ORIGIN_Z + 4.3, // -16.5
    garageMinX: LOT_ORIGIN_X - 10.0, // -51.8
    garageMaxX: LOT_ORIGIN_X - 4.2, // -46.0
    garageMinZ: LOT_ORIGIN_Z - 5.2, // -26.0
    garageMaxZ: LOT_ORIGIN_Z + 4.0, // -16.8
    iconX: LOT_ORIGIN_X + 2.0, // -39.8
    iconZ: LOT_ORIGIN_Z - 1.1, // -21.9
  },
};

export function isPositionInsideHomeInterior(x: number, z: number): boolean {
  const b = PLAYER_HOME_METRICS.houseInteriorBounds;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

export function isPositionInHomeAtrium(x: number, z: number): boolean {
  const a = PLAYER_HOME_METRICS.houseAtriumBounds;
  return x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ;
}

export function isPositionInsideGarageInterior(x: number, z: number): boolean {
  const b = PLAYER_HOME_METRICS.garageInteriorBounds;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

/**
 * PHASE 5-HOME3: 玄関で靴を脱ぐ／履く軽量座標判定（レイキャスト 0・ゼロアロケーション）。
 * - 玄関たたき・ポーチ・ガレージ・屋外（ローカル Y <= 0.22）は靴あり（false）
 * - 上がり框を越えた 1F LDK・琉球畳・1Fトイレ・階段・2Fフロア・洗面・浴室（建物内フットプリントかつローカル Y >= 0.26）は靴脱ぎ（true）
 * - 2F バルコニーに出た際も室内スリッパ扱いで自然に維持（true）
 */
export function evaluateHomeShoesOff(
  worldX: number,
  worldY: number,
  worldZ: number,
  isOnFoot: boolean,
  prevShoesOff: boolean,
): boolean {
  if (!isOnFoot) return false;
  const lx = worldX - LOT_ORIGIN_X;
  const ly = worldY - SW_Y;
  const lz = worldZ - LOT_ORIGIN_Z;

  const inMainFootprint = lx >= -4.2 && lx <= 8.4 && lz >= -6.4 && lz <= 4.2;
  const onBalcony2F =
    lx >= -4.1 && lx <= 0.4 && lz > 4.2 && lz <= 6.1 && ly >= 2.8;

  if (onBalcony2F) return true;
  if (!inMainFootprint) return false;

  // 上がり框でのチャタリングを防ぐ 4cm ヒステリシス（0.22〜0.26）
  if (ly >= 0.26) return true;
  if (ly <= 0.22) return false;
  return prevShoesOff;
}

export interface PlayerHomeUpdateResult {
  isInsideHome: boolean;
  isInsideGarage: boolean;
  isOnSecondFloor: boolean;
  indoorCeilingY: number;
  isNearBed: boolean;
  isNearGaragePanel: boolean;
  isDoorOpen: boolean;
  isBalconyDoorOpen: boolean;
  isShutterOpen: boolean;
  /** PHASE 5-HOME3: 日本式靴脱ぎ状態（true=室内靴下・スリッパ） */
  isShoesOff: boolean;
  /** PHASE 5-HOME3: 当フレームの靴脱ぎ／履き切替イベント（クールダウン適用後） */
  shoesTransition: 'none' | 'took_off' | 'put_on';
  /** PHASE 5-HOME3: 徒歩近接中の生活ギミック種別 */
  nearbyGimmick: HomeGimmickKind;
  tvChannel: HomeTvChannel;
  kitchenFaucetOn: boolean;
  fridgeOpen: boolean;
  bathOn: boolean;
  vanityFaucetOn: boolean;
  /** 常設Web Audio水道音レベル (0..1、28m以遠・OFF時は0) */
  faucetAudioLevel: number;
  /** 常設Web Audio 2Fシャワー音レベル (0..1、28m以遠・OFF時は0) */
  showerAudioLevel: number;
  /** PHASE 6-ISLAND3d: 黒潮号ミステリー完結済みフラグ */
  kuroshioCompleted: boolean;
}

export interface PlayerHomeStats {
  drawCallsExterior: number;
  drawCallsInterior1F: number;
  drawCallsInterior2F: number;
  drawCallsTotalNear: number;
  castShadowCount: number;
  colliderCount: number;
  walkableSurfaceCount: number;
  maxTexturePx: number;
  loaded: boolean;
}

export interface PlayerHomeHandle {
  group: THREE.Group;
  update: (
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    isOnFoot: boolean,
    actorX: number,
    actorZ: number,
    cameraX: number,
    cameraZ: number,
    canOpenGarageShutter: boolean,
    tvLiveCtx: HomeTvLiveContext,
    out: PlayerHomeUpdateResult,
  ) => void;
  triggerGimmick: (
    kind: HomeGimmickKind,
    tvLiveCtx: HomeTvLiveContext,
  ) => HomeGimmickTriggerResult | null;
  setTvChannel: (
    channel: HomeTvChannel,
    tvLiveCtx: HomeTvLiveContext,
  ) => HomeTvChannel;
  setKuroshioCompleted: (completed: boolean) => void;
  getSeatWorldPose: (seatId: HomeSeatId) => HomeSeatWorldPose;
  getShowerWorldPose: () => HomeShowerWorldPose;
  setShowerSequenceState: (active: boolean, intensity01: number) => void;
  setClosetModalOpen: (open: boolean) => void;
  setNightFactor: (factor: number) => void;
  getWettableMaterials: () => readonly THREE.MeshStandardMaterial[];
  getMinimapRect: () => HomeMinimapRect;
  getStats: () => PlayerHomeStats;
  dispose: () => void;
}

export interface PlayerHomeOptions {
  sharedPbr?: SharedPbrTexturePack;
  sharedDropletTexture?: THREE.Texture;
  onWettableMaterialReady?: (mat: THREE.MeshStandardMaterial) => void;
}

interface TrackedEmissiveMat {
  mat: THREE.MeshStandardMaterial;
  baseIntensity: number;
}

const WETTABLE_MATERIAL_NAMES = new Set<string>([
  'Mat_ExtDark',
  'Mat_ExtWhite',
  'Mat_SlateTile',
  'Mat_WoodDeck',
  'Mat_GarageEpoxy',
]);

const GLASS_MATERIAL_NAMES = new Set<string>([
  'Mat_GlassClear',
  'Mat_GlassRail',
  'Mat_GlassFrosted',
  'Lantern_01_glass',
]);

const EMISSIVE_MATERIAL_NAMES = new Set<string>([
  'Mat_LEDWarm',
  'Mat_LEDCool',
  'Mat_WashiGlow',
  'Mat_FridgeLED',
]);

function createContactAoTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 6, half, half, half - 2);
    grad.addColorStop(0.0, 'rgba(12, 16, 24, 0.58)');
    grad.addColorStop(0.55, 'rgba(12, 16, 24, 0.30)');
    grad.addColorStop(1.0, 'rgba(12, 16, 24, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** PHASE 5-HOME3: 2F レインシャワー水流用の軽量 128x128 縦筋テクスチャ（約 0.08MB） */
function createShowerStreamTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    for (let i = 0; i < 24; i += 1) {
      const x = (i / 24) * size + ((i * 19) % 5);
      const y = (i * 29) % size;
      const h = 26 + ((i * 17) % 34);
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, 'rgba(215, 242, 255, 0.0)');
      grad.addColorStop(0.35, 'rgba(224, 245, 255, 0.65)');
      grad.addColorStop(0.8, 'rgba(186, 230, 253, 0.42)');
      grad.addColorStop(1, 'rgba(186, 230, 253, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, 2.2, h);
      if (y + h > size) {
        ctx.fillRect(x, y - size, 2.2, h);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** PHASE 5-HOME3: 2F 浴室湯気用の軽量 64x64 柔らかパフテクスチャ（約 0.02MB） */
function createBathSteamTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half - 2);
    grad.addColorStop(0, 'rgba(248, 252, 255, 0.42)');
    grad.addColorStop(0.55, 'rgba(241, 248, 255, 0.18)');
    grad.addColorStop(1, 'rgba(241, 248, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * PHASE 5-HOME5: 2F ダブルボウル洗面台（modern_basin_with_cabinet_lite）左右ボウル用の
 * 滑らかなクロームグースネック水栓（1 DC 統合ジオメトリ・追加テクスチャ 0・castShadow = false）。
 * 右ボウル水栓ノズル先端が HOME5_VANITY_FAUCET_SYNC.spoutTip* と 0mm 一致し、空中吐水を防止する。
 */
function createDualVanityGooseneckFaucetGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const xs = [
    HOME5_VANITY_FAUCET_SYNC.leftBasinCenterX,
    HOME5_VANITY_FAUCET_SYNC.rightBasinCenterX,
  ];
  const baseY = HOME5_VANITY_FAUCET_SYNC.counterTopY;
  const baseZ = HOME5_VANITY_FAUCET_SYNC.faucetBaseZ;
  const tipY = HOME5_VANITY_FAUCET_SYNC.spoutTipY;
  const tipZ = HOME5_VANITY_FAUCET_SYNC.spoutTipZ;

  for (let i = 0; i < xs.length; i += 1) {
    const fx = xs[i];
    const escutcheon = new THREE.CylinderGeometry(0.022, 0.026, 0.028, 12);
    escutcheon.translate(fx, baseY + 0.014, baseZ);
    parts.push(escutcheon);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(fx, baseY + 0.016, baseZ),
      new THREE.Vector3(fx, baseY + 0.165, baseZ + 0.006),
      new THREE.Vector3(fx, baseY + 0.258, baseZ + 0.072),
      new THREE.Vector3(fx, baseY + 0.262, tipZ - 0.048),
      new THREE.Vector3(fx, tipY + 0.012, tipZ - 0.008),
      new THREE.Vector3(fx, tipY, tipZ),
    ]);
    const tube = new THREE.TubeGeometry(curve, 18, 0.0105, 8, false);
    parts.push(tube);

    const aerator = new THREE.CylinderGeometry(0.0125, 0.0115, 0.018, 10);
    aerator.translate(fx, tipY + 0.005, tipZ);
    parts.push(aerator);

    const lever = new THREE.CylinderGeometry(0.0055, 0.0065, 0.068, 8);
    lever.rotateZ(-Math.PI * 0.44);
    lever.translate(fx + 0.036, baseY + 0.078, baseZ + 0.004);
    parts.push(lever);
  }

  return mergeSimpleGeometries(parts, true);
}

function makeLocalBoxGeo(
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(maxX - minX, maxY - minY, maxZ - minZ);
  geo.translate((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
  return geo;
}

/**
 * PHASE 5-HOME6: 1F アイランドキッチン（small_kitchen_with_oven_lite＋kitchen_sink_lite）を
 * ホテルライクな一体対面キッチンへ仕上げる 2 DC 統合ジオメトリ（既存 Mat_WalnutWood / Mat_StoneBlack 再利用・追加テクスチャ 0・castShadow = false）。
 * - small_kitchen_with_oven_lite の南面（リビング側）背面をシームレスに覆い、シンク下はステンレスボウルと非干渉の中空構造とする。
 */
function createHome6KitchenIslandEnclosureGeometries(): {
  walnutGeo: THREE.BufferGeometry;
  stoneGeo: THREE.BufferGeometry;
} {
  const walnutParts: THREE.BufferGeometry[] = [
    // オーブン付きキッチンユニットのリビング側（南面 +Z）背面パネル（床 Y=0.32..1.17）
    makeLocalBoxGeo(-3.43, -1.56, 0.32, 1.17, -3.79, -3.59),
    // シンク＆東側調理台アンダーキャビネット：蹴込み巾木（床 Y=0.32..0.41）
    makeLocalBoxGeo(-1.56, 0.36, 0.32, 0.41, -4.41, -3.59),
    // シンク下・北面（キッチン通路側フロント化粧パネル）
    makeLocalBoxGeo(-1.56, 0.36, 0.41, 1.17, -4.48, -4.43),
    // シンク下・南面（リビング側背面パネル）
    makeLocalBoxGeo(-1.56, 0.36, 0.41, 1.17, -3.64, -3.59),
    // シンク下・東側エンドパネル＆西側仕切りパネル
    makeLocalBoxGeo(0.31, 0.36, 0.41, 1.17, -4.48, -3.59),
    makeLocalBoxGeo(-1.56, -1.51, 0.41, 1.17, -4.48, -3.59),
    // 東側調理台内部（シンクボウル X[-1.45,-0.55] 外の充実部）
    makeLocalBoxGeo(-0.55, 0.31, 0.41, 1.17, -4.43, -3.64),
  ];

  const stoneParts: THREE.BufferGeometry[] = [
    // オーブン側リビング寄りカウンター天板（Y=1.17..1.22、オーブンユニット天板 Y=1.220m と 0mm 面一）
    makeLocalBoxGeo(-3.45, -1.56, 1.17, 1.22, -3.79, -3.55),
    // シンク周囲4辺の黒石天板（ダブルボウル開口 X[-1.41,-0.59] Z[-4.34,-3.82] を4cm重ねて厳密着座）
    makeLocalBoxGeo(-1.56, -1.41, 1.17, 1.22, -4.5, -3.55),
    makeLocalBoxGeo(-0.59, 0.4, 1.17, 1.22, -4.5, -3.55),
    makeLocalBoxGeo(-1.41, -0.59, 1.17, 1.22, -4.5, -4.34),
    makeLocalBoxGeo(-1.41, -0.59, 1.17, 1.22, -3.82, -3.55),
  ];

  return {
    walnutGeo: mergeSimpleGeometries(walnutParts, true),
    stoneGeo: mergeSimpleGeometries(stoneParts, true),
  };
}

/**
 * PHASE 5-HOME6: 新両開きステンレス冷蔵庫（カウンターデプス Z[-6.22,-5.58]）用の
 * 明るい白色庫内ライナー＆強化ガラス棚 4 段（2 DC 統合・既存 Mat_FridgeInner / Mat_GlassClear 再利用・追加テクスチャ 0・castShadow = false）。
 */
function createHome6FridgeInteriorGeometries(): {
  linerGeo: THREE.BufferGeometry;
  shelfGeo: THREE.BufferGeometry;
} {
  const linerParts: THREE.BufferGeometry[] = [
    // 庫内背面壁
    makeLocalBoxGeo(-0.56, 0.26, 0.36, 2.21, -6.17, -6.14),
    // 庫内底面＆天井
    makeLocalBoxGeo(-0.56, 0.26, 0.36, 0.39, -6.16, -5.73),
    makeLocalBoxGeo(-0.56, 0.26, 2.18, 2.21, -6.16, -5.73),
    // 庫内左右内壁
    makeLocalBoxGeo(-0.56, -0.53, 0.36, 2.21, -6.16, -5.73),
    makeLocalBoxGeo(0.23, 0.26, 0.36, 2.21, -6.16, -5.73),
    // 下段チルド／野菜室ケース前板（Y=0.39..0.72）
    makeLocalBoxGeo(-0.53, 0.23, 0.39, 0.72, -5.78, -5.75),
    makeLocalBoxGeo(-0.53, 0.23, 0.72, 0.74, -6.14, -5.75),
  ];

  const shelfParts: THREE.BufferGeometry[] = [
    makeLocalBoxGeo(-0.53, 0.23, 0.96, 0.976, -6.14, -5.76),
    makeLocalBoxGeo(-0.53, 0.23, 1.28, 1.296, -6.14, -5.76),
    makeLocalBoxGeo(-0.53, 0.23, 1.58, 1.596, -6.14, -5.76),
    makeLocalBoxGeo(-0.53, 0.23, 1.88, 1.896, -6.14, -5.76),
  ];

  return {
    linerGeo: mergeSimpleGeometries(linerParts, true),
    shelfGeo: mergeSimpleGeometries(shelfParts, true),
  };
}

function mergeVertexColoredGeometries(
  entries: ReadonlyArray<{ geo: THREE.BufferGeometry; hex: number }>,
): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  const colorScratch = new THREE.Color();

  for (let i = 0; i < entries.length; i += 1) {
    const g = entries[i].geo;
    const pos = g.getAttribute('position');
    if (!pos) continue;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const idx = g.getIndex();
    totalVerts += pos.count;
    totalIndices += idx ? idx.count : pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const indices =
    totalVerts > 65535
      ? new Uint32Array(totalIndices)
      : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let i = 0; i < entries.length; i += 1) {
    const g = entries[i].geo;
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    if (!pos || !norm) continue;
    colorScratch.setHex(entries[i].hex);

    for (let v = 0; v < pos.count; v += 1) {
      const o = (vOffset + v) * 3;
      positions[o] = pos.getX(v);
      positions[o + 1] = pos.getY(v);
      positions[o + 2] = pos.getZ(v);
      normals[o] = norm.getX(v);
      normals[o + 1] = norm.getY(v);
      normals[o + 2] = norm.getZ(v);
      colors[o] = colorScratch.r;
      colors[o + 1] = colorScratch.g;
      colors[o + 2] = colorScratch.b;
    }

    const idx = g.getIndex();
    const idxCount = idx ? idx.count : pos.count;
    if (idx) {
      for (let k = 0; k < idxCount; k += 1) {
        indices[iOffset + k] = idx.getX(k) + vOffset;
      }
    } else {
      for (let k = 0; k < idxCount; k += 1) {
        indices[iOffset + k] = vOffset + k;
      }
    }
    vOffset += pos.count;
    iOffset += idxCount;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * HOME-12: 2F 主寝室南壁（X[0.85,3.15], Y[3.42,5.76], Z[3.38,4.04]）の
 * 和モダン・ホテルライククローゼット（引戸ルーバー＋全身鏡＋照明＋ハンガー衣類）を生成する。
 */
function createHome12ClosetGeometries(): {
  carcassGeo: THREE.BufferGeometry;
  rightDoorWalnutGeo: THREE.BufferGeometry;
  rightDoorChromeGeo: THREE.BufferGeometry;
  mirrorGeo: THREE.BufferGeometry;
  chromeGeo: THREE.BufferGeometry;
  ledGeo: THREE.BufferGeometry;
  garmentsGeo: THREE.BufferGeometry;
} {
  const { minX, maxX, minY, maxY, minZ, maxZ } = HOME_CLOSET_SPEC.obbLocal;
  const midX = (minX + maxX) * 0.5; // 2.00

  const carcassParts: THREE.BufferGeometry[] = [
    // 背面パネル＆巾木＆底板＆天板＆左右側板＆中央仕切り
    makeLocalBoxGeo(minX, maxX, minY, maxY, maxZ - 0.05, maxZ),
    makeLocalBoxGeo(minX + 0.03, maxX - 0.03, minY, minY + 0.08, minZ + 0.08, maxZ - 0.04),
    makeLocalBoxGeo(minX, maxX, minY + 0.08, minY + 0.12, minZ, maxZ),
    makeLocalBoxGeo(minX, maxX, maxY - 0.07, maxY, minZ - 0.02, maxZ),
    makeLocalBoxGeo(minX, minX + 0.05, minY + 0.08, maxY - 0.07, minZ, maxZ),
    makeLocalBoxGeo(maxX - 0.05, maxX, minY + 0.08, maxY - 0.07, minZ, maxZ),
    makeLocalBoxGeo(midX - 0.02, midX + 0.02, minY + 0.12, maxY - 0.07, minZ + 0.1, maxZ - 0.04),
    // 上段天袋棚（左右通し）＆左ベイ収納棚3段
    makeLocalBoxGeo(minX + 0.05, maxX - 0.05, maxY - 0.54, maxY - 0.51, minZ + 0.1, maxZ - 0.05),
    makeLocalBoxGeo(minX + 0.05, midX - 0.02, minY + 0.5, minY + 0.53, minZ + 0.12, maxZ - 0.05),
    makeLocalBoxGeo(minX + 0.05, midX - 0.02, minY + 0.92, minY + 0.95, minZ + 0.12, maxZ - 0.05),
    makeLocalBoxGeo(minX + 0.05, midX - 0.02, minY + 1.36, minY + 1.39, minZ + 0.12, maxZ - 0.05),
    // 左側固定引戸（Z=3.45..3.48）
    makeLocalBoxGeo(minX + 0.04, midX + 0.02, minY + 0.13, maxY - 0.08, minZ + 0.07, minZ + 0.1),
  ];

  // 左引戸外側の縦格子ルーバー（ミラー左側 X[0.92..1.29]）
  for (let i = 0; i < 6; i += 1) {
    const lx = minX + 0.09 + i * 0.062;
    carcassParts.push(
      makeLocalBoxGeo(lx, lx + 0.022, minY + 0.2, maxY - 0.16, minZ + 0.055, minZ + 0.07),
    );
  }

  // 右側可動引戸（Z=3.40..3.43、グループ基準 X 移動）
  const rightDoorWalnutParts: THREE.BufferGeometry[] = [
    makeLocalBoxGeo(midX - 0.02, maxX - 0.04, minY + 0.13, maxY - 0.08, minZ + 0.02, minZ + 0.05),
    makeLocalBoxGeo(midX - 0.02, maxX - 0.04, minY + 0.13, minY + 0.2, minZ + 0.006, minZ + 0.02),
    makeLocalBoxGeo(midX - 0.02, maxX - 0.04, maxY - 0.15, maxY - 0.08, minZ + 0.006, minZ + 0.02),
    makeLocalBoxGeo(midX - 0.02, midX + 0.05, minY + 0.13, maxY - 0.08, minZ + 0.006, minZ + 0.02),
    makeLocalBoxGeo(maxX - 0.11, maxX - 0.04, minY + 0.13, maxY - 0.08, minZ + 0.006, minZ + 0.02),
  ];
  for (let i = 0; i < 10; i += 1) {
    const rx = midX + 0.18 + i * 0.084;
    rightDoorWalnutParts.push(
      makeLocalBoxGeo(rx, rx + 0.026, minY + 0.2, maxY - 0.15, minZ + 0.006, minZ + 0.02),
    );
  }

  const rightDoorChromeParts: THREE.BufferGeometry[] = [];
  const rHandleBar = new THREE.CylinderGeometry(0.011, 0.011, 0.86, 10);
  rHandleBar.translate(midX + 0.1, minY + 1.16, minZ - 0.014);
  rightDoorChromeParts.push(rHandleBar);
  const rStandT = new THREE.CylinderGeometry(0.008, 0.008, 0.032, 8);
  rStandT.rotateX(Math.PI * 0.5);
  rStandT.translate(midX + 0.1, minY + 1.54, minZ);
  rightDoorChromeParts.push(rStandT);
  const rStandB = new THREE.CylinderGeometry(0.008, 0.008, 0.032, 8);
  rStandB.rotateX(Math.PI * 0.5);
  rStandB.translate(midX + 0.1, minY + 0.78, minZ);
  rightDoorChromeParts.push(rStandB);

  // 全身姿見ミラー（左引戸 X[1.36, 1.92], Y[3.68, 5.54]）
  const mirrorGeo = makeLocalBoxGeo(
    minX + 0.51,
    midX - 0.08,
    minY + 0.26,
    maxY - 0.22,
    minZ + 0.056,
    minZ + 0.068,
  );

  // クローム製レール・姿見縁・左ドアハンドル・ハンガーパイプ・フック
  const chromeParts: THREE.BufferGeometry[] = [
    makeLocalBoxGeo(minX + 0.04, maxX - 0.04, minY + 0.118, minY + 0.132, minZ + 0.01, minZ + 0.1),
    makeLocalBoxGeo(minX + 0.04, maxX - 0.04, maxY - 0.082, maxY - 0.068, minZ + 0.01, minZ + 0.1),
    // 姿見周囲スリムフレーム
    makeLocalBoxGeo(minX + 0.495, midX - 0.065, maxY - 0.22, maxY - 0.205, minZ + 0.055, minZ + 0.07),
    makeLocalBoxGeo(minX + 0.495, midX - 0.065, minY + 0.245, minY + 0.26, minZ + 0.055, minZ + 0.07),
    makeLocalBoxGeo(minX + 0.495, minX + 0.51, minY + 0.245, maxY - 0.205, minZ + 0.055, minZ + 0.07),
    makeLocalBoxGeo(midX - 0.08, midX - 0.065, minY + 0.245, maxY - 0.205, minZ + 0.055, minZ + 0.07),
  ];

  const lHandleBar = new THREE.CylinderGeometry(0.01, 0.01, 0.86, 10);
  lHandleBar.translate(midX - 0.03, minY + 1.16, minZ + 0.036);
  chromeParts.push(lHandleBar);

  // ハンガーパイプ（右ベイ X[2.02, 3.10], Y=5.10, Z=3.74）
  const rodY = maxY - 0.66;
  const rodZ = (minZ + maxZ) * 0.5 + 0.03;
  const rod = new THREE.CylinderGeometry(0.014, 0.014, 1.06, 10);
  rod.rotateZ(Math.PI * 0.5);
  rod.translate(midX + 0.56, rodY, rodZ);
  chromeParts.push(rod);

  const garmentEntries: Array<{ geo: THREE.BufferGeometry; hex: number }> = [];
  const garmentXs = [2.16, 2.36, 2.56, 2.76, 2.96];
  const garmentHexes = [0x274060, 0xb92b27, 0xe8e4dc, 0x4d6644, 0x1f232b];
  const garmentHeights = [0.72, 0.68, 0.7, 0.78, 0.74];

  for (let i = 0; i < garmentXs.length; i += 1) {
    const gx = garmentXs[i];
    const gh = garmentHeights[i];

    const hook = new THREE.TorusGeometry(0.022, 0.0045, 6, 10, Math.PI * 1.25);
    hook.rotateY(Math.PI * 0.5);
    hook.translate(gx, rodY + 0.008, rodZ);
    chromeParts.push(hook);

    // 丸みのある肩ヨーク＋自然なドレープシルエット（箱モデル不使用）
    const shoulder = new THREE.SphereGeometry(0.11, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    shoulder.scale(0.42, 0.75, 1.55);
    shoulder.translate(gx, rodY - 0.1, rodZ);
    garmentEntries.push({ geo: shoulder, hex: garmentHexes[i] });

    const torso = new THREE.CylinderGeometry(0.044, 0.056, gh, 10);
    torso.scale(0.86, 1.0, 2.75);
    torso.translate(gx, rodY - 0.1 - gh * 0.5, rodZ);
    garmentEntries.push({ geo: torso, hex: garmentHexes[i] });
  }

  const ledGeo = makeLocalBoxGeo(
    minX + 0.08,
    maxX - 0.08,
    maxY - 0.1,
    maxY - 0.075,
    minZ + 0.13,
    minZ + 0.17,
  );

  return {
    carcassGeo: mergeSimpleGeometries(carcassParts, true),
    rightDoorWalnutGeo: mergeSimpleGeometries(rightDoorWalnutParts, true),
    rightDoorChromeGeo: mergeSimpleGeometries(rightDoorChromeParts, true),
    mirrorGeo,
    chromeGeo: mergeSimpleGeometries(chromeParts, true),
    ledGeo,
    garmentsGeo: mergeVertexColoredGeometries(garmentEntries),
  };
}

function hasExcludedAncestor(
  obj: THREE.Object3D,
  stopAt: THREE.Object3D,
  excludeNames: ReadonlySet<string>,
): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (cur.name && excludeNames.has(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * 同一グループ内で同一マテリアルを共有する静的メッシュ（2メッシュ以上）を
 * グループ基準ローカル空間へベイク＆静的結合し、ドローコールを大幅削減する。
 * - 反転鏡像ノード（det < 0）の三角形巻き順を自動反転補正。
 * - 動的制御ノード（TV_Screen_Dynamic / Genkan_Player_Shoes / Bath_Water_Surface / 全ドア等）は結合から厳密除外。
 */
function batchGroupByMaterial(
  group: THREE.Object3D,
  ownedGeos: THREE.BufferGeometry[],
  excludeNames: ReadonlySet<string>,
): number {
  group.updateMatrixWorld(true);
  const groupInv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  const meshesByMat = new Map<THREE.Material, THREE.Mesh[]>();

  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (!obj.geometry || Array.isArray(obj.material)) return;
    if (hasExcludedAncestor(obj, group, excludeNames)) return;
    const mat = obj.material;
    const stdMat = mat as THREE.MeshStandardMaterial;
    if (stdMat.vertexColors) return;
    let list = meshesByMat.get(mat);
    if (!list) {
      list = [];
      meshesByMat.set(mat, list);
    }
    list.push(obj);
  });

  for (const [mat, list] of meshesByMat.entries()) {
    if (list.length < 2) continue;

    const preparedGeos: THREE.BufferGeometry[] = [];
    let receiveShadow = false;
    for (let i = 0; i < list.length; i += 1) {
      const m = list[i];
      if (m.receiveShadow) receiveShadow = true;
      const cloned = m.geometry.clone();
      relMat.multiplyMatrices(groupInv, m.matrixWorld);
      cloned.applyMatrix4(relMat);
      if (relMat.determinant() < 0) {
        const idx = cloned.getIndex();
        if (idx) {
          const arr = idx.array;
          for (let j = 0; j + 2 < arr.length; j += 3) {
            const tmp = arr[j + 1];
            (arr as Uint16Array | Uint32Array)[j + 1] = arr[j + 2];
            (arr as Uint16Array | Uint32Array)[j + 2] = tmp;
          }
          idx.needsUpdate = true;
        } else {
          const pos = cloned.getAttribute('position');
          if (pos) {
            for (let j = 0; j + 2 < pos.count; j += 3) {
              const x1 = pos.getX(j + 1);
              const y1 = pos.getY(j + 1);
              const z1 = pos.getZ(j + 1);
              pos.setXYZ(j + 1, pos.getX(j + 2), pos.getY(j + 2), pos.getZ(j + 2));
              pos.setXYZ(j + 2, x1, y1, z1);
            }
            pos.needsUpdate = true;
          }
        }
        cloned.computeVertexNormals();
      }
      preparedGeos.push(cloned);
    }

    const merged = mergeSimpleGeometries(preparedGeos, true);
    ownedGeos.push(merged);
    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.name = `${group.name}__merged_${mat.name || 'mat'}`;
    mergedMesh.castShadow = false;
    mergedMesh.receiveShadow = receiveShadow;
    mergedMesh.frustumCulled = true;
    group.add(mergedMesh);

    for (let i = 0; i < list.length; i += 1) {
      const orig = list[i];
      orig.parent?.remove(orig);
      orig.geometry.dispose();
    }
  }

  let dc = 0;
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      if (obj.visible) {
        dc += 1;
      }
    }
  });
  return dc;
}

/**
 * PHASE 5-HOME2b / 5-HOME3: 静的結合前の同一面 Z-fighting ガード。
 * v3 GLB では 1F天井スラブ 40mm 分離・玄関/バルコニー引戸 9cm アウトセット分離・屋根分離が本体組込済みだが、
 * 万一同一面重なりが検出された場合のみ条件付きで安全分離する。
 */
function preventCoplanarZFighting(
  root: THREE.Object3D,
  glbSceneRoot: THREE.Object3D,
): void {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const box = new THREE.Box3();
  const localBox = new THREE.Box3();
  const SLAB_TARGET_MAX_Y = 3.35;

  glbSceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const name = obj.name || '';
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const matName = mat?.name || '';

    const isSecondFloorCeilingSlab =
      name === 'Slab_2F_West' ||
      name === 'Slab_2F_NorthEast' ||
      (name.startsWith('Slab_2F') && matName === 'Mat_CeilingInt');

    if (isSecondFloorCeilingSlab) {
      box.setFromObject(obj);
      localBox.copy(box).applyMatrix4(rootInv);
      const minY = localBox.min.y;
      const maxY = localBox.max.y;
      const origH = maxY - minY;
      if (origH > 0.05 && maxY > SLAB_TARGET_MAX_Y + 0.005) {
        const targetH = Math.max(0.04, SLAB_TARGET_MAX_Y - minY);
        const scaleFactor = targetH / origH;
        obj.scale.y *= scaleFactor;
        obj.position.y -= (maxY - SLAB_TARGET_MAX_Y) * 0.5;
        obj.updateMatrixWorld(true);
      }
      return;
    }

    if (name === 'Roof_Main') {
      box.setFromObject(obj);
      localBox.copy(box).applyMatrix4(rootInv);
      if (localBox.min.y < 6.205) {
        obj.position.y += 0.015;
        obj.updateMatrixWorld(true);
      }
    }
  });

  root.updateMatrixWorld(true);
}

/**
 * PHASE 5-HOME3: 2階建て高級和モダン自宅（player_home_luxury_v3.glb）＆マイガレージ・生活ギミック一式を構築する。
 *
 * M1 iPad Air (8GB / 60FPS) 最適化仕様:
 * - 全メッシュ・ライトで castShadow = false 強制（リアルタイム影追加 0）
 * - KHR_materials_transmission 完全無効化、全テクスチャ <= 1024px 確認（TV 動的テクスチャは 512x256・2fps 更新）
 * - 階層グループ別静的結合（動的制御ノード TV_Screen_Dynamic / Genkan_Player_Shoes / Bath_Water_Surface / 全ドアは除外）
 * - 自宅中心 28m 以遠で内装・ドア・水流・湯気・TV更新・水道音を完全停止（0 DC / 0 負荷）
 * - 毎フレーム update() 内の新規オブジェクト確保 0・レイキャスト 0
 */
export function buildPlayerHomeAndGarage(
  scene: THREE.Scene,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  options: PlayerHomeOptions = {},
): PlayerHomeHandle {
  const root = new THREE.Group();
  root.name = 'Phase5Home3LuxuryPlayerHome';
  root.position.set(LOT_ORIGIN_X, SW_Y, LOT_ORIGIN_Z);
  scene.add(root);
  root.updateMatrixWorld(true);

  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const wettableMats: THREE.MeshStandardMaterial[] = [];
  const trackedEmissives: TrackedEmissiveMat[] = [];
  const trackedEmissiveMatSet = new Set<THREE.Material>();
  const home4FurnitureGroups: THREE.Object3D[] = [];
  const home5FixtureGroups: THREE.Object3D[] = [];
  const colliderIds: string[] = [];
  const surfaceIds: string[] = [];

  // 動的ロード後に紐づく GLB 階層グループ・動的ノード参照
  let glbSceneRoot: THREE.Object3D | null = null;
  let interior1FGroup: THREE.Object3D | null = null;
  let interior2FGroup: THREE.Object3D | null = null;
  let entranceDoorGroup: THREE.Object3D | null = null;
  let balconyDoorGroup: THREE.Object3D | null = null;
  let garageShutterGroup: THREE.Object3D | null = null;
  let toiletDoorGroup: THREE.Object3D | null = null;
  let washroomDoorGroup: THREE.Object3D | null = null;
  let bathDoorGroup: THREE.Object3D | null = null;
  let fridgeDoorGroup: THREE.Object3D | null = null;
  let fridgeRightDoorPivot: THREE.Object3D | null = null;
  let fridgeLeftDoorPivot: THREE.Object3D | null = null;
  let genkanShoesGroup: THREE.Object3D | null = null;
  let bathWaterGroup: THREE.Object3D | null = null;
  let closetRightDoorGroup: THREE.Group | null = null;

  let entDoorBaseX = 0;
  let balDoorBaseX = 0;
  let shutterBaseY = 0;
  let toiletDoorBaseRotY = 0;
  let washroomDoorBaseRotY = 0;
  let bathDoorBaseRotY = 0;
  let fridgeDoorBaseRotY = 0;
  let bathWaterBaseY = 0;

  let interiorsVisible = true;
  let isDisposed = false;

  // TV 動的コントローラ（512x256 1枚・2fps更新）
  const tvController = new HomeTvScreenController(aniso);

  // ローカル座標 -> 実 Object3D 行列 (localToWorld) 変換スクラッチ（初期化時のみ使用）
  const localMinScratch = new THREE.Vector3();
  const localMaxScratch = new THREE.Vector3();

  const toWorldPoint = (lx: number, ly: number, lz: number): { x: number; y: number; z: number } => {
    localMinScratch.set(lx, ly, lz);
    root.localToWorld(localMinScratch);
    return { x: localMinScratch.x, y: localMinScratch.y, z: localMinScratch.z };
  };

  const registerLocalCollider = (
    suffix: string,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    vehicleOnly = false,
  ): string => {
    localMinScratch.set(minX, minY, minZ);
    localMaxScratch.set(maxX, maxY, maxZ);
    root.localToWorld(localMinScratch);
    root.localToWorld(localMaxScratch);
    const id = `player_home__${suffix}`;
    const cx = (localMinScratch.x + localMaxScratch.x) * 0.5;
    const cz = (localMinScratch.z + localMaxScratch.z) * 0.5;
    const w = Math.abs(localMaxScratch.x - localMinScratch.x);
    const d = Math.abs(localMaxScratch.z - localMinScratch.z);
    const wMinY = Math.min(localMinScratch.y, localMaxScratch.y);
    const wMaxY = Math.max(localMinScratch.y, localMaxScratch.y);
    collisionWorld.upsertCollider(id, cx, cz, w, d, 0, wMinY, wMaxY, vehicleOnly);
    colliderIds.push(id);
    return id;
  };

  const registerLocalSurface = (
    suffix: string,
    minX: number,
    maxX: number,
    startLocalY: number,
    minZ: number,
    maxZ: number,
    allowVehicle: boolean,
    slopeAxis: WalkableSlopeAxis = 'none',
    endLocalY = startLocalY,
  ): void => {
    localMinScratch.set(minX, startLocalY, minZ);
    localMaxScratch.set(maxX, endLocalY, maxZ);
    root.localToWorld(localMinScratch);
    root.localToWorld(localMaxScratch);
    const id = `player_home__surf_${suffix}`;
    const cx = (localMinScratch.x + localMaxScratch.x) * 0.5;
    const cz = (localMinScratch.z + localMaxScratch.z) * 0.5;
    const w = Math.abs(localMaxScratch.x - localMinScratch.x);
    const d = Math.abs(localMaxScratch.z - localMinScratch.z);
    collisionWorld.upsertWalkableSurface(
      id,
      cx,
      cz,
      w,
      d,
      0,
      slopeAxis,
      localMinScratch.y,
      localMaxScratch.y,
      allowVehicle,
    );
    surfaceIds.push(id);
  };

  // =========================================================================
  // 1. 歩行サーフェス＆階段スロープ登録（v3 新間取り完全対応・localToWorld 1mm 精度）
  // =========================================================================
  // ガレージ床 (y=0.06) ＋ 歩道 (y=0.00) からの滑らかな車路接続スロープ
  registerLocalSurface('garage_floor', -10.0, -4.2, 0.06, -5.2, 4.5, true);
  registerLocalSurface('garage_apron_ramp', -9.8, -4.4, 0.06, 4.5, 5.6, true, 'localZ', 0.0);

  // 玄関ポーチ（2段ステップ: y=0.08 -> y=0.16）＆ 玄関たたき (y=0.16)
  registerLocalSurface('porch_step1', 0.4, 4.8, 0.08, 5.18, 6.2, false);
  registerLocalSurface('porch_step2', 0.8, 4.6, 0.16, 4.18, 5.2, false);
  registerLocalSurface('genkan_tataki', 1.1, 4.1, 0.16, 1.7, 4.2, false);

  // 勝手口（ガレージ ⇔ 1F LDK 連絡ステップ）
  registerLocalSurface('garage_side_step', -4.75, -4.22, 0.2, -4.15, -2.85, false);
  registerLocalSurface('garage_side_threshold', -4.32, -4.02, 0.28, -4.1, -2.9, false);

  // 1F LDK フローリング (x∈[-4.05, 8.25], z∈[-6.25, 4.05] から玄関たたき・小上がり琉球畳を除外, y=0.32)
  registerLocalSurface('1f_ldk_west', -4.05, 1.1, 0.32, -6.25, 4.05, false);
  registerLocalSurface('1f_ldk_center', 1.1, 4.82, 0.32, -6.25, 1.7, false);
  registerLocalSurface('1f_ldk_east_mid', 4.82, 8.25, 0.32, -2.72, 1.7, false);
  registerLocalSurface('1f_ldk_east_south', 4.1, 8.25, 0.32, 1.7, 4.05, false);
  registerLocalSurface('1f_ldk_tatami_rim_n', 4.82, 8.25, 0.32, -6.25, -6.15, false);
  registerLocalSurface('1f_ldk_tatami_rim_e', 8.15, 8.25, 0.32, -6.15, -2.72, false);

  // PHASE 5-HOME3: 1F 独立トイレ床 (y=0.332)
  registerLocalSurface('1f_toilet_floor', 1.85, 3.55, 0.332, -6.22, -4.35, false);

  // 小上がり琉球畳コーナー (x∈[4.82, 8.15], z∈[-6.15, -2.72], y=0.50: 1F床から +18cm)
  registerLocalSurface('1f_ryukyu_tatami', 4.82, 8.15, 0.5, -6.15, -2.72, false);

  // 歩いて登れる階段スロープ（x∈[6.25, 8.25], 始点 z=3.35 [y=0.32] -> 終点 z=-1.95 [y=3.42]）
  registerLocalSurface(
    'stair_slope_1f_to_2f',
    6.25,
    8.25,
    3.42,
    -1.95,
    3.35,
    false,
    'localZ',
    0.32,
  );
  registerLocalSurface('stair_top_bridge', 6.25, 8.25, 3.42, -2.18, -1.92, false);

  // 2F フロア（吹き抜け開口 x∈[4.6, 8.25], z∈[-2.15, 3.95] を床にしない）
  registerLocalSurface('2f_floor_west', -4.05, 4.55, 3.42, -6.25, 4.05, false);
  registerLocalSurface('2f_floor_ne', 4.55, 8.25, 3.42, -6.25, -2.15, false);

  // PHASE 5-HOME3: 2F 洗面脱衣所床＆2F ホテル浴室床 (y=3.432)
  registerLocalSurface('2f_washroom_floor', 3.25, 5.45, 3.432, -6.22, -3.65, false);
  registerLocalSurface('2f_bath_floor', 5.45, 8.22, 3.432, -6.22, -3.65, false);

  // 2F 南バルコニー＆バルコニー戸敷居ブリッジ (y=3.42)
  registerLocalSurface('2f_balcony_threshold', -3.22, -0.38, 3.42, 4.02, 4.24, false);
  registerLocalSurface('2f_balcony_deck', -3.95, 0.25, 3.42, 4.2, 5.95, false);

  // =========================================================================
  // 2. 薄い静的 OBB コライダー（外壁・新設仕切り壁・手すり・大型家具・車両進入ガード）
  // =========================================================================
  // --- 2-A. ガレージ外壁・柱・キャビネット ---
  registerLocalCollider('garage_wall_w', -10.02, -9.72, 0, 3.35, -5.22, 4.02);
  registerLocalCollider('garage_wall_n', -10.02, -4.18, 0, 3.35, -5.22, -4.92);
  registerLocalCollider('garage_pillar_l', -10.02, -9.48, 0, 3.05, 3.68, 4.02);
  registerLocalCollider('garage_pillar_r', -4.72, -4.18, 0, 3.05, 3.68, 4.02);
  registerLocalCollider('garage_cabinet', -9.44, -6.36, 0.06, 1.1, -4.94, -4.2);

  // --- 2-B. ガレージ⇔1F仕切り壁（勝手口 z∈[-4.10, -2.90] を除く＋車両ガード） ---
  registerLocalCollider('wall1f_w_north', -4.34, -4.06, 0, 3.42, -6.42, -4.1);
  registerLocalCollider('wall1f_w_south', -4.34, -4.06, 0, 3.42, -2.9, 4.22);
  registerLocalCollider('wall1f_side_door_veh_guard', -4.4, -4.0, 0, 2.3, -4.12, -2.88, true);

  // --- 2-C. 1F 外壁（玄関開口 x∈[1.70, 3.30] を除く）＆ 玄関車両進入ガード＆門柱 ---
  registerLocalCollider('wall1f_n', -4.22, 8.42, 0, 3.42, -6.54, -6.25);
  registerLocalCollider('wall1f_e', 8.25, 8.54, 0, 3.42, -6.42, 4.22);
  registerLocalCollider('wall1f_s_left', -4.22, 1.7, 0, 3.42, 4.05, 4.34);
  registerLocalCollider('wall1f_s_right', 3.3, 8.42, 0, 3.42, 4.05, 4.34);
  registerLocalCollider('porch_vehicle_guard', 0.4, 4.8, 0, 2.4, 4.05, 5.4, true);
  registerLocalCollider('gate_pillar', 4.63, 5.47, 0, 1.58, 6.03, 6.37);

  // --- 2-C2. PHASE 5-HOME3: 1F 独立トイレ仕切り壁＆便器・ミニ手洗い ---
  // 開口部 x∈[2.18, 3.12] を確保し、プレイヤー半径(0.38m)でも引っかからずスムーズに入室可能
  registerLocalCollider('wall1f_toilet_w', 1.85, 1.95, 0.32, 3.18, -6.22, -4.35);
  registerLocalCollider('wall1f_toilet_e', 3.45, 3.55, 0.32, 3.18, -6.22, -4.35);
  registerLocalCollider('wall1f_toilet_s_l', 1.85, 2.18, 0.32, 3.18, -4.4, -4.3);
  registerLocalCollider('wall1f_toilet_s_r', 3.12, 3.55, 0.32, 3.18, -4.4, -4.3);
  registerLocalCollider(
    'furn1f_toilet_bowl',
    HOME5_OBB_OVERRIDES.furn1f_toilet_bowl.minX,
    HOME5_OBB_OVERRIDES.furn1f_toilet_bowl.maxX,
    HOME5_OBB_OVERRIDES.furn1f_toilet_bowl.minY,
    HOME5_OBB_OVERRIDES.furn1f_toilet_bowl.maxY,
    HOME5_OBB_OVERRIDES.furn1f_toilet_bowl.minZ,
    HOME5_OBB_OVERRIDES.furn1f_toilet_bowl.maxZ,
  );

  // --- 2-D. 2F 外壁（バルコニー戸開口 x∈[-3.20, -0.40] を除く） ---
  registerLocalCollider('wall2f_n', -4.22, 8.42, 3.42, 6.62, -6.54, -6.25);
  registerLocalCollider('wall2f_e', 8.25, 8.54, 3.42, 6.62, -6.42, 4.22);
  registerLocalCollider('wall2f_w', -4.34, -4.05, 3.42, 6.62, -6.42, 4.22);
  registerLocalCollider('wall2f_s_left', -4.22, -3.2, 3.42, 6.62, 4.05, 4.34);
  registerLocalCollider('wall2f_s_right', -0.4, 8.42, 3.42, 6.62, 4.05, 4.34);

  // --- 2-D2. PHASE 5-HOME3 / 5-HOME5: 2F 洗面脱衣所＆ホテル浴室の仕切り壁・洗面台・洗濯機・バスタブ ---
  // 洗面所開口 x∈[3.60, 4.60]・浴室ガラス扉開口 z∈[-4.84, -3.84] をゆったり確保
  registerLocalCollider('wall2f_wash_w', 3.25, 3.35, 3.42, 6.18, -6.22, -3.65);
  registerLocalCollider('wall2f_wash_s_l', 3.25, 3.6, 3.42, 6.18, -3.7, -3.6);
  registerLocalCollider('wall2f_wash_s_r', 4.6, 5.45, 3.42, 6.18, -3.7, -3.6);
  registerLocalCollider('wall2f_bath_s', 5.45, 8.22, 3.42, 6.18, -3.75, -3.65);
  registerLocalCollider('wall2f_bath_div_n', 5.42, 5.48, 3.42, 6.18, -6.22, -4.84);
  registerLocalCollider('wall2f_bath_div_s', 5.42, 5.48, 3.42, 6.18, -3.84, -3.65);
  registerLocalCollider(
    'furn2f_vanity',
    HOME5_OBB_OVERRIDES.furn2f_vanity.minX,
    HOME5_OBB_OVERRIDES.furn2f_vanity.maxX,
    HOME5_OBB_OVERRIDES.furn2f_vanity.minY,
    HOME5_OBB_OVERRIDES.furn2f_vanity.maxY,
    HOME5_OBB_OVERRIDES.furn2f_vanity.minZ,
    HOME5_OBB_OVERRIDES.furn2f_vanity.maxZ,
  );
  registerLocalCollider(
    'furn2f_washer',
    HOME5_OBB_OVERRIDES.furn2f_washer.minX,
    HOME5_OBB_OVERRIDES.furn2f_washer.maxX,
    HOME5_OBB_OVERRIDES.furn2f_washer.minY,
    HOME5_OBB_OVERRIDES.furn2f_washer.maxY,
    HOME5_OBB_OVERRIDES.furn2f_washer.minZ,
    HOME5_OBB_OVERRIDES.furn2f_washer.maxZ,
  );
  registerLocalCollider(
    'furn2f_bathtub',
    HOME5_OBB_OVERRIDES.furn2f_bathtub.minX,
    HOME5_OBB_OVERRIDES.furn2f_bathtub.maxX,
    HOME5_OBB_OVERRIDES.furn2f_bathtub.minY,
    HOME5_OBB_OVERRIDES.furn2f_bathtub.maxY,
    HOME5_OBB_OVERRIDES.furn2f_bathtub.minZ,
    HOME5_OBB_OVERRIDES.furn2f_bathtub.maxZ,
  );

  // --- 2-E. 2F バルコニー手すり・吹き抜けガラス手すり・階段西側手すり ---
  registerLocalCollider('balcony_rail_s', -4.04, 0.34, 3.42, 4.62, 5.92, 6.06);
  registerLocalCollider('balcony_rail_w', -4.04, -3.92, 3.42, 4.62, 4.18, 6.04);
  registerLocalCollider('balcony_rail_e', 0.22, 0.34, 3.42, 4.62, 4.18, 6.04);
  registerLocalCollider('void_rail_n', 4.54, 6.26, 3.42, 4.55, -2.2, -2.08);
  registerLocalCollider('void_rail_w', 4.52, 4.66, 3.42, 4.55, -2.18, 4.05);
  registerLocalCollider('stair_rail_lower', 6.2, 6.34, 0.32, 2.55, 1.15, 2.9);
  registerLocalCollider('stair_rail_mid', 6.2, 6.34, 1.35, 3.45, -0.45, 1.15);
  registerLocalCollider('stair_rail_upper', 6.2, 6.34, 2.45, 4.48, -2.12, -0.45);

  // --- 2-F. 1F 大型家具コライダー（v3 / 5-HOME6 実測同期・階段登り口前の旧観葉植物は完全撤去済み） ---
  registerLocalCollider(
    'furn1f_kitchen_island',
    HOME6_OBB_OVERRIDES.furn1f_kitchen_island.minX,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_island.maxX,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_island.minY,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_island.maxY,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_island.minZ,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_island.maxZ,
  );
  registerLocalCollider('furn1f_kitchen_cupboard', -3.56, -0.74, 0.32, 1.35, -6.18, -5.6);
  registerLocalCollider(
    'furn1f_kitchen_fridge',
    HOME6_OBB_OVERRIDES.furn1f_kitchen_fridge.minX,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_fridge.maxX,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_fridge.minY,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_fridge.maxY,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_fridge.minZ,
    HOME6_OBB_OVERRIDES.furn1f_kitchen_fridge.maxZ,
  );
  registerLocalCollider('furn1f_sofa', -2.35, -0.65, 0.32, 1.2, -0.71, 0.01);
  registerLocalCollider('furn1f_coffee_table', -2.17, -0.93, 0.32, 0.78, 0.86, 1.64);
  registerLocalCollider('furn1f_tv_board', -2.8, -0.2, 0.32, 1.94, 3.46, 3.96);
  registerLocalCollider('furn1f_shoe_cabinet', 3.68, 4.08, 0.32, 2.75, 1.95, 3.85);
  registerLocalCollider('furn1f_tatami_table', 5.85, 7.15, 0.5, 0.88, -4.85, -3.9);
  registerLocalCollider('furn1f_plant_sw', -3.98, -3.12, 0.32, 1.72, 2.71, 3.59);
  registerLocalCollider('furn1f_plant_n', 3.77, 4.53, 0.32, 1.27, -5.96, -5.14);
  // PHASE 6-ISLAND3d: 1F リビング 黒潮号記念展示ケース OBB（クリア前は無効化）
  const kuroshioObb = HOME_KUROSHIO_DISPLAY_SPEC.obbLocal;
  const kuroshioDisplayColliderId = registerLocalCollider(
    HOME_KUROSHIO_DISPLAY_SPEC.colliderSuffix,
    kuroshioObb.minX,
    kuroshioObb.maxX,
    kuroshioObb.minY,
    kuroshioObb.maxY,
    kuroshioObb.minZ,
    kuroshioObb.maxZ,
  );
  collisionWorld.setColliderEnabled(kuroshioDisplayColliderId, false);

  // --- 2-G. 2F 大型家具コライダー（5-HOME5 実測同期・minY=3.42 のため 1F 移動と完全非干渉） ---
  registerLocalCollider(
    'furn2f_bed',
    HOME5_OBB_OVERRIDES.furn2f_bed.minX,
    HOME5_OBB_OVERRIDES.furn2f_bed.maxX,
    HOME5_OBB_OVERRIDES.furn2f_bed.minY,
    HOME5_OBB_OVERRIDES.furn2f_bed.maxY,
    HOME5_OBB_OVERRIDES.furn2f_bed.minZ,
    HOME5_OBB_OVERRIDES.furn2f_bed.maxZ,
  );
  registerLocalCollider('furn2f_nightstand_l', -3.43, -2.87, 3.42, 4.28, -3.74, -3.28);
  registerLocalCollider('furn2f_nightstand_r', -0.33, 0.23, 3.42, 4.28, -3.74, -3.28);
  registerLocalCollider('furn2f_desk', 0.65, 2.65, 3.42, 4.78, -5.95, -5.15);
  registerLocalCollider('furn2f_chair', 1.37, 1.93, 3.42, 4.28, -4.87, -4.33);
  registerLocalCollider('furn2f_plant', -3.95, -3.15, 3.42, 4.77, -5.83, -5.07);
  // HOME-12: 2F 主寝室南壁クローゼット OBB
  registerLocalCollider(
    'furn2f_closet',
    HOME_CLOSET_SPEC.obbLocal.minX,
    HOME_CLOSET_SPEC.obbLocal.maxX,
    HOME_CLOSET_SPEC.obbLocal.minY,
    HOME_CLOSET_SPEC.obbLocal.maxY,
    HOME_CLOSET_SPEC.obbLocal.minZ,
    HOME_CLOSET_SPEC.obbLocal.maxZ,
  );

  // --- 2-H. PHASE 5-HOME4: 追加配置した CC0 家具（サイドテーブル・飾り棚・スチール棚）の最小限 OBB ---
  for (let i = 0; i < HOME_CC0_FURNITURE_PLACEMENTS.length; i += 1) {
    const obb = HOME_CC0_FURNITURE_PLACEMENTS[i].extraObb;
    if (!obb) continue;
    registerLocalCollider(
      obb.colliderSuffix,
      obb.minX,
      obb.maxX,
      obb.minY,
      obb.maxY,
      obb.minZ,
      obb.maxZ,
    );
  }

  // =========================================================================
  // 3. 建物・ガレージ外周ベイク接地影 AO デカール（1 DC InstancedMesh / castShadow=0）
  // =========================================================================
  const aoTex = createContactAoTexture();
  ownedTexs.push(aoTex);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  ownedMats.push(aoMat);
  const aoGeo = new THREE.PlaneGeometry(1, 1);
  aoGeo.rotateX(-Math.PI * 0.5);
  ownedGeos.push(aoGeo);

  const aoEntries: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [2.1, 0.008, -1.1, 14.2, 12.0], // 母屋基礎外周 AO
    [-7.1, 0.008, -0.6, 7.2, 10.6], // ガレージ基礎外周 AO
    [2.6, 0.01, 5.2, 5.2, 2.6], // 玄関ポーチ外周 AO
    [5.05, 0.01, 6.2, 1.35, 0.85], // 門柱足元 AO
    [-7.1, 0.068, -0.2, 3.5, 5.4], // ガレージ駐車ベイ中央 AO
  ];
  const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, aoEntries.length);
  aoInst.name = 'HomeLuxuryBakedAoDecals';
  aoInst.castShadow = false;
  aoInst.receiveShadow = false;
  const aoDummy = new THREE.Object3D();
  for (let i = 0; i < aoEntries.length; i += 1) {
    const [ax, ay, az, aw, ad] = aoEntries[i];
    aoDummy.position.set(ax, ay, az);
    aoDummy.rotation.set(0, 0, 0);
    aoDummy.scale.set(aw, 1, ad);
    aoDummy.updateMatrix();
    aoInst.setMatrixAt(i, aoDummy.matrix);
  }
  aoInst.instanceMatrix.needsUpdate = true;
  aoInst.computeBoundingBox();
  aoInst.computeBoundingSphere();
  aoInst.frustumCulled = true;
  root.add(aoInst);

  // =========================================================================
  // 4. 軽量室内暖色 PointLight × 2（1F/2F、castShadow=false、28m 距離カリング連動）
  // =========================================================================
  const interiorLight1F = new THREE.PointLight(0xffdfa8, 0.85, 16, 1.6);
  interiorLight1F.castShadow = false;
  interiorLight1F.position.set(1.8, 2.85, -1.2);
  root.add(interiorLight1F);

  const interiorLight2F = new THREE.PointLight(0xffe3b5, 0.72, 15, 1.6);
  interiorLight2F.castShadow = false;
  interiorLight2F.position.set(0.4, 5.75, -1.8);
  root.add(interiorLight2F);

  // =========================================================================
  // 4b. PHASE 5-HOME3: 軽量生活ギミック水流・波紋・湯気メッシュ（初期化時1回生成・castShadow=false）
  // =========================================================================
  const faucetStreamMat = new THREE.MeshStandardMaterial({
    color: 0xd8f3ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.16,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  ownedMats.push(faucetStreamMat);

  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xe0f7ff,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  ownedMats.push(rippleMat);

  // PHASE 5-HOME6: 1F ダブルボウルキッチン流し台（新蛇口吐水口 [-1.1402, 1.4464, -3.9873] → 西ボウル内底 y = 0.9469）
  const kitchenStreamHeight = Math.max(
    0.08,
    HOME6_KITCHEN_FAUCET_SYNC.spoutTipY - HOME6_KITCHEN_FAUCET_SYNC.sinkInnerBottomY,
  );
  const kitchenStreamCenterY =
    (HOME6_KITCHEN_FAUCET_SYNC.spoutTipY + HOME6_KITCHEN_FAUCET_SYNC.sinkInnerBottomY) * 0.5;
  const kitchenStreamGeo = new THREE.CylinderGeometry(
    0.0085,
    0.015,
    kitchenStreamHeight,
    10,
    1,
    true,
  );
  ownedGeos.push(kitchenStreamGeo);
  const kitchenStreamMesh = new THREE.Mesh(kitchenStreamGeo, faucetStreamMat);
  kitchenStreamMesh.name = 'HomeGimmick_KitchenWaterStream';
  kitchenStreamMesh.position.set(
    HOME6_KITCHEN_FAUCET_SYNC.spoutTipX,
    kitchenStreamCenterY,
    HOME6_KITCHEN_FAUCET_SYNC.spoutTipZ,
  );
  kitchenStreamMesh.castShadow = false;
  kitchenStreamMesh.receiveShadow = false;
  kitchenStreamMesh.visible = false;
  root.add(kitchenStreamMesh);

  const sinkRippleGeo = new THREE.RingGeometry(0.022, 0.088, 18);
  sinkRippleGeo.rotateX(-Math.PI * 0.5);
  ownedGeos.push(sinkRippleGeo);
  const kitchenRippleMesh = new THREE.Mesh(sinkRippleGeo, rippleMat);
  kitchenRippleMesh.name = 'HomeGimmick_KitchenSinkRipple';
  kitchenRippleMesh.position.set(
    HOME6_KITCHEN_FAUCET_SYNC.spoutTipX,
    HOME6_KITCHEN_FAUCET_SYNC.rippleY,
    HOME6_KITCHEN_FAUCET_SYNC.spoutTipZ,
  );
  kitchenRippleMesh.castShadow = false;
  kitchenRippleMesh.receiveShadow = false;
  kitchenRippleMesh.visible = false;
  root.add(kitchenRippleMesh);

  // PHASE 5-HOME5: 2F ダブルボウル洗面台 右ボウル（吐水口 [4.788, 4.445, -5.921] → ボウル内底 y = 4.248）
  const vanityStreamHeight = Math.max(
    0.08,
    HOME5_VANITY_FAUCET_SYNC.spoutTipY - HOME5_VANITY_FAUCET_SYNC.bowlInnerBottomY,
  );
  const vanityStreamCenterY =
    (HOME5_VANITY_FAUCET_SYNC.spoutTipY + HOME5_VANITY_FAUCET_SYNC.bowlInnerBottomY) * 0.5;
  const vanityStreamGeo = new THREE.CylinderGeometry(
    0.0075,
    0.0125,
    vanityStreamHeight,
    8,
    1,
    true,
  );
  ownedGeos.push(vanityStreamGeo);
  const vanityStreamMesh = new THREE.Mesh(vanityStreamGeo, faucetStreamMat);
  vanityStreamMesh.name = 'HomeGimmick_VanityWaterStream';
  vanityStreamMesh.position.set(
    HOME5_VANITY_FAUCET_SYNC.spoutTipX,
    vanityStreamCenterY,
    HOME5_VANITY_FAUCET_SYNC.spoutTipZ,
  );
  vanityStreamMesh.castShadow = false;
  vanityStreamMesh.receiveShadow = false;
  vanityStreamMesh.visible = false;
  root.add(vanityStreamMesh);

  const vanityRippleMesh = new THREE.Mesh(sinkRippleGeo, rippleMat);
  vanityRippleMesh.name = 'HomeGimmick_VanityBasinRipple';
  vanityRippleMesh.position.set(
    HOME5_VANITY_FAUCET_SYNC.spoutTipX,
    HOME5_VANITY_FAUCET_SYNC.rippleY,
    HOME5_VANITY_FAUCET_SYNC.spoutTipZ,
  );
  vanityRippleMesh.scale.setScalar(0.68);
  vanityRippleMesh.castShadow = false;
  vanityRippleMesh.receiveShadow = false;
  vanityRippleMesh.visible = false;
  root.add(vanityRippleMesh);

  // 2F ホテル浴室レインシャワー（ヘッド [6.84, 5.57, -4.13] → 浴室床 y = 3.44）
  const showerTex = createShowerStreamTexture();
  ownedTexs.push(showerTex);
  const showerMat = new THREE.MeshBasicMaterial({
    map: showerTex,
    color: 0xe0f4ff,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  ownedMats.push(showerMat);

  const showerGeo = new THREE.CylinderGeometry(0.11, 0.22, 2.13, 12, 1, true);
  ownedGeos.push(showerGeo);
  const showerCurtainMesh = new THREE.Mesh(showerGeo, showerMat);
  showerCurtainMesh.name = 'HomeGimmick_BathRainShower';
  showerCurtainMesh.position.set(6.84, 4.505, -4.13);
  showerCurtainMesh.castShadow = false;
  showerCurtainMesh.receiveShadow = false;
  showerCurtainMesh.visible = false;
  root.add(showerCurtainMesh);

  const showerFloorRippleGeo = new THREE.RingGeometry(0.08, 0.28, 20);
  showerFloorRippleGeo.rotateX(-Math.PI * 0.5);
  ownedGeos.push(showerFloorRippleGeo);
  const showerFloorRippleMesh = new THREE.Mesh(showerFloorRippleGeo, rippleMat);
  showerFloorRippleMesh.name = 'HomeGimmick_BathFloorRipple';
  showerFloorRippleMesh.position.set(6.84, 3.446, -4.13);
  showerFloorRippleMesh.castShadow = false;
  showerFloorRippleMesh.receiveShadow = false;
  showerFloorRippleMesh.visible = false;
  root.add(showerFloorRippleMesh);

  // 2F 浴室の柔らかな湯気スプライト（軽量4枚固定・castShadow=false・OFF/28m以遠は非表示）
  const steamTex = createBathSteamTexture();
  ownedTexs.push(steamTex);
  const steamSprites: THREE.Sprite[] = [];
  const steamMats: THREE.SpriteMaterial[] = [];
  const steamBases: ReadonlyArray<readonly [number, number, number]> = [
    [6.82, 4.02, -5.54],
    [7.24, 4.08, -5.42],
    [7.58, 4.04, -5.66],
    [6.96, 4.1, -4.35],
  ];
  for (let i = 0; i < steamBases.length; i += 1) {
    const sMat = new THREE.SpriteMaterial({
      map: steamTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    ownedMats.push(sMat);
    steamMats.push(sMat);
    const sp = new THREE.Sprite(sMat);
    sp.name = `HomeGimmick_BathSteam_${i}`;
    sp.position.set(steamBases[i][0], steamBases[i][1], steamBases[i][2]);
    sp.scale.set(0.75, 0.75, 1);
    sp.castShadow = false;
    sp.visible = false;
    root.add(sp);
    steamSprites.push(sp);
  }

  // HOME-07B: 2F 浴室シャワー入浴演出用 軽量水滴(48粒)＋湯気(24粒)パーティクル（非稼働時 visible=false = +0 DC）
  const SHOWER_DROP_COUNT = 48;
  const SHOWER_STEAM_COUNT = 24;
  const showerDropTex =
    options.sharedDropletTexture ?? createWaterDropletParticleTexture();
  if (!options.sharedDropletTexture) {
    ownedTexs.push(showerDropTex);
  }
  const showerDropPos = new Float32Array(SHOWER_DROP_COUNT * 3);
  const showerDropPhases = new Float32Array(SHOWER_DROP_COUNT);
  const showerDropRadii = new Float32Array(SHOWER_DROP_COUNT);
  const showerDropAngles = new Float32Array(SHOWER_DROP_COUNT);
  for (let i = 0; i < SHOWER_DROP_COUNT; i += 1) {
    showerDropPhases[i] = i / SHOWER_DROP_COUNT;
    showerDropRadii[i] = 0.05 + ((i * 19) % 29) / 100;
    showerDropAngles[i] = ((i * 137.5) * Math.PI) / 180;
    showerDropPos[i * 3 + 1] = -999;
  }
  const showerDropAttr = new THREE.BufferAttribute(showerDropPos, 3);
  showerDropAttr.setUsage(THREE.DynamicDrawUsage);
  const showerDropGeo = new THREE.BufferGeometry();
  showerDropGeo.setAttribute('position', showerDropAttr);
  ownedGeos.push(showerDropGeo);
  const showerDropMat = new THREE.PointsMaterial({
    color: 0xdff4ff,
    map: showerDropTex,
    size: 0.052,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  ownedMats.push(showerDropMat);
  const showerDropPoints = new THREE.Points(showerDropGeo, showerDropMat);
  showerDropPoints.name = 'Home07B_ShowerDroplets';
  showerDropPoints.castShadow = false;
  showerDropPoints.receiveShadow = false;
  showerDropPoints.frustumCulled = false;
  showerDropPoints.visible = false;
  root.add(showerDropPoints);

  const showerSteamPos = new Float32Array(SHOWER_STEAM_COUNT * 3);
  const showerSteamPhases = new Float32Array(SHOWER_STEAM_COUNT);
  const showerSteamOffsetsX = new Float32Array(SHOWER_STEAM_COUNT);
  const showerSteamOffsetsZ = new Float32Array(SHOWER_STEAM_COUNT);
  for (let i = 0; i < SHOWER_STEAM_COUNT; i += 1) {
    showerSteamPhases[i] = i / SHOWER_STEAM_COUNT;
    showerSteamOffsetsX[i] = (((i * 23) % 100) / 100 - 0.5) * 1.15;
    showerSteamOffsetsZ[i] = (((i * 41) % 100) / 100 - 0.5) * 1.15;
    showerSteamPos[i * 3 + 1] = -999;
  }
  const showerSteamAttr = new THREE.BufferAttribute(showerSteamPos, 3);
  showerSteamAttr.setUsage(THREE.DynamicDrawUsage);
  const showerSteamGeo = new THREE.BufferGeometry();
  showerSteamGeo.setAttribute('position', showerSteamAttr);
  ownedGeos.push(showerSteamGeo);
  const showerSteamMat = new THREE.PointsMaterial({
    color: 0xf0f9ff,
    map: steamTex,
    size: 0.42,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  ownedMats.push(showerSteamMat);
  const showerSteamPoints = new THREE.Points(showerSteamGeo, showerSteamMat);
  showerSteamPoints.name = 'Home07B_ShowerSteamPuffs';
  showerSteamPoints.castShadow = false;
  showerSteamPoints.receiveShadow = false;
  showerSteamPoints.frustumCulled = false;
  showerSteamPoints.visible = false;
  root.add(showerSteamPoints);

  // =========================================================================
  // 5. 動的ドア（5扉）＆ガレージシャッター OBB コライダー（実 Object3D 行列 localToWorld 連動）
  // =========================================================================
  interface DynamicDoorCollider {
    readonly id: string;
    readonly cx: number;
    readonly cz: number;
    readonly w: number;
    readonly d: number;
    readonly minY: number;
    readonly maxY: number;
    active: boolean;
  }

  const createDynamicDoorCollider = (
    id: string,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
  ): DynamicDoorCollider => {
    localMinScratch.set(minX, minY, minZ);
    localMaxScratch.set(maxX, maxY, maxZ);
    root.localToWorld(localMinScratch);
    root.localToWorld(localMaxScratch);
    return {
      id,
      cx: (localMinScratch.x + localMaxScratch.x) * 0.5,
      cz: (localMinScratch.z + localMaxScratch.z) * 0.5,
      w: Math.abs(localMaxScratch.x - localMinScratch.x),
      d: Math.abs(localMaxScratch.z - localMinScratch.z),
      minY: Math.min(localMinScratch.y, localMaxScratch.y),
      maxY: Math.max(localMinScratch.y, localMaxScratch.y),
      active: false,
    };
  };

  const setDynamicDoorCollider = (col: DynamicDoorCollider, active: boolean): void => {
    if (col.active === active) return;
    col.active = active;
    if (active) {
      collisionWorld.upsertCollider(
        col.id,
        col.cx,
        col.cz,
        col.w,
        col.d,
        0,
        col.minY,
        col.maxY,
      );
    } else {
      collisionWorld.removeCollider(col.id);
    }
  };

  const entDoorCol = createDynamicDoorCollider(
    'player_home__front_sliding_door',
    1.68,
    3.32,
    0.16,
    2.45,
    4.08,
    4.3,
  );
  const balDoorCol = createDynamicDoorCollider(
    'player_home__balcony_sliding_door',
    -3.2,
    -0.4,
    3.42,
    5.74,
    4.1,
    4.3,
  );
  const shutterCol = createDynamicDoorCollider(
    'player_home__garage_shutter_door',
    -9.54,
    -4.66,
    0.06,
    2.85,
    3.78,
    4.0,
  );
  const toiletDoorCol = createDynamicDoorCollider(
    'player_home__toilet_1f_door',
    2.2,
    3.1,
    0.32,
    2.42,
    -4.41,
    -4.29,
  );
  const washroomDoorCol = createDynamicDoorCollider(
    'player_home__washroom_2f_door',
    3.62,
    4.58,
    3.42,
    5.54,
    -3.71,
    -3.59,
  );
  const bathDoorCol = createDynamicDoorCollider(
    'player_home__bath_2f_door',
    5.39,
    5.51,
    3.42,
    5.54,
    -4.82,
    -3.86,
  );

  setDynamicDoorCollider(entDoorCol, true);
  setDynamicDoorCollider(balDoorCol, true);
  setDynamicDoorCollider(shutterCol, true);
  setDynamicDoorCollider(toiletDoorCol, true);
  setDynamicDoorCollider(washroomDoorCol, true);
  setDynamicDoorCollider(bathDoorCol, true);

  // 室内ドア・生活ギミックのワールドアンカー（初期化時1回 localToWorld で確定・毎フレーム確保0）
  const toiletDoorAnchor = toWorldPoint(2.65, 0.32, -4.35);
  const washroomDoorAnchor = toWorldPoint(4.1, 3.42, -3.65);
  const bathDoorAnchor = toWorldPoint(5.45, 3.42, -4.35);

  const tvAnchor = toWorldPoint(-1.5, 0.32, 2.55);
  const kitchenFaucetAnchor = toWorldPoint(
    HOME6_KITCHEN_FAUCET_SYNC.interactLocalX,
    HOME6_KITCHEN_FAUCET_SYNC.interactLocalY,
    HOME6_KITCHEN_FAUCET_SYNC.interactLocalZ,
  );
  const kitchenSpoutWorld = toWorldPoint(
    HOME6_KITCHEN_FAUCET_SYNC.spoutTipX,
    HOME6_KITCHEN_FAUCET_SYNC.spoutTipY,
    HOME6_KITCHEN_FAUCET_SYNC.spoutTipZ,
  );
  const fridgeAnchor = toWorldPoint(
    HOME6_FRIDGE_SYNC.interactLocalX,
    HOME6_FRIDGE_SYNC.interactLocalY,
    HOME6_FRIDGE_SYNC.interactLocalZ,
  );
  const toiletInteractAnchor = toWorldPoint(2.7, 0.32, -5.1);
  const bathInteractAnchor = toWorldPoint(
    HOME_SHOWER_SPEC.bathTubInteractLocal.x,
    HOME_SHOWER_SPEC.bathTubInteractLocal.y,
    HOME_SHOWER_SPEC.bathTubInteractLocal.z,
  );
  const showerInteractAnchor = toWorldPoint(
    HOME_SHOWER_SPEC.interactLocal.x,
    HOME_SHOWER_SPEC.interactLocal.y,
    HOME_SHOWER_SPEC.interactLocal.z,
  );
  const showerWorldPos = toWorldPoint(6.84, 5.57, -4.13);
  const showerStandRaw = toWorldPoint(
    HOME_SHOWER_SPEC.standPoseLocal.x,
    HOME_SHOWER_SPEC.standPoseLocal.y,
    HOME_SHOWER_SPEC.standPoseLocal.z,
  );
  const showerStandWorldPose: HomeShowerWorldPose = {
    x: showerStandRaw.x,
    y: showerStandRaw.y,
    z: showerStandRaw.z,
    yaw: HOME_SHOWER_SPEC.standPoseLocal.yaw,
    cameraPreferredYaw: HOME_SHOWER_SPEC.cameraPreferredYaw,
  };
  const sofaSpec = getHomeSeatSpec('home_1f_sofa');
  const studyChairSpec = getHomeSeatSpec('home_2f_study_chair');
  const sofaAnchor = toWorldPoint(
    sofaSpec.interactLocal.x,
    sofaSpec.interactLocal.y,
    sofaSpec.interactLocal.z,
  );
  const studyChairAnchor = toWorldPoint(
    studyChairSpec.interactLocal.x,
    studyChairSpec.interactLocal.y,
    studyChairSpec.interactLocal.z,
  );
  const buildSeatWorldPose = (seatId: HomeSeatId): HomeSeatWorldPose => {
    const spec = HOME_SEAT_SPECS.find((s) => s.id === seatId) ?? sofaSpec;
    const seatRoot = toWorldPoint(
      spec.seatRootLocal.x,
      spec.seatRootLocal.y,
      spec.seatRootLocal.z,
    );
    const stand = toWorldPoint(
      spec.standLocal.x,
      spec.standLocal.y,
      spec.standLocal.z,
    );
    return {
      seatId: spec.id,
      label: spec.label,
      seatRootX: seatRoot.x,
      seatRootY: seatRoot.y,
      seatRootZ: seatRoot.z,
      standX: stand.x,
      standY: stand.y,
      standZ: stand.z,
      facingYaw: spec.facingYaw,
      cameraPreferredYaw: spec.cameraPreferredYaw,
    };
  };
  const seatWorldPoses: Record<HomeSeatId, HomeSeatWorldPose> = {
    home_1f_sofa: buildSeatWorldPose('home_1f_sofa'),
    home_2f_study_chair: buildSeatWorldPose('home_2f_study_chair'),
  };
  const closetAnchor = toWorldPoint(
    HOME_CLOSET_SPEC.interactLocal.x,
    HOME_CLOSET_SPEC.interactLocal.y,
    HOME_CLOSET_SPEC.interactLocal.z,
  );
  const vanityFaucetAnchor = toWorldPoint(
    HOME5_VANITY_FAUCET_SYNC.interactLocalX,
    HOME5_VANITY_FAUCET_SYNC.interactLocalY,
    HOME5_VANITY_FAUCET_SYNC.interactLocalZ,
  );
  const vanitySpoutWorld = toWorldPoint(
    HOME5_VANITY_FAUCET_SYNC.spoutTipX,
    HOME5_VANITY_FAUCET_SYNC.spoutTipY,
    HOME5_VANITY_FAUCET_SYNC.spoutTipZ,
  );
  const kuroshioDisplayAnchor = toWorldPoint(
    HOME_KUROSHIO_DISPLAY_SPEC.interactLocal.x,
    HOME_KUROSHIO_DISPLAY_SPEC.interactLocal.y,
    HOME_KUROSHIO_DISPLAY_SPEC.interactLocal.z,
  );

  // 状態変数
  let doorOpen01 = 0;
  let balconyDoorOpen01 = 0;
  let shutterOpen01 = 0;
  let toiletDoorOpen01 = 0;
  let washroomDoorOpen01 = 0;
  let bathDoorOpen01 = 0;
  let fridgeDoorOpen01 = 0;
  let closetDoorOpen01 = 0;
  let bathWaterFill01 = 0;
  let gimmickAnimTime = 0;

  let kitchenFaucetOn = false;
  let fridgeOpen = false;
  let bathOn = false;
  let vanityFaucetOn = false;
  let closetModalOpen = false;
  let showerSeqActive = false;
  let showerSeqIntensity01 = 0;
  let kuroshioCompleted = false;
  let homeKuroshioDisplay: HomeKuroshioDisplayHandle | null = null;

  let shoesInitialized = false;
  let shoesOff = false;
  let shoesToastCooldownSec = 0;
  let currentNightFactor = 0;

  const applyNightFactorToEmissives = (f: number): void => {
    const scale = 0.38 + f * 1.02;
    for (let i = 0; i < trackedEmissives.length; i += 1) {
      const entry = trackedEmissives[i];
      entry.mat.emissiveIntensity = entry.baseIntensity * scale;
    }
    aoMat.opacity = 0.34 - f * 0.1;
  };

  const stats: PlayerHomeStats = {
    drawCallsExterior: 1,
    drawCallsInterior1F: 0,
    drawCallsInterior2F: 0,
    drawCallsTotalNear: 1,
    castShadowCount: 0,
    colliderCount: colliderIds.length + 6,
    walkableSurfaceCount: surfaceIds.length,
    maxTexturePx: 1024,
    loaded: false,
  };

  // =========================================================================
  // 6. player_home_luxury_v3.glb 非同期ロード・サニタイズ・階層別静的バッチ化
  // =========================================================================
  const loader = getGltfLoader();
  loader.load(
    HOME_GLB_URL,
    (gltf) => {
      if (isDisposed) {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) m?.dispose();
          }
        });
        return;
      }

      glbSceneRoot = gltf.scene;
      glbSceneRoot.name = 'LuxuryJapaneseHomeV3GLB';
      root.add(glbSceneRoot);
      root.updateMatrixWorld(true);

      const seenMats = new Set<THREE.Material>();
      const seenTexs = new Set<THREE.Texture>();
      let measuredMaxTexPx = 0;

      const registerTex = (tex: THREE.Texture | null | undefined): void => {
        if (!tex) return;
        tex.anisotropy = aniso;
        if (!seenTexs.has(tex)) {
          seenTexs.add(tex);
          ownedTexs.push(tex);
          const img = tex.image as { width?: number; height?: number } | undefined;
          if (img) {
            const w = typeof img.width === 'number' ? img.width : 0;
            const h = typeof img.height === 'number' ? img.height : 0;
            if (w > measuredMaxTexPx) measuredMaxTexPx = w;
            if (h > measuredMaxTexPx) measuredMaxTexPx = h;
          }
        }
      };

      let tvScreenMesh: THREE.Mesh | null = null;
      let chromeMatRef: THREE.MeshStandardMaterial | null = null;
      let walnutMatRef: THREE.MeshStandardMaterial | null = null;
      let stoneBlackMatRef: THREE.MeshStandardMaterial | null = null;
      let fridgeInnerMatRef: THREE.MeshStandardMaterial | null = null;
      let glassClearMatRef: THREE.MeshStandardMaterial | null = null;
      let mirrorMatRef: THREE.MeshStandardMaterial | null = null;
      let ledWarmMatRef: THREE.MeshStandardMaterial | null = null;

      glbSceneRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = false;
        if (obj.name === 'TV_Screen_Dynamic') {
          tvScreenMesh = obj;
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        let isGlassOrEmissive = false;

        for (let i = 0; i < mats.length; i += 1) {
          const mat = mats[i];
          if (!mat) continue;
          const matName = mat.name || '';
          if (mat instanceof THREE.MeshStandardMaterial) {
            if (matName === 'Mat_Chrome') chromeMatRef = mat;
            else if (matName === 'Mat_WalnutWood') walnutMatRef = mat;
            else if (matName === 'Mat_StoneBlack') stoneBlackMatRef = mat;
            else if (matName === 'Mat_FridgeInner') fridgeInnerMatRef = mat;
            else if (matName === 'Mat_GlassClear') glassClearMatRef = mat;
            else if (matName === 'Mat_Mirror') mirrorMatRef = mat;
            else if (matName === 'Mat_LEDWarm') ledWarmMatRef = mat;
          }
          if (
            GLASS_MATERIAL_NAMES.has(matName) ||
            EMISSIVE_MATERIAL_NAMES.has(matName) ||
            matName === 'Mat_BathWater'
          ) {
            isGlassOrEmissive = true;
          }
          if (seenMats.has(mat)) continue;
          seenMats.add(mat);
          ownedMats.push(mat);

          if (mat instanceof THREE.MeshStandardMaterial) {
            registerTex(mat.map);
            registerTex(mat.normalMap);
            registerTex(mat.roughnessMap);
            registerTex(mat.metalnessMap);
            registerTex(mat.emissiveMap);

            // KHR_materials_transmission を完全無効化（WebGL2 全シーン二重パス防止）
            const physMat = mat as THREE.MeshPhysicalMaterial;
            if (typeof physMat.transmission === 'number' && physMat.transmission > 0) {
              physMat.transmission = 0;
              physMat.transmissionMap = null;
              physMat.thickness = 0;
              physMat.ior = 1.5;
              physMat.transparent = true;
              physMat.opacity = Math.min(physMat.opacity, 0.35);
            }

            if (GLASS_MATERIAL_NAMES.has(matName)) {
              mat.transparent = true;
              mat.depthWrite = false;
              mat.side = THREE.DoubleSide;
              mat.roughness =
                matName === 'Mat_GlassFrosted'
                  ? Math.max(0.36, mat.roughness)
                  : Math.max(0.06, mat.roughness);
              mat.envMapIntensity = 1.05;
              mat.polygonOffset = true;
              mat.polygonOffsetFactor = -1;
              mat.polygonOffsetUnits = -1;
              if (matName === 'Mat_GlassClear') {
                mat.opacity = Math.min(mat.opacity, 0.24);
              } else if (matName === 'Mat_GlassRail') {
                mat.opacity = Math.min(mat.opacity, 0.3);
              } else if (matName === 'Mat_GlassFrosted') {
                mat.opacity = Math.min(Math.max(mat.opacity, 0.42), 0.56);
              }
            } else if (matName === 'Mat_BathWater') {
              mat.transparent = true;
              mat.depthWrite = false;
              mat.side = THREE.DoubleSide;
              mat.opacity = 0.72;
              mat.roughness = 0.08;
              mat.metalness = 0.06;
              mat.envMapIntensity = 1.25;
            } else if (matName === 'Mat_Mirror') {
              mat.metalness = 0.92;
              mat.roughness = 0.06;
              mat.envMapIntensity = 1.35;
            } else {
              mat.envMapIntensity = 0.82;
            }

            if (EMISSIVE_MATERIAL_NAMES.has(matName)) {
              const baseIntensity =
                Number.isFinite(mat.emissiveIntensity) && mat.emissiveIntensity > 0
                  ? mat.emissiveIntensity
                  : 1.0;
              if (!trackedEmissiveMatSet.has(mat)) {
                trackedEmissiveMatSet.add(mat);
                trackedEmissives.push({ mat, baseIntensity });
              }
            }

            if (WETTABLE_MATERIAL_NAMES.has(matName)) {
              wettableMats.push(mat);
              options.onWettableMaterialReady?.(mat);
            }

            mat.needsUpdate = true;
          }
        }

        obj.receiveShadow = !isGlassOrEmissive;
      });

      // PHASE 5-HOME4 / 5-HOME5 / 5-HOME6: 原本 v3 GLB は壊さず、置換対象の旧図形ノードを非表示化＋TV・タオル・小物・冷蔵庫庫内品を再整列
      glbSceneRoot.traverse((obj) => {
        if (
          obj.name &&
          (HOME_REPLACED_PRIMITIVE_NODE_NAMES.has(obj.name) ||
            HOME5_REPLACED_PRIMITIVE_NODE_NAMES.has(obj.name) ||
            HOME6_REPLACED_PRIMITIVE_NODE_NAMES.has(obj.name))
        ) {
          obj.visible = false;
        } else if (obj.name === 'TV_Frame' || obj.name === 'TV_Screen_Dynamic') {
          obj.position.y += HOME_TV_REALIGN_DELTA_Y;
          obj.updateMatrixWorld(true);
        } else if (
          obj.name === HOME5_WASH_TOWEL_REALIGN.nodeNames[0] ||
          obj.name === HOME5_WASH_TOWEL_REALIGN.nodeNames[1]
        ) {
          obj.position.x += HOME5_WASH_TOWEL_REALIGN.deltaX;
          obj.position.y += HOME5_WASH_TOWEL_REALIGN.deltaY;
          obj.position.z += HOME5_WASH_TOWEL_REALIGN.deltaZ;
          obj.updateMatrixWorld(true);
        } else if (obj.name && HOME6_KITCHEN_PROP_REALIGN_SET.has(obj.name)) {
          obj.position.x += HOME6_KITCHEN_PROP_REALIGN.deltaX;
          obj.position.y += HOME6_KITCHEN_PROP_REALIGN.deltaY;
          obj.position.z += HOME6_KITCHEN_PROP_REALIGN.deltaZ;
          obj.updateMatrixWorld(true);
        } else if (obj.name && HOME6_FRIDGE_ITEM_REALIGN_SET.has(obj.name)) {
          obj.position.x += HOME6_FRIDGE_ITEM_REALIGN.deltaX;
          obj.position.y += HOME6_FRIDGE_ITEM_REALIGN.deltaY;
          obj.position.z += HOME6_FRIDGE_ITEM_REALIGN.deltaZ;
          obj.updateMatrixWorld(true);
        }
      });

      // TV_Screen_Dynamic へ動的 512x256 テクスチャマテリアルを接続（OFF 初期状態）
      if (tvScreenMesh) {
        tvController.attachToMesh(tvScreenMesh);
      }

      // 結合前 Z-fighting ガード
      preventCoplanarZFighting(root, glbSceneRoot);

      // 階層グループ＆動的ノード取得
      const exteriorGroup = glbSceneRoot.getObjectByName('Home_Exterior') ?? null;
      interior1FGroup = glbSceneRoot.getObjectByName('Home_Interior_1F') ?? null;
      interior2FGroup = glbSceneRoot.getObjectByName('Home_Interior_2F') ?? null;
      entranceDoorGroup = glbSceneRoot.getObjectByName('Door_Entrance_Sliding') ?? null;
      balconyDoorGroup = glbSceneRoot.getObjectByName('Door_Balcony_Sliding') ?? null;
      garageShutterGroup = glbSceneRoot.getObjectByName('Garage_Shutter') ?? null;
      toiletDoorGroup = glbSceneRoot.getObjectByName('Door_Toilet_1F') ?? null;
      washroomDoorGroup = glbSceneRoot.getObjectByName('Door_Washroom_2F') ?? null;
      bathDoorGroup = glbSceneRoot.getObjectByName('Door_Bath_2F') ?? null;
      fridgeDoorGroup = glbSceneRoot.getObjectByName('Door_Fridge_Upper') ?? null;
      genkanShoesGroup = glbSceneRoot.getObjectByName('Genkan_Player_Shoes') ?? null;
      bathWaterGroup = glbSceneRoot.getObjectByName('Bath_Water_Surface') ?? null;

      // 各静的階層グループ内をマテリアル別静的結合（動的制御ノード＋HOME4/HOME5/HOME6置換対象は厳密除外）
      let dcExt = 1; // AO InstancedMesh
      let dc1F = 0;
      let dc2F = 0;
      if (exteriorGroup) {
        exteriorGroup.visible = true;
        dcExt += batchGroupByMaterial(exteriorGroup, ownedGeos, BATCH_EXCLUDE_NAMES);
      }
      if (interior1FGroup) {
        dc1F = batchGroupByMaterial(interior1FGroup, ownedGeos, BATCH_EXCLUDE_NAMES);
        interior1FGroup.visible = interiorsVisible;
      }
      if (interior2FGroup) {
        dc2F = batchGroupByMaterial(interior2FGroup, ownedGeos, BATCH_EXCLUDE_NAMES);
        interior2FGroup.visible = interiorsVisible;
      }

      // PHASE 5-HOME6: 1F アイランドキッチン一体キャビネット＆石天板（2 DC）＋新冷蔵庫庫内ライナー＆ガラス棚（2 DC）
      // 既存 GLB マテリアルを再利用し、追加テクスチャ 0・castShadow = false・Home_Interior_1F 配下で 28m カリング連動
      if (interior1FGroup) {
        homeKuroshioDisplay = buildHomeKuroshioDisplay(
          interior1FGroup,
          maxAnisotropy,
          options.sharedPbr,
        );
        homeKuroshioDisplay.setVisible(kuroshioCompleted);
        const { walnutGeo, stoneGeo } = createHome6KitchenIslandEnclosureGeometries();
        ownedGeos.push(walnutGeo, stoneGeo);

        const foundWalnut = walnutMatRef as THREE.MeshStandardMaterial | null;
        let islandWalnutMat: THREE.MeshStandardMaterial;
        if (foundWalnut) {
          islandWalnutMat = foundWalnut;
        } else {
          // quality-guard-ignore: 既存GLB未取得時フォールバック材（通常は共有GLBマテリアル流用）
          islandWalnutMat = new THREE.MeshStandardMaterial({
            color: 0x3b2a1e,
            roughness: 0.56,
            metalness: 0.04,
            envMapIntensity: 0.82,
          });
          ownedMats.push(islandWalnutMat);
        }

        const foundStone = stoneBlackMatRef as THREE.MeshStandardMaterial | null;
        let islandStoneMat: THREE.MeshStandardMaterial;
        if (foundStone) {
          islandStoneMat = foundStone;
        } else {
          // quality-guard-ignore: 既存GLB未取得時フォールバック材（通常は共有GLBマテリアル流用）
          islandStoneMat = new THREE.MeshStandardMaterial({
            color: 0x1f242c,
            roughness: 0.24,
            metalness: 0.08,
            envMapIntensity: 0.9,
          });
          ownedMats.push(islandStoneMat);
        }

        const islandWalnutMesh = new THREE.Mesh(walnutGeo, islandWalnutMat);
        islandWalnutMesh.name = 'Home6_KitchenIslandWalnut';
        islandWalnutMesh.castShadow = false;
        islandWalnutMesh.receiveShadow = true;
        islandWalnutMesh.frustumCulled = true;
        interior1FGroup.add(islandWalnutMesh);

        const islandStoneMesh = new THREE.Mesh(stoneGeo, islandStoneMat);
        islandStoneMesh.name = 'Home6_KitchenIslandStoneTop';
        islandStoneMesh.castShadow = false;
        islandStoneMesh.receiveShadow = true;
        islandStoneMesh.frustumCulled = true;
        interior1FGroup.add(islandStoneMesh);

        const { linerGeo, shelfGeo } = createHome6FridgeInteriorGeometries();
        ownedGeos.push(linerGeo, shelfGeo);

        const foundInner = fridgeInnerMatRef as THREE.MeshStandardMaterial | null;
        let linerMat: THREE.MeshStandardMaterial;
        if (foundInner) {
          linerMat = foundInner;
        } else {
          // quality-guard-ignore: 冷蔵庫庫内樹脂ライナー（既存GLBフォールバック）
          linerMat = new THREE.MeshStandardMaterial({
            color: 0xf1f5f9,
            roughness: 0.32,
            metalness: 0.04,
            envMapIntensity: 0.85,
          });
          ownedMats.push(linerMat);
        }

        const foundGlass = glassClearMatRef as THREE.MeshStandardMaterial | null;
        let shelfMat: THREE.MeshStandardMaterial;
        if (foundGlass) {
          shelfMat = foundGlass;
        } else {
          shelfMat = new THREE.MeshStandardMaterial({
            color: 0xdbeafe,
            roughness: 0.08,
            metalness: 0.05,
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
            envMapIntensity: 1.05,
          });
          ownedMats.push(shelfMat);
        }

        const fridgeLinerMesh = new THREE.Mesh(linerGeo, linerMat);
        fridgeLinerMesh.name = 'Home6_FridgeInteriorLiner';
        fridgeLinerMesh.castShadow = false;
        fridgeLinerMesh.receiveShadow = true;
        fridgeLinerMesh.frustumCulled = true;
        interior1FGroup.add(fridgeLinerMesh);

        const fridgeShelfMesh = new THREE.Mesh(shelfGeo, shelfMat);
        fridgeShelfMesh.name = 'Home6_FridgeInteriorShelves';
        fridgeShelfMesh.castShadow = false;
        fridgeShelfMesh.receiveShadow = false;
        fridgeShelfMesh.frustumCulled = true;
        interior1FGroup.add(fridgeShelfMesh);

        dc1F += 4;
      }

      // PHASE 5-HOME5: 2F ダブルボウル洗面台用のクロームグースネック水栓（1 DC 統合・28m内装カリング連動）
      if (interior2FGroup) {
        const faucetGeo = createDualVanityGooseneckFaucetGeometry();
        ownedGeos.push(faucetGeo);
        const foundChrome = chromeMatRef as THREE.MeshStandardMaterial | null;
        let faucetMat: THREE.MeshStandardMaterial;
        if (foundChrome) {
          faucetMat = foundChrome;
        } else {
          // quality-guard-ignore: キッチン蛇口金属フォールバック（通常は共有GLBマテリアル流用）
          faucetMat = new THREE.MeshStandardMaterial({
            color: 0xe2e8f0,
            metalness: 0.92,
            roughness: 0.14,
            envMapIntensity: 1.2,
          });
          ownedMats.push(faucetMat);
        }
        const faucetMesh = new THREE.Mesh(faucetGeo, faucetMat);
        faucetMesh.name = 'Home5_VanityChromeFaucets';
        faucetMesh.castShadow = false;
        faucetMesh.receiveShadow = true;
        faucetMesh.frustumCulled = true;
        interior2FGroup.add(faucetMesh);
        dc2F += 1;

        // HOME-12: 2F 主寝室南壁 ホテルライク和モダンクローゼット（28m内装距離カリング連動・追加テクスチャ0・castShadow=false）
        const closetGeos = createHome12ClosetGeometries();
        ownedGeos.push(
          closetGeos.carcassGeo,
          closetGeos.rightDoorWalnutGeo,
          closetGeos.rightDoorChromeGeo,
          closetGeos.mirrorGeo,
          closetGeos.chromeGeo,
          closetGeos.ledGeo,
          closetGeos.garmentsGeo,
        );

        const foundWalnut2F = walnutMatRef as THREE.MeshStandardMaterial | null;
        let closetWalnutMat: THREE.MeshStandardMaterial;
        if (foundWalnut2F) {
          closetWalnutMat = foundWalnut2F;
        } else {
          // quality-guard-ignore: クローゼット木目フォールバック（通常は共有GLBマテリアル流用）
          closetWalnutMat = new THREE.MeshStandardMaterial({
            color: 0x3b2a1e,
            roughness: 0.56,
            metalness: 0.04,
            envMapIntensity: 0.82,
          });
          ownedMats.push(closetWalnutMat);
        }

        const foundMirror = mirrorMatRef as THREE.MeshStandardMaterial | null;
        let closetMirrorMat: THREE.MeshStandardMaterial;
        if (foundMirror) {
          closetMirrorMat = foundMirror;
        } else {
          // quality-guard-ignore: クローゼット鏡面金属フォールバック
          closetMirrorMat = new THREE.MeshStandardMaterial({
            color: 0xd8e2ec,
            metalness: 0.92,
            roughness: 0.06,
            envMapIntensity: 1.35,
          });
          ownedMats.push(closetMirrorMat);
        }

        const foundLed = ledWarmMatRef as THREE.MeshStandardMaterial | null;
        let closetLedMat: THREE.MeshStandardMaterial;
        if (foundLed) {
          closetLedMat = foundLed;
        } else {
          closetLedMat = new THREE.MeshStandardMaterial({
            color: 0xfff5db,
            emissive: 0xffd28a,
            emissiveIntensity: 1.15,
            roughness: 0.3,
          });
          ownedMats.push(closetLedMat);
          trackedEmissiveMatSet.add(closetLedMat);
          trackedEmissives.push({ mat: closetLedMat, baseIntensity: 1.15 });
        }

        // quality-guard-ignore: クローゼット内部ハンガー小物フォールバック
          const closetGarmentMat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.84,
          metalness: 0.02,
          envMapIntensity: 0.72,
        });
        ownedMats.push(closetGarmentMat);

        const closetGroup = new THREE.Group();
        closetGroup.name = 'Home12_ClosetWardrobe';

        const carcassMesh = new THREE.Mesh(closetGeos.carcassGeo, closetWalnutMat);
        carcassMesh.name = 'Home12_ClosetCarcass';
        carcassMesh.castShadow = false;
        carcassMesh.receiveShadow = true;
        carcassMesh.frustumCulled = true;
        closetGroup.add(carcassMesh);

        const mirrorMesh = new THREE.Mesh(closetGeos.mirrorGeo, closetMirrorMat);
        mirrorMesh.name = 'Home12_ClosetMirror';
        mirrorMesh.castShadow = false;
        mirrorMesh.receiveShadow = false;
        mirrorMesh.frustumCulled = true;
        closetGroup.add(mirrorMesh);

        const chromeMesh = new THREE.Mesh(closetGeos.chromeGeo, faucetMat);
        chromeMesh.name = 'Home12_ClosetHardware';
        chromeMesh.castShadow = false;
        chromeMesh.receiveShadow = true;
        chromeMesh.frustumCulled = true;
        closetGroup.add(chromeMesh);

        const ledMesh = new THREE.Mesh(closetGeos.ledGeo, closetLedMat);
        ledMesh.name = 'Home12_ClosetInteriorLED';
        ledMesh.castShadow = false;
        ledMesh.receiveShadow = false;
        ledMesh.frustumCulled = true;
        closetGroup.add(ledMesh);

        const garmentsMesh = new THREE.Mesh(closetGeos.garmentsGeo, closetGarmentMat);
        garmentsMesh.name = 'Home12_ClosetHangingGarments';
        garmentsMesh.castShadow = false;
        garmentsMesh.receiveShadow = true;
        garmentsMesh.frustumCulled = true;
        closetGroup.add(garmentsMesh);

        const rightDoorGrp = new THREE.Group();
        rightDoorGrp.name = 'Home12_ClosetRightDoor';
        rightDoorGrp.position.x = HOME_CLOSET_SPEC.rightDoorSlideX * closetDoorOpen01;

        const rightDoorWoodMesh = new THREE.Mesh(
          closetGeos.rightDoorWalnutGeo,
          closetWalnutMat,
        );
        rightDoorWoodMesh.name = 'Home12_ClosetRightDoorPanel';
        rightDoorWoodMesh.castShadow = false;
        rightDoorWoodMesh.receiveShadow = true;
        rightDoorWoodMesh.frustumCulled = true;
        rightDoorGrp.add(rightDoorWoodMesh);

        const rightDoorChromeMesh = new THREE.Mesh(
          closetGeos.rightDoorChromeGeo,
          faucetMat,
        );
        rightDoorChromeMesh.name = 'Home12_ClosetRightDoorHandle';
        rightDoorChromeMesh.castShadow = false;
        rightDoorChromeMesh.receiveShadow = true;
        rightDoorChromeMesh.frustumCulled = true;
        rightDoorGrp.add(rightDoorChromeMesh);

        closetGroup.add(rightDoorGrp);
        closetRightDoorGroup = rightDoorGrp;
        interior2FGroup.add(closetGroup);
        dc2F += 7;
      }

      // スライド扉・ガレージシャッターは自身のグループ内のみ結合して独立スライド／ロールアップ維持
      const emptyExclude = new Set<string>();
      if (entranceDoorGroup) {
        entDoorBaseX = entranceDoorGroup.position.x;
        dcExt += batchGroupByMaterial(entranceDoorGroup, ownedGeos, emptyExclude);
        entranceDoorGroup.position.x = entDoorBaseX + ENTRANCE_DOOR_SLIDE_X * doorOpen01;
      }
      if (balconyDoorGroup) {
        balDoorBaseX = balconyDoorGroup.position.x;
        dcExt += batchGroupByMaterial(balconyDoorGroup, ownedGeos, emptyExclude);
        balconyDoorGroup.position.x = balDoorBaseX + BALCONY_DOOR_SLIDE_X * balconyDoorOpen01;
      }
      if (garageShutterGroup) {
        shutterBaseY = garageShutterGroup.position.y;
        dcExt += batchGroupByMaterial(garageShutterGroup, ownedGeos, emptyExclude);
        const sy = Math.max(0.05, 1 - shutterOpen01 * 0.95);
        garageShutterGroup.scale.y = sy;
        garageShutterGroup.position.y = shutterBaseY + SHUTTER_TOP_LOCAL_Y * (1 - sy);
      }

      // ヒンジ開閉ドア・冷蔵庫・靴・浴槽水面は独立制御のまま初期値キャッシュ
      if (toiletDoorGroup) {
        toiletDoorBaseRotY = toiletDoorGroup.rotation.y;
        toiletDoorGroup.visible = interiorsVisible;
        toiletDoorGroup.traverse((c) => {
          if (c instanceof THREE.Mesh) dc1F += 1;
        });
      }
      if (washroomDoorGroup) {
        washroomDoorBaseRotY = washroomDoorGroup.rotation.y;
        washroomDoorGroup.visible = interiorsVisible;
        washroomDoorGroup.traverse((c) => {
          if (c instanceof THREE.Mesh) dc2F += 1;
        });
      }
      if (bathDoorGroup) {
        bathDoorBaseRotY = bathDoorGroup.rotation.y;
        bathDoorGroup.visible = interiorsVisible;
        bathDoorGroup.traverse((c) => {
          if (c instanceof THREE.Mesh) dc2F += 1;
        });
      }
      if (fridgeDoorGroup) {
        // PHASE 5-HOME6: 旧 Door_Fridge_Upper は原本非破壊のまま非表示化し、新両開きステンレス冷蔵庫のヒンジ扉へ切替
        fridgeDoorBaseRotY = fridgeDoorGroup.rotation.y;
        fridgeDoorGroup.visible = false;
      }
      if (genkanShoesGroup) {
        genkanShoesGroup.visible = interiorsVisible && shoesOff;
      }
      if (bathWaterGroup) {
        // PHASE 5-HOME5: 独立型オーバルバスタブの内寸楕円に合わせて Bath_Water_Surface を 0 DC 同期
        // （Bath_Water_Mesh 自体の旧オフセット [7.19, 3.91, -5.53] をゼロ化してグループ中心で正確に拡縮）
        const ovalWaterGeo = new THREE.CircleGeometry(1, 32);
        ovalWaterGeo.rotateX(-Math.PI * 0.5);
        ovalWaterGeo.scale(
          HOME5_BATH_WATER_SYNC.fullRadiusX,
          1,
          HOME5_BATH_WATER_SYNC.fullRadiusZ,
        );
        ownedGeos.push(ovalWaterGeo);
        bathWaterGroup.traverse((c) => {
          if (c instanceof THREE.Mesh) {
            c.geometry?.dispose();
            c.geometry = ovalWaterGeo;
            c.position.set(0, 0, 0);
            c.rotation.set(0, 0, 0);
            c.scale.set(1, 1, 1);
            c.castShadow = false;
            c.receiveShadow = false;
          }
        });
        bathWaterGroup.position.set(
          HOME5_BATH_WATER_SYNC.centerX,
          HOME5_BATH_WATER_SYNC.fullY,
          HOME5_BATH_WATER_SYNC.centerZ,
        );
        bathWaterBaseY = HOME5_BATH_WATER_SYNC.fullY;
        const initRadScale =
          HOME5_BATH_WATER_SYNC.emptyRadialScale +
          (1 - HOME5_BATH_WATER_SYNC.emptyRadialScale) * bathWaterFill01;
        bathWaterGroup.scale.set(initRadScale, 1, initRadScale);
        bathWaterGroup.visible = interiorsVisible && bathWaterFill01 > 0.02;
      }

      applyNightFactorToEmissives(currentNightFactor);

      stats.drawCallsExterior = dcExt;
      stats.drawCallsInterior1F = dc1F;
      stats.drawCallsInterior2F = dc2F;
      stats.drawCallsTotalNear = dcExt + dc1F + dc2F;
      stats.maxTexturePx = measuredMaxTexPx > 0 ? measuredMaxTexPx : 1024;
      stats.loaded = true;

      // PHASE 5-HOME4: 共通家具ライブラリ（Poly Haven CC0 5種）を共有キャッシュ経由で配置
      // すべて Home_Interior_1F / Home_Interior_2F 配下へ格納し、28m 内装距離カリングへ自動追従
      const target1F = interior1FGroup;
      const target2F = interior2FGroup;
      void Promise.all(
        FURNITURE_ASSET_IDS.map((assetId) => loadFurnitureTemplate(assetId, aniso)),
      ).then((templates) => {
        if (isDisposed) return;
        const tplMap = new Map<FurnitureAssetId, FurnitureTemplate>();
        for (let i = 0; i < FURNITURE_ASSET_IDS.length; i += 1) {
          const tpl = templates[i];
          if (tpl) {
            tplMap.set(FURNITURE_ASSET_IDS[i], tpl);
            if (tpl.maxTexturePx > stats.maxTexturePx) {
              stats.maxTexturePx = tpl.maxTexturePx;
            }
          }
        }

        let addedDc1F = 0;
        let addedDc2F = 0;
        for (let i = 0; i < HOME_CC0_FURNITURE_PLACEMENTS.length; i += 1) {
          const spec = HOME_CC0_FURNITURE_PLACEMENTS[i];
          const tpl = tplMap.get(spec.assetId);
          if (!tpl) continue;
          const parentTarget =
            spec.parentGroup === 'Home_Interior_1F' ? target1F : target2F;
          if (!parentTarget) continue;

          const instance = instantiateSharedFurniture(tpl, spec);
          parentTarget.add(instance);
          home4FurnitureGroups.push(instance);

          for (let j = 0; j < tpl.emissiveMaterials.length; j += 1) {
            const em = tpl.emissiveMaterials[j];
            if (!trackedEmissiveMatSet.has(em.mat)) {
              trackedEmissiveMatSet.add(em.mat);
              trackedEmissives.push({
                mat: em.mat,
                baseIntensity: em.baseIntensity,
              });
            }
          }

          if (spec.parentGroup === 'Home_Interior_1F') {
            addedDc1F += tpl.meshCount;
          } else {
            addedDc2F += tpl.meshCount;
          }
        }

        applyNightFactorToEmissives(currentNightFactor);
        stats.drawCallsInterior1F += addedDc1F;
        stats.drawCallsInterior2F += addedDc2F;
        stats.drawCallsTotalNear =
          stats.drawCallsExterior + stats.drawCallsInterior1F + stats.drawCallsInterior2F;
      });

      // PHASE 5-HOME5 / 5-HOME6: 共通住宅設備・家電ライブラリ（10種11箇所、1F/2Fエアコン共有クローン）を配置
      // すべて Home_Interior_1F / Home_Interior_2F 配下へ格納し、28m 内装距離カリングへ自動追従
      void Promise.all(
        HOME_FIXTURE_ASSET_IDS.map((assetId) => loadHomeFixtureTemplate(assetId, aniso)),
      ).then((templates) => {
        if (isDisposed) return;
        const tplMap = new Map<HomeFixtureAssetId, HomeFixtureTemplate>();
        for (let i = 0; i < HOME_FIXTURE_ASSET_IDS.length; i += 1) {
          const tpl = templates[i];
          if (tpl) {
            tplMap.set(HOME_FIXTURE_ASSET_IDS[i], tpl);
            if (tpl.maxTexturePx > stats.maxTexturePx) {
              stats.maxTexturePx = tpl.maxTexturePx;
            }
          }
        }

        let addedDc1F = 0;
        let addedDc2F = 0;
        for (let i = 0; i < HOME_ALL_FIXTURE_PLACEMENTS.length; i += 1) {
          const spec = HOME_ALL_FIXTURE_PLACEMENTS[i];
          const tpl = tplMap.get(spec.assetId);
          if (!tpl) continue;
          const parentTarget =
            spec.parentGroup === 'Home_Interior_1F' ? target1F : target2F;
          if (!parentTarget) continue;

          const instance = instantiateSharedHomeFixture(tpl, spec);
          parentTarget.add(instance);
          home5FixtureGroups.push(instance);

          // PHASE 5-HOME6: 新両開きステンレス冷蔵庫の左右扉ピボットを既存開閉ギミックへ接続
          if (spec.id === 'home6_1f_fridge') {
            fridgeRightDoorPivot =
              instance.getObjectByName(HOME6_FRIDGE_SYNC.rightDoorPivotName) ?? null;
            fridgeLeftDoorPivot =
              instance.getObjectByName(HOME6_FRIDGE_SYNC.leftDoorPivotName) ?? null;
            if (fridgeRightDoorPivot) {
              fridgeRightDoorPivot.rotation.y =
                HOME6_FRIDGE_SYNC.rightDoorOpenRad * fridgeDoorOpen01;
            }
            if (fridgeLeftDoorPivot) {
              fridgeLeftDoorPivot.rotation.y =
                HOME6_FRIDGE_SYNC.leftDoorOpenRad * fridgeDoorOpen01;
            }
          }

          if (spec.parentGroup === 'Home_Interior_1F') {
            addedDc1F += tpl.meshCount;
          } else {
            addedDc2F += tpl.meshCount;
          }
        }

        stats.drawCallsInterior1F += addedDc1F;
        stats.drawCallsInterior2F += addedDc2F;
        stats.drawCallsTotalNear =
          stats.drawCallsExterior + stats.drawCallsInterior1F + stats.drawCallsInterior2F;
      });
    },
    undefined,
    (err) => {
      console.warn('[PHASE 5-HOME3] Failed to load player_home_luxury_v3.glb:', err);
    },
  );

  return {
    group: root,
    update: (
      dt,
      playerX,
      playerY,
      playerZ,
      isOnFoot,
      actorX,
      actorZ,
      cameraX,
      cameraZ,
      canOpenGarageShutter,
      tvLiveCtx,
      out,
    ) => {
      const clampedDt = Math.min(dt, 0.05);
      gimmickAnimTime += clampedDt;
      if (shoesToastCooldownSec > 0) {
        shoesToastCooldownSec = Math.max(0, shoesToastCooldownSec - clampedDt);
      }

      const insideHome = isPositionInsideHomeInterior(playerX, playerZ);
      const isOnSecondFloor = playerY >= SW_Y + 2.3;
      const insideGarage =
        isPositionInsideGarageInterior(actorX, actorZ) &&
        (!isOnFoot || playerY < SW_Y + 2.8);

      // 1. 内装距離カリング（自宅中心から 28m 以内のみ内装・室内扉・生活ギミックを表示・更新）
      const actorHomeDx = actorX - HOME_CENTER_WORLD_X;
      const actorHomeDz = actorZ - HOME_CENTER_WORLD_Z;
      const actorDistSq = actorHomeDx * actorHomeDx + actorHomeDz * actorHomeDz;
      const camHomeDx = cameraX - HOME_CENTER_WORLD_X;
      const camHomeDz = cameraZ - HOME_CENTER_WORLD_Z;
      const camDistSq = camHomeDx * camHomeDx + camHomeDz * camHomeDz;
      const minDistSq = actorDistSq < camDistSq ? actorDistSq : camDistSq;

      if (interiorsVisible) {
        if (minDistSq > INTERIOR_HIDE_DIST_SQ) {
          interiorsVisible = false;
          // 自宅から離れたら冷蔵庫を静かに閉じておく
          fridgeOpen = false;
        }
      } else if (minDistSq <= INTERIOR_SHOW_DIST_SQ) {
        interiorsVisible = true;
      }

      if (interior1FGroup && interior1FGroup.visible !== interiorsVisible) {
        interior1FGroup.visible = interiorsVisible;
      }
      if (interior2FGroup && interior2FGroup.visible !== interiorsVisible) {
        interior2FGroup.visible = interiorsVisible;
      }
      if (toiletDoorGroup && toiletDoorGroup.visible !== interiorsVisible) {
        toiletDoorGroup.visible = interiorsVisible;
      }
      if (washroomDoorGroup && washroomDoorGroup.visible !== interiorsVisible) {
        washroomDoorGroup.visible = interiorsVisible;
      }
      if (bathDoorGroup && bathDoorGroup.visible !== interiorsVisible) {
        bathDoorGroup.visible = interiorsVisible;
      }
      if (fridgeDoorGroup && fridgeDoorGroup.visible) {
        fridgeDoorGroup.visible = false;
      }

      interiorLight1F.visible = interiorsVisible;
      interiorLight2F.visible = interiorsVisible;
      if (interiorsVisible) {
        interiorLight1F.intensity = 0.65 + currentNightFactor * 1.45;
        interiorLight2F.intensity = 0.55 + currentNightFactor * 1.25;
      }

      // 2. 日本式「玄関で靴を脱ぐ」自動判定（レイキャスト 0）
      const nextShoesOff = evaluateHomeShoesOff(
        playerX,
        playerY,
        playerZ,
        isOnFoot,
        shoesOff,
      );
      let shoesTransition: 'none' | 'took_off' | 'put_on' = 'none';
      if (!shoesInitialized) {
        shoesOff = nextShoesOff;
        shoesInitialized = true;
      } else if (nextShoesOff !== shoesOff) {
        shoesOff = nextShoesOff;
        if (shoesToastCooldownSec <= 0 && interiorsVisible) {
          shoesTransition = shoesOff ? 'took_off' : 'put_on';
          shoesToastCooldownSec = 2.0;
        }
      }
      if (genkanShoesGroup) {
        genkanShoesGroup.visible = interiorsVisible && shoesOff;
      }

      // 3. 玄関引戸＆2Fバルコニー引戸（徒歩接近自動スライド開閉＆OBB解除）
      const doorAlpha = 1 - Math.exp(-7.5 * clampedDt);

      const doorDx = playerX - PLAYER_HOME_METRICS.frontDoorCenter.x;
      const doorDz = playerZ - PLAYER_HOME_METRICS.frontDoorCenter.z;
      const nearFrontDoor =
        isOnFoot &&
        playerY < SW_Y + 2.1 &&
        doorDx * doorDx + doorDz * doorDz <= 2.6 * 2.6;
      const doorTarget = nearFrontDoor ? 1 : 0;
      doorOpen01 += (doorTarget - doorOpen01) * doorAlpha;
      if (Math.abs(doorOpen01 - doorTarget) < 0.004) doorOpen01 = doorTarget;
      if (entranceDoorGroup) {
        entranceDoorGroup.position.x =
          entDoorBaseX + ENTRANCE_DOOR_SLIDE_X * doorOpen01;
      }
      setDynamicDoorCollider(entDoorCol, doorOpen01 < 0.55);

      const balDx = playerX - PLAYER_HOME_METRICS.balconyDoorCenter.x;
      const balDz = playerZ - PLAYER_HOME_METRICS.balconyDoorCenter.z;
      const nearBalconyDoor =
        isOnFoot &&
        playerY >= SW_Y + 2.4 &&
        balDx * balDx + balDz * balDz <= 2.6 * 2.6;
      const balTarget = nearBalconyDoor ? 1 : 0;
      balconyDoorOpen01 += (balTarget - balconyDoorOpen01) * doorAlpha;
      if (Math.abs(balconyDoorOpen01 - balTarget) < 0.004) {
        balconyDoorOpen01 = balTarget;
      }
      if (balconyDoorGroup) {
        balconyDoorGroup.position.x =
          balDoorBaseX + BALCONY_DOOR_SLIDE_X * balconyDoorOpen01;
      }
      setDynamicDoorCollider(balDoorCol, balconyDoorOpen01 < 0.55);

      // 3b. PHASE 5-HOME3: 室内ヒンジ扉3枚（1Fトイレ・2F洗面所・2F浴室）徒歩接近自動開閉＆OBB解除
      const hingeAlpha = 1 - Math.exp(-8.2 * clampedDt);

      const tdDx = playerX - toiletDoorAnchor.x;
      const tdDz = playerZ - toiletDoorAnchor.z;
      const nearToiletDoor =
        interiorsVisible &&
        isOnFoot &&
        Math.abs(playerY - toiletDoorAnchor.y) <= 1.2 &&
        tdDx * tdDx + tdDz * tdDz <= 1.85 * 1.85;
      const tdTarget = nearToiletDoor ? 1 : 0;
      toiletDoorOpen01 += (tdTarget - toiletDoorOpen01) * hingeAlpha;
      if (Math.abs(toiletDoorOpen01 - tdTarget) < 0.004) toiletDoorOpen01 = tdTarget;
      if (toiletDoorGroup) {
        toiletDoorGroup.rotation.y =
          toiletDoorBaseRotY + TOILET_DOOR_OPEN_RAD * toiletDoorOpen01;
      }
      setDynamicDoorCollider(toiletDoorCol, toiletDoorOpen01 < 0.45);

      const wdDx = playerX - washroomDoorAnchor.x;
      const wdDz = playerZ - washroomDoorAnchor.z;
      const nearWashroomDoor =
        interiorsVisible &&
        isOnFoot &&
        Math.abs(playerY - washroomDoorAnchor.y) <= 1.2 &&
        wdDx * wdDx + wdDz * wdDz <= 1.85 * 1.85;
      const wdTarget = nearWashroomDoor ? 1 : 0;
      washroomDoorOpen01 += (wdTarget - washroomDoorOpen01) * hingeAlpha;
      if (Math.abs(washroomDoorOpen01 - wdTarget) < 0.004) {
        washroomDoorOpen01 = wdTarget;
      }
      if (washroomDoorGroup) {
        washroomDoorGroup.rotation.y =
          washroomDoorBaseRotY + WASHROOM_DOOR_OPEN_RAD * washroomDoorOpen01;
      }
      setDynamicDoorCollider(washroomDoorCol, washroomDoorOpen01 < 0.45);

      const bdDx = playerX - bathDoorAnchor.x;
      const bdDz = playerZ - bathDoorAnchor.z;
      const nearBathDoor =
        interiorsVisible &&
        isOnFoot &&
        Math.abs(playerY - bathDoorAnchor.y) <= 1.2 &&
        bdDx * bdDx + bdDz * bdDz <= 1.85 * 1.85;
      const bdTarget = nearBathDoor ? 1 : 0;
      bathDoorOpen01 += (bdTarget - bathDoorOpen01) * hingeAlpha;
      if (Math.abs(bathDoorOpen01 - bdTarget) < 0.004) bathDoorOpen01 = bdTarget;
      if (bathDoorGroup) {
        bathDoorGroup.rotation.y =
          bathDoorBaseRotY + BATH_DOOR_OPEN_RAD * bathDoorOpen01;
      }
      setDynamicDoorCollider(bathDoorCol, bathDoorOpen01 < 0.45);

      // 冷蔵庫扉の滑らかな開閉アニメ（10m以遠に離れたら自動で閉める）
      if (fridgeOpen) {
        const fDistSq =
          (playerX - fridgeAnchor.x) * (playerX - fridgeAnchor.x) +
          (playerZ - fridgeAnchor.z) * (playerZ - fridgeAnchor.z);
        if (fDistSq > 10.0 * 10.0 || playerY > SW_Y + 2.4) {
          fridgeOpen = false;
        }
      }
      const fridgeTarget = fridgeOpen ? 1 : 0;
      fridgeDoorOpen01 += (fridgeTarget - fridgeDoorOpen01) * hingeAlpha;
      if (Math.abs(fridgeDoorOpen01 - fridgeTarget) < 0.004) {
        fridgeDoorOpen01 = fridgeTarget;
      }
      if (fridgeRightDoorPivot) {
        fridgeRightDoorPivot.rotation.y =
          HOME6_FRIDGE_SYNC.rightDoorOpenRad * fridgeDoorOpen01;
      }
      if (fridgeLeftDoorPivot) {
        fridgeLeftDoorPivot.rotation.y =
          HOME6_FRIDGE_SYNC.leftDoorOpenRad * fridgeDoorOpen01;
      }
      if (fridgeDoorGroup) {
        fridgeDoorGroup.rotation.y =
          fridgeDoorBaseRotY + FRIDGE_DOOR_OPEN_RAD * fridgeDoorOpen01;
      }

      // HOME-12: 2F クローゼット右引戸の接近・着替えプレビュー連動スライド開閉
      const cdDx = playerX - closetAnchor.x;
      const cdDz = playerZ - closetAnchor.z;
      const nearClosetDoor =
        interiorsVisible &&
        isOnFoot &&
        Math.abs(playerY - closetAnchor.y) <= 1.2 &&
        cdDx * cdDx + cdDz * cdDz <= 1.8 * 1.8;
      const closetDoorTarget = closetModalOpen || nearClosetDoor ? 1 : 0;
      closetDoorOpen01 += (closetDoorTarget - closetDoorOpen01) * doorAlpha;
      if (Math.abs(closetDoorOpen01 - closetDoorTarget) < 0.004) {
        closetDoorOpen01 = closetDoorTarget;
      }
      if (closetRightDoorGroup) {
        closetRightDoorGroup.position.x =
          HOME_CLOSET_SPEC.rightDoorSlideX * closetDoorOpen01;
      }

      // 4. ガレージシャッター（Garage_Shutter）の自動ロールアップ開閉（大型車ガード維持）
      const shutterDx = actorX - (LOT_ORIGIN_X - 7.1);
      const shutterDz = actorZ - (LOT_ORIGIN_Z + 3.89);
      const inGarageOrApron =
        canOpenGarageShutter &&
        (!isOnFoot || playerY < SW_Y + 2.4) &&
        (insideGarage ||
          (Math.abs(shutterDx) <= 3.6 && shutterDz >= -9.0 && shutterDz <= 5.2));
      const shutterTarget = inGarageOrApron ? 1 : 0;
      const shutterAlpha = 1 - Math.exp(-4.8 * clampedDt);
      shutterOpen01 += (shutterTarget - shutterOpen01) * shutterAlpha;
      if (Math.abs(shutterOpen01 - shutterTarget) < 0.004) {
        shutterOpen01 = shutterTarget;
      }
      if (garageShutterGroup) {
        const sy = Math.max(0.05, 1 - shutterOpen01 * 0.95);
        garageShutterGroup.scale.y = sy;
        garageShutterGroup.position.y = shutterBaseY + SHUTTER_TOP_LOCAL_Y * (1 - sy);
      }
      setDynamicDoorCollider(shutterCol, shutterOpen01 < 0.68);

      // 5. 生活ギミック映像・流水・湯気・常設オーディオレベル更新（28m以遠は完全停止・0負荷）
      tvController.update(clampedDt, interiorsVisible, tvLiveCtx);

      const showKitchenWater = interiorsVisible && kitchenFaucetOn;
      kitchenStreamMesh.visible = showKitchenWater;
      kitchenRippleMesh.visible = showKitchenWater;
      if (showKitchenWater) {
        const pulse = 1 + Math.sin(gimmickAnimTime * 19.0) * 0.08;
        kitchenStreamMesh.scale.set(pulse, 1, 2 - pulse);
        const rPhase = (gimmickAnimTime * 1.9) % 1;
        kitchenRippleMesh.scale.setScalar(0.65 + rPhase * 0.65);
      }

      const showVanityWater = interiorsVisible && vanityFaucetOn;
      vanityStreamMesh.visible = showVanityWater;
      vanityRippleMesh.visible = showVanityWater;
      if (showVanityWater) {
        const pulse = 1 + Math.sin(gimmickAnimTime * 21.0 + 1.1) * 0.08;
        vanityStreamMesh.scale.set(pulse, 1, 2 - pulse);
        const rPhase = (gimmickAnimTime * 2.1 + 0.4) % 1;
        vanityRippleMesh.scale.setScalar(0.5 + rPhase * 0.52);
      }

      const bathFillTarget = bathOn ? 1 : 0;
      const bathFillRate = bathOn ? 1.45 : 2.2;
      bathWaterFill01 +=
        (bathFillTarget - bathWaterFill01) * (1 - Math.exp(-bathFillRate * clampedDt));
      if (Math.abs(bathWaterFill01 - bathFillTarget) < 0.005) {
        bathWaterFill01 = bathFillTarget;
      }

      const showBathWater = interiorsVisible && bathWaterFill01 > 0.02;
      if (bathWaterGroup) {
        bathWaterGroup.visible = showBathWater;
        if (showBathWater) {
          const gentleBob = Math.sin(gimmickAnimTime * 2.2) * 0.004;
          bathWaterGroup.position.y =
            bathWaterBaseY -
            (1 - bathWaterFill01) * HOME5_BATH_WATER_SYNC.fillDropY +
            gentleBob;
          const bathRadialScale =
            HOME5_BATH_WATER_SYNC.emptyRadialScale +
            (1 - HOME5_BATH_WATER_SYNC.emptyRadialScale) * bathWaterFill01;
          bathWaterGroup.scale.set(bathRadialScale, 1, bathRadialScale);
        }
      }

      const showShower =
        interiorsVisible &&
        (bathOn || (showerSeqActive && showerSeqIntensity01 > 0.02));
      const showerFxScale = showerSeqActive
        ? Math.max(bathOn ? 1 : 0, showerSeqIntensity01)
        : 1;
      showerCurtainMesh.visible = showShower;
      showerFloorRippleMesh.visible = showShower;
      if (showShower) {
        showerMat.opacity = 0.62 * showerFxScale;
        showerTex.offset.y = (gimmickAnimTime * 2.4) % 1;
        const sPulse = 0.94 + Math.sin(gimmickAnimTime * 14.0) * 0.06;
        showerCurtainMesh.scale.set(sPulse, 1, sPulse);
        const rPhase = (gimmickAnimTime * 2.3) % 1;
        showerFloorRippleMesh.scale.setScalar(0.72 + rPhase * 0.48);
      }

      // HOME-07B: シャワー入浴演出中の 48粒水滴＋24粒湯気パーティクル（ゼロアロケーション）
      const showSeqParticles =
        interiorsVisible && showerSeqActive && showerSeqIntensity01 > 0.02;
      showerDropPoints.visible = showSeqParticles;
      showerSteamPoints.visible = showSeqParticles;
      if (showSeqParticles) {
        const headX = HOME_SHOWER_SPEC.rainHeadLocal.x;
        const headY = HOME_SHOWER_SPEC.rainHeadLocal.y;
        const headZ = HOME_SHOWER_SPEC.rainHeadLocal.z;
        const dropSpan = headY - HOME_SHOWER_SPEC.floorYLocal;
        for (let i = 0; i < SHOWER_DROP_COUNT; i += 1) {
          const p = (showerDropPhases[i] + gimmickAnimTime * 1.95) % 1;
          const r = showerDropRadii[i] * (0.35 + p * 0.85);
          const ang = showerDropAngles[i];
          const o = i * 3;
          showerDropPos[o] = headX + Math.cos(ang) * r;
          showerDropPos[o + 1] = headY - p * dropSpan;
          showerDropPos[o + 2] = headZ + Math.sin(ang) * r;
        }
        showerDropMat.opacity = 0.78 * showerSeqIntensity01;
        showerDropAttr.needsUpdate = true;

        for (let i = 0; i < SHOWER_STEAM_COUNT; i += 1) {
          const p = (showerSteamPhases[i] + gimmickAnimTime * 0.38) % 1;
          const o = i * 3;
          showerSteamPos[o] =
            headX -
            0.12 +
            showerSteamOffsetsX[i] +
            Math.sin(gimmickAnimTime * 1.4 + i) * 0.08;
          showerSteamPos[o + 1] = 3.72 + p * 1.75;
          showerSteamPos[o + 2] =
            headZ -
            0.35 +
            showerSteamOffsetsZ[i] +
            Math.cos(gimmickAnimTime * 1.2 + i) * 0.08;
        }
        showerSteamMat.opacity = 0.34 * showerSeqIntensity01;
        showerSteamAttr.needsUpdate = true;
      }

      const showSteam =
        interiorsVisible && (bathOn || bathWaterFill01 > 0.35 || showerSeqActive);
      for (let i = 0; i < steamSprites.length; i += 1) {
        const sp = steamSprites[i];
        sp.visible = showSteam;
        if (showSteam) {
          const cycle = (gimmickAnimTime * 0.28 + i * 0.27) % 1;
          const base = steamBases[i];
          sp.position.set(
            base[0] + Math.sin(gimmickAnimTime * 0.9 + i * 1.7) * 0.09,
            base[1] + cycle * 0.88,
            base[2] + Math.cos(gimmickAnimTime * 0.8 + i * 1.3) * 0.07,
          );
          const sc = 0.52 + cycle * 0.72;
          sp.scale.set(sc, sc, 1);
          const alphaFade = Math.sin(cycle * Math.PI);
          steamMats[i].opacity =
            0.28 *
            alphaFade *
            (bathOn
              ? 1.0
              : showerSeqActive
                ? showerSeqIntensity01
                : bathWaterFill01);
        }
      }

      // 常設 Web Audio 水道・シャワー音量（距離減衰、28m以遠やOFF時は厳密に0）
      let faucetAudioLevel = 0;
      if (interiorsVisible && (kitchenFaucetOn || vanityFaucetOn)) {
        if (kitchenFaucetOn) {
          const d = Math.hypot(
            playerX - kitchenSpoutWorld.x,
            (playerY - kitchenSpoutWorld.y) * 1.4,
            playerZ - kitchenSpoutWorld.z,
          );
          const lvl = Math.max(0, 1 - d / 11.5);
          if (lvl > faucetAudioLevel) faucetAudioLevel = lvl;
        }
        if (vanityFaucetOn) {
          const d = Math.hypot(
            playerX - vanitySpoutWorld.x,
            (playerY - vanitySpoutWorld.y) * 1.4,
            playerZ - vanitySpoutWorld.z,
          );
          const lvl = Math.max(0, 1 - d / 10.0);
          if (lvl > faucetAudioLevel) faucetAudioLevel = lvl;
        }
      }

      let showerAudioLevel = 0;
      if (interiorsVisible && (bathOn || showerSeqActive)) {
        const d = Math.hypot(
          playerX - showerWorldPos.x,
          (playerY - (showerWorldPos.y - 1.2)) * 1.35,
          playerZ - showerWorldPos.z,
        );
        const bathAudio = bathOn ? Math.max(0, 1 - d / 12.5) : 0;
        const seqAudio = showerSeqActive ? 0.92 * showerSeqIntensity01 : 0;
        showerAudioLevel = bathAudio > seqAudio ? bathAudio : seqAudio;
      }

      if (kuroshioCompleted && interiorsVisible && root.visible) {
        homeKuroshioDisplay?.update(dt);
      }

      // 6. 1F / 2F / 吹き抜け / ガレージ対応の室内カメラ天井高算出
      let indoorCeilingY = PLAYER_HOME_METRICS.houseInteriorBounds.ceiling2FY - 0.32;
      if (insideHome) {
        if (isOnSecondFloor || isPositionInHomeAtrium(playerX, playerZ)) {
          indoorCeilingY = PLAYER_HOME_METRICS.houseInteriorBounds.ceiling2FY - 0.32; // ~5.94m
        } else {
          indoorCeilingY = PLAYER_HOME_METRICS.houseInteriorBounds.ceilingY - 0.22; // ~3.05m
        }
      } else if (insideGarage) {
        indoorCeilingY = PLAYER_HOME_METRICS.garageInteriorBounds.ceilingY - 0.24; // ~2.90m
      }

      // 7. 2F 主寝室ベッド近接判定（高さ差 <= 1.2m で 1F からの誤反応を完全防止）
      const bedDx = playerX - PLAYER_HOME_METRICS.homeBedInteractPos.x;
      const bedDz = playerZ - PLAYER_HOME_METRICS.homeBedInteractPos.z;
      const bedDy = Math.abs(playerY - PLAYER_HOME_METRICS.homeBedInteractPos.y);
      const nearBed =
        isOnFoot &&
        insideHome &&
        bedDy <= 1.2 &&
        bedDx * bedDx + bedDz * bedDz <= 2.35 * 2.35;

      // 8. ガレージ操作パネル近接判定（1F/地上のみ）
      const extPanelDx = playerX - PLAYER_HOME_METRICS.garagePanelPos.x;
      const extPanelDz = playerZ - PLAYER_HOME_METRICS.garagePanelPos.z;
      const intPanelDx = playerX - PLAYER_HOME_METRICS.garageInteriorPanelPos.x;
      const intPanelDz = playerZ - PLAYER_HOME_METRICS.garageInteriorPanelPos.z;
      const nearGaragePanel =
        isOnFoot &&
        playerY < SW_Y + 2.0 &&
        (insideGarage ||
          extPanelDx * extPanelDx + extPanelDz * extPanelDz <= 2.5 * 2.5 ||
          intPanelDx * intPanelDx + intPanelDz * intPanelDz <= 2.5 * 2.5);

      // 9. PHASE 5-HOME3 / HOME-05 / HOME-07B / HOME-12: 生活ギミック近接判定（同フロア高さかつ最近接優先・ゼロアロケーション）
      let nearbyGimmick: HomeGimmickKind = 'none';
      if (isOnFoot && insideHome && interiorsVisible && !nearBed) {
        let bestDistSq = Infinity;
        const playerLocalX = playerX - LOT_ORIGIN_X;

        // 1F ギミック
        if (Math.abs(playerY - tvAnchor.y) <= 1.2) {
          const dx = playerX - tvAnchor.x;
          const dz = playerZ - tvAnchor.z;
          const d2 = dx * dx + dz * dz;
          if (d2 <= 2.2 * 2.2 && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'tv';
          }
        }
        if (kuroshioCompleted && Math.abs(playerY - kuroshioDisplayAnchor.y) <= 1.2) {
          const dx = playerX - kuroshioDisplayAnchor.x;
          const dz = playerZ - kuroshioDisplayAnchor.z;
          const d2 = dx * dx + dz * dz;
          const r2 =
            HOME_KUROSHIO_DISPLAY_SPEC.interactRadius *
            HOME_KUROSHIO_DISPLAY_SPEC.interactRadius;
          if (d2 <= r2 && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'kuroshio_display';
          }
        }
        if (Math.abs(playerY - kitchenFaucetAnchor.y) <= 1.2) {
          const dx = playerX - kitchenFaucetAnchor.x;
          const dz = playerZ - kitchenFaucetAnchor.z;
          const d2 = dx * dx + dz * dz;
          const kitchenRadiusSq =
            HOME6_KITCHEN_FAUCET_SYNC.interactRadius * HOME6_KITCHEN_FAUCET_SYNC.interactRadius;
          if (d2 <= kitchenRadiusSq && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'kitchen_faucet';
          }
        }
        if (Math.abs(playerY - fridgeAnchor.y) <= 1.2) {
          const dx = playerX - fridgeAnchor.x;
          const dz = playerZ - fridgeAnchor.z;
          const d2 = dx * dx + dz * dz;
          const fridgeRadiusSq =
            HOME6_FRIDGE_SYNC.interactRadius * HOME6_FRIDGE_SYNC.interactRadius;
          if (d2 <= fridgeRadiusSq && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'fridge';
          }
        }
        if (Math.abs(playerY - toiletInteractAnchor.y) <= 1.2) {
          const dx = playerX - toiletInteractAnchor.x;
          const dz = playerZ - toiletInteractAnchor.z;
          const d2 = dx * dx + dz * dz;
          if (d2 <= 1.65 * 1.65 && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'toilet';
          }
        }
        if (Math.abs(playerY - sofaAnchor.y) <= 1.2) {
          const dx = playerX - sofaAnchor.x;
          const dz = playerZ - sofaAnchor.z;
          const d2 = dx * dx + dz * dz;
          const sofaR2 = sofaSpec.interactRadius * sofaSpec.interactRadius;
          if (d2 <= sofaR2 && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'seat_sofa';
          }
        }

        // 2F ギミック（書斎チェア・クローゼット・洗面台・シャワー・バスタブ）
        if (Math.abs(playerY - studyChairAnchor.y) <= 1.2) {
          const dx = playerX - studyChairAnchor.x;
          const dz = playerZ - studyChairAnchor.z;
          const d2 = dx * dx + dz * dz;
          const chairR2 = studyChairSpec.interactRadius * studyChairSpec.interactRadius;
          if (d2 <= chairR2 && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'seat_chair';
          }
        }
        if (Math.abs(playerY - closetAnchor.y) <= 1.2) {
          const dx = playerX - closetAnchor.x;
          const dz = playerZ - closetAnchor.z;
          const d2 = dx * dx + dz * dz;
          const closetR2 =
            HOME_CLOSET_SPEC.interactRadius * HOME_CLOSET_SPEC.interactRadius;
          if (d2 <= closetR2 && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'closet';
          }
        }
        if (
          playerLocalX <= HOME_SHOWER_SPEC.vanityMaxLocalX &&
          Math.abs(playerY - vanityFaucetAnchor.y) <= 1.2
        ) {
          const dx = playerX - vanityFaucetAnchor.x;
          const dz = playerZ - vanityFaucetAnchor.z;
          const d2 = dx * dx + dz * dz;
          const vanityRadiusSq =
            HOME5_VANITY_FAUCET_SYNC.interactRadius * HOME5_VANITY_FAUCET_SYNC.interactRadius;
          if (d2 <= vanityRadiusSq && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'vanity_faucet';
          }
        }
        if (
          playerLocalX >= HOME_SHOWER_SPEC.minLocalX &&
          Math.abs(playerY - showerInteractAnchor.y) <= 1.2
        ) {
          const dx = playerX - showerInteractAnchor.x;
          const dz = playerZ - showerInteractAnchor.z;
          const d2 = dx * dx + dz * dz;
          const showerR2 =
            HOME_SHOWER_SPEC.interactRadius * HOME_SHOWER_SPEC.interactRadius;
          if (d2 <= showerR2 && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'shower';
          }
        }
        if (
          playerLocalX >= HOME_SHOWER_SPEC.bathTubMinLocalX &&
          Math.abs(playerY - bathInteractAnchor.y) <= 1.2
        ) {
          const dx = playerX - bathInteractAnchor.x;
          const dz = playerZ - bathInteractAnchor.z;
          const d2 = dx * dx + dz * dz;
          const bathR2 =
            HOME_SHOWER_SPEC.bathTubInteractRadius *
            HOME_SHOWER_SPEC.bathTubInteractRadius;
          if (d2 <= bathR2 && d2 < bestDistSq) {
            bestDistSq = d2;
            nearbyGimmick = 'bath';
          }
        }
      }

      out.isInsideHome = insideHome;
      out.isInsideGarage = insideGarage;
      out.isOnSecondFloor = isOnSecondFloor;
      out.indoorCeilingY = indoorCeilingY;
      out.isNearBed = nearBed;
      out.isNearGaragePanel = nearGaragePanel;
      out.isDoorOpen = doorOpen01 >= 0.55;
      out.isBalconyDoorOpen = balconyDoorOpen01 >= 0.55;
      out.isShutterOpen = shutterOpen01 >= 0.68;
      out.isShoesOff = shoesOff;
      out.shoesTransition = shoesTransition;
      out.nearbyGimmick = nearbyGimmick;
      out.tvChannel = tvController.getChannel();
      out.kitchenFaucetOn = kitchenFaucetOn;
      out.fridgeOpen = fridgeOpen;
      out.bathOn = bathOn;
      out.vanityFaucetOn = vanityFaucetOn;
      out.faucetAudioLevel = faucetAudioLevel;
      out.showerAudioLevel = showerAudioLevel;
      out.kuroshioCompleted = kuroshioCompleted;
    },
    triggerGimmick: (kind, tvLiveCtx) => {
      if (kind === 'tv') {
        const nextCh = tvController.cycleChannel(tvLiveCtx);
        if (nextCh === 0) {
          return {
            kind,
            toastMessage: '📺 テレビを消しました',
            toastSubText: null,
            soundEvent: 'tv_off',
          };
        }
        return {
          kind,
          toastMessage: `📺 ${HOME_TV_CHANNEL_TITLES[nextCh]}`,
          toastSubText: 'リビングTV放映中（再度操作でチャンネル切替）',
          soundEvent: 'tv_on',
        };
      }
      if (kind === 'kitchen_faucet') {
        kitchenFaucetOn = !kitchenFaucetOn;
        return {
          kind,
          toastMessage: kitchenFaucetOn
            ? '🚰 キッチンの水道を出しました'
            : '🚰 キッチンの水道を止めました',
          toastSubText: null,
          soundEvent: kitchenFaucetOn ? 'faucet_on' : 'faucet_off',
        };
      }
      if (kind === 'vanity_faucet') {
        vanityFaucetOn = !vanityFaucetOn;
        return {
          kind,
          toastMessage: vanityFaucetOn
            ? '🧼 2F 洗面台の水を出しました'
            : '🧼 2F 洗面台の水を止めました',
          toastSubText: null,
          soundEvent: vanityFaucetOn ? 'faucet_on' : 'faucet_off',
        };
      }
      if (kind === 'fridge') {
        fridgeOpen = !fridgeOpen;
        return {
          kind,
          toastMessage: fridgeOpen ? '🧊 冷蔵庫を開けました' : '🧊 冷蔵庫を閉めました',
          toastSubText: fridgeOpen ? '牛乳・ドリンク・フルーツが入っています' : null,
          soundEvent: fridgeOpen ? 'fridge_open' : 'fridge_close',
        };
      }
      if (kind === 'toilet') {
        return {
          kind,
          toastMessage: '🚽 トイレの水を流しました',
          toastSubText: '1F 独立トイレ',
          soundEvent: 'toilet_flush',
        };
      }
      if (kind === 'bath') {
        bathOn = !bathOn;
        return {
          kind,
          toastMessage: bathOn
            ? '🛁 お湯はり＆レインシャワーをONにしました'
            : '🛁 お湯はり＆レインシャワーを止めました',
          toastSubText: bathOn ? '2F ホテル浴室に温かいお湯と湯気が広がります' : null,
          soundEvent: bathOn ? 'bath_on' : 'bath_off',
        };
      }
      return null;
    },
    setTvChannel: (channel, tvLiveCtx) => tvController.setChannel(channel, tvLiveCtx),
    setKuroshioCompleted: (completed) => {
      kuroshioCompleted = completed;
      homeKuroshioDisplay?.setVisible(completed);
      collisionWorld.setColliderEnabled(kuroshioDisplayColliderId, completed);
    },
    getSeatWorldPose: (seatId) => seatWorldPoses[seatId],
    getShowerWorldPose: () => showerStandWorldPose,
    setShowerSequenceState: (active, intensity01) => {
      showerSeqActive = active;
      showerSeqIntensity01 = active ? Math.max(0, Math.min(1, intensity01)) : 0;
    },
    setClosetModalOpen: (open) => {
      closetModalOpen = open;
    },
    setNightFactor: (factor) => {
      const f = Math.max(0, Math.min(1, factor));
      if (Math.abs(f - currentNightFactor) < 0.005) return;
      currentNightFactor = f;
      applyNightFactorToEmissives(f);
    },
    getWettableMaterials: () => wettableMats,
    getMinimapRect: () => PLAYER_HOME_METRICS.minimapRect,
    getStats: () => stats,
    dispose: () => {
      isDisposed = true;
      homeKuroshioDisplay?.dispose();
      homeKuroshioDisplay = null;
      scene.remove(root);
      tvController.dispose();
      collisionWorld.removeCollider(entDoorCol.id);
      collisionWorld.removeCollider(balDoorCol.id);
      collisionWorld.removeCollider(shutterCol.id);
      collisionWorld.removeCollider(toiletDoorCol.id);
      collisionWorld.removeCollider(washroomDoorCol.id);
      collisionWorld.removeCollider(bathDoorCol.id);
      for (const id of colliderIds) {
        collisionWorld.removeCollider(id);
      }
      for (const id of surfaceIds) {
        collisionWorld.removeWalkableSurface(id);
      }
      // PHASE 5-HOME4 / 5-HOME5 / 5-HOME6: 共有キャッシュ家具・住宅設備のジオメトリ／テクスチャを保護するため、自宅 GLB 破棄前に切り離す
      for (let i = 0; i < home4FurnitureGroups.length; i += 1) {
        home4FurnitureGroups[i].parent?.remove(home4FurnitureGroups[i]);
      }
      home4FurnitureGroups.length = 0;
      for (let i = 0; i < home5FixtureGroups.length; i += 1) {
        home5FixtureGroups[i].parent?.remove(home5FixtureGroups[i]);
      }
      home5FixtureGroups.length = 0;
      fridgeRightDoorPivot = null;
      fridgeLeftDoorPivot = null;
      closetRightDoorGroup = null;
      if (glbSceneRoot) {
        glbSceneRoot.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
          }
        });
      }
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) {
        if (!isSharedPbrTexture(t)) t.dispose();
      }
    },
  };
}
