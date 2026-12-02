import { BadRequest, DATE_RE, validateString } from '../validation.js';
import { isSessionSport, type SessionSport } from './sport.js';
import type { EventPatch } from './calendar.js';
import { validateEventPatch } from './calendar.js';

/**
 * Séances récurrentes (série enregistrée) : validation, jours des occurrences,
 * jours à sauter. Pur : ni base ni réseau.
 */

export const SERIES_LIMITS = { maxWeeks: 12, maxOccurrences: 40 } as const;

export type SeriesKind = 'workout' | 'meeting';

/** Gabarit commun à toutes les occurrences. */
export interface SeriesTemplate {
  kind: SeriesKind;
  sport: SessionSport | null;
  name: string;
  description: string | null;
  startTime: string | null;
  durationSec: number | null;
  targetRpe: number | null;
}

export interface SeriesInput extends SeriesTemplate {
  /** 0 = lundi … 6 = dimanche (comme les disponibilités du profil). */
  weekdays: number[];
  startDay: string;
  endDay: string;
}

export interface SeriesRow extends SeriesInput {
  id: string;
  createdBy: 'athlete' | 'coach';
  stoppedAt: string | null;
  updatedAt: string;
}

const DAY_MS = 86_400_000;

export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** 0 = lundi … 6 = dimanche. */
export const weekdayOf = (day: string): number => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

function fail(message: string): never {
  throw new BadRequest(message);
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Jours des occurrences, du premier au dernier jour inclus. */
export function occurrenceDays(weekdays: readonly number[], startDay: string, endDay: string): string[] {
  const wanted = new Set(weekdays);
  const out: string[] = [];
  for (let d = startDay; d <= endDay; d = addDays(d, 1)) if (wanted.has(weekdayOf(d))) out.push(d);
  return out;
}

/**
 * Création d'une série : gabarit (mêmes règles qu'un événement), jours de la
 * semaine, premier jour et nombre de semaines (1 à 12). 40 occurrences au plus
 * (quota Intervals.icu de l'athlète : 100 requêtes par jour).
 */
export function validateSeriesInput(body: unknown): SeriesInput {
  const b = isObj(body) ? body : {};
  if (b.kind !== 'workout' && b.kind !== 'meeting') fail('kind invalide (workout ou meeting)');
  const kind = b.kind;
  // Le gabarit suit les règles d'un événement (heure, durée, effort, longueurs).
  const fields = validateEventPatch({
    name: b.name,
    description: b.description,
    sport: b.sport,
    startTime: b.startTime,
    durationSec: b.durationSec,
    targetRpe: b.targetRpe,
  });
  if (typeof b.name !== 'string') fail('name requis');
  const sport = kind === 'workout' ? (fields.sport ?? null) : null;
  if (kind === 'workout' && !sport) fail('sport requis pour une séance');
  if (!Array.isArray(b.weekdays) || b.weekdays.length === 0 || b.weekdays.length > 7) fail('weekdays requis (0 = lundi … 6 = dimanche)');
  const weekdays = [...new Set(b.weekdays as unknown[])].map((d) => {
    if (typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > 6) fail('weekdays invalides (0 = lundi … 6 = dimanche)');
    return d;
  });
  weekdays.sort((x, y) => x - y);
  if (typeof b.startDay !== 'string' || !DATE_RE.test(b.startDay) || Number.isNaN(Date.parse(b.startDay))) fail('startDay invalide (AAAA-MM-JJ)');
  const weeks = b.weeks;
  if (typeof weeks !== 'number' || !Number.isInteger(weeks) || weeks < 1 || weeks > SERIES_LIMITS.maxWeeks) fail(`weeks invalide (1 à ${SERIES_LIMITS.maxWeeks})`);
  const startDay = b.startDay;
  const endDay = addDays(startDay, weeks * 7 - 1);
  const count = occurrenceDays(weekdays, startDay, endDay).length;
  if (count > SERIES_LIMITS.maxOccurrences) fail(`Trop d'occurrences (${count}) : ${SERIES_LIMITS.maxOccurrences} au plus. Réduis la période ou le nombre de jours.`);
  return {
    kind,
    sport: sport as SessionSport | null,
    name: validateString(b.name, 'name', 120),
    description: fields.description ?? null,
    startTime: fields.startTime ?? null,
    durationSec: kind === 'workout' ? (fields.durationSec ?? null) : null,
    targetRpe: kind === 'workout' ? (fields.targetRpe ?? null) : null,
    weekdays,
    startDay,
    endDay,
  };
}

/** Modification « celle-ci et les suivantes » : champs du gabarit seulement (pas la date ni la règle). */
export function validateSeriesPatch(body: unknown, kind: SeriesKind): Omit<EventPatch, 'date'> {
  const b = isObj(body) ? body : {};
  if (b.date !== undefined) fail('date : déplace une occurrence seule, pas la série');
  const patch = validateEventPatch(b);
  if (kind === 'meeting') {
    delete patch.sport;
    delete patch.durationSec;
    delete patch.targetRpe;
  }
  if (patch.sport !== undefined && (patch.sport === null || !isSessionSport(patch.sport))) fail('sport requis pour une séance');
  if (Object.keys(patch).length === 0) fail('Rien à modifier');
  return patch;
}

/** Raison de sauter un jour (repos prescrit, indisponibilité, repos habituel, blessure), ou null. */
export type SkipReason = string;

/** Jours retenus et jours sautés, avec leur raison. */
export function plan(days: string[], skipOf: (day: string) => SkipReason | null): { kept: string[]; skipped: Array<{ day: string; reason: SkipReason }> } {
  const kept: string[] = [];
  const skipped: Array<{ day: string; reason: SkipReason }> = [];
  for (const day of days) {
    const reason = skipOf(day);
    if (reason) skipped.push({ day, reason });
    else kept.push(day);
  }
  return { kept, skipped };
}

export function seriesJson(s: SeriesRow, extra: { remaining?: number } = {}) {
  return {
    id: s.id,
    kind: s.kind,
    sport: s.sport,
    name: s.name,
    description: s.description,
    startTime: s.startTime,
    durationSec: s.durationSec,
    targetRpe: s.targetRpe,
    weekdays: s.weekdays,
    startDay: s.startDay,
    endDay: s.endDay,
    createdBy: s.createdBy,
    stoppedAt: s.stoppedAt,
    ...extra,
  };
}
