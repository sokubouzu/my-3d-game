import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import type { VrStageId } from '../vr/vrTypes';
import type {
  VrStoryKenBurnsPreset,
  VrStorySpeakerId,
} from '../vr/vrCombatTypes';
import {
  buildVrStoryImageUrl,
  getVrStoryMissionDef,
} from '../vr/vrCombatLogic';

export interface VrStoryTheaterProps {
  readonly stageId: VrStageId;
  readonly mode: 'launch' | 'replay';
  readonly lowStimulus: boolean;
  readonly onComplete: (skipped: boolean) => void;
  readonly onCancelToLobby: () => void;
  readonly onPlayStepSe?: () => void;
}

const FONT_FAMILY =
  "'Hiragino Kaku Gothic ProN', 'Yu Gothic UI', 'Noto Sans JP', system-ui, -apple-system, sans-serif";
const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, monospace';

const STORY_THEATER_KEYFRAMES_CSS = `
@keyframes zfStoryKbRight {
  0% { transform: scale(1.02) translate3d(-1.5%, 0%, 0); }
  100% { transform: scale(1.13) translate3d(2.0%, -1.4%, 0); }
}
@keyframes zfStoryKbLeft {
  0% { transform: scale(1.03) translate3d(1.8%, 0.6%, 0); }
  100% { transform: scale(1.14) translate3d(-1.8%, -1.2%, 0); }
}
@keyframes zfStoryKbUp {
  0% { transform: scale(1.04) translate3d(0%, 2.0%, 0); }
  100% { transform: scale(1.15) translate3d(0%, -2.0%, 0); }
}
@keyframes zfStorySubIn {
  0% { opacity: 0; transform: translateY(10px); }
  100% { opacity: 1; transform: translateY(0); }
}
`;

function getKenBurnsAnimationName(preset: VrStoryKenBurnsPreset): string {
  switch (preset) {
    case 'zoom_in_left':
      return 'zfStoryKbLeft';
    case 'pan_up_zoom':
      return 'zfStoryKbUp';
    case 'zoom_in_right':
    default:
      return 'zfStoryKbRight';
  }
}

function getSpeakerStyle(speaker: VrStorySpeakerId): {
  readonly accent: string;
  readonly bg: string;
  readonly border: string;
  readonly text: string;
  readonly icon: string;
} {
  switch (speaker) {
    case 'kaccho':
      return {
        accent: '#fb923c',
        bg: 'linear-gradient(135deg, rgba(67, 20, 7, 0.92), rgba(15, 23, 42, 0.94))',
        border: '2px solid rgba(251, 146, 60, 0.92)',
        text: '#ffedd5',
        icon: '🤖',
      };
    case 'blaze':
      return {
        accent: '#e879f9',
        bg: 'linear-gradient(135deg, rgba(74, 4, 78, 0.92), rgba(15, 23, 42, 0.94))',
        border: '2px solid rgba(232, 121, 249, 0.92)',
        text: '#fae8ff',
        icon: '🔥',
      };
    case 'aria':
    default:
      return {
        accent: '#38f6ff',
        bg: 'linear-gradient(135deg, rgba(6, 36, 60, 0.92), rgba(6, 16, 32, 0.95))',
        border: '2px solid rgba(56, 246, 255, 0.88)',
        text: '#ecfeff',
        icon: '🛰️',
      };
  }
}

/**
 * PR #7: モーションコミック式「ストーリー導入シアター」（3D 負荷 0）。
 * - 16:9 静止画 3 枚（`.jpg` -> `.png` -> ミッション別サイバーグリッド背景フォールバック）
 *   × CSS Ken Burns 演出 × 話者別カラー字幕 × 最終作戦目標まとめカード。
 * - `import.meta.env.BASE_URL` 経由でアセット参照し、約 4.2s 自動進行／タップ即送り／右上 SKIP 完備。
 */
