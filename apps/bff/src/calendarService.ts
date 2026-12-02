import { config } from './config.js';
import { invalidateKeys } from './cache.js';
import { dbCalendarStore, type CalendarStore, type NewCalendarRow } from './db/calendarRepo.js';
import { findUserByAthlete } from './db/repo.js';
import { demoCalendarStore } from './demoCalendar.js';
import { demoSource, sourceFor } from './sources.js';
import { storeOf, withAppLoad } from './activityStore.js';
import { CALENDAR_LIMITS, REST_NAME, categoryOf, dayStatus, hasSport, type RestRangeInput, eventJson, importedFields, parisToday, reconcile, type CalendarRow, type CreatedBy, type EventInput, type EventPatch } from './lib/calendar.js';
import { matchPlan } from './lib/plan.js';
import { ftpOf, isoDay } from './lib/summary.js';
import { availabilityOf } from './lib/care.js';
import { estimatedLoad, estimatedSeconds, parseWorkoutText, type WorkoutSport } from './lib/workoutText.js';
import { careStoreFor } from './careStore.js';
import { removeEventFromDevices, syncEventToDevices } from './devices/service.js';
import { ProviderError } from './providers/http.js';
import { isEnduranceSport } from './lib/sport.js';
import type { CalendarEventPatch, IntervalsActivity, IntervalsEvent } from './types.js';
import { BadRequest, Conflict, HttpError, NotFound } from './validation.js';

/**
 * Calendrier stocké dans l'app (source de vérité) et recopié vers Intervals.icu.
 * Règles (docs/plans/C-calendrier.md) :
 *  - écrire : d'abord en base (`pending`), puis Intervals.icu → `synced` + `intervals_id`,
 *    ou `error` + message court. La réponse reste un succès : la donnée est enregistrée ;
 *  - lire : importer les événements créés chez Intervals.icu, retirer les lignes importées
 *    disparues, signaler les lignes de l'app disparues chez Intervals.icu.
 * Le quota (`editCalendar`, `assignWorkout`) est vérifié par la route avant l'appel.
 */

/** Magasin de l'athlète : base (compte réel) ou mémoire (démo). */
export async function calendarStoreFor(athleteId: string): Promise<CalendarStore> {
  if (config.demoMode) return demoCalendarStore(athleteId);
  const user = await findUserByAthlete(athleteId);
  if (!user) throw new NotFound('Athlète introuvable');
  return dbCalendarStore(user.id);
}

/** Nom affiché de l'athlète (vue « Aujourd'hui », séries de l'équipe). */
export async function nameOf(athleteId: string): Promise<string> {
  if (config.demoMode) return (await demoSource().athlete(athleteId)).name ?? athleteId;
  return (await findUserByAthlete(athleteId))?.name ?? athleteId;
}

/** Le calendrier vient de changer : on jette les plages d'événements en cache. */
export async function invalidateEvents(athleteId: string): Promise<void> {
  await invalidateKeys(`icu:events:${athleteId}:*`).catch(() => undefined);
}

/** Message court et sûr pour l'utilisateur : jamais de jeton ni d'URL. */
function shortError(e: unknown, fallback: string): string {
  const msg = e instanceof HttpError || e instanceof ProviderError ? e.message : fallback;
  return msg.slice(0, 300);
}

/** 404 venant d'Intervals.icu (ProviderError) ou de la démo (statusCode). */
function isNotFound(e: unknown): boolean {
  const x = e as { status?: number; statusCode?: number } | null;
  return x?.status === 404 || x?.statusCode === 404;
}

/** Ligne de la base sans ses champs calculés (id, date de mise à jour). */
function toNewRow(r: CalendarRow): NewCalendarRow {
  return {
    kind: r.kind,
    sport: r.sport,
    day: r.day,
    startTime: r.startTime,
    durationSec: r.durationSec,
    targetRpe: r.targetRpe,
    name: r.name,
    description: r.description,
    racePriority: r.racePriority,
    raceDistanceM: r.raceDistanceM,
    raceGoal: r.raceGoal,
    origin: r.origin,
    intervalsId: r.intervalsId,
    syncStatus: r.syncStatus,
    syncError: r.syncError,
    createdBy: r.createdBy,
    seriesId: r.seriesId,
    seriesDetached: r.seriesDetached,
  };
}

