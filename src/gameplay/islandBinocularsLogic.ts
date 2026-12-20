/**
 * PHASE 6-ISLAND1b: しおかぜ灯台「観光用そうがんきょう」の純粋計算リーフモジュール。
 * - Three.js や他モジュールに一切依存しない（循環参照・TDZ ゼロ、Node 単体テスト直接実行可）。
 * - 視線ベクトル規約（camera.lookAt と完全一致）:
 *   dx = -sin(yaw) * cos(pitch), dy = sin(pitch), dz = -cos(yaw) * cos(pitch)
 *   → yaw = 0 は北 (-Z, 0° きた)、yaw = -PI/2 は東 (+X, 90° ひがし)、
 *     yaw = PI は南 (+Z, 180° みなみ)、yaw = +PI/2 は西 (-X, 270° にし)
 */

export type BinocularZoomLevel = 1 | 2 | 4;

export const BINOCULAR_DEFAULT_TPS_FOV_DEG = 55;

export const BINOCULAR_ZOOM_FOV_DEG: Readonly<Record<BinocularZoomLevel, number>> = {
  1: 50,
  2: 26,
  4: 13,
};

export const BINOCULAR_MIN_PITCH_RAD = -0.55;
export const BINOCULAR_MAX_PITCH_RAD = 0.32;

/** PHASE 6-ISLAND2a: 鏡筒・手すり・岩肌の映り込みを防ぐ前方＋上方オフセット (m) */
export const BINOCULAR_CAM_FORWARD_OFFSET_M = 0.58;
export const BINOCULAR_CAM_UP_OFFSET_M = 0.18;

export interface BinocularCameraPosOut {
  x: number;
  y: number;
  z: number;
}

/**
 * PHASE 6-ISLAND2a: 双眼鏡覗き込み時のクリーンなカメラ位置を算出する（ゼロアロケーション）。
 * 設置座標より視線水平方向へわずかに前方・上方へオフセットし、手すりや台座・鏡筒の映り込みを防ぐ。
 */
export function computeBinocularCameraPosition(
  specX: number,
  specZ: number,
  deckY: number,
  deckOffsetY: number,
  eyeHeightOffset: number,
  yawRad: number,
  out: BinocularCameraPosOut,
): BinocularCameraPosOut {
  const horizFx = -Math.sin(yawRad);
  const horizFz = -Math.cos(yawRad);
  out.x = specX + horizFx * BINOCULAR_CAM_FORWARD_OFFSET_M;
  out.y = deckY + deckOffsetY + eyeHeightOffset + BINOCULAR_CAM_UP_OFFSET_M;
  out.z = specZ + horizFz * BINOCULAR_CAM_FORWARD_OFFSET_M;
  return out;
}

export interface BinocularLandmarkDef {
  readonly id: string;
  readonly label: string;
  readonly subtitle: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly angularRadiusDeg: number;
}

export interface BinocularDetectedLandmark {
  readonly id: string;
  readonly label: string;
  readonly subtitle: string;
  readonly angleDeg: number;
}

export interface BinocularCompassInfo {
  readonly headingDeg: number;
  readonly cardinalLabel: string;
}

export const ISLAND_BINOCULAR_STATIC_LANDMARKS: readonly BinocularLandmarkDef[] = [
  {
    id: 'fuji',
    label: '🗻 ふじさん',
    subtitle: 'にほんいち の やま！ とおくの そらに くっきり みえるよ',
    x: -290.0,
    y: 58.0,
    z: -420.0,
    angularRadiusDeg: 11.0,
  },
  {
    id: 'cove',
    label: '🏴‍☠️ かいぞくの いりえ',
    subtitle: 'おおきな いわの もん の おくに たからが あるかも！',
    x: 44.5,
    y: 2.5,
    z: 2.0,
    angularRadiusDeg: 10.0,
  },
  {
    id: 'takeshiba_sea',
    label: '🚢 たけしば ほうこう の うみ',
    subtitle: 'ふねで わたってきた とうきょうわん の ほうこう だよ',
    x: -130.0,
    y: 0.0,
    z: 145.0,
    angularRadiusDeg: 12.0,
  },
  {
    id: 'beach',
    label: '🏖️ しろすな ビーチ',
    subtitle: 'しろい すなはま と カラフルな パラソル が ならんでるよ',
    x: 6.0,
    y: 1.0,
    z: 34.0,
    angularRadiusDeg: 10.0,
  },
  {
    id: 'pier',
    label: '⚓ しおかぜ さんばし',
    subtitle: 'おおきな かいぞくせん が とまっている きの さんばし だよ',
    x: -34.0,
    y: 2.5,
    z: 54.0,
    angularRadiusDeg: 9.5,
  },
];

