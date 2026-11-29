import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { SoundManager } from '../audio/soundManager';
import type { LoadedPedestrianTemplate } from '../pedestrians/pedestrianManager';
import type { PlayerController } from '../player/playerController';
import type { CollisionWorld } from '../world/collisionWorld';
import type { PoliceCruiser } from './policeCruiser';
import type { PoliceSystem } from './policeSystem';
import type {
  ArrestCinematicStage,
  ArrestCinematicStatusSnapshot,
  PoliceArrestContext,
} from './policeTypes';

const PHASE_PULLOVER_END = 1.5;
const PHASE_ESCORT_END = 4.5;
const PHASE_DEPARTURE_END = 6.65;
const FADE_OUT_START = 6.0;
const RESULT_MIN_SKIP_SEC = 0.45;
const RESULT_AUTO_CONTINUE_SEC = 4.2;
const RECOVER_FADE_IN_SEC = 0.45;

/** 復帰先の安全な歩道候補（初期スポーン付近の中央交差点4隅歩道・駅前広場歩道） */
const SAFE_RELEASE_SIDEWALK_CANDIDATES: ReadonlyArray<{
  x: number;
  z: number;
  yaw: number;
}> = [
  // 南西歩道（初期スポーン付近・中央交差点を望む安全な歩道）
  { x: -8.2, z: 8.2, yaw: Math.PI * 0.25 },
  // 南東歩道
  { x: 8.2, z: 8.2, yaw: -Math.PI * 0.25 },
  // 北西歩道
  { x: -8.2, z: -8.2, yaw: Math.PI * 0.75 },
  // 北東歩道
  { x: 8.2, z: -8.2, yaw: -Math.PI * 0.75 },
  // 南幹線西側歩道
  { x: -8.2, z: 16.0, yaw: Math.PI * 0.5 },
  // 南幹線東側歩道
  { x: 8.2, z: 16.0, yaw: -Math.PI * 0.5 },
  // 西幹線南側歩道
  { x: -16.0, z: 8.2, yaw: 0 },
  // 東幹線南側歩道
  { x: 16.0, z: 8.2, yaw: 0 },
];

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a: number, b: number, t: number): number {
  return normalizeAngle(a + normalizeAngle(b - a) * t);
}

function findBoneByNames(
  root: THREE.Object3D,
  names: readonly string[],
): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    if (names.includes(obj.name)) {
      found = obj;
    }
  });
  return found;
}

/**
 * PHASE 5-C2: 既存歩行者キャッシュ（suit_male.glb）を複製し、濃紺の警察制服マテリアルと
 * 制帽・胸バッジ・肩無線機（すべて castShadow = false）を装着した軽量警官 NPC。
 * - 追加 GLB ロードなし、1体のみ生成して非表示/表示で再利用する。
 */
class PoliceOfficerActor {
  public readonly root: THREE.Group;
  private readonly mixer: THREE.AnimationMixer;
  private readonly idleAction: THREE.AnimationAction | null;
  private readonly walkAction: THREE.AnimationAction | null;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private isWalking = false;

  constructor(template: LoadedPedestrianTemplate) {
    const cloned = SkeletonUtils.clone(template.scene);
    const rigKind = template.spec.rigKind;

    // 身長 1.78m の凛々しい警官プロポーション（足裏 Y=0 厳密接地）
    const heightRatio = 1.78 / 1.7;
    const scale = template.baseScaleFactor * heightRatio;
    cloned.scale.set(scale * 1.03, scale, scale * 1.02);
    cloned.position.set(0, template.baseMinYOffset * heightRatio, 0);

    // 警察官制服カラーパレット（日本の制服警官風：濃紺ジャケット＆パンツ・淡青シャツ・黒革帯革）
    cloned.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) {
        node.frustumCulled = false;
      }
      if (!(node instanceof THREE.Mesh)) return;
      // 厳守: M1 iPad Air 60FPS 維持のため castShadow は絶対に追加しない
      node.castShadow = false;
      node.receiveShadow = true;

      const recolor = (mat: THREE.Material): THREE.Material => {
        const c = mat.clone();
        this.ownedMaterials.push(c);
        if (!(c instanceof THREE.MeshStandardMaterial)) return c;

        const name = c.name.toLowerCase();
        c.envMapIntensity = 0.78;
        if (name === 'face' || name.includes('eye')) {
          c.roughness = 0.65;
          return c;
        }
        if (name.includes('skin')) {
          c.color.setHex(0xeac19f);
          c.roughness = 0.78;
          c.metalness = 0.02;
          return c;
        }
        if (name.includes('hair') || name.includes('brow')) {
          c.color.setHex(0x1a1816);
          c.roughness = 0.74;
          c.metalness = 0.02;
          return c;
        }
        if (name.includes('shirt')) {
          c.color.setHex(0xc8daec); // 淡いサックスブルーの制服シャツ
          c.roughness = 0.82;
          c.metalness = 0.02;
          return c;
        }
        if (name.includes('belt')) {
          c.color.setHex(0x16181e); // 黒革の帯革・ホルスターベルト
          c.roughness = 0.38;
          c.metalness = 0.16;
          return c;
        }
        if (name.includes('detail')) {
          c.color.setHex(0x0c172b); // 濃紺ネクタイ・襟アクセント
          c.roughness = 0.72;
          c.metalness = 0.06;
          return c;
        }
        if (name.includes('pants') || name.includes('legs')) {
          c.color.setHex(0x111d33); // ダークネイビーの制服スラックス
          c.roughness = 0.84;
          c.metalness = 0.04;
          return c;
        }
        // 'black'（suit_male のジャケット＆パンツ本体）およびその他上着
        c.color.setHex(0x142440); // 警察制服の濃紺ジャケット
        c.roughness = 0.78;
        c.metalness = 0.05;
        return c;
      };

