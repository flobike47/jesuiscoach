import { addDaysIso, MORNING_QUESTIONS, morningWord, weekdayInitial } from '@/lib/forme';
import type { MorningCheckin } from '@/types';

/** Couleur d'une case, de 1 (très bien) à 4 (mal) ; clair et sombre lisibles, tons de clartés différentes. */
const CELL_COLORS = [
  'color-mix(in srgb, var(--green) 28%, var(--cell))',
  'color-mix(in srgb, var(--green) 70%, var(--cell))',
  'var(--orange)',
  'var(--red)',
];
const LEGEND = ['Très bien', 'Bien', 'Moins bien', 'Mal'];
const DAYS = 7;

/** Ressenti des 7 derniers matins, une ligne par question (vue du coach). */
export function MorningGrid({ days, today }: { days: MorningCheckin[]; today: string }) {
  const dates = Array.from({ length: DAYS }, (_, i) => addDaysIso(today, i - (DAYS - 1)));
  const byDay = new Map(days.map((m) => [m.day, m]));
  const columns = `92px repeat(${DAYS}, minmax(0, 1fr))`;
  return (
    <div className="cell" style={{ display: 'block' }}>
      <div aria-hidden style={{ display: 'grid', gridTemplateColumns: columns, gap: 6, marginBottom: 8, fontSize: 12, textAlign: 'center', color: 'var(--label-2)' }}>
        <span />
        {dates.map((d) => (
          <span key={d} style={d === today ? { color: 'var(--label)', fontWeight: 700 } : undefined}>
            {weekdayInitial(d)}
          </span>
        ))}
      </div>
      {MORNING_QUESTIONS.map((q) => (
        <div key={q.field} style={{ display: 'grid', gridTemplateColumns: columns, gap: 6, alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: 15 }}>{q.label}</span>
          {dates.map((d) => {
            const v = byDay.get(d)?.[q.field] ?? null;
            const day = new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' });
            return (
              <span
                key={d}
                role="img"
                aria-label={`${q.label}, ${day} : ${v != null ? morningWord(q.field, v) : 'pas saisi'}`}
                style={{
                  aspectRatio: '1 / 1',
                  borderRadius: 6,
                  background: v != null ? CELL_COLORS[v - 1] : 'transparent',
                  boxShadow: v != null ? 'none' : 'inset 0 0 0 1.5px var(--fill-2)',
                }}
              />
            );
          })}
        </div>
      ))}
      <div aria-hidden style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 10, fontSize: 12, color: 'var(--label-2)' }}>
        {LEGEND.map((label, i) => (
          <span key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: CELL_COLORS[i] }} />
            {label}
          </span>
        ))}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 12, borderRadius: 3, boxShadow: 'inset 0 0 0 1.5px var(--fill-2)' }} />
          Pas saisi
        </span>
      </div>
    </div>
  );
}