/* ---------- Lecture ---------- */

export interface CalendarRead {
  events: Array<IntervalsEvent & Record<string, unknown>>;
  activities: IntervalsActivity[];
  doneEventIds: string[];
  /** Séance réalisée → sortie qui la réalise (id de l'événement → id de la sortie). */
  activityByEvent: Record<string, string>;
}

/**
 * Calendrier d'un athlète entre deux dates : import / réconciliation, puis
 * lecture de la base. Les événements Intervals.icu d'autres catégories
 * (HOLIDAY, SICK…) sont renvoyés tels quels.
 */
export async function readCalendar(athleteId: string, from: string, to: string): Promise<CalendarRead> {
  const store = await calendarStoreFor(athleteId);
  const src = await sourceFor(athleteId);
  const startedAt = Date.now();
  const [events, activities] = await Promise.all([src.events(athleteId, from, to), src.activities(athleteId, from, to)]);

  const before = await store.list(from, to);
  const rec = reconcile(before, events, startedAt);
  for (const fields of rec.toInsert) await store.insert(fields, Number.MAX_SAFE_INTEGER);
  for (const id of rec.toRemove) await store.remove(id);
  for (const id of rec.toError) {
    const row = before.find((r) => r.id === id);
    if (row) await store.update(id, { ...toNewRow(row), syncStatus: 'error', syncError: 'Supprimée dans Intervals.icu' });
  }

  const rows = rec.toInsert.length || rec.toRemove.length || rec.toError.length ? await store.list(from, to) : before;
  const passthrough = events.filter((e) => importedFields(e) === null);
  const mapped = [...rows.map(eventJson), ...passthrough] as CalendarRead['events'];
  const { activityOf } = matchPlan(mapped, activities);
  const activityByEvent: Record<string, string> = {};
  for (const [e, a] of activityOf) if (e.id != null) activityByEvent[String(e.id)] = String(a.id);
  return { events: mapped, activities, doneEventIds: Object.keys(activityByEvent), activityByEvent };
}

/* ---------- Écriture ---------- */

/** Ligne nouvelle (origine app) depuis une saisie validée. */
function newRowOf(input: EventInput, createdBy: CreatedBy, seriesId: string | null = null): NewCalendarRow {
  return {
    kind: input.kind,
    sport: input.sport,
    day: input.date,
    startTime: input.startTime,
    durationSec: input.durationSec,
    targetRpe: input.targetRpe,
    name: input.name,
    description: input.description,
    racePriority: input.racePriority,
    raceDistanceM: input.raceDistanceM,
    raceGoal: input.raceGoal,
    origin: 'app',
    intervalsId: null,
    syncStatus: 'pending',
    syncError: null,
    createdBy,
    seriesId,
    seriesDetached: false,
  };
}

/** Champs envoyés à Intervals.icu pour une ligne complète. */
function fullEvent(row: Pick<CalendarRow, 'kind' | 'racePriority' | 'day' | 'startTime' | 'name' | 'description' | 'sport'>) {
  return {
    category: categoryOf(row.kind, row.racePriority),
    date: row.day,
    ...(row.startTime ? { time: row.startTime } : {}),
    name: row.name,
    ...(row.description ? { description: row.description } : {}),
    ...(row.sport ? { sport: row.sport } : {}),
  };
}

/** Envoie une ligne sans id Intervals.icu et enregistre le résultat (synced ou error). */
async function pushCreate(athleteId: string, store: CalendarStore, row: CalendarRow): Promise<CalendarRow> {
  try {
    const ev = await (await sourceFor(athleteId)).createEvent(athleteId, fullEvent(row));
    await invalidateEvents(athleteId);
    return (await store.update(row.id, { ...toNewRow(row), intervalsId: String(ev.id), syncStatus: 'synced', syncError: null })) ?? row;
  } catch (e) {
    await invalidateEvents(athleteId);
    return (await store.update(row.id, { ...toNewRow(row), syncStatus: 'error', syncError: shortError(e, 'Envoi à Intervals.icu impossible') })) ?? row;
  }
}

/** Crée une séance, une compétition ou une note. Renvoie la ligne (synchronisée ou en erreur). */
/** Recopie une séance vers les appareils reliés (Wahoo) : en arrière-plan, erreurs ignorées (jamais bloquant). */
function toDevices(athleteId: string, row: CalendarRow): void {
  void syncEventToDevices(athleteId, row).catch(() => undefined);
}

