import type { ReactNode } from 'react';
import type { Food } from '../data/types';
import { foodSubtitle } from '../logic/format';

export function NutriBadge({ grade }: { grade?: string }) {
  if (!grade || !/^[a-e]$/i.test(grade)) return null;
  const g = grade.toLowerCase();
  return <span className={`badge ns ns-${g}`} title={`Nutri-Score ${g.toUpperCase()}`}>{g.toUpperCase()}</span>;
}

export function FoodRow({ food, onClick, right }: { food: Food; onClick: () => void; right?: ReactNode }) {
  return (
    <button className="item" onClick={onClick}>
      {food.imageUrl ? <img className="thumb" src={food.imageUrl} alt="" loading="lazy" /> : null}
      <div className="grow">
        <div className="title ellipsis">{food.name}</div>
        <div className="meta ellipsis">
          <NutriBadge grade={food.nutriscore} /> {foodSubtitle(food)}
        </div>
      </div>
      {right ?? <span className="kcal">{Math.round(food.kcal)} <span className="tiny muted">kcal/100 g</span></span>}
    </button>
  );
}
