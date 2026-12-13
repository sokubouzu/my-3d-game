/**
 * PHASE 5-KONBINI3b: コンビニレジ・将来の駅券売機（運賃支払い）等で共通利用できる
 * 「お金の計算練習モード」純粋ロジックモジュール。
 * - React / Three.js 非依存（Node 22 `--experimental-strip-types` 直接テスト対応）。
 * - 合計クイズ・お釣りクイズ（4択／テンキー対応）・硬貨＆お札を選んで支払う体験・
 *   ペナルティなしの優しいヒント生成・けいさんボーナス算出を一元管理する。
 */

export type PaymentPracticeChallengeKind =
  | 'total_quiz'
  | 'change_quiz'
  | 'coin_pay';

export type PaymentPracticeModePreference =
  | 'random'
  | PaymentPracticeChallengeKind;

export type PaymentPracticeAnswerInputStyle = 'choices' | 'keypad';

export type JapaneseMoneyDenomination = 1 | 5 | 10 | 50 | 100 | 500 | 1000;

export interface JapaneseMoneySpec {
  readonly value: JapaneseMoneyDenomination;
  readonly label: string;
  readonly shortLabel: string;
  readonly kind: 'coin' | 'bill';
  readonly cssClass: string;
}

/** 日本の硬貨（1〜500円）と1,000円札の定義 */
export const JAPANESE_MONEY_SPECS: readonly JapaneseMoneySpec[] = [
  {
    value: 1,
    label: '1円玉',
    shortLabel: '1円',
    kind: 'coin',
    cssClass: 'is-coin-1',
  },
  {
    value: 5,
    label: '5円玉',
    shortLabel: '5円',
    kind: 'coin',
    cssClass: 'is-coin-5',
  },
  {
    value: 10,
    label: '10円玉',
    shortLabel: '10円',
    kind: 'coin',
    cssClass: 'is-coin-10',
  },
  {
    value: 50,
    label: '50円玉',
    shortLabel: '50円',
    kind: 'coin',
    cssClass: 'is-coin-50',
  },
  {
    value: 100,
    label: '100円玉',
    shortLabel: '100円',
    kind: 'coin',
    cssClass: 'is-coin-100',
  },
  {
    value: 500,
    label: '500円玉',
    shortLabel: '500円',
    kind: 'coin',
    cssClass: 'is-coin-500',
  },
  {
    value: 1000,
    label: '1,000円札',
    shortLabel: '1,000円',
    kind: 'bill',
    cssClass: 'is-bill-1000',
  },
] as const;

export const MAX_PAYMENT_TRAY_PIECES = 40;
export const PAYMENT_PRACTICE_MIN_BONUS_YEN = 20;
export const PAYMENT_PRACTICE_MAX_BONUS_YEN = 50;

export interface PaymentPracticeLineItem {
  readonly id: string;
  readonly name: string;
  readonly icon?: string;
  readonly unitPriceYen: number;
  readonly quantity: number;
  readonly subtotalYen: number;
}

export interface PaymentPracticeProblem {
  readonly kind: PaymentPracticeChallengeKind;
  readonly totalYen: number;
  /** お釣りクイズ時の「出したお金」。合計クイズ・お金で払う体験では totalYen */
  readonly tenderYen: number;
  /** 正解の金額（合計クイズなら totalYen、お釣りクイズなら tenderYen - totalYen、お金で払うなら totalYen） */
  readonly expectedAnswerYen: number;
  /** 4択ボタンの選択肢（昇順、常に4件・重複なし・必ず正解を含む） */
  readonly choices: readonly number[];
  /** 正解時に付与されるけいさんボーナス（還元額・円） */
  readonly bonusYen: number;
  /** 問題のタイトル見出し（日本語） */
  readonly promptTitle: string;
  /** 問題の補足文（日本語） */
  readonly promptSubtitle: string;
}

export interface PaymentPracticeEvaluation {
  readonly correct: boolean;
  readonly submittedYen: number;
  readonly expectedYen: number;
  readonly diffYen: number;
  readonly hintMessage: string;
  readonly celebrationTitle: string;
  readonly celebrationSub: string;
}

