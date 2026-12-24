/**
 * PHASE 6-ISLAND3d: 黒潮号ミステリー完結編「自宅テレビ特番・リビング永久展示・竹芝＆元の街のニュース掲示・NPC祝福台詞」
 * 純粋ロジックリーフモジュール。
 * - Three.js・DOM・他モジュールへの実行時依存ゼロ（import type のみ）。
 * - 循環参照・TDZ 完全ゼロ、Node --experimental-strip-types 単体テスト直接実行可能。
 */
import type { KuroshioStage } from './kuroshioMysteryLogic';
import type { DialogueEntry } from '../data/npcDialogues';

// ============================================================================
// 1. 表示・有効化判定プレディケート
// ============================================================================

export function shouldShowKuroshioWorldCelebration(stage: KuroshioStage): boolean {
  return stage === 'completed';
}

export function shouldShowHomeKuroshioDisplay(stage: KuroshioStage): boolean {
  return stage === 'completed';
}

export function shouldShowTakeshibaKuroshioBoard(stage: KuroshioStage): boolean {
  return stage === 'completed';
}

export function isCityNewsBoardBreakingMode(stage: KuroshioStage): boolean {
  return stage === 'completed';
}

// ============================================================================
// 2. 単一ソース検証済み 配置・インタラクト座標定数
// ============================================================================

export const HOME_KUROSHIO_DISPLAY_SPEC = {
  colliderSuffix: 'furn1f_kuroshio_display',
  /** 1F床 Y=0.32m、南側ベタ壁 Wall1F_S_Int (Z≈4.02..4.06) の手前・TVボード(maxX=-0.20)と玄関開口(minX=1.70)の間 */
  pedestalLocal: { x: 0.75, y: 0.32, z: 3.7 },
  pedestalSize: { width: 0.64, height: 0.94, depth: 0.48 },
  obbLocal: {
    minX: 0.41,
    maxX: 1.09,
    minY: 0.32,
    maxY: 1.78,
    minZ: 3.44,
    maxZ: 3.98,
  },
  /** 南壁内面から 3cm 以上離した額装『東京ベイ新聞・号外』（-Z 向き） */
  newspaperFrameLocal: { x: 0.36, y: 2.08, z: 3.97, width: 0.62, height: 0.46 },
  /** 南壁内面から 3cm 以上離した額装『金色感謝状』（-Z 向き） */
  certificateFrameLocal: { x: 1.14, y: 2.08, z: 3.97, width: 0.56, height: 0.42 },
  interactLocal: { x: 0.75, y: 0.32, z: 2.95 },
  interactRadius: 1.75,
} as const;

export const TAKESHIBA_KUROSHIO_BOARD_SPEC = {
  colliderId: 'takeshiba_kuroshio_board',
  /** 北側ウッドデッキ東寄り（桟橋入口 X[-18,4] 東側、柵 z=-43.7 から +2.5m、街灯 (10,-41.5) から 3.81m 離隔） */
  x: 6.2,
  z: -41.2,
  yaw: 0,
  halfW: 1.12,
  halfH: 1.25,
  halfD: 0.32,
  interactX: 6.2,
  interactZ: -39.6,
  interactRange: 3.3,
  label: '英雄VIP航路 記念ニュースボード',
} as const;

export const CITY_KUROSHIO_NEWS_BOARD_SPEC = {
  colliderId: 'city_kuroshio_news_vision',
  /** さくら中央駅前広場 北西角（ロータリー中心 (0,104) から 27.15m、ボラード r=21.4m から 5.75m 外側） */
  x: -20.5,
  z: 86.2,
  yaw: 0.36,
  halfW: 1.85,
  halfH: 2.05,
  halfD: 0.34,
  interactX: -19.8,
  interactZ: 88.0,
  interactRange: 3.8,
  label: '駅前ニュースビジョン',
} as const;

export const CITY_NEWS_BOARD_NORMAL_HEADLINE =
  'たけしば へは でんしゃ で すぐ！ しおかぜじま の でんせつ とは？';
export const CITY_NEWS_BOARD_NORMAL_TICKER =
  'さくら中央駅 → 竹芝ベイサイド 定期運行中  ★  しおかぜじまに150年前の「黒潮号」のうわさ…？  ★  ';

