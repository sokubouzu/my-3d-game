import type { BuddyVoiceKind } from './buddyLogic';

export interface BuddyAudioHost {
  isMuted: () => boolean;
  getMasterVolume: () => number;
  getAudioContext: () => AudioContext | null;
  unlock: (playFeedbackChime?: boolean) => boolean;
}

interface SynthNoteSpec {
  offsetSec: number;
  durationSec: number;
  freqStart: number;
  freqEnd: number;
  type: OscillatorType;
  gain: number;
}

const VOICE_PATTERNS: Readonly<Record<BuddyVoiceKind, readonly SynthNoteSpec[]>> = {
  // 弾むような「ピポパ♪」上昇3音アルペジオ
  pet: [
    { offsetSec: 0.0, durationSec: 0.075, freqStart: 980, freqEnd: 1120, type: 'sine', gain: 0.14 },
    { offsetSec: 0.068, durationSec: 0.08, freqStart: 1240, freqEnd: 1380, type: 'sine', gain: 0.15 },
    { offsetSec: 0.138, durationSec: 0.14, freqStart: 1560, freqEnd: 1760, type: 'triangle', gain: 0.15 },
  ],
  happy: [
    { offsetSec: 0.0, durationSec: 0.07, freqStart: 1046, freqEnd: 1180, type: 'sine', gain: 0.13 },
    { offsetSec: 0.065, durationSec: 0.075, freqStart: 1318, freqEnd: 1460, type: 'sine', gain: 0.14 },
    { offsetSec: 0.13, durationSec: 0.13, freqStart: 1568, freqEnd: 1680, type: 'sine', gain: 0.14 },
  ],
  // 親しみやすい「ピピッ♪」2音チャープ
  talk: [
    { offsetSec: 0.0, durationSec: 0.065, freqStart: 880, freqEnd: 1040, type: 'sine', gain: 0.12 },
    { offsetSec: 0.075, durationSec: 0.095, freqStart: 1175, freqEnd: 1340, type: 'triangle', gain: 0.12 },
  ],
  greeting: [
    { offsetSec: 0.0, durationSec: 0.07, freqStart: 920, freqEnd: 1100, type: 'sine', gain: 0.12 },
    { offsetSec: 0.08, durationSec: 0.11, freqStart: 1240, freqEnd: 1480, type: 'sine', gain: 0.13 },
  ],
  // 軽快な「キュイン！」
  surprised: [
    { offsetSec: 0.0, durationSec: 0.11, freqStart: 760, freqEnd: 1680, type: 'sine', gain: 0.14 },
    { offsetSec: 0.095, durationSec: 0.09, freqStart: 1720, freqEnd: 1920, type: 'triangle', gain: 0.11 },
  ],
  excited: [
    { offsetSec: 0.0, durationSec: 0.095, freqStart: 880, freqEnd: 1660, type: 'sine', gain: 0.14 },
    { offsetSec: 0.085, durationSec: 0.12, freqStart: 1568, freqEnd: 2093, type: 'triangle', gain: 0.13 },
  ],
  // 緊張感のある「ピピッ、ピピッ」短パルス
  alert: [
    { offsetSec: 0.0, durationSec: 0.055, freqStart: 1420, freqEnd: 1360, type: 'triangle', gain: 0.15 },
    { offsetSec: 0.075, durationSec: 0.055, freqStart: 1420, freqEnd: 1360, type: 'triangle', gain: 0.15 },
    { offsetSec: 0.21, durationSec: 0.055, freqStart: 1520, freqEnd: 1440, type: 'triangle', gain: 0.15 },
    { offsetSec: 0.285, durationSec: 0.06, freqStart: 1520, freqEnd: 1440, type: 'triangle', gain: 0.14 },
  ],
  // ゆったり下がる「ぷぅ〜…」
  sleepy: [
    { offsetSec: 0.0, durationSec: 0.22, freqStart: 660, freqEnd: 520, type: 'sine', gain: 0.11 },
    { offsetSec: 0.18, durationSec: 0.28, freqStart: 520, freqEnd: 390, type: 'sine', gain: 0.09 },
  ],
  // 明るいミニファンファーレ
  levelUp: [
    { offsetSec: 0.0, durationSec: 0.08, freqStart: 784, freqEnd: 800, type: 'triangle', gain: 0.14 },
    { offsetSec: 0.075, durationSec: 0.08, freqStart: 988, freqEnd: 1000, type: 'triangle', gain: 0.14 },
    { offsetSec: 0.15, durationSec: 0.085, freqStart: 1175, freqEnd: 1190, type: 'triangle', gain: 0.15 },
    { offsetSec: 0.23, durationSec: 0.09, freqStart: 1568, freqEnd: 1580, type: 'sine', gain: 0.16 },
    { offsetSec: 0.315, durationSec: 0.22, freqStart: 1976, freqEnd: 2093, type: 'sine', gain: 0.16 },
  ],
};

