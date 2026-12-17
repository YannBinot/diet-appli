import Dexie, { type Table } from 'dexie';
import type { Food } from './data/types';
import type { Adjustment, AlertLogEntry, Entry, Favorite, Profile, SportEntry, WeightEntry } from './logic/types';

export class DietDB extends Dexie {
  profile!: Table<Profile, string>;
  entries!: Table<Entry, number>;
  weights!: Table<WeightEntry, string>;
  favorites!: Table<Favorite, string>;
  customFoods!: Table<Food, string>;
  alertsLog!: Table<AlertLogEntry, number>;
  activities!: Table<SportEntry, number>;
  adjustments!: Table<Adjustment, number>;

  constructor() {
    super('diet-appli');
    this.version(1).stores({
      profile: 'id',
      entries: '++id, date, [date+meal], foodId',
      weights: 'date',
      favorites: 'foodId, addedAt',
      customFoods: 'id, name',
      alertsLog: '++id, date, [date+code], at',
    });
    this.version(2).stores({
      activities: '++id, date, type',
      adjustments: '++id, date, sourceDate',
    });
  }
}

export const db = new DietDB();

export const TABLES = ['profile', 'entries', 'weights', 'favorites', 'customFoods', 'alertsLog', 'activities', 'adjustments'] as const;