export const CITY_NEWS_BOARD_BREAKING_HEADLINE =
  '【祝・世紀の大発見】しおかぜじまで150年前の秘宝「黒潮号」解明！東京湾の英雄誕生！';
export const CITY_NEWS_BOARD_BREAKING_TICKER =
  '【速報】黒潮号は命を救った救済船だった！  ★  発見者に報奨金40,000円＆『蒼海の羅針盤』贈呈！  ★  竹芝・英雄VIP航路 永久無料！  ★  ';

export type NearbyWorldKuroshioBoardKind =
  | 'none'
  | 'takeshiba_board'
  | 'city_news_vision';

export interface NearbyWorldKuroshioBoardResult {
  readonly kind: NearbyWorldKuroshioBoardKind;
  readonly label: string;
  readonly verb: string;
  readonly distanceMeters: number;
}

export function findNearbyWorldKuroshioBoard(
  area: 'city' | 'takeshiba' | 'island',
  stage: KuroshioStage,
  px: number,
  pz: number,
): NearbyWorldKuroshioBoardResult {
  if (stage !== 'completed') {
    return { kind: 'none', label: '', verb: '', distanceMeters: Infinity };
  }
  if (area === 'takeshiba') {
    const dist = Math.hypot(
      px - TAKESHIBA_KUROSHIO_BOARD_SPEC.interactX,
      pz - TAKESHIBA_KUROSHIO_BOARD_SPEC.interactZ,
    );
    if (dist <= TAKESHIBA_KUROSHIO_BOARD_SPEC.interactRange) {
      return {
        kind: 'takeshiba_board',
        label: TAKESHIBA_KUROSHIO_BOARD_SPEC.label,
        verb: 'ごうがい を よむ',
        distanceMeters: dist,
      };
    }
  } else if (area === 'city') {
    const dist = Math.hypot(
      px - CITY_KUROSHIO_NEWS_BOARD_SPEC.interactX,
      pz - CITY_KUROSHIO_NEWS_BOARD_SPEC.interactZ,
    );
    if (dist <= CITY_KUROSHIO_NEWS_BOARD_SPEC.interactRange) {
      return {
        kind: 'city_news_vision',
        label: CITY_KUROSHIO_NEWS_BOARD_SPEC.label,
        verb: 'ごうがい を よむ',
        distanceMeters: dist,
      };
    }
  }
  return { kind: 'none', label: '', verb: '', distanceMeters: Infinity };
}

// ============================================================================
// 3. 自宅テレビ『ベイサイド・イブニングニュース』番組構成・純粋ヘルパー
// ============================================================================

export type KuroshioTvProgramMode = 'foreshadow' | 'special';

export type KuroshioTvVisualKind =
  | 'studio'
  | 'cove_report'
  | 'museum'
  | 'celebration'
  | 'city_rumor';

export interface KuroshioTvScene {
  readonly id: string;
  readonly cutLabel: string;
  readonly cornerBadge: string;
  readonly visualKind: KuroshioTvVisualKind;
  readonly speakerLabel: string;
  readonly headline: string;
  readonly bodyText: string;
  readonly subTelop: string;
  readonly locationTag: string;
}

export interface KuroshioTvProgramSpec {
  readonly mode: KuroshioTvProgramMode;
  readonly channelLabel: string;
  readonly programTitle: string;
  readonly badgeLabel: string;
  readonly canOpenNewspaper: boolean;
  readonly scenes: readonly KuroshioTvScene[];
}