/** Crée une séance, une compétition ou une note. Renvoie la ligne (synchronisée ou en erreur). */
export async function createEvent(athleteId: string, input: EventInput, by: 'athlete' | 'coach', opts: { seriesId?: string } = {}): Promise<CalendarRow> {
  const row = await createEventRow(athleteId, input, by, opts.seriesId ?? null);
  toDevices(athleteId, row);
  return row;
}

async function createEventRow(athleteId: string, input: EventInput, by: 'athlete' | 'coach', seriesId: string | null): Promise<CalendarRow> {
  const store = await calendarStoreFor(athleteId);
  const row = await store.insert(newRowOf(input, by, seriesId), CALENDAR_LIMITS.maxFuture);
  if (!row) throw new Conflict(`${CALENDAR_LIMITS.maxFuture} événements à venir au plus pour cet athlète`);
  return pushCreate(athleteId, store, row);
}

/** Forme finale d'une ligne après modification partielle (validation incluse). */
function mergeRow(row: CalendarRow, patch: EventPatch): NewCalendarRow {
  const merged: NewCalendarRow = {
    ...toNewRow(row),
    day: patch.date ?? row.day,
    startTime: patch.startTime !== undefined ? patch.startTime : row.startTime,
    durationSec: patch.durationSec !== undefined ? patch.durationSec : row.durationSec,
    targetRpe: patch.targetRpe !== undefined ? patch.targetRpe : row.targetRpe,
    name: patch.name ?? row.name,
    description: patch.description !== undefined ? patch.description : row.description,
    sport: patch.sport !== undefined ? patch.sport : row.sport,
    racePriority: patch.racePriority !== undefined ? patch.racePriority : row.racePriority,
    raceDistanceM: patch.raceDistanceM !== undefined ? patch.raceDistanceM : row.raceDistanceM,
    raceGoal: patch.raceGoal !== undefined ? patch.raceGoal : row.raceGoal,
  };
  // Une séance importée avant les types renfo / mobilité / autre peut être restée sans sport :
  // on la laisse ainsi (pas de type inventé envoyé à Intervals.icu), mais on n'efface pas un sport existant.
  if (row.kind === 'workout' && !merged.sport && row.sport) throw new BadRequest('sport requis pour une séance');
  if (row.kind === 'race' && !merged.racePriority) throw new BadRequest('priorité A, B ou C requise pour une compétition');
  if (!hasSport(row.kind)) merged.sport = null;
  if (row.kind === 'rest') merged.startTime = null;
  if (row.kind !== 'workout') {
    merged.durationSec = null;
    merged.targetRpe = null;
  }
  return merged;
}

/**
 * Modifie une séance / compétition / note (uuid ou id Intervals.icu). Seuls les champs modifiés partent chez Intervals.icu.
 * Une occurrence de série modifiée seule en est détachée ; `fromSeries` : modification de la série elle-même.
 */
export async function updateEvent(athleteId: string, ref: string, patch: EventPatch, opts: { fromSeries?: boolean } = {}): Promise<CalendarRow> {
  const row = await updateEventRow(athleteId, ref, patch, opts.fromSeries ?? false);
  toDevices(athleteId, row);
  return row;
}

