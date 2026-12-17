import { useCallback, useEffect, useState } from 'react';
import { NavBar, type Tab } from './components/NavBar';
import { Toast } from './components/Toast';
import { usePlan, useToday } from './hooks';
import { useCurrentAlerts } from './useAlerts';
import { mealForHour, type Meal } from './logic/types';
import { Today } from './screens/Today';
import { Add } from './screens/Add';
import { History } from './screens/History';
import { Weight } from './screens/Weight';
import { Profile } from './screens/Profile';
import { Onboarding } from './screens/Onboarding';
import { getCiqual } from './services/foodsStore';

const TABS: Tab[] = ['today', 'add', 'history', 'weight', 'profile'];
const tabFromHash = (): Tab => {
  const h = window.location.hash.replace('#', '') as Tab;
  return TABS.includes(h) ? h : 'today';
};

export default function App() {
  const plan = usePlan();
  const { today, now } = useToday();
  const alerts = useCurrentAlerts(plan, today, now);
  const [tab, setTabState] = useState<Tab>(tabFromHash);
  const [addMeal, setAddMeal] = useState<Meal>(() => mealForHour(new Date().getHours()));
  const [addDate, setAddDate] = useState(today);
  const [addMode, setAddMode] = useState<'food' | 'sport'>('food');

  const setTab = useCallback((t: Tab) => {
    if (t === 'add') {
      setAddDate(toISO());
      setAddMeal(mealForHour(new Date().getHours()));
    }
    setTabState(t);
    if (window.location.hash !== `#${t}`) window.history.pushState(null, '', `#${t}`);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPop = () => setTabState(tabFromHash());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Précharge la base CIQUAL en tâche de fond
  useEffect(() => {
    getCiqual().catch(() => {});
  }, []);

  if (plan === undefined) return <div className="app"><p className="empty">Chargement…</p></div>;
  if (plan === null) return <div className="app"><Onboarding /><Toast /></div>;

  return (
    <div className="app">
      {tab === 'today' && (
        <Today
          plan={plan}
          today={today}
          alerts={alerts}
          onAdd={(meal, date) => {
            setTab('add');
            setAddMeal(meal);
            setAddDate(date);
            setAddMode('food');
          }}
        />
      )}
      {tab === 'add' && (
        <Add
          plan={plan}
          meal={addMeal}
          date={addDate}
          today={today}
          onMealChange={setAddMeal}
          mode={addMode}
          onModeChange={setAddMode}
          onAdded={() => {
            if (addMode === 'sport') setTab('today');
          }}
        />
      )}
      {tab === 'history' && <History plan={plan} today={today} />}
      {tab === 'weight' && <Weight plan={plan} today={today} />}
      {tab === 'profile' && <Profile plan={plan} />}
      <NavBar tab={tab} onChange={setTab} />
      <Toast />
    </div>
  );
}

function toISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