/**
 * PHASE 6-BUDDY1: カッチョ専用 Web Audio 感情シンセボイス。
 * 外部音声ファイルゼロ・既存 SoundManager の AudioContext ＆ミュート／音量設定に完全連動する。
 */
export class BuddyAudio {
  private readonly host: BuddyAudioHost;
  private lastPlayMs = -1000;

  constructor(host: BuddyAudioHost) {
    this.host = host;
  }

  public playVoice(kind: BuddyVoiceKind): void {
    if (this.host.isMuted()) return;
    const masterVol = this.host.getMasterVolume();
    if (masterVol <= 0.01) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (kind !== 'levelUp' && nowMs - this.lastPlayMs < 140) {
      return;
    }

    let ctx = this.host.getAudioContext();
    if (!ctx) {
      this.host.unlock(false);
      ctx = this.host.getAudioContext();
    }
    if (!ctx || (ctx.state as string) !== 'running') return;

    this.lastPlayMs = nowMs;

    try {
      const pattern = VOICE_PATTERNS[kind];
      const baseTime = ctx.currentTime + 0.008;

      // 耳障りな高域角を丸めるソフトローパスフィルタ
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(kind === 'alert' ? 3600 : 3000, baseTime);
      filter.Q.setValueAtTime(0.8, baseTime);

      const voiceBus = ctx.createGain();
      voiceBus.gain.setValueAtTime(Math.min(1, masterVol) * 0.85, baseTime);

      filter.connect(voiceBus);
      voiceBus.connect(ctx.destination);

      let maxEndSec = 0;
      for (let i = 0; i < pattern.length; i += 1) {
        const note = pattern[i];
        const startAt = baseTime + note.offsetSec;
        const endAt = startAt + note.durationSec;
        if (note.offsetSec + note.durationSec > maxEndSec) {
          maxEndSec = note.offsetSec + note.durationSec;
        }

        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = note.type;
        osc.frequency.setValueAtTime(note.freqStart, startAt);
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(60, note.freqEnd),
          endAt,
        );

        const peak = note.gain;
        const attackEnd = startAt + Math.min(0.014, note.durationSec * 0.25);
        const releaseStart = Math.max(attackEnd, endAt - Math.min(0.032, note.durationSec * 0.4));
        env.gain.setValueAtTime(0.0001, startAt);
        env.gain.linearRampToValueAtTime(peak, attackEnd);
        env.gain.setValueAtTime(peak * 0.88, releaseStart);
        env.gain.exponentialRampToValueAtTime(0.0001, endAt);

        osc.connect(env);
        env.connect(filter);
        osc.start(startAt);
        osc.stop(endAt + 0.02);
      }

      // 再生完了後に共有バスをクリーン切断
      const cleanupDelayMs = Math.ceil((maxEndSec + 0.12) * 1000);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          try {
            filter.disconnect();
            voiceBus.disconnect();
          } catch {
            // ignore
          }
        }, cleanupDelayMs);
      }
    } catch {
      // Safari/WebKit のオーディオ中断中例外を保護
    }
  }
}
