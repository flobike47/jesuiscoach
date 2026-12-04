import dayjs from 'dayjs';
import { Lock, MessageSquare } from 'lucide-react';
import { EntryIcon } from '@/components/calendar/SessionFields';
import { WorkoutProfile } from '@/components/workout/StructureEditor';
import { formatDuration, formatLoad } from '@/lib/format';
import { parseWorkout, workoutStats } from '@/lib/workout';
import { eventTime, formatMinutes, isEndurance, sessionSportOf } from '@/lib/sessionType';
import type { AppEvent } from '@/services/calendarApi';

/**
 * Carte « Aujourd'hui » en tête du calendrier de l'athlète (maquette T) : la
 * séance du jour pas encore faite, la reporter ou l'ouvrir, et les débriefings
 * du jour avec le coach.
 */
export function TodayCard({
  date,
  event,
  meetings,
  locked,
  onPostpone,
  onOpen,
  onOpenMeeting,
}: {
  date: string;
  event: AppEvent;
  meetings: AppEvent[];
  /** Séance prévue par le coach : l'athlète peut la reporter, pas la modifier. */
  locked: boolean;
  onPostpone: () => void;
  onOpen: () => void;
  onOpenMeeting: (e: AppEvent) => void;
}) {
  const sport = sessionSportOf(event.type);
  const steps = event.description && isEndurance(sport) ? parseWorkout(event.description) : [];
  const stats = workoutStats(steps);
  const time = eventTime(event);
  const meta = [
    time,
    stats.seconds > 0 ? `${formatDuration(stats.seconds)} · charge ${formatLoad(stats.load)}` : null,
    !isEndurance(sport) && event.durationSec ? `${formatMinutes(event.durationSec)}${event.targetRpe ? ` · effort ${event.targetRpe}` : ''}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="card today-card" aria-label="Aujourd’hui">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span className="today-card-eyebrow">Aujourd’hui · {dayjs(date).format('dddd D')}</span>
        {meta && <span className="footnote secondary tabular-nums">{meta}</span>}
      </div>
      <h2 className="today-card-title">
        {sport !== 'Ride' && <EntryIcon choice={sport} size={20} />}
        {event.name ?? 'Séance'}
      </h2>
      {steps.length > 0 && isEndurance(sport) && <WorkoutProfile steps={steps} sport={sport} height={30} />}
      {locked && (
        <span className="footnote secondary" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Lock size={13} aria-hidden />
          Prévue par ton coach
        </span>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <button type="button" className="button tinted pressable" onClick={onPostpone}>
          Reporter
        </button>
        <button type="button" className="button filled pressable" onClick={onOpen}>
          Voir le détail
        </button>
      </div>
      {meetings.map((m) => {
        const t = eventTime(m);
        return (
          <button key={String(m.id)} type="button" className="today-card-meeting pressable" onClick={() => onOpenMeeting(m)}>
            <MessageSquare size={16} color="var(--indigo)" aria-hidden style={{ flexShrink: 0 }} />
            <span>{[t, m.name ?? 'Débriefing'].filter(Boolean).join(' · ')}</span>
          </button>
        );
      })}
    </section>
  );
}
