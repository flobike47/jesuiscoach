import { del, get, post, put } from '@/services/api';
import type { PlannedEvent, Group, TeamCalendar } from '@/types';
import type { SessionSport } from '@/lib/sessionType';

/**
 * Calendrier stocké dans l'app (phase C) : séances, compétitions, notes,
 * objectifs et vue « Aujourd'hui » du coach. Le BFF renvoie les événements
 * avec des champs en plus de ceux d'Intervals.icu (voir docs/plans/C-calendrier.md).
 */

/** `rest` : repos prescrit par le coach ; `meeting` : débriefing ou appel (tous deux en NOTE chez Intervals.icu). */
export type EventKind = 'workout' | 'race' | 'note' | 'rest' | 'meeting';
export type RacePriority = 'A' | 'B' | 'C';
export type SyncStatus = 'pending' | 'synced' | 'error';

/** Événement du calendrier : forme Intervals.icu + champs de l'app. */
export interface AppEvent extends PlannedEvent {
  /** Identifiant de la ligne dans l'app (uuid). */
  appId?: string;
  kind?: EventKind;
  /** Heure facultative (HH:MM). */
  startTime?: string | null;
  /** Durée saisie d'une séance libre (renfo, mobilité, autre), en secondes. */
  durationSec?: number | null;
  /** Effort ressenti visé, de 1 à 10. */
  targetRpe?: number | null;
  racePriority?: RacePriority | null;
  raceDistanceM?: number | null;
  raceGoal?: string | null;
  origin?: 'app' | 'intervals';
  /** Qui l'a créé : une séance du coach se reporte, mais l'athlète ne la modifie ni ne la supprime. */
  createdBy?: 'athlete' | 'coach' | 'intervals';
  syncStatus?: SyncStatus;
  syncError?: string | null;
  /** Vue « Aujourd'hui » du coach : la séance est réalisée (appariée à une sortie). */
  done?: boolean;
  /** Occurrence d'une série récurrente. */
  seriesId?: string | null;
  /** Occurrence modifiée seule : la série ne la modifie plus. */
  seriesDetached?: boolean;
}

/** Série récurrente : gabarit + règle (0 = lundi … 6 = dimanche). */
export interface SeriesInput {
  kind: 'workout' | 'meeting';
  sport?: SessionSport | null;
  name: string;
  description?: string | null;
  startTime?: string | null;
  durationSec?: number | null;
  targetRpe?: number | null;
  weekdays: number[];
  startDay: string;
  /** 1 à 12. */
  weeks: number;
}

export interface Series extends Omit<SeriesInput, 'weeks'> {
  id: string;
  endDay: string;
  createdBy: 'athlete' | 'coach';
  stoppedAt: string | null;
  /** Occurrences à venir. */
  remaining?: number;
}

export interface SeriesCreated {
  series: Series;
  created: number;
  skipped: Array<{ day: string; reason: string }>;
  errors: Array<{ day: string; error: string }>;
}

export type SeriesPatch = Omit<EventPatch, 'date'>;

/** Série de l'équipe (onglet Récurrences du coach). */
export interface TeamSeries extends Series {
  athleteId: string;
  athleteName: string;
}

export interface RestRangeInput {
  from: string;
  to: string;
  reason?: string | null;
  /** Retirer les séances prévues (non faites) de la période. */
  replace: boolean;
  /** Prévenir l'athlète par une notification (dates seulement, sans le motif). */
  notify?: boolean;
}

export interface EventInput {
  kind: EventKind;
  date: string;
  name: string;
  description?: string | null;
  sport?: SessionSport | null;
  startTime?: string | null;
  durationSec?: number | null;
  targetRpe?: number | null;
  racePriority?: RacePriority | null;
  raceDistanceM?: number | null;
  raceGoal?: string | null;
}

export type EventPatch = Partial<Omit<EventInput, 'kind'>>;

export type DayStatus = 'done' | 'planned' | 'missed' | 'rest' | 'extra';

export interface TeamDayAthlete {
  id: string;
  name: string;
  status: DayStatus | null;
  planned: AppEvent[];
  done: Array<{ id: string; name: string | null; type: string | null; moving_time: number | null; icu_training_load: number | null }>;
  error?: string;
}

