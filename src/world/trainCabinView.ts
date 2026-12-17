import * as THREE from 'three';
import type { TimeOfDayMode } from './timeOfDay';

export type TrainCabinDirection = 'to_takeshiba' | 'to_city';

export interface TrainCabinViewController {
  readonly beginRide: (
    direction: TrainCabinDirection,
    timeOfDay: TimeOfDayMode,
    aspect: number,
  ) => void;
  readonly endRide: () => void;
  readonly isActive: () => boolean;
  readonly resize: (aspect: number) => void;
  readonly update: (
    dt: number,
    progress01: number,
    timeOfDay: TimeOfDayMode,
  ) => void;
  readonly render: (renderer: THREE.WebGLRenderer) => void;
  readonly dispose: () => void;
}

interface CabinSkyPalette {
  readonly bgHex: number;
  readonly fogHex: number;
  readonly hemiSkyHex: number;
  readonly hemiGroundHex: number;
  readonly hemiIntensity: number;
  readonly sunHex: number;
  readonly sunIntensity: number;
  readonly seaHex: number;
  readonly buildingTintHex: number;
  readonly windowGlow: number;
}

const SKY_PALETTES: Readonly<Record<TimeOfDayMode, CabinSkyPalette>> = {
  morning: {
    bgHex: 0x9bd0f5,
    fogHex: 0xc2e2fa,
    hemiSkyHex: 0xfff5e4,
    hemiGroundHex: 0x7c93ad,
    hemiIntensity: 1.25,
    sunHex: 0xffe8c2,
    sunIntensity: 1.55,
    seaHex: 0x2a76a6,
    buildingTintHex: 0xdce4ee,
    windowGlow: 0.08,
  },
  day: {
    bgHex: 0x7ec2f4,
    fogHex: 0xb7dcf7,
    hemiSkyHex: 0xf4f9ff,
    hemiGroundHex: 0x8ea0b5,
    hemiIntensity: 1.35,
    sunHex: 0xfff8eb,
    sunIntensity: 1.65,
    seaHex: 0x1e6fa3,
    buildingTintHex: 0xd8e0ea,
    windowGlow: 0.0,
  },
  sunset: {
    bgHex: 0xe68b67,
    fogHex: 0xf2b088,
    hemiSkyHex: 0xffd1b0,
    hemiGroundHex: 0x6f5a6e,
    hemiIntensity: 1.15,
    sunHex: 0xff9b54,
    sunIntensity: 1.65,
    seaHex: 0x3b4d78,
    buildingTintHex: 0xc4b0b8,
    windowGlow: 0.45,
  },
  night: {
    bgHex: 0x0c1932,
    fogHex: 0x132444,
    hemiSkyHex: 0xb8d4f5,
    hemiGroundHex: 0x3a4a63,
    hemiIntensity: 1.05,
    sunHex: 0xdce8ff,
    sunIntensity: 0.65,
    seaHex: 0x0b223d,
    buildingTintHex: 0x26354d,
    windowGlow: 1.0,
  },
};

const CABIN_LENGTH = 15.2;
const CABIN_HALF_W = 1.44;
const CABIN_HEIGHT = 2.48;
const SCROLL_SPAN = 180;
const SCROLL_SPEED_MPS = 26.0;
const POLE_COUNT = 16;
const BUILDING_COUNT = 26;
const STRAP_COUNT = 18;
const CLOUD_COUNT = 8;

