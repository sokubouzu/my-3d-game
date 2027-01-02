/**
 * FIX-ZF2-COMBAT-AND-AVATAR / PR #10A (UPGRADE-ZF8A-VR-SUIT-CUSTOMIZE):
 * ZERO FRONTIER VR戦闘専用「タクティカルVRスーツ」自動換装＆4階級カスタマイズコントローラ。
 * - VR試験室／模擬戦／本戦に入場している間だけ、プレイヤー外観を
 *   選択中カラー（8種）×着脱形状パーツ（頭部4・肩部4・背部4）のタクティカルVRスーツへ切り替える。
 * - 街の普段着メッシュ（赤キャップ・青リュック・私服・クローゼットアクセ）は
 *   元の `visible` 状態を退避して非表示化し、VR 退室時に 100% 元通りへ復元する。
 * - 追加 GLB 読み込み 0 個。初回構築時に全ジオメトリ・マテリアルを一度だけ生成し、
 *   以降は `visible` 切替と共有マテリアル色更新のみ。
 * - ホロウィング／オーラヘイローの透過発光は必ず `MeshBasicMaterial`（`NormalBlending`, `depthWrite: false`）を使用し、
 *   白飛び・黒潰れを防止する。
 * - 全メッシュ `castShadow = false` / `receiveShadow = false`、毎フレーム GC 確保ゼロ、
 *   `dispose()` で全生成リソース（ジオメトリ・マテリアル・テクスチャ・ノード）を 100% 解放する。
 */

import * as THREE from 'three';
import {
  createNormalizedBoneLookup,
  type LoadedPlayerModel,
} from '../player/playerModel';
import { mergeSimpleGeometries } from '../world/infraGeometry';
import { getVrSuitColorDef } from './vrCombatLogic';
import { getOrCreateVrPbrTextures } from './vrPbrTextures';
import {
  createDefaultVrSuitCustomSave,
  type VrSuitBackPartId,
  type VrSuitCustomSelection,
  type VrSuitHeadPartId,
  type VrSuitShoulderPartId,
} from './vrTypes';

const SUIT_NODE_PREFIX = 'VrTacticalSuit_';
const BLASTER_NODE_PREFIX = 'ZeroFrontierPulseBlaster';

interface SuitTextures {
  readonly darkArmorMap: THREE.CanvasTexture;
  readonly darkArmorRoughnessMap: THREE.CanvasTexture;
  readonly darkArmorBumpMap: THREE.CanvasTexture;
  readonly visorMap: THREE.CanvasTexture;
  readonly visorEmissiveMap: THREE.CanvasTexture;
  readonly ownedTextures: readonly THREE.CanvasTexture[];
}

