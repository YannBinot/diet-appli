import type { ReactNode } from 'react';
import { IconHistory, IconPlus, IconProfile, IconToday, IconWeight } from './Icons';

export type Tab = 'today' | 'add' | 'history' | 'weight' | 'profile';

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'today', label: "Aujourd'hui", icon: <IconToday /> },
  { id: 'history', label: 'Historique', icon: <IconHistory /> },
  { id: 'add', label: 'Ajouter', icon: <IconPlus /> },
  { id: 'weight', label: 'Poids', icon: <IconWeight /> },
  { id: 'profile', label: 'Profil', icon: <IconProfile /> },
];

export function NavBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="nav" aria-label="Navigation principale">
      <div className="nav-inner">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`${tab === t.id ? 'on' : ''} ${t.id === 'add' ? 'add-tab' : ''}`}
            onClick={() => onChange(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
          >
            {t.id === 'add' ? <span className="bubble">{t.icon}</span> : t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