async function updateEventRow(athleteId: string, ref: string, patch: EventPatch, fromSeries: boolean): Promise<CalendarRow> {
  const store = await calendarStoreFor(athleteId);
  const row = await store.find(ref);
  if (!row) throw new NotFound('Événement introuvable');
  const merged = mergeRow(row, patch);
  if (row.seriesId && !fromSeries && Object.keys(patch).length > 0) merged.seriesDetached = true;

  if (!row.intervalsId) {
    const saved = (await store.update(row.id, { ...merged, syncStatus: 'pending', syncError: null })) ?? row;
    return pushCreate(athleteId, store, saved);
  }
  const changes: CalendarEventPatch = {};
  // Intervals.icu porte la date et l'heure dans le même champ : l'une change, on envoie les deux.
  if (merged.day !== row.day || merged.startTime !== row.startTime) {
    changes.date = merged.day;
    if (merged.startTime) changes.time = merged.startTime;
  }
  if (merged.name !== row.name) changes.name = merged.name;
  if (merged.description !== row.description && merged.description != null) changes.description = merged.description;
  if (merged.sport && merged.sport !== row.sport) changes.sport = merged.sport;
  const category = categoryOf(merged.kind, merged.racePriority);
  if (category !== categoryOf(row.kind, row.racePriority)) changes.category = category;
  if (Object.keys(changes).length === 0) {
    return (await store.update(row.id, { ...merged, syncStatus: row.syncStatus, syncError: row.syncError })) ?? row;
  }

  const saved = (await store.update(row.id, { ...merged, syncStatus: 'pending', syncError: null })) ?? row;
  try {
    await (await sourceFor(athleteId)).updateEvent(athleteId, row.intervalsId, changes);
    await invalidateEvents(athleteId);
    return (await store.update(row.id, { ...merged, syncStatus: 'synced', syncError: null })) ?? saved;
  } catch (e) {
    await invalidateEvents(athleteId);
    const syncError = isNotFound(e) ? 'Supprimée dans Intervals.icu' : shortError(e, 'Envoi à Intervals.icu impossible');
    return (await store.update(row.id, { ...merged, syncStatus: 'error', syncError })) ?? saved;
  }
}

/**
 * Supprime une ligne, et l'événement chez Intervals.icu s'il existe (un 404 là-bas
 * ne bloque pas). Si Intervals.icu refuse, la ligne reste en erreur.
 */
export async function removeEvent(athleteId: string, ref: string): Promise<{ removed: boolean; syncError?: string }> {
  const store = await calendarStoreFor(athleteId);
  const row = await store.find(ref);
  if (!row) throw new NotFound('Événement introuvable');
  if (row.intervalsId) {
    try {
      await (await sourceFor(athleteId)).deleteEvent(athleteId, row.intervalsId);
    } catch (e) {
      if (!isNotFound(e)) {
        const syncError = shortError(e, 'Suppression chez Intervals.icu impossible');
        await store.update(row.id, { ...toNewRow(row), syncStatus: 'error', syncError });
        await invalidateEvents(athleteId);
        return { removed: false, syncError };
      }
    }
  }
  // Avant la suppression : la ligne de suivi de l'appareil disparaît avec l'événement (cascade).
  await removeEventFromDevices(athleteId, row.id).catch(() => undefined);
  await store.remove(row.id);
  await invalidateEvents(athleteId);
  return { removed: true };
}

/**
 * Remplacement proposé par l'attribution intelligente : supprime la séance
 * `ref` seulement si c'est bien une séance prévue (kind workout) de cet
 * athlète, ce jour-là, pas encore réalisée. Sinon rien n'est supprimé (la
 * nouvelle séance s'ajoute à côté) et la réponse le dit.
 */
export async function replacePlannedWorkout(athleteId: string, ref: string, day: string): Promise<boolean> {
  const store = await calendarStoreFor(athleteId);
  const row = await store.find(ref);
  if (!row || row.kind !== 'workout' || row.day !== day) return false;
  const today = parisToday();
  if (day < today) return false;
  if (day === today) {
    // Une séance du jour peut déjà être faite : on vérifie l'appariement avant d'y toucher.
    const { doneEventIds } = await readCalendar(athleteId, day, day);
    if (doneEventIds.includes(row.intervalsId ?? row.id)) return false;
  }
  const res = await removeEvent(athleteId, row.id);
  return res.removed;
}

/** Renvoie vers Intervals.icu une ligne en erreur (ou jamais envoyée) : crée ou met à jour l'événement. */
export async function resyncEvent(athleteId: string, ref: string): Promise<CalendarRow> {
  const row = await resyncEventRow(athleteId, ref);
  toDevices(athleteId, row);
  return row;
}

async function resyncEventRow(athleteId: string, ref: string): Promise<CalendarRow> {
  const store = await calendarStoreFor(athleteId);
  const row = await store.find(ref);
  if (!row) throw new NotFound('Événement introuvable');
  if (!row.intervalsId) return pushCreate(athleteId, store, row);
  try {
    await (await sourceFor(athleteId)).updateEvent(athleteId, row.intervalsId, fullEvent(row));
    await invalidateEvents(athleteId);
    return (await store.update(row.id, { ...toNewRow(row), syncStatus: 'synced', syncError: null })) ?? row;
  } catch (e) {
    await invalidateEvents(athleteId);
    // Supprimée chez Intervals.icu : on la recrée, avec un nouvel id.
    if (isNotFound(e)) return pushCreate(athleteId, store, { ...row, intervalsId: null });
    return (await store.update(row.id, { ...toNewRow(row), syncStatus: 'error', syncError: shortError(e, 'Envoi à Intervals.icu impossible') })) ?? row;
  }
}

