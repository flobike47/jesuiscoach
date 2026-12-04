import type { Group, TeamCalendarAthlete, TeamCalendarDay } from '@/types';
import { parseWorkout, zoneColor } from '@/lib/workout';
import { workoutKind, type WorkoutKind } from '@/lib/workoutKind';
import { SESSION_SPORT_LABELS, sessionSportOf } from '@/lib/sessionType';

/** `rest` : repos prescrit par le coach ; `off` : repos habituel ou indisponibilité (profil). */
export type CellKind = 'free' | 'off' | 'rest' | 'workout' | 'extra';

/**
 * Détermine le type de cellule pour une journée d'athlète. Une séance prime
 * sur tout ; puis le repos prescrit (même si l'athlète a roulé : la consigne
 * reste visible) ; puis la sortie hors plan ; puis les disponibilités.
 */
export function cellKind(day: TeamCalendarDay): CellKind {
  if (day.workouts.length > 0) return 'workout';
  if (day.rest) return 'rest';
  if (day.activities.length > 0) return 'extra';
  if (day.availability === 'repos' || day.availability === 'indisponible') return 'off';
  return 'free';
}

/** Durée en secondes → format court (« 1h », « 45 », « 30m »). */
export function shortDuration(seconds: number | null | undefined): string {
  if (!seconds) return '·';
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h === 0) return m === 1 ? '1 min' : `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

/** Couleur dominante de la séance à partir de la description du workout. */
export function dominantColor(description: string | null | undefined): string {
  const steps = parseWorkout(description ?? '');
  // Zone qui cumule le plus de temps (hors échauffement et récupérations, plus courts).
  const time = new Map<string, number>();
  for (const st of steps) {
    const c = zoneColor(Math.max(st.from, st.to), st.target);
    time.set(c, (time.get(c) ?? 0) + (st.seconds || st.meters * 0.2));
  }
  let best = 'var(--fill-2)';
  let max = 0;
  for (const [c, t] of time) {
    if (t > max) [best, max] = [c, t];
  }
  return best;
}

/**
 * Couleur d'une séance dans le planning sur ordinateur (maquette X) : la zone
 * de son bloc le plus intense, celui qui donne son type (« VO2 » est donc
 * rouge ou orange, même si l'échauffement dure plus longtemps). Séance libre :
 * la couleur de son sport.
 */
export function sessionColor(w: { description: string | null; sport: string | null }): string {
  const sport = sessionSportOf(w.sport);
  if (sport === 'Strength') return 'var(--purple)';
  if (sport === 'Mobility') return 'var(--teal)';
  const steps = parseWorkout(w.description ?? '');
  if (steps.length === 0) return 'var(--fill-2)';
  const peak = steps.reduce((a, s) => (Math.max(s.from, s.to) > Math.max(a.from, a.to) ? s : a));
  return zoneColor(Math.max(peak.from, peak.to), peak.target);
}

/** Texte lisible sur une couleur de zone : sombre sur jaune / vert / orange / turquoise, blanc sinon. */
export function textOn(color: string): string {
  return ['var(--yellow)', 'var(--green)', 'var(--orange)', 'var(--teal)', 'var(--fill-2)', 'var(--label-3)'].includes(color) ? 'rgba(0, 0, 0, 0.85)' : '#fff';
}

/** Filtre les athlètes par groupe (null = tous). */
export function filterByGroup(athletes: TeamCalendarAthlete[], group: Group | null): TeamCalendarAthlete[] {
  if (!group) return athletes;
  return athletes.filter((a) => group.athleteIds.includes(a.id));
}

/** Résumé de sélection pour afficher dans la barre flottante (ex: « Hugo, Léa, Sarah · mercredi 2 »). */
export function selectionSummary(
  cells: Array<{ athleteId: string; date: string }>,
  athletes: TeamCalendarAthlete[],
): string {
  if (cells.length === 0) return '';

  // Regrouper par date et athlète unique
  const uniqueAthletesSet = new Set(cells.map((c) => c.athleteId));
  const uniqueDatesSet = new Set(cells.map((c) => c.date));
  const uniqueAthletes = Array.from(uniqueAthletesSet);
  const uniqueDates = Array.from(uniqueDatesSet).sort();

  // Noms d'athlètes
  const athleteNames = uniqueAthletes.map((id) => {
    const athlete = athletes.find((a) => a.id === id);
    return athlete?.name ?? 'Athlète';
  });

  // Résumé de la date
  let dateStr = '';
  if (uniqueDates.length === 1) {
    const date = new Date(uniqueDates[0]);
    const dayName = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(date);
    const dayNum = date.getDate();
    dateStr = `${dayName.charAt(0).toUpperCase() + dayName.slice(1)} ${dayNum}`;
  } else if (uniqueDates.length <= 3) {
    const dates = uniqueDates.map((d) => new Date(d).getDate());
    dateStr = `${dates.length} jours`;
  } else {
    dateStr = `${uniqueDates.length} jours`;
  }

  return `${athleteNames.join(', ')} · ${dateStr}`;
}

/** Charge tolérée au-dessus de l'habitude (même seuil que le BFF : WEEK_OVERLOAD). */
export const OVERLOAD_RATIO = 1.15;

/** Vérifie si la charge planifiée dépasse la charge habituelle de plus de 15%. */
export function isOverload(load: { planned: number; usual: number | null }): boolean {
  if (load.usual === null) return false;
  return load.planned > load.usual * OVERLOAD_RATIO;
}

/** Compte des séances planifiées et cases libres pour la semaine. */
export function weekCounts(athletes: TeamCalendarAthlete[]): { planned: number; free: number } {
  let planned = 0;
  let free = 0;

  for (const athlete of athletes) {
    for (const day of athlete.days) {
      if (day.workouts.length > 0) {
        // Une case peut porter plusieurs séances : on compte les séances, pas les jours.
        planned += day.workouts.length;
      } else if (day.availability === null && !day.rest) {
        free += 1;
      }
    }
  }

  return { planned, free };
}

/** Type de séance abrégé pour les pastilles du planning (maquette X). */
const KIND_SHORT: Record<WorkoutKind, string> = {
  récup: 'Récup',
  endurance: 'Endu',
  tempo: 'Tempo',
  'sweet spot': 'SST',
  seuil: 'Seuil',
  vo2: 'VO2',
  sprint: 'Sprint',
};

/** Morceaux d'une pastille : fait ou non, type (sport d'une séance libre), durée (null si inconnue). */
export function pillParts(w: { description: string | null; sport: string | null; seconds: number | null; durationSec?: number | null; done: boolean }): {
  done: boolean;
  kind: string | null;
  duration: string | null;
} {
  const seconds = w.seconds ?? w.durationSec;
  const sport = sessionSportOf(w.sport);
  const kind =
    sport === 'Strength' || sport === 'Mobility' || sport === 'Other'
      ? SESSION_SPORT_LABELS[sport]
      : parseWorkout(w.description ?? '').length > 0
        ? KIND_SHORT[workoutKind(w.description ?? '')]
        : null;
  return { done: w.done, kind, duration: seconds ? shortDuration(seconds) : null };
}

/**
 * Texte d'une pastille du planning : « ✓ Seuil 1h11 ». `withKind` (vue d'une
 * semaine, cases larges) ajoute le type ; sinon la durée seule tient dans la case.
 * Séance libre (renfo, mobilité) : son sport ; sans paliers lisibles : la durée.
 */
export function pillLabel(w: Parameters<typeof pillParts>[0], withKind: boolean): string {
  const p = pillParts(w);
  const kind = withKind ? p.kind : null;
  // Sans durée connue, « · » ne sert que s'il n'y a rien d'autre à montrer.
  const text = [kind, kind && !p.duration ? null : (p.duration ?? '·')].filter(Boolean).join(' ');
  return `${p.done ? '✓ ' : ''}${text}`;
}