interface BuildingSlot {
  side: number;
  baseX: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

interface CloudSlot {
  side: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
}

/**
 * PHASE 6-TRAIN1b:
 * iPad Air 60FPS 維持のため超軽量・独立 Three.js シーンで構築した明るい「日本の通勤電車内＆車窓ビュー」。
 * - 初回乗車時に 1 回だけ遅延初期化し、ジオメトリ・マテリアルを何度でも使い回す。
 * - 非乗車時は update / render を一切実行せず追加ドローコール 0 を保つ。
 * - 車内（ベンチシート・つり革・手すり・両開きドア・ドア上 LCD 案内パネル・明るいLED照明）と
 *   左右の大窓から流れる街並み・高架・海辺（東京湾＆吊り橋シルエット）＋控えめな車体揺れを表現。
 */
export function createTrainCabinViewController(): TrainCabinViewController {
  let initialized = false;
  let active = false;
  let disposed = false;

  let cabinScene: THREE.Scene | null = null;
  let cabinCamera: THREE.PerspectiveCamera | null = null;
  let cabinRig: THREE.Group | null = null;
  let hemiLight: THREE.HemisphereLight | null = null;
  let sunLight: THREE.DirectionalLight | null = null;
  let interiorLight: THREE.PointLight | null = null;

  let lcdCanvas: HTMLCanvasElement | null = null;
  let lcdCtx: CanvasRenderingContext2D | null = null;
  let lcdTexture: THREE.CanvasTexture | null = null;
  let lastLcdKey = '';

  let seaMat: THREE.MeshStandardMaterial | null = null;
  let buildingMat: THREE.MeshStandardMaterial | null = null;
  let buildingWinMat: THREE.MeshStandardMaterial | null = null;

  let polesInst: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial> | null = null;
  let poleZs: number[] = [];
  let buildingsInst: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial> | null = null;
  let buildingWinsInst: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial> | null = null;
  let buildingSlots: BuildingSlot[] = [];
  let cloudsInst: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial> | null = null;
  let cloudSlots: CloudSlot[] = [];
  let bayBridgeGroup: THREE.Group | null = null;

  let strapCordInst: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial> | null = null;
  let strapRingInst: THREE.InstancedMesh<THREE.TorusGeometry, THREE.MeshStandardMaterial> | null = null;
  const strapPositions: Array<{ x: number; z: number; phase: number }> = [];

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];

  const dummyObj = new THREE.Object3D();
  const baseCamPos = new THREE.Vector3(-0.32, 1.46, 2.35);
  const baseLookAt = new THREE.Vector3(1.18, 1.32, -1.65);
  const scratchLook = new THREE.Vector3();

