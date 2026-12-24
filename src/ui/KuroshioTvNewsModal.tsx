import {
  buildKuroshioTvProgram,
  clampKuroshioTvSceneIndex,
  type KuroshioTvVisualKind,
} from '../gameplay/kuroshioWorldReactionLogic';
import type { KuroshioStage } from '../gameplay/kuroshioMysteryLogic';

export interface KuroshioTvNewsModalProps {
  open: boolean;
  stage: KuroshioStage;
  sceneIndex: number;
  onStepScene: (delta: -1 | 1) => void;
  onSelectScene: (index: number) => void;
  onOpenNewspaper: () => void;
  onCycleAmbientChannel: () => void;
  onClose: () => void;
}

function TvStageVisual({ kind }: { kind: KuroshioTvVisualKind }) {
  if (kind === 'cove_report') {
    return (
      <svg className="kuroshio-tv-svg" viewBox="0 0 640 280" aria-hidden="true">
        <defs>
          <linearGradient id="tvCoveSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0ea5e9" />
            <stop offset="65%" stopColor="#7dd3fc" />
            <stop offset="100%" stopColor="#fef3c7" />
          </linearGradient>
          <linearGradient id="tvCoveSea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#0c4a6e" />
          </linearGradient>
        </defs>
        <rect width="640" height="280" fill="url(#tvCoveSky)" />
        <circle cx="520" cy="68" r="30" fill="#fef08a" opacity="0.92" />
        <path d="M0 170 Q130 95 270 155 T640 140 L640 280 L0 280 Z" fill="#1e3a5f" opacity="0.35" />
        <rect y="176" width="640" height="104" fill="url(#tvCoveSea)" />
        <path d="M0 198 Q80 190 160 198 T320 198 T480 198 T640 198" stroke="#e0f2fe" strokeWidth="3" fill="none" opacity="0.55" />
        <path d="M360 176 L430 84 L550 84 L620 176 Z" fill="#57534e" />
        <rect x="448" y="106" width="84" height="70" rx="8" fill="#1c1917" stroke="#facc15" strokeWidth="4" />
        <circle cx="490" cy="142" r="22" fill="#0ea5e9" stroke="#fde047" strokeWidth="3" />
        <polygon points="490,122 498,142 490,162 482,142" fill="#fef08a" />
        <circle cx="136" cy="186" r="14" fill="#ef4444" stroke="#fef2f2" strokeWidth="3" />
        <circle cx="212" cy="204" r="11" fill="#ef4444" stroke="#fef2f2" strokeWidth="2.5" />
        <rect x="74" y="114" width="22" height="54" rx="4" fill="#f8fafc" />
        <rect x="74" y="114" width="22" height="16" fill="#dc2626" />
        <polygon points="71,114 85,96 99,114" fill="#dc2626" />
        <g transform="translate(260, 146)">
          <circle cx="0" cy="-24" r="14" fill="#fde68a" />
          <rect x="-14" y="-8" width="28" height="44" rx="8" fill="#0284c7" />
          <line x1="12" y1="6" x2="34" y2="-10" stroke="#1e293b" strokeWidth="5" strokeLinecap="round" />
          <circle cx="36" cy="-12" r="7" fill="#dc2626" />
        </g>
      </svg>
    );
  }
  if (kind === 'museum') {
    return (
      <svg className="kuroshio-tv-svg" viewBox="0 0 640 280" aria-hidden="true">
        <defs>
          <linearGradient id="tvMuseumBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="55%" stopColor="#334155" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
        </defs>
        <rect width="640" height="280" fill="url(#tvMuseumBg)" />
        {[80, 180, 460, 560].map((x) => (
          <rect key={x} x={x - 16} y="24" width="32" height="256" fill="#cbd5e1" opacity="0.2" />
        ))}
        <rect x="220" y="34" width="200" height="118" rx="10" fill="#0c4a6e" stroke="#facc15" strokeWidth="5" />
        <path d="M250 120 Q320 70 390 120" stroke="#fde68a" strokeWidth="4" fill="none" />
        <polygon points="320,56 320,104 356,94" fill="#fef3c7" opacity="0.9" />
        <polygon points="316,64 316,104 286,96" fill="#e0f2fe" opacity="0.8" />
        <rect x="268" y="114" width="104" height="16" rx="4" fill="#92400e" />
        <g transform="translate(152, 168)">
          <circle cx="0" cy="-26" r="20" fill="#fde68a" />
          <path d="M-20 -30 Q0 -52 20 -30" fill="#cbd5e1" />
          <rect x="-26" y="-4" width="52" height="72" rx="10" fill="#475569" />
          <polygon points="0,-4 -10,20 0,34 10,20" fill="#f8fafc" />
          <polygon points="0,4 -4,26 0,38 4,26" fill="#dc2626" />
        </g>
        <g transform="translate(490, 162)">
          <rect x="-54" y="-10" width="108" height="76" rx="8" fill="#fef3c7" stroke="#ca8a04" strokeWidth="5" />
          <circle cx="0" cy="28" r="22" fill="#0284c7" stroke="#eab308" strokeWidth="4" />
          <polygon points="0,10 8,28 0,46 -8,28" fill="#fef08a" />
        </g>
      </svg>
    );
  }
  if (kind === 'celebration') {
    return (
      <svg className="kuroshio-tv-svg" viewBox="0 0 640 280" aria-hidden="true">
        <defs>
          <linearGradient id="tvCelebBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7f1d1d" />
            <stop offset="50%" stopColor="#1e3a8a" />
            <stop offset="100%" stopColor="#312e81" />
          </linearGradient>
        </defs>
        <rect width="640" height="280" fill="url(#tvCelebBg)" />
        <g opacity="0.22">
          <polygon points="320,140 0,0 110,0" fill="#facc15" />
          <polygon points="320,140 260,0 380,0" fill="#fef08a" />
          <polygon points="320,140 530,0 640,0" fill="#38bdf8" />
        </g>
        {[
          [90, 62, '#fde047'],
          [190, 40, '#fb7185'],
          [460, 48, '#38bdf8'],
          [556, 74, '#fde047'],
          [130, 128, '#34d399'],
          [510, 134, '#fbbf24'],
        ].map(([cx, cy, col], i) => (
          <circle key={i} cx={Number(cx)} cy={Number(cy)} r={i % 2 === 0 ? 7 : 5} fill={String(col)} />
        ))}
        <circle cx="320" cy="116" r="64" fill="#0c4a6e" stroke="#facc15" strokeWidth="8" />
        <circle cx="320" cy="116" r="48" fill="#0284c7" stroke="#fef08a" strokeWidth="3" />
        <polygon points="320,66 334,116 320,166 306,116" fill="#fef08a" />
        <polygon points="274,116 320,104 366,116 320,128" fill="#e0f2fe" />
        <rect x="190" y="192" width="260" height="44" rx="22" fill="#facc15" />
        <text x="320" y="221" textAnchor="middle" fill="#7f1d1d" fontWeight="bold" fontSize="22">
          ¥40,000 ＆ 蒼海の羅針盤！
        </text>
      </svg>
    );
  }
  if (kind === 'city_rumor') {
    return (
      <svg className="kuroshio-tv-svg" viewBox="0 0 640 280" aria-hidden="true">
        <defs>
          <linearGradient id="tvRumorSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e1b4b" />
            <stop offset="60%" stopColor="#312e81" />
            <stop offset="100%" stopColor="#7c2d12" />
          </linearGradient>
        </defs>
        <rect width="640" height="280" fill="url(#tvRumorSky)" />
        <circle cx="140" cy="70" r="24" fill="#fef3c7" opacity="0.9" />
        {[260, 340, 420, 520, 580].map((sx, i) => (
          <circle key={sx} cx={sx} cy={38 + (i % 3) * 26} r="2.5" fill="#fef9c3" />
        ))}
        <rect y="182" width="640" height="98" fill="#0f172a" />
        <path d="M180 182 Q320 96 470 182 Z" fill="#1e293b" />
        <rect x="318" y="102" width="16" height="42" fill="#f8fafc" />
        <polygon points="314,102 326,86 338,102" fill="#dc2626" />
        <polygon points="334,112 560,72 560,136" fill="#fef08a" opacity="0.2" />
        <g transform="translate(152, 168)" opacity="0.72">
          <path d="M-38 0 L38 0 L28 18 L-28 18 Z" fill="#78350f" />
          <rect x="-2" y="-52" width="4" height="52" fill="#fde68a" />
          <polygon points="2,-48 34,-28 2,-10" fill="#fef3c7" />
        </g>
        <text x="488" y="146" textAnchor="middle" fill="#fde047" fontWeight="bold" fontSize="54">
          ？
        </text>
      </svg>
    );
  }
  // Default: studio
  return (
    <svg className="kuroshio-tv-svg" viewBox="0 0 640 280" aria-hidden="true">
      <defs>
        <linearGradient id="tvStudioBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="52%" stopColor="#1e3a8a" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      <rect width="640" height="280" fill="url(#tvStudioBg)" />
      <rect x="32" y="28" width="380" height="148" rx="10" fill="#082f49" stroke="#38bdf8" strokeWidth="4" />
      <circle cx="140" cy="102" r="44" fill="none" stroke="#38bdf8" strokeWidth="2.5" opacity="0.65" />
      <circle cx="140" cy="102" r="26" fill="none" stroke="#facc15" strokeWidth="2.5" opacity="0.75" />
      <path d="M90 130 L170 74 L240 112 L340 60" stroke="#fde047" strokeWidth="3.5" fill="none" />
      <text x="292" y="114" textAnchor="middle" fill="#e0f2fe" fontWeight="bold" fontSize="22">
        BAYSIDE
      </text>
      <text x="292" y="138" textAnchor="middle" fill="#fde047" fontWeight="bold" fontSize="14">
        EVENING NEWS
      </text>
      <g transform="translate(510, 152)">
        <circle cx="0" cy="-34" r="24" fill="#fde68a" />
        <path d="M-24 -38 Q0 -66 24 -38 L26 -14 L18 -14 L16 -32 Q0 -44 -16 -32 L-18 -14 L-26 -14 Z" fill="#1e293b" />
        <rect x="-32" y="-8" width="64" height="80" rx="14" fill="#1d4ed8" />
        <polygon points="0,-8 -12,18 0,34 12,18" fill="#ffffff" />
      </g>
      <rect x="372" y="206" width="268" height="74" rx="8" fill="#0f172a" stroke="#38bdf8" strokeWidth="3" />
    </svg>
  );
}