/* ---------- Repos sur une période ---------- */

export interface RestRangePlan {
  /** Jours qui reçoivent un repos (ceux qui en ont déjà un sont laissés). */
  days: string[];
  /** Séances prévues, non faites, à retirer (option « remplacer »). */
  toRemove: CalendarRow[];
}

/** Ce que fera la période de repos : sert aussi au quota (une écriture par jour et par séance retirée). */
export async function planRestRange(athleteId: string, input: RestRangeInput): Promise<RestRangePlan> {
  const store = await calendarStoreFor(athleteId);
  const rows = await store.list(input.from, input.to);
  const rests = new Set(rows.filter((r) => r.kind === 'rest').map((r) => r.day));
  const days: string[] = [];
  for (let d = input.from; d <= input.to; d = isoDay(new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000))) if (!rests.has(d)) days.push(d);
  if (!input.replace) return { days, toRemove: [] };
  const workouts = rows.filter((r) => r.kind === 'workout');
  if (workouts.length === 0) return { days, toRemove: [] };
  // Une séance déjà faite (aujourd'hui) reste : on lit l'appariement de la période.
  const { doneEventIds } = await readCalendar(athleteId, input.from, input.to);
  return { days, toRemove: workouts.filter((r) => !doneEventIds.includes(r.intervalsId ?? r.id)) };
}

/** Prescrit le repos jour par jour et, au besoin, retire les séances prévues. */
export async function applyRestRange(athleteId: string, input: RestRangeInput, plan: RestRangePlan) {
  const errors: Array<{ day: string; error: string }> = [];
  let removed = 0;
  for (const row of plan.toRemove) {
    const res = await removeEvent(athleteId, row.id).catch((e: unknown) => ({ removed: false, syncError: e instanceof HttpError ? e.message : 'Suppression impossible' }));
    if (res.removed) removed++;
    else errors.push({ day: row.day, error: res.syncError ?? 'Suppression impossible' });
  }
  let created = 0;
  for (const day of plan.days) {
    try {
      const row = await createEvent(
        athleteId,
        { kind: 'rest', date: day, name: REST_NAME, description: input.reason, sport: null, startTime: null, durationSec: null, targetRpe: null, racePriority: null, raceDistanceM: null, raceGoal: null },
        'coach',
      );
      created++;
      if (row.syncStatus === 'error') errors.push({ day, error: row.syncError ?? 'Envoi à Intervals.icu impossible' });
    } catch (e) {
      errors.push({ day, error: e instanceof HttpError ? e.message : 'Création impossible' });
    }
  }
  return { created, removed, errors };
}

/* ---------- Vue du coach : « Aujourd'hui » ---------- */

export interface TeamDayAthlete {
  id: string;
  name: string;
  status: 'done' | 'planned' | 'missed' | 'rest' | 'extra' | null;
  planned: Array<IntervalsEvent & Record<string, unknown>>;
  done: Array<{ id: string; name: string | null; type: string | null; moving_time: number | null; icu_training_load: number | null }>;
  error?: string;
}

