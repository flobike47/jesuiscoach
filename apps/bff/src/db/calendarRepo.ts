import { db } from './index.js';
import type { CalendarRow, CreatedBy, EventKind, EventOrigin, GoalInput, GoalMetric, GoalRow, RacePriority, SyncStatus } from '../lib/calendar.js';
import type { SessionSport } from '../lib/sport.js';
import type { SeriesInput, SeriesRow, SeriesTemplate } from '../lib/series.js';

/**
 * Requêtes du calendrier et des objectifs. Toutes filtrées par `user_id` :
 * c'est la barrière d'isolation (pas de RLS). Requêtes paramétrées.
 * Interface commune à la base (ici) et à la démo en mémoire (demoCalendar.ts).
 */

/** Ligne à insérer : tout sauf l'id et la date de mise à jour. */
export type NewCalendarRow = Omit<CalendarRow, 'id' | 'updatedAt'>;

export interface CalendarStore {
  /** Lignes dont le jour est dans [from, to]. */
  list(from: string, to: string): Promise<CalendarRow[]>;
  /** Par id de ligne (uuid) ou par id Intervals.icu. */
  find(ref: string): Promise<CalendarRow | null>;
  /** Insère ; null si `maxFuture` est atteint pour les jours à venir. */
  insert(row: NewCalendarRow, maxFuture: number): Promise<CalendarRow | null>;
  /** Remplace les champs modifiables d'une ligne (et met `updatedAt` à maintenant). */
  update(id: string, row: NewCalendarRow): Promise<CalendarRow | null>;
  remove(id: string): Promise<boolean>;
  /** Compétitions à partir de `from`, triées par jour. */
  races(from: string): Promise<CalendarRow[]>;
  raceExists(id: string): Promise<boolean>;
  goals(): Promise<GoalRow[]>;
  goal(id: string): Promise<GoalRow | null>;
  insertGoal(g: GoalInput, createdBy: 'athlete' | 'coach', max: number): Promise<GoalRow | null>;
  /* Séries récurrentes */
  insertSeries(s: SeriesInput, createdBy: 'athlete' | 'coach'): Promise<SeriesRow>;
  series(id: string): Promise<SeriesRow | null>;
  /** Séries non arrêtées dont la dernière occurrence est à partir de `from`. */
  activeSeries(from: string): Promise<SeriesRow[]>;
  updateSeriesTemplate(id: string, t: SeriesTemplate): Promise<SeriesRow | null>;
  /** Arrête la série : plus d'occurrence après `lastDay`. */
  stopSeries(id: string, lastDay: string): Promise<SeriesRow | null>;
  /** Occurrences de la série à partir de `from`, par jour. */
  seriesRows(seriesId: string, from: string): Promise<CalendarRow[]>;
  updateGoal(id: string, g: GoalInput): Promise<GoalRow | null>;
  deleteGoal(id: string): Promise<boolean>;
}

interface CalRow {
  id: string;
  kind: EventKind;
  sport: SessionSport | null;
  day: string;
  start_time: string | null;
  duration_sec: number | null;
  target_rpe: number | null;
  name: string;
  description: string | null;
  race_priority: RacePriority | null;
  race_distance_m: number | null;
  race_goal: string | null;
  origin: EventOrigin;
  intervals_id: string | null;
  sync_status: SyncStatus;
  sync_error: string | null;
  created_by: CreatedBy;
  series_id: string | null;
  series_detached: boolean;
  updated_at: Date;
}

const CAL_COLS = `id, kind, sport, to_char(day, 'YYYY-MM-DD') as day, to_char(start_time, 'HH24:MI') as start_time, duration_sec, target_rpe, name, description, race_priority, race_distance_m, race_goal,
  origin, intervals_id, sync_status, sync_error, created_by, series_id, series_detached, updated_at`;

const calOf = (r: CalRow): CalendarRow => ({
  id: r.id,
  kind: r.kind,
  sport: r.sport,
  day: r.day,
  startTime: r.start_time,
  durationSec: r.duration_sec,
  targetRpe: r.target_rpe,
  name: r.name,
  description: r.description,
  racePriority: r.race_priority,
  raceDistanceM: r.race_distance_m,
  raceGoal: r.race_goal,
  origin: r.origin,
  intervalsId: r.intervals_id,
  syncStatus: r.sync_status,
  syncError: r.sync_error,
  createdBy: r.created_by,
  seriesId: r.series_id,
  seriesDetached: r.series_detached,
  updatedAt: new Date(r.updated_at).toISOString(),
});

interface SeriesDbRow {
  id: string;
  created_by: 'athlete' | 'coach';
  kind: 'workout' | 'meeting';
  sport: SessionSport | null;
  name: string;
  description: string | null;
  start_time: string | null;
  duration_sec: number | null;
  target_rpe: number | null;
  weekdays: number[];
  start_day: string;
  end_day: string;
  stopped_at: Date | null;
  updated_at: Date;
}

