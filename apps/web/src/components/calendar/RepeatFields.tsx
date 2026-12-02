import dayjs from 'dayjs';
import { Repeat } from 'lucide-react';
import { NumberStepper } from '@/components/common/NumberStepper';
import { RECURRENCE_MAX_WEEKS, SERIES_MAX_OCCURRENCES, WEEKDAY_NAMES, seriesDays } from '@/lib/recurrence';

const LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export interface RepeatValue {
  on: boolean;
  /** 0 = lundi … 6 = dimanche. */
  weekdays: number[];
  weeks: number;
}

/**
 * « Répéter » (maquette O) : jours de la semaine et nombre de semaines, avec
 * l'aperçu des occurrences. Les jours de repos, d'indisponibilité ou de
 * blessure sont sautés par le BFF, qui les liste après l'envoi.
 */
export function RepeatFields({ start, value, onChange }: { start: string; value: RepeatValue; onChange: (v: RepeatValue) => void }) {
  const days = value.on ? seriesDays(start, value.weekdays, value.weeks) : [];
  const tooMany = days.length > SERIES_MAX_OCCURRENCES;
  const toggleDay = (d: number) =>
    onChange({ ...value, weekdays: value.weekdays.includes(d) ? value.weekdays.filter((x) => x !== d) : [...value.weekdays, d].sort((a, b) => a - b) });

  return (
    <>
      <div className="group" style={{ marginTop: 20 }}>
        <label className="cell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Repeat size={16} aria-hidden />
            Répéter
          </span>
          <input type="checkbox" role="switch" aria-label="Répéter" checked={value.on} onChange={(e) => onChange({ ...value, on: e.target.checked })} />
        </label>
      </div>
      {value.on && (
        <>
          <div role="group" aria-label="Jours de la semaine" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12 }}>
            {LETTERS.map((l, d) => {
              const on = value.weekdays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={WEEKDAY_NAMES[d]}
                  onClick={() => toggleDay(d)}
                  className="pressable"
                  style={{ width: 44, height: 44, borderRadius: '50%', fontWeight: 600, background: on ? 'var(--tint)' : 'var(--fill)', color: on ? '#fff' : 'var(--label)' }}
                >
                  {l}
                </button>
              );
            })}
          </div>
          <div style={{ marginTop: 12 }}>
            <NumberStepper label="Pendant" value={value.weeks} onChange={(weeks) => onChange({ ...value, weeks })} min={1} max={RECURRENCE_MAX_WEEKS} step={1} unit="sem." />
          </div>
          {days.length > 0 && (
            <div role="status" style={{ marginTop: 10, background: 'color-mix(in srgb, var(--tint) 12%, transparent)', borderRadius: 12, padding: '10px 14px', display: 'grid', gap: 4 }}>
              <span style={{ fontWeight: 600 }}>
                {days.length} séance{days.length > 1 ? 's' : ''} · du {dayjs(days[0]).format('D MMM')} au {dayjs(days[days.length - 1]).format('D MMM')}
              </span>
              <span className="footnote secondary">{days.slice(0, 8).map((d) => dayjs(d).format('dd D')).join(' · ')}{days.length > 8 ? ' …' : ''}</span>
            </div>
          )}
          <p className="section-footer" style={tooMany ? { color: 'var(--red)' } : undefined}>
            {tooMany
              ? `${SERIES_MAX_OCCURRENCES} séances au plus par série : réduis la période ou le nombre de jours.`
              : 'Les jours de repos prescrit, d’indisponibilité ou de blessure sont sautés. Chaque séance porte ↻ : tu pourras en modifier une seule ou toute la suite.'}
          </p>
        </>
      )}
    </>
  );
}