function createCanvas2D(
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function makeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeat: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 全 8 カラーパレットの乗算・発光色再現を保つため、テクスチャはニュートラルなグレースケール明度で生成する。
 */
function createSuitTextures(anisotropy: number): SuitTextures {
  const owned: THREE.CanvasTexture[] = [];
  const register = (t: THREE.CanvasTexture): THREE.CanvasTexture => {
    owned.push(t);
    return t;
  };

  // 1) サブ装甲＆テクニカルカーボン織目（ニュートラル明度グレースケール 256x256）
  const sz = 256;
  const col = createCanvas2D(sz, sz);
  const rough = createCanvas2D(sz, sz);
  const bump = createCanvas2D(sz, sz);
  if (col.ctx && rough.ctx && bump.ctx) {
    const c = col.ctx;
    const r = rough.ctx;
    const b = bump.ctx;

    const grad = c.createLinearGradient(0, 0, sz, sz);
    grad.addColorStop(0, '#b8c0ca');
    grad.addColorStop(0.5, '#d6dde6');
    grad.addColorStop(1, '#aeb6c2');
    c.fillStyle = grad;
    c.fillRect(0, 0, sz, sz);

    r.fillStyle = 'rgb(122, 122, 122)';
    r.fillRect(0, 0, sz, sz);
    b.fillStyle = 'rgb(128, 128, 128)';
    b.fillRect(0, 0, sz, sz);

    // 綾織りタクティカルパターン
    const step = 16;
    for (let y = 0; y < sz; y += step) {
      for (let x = 0; x < sz; x += step) {
        const shift = ((y / step) % 2) * (step * 0.5);
        const px = (x + shift) % sz;
        c.fillStyle = '#c8d0da';
        c.fillRect(px, y, step * 0.5 - 1, step - 2);
        c.fillStyle = '#e8eef5';
        c.fillRect(px, y, step * 0.5 - 1, 2);

        r.fillStyle = 'rgb(96, 96, 96)';
        r.fillRect(px, y, step * 0.5 - 1, step - 2);
        b.fillStyle = 'rgb(172, 172, 172)';
        b.fillRect(px, y, step * 0.5 - 1, step - 2);
      }
    }

    // 精密装甲パネル継ぎ目
    c.fillStyle = '#48505a';
    b.fillStyle = 'rgb(40, 40, 40)';
    c.fillRect(0, 62, sz, 3);
    c.fillRect(0, 190, sz, 3);
    c.fillRect(126, 0, 3, sz);
    b.fillRect(0, 62, sz, 3);
    b.fillRect(0, 190, sz, 3);
    b.fillRect(126, 0, 3, sz);

    c.fillStyle = 'rgba(255, 255, 255, 0.32)';
    c.fillRect(0, 65, sz, 1);
    c.fillRect(0, 193, sz, 1);
  }

  // 2) バイザー＆HUDマイクログリッド（ニュートラル白銀グレースケール 256x256）
  const vz = 256;
  const vCol = createCanvas2D(vz, vz);
  const vEm = createCanvas2D(vz, vz);
  const drawVisor = (ctx: CanvasRenderingContext2D, isEmissive: boolean): void => {
    const bg = ctx.createLinearGradient(0, 0, 0, vz);
    bg.addColorStop(0, isEmissive ? '#4c4c4c' : '#5e5e5e');
    bg.addColorStop(0.35, isEmissive ? '#d8d8d8' : '#cfcfcf');
    bg.addColorStop(0.55, isEmissive ? '#ffffff' : '#f8f8f8');
    bg.addColorStop(0.75, isEmissive ? '#c8c8c8' : '#bfbfbf');
    bg.addColorStop(1, isEmissive ? '#404040' : '#4a4a4a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, vz, vz);

    // 六角マイクロハニカムグリッド
    ctx.strokeStyle = isEmissive
      ? 'rgba(255, 255, 255, 0.56)'
      : 'rgba(245, 245, 245, 0.42)';
    ctx.lineWidth = 1.4;
    const hr = 14;
    for (let gy = 0; gy < vz + hr; gy += 22) {
      for (let gx = 0; gx < vz + hr; gx += 26) {
        const ox = ((Math.round(gy / 22) % 2) * 13) + gx;
        ctx.beginPath();
        for (let k = 0; k < 6; k += 1) {
          const a = (Math.PI / 3) * k;
          const hx = ox + Math.cos(a) * (hr * 0.68);
          const hy = gy + Math.sin(a) * (hr * 0.68);
          if (k === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }

    // 中央水平スキャンライン輝線
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillRect(0, Math.round(vz * 0.48), vz, 5);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    for (let y = 0; y < vz; y += 6) {
      ctx.fillRect(0, y, vz, 2);
    }
  };
  if (vCol.ctx) drawVisor(vCol.ctx, false);
  if (vEm.ctx) drawVisor(vEm.ctx, true);

  return {
    darkArmorMap: register(makeTexture(col.canvas, true, true, anisotropy)),
    darkArmorRoughnessMap: register(
      makeTexture(rough.canvas, false, true, anisotropy),
    ),
    darkArmorBumpMap: register(makeTexture(bump.canvas, false, true, anisotropy)),
    visorMap: register(makeTexture(vCol.canvas, true, false, anisotropy)),
    visorEmissiveMap: register(makeTexture(vEm.canvas, true, false, anisotropy)),
    ownedTextures: owned,
  };
}

function isVrManagedNode(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur !== null) {
    if (
      cur.name.startsWith(SUIT_NODE_PREFIX) ||
      cur.name.startsWith(BLASTER_NODE_PREFIX)
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

export class VrTacticalSuitController {
  private readonly player: LoadedPlayerModel;
  private readonly suitGroups: THREE.Group[] = [];
  private readonly attachmentRootGroups: THREE.Group[] = [];
  private readonly headAttachmentGroups: Partial<
    Record<VrSuitHeadPartId, THREE.Group>
  > = {};
  private readonly shoulderAttachmentGroups: Record<
    VrSuitShoulderPartId,
    THREE.Group[]
  > = {
    shoulder_standard: [],
    shoulder_heavy_pauldron: [],
    shoulder_blade_fins: [],
    shoulder_imperial_mantle: [],
  };
  private readonly backAttachmentGroups: Partial<
    Record<VrSuitBackPartId, THREE.Group>
  > = {};
  private readonly thrusterFlames: THREE.Mesh[] = [];
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly textures: SuitTextures;

  private readonly whiteArmorMat: THREE.MeshStandardMaterial;
  private readonly darkArmorMat: THREE.MeshStandardMaterial;
  private readonly visorMat: THREE.MeshStandardMaterial;
  private readonly cyanTrimMat: THREE.MeshStandardMaterial;
  private readonly thrusterFlameMat: THREE.MeshBasicMaterial;
  private readonly holoPrimaryMat: THREE.MeshBasicMaterial;
  private readonly holoSecondaryMat: THREE.MeshBasicMaterial;

  // アニメーション用事前確保グループ（update(dt) 内 new THREE.* 0件）
  private holoWingLeftGroup: THREE.Group | null = null;
  private holoWingRightGroup: THREE.Group | null = null;
  private haloOuterGroup: THREE.Group | null = null;
  private haloInnerGroup: THREE.Group | null = null;

  // VR 入場前の普段着（赤キャップ・青リュック・私服・メガネ/マフラー等）可視状態退避
  private readonly savedCasualVisibility = new Map<THREE.Object3D, boolean>();
  private readonly scratchAnimColor = new THREE.Color();
  private readonly scratchAnimColorAlt = new THREE.Color();
  private readonly scratchHitColor = new THREE.Color(0xff3b18);
  private readonly scratchBaseWhiteEmissive = new THREE.Color(0x283f58);
  private readonly scratchBaseDarkEmissive = new THREE.Color(0x182738);
  private readonly scratchBaseVisorEmissive = new THREE.Color(0x38f4ff);
  private readonly scratchBaseTrimEmissive = new THREE.Color(0x28f2ff);
  private readonly scratchBaseHoloPrimary = new THREE.Color(0x28f2ff);
  private readonly scratchBaseHoloSecondary = new THREE.Color(0x67e8f9);
  private readonly scratchGoldColor = new THREE.Color(0xffd96b);
  private readonly scratchAuroraCyan = new THREE.Color(0x64f7ff);

  private basePrimaryEmissiveIntensity = 0.36;
  private baseSecondaryEmissiveIntensity = 0.3;
  private baseVisorEmissiveIntensity = 1.65;
  private baseTrimEmissiveIntensity = 1.55;
  private activePrismAura = false;

  private currentCustom: VrSuitCustomSelection = {
    colorId: createDefaultVrSuitCustomSave().colorId,
    headId: createDefaultVrSuitCustomSave().headId,
    shoulderId: createDefaultVrSuitCustomSave().shoulderId,
    backId: createDefaultVrSuitCustomSave().backId,
  };
  private skinVariant: 'standard' | 'zero_infinity' = 'standard';
  private active = false;
  private disposed = false;
  private currentBoost01 = 0;
  private hitFlash01 = 0;
  private animElapsedSec = 0;

  constructor(player: LoadedPlayerModel, maxAnisotropy = 4) {
    this.player = player;
    const anisotropy = Math.max(1, Math.min(8, Math.round(maxAnisotropy)));
    const vrPbr = getOrCreateVrPbrTextures(anisotropy);
    this.textures = createSuitTextures(anisotropy);

    this.whiteArmorMat = new THREE.MeshStandardMaterial({
      color: 0xf7fbff,
      map: vrPbr.pearlPanelMap,
      roughnessMap: vrPbr.pearlPanelRoughnessMap,
      bumpMap: vrPbr.pearlPanelBumpMap,
      emissive: new THREE.Color(0x283f58),
      emissiveIntensity: 0.36,
      roughness: 0.34,
      metalness: 0.12,
      bumpScale: 0.006,
      envMapIntensity: 1.08,
    });
    this.darkArmorMat = new THREE.MeshStandardMaterial({
      color: 0x2a3646,
      map: this.textures.darkArmorMap,
      roughnessMap: this.textures.darkArmorRoughnessMap,
      bumpMap: this.textures.darkArmorBumpMap,
      emissive: new THREE.Color(0x182738),
      emissiveIntensity: 0.3,
      roughness: 0.44,
      metalness: 0.22,
      bumpScale: 0.008,
      envMapIntensity: 0.98,
    });
    this.visorMat = new THREE.MeshStandardMaterial({
      color: 0xdffcff,
      map: this.textures.visorMap,
      emissiveMap: this.textures.visorEmissiveMap,
      emissive: new THREE.Color(0x28f2ff),
      emissiveIntensity: 1.65,
      roughness: 0.16,
      metalness: 0.14,
      envMapIntensity: 1.2,
    });
    this.cyanTrimMat = new THREE.MeshStandardMaterial({
      color: 0xc8fbff,
      map: this.textures.visorMap,
      emissiveMap: this.textures.visorEmissiveMap,
      emissive: new THREE.Color(0x28f2ff),
      emissiveIntensity: 1.55,
      roughness: 0.18,
      metalness: 0.1,
      envMapIntensity: 1.15,
    });
    this.thrusterFlameMat = new THREE.MeshBasicMaterial({
      color: 0x6ef8ff,
      map: vrPbr.softGlowMap,
      transparent: true,
      opacity: 0.42,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.holoPrimaryMat = new THREE.MeshBasicMaterial({
      color: 0x28f2ff,
      map: vrPbr.softGlowMap,
      transparent: true,
      opacity: 0.72,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.holoSecondaryMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      map: vrPbr.softGlowMap,
      transparent: true,
      opacity: 0.52,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.ownedMats.push(
      this.whiteArmorMat,
      this.darkArmorMat,
      this.visorMat,
      this.cyanTrimMat,
      this.thrusterFlameMat,
      this.holoPrimaryMat,
      this.holoSecondaryMat,
    );

    this.buildSuitOnSkeleton();
    this.applyActivePaletteVisuals();
    this.setVisibleAll(false);
  }

  public isActive(): boolean {
    return this.active;
  }

  /**
   * PR #10A: スーツのカラー＆着脱3部位（頭部・肩部・背部）を適用する。
   * - ユーザー選択カラーが `unit_white` 以外の場合は、Z-カード `zero_infinity` よりユーザーカスタムを優先する。
   */
  public applyCustomization(config: VrSuitCustomSelection): void {
    if (this.disposed) return;
    this.currentCustom = {
      colorId: config.colorId,
      headId: config.headId,
      shoulderId: config.shoulderId,
      backId: config.backId,
    };
    this.applyActivePaletteVisuals();
    if (this.active) {
      this.applyAttachmentVisibility();
    }
    if (this.hitFlash01 > 0.005) {
      this.applyHitFlashVisual(this.hitFlash01);
    } else {
      this.setBoostIntensity(this.currentBoost01);
    }
  }

  /**
   * PR #3 互換: LEGEND カード「ゼロ・インフィニティ」装備時の限定白銀×虹シアン発光切替。
   * ユーザーがカスタムカラー（`unit_white` 以外）を選んでいる場合はユーザーカラーを優先する。
   */
  public setSkinVariant(variant: 'standard' | 'zero_infinity'): void {
    if (this.disposed) return;
    if (this.skinVariant === variant) return;
    this.skinVariant = variant;
    this.applyActivePaletteVisuals();
    if (this.hitFlash01 > 0.005) {
      this.applyHitFlashVisual(this.hitFlash01);
    }
  }

  private applyActivePaletteVisuals(): void {
    const useLegacyInfinity =
      this.skinVariant === 'zero_infinity' &&
      this.currentCustom.colorId === 'unit_white';

    if (useLegacyInfinity) {
      this.activePrismAura = true;
      this.basePrimaryEmissiveIntensity = 0.56;
      this.baseSecondaryEmissiveIntensity = 0.44;
      this.baseVisorEmissiveIntensity = 1.9;
      this.baseTrimEmissiveIntensity = 1.85;

      this.scratchBaseWhiteEmissive.setHex(0x4b779e);
      this.scratchBaseDarkEmissive.setHex(0x3a6486);
      this.scratchBaseVisorEmissive.setHex(0x67f8ff);
      this.scratchBaseTrimEmissive.setHex(0x67f8ff);
      this.scratchBaseHoloPrimary.setHex(0x67f8ff);
      this.scratchBaseHoloSecondary.setHex(0xa855f7);

      this.whiteArmorMat.color.setHex(0xffffff);
      this.whiteArmorMat.emissive.copy(this.scratchBaseWhiteEmissive);
      this.whiteArmorMat.emissiveIntensity = this.basePrimaryEmissiveIntensity;
      this.whiteArmorMat.roughness = 0.18;
      this.whiteArmorMat.metalness = 0.42;

      this.darkArmorMat.color.setHex(0xe8f4ff);
      this.darkArmorMat.emissive.copy(this.scratchBaseDarkEmissive);
      this.darkArmorMat.emissiveIntensity = this.baseSecondaryEmissiveIntensity;
      this.darkArmorMat.roughness = 0.24;
      this.darkArmorMat.metalness = 0.48;

      this.visorMat.color.setHex(0xe0fcff);
      this.visorMat.emissive.copy(this.scratchBaseVisorEmissive);
      this.visorMat.emissiveIntensity = this.baseVisorEmissiveIntensity;

      this.cyanTrimMat.color.setHex(0xe0fcff);
      this.cyanTrimMat.emissive.copy(this.scratchBaseTrimEmissive);
      this.cyanTrimMat.emissiveIntensity = this.baseTrimEmissiveIntensity;

      this.thrusterFlameMat.color.copy(this.scratchBaseHoloPrimary);
      this.holoPrimaryMat.color.copy(this.scratchBaseHoloPrimary);
      this.holoSecondaryMat.color.copy(this.scratchBaseHoloSecondary);
      return;
    }

    const palette = getVrSuitColorDef(this.currentCustom.colorId);
    this.activePrismAura = palette.prismAura === true;
    this.basePrimaryEmissiveIntensity = palette.primaryEmissiveIntensity;
    this.baseSecondaryEmissiveIntensity = palette.secondaryEmissiveIntensity;
    this.baseVisorEmissiveIntensity = palette.visorEmissiveIntensity;
    this.baseTrimEmissiveIntensity = palette.trimEmissiveIntensity;

    this.scratchBaseWhiteEmissive.setHex(palette.primaryEmissiveHex);
    this.scratchBaseDarkEmissive.setHex(palette.secondaryEmissiveHex);
    this.scratchBaseVisorEmissive.setHex(palette.accentHex);
    this.scratchBaseTrimEmissive.setHex(palette.accentHex);
    this.scratchBaseHoloPrimary.setHex(palette.accentHex);
    this.scratchBaseHoloSecondary.setHex(palette.accentSecondaryHex);

    this.whiteArmorMat.color.setHex(palette.primaryHex);
    this.whiteArmorMat.emissive.copy(this.scratchBaseWhiteEmissive);
    this.whiteArmorMat.emissiveIntensity = this.basePrimaryEmissiveIntensity;
    this.whiteArmorMat.roughness = palette.primaryRoughness;
    this.whiteArmorMat.metalness = palette.primaryMetalness;

    this.darkArmorMat.color.setHex(palette.secondaryHex);
    this.darkArmorMat.emissive.copy(this.scratchBaseDarkEmissive);
    this.darkArmorMat.emissiveIntensity = this.baseSecondaryEmissiveIntensity;
    this.darkArmorMat.roughness = palette.secondaryRoughness;
    this.darkArmorMat.metalness = palette.secondaryMetalness;

    this.visorMat.color.setHex(palette.accentHex).lerp(this.scratchAnimColor.setHex(0xffffff), 0.48);
    this.visorMat.emissive.copy(this.scratchBaseVisorEmissive);
    this.visorMat.emissiveIntensity = this.baseVisorEmissiveIntensity;

    this.cyanTrimMat.color.setHex(palette.accentHex).lerp(this.scratchAnimColor.setHex(0xffffff), 0.42);
    this.cyanTrimMat.emissive.copy(this.scratchBaseTrimEmissive);
    this.cyanTrimMat.emissiveIntensity = this.baseTrimEmissiveIntensity;

    this.thrusterFlameMat.color.copy(this.scratchBaseHoloPrimary);
    this.holoPrimaryMat.color.copy(this.scratchBaseHoloPrimary);
    this.holoSecondaryMat.color.copy(this.scratchBaseHoloSecondary);
  }

  /**
   * 毎フレーム更新（毎フレーム GC 確保ゼロ）：
   * - `back_zero_halo` の逆回転デュアル光輪
   * - `back_holo_wings` の呼吸脈動＆ブースト展開
   * - `phantom_zero` / `zero_infinity` の極光プリズム色相シフト
   */
  public update(dt: number): void {
    if (this.disposed || !this.active) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.animElapsedSec += safeDt;
    const t = this.animElapsedSec;
    const boost = this.currentBoost01;

    // 1. ゼロ・オーラヘイロー回転
    if (this.currentCustom.backId === 'back_zero_halo') {
      if (this.haloOuterGroup) {
        this.haloOuterGroup.rotation.z = t * (0.48 + boost * 0.95);
      }
      if (this.haloInnerGroup) {
        this.haloInnerGroup.rotation.z = -t * (0.9 + boost * 1.4);
      }
      const pulse = 0.62 + 0.18 * Math.sin(t * 2.8) + boost * 0.2;
      this.holoPrimaryMat.opacity = Math.min(0.95, pulse);
      this.holoSecondaryMat.opacity = Math.min(
        0.85,
        0.46 + 0.14 * Math.cos(t * 3.1) + boost * 0.2,
      );
    } else if (this.currentCustom.backId === 'back_holo_wings') {
      // 2. ホロエナジーウィング脈動＆ブースト展開
      const flap = 0.055 * Math.sin(t * 2.5) + boost * 0.18;
      const scaleSpread = 1.0 + 0.04 * Math.sin(t * 2.2) + boost * 0.16;
      if (this.holoWingLeftGroup) {
        this.holoWingLeftGroup.rotation.y = -0.14 - flap;
        this.holoWingLeftGroup.scale.set(scaleSpread, scaleSpread, 1);
      }
      if (this.holoWingRightGroup) {
        this.holoWingRightGroup.rotation.y = 0.14 + flap;
        this.holoWingRightGroup.scale.set(scaleSpread, scaleSpread, 1);
      }
      this.holoPrimaryMat.opacity = Math.min(
        0.92,
        0.58 + 0.14 * Math.sin(t * 3.2) + boost * 0.22,
      );
      this.holoSecondaryMat.opacity = Math.min(
        0.82,
        0.4 + 0.12 * Math.cos(t * 2.8) + boost * 0.22,
      );
    } else {
      this.holoPrimaryMat.opacity = Math.min(0.88, 0.62 + boost * 0.22);
      this.holoSecondaryMat.opacity = Math.min(0.75, 0.46 + boost * 0.2);
    }

    // 3. 極光プリズム発光（phantom_zero または unit_white + zero_infinity）
    if (this.activePrismAura && this.hitFlash01 <= 0.005) {
      this.applyPrismWave(t);
    }
  }

  /**
   * 旧互換 API（ゼロ・インフィニティ装備中の色相更新）。
   */
  public updateSkinAnimation(elapsedSec: number): void {
    if (
      this.disposed ||
      !this.active ||
      !this.activePrismAura ||
      this.hitFlash01 > 0.005
    ) {
      return;
    }
    this.applyPrismWave(elapsedSec);
  }

  private applyPrismWave(t: number): void {
    const wave = 0.5 + 0.5 * Math.sin(t * 2.1);
    if (this.currentCustom.colorId === 'phantom_zero') {
      // 極光プリズムシアン ⇄ プラチナゴールド
      this.scratchAnimColor
        .copy(this.scratchAuroraCyan)
        .lerp(this.scratchGoldColor, wave * 0.72);
      this.scratchAnimColorAlt
        .copy(this.scratchGoldColor)
        .lerp(this.scratchAuroraCyan, wave * 0.85);
      this.cyanTrimMat.emissive.copy(this.scratchAnimColor);
      this.visorMat.emissive.copy(this.scratchAnimColor);
      this.thrusterFlameMat.color.copy(this.scratchAnimColor);
      this.holoPrimaryMat.color.copy(this.scratchAnimColor);
      this.holoSecondaryMat.color.copy(this.scratchAnimColorAlt);
      return;
    }

    // 旧 zero_infinity 虹シアン循環
    const hue = 0.48 + wave * 0.24;
    this.scratchAnimColor.setHSL(hue, 0.96, 0.62);
    this.cyanTrimMat.emissive.copy(this.scratchAnimColor);
    this.visorMat.emissive.copy(this.scratchAnimColor);
    this.thrusterFlameMat.color.copy(this.scratchAnimColor);
    this.holoPrimaryMat.color.copy(this.scratchAnimColor);
  }

  /**
   * PR #8: 被弾時の赤オレンジ一瞬発光フィードバック（0〜1、ゼロアロケーション）。
   * 終了後は選択中カスタムカラー＆発光色へ正確に復元する。
   */
  public setHitFlashIntensity(flash01: number): void {
    if (this.disposed) return;
    const clamped = flash01 <= 0 ? 0 : flash01 >= 1 ? 1 : flash01;
    if (
      Math.abs(clamped - this.hitFlash01) < 0.005 &&
      clamped > 0 &&
      clamped < 1
    ) {
      return;
    }
    this.hitFlash01 = clamped;
    this.applyHitFlashVisual(clamped);
  }

  private applyHitFlashVisual(clamped: number): void {
    const baseWhiteInt = this.basePrimaryEmissiveIntensity;
    const baseDarkInt = this.baseSecondaryEmissiveIntensity;
    const baseTrimInt = this.baseTrimEmissiveIntensity + this.currentBoost01 * 2.05;
    const baseVisorInt = this.baseVisorEmissiveIntensity + this.currentBoost01 * 0.7;

    if (clamped <= 0.005) {
      this.whiteArmorMat.emissive.copy(this.scratchBaseWhiteEmissive);
      this.darkArmorMat.emissive.copy(this.scratchBaseDarkEmissive);
      this.visorMat.emissive.copy(this.scratchBaseVisorEmissive);
      this.cyanTrimMat.emissive.copy(this.scratchBaseTrimEmissive);
      this.holoPrimaryMat.color.copy(this.scratchBaseHoloPrimary);
      this.holoSecondaryMat.color.copy(this.scratchBaseHoloSecondary);
      this.thrusterFlameMat.color.copy(this.scratchBaseHoloPrimary);
      this.whiteArmorMat.emissiveIntensity = baseWhiteInt;
      this.darkArmorMat.emissiveIntensity = baseDarkInt;
      this.visorMat.emissiveIntensity = baseVisorInt;
      this.cyanTrimMat.emissiveIntensity = baseTrimInt;
      return;
    }

    this.whiteArmorMat.emissive
      .copy(this.scratchBaseWhiteEmissive)
      .lerp(this.scratchHitColor, clamped);
    this.darkArmorMat.emissive
      .copy(this.scratchBaseDarkEmissive)
      .lerp(this.scratchHitColor, clamped);
    this.visorMat.emissive
      .copy(this.scratchBaseVisorEmissive)
      .lerp(this.scratchHitColor, clamped);
    this.cyanTrimMat.emissive
      .copy(this.scratchBaseTrimEmissive)
      .lerp(this.scratchHitColor, clamped);
    this.holoPrimaryMat.color
      .copy(this.scratchBaseHoloPrimary)
      .lerp(this.scratchHitColor, clamped * 0.85);
    this.holoSecondaryMat.color
      .copy(this.scratchBaseHoloSecondary)
      .lerp(this.scratchHitColor, clamped * 0.7);
    this.thrusterFlameMat.color
      .copy(this.scratchBaseHoloPrimary)
      .lerp(this.scratchHitColor, clamped * 0.85);

    this.whiteArmorMat.emissiveIntensity = baseWhiteInt + clamped * 2.1;
    this.darkArmorMat.emissiveIntensity = baseDarkInt + clamped * 1.95;
    this.visorMat.emissiveIntensity = baseVisorInt + clamped * 1.6;
    this.cyanTrimMat.emissiveIntensity = baseTrimInt + clamped * 1.8;
  }

  /**
   * VR タクティカルスーツの有効／無効を切り替える。
   * - `true`: 普段着メッシュの元可視状態を保存して非表示化し、VRスーツ＋選択中カスタムパーツを表示。
   * - `false`: VRスーツ＋全カスタムパーツを非表示化し、保存していた普段着メッシュを 100% 復元。
   */
  public setActive(nextActive: boolean): void {
    if (this.disposed) return;
    if (this.active === nextActive) {
      if (nextActive) {
        this.applyAttachmentVisibility();
      }
      return;
    }
    this.active = nextActive;

    if (nextActive) {
      this.savedCasualVisibility.clear();
      this.player.model.traverse((obj) => {
        if (isVrManagedNode(obj)) return;
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        this.savedCasualVisibility.set(mesh, mesh.visible);
        mesh.visible = false;
      });
      this.animElapsedSec = 0;
      this.applyActivePaletteVisuals();
      this.setBaseVisible(true);
      this.applyAttachmentVisibility();
      this.setBoostIntensity(0);
      this.setHitFlashIntensity(0);
    } else {
      this.setVisibleAll(false);
      this.setHitFlashIntensity(0);
      this.savedCasualVisibility.forEach((wasVisible, obj) => {
        obj.visible = wasVisible;
      });
      this.savedCasualVisibility.clear();
      this.setBoostIntensity(0);
    }
  }

  /**
   * 回避ステップ・ブースト時の背面スラスター発光＆ジェット炎強度を更新（毎フレーム GC ゼロ）。
   */
  public setBoostIntensity(boost01: number): void {
    if (this.disposed) return;
    const clamped = boost01 <= 0 ? 0 : boost01 >= 1 ? 1 : boost01;
    if (
      Math.abs(clamped - this.currentBoost01) < 0.005 &&
      clamped > 0 &&
      clamped < 1
    ) {
      return;
    }
    this.currentBoost01 = clamped;

    if (this.hitFlash01 <= 0.005) {
      this.cyanTrimMat.emissiveIntensity =
        this.baseTrimEmissiveIntensity + clamped * 2.05;
      this.visorMat.emissiveIntensity =
        this.baseVisorEmissiveIntensity + clamped * 0.7;
    }
    this.thrusterFlameMat.opacity = 0.24 + clamped * 0.68;

    const lengthScale = 0.45 + clamped * 1.65;
    const radialScale = 0.78 + clamped * 0.55;
    for (let i = 0; i < this.thrusterFlames.length; i += 1) {
      this.thrusterFlames[i].scale.set(radialScale, lengthScale, radialScale);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.setHitFlashIntensity(0);
    if (this.active) {
      this.setActive(false);
    }
    this.disposed = true;

    for (let i = 0; i < this.suitGroups.length; i += 1) {
      this.suitGroups[i].parent?.remove(this.suitGroups[i]);
    }
    this.suitGroups.length = 0;

    for (let i = 0; i < this.attachmentRootGroups.length; i += 1) {
      this.attachmentRootGroups[i].parent?.remove(this.attachmentRootGroups[i]);
    }
    this.attachmentRootGroups.length = 0;
    this.holoWingLeftGroup = null;
    this.holoWingRightGroup = null;
    this.haloOuterGroup = null;
    this.haloInnerGroup = null;
    this.thrusterFlames.length = 0;

    for (let i = 0; i < this.ownedGeos.length; i += 1) {
      this.ownedGeos[i].dispose();
    }
    this.ownedGeos.length = 0;

    for (let i = 0; i < this.ownedMats.length; i += 1) {
      this.ownedMats[i].dispose();
    }
    this.ownedMats.length = 0;

    for (let i = 0; i < this.textures.ownedTextures.length; i += 1) {
      this.textures.ownedTextures[i].dispose();
    }
  }

  private setBaseVisible(visible: boolean): void {
    for (let i = 0; i < this.suitGroups.length; i += 1) {
      this.suitGroups[i].visible = visible;
    }
  }

  private setVisibleAll(visible: boolean): void {
    this.setBaseVisible(visible);
    for (let i = 0; i < this.attachmentRootGroups.length; i += 1) {
      this.attachmentRootGroups[i].visible = visible;
    }
  }

  private applyAttachmentVisibility(): void {
    const headKeys = Object.keys(this.headAttachmentGroups) as VrSuitHeadPartId[];
    for (let i = 0; i < headKeys.length; i += 1) {
      const k = headKeys[i];
      const g = this.headAttachmentGroups[k];
      if (g) g.visible = this.active && k === this.currentCustom.headId;
    }

    const shoulderKeys = Object.keys(
      this.shoulderAttachmentGroups,
    ) as VrSuitShoulderPartId[];
    for (let i = 0; i < shoulderKeys.length; i += 1) {
      const k = shoulderKeys[i];
      const list = this.shoulderAttachmentGroups[k];
      const vis = this.active && k === this.currentCustom.shoulderId;
      for (let j = 0; j < list.length; j += 1) {
        list[j].visible = vis;
      }
    }

    const backKeys = Object.keys(this.backAttachmentGroups) as VrSuitBackPartId[];
    for (let i = 0; i < backKeys.length; i += 1) {
      const k = backKeys[i];
      const g = this.backAttachmentGroups[k];
      if (g) g.visible = this.active && k === this.currentCustom.backId;
    }
  }

  private createMergedGroup(
    bone: THREE.Object3D,
    suffix: string,
    parts: {
      white?: THREE.BufferGeometry[];
      dark?: THREE.BufferGeometry[];
      visor?: THREE.BufferGeometry[];
      cyan?: THREE.BufferGeometry[];
    },
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = `${SUIT_NODE_PREFIX}${suffix}`;
    group.visible = false;

    const addLayer = (
      geos: THREE.BufferGeometry[] | undefined,
      mat: THREE.Material,
      layerName: string,
    ): void => {
      if (!geos || geos.length === 0) return;
      const merged = mergeSimpleGeometries(geos, true);
      this.ownedGeos.push(merged);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${SUIT_NODE_PREFIX}${suffix}_${layerName}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      group.add(mesh);
    };

    addLayer(parts.white, this.whiteArmorMat, 'White');
    addLayer(parts.dark, this.darkArmorMat, 'Dark');
    addLayer(parts.visor, this.visorMat, 'Visor');
    addLayer(parts.cyan, this.cyanTrimMat, 'Cyan');

    bone.add(group);
    return group;
  }

  private addMergedGroup(
    bone: THREE.Object3D | null,
    suffix: string,
    parts: {
      white?: THREE.BufferGeometry[];
      dark?: THREE.BufferGeometry[];
      visor?: THREE.BufferGeometry[];
      cyan?: THREE.BufferGeometry[];
    },
  ): THREE.Group | null {
    if (!bone) return null;
    const group = this.createMergedGroup(bone, suffix, parts);
    this.suitGroups.push(group);
    return group;
  }

  private addAttachmentGroup(
    bone: THREE.Object3D,
    suffix: string,
    parts: {
      white?: THREE.BufferGeometry[];
      dark?: THREE.BufferGeometry[];
      visor?: THREE.BufferGeometry[];
      cyan?: THREE.BufferGeometry[];
    },
  ): THREE.Group {
    const group = this.createMergedGroup(bone, suffix, parts);
    this.attachmentRootGroups.push(group);
    return group;
  }

  private addHoloMesh(
    parent: THREE.Object3D,
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.MeshBasicMaterial,
  ): THREE.Mesh {
    this.ownedGeos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${SUIT_NODE_PREFIX}${name}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }

  private buildSuitOnSkeleton(): void {
    const bones = createNormalizedBoneLookup(this.player.model);

    // -----------------------------------------------------------------------
    // 1. ヘルメット（Head ボーン：標準外殻＋着脱4種クレスト＆バイザー）
    // -----------------------------------------------------------------------
    const headBone = bones.find('Head');
    if (headBone) {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const visor: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const helmProfile = [
        new THREE.Vector2(0.0, 0.025),
        new THREE.Vector2(0.118, 0.03),
        new THREE.Vector2(0.146, 0.09),
        new THREE.Vector2(0.156, 0.175),
        new THREE.Vector2(0.145, 0.265),
        new THREE.Vector2(0.105, 0.328),
        new THREE.Vector2(0.045, 0.352),
        new THREE.Vector2(0.0, 0.356),
      ];
      const helmShell = new THREE.LatheGeometry(helmProfile, 18);
      helmShell.scale(0.95, 1.0, 1.08);
      helmShell.translate(0, 0.0, 0.012);
      white.push(helmShell);

      const crest = new THREE.BoxGeometry(0.048, 0.045, 0.25);
      crest.translate(0, 0.338, 0.005);
      white.push(crest);

      const chin = new THREE.CylinderGeometry(0.128, 0.105, 0.085, 14);
      chin.scale(0.92, 1.0, 1.12);
      chin.translate(0, 0.072, 0.036);
      dark.push(chin);

      for (const s of [-1, 1] as const) {
        const ear = new THREE.CylinderGeometry(0.042, 0.042, 0.036, 12);
        ear.rotateZ(Math.PI * 0.5);
        ear.translate(s * 0.148, 0.165, 0.01);
        dark.push(ear);

        const earRing = new THREE.TorusGeometry(0.034, 0.006, 6, 14);
        earRing.rotateY(Math.PI * 0.5);
        earRing.translate(s * 0.166, 0.165, 0.01);
        cyan.push(earRing);

        const fin = new THREE.BoxGeometry(0.016, 0.095, 0.048);
        fin.rotateX(-0.32);
        fin.translate(s * 0.142, 0.235, -0.028);
        white.push(fin);
      }

      const nape = new THREE.BoxGeometry(0.145, 0.12, 0.08);
      nape.translate(0, 0.115, -0.118);
      dark.push(nape);

      const visorArc = new THREE.CylinderGeometry(
        0.155,
        0.148,
        0.102,
        18,
        1,
        true,
        -Math.PI * 0.39,
        Math.PI * 0.78,
      );
      visorArc.scale(0.95, 1.0, 1.08);
      visorArc.translate(0, 0.178, 0.022);
      visor.push(visorArc);

      const crestLine = new THREE.BoxGeometry(0.018, 0.016, 0.21);
      crestLine.translate(0, 0.362, 0.012);
      cyan.push(crestLine);

      this.addMergedGroup(headBone, 'Head', { white, dark, visor, cyan });
      this.buildHeadAttachments(headBone);
    }

    // -----------------------------------------------------------------------
    // 2. 防護ネックカラー（Neck ボーン）
    // -----------------------------------------------------------------------
    const neckBone = bones.find('Neck');
    if (neckBone) {
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const collar = new THREE.CylinderGeometry(0.088, 0.106, 0.11, 14);
      collar.translate(0, 0.042, 0.0);
      dark.push(collar);

      const neckRing = new THREE.TorusGeometry(0.096, 0.008, 6, 16);
      neckRing.rotateX(Math.PI * 0.5);
      neckRing.translate(0, 0.012, 0.006);
      cyan.push(neckRing);

      this.addMergedGroup(neckBone, 'Neck', { dark, cyan });
    }

    // -----------------------------------------------------------------------
    // 3. 胸部アーマー＋中央コア＋着脱4種バックユニット（Spine2 ボーン）
    // -----------------------------------------------------------------------
    const spine2Bone = bones.find('Spine2');
    if (spine2Bone) {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const innerChest = new THREE.CylinderGeometry(0.152, 0.132, 0.22, 14);
      innerChest.scale(1.16, 1.0, 0.82);
      innerChest.translate(0, 0.075, -0.005);
      dark.push(innerChest);

      const chestShape = new THREE.Shape();
      chestShape.moveTo(-0.145, -0.02);
      chestShape.lineTo(0.145, -0.02);
      chestShape.lineTo(0.185, 0.08);
      chestShape.lineTo(0.14, 0.175);
      chestShape.lineTo(-0.14, 0.175);
      chestShape.lineTo(-0.185, 0.08);
      chestShape.closePath();
      const chestPlate = new THREE.ExtrudeGeometry(chestShape, {
        depth: 0.13,
        bevelEnabled: true,
        bevelThickness: 0.022,
        bevelSize: 0.018,
        bevelSegments: 2,
      });
      chestPlate.translate(0, 0.0, -0.02);
      white.push(chestPlate);

      for (const s of [-1, 1] as const) {
        const strap = new THREE.BoxGeometry(0.062, 0.036, 0.17);
        strap.rotateX(0.15);
        strap.translate(s * 0.105, 0.182, 0.0);
        white.push(strap);
      }

      const coreFrame = new THREE.CylinderGeometry(0.052, 0.058, 0.03, 6);
      coreFrame.rotateX(Math.PI * 0.5);
      coreFrame.translate(0, 0.096, 0.128);
      dark.push(coreFrame);

      const coreGlow = new THREE.CylinderGeometry(0.038, 0.038, 0.032, 6);
      coreGlow.rotateX(Math.PI * 0.5);
      coreGlow.translate(0, 0.096, 0.134);
      cyan.push(coreGlow);

      const chestGroup = this.addMergedGroup(spine2Bone, 'Chest', {
        white,
        dark,
        cyan,
      });

      // 回避ブースト時に伸長する背面推進プラズマコーン（2基）
      if (chestGroup) {
        const flameGeo = new THREE.ConeGeometry(0.036, 0.24, 10, 1, true);
        flameGeo.rotateX(Math.PI);
        flameGeo.translate(0, -0.12, 0);
        this.ownedGeos.push(flameGeo);

        for (const s of [-1, 1] as const) {
          const flame = new THREE.Mesh(flameGeo, this.thrusterFlameMat);
          flame.name = `${SUIT_NODE_PREFIX}ThrusterFlame_${s < 0 ? 'R' : 'L'}`;
          flame.position.set(s * 0.088, -0.038, -0.186);
          flame.rotation.x = 0.28;
          flame.castShadow = false;
          flame.receiveShadow = false;
          flame.frustumCulled = false;
          chestGroup.add(flame);
          this.thrusterFlames.push(flame);
        }
      }

      this.buildBackAttachments(spine2Bone);
    }

    // -----------------------------------------------------------------------
    // 4. 腹部・腰アーマー＆タクティカルベルト（Spine1 / Hips）
    // -----------------------------------------------------------------------
    const spine1Bone = bones.find('Spine1');
    if (spine1Bone) {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const midCore = new THREE.CylinderGeometry(0.128, 0.122, 0.15, 14);
      midCore.scale(1.12, 1.0, 0.84);
      midCore.translate(0, 0.052, 0.0);
      dark.push(midCore);

      const abPlate = new THREE.BoxGeometry(0.165, 0.105, 0.05);
      abPlate.translate(0, 0.055, 0.098);
      white.push(abPlate);

      const sideLineL = new THREE.BoxGeometry(0.018, 0.085, 0.065);
      sideLineL.translate(0.145, 0.055, 0.01);
      cyan.push(sideLineL);
      const sideLineR = new THREE.BoxGeometry(0.018, 0.085, 0.065);
      sideLineR.translate(-0.145, 0.055, 0.01);
      cyan.push(sideLineR);

      this.addMergedGroup(spine1Bone, 'MidTorso', { white, dark, cyan });
    }

    const hipsBone = bones.find('Hips');
    if (hipsBone) {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const pelvis = new THREE.CylinderGeometry(0.132, 0.125, 0.16, 14);
      pelvis.scale(1.16, 1.0, 0.88);
      pelvis.translate(0, 0.01, 0.0);
      dark.push(pelvis);

      const frontSkirt = new THREE.BoxGeometry(0.15, 0.125, 0.048);
      frontSkirt.translate(0, 0.015, 0.108);
      white.push(frontSkirt);

      const rearSkirt = new THREE.BoxGeometry(0.19, 0.12, 0.048);
      rearSkirt.translate(0, 0.015, -0.104);
      white.push(rearSkirt);

      for (const s of [-1, 1] as const) {
        const hipGuard = new THREE.BoxGeometry(0.042, 0.135, 0.14);
        hipGuard.rotateZ(s * -0.14);
        hipGuard.translate(s * 0.155, -0.005, 0.0);
        white.push(hipGuard);
      }

      const buckle = new THREE.BoxGeometry(0.072, 0.036, 0.025);
      buckle.translate(0, 0.058, 0.128);
      cyan.push(buckle);

      this.addMergedGroup(hipsBone, 'Hips', { white, dark, cyan });
    }

    // -----------------------------------------------------------------------
    // 5. 両腕（肩アーマー着脱4種・上腕・前腕ガントレット・グローブ）
    // -----------------------------------------------------------------------
    for (const side of ['Left', 'Right'] as const) {
      const armBone = bones.find(`${side}Arm`);
      if (armBone) {
        const white: THREE.BufferGeometry[] = [];
        const dark: THREE.BufferGeometry[] = [];
        const cyan: THREE.BufferGeometry[] = [];

        const sleeve = new THREE.CylinderGeometry(0.058, 0.05, 0.195, 12);
        sleeve.translate(0, 0.095, 0);
        dark.push(sleeve);

        const pauldron = new THREE.SphereGeometry(0.092, 12, 10);
        pauldron.scale(1.02, 0.92, 1.05);
        pauldron.translate(0, 0.036, 0);
        white.push(pauldron);

        const cuff = new THREE.CylinderGeometry(0.064, 0.058, 0.078, 12);
        cuff.translate(0, 0.135, 0);
        white.push(cuff);

        const armRing = new THREE.TorusGeometry(0.062, 0.007, 6, 14);
        armRing.rotateX(Math.PI * 0.5);
        armRing.translate(0, 0.098, 0);
        cyan.push(armRing);

        this.addMergedGroup(armBone, `${side}Arm`, { white, dark, cyan });
        this.buildShoulderAttachments(armBone, side);
      }

      const foreArmBone = bones.find(`${side}ForeArm`);
      if (foreArmBone) {
        const white: THREE.BufferGeometry[] = [];
        const dark: THREE.BufferGeometry[] = [];
        const cyan: THREE.BufferGeometry[] = [];

        const elbow = new THREE.SphereGeometry(0.056, 10, 8);
        elbow.translate(0, 0.01, 0);
        dark.push(elbow);

        const inner = new THREE.CylinderGeometry(0.048, 0.04, 0.2, 12);
        inner.translate(0, 0.102, 0);
        dark.push(inner);

        const gauntProfile = [
          new THREE.Vector2(0.048, 0.028),
          new THREE.Vector2(0.062, 0.055),
          new THREE.Vector2(0.06, 0.145),
          new THREE.Vector2(0.048, 0.192),
          new THREE.Vector2(0.042, 0.198),
        ];
        const gauntlet = new THREE.LatheGeometry(gauntProfile, 12);
        white.push(gauntlet);

        const wristRing = new THREE.TorusGeometry(0.051, 0.0075, 6, 14);
        wristRing.rotateX(Math.PI * 0.5);
        wristRing.translate(0, 0.175, 0);
        cyan.push(wristRing);

        this.addMergedGroup(foreArmBone, `${side}ForeArm`, {
          white,
          dark,
          cyan,
        });
      }

      const handBone = bones.find(`${side}Hand`);
      if (handBone) {
        const white: THREE.BufferGeometry[] = [];
        const dark: THREE.BufferGeometry[] = [];

        const glove = new THREE.BoxGeometry(0.064, 0.092, 0.046);
        glove.translate(0, 0.048, 0.004);
        dark.push(glove);

        const knuckle = new THREE.BoxGeometry(0.068, 0.056, 0.022);
        knuckle.translate(0, 0.044, -0.02);
        white.push(knuckle);

        this.addMergedGroup(handBone, `${side}Hand`, { white, dark });
      }
    }

    // -----------------------------------------------------------------------
    // 6. 両脚（太もも装甲・膝アーマー・すねガード・タクティカルブーツ）
    // -----------------------------------------------------------------------
    for (const side of ['Left', 'Right'] as const) {
      const upLegBone = bones.find(`${side}UpLeg`);
      if (upLegBone) {
        const white: THREE.BufferGeometry[] = [];
        const dark: THREE.BufferGeometry[] = [];
        const cyan: THREE.BufferGeometry[] = [];

        const thighInner = new THREE.CylinderGeometry(0.072, 0.058, 0.295, 12);
        thighInner.translate(0, 0.145, 0);
        dark.push(thighInner);

        const thighArmor = new THREE.CylinderGeometry(0.082, 0.068, 0.205, 10);
        thighArmor.scale(1.04, 1.0, 1.08);
        thighArmor.translate(0, 0.135, 0.008);
        white.push(thighArmor);

        const thighRing = new THREE.TorusGeometry(0.074, 0.007, 6, 14);
        thighRing.rotateX(Math.PI * 0.5);
        thighRing.translate(0, 0.235, 0.004);
        cyan.push(thighRing);

        this.addMergedGroup(upLegBone, `${side}UpLeg`, { white, dark, cyan });
      }

      const legBone = bones.find(`${side}Leg`);
      if (legBone) {
        const white: THREE.BufferGeometry[] = [];
        const dark: THREE.BufferGeometry[] = [];
        const cyan: THREE.BufferGeometry[] = [];

        const kneeJoint = new THREE.SphereGeometry(0.062, 10, 8);
        kneeJoint.translate(0, 0.008, 0);
        dark.push(kneeJoint);

        const kneePad = new THREE.BoxGeometry(0.095, 0.088, 0.062);
        kneePad.translate(0, 0.015, 0.048);
        white.push(kneePad);

        const shinInner = new THREE.CylinderGeometry(0.058, 0.046, 0.29, 12);
        shinInner.translate(0, 0.145, 0);
        dark.push(shinInner);

        const shinGuard = new THREE.CylinderGeometry(0.068, 0.056, 0.21, 10);
        shinGuard.scale(1.02, 1.0, 1.12);
        shinGuard.translate(0, 0.165, 0.01);
        white.push(shinGuard);

        const ankleRing = new THREE.TorusGeometry(0.056, 0.0075, 6, 14);
        ankleRing.rotateX(Math.PI * 0.5);
        ankleRing.translate(0, 0.268, 0.004);
        cyan.push(ankleRing);

        this.addMergedGroup(legBone, `${side}Leg`, { white, dark, cyan });
      }

      const footBone = bones.find(`${side}Foot`);
      if (footBone) {
        const white: THREE.BufferGeometry[] = [];
        const dark: THREE.BufferGeometry[] = [];

        const bootSole = new THREE.BoxGeometry(0.096, 0.19, 0.062);
        bootSole.translate(0, 0.088, -0.006);
        dark.push(bootSole);

        const bootUpper = new THREE.BoxGeometry(0.09, 0.155, 0.048);
        bootUpper.translate(0, 0.096, 0.022);
        white.push(bootUpper);

        this.addMergedGroup(footBone, `${side}Foot`, { white, dark });
      }
    }
  }

  // -------------------------------------------------------------------------
  // PR #10A: 頭部着脱パーツ 4種
  // -------------------------------------------------------------------------
  private buildHeadAttachments(headBone: THREE.Object3D): void {
    // 1) standard（追加パーツなし）
    const stdGroup = new THREE.Group();
    stdGroup.name = `${SUIT_NODE_PREFIX}Head_standard`;
    stdGroup.visible = false;
    headBone.add(stdGroup);
    this.attachmentRootGroups.push(stdGroup);
    this.headAttachmentGroups.head_standard = stdGroup;

    // 2) head_tactical_visor（PRO：鋭角バイザーフード＋通信フィン）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const browHood = new THREE.BoxGeometry(0.24, 0.036, 0.11);
      browHood.rotateX(0.26);
      browHood.translate(0, 0.242, 0.125);
      dark.push(browHood);

      const eyeBar = new THREE.BoxGeometry(0.23, 0.016, 0.024);
      eyeBar.translate(0, 0.228, 0.172);
      cyan.push(eyeBar);

      for (const s of [-1, 1] as const) {
        const commFin = new THREE.BoxGeometry(0.018, 0.145, 0.062);
        commFin.rotateX(-0.42);
        commFin.rotateZ(s * -0.18);
        commFin.translate(s * 0.152, 0.275, -0.055);
        white.push(commFin);

        const commGlow = new THREE.BoxGeometry(0.008, 0.11, 0.016);
        commGlow.rotateX(-0.42);
        commGlow.rotateZ(s * -0.18);
        commGlow.translate(s * 0.16, 0.28, -0.06);
        cyan.push(commGlow);
      }

      this.headAttachmentGroups.head_tactical_visor = this.addAttachmentGroup(
        headBone,
        'Head_tactical_visor',
        { white, dark, cyan },
      );
    }

    // 3) head_dual_blade（ELITE：大型V字デュアルブレードアンテナ＋後方クレスト）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const mount = new THREE.BoxGeometry(0.095, 0.052, 0.06);
      mount.translate(0, 0.292, 0.115);
      dark.push(mount);

      for (const s of [-1, 1] as const) {
        const blade = new THREE.BoxGeometry(0.024, 0.255, 0.036);
        blade.rotateZ(s * -0.58);
        blade.rotateX(-0.24);
        blade.translate(s * 0.102, 0.365, 0.095);
        white.push(blade);

        const bladeGlow = new THREE.BoxGeometry(0.012, 0.23, 0.016);
        bladeGlow.rotateZ(s * -0.58);
        bladeGlow.rotateX(-0.24);
        bladeGlow.translate(s * 0.104, 0.37, 0.112);
        cyan.push(bladeGlow);
      }

      const rearBlade = new THREE.BoxGeometry(0.03, 0.15, 0.085);
      rearBlade.rotateX(-0.55);
      rearBlade.translate(0, 0.335, -0.12);
      white.push(rearBlade);

      this.headAttachmentGroups.head_dual_blade = this.addAttachmentGroup(
        headBone,
        'Head_dual_blade',
        { white, dark, cyan },
      );
    }

    // 4) head_sovereign_crown（ICON：王冠発光V字クレスト＋側頭大型フィン＋ホロ光冠）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const crownBase = new THREE.TorusGeometry(0.145, 0.014, 6, 20);
      crownBase.rotateX(Math.PI * 0.5);
      crownBase.translate(0, 0.312, 0.008);
      dark.push(crownBase);

      for (const s of [-1, 1] as const) {
        const vHorn = new THREE.BoxGeometry(0.026, 0.285, 0.042);
        vHorn.rotateZ(s * -0.68);
        vHorn.rotateX(-0.18);
        vHorn.translate(s * 0.118, 0.39, 0.092);
        cyan.push(vHorn);

        const templeWing = new THREE.BoxGeometry(0.022, 0.22, 0.095);
        templeWing.rotateZ(s * -0.34);
        templeWing.rotateX(-0.36);
        templeWing.translate(s * 0.168, 0.305, -0.045);
        white.push(templeWing);

        const templeGlow = new THREE.BoxGeometry(0.01, 0.19, 0.02);
        templeGlow.rotateZ(s * -0.34);
        templeGlow.rotateX(-0.36);
        templeGlow.translate(s * 0.18, 0.31, -0.055);
        cyan.push(templeGlow);
      }

      const centerSpire = new THREE.ConeGeometry(0.032, 0.165, 6);
      centerSpire.translate(0, 0.428, 0.095);
      cyan.push(centerSpire);

      const group = this.addAttachmentGroup(headBone, 'Head_sovereign_crown', {
        white,
        dark,
        cyan,
      });

      const haloGeo = new THREE.TorusGeometry(0.185, 0.008, 6, 28);
      haloGeo.rotateX(Math.PI * 0.5);
      const crownHolo = this.addHoloMesh(
        group,
        'Head_CrownHalo',
        haloGeo,
        this.holoPrimaryMat,
      );
      crownHolo.position.set(0, 0.398, -0.01);

      this.headAttachmentGroups.head_sovereign_crown = group;
    }
  }

  // -------------------------------------------------------------------------
  // PR #10A: 肩部着脱パーツ 4種（左右両腕にアタッチ）
  // -------------------------------------------------------------------------
  private buildShoulderAttachments(
    armBone: THREE.Object3D,
    side: 'Left' | 'Right',
  ): void {
    const s = side === 'Left' ? 1 : -1;

    // 1) standard（ベース肩球のみ）
    const stdGroup = new THREE.Group();
    stdGroup.name = `${SUIT_NODE_PREFIX}${side}Shoulder_standard`;
    stdGroup.visible = false;
    armBone.add(stdGroup);
    this.attachmentRootGroups.push(stdGroup);
    this.shoulderAttachmentGroups.shoulder_standard.push(stdGroup);

    // 2) shoulder_heavy_pauldron（PRO：重装多層ポールダロン）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const outerShell = new THREE.BoxGeometry(0.185, 0.13, 0.185);
      outerShell.rotateZ(s * -0.18);
      outerShell.translate(s * 0.018, 0.04, 0);
      white.push(outerShell);

      const trimBand = new THREE.BoxGeometry(0.195, 0.022, 0.196);
      trimBand.rotateZ(s * -0.18);
      trimBand.translate(s * 0.02, 0.024, 0);
      dark.push(trimBand);

      const glowStrip = new THREE.BoxGeometry(0.198, 0.014, 0.055);
      glowStrip.rotateZ(s * -0.18);
      glowStrip.translate(s * 0.022, 0.072, 0);
      cyan.push(glowStrip);

      const g = this.addAttachmentGroup(armBone, `${side}Shoulder_heavy`, {
        white,
        dark,
        cyan,
      });
      this.shoulderAttachmentGroups.shoulder_heavy_pauldron.push(g);
    }

    // 3) shoulder_blade_fins（ELITE：跳ね上げ発光ブレードフィン）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const base = new THREE.BoxGeometry(0.165, 0.105, 0.175);
      base.rotateZ(s * -0.2);
      base.translate(s * 0.018, 0.036, 0);
      dark.push(base);

      const finTop = new THREE.BoxGeometry(0.195, 0.032, 0.145);
      finTop.rotateZ(s * 0.56);
      finTop.translate(s * 0.088, 0.108, 0);
      white.push(finTop);

      const finGlow = new THREE.BoxGeometry(0.205, 0.014, 0.042);
      finGlow.rotateZ(s * 0.56);
      finGlow.translate(s * 0.095, 0.122, 0);
      cyan.push(finGlow);

      const finBack = new THREE.BoxGeometry(0.03, 0.145, 0.125);
      finBack.rotateZ(s * -0.45);
      finBack.rotateX(-0.28);
      finBack.translate(s * 0.086, 0.086, -0.055);
      white.push(finBack);

      const g = this.addAttachmentGroup(armBone, `${side}Shoulder_blade_fins`, {
        white,
        dark,
        cyan,
      });
      this.shoulderAttachmentGroups.shoulder_blade_fins.push(g);
    }

    // 4) shoulder_imperial_mantle（ICON：大型2段マント装甲＋垂直発光クレスト＋ホロフレア）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const tier1 = new THREE.BoxGeometry(0.215, 0.088, 0.22);
      tier1.rotateZ(s * -0.18);
      tier1.translate(s * 0.025, 0.068, 0);
      white.push(tier1);

      const tier2 = new THREE.BoxGeometry(0.245, 0.078, 0.205);
      tier2.rotateZ(s * -0.32);
      tier2.translate(s * 0.052, 0.012, 0);
      dark.push(tier2);

      const crestFin = new THREE.BoxGeometry(0.032, 0.21, 0.16);
      crestFin.rotateZ(s * -0.52);
      crestFin.translate(s * 0.096, 0.145, -0.015);
      white.push(crestFin);

      const neon1 = new THREE.BoxGeometry(0.225, 0.016, 0.228);
      neon1.rotateZ(s * -0.18);
      neon1.translate(s * 0.026, 0.088, 0);
      cyan.push(neon1);

      const neon2 = new THREE.BoxGeometry(0.018, 0.205, 0.032);
      neon2.rotateZ(s * -0.52);
      neon2.translate(s * 0.106, 0.15, -0.015);
      cyan.push(neon2);

      const g = this.addAttachmentGroup(armBone, `${side}Shoulder_imperial`, {
        white,
        dark,
        cyan,
      });

      const flareGeo = new THREE.PlaneGeometry(0.19, 0.28);
      const flare = this.addHoloMesh(
        g,
        `${side}Shoulder_HoloFlare`,
        flareGeo,
        this.holoSecondaryMat,
      );
      flare.position.set(s * 0.145, 0.165, -0.03);
      flare.rotation.set(-0.22, s * 0.26, s * -0.55);

      this.shoulderAttachmentGroups.shoulder_imperial_mantle.push(g);
    }
  }

  // -------------------------------------------------------------------------
  // PR #10A: 背部着脱パーツ 4種（TPS 背面視点で最も格の違いが見える象徴部位）
  // -------------------------------------------------------------------------
  private buildBackAttachments(spine2Bone: THREE.Object3D): void {
    // 1) back_standard（標準バックパック）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const backMain = new THREE.BoxGeometry(0.22, 0.21, 0.095);
      backMain.translate(0, 0.088, -0.138);
      white.push(backMain);

      const backSpine = new THREE.BoxGeometry(0.055, 0.23, 0.045);
      backSpine.translate(0, 0.082, -0.182);
      dark.push(backSpine);

      for (const s of [-1, 1] as const) {
        const pod = new THREE.BoxGeometry(0.072, 0.18, 0.082);
        pod.rotateZ(s * -0.14);
        pod.translate(s * 0.096, 0.095, -0.162);
        white.push(pod);

        const nozzle = new THREE.CylinderGeometry(0.026, 0.036, 0.068, 10);
        nozzle.rotateX(0.28);
        nozzle.translate(s * 0.088, -0.01, -0.176);
        dark.push(nozzle);

        const thrusterLine = new THREE.BoxGeometry(0.016, 0.145, 0.018);
        thrusterLine.rotateZ(s * -0.14);
        thrusterLine.translate(s * 0.098, 0.1, -0.205);
        cyan.push(thrusterLine);

        const nozzleCore = new THREE.CylinderGeometry(0.02, 0.02, 0.016, 10);
        nozzleCore.rotateX(0.28);
        nozzleCore.translate(s * 0.088, -0.038, -0.184);
        cyan.push(nozzleCore);
      }

      this.backAttachmentGroups.back_standard = this.addAttachmentGroup(
        spine2Bone,
        'Back_standard',
        { white, dark, cyan },
      );
    }

    // 2) back_twin_thruster（PRO：大型ハの字ツインスラスター＋上部スタビライザー）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const core = new THREE.BoxGeometry(0.22, 0.22, 0.1);
      core.translate(0, 0.095, -0.14);
      dark.push(core);

      for (const s of [-1, 1] as const) {
        const pod = new THREE.BoxGeometry(0.11, 0.34, 0.13);
        pod.rotateZ(s * -0.26);
        pod.rotateX(0.12);
        pod.translate(s * 0.165, 0.145, -0.195);
        white.push(pod);

        const winglet = new THREE.BoxGeometry(0.22, 0.042, 0.068);
        winglet.rotateZ(s * 0.48);
        winglet.translate(s * 0.235, 0.295, -0.21);
        white.push(winglet);

        const slit = new THREE.BoxGeometry(0.022, 0.26, 0.022);
        slit.rotateZ(s * -0.26);
        slit.rotateX(0.12);
        slit.translate(s * 0.175, 0.15, -0.258);
        cyan.push(slit);

        const nozzle = new THREE.CylinderGeometry(0.044, 0.056, 0.095, 12);
        nozzle.rotateX(0.28);
        nozzle.translate(s * 0.132, -0.028, -0.195);
        dark.push(nozzle);

        const nozzleGlow = new THREE.CylinderGeometry(0.032, 0.032, 0.018, 12);
        nozzleGlow.rotateX(0.28);
        nozzleGlow.translate(s * 0.132, -0.068, -0.208);
        cyan.push(nozzleGlow);
      }

      this.backAttachmentGroups.back_twin_thruster = this.addAttachmentGroup(
        spine2Bone,
        'Back_twin_thruster',
        { white, dark, cyan },
      );
    }

    // 3) back_holo_wings（ELITE：左右展開・多枚ブレード半透明ホロウィング）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const emitter = new THREE.BoxGeometry(0.24, 0.24, 0.11);
      emitter.translate(0, 0.105, -0.142);
      dark.push(emitter);

      const coreHex = new THREE.CylinderGeometry(0.068, 0.068, 0.042, 6);
      coreHex.rotateX(Math.PI * 0.5);
      coreHex.translate(0, 0.12, -0.205);
      cyan.push(coreHex);

      for (const s of [-1, 1] as const) {
        const pylon = new THREE.BoxGeometry(0.06, 0.2, 0.08);
        pylon.rotateZ(s * -0.42);
        pylon.translate(s * 0.135, 0.175, -0.185);
        white.push(pylon);
      }

      const group = this.addAttachmentGroup(spine2Bone, 'Back_holo_wings', {
        white,
        dark,
        cyan,
      });

      const makeWingSide = (sign: 1 | -1): THREE.Group => {
        const wingPivot = new THREE.Group();
        wingPivot.name = `${SUIT_NODE_PREFIX}HoloWingPivot_${sign > 0 ? 'L' : 'R'}`;
        wingPivot.position.set(sign * 0.12, 0.17, -0.21);

        // 3枚ブレード構成の鋭いエネルギー翼
        const bladeSpecs = [
          { w: 0.72, h: 0.18, x: sign * 0.34, y: 0.22, rz: sign * 0.42, mat: this.holoPrimaryMat },
          { w: 0.6, h: 0.14, x: sign * 0.29, y: 0.05, rz: sign * 0.16, mat: this.holoSecondaryMat },
          { w: 0.44, h: 0.11, x: sign * 0.22, y: -0.1, rz: sign * -0.18, mat: this.holoPrimaryMat },
        ];
        for (let i = 0; i < bladeSpecs.length; i += 1) {
          const spec = bladeSpecs[i];
          const plane = new THREE.PlaneGeometry(spec.w, spec.h);
          const mesh = this.addHoloMesh(
            wingPivot,
            `HoloWingBlade_${sign > 0 ? 'L' : 'R'}_${i}`,
            plane,
            spec.mat,
          );
          mesh.position.set(spec.x, spec.y, -0.02 * i);
          mesh.rotation.z = spec.rz;
        }
        group.add(wingPivot);
        return wingPivot;
      };

      this.holoWingLeftGroup = makeWingSide(1);
      this.holoWingRightGroup = makeWingSide(-1);
      this.backAttachmentGroups.back_holo_wings = group;
    }

    // 4) back_zero_halo（ICON：回転する多重エネルギー光輪＋翼フィン）
    {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      const reactor = new THREE.CylinderGeometry(0.11, 0.125, 0.095, 8);
      reactor.rotateX(Math.PI * 0.5);
      reactor.translate(0, 0.125, -0.15);
      dark.push(reactor);

      const reactorCore = new THREE.CylinderGeometry(0.068, 0.068, 0.045, 8);
      reactorCore.rotateX(Math.PI * 0.5);
      reactorCore.translate(0, 0.125, -0.2);
      cyan.push(reactorCore);

      for (const s of [-1, 1] as const) {
        const wingFin = new THREE.BoxGeometry(0.32, 0.056, 0.042);
        wingFin.rotateZ(s * 0.58);
        wingFin.translate(s * 0.28, 0.26, -0.21);
        white.push(wingFin);

        const subFin = new THREE.BoxGeometry(0.24, 0.036, 0.032);
        subFin.rotateZ(s * -0.46);
        subFin.translate(s * 0.25, -0.01, -0.21);
        white.push(subFin);

        const finTrim = new THREE.BoxGeometry(0.3, 0.018, 0.018);
        finTrim.rotateZ(s * 0.58);
        finTrim.translate(s * 0.285, 0.275, -0.228);
        cyan.push(finTrim);
      }

      const group = this.addAttachmentGroup(spine2Bone, 'Back_zero_halo', {
        white,
        dark,
        cyan,
      });

      // 外側回転光輪＋6基エネルギーパイロン
      const outer = new THREE.Group();
      outer.name = `${SUIT_NODE_PREFIX}ZeroHalo_Outer`;
      outer.position.set(0, 0.165, -0.255);
      const outerTorus = this.addHoloMesh(
        outer,
        'ZeroHalo_OuterRing',
        new THREE.TorusGeometry(0.42, 0.022, 8, 40),
        this.holoPrimaryMat,
      );
      outerTorus.position.set(0, 0, 0);

      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI * 2 * i) / 6;
        const pylonGeo = new THREE.BoxGeometry(0.032, 0.12, 0.018);
        const pylon = this.addHoloMesh(
          outer,
          `ZeroHalo_Pylon_${i}`,
          pylonGeo,
          this.holoSecondaryMat,
        );
        pylon.position.set(Math.cos(angle) * 0.49, Math.sin(angle) * 0.49, 0);
        pylon.rotation.z = angle + Math.PI * 0.5;
      }
      group.add(outer);
      this.haloOuterGroup = outer;

      // 内側逆回転光輪
      const inner = new THREE.Group();
      inner.name = `${SUIT_NODE_PREFIX}ZeroHalo_Inner`;
      inner.position.set(0, 0.165, -0.242);
      const innerTorus = this.addHoloMesh(
        inner,
        'ZeroHalo_InnerRing',
        new THREE.TorusGeometry(0.285, 0.014, 6, 32),
        this.holoSecondaryMat,
      );
      innerTorus.position.set(0, 0, 0);
      group.add(inner);
      this.haloInnerGroup = inner;

      this.backAttachmentGroups.back_zero_halo = group;
    }
  }
}