const SERIES_COLS = `id, created_by, kind, sport, name, description, to_char(start_time, 'HH24:MI') as start_time, duration_sec, target_rpe,
  weekdays, to_char(start_day, 'YYYY-MM-DD') as start_day, to_char(end_day, 'YYYY-MM-DD') as end_day, stopped_at, updated_at`;

const seriesOf = (r: SeriesDbRow): SeriesRow => ({
  id: r.id,
  createdBy: r.created_by,
  kind: r.kind,
  sport: r.sport,
  name: r.name,
  description: r.description,
  startTime: r.start_time,
  durationSec: r.duration_sec,
  targetRpe: r.target_rpe,
  weekdays: r.weekdays.map(Number),
  startDay: r.start_day,
  endDay: r.end_day,
  stoppedAt: r.stopped_at ? new Date(r.stopped_at).toISOString() : null,
  updatedAt: new Date(r.updated_at).toISOString(),
});

interface GoalDbRow {
  id: string;
  title: string;
  metric: GoalMetric | null;
  target_value: string | number | null;
  due_day: string | null;
  race_id: string | null;
  achieved_on: string | null;
  note: string | null;
  created_by: 'athlete' | 'coach';
  updated_at: Date;
}

const GOAL_COLS = `id, title, metric, target_value, to_char(due_day, 'YYYY-MM-DD') as due_day, race_id,
  to_char(achieved_on, 'YYYY-MM-DD') as achieved_on, note, created_by, updated_at`;

const goalOf = (r: GoalDbRow): GoalRow => ({
  id: r.id,
  title: r.title,
  metric: r.metric,
  targetValue: r.target_value == null ? null : Number(r.target_value),
  dueDay: r.due_day,
  raceId: r.race_id,
  achievedOn: r.achieved_on,
  note: r.note,
  createdBy: r.created_by,
  updatedAt: new Date(r.updated_at).toISOString(),
});

