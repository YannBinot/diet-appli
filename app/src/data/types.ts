/** Valeurs nutritionnelles pour 100 g / 100 ml. Source unique de vérité (voir SPEC.md). */
export interface Food {
  id: string; // "ciqual:<code>" | "off:<barcode>" | "custom:<uuid>"
  source: 'ciqual' | 'off' | 'custom';
  name: string;
  brand?: string;
  stores?: string[];
  group?: string;
  kcal: number;
  protein?: number;
  carbs?: number;
  sugars?: number;
  fat?: number;
  satFat?: number;
  fiber?: number;
  salt?: number;
  nutriscore?: string; // a..e
  servingG?: number;
  imageUrl?: string;
}