      if (Array.isArray(node.material)) {
        node.material = node.material.map(recolor);
      } else if (node.material) {
        node.material = recolor(node.material);
      }
    });

    // 頭部ボーンへ警察制帽、胴体ボーンへ胸の金色バッジ＆肩無線機をアタッチ（castShadow = false）
    this.attachPoliceGear(cloned, rigKind);

    this.root = new THREE.Group();
    this.root.name = 'CinematicPoliceOfficer';
    this.root.visible = false;
    this.root.add(cloned);

    this.mixer = new THREE.AnimationMixer(cloned);
    const animations = template.animations;
    const idleClip =
      animations.find((c) => c.name === 'Idle') ??
      animations.find((c) => c.name.toLowerCase().includes('idle')) ??
      animations[0] ??
      null;
    const walkClip =
      animations.find((c) => c.name === 'Walk') ??
      animations.find((c) => c.name === 'Walking') ??
      animations.find((c) => c.name.toLowerCase().includes('walk')) ??
      idleClip;

    this.idleAction = idleClip ? this.mixer.clipAction(idleClip) : null;
    this.walkAction = walkClip ? this.mixer.clipAction(walkClip) : null;
    if (this.idleAction) {
      this.idleAction.play();
      this.isWalking = false;
    }
  }

  private attachPoliceGear(
    model: THREE.Object3D,
    rigKind: 'quaternius' | 'mixamo',
  ): void {
    const headBone = findBoneByNames(
      model,
      rigKind === 'quaternius' ? ['Head'] : ['mixamorig:Head', 'Head'],
    );
    const torsoBone = findBoneByNames(
      model,
      rigKind === 'quaternius'
        ? ['Torso', 'Chest', 'Abdomen']
        : ['mixamorig:Spine2', 'mixamorig:Spine1', 'Torso'],
    );

    const makeMat = (
      color: number,
      roughness: number,
      metalness = 0.06,
    ): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        envMapIntensity: 0.82,
      });
      this.ownedMaterials.push(m);
      return m;
    };

    const makeMesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
    ): THREE.Mesh => {
      this.ownedGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      return mesh;
    };

    const navyMat = makeMat(0x12213b, 0.72, 0.06);
    const visorMat = makeMat(0x111318, 0.24, 0.28);
    const whiteBandMat = makeMat(0xeef2f7, 0.78, 0.04);
    const goldMat = makeMat(0xeab308, 0.28, 0.78);
    const radioMat = makeMat(0x1c2028, 0.48, 0.22);

    // 1. 警察制帽（Peaked Police Cap）
    if (headBone) {
      const capAnchor = new THREE.Group();
      capAnchor.name = 'PoliceOfficerCap';
      const unitScale = rigKind === 'quaternius' ? 1.0 : 0.24;
      capAnchor.position.set(0, rigKind === 'quaternius' ? 0.0 : 0.02, 0);
      capAnchor.scale.setScalar(unitScale);

      // 制帽クラウン（上部がわずかに広がる台形シルエット）
      const crown = makeMesh(
        new THREE.CylinderGeometry(0.64, 0.56, 0.34, 16),
        navyMat,
      );
      crown.position.set(0, 0.96, -0.02);
      crown.rotation.x = -0.08;
      capAnchor.add(crown);

      // 制帽の白鉢巻バンド
      const band = makeMesh(
        new THREE.CylinderGeometry(0.575, 0.565, 0.11, 16),
        whiteBandMat,
      );
      band.position.set(0, 0.79, -0.01);
      capAnchor.add(band);

      // 光沢のある黒い前つば
      const visor = makeMesh(
        new THREE.CylinderGeometry(
          0.48,
          0.52,
          0.05,
          14,
          1,
          false,
          -Math.PI * 0.42,
          Math.PI * 0.84,
        ),
        visorMat,
      );
      visor.position.set(0, 0.72, 0.41);
      visor.rotation.x = 0.16;
      visor.scale.set(1.04, 1.0, 1.16);
      capAnchor.add(visor);

      // 正面の金色旭日章風エンブレム
      const capEmblem = makeMesh(
        new THREE.CylinderGeometry(0.085, 0.085, 0.035, 10),
        goldMat,
      );
      capEmblem.rotation.x = Math.PI * 0.5;
      capEmblem.position.set(0, 0.94, 0.59);
      capAnchor.add(capEmblem);

      headBone.add(capAnchor);
    }

    // 2. 左胸の金色警察バッジ・右胸階級章・肩無線機
    if (torsoBone) {
      const gearAnchor = new THREE.Group();
      gearAnchor.name = 'PoliceOfficerChestGear';
      const torsoScale = rigKind === 'quaternius' ? 1.0 : 0.44;
      gearAnchor.position.set(0, rigKind === 'quaternius' ? 0.0 : -0.02, 0);
      gearAnchor.scale.setScalar(torsoScale);

      const badge = makeMesh(
        new THREE.CylinderGeometry(0.075, 0.075, 0.024, 10),
        goldMat,
      );
      badge.rotation.x = Math.PI * 0.5;
      badge.position.set(0.22, 0.34, 0.25);
      gearAnchor.add(badge);

      const rankBar = makeMesh(new THREE.BoxGeometry(0.14, 0.045, 0.024), goldMat);
      rankBar.position.set(-0.22, 0.34, 0.25);
      gearAnchor.add(rankBar);

      // 肩の無線機マイク＋小型アンテナ
      const radioMic = makeMesh(new THREE.BoxGeometry(0.09, 0.13, 0.06), radioMat);
      radioMic.position.set(-0.33, 0.46, 0.19);
      gearAnchor.add(radioMic);

      const antenna = makeMesh(
        new THREE.CylinderGeometry(0.009, 0.011, 0.26, 6),
        radioMat,
      );
      antenna.position.set(-0.35, 0.62, 0.17);
      antenna.rotation.z = 0.14;
      gearAnchor.add(antenna);

      torsoBone.add(gearAnchor);
    }
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public updatePose(
    x: number,
    y: number,
    z: number,
    yaw: number,
    walking: boolean,
    timeScale: number,
    dt: number,
  ): void {
    this.root.visible = true;
    this.root.position.set(x, y, z);
    this.root.rotation.set(0, normalizeAngle(yaw), 0);

    if (walking !== this.isWalking) {
      const next = walking ? this.walkAction : this.idleAction;
      const prev = walking ? this.idleAction : this.walkAction;
      if (next) {
        next.reset();
        next.enabled = true;
        next.play();
        if (prev && prev !== next) {
          prev.crossFadeTo(next, 0.18, false);
        }
      }
      this.isWalking = walking;
    }

    const active = this.isWalking ? this.walkAction : this.idleAction;
    if (active) {
      active.timeScale = timeScale;
    }
    this.mixer.update(Math.min(Math.max(dt, 0), 0.05));
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
  }
}

export interface ArrestCinematicStartCallbacks {
  /** 乗車中だった場合に自動強制降車を実行するコールバック */
  forceDismountPlayer: (standX: number, standY: number, standZ: number, standYaw: number) => void;
  /** 暗転中に安全歩道へプレイヤーを復帰させ、手配解除＆カメラ復元を行うコールバック */
  executeSafeRelease: (x: number, y: number, z: number, yaw: number) => void;
  /** 全演出（フェードイン含む）完全終了時のコールバック */
  onSequenceFullyFinished: () => void;
}

export interface ArrestCinematicUpdateDeps {
  dt: number;
  camera: THREE.PerspectiveCamera;
  nightFactor: number;
  playerController: PlayerController | null;
  soundManager: SoundManager;
  focusPosOut: THREE.Vector3;
}

