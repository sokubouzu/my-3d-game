import * as THREE from 'three';
import { CITY_METRICS, type CollisionWorld } from '../world/collisionWorld';
import {
  applySharedMetalPbr,
  mergeSimpleGeometries,
} from '../world/infraGeometry';
import type { PropImpactSystem } from '../world/propImpactSystem';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from '../world/sharedPbrTextures';
import { createRadialGlowTexture } from '../world/streetLights';

export type TrafficAxis = 'NS' | 'EW';
export type SignalColor = 'green' | 'yellow' | 'red';
export type PedSignalState = 'green' | 'blink' | 'red';

export interface TrafficLightSnapshot {
  nsVehicle: SignalColor;
  ewVehicle: SignalColor;
  nsPedestrian: PedSignalState;
  ewPedestrian: PedSignalState;
  phaseRemainingSec: number;
}

const GREEN_DURATION_SEC = 15.0;
const PED_BLINK_BEFORE_YELLOW_SEC = 3.0;
const YELLOW_DURATION_SEC = 3.0;
const ALL_RED_DURATION_SEC = 1.5;

const HALF_CYCLE_SEC =
  GREEN_DURATION_SEC + YELLOW_DURATION_SEC + ALL_RED_DURATION_SEC; // 19.5s
const FULL_CYCLE_SEC = HALF_CYCLE_SEC * 2; // 39.0s

const LIT_GREEN_COLOR = new THREE.Color(0x00e896);
const LIT_YELLOW_COLOR = new THREE.Color(0xffbe0b);
const LIT_RED_COLOR = new THREE.Color(0xff2e3b);
const UNLIT_LENS_COLOR = new THREE.Color(0x282d33);
const UNLIT_EMISSIVE = new THREE.Color(0x000000);

interface VehicleSignalMaterials {
  green: THREE.MeshStandardMaterial;
  yellow: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
}

interface PedSignalMaterials {
  green: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
}

/**
 * 3-B / PHASE 5-G4c: 日本式交差点信号機モデル（4隅の支柱・車道張り出しアーム・
 * 横型3灯LEDドット車両信号・縦型2灯人型ピクトグラム歩行者信号・交差点名プレート）
 * および 青(15s) -> 黄(3s) -> 全赤(1.5s) -> 赤(19.5s) の信号サイクル制御。
 *
 * 5-G4c 最適化:
 * - 支柱・アーム・灯器・庇・制御箱へ共有512px亜鉛メッキ鋼/塗装金属 PBR を適用。
 * - 全静的パーツ＆灯火レンズを InstancedMesh バッチ化（92 DC -> 19 DC, castShadow = false）。
 */
export class TrafficLightController {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;
  private readonly root: THREE.Group;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly instancedMeshes: THREE.InstancedMesh[] = [];
  private readonly poleColliderIds: string[] = [];

  private readonly nsVehMats: VehicleSignalMaterials;
  private readonly ewVehMats: VehicleSignalMaterials;
  private readonly nsPedMats: PedSignalMaterials;
  private readonly ewPedMats: PedSignalMaterials;

  private readonly haloMatGreen: THREE.SpriteMaterial;
  private readonly haloMatYellow: THREE.SpriteMaterial;
  private readonly haloMatRed: THREE.SpriteMaterial;
  private readonly nsVehHalos: {
    green: THREE.Sprite[];
    yellow: THREE.Sprite[];
    red: THREE.Sprite[];
  } = {
    green: [],
    yellow: [],
    red: [],
  };
  private readonly ewVehHalos: {
    green: THREE.Sprite[];
    yellow: THREE.Sprite[];
    red: THREE.Sprite[];
  } = {
    green: [],
    yellow: [],
    red: [],
  };

  private cycleTime = 0;
  private nsVehicle: SignalColor = 'green';
  private ewVehicle: SignalColor = 'red';
  private nsPedestrian: PedSignalState = 'green';
  private ewPedestrian: PedSignalState = 'red';
  private phaseRemainingSec = GREEN_DURATION_SEC;
  private lastAppliedKey = '';
  private nightFactor = 0;

  constructor(
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    sharedPbr?: SharedPbrTexturePack,
    propImpactSystem?: PropImpactSystem,
  ) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;
    this.root = new THREE.Group();
    this.root.name = 'JapaneseTrafficLights';

    // 5-G4c: 車両LEDドット網目 (128px) & 歩行者赤止まれ/青進め人型ピクトグラム (128px×2)
    const vehLedDotTex = createVehicleLedDotTexture(128);
    const pedStopTex = createPedestrianPictogramTexture(128, 'stop');
    const pedWalkTex = createPedestrianPictogramTexture(128, 'walk');
    this.textures.push(vehLedDotTex, pedStopTex, pedWalkTex);

    this.nsVehMats = this.createVehicleMaterials(vehLedDotTex);
    this.ewVehMats = this.createVehicleMaterials(vehLedDotTex);
    this.nsPedMats = this.createPedMaterials(pedStopTex, pedWalkTex);
    this.ewPedMats = this.createPedMaterials(pedStopTex, pedWalkTex);

    const haloTex = createRadialGlowTexture(
      64,
      'rgba(255, 255, 255, 0.95)',
      'rgba(255, 255, 255, 0.38)',
      'rgba(255, 255, 255, 0.0)',
    );
    this.textures.push(haloTex);

    const makeHaloMat = (color: THREE.Color) => {
      const mat = new THREE.SpriteMaterial({
        map: haloTex,
        color: color.clone(),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: true,
      });
      this.materials.push(mat);
      return mat;
    };
    this.haloMatGreen = makeHaloMat(LIT_GREEN_COLOR);
    this.haloMatYellow = makeHaloMat(LIT_YELLOW_COLOR);
    this.haloMatRed = makeHaloMat(LIT_RED_COLOR);

