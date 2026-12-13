import { useEffect } from 'react';
import {
  CAMERA_SENSITIVITY_SPECS,
  QUALITY_PRESET_SPECS,
  type CameraSensitivityPreset,
  type GameSettingsV1,
  type QualityPreset,
} from '../systems/settingsSystem';

export interface SettingsModalProps {
  open: boolean;
  settings: GameSettingsV1;
  currentDpr: number;
  onUpdateSettings: (patch: Partial<Omit<GameSettingsV1, 'version'>>) => void;
  onClose: () => void;
}

const QUALITY_ORDER: readonly QualityPreset[] = ['low', 'standard', 'high'];
const SENSITIVITY_ORDER: readonly CameraSensitivityPreset[] = [
  'low',
  'standard',
  'high',
];

/**
 * PHASE 5-UI1: タイトル画面・ポーズ画面の双方から開ける共通設定モーダル。
 * 設定は既存セーブ（my3dgame.save.v1）とは独立したキー（my3dgame.settings.v1）へ自動保存される。
 */
export function SettingsModal({
  open,
  settings,
  currentDpr,
  onUpdateSettings,
  onClose,
}: SettingsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  const activeQualitySpec = QUALITY_PRESET_SPECS[settings.qualityPreset];

  return (
    <div
      className="ui1-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="設定"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        className="ui1-modal-card ui1-settings-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ui1-modal-header">
          <div>
            <div className="ui1-modal-kicker">SETTINGS</div>
            <h2 className="ui1-modal-title">設定</h2>
          </div>
          <button
            type="button"
            className="ui1-modal-close-btn"
            onClick={onClose}
            aria-label="設定を閉じる"
          >
            ✕
          </button>
        </div>

        <div className="ui1-modal-body">
          {/* 1. 画質プリセット */}
          <section className="ui1-setting-group" aria-label="画質プリセット">
            <div className="ui1-setting-label-row">
              <span className="ui1-setting-label">画質プリセット</span>
              <span className="ui1-setting-value-badge">
                現在 DPR {currentDpr.toFixed(2)}
              </span>
            </div>
            <div className="ui1-segment-row" role="radiogroup" aria-label="画質プリセット">
              {QUALITY_ORDER.map((id) => {
                const spec = QUALITY_PRESET_SPECS[id];
                const active = settings.qualityPreset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`ui1-segment-btn${active ? ' is-active' : ''}`}
                    onClick={() => onUpdateSettings({ qualityPreset: id })}
                  >
                    <span>{spec.labelJa}</span>
                    {id === 'standard' && (
                      <span className="ui1-segment-sub">推奨</span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="ui1-setting-desc">{activeQualitySpec.descriptionJa}</p>
          </section>

          {/* 2. オーディオ設定 */}
          <section className="ui1-setting-group" aria-label="オーディオ設定">
            <div className="ui1-setting-label-row">
              <span className="ui1-setting-label">マスター音量</span>
              <div className="ui1-audio-right-controls">
                <span className="ui1-setting-value-badge">
                  {settings.muted ? 'MUTE' : `${settings.masterVolume}%`}
                </span>
                <button
                  type="button"
                  className={`ui1-mute-toggle-btn${settings.muted ? ' is-muted' : ''}`}
                  aria-pressed={settings.muted}
                  onClick={() => onUpdateSettings({ muted: !settings.muted })}
                >
                  {settings.muted ? '🔇 ミュート中' : '🔊 音声 ON'}
                </button>
              </div>
            </div>
            <div className="ui1-slider-row">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={settings.masterVolume}
                disabled={settings.muted}
                aria-label="マスター音量"
                className="ui1-volume-slider"
                onChange={(e) => {
                  const nextVol = Number(e.target.value);
                  onUpdateSettings({
                    masterVolume: Number.isFinite(nextVol) ? nextVol : 100,
                  });
                }}
              />
            </div>
          </section>

          {/* 3. カメラ感度 */}
          <section className="ui1-setting-group" aria-label="カメラ感度">
            <div className="ui1-setting-label-row">
              <span className="ui1-setting-label">カメラ感度</span>
              <span className="ui1-setting-value-badge">
                {CAMERA_SENSITIVITY_SPECS[settings.cameraSensitivity].labelJa}
              </span>
            </div>
            <div className="ui1-segment-row" role="radiogroup" aria-label="カメラ感度">
              {SENSITIVITY_ORDER.map((id) => {
                const spec = CAMERA_SENSITIVITY_SPECS[id];
                const active = settings.cameraSensitivity === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`ui1-segment-btn${active ? ' is-active' : ''}`}
                    onClick={() => onUpdateSettings({ cameraSensitivity: id })}
                  >
                    <span>{spec.labelJa}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. PHASE 5-KONBINI3b: けいさんモード（お金の計算練習） */}
          <section
            className="ui1-setting-group"
            aria-label="けいさんモード（お金の計算練習）"
          >
            <div className="ui1-setting-label-row">
              <span className="ui1-setting-label">
                🧮 けいさんモード（レジ計算練習）
              </span>
              <span className="ui1-setting-value-badge">
                {settings.paymentPracticeMode ? 'ON' : 'OFF'}
              </span>
            </div>
            <div
              className="ui1-segment-row"
              role="radiogroup"
              aria-label="けいさんモードの切り替え"
            >
              <button
                type="button"
                role="radio"
                aria-checked={!settings.paymentPracticeMode}
                className={`ui1-segment-btn${
                  !settings.paymentPracticeMode ? ' is-active' : ''
                }`}
                onClick={() => onUpdateSettings({ paymentPracticeMode: false })}
              >
                <span>OFF（通常レジ）</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={settings.paymentPracticeMode}
                className={`ui1-segment-btn${
                  settings.paymentPracticeMode ? ' is-active' : ''
                }`}
                onClick={() => onUpdateSettings({ paymentPracticeMode: true })}
              >
                <span>ON（計算＆お金払い）</span>
              </button>
            </div>
            <p className="ui1-setting-desc">
              ONにするとコンビニレジで合計・おつりクイズや硬貨・お札の支払い練習ができ、正解でボーナス還元がもらえます（レジ画面でも切替可）。
            </p>
          </section>
        </div>

        <div className="ui1-modal-footer">
          <span className="ui1-modal-foot-note">
            設定は自動保存されます（セーブ初期化時も維持）
          </span>
          <button
            type="button"
            className="ui1-primary-action-btn"
            onClick={onClose}
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
