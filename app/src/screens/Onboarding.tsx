import { useState } from 'react';
import { db } from '../db';
import { ProfileForm } from '../components/ProfileForm';
import { toISODate } from '../logic/dates';
import { requestNotifPermission, notifSupported } from '../services/notifications';

export function Onboarding() {
  const [wantNotif, setWantNotif] = useState(notifSupported());
  return (
    <div className="onboard">
      <img className="logo" src="./icons/icon-192.png" alt="" />
      <h1 className="center">Bienvenue dans Diet Appli</h1>
      <p className="center muted" style={{ margin: '8px 0 18px' }}>
        Notez ce que vous mangez, suivez votre poids et soyez prévenu·e quand vous vous écartez de l'objectif.
        Vos données restent sur ce téléphone.
      </p>
      <div className="card">
        <h2>Votre profil</h2>
        <p className="small muted">Pour calculer votre budget calorique quotidien.</p>
        {notifSupported() ? (
          <label className="row small" style={{ margin: '10px 0 14px' }}>
            <input type="checkbox" checked={wantNotif} onChange={(e) => setWantNotif(e.target.checked)} style={{ width: 22, height: 22 }} />
            <span>M'envoyer des notifications d'alerte et de rappel</span>
          </label>
        ) : null}
        <ProfileForm
          submitLabel="Commencer"
          onSubmit={async (v) => {
            const today = toISODate(new Date());
            let enabled = false;
            if (wantNotif) enabled = (await requestNotifPermission()) === 'granted';
            await db.transaction('rw', db.profile, db.weights, async () => {
              await db.profile.put({
                id: 'me',
                ...v,
                createdAt: today,
                notif: { enabled, reminders: true, lunchHour: 14, dinnerHour: 21 },
              });
              await db.weights.put({ date: today, kg: v.weightKg });
            });
          }}
        />
      </div>
      <p className="tiny muted center">
        Les estimations (formule de Mifflin-St Jeor) sont indicatives et ne remplacent pas l'avis d'un médecin ou d'un·e diététicien·ne.
      </p>
    </div>
  );
}