const FORESHADOW_TV_SCENES: readonly KuroshioTvScene[] = [
  {
    id: 'fore_city_news',
    cutLabel: 'ニュース 1 / 2',
    cornerBadge: 'まちの ニュース',
    visualKind: 'studio',
    speakerLabel: 'キャスター・みなみ',
    headline: 'きょうの とうきょうわん＆さくら中央えき だより',
    bodyText:
      'こんばんは！ ベイサイド・イブニングニュースです。さくら中央えき や さくら中央こうえん は、きょうも たくさん の ひとで にぎわっています。でんしゃ で いける たけしば の ふなつきば からも ゆうらんせん が げんきに しゅっこう しています！',
    subTelop:
      '【地域ニュース】さくら中央駅〜竹芝ベイサイド線は定時運行中 ｜ 公園の噴水エリア・商店街もにぎわい中 ｜ ',
    locationTag: 'ベイサイド スタジオ',
  },
  {
    id: 'fore_island_rumor',
    cutLabel: 'ニュース 2 / 2',
    cornerBadge: 'ふしぎ な うわさ',
    visualKind: 'city_rumor',
    speakerLabel: 'キャスター・みなみ',
    headline: 'しおかぜじま に ねむる 150ねんまえ の「くろしおごう」の なぞ？',
    bodyText:
      'さて つづいて は、うみの むこう の わだい です。たけしば から ふね で いける「しおかぜじま」に、150ねんまえ の『くろしおごう』の なぞ が ねむっている という うわさ が あります……。みなさんも ぜひ しおかぜじま を たんけん して みてください！',
    subTelop:
      '【話題】竹芝の船着き場から『しおかぜじま』へ出発しよう ｜ 島の案内所には古い記録があるらしい…… ｜ ',
    locationTag: 'とうきょうわん・しおかぜじま',
  },
];

const SPECIAL_TV_SCENES: readonly KuroshioTvScene[] = [
  {
    id: 'sp_studio_flash',
    cutLabel: 'カット 1 / 4',
    cornerBadge: 'きんきゅう そくほう',
    visualKind: 'studio',
    speakerLabel: 'キャスター・みなみ',
    headline: 'せいき の だいニュース！「くろしおごう」の なぞ ついに かいめい！',
    bodyText:
      'こんばんは！ ベイサイド・イブニングニュースです。たったいま、とうきょうわん の『しおかぜじま』から せいき の だいニュース が とびこんできました！ 150ねんまえ に すがた を けした ほぶね『くろしおごう』の ひほう と しんじつ が、ついに ときあかされた のです！',
    subTelop:
      '【緊急特別番組】しおかぜじま「黒潮号の秘宝」ついに発見！ ｜ 東京ベイ新聞も号外を発行し街中がお祝いムード！ ｜ ',
    locationTag: 'ベイサイド スタジオ・生放送',
  },
  {
    id: 'sp_cove_report',
    cutLabel: 'カット 2 / 4',
    cornerBadge: 'げんち リポート',
    visualKind: 'cove_report',
    speakerLabel: 'げんち リポーター・はるか',
    headline: '4つ の しれん を とっぱし、かいぞく の いりえ で かいじょう！',
    bodyText:
      'こちら しおかぜじま の『かいぞく の いりえ』です！ いりえ の ふういん せきひ、よる の もり の せきひ、とうだい の おきあい プレート、まぼろし の ふういん ボトル、そして サメ が およぐ うみ の 3つ の あかい かいひょう を すべて とっぱし、てっとびら を ひらいた だいぼうけん です！',
    subTelop:
      '【現地中継】「嵐 → 潮目 → 灯台 → 誓い」の時系列推理で見事開錠！ ｜ 黄金の宝箱と羅針盤が姿を現す！ ｜ ',
    locationTag: 'しおかぜじま・海賊の入り江',
  },
  {
    id: 'sp_museum_interview',
    cutLabel: 'カット 3 / 4',
    cornerBadge: 'とくべつ インタビュー',
    visualKind: 'museum',
    speakerLabel: 'とうきょうわん れきし はくぶつかん・かんちょう',
    headline: 'くろしおごう は、いのち を すくった やさしい ふね だった！',
    bodyText:
      '「くろしおごう は わるい かいぞく ではなく、あらし の とうきょうわん を すくった いのち の はこびや でした。れきし の きょうかしょ が かきかわる だい はっけんです！」',
    subTelop:
      '【博物館コメント】飢饉の村へ米と薬を届けた救済船『黒潮号』 ｜ 救われた少年が初代灯台守となり想いを繋いだ！ ｜ ',
    locationTag: '東京湾歴史博物館',
  },
  {
    id: 'sp_studio_wrap',
    cutLabel: 'カット 4 / 4',
    cornerBadge: 'おいわい まとめ',
    visualKind: 'celebration',
    speakerLabel: 'キャスター・みなみ',
    headline: 'はっけんしゃ に 40,000えん と『そうかいの らしんばん』ぞうてい！',
    bodyText:
      'はっけんしゃ には ほうしょうきん 40,000えん と『そうかいの らしんばん』が おくられ、たけしば や まち でも おいわい ムード が ひろがっています！ たけしば の きねん ボード や えきまえ の ニュースビジョン も、ぜひ みに いって くださいね！',
    subTelop:
      '【祝福】竹芝⇄しおかぜじま 英雄VIP航路が永久無料(¥0)に！ ｜ 自宅リビングにも羅針盤と号外が永久展示！ ｜ ',
    locationTag: 'ベイサイド スタジオ・フィナーレ',
  },
];