/**
 * PHASE 5-C2: 確保時のリアルな逮捕・パトカー連行シネマティック演出コントローラー。
 *
 * 4ステップ構成（約6.5秒＋罰金リザルト画面）：
 * 1. pullover (0.0〜1.5s): 確保・パトカー横付け停車・乗車中なら強制降車・赤色灯＆低サイレン
 * 2. escort (1.5〜4.5s): 制服警官NPCの歩み寄り・頭下げ後ろ手連行歩行・パトカー後部ドアへ乗車
 * 3. departure (4.5〜6.65s): 重いドア閉鎖音・赤青回転灯激点滅＆サイレン連行発進・スムーズ暗転
 * 4. result -> recovering (6.65s〜): 罰金リザルト表示（タップ/キーで続行可）→ 安全歩道へ徒歩復帰＆操作再開
 */
export class ArrestCinematicController {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;
  private readonly policeSystem: PoliceSystem;
  private readonly getOfficerTemplate: () => LoadedPedestrianTemplate | null;

  private officer: PoliceOfficerActor | null = null;
  private stage: ArrestCinematicStage = 'inactive';
  private elapsedSec = 0;
  private resultElapsedSec = 0;
  private recoverElapsedSec = 0;
  private letterbox01 = 0;
  private fadeBlack01 = 0;

  private context: PoliceArrestContext | null = null;
  private callbacks: ArrestCinematicStartCallbacks | null = null;
  private arrestingCruiser: PoliceCruiser | null = null;
  private sideSign = 1; // +1 = パトカー左側面, -1 = パトカー右側面

  // パトカー停車・発進ポーズ
  private cruiserStartX = 0;
  private cruiserStartZ = 0;
  private cruiserStartYaw = 0;
  private cruiserParkedX = 0;
  private cruiserParkedZ = 0;
  private cruiserParkedYaw = 0;
  private cruiserCurX = 0;
  private cruiserCurY = 0;
  private cruiserCurZ = 0;
  private cruiserCurYaw = 0;
  private cruiserDepartureSpeed = 0;
  private cruiserDepartureSteerTarget = 0;

  // プレイヤー・警官の基準座標（パトカー停車座標から算出）
  private playerStartX = 0;
  private playerStartZ = 0;
  private playerStandX = 0;
  private playerStandZ = 0;
  private rearDoorOutsideX = 0;
  private rearDoorOutsideZ = 0;
  private rearSeatInsideX = 0;
  private rearSeatInsideZ = 0;
  private officerStartX = 0;
  private officerStartZ = 0;
  private officerEscortStartX = 0;
  private officerEscortStartZ = 0;
  private officerDoorX = 0;
  private officerDoorZ = 0;

  // ワンショット演出トリガー済みフラグ
  private forcedDismountDone = false;
  private doorClosePlayed = false;
  private departureSoundPlayed = false;
  private releaseExecuted = false;
  private escortStepAccum = 0;

  // カメラ制御スクラッチ（ゼロアロケーション）
  private readonly camPosCur = new THREE.Vector3();
  private readonly camLookCur = new THREE.Vector3();
  private readonly camPosDesired = new THREE.Vector3();
  private readonly camLookDesired = new THREE.Vector3();
  private readonly camRayDir = new THREE.Vector3();
  private readonly departureCamAnchor = new THREE.Vector3();
  private departureCamAnchored = false;
  private isDisposed = false;

