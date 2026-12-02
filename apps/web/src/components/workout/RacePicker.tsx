import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Flag } from 'lucide-react';
import { Cell, Sheet } from '@/components/ios';
import { RaceBlockSheet } from '@/components/calendar/RaceBlockSheet';
import { useTeam } from '@/hooks/useCoach';
import { useGoals } from '@/hooks/useCalendarData';
import type { Race } from '@/services/calendarApi';

/**
 * « Préparer une course » depuis Séances › Programmes : choisir l'athlète, puis
 * une de ses compétitions à venir, et ouvrir la construction du bloc
 * (RaceBlockSheet, la même que sur la fiche athlète).
 */
export function RacePicker({ onClose }: { onClose: () => void }) {
  const team = useTeam();
  const athletes = useMemo(() => [...(team.data?.athletes ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'fr')), [team.data]);
  const [athleteId, setAthleteId] = useState<string | null>(null);
  const [race, setRace] = useState<Race | null>(null);
  const goals = useGoals(athleteId ?? undefined);
  const today = dayjs().format('YYYY-MM-DD');
  const races = (goals.data?.races ?? []).filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const name = athletes.find((a) => a.id === athleteId)?.name;

  if (athleteId && race) return <RaceBlockSheet athleteId={athleteId} race={race} sport="Ride" today={today} onClose={onClose} />;

  return (
    <Sheet open onClose={onClose} title="Préparer une course">
      {!athleteId ? (
        <>
          <p className="footnote secondary" style={{ margin: '0 4px 10px' }}>
            Pour quel athlète ?
          </p>
          <div className="group">
            {athletes.map((a) => (
              <Cell key={a.id} title={a.name} chevron onClick={() => setAthleteId(a.id)} />
            ))}
            {athletes.length === 0 && <Cell title={<span className="secondary">{team.isLoading ? 'Chargement…' : 'Aucun athlète dans ton équipe'}</span>} />}
          </div>
        </>
      ) : (
        <>
          <p className="footnote secondary" style={{ margin: '0 4px 10px', display: 'flex', justifyContent: 'space-between' }}>
            <span>Compétitions à venir de {name}</span>
            <button type="button" onClick={() => setAthleteId(null)} style={{ color: 'var(--tint)', minHeight: 44 }}>
              Changer d’athlète
            </button>
          </p>
          <div className="group">
            {races.map((r) => (
              <Cell
                key={r.id}
                inset={52}
                leading={<Flag size={20} color="var(--orange)" aria-hidden />}
                title={`${r.name} · priorité ${r.racePriority}`}
                subtitle={`${dayjs(r.date).format('dddd D MMMM')} · dans ${Math.max(0, dayjs(r.date).diff(dayjs(today), 'week'))} sem.`}
                chevron
                onClick={() => setRace(r)}
              />
            ))}
            {races.length === 0 && (
              <Cell title={<span className="secondary">{goals.isLoading ? 'Chargement…' : 'Aucune compétition à venir : ajoute-la dans son calendrier.'}</span>} />
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}