export function VrStoryTheater(props: VrStoryTheaterProps): ReactElement | null {
  const {
    stageId,
    mode,
    lowStimulus,
    onComplete,
    onCancelToLobby,
    onPlayStepSe,
  } = props;

  const mission = getVrStoryMissionDef(stageId);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [imgStage, setImgStage] = useState<'jpg' | 'png' | 'fallback'>('jpg');
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completedRef = useRef<boolean>(false);

  const isBriefStep = stepIndex >= 3;
  const activePanel = mission && !isBriefStep ? mission.panels[stepIndex] : null;

  const clearAutoTimer = useCallback(() => {
    if (autoTimerRef.current !== null) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  // ステージ切替時のリセット
  useEffect(() => {
    completedRef.current = false;
    setStepIndex(0);
    setImgStage('jpg');
  }, [stageId, mode]);

  // コマ切替時に画像拡張子試行を .jpg から再スタート
  useEffect(() => {
    setImgStage('jpg');
  }, [stepIndex, stageId]);

  const handleFinish = useCallback(
    (skipped: boolean) => {
      if (completedRef.current) return;
      completedRef.current = true;
      clearAutoTimer();
      onPlayStepSe?.();
      onComplete(skipped);
    },
    [clearAutoTimer, onComplete, onPlayStepSe],
  );

  const handleAdvance = useCallback(() => {
    clearAutoTimer();
    if (stepIndex < 3) {
      onPlayStepSe?.();
      setStepIndex((prev) => Math.min(3, prev + 1));
    }
  }, [clearAutoTimer, onPlayStepSe, stepIndex]);

  // 各コマ 4.2 秒で自動進行（作戦目標まとめカードでは停止してユーザーの開始操作を待つ）
  useEffect(() => {
    clearAutoTimer();
    if (!mission || isBriefStep || !activePanel) {
      return undefined;
    }
    const ms = Math.max(1200, Math.round(activePanel.durationSec * 1000));
    autoTimerRef.current = setTimeout(() => {
      autoTimerRef.current = null;
      setStepIndex((prev) => (prev < 3 ? prev + 1 : prev));
    }, ms);
    return () => {
      clearAutoTimer();
    };
  }, [mission, isBriefStep, activePanel, clearAutoTimer]);

  // Escape キーで安全スキップ／ロビー復帰
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        if (mode === 'replay') {
          clearAutoTimer();
          onPlayStepSe?.();
          onCancelToLobby();
        } else {
          handleFinish(true);
        }
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (isBriefStep) {
          handleFinish(false);
        } else {
          handleAdvance();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    mode,
    isBriefStep,
    clearAutoTimer,
    onCancelToLobby,
    onPlayStepSe,
    handleFinish,
    handleAdvance,
  ]);

  if (!mission) {
    return null;
  }

  const stopPointer = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
  };
  const stopTouch = (e: ReactTouchEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  const baseUrl = import.meta.env.BASE_URL ?? './';
  const imageUrl =
    activePanel && imgStage !== 'fallback'
      ? buildVrStoryImageUrl(baseUrl, activePanel.imageBasename, imgStage)
      : null;
  const speakerStyle = activePanel
    ? getSpeakerStyle(activePanel.speaker)
    : getSpeakerStyle('aria');

  const handleImageError = () => {
    setImgStage((prev) => (prev === 'jpg' ? 'png' : 'fallback'));
  };

  const progressLabel = isBriefStep ? 'MISSION BRIEF' : `${stepIndex + 1} / 3`;
  const skipLabel =
    mode === 'replay' ? 'SKIP ⏭（ロビーへ戻る）' : 'SKIP ⏭（すぐダイブ）';

  const stageBgStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    background: mission.fallbackGradientCss,
    overflow: 'hidden',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${mission.missionTitleJa} ストーリー`}
      onPointerDown={stopPointer}
      onTouchStart={stopTouch}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'max(14px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))',
        background:
          'radial-gradient(circle at 50% 45%, rgba(8, 24, 48, 0.96), rgba(2, 6, 16, 0.99))',
        fontFamily: FONT_FAMILY,
        color: '#f8fafc',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        boxSizing: 'border-box',
      }}
    >
      <style>{STORY_THEATER_KEYFRAMES_CSS}</style>

      {/* 上部バー: 進行インジケータ ＋ 右上 SKIP ボタン */}
      <div
        style={{
          width: 'min(1040px, 96vw)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '10px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: '11.5px',
              fontWeight: 900,
              letterSpacing: '0.1em',
              padding: '4px 10px',
              borderRadius: '999px',
              background: 'rgba(15, 23, 42, 0.85)',
              border: `1.5px solid ${mission.accentColor}`,
              color: mission.accentColor,
            }}
          >
            {mission.sectorCode}
          </span>
          <span
            style={{
              fontSize: '14.5px',
              fontWeight: 900,
              color: '#f0f9ff',
            }}
          >
            {mission.missionTitleJa}
          </span>
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: '12px',
              fontWeight: 900,
              padding: '3px 10px',
              borderRadius: '999px',
              background: 'rgba(2, 132, 199, 0.28)',
              border: '1px solid rgba(125, 211, 252, 0.55)',
              color: '#e0f2fe',
            }}
          >
            {progressLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={() =>
            mode === 'replay' ? onCancelToLobby() : handleFinish(true)
          }
          style={{
            minHeight: '42px',
            padding: '8px 16px',
            borderRadius: '12px',
            border: '1.5px solid rgba(251, 191, 36, 0.82)',
            background:
              'linear-gradient(135deg, rgba(120, 53, 15, 0.88), rgba(15, 23, 42, 0.92))',
            color: '#fef3c7',
            fontWeight: 900,
            fontSize: '13px',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            boxShadow: '0 6px 20px rgba(0, 0, 0, 0.45)',
          }}
        >
          {skipLabel}
        </button>
      </div>

      {/* メイン 16:9 シアターフレーム */}
      <div
        onClick={isBriefStep ? undefined : handleAdvance}
        role={isBriefStep ? undefined : 'button'}
        tabIndex={isBriefStep ? undefined : 0}
        aria-label={isBriefStep ? undefined : 'タップして次のコマへ'}
        style={{
          position: 'relative',
          width: 'min(1040px, 96vw)',
          aspectRatio: '16 / 9',
          maxHeight: 'calc(100vh - 110px)',
          borderRadius: '20px',
          overflow: 'hidden',
          border: `2px solid ${mission.accentColor}`,
          boxShadow: `0 22px 60px rgba(0, 0, 0, 0.72), 0 0 32px ${mission.accentColor}38`,
          background: '#020617',
          cursor: isBriefStep ? 'default' : 'pointer',
        }}
      >
        {/* サイバーグリッド背景（常設：未配置/失敗時のフォールバック兼用） */}
        <div style={stageBgStyle} aria-hidden="true">
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `linear-gradient(${mission.accentColor}1c 1px, transparent 1px), linear-gradient(90deg, ${mission.accentColor}1c 1px, transparent 1px)`,
              backgroundSize: '44px 44px',
              opacity: imgStage === 'fallback' || isBriefStep ? 0.68 : 0.25,
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'radial-gradient(circle at 50% 42%, transparent 25%, rgba(2, 6, 20, 0.78) 100%)',
            }}
          />
        </div>

        {/* 16:9 静止画＋Ken Burns ズーム＆パン */}
        {!isBriefStep && activePanel && imageUrl && (
          <img
            key={`${mission.stageId}-${activePanel.panelIndex}-${imgStage}`}
            src={imageUrl}
            alt={`${mission.missionTitleJa} コマ ${activePanel.panelIndex + 1}`}
            onError={handleImageError}
            draggable={false}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transformOrigin: 'center center',
              animation: lowStimulus
                ? 'none'
                : `${getKenBurnsAnimationName(activePanel.kenBurns)} 4.8s ease-out forwards`,
            }}
          />
        )}

        {/* フォールバック時のサイバー装飾バッジ（画像未配置でも世界観を損なわない） */}
        {!isBriefStep && activePanel && imgStage === 'fallback' && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '28%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '8px',
              textAlign: 'center',
              opacity: 0.88,
            }}
          >
            <div
              style={{
                fontFamily: MONO_FONT,
                fontSize: '13px',
                fontWeight: 900,
                letterSpacing: '0.24em',
                color: mission.accentColor,
              }}
            >
              NEURAL ARCHIVE // {activePanel.imageBasename.toUpperCase()}
            </div>
            <div
              style={{
                fontSize: 'clamp(22px, 3.6vw, 38px)',
                fontWeight: 900,
                color: '#f8fafc',
                letterSpacing: '0.06em',
                textShadow: `0 0 24px ${mission.accentColor}88`,
              }}
            >
              {mission.missionTitleJa}
            </div>
          </div>
        )}

        {/* スキャンライン薄枠オーバーレイ */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 4px)',
            boxShadow: 'inset 0 0 60px rgba(0, 8, 24, 0.72)',
          }}
        />

        {/* コマ 1〜3: 下部字幕ボックス */}
        {!isBriefStep && activePanel && (
          <div
            key={`sub-${mission.stageId}-${activePanel.panelIndex}`}
            style={{
              position: 'absolute',
              left: '16px',
              right: '16px',
              bottom: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              padding: '14px 18px',
              borderRadius: '16px',
              background: speakerStyle.bg,
              border: speakerStyle.border,
              boxShadow: `0 12px 32px rgba(0, 0, 0, 0.65), 0 0 22px ${speakerStyle.accent}36`,
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              animation: lowStimulus ? 'none' : 'zfStorySubIn 0.24s ease-out',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '3px 12px',
                  borderRadius: '999px',
                  background: `${speakerStyle.accent}28`,
                  border: `1.5px solid ${speakerStyle.accent}`,
                  color: speakerStyle.accent,
                  fontFamily: MONO_FONT,
                  fontSize: '12.5px',
                  fontWeight: 900,
                  letterSpacing: '0.08em',
                }}
              >
                <span aria-hidden="true">{speakerStyle.icon}</span>
                {activePanel.speakerLabelJa}
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleAdvance();
                }}
                style={{
                  minHeight: '36px',
                  padding: '6px 14px',
                  borderRadius: '10px',
                  border: `1px solid ${speakerStyle.accent}99`,
                  background: 'rgba(15, 23, 42, 0.85)',
                  color: '#f8fafc',
                  fontWeight: 900,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                ▶ 次へ
              </button>
            </div>

            <div
              style={{
                fontSize: 'clamp(15px, 2.2vw, 20px)',
                fontWeight: 800,
                lineHeight: 1.5,
                color: speakerStyle.text,
              }}
            >
              「{activePanel.textJa}」
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11px',
                color: '#94a3b8',
                fontFamily: MONO_FONT,
              }}
            >
              {[0, 1, 2, 3].map((dotIdx) => (
                <span
                  key={dotIdx}
                  style={{
                    width: dotIdx === stepIndex ? '26px' : '8px',
                    height: '5px',
                    borderRadius: '999px',
                    background:
                      dotIdx === stepIndex
                        ? mission.accentColor
                        : dotIdx < stepIndex
                          ? `${mission.accentColor}88`
                          : 'rgba(148, 163, 184, 0.35)',
                    transition: 'width 0.2s ease',
                  }}
                />
              ))}
              <span style={{ marginLeft: '6px' }}>タップで即コマ送り</span>
            </div>
          </div>
        )}

        {/* 最終ステップ: 作戦目標まとめカード */}
        {isBriefStep && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
              background:
                'linear-gradient(155deg, rgba(4, 14, 30, 0.86), rgba(8, 22, 46, 0.94))',
            }}
          >
            <div
              style={{
                width: 'min(680px, 94%)',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                padding: '22px 26px',
                borderRadius: '18px',
                background:
                  'linear-gradient(160deg, rgba(9, 25, 48, 0.96), rgba(4, 12, 26, 0.98))',
                border: `2px solid ${mission.accentColor}`,
                boxShadow: `0 18px 48px rgba(0, 0, 0, 0.65), 0 0 28px ${mission.accentColor}44`,
                animation: lowStimulus ? 'none' : 'zfStorySubIn 0.24s ease-out',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                }}
              >
                <span
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: '12px',
                    fontWeight: 900,
                    letterSpacing: '0.14em',
                    color: mission.accentColor,
                  }}
                >
                  MISSION BRIEF // {mission.sectorCode}
                </span>
                <span
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 800,
                    color: '#cbd5e1',
                  }}
                >
                  作戦目標
                </span>
              </div>

              <h2
                style={{
                  margin: 0,
                  fontSize: 'clamp(19px, 2.8vw, 25px)',
                  fontWeight: 900,
                  color: '#f8fafc',
                }}
              >
                {mission.missionTitleJa}
              </h2>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '9px',
                }}
              >
                {mission.briefObjectivesJa.map((obj, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '10px 14px',
                      borderRadius: '12px',
                      background: 'rgba(15, 34, 62, 0.85)',
                      border: `1.5px solid ${mission.accentColor}66`,
                      fontSize: 'clamp(13.5px, 1.9vw, 16px)',
                      fontWeight: 800,
                      color: '#f0f9ff',
                      lineHeight: 1.42,
                    }}
                  >
                    {obj}
                  </div>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: '10px',
                  marginTop: '4px',
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onPlayStepSe?.();
                    setStepIndex(0);
                  }}
                  style={{
                    minHeight: '48px',
                    padding: '10px 16px',
                    borderRadius: '13px',
                    border: '1px solid rgba(148, 163, 184, 0.55)',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#e2e8f0',
                    fontWeight: 800,
                    fontSize: '13.5px',
                    cursor: 'pointer',
                  }}
                >
                  ↺ 最初から見返す
                </button>

                <button
                  type="button"
                  onClick={() =>
                    mode === 'replay' ? onCancelToLobby() : handleFinish(false)
                  }
                  style={{
                    minHeight: '50px',
                    padding: '12px 24px',
                    borderRadius: '14px',
                    border: '2px solid #ecfeff',
                    background:
                      mode === 'replay'
                        ? 'linear-gradient(135deg, #0ea5e9, #06b6d4)'
                        : `linear-gradient(135deg, ${mission.accentColor}, #0ea5e9)`,
                    color: '#031222',
                    fontWeight: 900,
                    fontSize: '15.5px',
                    cursor: 'pointer',
                    boxShadow: `0 0 26px ${mission.accentColor}66`,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {mode === 'replay'
                    ? '↩ ロビーへ戻る'
                    : '⚡ LINK START // ダイブ開始'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
