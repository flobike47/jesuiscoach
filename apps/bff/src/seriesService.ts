import { calendarStoreFor, createEvent, readCalendar, removeEvent, updateEvent } from './calendarService.js';
import { careStoreFor } from './careStore.js';
import { availabilityOf, checkWorkout } from './lib/care.js';
import { parisToday, type CalendarRow, type EventPatch } from './lib/calendar.js';
import { addDays, occurrenceDays, plan, seriesJson, type SeriesInput, type SeriesRow, type SeriesTemplate } from './lib/series.js';
import { isEnduranceSport } from './lib/sport.js';
import { HttpError, NotFound } from './validation.js';

/**
 * Séances récurrentes (série enregistrée). Les occurrences sont des lignes
 * ordinaires du calendrier (calendarService), recopiées vers Intervals.icu une
 * à une. Le quota est vérifié par la route, avant l'appel, pour toutes les
 * écritures d'un coup.
 */

export interface SeriesCreated {
  series: ReturnType<typeof seriesJson>;
  created: number;
  /** Jours sautés : repos prescrit, indisponibilité, repos habituel, blessure. */
  skipped: Array<{ day: string; reason: string }>;
  /** Occurrences enregistrées dans l'app mais pas recopiées (Intervals.icu). */
  errors: Array<{ day: string; error: string }>;
}

/** Jours à créer pour cette série et cet athlète, et jours sautés (avec leur raison). */
export async function plannedDays(athleteId: string, input: SeriesInput): Promise<{ kept: string[]; skipped: Array<{ day: string; reason: string }> }> {
  const days = occurrenceDays(input.weekdays, input.startDay, input.endDay);
  const store = await calendarStoreFor(athleteId);
  const rests = new Set((await store.list(input.startDay, input.endDay)).filter((r) => r.kind === 'rest').map((r) => r.day));
  // Disponibilités et blessures : fiche de l'athlète (absente ou illisible = rien à sauter de ce côté).
  const care = await careStoreFor(athleteId)
    .then(async ({ store: s, name }) => ({ state: await s.read(), name }))
    .catch(() => null);
  const sport = input.sport;
  return plan(days, (day) => {
    if (rests.has(day)) return 'repos prescrit';
    if (!care) return null;
    const availability = availabilityOf(day, care.state);
    if (availability === 'indisponible') return 'indisponible';
    if (availability === 'repos') return 'repos habituel';
    if (input.kind === 'workout' && isEnduranceSport(sport)) {
      const block = checkWorkout({ date: day, sport, durationSec: input.durationSec, usesPower: false, highIntensity: false }, care).find((w) => w.level === 'block' && w.kind === 'injury');
      if (block) return block.title;
    }
    return null;
  });
}

/** Crée la série puis ses occurrences (jours sautés exclus). */
export async function createSeries(athleteId: string, input: SeriesInput, by: 'athlete' | 'coach'): Promise<SeriesCreated> {
  const store = await calendarStoreFor(athleteId);
  const { kept, skipped } = await plannedDays(athleteId, input);
  const series = await store.insertSeries(input, by);
  const errors: SeriesCreated['errors'] = [];
  let created = 0;
  for (const day of kept) {
    try {
      const row = await createEvent(
        athleteId,
        {
          kind: input.kind,
          date: day,
          name: input.name,
          description: input.description,
          sport: input.sport,
          startTime: input.startTime,
          durationSec: input.durationSec,
          targetRpe: input.targetRpe,
          racePriority: null,
          raceDistanceM: null,
          raceGoal: null,
        },
        by,
        { seriesId: series.id },
      );
      created++;
      if (row.syncStatus === 'error') errors.push({ day, error: row.syncError ?? 'Envoi à Intervals.icu impossible' });
    } catch (e) {
      // Limite d'événements à venir atteinte (409) : on s'arrête, la série garde ce qui a été créé.
      errors.push({ day, error: e instanceof HttpError ? e.message : 'Création impossible' });
      if (e instanceof HttpError && e.statusCode === 409) break;
    }
  }
  return { series: seriesJson(series), created, skipped, errors };
}

