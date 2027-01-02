import * as THREE from 'three';
import type { TimeOfDayMode } from './timeOfDay';
import type { WeatherMode } from './weather';

export type HomeTvChannel = 0 | 1 | 2 | 3;

export interface HomeTvLiveContext {
  timeOfDay: TimeOfDayMode;
  weather: WeatherMode;
  walletBalance: number;
  cityRankLevel: number;
  cityRankTitle: string;
  /** PHASE 6-ISLAND3d: 黒潮号ミステリー完結済みフラグ */
  kuroshioCompleted?: boolean;
  /** PR #10B: 自宅3D TVニュース枠に連動する ZERO FRONTIER 最新見出し */
  zfNewsHeadline?: string;
}

export const HOME_TV_CHANNEL_TITLES: Readonly<Record<HomeTvChannel, string>> = {
  0: 'OFF',
  1: 'Ch.1 リアルシティ天気予報',
  2: 'Ch.2 ニュース＆交通情報',
  3: 'Ch.3 リラックス風景',
};

const TV_WIDTH = 512;
const TV_HEIGHT = 256;
const TV_UPDATE_INTERVAL_SEC = 0.5; // 2fps 固定（毎フレーム描画禁止）

const TIME_CLOCK_LABELS: Readonly<Record<TimeOfDayMode, { hh: string; mmBase: number; label: string }>> = {
  morning: { hh: '07', mmBase: 15, label: '朝' },
  day: { hh: '12', mmBase: 30, label: '昼' },
  sunset: { hh: '17', mmBase: 35, label: '夕方' },
  night: { hh: '21', mmBase: 10, label: '夜' },
};

const WEATHER_INFO: Readonly<
  Record<
    WeatherMode,
    { label: string; tempC: number; rainPct: number; badgeColor: string; note: string }
  >
> = {
  sunny: {
    label: '晴れ',
    tempC: 23,
    rainPct: 10,
    badgeColor: '#f59e0b',
    note: '穏やかな快晴。ドライブや公園散策に最適です',
  },
  cloudy: {
    label: 'くもり',
    tempC: 19,
    rainPct: 30,
    badgeColor: '#94a3b8',
    note: '雲が広がっていますが過ごしやすい気温です',
  },
  drizzle: {
    label: '小雨',
    tempC: 16,
    rainPct: 70,
    badgeColor: '#38bdf8',
    note: 'しとしと小雨。お出かけには折り畳み傘をどうぞ',
  },
  rain: {
    label: '本降り',
    tempC: 14,
    rainPct: 90,
    badgeColor: '#2563eb',
    note: '路面が濡れています。安全運転を心がけましょう',
  },
  fog: {
    label: '濃霧',
    tempC: 15,
    rainPct: 40,
    badgeColor: '#cbd5e1',
    note: '見通しがやや低下しています。早めの点灯を推奨',
  },
};

const NEWS_HEADLINES: readonly string[] = [
  '【速報】西ニュータウン・マイホーム地区で新生活スタート！',
  '【噂】しおかぜじまに150年前の「黒潮号」の謎？',
  '【交通】中央大通り・外周環状線は順調に流れています',
  '【バス】さくら中央駅前発 路線バス・観光バスは定時運行中',
  '【街角】さくら中央公園の噴水＆遊具エリアが家族連れに人気',
  '【気象】北西の遠景に美しい富士山がくっきり見えています',
];

/**
 * PHASE 5-HOME3: リビングテレビ（TV_Screen_Dynamic）の軽量 512x256 動的 CanvasTexture コントローラ。
 * - 初期化時に1枚だけ生成（generateMipmaps=false で 0.50MB VRAM）。
 * - TV が ON かつ 28m 以内（interiorsVisible）の間だけ 0.5秒間隔（2fps）で更新。
 * - GLB の TV_Screen_Dynamic 頂点 UV（v=0 が上端、u=0 が視聴者左端）に合わせて flipY = false を適用。
 */
export class HomeTvScreenController {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly texture: THREE.CanvasTexture | null;
  private screenMat: THREE.MeshStandardMaterial | null = null;
  private channel: HomeTvChannel = 0;
  private accumSec = 0;
  private tickCount = 0;
  private dirty = true;