    this.buildIntersectionPoles(sharedPbr, propImpactSystem);
    this.scene.add(this.root);

    this.updateSignals(0);
  }

  public setNightFactor(factor: number): void {
    const clamped = Math.max(0, Math.min(1, factor));
    if (Math.abs(clamped - this.nightFactor) < 0.005) return;
    this.nightFactor = clamped;
    const haloOpacity = clamped * 0.78;
    this.haloMatGreen.opacity = haloOpacity;
    this.haloMatYellow.opacity = haloOpacity;
    this.haloMatRed.opacity = haloOpacity;
    // 発光強度とハロー可視状態を再適用
    this.lastAppliedKey = '';
    this.updateSignals(this.cycleTime);
  }

  public update(dt: number): void {
    if (dt <= 0) return;
    this.cycleTime = (this.cycleTime + dt) % FULL_CYCLE_SEC;
    this.updateSignals(this.cycleTime);
  }

  public getVehicleSignal(axis: TrafficAxis): SignalColor {
    return axis === 'NS' ? this.nsVehicle : this.ewVehicle;
  }

  public getPedestrianSignal(axis: TrafficAxis): PedSignalState {
    return axis === 'NS' ? this.nsPedestrian : this.ewPedestrian;
  }

  /**
   * 横断歩道へ新規進入してよいか（青点灯中のみ許可、点滅中・赤は待機）。
   */
  public canPedestrianStartCrossing(axis: TrafficAxis): boolean {
    return this.getPedestrianSignal(axis) === 'green';
  }

  public getSnapshot(): TrafficLightSnapshot {
    return {
      nsVehicle: this.nsVehicle,
      ewVehicle: this.ewVehicle,
      nsPedestrian: this.nsPedestrian,
      ewPedestrian: this.ewPedestrian,
      phaseRemainingSec: this.phaseRemainingSec,
    };
  }

  public getHudLabel(): string {
    const ns =
      this.nsVehicle === 'green' ? '青' : this.nsVehicle === 'yellow' ? '黄' : '赤';
    const ew =
      this.ewVehicle === 'green' ? '青' : this.ewVehicle === 'yellow' ? '黄' : '赤';
    return `南北:${ns} / 東西:${ew} (${Math.ceil(this.phaseRemainingSec)}s)`;
  }

  private updateSignals(t: number): void {
    if (t < GREEN_DURATION_SEC) {
      this.nsVehicle = 'green';
      this.ewVehicle = 'red';
      this.phaseRemainingSec = GREEN_DURATION_SEC - t;
      this.nsPedestrian =
        this.phaseRemainingSec <= PED_BLINK_BEFORE_YELLOW_SEC ? 'blink' : 'green';
      this.ewPedestrian = 'red';
    } else if (t < GREEN_DURATION_SEC + YELLOW_DURATION_SEC) {
      this.nsVehicle = 'yellow';
      this.ewVehicle = 'red';
      this.nsPedestrian = 'red';
      this.ewPedestrian = 'red';
      this.phaseRemainingSec = GREEN_DURATION_SEC + YELLOW_DURATION_SEC - t;
    } else if (t < HALF_CYCLE_SEC) {
      this.nsVehicle = 'red';
      this.ewVehicle = 'red';
      this.nsPedestrian = 'red';
      this.ewPedestrian = 'red';
      this.phaseRemainingSec = HALF_CYCLE_SEC - t;
    } else if (t < HALF_CYCLE_SEC + GREEN_DURATION_SEC) {
      this.nsVehicle = 'red';
      this.ewVehicle = 'green';
      this.phaseRemainingSec = HALF_CYCLE_SEC + GREEN_DURATION_SEC - t;
      this.nsPedestrian = 'red';
      this.ewPedestrian =
        this.phaseRemainingSec <= PED_BLINK_BEFORE_YELLOW_SEC ? 'blink' : 'green';
    } else if (t < HALF_CYCLE_SEC + GREEN_DURATION_SEC + YELLOW_DURATION_SEC) {
      this.nsVehicle = 'red';
      this.ewVehicle = 'yellow';
      this.nsPedestrian = 'red';
      this.ewPedestrian = 'red';
      this.phaseRemainingSec =
        HALF_CYCLE_SEC + GREEN_DURATION_SEC + YELLOW_DURATION_SEC - t;
    } else {
      this.nsVehicle = 'red';
      this.ewVehicle = 'red';
      this.nsPedestrian = 'red';
      this.ewPedestrian = 'red';
      this.phaseRemainingSec = FULL_CYCLE_SEC - t;
    }

    const blinkOn = Math.floor(t * 2.5) % 2 === 0;
    const key = `${this.nsVehicle}|${this.ewVehicle}|${this.nsPedestrian}|${this.ewPedestrian}|${blinkOn ? 1 : 0}`;
    if (key === this.lastAppliedKey) return;
    this.lastAppliedKey = key;

    this.applyVehicleMaterials(this.nsVehMats, this.nsVehHalos, this.nsVehicle);
    this.applyVehicleMaterials(this.ewVehMats, this.ewVehHalos, this.ewVehicle);
    this.applyPedMaterials(this.nsPedMats, this.nsPedestrian, blinkOn);
    this.applyPedMaterials(this.ewPedMats, this.ewPedestrian, blinkOn);
  }

  private applyVehicleMaterials(
    mats: VehicleSignalMaterials,
    halos: { green: THREE.Sprite[]; yellow: THREE.Sprite[]; red: THREE.Sprite[] },
    color: SignalColor,
  ): void {
    const intensity = 2.2 + this.nightFactor * 2.4;
    const showHalos = this.nightFactor > 0.04;
    setLensState(mats.green, color === 'green', LIT_GREEN_COLOR, intensity);
    setLensState(mats.yellow, color === 'yellow', LIT_YELLOW_COLOR, intensity);
    setLensState(mats.red, color === 'red', LIT_RED_COLOR, intensity);

    for (let i = 0; i < halos.green.length; i += 1) {
      halos.green[i].visible = showHalos && color === 'green';
    }
    for (let i = 0; i < halos.yellow.length; i += 1) {
      halos.yellow[i].visible = showHalos && color === 'yellow';
    }
    for (let i = 0; i < halos.red.length; i += 1) {
      halos.red[i].visible = showHalos && color === 'red';
    }
  }

  private applyPedMaterials(
    mats: PedSignalMaterials,
    state: PedSignalState,
    blinkOn: boolean,
  ): void {
    const intensity = 2.0 + this.nightFactor * 2.2;
    const greenLit = state === 'green' || (state === 'blink' && blinkOn);
    const redLit = state === 'red';
    setLensState(mats.green, greenLit, LIT_GREEN_COLOR, intensity);
    setLensState(mats.red, redLit, LIT_RED_COLOR, intensity);
  }

  private createVehicleMaterials(
    ledDotTex: THREE.CanvasTexture,
  ): VehicleSignalMaterials {
    const makeLens = () => {
      const mat = new THREE.MeshStandardMaterial({
        color: UNLIT_LENS_COLOR.clone(),
        map: ledDotTex,
        emissive: UNLIT_EMISSIVE.clone(),
        emissiveMap: ledDotTex,
        emissiveIntensity: 0,
        roughness: 0.24,
        metalness: 0.08,
        envMapIntensity: 0.85,
      });
      this.materials.push(mat);
      return mat;
    };
    return {
      green: makeLens(),
      yellow: makeLens(),
      red: makeLens(),
    };
  }

  private createPedMaterials(
    stopTex: THREE.CanvasTexture,
    walkTex: THREE.CanvasTexture,
  ): PedSignalMaterials {
    const makeLens = (tex: THREE.CanvasTexture) => {
      const mat = new THREE.MeshStandardMaterial({
        color: UNLIT_LENS_COLOR.clone(),
        map: tex,
        emissive: UNLIT_EMISSIVE.clone(),
        emissiveMap: tex,
        emissiveIntensity: 0,
        roughness: 0.26,
        metalness: 0.06,
        envMapIntensity: 0.82,
      });
      this.materials.push(mat);
      return mat;
    };
    return {
      green: makeLens(walkTex),
      red: makeLens(stopTex),
    };
  }

  private buildIntersectionPoles(
    sharedPbr?: SharedPbrTexturePack,
    propImpactSystem?: PropImpactSystem,
  ): void {
    // 共有マテリアル（5-G4c: 共有512px亜鉛メッキ鋼・塗装金属 PBR 適用）
    const poleMat = applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x939ba4,
        roughness: sharedPbr ? 0.92 : 0.42,
        metalness: 0.72,
      }),
      sharedPbr,
      0.48,
      0.88,
    );
    const housingMat = applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xc2c8ce,
        roughness: sharedPbr ? 0.94 : 0.48,
        metalness: 0.28,
      }),
      sharedPbr,
      0.24,
      0.82,
    );
    const visorMat = applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x262b31,
        roughness: sharedPbr ? 1.0 : 0.65,
        metalness: 0.22,
      }),
      sharedPbr,
      0.26,
      0.76,
    );
    const controlBoxMat = applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xd4d8dc,
        roughness: sharedPbr ? 0.95 : 0.55,
        metalness: 0.22,
      }),
      sharedPbr,
      0.22,
      0.8,
    );

    // 5-G4c: 日本式交差点名プレート（「さくら中央交差点 / Sakura Chuo」、256x64 CanvasTexture）
    const namePlateTex = createIntersectionNamePlateTexture();
    this.textures.push(namePlateTex);
    const namePlateFaceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: namePlateTex,
      roughness: 0.42,
      metalness: 0.08,
      envMapIntensity: 0.84,
    });

    this.materials.push(
      poleMat,
      housingMat,
      visorMat,
      controlBoxMat,
      namePlateFaceMat,
    );

    // -----------------------------------------------------------------------
    // 共有ジオメトリ（M1 iPad Air 最適化：結合＋InstancedMesh で 92 DC -> 19 DC）
    // -----------------------------------------------------------------------
    const poleH = 5.6;
    const armLen = 3.5;

    // 1. 支柱＋根元フランジ・アンカー台座＋上部キャップ＋車道張り出しアーム＋斜材ブレース＋取付カラー (1 DC)
    const poleAssemblyParts: THREE.BufferGeometry[] = [];
    const mainPole = new THREE.CylinderGeometry(0.085, 0.11, poleH, 12);
    mainPole.translate(0, poleH * 0.5, 0);
    poleAssemblyParts.push(mainPole);

    const anchorPlate = new THREE.CylinderGeometry(0.22, 0.24, 0.05, 8);
    anchorPlate.translate(0, 0.025, 0);
    poleAssemblyParts.push(anchorPlate);

    const baseFlange = new THREE.CylinderGeometry(0.155, 0.195, 0.14, 12);
    baseFlange.translate(0, 0.11, 0);
    poleAssemblyParts.push(baseFlange);

    const poleCap = new THREE.CylinderGeometry(0.05, 0.095, 0.06, 12);
    poleCap.translate(0, poleH + 0.03, 0);
    poleAssemblyParts.push(poleCap);

    const arm = new THREE.CylinderGeometry(0.055, 0.065, armLen, 10);
    arm.rotateZ(Math.PI / 2);
    arm.translate(armLen * 0.5, 5.15, 0);
    poleAssemblyParts.push(arm);

    const armCollar = new THREE.CylinderGeometry(0.115, 0.115, 0.18, 12);
    armCollar.translate(0, 5.15, 0);
    poleAssemblyParts.push(armCollar);

    const brace = new THREE.CylinderGeometry(0.032, 0.032, 1.35, 8);
    brace.rotateZ(-Math.PI / 3);
    brace.translate(0.6, 4.78, 0);
    poleAssemblyParts.push(brace);

    const poleAssemblyGeo = mergeSimpleGeometries(poleAssemblyParts, true);

    // 2. 制御ボックス（雨除け庇・取付バンド付き）
    const ctrlParts: THREE.BufferGeometry[] = [];
    const ctrlMain = new THREE.BoxGeometry(0.24, 0.44, 0.18);
    ctrlParts.push(ctrlMain);
    const ctrlRoof = new THREE.BoxGeometry(0.27, 0.03, 0.21);
    ctrlRoof.translate(0, 0.23, 0.01);
    ctrlParts.push(ctrlRoof);
    const boxGeo = mergeSimpleGeometries(ctrlParts, true);

    // 3. 車両用横型3灯ボディ（背面取付金具含む）
    const vehBodyParts: THREE.BufferGeometry[] = [];
    vehBodyParts.push(new THREE.BoxGeometry(1.22, 0.42, 0.28));
    const vehMount = new THREE.BoxGeometry(0.22, 0.16, 0.16);
    vehMount.translate(0, 0, -0.18);
    vehBodyParts.push(vehMount);
    const vehHousingGeo = mergeSimpleGeometries(vehBodyParts, true);

    const vehFaceGeo = new THREE.BoxGeometry(1.14, 0.34, 0.04);
    // +Z 正面向き円形レンズ（U/V 正立・LEDドット網目が正しく正立表示される）
    const vehLensGeo = new THREE.CircleGeometry(0.126, 20);
    const vehVisorGeo = new THREE.CylinderGeometry(
      0.142,
      0.142,
      0.24,
      14,
      1,
      true,
      Math.PI * 0.4,
      Math.PI * 1.2,
    );
    vehVisorGeo.rotateX(Math.PI / 2);

    // 4. 交差点名プレート（背面アルミ＋アーム吊り下げブラケット2本 / 正面表示面）
    const plateBackParts: THREE.BufferGeometry[] = [];
    plateBackParts.push(new THREE.BoxGeometry(1.18, 0.3, 0.024));
    for (const bx of [-0.38, 0.38]) {
      const strap = new THREE.BoxGeometry(0.045, 0.16, 0.03);
      strap.translate(bx, 0.21, -0.025);
      plateBackParts.push(strap);
    }
    const namePlateBackGeo = mergeSimpleGeometries(plateBackParts, true);
    const namePlateFaceGeo = new THREE.PlaneGeometry(1.14, 0.265);

    // 5. 歩行者用縦型2灯ボディ＋日本式角型フード庇＋正立角型LED面
    const pedBodyParts: THREE.BufferGeometry[] = [];
    pedBodyParts.push(new THREE.BoxGeometry(0.32, 0.68, 0.22));
    const pedBracket = new THREE.BoxGeometry(0.12, 0.12, 0.18);
    pedBracket.translate(0, 0, -0.16);
    pedBodyParts.push(pedBracket);
    const pedHousingGeo = mergeSimpleGeometries(pedBodyParts, true);

    // 正立角型 LED パネル（+Z 正面、人型ピクトグラムが確実に正立描画される）
    const pedLensGeo = new THREE.PlaneGeometry(0.21, 0.21);

    // 日本式歩行者信号の角型上庇＋左右側庇＋黒縁ベゼル
    const pedVisorParts: THREE.BufferGeometry[] = [];
    const pedBezel = new THREE.BoxGeometry(0.24, 0.24, 0.02);
    pedBezel.translate(0, 0, -0.006);
    pedVisorParts.push(pedBezel);
    const hoodTop = new THREE.BoxGeometry(0.24, 0.018, 0.14);
    hoodTop.translate(0, 0.115, 0.068);
    pedVisorParts.push(hoodTop);
    for (const sx of [-0.112, 0.112]) {
      const hoodSide = new THREE.BoxGeometry(0.016, 0.14, 0.12);
      hoodSide.translate(sx, 0.046, 0.056);
      pedVisorParts.push(hoodSide);
    }
    const pedVisorGeo = mergeSimpleGeometries(pedVisorParts, true);

    this.geometries.push(
      poleAssemblyGeo,
      boxGeo,
      vehHousingGeo,
      vehFaceGeo,
      vehLensGeo,
      vehVisorGeo,
      namePlateBackGeo,
      namePlateFaceGeo,
      pedHousingGeo,
      pedLensGeo,
      pedVisorGeo,
    );

    /**
     * 日本の左側通行交差点 4 隅配置（座標・向き・コライダーは既存仕様を完全維持）:
     * - SE (+6.7, +6.7): N_IN (南下 +Z) 用 -> 腕を -X へ張り出し、灯器を北 (-Z, yaw=PI) 向き
     * - NW (-6.7, -6.7): S_IN (北上 -Z) 用 -> 腕を +X へ張り出し、灯器を南 (+Z, yaw=0) 向き
     * - NE (+6.7, -6.7): W_IN (東進 +X) 用 -> 腕を +Z へ張り出し、灯器を西 (-X, yaw=-PI/2) 向き
     * - SW (-6.7, +6.7): E_IN (西進 -X) 用 -> 腕を -Z へ張り出し、灯器を東 (+X, yaw=+PI/2) 向き
     */
    const poleSpecs: ReadonlyArray<{
      id: string;
      x: number;
      z: number;
      yaw: number;
      axis: TrafficAxis;
      pedYawNS: number;
      pedYawEW: number;
    }> = [
      {
        id: 'traffic_light_pole_se',
        x: 6.7,
        z: 6.7,
        yaw: Math.PI,
        axis: 'NS',
        pedYawNS: Math.PI,
        pedYawEW: -Math.PI / 2,
      },
      {
        id: 'traffic_light_pole_nw',
        x: -6.7,
        z: -6.7,
        yaw: 0,
        axis: 'NS',
        pedYawNS: 0,
        pedYawEW: Math.PI / 2,
      },
      {
        id: 'traffic_light_pole_ne',
        x: 6.7,
        z: -6.7,
        yaw: -Math.PI / 2,
        axis: 'EW',
        pedYawNS: 0,
        pedYawEW: -Math.PI / 2,
      },
      {
        id: 'traffic_light_pole_sw',
        x: -6.7,
        z: 6.7,
        yaw: Math.PI / 2,
        axis: 'EW',
        pedYawNS: Math.PI,
        pedYawEW: Math.PI / 2,
      },
    ];

    const baseY = CITY_METRICS.sidewalkHeight;
    const poleCount = poleSpecs.length; // 4

    const createInst = (
      name: string,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      count: number,
      receiveShadow = true,
    ): THREE.InstancedMesh => {
      const inst = new THREE.InstancedMesh(geo, mat, count);
      inst.name = name;
      inst.castShadow = false;
      inst.receiveShadow = receiveShadow;
      inst.frustumCulled = false;
      this.root.add(inst);
      this.instancedMeshes.push(inst);
      return inst;
    };

    const poleInst = createInst('TrafficPolesAssembly', poleAssemblyGeo, poleMat, poleCount);
    const ctrlBoxInst = createInst('TrafficControlBoxes', boxGeo, controlBoxMat, poleCount);
    const vehHousingInst = createInst('TrafficVehHousings', vehHousingGeo, housingMat, poleCount);
    const vehFaceInst = createInst('TrafficVehFaces', vehFaceGeo, visorMat, poleCount, false);
    const vehVisorInst = createInst('TrafficVehVisors', vehVisorGeo, visorMat, poleCount * 3, false);
    const namePlateBackInst = createInst('TrafficNamePlateBacks', namePlateBackGeo, housingMat, poleCount);
    const namePlateFaceInst = createInst('TrafficNamePlateFaces', namePlateFaceGeo, namePlateFaceMat, poleCount, false);
    const pedHousingInst = createInst('TrafficPedHousings', pedHousingGeo, housingMat, poleCount * 2);
    const pedVisorInst = createInst('TrafficPedVisors', pedVisorGeo, visorMat, poleCount * 4, false);

    // 信号灯火レンズ InstancedMesh（南北/東西 × 信号色、既存マテリアル共有でサイクル制御そのまま）
    const nsVehGreenInst = createInst('TrafficVehLens_NS_G', vehLensGeo, this.nsVehMats.green, 2, false);
    const nsVehYellowInst = createInst('TrafficVehLens_NS_Y', vehLensGeo, this.nsVehMats.yellow, 2, false);
    const nsVehRedInst = createInst('TrafficVehLens_NS_R', vehLensGeo, this.nsVehMats.red, 2, false);
    const ewVehGreenInst = createInst('TrafficVehLens_EW_G', vehLensGeo, this.ewVehMats.green, 2, false);
    const ewVehYellowInst = createInst('TrafficVehLens_EW_Y', vehLensGeo, this.ewVehMats.yellow, 2, false);
    const ewVehRedInst = createInst('TrafficVehLens_EW_R', vehLensGeo, this.ewVehMats.red, 2, false);

    const nsPedRedInst = createInst('TrafficPedLens_NS_R', pedLensGeo, this.nsPedMats.red, poleCount, false);
    const nsPedGreenInst = createInst('TrafficPedLens_NS_G', pedLensGeo, this.nsPedMats.green, poleCount, false);
    const ewPedRedInst = createInst('TrafficPedLens_EW_R', pedLensGeo, this.ewPedMats.red, poleCount, false);
    const ewPedGreenInst = createInst('TrafficPedLens_EW_G', pedLensGeo, this.ewPedMats.green, poleCount, false);

    const mPole = new THREE.Matrix4();
    const mArm = new THREE.Matrix4();
    const mVehHead = new THREE.Matrix4();
    const mLocal = new THREE.Matrix4();
    const mOut = new THREE.Matrix4();
    const mRotY = new THREE.Matrix4();
    const worldPos = new THREE.Vector3();

    let vehVisorIdx = 0;
    let nsVehIdx = 0;
    let ewVehIdx = 0;
    let pedHeadIdx = 0;
    let pedVisorIdx = 0;

    const poleImpactRegistrations: Array<{
      id: string;
      x: number;
      z: number;
      isNS: boolean;
      axisSlot: number;
      poleIdx: number;
      baseVehVisorIdx: number;
      basePedHeadIdx: number;
      basePedVisorIdx: number;
      halos: {
        green: THREE.Sprite[];
        yellow: THREE.Sprite[];
        red: THREE.Sprite[];
      };
    }> = [];

    for (let i = 0; i < poleCount; i += 1) {
      const spec = poleSpecs[i];
      const baseVehVisorIdx = vehVisorIdx;
      const basePedHeadIdx = pedHeadIdx;
      const basePedVisorIdx = pedVisorIdx;

      mPole.makeTranslation(spec.x, baseY, spec.z);
      mRotY.makeRotationY(spec.yaw);
      mArm.multiplyMatrices(mPole, mRotY);

      // 1. 支柱＋アーム＋フランジ＋ブレース
      poleInst.setMatrixAt(i, mArm);

      // 2. 制御ボックス (-0.18, 1.55, 0)
      mLocal.makeTranslation(-0.18, 1.55, 0);
      mOut.multiplyMatrices(mArm, mLocal);
      ctrlBoxInst.setMatrixAt(i, mOut);

      // 3. 交差点名プレート（アーム下部 x=1.60, y=4.88, z=0.06、正面 +Z）
      mLocal.makeTranslation(1.6, 4.88, 0.06);
      mOut.multiplyMatrices(mArm, mLocal);
      namePlateBackInst.setMatrixAt(i, mOut);

      mLocal.makeTranslation(1.6, 4.88, 0.074);
      mOut.multiplyMatrices(mArm, mLocal);
      namePlateFaceInst.setMatrixAt(i, mOut);

      // 4. 車両信号ヘッド (armLen - 0.55, 5.15, 0.16)
      mLocal.makeTranslation(armLen - 0.55, 5.15, 0.16);
      mVehHead.multiplyMatrices(mArm, mLocal);
      vehHousingInst.setMatrixAt(i, mVehHead);

      mLocal.makeTranslation(0, 0, 0.135);
      mOut.multiplyMatrices(mVehHead, mLocal);
      vehFaceInst.setMatrixAt(i, mOut);

      // 日本式横型3灯: +Z正面から見る運転手視点で左から 青 (+0.36) / 黄 (0) / 赤 (-0.36)
      const isNS = spec.axis === 'NS';
      const axisSlot = isNS ? nsVehIdx : ewVehIdx;
      const halos = isNS ? this.nsVehHalos : this.ewVehHalos;

      const lensSpecs: ReadonlyArray<
        [number, THREE.InstancedMesh, THREE.SpriteMaterial, THREE.Sprite[]]
      > = [
        [0.36, isNS ? nsVehGreenInst : ewVehGreenInst, this.haloMatGreen, halos.green],
        [0, isNS ? nsVehYellowInst : ewVehYellowInst, this.haloMatYellow, halos.yellow],
        [-0.36, isNS ? nsVehRedInst : ewVehRedInst, this.haloMatRed, halos.red],
      ];

      for (const [lx, lensInst, haloMat, haloList] of lensSpecs) {
        mLocal.makeTranslation(lx, 0, 0.162);
        mOut.multiplyMatrices(mVehHead, mLocal);
        lensInst.setMatrixAt(axisSlot, mOut);

        mLocal.makeTranslation(lx, 0.015, 0.24);
        mOut.multiplyMatrices(mVehHead, mLocal);
        vehVisorInst.setMatrixAt(vehVisorIdx, mOut);
        vehVisorIdx += 1;

        worldPos.set(lx, 0, 0.23).applyMatrix4(mVehHead);
        const halo = new THREE.Sprite(haloMat);
        halo.position.copy(worldPos);
        halo.scale.set(0.72, 0.72, 1);
        halo.visible = false;
        this.root.add(halo);
        haloList.push(halo);
      }

      if (isNS) nsVehIdx += 1;
      else ewVehIdx += 1;

      // 5. 歩行者用信号機（南北横断用・東西横断用の2基を高さ 2.95m に設置）
      const pedPairs: ReadonlyArray<
        [number, THREE.InstancedMesh, THREE.InstancedMesh]
      > = [
        [spec.pedYawNS, nsPedRedInst, nsPedGreenInst],
        [spec.pedYawEW, ewPedRedInst, ewPedGreenInst],
      ];

      for (const [pedYaw, redInst, greenInst] of pedPairs) {
        mLocal.makeTranslation(
          Math.sin(pedYaw) * 0.24,
          2.95,
          Math.cos(pedYaw) * 0.24,
        );
        mRotY.makeRotationY(pedYaw);
        mOut.multiplyMatrices(mPole, mLocal).multiply(mRotY);

        pedHousingInst.setMatrixAt(pedHeadIdx, mOut);
        pedHeadIdx += 1;

        // 上=赤 (+0.15): ベゼル前面(+0.120)の手前 +0.124 に配置し遮蔽・Zファイティングを完全防止
        mLocal.makeTranslation(0, 0.15, 0.124);
        const mTop = new THREE.Matrix4().multiplyMatrices(mOut, mLocal);
        redInst.setMatrixAt(i, mTop);

        mLocal.makeTranslation(0, 0.15, 0.116);
        const mTopVisor = new THREE.Matrix4().multiplyMatrices(mOut, mLocal);
        pedVisorInst.setMatrixAt(pedVisorIdx, mTopVisor);
        pedVisorIdx += 1;

        // 下=青 (-0.15)
        mLocal.makeTranslation(0, -0.15, 0.124);
        const mBot = new THREE.Matrix4().multiplyMatrices(mOut, mLocal);
        greenInst.setMatrixAt(i, mBot);

        mLocal.makeTranslation(0, -0.15, 0.116);
        const mBotVisor = new THREE.Matrix4().multiplyMatrices(mOut, mLocal);
        pedVisorInst.setMatrixAt(pedVisorIdx, mBotVisor);
        pedVisorIdx += 1;
      }

      // 支柱の当たり判定登録（既存 OBB と完全一致）
      this.collisionWorld.upsertCollider(
        spec.id,
        spec.x,
        spec.z,
        0.38,
        0.38,
        0,
        baseY,
        baseY + poleH,
      );
      this.poleColliderIds.push(spec.id);

      if (propImpactSystem) {
        poleImpactRegistrations.push({
          id: spec.id,
          x: spec.x,
          z: spec.z,
          isNS,
          axisSlot,
          poleIdx: i,
          baseVehVisorIdx,
          basePedHeadIdx,
          basePedVisorIdx,
          halos,
        });
      }
    }

    for (const inst of this.instancedMeshes) {
      inst.instanceMatrix.needsUpdate = true;
    }

    if (propImpactSystem) {
      for (const reg of poleImpactRegistrations) {
        const gInst = reg.isNS ? nsVehGreenInst : ewVehGreenInst;
        const yInst = reg.isNS ? nsVehYellowInst : ewVehYellowInst;
        const rInst = reg.isNS ? nsVehRedInst : ewVehRedInst;
        propImpactSystem.registerProp({
          colliderId: reg.id,
          category: 'traffic_pole',
          tier: 'heavy',
          kind: 'pole_fall',
          pivotX: reg.x,
          pivotY: baseY,
          pivotZ: reg.z,
          heightMeters: poleH,
          instancedParts: [
            { mesh: poleInst, index: reg.poleIdx },
            { mesh: ctrlBoxInst, index: reg.poleIdx },
            { mesh: namePlateBackInst, index: reg.poleIdx },
            { mesh: namePlateFaceInst, index: reg.poleIdx },
            { mesh: vehHousingInst, index: reg.poleIdx },
            { mesh: vehFaceInst, index: reg.poleIdx },
            { mesh: vehVisorInst, index: reg.baseVehVisorIdx },
            { mesh: vehVisorInst, index: reg.baseVehVisorIdx + 1 },
            { mesh: vehVisorInst, index: reg.baseVehVisorIdx + 2 },
            { mesh: gInst, index: reg.axisSlot },
            { mesh: yInst, index: reg.axisSlot },
            { mesh: rInst, index: reg.axisSlot },
            { mesh: pedHousingInst, index: reg.basePedHeadIdx },
            { mesh: pedHousingInst, index: reg.basePedHeadIdx + 1 },
            { mesh: pedVisorInst, index: reg.basePedVisorIdx },
            { mesh: pedVisorInst, index: reg.basePedVisorIdx + 1 },
            { mesh: pedVisorInst, index: reg.basePedVisorIdx + 2 },
            { mesh: pedVisorInst, index: reg.basePedVisorIdx + 3 },
            { mesh: nsPedRedInst, index: reg.poleIdx },
            { mesh: nsPedGreenInst, index: reg.poleIdx },
            { mesh: ewPedRedInst, index: reg.poleIdx },
            { mesh: ewPedGreenInst, index: reg.poleIdx },
          ],
          spriteParts: [
            { sprite: reg.halos.green[reg.axisSlot], fadeWhenFallen: true },
            { sprite: reg.halos.yellow[reg.axisSlot], fadeWhenFallen: true },
            { sprite: reg.halos.red[reg.axisSlot], fadeWhenFallen: true },
          ],
        });
      }
    }
  }

  public dispose(): void {
    for (const id of this.poleColliderIds) {
      this.collisionWorld.removeCollider(id);
    }
    this.poleColliderIds.length = 0;
    this.scene.remove(this.root);
    for (const inst of this.instancedMeshes) inst.dispose();
    this.instancedMeshes.length = 0;
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) {
      if (!isSharedPbrTexture(tex)) tex.dispose();
    }
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
  }
}

