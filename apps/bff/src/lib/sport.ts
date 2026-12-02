import { BadRequest } from '../validation.js';

/**
 * Sports des séances : vélo, course à pied, natation. Les variantes
 * d'Intervals.icu (VirtualRide, TrailRun, OpenWaterSwim…) se ramènent à ces trois.
 */
export const SPORTS = ['Ride', 'Run', 'Swim'] as const;
export type Sport = (typeof SPORTS)[number];

/** Type Intervals.icu → sport de l'app ; null pour les autres activités. */
export function sportOf(type: string | null | undefined): Sport | null {
  const t = type ?? '';
  if (t.includes('Ride') || t === 'Cyclocross') return 'Ride';
  if (t.includes('Run')) return 'Run';
  if (t.includes('Swim')) return 'Swim';
  return null;
}

/** Sport d'une requête : absent = vélo (compatibilité), sinon l'une des trois valeurs. */
export function validateSport(input: unknown): Sport {
  if (input == null) return 'Ride';
  if (typeof input === 'string' && (SPORTS as readonly string[]).includes(input)) return input as Sport;
  throw new BadRequest('sport invalide (Ride, Run ou Swim)');
}

/**
 * Sports d'une séance du calendrier : les trois sports d'endurance, plus la
 * renfo, la mobilité et « autre ». Réservés au calendrier : le profil, les
 * seuils et les sorties restent sur `Sport`.
 */
export const SESSION_SPORTS = [...SPORTS, 'Strength', 'Mobility', 'Other'] as const;
export type SessionSport = (typeof SESSION_SPORTS)[number];

export const isSessionSport = (v: unknown): v is SessionSport => typeof v === 'string' && (SESSION_SPORTS as readonly string[]).includes(v);
/** Vélo, course ou natation : séance structurée (paliers, charge estimée). */
export const isEnduranceSport = (v: unknown): v is Sport => typeof v === 'string' && (SPORTS as readonly string[]).includes(v);

/** Type Intervals.icu d'une séance (noms Strava, comme Intervals.icu). */
const INTERVALS_TYPE: Record<SessionSport, string> = {
  Ride: 'Ride',
  Run: 'Run',
  Swim: 'Swim',
  Strength: 'WeightTraining',
  Mobility: 'Yoga',
  Other: 'Workout',
};

export function intervalsTypeOf(sport: SessionSport): string {
  return INTERVALS_TYPE[sport];
}

/**
 * Sport d'une séance depuis un type Intervals.icu (ou déjà dans le vocabulaire
 * de l'app). Sans type : vélo, comme Intervals.icu. Tout type inconnu (marche,
 * aviron…) devient « Other » : la séance reste modifiable dans l'app.
 */
export function sessionSportOfType(type: string | null | undefined): SessionSport {
  if (type == null || type === '') return 'Ride';
  if (isSessionSport(type)) return type;
  const endurance = sportOf(type);
  if (endurance) return endurance;
  if (type === 'WeightTraining') return 'Strength';
  if (type === 'Yoga' || type === 'Pilates') return 'Mobility';
  return 'Other';
}
