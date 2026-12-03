import type { VehicleMaterialSanitizeProfile } from './vehicleAssetCache';
import type { VehicleLightLayout } from './vehicleLights';

export type WheelSlot = 'frontLeft' | 'frontRight' | 'rearLeft' | 'rearRight';

export interface VehicleCameraProfile {
  /** 運転時の基本三人称カメラ距離 (m) */
  baseDistance: number;
  /** 速度に応じた最大引き距離 (m) */
  maxSpeedPullback: number;
  /** 注視点高さ Y オフセット (m) */
  targetHeight: number;
  /** 自動追従時の理想ピッチ角 (rad) */
  idealPitch: number;
  /** 建物遮蔽時の最小許容カメラ距離 (m) */
  minAllowedDistance: number;
}

export interface WheelNodeBinding {
  /** 車輪の回転（spin）および前輪ステアリングに追従するノード名（タイヤ・リム・ブレーキディスク等） */
  spinNodeNames: readonly string[];
  /** 前輪ステアリングのみに追従し回転しないノード名（ブレーキキャリパー等） */
  steerOnlyNodeNames: readonly string[];
  /** ステアリング対象か（前輪のみ true） */
  steerable: boolean;
  /** 元モデルで前輪が初期ステア角を持っている場合の Y 軸直進補正角 (rad) */
  initialYawCorrection?: number;
}

export interface VehicleHandlingSpec {
  /** 最高前進速度 (m/s) */
  maxForwardSpeed: number;
  /** 最高後退速度 (m/s) */
  maxReverseSpeed: number;
  /** ベース前進加速度 (m/s^2) */
  accelRate: number;
  /** 後退加速度 (m/s^2) */
  reverseAccel: number;
  /** 通常ブレーキ減速度 (m/s^2) */
  brakeDecel: number;
  /** 強ブレーキ / ハンドブレーキ減速度 (m/s^2) */
  handbrakeDecel: number;
  /** ペダルオフ時の慣性減速 (m/s^2) */
  coastDrag: number;
  /** 低速時の最大ステアリング角 (rad) */
  maxSteerAngle: number;
  /** 最高速付近の最小ステアリング角 (rad) */
  minHighSpeedSteer: number;
  /** ステアリング応答速度 (rad/s) */
  steerResponseSpeed: number;
  /** ホイールベース (m) */
  wheelbaseMeters: number;
  /** 任意: デジタル左右ボタン入力の滑らかな立ち上がり速度 (1/s、バイク向け) */
  steerRampUpRate?: number;
  /** 任意: ステアリング離脱時の直進復帰速度 (1/s、バイク向け) */
  steerReturnRate?: number;
  /** 任意: 立ち上がり途中の微小入力を繊細にする非線形カーブ指数 (>= 1.0) */
  steerInputCurveExp?: number;
  /** 任意: 速度感応ステアリングの半減基準速度 (m/s)。指定時は 1/(1 + v/vHalf) で高速域の最大舵角を緩やかに抑制 */
  speedSteerHalfMs?: number;
}

export type VehicleType = 'car' | 'bike' | 'bicycle';

/** オートバイ・自転車など跨がり二輪車かどうか */
export function isTwoWheeledVehicle(type: VehicleType | null | undefined): boolean {
  return type === 'bike' || type === 'bicycle';
}

export interface VehicleLeanConfig {
  /** カーブ内側への最大バンク（ロール）角 (rad) */
  maxRollRad: number;
  /** 最大バンクに達する基準速度 (m/s) */
  speedRefMs: number;
  /** バンク角の追従・水平復帰速度 (1/s) */
  responseRate: number;
}

export interface BikeRiderMountConfig {
  /** バイク原点 (Y=0接地) からのシート跨がり Y オフセット (m) */
  offsetY: number;
  /** バイク原点からのシート前後 Z オフセット (m, +Z=前方) */
  offsetZ: number;
  /** 乗車時の軽度前傾角 (rad, +X 回転で前傾) */
  forwardLeanRad: number;
  /** 再生するアニメーションクリップ名（存在しない場合は Idle へフォールバック） */
  animationName: string;
}

export interface BicycleForkSteerConfig {
  /** ステアリング軸周りで前輪と一緒に旋回するフォーク・ハンドル・カゴ等のノード名一覧 */
  steerNodeNames: readonly string[];
  /** ヘッドチューブ中心のステアリング回転ピボット座標（車両ローカル m, +Z 前方 / +Y 上） */
  pivot: { x: number; y: number; z: number };
}

export interface BicycleCrankConfig {
  /** クランク・チェーンリング・左右ペダルが結合されているフレームメッシュ名 */
  sourceMeshName: string;
  /** ボトムブラケット（クランク回転軸）の車両ローカル座標 (m) */
  bottomBracket: { x: number; y: number; z: number };
  /** 初期 GLB 状態での左ペダル軸位置（車両ローカル座標 m） */
  initialLeftPedal: { x: number; y: number; z: number };
  /** 初期 GLB 状態での右ペダル軸位置（車両ローカル座標 m） */
  initialRightPedal: { x: number; y: number; z: number };
  /** 元 GLB ペダルの傾きを水平へ補正する X 軸オフセット角 (rad) */
  pedalLevelOffsetX: number;
  /** 直進時の左ハンドルグリップ中心座標（車両ローカル座標 m） */
  leftGrip: { x: number; y: number; z: number };
  /** 直進時の右ハンドルグリップ中心座標（車両ローカル座標 m） */
  rightGrip: { x: number; y: number; z: number };
}

export type VehicleAudioProfile =
  | 'standard'
  | 'sports'
  | 'supercar'
  | 'bus'
  | 'classic'
  | 'bike'
  | 'bicycle';

export interface MergedWheelSplitConfig {
  /**
   * 5-Fix2: 4輪または片側2輪が1メッシュへ結合されている回転車輪ノード名（タイヤ・リム・ブレーキローター等）。
   * ロード時に車両ローカル空間の象限（FL/FR/RL/RR）で頂点コンパクト分割し、独立ピボットへ自動組み替えする。
   */
  spinMeshNames: readonly string[];
  /**
   * 5-Fix2: 4輪が1メッシュへ結合されているステアリング追従のみノード名（ブレーキキャリパー・バッジ等）。
   */
  steerOnlyMeshNames?: readonly string[];
}

export interface VehicleEngineAudioProfileParams {
  /** 基音オシレーター波形 */
  osc1Type: OscillatorType;
  /** 2倍音オシレーター波形 */
  osc2Type: OscillatorType;
  /** 3倍音（補助倍音）オシレーター波形 */
  harmonicOscType: OscillatorType;
  /** 各オシレーターのミックス音量 */
  osc1Gain: number;
  osc2Gain: number;
  harmonicGain: number;
  /** アイドリング〜最高速の基本周波数 (Hz) */
  idleFreq: number;
  maxFreq: number;
  /** 2倍音・3倍音の周波数比 */
  harmonic2Ratio: number;
  harmonic3Ratio: number;
  /** 回転数カーブの指数・アクセル踏み込みブースト・上限・追従時定数 */
  revExponent: number;
  throttleBoost: number;
  maxRevNorm: number;
  freqTau: number;
  /** アイドリング脈動 LFO パラメータ */
  idlePulseBaseRate: number;
  idlePulseSpeedScale: number;
  idlePulseDepth: number;
  /** フィルター設定（ハイパス・ローパスカットオフ・Q・中音域ピーキング） */
  highpassFreq: number;
  filterMin: number;
  filterMax: number;
  filterQ: number;
  filterRevWeight: number;
  filterThrottleWeight: number;
  midBoostGainDb: number;
  /** エンジン音量バランス */
  engineBaseGain: number;
  engineThrottleGain: number;
  engineSpeedGain: number;
  /** ロードノイズ（タイヤ転がり音・風切り音）バランス */
  roadSpeedRefKmh: number;
  roadExponent: number;
  roadGainScale: number;
  roadFreqMin: number;
  roadFreqMax: number;
}