export function buildKuroshioTvProgram(stage: KuroshioStage): KuroshioTvProgramSpec {
  if (stage === 'completed') {
    return {
      mode: 'special',
      channelLabel: 'Ch.2 ベイサイドTV',
      programTitle: 'ベイサイド・イブニングニュース 緊急特別番組',
      badgeLabel: 'LIVE / 特番',
      canOpenNewspaper: true,
      scenes: SPECIAL_TV_SCENES,
    };
  }
  return {
    mode: 'foreshadow',
    channelLabel: 'Ch.2 ベイサイドTV',
    programTitle: 'ベイサイド・イブニングニュース',
    badgeLabel: 'LIVE',
    canOpenNewspaper: false,
    scenes: FORESHADOW_TV_SCENES,
  };
}

export function clampKuroshioTvSceneIndex(index: number, sceneCount: number): number {
  if (!Number.isFinite(sceneCount) || sceneCount <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  const max = Math.floor(sceneCount) - 1;
  return Math.max(0, Math.min(max, Math.floor(index)));
}

export function stepKuroshioTvSceneIndex(
  current: number,
  delta: -1 | 1,
  sceneCount: number,
): number {
  if (!Number.isFinite(sceneCount) || sceneCount <= 0) return 0;
  const count = Math.floor(sceneCount);
  const clamped = clampKuroshioTvSceneIndex(current, count);
  return clampKuroshioTvSceneIndex(clamped + delta, count);
}

// ============================================================================
// 4. 竹芝 ＆ 元の街 NPC 祝福台詞カタログ（クリア時のみ優先挿入）
// ============================================================================

const TAKESHIBA_KUROSHIO_CELEBRATION_DIALOGUES: readonly DialogueEntry[] = [
  {
    id: 'tk_kuroshio_staff_ticket_done',
    npcKind: 'citizen',
    category: 'area',
    priority: 98,
    condition: { roles: ['staff_ticket'] },
    pages: [
      {
        text: 'テレビの とくばん みたよ！ しおかぜじま の ひほう を みつけた 英雄 だね！ えいゆう VIPパス で ふね が むりょう（¥0）に なったんだって？ すごいなぁ！',
        choices: [
          {
            id: 'tk_ticket_vip_ride',
            label: '🚢 ふね に のりたい',
            nextPages: [
              {
                text: 'はいっ！ この まどぐち で「英雄VIPパス（¥0）」の きっぷ を うけとって、さんばし の ふね へ どうぞ！ おいわい ボード も みていってね！',
              },
            ],
          },
          {
            id: 'tk_ticket_board',
            label: '📰 きねんボード は どこ？',
            nextPages: [
              {
                text: 'さんばし の いりぐち の ひがしがわ に『祝！黒潮号の秘宝 発見！』の きねんニュースボード を たてたよ！ いつでも ごうがい が よめるよ！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_kuroshio_staff_market_done',
    npcKind: 'citizen',
    category: 'area',
    priority: 98,
    condition: { roles: ['staff_market'] },
    pages: [
      {
        text: 'いらっしゃいませ！ しおかぜじま の「くろしおごう」だい はっけん、おめでとうございます！ おみせ の おきゃくさん も その わだい で もちきり だよ！',
        choices: [
          {
            id: 'tk_mkt_done_plush',
            label: 'どの ぬいぐるみが にんき？',
            nextPages: [
              {
                text: 'いまは「はんせん ボトル」と「イルカ ぬいぐるみ」が おいわい ムード で だいにんき！ ゆっくり みていってね！',
              },
            ],
          },
          {
            id: 'tk_mkt_done_board',
            label: 'しんぶん の ごうがい みたよ！',
            nextPages: [
              {
                text: '150ねんまえ に ひと を すくった やさしい ふね だったんだねぇ…… うみべ の きねんボード も みんな しゃしん を とってたよ！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_kuroshio_staff_softcream_done',
    npcKind: 'citizen',
    category: 'area',
    priority: 98,
    condition: { roles: ['staff_softcream'] },
    pages: [
      {
        text: 'やっほー！ とうきょうわん の えいゆう さん！ テレビ の とくばん みて かんどう したよ！ おいわい に「うみラムネ」ソフト は いかが？',
        choices: [
          {
            id: 'tk_soft_done_ramune',
            label: 'うみラムネあじ！',
            nextPages: [
              {
                text: '『そうかいの らしんばん』みたいに キラキラ きれいな みずいろ だよ！ テラスせき で うみ を みながら どうぞ！',
              },
            ],
          },
          {
            id: 'tk_soft_done_vanilla',
            label: 'おうどう の バニラ！',
            nextPages: [
              {
                text: 'あまくて しあわせ な バニラ で だいぼうけん の つかれ を いやしてね！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_kuroshio_staff_takoyaki_done',
    npcKind: 'citizen',
    category: 'area',
    priority: 98,
    condition: { roles: ['staff_takoyaki'] },
    pages: [
      {
        text: 'へい らっしゃい！ ニュース で みたぞ！ あの『くろしおごう』の なぞ を といちまった 英雄 さん だな！ あつあつ たこやき、おいわい 気分で やいてるよ！',
        choices: [
          {
            id: 'tk_tako_done_sauce',
            label: 'ソースと マヨネーズが すき！',
            nextPages: [
              {
                text: 'まいど！ ふなつきば の まえ の きねんニュースボード も きまった ぜ！ テラスせき で ゆっくり していってね！',
              },
            ],
          },
          {
            id: 'tk_tako_done_vip',
            label: 'えいゆう VIPパス もらったよ！',
            nextPages: [
              {
                text: 'ふね が いつでも むりょう なんて かっこよすぎる なぁ！ いつでも たけしば に あそびに おいでよ！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_kuroshio_staff_crepe_done',
    npcKind: 'citizen',
    category: 'area',
    priority: 98,
    condition: { roles: ['staff_crepe'] },
    pages: [
      {
        text: 'おめでとうございます！ しおかぜじま の ひほう はっけん、テレビ の きんきゅう とくばん で みたよ！ 甘い クレープ で おいわい しませんか？',
        choices: [
          {
            id: 'tk_crepe_done_ichigo',
            label: 'いちご クリーム！',
            nextPages: [
              {
                text: 'あかい いちご と ふわふわ クリーム、まるで しんぶん の「号外」スタンプ みたいに おめでたい いろ だね！',
              },
            ],
          },
          {
            id: 'tk_crepe_done_choco',
            label: 'チョコ バナナ！',
            nextPages: [
              {
                text: 'げんき いっぱい に なれる おいしさ だよ！ また いつでも たちよって ね！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_kuroshio_tourist_tv_hero',
    npcKind: 'citizen',
    category: 'area',
    priority: 98,
    condition: {
      roles: [
        'tourist_family',
        'tourist_aquarium',
        'tourist_ferris',
        'tourist_stalls',
        'tourist_waterfront',
        'tourist_seated',
        'tourist_plaza',
      ],
    },
    pages: [
      {
        text: 'テレビの とくばん みたよ！ しおかぜじま の ひほう を みつけた 英雄 だね！ えいゆう VIPパス で ふね が むりょう に なったんだって？ すごいなぁ！',
        choices: [
          {
            id: 'tk_tour_done_ship',
            label: 'くろしおごう は やさしい ふね だったよ',
            nextPages: [
              {
                text: 'あらし の とうきょうわん で ひと を すくったんだよね！ なんだか むね が あつく なっちゃう はなし だなぁ！',
              },
            ],
          },
          {
            id: 'tk_tour_done_board',
            label: 'きねんボード も みてね！',
            nextPages: [
              {
                text: 'うん！ さんばし の よこ に たった ごうがい の ボード、あとで かぞく と いっしょに よみに いくね！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'tk_kuroshio_tourist_compass_wow',
    npcKind: 'citizen',
    category: 'area',
    priority: 98,
    condition: {
      roles: [
        'tourist_family',
        'tourist_aquarium',
        'tourist_ferris',
        'tourist_stalls',
        'tourist_waterfront',
        'tourist_seated',
        'tourist_plaza',
      ],
    },
    pages: [
      {
        text: '『とうきょうベイ しんぶん』の ごうがい、たけしば 中 で みんな よんでるよ！ ほうしょうきん 40,000えん と『そうかいの らしんばん』なんて ゆめ みたい だね！',
      },
      {
        text: 'さんばし の よこ に『えいゆう VIP こうろ きねんニュースボード』も できたから、また しゃしん とり に いこーっと！',
      },
    ],
  },
];

const CITY_KUROSHIO_CELEBRATION_DIALOGUES: readonly DialogueEntry[] = [
  {
    id: 'city_kuroshio_celebrate_newspaper',
    npcKind: 'citizen',
    category: 'progress',
    priority: 95,
    pages: [
      {
        text: 'しんぶん の ごうがい、うち の まえ にも はってあるよ！ しおかぜじま の ひほう を みつけた 英雄 に あえる なんて うれしいなぁ！',
        choices: [
          {
            id: 'city_kuroshio_np_home',
            label: 'いえ にも かざって あるよ！',
            nextPages: [
              {
                text: 'リビング に『そうかいの らしんばん』と がくぶち いり の ごうがい が かざって あるんだって？ とっても すてき だね！',
              },
            ],
          },
          {
            id: 'city_kuroshio_np_thanks',
            label: 'ありがとう！ たいへん だったよ',
            nextPages: [
              {
                text: 'よる の もり に うみ の サメ まで…… ほんとう に すごい だいぼうけん だったんだね！ おめでとう！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'city_kuroshio_celebrate_tv_truth',
    npcKind: 'citizen',
    category: 'progress',
    priority: 95,
    pages: [
      {
        text: 'テレビ の ニュース で みたよ！ 150ねんまえ の くろしおごう って わるい かいぞく じゃ なかったんだね！',
        choices: [
          {
            id: 'city_kuroshio_tv_yes',
            label: 'むらびと を すくった ふね だったよ',
            nextPages: [
              {
                text: 'はくぶつかん の かんちょうさん も「きょうかしょ が かきかわる！」って よろこんでたね！ きみ は まち の ほこり だよ！',
              },
            ],
          },
          {
            id: 'city_kuroshio_tv_watch',
            label: 'いえ の テレビ で とくばん が みれるよ',
            nextPages: [
              {
                text: 'ベイサイド・イブニングニュース の きんきゅう とくばん、なんかい みて も ワクワク するよね！',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'city_kuroshio_celebrate_station_vision',
    npcKind: 'citizen',
    category: 'progress',
    priority: 95,
    pages: [
      {
        text: 'さくら中央えき の まえ の ニュースビジョン が あか と きん の そくほう に かわってるの、みた？ まちじゅう が おいわい ムード だよ！',
      },
      {
        text: 'えいゆう VIPパス で たけしば から しおかぜじま の ふね が ずっと むりょう になったんだってね。ぼくも こんど みに いってみようかな！',
      },
    ],
  },
];

export function getTakeshibaDialoguesForKuroshioState(
  baseDialogues: readonly DialogueEntry[],
  stage: KuroshioStage,
): readonly DialogueEntry[] {
  if (stage !== 'completed') return baseDialogues;
  return [...TAKESHIBA_KUROSHIO_CELEBRATION_DIALOGUES, ...baseDialogues];
}

export function getCityCitizenDialoguesForKuroshioState(
  baseDialogues: readonly DialogueEntry[],
  stage: KuroshioStage,
): readonly DialogueEntry[] {
  if (stage !== 'completed') return baseDialogues;
  return [...CITY_KUROSHIO_CELEBRATION_DIALOGUES, ...baseDialogues];
}