  let currentDirection: TrainCabinDirection = 'to_takeshiba';
  let currentTimeOfDay: TimeOfDayMode = 'day';
  let rideElapsedSec = 0;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTexs.push(t);
    return t;
  };

  const redrawLcd = (
    direction: TrainCabinDirection,
    soonPhase: boolean,
  ): void => {
    const key = `${direction}_${soonPhase ? 'soon' : 'next'}`;
    if (key === lastLcdKey || !lcdCtx || !lcdTexture) return;
    lastLcdKey = key;

    const ctx = lcdCtx;
    ctx.fillStyle = '#0b192c';
    ctx.fillRect(0, 0, 512, 128);

    // 上部路線カラーライン（ゆりかもめ風ブルー＆エメラルド）
    ctx.fillStyle = direction === 'to_takeshiba' ? '#0ea5e9' : '#10b981';
    ctx.fillRect(0, 0, 512, 26);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px "Hiragino Sans", "Noto Sans JP", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      direction === 'to_takeshiba'
        ? '🚃 たけしばせん（竹芝線）'
        : '🚃 ちゅうおうえき いき',
      14,
      13,
      290,
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#fef08a';
    ctx.fillText(
      soonPhase ? 'まもなく とうちゃく' : 'うんてんちゅう',
      498,
      13,
      180,
    );

    // メイン案内テキスト（ひらがな併記）
    const mainText =
      direction === 'to_takeshiba'
        ? soonPhase
          ? 'まもなく たけしば（竹芝）'
          : 'つぎは たけしば（竹芝）'
        : soonPhase
          ? 'まもなく もとのまち（中央駅）'
          : 'つぎは もとのまち（中央駅）';

    ctx.textAlign = 'center';
    ctx.fillStyle = soonPhase ? '#fde047' : '#f8fafc';
    ctx.font = 'bold 34px "Hiragino Sans", "Noto Sans JP", sans-serif';
    ctx.fillText(mainText, 256, 70, 456);

    // 下部ルートインジケータ
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(24, 100, 464, 18);
    ctx.fillStyle = direction === 'to_takeshiba' ? '#38bdf8' : '#34d399';
    ctx.fillRect(24, 100, soonPhase ? 410 : 210, 18);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px "Hiragino Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(direction === 'to_takeshiba' ? 'もとのまち' : 'たけしば', 32, 109);
    ctx.textAlign = 'right';
    ctx.fillText(direction === 'to_takeshiba' ? 'たけしば' : 'もとのまち', 480, 109);

    lcdTexture.needsUpdate = true;
  };

  const applyTimeOfDayPalette = (mode: TimeOfDayMode): void => {
    currentTimeOfDay = mode;
    if (!cabinScene || !hemiLight || !sunLight) return;
    const p = SKY_PALETTES[mode];
    cabinScene.background = new THREE.Color(p.bgHex);
    cabinScene.fog = new THREE.Fog(p.fogHex, 48, 175);
    hemiLight.color.setHex(p.hemiSkyHex);
    hemiLight.groundColor.setHex(p.hemiGroundHex);
    hemiLight.intensity = p.hemiIntensity;
    sunLight.color.setHex(p.sunHex);
    sunLight.intensity = p.sunIntensity;
    if (seaMat) {
      seaMat.color.setHex(p.seaHex);
    }
    if (buildingMat) {
      buildingMat.color.setHex(p.buildingTintHex);
    }
    if (buildingWinMat) {
      buildingWinMat.emissiveIntensity = p.windowGlow * 1.15;
    }
    if (interiorLight) {
      interiorLight.intensity = mode === 'night' ? 2.8 : 1.75;
    }
  };

  const ensureInitialized = (aspect: number): void => {
    if (initialized || disposed) return;
    initialized = true;

    const sc = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(
      54,
      Math.max(0.5, aspect),
      0.1,
      260,
    );
    cabinScene = sc;
    cabinCamera = cam;

    // 明るい車内＋窓外の自然光
    hemiLight = new THREE.HemisphereLight(0xf4f9ff, 0x8ea0b5, 1.35);
    sc.add(hemiLight);

    sunLight = new THREE.DirectionalLight(0xfff8eb, 1.6);
    sunLight.position.set(18, 22, 12);
    sc.add(sunLight);

    interiorLight = new THREE.PointLight(0xfffaf0, 2.2, 16, 1.2);
    interiorLight.position.set(0, 2.22, 0.2);
    sc.add(interiorLight);

    // =======================================================================
    // 1. 明るい日本の通勤電車インテリア（軽量・高視認性・castShadow=false）
    // =======================================================================
    const rig = new THREE.Group();
    rig.name = 'TrainCabinRig';
    sc.add(rig);
    cabinRig = rig;

    const wallMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        roughness: 0.65,
        metalness: 0.05,
      }),
    );
    const ceilingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.72,
        metalness: 0.04,
      }),
    );
    const floorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.82,
        metalness: 0.06,
      }),
    );
    const yellowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.55,
        metalness: 0.04,
      }),
    );
    const seatBlueMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        roughness: 0.85,
        metalness: 0.02,
      }),
    );
    const seatAccentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        roughness: 0.82,
        metalness: 0.02,
      }),
    );
    const steelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd1d9e4,
        roughness: 0.26,
        metalness: 0.82,
      }),
    );
    const darkFrameMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.45,
        metalness: 0.45,
      }),
    );
    const ledPanelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(0xfffdf5),
        emissiveIntensity: 1.25,
        roughness: 0.2,
        metalness: 0.0,
      }),
    );
    const glassMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      }),
    );
    const strapCordMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.7,
        metalness: 0.1,
      }),
    );
    const strapRingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.32,
        metalness: 0.05,
      }),
    );

    // 床面＆天井＆前後妻壁
    const floor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(CABIN_HALF_W * 2, 0.08, CABIN_LENGTH)),
      floorMat,
    );
    floor.position.set(0, -0.04, 0);
    rig.add(floor);

    const ceiling = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(CABIN_HALF_W * 2, 0.12, CABIN_LENGTH)),
      ceilingMat,
    );
    ceiling.position.set(0, CABIN_HEIGHT + 0.06, 0);
    rig.add(ceiling);

    // 天井 LED ライン照明（2列）
    const ledGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.03, CABIN_LENGTH - 1.2));
    for (const lx of [-0.52, 0.52]) {
      const led = new THREE.Mesh(ledGeo, ledPanelMat);
      led.position.set(lx, CABIN_HEIGHT - 0.015, 0);
      rig.add(led);
    }

    // 前後の妻壁（貫通扉風ディテール）
    const endWallGeo = trackGeo(
      new THREE.BoxGeometry(CABIN_HALF_W * 2, CABIN_HEIGHT, 0.12),
    );
    const endDoorGeo = trackGeo(new THREE.BoxGeometry(0.92, 2.08, 0.16));
    const endDoorWinGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.85, 0.18));
    for (const ez of [-CABIN_LENGTH * 0.5, CABIN_LENGTH * 0.5]) {
      const ew = new THREE.Mesh(endWallGeo, wallMat);
      ew.position.set(0, CABIN_HEIGHT * 0.5, ez);
      rig.add(ew);

      const ed = new THREE.Mesh(endDoorGeo, steelMat);
      ed.position.set(0, 1.04, ez);
      rig.add(ed);

      const ewGlass = new THREE.Mesh(endDoorWinGeo, glassMat);
      ewGlass.position.set(0, 1.46, ez);
      rig.add(ewGlass);
    }

    // 左右側壁（大きな窓を開口させた下部腰板・上部幕板・窓柱＋両開きドア）
    const lowerWallGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.86, CABIN_LENGTH));
    const upperWallGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.52, CABIN_LENGTH));
    const pillarGeo = trackGeo(new THREE.BoxGeometry(0.11, 1.12, 0.24));
    const doorFrameGeo = trackGeo(new THREE.BoxGeometry(0.09, 2.02, 1.42));
    const doorSeamGeo = trackGeo(new THREE.BoxGeometry(0.11, 1.98, 0.035));
    const doorYellowGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.015, 1.36));
    const windowGlassGeo = trackGeo(new THREE.BoxGeometry(0.02, 1.1, 3.25));

    const doorZs = [-4.2, 0.4, 4.8];
    const pillarZs = [-6.8, -5.0, -3.4, -0.4, 1.2, 4.0, 5.6, 6.8];
    const windowCenters = [-5.9, -1.9, 2.6, 6.2];

    for (const side of [-1, 1]) {
      const wx = side * CABIN_HALF_W;
      const lowerWall = new THREE.Mesh(lowerWallGeo, wallMat);
      lowerWall.position.set(wx, 0.43, 0);
      rig.add(lowerWall);

      const upperWall = new THREE.Mesh(upperWallGeo, wallMat);
      upperWall.position.set(wx, CABIN_HEIGHT - 0.26, 0);
      rig.add(upperWall);

      for (const pz of pillarZs) {
        const p = new THREE.Mesh(pillarGeo, wallMat);
        p.position.set(wx, 1.41, pz);
        rig.add(p);
      }

      for (const wz of windowCenters) {
        const g = new THREE.Mesh(windowGlassGeo, glassMat);
        g.position.set(wx, 1.41, wz);
        rig.add(g);
      }

      for (const dz of doorZs) {
        // 両開きステンレスドア（下部パネル＋窓枠表現）
        const doorLower = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.09, 0.88, 1.38)),
          steelMat,
        );
        doorLower.position.set(wx - side * 0.01, 0.44, dz);
        rig.add(doorLower);

        const doorTop = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.09, 0.22, 1.38)),
          steelMat,
        );
        doorTop.position.set(wx - side * 0.01, 1.92, dz);
        rig.add(doorTop);

        const seam = new THREE.Mesh(doorSeamGeo, darkFrameMat);
        seam.position.set(wx - side * 0.02, 1.0, dz);
        rig.add(seam);

        // ドア横の縦フレーム
        for (const dfz of [-0.68, 0.68]) {
          const df = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.09, 2.02, 0.08)),
            steelMat,
          );
          df.position.set(wx - side * 0.01, 1.01, dz + dfz);
          rig.add(df);
        }

        // ドア足元の黄色い点字安全ライン
        const yStrip = new THREE.Mesh(doorYellowGeo, yellowMat);
        yStrip.position.set(wx - side * 0.2, 0.008, dz);
        rig.add(yStrip);
      }
    }
    // unused doorFrameGeo guard: keep geometry tracked only if used -> dispose unused ref by using for outer trim
    for (const dz of doorZs) {
      const trim = new THREE.Mesh(doorFrameGeo, glassMat);
      trim.position.set(CABIN_HALF_W + 0.03, 1.01, dz);
      rig.add(trim);
    }

    // ロングベンチシート（左右の窓下）
    const seatBaseGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.34, 2.86));
    const seatCushionGeo = trackGeo(new THREE.BoxGeometry(0.5, 0.11, 2.88));
    const seatBackGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.48, 2.86));
    const dividerGeo = trackGeo(new THREE.BoxGeometry(0.48, 0.84, 0.05));
    const seatZCenters = [-1.9, 2.6, -5.9];

    for (const side of [-1, 1]) {
      const sx = side * (CABIN_HALF_W - 0.28);
      for (const sz of seatZCenters) {
        const base = new THREE.Mesh(seatBaseGeo, steelMat);
        base.position.set(sx, 0.17, sz);
        rig.add(base);

        const cushion = new THREE.Mesh(seatCushionGeo, seatBlueMat);
        cushion.position.set(sx - side * 0.02, 0.39, sz);
        rig.add(cushion);

        const back = new THREE.Mesh(seatBackGeo, seatAccentMat);
        back.position.set(side * (CABIN_HALF_W - 0.1), 0.68, sz);
        back.rotation.z = side * 0.12;
        rig.add(back);

        // 袖仕切りパネル（ドア横の金属仕切り）
        for (const endSign of [-1, 1]) {
          const div = new THREE.Mesh(dividerGeo, steelMat);
          div.position.set(sx, 0.44, sz + endSign * 1.44);
          rig.add(div);
        }
      }
    }

    // 手すり棒（天井横パイプ 2 本＋ドア横縦スタンションポール）
    const overheadRailGeo = trackGeo(
      new THREE.CylinderGeometry(0.018, 0.018, CABIN_LENGTH - 0.8, 8),
    );
    overheadRailGeo.rotateX(Math.PI / 2);
    for (const rx of [-0.82, 0.82]) {
      const rail = new THREE.Mesh(overheadRailGeo, steelMat);
      rail.position.set(rx, 2.04, 0);
      rig.add(rail);
    }

    const vertPoleGeo = trackGeo(
      new THREE.CylinderGeometry(0.018, 0.018, CABIN_HEIGHT - 0.06, 8),
    );
    for (const side of [-1, 1]) {
      for (const vz of [-3.35, -0.45, 1.15, 4.05]) {
        const vp = new THREE.Mesh(vertPoleGeo, steelMat);
        vp.position.set(side * 0.92, CABIN_HEIGHT * 0.5, vz);
        rig.add(vp);
      }
    }

    // つり革（InstancedMesh 2 DC・揺れアニメーション対応）
    strapPositions.length = 0;
    for (let i = 0; i < STRAP_COUNT; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const idxInSide = Math.floor(i / 2);
      const z = -5.6 + idxInSide * 1.38;
      strapPositions.push({
        x: side * 0.82,
        z,
        phase: idxInSide * 0.45 + (side > 0 ? 0.6 : 0),
      });
    }
    const cordGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.24, 0.016));
    const ringGeo = trackGeo(new THREE.TorusGeometry(0.052, 0.011, 6, 12));
    strapCordInst = new THREE.InstancedMesh(cordGeo, strapCordMat, STRAP_COUNT);
    strapRingInst = new THREE.InstancedMesh(ringGeo, strapRingMat, STRAP_COUNT);
    strapCordInst.frustumCulled = false;
    strapRingInst.frustumCulled = false;
    rig.add(strapCordInst);
    rig.add(strapRingInst);

    // ドア上の案内 LCD パネル（右側中央ドア dz = 0.4 の真上・カメラ正面視界内）
    lcdCanvas = document.createElement('canvas');
    lcdCanvas.width = 512;
    lcdCanvas.height = 128;
    lcdCtx = lcdCanvas.getContext('2d');
    lcdTexture = trackTex(new THREE.CanvasTexture(lcdCanvas));
    lcdTexture.colorSpace = THREE.SRGBColorSpace;
    lcdTexture.needsUpdate = true;

    const lcdMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: lcdTexture,
      }),
    );
    const lcdBezel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.05, 0.34, 1.18)),
      darkFrameMat,
    );
    lcdBezel.position.set(CABIN_HALF_W - 0.07, 2.16, 0.4);
    rig.add(lcdBezel);

    const lcdScreen = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.12, 0.28)),
      lcdMat,
    );
    lcdScreen.position.set(CABIN_HALF_W - 0.1, 2.16, 0.4);
    lcdScreen.rotation.y = -Math.PI / 2;
    rig.add(lcdScreen);

    // =======================================================================
    // 2. 車窓の流れる背景（高架防音壁・架線柱・街並みビル・海辺＆吊り橋・雲）
    // =======================================================================
    // 高架の左右コンクリート防音壁（連続バー）
    const parapetMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9aa5b4,
        roughness: 0.88,
        metalness: 0.05,
      }),
    );
    const parapetGeo = trackGeo(new THREE.BoxGeometry(0.35, 0.85, 220));
    for (const side of [-1, 1]) {
      const parapet = new THREE.Mesh(parapetGeo, parapetMat);
      parapet.position.set(side * 2.65, 0.25, 0);
      sc.add(parapet);
    }

    // 東京湾の海面バックドロップ（右側・遠くまで広がる穏やかな海）
    seaMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e6fa3,
        roughness: 0.24,
        metalness: 0.18,
      }),
    );
    const seaPlane = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(260, 320)),
      seaMat,
    );
    seaPlane.rotation.x = -Math.PI / 2;
    seaPlane.position.set(95, -8.5, 0);
    sc.add(seaPlane);

    // 陸地ベース（左側市街地側）
    const landMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x718096,
        roughness: 0.92,
        metalness: 0.04,
      }),
    );
    const landPlane = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(180, 320)),
      landMat,
    );
    landPlane.rotation.x = -Math.PI / 2;
    landPlane.position.set(-72, -8.3, 0);
    sc.add(landPlane);

    // 高架架線柱（InstancedMesh 1 DC・テンポ良く後ろへ流れる）
    const poleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.55,
        metalness: 0.5,
      }),
    );
    const poleGeo = trackGeo(new THREE.BoxGeometry(0.22, 6.2, 0.22));
    polesInst = new THREE.InstancedMesh(poleGeo, poleMat, POLE_COUNT);
    polesInst.frustumCulled = false;
    poleZs = [];
    for (let i = 0; i < POLE_COUNT; i += 1) {
      poleZs.push(-SCROLL_SPAN * 0.5 + (i * SCROLL_SPAN) / POLE_COUNT);
    }
    sc.add(polesInst);

    // 街並みビル群＆夜間窓明かり（InstancedMesh 2 DC）
    buildingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8e0ea,
        roughness: 0.72,
        metalness: 0.12,
      }),
    );
    buildingWinMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x60a5fa,
        emissive: new THREE.Color(0xfff1c1),
        emissiveIntensity: 0.0,
        roughness: 0.25,
        metalness: 0.35,
      }),
    );
    const bGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    buildingsInst = new THREE.InstancedMesh(bGeo, buildingMat, BUILDING_COUNT);
    buildingWinsInst = new THREE.InstancedMesh(
      bGeo,
      buildingWinMat,
      BUILDING_COUNT,
    );
    buildingsInst.frustumCulled = false;
    buildingWinsInst.frustumCulled = false;
    buildingSlots = [];
    for (let i = 0; i < BUILDING_COUNT; i += 1) {
      // 右側(海側)は抜け感を残し手前〜中距離に点在、左側(街側)はビル群を並べる
      const isSeaSide = i % 3 === 0;
      const side = isSeaSide ? 1 : -1;
      const seed = (i * 37 + 13) % 100;
      const w = 7 + (seed % 9);
      const h = isSeaSide ? 14 + (seed % 22) : 16 + (seed % 30);
      const d = 8 + ((seed * 3) % 10);
      const baseX = isSeaSide
        ? 22 + (seed % 26)
        : -(14 + (seed % 24));
      const z = -SCROLL_SPAN * 0.5 + (i * SCROLL_SPAN) / BUILDING_COUNT;
      buildingSlots.push({ side, baseX, z, w, h, d });
    }
    sc.add(buildingsInst);
    sc.add(buildingWinsInst);

    // 遠景の湾岸つり橋（レインボーブリッジ風の象徴シルエット・海側）
    bayBridgeGroup = new THREE.Group();
    const bridgeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        emissive: new THREE.Color(0xe0f2fe),
        emissiveIntensity: 0.18,
        roughness: 0.5,
        metalness: 0.35,
      }),
    );
    const bridgeDeck = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.4, 1.4, 96)),
      bridgeMat,
    );
    bridgeDeck.position.set(0, 6, 0);
    bayBridgeGroup.add(bridgeDeck);
    for (const tz of [-24, 24]) {
      const tower = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.6, 26, 2.6)),
        bridgeMat,
      );
      tower.position.set(0, 12, tz);
      bayBridgeGroup.add(tower);
    }
    bayBridgeGroup.position.set(78, -6.5, -24);
    sc.add(bayBridgeGroup);

    // 浮かぶ白い雲（InstancedMesh 1 DC）
    const cloudMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
      }),
    );
    cloudsInst = new THREE.InstancedMesh(bGeo, cloudMat, CLOUD_COUNT);
    cloudsInst.frustumCulled = false;
    cloudSlots = [];
    for (let i = 0; i < CLOUD_COUNT; i += 1) {
      const side = i % 2 === 0 ? 1 : -1;
      cloudSlots.push({
        side,
        x: side * (42 + (i % 4) * 18),
        y: 18 + (i % 3) * 6,
        z: -SCROLL_SPAN * 0.5 + (i * SCROLL_SPAN) / CLOUD_COUNT,
        sx: 9 + (i % 3) * 5,
        sy: 2.2 + (i % 2) * 1.1,
      });
    }
    sc.add(cloudsInst);

    applyTimeOfDayPalette(currentTimeOfDay);
    redrawLcd(currentDirection, false);
    updateWorldInstances(0, 0);
  };

  const updateWorldInstances = (dt: number, progress01: number): void => {
    const stepZ = dt * SCROLL_SPEED_MPS;
    const halfSpan = SCROLL_SPAN * 0.5;

    // 架線柱スクロール
    if (polesInst) {
      for (let i = 0; i < poleZs.length; i += 1) {
        let z = poleZs[i] + stepZ;
        if (z > halfSpan) z -= SCROLL_SPAN;
        poleZs[i] = z;
        const side = i % 2 === 0 ? 1 : -1;
        dummyObj.position.set(side * 2.85, 2.8, z);
        dummyObj.rotation.set(0, 0, 0);
        dummyObj.scale.set(1, 1, 1);
        dummyObj.updateMatrix();
        polesInst.setMatrixAt(i, dummyObj.matrix);
      }
      polesInst.instanceMatrix.needsUpdate = true;
    }

    // ビル群スクロール（海側ビルは竹芝寄りでは海が開けるように配置）
    if (buildingsInst && buildingWinsInst) {
      for (let i = 0; i < buildingSlots.length; i += 1) {
        const b = buildingSlots[i];
        b.z += stepZ;
        if (b.z > halfSpan) b.z -= SCROLL_SPAN;
        // 行き後半（竹芝接近）は海側の手前ビルを遠ざけて東京湾の開放感を強調
        const seaOpenFactor =
          currentDirection === 'to_takeshiba' ? progress01 : 1 - progress01;
        const xOffset = b.side > 0 ? seaOpenFactor * 26 : 0;
        const x = b.baseX + xOffset;
        const y = -8.3 + b.h * 0.5;
        dummyObj.position.set(x, y, b.z);
        dummyObj.rotation.set(0, 0, 0);
        dummyObj.scale.set(b.w, b.h, b.d);
        dummyObj.updateMatrix();
        buildingsInst.setMatrixAt(i, dummyObj.matrix);

        // 窓ガラス帯（わずかに前面へ出してZ-fighting防止）
        dummyObj.position.set(x - b.side * (b.w * 0.5 + 0.06), y + 0.4, b.z);
        dummyObj.scale.set(0.1, b.h * 0.72, b.d * 0.78);
        dummyObj.updateMatrix();
        buildingWinsInst.setMatrixAt(i, dummyObj.matrix);
      }
      buildingsInst.instanceMatrix.needsUpdate = true;
      buildingWinsInst.instanceMatrix.needsUpdate = true;
    }

    // 湾岸つり橋シルエットのゆっくりしたパララックス
    if (bayBridgeGroup) {
      const bridgeOffset =
        currentDirection === 'to_takeshiba'
          ? -32 + progress01 * 56
          : 24 - progress01 * 56;
      bayBridgeGroup.position.z = bridgeOffset;
    }

    // 雲のゆっくりした流れ
    if (cloudsInst) {
      for (let i = 0; i < cloudSlots.length; i += 1) {
        const c = cloudSlots[i];
        c.z += stepZ * 0.25;
        if (c.z > halfSpan) c.z -= SCROLL_SPAN;
        dummyObj.position.set(c.x, c.y, c.z);
        dummyObj.rotation.set(0, 0, 0);
        dummyObj.scale.set(c.sx, c.sy, c.sx * 0.55);
        dummyObj.updateMatrix();
        cloudsInst.setMatrixAt(i, dummyObj.matrix);
      }
      cloudsInst.instanceMatrix.needsUpdate = true;
    }

    // つり革のゆらゆら揺れ（ガタンゴトン連動）
    if (strapCordInst && strapRingInst) {
      for (let i = 0; i < strapPositions.length; i += 1) {
        const s = strapPositions[i];
        const swayZ =
          Math.sin(rideElapsedSec * 3.8 + s.phase) * 0.14 +
          Math.sin(rideElapsedSec * 7.6 + s.phase * 0.7) * 0.04;
        const swayX = Math.cos(rideElapsedSec * 2.4 + s.phase) * 0.05;

        // 紐部分
        dummyObj.position.set(
          s.x + Math.sin(swayZ) * 0.11,
          2.02 - Math.cos(swayZ) * 0.11,
          s.z,
        );
        dummyObj.rotation.set(swayX, 0, swayZ);
        dummyObj.scale.set(1, 1, 1);
        dummyObj.updateMatrix();
        strapCordInst.setMatrixAt(i, dummyObj.matrix);

        // リング部分
        dummyObj.position.set(
          s.x + Math.sin(swayZ) * 0.26,
          2.02 - Math.cos(swayZ) * 0.26,
          s.z,
        );
        dummyObj.rotation.set(swayX, Math.PI * 0.5, swayZ);
        dummyObj.scale.set(1, 1, 1);
        dummyObj.updateMatrix();
        strapRingInst.setMatrixAt(i, dummyObj.matrix);
      }
      strapCordInst.instanceMatrix.needsUpdate = true;
      strapRingInst.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    beginRide: (
      direction: TrainCabinDirection,
      timeOfDay: TimeOfDayMode,
      aspect: number,
    ) => {
      currentDirection = direction;
      rideElapsedSec = 0;
      ensureInitialized(aspect);
      applyTimeOfDayPalette(timeOfDay);
      redrawLcd(direction, false);
      if (cabinCamera) {
        cabinCamera.aspect = Math.max(0.5, aspect);
        cabinCamera.updateProjectionMatrix();
      }
      active = true;
    },
    endRide: () => {
      active = false;
    },
    isActive: () => active,
    resize: (aspect: number) => {
      if (!cabinCamera) return;
      cabinCamera.aspect = Math.max(0.5, aspect);
      cabinCamera.updateProjectionMatrix();
    },
    update: (dt: number, progress01: number, timeOfDay: TimeOfDayMode) => {
      if (!active || !cabinRig || !cabinCamera) return;
      const safeDt = Math.min(0.08, Math.max(0, dt));
      rideElapsedSec += safeDt;

      if (timeOfDay !== currentTimeOfDay) {
        applyTimeOfDayPalette(timeOfDay);
      }

      // 後半（58% 以降）で「まもなく ○○」表示へ切り替え
      redrawLcd(currentDirection, progress01 >= 0.58);

      // 控えめな車体揺れ（ガタンゴトン周期＋微振動）
      const bobY =
        Math.sin(rideElapsedSec * 5.6) * 0.014 +
        Math.sin(rideElapsedSec * 11.2) * 0.006;
      const swayX = Math.sin(rideElapsedSec * 2.1) * 0.022;
      const rollZ = Math.sin(rideElapsedSec * 2.1 + 0.6) * 0.011;
      cabinRig.position.set(swayX, bobY, 0);
      cabinRig.rotation.set(0, 0, rollZ);

      // 乗客目線カメラ：ドア上 LCD・つり革・ベンチシート・車窓のすべてがバランス良く入る構図
      cabinCamera.position.set(
        baseCamPos.x + swayX * 0.75,
        baseCamPos.y + bobY * 0.85,
        baseCamPos.z,
      );
      scratchLook.set(
        baseLookAt.x + Math.sin(rideElapsedSec * 0.55) * 0.16,
        baseLookAt.y + Math.sin(rideElapsedSec * 0.9) * 0.03,
        baseLookAt.z + Math.cos(rideElapsedSec * 0.45) * 0.14,
      );
      cabinCamera.lookAt(scratchLook);

      updateWorldInstances(safeDt, progress01);
    },
    render: (renderer: THREE.WebGLRenderer) => {
      if (!active || !cabinScene || !cabinCamera) return;
      renderer.render(cabinScene, cabinCamera);
    },
    dispose: () => {
      disposed = true;
      active = false;
      for (const g of ownedGeos) g.dispose();
      ownedGeos.length = 0;
      for (const m of ownedMats) m.dispose();
      ownedMats.length = 0;
      for (const t of ownedTexs) t.dispose();
      ownedTexs.length = 0;
      cabinScene = null;
      cabinCamera = null;
      cabinRig = null;
      lcdCanvas = null;
      lcdCtx = null;
      lcdTexture = null;
      polesInst = null;
      buildingsInst = null;
      buildingWinsInst = null;
      cloudsInst = null;
      strapCordInst = null;
      strapRingInst = null;
      bayBridgeGroup = null;
    },
  };
}