/**
 * 車種別エンジン音・ロードノイズチューニング定義。
 * - standard: 静かな実用車・ミニバン向け（triangle/sine 中心、カットオフ 220Hz〜420Hz、低いエンジン音＋ロードノイズ主体）
 * - sports: 高回転まで伸びるスポーツカー向け（sawtooth 倍音＋680Hz〜2600Hz フィルター開度で差別化）
 * - supercar: 20B 3ローター／レーシングスーパーカー向け（完全5度＆3倍音の鋭く高回転へ吹け上がる排気音）
 */
export const VEHICLE_ENGINE_AUDIO_PROFILES: Record<
  VehicleAudioProfile,
  VehicleEngineAudioProfileParams
> = {
  standard: {
    osc1Type: 'triangle',
    osc2Type: 'sine',
    harmonicOscType: 'sine',
    osc1Gain: 0.62,
    osc2Gain: 0.34,
    harmonicGain: 0.1,
    idleFreq: 54,
    maxFreq: 128,
    harmonic2Ratio: 2.0,
    harmonic3Ratio: 3.0,
    revExponent: 0.9,
    throttleBoost: 0.07,
    maxRevNorm: 1.04,
    freqTau: 0.095,
    idlePulseBaseRate: 8.5,
    idlePulseSpeedScale: 10,
    idlePulseDepth: 0.025,
    highpassFreq: 72,
    filterMin: 220,
    filterMax: 420,
    filterQ: 0.85,
    filterRevWeight: 0.78,
    filterThrottleWeight: 0.22,
    midBoostGainDb: 0.5,
    engineBaseGain: 0.17,
    engineThrottleGain: 0.055,
    engineSpeedGain: 0.045,
    roadSpeedRefKmh: 110,
    roadExponent: 1.35,
    roadGainScale: 0.32,
    roadFreqMin: 380,
    roadFreqMax: 920,
  },
  sports: {
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    harmonicOscType: 'triangle',
    osc1Gain: 0.5,
    osc2Gain: 0.48,
    harmonicGain: 0.36,
    idleFreq: 86,
    maxFreq: 295,
    harmonic2Ratio: 2.02,
    harmonic3Ratio: 3.03,
    revExponent: 0.78,
    throttleBoost: 0.18,
    maxRevNorm: 1.12,
    freqTau: 0.045,
    idlePulseBaseRate: 14,
    idlePulseSpeedScale: 22,
    idlePulseDepth: 0.055,
    highpassFreq: 105,
    filterMin: 680,
    filterMax: 2600,
    filterQ: 2.4,
    filterRevWeight: 0.85,
    filterThrottleWeight: 0.28,
    midBoostGainDb: 5.0,
    engineBaseGain: 0.3,
    engineThrottleGain: 0.15,
    engineSpeedGain: 0.11,
    roadSpeedRefKmh: 120,
    roadExponent: 2.0,
    roadGainScale: 0.24,
    roadFreqMin: 480,
    roadFreqMax: 1160,
  },
  supercar: {
    // Mazda Furai (3ローター・プロトタイプレーシングカー) 向けの甲高く鋭い高回転スポーツ排気音
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    harmonicOscType: 'sawtooth',
    osc1Gain: 0.48,
    osc2Gain: 0.46,
    harmonicGain: 0.34,
    idleFreq: 102,
    maxFreq: 388,
    harmonic2Ratio: 1.505,
    harmonic3Ratio: 3.015,
    revExponent: 0.72,
    throttleBoost: 0.22,
    maxRevNorm: 1.15,
    freqTau: 0.032,
    idlePulseBaseRate: 17,
    idlePulseSpeedScale: 28,
    idlePulseDepth: 0.06,
    highpassFreq: 118,
    filterMin: 780,
    filterMax: 3350,
    filterQ: 2.75,
    filterRevWeight: 0.88,
    filterThrottleWeight: 0.3,
    midBoostGainDb: 5.8,
    engineBaseGain: 0.31,
    engineThrottleGain: 0.16,
    engineSpeedGain: 0.12,
    roadSpeedRefKmh: 165,
    roadExponent: 1.9,
    roadGainScale: 0.25,
    roadFreqMin: 520,
    roadFreqMax: 1380,
  },
  bus: {
    // 路線バス・観光バス向け: 重厚な低回転直列6気筒ディーゼルエンジン音
    osc1Type: 'triangle',
    osc2Type: 'sawtooth',
    harmonicOscType: 'sine',
    osc1Gain: 0.68,
    osc2Gain: 0.28,
    harmonicGain: 0.16,
    idleFreq: 37,
    maxFreq: 96,
    harmonic2Ratio: 2.0,
    harmonic3Ratio: 3.0,
    revExponent: 0.94,
    throttleBoost: 0.12,
    maxRevNorm: 1.04,
    freqTau: 0.145,
    idlePulseBaseRate: 6.2,
    idlePulseSpeedScale: 8.5,
    idlePulseDepth: 0.065,
    highpassFreq: 56,
    filterMin: 185,
    filterMax: 440,
    filterQ: 1.05,
    filterRevWeight: 0.72,
    filterThrottleWeight: 0.28,
    midBoostGainDb: 2.0,
    engineBaseGain: 0.24,
    engineThrottleGain: 0.1,
    engineSpeedGain: 0.06,
    roadSpeedRefKmh: 85,
    roadExponent: 1.25,
    roadGainScale: 0.28,
    roadFreqMin: 310,
    roadFreqMax: 760,
  },
  classic: {
    // 1938/39 クラシックカー向け: 温かみのあるヴィンテージ V8 脈動エンジン音
    osc1Type: 'triangle',
    osc2Type: 'sawtooth',
    harmonicOscType: 'triangle',
    osc1Gain: 0.58,
    osc2Gain: 0.36,
    harmonicGain: 0.2,
    idleFreq: 48,
    maxFreq: 162,
    harmonic2Ratio: 2.01,
    harmonic3Ratio: 3.01,
    revExponent: 0.86,
    throttleBoost: 0.13,
    maxRevNorm: 1.06,
    freqTau: 0.088,
    idlePulseBaseRate: 9.2,
    idlePulseSpeedScale: 14,
    idlePulseDepth: 0.08,
    highpassFreq: 68,
    filterMin: 260,
    filterMax: 780,
    filterQ: 1.35,
    filterRevWeight: 0.78,
    filterThrottleWeight: 0.24,
    midBoostGainDb: 2.6,
    engineBaseGain: 0.22,
    engineThrottleGain: 0.095,
    engineSpeedGain: 0.065,
    roadSpeedRefKmh: 100,
    roadExponent: 1.4,
    roadGainScale: 0.28,
    roadFreqMin: 360,
    roadFreqMax: 880,
  },
  bike: {
    // 単気筒〜Vツイン2気筒カスタムバイクらしい軽快で歯切れのよい排気音（明確なアイドリング鼓動感＋鋭い吹け上がり）
    osc1Type: 'sawtooth',
    osc2Type: 'square',
    harmonicOscType: 'triangle',
    osc1Gain: 0.56,
    osc2Gain: 0.3,
    harmonicGain: 0.28,
    idleFreq: 46,
    maxFreq: 215,
    harmonic2Ratio: 1.5,
    harmonic3Ratio: 2.02,
    revExponent: 0.72,
    throttleBoost: 0.24,
    maxRevNorm: 1.15,
    freqTau: 0.035,
    idlePulseBaseRate: 10.5,
    idlePulseSpeedScale: 26,
    idlePulseDepth: 0.13,
    highpassFreq: 95,
    filterMin: 460,
    filterMax: 2100,
    filterQ: 2.8,
    filterRevWeight: 0.82,
    filterThrottleWeight: 0.32,
    midBoostGainDb: 4.5,
    engineBaseGain: 0.27,
    engineThrottleGain: 0.16,
    engineSpeedGain: 0.09,
    roadSpeedRefKmh: 135,
    roadExponent: 1.8,
    roadGainScale: 0.18,
    roadFreqMin: 520,
    roadFreqMax: 1400,
  },
  bicycle: {
    // 自転車は SoundManager の専用チェーン＆タイヤ走行音バスで鳴らすためエンジンオシレーターは未使用（型整合用プレースホルダー）
    osc1Type: 'sine',
    osc2Type: 'sine',
    harmonicOscType: 'sine',
    osc1Gain: 0,
    osc2Gain: 0,
    harmonicGain: 0,
    idleFreq: 40,
    maxFreq: 80,
    harmonic2Ratio: 2.0,
    harmonic3Ratio: 3.0,
    revExponent: 1.0,
    throttleBoost: 0,
    maxRevNorm: 1.0,
    freqTau: 0.1,
    idlePulseBaseRate: 1,
    idlePulseSpeedScale: 1,
    idlePulseDepth: 0,
    highpassFreq: 80,
    filterMin: 200,
    filterMax: 400,
    filterQ: 0.7,
    filterRevWeight: 0.5,
    filterThrottleWeight: 0.5,
    midBoostGainDb: 0,
    engineBaseGain: 0,
    engineThrottleGain: 0,
    engineSpeedGain: 0,
    roadSpeedRefKmh: 28,
    roadExponent: 1.2,
    roadGainScale: 0.16,
    roadFreqMin: 680,
    roadFreqMax: 1480,
  },
};

