import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { ChevronLeft, ChevronRight, Check, Flag, Plus, X, MoreVertical, MessageSquare, Repeat, Lock } from 'lucide-react';
import { Page, Placeholder, Segmented, Sheet, SkeletonList } from '@/components/ios';
import { AthletePicker } from '@/components/calendar/AthletePicker';
import { EditEventSheet, NewEventSheet } from '@/components/calendar/EventSheets';
import { MonthPanel } from '@/components/calendar/MonthPanel';
import { RestCard, RestRangeSheet, RestSheet } from '@/components/calendar/RestDay';
import { TodayCard } from '@/components/calendar/TodayCard';
import { BlockCopySheet } from '@/components/calendar/BlockCopySheet';
import { TeamPlanning } from '@/components/calendar/TeamPlanning';
import { TeamPlanningWide } from '@/components/calendar/TeamPlanningWide';
import { useCalendar, useTeam } from '@/hooks/useCoach';
import { useCare } from '@/hooks/useCare';
import { useEventMutations, useGoals } from '@/hooks/useCalendarData';
import { nextRace, raceWeekLabel } from '@/lib/raceWeeks';
import { dayStatus, isDayOpen } from '@/lib/availability';
import { formatRaceDistance, weekLoad, nextFreeDay, plannedOf, shiftWorkouts } from '@/lib/calendar';
import { formatDuration, formatLoad, formatHours, dayShort } from '@/lib/format';
import { parseWorkout, workoutStats } from '@/lib/workout';
import { byTime, eventTime, formatMinutes, isEndurance, sessionSportOf } from '@/lib/sessionType';
import { EntryIcon } from '@/components/calendar/SessionFields';
import { WorkoutProfile } from '@/components/workout/StructureEditor';
import { useWide } from '@/lib/mediaQuery';
import { setNavDirection } from '@/lib/navTransition';
import { useActivityLink } from '@/hooks/useActivityLink';
import { isMeeting, isPlainNote, isPrescribedRest, prescribedRestDays } from '@/lib/restDay';
import type { AppEvent } from '@/services/calendarApi';

/** Écran 6 (coach) : semaine d'un athlète de l'équipe, au choix. */
export default function Calendar() {
  return <CalendarView />;
}

/**
 * Semaine d'un athlète — séances prévues, compétitions, notes et sorties réalisées.
 * Sans `fixed`, le coach choisit l'athlète ; avec, c’est l’athlète lui-même (onglet « Calendrier »).
 */