function setLensState(
  mat: THREE.MeshStandardMaterial,
  lit: boolean,
  litColor: THREE.Color,
  intensity: number,
): void {
  if (lit) {
    mat.color.copy(litColor);
    mat.emissive.copy(litColor);
    mat.emissiveIntensity = intensity;
  } else {
    mat.color.copy(UNLIT_LENS_COLOR);
    mat.emissive.copy(UNLIT_EMISSIVE);
    mat.emissiveIntensity = 0;
  }
}

// ===========================================================================
// 5-G4c: 信号機専用手続き型 CanvasTexture 生成（LEDドット網目・人型ピクト・交差点名プレート）
// ===========================================================================

/**
 * 車両用 LED 信号レンズのドット網目テクスチャ（128x128）。
 * 点灯時は color / emissive 乗算で鮮明な LED 素子ドット配列が浮かび上がる。
 */
function createVehicleLedDotTexture(size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const half = size * 0.5;
    const outerR = half * 0.96;

    // 暗色のルーバー筐体背景
    ctx.fillStyle = '#181b20';
    ctx.fillRect(0, 0, size, size);

    // レンズ外周のわずかな光減衰ベース（フレネルレンズ輪郭）
    const baseGrad = ctx.createRadialGradient(
      half,
      half,
      outerR * 0.08,
      half,
      half,
      outerR,
    );
    baseGrad.addColorStop(0.0, 'rgba(130, 130, 130, 0.55)');
    baseGrad.addColorStop(0.75, 'rgba(95, 95, 95, 0.42)');
    baseGrad.addColorStop(0.92, 'rgba(42, 42, 46, 0.35)');
    baseGrad.addColorStop(1.0, 'rgba(16, 18, 22, 1.0)');
    ctx.fillStyle = baseGrad;
    ctx.beginPath();
    ctx.arc(half, half, outerR, 0, Math.PI * 2);
    ctx.fill();

    // 六角格子状に並ぶ LED 素子ドット（日本式フラット LED 信号機）
    const spacing = size / 13.5;
    const dotR = spacing * 0.31;
    const maxDotDist = outerR * 0.87;
    const rowH = spacing * 0.866;

    for (let row = -7; row <= 7; row += 1) {
      const py = half + row * rowH;
      const xShift = (Math.abs(row) % 2) * (spacing * 0.5);
      for (let col = -7; col <= 7; col += 1) {
        const px = half + col * spacing + xShift;
        const dist = Math.hypot(px - half, py - half);
        if (dist > maxDotDist) continue;

        const falloff = 1.0 - (dist / maxDotDist) * 0.2;
        const g = ctx.createRadialGradient(px, py, 0, px, py, dotR * 1.15);
        const bright = Math.round(255 * falloff);
        const mid = Math.round(215 * falloff);
        g.addColorStop(0.0, `rgb(${bright},${bright},${bright})`);
        g.addColorStop(0.58, `rgb(${mid},${mid},${mid})`);
        g.addColorStop(1.0, 'rgba(40, 40, 44, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, dotR * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 外周ゴムパッキンリング
    ctx.strokeStyle = '#111418';
    ctx.lineWidth = size * 0.055;
    ctx.beginPath();
    ctx.arc(half, half, outerR, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 歩行者用信号の LED 人型ピクトグラムテクスチャ（128x128）。
 * - 'stop': 赤信号（直立・止まれの人型）
 * - 'walk': 青信号（歩行・進めの人型）
 */
function createPedestrianPictogramTexture(
  size: number,
  mode: 'stop' | 'walk',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const s = size / 128;

    // 暗色角型 LED レンズ盤（非点灯部は真っ暗に沈む）
    ctx.fillStyle = '#101317';
    ctx.fillRect(0, 0, size, size);

    // 内側角丸マスク背景（ごく微細な暗格子）
    ctx.strokeStyle = '#242930';
    ctx.lineWidth = 4 * s;
    ctx.strokeRect(4 * s, 4 * s, size - 8 * s, size - 8 * s);

    // 人型ピクトグラム（白描画 -> マテリアル color / emissive 乗算で赤・青に鮮明発光）
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (mode === 'stop') {
      // 日本式「赤：止まれ」直立人型
      // 頭
      ctx.beginPath();
      ctx.arc(64 * s, 25 * s, 9.5 * s, 0, Math.PI * 2);
      ctx.fill();

      // 胴体（角丸：全 Safari バージョン互換パス）
      const tx = 53 * s;
      const ty = 38 * s;
      const tw = 22 * s;
      const th = 35 * s;
      const tr = 6 * s;
      ctx.beginPath();
      ctx.moveTo(tx + tr, ty);
      ctx.lineTo(tx + tw - tr, ty);
      ctx.quadraticCurveTo(tx + tw, ty, tx + tw, ty + tr);
      ctx.lineTo(tx + tw, ty + th - tr);
      ctx.quadraticCurveTo(tx + tw, ty + th, tx + tw - tr, ty + th);
      ctx.lineTo(tx + tr, ty + th);
      ctx.quadraticCurveTo(tx, ty + th, tx, ty + th - tr);
      ctx.lineTo(tx, ty + tr);
      ctx.quadraticCurveTo(tx, ty, tx + tr, ty);
      ctx.closePath();
      ctx.fill();

      // 両腕（自然に下ろした姿勢）
      ctx.lineWidth = 8.5 * s;
      ctx.beginPath();
      ctx.moveTo(47 * s, 44 * s);
      ctx.lineTo(44 * s, 74 * s);
      ctx.moveTo(81 * s, 44 * s);
      ctx.lineTo(84 * s, 74 * s);
      ctx.stroke();

      // 肩つなぎ
      ctx.lineWidth = 9 * s;
      ctx.beginPath();
      ctx.moveTo(48 * s, 43 * s);
      ctx.lineTo(80 * s, 43 * s);
      ctx.stroke();

      // 両脚（揃えて直立）
      ctx.lineWidth = 10 * s;
      ctx.beginPath();
      ctx.moveTo(57.5 * s, 72 * s);
      ctx.lineTo(57.5 * s, 111 * s);
      ctx.moveTo(70.5 * s, 72 * s);
      ctx.lineTo(70.5 * s, 111 * s);
      ctx.stroke();
    } else {
      // 日本式「青：進め」歩行人型（左向き歩幅・帽子シルエット風）
      // 頭
      ctx.beginPath();
      ctx.arc(62 * s, 25 * s, 9.5 * s, 0, Math.PI * 2);
      ctx.fill();

      // 少し前傾した胴体
      ctx.lineWidth = 18 * s;
      ctx.beginPath();
      ctx.moveTo(62 * s, 43 * s);
      ctx.lineTo(66 * s, 69 * s);
      ctx.stroke();

      // 前後に振る両腕
      ctx.lineWidth = 8.5 * s;
      ctx.beginPath();
      // 左腕（前方へ）
      ctx.moveTo(58 * s, 45 * s);
      ctx.lineTo(43 * s, 57 * s);
      ctx.lineTo(36 * s, 68 * s);
      // 右腕（後方へ）
      ctx.moveTo(67 * s, 47 * s);
      ctx.lineTo(82 * s, 58 * s);
      ctx.lineTo(89 * s, 71 * s);
      ctx.stroke();

      // 大股に踏み出す両脚
      ctx.lineWidth = 10 * s;
      ctx.beginPath();
      // 前脚（左へ踏み出し）
      ctx.moveTo(62 * s, 71 * s);
      ctx.lineTo(50 * s, 91 * s);
      ctx.lineTo(42 * s, 111 * s);
      // 後脚（右へ蹴り出し）
      ctx.moveTo(69 * s, 71 * s);
      ctx.lineTo(77 * s, 91 * s);
      ctx.lineTo(88 * s, 110 * s);
      ctx.stroke();
    }
    ctx.restore();

    // 微細な LED ドット網目オーバーレイ（人型が点集合 LED で光る質感）
    ctx.fillStyle = 'rgba(10, 14, 18, 0.34)';
    const gridStep = Math.max(3, Math.round(4 * s));
    for (let y = 0; y < size; y += gridStep) {
      ctx.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += gridStep) {
      ctx.fillRect(x, 0, 1, size);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 日本式交差点名プレートテクスチャ（256x64：「さくら中央交差点 / Sakura Chuo」）。
 */
function createIntersectionNamePlateTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 軽度ウェザリングを含んだ実写寄り白地ホーロー板
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0.0, '#eff2f5');
    bgGrad.addColorStop(0.82, '#e8ecef');
    bgGrad.addColorStop(1.0, '#d8dde3');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 濃紺の外枠（日本の交差点名標示板）
    ctx.strokeStyle = '#16376b';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // 日本語交差点名
    ctx.fillStyle = '#0f2952';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('さくら中央交差点', w * 0.5, 25);

    // 英語サブ表記
    ctx.fillStyle = '#1e3f73';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('Sakura Chuo', w * 0.5, 48);

    // 四隅の取付リベット
    ctx.fillStyle = '#7b8590';
    for (const [rx, ry] of [
      [12, 12],
      [w - 12, 12],
      [12, h - 12],
      [w - 12, h - 12],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