export interface HeroVehicleConfig {
  /** コライダー・シーン識別子 */
  id: string;
  /** 車両種別（'car' = 四輪車 / 'bike' = 二輪バイク / 'bicycle' = 自転車） */
  type: VehicleType;
  /** docs/ASSET_MANIFEST.json の assetId */
  assetId: string;
  /** 表示用名称 */
  displayName: string;
  /** public/ からの相対 URL */
  url: string;
  /** 目標全長 (m) — 乗用車の現実的スケール (4.3〜4.8m) / バイク (2.3m) / 自転車 (1.76m) */
  targetLengthMeters: number;
  /**
   * 元モデルの前方方向を車両標準ローカル前方 (+Z) へ揃えるための Y 軸補正角 (rad)。
   * Toyota Kijang Innova GLB および Harley Custom Bike GLB は元データが -Z 前方のため Math.PI で +Z 正面へ正規化する。
   */
  modelForwardCorrectionY: number;
  /** 初期配置座標 (m) — Y は常に 0 厳密接地 */
  initialPosition: { x: number; z: number };
  /** 初期向き (rad, 0 = +Z 正面向き) */
  initialRotationY: number;
  /** コリジョンボックス縮小率（ミラー・ハンドル端の引っかかり緩和） */
  colliderShrink: number;
  /** ロード完了前の暫定コリジョン寸法 (m) */
  placeholderDimensions: { width: number; height: number; length: number };
  /** リアルタイムシャドウ投影の有無 */
  castShadow: boolean;
  /** PHASE 5-F1: 破損・爆発ダメージ完全除外（無敵・耐久ゲージ非表示・炎上なし） */
  damageImmune?: boolean;
  /** 3-D / 5-Fix2 / 5-F1: 走行音プロファイル（standard / sports / supercar / bike / bicycle） */
  audioProfile: VehicleAudioProfile;
  /** 走行・操舵スペック */
  handling: VehicleHandlingSpec;
  /** バイク・自転車用バンク（ロール角傾き）設定 */
  lean?: VehicleLeanConfig;
  /** バイク・自転車乗車時のプレイヤー跨がり姿勢設定 */
  riderMount?: BikeRiderMountConfig;
  /** PHASE 5-F1: 自転車のフロントフォーク＋ハンドル＋カゴ＋前輪一体のヘッドチューブ軸ステアリング設定 */
  bicycleForkSteer?: BicycleForkSteerConfig;
  /** PHASE 5-F3b: 自転車クランク・ペダル独立分離＆ハンドルグリップ IK アンカー設定 */
  bicycleCrank?: BicycleCrankConfig;
  /** 4輪（自転車は frontLeft=前輪 / rearLeft=後輪）の独立ノード定義 */
  wheels: Record<WheelSlot, WheelNodeBinding>;
  /** 5-Fix2: マテリアル単位で結合された4輪メッシュの自動象限分割設定 */
  splitMergedWheelMeshes?: MergedWheelSplitConfig;
  /** ステアリングホイール独立ノード名（未分離の場合は空文字） */
  steeringWheelNodeName: string;
  /** ステアリングホイールの最大回転角倍率（前輪ステア角に対する比） */
  steeringWheelRatio: number;
  /**
   * 5-B2: 正規化・バウンディングボックス計測前にモデルから除外・破棄する不要ノード名一覧
   * （例: GLB 内蔵の平面ベイク影プレーン等）。
   */
  excludeNodeNames?: readonly string[];
  /**
   * 5-B2: 細いアンテナ等で BBox 高さが実車体より高く膨らむ場合の車体ルーフ実効高さ (m)。
   * エンジン煙・炎上位置・擦り傷パッチ・前方 SpotLight 高さの基準に使用する。
   */
  bodyHeightOverrideMeters?: number;
  /** 5-B2: 車種固有のヘッドライト・テールランプ精密配置レイアウト */
  lightLayout?: VehicleLightLayout;
  /** PHASE 5-VEH1: 全長正規化後に幅・高さを日本道路向け実寸へ微調整する倍率（独立ホイールは自動で真円補正） */
  scaleMultiplier?: { x: number; y: number; z: number };
  /** PHASE 5-VEH1: サイドミラー等で全幅 BBox が膨らむ大型車向けの OBB コリジョン実幅 (m) */
  colliderWidthOverride?: number;
  /** PHASE 5-VEH1: 車種別の三人称運転カメラプロファイル（大型バスは引き・高め、スーパーカーは低重心） */
  cameraProfile?: VehicleCameraProfile;
  /** PHASE 5-VEH1: 車種別マテリアル正規化プロファイル（transmission 無効化・透過ソート・PBR 適正化） */
  materialSanitizeProfile?: VehicleMaterialSanitizeProfile;
}

