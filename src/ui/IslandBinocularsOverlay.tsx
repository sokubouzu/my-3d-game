import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { IslandKuroshioBinocularLockSnapshot } from '../engine/scene';
import type {
  BinocularDetectedLandmark,
  BinocularZoomLevel,
} from '../gameplay/islandBinocularsLogic';

export interface IslandBinocularsOverlayProps {
  active: boolean;
  zoom: BinocularZoomLevel;
  headingDeg: number;
  cardinal: string;
  landmark: BinocularDetectedLandmark | null;
  kuroshioLock?: IslandKuroshioBinocularLockSnapshot | null;
  onSetZoom: (zoom: BinocularZoomLevel) => void;
  onPan: (deltaYawRad: number, deltaPitchRad: number) => void;
  onExit: () => void;
}

const ZOOM_LEVELS: readonly BinocularZoomLevel[] = [1, 2, 4];

/**
 * PHASE 6-ISLAND1b / 6-ISLAND3a: しおかぜ灯台「観光用そうがんきょう」軽量 2 眼オーバーレイ。
 * - SVG 双眼マスク＋控えめな照準＋方位表示＋1x/2x/4x ズーム＋ドラッグ/矢印/十字ボタン操作。
 * - 第2幕では沖合暗号プレートの 4x 黄金収束ロックオンリングと解読ガイドを表示。
 */