  constructor(
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    policeSystem: PoliceSystem,
    getOfficerTemplate: () => LoadedPedestrianTemplate | null,
  ) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;
    this.policeSystem = policeSystem;
    this.getOfficerTemplate = getOfficerTemplate;
  }

  public isActive(): boolean {
    return this.stage !== 'inactive';
  }

  public getStage(): ArrestCinematicStage {
    return this.stage;
  }

  public getStatus(): ArrestCinematicStatusSnapshot {
    const showResult = this.stage === 'result';
    const remainingAuto = showResult
      ? Math.max(0, RESULT_AUTO_CONTINUE_SEC - this.resultElapsedSec)
      : 0;
    return {
      active: this.stage !== 'inactive',
      stage: this.stage,
      elapsedSec: this.elapsedSec,
      letterbox01: this.letterbox01,
      fadeBlack01: this.fadeBlack01,
      showResult,
      canSkipResult: showResult && this.resultElapsedSec >= RESULT_MIN_SKIP_SEC,
      resultAutoContinueSec: remainingAuto,
      context: this.context,
    };
  }

  /**
   * 確保成立時に呼び出し、逮捕〜連行シネマティックシーケンスを開始する。
   */
  public start(
    context: PoliceArrestContext,
    camera: THREE.PerspectiveCamera,
    callbacks: ArrestCinematicStartCallbacks,
  ): boolean {
    if (this.isDisposed || this.stage !== 'inactive') {
      return false;
    }

    this.context = context;
    this.callbacks = callbacks;
    this.stage = 'pullover';
    this.elapsedSec = 0;
    this.resultElapsedSec = 0;
    this.recoverElapsedSec = 0;
    this.letterbox01 = 0;
    this.fadeBlack01 = 0;

    this.forcedDismountDone = !context.wasDriving;
    this.doorClosePlayed = false;
    this.departureSoundPlayed = false;
    this.releaseExecuted = false;
    this.departureCamAnchored = false;
    this.escortStepAccum = 0;
    this.cruiserDepartureSpeed = 0;

    // 確保パトカーを取得（見つからない場合は最初のプール車両を安全に利用）
    const cruisers = this.policeSystem.getAllCruisers();
    this.arrestingCruiser =
      this.policeSystem.getCruiserById(context.arrestingCruiserId) ??
      cruisers.find((c) => c.isActive()) ??
      cruisers[0] ??
      null;

    // 確保パトカーの初期位置・向きを取得
    this.cruiserStartX = this.arrestingCruiser
      ? this.arrestingCruiser.getX()
      : context.cruiserPosition.x;
    this.cruiserStartZ = this.arrestingCruiser
      ? this.arrestingCruiser.getZ()
      : context.cruiserPosition.z;
    this.cruiserStartYaw = this.arrestingCruiser
      ? this.arrestingCruiser.getYaw()
      : context.cruiserYaw;

    // パトカーの安全な横付け停車位置を算出（前方がクリアなら 1.1m ほど滑らかに寄せて停車）
    const fwdX0 = Math.sin(this.cruiserStartYaw);
    const fwdZ0 = Math.cos(this.cruiserStartYaw);
    const pullForwardDist = this.computeClearForwardDistance(
      this.cruiserStartX,
      this.cruiserStartZ,
      this.cruiserStartYaw,
      4.5,
      this.arrestingCruiser?.id,
    );
    const glideDist = pullForwardDist > 2.8 ? 1.15 : 0.0;
    this.cruiserParkedX = this.cruiserStartX + fwdX0 * glideDist;
    this.cruiserParkedZ = this.cruiserStartZ + fwdZ0 * glideDist;
    this.cruiserParkedYaw = this.cruiserStartYaw;

    // 左右どちらの側面を連行ステージにするか決定（建物・障害物が少ない開放側を自動選択）
    this.sideSign = this.chooseBestEscortSide(
      this.cruiserParkedX,
      this.cruiserParkedZ,
      this.cruiserParkedYaw,
      context.playerPosition.x,
      context.playerPosition.z,
      this.arrestingCruiser?.id,
    );

    const fwdX = Math.sin(this.cruiserParkedYaw);
    const fwdZ = Math.cos(this.cruiserParkedYaw);
    // ローカル +X（左方向）= (cos(yaw), -sin(yaw))
    const sideX = Math.cos(this.cruiserParkedYaw) * this.sideSign;
    const sideZ = -Math.sin(this.cruiserParkedYaw) * this.sideSign;

    // 後部ドア脇（乗り込み位置）と車内後部座席位置
    this.rearDoorOutsideX =
      this.cruiserParkedX + sideX * 1.38 + fwdX * -0.52;
    this.rearDoorOutsideZ =
      this.cruiserParkedZ + sideZ * 1.38 + fwdZ * -0.52;
    this.rearSeatInsideX =
      this.cruiserParkedX + sideX * 0.28 + fwdX * -0.42;
    this.rearSeatInsideZ =
      this.cruiserParkedZ + sideZ * 0.28 + fwdZ * -0.42;

    // プレイヤー待機位置（パトカー脇 2.85m 離れた歩道・路面脇）
    this.playerStandX =
      this.cruiserParkedX + sideX * 2.85 + fwdX * 0.15;
    this.playerStandZ =
      this.cruiserParkedZ + sideZ * 2.85 + fwdZ * 0.15;

    // 徒歩確保だった場合は現在位置と待機位置の間で自然な開始位置を選ぶ
    const playerDistToStand = Math.hypot(
      context.playerPosition.x - this.playerStandX,
      context.playerPosition.z - this.playerStandZ,
    );
    if (!context.wasDriving && playerDistToStand < 4.5) {
      this.playerStartX = context.playerPosition.x;
      this.playerStartZ = context.playerPosition.z;
    } else {
      this.playerStartX = this.playerStandX;
      this.playerStartZ = this.playerStandZ;
    }

    // 警官の出現位置（パトカー前部ドア脇）→ プレイヤー誘導位置 → 後部ドア脇
    this.officerStartX =
      this.cruiserParkedX + sideX * 1.38 + fwdX * 0.65;
    this.officerStartZ =
      this.cruiserParkedZ + sideZ * 1.38 + fwdZ * 0.65;
    this.officerEscortStartX =
      this.cruiserParkedX + sideX * 3.15 + fwdX * 0.85;
    this.officerEscortStartZ =
      this.cruiserParkedZ + sideZ * 3.15 + fwdZ * 0.85;
    this.officerDoorX =
      this.cruiserParkedX + sideX * 1.65 + fwdX * -1.18;
    this.officerDoorZ =
      this.cruiserParkedZ + sideZ * 1.65 + fwdZ * -1.18;

    // 連行発進時に正面に壁がある場合は安全側へ緩やかにステアを切る
    this.cruiserDepartureSteerTarget = this.chooseBestDepartureSteer(
      this.cruiserParkedX,
      this.cruiserParkedZ,
      this.cruiserParkedYaw,
      this.arrestingCruiser?.id,
    );

    // 確保パトカー以外の僚機（★3 の2台目）が連行ステージ至近にいる場合は干渉防止で一時非表示
    for (let i = 0; i < cruisers.length; i += 1) {
      const c = cruisers[i];
      if (c === this.arrestingCruiser || !c.isActive()) continue;
      const dist = Math.hypot(
        c.getX() - this.cruiserParkedX,
        c.getZ() - this.cruiserParkedZ,
      );
      if (dist < 15.0) {
        c.setCinematicVisible(false);
      }
    }

    // 警官 NPC の準備（キャッシュ済み suit_male.glb テンプレートを再利用）
    this.ensureOfficerActor();
    this.officer?.setVisible(false);

    // 現在のカメラ位置をシームレス補間の開始点として記録
    this.camPosCur.copy(camera.position);
    this.camLookCur.set(
      this.cruiserParkedX,
      Math.max(0, this.collisionWorld.getGroundHeight(this.cruiserParkedX, this.cruiserParkedZ)) + 1.15,
      this.cruiserParkedZ,
    );

    this.cruiserCurX = this.cruiserStartX;
    this.cruiserCurZ = this.cruiserStartZ;
    this.cruiserCurY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(this.cruiserStartX, this.cruiserStartZ),
    );
    this.cruiserCurYaw = this.cruiserStartYaw;

    return true;
  }

  /**
   * リザルト画面表示中にタップ／クリック／Space・Enter で街復帰へ進む。
   */
  public continueFromResult(): boolean {
    if (this.stage !== 'result' || this.resultElapsedSec < RESULT_MIN_SKIP_SEC) {
      return false;
    }
    this.beginRecoveryPhase();
    return true;
  }

  /**
   * 毎フレーム更新：タイムライン・パトカー・警官・プレイヤー連行姿勢・シネマティックカメラ・サイレン＆効果音を統合制御。
   */
  public update(deps: ArrestCinematicUpdateDeps): void {
    if (this.isDisposed || this.stage === 'inactive') return;

    const dt = Math.min(Math.max(deps.dt, 0.001), 0.05);
    this.elapsedSec += dt;

    if (this.stage === 'pullover') {
      this.updatePulloverStage(dt, deps);
      if (this.elapsedSec >= PHASE_PULLOVER_END) {
        this.stage = 'escort';
      }
    } else if (this.stage === 'escort') {
      this.updateEscortStage(dt, deps);
      if (this.elapsedSec >= PHASE_ESCORT_END) {
        this.stage = 'departure';
        this.departureCamAnchored = false;
      }
    } else if (this.stage === 'departure') {
      this.updateDepartureStage(dt, deps);
      if (this.elapsedSec >= PHASE_DEPARTURE_END) {
        this.stage = 'result';
        this.resultElapsedSec = 0;
        this.fadeBlack01 = 1;
        this.letterbox01 = 1;
        this.officer?.setVisible(false);
        this.policeSystem.updateSharedSirenLightForCinematic(null, false);
        deps.soundManager.updatePoliceSiren(dt, false, 999, 0, 0, 0);
      }
    } else if (this.stage === 'result') {
      this.resultElapsedSec += dt;
      this.fadeBlack01 = 1;
      this.letterbox01 = 1;
      deps.soundManager.updatePoliceSiren(dt, false, 999, 0, 0, 0);
      if (this.resultElapsedSec >= RESULT_AUTO_CONTINUE_SEC) {
        this.beginRecoveryPhase();
      }
    } else if (this.stage === 'recovering') {
      this.recoverElapsedSec += dt;
      const t = clamp01(this.recoverElapsedSec / RECOVER_FADE_IN_SEC);
      this.fadeBlack01 = 1 - smoothstep(0, 1, t);
      this.letterbox01 = 1 - smoothstep(0, 0.85, t);
      deps.soundManager.updatePoliceSiren(dt, false, 999, 0, 0, 0);
      if (this.recoverElapsedSec >= RECOVER_FADE_IN_SEC) {
        this.finishSequence();
        return;
      }
    }

    // シャドウカメラ追従用の注視座標を返す
    deps.focusPosOut.set(
      this.cruiserCurX,
      this.cruiserCurY,
      this.cruiserCurZ,
    );
  }

  /** ① 確保・強制降車（0.0〜1.5秒） */
  private updatePulloverStage(dt: number, deps: ArrestCinematicUpdateDeps): void {
    const t = clamp01(this.elapsedSec / PHASE_PULLOVER_END);
    this.letterbox01 = smoothstep(0, 0.45, this.elapsedSec);
    this.fadeBlack01 = 0;

    // 1. パトカーがプレイヤー脇へ滑らかに減速停車（0.0〜1.05s）
    const parkT = smoothstep(0, 1.05, this.elapsedSec);
    const prevX = this.cruiserCurX;
    const prevZ = this.cruiserCurZ;
    this.cruiserCurX = lerp(this.cruiserStartX, this.cruiserParkedX, parkT);
    this.cruiserCurZ = lerp(this.cruiserStartZ, this.cruiserParkedZ, parkT);
    this.cruiserCurYaw = lerpAngle(this.cruiserStartYaw, this.cruiserParkedYaw, parkT);
    this.cruiserCurY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(this.cruiserCurX, this.cruiserCurZ),
    );
    const glideSpeed = Math.hypot(
      this.cruiserCurX - prevX,
      this.cruiserCurZ - prevZ,
    ) / dt;

    this.arrestingCruiser?.setCinematicPose(
      this.cruiserCurX,
      this.cruiserCurY,
      this.cruiserCurZ,
      this.cruiserCurYaw,
      glideSpeed,
      0,
      dt,
      'normal',
      deps.nightFactor,
      false,
    );
    this.policeSystem.updateSharedSirenLightForCinematic(
      this.arrestingCruiser,
      false,
    );

    // 2. 乗車中だった場合は 0.26s で自動強制降車してパトカー脇に立たせる
    const faceCruiserYaw = Math.atan2(
      this.cruiserParkedX - this.playerStandX,
      this.cruiserParkedZ - this.playerStandZ,
    );
    const standGroundY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(this.playerStandX, this.playerStandZ),
    );

    if (!this.forcedDismountDone && this.elapsedSec >= 0.26) {
      this.forcedDismountDone = true;
      this.callbacks?.forceDismountPlayer(
        this.playerStandX,
        standGroundY,
        this.playerStandZ,
        faceCruiserYaw,
      );
      deps.soundManager.playCarDoorClose();
    }

    if (this.forcedDismountDone && deps.playerController) {
      const alignT = smoothstep(0.25, 1.35, this.elapsedSec);
      const px = lerp(this.playerStartX, this.playerStandX, alignT);
      const pz = lerp(this.playerStartZ, this.playerStandZ, alignT);
      const py = Math.max(0, this.collisionWorld.getGroundHeight(px, pz));
      const cuffedIntro = smoothstep(0.65, 1.5, this.elapsedSec) * 0.55;
      deps.playerController.setCinematicEscortPose(
        this.scene,
        px,
        py,
        pz,
        faceCruiserYaw,
        'Idle',
        1.0,
        dt,
        cuffedIntro,
        0,
      );
    }

    // 3. パトカー停車直後（1.05s〜）に警官が前部ドア脇へ現れてプレイヤーを見る
    if (this.elapsedSec >= 1.05 && this.officer) {
      const offY = Math.max(
        0,
        this.collisionWorld.getGroundHeight(
          this.officerStartX,
          this.officerStartZ,
        ),
      );
      const lookPlayerYaw = Math.atan2(
        this.playerStandX - this.officerStartX,
        this.playerStandZ - this.officerStartZ,
      );
      this.officer.updatePose(
        this.officerStartX,
        offY,
        this.officerStartZ,
        lookPlayerYaw,
        false,
        1.0,
        dt,
      );
    }

    // 4. 低い現場サイレンが鳴り響く
    deps.soundManager.updatePoliceSiren(dt, true, 9.5, 0.16, 0, 1);

    // 5. ローアングル寄りのシネマティック導入カメラ
    const fwdX = Math.sin(this.cruiserParkedYaw);
    const fwdZ = Math.cos(this.cruiserParkedYaw);
    const sideX = Math.cos(this.cruiserParkedYaw) * this.sideSign;
    const sideZ = -Math.sin(this.cruiserParkedYaw) * this.sideSign;

    const camSideDist = lerp(5.4, 4.7, t);
    const camFwdDist = lerp(3.4, 2.75, t);
    const desiredX =
      this.cruiserParkedX + sideX * camSideDist + fwdX * camFwdDist;
    const desiredZ =
      this.cruiserParkedZ + sideZ * camSideDist + fwdZ * camFwdDist;
    const desiredGroundY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(desiredX, desiredZ),
    );
    this.camPosDesired.set(desiredX, desiredGroundY + 1.24, desiredZ);

    const lookX = lerp(this.cruiserParkedX, this.playerStandX, 0.45);
    const lookZ = lerp(this.cruiserParkedZ, this.playerStandZ, 0.45);
    this.camLookDesired.set(lookX, standGroundY + 1.15, lookZ);

    this.applyCinematicCamera(dt, deps.camera, 5.2);
  }

  /** ② 警官による連行〜パトカー後部座席へ乗車（1.5〜4.5秒） */
  private updateEscortStage(dt: number, deps: ArrestCinematicUpdateDeps): void {
    this.letterbox01 = 1;
    this.fadeBlack01 = 0;

    // パトカーは停車維持、赤青回転灯が路面を照らし続ける
    this.arrestingCruiser?.setCinematicPose(
      this.cruiserParkedX,
      this.cruiserCurY,
      this.cruiserParkedZ,
      this.cruiserParkedYaw,
      0,
      0,
      dt,
      'normal',
      deps.nightFactor,
      false,
    );
    this.policeSystem.updateSharedSirenLightForCinematic(
      this.arrestingCruiser,
      false,
    );

    // 低い現場サイレン継続
    deps.soundManager.updatePoliceSiren(dt, true, 8.2, 0.2, 0, 1);

    const stageTime = this.elapsedSec - PHASE_PULLOVER_END; // 0.0 .. 3.0s
    const approachDur = 0.85; // 1.50..2.35s: 警官がプレイヤーへ歩み寄る
    const walkDur = 1.6; // 2.35..3.95s: プレイヤーと警官が後部ドア脇へ連行歩行
    const boardStart = approachDur + walkDur; // 2.45s (overall 3.95s)

    let playerFocusX = this.playerStandX;
    let playerFocusZ = this.playerStandZ;

    if (stageTime < approachDur) {
      // 2a. 警官がパトカー前部ドア脇からプレイヤーへ歩み寄る
      const p = smoothstep(0, approachDur, stageTime);
      const ox = lerp(this.officerStartX, this.officerEscortStartX, p);
      const oz = lerp(this.officerStartZ, this.officerEscortStartZ, p);
      const oy = Math.max(0, this.collisionWorld.getGroundHeight(ox, oz));
      const oYaw = Math.atan2(
        this.officerEscortStartX - this.officerStartX,
        this.officerEscortStartZ - this.officerStartZ,
      );
      this.officer?.updatePose(ox, oy, oz, oYaw, true, 0.95, dt);

      const pYaw = Math.atan2(
        this.rearDoorOutsideX - this.playerStandX,
        this.rearDoorOutsideZ - this.playerStandZ,
      );
      const py = Math.max(
        0,
        this.collisionWorld.getGroundHeight(
          this.playerStandX,
          this.playerStandZ,
        ),
      );
      const cuffed = lerp(0.55, 1.0, p);
      deps.playerController?.setCinematicEscortPose(
        this.scene,
        this.playerStandX,
        py,
        this.playerStandZ,
        pYaw,
        'Idle',
        1.0,
        dt,
        cuffed,
        0,
      );
      playerFocusX = this.playerStandX;
      playerFocusZ = this.playerStandZ;
    } else if (stageTime < boardStart) {
      // 2b. プレイヤーが頭を下げ後ろ手姿勢でゆっくり後部ドア脇まで連行歩行（警官がすぐ後ろ横で誘導）
      const p = smoothstep(approachDur, boardStart, stageTime);
      const px = lerp(this.playerStandX, this.rearDoorOutsideX, p);
      const pz = lerp(this.playerStandZ, this.rearDoorOutsideZ, p);
      const py = Math.max(0, this.collisionWorld.getGroundHeight(px, pz));
      const walkYaw = Math.atan2(
        this.rearDoorOutsideX - this.playerStandX,
        this.rearDoorOutsideZ - this.playerStandZ,
      );

      deps.playerController?.setCinematicEscortPose(
        this.scene,
        px,
        py,
        pz,
        walkYaw,
        'Walking',
        0.74,
        dt,
        1.0,
        0,
      );

      const ox = lerp(this.officerEscortStartX, this.officerDoorX, p);
      const oz = lerp(this.officerEscortStartZ, this.officerDoorZ, p);
      const oy = Math.max(0, this.collisionWorld.getGroundHeight(ox, oz));
      const oYaw = Math.atan2(px - ox, pz - oz);
      this.officer?.updatePose(ox, oy, oz, oYaw, true, 0.85, dt);

      // ゆっくりした連行足音
      this.escortStepAccum += dt;
      if (this.escortStepAccum >= 0.56) {
        this.escortStepAccum -= 0.56;
        deps.soundManager.playFootstep(false);
      }

      playerFocusX = px;
      playerFocusZ = pz;
    } else {
      // 2c. 後部ドアから車内へ頭を低くかがめて乗り込み収容（3.95〜4.50s）
      const p = smoothstep(boardStart, 3.0, stageTime);
      const enterYaw = Math.atan2(
        this.rearSeatInsideX - this.rearDoorOutsideX,
        this.rearSeatInsideZ - this.rearDoorOutsideZ,
      );

      if (p < 0.72) {
        const slideT = clamp01(p / 0.72);
        const px = lerp(this.rearDoorOutsideX, this.rearSeatInsideX, slideT);
        const pz = lerp(this.rearDoorOutsideZ, this.rearSeatInsideZ, slideT);
        const baseY = Math.max(
          0,
          this.collisionWorld.getGroundHeight(
            this.rearDoorOutsideX,
            this.rearDoorOutsideZ,
          ),
        );
        // 頭を低くかがめながら座席へ収まる
        const duckY = baseY - slideT * 0.24;
        const duckTilt = slideT * 0.42;
        deps.playerController?.setCinematicEscortPose(
          this.scene,
          px,
          duckY,
          pz,
          enterYaw,
          'Walking',
          0.55,
          dt,
          1.0,
          duckTilt,
        );
      } else {
        // 車内へ完全収容
        deps.playerController?.setVisible(false);
      }

      // 警官は後部ドア脇で乗り込みを見守りドアへ手を添える
      const oy = Math.max(
        0,
        this.collisionWorld.getGroundHeight(
          this.officerDoorX,
          this.officerDoorZ,
        ),
      );
      const faceDoorYaw = Math.atan2(
        this.rearSeatInsideX - this.officerDoorX,
        this.rearSeatInsideZ - this.officerDoorZ,
      );
      this.officer?.updatePose(
        this.officerDoorX,
        oy,
        this.officerDoorZ,
        faceDoorYaw,
        false,
        1.0,
        dt,
      );

      playerFocusX = this.rearDoorOutsideX;
      playerFocusZ = this.rearDoorOutsideZ;
    }

    // シネマティックカメラ: 斜め前〜横から回り込むローアングルオービット
    const orbitT = clamp01(stageTime / 3.0);
    const fwdX = Math.sin(this.cruiserParkedYaw);
    const fwdZ = Math.cos(this.cruiserParkedYaw);
    const sideX = Math.cos(this.cruiserParkedYaw) * this.sideSign;
    const sideZ = -Math.sin(this.cruiserParkedYaw) * this.sideSign;

    // 角度が斜め前 (+0.52 rad) -> 真横 (0) -> 斜め後ろ寄り (-0.42 rad) へ滑らかに回り込む
    const orbitAngle = lerp(0.54, -0.44, smoothstep(0, 1, orbitT));
    const orbitDist = lerp(4.85, 4.35, orbitT);
    const localSide = Math.cos(orbitAngle) * orbitDist;
    const localFwd = Math.sin(orbitAngle) * orbitDist - 0.35;

    const desiredX =
      this.cruiserParkedX + sideX * localSide + fwdX * localFwd;
    const desiredZ =
      this.cruiserParkedZ + sideZ * localSide + fwdZ * localFwd;
    const desiredGroundY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(desiredX, desiredZ),
    );
    const camHeight = lerp(1.16, 1.32, orbitT);
    this.camPosDesired.set(desiredX, desiredGroundY + camHeight, desiredZ);

    const lookGroundY = Math.max(
      0,
      this.collisionWorld.getGroundHeight(playerFocusX, playerFocusZ),
    );
    this.camLookDesired.set(
      lerp(playerFocusX, this.cruiserParkedX, 0.32),
      lookGroundY + 1.08,
      lerp(playerFocusZ, this.cruiserParkedZ, 0.32),
    );

    this.applyCinematicCamera(dt, deps.camera, 4.2);
  }

  /** ③ ドア閉鎖・連行発進（4.5〜6.65秒） */
  private updateDepartureStage(dt: number, deps: ArrestCinematicUpdateDeps): void {
    this.letterbox01 = 1;
    this.fadeBlack01 = smoothstep(FADE_OUT_START, PHASE_DEPARTURE_END, this.elapsedSec);

    // プレイヤーは車内収容済み
    deps.playerController?.setVisible(false);

    const depTime = this.elapsedSec - PHASE_ESCORT_END; // 0.0 .. 2.15s

    // 4.5s 時点で重いドア閉鎖音（Web Audio 合成）
    if (!this.doorClosePlayed) {
      this.doorClosePlayed = true;
      deps.soundManager.playCarDoorClose();
    }

    // 警官も車内へ乗車収容（0.18s で非表示）
    if (depTime >= 0.18) {
      this.officer?.setVisible(false);
    }

    // カメラの固定見送りアンカーを確定
    if (!this.departureCamAnchored) {
      this.departureCamAnchored = true;
      this.departureCamAnchor.copy(this.camPosCur);
    }

    // 0.28s 以降: 赤青回転灯激しく点滅＋サイレン高鳴り＋パトカー連行発進！
    let steerNow = 0;
    if (depTime >= 0.28) {
      if (!this.departureSoundPlayed) {
        this.departureSoundPlayed = true;
        deps.soundManager.playPoliceDeparture();
      }
      const accelT = depTime - 0.28;
      // 滑らかかつ力強い加速（0 -> ~15.5 m/s）
      this.cruiserDepartureSpeed = Math.min(16.0, accelT * 10.2 + accelT * accelT * 1.4);
      // 発進初期のみ必要なら安全方向へ緩やかにハンドルを切る
      steerNow =
        accelT < 0.85
          ? this.cruiserDepartureSteerTarget * (1 - accelT / 0.85)
          : 0;

      if (Math.abs(this.cruiserDepartureSpeed) > 0.05) {
        const angularVel =
          (this.cruiserDepartureSpeed / 2.68) * Math.tan(steerNow);
        this.cruiserCurYaw = normalizeAngle(this.cruiserCurYaw + angularVel * dt);
      }

      const nextX =
        this.cruiserCurX + Math.sin(this.cruiserCurYaw) * this.cruiserDepartureSpeed * dt;
      const nextZ =
        this.cruiserCurZ + Math.cos(this.cruiserCurYaw) * this.cruiserDepartureSpeed * dt;

      // 建物に突っ込まないよう OBB 衝突解決を通して安全に走行
      const dims = this.arrestingCruiser?.dimensions;
      const col = this.collisionWorld.resolveVehicleCollision(
        nextX,
        nextZ,
        this.cruiserCurYaw,
        dims ? dims.width : 1.9,
        dims ? dims.length : 4.7,
        this.arrestingCruiser?.id,
      );
      this.cruiserCurX = col.x;
      this.cruiserCurZ = col.z;
      this.cruiserCurY = Math.max(
        0,
        this.collisionWorld.getGroundHeight(this.cruiserCurX, this.cruiserCurZ),
      );
    }

    const intenseLights = depTime >= 0.26;
    this.arrestingCruiser?.setCinematicPose(
      this.cruiserCurX,
      this.cruiserCurY,
      this.cruiserCurZ,
      this.cruiserCurYaw,
      this.cruiserDepartureSpeed,
      steerNow,
      dt,
      intenseLights ? 'intense' : 'normal',
      deps.nightFactor,
      false,
    );
    this.policeSystem.updateSharedSirenLightForCinematic(
      this.arrestingCruiser,
      intenseLights,
    );

    // サイレンが激しく鳴り、走り去る距離に応じてドップラー減衰する
    const camToCruiserDist = Math.hypot(
      this.cruiserCurX - deps.camera.position.x,
      this.cruiserCurZ - deps.camera.position.z,
    );
    const fadeAudioMul = 1 - this.fadeBlack01 * 0.75;
    deps.soundManager.updatePoliceSiren(
      dt,
      fadeAudioMul > 0.05,
      camToCruiserDist + (1 - fadeAudioMul) * 45,
      intenseLights ? 0.92 : 0.24,
      -this.cruiserDepartureSpeed,
      1,
    );

    // カメラはその場付近から走り去るパトカーを見送るパンショット
    this.camPosDesired.copy(this.departureCamAnchor);
    this.camPosDesired.y = Math.max(
      this.departureCamAnchor.y,
      Math.max(
        0,
        this.collisionWorld.getGroundHeight(
          this.departureCamAnchor.x,
          this.departureCamAnchor.z,
        ),
      ) + 1.25,
    );
    this.camLookDesired.set(
      this.cruiserCurX,
      this.cruiserCurY + 1.05,
      this.cruiserCurZ,
    );
    this.applyCinematicCamera(dt, deps.camera, 6.0);
  }

  /** ④ リザルト終了 → 暗転中に安全歩道へ復帰＆フェードイン開始 */
  private beginRecoveryPhase(): void {
    if (this.stage === 'recovering') return;
    this.stage = 'recovering';
    this.recoverElapsedSec = 0;

    if (!this.releaseExecuted) {
      this.releaseExecuted = true;
      this.officer?.setVisible(false);
      // 僚機パトカー含む全パトカーは completeArrestResolution() で撤収される
      const safePose = this.findSafeReleaseSidewalkPose();
      this.callbacks?.executeSafeRelease(
        safePose.x,
        safePose.y,
        safePose.z,
        safePose.yaw,
      );
    }
  }

  private finishSequence(): void {
    this.stage = 'inactive';
    this.letterbox01 = 0;
    this.fadeBlack01 = 0;
    this.elapsedSec = 0;
    this.resultElapsedSec = 0;
    this.recoverElapsedSec = 0;
    this.arrestingCruiser = null;
    this.officer?.setVisible(false);
    const cb = this.callbacks;
    this.callbacks = null;
    cb?.onSequenceFullyFinished();
  }

  /**
   * 初期スポーン付近の安全な歩道（車道外・障害物なし）を検証して返却する。
   */
  private findSafeReleaseSidewalkPose(): {
    x: number;
    y: number;
    z: number;
    yaw: number;
  } {
    for (let i = 0; i < SAFE_RELEASE_SIDEWALK_CANDIDATES.length; i += 1) {
      const cand = SAFE_RELEASE_SIDEWALK_CANDIDATES[i];
      if (this.collisionWorld.isPointClear(cand.x, cand.z, 0.72)) {
        return {
          x: cand.x,
          y: Math.max(0, this.collisionWorld.getGroundHeight(cand.x, cand.z)),
          z: cand.z,
          yaw: cand.yaw,
        };
      }
    }
    // 全候補が万一塞がれていた場合のフォールバック（初期スポーン南西歩道＋衝突押し出し）
    const fb = SAFE_RELEASE_SIDEWALK_CANDIDATES[0];
    const resolved = this.collisionWorld.resolveHorizontalCollision(
      fb.x,
      0.12,
      fb.z,
      0.55,
      1.7,
    );
    return {
      x: resolved.x,
      y: Math.max(
        0,
        this.collisionWorld.getGroundHeight(resolved.x, resolved.z),
      ),
      z: resolved.z,
      yaw: fb.yaw,
    };
  }

  /**
   * 建物遮蔽レイキャスト付きシネマティックカメラ適用（壁裏めり込み完全防止）。
   */
  private applyCinematicCamera(
    dt: number,
    camera: THREE.PerspectiveCamera,
    smoothRate: number,
  ): void {
    const alpha = 1 - Math.exp(-smoothRate * dt);
    this.camLookCur.lerp(this.camLookDesired, alpha);

    // 注視点 -> 理想カメラ位置の間に建物等がある場合は手前へ引き寄せる
    this.camRayDir.subVectors(this.camPosDesired, this.camLookCur);
    const idealDist = this.camRayDir.length();
    if (idealDist > 0.1) {
      this.camRayDir.divideScalar(idealDist);
      const hitDist = this.collisionWorld.raycastCameraOcclusion(
        this.camLookCur.x,
        this.camLookCur.y,
        this.camLookCur.z,
        this.camRayDir.x,
        this.camRayDir.y,
        this.camRayDir.z,
        idealDist,
        this.arrestingCruiser?.id,
        0.55,
      );
      if (hitDist !== null) {
        const safeDist = Math.max(1.8, hitDist - 0.45);
        this.camPosDesired
          .copy(this.camLookCur)
          .addScaledVector(this.camRayDir, safeDist);
      }
    }

    const groundAtCam = Math.max(
      0,
      this.collisionWorld.getGroundHeight(
        this.camPosDesired.x,
        this.camPosDesired.z,
      ),
    );
    if (this.camPosDesired.y < groundAtCam + 0.55) {
      this.camPosDesired.y = groundAtCam + 0.55;
    }

    this.camPosCur.lerp(this.camPosDesired, alpha);
    camera.position.copy(this.camPosCur);
    camera.lookAt(this.camLookCur);
  }

  private chooseBestEscortSide(
    cx: number,
    cz: number,
    yaw: number,
    playerX: number,
    playerZ: number,
    ignoreId?: string,
  ): number {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const leftX = Math.cos(yaw);
    const leftZ = -Math.sin(yaw);

    // プレイヤーが元々いる側をわずかに優先しつつ、建物・障害物とのクリアランスを最優先
    const playerLat = (playerX - cx) * leftX + (playerZ - cz) * leftZ;

    const scoreSide = (sign: number): number => {
      let score = sign * playerLat >= 0 ? 1.2 : 0;
      const sx = leftX * sign;
      const sz = leftZ * sign;
      // 後部ドア脇・プレイヤー立ち位置・カメラ位置の3点をチェック
      if (
        this.collisionWorld.isPointClear(
          cx + sx * 1.4 + fwdX * -0.5,
          cz + sz * 1.4 + fwdZ * -0.5,
          0.55,
          ignoreId,
        )
      ) {
        score += 4.0;
      }
      if (
        this.collisionWorld.isPointClear(
          cx + sx * 2.85 + fwdX * 0.15,
          cz + sz * 2.85 + fwdZ * 0.15,
          0.65,
          ignoreId,
        )
      ) {
        score += 4.0;
      }
      if (
        this.collisionWorld.isPointClear(
          cx + sx * 4.5 + fwdX * 1.2,
          cz + sz * 4.5 + fwdZ * 1.2,
          0.6,
          ignoreId,
        )
      ) {
        score += 2.0;
      }
      return score;
    };

    return scoreSide(1) >= scoreSide(-1) ? 1 : -1;
  }

  private computeClearForwardDistance(
    cx: number,
    cz: number,
    yaw: number,
    maxDist: number,
    ignoreId?: string,
  ): number {
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const y = Math.max(0, this.collisionWorld.getGroundHeight(cx, cz)) + 0.9;
    const hit = this.collisionWorld.raycastCameraOcclusion(
      cx + dx * 2.4,
      y,
      cz + dz * 2.4,
      dx,
      0,
      dz,
      maxDist,
      ignoreId,
      0.7,
    );
    return hit === null ? maxDist : hit;
  }

  private chooseBestDepartureSteer(
    cx: number,
    cz: number,
    yaw: number,
    ignoreId?: string,
  ): number {
    const straightClear = this.computeClearForwardDistance(
      cx,
      cz,
      yaw,
      20.0,
      ignoreId,
    );
    if (straightClear >= 14.0) {
      return 0;
    }
    const leftClear = this.computeClearForwardDistance(
      cx,
      cz,
      yaw + 0.45,
      20.0,
      ignoreId,
    );
    const rightClear = this.computeClearForwardDistance(
      cx,
      cz,
      yaw - 0.45,
      20.0,
      ignoreId,
    );
    if (leftClear >= rightClear && leftClear > straightClear + 1.5) {
      return 0.34;
    }
    if (rightClear > straightClear + 1.5) {
      return -0.34;
    }
    return 0;
  }

  private ensureOfficerActor(): void {
    if (this.officer) return;
    const template = this.getOfficerTemplate();
    if (!template) return;
    this.officer = new PoliceOfficerActor(template);
    this.scene.add(this.officer.root);
  }

  public dispose(): void {
    this.isDisposed = true;
    this.stage = 'inactive';
    this.callbacks = null;
    this.arrestingCruiser = null;
    if (this.officer) {
      this.officer.dispose();
      this.officer = null;
    }
  }
}
