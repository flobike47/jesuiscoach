import { appFitness, storeOf } from './activityStore.js';
import { readCalendar } from './calendarService.js';
import { mondayOf } from './lib/dashboards.js';
import type { MorningCheckin } from './lib/morning.js';
import { listMorning } from './morningStore.js';
import { isoDay } from './lib/summary.js';
import {
  addDays,
  baselinesBefore,
  MIN_BASELINE_POINTS,
  overreachingOf,
  recommendationOf,
  recoveryOf,
  sleepSummary,
  type OverreachingAlert,
  type Recommendation,
  type Recovery,
  type RecoveryStatus,
  type SleepSummary,
  type WellnessDay,
} from './lib/readiness.js';
import { healthConsent } from './sharingStore.js';
import { sourceFor } from './sources.js';
import type { IntervalsActivity, IntervalsWellness } from './types.js';

/**
 * Onglet « Récupération » : récupération du matin, ressenti, sommeil, charge
 * et conseil du jour, calculés par l'app.
 *
 * Données : la wellness Intervals.icu des 90 derniers jours, **la même
 * lecture (même clé de cache) que l'écran Équipe et la fiche athlète** :
 * aucune requête de plus au quota. HRV, FC au repos et sommeil sont des
 * données de santé : ils ne sont lus et renvoyés qu'avec l'accord santé de
 * l'athlète (le même que pour les blessures) et ne sont pas enregistrés en
 * base. Le ressenti du matin, saisi dans l'app, est en base (même accord).
 * La séance du jour vient du calendrier de la semaine, même lecture (même clé
 * de cache) que l'écran « Aujourd'hui ».
 */

const DAY = 24 * 60 * 60 * 1000;
export const FORME_WINDOW_DAYS = 90;
const HISTORY_DAYS = 30;
/** Ressentis renvoyés : les 7 derniers matins (grille du coach). */
const MORNING_DAYS = 7;
/** Fenêtre de la lecture des sorties (même clé de cache que la fiche athlète). */
const ACTIVITY_DAYS = 30;

export interface FormeHistoryDay {
  date: string;
  score: number | null;
  status: RecoveryStatus | null;
  hrv: number | null;
  restingHr: number | null;
  sleepSecs: number | null;
  load: number;
}

export interface FormeResponse {
  date: string;
  /** Faux : l'athlète n'a pas donné son accord santé, seules la charge et la Forme sont calculées. */
  healthConsent: boolean;
  /** Récupération du matin (ou de la veille si la montre n'a pas encore synchronisé, `date` le dit). */
  recovery: (Recovery & { date: string }) | null;
  sleep: SleepSummary | null;
  load: { today: number; last7: number; fitness: number | null; fatigue: number | null; form: number | null; source: 'app' | 'intervals' };
  recommendation: Recommendation;
  alert: OverreachingAlert | null;
  /** Mesures HRV (ou FC au repos) disponibles pour la norme, sur le minimum requis. */
  calibration: { days: number; needed: number };
  history: FormeHistoryDay[];
  /** Ressenti du matin : celui du jour et ceux des 7 derniers matins (vide sans accord santé). */
  morning: { today: MorningCheckin | null; days: MorningCheckin[] };
  /** Séances prévues aujourd'hui (noms) et repos prescrit par le coach. */
  planned: { workouts: string[]; rest: boolean };
}

