import type { Food } from '../data/types';

export function foodSubtitle(f: Food): string {
  const parts: string[] = [];
  if (f.brand) parts.push(f.brand);
  if (f.stores?.length) parts.push(f.stores.slice(0, 2).join(', '));
  if (!f.brand && f.group) parts.push(f.group);
  if (f.source === 'custom') parts.push('Aliment perso');
  return parts.join(' · ');
}
