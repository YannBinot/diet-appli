import type { Alert, RecoveryAction } from '../logic/types';

const ICON: Record<Alert['level'], string> = { info: 'ℹ️', warn: '💡', danger: '🧭' };

const ACTION_LABEL: Record<RecoveryAction['kind'], string> = {
  smooth: 'Lisser sur quelques jours',
  sport: 'Bouger un peu',
  'light-meals': 'Idées légères',
  nothing: 'Ne rien faire',
  'add-sport': 'Ajouter une séance',
};

export function AlertList({ alerts, onAction }: { alerts: Alert[]; onAction?: (action: RecoveryAction, alert: Alert) => void }) {
  if (!alerts.length) return null;
  return (
    <div role="status" aria-live="polite">
      {alerts.map((a) => (
        <div key={a.code} className={`alert ${a.level}`}>
          <span className="ico" aria-hidden>{ICON[a.level]}</span>
          <div className="body">
            <span className="msg">{a.message}</span>
            {onAction && a.actions?.length ? (
              <div className="actions">
                {a.actions.map((act) => (
                  <button key={act.kind} className="btn small" onClick={() => onAction(act, a)}>
                    {ACTION_LABEL[act.kind]}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
