import { formatShort, parseISODate, toISODate, weekdayShort } from '../logic/dates';
import type { WeightEntry } from '../logic/types';

export interface DayBar { date: string; kcal: number; logged: boolean; budget?: number; sport?: number }

/** Barres kcal / jour avec budget du jour (tirets) et dépenses sport (barre fine bleue). */
export function KcalBars({ days, budget }: { days: DayBar[]; budget: number }) {
  const W = 340, H = 190, padL = 34, padB = 22, padT = 10;
  const max = Math.max(budget * 1.25, ...days.map((d) => Math.max(d.kcal, d.budget ?? 0)), 100);
  const step = Math.ceil(max / 4 / 500) * 500 || 500;
  const top = step * Math.ceil(max / step);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / top);
  const bw = (W - padL) / days.length;
  const many = days.length > 10;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Calories par jour comparées au budget">
      {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
        <g key={v}>
          <line className="grid" x1={padL} x2={W} y1={y(v)} y2={y(v)} />
          <text x={padL - 4} y={y(v) + 4} textAnchor="end">{v >= 1000 ? `${v / 1000}k` : v}</text>
        </g>
      ))}
      {days.map((d, i) => {
        const x = padL + i * bw + bw * 0.12;
        const w = bw * (d.sport ? 0.56 : 0.7);
        const b = d.budget ?? budget;
        const over = d.kcal > b;
        const h = Math.max(0, y(0) - y(d.kcal));
        const label = many ? (parseISODate(d.date).getDate() % 5 === 0 || i === days.length - 1 ? String(parseISODate(d.date).getDate()) : '') : weekdayShort(d.date);
        return (
          <g key={d.date}>
            <rect x={x} y={y(d.kcal)} width={w} height={h} rx={Math.min(4, w / 3)} fill={over ? 'var(--warn)' : 'var(--primary)'} opacity={d.logged ? 1 : 0.25}>
              <title>{`${formatShort(d.date)} : ${d.kcal} kcal / budget ${b}`}</title>
            </rect>
            {d.sport ? (
              <rect x={x + w + bw * 0.04} y={y(d.sport)} width={bw * 0.14} height={Math.max(0, y(0) - y(d.sport))} rx={2} fill="var(--sport)">
                <title>{`Sport : ${d.sport} kcal`}</title>
              </rect>
            ) : null}
            {d.budget !== undefined && d.budget !== budget ? (
              <line x1={padL + i * bw + 2} x2={padL + (i + 1) * bw - 2} y1={y(b)} y2={y(b)} stroke="var(--text)" strokeWidth={2} />
            ) : null}
            {label ? <text x={x + w / 2} y={H - 6} textAnchor="middle">{label}</text> : null}
          </g>
        );
      })}
      <line x1={padL} x2={W} y1={y(budget)} y2={y(budget)} stroke="var(--muted)" strokeWidth={2} strokeDasharray="6 4" />
    </svg>
  );
}

/** Courbe de poids + ligne objectif + projection en pointillés. */
export function WeightChart({
  weights,
  target,
  projection,
}: {
  weights: WeightEntry[];
  target: number;
  projection?: { from: WeightEntry; to: WeightEntry } | null;
}) {
  const W = 340, H = 200, padL = 36, padB = 22, padT = 10, padR = 8;
  const pts = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  if (pts.length === 0) return null;
  const all = [...pts, ...(projection ? [projection.to] : [])];
  const t0 = parseISODate(all[0].date).getTime();
  const t1 = Math.max(parseISODate(all[all.length - 1].date).getTime(), t0 + 86_400_000 * 6);
  const vals = [...all.map((p) => p.kg), target];
  const lo = Math.floor(Math.min(...vals) - 1);
  const hi = Math.ceil(Math.max(...vals) + 1);
  const x = (d: string) => padL + ((parseISODate(d).getTime() - t0) / (t1 - t0)) * (W - padL - padR);
  const y = (v: number) => padT + (H - padT - padB) * (1 - (v - lo) / (hi - lo));
  const ticks = 4;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Évolution du poids">
      {Array.from({ length: ticks + 1 }, (_, i) => lo + ((hi - lo) * i) / ticks).map((v) => (
        <g key={v}>
          <line className="grid" x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} />
          <text x={padL - 4} y={y(v) + 4} textAnchor="end">{(Math.round(v * 10) / 10).toLocaleString('fr-FR')}</text>
        </g>
      ))}
      <line x1={padL} x2={W - padR} y1={y(target)} y2={y(target)} stroke="var(--primary)" strokeWidth={1.5} strokeDasharray="3 4" />
      {projection ? (
        <line
          x1={x(projection.from.date)} y1={y(projection.from.kg)} x2={x(projection.to.date)} y2={y(projection.to.kg)}
          stroke="var(--muted)" strokeWidth={2} strokeDasharray="6 5"
        />
      ) : null}
      <path d={path} fill="none" stroke="var(--info)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p) => (
        <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r={pts.length > 40 ? 2 : 3.5} fill="var(--info)">
          <title>{`${formatShort(p.date)} : ${p.kg} kg`}</title>
        </circle>
      ))}
      <text x={padL} y={H - 6}>{formatShort(all[0].date)}</text>
      <text x={W - padR} y={H - 6} textAnchor="end">{formatShort(toISODate(new Date(t1)))}</text>
    </svg>
  );
}