  constructor(maxAnisotropy: number) {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = TV_WIDTH;
      canvas.height = TV_HEIGHT;
      this.ctx = canvas.getContext('2d');
      const tex = new THREE.CanvasTexture(canvas);
      // TV_Screen_Dynamic は glTF 標準 UV（v=0 が画面上端・u=0 が視聴者左端）のため flipY=false
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
      this.texture = tex;
    } else {
      this.ctx = null;
      this.texture = null;
    }
  }

  public getChannel(): HomeTvChannel {
    return this.channel;
  }

  public getChannelTitle(): string {
    return HOME_TV_CHANNEL_TITLES[this.channel];
  }

  /** GLB ロード完了時に TV_Screen_Dynamic メッシュへマテリアルを紐づける */
  public attachToMesh(mesh: THREE.Mesh): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      name: 'Mat_TVScreen_Dynamic_Runtime',
      color: 0x0b0f17,
      roughness: 0.14,
      metalness: 0.08,
      emissive: 0x000000,
      emissiveIntensity: 0,
      envMapIntensity: 0.95,
    });
    mesh.material = mat;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.screenMat = mat;
    this.applyMaterialState();
    return mat;
  }

  /** チャンネルを明示的に設定する（PHASE 6-ISLAND3d ニュース特番連携用） */
  public setChannel(channel: HomeTvChannel, liveCtx: HomeTvLiveContext): HomeTvChannel {
    this.channel = channel;
    this.accumSec = 0;
    this.dirty = true;
    this.applyMaterialState();
    if (this.channel > 0) {
      this.redraw(liveCtx);
      this.dirty = false;
    }
    return this.channel;
  }

  /** チャンネルを OFF -> Ch.1 -> Ch.2 -> Ch.3 -> OFF で循環切替する */
  public cycleChannel(liveCtx: HomeTvLiveContext): HomeTvChannel {
    return this.setChannel(((this.channel + 1) % 4) as HomeTvChannel, liveCtx);
  }

  /** 毎フレーム呼び出し可（TV OFF または 28m 以遠は即時 return、ON 中も 0.5秒ごとにのみ描画） */
  public update(dt: number, interiorsVisible: boolean, liveCtx: HomeTvLiveContext): void {
    if (this.channel === 0 || !interiorsVisible || !this.ctx || !this.texture) {
      return;
    }
    this.accumSec += Math.min(dt, 0.1);
    if (!this.dirty && this.accumSec < TV_UPDATE_INTERVAL_SEC) {
      return;
    }
    this.accumSec = 0;
    this.tickCount += 1;
    this.dirty = false;
    this.redraw(liveCtx);
  }

  public dispose(): void {
    this.texture?.dispose();
    this.screenMat?.dispose();
    this.screenMat = null;
  }

  private applyMaterialState(): void {
    const mat = this.screenMat;
    if (!mat) return;
    if (this.channel === 0 || !this.texture) {
      mat.color.setHex(0x0b0f17);
      mat.map = null;
      mat.emissive.setHex(0x000000);
      mat.emissiveMap = null;
      mat.emissiveIntensity = 0;
      mat.roughness = 0.14;
      mat.envMapIntensity = 0.95;
    } else {
      mat.color.setHex(0xffffff);
      mat.map = this.texture;
      mat.emissive.setHex(0xffffff);
      mat.emissiveMap = this.texture;
      mat.emissiveIntensity = 1.05;
      mat.roughness = 0.24;
      mat.envMapIntensity = 0.28;
    }
    mat.needsUpdate = true;
  }

  private redraw(live: HomeTvLiveContext): void {
    const ctx = this.ctx;
    const tex = this.texture;
    if (!ctx || !tex) return;

    const clock = TIME_CLOCK_LABELS[live.timeOfDay];
    const mm = (clock.mmBase + Math.floor(this.tickCount / 20)) % 60;
    const mmStr = mm < 10 ? `0${mm}` : `${mm}`;
    const colon = this.tickCount % 2 === 0 ? ':' : ' ';
    const timeStr = `${clock.hh}${colon}${mmStr}`;
    const wInfo = WEATHER_INFO[live.weather];

    ctx.save();
    if (this.channel === 1) {
      this.drawWeatherChannel(ctx, live, timeStr, clock.label, wInfo);
    } else if (this.channel === 2) {
      this.drawNewsChannel(ctx, live, timeStr, clock.label, wInfo);
    } else {
      this.drawScenicChannel(ctx, live, timeStr, clock.label, wInfo);
    }
    ctx.restore();
    tex.needsUpdate = true;
  }

  private drawWeatherChannel(
    ctx: CanvasRenderingContext2D,
    live: HomeTvLiveContext,
    timeStr: string,
    timeLabel: string,
    wInfo: { label: string; tempC: number; rainPct: number; badgeColor: string; note: string },
  ): void {
    // 爽やかな天気番組スタジオ背景
    const bg = ctx.createLinearGradient(0, 0, 0, TV_HEIGHT);
    if (live.timeOfDay === 'night') {
      bg.addColorStop(0, '#0f172a');
      bg.addColorStop(1, '#1e3a5f');
    } else if (live.timeOfDay === 'sunset') {
      bg.addColorStop(0, '#1e293b');
      bg.addColorStop(1, '#7c2d12');
    } else {
      bg.addColorStop(0, '#0284c7');
      bg.addColorStop(1, '#1e40af');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, TV_WIDTH, TV_HEIGHT);

    // 上部ヘッダーバー
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(0, 0, TV_WIDTH, 38);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 36, TV_WIDTH, 2);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('Ch.1 リアルシティ天気予報', 14, 25);

    // ライブ時計バッジ
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(TV_WIDTH - 126, 6, 114, 25);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(`${timeLabel} ${timeStr}`, TV_WIDTH - 116, 24);

    // 左カード: 現在の天気アイコン＆気温
    ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
    ctx.fillRect(16, 52, 224, 146);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 52, 224, 146);

    // 天気グラフィック（太陽／雲／雨粒）
    this.drawWeatherIcon(ctx, 74, 118, live.weather, this.tickCount);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(wInfo.label, 128, 102);

    const tempAdj = live.timeOfDay === 'night' ? -4 : live.timeOfDay === 'morning' ? -2 : 0;
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 34px monospace';
    ctx.fillText(`${wInfo.tempC + tempAdj}°C`, 128, 145);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '15px sans-serif';
    ctx.fillText(`降水確率 ${wInfo.rainPct}%`, 128, 178);

    // 右カード: リアルシティ週間・エリア予報
    ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
    ctx.fillRect(254, 52, 242, 146);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(254, 52, 242, 146);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('エリア別ライブ概況', 268, 76);

    const rows: ReadonlyArray<readonly [string, string]> = [
      ['西ニュータウン', `${wInfo.label} / 視界良好`],
      ['さくら中央公園', live.weather === 'rain' ? '雨具推奨' : '散策おすすめ'],
      ['駅前ロータリー', '路線バス正常運行'],
      ['東側商店街', live.timeOfDay === 'night' ? '提灯ライトアップ' : 'にぎわい中'],
    ];
    ctx.font = '14px sans-serif';
    for (let i = 0; i < rows.length; i += 1) {
      const ry = 102 + i * 24;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(rows[i][0], 268, ry);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(rows[i][1], 376, ry);
    }

    // 下部テロップ
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(0, 212, TV_WIDTH, 44);
    ctx.fillStyle = wInfo.badgeColor;
    ctx.fillRect(12, 222, 54, 24);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('LIVE', 22, 239);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '15px sans-serif';
    ctx.fillText(wInfo.note, 78, 239);
  }

  private drawNewsChannel(
    ctx: CanvasRenderingContext2D,
    live: HomeTvLiveContext,
    timeStr: string,
    timeLabel: string,
    wInfo: { label: string; tempC: number; rainPct: number; badgeColor: string; note: string },
  ): void {
    const bg = ctx.createLinearGradient(0, 0, TV_WIDTH, TV_HEIGHT);
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(0.6, '#1e293b');
    bg.addColorStop(1, '#312e81');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, TV_WIDTH, TV_HEIGHT);

    const isSpecial = live.kuroshioCompleted === true;
    // 赤ニュースヘッダー
    ctx.fillStyle = isSpecial ? '#991b1b' : '#b91c1c';
    ctx.fillRect(0, 0, TV_WIDTH, 40);
    ctx.fillStyle = isSpecial ? '#fde047' : '#fef2f2';
    ctx.font = isSpecial ? 'bold 15px sans-serif' : 'bold 19px sans-serif';
    ctx.fillText(
      isSpecial
        ? 'Ch.2 ベイサイド・イブニング【緊急特番】'
        : 'Ch.2 ベイサイド・イブニングニュース',
      14,
      26,
    );

    // 点滅 ON AIR バッジ
    const blinkOn = this.tickCount % 2 === 0;
    ctx.fillStyle = blinkOn ? '#ef4444' : '#7f1d1d';
    ctx.fillRect(TV_WIDTH - 196, 8, 66, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('ON AIR', TV_WIDTH - 186, 24);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(TV_WIDTH - 122, 8, 110, 24);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`${timeLabel} ${timeStr}`, TV_WIDTH - 112, 25);

    // メインニュースボード
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(16, 54, 304, 140);
    ctx.strokeStyle = isSpecial ? '#facc15' : '#38bdf8';
    ctx.lineWidth = isSpecial ? 2 : 1.5;
    ctx.strokeRect(16, 54, 304, 140);

    const headlineIdx = Math.floor(this.tickCount / 6) % NEWS_HEADLINES.length;
    const showZfHeadline =
      !isSpecial && Boolean(live.zfNewsHeadline) && headlineIdx % 2 === 1;
    ctx.fillStyle = isSpecial ? '#fde047' : showZfHeadline ? '#38bdf8' : '#fbbf24';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(
      isSpecial
        ? '★ 緊急特別番組 / 世紀の大発見！'
        : showZfHeadline
          ? '🌐 ZERO FRONTIER WORLD NEWS'
          : 'TOPICS / ベイサイド最新ニュース',
      28,
      78,
    );

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    const headline = isSpecial
      ? '【祝・世紀の大発見】黒潮号の秘宝ついに解明！'
      : showZfHeadline && live.zfNewsHeadline
        ? live.zfNewsHeadline
        : NEWS_HEADLINES[headlineIdx];
    ctx.fillText(headline.slice(0, 17), 28, 110);
    if (headline.length > 17) {
      ctx.fillText(headline.slice(17, 34), 28, 134);
    }

    ctx.fillStyle = isSpecial ? '#fde68a' : '#94a3b8';
    ctx.font = '13px sans-serif';
    ctx.fillText(
      isSpecial
        ? '報奨金 ¥40,000 ＆ 蒼海の羅針盤 贈呈！'
        : `現在の天気: ${wInfo.label}  /  道路状況: スムーズ`,
      28,
      174,
    );

    // 右パネル: プレイヤーのシティランク＆所持金ライブレポート
    ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
    ctx.fillRect(334, 54, 162, 140);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
    ctx.strokeRect(334, 54, 162, 140);

    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('CITIZEN REPORT', 348, 76);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px sans-serif';
    ctx.fillText('シティランク', 348, 100);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(`Lv.${live.cityRankLevel} ${live.cityRankTitle || 'ビギナー'}`, 348, 121);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px sans-serif';
    ctx.fillText('現在の所持金', 348, 148);
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(`¥${live.walletBalance.toLocaleString('en-US')}`, 348, 172);

    // 下部スクロールティッカー
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 208, TV_WIDTH, 48);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 208, 76, 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('交通情報', 8, 237);

    const ticker =
      '西大通り: 渋滞なし  |  外周ループ: 快適  |  駅前バス停: 運行中  |  さくら公園: 駐車場空きあり';
    const shift = (this.tickCount * 18) % 340;
    ctx.save();
    ctx.beginPath();
    ctx.rect(82, 208, TV_WIDTH - 86, 48);
    ctx.clip();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '15px sans-serif';
    ctx.fillText(ticker, 92 - shift, 237);
    ctx.fillText(ticker, 92 - shift + 580, 237);
    ctx.restore();
  }

  private drawScenicChannel(
    ctx: CanvasRenderingContext2D,
    live: HomeTvLiveContext,
    timeStr: string,
    timeLabel: string,
    wInfo: { label: string; tempC: number; rainPct: number; badgeColor: string; note: string },
  ): void {
    // 時間帯に連動する美しい富士山＆桜のリラックス風景
    const sky = ctx.createLinearGradient(0, 0, 0, 176);
    if (live.timeOfDay === 'night') {
      sky.addColorStop(0, '#020617');
      sky.addColorStop(1, '#1e1b4b');
    } else if (live.timeOfDay === 'sunset') {
      sky.addColorStop(0, '#312e81');
      sky.addColorStop(0.5, '#c2410c');
      sky.addColorStop(1, '#fbbf24');
    } else if (live.timeOfDay === 'morning') {
      sky.addColorStop(0, '#38bdf8');
      sky.addColorStop(1, '#fbcfe8');
    } else {
      sky.addColorStop(0, '#0284c7');
      sky.addColorStop(1, '#bae6fd');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, TV_WIDTH, 178);

    // 太陽または月
    ctx.fillStyle = live.timeOfDay === 'night' ? '#fef9c3' : '#fef08a';
    ctx.beginPath();
    ctx.arc(410, 62, live.timeOfDay === 'night' ? 18 : 24, 0, Math.PI * 2);
    ctx.fill();

    // ゆっくり流れる雲
    const cloudOffset = (this.tickCount * 6) % (TV_WIDTH + 140);
    ctx.fillStyle =
      live.timeOfDay === 'night'
        ? 'rgba(148, 163, 184, 0.22)'
        : 'rgba(255, 255, 255, 0.65)';
    for (let i = 0; i < 3; i += 1) {
      const cx = ((cloudOffset + i * 195) % (TV_WIDTH + 120)) - 60;
      const cy = 44 + (i % 2) * 26;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 42, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 富士山のシルエット＆冠雪
    ctx.fillStyle =
      live.timeOfDay === 'sunset'
        ? '#7c2d12'
        : live.timeOfDay === 'night'
          ? '#1e293b'
          : '#334155';
    ctx.beginPath();
    ctx.moveTo(85, 178);
    ctx.lineTo(222, 68);
    ctx.lineTo(276, 68);
    ctx.lineTo(418, 178);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = live.timeOfDay === 'sunset' ? '#fed7aa' : '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(222, 68);
    ctx.lineTo(276, 68);
    ctx.lineTo(306, 98);
    ctx.lineTo(278, 92);
    ctx.lineTo(250, 104);
    ctx.lineTo(222, 92);
    ctx.lineTo(194, 98);
    ctx.closePath();
    ctx.fill();

    // 湖面の反射＆さざ波
    const lake = ctx.createLinearGradient(0, 178, 0, TV_HEIGHT);
    lake.addColorStop(0, live.timeOfDay === 'night' ? '#0f172a' : '#0369a1');
    lake.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = lake;
    ctx.fillRect(0, 178, TV_WIDTH, TV_HEIGHT - 178);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    for (let i = 0; i < 6; i += 1) {
      const rx = 140 + ((i * 45 + this.tickCount * 7) % 240);
      const ry = 188 + i * 10;
      ctx.fillRect(rx, ry, 34, 2);
    }

    // 舞い散る桜の花びら（穏やかアニメ）
    ctx.fillStyle = 'rgba(249, 168, 212, 0.88)';
    for (let i = 0; i < 8; i += 1) {
      const px = (i * 68 + this.tickCount * 11) % TV_WIDTH;
      const py = (i * 31 + this.tickCount * 7) % 190;
      ctx.beginPath();
      ctx.ellipse(px, py, 5, 2.8, (this.tickCount + i) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 控えめなチャンネル＆時計ウォーターマーク
    ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
    ctx.fillRect(12, 12, 210, 28);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`Ch.3 リラックス風景 (${wInfo.label})`, 20, 31);

    ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
    ctx.fillRect(TV_WIDTH - 116, 12, 104, 28);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`${timeLabel} ${timeStr}`, TV_WIDTH - 106, 31);
  }

  private drawWeatherIcon(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    weather: WeatherMode,
    tick: number,
  ): void {
    if (weather === 'sunny') {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      const rot = (tick % 8) * 0.2;
      for (let i = 0; i < 8; i += 1) {
        const a = rot + (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28);
        ctx.lineTo(cx + Math.cos(a) * 36, cy + Math.sin(a) * 36);
        ctx.stroke();
      }
      return;
    }

    // 雲ベース
    ctx.fillStyle = weather === 'fog' ? '#cbd5e1' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(cx - 14, cy + 4, 16, 0, Math.PI * 2);
    ctx.arc(cx + 4, cy - 4, 20, 0, Math.PI * 2);
    ctx.arc(cx + 22, cy + 5, 14, 0, Math.PI * 2);
    ctx.fill();

    if (weather === 'drizzle' || weather === 'rain') {
      ctx.strokeStyle = weather === 'rain' ? '#38bdf8' : '#7dd3fc';
      ctx.lineWidth = weather === 'rain' ? 3 : 2;
      const dropShift = (tick % 2) * 5;
      const count = weather === 'rain' ? 4 : 3;
      for (let i = 0; i < count; i += 1) {
        const dx = cx - 18 + i * 13;
        ctx.beginPath();
        ctx.moveTo(dx, cy + 20 + dropShift);
        ctx.lineTo(dx - 4, cy + 34 + dropShift);
        ctx.stroke();
      }
    }
  }
}