export interface PaymentPracticeCompletionPayload {
  readonly challengeKind: PaymentPracticeChallengeKind;
  readonly totalYen: number;
  readonly tenderYen: number;
  readonly bonusYen: number;
  readonly attempts: number;
}

/** 金額を日本円表記（例: ¥1,250）へフォーマットする */
export function formatPracticeYen(amount: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  return `¥${safe.toLocaleString('en-US')}`;
}

/**
 * けいさんボーナス（ポイント還元・円）を計算する。
 * - 合計の約 5% を 10円単位切り上げ（最低 20円・最大 50円）。
 * - 無限金策防止のため、合計金額の 20%（最低10円）および合計金額自体を絶対に超えない安全上限をかける。
 */
export function calculatePaymentPracticeBonusYen(totalYen: number): number {
  const safeTotal = Math.max(0, Math.floor(Number.isFinite(totalYen) ? totalYen : 0));
  if (safeTotal <= 0) return 0;
  const raw = Math.ceil((safeTotal * 0.05) / 10) * 10;
  const clamped = Math.min(
    PAYMENT_PRACTICE_MAX_BONUS_YEN,
    Math.max(PAYMENT_PRACTICE_MIN_BONUS_YEN, raw),
  );
  const safeCap = Math.min(safeTotal, Math.max(10, Math.floor(safeTotal * 0.2)));
  return Math.min(clamped, safeCap);
}

/**
 * お釣りクイズ用に、合計金額に対して自然な「出したお金（tenderYen）」を決定する。
 * 常に `tenderYen > totalYen` のキリの良い金額を返す。
 */
export function computeNaturalTenderYen(
  totalYen: number,
  rng: () => number = Math.random,
): number {
  const safeTotal = Math.max(1, Math.floor(Number.isFinite(totalYen) ? totalYen : 1));
  const candidates: number[] = [];

  // 次の 500円単位・1,000円単位
  const next500 = Math.ceil((safeTotal + 1) / 500) * 500;
  const next1000 = Math.ceil((safeTotal + 1) / 1000) * 1000;

  if (safeTotal < 200) {
    candidates.push(200, 500, 1000);
  } else if (safeTotal < 500) {
    candidates.push(500, 1000);
  } else if (safeTotal < 1000) {
    candidates.push(1000);
  } else {
    if (next500 > safeTotal) candidates.push(next500);
    if (next1000 > safeTotal && next1000 !== next500) candidates.push(next1000);
    const nextPlus1000 = next1000 + 1000;
    if (safeTotal % 1000 === 0) {
      candidates.push(safeTotal + 500, safeTotal + 1000);
    } else if (candidates.length === 1) {
      candidates.push(nextPlus1000);
    }
  }

  const valid = candidates.filter((v) => v > safeTotal);
  if (valid.length === 0) {
    return safeTotal + 100;
  }
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * valid.length);
  return valid[idx];
}

/**
 * 4択クイズ用の選択肢（正解1つ＋紛らわしい誤答3つ、合計4件・重複なし・昇順）を生成する。
 */
