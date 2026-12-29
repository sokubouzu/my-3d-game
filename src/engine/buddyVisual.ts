import * as THREE from 'three';
import type { BuddyEmotion } from './buddyLogic';

export type BuddyParticleBurstKind = 'pet' | 'happy' | 'excited' | 'levelUp' | 'alert';

interface BuddyParticleSlot {
  active: boolean;
  pool: 'heart' | 'star';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
  spinSpeed: number;
  spinAngle: number;
}

const MAX_HEART_PARTICLES = 12;
const MAX_STAR_PARTICLES = 12;

/**
 * 球面前面（+Z）に沿う歪みゼロ・反転ゼロの曲面バイザーパッチを生成する。
 */
function createCurvedVisorPatchGeometry(
  rx: number,
  ry: number,
  rz: number,
  maxYawRad: number,
  minPitchRad: number,
  maxPitchRad: number,
  segU = 18,
  segV = 12,
): THREE.BufferGeometry {
  const vertCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let ptr3 = 0;
  let ptr2 = 0;
  for (let iv = 0; iv <= segV; iv += 1) {
    const v = iv / segV;
    const pitch = minPitchRad + (maxPitchRad - minPitchRad) * v;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    for (let iu = 0; iu <= segU; iu += 1) {
      const u = iu / segU;
      const yaw = (u - 0.5) * 2 * maxYawRad;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);

      const nx = cosP * sinY;
      const ny = sinP;
      const nz = cosP * cosY;

      positions[ptr3] = nx * rx;
      positions[ptr3 + 1] = ny * ry;
      positions[ptr3 + 2] = nz * rz;

      const invLen = 1 / Math.hypot(nx / rx, ny / ry, nz / rz);
      normals[ptr3] = (nx / rx) * invLen;
      normals[ptr3 + 1] = (ny / ry) * invLen;
      normals[ptr3 + 2] = (nz / rz) * invLen;

      uvs[ptr2] = u;
      uvs[ptr2 + 1] = v;

      ptr3 += 3;
      ptr2 += 2;
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv += 1) {
    for (let iu = 0; iu < segU; iu += 1) {
      const i00 = iv * stride + iu;
      const i10 = i00 + 1;
      const i01 = i00 + stride;
      const i11 = i01 + 1;
      indices.push(i00, i10, i11, i00, i11, i01);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createPearlShellTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.45, '#f6f8fc');
    grad.addColorStop(0.85, '#e8eef7');
    grad.addColorStop(1.0, '#dce5f2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // 繊細なロボティクス・パネルシームライン
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(256, 128);
    ctx.moveTo(64, 90);
    ctx.lineTo(64, 220);
    ctx.moveTo(192, 90);
    ctx.lineTo(192, 220);
    ctx.stroke();

    // パール微細ハイライト粒
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let i = 0; i < 140; i += 1) {
      const x = ((i * 73) % 256);
      const y = ((i * 137) % 256);
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createOrangeHoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#ff8636');
    grad.addColorStop(0.5, '#ff6714');
    grad.addColorStop(1.0, '#e04e08');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // アクセントの細ストライプとベントスリット
    ctx.fillStyle = 'rgba(255, 237, 213, 0.28)';
    ctx.fillRect(0, 208, 256, 8);
    ctx.strokeStyle = 'rgba(124, 45, 18, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 224);
    ctx.lineTo(256, 224);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let x = 24; x < 240; x += 32) {
      ctx.fillRect(x, 160, 12, 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createDarkAlloyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 128, 128);
    grad.addColorStop(0, '#334155');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 128; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeartSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 64, 64);
    ctx.save();
    ctx.shadowColor = 'rgba(255, 110, 175, 0.9)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(32, 54);
    ctx.bezierCurveTo(10, 39, 8, 19, 20, 13);
    ctx.bezierCurveTo(27, 10, 32, 16, 32, 20);
    ctx.bezierCurveTo(32, 16, 37, 10, 44, 13);
    ctx.bezierCurveTo(56, 19, 54, 39, 32, 54);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 艶ハイライト
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.ellipse(22, 22, 5, 3, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 64, 64);
    ctx.save();
    ctx.translate(32, 32);
    ctx.shadowColor = 'rgba(255, 240, 160, 0.95)';
    ctx.shadowBlur = 9;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    const outerR = 25;
    const innerR = 8;
    for (let i = 0; i < 8; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBlobShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0.0, 'rgba(8, 15, 32, 0.58)');
    grad.addColorStop(0.55, 'rgba(8, 15, 32, 0.28)');
    grad.addColorStop(1.0, 'rgba(8, 15, 32, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 256x128 動的 LED フェイスディスプレイ描画（9種表情＋まばたき＋きょろきょろ瞳オフセット）。
 */
function renderLedFaceCanvas(
  ctx: CanvasRenderingContext2D,
  emotion: BuddyEmotion,
  blinkClosed: boolean,
  eyeStepX: number,
): void {
  const w = 256;
  const h = 128;

  // 光沢ブラック曲面バイザー背景
  const bg = ctx.createRadialGradient(128, 52, 16, 128, 64, 150);
  bg.addColorStop(0, '#111b2c');
  bg.addColorStop(0.7, '#090e18');
  bg.addColorStop(1, '#04070d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 微細なLEDマトリクス走査線
  ctx.fillStyle = 'rgba(56, 243, 255, 0.04)';
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 1);
  }

  const isAlert = emotion === 'alert';
  const mainColor = isAlert ? '#ff542e' : '#3bf4ff';
  const glowColor = isAlert ? 'rgba(255, 72, 36, 0.85)' : 'rgba(56, 243, 255, 0.85)';
  const cheekColor =
    emotion === 'shy'
      ? '#ff6ea8'
      : emotion === 'happy' || emotion === 'excited' || emotion === 'proud'
        ? '#ff85b3'
        : isAlert
          ? '#ff7a2e'
          : '#ff9a68';

  const lx = 84 + eyeStepX * 7;
  const rx = 172 + eyeStepX * 7;
  const ey = 54;

  ctx.save();
  ctx.strokeStyle = mainColor;
  ctx.fillStyle = mainColor;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 12;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // --- 両目描画 ---
  const drawBlinkLine = () => {
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(lx - 18, ey + 2);
    ctx.quadraticCurveTo(lx, ey - 3, lx + 18, ey + 2);
    ctx.moveTo(rx - 18, ey + 2);
    ctx.quadraticCurveTo(rx, ey - 3, rx + 18, ey + 2);
    ctx.stroke();
  };

  if (blinkClosed && emotion !== 'alert' && emotion !== 'sleepy') {
    drawBlinkLine();
  } else {
    switch (emotion) {
      case 'normal': {
        // 丸みある明るい縦長LEDの目＋キラッとハイライト
        ctx.beginPath();
        ctx.ellipse(lx, ey, 14, 18, 0, 0, Math.PI * 2);
        ctx.ellipse(rx, ey, 14, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e0ffff';
        ctx.beginPath();
        ctx.arc(lx - 4, ey - 6, 4.5, 0, Math.PI * 2);
        ctx.arc(rx - 4, ey - 6, 4.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'happy': {
        // にっこり ^ ^ 目の弧
        ctx.lineWidth = 8.5;
        ctx.beginPath();
        ctx.arc(lx, ey + 8, 18, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(rx, ey + 8, 18, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        break;
      }
      case 'excited': {
        // キラキラ ★ ★ 型の目
        const drawStarEye = (cx: number, cy: number) => {
          ctx.beginPath();
          for (let i = 0; i < 8; i += 1) {
            const rad = i % 2 === 0 ? 20 : 8;
            const ang = (i * Math.PI) / 4 - Math.PI / 2;
            const px = cx + Math.cos(ang) * rad;
            const py = cy + Math.sin(ang) * rad;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        };
        drawStarEye(lx, ey);
        drawStarEye(rx, ey);
        break;
      }
      case 'surprised': {
        // まんまる O O の驚きリング目
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(lx, ey, 17, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(rx, ey, 17, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(lx, ey, 5, 0, Math.PI * 2);
        ctx.arc(rx, ey, 5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'alert': {
        // 警戒の鋭い > < 角度 LED ＆ 中央ミニ「!」
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(lx - 18, ey - 10);
        ctx.lineTo(lx + 15, ey + 2);
        ctx.lineTo(lx - 14, ey + 13);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(rx + 18, ey - 10);
        ctx.lineTo(rx - 15, ey + 2);
        ctx.lineTo(rx + 14, ey + 13);
        ctx.stroke();
        // 中央の警戒マーク !
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(125, 22, 6, 15);
        ctx.fillRect(125, 41, 6, 5);
        break;
      }
      case 'sleepy': {
        // とろんと半目＋ちいさな Z
        ctx.lineWidth = 7.5;
        ctx.beginPath();
        ctx.arc(lx, ey - 4, 16, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(rx, ey - 4, 16, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
        ctx.font = 'bold 18px sans-serif';
        ctx.fillStyle = '#9be7ff';
        ctx.fillText('z', 208, 34);
        break;
      }
      case 'shy': {
        // やわらかい照れ目＋キラキラ粒
        ctx.lineWidth = 7.5;
        ctx.beginPath();
        ctx.moveTo(lx - 15, ey + 6);
        ctx.quadraticCurveTo(lx, ey - 11, lx + 15, ey + 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(rx - 15, ey + 4);
        ctx.quadraticCurveTo(rx, ey - 11, rx + 15, ey + 6);
        ctx.stroke();
        break;
      }
      case 'curious': {
        // 左右非対称の好奇心丸目（きょろきょろ動く）＋小さい「?」
        ctx.beginPath();
        ctx.ellipse(lx, ey + 1, 13, 15, 0, 0, Math.PI * 2);
        ctx.ellipse(rx, ey - 2, 16, 19, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e6ffff';
        ctx.beginPath();
        ctx.arc(lx + eyeStepX * 3, ey - 4, 4, 0, Math.PI * 2);
        ctx.arc(rx + eyeStepX * 3, ey - 7, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 19px sans-serif';
        ctx.fillStyle = '#7bf5ff';
        ctx.fillText('?', 212, 34);
        break;
      }
      case 'proud': {
        // どやぁ ⌒ ⌒ 自信満々スマイル目
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(lx - 18, ey + 4);
        ctx.quadraticCurveTo(lx, ey - 15, lx + 18, ey + 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(rx - 18, ey + 2);
        ctx.quadraticCurveTo(rx, ey - 15, rx + 18, ey + 4);
        ctx.stroke();
        // 金シアン輝点
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(214, 32, 4.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }
  }

  // --- ほっぺ（ドットチーク） ---
  ctx.shadowBlur = 8;
  ctx.shadowColor = cheekColor;
  ctx.fillStyle = cheekColor;
  const cheekAlpha = emotion === 'shy' ? 0.95 : emotion === 'alert' ? 0.45 : 0.72;
  ctx.globalAlpha = cheekAlpha;
  const drawCheekDots = (cx: number, cy: number) => {
    ctx.beginPath();
    ctx.arc(cx - 7, cy, 3.6, 0, Math.PI * 2);
    ctx.arc(cx, cy + 1.5, 3.6, 0, Math.PI * 2);
    ctx.arc(cx + 7, cy, 3.6, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCheekDots(52, 79);
  drawCheekDots(204, 79);
  ctx.globalAlpha = 1;

  // --- 口描画 ---
  ctx.strokeStyle = mainColor;
  ctx.fillStyle = mainColor;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 10;
  ctx.lineWidth = 5.5;
  const mx = 128;
  const my = 91;

  switch (emotion) {
    case 'happy':
    case 'excited': {
      // 大きく開いた笑顔の口
      ctx.beginPath();
      ctx.arc(mx, my - 4, 15, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'surprised': {
      // 小さな「o」の口
      ctx.beginPath();
      ctx.ellipse(mx, my, 8, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'alert': {
      // 緊張感のあるジグザグ口
      ctx.beginPath();
      ctx.moveTo(mx - 16, my + 2);
      ctx.lineTo(mx - 8, my - 4);
      ctx.lineTo(mx, my + 3);
      ctx.lineTo(mx + 8, my - 4);
      ctx.lineTo(mx + 16, my + 2);
      ctx.stroke();
      break;
    }
    case 'sleepy': {
      // ほわっと小さなあくび口
      ctx.beginPath();
      ctx.ellipse(mx, my + 1, 6, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'shy':
    case 'proud': {
      // 可愛い猫口 ω
      ctx.beginPath();
      ctx.arc(mx - 7.5, my - 2, 7.5, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx + 7.5, my - 2, 7.5, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      break;
    }
    case 'curious': {
      // ちょっと首をかしげた「o」寄りスマイル
      ctx.beginPath();
      ctx.arc(mx + 2, my - 1, 6.5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'normal':
    default: {
      // やさしいスマイルカーブ
      ctx.beginPath();
      ctx.arc(mx, my - 5, 12, 0.18 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/**
 * PHASE 6-BUDDY1: 候補01「ペット球体型」近未来AI相棒ドローン「カッチョ」3Dビジュアル。
 *
 * - 直径約0.32m（パールホワイト卵型球体＋ビビッドオレンジ頭フード＆サイドライン＋うさ耳アンテナ＋小型アームスラスター＋反重力ホロリング）
 * - 256x128 CanvasTexture 動的LEDフェイス（変化フレームのみ再描画）
 * - 感情パーティクル（ハート／星 ビルボード InstancedMesh、最大24粒、ShaderMaterial / THREE.Points 不使用、非稼働時0 DC）
 * - 接地丸影（Blob Shadow）
 */
export class BuddyVisual {
  public readonly root: THREE.Group;
  public readonly bodyPivot: THREE.Group;
  private readonly leftEarPivot: THREE.Group;
  private readonly rightEarPivot: THREE.Group;
  private readonly leftArmPivot: THREE.Group;
  private readonly rightArmPivot: THREE.Group;
  private readonly holoInnerRing: THREE.Mesh;
  private readonly holoOuterRing: THREE.Mesh;
  private readonly leftEarTipMat: THREE.MeshBasicMaterial;
  private readonly rightEarTipMat: THREE.MeshBasicMaterial;
  private readonly holoInnerMat: THREE.MeshBasicMaterial;
  private readonly holoOuterMat: THREE.MeshBasicMaterial;
  private readonly shadowMesh: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;

  // LED フェイス動的 CanvasTexture
  private readonly faceCanvas: HTMLCanvasElement;
  private readonly faceCtx: CanvasRenderingContext2D | null;
  private readonly faceTexture: THREE.CanvasTexture;
  private lastRenderedEmotion: BuddyEmotion | null = null;
  private lastRenderedBlink = false;
  private lastRenderedEyeStep = 0;

  // まばたき＆きょろきょろタイマー
  private blinkCooldownSec = 3.2;
  private blinkRemainingSec = 0;
  private curiousGlanceTimerSec = 0;
  private vrLinkActive = false;

  // 感情パーティクル（iPad 安全 ビルボード InstancedMesh、ShaderMaterial / THREE.Points ゼロ）
  private readonly heartMesh: THREE.InstancedMesh;
  private readonly starMesh: THREE.InstancedMesh;
  private readonly particles: BuddyParticleSlot[] = [];

  // ゼロアロケーション再利用スクラッチ
  private readonly tempMatrix = new THREE.Matrix4();
  private readonly tempPos = new THREE.Vector3();
  private readonly tempScale = new THREE.Vector3();
  private readonly tempQuat = new THREE.Quaternion();
  private readonly tempSpinQuat = new THREE.Quaternion();
  private readonly tempZAxis = new THREE.Vector3(0, 0, 1);
  private readonly tempColor = new THREE.Color();

  // リソース解放管理
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];

  constructor(rootName: string) {
    this.root = new THREE.Group();
    this.root.name = rootName;

    this.bodyPivot = new THREE.Group();
    this.bodyPivot.name = 'BuddyKacchoBody';
    this.root.add(this.bodyPivot);

    // 1. 共有手続き型 PBR テクスチャ（すべて 256px 以下）
    const pearlTex = createPearlShellTexture();
    const orangeTex = createOrangeHoodTexture();
    const alloyTex = createDarkAlloyTexture();
    const shadowTex = createBlobShadowTexture();
    const heartTex = createHeartSpriteTexture();
    const starTex = createStarSpriteTexture();
    this.ownedTextures.push(
      pearlTex,
      orangeTex,
      alloyTex,
      shadowTex,
      heartTex,
      starTex,
    );

    const pearlMat = new THREE.MeshStandardMaterial({
      map: pearlTex,
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.16,
      envMapIntensity: 0.9,
    });
    const orangeMat = new THREE.MeshStandardMaterial({
      map: orangeTex,
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.14,
      envMapIntensity: 0.85,
    });
    const alloyMat = new THREE.MeshStandardMaterial({
      map: alloyTex,
      color: 0xffffff,
      roughness: 0.36,
      metalness: 0.58,
      envMapIntensity: 0.85,
    });
    const cyanGlowMat = new THREE.MeshBasicMaterial({
      color: 0x3ef4ff,
    });
    this.leftEarTipMat = new THREE.MeshBasicMaterial({ color: 0xff8c2e });
    this.rightEarTipMat = new THREE.MeshBasicMaterial({ color: 0xff8c2e });
    this.ownedMaterials.push(
      pearlMat,
      orangeMat,
      alloyMat,
      cyanGlowMat,
      this.leftEarTipMat,
      this.rightEarTipMat,
    );

    // 2. メインボディ：パールホワイト卵型球体シェル（直径約 0.32m）
    const shellGeo = new THREE.SphereGeometry(0.158, 28, 22);
    this.ownedGeometries.push(shellGeo);
    const shellMesh = new THREE.Mesh(shellGeo, pearlMat);
    shellMesh.scale.set(1.0, 1.04, 0.98);
    shellMesh.castShadow = false;
    shellMesh.receiveShadow = false;
    this.bodyPivot.add(shellMesh);

    // 3. ビビッドオレンジのトップフード＆サイドアクセント＆頬トリム
    const hoodGeo = new THREE.SphereGeometry(
      0.1645,
      28,
      14,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.38,
    );
    this.ownedGeometries.push(hoodGeo);
    const hoodMesh = new THREE.Mesh(hoodGeo, orangeMat);
    hoodMesh.scale.set(1.0, 1.04, 0.99);
    hoodMesh.rotation.x = -0.14; // 少し後ろ寄りに被る可愛いキャップ角度
    this.bodyPivot.add(hoodMesh);

    // サイドパネル円盤（左右の耳横キャップ風アクセント）
    const sideCapGeo = new THREE.CylinderGeometry(0.056, 0.062, 0.022, 18);
    this.ownedGeometries.push(sideCapGeo);
    const sideRingGeo = new THREE.TorusGeometry(0.055, 0.008, 10, 20);
    this.ownedGeometries.push(sideRingGeo);
    for (const side of [-1, 1] as const) {
      const cap = new THREE.Mesh(sideCapGeo, orangeMat);
      cap.position.set(side * 0.148, 0.022, -0.005);
      cap.rotation.z = side * (Math.PI * 0.5);
      this.bodyPivot.add(cap);

      const trim = new THREE.Mesh(sideRingGeo, alloyMat);
      trim.position.set(side * 0.156, 0.022, -0.005);
      trim.rotation.y = Math.PI * 0.5;
      this.bodyPivot.add(trim);
    }

    // 背面小型ブースターノズル（ツイン発光ポート）
    const rearHousingGeo = new THREE.CylinderGeometry(0.052, 0.064, 0.042, 16);
    this.ownedGeometries.push(rearHousingGeo);
    const rearHousing = new THREE.Mesh(rearHousingGeo, alloyMat);
    rearHousing.position.set(0, -0.015, -0.146);
    rearHousing.rotation.x = Math.PI * 0.5;
    this.bodyPivot.add(rearHousing);

    const nozzleRingGeo = new THREE.TorusGeometry(0.02, 0.0045, 8, 16);
    this.ownedGeometries.push(nozzleRingGeo);
    for (const side of [-1, 1] as const) {
      const nozzle = new THREE.Mesh(nozzleRingGeo, cyanGlowMat);
      nozzle.position.set(side * 0.024, -0.015, -0.168);
      this.bodyPivot.add(nozzle);
    }

    // 4. 光沢ブラック曲面バイザー＋256x128 動的LEDフェイスディスプレイ
    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = 256;
    this.faceCanvas.height = 128;
    this.faceCtx = this.faceCanvas.getContext('2d');
    this.faceTexture = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTexture.colorSpace = THREE.SRGBColorSpace;
    this.faceTexture.minFilter = THREE.LinearFilter;
    this.faceTexture.magFilter = THREE.LinearFilter;
    this.ownedTextures.push(this.faceTexture);

    const visorBezelGeo = createCurvedVisorPatchGeometry(
      0.161,
      0.1665,
      0.158,
      0.84,
      -0.46,
      0.42,
      18,
      10,
    );
    const visorScreenGeo = createCurvedVisorPatchGeometry(
      0.1628,
      0.1682,
      0.1602,
      0.77,
      -0.4,
      0.36,
      18,
      10,
    );
    this.ownedGeometries.push(visorBezelGeo, visorScreenGeo);

    const visorBezelMesh = new THREE.Mesh(visorBezelGeo, alloyMat);
    this.bodyPivot.add(visorBezelMesh);

    const visorScreenMat = new THREE.MeshBasicMaterial({
      map: this.faceTexture,
    });
    this.ownedMaterials.push(visorScreenMat);
    const visorScreenMesh = new THREE.Mesh(visorScreenGeo, visorScreenMat);
    this.bodyPivot.add(visorScreenMesh);

    // 5. 左右2本のうさ耳風センサーアンテナ（白＋根元オレンジ＋先端オレンジ発光球）
    const earCollarGeo = new THREE.CylinderGeometry(0.016, 0.02, 0.018, 12);
    const earStalkGeo = new THREE.CylinderGeometry(0.011, 0.015, 0.088, 12);
    const earTipGeo = new THREE.SphereGeometry(0.017, 12, 10);
    this.ownedGeometries.push(earCollarGeo, earStalkGeo, earTipGeo);

    const buildEar = (side: -1 | 1, tipMat: THREE.MeshBasicMaterial): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.064, 0.146, 0.008);
      pivot.rotation.z = -side * 0.24;

      const collar = new THREE.Mesh(earCollarGeo, orangeMat);
      collar.position.y = 0.008;
      pivot.add(collar);

      const stalk = new THREE.Mesh(earStalkGeo, pearlMat);
      stalk.position.y = 0.055;
      pivot.add(stalk);

      const tip = new THREE.Mesh(earTipGeo, tipMat);
      tip.position.y = 0.105;
      pivot.add(tip);

      return pivot;
    };

    this.leftEarPivot = buildEar(-1, this.leftEarTipMat);
    this.rightEarPivot = buildEar(1, this.rightEarTipMat);
    this.bodyPivot.add(this.leftEarPivot, this.rightEarPivot);

    // 6. 左右のちっちゃな丸型アーム兼スラスター（白×オレンジ＋シアン発光リング）
    const armBodyGeo = new THREE.CapsuleGeometry(0.026, 0.042, 8, 12);
    const armAccentGeo = new THREE.SphereGeometry(0.027, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const armRingGeo = new THREE.TorusGeometry(0.021, 0.0045, 8, 16);
    this.ownedGeometries.push(armBodyGeo, armAccentGeo, armRingGeo);

    const buildArm = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.175, -0.028, 0.006);

      const armPod = new THREE.Mesh(armBodyGeo, pearlMat);
      armPod.position.y = -0.018;
      pivot.add(armPod);

      const shoulderCap = new THREE.Mesh(armAccentGeo, orangeMat);
      shoulderCap.position.y = 0.004;
      pivot.add(shoulderCap);

      const thrusterRing = new THREE.Mesh(armRingGeo, cyanGlowMat);
      thrusterRing.position.y = -0.048;
      thrusterRing.rotation.x = Math.PI * 0.5;
      pivot.add(thrusterRing);

      return pivot;
    };

    this.leftArmPivot = buildArm(-1);
    this.rightArmPivot = buildArm(1);
    this.bodyPivot.add(this.leftArmPivot, this.rightArmPivot);

    // 7. 本体直下の反重力ホロリング（細身シアントーラス＋外周パルスリング）
    const holoInnerGeo = new THREE.TorusGeometry(0.092, 0.0065, 10, 28);
    const holoOuterGeo = new THREE.RingGeometry(0.115, 0.132, 28);
    this.ownedGeometries.push(holoInnerGeo, holoOuterGeo);

    this.holoInnerMat = new THREE.MeshBasicMaterial({
      color: 0x3ef4ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.holoOuterMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownedMaterials.push(this.holoInnerMat, this.holoOuterMat);

    this.holoInnerRing = new THREE.Mesh(holoInnerGeo, this.holoInnerMat);
    this.holoInnerRing.rotation.x = Math.PI * 0.5;
    this.holoInnerRing.position.y = -0.195;
    this.bodyPivot.add(this.holoInnerRing);

    this.holoOuterRing = new THREE.Mesh(holoOuterGeo, this.holoOuterMat);
    this.holoOuterRing.rotation.x = -Math.PI * 0.5;
    this.holoOuterRing.position.y = -0.205;
    this.bodyPivot.add(this.holoOuterRing);

    // 8. 接地丸影（Blob Shadow）
    const shadowGeo = new THREE.CircleGeometry(0.21, 20);
    this.ownedGeometries.push(shadowGeo);
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.ownedMaterials.push(this.shadowMat);
    this.shadowMesh = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.shadowMesh.rotation.x = -Math.PI * 0.5;
    this.shadowMesh.renderOrder = 2;
    this.root.add(this.shadowMesh);

    // 9. 感情パーティクル（ビルボード InstancedMesh、最大24粒、ShaderMaterial / THREE.Points 禁止）
    const particlePlaneGeo = new THREE.PlaneGeometry(0.145, 0.145);
    this.ownedGeometries.push(particlePlaneGeo);

    const heartMat = new THREE.MeshBasicMaterial({
      map: heartTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      alphaTest: 0.02,
      side: THREE.DoubleSide,
    });
    const starMat = new THREE.MeshBasicMaterial({
      map: starTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      alphaTest: 0.02,
      side: THREE.DoubleSide,
    });
    this.ownedMaterials.push(heartMat, starMat);

    this.heartMesh = new THREE.InstancedMesh(
      particlePlaneGeo,
      heartMat,
      MAX_HEART_PARTICLES,
    );
    this.heartMesh.frustumCulled = false;
    this.heartMesh.visible = false;
    this.heartMesh.renderOrder = 6;

    this.starMesh = new THREE.InstancedMesh(
      particlePlaneGeo,
      starMat,
      MAX_STAR_PARTICLES,
    );
    this.starMesh.frustumCulled = false;
    this.starMesh.visible = false;
    this.starMesh.renderOrder = 6;

    this.tempMatrix.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_HEART_PARTICLES; i += 1) {
      this.heartMesh.setMatrixAt(i, this.tempMatrix);
      this.heartMesh.setColorAt(i, this.tempColor.setHex(0xff7eb6));
      this.particles.push({
        active: false,
        pool: 'heart',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        baseScale: 1,
        spinSpeed: 0,
        spinAngle: 0,
      });
    }
    for (let i = 0; i < MAX_STAR_PARTICLES; i += 1) {
      this.starMesh.setMatrixAt(i, this.tempMatrix);
      this.starMesh.setColorAt(i, this.tempColor.setHex(0xffe066));
      this.particles.push({
        active: false,
        pool: 'star',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        baseScale: 1,
        spinSpeed: 0,
        spinAngle: 0,
      });
    }
    this.heartMesh.instanceMatrix.needsUpdate = true;
    this.starMesh.instanceMatrix.needsUpdate = true;
    if (this.heartMesh.instanceColor) this.heartMesh.instanceColor.needsUpdate = true;
    if (this.starMesh.instanceColor) this.starMesh.instanceColor.needsUpdate = true;
    this.root.add(this.heartMesh, this.starMesh);

    // 初期表情を描画
    this.syncLedFace('normal', false, 0);
  }

  private syncLedFace(
    emotion: BuddyEmotion,
    blinkClosed: boolean,
    eyeStepX: number,
  ): void {
    if (
      this.lastRenderedEmotion === emotion &&
      this.lastRenderedBlink === blinkClosed &&
      this.lastRenderedEyeStep === eyeStepX
    ) {
      return;
    }
    this.lastRenderedEmotion = emotion;
    this.lastRenderedBlink = blinkClosed;
    this.lastRenderedEyeStep = eyeStepX;
    if (this.faceCtx) {
      renderLedFaceCanvas(this.faceCtx, emotion, blinkClosed, eyeStepX);
      this.faceTexture.needsUpdate = true;
    }
  }

  /**
   * なでる・大喜び・レベルアップ時の感情パーティクル放出（固定長プール再利用）。
   */
  public spawnBurst(
    kind: BuddyParticleBurstKind,
    worldX: number,
    worldY: number,
    worldZ: number,
  ): void {
    const spawnFromPool = (
      pool: 'heart' | 'star',
      count: number,
      palette: readonly number[],
    ) => {
      const startIdx = pool === 'heart' ? 0 : MAX_HEART_PARTICLES;
      const limit = pool === 'heart' ? MAX_HEART_PARTICLES : MAX_STAR_PARTICLES;
      const mesh = pool === 'heart' ? this.heartMesh : this.starMesh;
      let spawned = 0;

      for (let i = 0; i < limit && spawned < count; i += 1) {
        const slot = this.particles[startIdx + i];
        if (slot.active) continue;
        const angle = (spawned / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.6;
        const speed = 0.42 + Math.random() * 0.48;
        slot.active = true;
        slot.x = worldX + Math.cos(angle) * 0.12;
        slot.y = worldY + 0.06 + Math.random() * 0.14;
        slot.z = worldZ + Math.sin(angle) * 0.12;
        slot.vx = Math.cos(angle) * speed;
        slot.vy = 0.58 + Math.random() * 0.52;
        slot.vz = Math.sin(angle) * speed;
        slot.age = 0;
        slot.maxAge = 0.85 + Math.random() * 0.45;
        slot.baseScale = 0.65 + Math.random() * 0.55;
        slot.spinSpeed = (Math.random() - 0.5) * 3.0;
        slot.spinAngle = Math.random() * Math.PI;

        const hex = palette[spawned % palette.length];
        mesh.setColorAt(i, this.tempColor.setHex(hex));
        spawned += 1;
      }
      if (spawned > 0 && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    };

    if (kind === 'pet') {
      spawnFromPool('heart', 6, [0xff6fae, 0xff9ec7, 0xff7b9c]);
      spawnFromPool('star', 4, [0xffe066, 0x67e8f9]);
    } else if (kind === 'levelUp') {
      spawnFromPool('heart', 6, [0xff6fae, 0xffa6c9]);
      spawnFromPool('star', 10, [0xffe066, 0x3ef4ff, 0xff9636]);
    } else if (kind === 'happy') {
      spawnFromPool('heart', 3, [0xff85b8, 0xffadc9]);
      spawnFromPool('star', 3, [0xffe57f, 0x7df9ff]);
    } else if (kind === 'alert') {
      spawnFromPool('star', 4, [0xff542e, 0xffb703]);
    } else {
      spawnFromPool('star', 6, [0xffe066, 0x3ef4ff, 0xffa94d]);
    }
  }

  private vrReversalGlowActive = false;
  private vrPinchBlinkActive = false;

  public setVrLinkVisual(active: boolean): void {
    this.vrLinkActive = active;
    if (!active) {
      this.vrReversalGlowActive = false;
      this.vrPinchBlinkActive = false;
    }
  }

  public setVrCombatReaction(reversalGlow: boolean, pinchBlink: boolean): void {
    if (!this.vrLinkActive) {
      this.vrReversalGlowActive = false;
      this.vrPinchBlinkActive = false;
      return;
    }
    this.vrReversalGlowActive = reversalGlow;
    this.vrPinchBlinkActive = pinchBlink;
  }

  /**
   * 毎フレームの表情LED・アンテナ・アーム・ホロリング・丸影・ビルボードパーティクル更新（ゼロアロケーション）。
   */
  public updateVisuals(
    dt: number,
    elapsedSec: number,
    emotion: BuddyEmotion,
    forwardSpeed: number,
    groundY: number,
    cameraQuat: THREE.Quaternion,
    flapBoost01: number,
  ): void {
    // 1. 自然なまばたき（約3〜5秒間隔）＆ curious 時のきょろきょろ瞳
    if (this.blinkRemainingSec > 0) {
      this.blinkRemainingSec -= dt;
      if (this.blinkRemainingSec <= 0) {
        this.blinkRemainingSec = 0;
        this.blinkCooldownSec = 3.0 + Math.random() * 2.1;
      }
    } else {
      this.blinkCooldownSec -= dt;
      if (this.blinkCooldownSec <= 0) {
        this.blinkRemainingSec = 0.13;
      }
    }

    let eyeStepX = 0;
    if (emotion === 'curious') {
      this.curiousGlanceTimerSec += dt;
      const phase = Math.sin(this.curiousGlanceTimerSec * 2.1);
      eyeStepX = phase > 0.42 ? 1 : phase < -0.42 ? -1 : 0;
    } else {
      this.curiousGlanceTimerSec = 0;
    }

    this.syncLedFace(emotion, this.blinkRemainingSec > 0, eyeStepX);

    // 2. うさ耳センサーアンテナの感情アニメ
    let earBaseZ = 0.24;
    let earPitchX = 0;
    let earBounce = Math.sin(elapsedSec * 3.1) * 0.05;
    let earAsym = 0;
    const isAlert = emotion === 'alert';
    const vrPinch = this.vrLinkActive && this.vrPinchBlinkActive;
    const vrReversalGlow = this.vrLinkActive && this.vrReversalGlowActive;

    if (emotion === 'happy' || emotion === 'excited' || flapBoost01 > 0.1) {
      earBaseZ = 0.18;
      earBounce = Math.sin(elapsedSec * 12.5) * (0.16 + flapBoost01 * 0.12);
    } else if (emotion === 'alert') {
      earBaseZ = 0.06; // ピーンと直立
      earBounce = Math.sin(elapsedSec * 24.0) * 0.04;
    } else if (emotion === 'sleepy') {
      earBaseZ = 0.68; // くたっと垂れる
      earPitchX = 0.26;
      earBounce = Math.sin(elapsedSec * 1.4) * 0.03;
    } else if (emotion === 'shy') {
      earBaseZ = 0.4;
      earPitchX = -0.14;
      earBounce = Math.sin(elapsedSec * 5.2) * 0.07;
    } else if (emotion === 'curious') {
      earBaseZ = 0.22;
      earAsym = 0.22 * Math.sin(elapsedSec * 2.3);
    } else if (emotion === 'proud') {
      earBaseZ = 0.12;
      earBounce = Math.sin(elapsedSec * 5.6) * 0.08;
    }

    this.leftEarPivot.rotation.z = earBaseZ + earBounce + earAsym;
    this.rightEarPivot.rotation.z = -(earBaseZ + earBounce - earAsym);
    this.leftEarPivot.rotation.x = earPitchX;
    this.rightEarPivot.rotation.x = earPitchX;

    // 先端発光球カラー（VRリンク中の反転成功シアン発光／ピンチオレンジ点滅、街中モードは完全不変）
    const tipColor = vrReversalGlow
      ? Math.sin(elapsedSec * 26) > 0
        ? 0x7efaff
        : 0x00f5ff
      : isAlert || vrPinch
        ? Math.sin(elapsedSec * 18) > 0
          ? 0xff5a1f
          : 0xffa629
        : this.vrLinkActive
          ? 0x22d3ee
          : 0xff8c2e;
    this.leftEarTipMat.color.setHex(tipColor);
    this.rightEarTipMat.color.setHex(tipColor);

    // 3. 左右ちっちゃな丸型アーム兼スラスター（移動後方チルト＋喜びパタパタ）
    const speedTilt = Math.min(0.62, Math.max(0, forwardSpeed) * 0.045);
    const flapAmp =
      emotion === 'happy' || emotion === 'excited' || vrReversalGlow
        ? 0.42
        : flapBoost01 > 0.05
          ? 0.55 * flapBoost01
          : emotion === 'proud'
            ? 0.18
            : 0.06;
    const flapWave = Math.sin(elapsedSec * (flapAmp > 0.2 ? 14.0 : 3.4)) * flapAmp;
    this.leftArmPivot.rotation.x = speedTilt;
    this.rightArmPivot.rotation.x = speedTilt;
    this.leftArmPivot.rotation.z = 0.14 + Math.max(0, flapWave);
    this.rightArmPivot.rotation.z = -(0.14 + Math.max(0, flapWave));

    // 4. 反重力ホロリングの呼吸伸縮・回転（VRリンク中は鮮やかな高速シアン発光／反転成功時ブースト／ピンチ時オレンジ点滅）
    const vrRingMul = vrReversalGlow
      ? 1.42
      : this.vrLinkActive
        ? 1.24
        : 1.0;
    const vrSpinMul = vrReversalGlow
      ? 3.8
      : this.vrLinkActive
        ? 2.1
        : 1.0;
    const breath = (1.0 + Math.sin(elapsedSec * 3.8) * 0.08) * vrRingMul;
    this.holoInnerRing.scale.set(breath, breath, 1);
    this.holoInnerRing.rotation.z = elapsedSec * 1.3 * vrSpinMul;
    const outerPulse = (0.92 + Math.sin(elapsedSec * 2.6 + 1.1) * 0.14) * vrRingMul;
    this.holoOuterRing.scale.set(outerPulse, outerPulse, 1);
    this.holoOuterRing.rotation.z = -elapsedSec * 0.85 * vrSpinMul;
    const pinchBlinkOn = vrPinch && Math.sin(elapsedSec * 16) > 0;
    this.holoInnerMat.color.setHex(
      vrReversalGlow
        ? 0x7efaff
        : isAlert || pinchBlinkOn
          ? 0xff5a2a
          : this.vrLinkActive
            ? 0x00f5ff
            : 0x3ef4ff,
    );
    this.holoOuterMat.color.setHex(
      vrReversalGlow
        ? 0x00f5ff
        : isAlert || pinchBlinkOn
          ? 0xff8a4c
          : this.vrLinkActive
            ? 0x38bdf8
            : 0x67e8f9,
    );
    this.holoInnerMat.opacity = vrReversalGlow
      ? 1.0
      : this.vrLinkActive
        ? 0.96
        : 0.72;
    this.holoOuterMat.opacity = vrReversalGlow
      ? 0.85
      : this.vrLinkActive
        ? 0.58 + Math.sin(elapsedSec * 6.0) * 0.22
        : 0.3 + Math.sin(elapsedSec * 3.8) * 0.14;

    // 5. 丸影（Blob Shadow）を真下の地面へ配置＆高度連動フェード
    const bp = this.bodyPivot.position;
    const altitude = Math.max(0.1, bp.y - groundY);
    this.shadowMesh.position.set(bp.x, groundY + 0.04, bp.z);
    const shadowScale = Math.max(0.55, Math.min(1.25, 1.18 - altitude * 0.14));
    this.shadowMesh.scale.set(shadowScale, shadowScale, 1);
    this.shadowMat.opacity = Math.max(0.1, Math.min(0.42, 0.44 - altitude * 0.09));

    // 6. 感情パーティクル（ビルボード InstancedMesh 更新）
    let heartAlive = 0;
    let starAlive = 0;
    for (let idx = 0; idx < this.particles.length; idx += 1) {
      const p = this.particles[idx];
      const isHeart = p.pool === 'heart';
      const localIdx = isHeart ? idx : idx - MAX_HEART_PARTICLES;
      const mesh = isHeart ? this.heartMesh : this.starMesh;

      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.tempMatrix.makeScale(0, 0, 0);
        mesh.setMatrixAt(localIdx, this.tempMatrix);
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= Math.max(0, 1 - dt * 1.9);
      p.vz *= Math.max(0, 1 - dt * 1.9);
      p.vy *= Math.max(0, 1 - dt * 0.85);
      p.spinAngle += p.spinSpeed * dt;

      const t = p.age / p.maxAge;
      const popIn = t < 0.18 ? t / 0.18 : 1.0;
      const fadeOut = t > 0.6 ? Math.max(0, (1 - t) / 0.4) : 1.0;
      const s = p.baseScale * popIn * fadeOut;

      this.tempPos.set(p.x, p.y, p.z);
      this.tempSpinQuat.setFromAxisAngle(this.tempZAxis, p.spinAngle);
      this.tempQuat.copy(cameraQuat).multiply(this.tempSpinQuat);
      this.tempScale.set(s, s, s);
      this.tempMatrix.compose(this.tempPos, this.tempQuat, this.tempScale);
      mesh.setMatrixAt(localIdx, this.tempMatrix);

      if (isHeart) heartAlive += 1;
      else starAlive += 1;
    }

    if (heartAlive > 0 || this.heartMesh.visible) {
      this.heartMesh.instanceMatrix.needsUpdate = true;
      this.heartMesh.visible = heartAlive > 0;
    }
    if (starAlive > 0 || this.starMesh.visible) {
      this.starMesh.instanceMatrix.needsUpdate = true;
      this.starMesh.visible = starAlive > 0;
    }
  }

  public dispose(): void {
    this.root.removeFromParent();
    for (let i = 0; i < this.ownedGeometries.length; i += 1) {
      this.ownedGeometries[i].dispose();
    }
    for (let i = 0; i < this.ownedMaterials.length; i += 1) {
      this.ownedMaterials[i].dispose();
    }
    for (let i = 0; i < this.ownedTextures.length; i += 1) {
      this.ownedTextures[i].dispose();
    }
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.ownedTextures.length = 0;
  }
}
