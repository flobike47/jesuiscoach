import { formatDuration, formatIntensity, formatKm, formatLoad, formatPace } from './format';
import { sessionSportOf, type SessionSport } from './sessionType';

/**
 * Chiffres d'une sortie réalisée selon son sport : la puissance n'a de sens
 * qu'à vélo, l'allure en course et en natation, le cardio partout. Pur : sans React.
 */

export interface Tile {
  label: string;
  value: string;
}

/** Ce que l'écran de détail sait d'une sortie (sous-ensemble de `ActivityView['activity']`). */
export interface ActivityFigures {
  type: string | null;
  movingTime: number | null;
  distance: number | null;
  elevation: number | null;
  load: number | null;
  weightedWatts: number | null;
  intensity: number | null;
  heartrate: number | null;
  averageSpeed?: number | null;
}

/** Sport d'une sortie (types Intervals.icu : VirtualRide, TrailRun…). */
export const activitySport = (type: string | null | undefined): SessionSport => sessionSportOf(type ?? 'Other');

const bpm = (v: number | null | undefined) => (v ? `${v} bpm` : '–');
const elevation = (v: number | null) => (v != null ? `${v} m` : '–');
const speedOf = (a: { averageSpeed?: number | null; distance: number | null; movingTime: number | null }) =>
  a.averageSpeed ?? (a.distance && a.movingTime ? a.distance / a.movingTime : null);

/** Tuiles du détail d'une sortie, dans l'ordre d'affichage (grille de 3). */
export function activityTiles(a: ActivityFigures): Tile[] {
  const sport = activitySport(a.type);
  const duration = { label: 'Durée', value: formatDuration(a.movingTime) };
  const load = { label: 'Charge', value: formatLoad(a.load) };
  switch (sport) {
    case 'Ride':
      return [
        duration,
        { label: 'Distance', value: formatKm(a.distance) },
        { label: 'D+', value: elevation(a.elevation) },
        load,
        { label: 'P. pondérée', value: a.weightedWatts != null ? `${a.weightedWatts} W` : '–' },
        { label: 'Intensité', value: formatIntensity(a.intensity) },
      ];
    case 'Run':
      return [
        duration,
        { label: 'Distance', value: formatKm(a.distance) },
        { label: 'D+', value: elevation(a.elevation) },
        load,
        { label: 'Allure', value: formatPace(speedOf(a), 'km') },
        { label: 'FC moy.', value: bpm(a.heartrate) },
      ];
    case 'Swim':
      return [
        duration,
        { label: 'Distance', value: a.distance ? `${Math.round(a.distance)} m` : '–' },
        load,
        { label: 'Allure', value: formatPace(speedOf(a), '100m') },
        { label: 'FC moy.', value: bpm(a.heartrate) },
      ];
    default:
      return [duration, load, { label: 'FC moy.', value: bpm(a.heartrate) }];
  }
}

/** Chiffre clé d'une sortie dans une liste (fil d'activité, fiche) : puissance, allure ou cardio. */
export function keyFigure(a: { type?: string | null; moving_time?: number | null; distance?: number | null; icu_weighted_avg_watts?: number | null; average_heartrate?: number | null }): Tile {
  const sport = activitySport(a.type);
  const speed = a.distance && a.moving_time ? a.distance / a.moving_time : null;
  if (sport === 'Ride') return { label: 'P. pondérée', value: a.icu_weighted_avg_watts ? `${a.icu_weighted_avg_watts} W` : '–' };
  if (sport === 'Run') return { label: 'Allure', value: formatPace(speed, 'km') };
  if (sport === 'Swim') return { label: 'Allure', value: formatPace(speed, '100m') };
  return { label: 'FC moy.', value: bpm(a.average_heartrate ? Math.round(a.average_heartrate) : null) };
}

/** Détail d'un intervalle : watts à vélo, allure en course et natation ; cardio et zone partout. */
export function intervalFigures(
  iv: { watts: number | null; heartrate: number | null; zone: number | null; speed?: number | null },
  type: string | null,
): string {
  const sport = activitySport(type);
  const effort =
    sport === 'Ride' ? (iv.watts != null ? `${iv.watts} W` : null) : sport === 'Run' || sport === 'Swim' ? (iv.speed ? formatPace(iv.speed, sport === 'Run' ? 'km' : '100m') : null) : null;
  return [effort, iv.heartrate != null ? `${iv.heartrate} bpm` : null, iv.zone != null ? `Z${iv.zone}` : null].filter(Boolean).join(' · ');
}

/** Tour d'effort (les efforts d'Intervals.icu n'ont pas de `kind`) : surligné sur les courbes, comparé au prévu. */
export const isWork = (iv: { kind?: string }) => iv.kind == null || iv.kind === 'work';