/**
 * 作業ID 2-A / 2-C: 1台目の運転可能車両（主役車両: Toyota Kijang Innova 2.0 G）。
 * - 2-C にて最高速を約 110 km/h (30.6 m/s) へ引き上げ、加速・制動・高速ステア安定性を調整。
 */
export const HERO_VEHICLE_CONFIG: HeroVehicleConfig = {
  id: 'hero_vehicle_innova',
  type: 'car',
  assetId: '2011_-_13_toyota_kijang_innova_2.0_g_tgn40',
  displayName: 'Toyota Kijang Innova',
  url: './assets/vehicles/2011_-_13_toyota_kijang_innova_2.0_g_tgn40.glb',
  targetLengthMeters: 4.6,
  modelForwardCorrectionY: Math.PI,
  initialPosition: { x: 4.1, z: 8.5 },
  initialRotationY: 0,
  colliderShrink: 0.92,
  placeholderDimensions: { width: 1.89, height: 1.74, length: 4.6 },
  castShadow: true,
  audioProfile: 'standard',
  handling: {
    maxForwardSpeed: 30.6, // ~110 km/h
    maxReverseSpeed: 7.0, // ~25 km/h
    accelRate: 13.0,
    reverseAccel: 6.0,
    brakeDecel: 24.5,
    handbrakeDecel: 34.0,
    coastDrag: 0.72,
    maxSteerAngle: 0.56,
    minHighSpeedSteer: 0.15,
    steerResponseSpeed: 8.5,
    wheelbaseMeters: 2.78,
  },
  wheels: {
    frontLeft: {
      spinNodeNames: ['paint.044', 'paint.041', 'paint.045', 'Cylinder.039'],
      steerOnlyNodeNames: ['Cylinder.045'],
      steerable: true,
    },
    frontRight: {
      spinNodeNames: ['paint.042', 'paint.040', 'paint.043', 'Cylinder.040'],
      steerOnlyNodeNames: ['Cylinder.041'],
      steerable: true,
    },
    rearLeft: {
      spinNodeNames: ['paint.038', 'paint.035', 'paint.039'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
    rearRight: {
      spinNodeNames: ['paint.036', 'paint.027', 'paint.037', 'Cylinder.044'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
  },
  steeringWheelNodeName: 'stir',
  steeringWheelRatio: 8.0,
};

/**
 * 作業ID 2-C / 5-B2: 2台目の運転可能車両（スポーツカー: 1975 Porsche 911 930 Turbo）。
 * - 既存の静的配置（x: -4.2, z: -22, rotationY: Math.PI, 全長 4.3m）を多重配置せずそのまま運転車両化。
 * - 最高速 約 160 km/h (44.5 m/s)・加速強化仕様・4輪独立回転＆前輪ステアリング対応。
 * - 元モデルの前輪ノードは初期状態で約 -18.5° (-0.3236 rad) ステアしているため、直進補正角 (+0.3236 rad) を適用。
 * - 5-B2 修正: GLB 内蔵の平面ベイク影プレーン（Plane.015_62 / Object_140）が全長 BBox を 22% 膨らませ、
 *   車体前後へ不自然な影シートとライト用箱メッシュが飛び出していた不具合を解消。
 *   あわせて丸型フロントレンズ・曲面リアテール位置へ精密配置（昼消灯時は GLB 本来のレンズを表示）。
 */
export const SPORTS_CAR_VEHICLE_CONFIG: HeroVehicleConfig = {
  id: 'veh_porsche_north',
  type: 'car',
  assetId: 'free_1975_porsche_911_930_turbo',
  displayName: 'Porsche 911 Turbo',
  url: './assets/vehicles/free_1975_porsche_911_930_turbo.glb',
  targetLengthMeters: 4.3,
  modelForwardCorrectionY: 0,
  initialPosition: { x: -4.2, z: -22.0 },
  initialRotationY: Math.PI,
  colliderShrink: 0.92,
  placeholderDimensions: { width: 1.91, height: 1.27, length: 4.3 },
  castShadow: false,
  audioProfile: 'sports',
  excludeNodeNames: ['Plane.015_62', 'Object_140'],
  bodyHeightOverrideMeters: 1.27,
  lightLayout: {
    frontShape: 'round',
    frontOffset: { x: 0.639, y: 0.633, z: 1.855 },
    frontSize: { width: 0.176, height: 0.176, depth: 0.024 },
    frontTiltX: -0.32,
    frontHaloOffsetZ: 0.09,
    frontHaloScale: [0.88, 0.78],
    rearOffset: { x: 0.49, y: 0.53, z: -1.964 },
    rearSize: { width: 0.28, height: 0.068, depth: 0.024 },
    rearYaw: 0.12,
    rearHaloOffsetZ: -0.07,
    rearHaloScale: [0.72, 0.44],
    hideMeshWhenOff: true,
  },
  handling: {
    maxForwardSpeed: 44.5, // ~160 km/h
    maxReverseSpeed: 8.5, // ~30 km/h
    accelRate: 20.0,
    reverseAccel: 7.5,
    brakeDecel: 32.0,
    handbrakeDecel: 44.0,
    coastDrag: 0.88,
    maxSteerAngle: 0.54,
    minHighSpeedSteer: 0.11,
    steerResponseSpeed: 10.0,
    wheelbaseMeters: 2.33,
  },
  wheels: {
    frontLeft: {
      spinNodeNames: ['Circle.051_37', 'Circle.048_52'],
      steerOnlyNodeNames: [],
      steerable: true,
      initialYawCorrection: 0.3236,
    },
    frontRight: {
      spinNodeNames: ['Circle.037_2'],
      steerOnlyNodeNames: [],
      steerable: true,
      initialYawCorrection: 0.3236,
    },
    rearLeft: {
      spinNodeNames: ['Circle.050_51'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
    rearRight: {
      spinNodeNames: ['Circle.038_1'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
  },
  steeringWheelNodeName: '',
  steeringWheelRatio: 0,
};

/**
 * 3台目の運転可能車両（街区南側路肩に配置済みだったオートバイ: Harley Custom Bike v1.2）。
 * - 既存の静的配置（x: 4.75, z: 14, rotationY: Math.PI / 6, 全長 2.3m）を多重配置せずそのまま運転車両化。
 * - 元モデルは -Z がフロント/ハンドル側のため modelForwardCorrectionY = Math.PI で +Z 正面へ正規化し、
 *   initialRotationY = -5 * Math.PI / 6（Math.PI / 6 + Math.PI）で元配置と同一の見た目の向きを維持。
 * - GLB 内部はテクスチャアトラス単位（5メッシュ）で結合されておりホイール・ハンドルの独立ノードはないため、
 *   車体バンク（カーブ内側へのロール傾き）演出と搭乗プレイヤーの跨がり姿勢連動でバイク走行を表現。
 */
export const BIKE_VEHICLE_CONFIG: HeroVehicleConfig = {
  id: 'veh_harley_bike',
  type: 'bike',
  assetId: 'harley_custom_bike_v1.2',
  displayName: 'Harley Custom Bike',
  url: './assets/vehicles/harley_custom_bike_v1.2.glb',
  targetLengthMeters: 2.3,
  modelForwardCorrectionY: Math.PI,
  initialPosition: { x: 4.75, z: 14.0 },
  initialRotationY: (-5 * Math.PI) / 6,
  colliderShrink: 0.76,
  placeholderDimensions: { width: 0.95, height: 1.18, length: 2.3 },
  castShadow: true,
  audioProfile: 'bike',
  handling: {
    maxForwardSpeed: 37.5, // ~135 km/h
    maxReverseSpeed: 3.5, // ~12.6 km/h（足漕ぎ後退）
    accelRate: 17.5,
    reverseAccel: 4.5,
    brakeDecel: 28.0,
    handbrakeDecel: 38.0,
    coastDrag: 0.78,
    maxSteerAngle: 0.46, // 低速では小回り可能（最小回転半径 ~3.4m）
    minHighSpeedSteer: 0.052, // 100〜135km/h の高速域で安定した緩やかなカーブを維持
    steerResponseSpeed: 5.5,
    wheelbaseMeters: 1.67,
    steerRampUpRate: 2.8, // 左右ボタン押下時に滑らかに立ち上がる（ちょん押しで微修正可能）
    steerReturnRate: 5.4, // ボタンを離すと素直に直進へ復帰
    steerInputCurveExp: 1.45, // 押し始めは穏やか・長押しで深く切れ込む非線形カーブ
    speedSteerHalfMs: 6.2, // ~22 km/h 基準の双曲線型・速度感応ステアリング
  },
  lean: {
    maxRollRad: 0.42, // 約 24° カーブ内側へ滑らかにバンク
    speedRefMs: 16.0, // ~58 km/h で自然なフルバンク域へ到達
    responseRate: 5.6, // ステアリング立ち上がりと連動して滑らかに傾き・復帰
  },
  riderMount: {
    offsetY: 0.34, // Driving 姿勢の Hips(0.46m) をバイクシート座面(~0.74m)へ自然に合わせる高さ
    offsetZ: -0.34, // シート中心位置（+Z が前方、ハンドルは Z≈+0.35m）
    forwardLeanRad: 0.14, // 約 8° の軽度前傾姿勢
    animationName: 'Driving',
  },
  wheels: {
    frontLeft: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: true },
    frontRight: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: true },
    rearLeft: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: false },
    rearRight: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: false },
  },
  steeringWheelNodeName: '',
  steeringWheelRatio: 0,
};

/**
 * 作業ID 5-Fix2: 4台目の運転可能車両（レーシング・スーパーカー: 2008 Mazda Furai）。
 * - 東側車道路肩に静的配置されていた veh_mazda_furai_east（x: 18, z: 4.35, rotationY: -Math.PI/2, 全長 4.6m）を
 *   同一位置・同一向きのまま運転可能スーパーカーとして統合（castShadow: false でシャドウ負荷増ゼロ）。
 * - GLB バイナリ精密検査の結果、不要な地面ベイク影プレーンはなく +Z 正面・実寸 1.95m×1.07m×4.60m・Y=0 厳密接地。
 * - GLB 内はマテリアル単位で4輪（タイヤ・リム・スポーク・ローター・キャリパー）が結合されていたため、
 *   splitMergedWheelMeshes によるロード時象限コンパクト分割で4輪独立回転＋前輪ステア＆キャリパー追従を実現。
 * - ポルシェ911を上回る最高速 約 178 km/h (49.5 m/s)・鋭い加速/ブレーキング・レーシングステア応答・
 *   3ローター系高回転エンジン音（audioProfile: 'supercar'）・GLB 内蔵 LED レンズ同期ライト（hideMeshWhenOff）を搭載。
 */
export const SUPERCAR_VEHICLE_CONFIG: HeroVehicleConfig = {
  id: 'veh_mazda_furai_east',
  type: 'car',
  assetId: '2008__mazda_furai',
  displayName: 'Mazda Furai',
  url: './assets/vehicles/2008__mazda_furai.glb',
  targetLengthMeters: 4.6,
  modelForwardCorrectionY: 0,
  initialPosition: { x: 18.0, z: 4.35 },
  initialRotationY: -Math.PI / 2,
  colliderShrink: 0.92,
  placeholderDimensions: { width: 1.95, height: 1.07, length: 4.6 },
  castShadow: false,
  audioProfile: 'supercar',
  lightLayout: {
    frontShape: 'box',
    // Object_34 (detail_glass_clear) 実測レンズポッド中心 (±0.774, 0.553, 1.691) に合わせて傾斜フィット
    frontOffset: { x: 0.76, y: 0.545, z: 1.715 },
    frontSize: { width: 0.14, height: 0.055, depth: 0.02 },
    frontTiltX: -0.58,
    frontYaw: 0.34,
    frontHaloOffsetZ: 0.12,
    frontHaloScale: [0.96, 0.72],
    // Object_53 (tail_light_lod0) 実測テールブレード帯 (±0.19..±0.78, y=0.45..0.55, z=-2.08..-1.91) に密着
    rearOffset: { x: 0.5, y: 0.485, z: -2.015 },
    rearSize: { width: 0.36, height: 0.048, depth: 0.02 },
    rearYaw: 0.16,
    rearHaloOffsetZ: -0.09,
    rearHaloScale: [0.92, 0.48],
    hideMeshWhenOff: true,
    nativeFrontMaterialNames: ['head_light'],
    nativeRearMaterialNames: ['tail_light_lod0', 'reflector'],
  },
  handling: {
    maxForwardSpeed: 49.5, // ~178 km/h
    maxReverseSpeed: 9.5, // ~34 km/h
    accelRate: 24.5,
    reverseAccel: 8.5,
    brakeDecel: 37.0,
    handbrakeDecel: 50.0,
    coastDrag: 0.95,
    maxSteerAngle: 0.58,
    minHighSpeedSteer: 0.105,
    steerResponseSpeed: 12.5,
    wheelbaseMeters: 2.77,
  },
  wheels: {
    frontLeft: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: true },
    frontRight: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: true },
    rearLeft: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: false },
    rearRight: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: false },
  },
  splitMergedWheelMeshes: {
    spinMeshNames: [
      'Object_52', // tyre_fx (4輪タイヤ)
      'Object_41', // inner_rim (4輪インナーリム)
      'Object_43', // outer_rim (4輪アウターリム)
      'Object_50', // material_42 (左側スポーク FL/RL)
      'Object_51', // material_42 (右側スポーク FR/RR)
      'Object_54', // wheel_black (4輪ホイールトリム)
      'Object_55', // rotor (4輪ブレーキローター)
      'Object_37', // material (ローターセンターハット FL/RR)
    ],
    steerOnlyMeshNames: [
      'Object_31', // caliper (4輪ブレーキキャリパー: 前輪はステア追従・非回転)
      'Object_28', // badge (4輪キャリパーロゴ)
    ],
  },
  steeringWheelNodeName: '',
  steeringWheelRatio: 0,
};