/** Séries en cours de l'athlète, avec leurs occurrences à venir. */
export async function listSeries(athleteId: string) {
  const store = await calendarStoreFor(athleteId);
  const today = parisToday();
  const all = await store.activeSeries(today);
  return Promise.all(all.map(async (s) => seriesJson(s, { remaining: (await store.seriesRows(s.id, today)).length })));
}

async function seriesOrThrow(athleteId: string, seriesId: string): Promise<SeriesRow> {
  const s = await (await calendarStoreFor(athleteId)).series(seriesId);
  if (!s) throw new NotFound('Série introuvable');
  return s;
}

/**
 * Occurrences touchées par « celle-ci et les suivantes » à partir de `from` :
 * pas les jours passés, ni une occurrence déjà faite aujourd'hui ;
 * `withDetached` : les occurrences modifiées seules aussi (suppression).
 */
export async function rowsFrom(athleteId: string, seriesId: string, from: string, withDetached: boolean): Promise<CalendarRow[]> {
  const today = parisToday();
  const start = from < today ? today : from;
  const rows = (await (await calendarStoreFor(athleteId)).seriesRows(seriesId, start)).filter((r) => withDetached || !r.seriesDetached);
  if (!rows.some((r) => r.day === today)) return rows;
  const { doneEventIds } = await readCalendar(athleteId, today, today);
  return rows.filter((r) => r.day !== today || !doneEventIds.includes(r.intervalsId ?? r.id));
}

/** Gabarit après modification (la série garde ses champs pour les occurrences futures). */
function mergeTemplate(s: SeriesRow, p: Omit<EventPatch, 'date'>): SeriesTemplate {
  return {
    kind: s.kind,
    sport: p.sport !== undefined ? p.sport : s.sport,
    name: p.name ?? s.name,
    description: p.description !== undefined ? p.description : s.description,
    startTime: p.startTime !== undefined ? p.startTime : s.startTime,
    durationSec: p.durationSec !== undefined ? p.durationSec : s.durationSec,
    targetRpe: p.targetRpe !== undefined ? p.targetRpe : s.targetRpe,
  };
}

/**
 * « Celle-ci et les suivantes » : applique la modification à chaque occurrence
 * non détachée à partir de `from`, et au gabarit de la série.
 */
export async function updateSeriesFrom(athleteId: string, seriesId: string, patch: Omit<EventPatch, 'date'>, rows: CalendarRow[]) {
  const s = await seriesOrThrow(athleteId, seriesId);
  const store = await calendarStoreFor(athleteId);
  const series = await store.updateSeriesTemplate(seriesId, mergeTemplate(s, patch));
  let updated = 0;
  const errors: Array<{ day: string; error: string }> = [];
  for (const row of rows) {
    try {
      const saved = await updateEvent(athleteId, row.id, patch, { fromSeries: true });
      updated++;
      if (saved.syncStatus === 'error') errors.push({ day: row.day, error: saved.syncError ?? 'Envoi à Intervals.icu impossible' });
    } catch (e) {
      errors.push({ day: row.day, error: e instanceof HttpError ? e.message : 'Modification impossible' });
    }
  }
  return { series: series ? seriesJson(series) : null, updated, errors };
}

/**
 * Arrête la série à partir de `from` : supprime ses occurrences à venir (les
 * détachées aussi, pas celles déjà faites) et clôt la série la veille de `from`.
 */
export async function stopSeriesFrom(athleteId: string, seriesId: string, from: string, rows: CalendarRow[]) {
  await seriesOrThrow(athleteId, seriesId);
  let removed = 0;
  const errors: Array<{ day: string; error: string }> = [];
  for (const row of rows) {
    const res = await removeEvent(athleteId, row.id).catch((e: unknown) => ({ removed: false, syncError: e instanceof HttpError ? e.message : 'Suppression impossible' }));
    if (res.removed) removed++;
    else errors.push({ day: row.day, error: res.syncError ?? 'Suppression impossible' });
  }
  const series = await (await calendarStoreFor(athleteId)).stopSeries(seriesId, addDays(from, -1));
  return { series: series ? seriesJson(series) : null, removed, errors };
}