export interface Race {
  id: string;
  name: string;
  date: string;
  racePriority: RacePriority;
  raceDistanceM: number | null;
  raceGoal: string | null;
  syncStatus: SyncStatus;
}

export type GoalMetric = 'ftp' | 'weight' | 'run_threshold' | 'swim_threshold' | 'vma' | 'weekly_hours' | 'other';

export interface Goal {
  id: string;
  title: string;
  metric: GoalMetric | null;
  targetValue: number | null;
  dueDay: string | null;
  raceId: string | null;
  achievedOn: string | null;
  note: string | null;
  createdBy: 'athlete' | 'coach';
  updatedAt: string;
}

export type GoalInput = Partial<Omit<Goal, 'id' | 'createdBy' | 'updatedAt'>> & { title?: string };

const base = (athleteId: string) => `/athletes/${encodeURIComponent(athleteId)}`;
const ev = (athleteId: string, eventId: string) => `${base(athleteId)}/events/${encodeURIComponent(eventId)}`;

export const calendarApi = {
  createEvent: (athleteId: string, body: EventInput) => post<{ event: AppEvent }>(`${base(athleteId)}/events`, body),
  updateEvent: (athleteId: string, eventId: string, body: EventPatch) => put<{ event: AppEvent }>(ev(athleteId, eventId), body),
  deleteEvent: (athleteId: string, eventId: string) => del<{ ok: boolean; error?: string }>(ev(athleteId, eventId)),
  resyncEvent: (athleteId: string, eventId: string) => post<{ event: AppEvent }>(`${ev(athleteId, eventId)}/resync`, {}),

  listSeries: (athleteId: string) => get<{ series: Series[] }>(`${base(athleteId)}/series`),
  createSeries: (athleteId: string, body: SeriesInput) => post<SeriesCreated>(`${base(athleteId)}/series`, body),
  /** « Celle-ci et les suivantes » à partir de `from`. */
  updateSeries: (athleteId: string, seriesId: string, from: string, body: SeriesPatch) =>
    put<{ updated: number; errors: Array<{ day: string; error: string }> }>(`${base(athleteId)}/series/${encodeURIComponent(seriesId)}?from=${from}`, body),
  /** Arrête la série à partir de `from` (occurrences à venir supprimées). */
  stopSeries: (athleteId: string, seriesId: string, from: string) =>
    del<{ removed: number; errors: Array<{ day: string; error: string }> }>(`${base(athleteId)}/series/${encodeURIComponent(seriesId)}?from=${from}`),

  teamSeries: () => get<{ series: TeamSeries[] }>('/team/series'),
  restRange: (athleteId: string, body: RestRangeInput) =>
    post<{ created: number; removed: number; errors: Array<{ day: string; error: string }>; notified?: boolean }>(`${base(athleteId)}/rest-range`, body),

  teamToday: (date: string) => get<{ date: string; athletes: TeamDayAthlete[] }>('/team/today', { date }),

  goals: (athleteId: string) => get<{ races: Race[]; goals: Goal[] }>(`${base(athleteId)}/goals`),
  createGoal: (athleteId: string, body: GoalInput & { title: string }) => post<Goal>(`${base(athleteId)}/goals`, body),
  updateGoal: (athleteId: string, goalId: string, body: GoalInput) => put<Goal>(`${base(athleteId)}/goals/${encodeURIComponent(goalId)}`, body),
  deleteGoal: (athleteId: string, goalId: string) => del<{ ok: true }>(`${base(athleteId)}/goals/${encodeURIComponent(goalId)}`),

  teamCalendar: (from: string, to: string) => get<TeamCalendar>('/team/calendar', { from, to }),
  groups: () => get<{ groups: Group[] }>('/groups'),
  createGroup: (body: { name: string; athleteIds: string[] }) => post<{ group: Group }>('/groups', body),
  updateGroup: (id: string, body: { name?: string; athleteIds?: string[] }) => put<{ group: Group }>(`/groups/${encodeURIComponent(id)}`, body),
  deleteGroup: (id: string) => del<{ ok: true }>(`/groups/${encodeURIComponent(id)}`),
};