/**
 * 作業ID 5-F1: さくら中央公園（噴水前広場脇）および駅前ロータリー広場へ配置する運転可能レトロ自転車の共通スペック。
 * - 原本 public/assets/vehicles/retro__bike.glb (370,527 Tris / 1.14MB / EXT_mesh_gpu_instancing + 草花ジオラマ) を
 *   事前最適化した public/assets/vehicles/optimized/retro__bike_opt.glb (24,333 Tris / 612KB / 全長 1.76m / Y=0接地 / +Z正面) を使用。
 * - 破損・爆発ダメージ完全除外（damageImmune: true）、castShadow: false、最高速 約 28 km/h (7.8 m/s)、
 *   軽快な小回り・軽い車体バンク・前後ホイール回転・ヘッドチューブ軸フロントフォーク/ハンドル/カゴ連動ステア対応。
 */
function createRetroBicycleConfig(
  id: string,
  displayName: string,
  initialPosition: { x: number; z: number },
  initialRotationY: number,
): HeroVehicleConfig {
  return {
    id,
    type: 'bicycle',
    assetId: 'retro__bike_opt',
    displayName,
    url: './assets/vehicles/optimized/retro__bike_opt.glb',
    targetLengthMeters: 1.76,
    modelForwardCorrectionY: 0,
    initialPosition,
    initialRotationY,
    colliderShrink: 0.78,
    placeholderDimensions: { width: 0.56, height: 1.14, length: 1.76 },
    castShadow: false,
    damageImmune: true,
    audioProfile: 'bicycle',
    lightLayout: {
      frontShape: 'round',
      frontOffset: { x: 0, y: 1.055, z: 0.42 },
      frontSize: { width: 0.06, height: 0.06, depth: 0.02 },
      frontHaloOffsetZ: 0.06,
      frontHaloScale: [0.44, 0.44],
      rearOffset: { x: 0, y: 0.56, z: -0.84 },
      rearSize: { width: 0.05, height: 0.04, depth: 0.02 },
      rearHaloOffsetZ: -0.05,
      rearHaloScale: [0.28, 0.22],
      hideMeshWhenOff: true,
      nativeFrontMaterialNames: ['RetroBikeHeadlightLens'],
    },
    handling: {
      maxForwardSpeed: 7.8, // ~28.1 km/h (自転車仕様: 25〜30 km/h)
      maxReverseSpeed: 1.6, // ~5.8 km/h (足蹴りバック)
      accelRate: 5.2,
      reverseAccel: 2.8,
      brakeDecel: 11.5,
      handbrakeDecel: 15.0,
      coastDrag: 0.52, // 軽快な惰性フリーホイール走行
      maxSteerAngle: 0.62, // 軽快な小回り（最小回転半径 ~1.5m）
      minHighSpeedSteer: 0.24,
      steerResponseSpeed: 7.6,
      wheelbaseMeters: 1.07,
      steerRampUpRate: 4.2,
      steerReturnRate: 7.2,
      steerInputCurveExp: 1.25,
      speedSteerHalfMs: 5.5,
    },
    lean: {
      maxRollRad: 0.24, // 約 13.7° の軽快な車体バンク
      speedRefMs: 6.0, // ~21.6 km/h で自然なフルバンク域
      responseRate: 6.5,
    },
    riderMount: {
      offsetY: 0.48, // Driving 姿勢の Hips(0.46m) を自転車サドル座面(~0.94m)へ自然に合わせる高さ
      offsetZ: -0.24, // サドル中心 (Z ≈ -0.245m)
      forwardLeanRad: 0.16, // 約 9° の自然なシティサイクル前傾姿勢
      animationName: 'Driving',
    },
    bicycleForkSteer: {
      steerNodeNames: ['Bicycle_Steer_Assembly', 'Bicycle_Headlight_Glass'],
      pivot: { x: 0, y: 0.77, z: 0.39 },
    },
    bicycleCrank: {
      sourceMeshName: 'Bicycle_Frame_Body',
      bottomBracket: { x: 0, y: 0.254, z: -0.0785 },
      initialLeftPedal: { x: 0.122, y: 0.364, z: -0.16 },
      initialRightPedal: { x: -0.122, y: 0.144, z: 0.003 },
      pedalLevelOffsetX: 0.637,
      leftGrip: { x: 0.248, y: 1.098, z: 0.223 },
      rightGrip: { x: -0.248, y: 1.095, z: 0.22 },
    },
    wheels: {
      frontLeft: {
        spinNodeNames: ['Bicycle_Wheel_Front'],
        steerOnlyNodeNames: [],
        steerable: true,
      },
      frontRight: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: true },
      rearLeft: {
        spinNodeNames: ['Bicycle_Wheel_Rear'],
        steerOnlyNodeNames: [],
        steerable: false,
      },
      rearRight: { spinNodeNames: [], steerOnlyNodeNames: [], steerable: false },
    },
    steeringWheelNodeName: '',
    steeringWheelRatio: 0,
  };
}

