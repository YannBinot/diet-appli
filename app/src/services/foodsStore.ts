// Point d'accès unique de l'UI aux sources d'aliments (fichiers de l'agent Data).
import type { Food } from '../data/types';
import { getByBarcode, loadCiqual, searchLocal, searchOFF } from '../data';

let ciqualPromise: Promise<Food[]> | null = null;

/** Charge la base CIQUAL une seule fois (mise en cache mémoire). */
export function getCiqual(): Promise<Food[]> {
  if (!ciqualPromise) {
    ciqualPromise = loadCiqual().catch((e) => {
      ciqualPromise = null;
      throw e;
    });
  }
  return ciqualPromise;
}

export type StoreFilter = '' | 'carrefour' | 'intermarche';

export { getByBarcode, searchLocal, searchOFF };
