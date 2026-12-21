import dayjs from 'dayjs';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Circle, X, Moon } from 'lucide-react';
import { Page, Placeholder, Section, Cell, FormGauge, SkeletonList } from '@/components/ios';
import { useMe, useSaveCheckin, useToday } from '@/hooks/useCoach';
import { MorningCard } from '@/components/forme/MorningCard';
import { formatDuration, formatLoad, dayShort } from '@/lib/format';
import { TodayWorkoutCard } from '@/components/workout/TodayCard';
import { FeedbackForm } from '@/components/workout/FeedbackForm';
import { WorkoutProfile } from '@/components/workout/StructureEditor';
import { parseWorkout, workoutStats, type Sport } from '@/lib/workout';
import { EntryIcon } from '@/components/calendar/SessionFields';
import { byTime, eventTime, isEndurance, SESSION_SPORT_LABELS, sessionSportOf } from '@/lib/sessionType';
import type { Checkin, PlannedEvent } from '@/types';

/** « mardi 24 novembre » → « Mardi 24 novembre » (CSS capitalize mettrait une capitale à chaque mot). */
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Écran 8 : « Aujourd'hui » de l'athlète. */
export default function Today() {
  const { data, isLoading, error } = useToday();
  const me = useMe();

  return (
    <Page title="Aujourd'hui" account header={<p className="footnote secondary" style={{ margin: '-8px 0 12px' }}>{capitalize(dayjs().format('dddd D MMMM'))}</p>}>
      {isLoading && <SkeletonList rows={4} avatar={false} />}
      {error && <Placeholder title="Données indisponibles">{error.message}</Placeholder>}

      {data && (
        <>
          {/* Repos prescrit par le coach : la consigne du jour, même sans séance. */}
          {data.rest && (
            <div className="card" style={{ marginBottom: 12, background: 'color-mix(in srgb, var(--indigo) 16%, var(--cell))' }}>
              <div className="caption" style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--indigo)' }}>
                <Moon size={13} aria-hidden /> Repos prescrit par ton coach
              </div>
              <div className="title-2" style={{ marginTop: 6 }}>{data.rest.name}</div>
              {data.rest.description && <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', fontSize: 15 }}>{data.rest.description}</p>}
            </div>
          )}

          {/* Débriefings du jour avec le coach */}
          {(data.meetings ?? []).map((m, i) => (
            <div key={String(m.id ?? i)} className="card" style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
              <EntryIcon choice="meeting" size={18} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="headline">{m.name ?? 'Débriefing'}</div>
                <div className="footnote secondary">Débriefing avec ton coach{eventTime(m) ? ` · ${eventTime(m)}` : ''}</div>
              </div>
            </div>
          ))}

          {data.workouts.length === 0 && data.activitiesToday.length === 0 && !data.rest && (
            <div className="card">
              <div className="headline">Pas de séance prévue</div>
              <div className="footnote secondary" style={{ marginTop: 4 }}>Journée libre : repos ou sortie à l'envie.</div>
            </div>
          )}

          {/* Une carte par séance du jour (plusieurs séances possibles : matin, soir, renfo…). */}
          {byTime(data.workouts).map((w, i, list) => {
            const sport = sessionSportOf(w.type);
            // Sortie qui la réalise : avec une seule séance, la sortie du jour ; avec plusieurs,
            // les sorties dans l'ordre des séances faites.
            const doneList = list.filter((x) => data.doneEventIds.includes(String(x.id)));
            const k = doneList.indexOf(w);
            const activity = list.length === 1 ? data.activitiesToday[0] : k >= 0 ? data.activitiesToday[k] : undefined;
            const time = eventTime(w);
            if (isEndurance(sport)) {
              // FTP du sport de la séance : jamais la FTP vélo pour une course ou une natation.
              const ftp = sport === 'Ride' ? data.ftp : sport === 'Run' ? (data.ftpBySport?.Run ?? null) : null;
              return <TodayWorkoutCard key={String(w.id ?? i)} workout={w} activity={activity} ftp={ftp} sport={sport} athleteId={me.data?.athleteId} />;
            }
            // Renfo, mobilité, autre : des consignes en texte, pas de paliers à suivre.
            return (
              <article key={String(w.id ?? i)} className="card" style={{ marginBottom: 12 }}>
                <div className="caption" style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--purple)' }}>
                  <EntryIcon choice={sport} size={14} color="currentColor" />
                  {SESSION_SPORT_LABELS[sport]}
                  {time ? ` · ${time}` : ''} · de ton coach
                </div>
                <div className="title-2" style={{ marginTop: 6 }}>{w.name ?? 'Séance'}</div>
                {w.description && <p style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0', fontSize: 15 }}>{w.description}</p>}
              </article>
            );
          })}

          {/* Sortie libre sans séance prévue */}
          {data.workouts.length === 0 && data.activitiesToday.length > 0 && (
            <div
              className="card"
              style={{
                background: 'color-mix(in srgb, var(--green) 18%, var(--cell))',
                marginBottom: 12,
              }}
            >
              <div className="caption" style={{ color: 'var(--green)', display: 'flex', alignItems: 'center', gap: 4 }}>
                <Check size={13} strokeWidth={3} aria-hidden /> Sortie libre
                {/* Détail de la sortie : courbes et ressenti sur la sortie. */}
                {me.data?.athleteId && (
                  <Link
                    to={`/athletes/${encodeURIComponent(me.data.athleteId)}/sorties/${encodeURIComponent(data.activitiesToday[0].id)}`}
                    style={{ marginLeft: 'auto', fontSize: 15, color: 'var(--tint)' }}
                  >
                    Détail
                  </Link>
                )}
              </div>
              <div className="title-2" style={{ marginTop: 6, marginBottom: 6 }}>
                {data.activitiesToday[0].name ?? 'Sortie'}
              </div>
              <div className="footnote secondary tabular-nums">
                {data.activitiesToday[0].moving_time && <>Durée {formatDuration(data.activitiesToday[0].moving_time)}</>}
                {data.activitiesToday[0].icu_training_load && <> · Charge {formatLoad(data.activitiesToday[0].icu_training_load)}</>}
              </div>
            </div>
          )}

          {/* Le matin, avec l'accord santé : le ressenti détaillé (le même que dans Récupération).
              Après une sortie, ou sans accord : ressenti global et effort. */}
          {data.healthConsent && data.activitiesToday.length === 0 ? (
            <MorningCard key={data.morning?.day ?? 'none'} today={data.today} saved={data.morning ?? null} />
          ) : (
            <CheckinCard
              key={data.checkin?.day ?? 'none'}
              today={data.today}
              saved={data.checkin}
              hasActivity={data.activitiesToday.length > 0}
            />
          )}

          {/* Demain */}
          {data.tomorrow.length > 0 && (
            <Section header="Demain">
              {data.tomorrow.map((w) => (
                <TomorrowRow key={String(w.id ?? w.name)} workout={w} />
              ))}
            </Section>
          )}

          <Section header="Ma forme">
            <div className="card">
              <FormGauge form={data.form.form} fitness={data.form.fitness} fatigue={data.form.fatigue} audience="athlete" />
            </div>
            <Cell to="/progres" title="Voir ma progression" />
          </Section>

          <Section header="Ma semaine">
            <div className="cell" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', textAlign: 'center', gap: 4 }}>
              {data.week.map((d) => (
                <WeekDay key={d.date} day={d} today={data.today} />
              ))}
            </div>
          </Section>
        </>
      )}
    </Page>
  );
}

