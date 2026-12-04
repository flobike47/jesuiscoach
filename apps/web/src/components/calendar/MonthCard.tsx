import { useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { useCalendar } from '@/hooks/useCoach';
import { useCare } from '@/hooks/useCare';
import { dayStatus } from '@/lib/availability';
import { dayMarks, monthGrid, type DayMark } from '@/lib/calendar';
import { RestRangeSheet } from './RestDay';

const MARK_COLOR: Record<Exclude<DayMark, null>, string> = {
  done: 'var(--green)',
  missed: 'var(--red)',
  planned: 'var(--blue)',
  rest: 'var(--indigo)',
  race: 'var(--orange)',
};

const MARK_LABEL: Record<Exclude<DayMark, null>, string> = {
  done: 'faite',
  missed: 'manquée',
  planned: 'prévue',
  rest: 'repos',
  race: 'course',
};

/**
 * Fiche athlète, côté coach (maquette U) : le mois de l'athlète d'un coup d'œil
 * (fait, manqué, prévu, repos, compétition, indisponible) et les raccourcis
 * vers son calendrier et le repos sur une période.
 */
export function MonthCard({ athleteId, athleteName }: { athleteId: string; athleteName?: string }) {
  const today = dayjs().format('YYYY-MM-DD');
  const weeks = monthGrid(today);
  const from = weeks[0][0].date;
  const to = weeks[weeks.length - 1][6].date;
  const cal = useCalendar(athleteId, from, to);
  const care = useCare(athleteId);
  const [resting, setResting] = useState(false);
  const marks = cal.data ? dayMarks(cal.data.events, cal.data.doneEventIds, today) : {};
  const enc = encodeURIComponent(athleteId);

  return (
    <section aria-labelledby="mois-titre" className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 id="mois-titre" className="headline" style={{ margin: 0 }}>
          Calendrier · {dayjs(today).format('MMMM')}
        </h2>
        <Link to={`/calendrier?athlete=${enc}&vue=mois`} style={{ fontSize: 15 }}>
          Ouvrir
        </Link>
      </div>
      <div aria-hidden style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, textAlign: 'center', fontSize: 11, color: 'var(--label-2)', margin: '10px 0 4px' }}>
        {['lu', 'ma', 'me', 'je', 've', 'sa', 'di'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div role="list" aria-label={`Mois de ${athleteName ?? 'l’athlète'}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
        {weeks.flat().map((d) => {
          const mark = marks[d.date] ?? null;
          const off = care.data ? dayStatus(d.date, care.data) === 'indisponible' : false;
          const isToday = d.date === today;
          return (
            <div
              key={d.date}
              role="listitem"
              aria-label={`${dayjs(d.date).format('D MMMM')}${mark ? ` : ${MARK_LABEL[mark]}` : off ? ' : indisponible' : ''}`}
              style={{
                height: 38,
                borderRadius: 8,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                background: isToday ? 'color-mix(in srgb, var(--tint) 20%, transparent)' : undefined,
                boxShadow: off ? 'inset 0 0 0 1px var(--separator)' : undefined,
              }}
            >
              <span className="tabular-nums" style={{ fontSize: 13, fontWeight: isToday ? 700 : 400, color: !d.isCurrentMonth ? 'var(--label-3)' : isToday ? 'var(--tint)' : 'var(--label)' }}>
                {d.dayOfMonth}
              </span>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: mark ? MARK_COLOR[mark] : 'transparent' }} />
            </div>
          );
        })}
      </div>
      <div className="footnote secondary" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginTop: 10 }}>
        {(Object.keys(MARK_LABEL) as Array<Exclude<DayMark, null>>).map((m) => (
          <span key={m} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: MARK_COLOR[m] }} />
            {MARK_LABEL[m]}
          </span>
        ))}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', boxShadow: 'inset 0 0 0 1px var(--label-3)' }} />
          indispo
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 12 }}>
        {/* Maquette U : 15 px, sans marge latérale, pour tenir sur une ligne à 390 px. */}
        <button type="button" className="button pressable" style={{ minHeight: 44, padding: '0 6px', borderRadius: 12, fontSize: 15, background: 'var(--fill)', color: 'var(--tint)' }} onClick={() => setResting(true)}>
          Prescrire du repos
        </button>
        <Link to={`/calendrier?athlete=${enc}`} className="button filled pressable" style={{ minHeight: 44, padding: '0 6px', borderRadius: 12, fontSize: 15, display: 'grid', placeItems: 'center', textDecoration: 'none' }}>
          Ajouter une séance
        </Link>
      </div>
      {resting && (
        <RestRangeSheet
          athleteId={athleteId}
          athleteName={athleteName}
          defaultFrom={dayjs().add(1, 'day').format('YYYY-MM-DD')}
          events={cal.data?.events ?? []}
          onClose={() => setResting(false)}
        />
      )}
    </section>
  );
}