export interface FormeInput {
  today: string;
  consent: boolean;
  wellness: IntervalsWellness[];
  /** Charge par jour (sorties de l'app, sinon Intervals.icu). */
  loads: ReadonlyMap<string, number>;
  /** Fitness, fatigue et Forme du matin ; null si inconnues. */
  fitness: { fitness: number; fatigue: number; form: number } | null;
  source: 'app' | 'intervals';
  /** Ressentis des 7 derniers matins (vides sans accord santé). */
  morning?: MorningCheckin[];
  planned?: FormeResponse['planned'];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Wellness Intervals.icu → jours de mesures (vides sans accord santé). */
export function wellnessDays(wellness: IntervalsWellness[], consent: boolean): WellnessDay[] {
  if (!consent) return [];
  return wellness.map((w) => ({ date: w.id, hrv: w.hrv ?? null, restingHr: w.restingHR ?? null, sleepSecs: w.sleepSecs ?? null }));
}

/** Récupération du jour, ou de la veille si le matin n'est pas encore mesuré. */
export function latestRecovery(days: WellnessDay[], loads: ReadonlyMap<string, number>, today: string): (Recovery & { date: string }) | null {
  for (const date of [today, addDays(today, -1)]) {
    const r = recoveryOf(days, loads, date);
    if (r) return { ...r, date };
  }
  return null;
}

/** Assemble la réponse (pure : testable sans réseau ni base). */
export function buildForme(input: FormeInput): FormeResponse {
  const { today, consent, loads } = input;
  const days = wellnessDays(input.wellness, consent);
  const recovery = consent ? latestRecovery(days, loads, today) : null;
  const sleep = consent && days.some((d) => d.sleepSecs != null) ? sleepSummary(days, loads, today) : null;
  const alert = consent ? overreachingOf(days, today) : null;
  const form = input.fitness ? round1(input.fitness.form) : null;
  const morningDays = consent ? (input.morning ?? []) : [];
  const morningToday = morningDays.find((m) => m.day === today) ?? null;

  let last7 = 0;
  for (let i = 0; i < 7; i++) last7 += loads.get(addDays(today, -i)) ?? 0;

  const byDate = new Map(days.map((d) => [d.date, d]));
  const base = baselinesBefore(byDate, today);
  const history: FormeHistoryDay[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const d = byDate.get(date);
    const r = consent ? recoveryOf(days, loads, date) : null;
    history.push({
      date,
      score: r?.score ?? null,
      status: r?.status ?? null,
      hrv: d?.hrv ?? null,
      restingHr: d?.restingHr ?? null,
      sleepSecs: d?.sleepSecs ?? null,
      load: round1(loads.get(date) ?? 0),
    });
  }

  return {
    date: today,
    healthConsent: consent,
    recovery,
    sleep,
    load: {
      today: round1(loads.get(today) ?? 0),
      last7: round1(last7),
      fitness: input.fitness ? round1(input.fitness.fitness) : null,
      fatigue: input.fitness ? round1(input.fitness.fatigue) : null,
      form,
      source: input.source,
    },
    recommendation: recommendationOf(recovery, form, alert, morningToday),
    alert,
    calibration: { days: Math.max(base.lnHrv?.n ?? 0, base.restingHr?.n ?? 0), needed: MIN_BASELINE_POINTS },
    history,
    morning: { today: morningToday, days: morningDays },
    planned: input.planned ?? { workouts: [], rest: false },
  };
}

/** Charge par jour des sorties Intervals.icu (repli quand l'app n'a pas ses propres sorties). */
export function loadsOfActivities(activities: IntervalsActivity[]): Map<string, number> {
  const loads = new Map<string, number>();
  for (const a of activities) {
    const day = a.start_date_local.slice(0, 10);
    loads.set(day, (loads.get(day) ?? 0) + (a.icu_training_load ?? 0));
  }
  return loads;
}

/**
 * Forme d'un athlète (identifiant Intervals.icu). L'appelant a déjà vérifié
 * l'accès (lui-même ou son coach).
 */
type CalendarEvent = Awaited<ReturnType<typeof readCalendar>>['events'][number];

/** Séances (noms) et repos prescrits le jour donné. */
export function plannedOf(events: CalendarEvent[], today: string): FormeResponse['planned'] {
  const ofToday = events.filter((e) => e.start_date_local.startsWith(today));
  return {
    workouts: ofToday.filter((e) => e.category === 'WORKOUT').map((e) => e.name ?? 'Séance'),
    rest: ofToday.some((e) => e.kind === 'rest'),
  };
}

const NOTHING_PLANNED: FormeResponse['planned'] = { workouts: [], rest: false };

/**
 * La séance prévue est un complément : si le calendrier est illisible
 * (Intervals.icu en panne, quota épuisé), l'écran s'affiche quand même, sans
 * elle ; `onPlannedError` permet de le journaliser.
 */
export async function formeOf(athleteId: string, now = new Date(), onPlannedError?: (err: unknown) => void): Promise<FormeResponse> {
  const today = isoDay(now);
  const from = isoDay(new Date(now.getTime() - FORME_WINDOW_DAYS * DAY));
  const src = await sourceFor(athleteId);
  const monday = mondayOf(today);
  const [wellness, consent, morning, planned] = await Promise.all([
    src.wellness(athleteId, from, today),
    healthConsent(athleteId),
    listMorning(athleteId, addDays(today, -(MORNING_DAYS - 1)), today, now),
    readCalendar(athleteId, monday, addDays(monday, 7)).then(
      (calendar) => plannedOf(calendar.events, today),
      (err: unknown) => {
        onPlannedError?.(err);
        return NOTHING_PLANNED;
      },
    ),
  ]);
  const store = await storeOf(athleteId, src, now);
  const app = store ? await appFitness(store, from, today, wellness) : null;
  let loads: Map<string, number>;
  let fitness: FormeInput['fitness'] = null;
  if (app) {
    loads = new Map(app.days.map((d) => [d.date, d.load]));
    const last = app.days[app.days.length - 1];
    if (last) fitness = { fitness: last.fitness, fatigue: last.fatigue, form: last.form };
  } else {
    loads = loadsOfActivities(await src.activities(athleteId, isoDay(new Date(now.getTime() - ACTIVITY_DAYS * DAY)), today));
    const w = wellness.find((x) => x.id === today) ?? wellness[wellness.length - 1];
    const yesterday = wellness.find((x) => x.id === addDays(today, -1));
    if (w?.ctl != null && w.atl != null) {
      // Forme du matin : fitness et fatigue de la veille, comme le calcul de l'app.
      const form = yesterday?.ctl != null && yesterday.atl != null ? yesterday.ctl - yesterday.atl : w.ctl - w.atl;
      fitness = { fitness: w.ctl, fatigue: w.atl, form };
    }
  }
  return buildForme({ today, consent: consent != null, wellness, loads, fitness, source: app ? 'app' : 'intervals', morning, planned });
}

/** Pastille de l'écran Équipe : score de récupération du jour (ou de la veille), sans accord → null. */
export function recoveryBadge(
  wellness: IntervalsWellness[],
  loads: ReadonlyMap<string, number>,
  consent: boolean,
  today: string,
): { score: number; status: RecoveryStatus; date: string; alert: boolean } | null {
  if (!consent) return null;
  const days = wellnessDays(wellness, true);
  const r = latestRecovery(days, loads, today);
  if (!r) return null;
  return { score: r.score, status: r.status, date: r.date, alert: overreachingOf(days, today) != null };
}
