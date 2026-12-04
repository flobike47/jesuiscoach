import type { Sport } from './workout';

/**
 * Types de séance du calendrier : les trois sports d'endurance (séance
 * structurée en paliers) et les séances libres — renfo, mobilité, autre —
 * décrites par une durée, un effort visé et des consignes. Le sport du profil
 * (seuils, zones) reste `Sport`. Pur : sans React.
 */

export type SessionSport = Sport | 'Strength' | 'Mobility' | 'Other';

export const SESSION_SPORTS: readonly SessionSport[] = ['Ride', 'Run', 'Swim', 'Strength', 'Mobility', 'Other'];

export const SESSION_SPORT_LABELS: Record<SessionSport, string> = {
  Ride: 'Vélo',
  Run: 'Course',
  Swim: 'Natation',
  Strength: 'Renfo',
  Mobility: 'Mobilité',
  Other: 'Autre',
};

/** Vélo, course, natation : séance en paliers, charge estimée. */
export const isEndurance = (s: SessionSport | null | undefined): s is Sport => s === 'Ride' || s === 'Run' || s === 'Swim';

/**
 * Sport d'un événement : le BFF renvoie le vocabulaire de l'app, Intervals.icu
 * le sien (noms Strava). Sans type : vélo ; type inconnu : « Autre ».
 */
export function sessionSportOf(type: string | null | undefined): SessionSport {
  if (!type) return 'Ride';
  if ((SESSION_SPORTS as readonly string[]).includes(type)) return type as SessionSport;
  if (type.includes('Ride') || type === 'Cyclocross') return 'Ride';
  if (type.includes('Run')) return 'Run';
  if (type.includes('Swim')) return 'Swim';
  if (type === 'WeightTraining') return 'Strength';
  if (type === 'Yoga' || type === 'Pilates') return 'Mobility';
  return 'Other';
}

/** Effort ressenti visé (échelle de 1 à 10). */
export const EFFORT_LABELS: Record<number, string> = {
  1: 'très facile',
  2: 'facile',
  3: 'facile',
  4: 'modéré',
  5: 'modéré',
  6: 'soutenu',
  7: 'difficile',
  8: 'difficile',
  9: 'très difficile',
  10: 'maximal',
};

/** Heure d'un événement (HH:MM), ou null s'il n'en a pas (minuit = pas d'heure). */
export function eventTime(e: { startTime?: string | null; start_date_local: string }): string | null {
  if (e.startTime) return e.startTime;
  const t = e.start_date_local.slice(11, 16);
  return /^\d{2}:\d{2}$/.test(t) && t !== '00:00' ? t : null;
}

/** Ordre d'une journée : sans heure d'abord, puis par heure (tri stable). */
export function byTime<T extends { startTime?: string | null; start_date_local: string }>(events: readonly T[]): T[] {
  return [...events].sort((a, b) => (eventTime(a) ?? '').localeCompare(eventTime(b) ?? ''));
}

/** « 45 min », « 1 h 30 » : durée saisie d'une séance libre. */
export function formatMinutes(seconds: number): string {
  const min = Math.round(seconds / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} h ${String(rest).padStart(2, '0')}` : `${h} h`;
}

/** Durée proposée à la création d'une séance libre (maquettes J et P), en minutes. */
export const DEFAULT_FREE_MINUTES: Partial<Record<SessionSport, number>> = { Strength: 45, Mobility: 30 };
