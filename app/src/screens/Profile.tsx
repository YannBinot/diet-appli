import { useRef, useState } from 'react';
import { db } from '../db';
import type { Plan } from '../hooks';
import { ProfileForm } from '../components/ProfileForm';
import { toast } from '../components/toastBus';
import { toISODate } from '../logic/dates';
import { ACTIVITIES, recoveryOf, type NotifSettings } from '../logic/types';
import { downloadBackup, importData, wipeAll } from '../services/backup';
import { notifPermission, notifSupported, requestNotifPermission, showSystemNotification } from '../services/notifications';
import { getCiqualMeta } from '../data';

const fr = (n: number) => Math.round(n).toLocaleString('fr-FR');

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function Profile({ plan }: { plan: Plan }) {
  const { profile, budget, targets, currentKg } = plan;
  const [editing, setEditing] = useState(false);
  const [perm, setPerm] = useState(notifPermission());
  const fileRef = useRef<HTMLInputElement>(null);
  const meta = getCiqualMeta();
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

  const setNotif = (patch: Partial<NotifSettings>) =>
    db.profile.update('me', { notif: { ...profile.notif, ...patch } });

  const toggleNotif = async () => {
    if (profile.notif.enabled) {
      await setNotif({ enabled: false });
      return;
    }
    const p = await requestNotifPermission();
    setPerm(p);
    if (p === 'granted') {
      await setNotif({ enabled: true });
      toast('Notifications activées');
    } else if (p === 'denied') {
      toast('Notifications bloquées : autorisez-les dans les réglages du navigateur');
    } else if (p === 'unsupported') {
      toast(isIOS ? "Sur iPhone : installez d'abord l'app sur l'écran d'accueil" : 'Notifications non prises en charge');
    }
  };

  const onImport = async (file: File) => {
    if (!confirm('Importer cette sauvegarde remplacera toutes les données actuelles. Continuer ?')) return;
    try {
      const { counts } = await importData(await file.text());
      toast(`Import terminé : ${counts.entries ?? 0} entrées, ${counts.weights ?? 0} pesées`);
    } catch (e) {
      toast((e as Error).message || 'Fichier invalide');
    }
  };

  const act = ACTIVITIES.find((a) => a.id === profile.activity);

  return (
    <div>
      <div className="screen-head"><h1>Profil</h1></div>

      <div className="card">
        <div className="card-title"><h2>Objectif</h2>
          {!editing ? <button className="btn small" onClick={() => setEditing(true)}>Modifier</button> : null}
        </div>
        {editing ? (
          <ProfileForm
            initial={{ ...profile, weightKg: currentKg }}
            submitLabel="Enregistrer"
            onSubmit={async (v) => {
              const today = toISODate(new Date());
              await db.profile.update('me', { ...v });
              if (v.weightKg !== currentKg) await db.weights.put({ date: today, kg: v.weightKg });
              setEditing(false);
              toast('Profil mis à jour');
            }}
          />
        ) : (
          <div className="small">
            <div className="kv"><span className="muted">Profil</span><b>{profile.sex === 'F' ? 'Femme' : 'Homme'}, {profile.age} ans, {profile.heightCm} cm</b></div>
            <div className="kv"><span className="muted">Poids actuel → cible</span><b>{currentKg.toLocaleString('fr-FR')} → {profile.targetKg.toLocaleString('fr-FR')} kg</b></div>
            <div className="kv"><span className="muted">Activité</span><b>{act?.label}</b></div>
            <div className="kv"><span className="muted">Rythme</span><b>{profile.rate.toLocaleString('fr-FR')} kg/semaine</b></div>
            <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '10px 0' }} />
            <div className="kv"><span className="muted">Métabolisme de base</span><b>{fr(budget.bmr)} kcal</b></div>
            <div className="kv"><span className="muted">Dépense totale</span><b>{fr(budget.tdee)} kcal</b></div>
            <div className="kv"><span className="muted">Budget quotidien</span><b>{fr(budget.budget)} kcal</b></div>
            <div className="kv"><span className="muted">Protéines / lipides / glucides</span><b>{targets.protein} / {targets.fat} / {targets.carbs} g</b></div>
            <div className="kv"><span className="muted">Sucres max · fibres · sel max</span><b>{targets.sugars} · {targets.fiber} · {targets.salt} g</b></div>
            {budget.floored ? <p className="muted">Plancher de sécurité appliqué ({budget.floor} kcal/jour).</p> : null}
          </div>
        )}
      </div>

      <div className="card">
        <h2>Sport</h2>
        <label className="field" style={{ marginTop: 10 }}>
          <span>Calories sportives ajoutées au budget : {recoveryOf(profile)} %</span>
          <input className="range" type="range" min={0} max={100} step={10} value={recoveryOf(profile)} onChange={(e) => db.profile.update('me', { recoveryPct: Number(e.target.value) })} />
        </label>
        <p className="tiny muted">Les estimations (montres comprises) sont souvent généreuses : 50 % est un bon compromis. 0 % = le sport ne change pas le budget.</p>
        <label className="field" style={{ marginTop: 10 }}>
          <span>Objectif de séances par semaine</span>
          <select className="input" value={profile.sessionsPerWeek ?? 0} onChange={(e) => db.profile.update('me', { sessionsPerWeek: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 0 ? 'Pas d\'objectif' : `${n} séance${n > 1 ? 's' : ''}`}</option>)}
          </select>
        </label>
        <p className="tiny muted">Le niveau d'activité du profil décrit votre quotidien hors sport ; chaque séance notée s'ajoute au budget du jour.</p>
      </div>

      <div className="card">
        <h2>Alertes et rappels</h2>
        <label className="row spread" style={{ minHeight: 48 }}>
          <span>Notifications système</span>
          <input type="checkbox" checked={profile.notif.enabled && perm === 'granted'} onChange={toggleNotif} style={{ width: 24, height: 24 }} />
        </label>
        <label className="row spread" style={{ minHeight: 48 }}>
          <span>Rappels d'oubli de saisie</span>
          <input type="checkbox" checked={profile.notif.reminders} onChange={(e) => setNotif({ reminders: e.target.checked })} style={{ width: 24, height: 24 }} />
        </label>
        {profile.notif.reminders ? (
          <div className="grid2">
            <label className="field"><span>Rappel déjeuner</span>
              <select className="input" value={profile.notif.lunchHour} onChange={(e) => setNotif({ lunchHour: Number(e.target.value) })}>
                {[12, 13, 14, 15, 16].map((h) => <option key={h} value={h}>{h} h</option>)}
              </select>
            </label>
            <label className="field"><span>Rappel dîner</span>
              <select className="input" value={profile.notif.dinnerHour} onChange={(e) => setNotif({ dinnerHour: Number(e.target.value) })}>
                {[19, 20, 21, 22].map((h) => <option key={h} value={h}>{h} h</option>)}
              </select>
            </label>
          </div>
        ) : null}
        {perm === 'granted' ? (
          <button className="btn small" onClick={() => showSystemNotification('Diet Appli', 'Les notifications fonctionnent.', 'test')}>Tester une notification</button>
        ) : null}
        <div className="alert info" style={{ marginTop: 12 }}>
          <span className="msg small">
            <b>Bon à savoir :</b> l'app n'utilise aucun serveur. Les alertes et rappels sont vérifiés quand l'app est ouverte
            ou a été ouverte récemment (en arrière-plan). Si elle est complètement fermée, aucun rappel ne pourra arriver :
            ouvrez-la au moins une fois par jour.
            {!notifSupported() && isIOS ? " Sur iPhone (iOS 16.4+), installez d'abord l'app via Partager → « Sur l'écran d'accueil » pour activer les notifications." : ''}
            {perm === 'denied' ? ' Les notifications sont bloquées dans les réglages du navigateur.' : ''}
          </span>
        </div>
        {!isStandalone() ? (
          <p className="small muted">
            Astuce : installez l'app sur l'écran d'accueil ({isIOS ? 'Safari → Partager → « Sur l\'écran d\'accueil »' : 'menu du navigateur → « Installer l\'application »'}) pour l'utiliser hors ligne.
          </p>
        ) : null}
      </div>

      <div className="card">
        <h2>Sauvegarde</h2>
        <p className="small muted">Vos données ne sont stockées que sur ce téléphone. Exportez-les régulièrement.</p>
        <div className="row wrap" style={{ marginTop: 10 }}>
          <button className="btn grow" onClick={() => downloadBackup().then(() => toast('Sauvegarde exportée'))}>Exporter (JSON)</button>
          <button className="btn grow" onClick={() => fileRef.current?.click()}>Importer…</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ''; }} />
        </div>
        <button
          className="btn danger block"
          style={{ marginTop: 10 }}
          onClick={async () => {
            if (confirm('Effacer définitivement toutes les données (profil, journal, poids) ?')) {
              await wipeAll();
              toast('Données effacées');
            }
          }}
        >
          Tout effacer
        </button>
      </div>

      <div className="card small">
        <h2>Sources et mentions</h2>
        <p>
          Aliments génériques : <b>Table de composition nutritionnelle CIQUAL</b> — ANSES
          {meta?.version ? ` (version ${meta.version})` : ''}, réutilisée sous{' '}
          <a href="https://www.etalab.gouv.fr/licence-ouverte-open-licence/" target="_blank" rel="noreferrer">Licence Ouverte Etalab</a>.
        </p>
        <p>
          Produits de marque et codes-barres : <b>Open Food Facts</b>, base collaborative sous licence{' '}
          <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">ODbL</a>.
          Les données peuvent être incomplètes : vérifiez l'étiquette.
        </p>
        <p className="muted">
          Calculs : métabolisme de base Mifflin-St Jeor, 7 700 kcal par kg, plancher 1 200 kcal (femmes) / 1 500 kcal (hommes). Dépenses sportives : valeurs MET du Compendium of Physical Activities (2024), part nette (MET − 1).
          Ces estimations ne remplacent pas un avis médical.
        </p>
      </div>
    </div>
  );
}