export function CalendarView({ fixed, account }: { fixed?: { id: string; title: string }; account?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const isWideScreen = useWide();
  const team = useTeam(!fixed);
  const athletes = useMemo(() => [...(team.data?.athletes ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'fr')), [team.data]);
  const [picked, setPicked] = useState<string | null>(() => searchParams.get('athlete'));
  const athleteId = fixed?.id ?? picked ?? athletes[0]?.id;
  const [weekStart, setWeekStart] = useState(() => startOfWeek(dayjs()));
  const from = weekStart.format('YYYY-MM-DD');
  const to = weekStart.add(6, 'day').format('YYYY-MM-DD');
  const cal = useCalendar(athleteId, from, to);
  // Jours de repos et exceptions de l'athlète : grisés, sans changer le calendrier.
  const care = useCare(athleteId);
  const race = nextRace(useGoals(athleteId).data?.races, dayjs().format('YYYY-MM-DD'));
  const { create } = useEventMutations();
  const today = dayjs().format('YYYY-MM-DD');
  // Événement ouvert dans sa feuille, et la sortie qui le réalise (lien « Voir la sortie réalisée »).
  const [editing, setEditing] = useState<{ event: AppEvent; activityId?: string | null } | null>(null);
  const activityLink = useActivityLink();
  const [editingInitialDate, setEditingInitialDate] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [restRange, setRestRange] = useState(false);
  const [addingDay, setAddingDay] = useState<dayjs.Dayjs | null>(null);
  const [showCopyWeek, setShowCopyWeek] = useState(false);
  const [copyingWeek, setCopyingWeek] = useState(false);
  const [copyingBlock, setCopyingBlock] = useState(false);
  const [resyncError, setResyncError] = useState<string | null>(null);
  const [view, setView] = useState<'semaine' | 'mois' | 'equipe'>(() => {
    const v = searchParams.get('vue');
    if (v === 'mois') return 'mois';
    if (v === 'equipe') return 'equipe';
    return 'semaine';
  });

  const events = useMemo(() => (cal.data?.events ?? []) as AppEvent[], [cal.data?.events]);
  const doneIds = useMemo(() => new Set(cal.data?.doneEventIds ?? []), [cal.data?.doneEventIds]);
  const activityByEvent = useMemo(() => cal.data?.activityByEvent ?? {}, [cal.data?.activityByEvent]);
  // Sorties appariées à une séance : elles s'ouvrent depuis la séance, pas en « hors plan ».
  const pairedActivities = useMemo(() => new Set(Object.values(activityByEvent)), [activityByEvent]);

  // Calcul de la charge semaine : une seule fois
  const weekLoadData = useMemo(() => weekLoad(events, cal.data?.activities ?? [], from, to), [events, cal.data?.activities, from, to]);

  const days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = weekStart.add(i, 'day');
      const key = d.format('YYYY-MM-DD');
      const onDay = (e: AppEvent) => e.start_date_local.startsWith(key);
      // Plusieurs séances un même jour : sans heure d'abord, puis par heure.
      const planned = byTime(events.filter((e) => e.category === 'WORKOUT' && onDay(e)));
      const meetings = byTime(events.filter((e) => isMeeting(e) && onDay(e)));
      const races = events.filter((e) => e.category?.startsWith('RACE_') && onDay(e));
      const notes = events.filter((e) => isPlainNote(e) && onDay(e));
      const rests = events.filter((e) => isPrescribedRest(e) && onDay(e));
      const done = (cal.data?.activities ?? []).filter((a) => a.start_date_local.startsWith(key) && !pairedActivities.has(String(a.id)));
      return { d, key, planned, meetings, races, notes, rests, done };
    });
  }, [weekStart, events, cal.data?.activities, pairedActivities]);

  // Statistiques pour la sous-ligne de charge
  const missedCount = useMemo(() => {
    return events.filter((e) => e.category === 'WORKOUT' && e.start_date_local.slice(0, 10) < today && !doneIds.has(String(e.id))).length;
  }, [events, doneIds, today]);

  const upcomingCount = useMemo(() => {
    return events.filter((e) => e.category === 'WORKOUT' && e.start_date_local.slice(0, 10) >= today && !doneIds.has(String(e.id))).length;
  }, [events, doneIds, today]);

  const plannedDuration = useMemo(() => {
    let totalSecs = 0;
    for (const e of events) {
      if (e.category === 'WORKOUT' && inRange(e.start_date_local, from, to)) {
        totalSecs += plannedOf(e).seconds;
      }
    }
    return totalSecs;
  }, [events, from, to]);

  const selectedDay = today >= from && today <= to ? dayjs(today) : weekStart;

  /** Reporter : la feuille s'ouvre sur le prochain jour libre (ni séance, ni repos prescrit, ni indisponibilité). */
  const postpone = (e: AppEvent, key: string) => {
    const busy = new Set([...events.filter((x) => x.category === 'WORKOUT').map((x) => x.start_date_local.slice(0, 10)), ...prescribedRestDays(events)]);
    const nextDay = care.data ? nextFreeDay(key, busy, (day) => !isDayOpen(day, care.data!), 14) : null;
    setEditing({ event: e });
    setEditingInitialDate(nextDay);
  };

  // Carte « Aujourd'hui » (maquette T, athlète, téléphone) : la première séance du jour pas encore faite.
  // Sur ordinateur, les sept colonnes montrent déjà le jour en entier.
  const todayDay = fixed && !isWideScreen ? days.find((x) => x.key === today) : undefined;
  const todayEvent = todayDay?.planned.find((e) => e.id == null || !doneIds.has(String(e.id)));


  const doCopyWeek = async () => {
    if (!athleteId) return;
    setCopyingWeek(true);
    try {
      const workouts = shiftWorkouts(events, 7);
      for (const workout of workouts) {
        await create.mutateAsync({ athleteId, body: workout });
      }
      setShowCopyWeek(false);
    } catch (err) {
      setResyncError((err as Error).message);
    } finally {
      setCopyingWeek(false);
    }
  };

  const handleViewChange = (newView: typeof view) => {
    setView(newView);
    if (newView === 'mois') {
      setSearchParams((p) => ({ ...Object.fromEntries(p), vue: 'mois' }));
    } else if (newView === 'equipe') {
      setSearchParams((p) => ({ ...Object.fromEntries(p), vue: 'equipe' }));
    } else {
      const p = Object.fromEntries(searchParams);
      delete p.vue;
      setSearchParams(p);
    }
  };

  const handlePickAthlete = (id: string) => {
    setPicked(id);
    if (!fixed) {
      setSearchParams((p) => ({ ...Object.fromEntries(p), athlete: id }));
    }
  };

  return (
    <Page
      wide
      title={fixed?.title ?? 'Calendrier'}
      account={account ?? !fixed}
      actions={
        athleteId ? (
          <button type="button" onClick={() => setAdding(true)} aria-label="Ajouter au calendrier" style={{ color: 'var(--tint)', minWidth: 44, minHeight: 44, display: 'grid', placeItems: 'center' }}>
            <Plus size={24} />
          </button>
        ) : undefined
      }
      header={
        !fixed && athletes.length > 0 && view !== 'equipe' ? (
          <AthletePicker athletes={athletes} picked={athleteId ?? null} onPick={handlePickAthlete} />
        ) : undefined
      }
    >
      <Segmented<'semaine' | 'mois' | 'equipe'> label="Vue" value={view} onChange={handleViewChange} options={
        fixed
          ? [
              { value: 'semaine', label: 'Semaine' },
              { value: 'mois', label: 'Mois' },
            ]
          : [
              { value: 'semaine', label: 'Semaine' },
              { value: 'mois', label: 'Mois' },
              { value: 'equipe', label: 'Équipe' },
            ]
      } />

      {view === 'semaine' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '12px 0 8px' }}>
            <button type="button" aria-label="Semaine précédente" onClick={() => setWeekStart((w) => w.subtract(7, 'day'))} style={{ color: 'var(--tint)', minWidth: 44, minHeight: 44 }}>
              <ChevronLeft size={24} />
            </button>
            <div style={{ textAlign: 'center' }}>
              <div className="headline">
                {weekStart.format('D MMM')} – {weekStart.add(6, 'day').format('D MMM')}
              </div>
              {raceWeekLabel(from, race) && <div className="footnote secondary">{raceWeekLabel(from, race)}</div>}
              {weekStart.startOf('week').format('YYYY-MM-DD') !== startOfWeek(dayjs()).format('YYYY-MM-DD') && (
                <button onClick={() => setWeekStart(startOfWeek(dayjs()))} style={{ color: 'var(--tint)', fontSize: 13, fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer' }}>
                  Cette semaine
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              {!fixed && (
                <button type="button" aria-label="Actions de la semaine" onClick={() => setShowCopyWeek(true)} style={{ color: 'var(--tint)', minWidth: 44, minHeight: 44, display: 'grid', placeItems: 'center' }}>
                  <MoreVertical size={24} />
                </button>
              )}
              <button type="button" aria-label="Semaine suivante" onClick={() => setWeekStart((w) => w.add(7, 'day'))} style={{ color: 'var(--tint)', minWidth: 44, minHeight: 44 }}>
                <ChevronRight size={24} />
              </button>
            </div>
          </div>

          {cal.data && (
            <div style={{ background: 'var(--cell)', borderRadius: 'var(--radius)', padding: '12px 14px', margin: '6px 0 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15 }}>
                <span>Charge de la semaine</span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  <b>{formatLoad(weekLoadData.done)}</b>
                  {/* Charge prévue inconnue (séances sans structure) : pas de « / 0 ». */}
                  {weekLoadData.planned > 0 && <span style={{ color: 'var(--label-2)' }}> / {formatLoad(weekLoadData.planned)} prévue</span>}
                </span>
              </div>
              <div style={{ height: 8, borderRadius: 4, background: 'rgba(118, 118, 128, .24)', position: 'relative', overflow: 'hidden' }}>
                <span style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: weekLoadData.planned > 0 ? `${Math.min(100, (weekLoadData.done / weekLoadData.planned) * 100)}%` : 0,
                  background: 'repeating-linear-gradient(45deg, rgba(255, 159, 10, .9) 0 4px, rgba(255, 159, 10, .5) 4px 8px)',
                }} />
              </div>
              <div style={{ fontSize: 13, color: 'var(--label-2)' }}>
                {missedCount > 0 && `${missedCount} séance${missedCount > 1 ? 's' : ''} manquée${missedCount > 1 ? 's' : ''} · `}
                {upcomingCount} à venir{plannedDuration > 0 && ` · ${formatHours(plannedDuration)} prévues`}
              </div>
            </div>
          )}

          {todayDay && todayEvent && (
            <TodayCard
              date={today}
              event={todayEvent}
              meetings={todayDay.meetings}
              locked={todayEvent.createdBy === 'coach'}
              onPostpone={() => postpone(todayEvent, today)}
              onOpen={() => setEditing({ event: todayEvent, activityId: todayEvent.id != null ? activityByEvent[String(todayEvent.id)] : undefined })}
              onOpenMeeting={(m) => setEditing({ event: m })}
            />
          )}

          {/* Une colonne par jour sur grand écran (styles.css, .week-days). */}
          <div className="week-days" style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '16px 0' }}>
            {days.map((day) => {
              // Aujourd'hui : ce que la carte montre déjà (sa séance, les débriefings) n'est pas répété dans la liste.
              const inCard = day.key === today && todayEvent != null;
              const { d, key, races, notes, rests, done } = day;
              const planned = inCard ? day.planned.filter((e) => e !== todayEvent) : day.planned;
              const meetings = inCard ? [] : day.meetings;
              if (inCard && planned.length + races.length + notes.length + rests.length + done.length === 0) return null;
              const status = care.data ? dayStatus(key, care.data) : null;
              const isToday = key === today;
              // La séance de la carte compte : pas de « Repos habituel » ni de « Ajouter » en grand ce jour-là.
              const hasEvents = inCard || planned.length > 0 || meetings.length > 0 || races.length > 0 || notes.length > 0 || rests.length > 0;

              return (
                <div key={key} className="week-day" style={{ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr) 36px', gap: 8, alignItems: 'start' }}>
                  {/* Colonne gauche : jour et numéro */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 10, fontSize: 12, color: 'var(--label-2)' }}>
                    <div style={{ fontSize: 12 }}>{dayShort(key)}</div>
                    <div
                      className="tabular-nums"
                      style={{
                        fontSize: isToday ? 17 : 20,
                        fontWeight: 600,
                        color: isToday ? '#fff' : 'var(--label-1)',
                        width: isToday ? 34 : 'auto',
                        height: isToday ? 34 : 'auto',
                        borderRadius: isToday ? '50%' : 0,
                        background: isToday ? 'var(--tint)' : 'transparent',
                        display: 'grid',
                        placeItems: 'center',
                        marginTop: 2,
                      }}
                    >
                      {d.date()}
                    </div>
                  </div>

                  {/* Colonne droite : événements */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {/* Statut du jour (repos/indisponible) */}
                    {status && !hasEvents && (
                      <div style={{ background: 'var(--fill)', borderRadius: 12, padding: '10px 12px', fontSize: 13, color: 'var(--label-2)' }}>
                        {status === 'repos' ? 'Repos habituel' : 'Indisponible'}
                      </div>
                    )}

                    {/* Séances */}
                    {planned.map((e, i) => {
                      const made = e.id != null && doneIds.has(String(e.id));
                      const missed = !made && key < today;
                      const sport = sessionSportOf(e.type);
                      // Renfo, mobilité, autre : des consignes en texte, pas des paliers.
                      const steps = e.description && isEndurance(sport) ? parseWorkout(e.description) : [];
                      const stats = workoutStats(steps);
                      const time = eventTime(e);

                      const activityId = e.id != null ? activityByEvent[String(e.id)] : undefined;

                      return (
                        <div key={`p${String(e.id ?? i)}`} className="planned-card" style={{ background: 'var(--cell)', borderRadius: 12, display: 'flex', alignItems: 'flex-start' }}>
                          <button
                            type="button"
                            className="pressable"
                            aria-label={`${e.name ?? 'Séance'}${made ? ', faite' : missed ? ', manquée' : ''} : ouvrir`}
                            onClick={() => setEditing({ event: e, activityId })}
                            style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', color: 'inherit' }}
                          >
                            <span style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
                              {made ? (
                                <Check size={16} color="var(--green)" aria-hidden style={{ flexShrink: 0 }} />
                              ) : missed ? (
                                <X size={16} color="var(--red)" aria-hidden style={{ flexShrink: 0 }} />
                              ) : (
                                <span style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid var(--tint)', flexShrink: 0 }} aria-hidden />
                              )}
                              {time && <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--label-2)', flexShrink: 0 }}>{time}</span>}
                              {sport !== 'Ride' ? <EntryIcon choice={sport} size={15} /> : null}
                              <span style={{ flex: 1, minWidth: 0, fontSize: 16, overflowWrap: 'anywhere' }}>{e.name ?? 'Séance'}</span>
                              {e.seriesId && <Repeat size={13} color="var(--label-2)" aria-label="Séance récurrente" style={{ flexShrink: 0 }} />}
                              {fixed && e.createdBy === 'coach' && <Lock size={12} color="var(--label-3)" aria-label="Prévue par ton coach" style={{ flexShrink: 0 }} />}
                            </span>
                            {stats.seconds > 0 ? (
                              <span className="tabular-nums" style={{ fontSize: 13, color: 'var(--label-2)' }}>
                                {formatDuration(stats.seconds)} · charge {formatLoad(stats.load)}
                              </span>
                            ) : !isEndurance(sport) && e.durationSec ? (
                              <span className="tabular-nums" style={{ fontSize: 13, color: 'var(--label-2)' }}>
                                {formatMinutes(e.durationSec)}
                                {e.targetRpe ? ` · effort ${e.targetRpe}` : ''}
                              </span>
                            ) : null}
                            {steps.length > 0 && isEndurance(sport) && <span style={{ display: 'block', width: '100%' }}><WorkoutProfile steps={steps} sport={sport} height={22} /></span>}
                          </button>
                          {missed && (
                            <button
                              type="button"
                              // Un jour sans autre séance ni repos est proposé ; la feuille permet ensuite n'importe quel jour.
                              onClick={() => postpone(e, key)}
                              className="planned-postpone"
                              style={{ background: 'none', border: 'none', color: 'var(--tint)', fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: '0 12px', minHeight: 44 }}
                            >
                              Reporter
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {/* Débriefings et appels avec le coach */}
                    {meetings.map((e) => {
                      const time = eventTime(e);
                      return (
                        <button
                          type="button"
                          className="pressable"
                          key={`m${String(e.id)}`}
                          aria-label={`Débriefing ${e.name ?? ''}${time ? ` à ${time}` : ''} : ouvrir`}
                          onClick={() => setEditing({ event: e })}
                          style={{ background: 'var(--cell)', borderRadius: 12, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', color: 'inherit', minHeight: 44 }}
                        >
                          <MessageSquare size={16} color="var(--indigo)" aria-hidden style={{ flexShrink: 0 }} />
                          {time && <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--label-2)', flexShrink: 0 }}>{time}</span>}
                          <span style={{ flex: 1, minWidth: 0, fontSize: 16 }}>{e.name ?? 'Débriefing'}</span>
                          {e.seriesId && <Repeat size={13} color="var(--label-2)" aria-label="Récurrent" style={{ flexShrink: 0 }} />}
                          <span style={{ fontSize: 13, color: 'var(--label-2)', flexShrink: 0 }}>Débriefing</span>
                        </button>
                      );
                    })}

                    {/* Compétitions */}
                    {races.map((e) => (
                      <button
                        type="button"
                        className="pressable"
                        key={`r${String(e.id)}`}
                        aria-label={`${e.name ?? 'Compétition'} : ouvrir`}
                        onClick={() => setEditing({ event: e })}
                        style={{ background: 'var(--cell)', borderRadius: 12, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 4, textAlign: 'left', color: 'inherit', minHeight: 44 }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Flag size={16} color="var(--orange)" aria-label="Compétition" style={{ flexShrink: 0 }} />
                          <span style={{ flex: 1, fontSize: 16 }}>{e.name ?? 'Compétition'}</span>
                          {e.racePriority && (
                            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--orange)', background: 'rgba(255, 159, 10, .16)', borderRadius: 5, padding: '2px 6px', flexShrink: 0 }}>
                              {e.racePriority}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--label-2)' }}>
                          {[e.racePriority ? `Priorité ${e.racePriority}` : null, formatRaceDistance(e.raceDistanceM ?? null)].filter(Boolean).join(' · ') || 'Compétition'}
                        </div>
                        {e.raceGoal && <div style={{ fontSize: 13, color: 'var(--label-2)' }}>{e.raceGoal}</div>}
                      </button>
                    ))}

                    {/* Repos prescrits par le coach (l'athlète les voit en lecture seule) */}
                    {rests.map((e) => (
                      <RestCard key={`rest${String(e.id)}`} event={e} onEdit={fixed ? undefined : () => setEditing({ event: e })} />
                    ))}

                    {/* Notes */}
                    {notes.map((e) => (
                      <button
                        type="button"
                        className="pressable"
                        key={`n${String(e.id)}`}
                        aria-label={`Note ${e.name ?? ''} : ouvrir`}
                        onClick={() => setEditing({ event: e })}
                        style={{ background: 'var(--cell)', borderRadius: 12, padding: '10px 12px', fontSize: 13, textAlign: 'left', color: 'inherit', minHeight: 44 }}
                      >
                        {e.name ?? 'Note'}
                      </button>
                    ))}

                    {/* Sorties hors plan (non appariées à une séance) : ouvrent leur fiche */}
                    {athleteId && done.map((a) => {
                      const link = activityLink(athleteId, String(a.id));
                      return (
                        <Link
                          key={a.id}
                          to={link.to}
                          state={link.state}
                          viewTransition
                          onClick={() => setNavDirection('forward')}
                          className="pressable"
                          style={{ background: 'var(--cell)', borderRadius: 12, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 4, color: 'inherit', textDecoration: 'none' }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Check size={16} color="var(--label-2)" style={{ flexShrink: 0 }} aria-hidden />
                            <span style={{ flex: 1, fontSize: 16 }}>{a.name ?? 'Sortie'}</span>
                            <ChevronRight size={16} color="var(--label-3)" aria-hidden style={{ flexShrink: 0 }} />
                          </div>
                          <div style={{ fontSize: 13, color: 'var(--label-2)' }}>Hors plan · {formatDuration(a.moving_time)}</div>
                        </Link>
                      );
                    })}

                    {/* Bouton Ajouter si jour libre et sans événement */}
                    {!hasEvents && !status && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdding(true);
                          setAddingDay(d);
                        }}
                        style={{
                          background: 'transparent',
                          border: '1px dashed rgba(10, 132, 255, .6)',
                          borderRadius: 12,
                          color: 'var(--tint)',
                          fontSize: 15,
                          fontWeight: 600,
                          minHeight: 44,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          cursor: 'pointer',
                          padding: '10px 12px',
                        }}
                      >
                        <Plus size={16} />
                        Ajouter
                      </button>
                    )}
                  </div>

                  {/* « + » sur un jour déjà rempli : plusieurs séances par jour (maquette Q). Jour vide : « Ajouter » suffit. */}
                  {hasEvents || status ? (
                  <button
                    type="button"
                    className="pressable"
                    aria-label={`Ajouter le ${d.format('dddd D MMMM')}`}
                    onClick={() => {
                      setAdding(true);
                      setAddingDay(d);
                    }}
                    style={{ minHeight: 44, display: 'grid', placeItems: 'center', color: 'var(--tint)' }}
                  >
                    <Plus size={20} aria-hidden />
                  </button>
                  ) : (
                    <span className="week-day-spacer" aria-hidden />
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {cal.isLoading && <SkeletonList rows={4} avatar={false} />}
      {cal.error && <Placeholder title="Calendrier indisponible">{cal.error.message}</Placeholder>}
      {resyncError && (
        <p role="alert" className="footnote" style={{ color: 'var(--red)', margin: '12px 4px 0' }}>
          {resyncError}
        </p>
      )}

      {view === 'mois' && (
        athleteId ? (
          <MonthPanel
            athleteId={athleteId}
            unavailable={(day) => (care.data ? dayStatus(day, care.data) : null)}
            onEdit={(e, activityId) => setEditing({ event: e, activityId })}
            restEditable={!fixed}
          />
        ) : null
      )}

      {view === 'equipe' && (isWideScreen ? <TeamPlanningWide /> : <TeamPlanning />)}

      {editing && athleteId && isPrescribedRest(editing.event) && (
        <RestSheet key={String(editing.event.id)} athleteId={athleteId} event={editing.event} weekStart={weekStart} onClose={() => setEditing(null)} />
      )}
      {editing && athleteId && !isPrescribedRest(editing.event) && (
        <EditEventSheet
          key={String(editing.event.id)}
          athleteId={athleteId}
          event={editing.event}
          activityId={editing.activityId}
          weekStart={weekStart}
          initialDate={editingInitialDate ?? undefined}
          locked={Boolean(fixed) && editing.event.createdBy === 'coach'}
          onClose={() => {
            setEditing(null);
            setEditingInitialDate(null);
          }}
        />
      )}
      {adding && athleteId && <NewEventSheet athleteId={athleteId} athleteName={fixed ? undefined : athletes.find((a) => a.id === athleteId)?.name} weekStart={weekStart} defaultDay={addingDay ?? selectedDay} allowRest={!fixed} onClose={() => { setAdding(false); setAddingDay(null); }} />}

      {showCopyWeek && (
        <Sheet open onClose={() => setShowCopyWeek(false)} title="Actions de la semaine">
          <div style={{ marginBottom: 16 }}>
            <button
              type="button"
              className="button tinted block pressable"
              style={{ minHeight: 44, marginBottom: 16 }}
              onClick={() => (setShowCopyWeek(false), setRestRange(true))}
            >
              Prescrire du repos sur une période…
            </button>
            {events.some((e) => e.category === 'WORKOUT') && (
              <>
                <p style={{ fontSize: 15, margin: '0 0 12px' }}>
                  {events.filter((e) => e.category === 'WORKOUT').length} séance{events.filter((e) => e.category === 'WORKOUT').length > 1 ? 's' : ''} seront ajoutées du {weekStart.add(7, 'day').format('D MMM')} au {weekStart.add(13, 'day').format('D MMM')}.
                </p>
                <button
                  type="button"
                  onClick={doCopyWeek}
                  disabled={copyingWeek}
                  style={{
                    width: '100%',
                    height: 44,
                    borderRadius: 'var(--radius)',
                    background: 'var(--tint)',
                    color: '#fff',
                    fontSize: 16,
                    fontWeight: 600,
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  {copyingWeek ? 'Copie en cours…' : 'Copier'}
                </button>
                <button
                  type="button"
                  className="button tinted block pressable"
                  style={{ marginTop: 8, minHeight: 44 }}
                  disabled={copyingWeek}
                  onClick={() => (setShowCopyWeek(false), setCopyingBlock(true))}
                >
                  Dupliquer un bloc de semaines…
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowCopyWeek(false)}
              disabled={copyingWeek}
              style={{
                width: '100%',
                height: 44,
                borderRadius: 'var(--radius)',
                background: 'transparent',
                color: 'var(--label-1)',
                fontSize: 16,
                border: 'none',
                cursor: 'pointer',
                marginTop: 8,
              }}
            >
              Annuler
            </button>
          </div>
        </Sheet>
      )}
      {restRange && athleteId && (
        <RestRangeSheet
          athleteId={athleteId}
          athleteName={athletes.find((a) => a.id === athleteId)?.name}
          defaultFrom={(today >= from && today <= to ? dayjs(today).add(1, 'day') : weekStart).format('YYYY-MM-DD')}
          events={events}
          onClose={() => setRestRange(false)}
        />
      )}
      {copyingBlock && athleteId && <BlockCopySheet athleteId={athleteId} monday={from} athletes={athletes} onClose={() => setCopyingBlock(false)} />}
    </Page>
  );
}

function startOfWeek(d: dayjs.Dayjs): dayjs.Dayjs {
  // Semaine du lundi au dimanche.
  const offset = (d.day() + 6) % 7;
  return d.subtract(offset, 'day').startOf('day');
}

/** Date locale (« 2026-11-29T10:00:00 ») comprise entre deux jours inclus (« 2026-11-23 » → « 2026-11-29 »). */
function inRange(local: string, from: string, to: string): boolean {
  const day = local.slice(0, 10);
  return day >= from && day <= to;
}