export function generateQuizChoices(
  correctYen: number,
  kind: 'total_quiz' | 'change_quiz',
  rng: () => number = Math.random,
): number[] {
  const safeAnswer = Math.max(0, Math.floor(Number.isFinite(correctYen) ? correctYen : 0));
  const set = new Set<number>([safeAnswer]);

  // よくある計算ミス（十の位・百の位の繰り上がり/繰り下がりミス等）を優先的に混ぜる
  const baseOffsets =
    safeAnswer % 10 !== 0
      ? [-10, 10, -5, 5, -20, 20, -100, 100, -1, 1, 50, -50]
      : kind === 'change_quiz'
        ? [-100, 100, -10, 10, -50, 50, -20, 20, 200, -200, 30, -30]
        : [-100, 100, -50, 50, -20, 20, -10, 10, 200, -200, 30, -30];

  // Fisher-Yates 風にシャッフルして多様性を持たせる
  const shuffled = baseOffsets.slice();
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.max(0, Math.min(0.999999, rng())) * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  for (let i = 0; i < shuffled.length && set.size < 4; i += 1) {
    const candidate = safeAnswer + shuffled[i];
    // 合計クイズは 10円以上、お釣りクイズは 0円以上を許容
    const minVal = kind === 'total_quiz' ? 10 : 0;
    if (candidate >= minVal && !set.has(candidate)) {
      set.add(candidate);
    }
  }

  // 万が一 4件に満たない場合の安全フォールバック
  let step = 10;
  while (set.size < 4) {
    const candidate = safeAnswer + step;
    if (!set.has(candidate)) {
      set.add(candidate);
    }
    step += 10;
  }

  return Array.from(set).sort((a, b) => a - b);
}

const ALL_CHALLENGE_KINDS: readonly PaymentPracticeChallengeKind[] = [
  'total_quiz',
  'change_quiz',
  'coin_pay',
];

/**
 * 出題形式設定（おまかせ / 合計 / お釣り / お金で払う）から実際の出題種別を決定する。
 */
export function resolveChallengeKind(
  preference: PaymentPracticeModePreference,
  rng: () => number = Math.random,
): PaymentPracticeChallengeKind {
  if (preference !== 'random') {
    return preference;
  }
  const idx = Math.floor(
    Math.max(0, Math.min(0.999999, rng())) * ALL_CHALLENGE_KINDS.length,
  );
  return ALL_CHALLENGE_KINDS[idx];
}

/**
 * 現在の支払い合計金額から「お金の計算練習問題」を1問生成する。
 * コンビニレジだけでなく、将来の駅券売機（運賃支払い）でも同じ関数で生成できる。
 */
export function generatePaymentPracticeProblem(
  totalYen: number,
  preference: PaymentPracticeModePreference = 'random',
  rng: () => number = Math.random,
): PaymentPracticeProblem {
  const safeTotal = Math.max(1, Math.floor(Number.isFinite(totalYen) ? totalYen : 1));
  const kind = resolveChallengeKind(preference, rng);
  const bonusYen = calculatePaymentPracticeBonusYen(safeTotal);

  if (kind === 'total_quiz') {
    const choices = generateQuizChoices(safeTotal, 'total_quiz', rng);
    return {
      kind,
      totalYen: safeTotal,
      tenderYen: safeTotal,
      expectedAnswerYen: safeTotal,
      choices,
      bonusYen,
      promptTitle: 'ごうけいは いくらになるかな？',
      promptSubtitle: 'ならんでいる 商品の ねだんを ぜんぶ たしてみよう！',
    };
  }

  if (kind === 'change_quiz') {
    const tenderYen = computeNaturalTenderYen(safeTotal, rng);
    const changeYen = tenderYen - safeTotal;
    const choices = generateQuizChoices(changeYen, 'change_quiz', rng);
    return {
      kind,
      totalYen: safeTotal,
      tenderYen,
      expectedAnswerYen: changeYen,
      choices,
      bonusYen,
      promptTitle: `${formatPracticeYen(tenderYen)} だしたら、おつりは いくら？`,
      promptSubtitle: `ごうけい ${formatPracticeYen(safeTotal)} の おかいものだよ`,
    };
  }

  return {
    kind: 'coin_pay',
    totalYen: safeTotal,
    tenderYen: safeTotal,
    expectedAnswerYen: safeTotal,
    choices: [],
    bonusYen,
    promptTitle: `${formatPracticeYen(safeTotal)} ぴったりに お金をえらぼう！`,
    promptSubtitle: '下の 硬貨（こうか）や お札（おさつ）を タップして そろえよう',
  };
}

/**
 * 回答を判定し、正解演出メッセージまたはペナルティなしの優しいヒントを返す。
 */