/** Journée de l'équipe : séances prévues, sorties faites et statut, par athlète. Une source en échec ne bloque pas les autres. */
export async function teamDay(athleteIds: string[], date: string): Promise<TeamDayAthlete[]> {
  const past = date < parisToday();
  const onDay = (d: string | undefined) => (d ?? '').slice(0, 10) === date;
  return Promise.all(
    athleteIds.map(async (id): Promise<TeamDayAthlete> => {
      const name = await nameOf(id).catch(() => id);
      try {
        const { events, activities, doneEventIds } = await readCalendar(id, date, date);
        // `done` sur chaque séance : plusieurs séances un même jour, chacune faite ou non.
        const planned = events.filter((e) => onDay(e.start_date_local)).map((e) => (e.category === 'WORKOUT' ? { ...e, done: doneEventIds.includes(String(e.id)) } : e));
        const workouts = planned.filter((e) => e.category === 'WORKOUT');
        const plannedDone = workouts.filter((e) => e.done === true).length;
        // Cherche la charge calculée par l'app (comme dans le feed) pour cohérence.
        const src = await sourceFor(id);
        const store = await storeOf(id, src, new Date());
        const today = await withAppLoad(store, activities.filter((a) => onDay(a.start_date_local)), date, date);
        const done = today.map((a) => ({
          id: String(a.id),
          name: a.name ?? null,
          type: a.type ?? null,
          moving_time: a.moving_time ?? null,
          icu_training_load: a.icu_training_load ?? null,
        }));
        const status = dayStatus({ planned: workouts.length, plannedDone, activities: done.length, past });
        return { id, name, status, planned, done };
      } catch (e) {
        return { id, name, status: null, planned: [], done: [], error: shortError(e, 'Intervals.icu indisponible') };
      }
    }),
  );
}

/* ---------- Planning d'équipe : calendrier sur une plage ---------- */

export interface TeamCalendarDay {
  date: string;
  availability: 'repos' | 'indisponible' | null;
  /** Repos prescrit par le coach ce jour-là (distinct du repos habituel des disponibilités). */
  rest: { id: string; name: string; description: string | null } | null;
  workouts: Array<{
    id: string;
    name: string;
    description: string | null;
    sport: string | null;
    load: number | null;
    seconds: number | null;
    /** Heure (HH:MM), durée saisie et effort visé d'une séance libre : la feuille de modification en a besoin. */
    startTime: string | null;
    durationSec: number | null;
    targetRpe: number | null;
    done: boolean;
    /** Sortie qui réalise la séance, s'il y en a une. */
    activityId: string | null;
  }>;
  races: Array<{ id: string; name: string; priority: 'A' | 'B' | 'C' | null }>;
  /** Débriefings et notes du jour (planning grand écran). */
  others: Array<{ id: string; kind: 'meeting' | 'note'; name: string; startTime: string | null }>;
  activities: Array<{ id: string; name: string | null; moving_time: number | null; load: number | null }>;
}

export interface TeamCalendarAthlete {
  id: string;
  name: string;
  ftp: number | null;
  form: number | null;
  groupIds: string[];
  error: string | null;
  days: TeamCalendarDay[];
  load: { planned: number; done: number; usual: number | null };
}

export interface TeamCalendar {
  from: string;
  to: string;
  athletes: TeamCalendarAthlete[];
}