export function dbCalendarStore(userId: string): CalendarStore {
  const d = db();
  return {
    async list(from, to) {
      const { rows } = await d.query<CalRow>(
        `select ${CAL_COLS} from calendar_events where user_id = $1 and day between $2 and $3 order by day, start_time nulls first, created_at, id`,
        [userId, from, to],
      );
      return rows.map(calOf);
    },

    async find(ref) {
      const { rows } = await d.query<CalRow>(
        `select ${CAL_COLS} from calendar_events where user_id = $1 and (id::text = $2 or intervals_id = $2) limit 1`,
        [userId, ref],
      );
      return rows[0] ? calOf(rows[0]) : null;
    },

    async insert(r, maxFuture) {
      const { rows } = await d.query<CalRow>(
        `insert into calendar_events (user_id, kind, sport, day, name, description, race_priority, race_distance_m, race_goal,
            origin, intervals_id, sync_status, sync_error, created_by, start_time, duration_sec, target_rpe, series_id, series_detached)
         select $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $16::time, $17, $18,
                (select id from calendar_series where id = $19::uuid and user_id = $1), $20
         where (select count(*) from calendar_events where user_id = $1 and day >= current_date) < $15
            or $4::date < current_date
         returning ${CAL_COLS}`,
        [userId, r.kind, r.sport, r.day, r.name, r.description, r.racePriority, r.raceDistanceM, r.raceGoal, r.origin, r.intervalsId, r.syncStatus, r.syncError, r.createdBy, maxFuture, r.startTime, r.durationSec, r.targetRpe, r.seriesId, r.seriesDetached],
      );
      return rows[0] ? calOf(rows[0]) : null;
    },

    async update(id, r) {
      const { rows } = await d.query<CalRow>(
        `update calendar_events set kind = $3, sport = $4, day = $5, name = $6, description = $7, race_priority = $8,
            race_distance_m = $9, race_goal = $10, intervals_id = $11, sync_status = $12, sync_error = $13,
            start_time = $14::time, duration_sec = $15, target_rpe = $16, series_detached = $17, updated_at = now()
         where user_id = $1 and id = $2
         returning ${CAL_COLS}`,
        [userId, id, r.kind, r.sport, r.day, r.name, r.description, r.racePriority, r.raceDistanceM, r.raceGoal, r.intervalsId, r.syncStatus, r.syncError, r.startTime, r.durationSec, r.targetRpe, r.seriesDetached],
      );
      return rows[0] ? calOf(rows[0]) : null;
    },

    async remove(id) {
      const res = await d.query('delete from calendar_events where user_id = $1 and id = $2', [userId, id]);
      return (res.rowCount ?? res.affectedRows ?? 0) > 0;
    },

    async races(from) {
      const { rows } = await d.query<CalRow>(
        `select ${CAL_COLS} from calendar_events where user_id = $1 and kind = 'race' and day >= $2 order by day, id`,
        [userId, from],
      );
      return rows.map(calOf);
    },

    async raceExists(id) {
      const { rows } = await d.query(`select 1 from calendar_events where user_id = $1 and id = $2 and kind = 'race'`, [userId, id]);
      return rows.length > 0;
    },

    async insertSeries(s, createdBy) {
      const { rows } = await d.query<SeriesDbRow>(
        `insert into calendar_series (user_id, created_by, kind, sport, name, description, start_time, duration_sec, target_rpe, weekdays, start_day, end_day)
         values ($1, $2, $3, $4, $5, $6, $7::time, $8, $9, $10::smallint[], $11, $12)
         returning ${SERIES_COLS}`,
        [userId, createdBy, s.kind, s.sport, s.name, s.description, s.startTime, s.durationSec, s.targetRpe, s.weekdays, s.startDay, s.endDay],
      );
      return seriesOf(rows[0]);
    },

    async series(id) {
      const { rows } = await d.query<SeriesDbRow>(`select ${SERIES_COLS} from calendar_series where user_id = $1 and id::text = $2`, [userId, id]);
      return rows[0] ? seriesOf(rows[0]) : null;
    },

    async activeSeries(from) {
      const { rows } = await d.query<SeriesDbRow>(
        `select ${SERIES_COLS} from calendar_series where user_id = $1 and stopped_at is null and end_day >= $2 order by start_day, created_at, id`,
        [userId, from],
      );
      return rows.map(seriesOf);
    },

    async updateSeriesTemplate(id, t) {
      const { rows } = await d.query<SeriesDbRow>(
        `update calendar_series set sport = $3, name = $4, description = $5, start_time = $6::time, duration_sec = $7, target_rpe = $8, updated_at = now()
         where user_id = $1 and id = $2
         returning ${SERIES_COLS}`,
        [userId, id, t.sport, t.name, t.description, t.startTime, t.durationSec, t.targetRpe],
      );
      return rows[0] ? seriesOf(rows[0]) : null;
    },

    async stopSeries(id, lastDay) {
      const { rows } = await d.query<SeriesDbRow>(
        `update calendar_series set stopped_at = now(), end_day = greatest(start_day, least(end_day, $3::date)), updated_at = now()
         where user_id = $1 and id = $2
         returning ${SERIES_COLS}`,
        [userId, id, lastDay],
      );
      return rows[0] ? seriesOf(rows[0]) : null;
    },

    async seriesRows(seriesId, from) {
      const { rows } = await d.query<CalRow>(
        `select ${CAL_COLS} from calendar_events where user_id = $1 and series_id = $2 and day >= $3 order by day, start_time nulls first, id`,
        [userId, seriesId, from],
      );
      return rows.map(calOf);
    },

    async goals() {
      const { rows } = await d.query<GoalDbRow>(`select ${GOAL_COLS} from goals where user_id = $1 order by due_day nulls last, created_at, id`, [userId]);
      return rows.map(goalOf);
    },

    async goal(id) {
      const { rows } = await d.query<GoalDbRow>(`select ${GOAL_COLS} from goals where user_id = $1 and id = $2`, [userId, id]);
      return rows[0] ? goalOf(rows[0]) : null;
    },

    async insertGoal(g, createdBy, max) {
      const { rows } = await d.query<GoalDbRow>(
        `insert into goals (user_id, title, metric, target_value, due_day, race_id, achieved_on, note, created_by)
         select $1, $2, $3, $4, $5, $6, $7, $8, $9
         where (select count(*) from goals where user_id = $1) < $10
         returning ${GOAL_COLS}`,
        [userId, g.title, g.metric, g.targetValue, g.dueDay, g.raceId, g.achievedOn, g.note, createdBy, max],
      );
      return rows[0] ? goalOf(rows[0]) : null;
    },

    async updateGoal(id, g) {
      const { rows } = await d.query<GoalDbRow>(
        `update goals set title = $3, metric = $4, target_value = $5, due_day = $6, race_id = $7, achieved_on = $8, note = $9, updated_at = now()
         where user_id = $1 and id = $2 returning ${GOAL_COLS}`,
        [userId, id, g.title, g.metric, g.targetValue, g.dueDay, g.raceId, g.achievedOn, g.note],
      );
      return rows[0] ? goalOf(rows[0]) : null;
    },

    async deleteGoal(id) {
      const res = await d.query('delete from goals where user_id = $1 and id = $2', [userId, id]);
      return (res.rowCount ?? res.affectedRows ?? 0) > 0;
    },
  };
}
