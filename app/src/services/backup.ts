import { db, TABLES } from '../db';

export interface Backup {
  app: 'diet-appli';
  version: 1;
  exportedAt: string;
  data: Record<(typeof TABLES)[number], unknown[]>;
}

export async function exportData(): Promise<Backup> {
  const data = {} as Backup['data'];
  for (const t of TABLES) data[t] = await db.table(t).toArray();
  return { app: 'diet-appli', version: 1, exportedAt: new Date().toISOString(), data };
}

export async function downloadBackup(): Promise<void> {
  const b = await exportData();
  const blob = new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `diet-appli-sauvegarde-${b.exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Remplace toutes les données par celles de la sauvegarde. */
export async function importData(json: string): Promise<{ counts: Record<string, number> }> {
  const b = JSON.parse(json) as Partial<Backup>;
  if (b?.app !== 'diet-appli' || !b.data || typeof b.data !== 'object') {
    throw new Error("Ce fichier n'est pas une sauvegarde Diet Appli.");
  }
  const counts: Record<string, number> = {};
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      const rows = (b.data as Record<string, unknown[] | undefined>)[t]; // tables absentes des anciennes sauvegardes → vides
      await db.table(t).clear();
      if (Array.isArray(rows) && rows.length) await db.table(t).bulkAdd(rows);
      counts[t] = Array.isArray(rows) ? rows.length : 0;
    }
  });
  return { counts };
}

export async function wipeAll(): Promise<void> {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) await db.table(t).clear();
  });
}