/** さくら中央公園（噴水前広場・西側遊歩道脇）配置のレトロ自転車 */
export const PARK_BICYCLE_VEHICLE_CONFIG: HeroVehicleConfig =
  createRetroBicycleConfig(
    'veh_retro_bicycle_park',
    'Retro Bicycle',
    { x: 46.8, z: -100.3 },
    Math.PI * 0.44,
  );

/** 中央駅前ロータリー広場（駅エントランス北脇）配置のレトロ自転車 */
export const STATION_BICYCLE_VEHICLE_CONFIG: HeroVehicleConfig =
  createRetroBicycleConfig(
    'veh_retro_bicycle_station',
    'Retro Bicycle',
    { x: -25.8, z: 100.6 },
    Math.PI * 0.12,
  );

/**
 * PHASE 5-VEH1: 路線バス（City Bus - rigged | РоАЗ-5236, 5,561 tris）。
 * - GLB 内蔵の巨大影プレーン ShadowPlane（7.6m×16.29m）を除外し、実車体（12.267m, -Z正面）を
 *   modelForwardCorrectionY = Math.PI で +Z 正面化。
 * - 全長 10.20m / 実車体幅 2.42m（ミラー含 2.66m）/ 全高 3.04m / Y=0 厳密接地。
 * - 独立4輪（Wheel_FL/FR/RL/RR）は非スキニングメッシュのため回転＆前輪操舵に完全対応（真円補正込み）。
 * - 駅前ロータリー東側バス乗降シェルター前（x=17.4, z=104.0, 北向き）へ待機配置。
 * - AI 路線バス 2 台と同一 GLB テンプレート（ジオメトリ・テクスチャ）を完全共有し追加 VRAM 0。
 */