/**
 * PHASE 6-ISLAND3d: 自宅テレビ『ベイサイド・イブニングニュース』モーダル。
 * - 未クリア時: 地域ニュース＋黒潮号の噂（2カット・島へ行く動機づけ）
 * - クリア後: 緊急特別番組（4カット構成・号外連携・いつでも再視聴可能）
 */
export function KuroshioTvNewsModal({
  open,
  stage,
  sceneIndex,
  onStepScene,
  onSelectScene,
  onOpenNewspaper,
  onCycleAmbientChannel,
  onClose,
}: KuroshioTvNewsModalProps) {
  if (!open) return null;

  const program = buildKuroshioTvProgram(stage);
  const safeIndex = clampKuroshioTvSceneIndex(sceneIndex, program.scenes.length);
  const scene = program.scenes[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex >= program.scenes.length - 1;
  const isSpecial = program.mode === 'special';

  return (
    <div
      className="kuroshio-modal-backdrop is-tv-news"
      role="dialog"
      aria-modal="true"
      aria-label={program.programTitle}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className={`kuroshio-tv-shell${isSpecial ? ' is-special' : ''}`}>
        <div className="kuroshio-tv-screen">
          {/* 番組ステージグラフィック */}
          <div className="kuroshio-tv-stage">
            <TvStageVisual kind={scene.visualKind} />

            {/* 上部放送オーバーレイ */}
            <div className="kuroshio-tv-top-bar">
              <div className="kuroshio-tv-channel-pill">
                <span className="kuroshio-tv-channel-tag">{program.channelLabel}</span>
                <span className="kuroshio-tv-location">{scene.locationTag}</span>
              </div>
              <div className="kuroshio-tv-live-group">
                <span className="kuroshio-tv-cut-pill">{scene.cutLabel}</span>
                <span className={`kuroshio-tv-live-badge${isSpecial ? ' is-special' : ''}`}>
                  ● {program.badgeLabel}
                </span>
              </div>
            </div>

            {/* 番組タイトル帯 */}
            <div className="kuroshio-tv-program-strip">
              <span className="kuroshio-tv-corner-badge">{scene.cornerBadge}</span>
              <span className="kuroshio-tv-program-title">{program.programTitle}</span>
            </div>

            {/* 下部ニュース見出し帯＆台詞 */}
            <div className="kuroshio-tv-lower-third">
              <div className="kuroshio-tv-speaker">{scene.speakerLabel}</div>
              <h2 className="kuroshio-tv-headline">{scene.headline}</h2>
              <p className="kuroshio-tv-body">{scene.bodyText}</p>
            </div>
          </div>

          {/* 流れるサブテロップ */}
          <div className="kuroshio-tv-ticker" aria-hidden="true">
            <span className="kuroshio-tv-ticker-label">
              {isSpecial ? '特別速報' : 'ニュース'}
            </span>
            <div className="kuroshio-tv-ticker-viewport">
              <span className="kuroshio-tv-ticker-track">
                {scene.subTelop}
                {scene.subTelop}
              </span>
            </div>
          </div>
        </div>

        {/* テレビ下部ベゼル＆操作パネル */}
        <div className="kuroshio-tv-bezel-footer">
          <div className="kuroshio-tv-dots" role="tablist" aria-label="ばんぐみ シーン">
            {program.scenes.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={idx === safeIndex}
                aria-label={`${idx + 1} ばんめ の シーン`}
                className={`kuroshio-tv-dot${idx === safeIndex ? ' is-active' : ''}`}
                onClick={() => onSelectScene(idx)}
              />
            ))}
          </div>

          <div className="kuroshio-tv-actions">
            <button
              type="button"
              className="kuroshio-tv-btn"
              disabled={isFirst}
              onClick={() => onStepScene(-1)}
            >
              ◀ まえへ
            </button>
            <button
              type="button"
              className="kuroshio-tv-btn is-primary"
              disabled={isLast}
              onClick={() => onStepScene(1)}
            >
              つぎの シーンへ ▶
            </button>
            {program.canOpenNewspaper && (
              <button
                type="button"
                className="kuroshio-tv-btn is-gold"
                onClick={onOpenNewspaper}
              >
                📰 しんぶん ごうがい を みる
              </button>
            )}
            <button
              type="button"
              className="kuroshio-tv-btn is-subtle"
              onClick={onCycleAmbientChannel}
            >
              🔀 3D画面切替
            </button>
            <button
              type="button"
              className="kuroshio-tv-btn is-close"
              onClick={onClose}
            >
              📺 テレビを けす
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
