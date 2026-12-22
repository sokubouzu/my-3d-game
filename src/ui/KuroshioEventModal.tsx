import type { IslandKuroshioEventModalSnapshot } from '../engine/scene';
import { findKuroshioFragmentById } from '../gameplay/kuroshioMysteryLogic';

export interface KuroshioEventModalProps {
  event: IslandKuroshioEventModalSnapshot | null;
  onDismiss: (openNotebookAfter?: boolean) => void;
}

/**
 * PHASE 6-ISLAND3a: 序章・第1幕・第2幕・封印石碑の物語演出モーダル。
 */
export function KuroshioEventModal({
  event,
  onDismiss,
}: KuroshioEventModalProps) {
  if (!event) return null;

  const frag = event.fragmentId ? findKuroshioFragmentById(event.fragmentId) : null;
  const isDecoded =
    event.kind === 'act1_decoded' ||
    event.kind === 'act2_decoded' ||
    event.kind === 'act3_decoded' ||
    event.kind === 'act4_decoded';

  return (
    <div
      className="kuroshio-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={event.title}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onDismiss(false);
        }
      }}
    >
      <div
        className={`kuroshio-event-modal${isDecoded ? ' is-decoded' : ''}${
          event.kind === 'prologue' ? ' is-prologue' : ''
        }`}
      >
        <div className="kuroshio-event-badge">{event.badge}</div>
        {frag && (
          <div className="kuroshio-event-emblem" aria-hidden="true">
            <span>{frag.icon}</span>
          </div>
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
          {event.openNotebookHint && (
            <button
              type="button"
              className="kuroshio-event-btn is-primary"
              onClick={() => onDismiss(true)}
            >
              📜 てちょう を ひらく
            </button>
          )}
          <button
            type="button"
            className="kuroshio-event-btn"
            onClick={() => onDismiss(false)}
          >
            とじる
          </button>
        </div>
      </div>
    </div>
  );
}
