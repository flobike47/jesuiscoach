/**
 * Calculs pour la vue « Aujourd'hui » du coach : statistiques de l'équipe du jour.
 */

import type { TeamDayAthlete } from '@/services/calendarApi';

export interface TodayCounts {
  toWatch: number;
  doneWorkouts: number;
  totalWorkouts: number;
  stillPlanned: number;
  /** Athlètes qui ont roulé aujourd'hui, prévu ou non. */
  ridesToday: number;
}

/**
 * Calcule les statistiques de l'équipe du jour, en séances (un athlète peut en
 * avoir plusieurs) :
 * - `doneWorkouts` / `totalWorkouts` = séances faites / prévues (« 3/5 séances faites ») ;
 * - `stillPlanned` = séances pas encore faites ;
 * - `toWatch` = athlètes en retard (statut « missed »).
 */
export function todayCounts(athletes: TeamDayAthlete[]): TodayCounts {
  const toWatch = athletes.filter((a) => a.status === 'missed').length;
  const workouts = athletes.flatMap((a) => a.planned.filter((e) => e.category === 'WORKOUT'));
  const doneWorkouts = workouts.filter((e) => e.done === true).length;
  const totalWorkouts = workouts.length;
  const stillPlanned = totalWorkouts - doneWorkouts;

  return {
    ridesToday: athletes.filter((a) => a.done.length > 0).length,
    toWatch,
    doneWorkouts,
    totalWorkouts,
    stillPlanned,
  };
}