export function CheckinCard({ today, saved, hasActivity }: { today: string; saved: Checkin | null; hasActivity: boolean }) {
  const save = useSaveCheckin();
  return (
    <FeedbackForm
      header={hasActivity ? "Comment c'était ?" : 'Comment tu te sens ce matin ?'}
      initial={saved}
      saved={Boolean(saved)}
      withEffort={hasActivity}
      requireFeeling
      submitLabel="Envoyer à ton coach"
      savedFooter={saved ? 'Envoyé à ton coach.' : undefined}
      pending={save.isPending}
      onSubmit={({ feeling, rpe, note }) => save.mutateAsync({ day: today, feeling: feeling as number, rpe, note })}
    />
  );
}

function WeekDay({ day, today }: { day: { date: string; planned: string[]; load: number; done: boolean }; today: string }) {
  const isToday = day.date === today;
  const past = day.date < today;
  const missed = past && day.planned.length > 0 && !day.done;
  const isFuture = day.date > today;
  const hasPlanned = day.planned.length > 0;
  const isRest = day.planned.length === 0 && !day.done;

  let icon: React.ReactNode = null;
  let iconColor = 'var(--label-2)';
  let label = '';

  if (day.done) {
    icon = <Check size={18} strokeWidth={3} aria-hidden />;
    iconColor = 'var(--green)';
    label = `${dayjs(day.date).format('dddd')} : faite, charge ${day.load}`;
  } else if (missed) {
    icon = <X size={18} strokeWidth={3} aria-hidden />;
    iconColor = 'var(--red)';
    label = `${dayjs(day.date).format('dddd')} : séance manquée`;
  } else if (hasPlanned && isFuture) {
    icon = <Circle size={18} strokeWidth={2.4} style={{ strokeDasharray: '3 3' }} aria-hidden />;
    iconColor = 'var(--blue)';
    label = `${dayjs(day.date).format('dddd')} : prévue`;
  } else if (hasPlanned) {
    icon = <Circle size={18} strokeWidth={3} aria-hidden />;
    iconColor = 'var(--blue)';
    label = `${dayjs(day.date).format('dddd')} : prévue`;
  } else if (isRest) {
    icon = <span style={{ width: 14, height: 2, background: 'var(--label-2)', borderRadius: 1 }} aria-hidden />;
    iconColor = 'var(--label-2)';
    label = `${dayjs(day.date).format('dddd')} : repos`;
  }

  return (
    <div aria-label={label} role="img" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <div style={{ height: 24, display: 'grid', placeItems: 'center', color: isToday ? 'var(--tint)' : iconColor }}>
        {icon}
      </div>
      <div
        className="caption"
        style={{
          color: isToday ? 'var(--tint)' : 'var(--label-2)',
          fontWeight: isToday ? 600 : 400,
        }}
      >
        {dayShort(day.date)}
      </div>
    </div>
  );
}

/**
 * Une séance de demain : son profil en miniature, durée et charge estimées
 * (quand la séance a des paliers), et un lien vers le calendrier.
 */
function TomorrowRow({ workout }: { workout: PlannedEvent }) {
  const session = sessionSportOf(workout.type ?? 'Ride');
  const sport: Sport = session === 'Run' || session === 'Swim' ? session : 'Ride';
  const steps = parseWorkout(workout.description ?? '');
  const stats = steps.length ? workoutStats(steps) : null;
  const facts = stats?.complete ? `${formatDuration(stats.seconds)} · charge ${stats.load}` : null;
  return (
    <Link to="/plan" className="cell pressable" style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'var(--label)' }}>
      <div style={{ width: 56, flex: 'none' }} aria-hidden="true">
        {steps.length > 0 ? (
          <WorkoutProfile steps={steps} sport={sport} height={22} />
        ) : (
          <span style={{ display: 'block', height: 9, marginTop: 13, background: 'var(--gray)', borderRadius: 1.5 }} />
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 17 }}>{workout.name ?? 'Séance'}</div>
        {facts && <div className="footnote secondary tabular-nums">{facts}</div>}
      </div>
      <ChevronRight size={18} color="var(--label-3)" aria-hidden />
    </Link>
  );
}
