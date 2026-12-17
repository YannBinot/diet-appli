/**
 * Catalogue d'activités physiques avec valeurs MET
 * (d'après le Compendium of Physical Activities 2024 — valeurs arrondies).
 * kcal brutes = MET × poids (kg) × durée (h) ; on ne décompte que la part nette (MET − 1),
 * le métabolisme de repos étant déjà inclus dans la dépense totale (TDEE).
 */

export type Intensity = 'leger' | 'modere' | 'intense';

export const INTENSITIES: { id: Intensity; label: string }[] = [
  { id: 'leger', label: 'Léger' },
  { id: 'modere', label: 'Modéré' },
  { id: 'intense', label: 'Intense' },
];

export interface SportType {
  id: string;
  label: string;
  met: Record<Intensity, number>;
  hint?: Partial<Record<Intensity, string>>;
}

export const SPORTS: SportType[] = [
  { id: 'marche', label: 'Marche', met: { leger: 2.8, modere: 3.5, intense: 5.0 }, hint: { leger: '~3 km/h', modere: '~5 km/h', intense: 'rapide ~6,5 km/h' } },
  { id: 'course', label: 'Course à pied', met: { leger: 8.0, modere: 9.8, intense: 11.5 }, hint: { leger: '~8 km/h', modere: '~10 km/h', intense: '~12 km/h' } },
  { id: 'velo', label: 'Vélo', met: { leger: 4.0, modere: 6.8, intense: 10.0 }, hint: { leger: '< 16 km/h', modere: '16–20 km/h', intense: '> 22 km/h' } },
  { id: 'velo-appart', label: "Vélo d'appartement", met: { leger: 3.5, modere: 6.8, intense: 8.8 } },
  { id: 'natation', label: 'Natation', met: { leger: 5.8, modere: 8.3, intense: 9.8 }, hint: { leger: 'loisir', modere: 'crawl modéré', intense: 'crawl soutenu' } },
  { id: 'muscu', label: 'Musculation', met: { leger: 3.5, modere: 5.0, intense: 6.0 } },
  { id: 'hiit', label: 'Fitness / HIIT', met: { leger: 5.0, modere: 7.3, intense: 8.0 } },
  { id: 'yoga', label: 'Yoga / Pilates', met: { leger: 2.5, modere: 3.0, intense: 4.0 } },
  { id: 'football', label: 'Football', met: { leger: 5.0, modere: 7.0, intense: 9.5 } },
  { id: 'tennis', label: 'Tennis', met: { leger: 5.0, modere: 7.3, intense: 8.0 }, hint: { leger: 'double', intense: 'simple' } },
  { id: 'badminton', label: 'Badminton', met: { leger: 4.5, modere: 5.5, intense: 7.0 } },
  { id: 'randonnee', label: 'Randonnée', met: { leger: 5.3, modere: 6.0, intense: 7.8 }, hint: { intense: 'avec dénivelé' } },
  { id: 'danse', label: 'Danse', met: { leger: 3.0, modere: 5.0, intense: 7.8 } },
  { id: 'rameur', label: 'Rameur', met: { leger: 4.8, modere: 7.0, intense: 8.5 } },
  { id: 'elliptique', label: 'Elliptique', met: { leger: 4.0, modere: 5.0, intense: 6.8 } },
  { id: 'basket', label: 'Basket', met: { leger: 4.5, modere: 6.5, intense: 8.0 } },
  { id: 'escalade', label: 'Escalade', met: { leger: 5.0, modere: 7.5, intense: 8.0 } },
  { id: 'corde', label: 'Corde à sauter', met: { leger: 8.8, modere: 11.0, intense: 12.3 } },
  { id: 'ski', label: 'Ski', met: { leger: 4.3, modere: 5.3, intense: 8.0 } },
  { id: 'jardinage', label: 'Jardinage / ménage actif', met: { leger: 2.5, modere: 3.5, intense: 4.5 } },
  { id: 'autre', label: 'Autre activité', met: { leger: 3.0, modere: 5.0, intense: 7.0 } },
];

export const sportById = (id: string) => SPORTS.find((s) => s.id === id);
export const sportLabel = (id: string) => sportById(id)?.label ?? id;

/** kcal nettes (MET − 1) dépensées. */
export function netKcal(met: number, weightKg: number, durationMin: number): number {
  return Math.max(0, Math.round((met - 1) * weightKg * (durationMin / 60)));
}

/** Part des calories sportives ajoutée au budget (recoveryPct en %). */
export function creditedKcal(sportKcal: number, recoveryPct: number): number {
  return Math.round(Math.max(0, sportKcal) * Math.min(100, Math.max(0, recoveryPct)) / 100);
}

/** Minutes d'activité pour que la part créditée atteigne `kcal`. null si impossible (0 %). */
export function minutesToCredit(kcal: number, met: number, weightKg: number, recoveryPct: number): number | null {
  const perMin = ((met - 1) * weightKg) / 60 * (recoveryPct / 100);
  if (perMin <= 0 || kcal <= 0) return null;
  return Math.max(5, Math.round(kcal / perMin / 5) * 5);
}