export const CITY_BUS_VEHICLE_CONFIG: HeroVehicleConfig = {
  id: 'veh_city_bus_station',
  type: 'car',
  assetId: 'city_bus_-_rigged__-5236',
  displayName: '路線バス',
  url: './assets/vehicles/city_bus_-_rigged__-5236.glb',
  targetLengthMeters: 10.2,
  modelForwardCorrectionY: Math.PI,
  scaleMultiplier: { x: 1.04, y: 1.21, z: 1.0 },
  colliderWidthOverride: 2.42,
  initialPosition: { x: 17.4, z: 104.0 },
  initialRotationY: Math.PI,
  colliderShrink: 0.94,
  placeholderDimensions: { width: 2.42, height: 3.04, length: 10.2 },
  castShadow: false,
  audioProfile: 'bus',
  materialSanitizeProfile: 'city_bus',
  excludeNodeNames: ['ShadowPlane', 'ShadowPlane_RoAZ_5236_Shadow_0'],
  bodyHeightOverrideMeters: 3.04,
  cameraProfile: {
    baseDistance: 10.8,
    maxSpeedPullback: 1.7,
    targetHeight: 2.55,
    idealPitch: 0.27,
    minAllowedDistance: 3.4,
  },
  lightLayout: {
    frontShape: 'box',
    frontOffset: { x: 0.86, y: 0.84, z: 5.02 },
    frontSize: { width: 0.28, height: 0.14, depth: 0.04 },
    frontHaloOffsetZ: 0.12,
    frontHaloScale: [1.15, 0.86],
    rearOffset: { x: 0.88, y: 0.96, z: -5.02 },
    rearSize: { width: 0.24, height: 0.22, depth: 0.04 },
    rearHaloOffsetZ: -0.1,
    rearHaloScale: [0.95, 0.72],
    hideMeshWhenOff: true,
    nativeFrontMaterialNames: ['RoAZ_5236'],
  },
  handling: {
    maxForwardSpeed: 19.5, // ~70 km/h
    maxReverseSpeed: 5.0, // ~18 km/h
    accelRate: 6.2,
    reverseAccel: 3.8,
    brakeDecel: 16.5,
    handbrakeDecel: 24.0,
    coastDrag: 0.56,
    maxSteerAngle: 0.46,
    minHighSpeedSteer: 0.14,
    steerResponseSpeed: 4.8,
    wheelbaseMeters: 5.5,
  },
  lean: {
    // 大型車らしい緩やかな外傾ロール（負値でカーブ外側へ自然に傾く）
    maxRollRad: -0.042,
    speedRefMs: 16.5,
    responseRate: 4.0,
  },
  wheels: {
    frontLeft: {
      spinNodeNames: ['Wheel_FL'],
      steerOnlyNodeNames: [],
      steerable: true,
    },
    frontRight: {
      spinNodeNames: ['Wheel_FR'],
      steerOnlyNodeNames: [],
      steerable: true,
    },
    rearLeft: {
      spinNodeNames: ['Wheel_RL'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
    rearRight: {
      spinNodeNames: ['Wheel_RR'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
  },
  steeringWheelNodeName: '',
  steeringWheelRatio: 0,
};

/**
 * PHASE 5-VEH1: 観光バス（HCR Tourist Bus, 38,435 tris）。
 * - 元モデル（2.435m × 3.414m × 7.618m, +Z 正面）を全長 8.60m / 全幅 2.45m / 全高 3.36m へ正規化し、
 *   独立4輪（HCR_TBus_FL/FR/RL/RR_Wheel）は真円補正付きで回転＆前輪操舵、ステアリング（HCR_TBus_Steer_12）も連動。
 * - 駅前ロータリー西側・中央駅南口エントランス前（x=-17.4, z=104.0, 南向き）へ待機配置。
 */
export const TOURIST_BUS_VEHICLE_CONFIG: HeroVehicleConfig = {
  id: 'veh_tourist_bus_station',
  type: 'car',
  assetId: 'hcr_tourist_bus',
  displayName: '観光バス',
  url: './assets/vehicles/hcr_tourist_bus.glb',
  targetLengthMeters: 8.6,
  modelForwardCorrectionY: 0,
  scaleMultiplier: { x: 0.892, y: 0.872, z: 1.0 },
  initialPosition: { x: -17.4, z: 104.0 },
  initialRotationY: 0,
  colliderShrink: 0.94,
  placeholderDimensions: { width: 2.45, height: 3.36, length: 8.6 },
  castShadow: false,
  audioProfile: 'bus',
  materialSanitizeProfile: 'tourist_bus',
  bodyHeightOverrideMeters: 3.36,
  cameraProfile: {
    baseDistance: 10.4,
    maxSpeedPullback: 1.75,
    targetHeight: 2.75,
    idealPitch: 0.28,
    minAllowedDistance: 3.2,
  },
  lightLayout: {
    frontShape: 'box',
    frontOffset: { x: 0.88, y: 0.88, z: 4.24 },
    frontSize: { width: 0.34, height: 0.16, depth: 0.04 },
    frontHaloOffsetZ: 0.12,
    frontHaloScale: [1.18, 0.86],
    rearOffset: { x: 0.92, y: 1.02, z: -4.24 },
    rearSize: { width: 0.26, height: 0.28, depth: 0.04 },
    rearHaloOffsetZ: -0.1,
    rearHaloScale: [0.96, 0.74],
    hideMeshWhenOff: true,
  },
  handling: {
    maxForwardSpeed: 23.6, // ~85 km/h
    maxReverseSpeed: 5.5, // ~20 km/h
    accelRate: 7.4,
    reverseAccel: 4.2,
    brakeDecel: 18.0,
    handbrakeDecel: 26.0,
    coastDrag: 0.54,
    maxSteerAngle: 0.48,
    minHighSpeedSteer: 0.13,
    steerResponseSpeed: 5.1,
    wheelbaseMeters: 5.3,
  },
  lean: {
    maxRollRad: -0.048,
    speedRefMs: 18.5,
    responseRate: 4.2,
  },
  wheels: {
    frontLeft: {
      spinNodeNames: ['HCR_TBus_FL_Wheel_4'],
      steerOnlyNodeNames: [],
      steerable: true,
    },
    frontRight: {
      spinNodeNames: ['HCR_TBus_FR_Wheel_3'],
      steerOnlyNodeNames: [],
      steerable: true,
    },
    rearLeft: {
      spinNodeNames: ['HCR_TBus_RL_Wheel_6'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
    rearRight: {
      spinNodeNames: ['HCR_TBus_RR_Wheel_5'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
  },
  steeringWheelNodeName: 'HCR_TBus_Steer_12',
  steeringWheelRatio: 6.0,
};

/**
 * PHASE 5-VEH1: スーパーカー（Fictional supercar - V12 Goblin, 86,623 tris, 街全体で1台限定）。
 * - Three.js 0.170 非対応の KHR_materials_pbrSpecularGlossiness を標準 glTF 2.0 pbrMetallicRoughness へ変換済み。
 * - GLB 内蔵の巨大地面影プレーン car_shadow（約10m四方）を除外し、約1/40スケール・-Z正面を
 *   modelForwardCorrectionY = Math.PI ＋ 全長 4.60m / 全幅 2.03m / 全高 1.17m / Y=0 接地へ厳密正規化。
 * - 独立4輪（car_wheel_FL/FR/BL/BR）＋ブレーキキャリパー（car_brake_FL/FR/BL/BR）が完全連動。
 * - 中央南大通り・商業エリア西側路肩の目立つ駐車位置（x=-4.35, z=18.5, 北向き）へ1台限定配置。
 */
export const SUPERCAR_GOBLIN_VEHICLE_CONFIG: HeroVehicleConfig = {
  id: 'veh_supercar_v12_goblin',
  type: 'car',
  assetId: 'fictional_supercar_-_v12_goblin',
  displayName: 'スーパーカー',
  url: './assets/vehicles/fictional_supercar_-_v12_goblin.glb',
  targetLengthMeters: 4.6,
  modelForwardCorrectionY: Math.PI,
  scaleMultiplier: { x: 0.92, y: 1.0, z: 1.0 },
  initialPosition: { x: -4.35, z: 18.5 },
  initialRotationY: Math.PI,
  colliderShrink: 0.92,
  placeholderDimensions: { width: 2.03, height: 1.17, length: 4.6 },
  castShadow: false,
  audioProfile: 'supercar',
  materialSanitizeProfile: 'supercar',
  excludeNodeNames: ['car_shadow', 'car_shadow_car_shadow_0'],
  bodyHeightOverrideMeters: 1.17,
  cameraProfile: {
    baseDistance: 5.55,
    maxSpeedPullback: 1.55,
    targetHeight: 1.18,
    idealPitch: 0.2,
    minAllowedDistance: 1.75,
  },
  lightLayout: {
    frontShape: 'box',
    frontOffset: { x: 0.72, y: 0.56, z: 2.06 },
    frontSize: { width: 0.28, height: 0.075, depth: 0.03 },
    frontTiltX: -0.25,
    frontYaw: 0.22,
    frontHaloOffsetZ: 0.1,
    frontHaloScale: [0.96, 0.7],
    rearOffset: { x: 0.64, y: 0.62, z: -2.14 },
    rearSize: { width: 0.36, height: 0.068, depth: 0.03 },
    rearYaw: 0.1,
    rearHaloOffsetZ: -0.09,
    rearHaloScale: [0.92, 0.5],
    hideMeshWhenOff: true,
  },
  handling: {
    maxForwardSpeed: 52.8, // ~190 km/h
    maxReverseSpeed: 10.0, // ~36 km/h
    accelRate: 26.5,
    reverseAccel: 8.8,
    brakeDecel: 39.0,
    handbrakeDecel: 52.0,
    coastDrag: 0.92,
    maxSteerAngle: 0.58,
    minHighSpeedSteer: 0.1,
    steerResponseSpeed: 13.5,
    wheelbaseMeters: 2.72,
  },
  wheels: {
    frontLeft: {
      spinNodeNames: ['car_wheel_FL'],
      steerOnlyNodeNames: ['car_brake_FL'],
      steerable: true,
    },
    frontRight: {
      spinNodeNames: ['car_wheel_FR'],
      steerOnlyNodeNames: ['car_brake_FR'],
      steerable: true,
    },
    rearLeft: {
      spinNodeNames: ['car_wheel_BL'],
      steerOnlyNodeNames: ['car_brake_BL'],
      steerable: false,
    },
    rearRight: {
      spinNodeNames: ['car_wheel_BR'],
      steerOnlyNodeNames: ['car_brake_BR'],
      steerable: false,
    },
  },
  steeringWheelNodeName: '',
  steeringWheelRatio: 0,
};

/**
 * PHASE 5-VEH1: クラシックカー（FREE 1938/39 Vairogs v.2, 79,324 tris, 街全体で1台限定）。
 * - 元モデル（2.160m × 2.047m × 5.421m, +Z 正面）を全長 4.60m / 全幅 1.81m / 全高 1.62m / Y=0 接地へ正規化。
 * - 前輪は元モデルで +22.0° ステアしているため initialYawCorrection = -0.3837 rad で完全直進補正し、
 *   独立4輪回転＆前輪操舵（ブレーキドラム追従）＋ベークライト製ステアリング（Object_37）を連動。
 * - さくら中央公園・西側入口横の路肩駐車スペース（x=4.35, z=-102.0, 南向き）へ1台限定配置。
 */
export const CLASSIC_CAR_VEHICLE_CONFIG: HeroVehicleConfig = {
  id: 'veh_classic_vairogs',
  type: 'car',
  assetId: 'free_193839_vairogs_v.2_new_version',
  displayName: 'クラシックカー',
  url: './assets/vehicles/free_193839_vairogs_v.2_new_version.glb',
  targetLengthMeters: 4.6,
  modelForwardCorrectionY: 0,
  scaleMultiplier: { x: 0.985, y: 0.935, z: 1.0 },
  initialPosition: { x: 4.35, z: -102.0 },
  initialRotationY: 0,
  colliderShrink: 0.92,
  placeholderDimensions: { width: 1.81, height: 1.62, length: 4.6 },
  castShadow: false,
  audioProfile: 'classic',
  materialSanitizeProfile: 'classic_car',
  bodyHeightOverrideMeters: 1.62,
  cameraProfile: {
    baseDistance: 6.25,
    maxSpeedPullback: 1.25,
    targetHeight: 1.48,
    idealPitch: 0.23,
    minAllowedDistance: 1.85,
  },
  lightLayout: {
    frontShape: 'round',
    frontOffset: { x: 0.43, y: 0.65, z: 2.11 },
    frontSize: { width: 0.19, height: 0.19, depth: 0.03 },
    frontHaloOffsetZ: 0.09,
    frontHaloScale: [0.88, 0.82],
    rearOffset: { x: 0.64, y: 0.51, z: -2.04 },
    rearSize: { width: 0.14, height: 0.11, depth: 0.03 },
    rearHaloOffsetZ: -0.07,
    rearHaloScale: [0.68, 0.52],
    hideMeshWhenOff: true,
    nativeFrontMaterialNames: ['headlight_glass'],
    nativeRearMaterialNames: ['tail_light.010'],
  },
  handling: {
    maxForwardSpeed: 27.8, // ~100 km/h
    maxReverseSpeed: 6.0, // ~22 km/h
    accelRate: 9.8,
    reverseAccel: 5.0,
    brakeDecel: 19.5,
    handbrakeDecel: 28.0,
    coastDrag: 0.65,
    maxSteerAngle: 0.52,
    minHighSpeedSteer: 0.16,
    steerResponseSpeed: 6.4,
    wheelbaseMeters: 2.86,
  },
  lean: {
    // 1930年代サスペンションらしい少し柔らかめの外傾ロール挙動
    maxRollRad: -0.068,
    speedRefMs: 17.0,
    responseRate: 4.0,
  },
  wheels: {
    frontLeft: {
      spinNodeNames: ['Object_15', 'Object_16'],
      steerOnlyNodeNames: ['Object_14'],
      steerable: true,
      initialYawCorrection: -0.3837,
    },
    frontRight: {
      spinNodeNames: ['Object_22', 'Object_23'],
      steerOnlyNodeNames: ['Object_21'],
      steerable: true,
      initialYawCorrection: -0.3837,
    },
    rearLeft: {
      spinNodeNames: ['Object_25', 'Object_26'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
    rearRight: {
      spinNodeNames: ['Object_18', 'Object_19'],
      steerOnlyNodeNames: [],
      steerable: false,
    },
  },
  steeringWheelNodeName: 'Object_37',
  steeringWheelRatio: 6.5,
};

/** 運転可能な全車両リスト（既存6台 + PHASE 5-VEH1 新4車種 = 計10台） */
export const DRIVABLE_VEHICLES: readonly HeroVehicleConfig[] = [
  HERO_VEHICLE_CONFIG,
  SPORTS_CAR_VEHICLE_CONFIG,
  BIKE_VEHICLE_CONFIG,
  SUPERCAR_VEHICLE_CONFIG,
  PARK_BICYCLE_VEHICLE_CONFIG,
  STATION_BICYCLE_VEHICLE_CONFIG,
  CITY_BUS_VEHICLE_CONFIG,
  TOURIST_BUS_VEHICLE_CONFIG,
  SUPERCAR_GOBLIN_VEHICLE_CONFIG,
  CLASSIC_CAR_VEHICLE_CONFIG,
];
