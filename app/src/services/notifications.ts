import { db } from '../db';
import type { Alert } from '../logic/types';
import { toISODate } from '../logic/dates';

export const notifSupported = () => typeof window !== 'undefined' && 'Notification' in window;

export function notifPermission(): NotificationPermission | 'unsupported' {
  return notifSupported() ? Notification.permission : 'unsupported';
}

/** Doit être appelé suite à un geste utilisateur (exigence iOS / Chrome). */
export async function requestNotifPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notifSupported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function showSystemNotification(title: string, body: string, tag: string): Promise<boolean> {
  if (!notifSupported() || Notification.permission !== 'granted') return false;
  const options: NotificationOptions = {
    body,
    tag,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    lang: 'fr',
  };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

const TITLES: Record<Alert['level'], string> = {
  danger: 'Diet Appli — petit écart',
  warn: 'Diet Appli — à noter',
  info: 'Diet Appli — rappel',
};

/**
 * Enregistre les nouvelles alertes du jour dans alertsLog (une seule fois par code et par jour)
 * et envoie une notification système pour celles qui le méritent.
 */
export async function processAlerts(alerts: Alert[], opts: { notify: boolean; now?: Date }): Promise<void> {
  const now = opts.now ?? new Date();
  const date = toISODate(now);
  for (const a of alerts) {
    const exists = await db.alertsLog.where('[date+code]').equals([date, a.code]).count();
    if (exists) continue;
    const shouldNotify = opts.notify && (a.level !== 'info' || a.code.startsWith('reminder_') || a.code === 'no_sport_week');
    const sent = shouldNotify ? await showSystemNotification(TITLES[a.level], a.notification ?? a.message, a.code) : false;
    await db.alertsLog.add({ date, code: a.code, level: a.level, message: a.message, at: now.getTime(), notified: sent });
  }
}
