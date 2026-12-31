/**
 * FIX-ZF2-COMBAT-AND-AVATAR: ZERO FRONTIER VR戦闘専用「タクティカルVRスーツ」自動換装コントローラ。
 * - VR試験室／模擬戦に入場している間だけ、プレイヤー外観を
 *   白（パールホワイト）×ダークグレー装甲×シアン発光のタクティカルVRスーツへ切り替える。
 * - 街の普段着メッシュ（赤キャップ・青リュック・私服・クローゼットアクセ）は
 *   元の `visible` 状態を退避して非表示化し、VR 退室時に 100% 元通りへ復元する。
 * - 初回構築時に全ジオメトリ・マテリアルを一度だけ生成し、以降は表示切替のみで負荷ゼロ。
 * - 全メッシュ `castShadow = false` / `receiveShadow = false`、毎フレーム GC 確保ゼロ、
 *   標準 PBR / Basic マテリアルと共有手続き型テクスチャのみで構成。
 */

import * as THREE from 'three';
import {
  createNormalizedBoneLookup,
  type LoadedPlayerModel,
} from '../player/playerModel';
import { mergeSimpleGeometries } from '../world/infraGeometry';
import { getOrCreateVrPbrTextures } from './vrPbrTextures';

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

function createSuitTextures(anisotropy: number): SuitTextures {
  const owned: THREE.CanvasTexture[] = [];
  const register = (t: THREE.CanvasTexture): THREE.CanvasTexture => {
    owned.push(t);
    return t;
  };

  // 1) ダークグレー装甲＆テクニカルカーボン織目 (256x256)
  const sz = 256;
  const col = createCanvas2D(sz, sz);
  const rough = createCanvas2D(sz, sz);
  const bump = createCanvas2D(sz, sz);
  if (col.ctx && rough.ctx && bump.ctx) {
    const c = col.ctx;
    const r = rough.ctx;
    const b = bump.ctx;

    const grad = c.createLinearGradient(0, 0, sz, sz);
    grad.addColorStop(0, '#1e2836');
    grad.addColorStop(0.5, '#2b3748');
    grad.addColorStop(1, '#1a2330');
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
        c.fillStyle = '#314054';
        c.fillRect(px, y, step * 0.5 - 1, step - 2);
        c.fillStyle = '#40526b';
        c.fillRect(px, y, step * 0.5 - 1, 2);

        r.fillStyle = 'rgb(96, 96, 96)';
        r.fillRect(px, y, step * 0.5 - 1, step - 2);
        b.fillStyle = 'rgb(172, 172, 172)';
        b.fillRect(px, y, step * 0.5 - 1, step - 2);
      }
    }

    // 精密装甲パネル継ぎ目
    c.fillStyle = '#111822';
    b.fillStyle = 'rgb(40, 40, 40)';
    c.fillRect(0, 62, sz, 3);
    c.fillRect(0, 190, sz, 3);
    c.fillRect(126, 0, 3, sz);
    b.fillRect(0, 62, sz, 3);
    b.fillRect(0, 190, sz, 3);
    b.fillRect(126, 0, 3, sz);

    c.fillStyle = 'rgba(148, 210, 240, 0.22)';
    c.fillRect(0, 65, sz, 1);
    c.fillRect(0, 193, sz, 1);
  }

  // 2) シアン発光バイザー＆HUDマイクログリッド (256x256)
  const vz = 256;
  const vCol = createCanvas2D(vz, vz);
  const vEm = createCanvas2D(vz, vz);
  const drawVisor = (ctx: CanvasRenderingContext2D, isEmissive: boolean): void => {
    const bg = ctx.createLinearGradient(0, 0, 0, vz);
    bg.addColorStop(0, isEmissive ? '#086088' : '#0b2d45');
    bg.addColorStop(0.35, isEmissive ? '#24e6ff' : '#32d8f8');
    bg.addColorStop(0.55, isEmissive ? '#a8fcff' : '#8ef7ff');
    bg.addColorStop(0.75, isEmissive ? '#1ad6f8' : '#24bfe8');
    bg.addColorStop(1, isEmissive ? '#074868' : '#092236');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, vz, vz);

    // 六角マイクロハニカムグリッド
    ctx.strokeStyle = isEmissive
      ? 'rgba(230, 255, 255, 0.48)'
      : 'rgba(200, 250, 255, 0.35)';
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
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(0, Math.round(vz * 0.48), vz, 5);
    ctx.fillStyle = 'rgba(0, 24, 38, 0.24)';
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
  private readonly thrusterFlames: THREE.Mesh[] = [];
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly textures: SuitTextures;

  private readonly whiteArmorMat: THREE.MeshStandardMaterial;
  private readonly darkArmorMat: THREE.MeshStandardMaterial;
  private readonly visorMat: THREE.MeshStandardMaterial;
  private readonly cyanTrimMat: THREE.MeshStandardMaterial;
  private readonly thrusterFlameMat: THREE.MeshBasicMaterial;

  // VR 入場前の普段着（赤キャップ・青リュック・私服・メガネ/マフラー等）可視状態退避
  private readonly savedCasualVisibility = new Map<THREE.Object3D, boolean>();
  private readonly scratchRainbowColor = new THREE.Color();
  private readonly scratchHitColor = new THREE.Color(0xff3b18);
  private readonly scratchBaseWhiteEmissive = new THREE.Color(0x283f58);
  private readonly scratchBaseDarkEmissive = new THREE.Color(0x182738);
  private readonly scratchBaseVisorEmissive = new THREE.Color(0x38f4ff);
  private readonly scratchBaseTrimEmissive = new THREE.Color(0x28f2ff);
  private skinVariant: 'standard' | 'zero_infinity' = 'standard';
  private active = false;
  private disposed = false;
  private currentBoost01 = 0;
  private hitFlash01 = 0;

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
      color: 0xdce6f2,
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
      color: 0xffffff,
      map: this.textures.visorMap,
      emissiveMap: this.textures.visorEmissiveMap,
      emissive: new THREE.Color(0x38f4ff),
      emissiveIntensity: 1.65,
      roughness: 0.16,
      metalness: 0.14,
      envMapIntensity: 1.2,
    });
    this.cyanTrimMat = new THREE.MeshStandardMaterial({
      color: 0xc2fcff,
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
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.ownedMats.push(
      this.whiteArmorMat,
      this.darkArmorMat,
      this.visorMat,
      this.cyanTrimMat,
      this.thrusterFlameMat,
    );

    this.buildSuitOnSkeleton();
    this.setVisibleAll(false);
  }

  public isActive(): boolean {
    return this.active;
  }

  /**
   * PR #3: LEGEND カード「ゼロ・インフィニティ」装備時の限定白銀×虹シアン発光スーツ切替（マテリアル色・発光切替のみで負荷ゼロ）。
   */
  public setSkinVariant(variant: 'standard' | 'zero_infinity'): void {
    if (this.disposed) return;
    if (this.skinVariant === variant) return;
    this.skinVariant = variant;

    if (variant === 'zero_infinity') {
      this.scratchBaseWhiteEmissive.setHex(0x4b779e);
      this.scratchBaseDarkEmissive.setHex(0x3a6486);
      this.scratchBaseVisorEmissive.setHex(0x67f8ff);
      this.scratchBaseTrimEmissive.setHex(0x67f8ff);

      this.whiteArmorMat.color.setHex(0xffffff);
      this.whiteArmorMat.emissive.copy(this.scratchBaseWhiteEmissive);
      this.whiteArmorMat.emissiveIntensity = 0.56;
      this.whiteArmorMat.roughness = 0.18;
      this.whiteArmorMat.metalness = 0.42;

      this.darkArmorMat.color.setHex(0xe8f4ff);
      this.darkArmorMat.emissive.copy(this.scratchBaseDarkEmissive);
      this.darkArmorMat.emissiveIntensity = 0.44;
      this.darkArmorMat.roughness = 0.24;
      this.darkArmorMat.metalness = 0.48;

      this.visorMat.emissive.copy(this.scratchBaseVisorEmissive);
      this.cyanTrimMat.emissive.copy(this.scratchBaseTrimEmissive);
      this.thrusterFlameMat.color.setHex(0x98fbff);
    } else {
      this.scratchBaseWhiteEmissive.setHex(0x283f58);
      this.scratchBaseDarkEmissive.setHex(0x182738);
      this.scratchBaseVisorEmissive.setHex(0x38f4ff);
      this.scratchBaseTrimEmissive.setHex(0x28f2ff);

      this.whiteArmorMat.color.setHex(0xf7fbff);
      this.whiteArmorMat.emissive.copy(this.scratchBaseWhiteEmissive);
      this.whiteArmorMat.emissiveIntensity = 0.36;
      this.whiteArmorMat.roughness = 0.34;
      this.whiteArmorMat.metalness = 0.12;

      this.darkArmorMat.color.setHex(0xdce6f2);
      this.darkArmorMat.emissive.copy(this.scratchBaseDarkEmissive);
      this.darkArmorMat.emissiveIntensity = 0.3;
      this.darkArmorMat.roughness = 0.44;
      this.darkArmorMat.metalness = 0.22;

      this.visorMat.emissive.copy(this.scratchBaseVisorEmissive);
      this.cyanTrimMat.emissive.copy(this.scratchBaseTrimEmissive);
      this.thrusterFlameMat.color.setHex(0x6ef8ff);
    }
    if (this.hitFlash01 > 0.005) {
      this.applyHitFlashVisual(this.hitFlash01);
    }
  }

  /**
   * ゼロ・インフィニティ装備中のみ虹シアン発光の微小色相シフトを更新（毎フレーム GC ゼロ）。
   */
  public updateSkinAnimation(elapsedSec: number): void {
    if (
      this.disposed ||
      !this.active ||
      this.skinVariant !== 'zero_infinity' ||
      this.hitFlash01 > 0.005
    ) {
      return;
    }
    const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 2.4);
    // シアン(0.50)〜プリズムブルー(0.57)〜オーロラバイオレット(0.74)を滑らかに循環
    const hue = 0.48 + wave * 0.24;
    this.scratchRainbowColor.setHSL(hue, 0.96, 0.62);
    this.cyanTrimMat.emissive.copy(this.scratchRainbowColor);
    this.visorMat.emissive.copy(this.scratchRainbowColor);
    this.thrusterFlameMat.color.copy(this.scratchRainbowColor);
  }

  /**
   * PR #8: 被弾時の赤オレンジ一瞬発光フィードバック（0〜1、ゼロアロケーション）。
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
    const isInf = this.skinVariant === 'zero_infinity';
    const baseWhiteInt = isInf ? 0.56 : 0.36;
    const baseDarkInt = isInf ? 0.44 : 0.3;
    const baseTrimInt = (isInf ? 1.85 : 1.45) + this.currentBoost01 * 2.15;
    const baseVisorInt = (isInf ? 1.9 : 1.6) + this.currentBoost01 * 0.75;

    if (clamped <= 0.005) {
      this.whiteArmorMat.emissive.copy(this.scratchBaseWhiteEmissive);
      this.darkArmorMat.emissive.copy(this.scratchBaseDarkEmissive);
      this.visorMat.emissive.copy(this.scratchBaseVisorEmissive);
      this.cyanTrimMat.emissive.copy(this.scratchBaseTrimEmissive);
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

    this.whiteArmorMat.emissiveIntensity = baseWhiteInt + clamped * 2.1;
    this.darkArmorMat.emissiveIntensity = baseDarkInt + clamped * 1.95;
    this.visorMat.emissiveIntensity = baseVisorInt + clamped * 1.6;
    this.cyanTrimMat.emissiveIntensity = baseTrimInt + clamped * 1.8;
  }

  /**
   * VR タクティカルスーツの有効／無効を切り替える。
   * - `true`: 普段着メッシュの元可視状態を保存して非表示化し、VRスーツを表示。
   * - `false`: VRスーツを非表示化し、保存していた普段着メッシュを 100% 復元。
   */
  public setActive(nextActive: boolean): void {
    if (this.disposed) return;
    if (this.active === nextActive) return;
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
      this.setVisibleAll(true);
      this.setBoostIntensity(0);
      this.setHitFlashIntensity(0);
    } else {
      this.setVisibleAll(false);
      this.setHitFlashIntensity(0);
      this.setSkinVariant('standard');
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
    if (Math.abs(clamped - this.currentBoost01) < 0.005 && clamped > 0 && clamped < 1) {
      return;
    }
    this.currentBoost01 = clamped;

    const baseTrim = this.skinVariant === 'zero_infinity' ? 1.85 : 1.45;
    const baseVisor = this.skinVariant === 'zero_infinity' ? 1.9 : 1.6;
    if (this.hitFlash01 <= 0.005) {
      this.cyanTrimMat.emissiveIntensity = baseTrim + clamped * 2.15;
      this.visorMat.emissiveIntensity = baseVisor + clamped * 0.75;
    }
    this.thrusterFlameMat.opacity = 0.24 + clamped * 0.72;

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

  private setVisibleAll(visible: boolean): void {
    for (let i = 0; i < this.suitGroups.length; i += 1) {
      this.suitGroups[i].visible = visible;
    }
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
    this.suitGroups.push(group);
    return group;
  }

  private buildSuitOnSkeleton(): void {
    const bones = createNormalizedBoneLookup(this.player.model);

    // -----------------------------------------------------------------------
    // 1. ヘルメット（Head ボーン：パールホワイト流線形フルフェイス＋シアン発光バイザー）
    // -----------------------------------------------------------------------
    const headBone = bones.find('Head');
    if (headBone) {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const visor: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      // 流線形フルフェイスヘルメット外殻（LatheGeometry）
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

      // 額・頭頂エアロクレスト（パールホワイト）
      const crest = new THREE.BoxGeometry(0.048, 0.045, 0.25);
      crest.translate(0, 0.338, 0.005);
      white.push(crest);

      // 顎ガード・チンスポイラー（ダークグレー）
      const chin = new THREE.CylinderGeometry(0.128, 0.105, 0.085, 14);
      chin.scale(0.92, 1.0, 1.12);
      chin.translate(0, 0.072, 0.036);
      dark.push(chin);

      // 側面イヤーポッド＆センサーアンテナ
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

      // 後頭部エアロカウル（ダークグレー）
      const nape = new THREE.BoxGeometry(0.145, 0.12, 0.08);
      nape.translate(0, 0.115, -0.118);
      dark.push(nape);

      // 曲面シアン発光バイザー（前面 +Z 円弧）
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

      // 頭頂シアン発光ライン
      const crestLine = new THREE.BoxGeometry(0.018, 0.016, 0.21);
      crestLine.translate(0, 0.362, 0.012);
      cyan.push(crestLine);

      this.addMergedGroup(headBone, 'Head', { white, dark, visor, cyan });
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
    // 3. 胸部アーマー＋中央シアンコア＋背面ツインスラスター（Spine2 ボーン）
    // -----------------------------------------------------------------------
    const spine2Bone = bones.find('Spine2');
    if (spine2Bone) {
      const white: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const cyan: THREE.BufferGeometry[] = [];

      // インナー胴体（ダークグレー）
      const innerChest = new THREE.CylinderGeometry(0.152, 0.132, 0.22, 14);
      innerChest.scale(1.16, 1.0, 0.82);
      innerChest.translate(0, 0.075, -0.005);
      dark.push(innerChest);

      // 面取り多角形チェストアーマー（パールホワイト）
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

      // 鎖骨〜肩上ブリッジガード
      for (const s of [-1, 1] as const) {
        const strap = new THREE.BoxGeometry(0.062, 0.036, 0.17);
        strap.rotateX(0.15);
        strap.translate(s * 0.105, 0.182, 0.0);
        white.push(strap);
      }

      // 胸部中央シアンエネルギーコア（六角リアクター）
      const coreFrame = new THREE.CylinderGeometry(0.052, 0.058, 0.03, 6);
      coreFrame.rotateX(Math.PI * 0.5);
      coreFrame.translate(0, 0.096, 0.128);
      dark.push(coreFrame);

      const coreGlow = new THREE.CylinderGeometry(0.038, 0.038, 0.032, 6);
      coreGlow.rotateX(Math.PI * 0.5);
      coreGlow.translate(0, 0.096, 0.134);
      cyan.push(coreGlow);

      // 背面ツインスラスターパック（-Z 側：街の青リュックとは完全に別物のSFスラスター）
      const backMain = new THREE.BoxGeometry(0.22, 0.21, 0.095);
      backMain.translate(0, 0.088, -0.138);
      white.push(backMain);

      const backSpine = new THREE.BoxGeometry(0.055, 0.23, 0.045);
      backSpine.translate(0, 0.082, -0.182);
      dark.push(backSpine);

      for (const s of [-1, 1] as const) {
        // エアロ翼状スラスターポッド
        const pod = new THREE.BoxGeometry(0.072, 0.18, 0.082);
        pod.rotateZ(s * -0.14);
        pod.translate(s * 0.096, 0.095, -0.162);
        white.push(pod);

        // 下向き噴射ノズル
        const nozzle = new THREE.CylinderGeometry(0.026, 0.036, 0.068, 10);
        nozzle.rotateX(0.28);
        nozzle.translate(s * 0.088, -0.01, -0.176);
        dark.push(nozzle);

        // 背面スラスター シアン発光ライン＆ノズル発光コア
        const thrusterLine = new THREE.BoxGeometry(0.016, 0.145, 0.018);
        thrusterLine.rotateZ(s * -0.14);
        thrusterLine.translate(s * 0.098, 0.10, -0.205);
        cyan.push(thrusterLine);

        const nozzleCore = new THREE.CylinderGeometry(0.02, 0.02, 0.016, 10);
        nozzleCore.rotateX(0.28);
        nozzleCore.translate(s * 0.088, -0.038, -0.184);
        cyan.push(nozzleCore);
      }

      const chestGroup = this.addMergedGroup(spine2Bone, 'Chest', {
        white,
        dark,
        cyan,
      });

      // 回避ブースト時に伸長する背面シアン推進プラズマコーン（2基）
      if (chestGroup) {
        const flameGeo = new THREE.ConeGeometry(0.036, 0.24, 10, 1, true);
        // 頂点を下 (-Y) 向きにして、原点 (0,0,0) = ノズル出口から伸びるように配置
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
    }

    // -----------------------------------------------------------------------
    // 4. 腹部・腰アーマー＆タクティカルベルト（Spine1 / Spine / Hips）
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

      // 腰フロント＆リア装甲スカート
      const frontSkirt = new THREE.BoxGeometry(0.15, 0.125, 0.048);
      frontSkirt.translate(0, 0.015, 0.108);
      white.push(frontSkirt);

      const rearSkirt = new THREE.BoxGeometry(0.19, 0.12, 0.048);
      rearSkirt.translate(0, 0.015, -0.104);
      white.push(rearSkirt);

      // サイドヒップポッド
      for (const s of [-1, 1] as const) {
        const hipGuard = new THREE.BoxGeometry(0.042, 0.135, 0.14);
        hipGuard.rotateZ(s * -0.14);
        hipGuard.translate(s * 0.155, -0.005, 0.0);
        white.push(hipGuard);
      }

      // ベルトバックル・シアン発光
      const buckle = new THREE.BoxGeometry(0.072, 0.036, 0.025);
      buckle.translate(0, 0.058, 0.128);
      cyan.push(buckle);

      this.addMergedGroup(hipsBone, 'Hips', { white, dark, cyan });
    }

    // -----------------------------------------------------------------------
    // 5. 両腕（肩ポールドロン・上腕・前腕ガントレット・タクティカルグローブ）
    // -----------------------------------------------------------------------
    for (const side of ['Left', 'Right'] as const) {
      const armBone = bones.find(`${side}Arm`);
      if (armBone) {
        const white: THREE.BufferGeometry[] = [];
        const dark: THREE.BufferGeometry[] = [];
        const cyan: THREE.BufferGeometry[] = [];

        // 上腕インナー（ローカル +Y 軸方向に長さ ~0.20）
        const sleeve = new THREE.CylinderGeometry(0.058, 0.05, 0.195, 12);
        sleeve.translate(0, 0.095, 0);
        dark.push(sleeve);

        // 肩アーマー（ポールドロン：関節根元にフィットする流線形ドーム＋装甲板）
        const pauldron = new THREE.SphereGeometry(0.092, 12, 10);
        pauldron.scale(1.02, 0.92, 1.05);
        pauldron.translate(0, 0.036, 0);
        white.push(pauldron);

        // 上腕カフリング（パールホワイト）
        const cuff = new THREE.CylinderGeometry(0.064, 0.058, 0.078, 12);
        cuff.translate(0, 0.135, 0);
        white.push(cuff);

        // 上腕シアンラインリング
        const armRing = new THREE.TorusGeometry(0.062, 0.007, 6, 14);
        armRing.rotateX(Math.PI * 0.5);
        armRing.translate(0, 0.098, 0);
        cyan.push(armRing);

        this.addMergedGroup(armBone, `${side}Arm`, { white, dark, cyan });
      }

      const foreArmBone = bones.find(`${side}ForeArm`);
      if (foreArmBone) {
        const white: THREE.BufferGeometry[] = [];
        const dark: THREE.BufferGeometry[] = [];
        const cyan: THREE.BufferGeometry[] = [];

        // 肘関節ドラム
        const elbow = new THREE.SphereGeometry(0.056, 10, 8);
        elbow.translate(0, 0.01, 0);
        dark.push(elbow);

        // 前腕インナー
        const inner = new THREE.CylinderGeometry(0.048, 0.04, 0.20, 12);
        inner.translate(0, 0.102, 0);
        dark.push(inner);

        // パールホワイト流線形前腕ガントレット
        const gauntProfile = [
          new THREE.Vector2(0.048, 0.028),
          new THREE.Vector2(0.062, 0.055),
          new THREE.Vector2(0.060, 0.145),
          new THREE.Vector2(0.048, 0.192),
          new THREE.Vector2(0.042, 0.198),
        ];
        const gauntlet = new THREE.LatheGeometry(gauntProfile, 12);
        white.push(gauntlet);

        // 手首シアン発光カフリング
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

        // 太ももインナー（ローカル +Y が膝方向 0〜0.30）
        const thighInner = new THREE.CylinderGeometry(0.072, 0.058, 0.295, 12);
        thighInner.translate(0, 0.145, 0);
        dark.push(thighInner);

        // 太ももホワイトアーマー外装
        const thighArmor = new THREE.CylinderGeometry(0.082, 0.068, 0.205, 10);
        thighArmor.scale(1.04, 1.0, 1.08);
        thighArmor.translate(0, 0.135, 0.008);
        white.push(thighArmor);

        // 太ももシアン発光リング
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

        // 膝関節＆ホワイトニーパッド
        const kneeJoint = new THREE.SphereGeometry(0.062, 10, 8);
        kneeJoint.translate(0, 0.008, 0);
        dark.push(kneeJoint);

        const kneePad = new THREE.BoxGeometry(0.095, 0.088, 0.062);
        kneePad.translate(0, 0.015, 0.048);
        white.push(kneePad);

        // すねインナー
        const shinInner = new THREE.CylinderGeometry(0.058, 0.046, 0.29, 12);
        shinInner.translate(0, 0.145, 0);
        dark.push(shinInner);

        // すねパールホワイトガード
        const shinGuard = new THREE.CylinderGeometry(0.068, 0.056, 0.21, 10);
        shinGuard.scale(1.02, 1.0, 1.12);
        shinGuard.translate(0, 0.165, 0.01);
        white.push(shinGuard);

        // アンクルシアン発光ライン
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

        // タクティカルブーツ（min.y = 0 接地を崩さない薄型ソール＋流線形アッパー）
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
}