/** Calendrier d'équipe sur une plage de dates. */
export async function teamCalendar(
  athleteIds: string[],
  from: string,
  to: string,
  getGroupIds: (athleteId: string) => Promise<string[]>,
): Promise<TeamCalendar> {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = new Date();
  const onDay = (d: string | undefined) => {
    const dayOnly = (d ?? '').slice(0, 10);
    return dayOnly >= from && dayOnly <= to;
  };

  // Générer la liste des jours
  const days: string[] = [];
  for (let d = new Date(from); d.toISOString().slice(0, 10) <= to; d.setTime(d.getTime() + DAY_MS)) {
    days.push(isoDay(d));
  }

  const results = await Promise.allSettled(
    athleteIds.map(async (id): Promise<TeamCalendarAthlete> => {
      const name = await nameOf(id).catch(() => id);
      const groupIds = await getGroupIds(id).catch(() => []);

      try {
        const src = await sourceFor(id);
        const [info, { events, activities, doneEventIds, activityByEvent }, care] = await Promise.all([
          src.athlete(id),
          readCalendar(id, from, to),
          careStoreFor(id).then(({ store }) => store.read()).catch(() => null),
        ]);

        // Calculer la charge calculée par l'app pour les activités
        const store = await storeOf(id, src, now);
        const shownActivities = await withAppLoad(store, activities.filter((a) => onDay(a.start_date_local)), from, to);

        // Construire le calendrier jour par jour
        const daysData: TeamCalendarDay[] = days.map((date) => {
          const dayEvents = events.filter((e) => onDay(e.start_date_local) && (e.start_date_local ?? '').slice(0, 10) === date);
          const dayActivities = shownActivities.filter((a) => onDay(a.start_date_local) && (a.start_date_local ?? '').slice(0, 10) === date);

          const workouts = dayEvents.filter((e) => e.category === 'WORKOUT').map((e) => {
            const sport: WorkoutSport = e.type === 'Run' || e.type === 'Swim' ? e.type : 'Ride';
            // Consignes de renfo ou de mobilité : du texte libre, pas des paliers.
            const { blocks } = isEnduranceSport(e.type) ? parseWorkoutText(e.description ?? '') : { blocks: [] };
            return {
              id: String(e.id),
              name: e.name ?? 'Séance prévue',
              description: e.description ?? null,
              sport: e.type ?? null,
              load: blocks.length ? estimatedLoad(blocks) : null,
              // Renfo, mobilité, autre : pas de paliers, la durée saisie fait foi.
              seconds: blocks.length ? Math.round(estimatedSeconds(blocks, sport)) : typeof e.durationSec === 'number' ? e.durationSec : null,
              startTime: typeof e.startTime === 'string' ? e.startTime : null,
              durationSec: typeof e.durationSec === 'number' ? e.durationSec : null,
              targetRpe: typeof e.targetRpe === 'number' ? e.targetRpe : null,
              done: doneEventIds.includes(String(e.id)),
              activityId: activityByEvent[String(e.id)] ?? null,
            };
          });

          // Catégories RACE_A, RACE_B, RACE_C (il n'existe pas de catégorie « RACE » seule).
          const races = dayEvents.filter((e) => e.category?.startsWith('RACE_')).map((e) => ({
            id: String(e.id),
            name: e.name ?? 'Compétition',
            priority: (e.racePriority as 'A' | 'B' | 'C' | null) ?? null,
          }));

          const others = dayEvents
            .filter((e) => e.kind === 'meeting' || e.kind === 'note')
            .map((e) => ({ id: String(e.id), kind: e.kind as 'meeting' | 'note', name: e.name ?? (e.kind === 'meeting' ? 'Débriefing' : 'Note'), startTime: typeof e.startTime === 'string' ? e.startTime : null }));

          const activitiesData = dayActivities.map((a) => ({
            id: String(a.id),
            name: a.name ?? null,
            moving_time: a.moving_time ?? null,
            load: a.icu_training_load ?? null,
          }));

          // Calculer la disponibilité du jour
          const availability = care ? availabilityOf(date, care) : null;
          const restEvent = dayEvents.find((e) => e.kind === 'rest');
          const rest = restEvent ? { id: String(restEvent.id), name: restEvent.name ?? 'Repos', description: restEvent.description ?? null } : null;

          return { date, availability, rest, workouts, races, others, activities: activitiesData };
        });

        // Calculer les charges
        const plannedLoad = daysData.reduce((sum, d) => sum + (d.workouts.reduce((s, w) => s + (w.load ?? 0), 0)), 0);
        const doneLoad = daysData.reduce((sum, d) => sum + (d.activities.reduce((s, a) => s + (a.load ?? 0), 0)), 0);

        // Charge habituelle : moyenne hebdo des 4 semaines précédentes (magasin de l'app, sans appel
        // à Intervals.icu), ramenée à la durée de la période.
        const before = new Date(`${from}T12:00:00Z`);
        const past = store ? await store.backend.list(isoDay(new Date(before.getTime() - 28 * DAY_MS)), isoDay(new Date(before.getTime() - DAY_MS))) : [];
        const usual = past.length ? Math.round((past.reduce((s, r) => s + (r.load ?? 0), 0) / 4) * (days.length / 7)) : null;

        // La forme vient de /team, déjà chargé par le web : pas de lecture wellness en plus (quota).
        const form: number | null = null;

        const ftp = ftpOf(info);

        return {
          id,
          name,
          ftp,
          form,
          groupIds,
          error: null,
          days: daysData,
          load: { planned: plannedLoad, done: Math.round(doneLoad), usual },
        };
      } catch (e) {
        const errorMsg = e instanceof HttpError ? e.message : 'Données indisponibles';
        return {
          id,
          name,
          ftp: null,
          form: null,
          groupIds,
          error: shortError(e, errorMsg),
          days: [],
          load: { planned: 0, done: 0, usual: null },
        };
      }
    }),
  );

  const athletes = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));

  return { from, to, athletes };
}
