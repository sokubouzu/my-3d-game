import type { IslandKuroshioEventModalSnapshot } from '../engine/scene';
import { findKuroshioFragmentById } from '../gameplay/kuroshioMysteryLogic';

export interface KuroshioEventModalProps {
  event: IslandKuroshioEventModalSnapshot | null;
  onDismiss: (openNotebookAfter?: boolean) => void;
  onOpenNewspaper?: () => void;
}

/**
 * PHASE 6-ISLAND3a / 3c / 3d: 序章・第1〜4幕・封印石碑・クロシオ船長の最後の遺言・自宅記念展示の物語演出モーダル。
 */
export function KuroshioEventModal({
  event,
  onDismiss,
  onOpenNewspaper,
}: KuroshioEventModalProps) {
  if (!event) return null;

  const frag = event.fragmentId ? findKuroshioFragmentById(event.fragmentId) : null;
  const isDecoded =
    event.kind === 'act1_decoded' ||
    event.kind === 'act2_decoded' ||
    event.kind === 'act3_decoded' ||
    event.kind === 'act4_decoded' ||
    event.kind === 'captain_will' ||
    event.kind === 'home_display';
  const isCaptainWill = event.kind === 'captain_will';
  const showCompassEmblem =
    event.kind === 'captain_will' || event.kind === 'home_display';

  return (
    <div
      className="kuroshio-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={event.title}
      onPointerDown={(e) => {
        if (!isCaptainWill && e.target === e.currentTarget) {
          onDismiss(false);
        }
      }}
    >
      <div
        className={`kuroshio-event-modal${isDecoded ? ' is-decoded' : ''}${
          event.kind === 'prologue' ? ' is-prologue' : ''
        }${showCompassEmblem ? ' is-captain-will' : ''}`}
      >
        <div className="kuroshio-event-badge">{event.badge}</div>
        {showCompassEmblem ? (
          <div className="kuroshio-event-emblem is-compass" aria-hidden="true">
            <span>🧭</span>
          </div>
        ) : (
          frag && (
            <div className="kuroshio-event-emblem" aria-hidden="true">
              <span>{frag.icon}</span>
            </div>
          )
        )}
        <h2 className="kuroshio-event-title">{event.title}</h2>
        <div className="kuroshio-event-subtitle">{event.subtitle}</div>

        <div className="kuroshio-event-body">
          {event.bodyLines.map((line, i) => (
            <p key={i} className="kuroshio-event-line">
              {line}
            </p>
          ))}
        </div>

        {event.cipherLines && event.cipherLines.length > 0 && (
          <div className="kuroshio-cipher-box is-event">
            {event.cipherTitle && (
              <div className="kuroshio-cipher-title">{event.cipherTitle}</div>
            )}
            {event.cipherLines.map((line, i) => (
              <p key={i} className="kuroshio-cipher-line">
                {line}
              </p>
            ))}
          </div>
        )}

        <div className="kuroshio-event-actions">
          {event.nextAction === 'open_newspaper' && onOpenNewspaper && (
            <button
              type="button"
              className="kuroshio-event-btn is-primary is-newspaper-cta"
              onClick={onOpenNewspaper}
            >
              {event.primaryActionLabel ?? '📰 つぎへ（しんぶん ごうがい へ！）'}
            </button>
          )}
          {event.openNotebookHint && (
            <button
              type="button"
              className="kuroshio-event-btn is-primary"
              onClick={() => onDismiss(true)}
            >
              📜 てちょう を ひらく
            </button>
          )}
          {!(event.nextAction === 'open_newspaper' && isCaptainWill && !event.openNotebookHint && event.primaryActionLabel?.includes('つぎへ')) && (
            <button
              type="button"
              className="kuroshio-event-btn"
              onClick={() => onDismiss(false)}
            >
              とじる
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