const CARDINAL_LABELS_8: readonly string[] = [
  'きた',
  'ほくとう',
  'ひがし',
  'なんとう',
  'みなみ',
  'なんせい',
  'にし',
  'ほくせい',
];

export function wrapBinocularYaw(yawRad: number): number {
  let y = yawRad;
  while (y > Math.PI) y -= Math.PI * 2;
  while (y < -Math.PI) y += Math.PI * 2;
  return y;
}

export function clampBinocularPitch(pitchRad: number): number {
  return Math.max(
    BINOCULAR_MIN_PITCH_RAD,
    Math.min(BINOCULAR_MAX_PITCH_RAD, pitchRad),
  );
}

export function getBinocularFovDeg(zoom: BinocularZoomLevel): number {
  return BINOCULAR_ZOOM_FOV_DEG[zoom];
}

export function getBinocularPanScale(zoom: BinocularZoomLevel): number {
  if (zoom === 4) return 0.28;
  if (zoom === 2) return 0.52;
  return 1.0;
}

/**
 * 双眼鏡 yaw からコンパス方位角（0=きた, 90=ひがし, 180=みなみ, 270=にし）とひらがな表記を返す。
 */
export function formatBinocularCompass(yawRad: number): BinocularCompassInfo {
  const rawDeg = (-yawRad * 180) / Math.PI;
  const headingDeg = ((Math.round(rawDeg) % 360) + 360) % 360;
  const idx = Math.round(headingDeg / 45) % 8;
  return {
    headingDeg,
    cardinalLabel: CARDINAL_LABELS_8[idx],
  };
}

/**
 * 視線単位方向ベクトルとランドマーク方向とのなす角から、中央付近に捉えた主要ランドマークを検出する。
 * - 沖合を回遊中のホオジロザメ（sharkPos）もライブ座標で自動認識。
 */
export function detectBinocularLandmark(
  camX: number,
  camY: number,
  camZ: number,
  yawRad: number,
  pitchRad: number,
  zoom: BinocularZoomLevel,
  sharkPos: { readonly x: number; readonly y: number; readonly z: number } | null,
): BinocularDetectedLandmark | null {
  const cosP = Math.cos(pitchRad);
  const fx = -Math.sin(yawRad) * cosP;
  const fy = Math.sin(pitchRad);
  const fz = -Math.cos(yawRad) * cosP;
  const zoomFactor = zoom === 4 ? 0.58 : zoom === 2 ? 0.78 : 1.0;

  let best: BinocularDetectedLandmark | null = null;
  let bestAngle = Infinity;

  const evaluateTarget = (
    id: string,
    label: string,
    subtitle: string,
    tx: number,
    ty: number,
    tz: number,
    baseRadiusDeg: number,
  ) => {
    const dx = tx - camX;
    const dy = ty - camY;
    const dz = tz - camZ;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const dot = Math.max(
      -1,
      Math.min(1, (dx * fx + dy * fy + dz * fz) / len),
    );
    const angleDeg = (Math.acos(dot) * 180) / Math.PI;
    const thresholdDeg = baseRadiusDeg * zoomFactor;
    if (angleDeg <= thresholdDeg && angleDeg < bestAngle) {
      bestAngle = angleDeg;
      best = {
        id,
        label,
        subtitle,
        angleDeg: Math.round(angleDeg * 10) / 10,
      };
    }
  };

  if (sharkPos) {
    evaluateTarget(
      'shark',
      '🦈 ホオジロザメ',
      'おきあい を ゆっくり およいで いる おおきな サメ だよ！',
      sharkPos.x,
      sharkPos.y,
      sharkPos.z,
      9.0,
    );
  }

  for (let i = 0; i < ISLAND_BINOCULAR_STATIC_LANDMARKS.length; i += 1) {
    const lm = ISLAND_BINOCULAR_STATIC_LANDMARKS[i];
    evaluateTarget(
      lm.id,
      lm.label,
      lm.subtitle,
      lm.x,
      lm.y,
      lm.z,
      lm.angularRadiusDeg,
    );
  }

  return best;
}