export function evaluatePaymentPracticeAnswer(
  problem: PaymentPracticeProblem,
  submittedYen: number,
  attemptNumber: number,
): PaymentPracticeEvaluation {
  const safeSubmitted = Math.max(
    0,
    Math.floor(Number.isFinite(submittedYen) ? submittedYen : 0),
  );
  const expected = problem.expectedAnswerYen;
  const diffYen = safeSubmitted - expected;

  if (diffYen === 0) {
    const firstTryLabel = attemptNumber <= 1 ? 'すごい！ 一発せいかい！' : 'やったね！ せいかい！';
    const celebrationSub =
      problem.kind === 'change_quiz'
        ? `${formatPracticeYen(problem.tenderYen)} − ${formatPracticeYen(problem.totalYen)} ＝ おつり ${formatPracticeYen(expected)}！ けいさんボーナス +${formatPracticeYen(problem.bonusYen)}`
        : problem.kind === 'coin_pay'
          ? `${formatPracticeYen(expected)} ぴったり払えたよ！ けいさんボーナス +${formatPracticeYen(problem.bonusYen)}`
          : `ごうけい ${formatPracticeYen(expected)}！ けいさんボーナス +${formatPracticeYen(problem.bonusYen)}`;
    return {
      correct: true,
      submittedYen: safeSubmitted,
      expectedYen: expected,
      diffYen: 0,
      hintMessage: '',
      celebrationTitle: `🎉 ${firstTryLabel}`,
      celebrationSub,
    };
  }

  let hintMessage: string;
  if (problem.kind === 'coin_pay') {
    if (diffYen < 0) {
      hintMessage = `おしい！ あと ${formatPracticeYen(-diffYen)} たりないよ。たりないぶんの お金を たしてみよう！`;
    } else {
      hintMessage = `おしい！ ${formatPracticeYen(diffYen)} おおすぎるよ。「1枚戻す」で へらしてみよう！`;
    }
  } else if (problem.kind === 'total_quiz') {
    if (attemptNumber <= 1) {
      hintMessage =
        'おしい！ 一の位（いちのくらい）や 十の位（じゅうのくらい）から じゅんばんに たしてみよう！';
    } else if (diffYen < 0) {
      hintMessage =
        'ヒント：もう少し 大きい金額だよ。商品の ねだんを 1つずつ 足し算してみよう！';
    } else {
      hintMessage =
        'ヒント：もう少し 小さい金額だよ。数えすぎた商品がないか 見てみよう！';
    }
  } else {
    // change_quiz
    if (attemptNumber <= 1) {
      hintMessage =
        'おしい！ おつりは「払ったお金 − 合計」で けいさん できるよ！';
    } else if (diffYen < 0) {
      hintMessage =
        'ヒント：もう少し 大きい金額だよ。合計に おつりを 足すと 払ったお金になるか 確かめてみよう！';
    } else {
      hintMessage =
        'ヒント：もう少し 小さい金額だよ。くり下がりに 気をつけて 引き算してみよう！';
    }
  }

  return {
    correct: false,
    submittedYen: safeSubmitted,
    expectedYen: expected,
    diffYen,
    hintMessage,
    celebrationTitle: '',
    celebrationSub: '',
  };
}

/** 硬貨・お札トレイの合計金額を計算する */
export function sumSelectedMoney(
  tray: readonly JapaneseMoneyDenomination[],
): number {
  let sum = 0;
  for (let i = 0; i < tray.length; i += 1) {
    sum += tray[i];
  }
  return sum;
}

/** 硬貨・お札トレイを額面ごとの枚数マップへ集計する（UIバッジ表示用） */
export function countSelectedMoneyByDenomination(
  tray: readonly JapaneseMoneyDenomination[],
): Record<JapaneseMoneyDenomination, number> {
  const counts: Record<JapaneseMoneyDenomination, number> = {
    1: 0,
    5: 0,
    10: 0,
    50: 0,
    100: 0,
    500: 0,
    1000: 0,
  };
  for (let i = 0; i < tray.length; i += 1) {
    counts[tray[i]] += 1;
  }
  return counts;
}