export function IslandBinocularsOverlay({
  active,
  zoom,
  headingDeg,
  cardinal,
  landmark,
  kuroshioLock,
  onSetZoom,
  onPan,
  onExit,
}: IslandBinocularsOverlayProps) {
  const dragRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
  } | null>(null);
  const holdDirRef = useRef<{ yaw: number; pitch: number }>({ yaw: 0, pitch: 0 });
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  const stopHoldLoop = useCallback(() => {
    holdDirRef.current.yaw = 0;
    holdDirRef.current.pitch = 0;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startHoldPan = useCallback(
    (yawSign: number, pitchSign: number) => {
      holdDirRef.current.yaw = yawSign;
      holdDirRef.current.pitch = pitchSign;
      if (rafRef.current !== null) return;
      lastTsRef.current = performance.now();
      const tick = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.008, (now - lastTsRef.current) / 1000));
        lastTsRef.current = now;
        const dir = holdDirRef.current;
        if (dir.yaw === 0 && dir.pitch === 0) {
          rafRef.current = null;
          return;
        }
        onPan(dir.yaw * 1.15 * dt, dir.pitch * 0.85 * dt);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [onPan],
  );

  // 矢印キー連続パン（Escape は App.tsx で一括管理）
  useEffect(() => {
    if (!active) {
      stopHoldLoop();
      return;
    }
    const pressed = new Set<string>();
    const syncDir = () => {
      const yaw =
        (pressed.has('ArrowLeft') ? 1 : 0) + (pressed.has('ArrowRight') ? -1 : 0);
      const pitch =
        (pressed.has('ArrowUp') ? 1 : 0) + (pressed.has('ArrowDown') ? -1 : 0);
      if (yaw === 0 && pitch === 0) {
        stopHoldLoop();
      } else {
        startHoldPan(yaw, pitch);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown'
      ) {
        e.preventDefault();
        pressed.add(e.code);
        syncDir();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (pressed.delete(e.code)) {
        syncDir();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      stopHoldLoop();
    };
  }, [active, startHoldPan, stopHoldLoop]);

  const handleDragDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = {
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    onPan(dx * 0.0042, dy * 0.0036);
  };

  const handleDragUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  if (!active) return null;

  return (
    <div
      className="island-binoculars-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="しおかぜ とうだい そうがんきょう"
    >
      {/* タッチドラッグ操作レイヤー */}
      <div
        className="island-binoculars-drag-zone"
        onPointerDown={handleDragDown}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragUp}
        onPointerCancel={handleDragUp}
        onLostPointerCapture={handleDragUp}
      />

      {/* 軽量 2 眼 SVG レンズマスク＋控えめな照準目盛り */}
      <svg
        className="island-binoculars-mask"
        viewBox="0 0 1000 600"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <mask id="island-bino-cutout">
            <rect x="0" y="0" width="1000" height="600" fill="white" />
            <circle cx="365" cy="300" r="245" fill="black" />
            <circle cx="635" cy="300" r="245" fill="black" />
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="1000"
          height="600"
          fill="rgba(5, 10, 18, 0.94)"
          mask="url(#island-bino-cutout)"
        />
        {/* 控えめなレンズ縁リングと中央照準 */}
        <circle
          cx="365"
          cy="300"
          r="245"
          fill="none"
          stroke="rgba(186, 230, 253, 0.28)"
          strokeWidth="3"
        />
        <circle
          cx="635"
          cy="300"
          r="245"
          fill="none"
          stroke="rgba(186, 230, 253, 0.28)"
          strokeWidth="3"
        />
        <line x1="470" y1="300" x2="490" y2="300" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
        <line x1="510" y1="300" x2="530" y2="300" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
        <line x1="500" y1="270" x2="500" y2="290" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
        <line x1="500" y1="310" x2="500" y2="330" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
        <circle cx="500" cy="300" r="3" fill="rgba(250, 204, 21, 0.85)" />
        {kuroshioLock && kuroshioLock.mode === 'locking' && (
          <g>
            {/* 収束する外リング */}
            <circle
              cx="500"
              cy="300"
              r={Math.round(78 - kuroshioLock.progress01 * 40)}
              fill="none"
              stroke="rgba(253, 224, 71, 0.45)"
              strokeWidth="2.5"
            />
            {/* 黄金ロックオン進捗アーク */}
            <circle
              cx="500"
              cy="300"
              r="38"
              fill="none"
              stroke="rgba(250, 204, 21, 0.96)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 38}
              strokeDashoffset={
                2 * Math.PI * 38 * (1 - Math.max(0, Math.min(1, kuroshioLock.progress01)))
              }
              transform="rotate(-90 500 300)"
            />
          </g>
        )}
        {kuroshioLock && kuroshioLock.mode === 'need_zoom' && (
          <circle
            cx="500"
            cy="300"
            r="52"
            fill="none"
            stroke="rgba(56, 189, 248, 0.72)"
            strokeWidth="2.5"
            strokeDasharray="8 6"
          />
        )}
      </svg>

      {/* 上部バー：方位表示・ズーム切替・もどる */}
      <div className="island-binoculars-top-bar">
        <div className="island-binoculars-compass">
          <span aria-hidden="true">🧭</span>
          <span>
            {cardinal} {headingDeg}°
          </span>
        </div>

        <div className="island-binoculars-zoom-group" role="group" aria-label="ズーム切替">
          {ZOOM_LEVELS.map((z) => (
            <button
              key={z}
              type="button"
              className={`island-binoculars-zoom-btn${zoom === z ? ' is-active' : ''}`}
              onClick={() => onSetZoom(z)}
              aria-pressed={zoom === z}
            >
              {z}x
            </button>
          ))}
        </div>

        <button
          type="button"
          className="island-binoculars-exit-btn"
          onClick={onExit}
        >
          もどる
        </button>
      </div>

      {/* 中央下：黒潮号暗号プレート解読ガイド（優先）またはランドマーク自動発見ラベル */}
      {kuroshioLock && kuroshioLock.mode !== 'none' ? (
        <div
          className={`island-binoculars-landmark island-bino-lock-card is-mode-${kuroshioLock.mode}`}
          role="status"
          aria-live="polite"
        >
          <div className="island-bino-lock-badge">{kuroshioLock.badgeLabel}</div>
          <div className="island-binoculars-landmark-label">{kuroshioLock.message}</div>
          {kuroshioLock.subMessage && (
            <div className="island-binoculars-landmark-sub">{kuroshioLock.subMessage}</div>
          )}
          {kuroshioLock.mode === 'locking' && (
            <div className="island-bino-lock-bar-track" aria-hidden="true">
              <div
                className="island-bino-lock-bar-fill"
                style={{ width: `${Math.round(kuroshioLock.progress01 * 100)}%` }}
              />
            </div>
          )}
        </div>
      ) : (
        landmark && (
          <div className="island-binoculars-landmark" role="status" aria-live="polite">
            <div className="island-binoculars-landmark-label">{landmark.label}</div>
            <div className="island-binoculars-landmark-sub">{landmark.subtitle}</div>
          </div>
        )
      )}

      {/* 右下：iPad タッチ向け十字パンボタン */}
      <div className="island-binoculars-dpad" aria-label="むきを かえる">
        <button
          type="button"
          className="island-bino-dpad-btn is-up"
          aria-label="うえを みる"
          onPointerDown={(e) => {
            e.stopPropagation();
            startHoldPan(0, 1);
          }}
          onPointerUp={stopHoldLoop}
          onPointerCancel={stopHoldLoop}
          onPointerLeave={stopHoldLoop}
        >
          ▲
        </button>
        <div className="island-bino-dpad-row">
          <button
            type="button"
            className="island-bino-dpad-btn"
            aria-label="ひだりを みる"
            onPointerDown={(e) => {
              e.stopPropagation();
              startHoldPan(1, 0);
            }}
            onPointerUp={stopHoldLoop}
            onPointerCancel={stopHoldLoop}
            onPointerLeave={stopHoldLoop}
          >
            ◀
          </button>
          <button
            type="button"
            className="island-bino-dpad-btn"
            aria-label="みぎを みる"
            onPointerDown={(e) => {
              e.stopPropagation();
              startHoldPan(-1, 0);
            }}
            onPointerUp={stopHoldLoop}
            onPointerCancel={stopHoldLoop}
            onPointerLeave={stopHoldLoop}
          >
            ▶
          </button>
        </div>
        <button
          type="button"
          className="island-bino-dpad-btn is-down"
          aria-label="したを みる"
          onPointerDown={(e) => {
            e.stopPropagation();
            startHoldPan(0, -1);
          }}
          onPointerUp={stopHoldLoop}
          onPointerCancel={stopHoldLoop}
          onPointerLeave={stopHoldLoop}
        >
          ▼
        </button>
      </div>

      <div className="island-binoculars-hint">
        ゆび で なぞる か ぼたん で まわり を みわたせるよ（Esc で もどる）
      </div>
    </div>
  );
}
