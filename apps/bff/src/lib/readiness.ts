/**
 * Récupération, sommeil et alerte de surmenage calculés par l'app à partir de
 * la wellness (HRV, FC au repos, durée de la nuit) et de la charge par jour.
 * Fonctions pures, sans accès réseau ni base.
 *
 * Principe : chaque mesure du jour est comparée à la **norme de l'athlète**
 * (60 jours précédents), jamais à une valeur de population. La HRV est
 * comparée en logarithme (sa distribution est asymétrique).
 *
 * Convention Intervals.icu : la wellness du jour J porte la nuit qui se
 * termine le matin de J (HRV et FC au repos mesurées pendant cette nuit).
 */

import { feelingLow, type MorningAnswers } from './morning.js';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 3600;

/** Jours de référence pour la norme de l'athlète. */
export const BASELINE_DAYS = 60;
/** Mesures minimales pour établir une norme (en dessous : « en cours de calibrage »). */
export const MIN_BASELINE_POINTS = 7;
/** Seuils de couleur du score de récupération. */
export const GREEN_MIN = 67;
export const YELLOW_MIN = 34;

/** Écarts-types planchers : une norme trop stable ferait réagir le score au moindre écart. */
const MIN_SD_LN_HRV = 0.05;
const MIN_SD_RHR = 2;

/** Poids des composantes du score (renormalisés si une mesure manque). */
const WEIGHTS = { hrv: 0.5, restingHr: 0.25, sleep: 0.25 } as const;

/** Besoin de sommeil de base : médiane des nuits, bornée. 8 h si trop peu de nuits. */
const BASE_NEED_MIN = 7 * HOUR;
const BASE_NEED_MAX = 9 * HOUR;
const BASE_NEED_DEFAULT = 8 * HOUR;
/** Nuits prises en compte pour la dette et la régularité. */
const SLEEP_WINDOW = 7;
/** Sommeil en plus après une grosse charge : 30 min pour 100 de charge, au plus 1 h. */
const LOAD_EXTRA_PER_POINT = (30 * 60) / 100;
const LOAD_EXTRA_MAX = HOUR;
/** Part de la dette à rattraper chaque nuit, au plus 1 h. */
const DEBT_REPAY_SHARE = 0.25;
const DEBT_REPAY_MAX = HOUR;

export interface WellnessDay {
  /** AAAA-MM-JJ. */
  date: string;
  /** HRV de la nuit (rMSSD, ms). */
  hrv: number | null;
  /** FC au repos (bpm). */
  restingHr: number | null;
  /** Durée de la nuit (secondes). */
  sleepSecs: number | null;
}

export interface Baseline {
  mean: number;
  sd: number;
  n: number;
}

export type RecoveryStatus = 'green' | 'yellow' | 'red';

export interface Recovery {
  /** 0 → 100. */
  score: number;
  status: RecoveryStatus;
  hrv: number | null;
  /** Norme HRV de l'athlète (ms, moyenne géométrique). */
  hrvNormal: number | null;
  restingHr: number | null;
  restingHrNormal: number | null;
  sleepSecs: number | null;
  sleepNeedSecs: number | null;
  /** Écart de chaque composante à la norme (positif = favorable), pour l'affichage. */
  components: { hrv: number | null; restingHr: number | null; sleep: number | null };
}

export interface SleepSummary {
  /** Nuit qui se termine ce matin. */
  lastNightSecs: number | null;
  /** Besoin de la nuit passée (pour la performance). */
  lastNightNeedSecs: number;
  /** Nuit passée / besoin, en % (100 au plus) ; null sans nuit mesurée. */
  performance: number | null;
  /** Besoin pour la nuit prochaine : base + charge du jour + rattrapage de la dette. */
  needTonightSecs: number;
  baseNeedSecs: number;
  /** Sommeil manquant sur les 7 dernières nuits (secondes). */
  debtSecs: number;
  /** Régularité de la durée des nuits sur 7 nuits, 0 → 100 ; null sous 4 nuits. */
  regularity: number | null;
  nights: number;
}

export interface OverreachingAlert {
  code: 'overreaching';
  /** Premier jour de la fenêtre où le signal apparaît. */
  since: string;
  text: string;
}

export type RecommendationLevel = 'rest' | 'easy' | 'moderate' | 'hard';

/** Raison du conseil : le texte (athlète ou coach) est écrit côté web. */
export type RecommendationReason =
  | 'overreaching'
  | 'recovery-red'
  | 'recovery-yellow'
  | 'recovery-green-tired'
  | 'recovery-green'
  | 'no-data'
  | 'form-low'
  | 'form-tired'
  | 'form-fresh';

export interface Recommendation {
  level: RecommendationLevel;
  reason: RecommendationReason;
  /** Vrai si la recommandation repose sur la seule Forme (pas de mesure de récupération). */
  formOnly: boolean;
  /** Vrai si le ressenti du matin est mauvais (il confirme, ou fait baisser le conseil d'un cran). */
  feeling: boolean;
  /** Vrai si le ressenti a fait baisser le conseil d'un cran. */
  downgraded: boolean;
}

/* ---------- Outils ---------- */

export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const valid = (v: number | null | undefined, lo: number, hi: number): v is number => v != null && Number.isFinite(v) && v >= lo && v <= hi;

/** Mesures plausibles seulement : une valeur aberrante (capteur, saisie) est ignorée. */
const hrvOf = (d: WellnessDay | undefined): number | null => (d && valid(d.hrv, 5, 300) ? d.hrv : null);
const rhrOf = (d: WellnessDay | undefined): number | null => (d && valid(d.restingHr, 25, 120) ? d.restingHr : null);
const sleepOf = (d: WellnessDay | undefined): number | null => (d && valid(d.sleepSecs, HOUR, 16 * HOUR) ? d.sleepSecs : null);

/** Moyenne et écart-type (échantillon) ; null sous `MIN_BASELINE_POINTS` valeurs. */
export function baselineOf(values: number[], minSd = 0): Baseline | null {
  if (values.length < MIN_BASELINE_POINTS) return null;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1);
  return { mean, sd: Math.max(minSd, Math.sqrt(variance)), n: values.length };
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function indexByDate(days: readonly WellnessDay[]): Map<string, WellnessDay> {
  return new Map(days.map((d) => [d.date, d]));
}

/** Jours [from, to] inclus, du plus ancien au plus récent. */
function range(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Normes HRV (en ln) et FC au repos sur les 60 jours qui précèdent `day` (exclu). */
export function baselinesBefore(byDate: ReadonlyMap<string, WellnessDay>, day: string, days = BASELINE_DAYS): { lnHrv: Baseline | null; restingHr: Baseline | null } {
  const lnHrv: number[] = [];
  const rhr: number[] = [];
  for (const d of range(addDays(day, -days), addDays(day, -1))) {
    const w = byDate.get(d);
    const h = hrvOf(w);
    const r = rhrOf(w);
    if (h != null) lnHrv.push(Math.log(h));
    if (r != null) rhr.push(r);
  }
  return { lnHrv: baselineOf(lnHrv, MIN_SD_LN_HRV), restingHr: baselineOf(rhr, MIN_SD_RHR) };
}

/* ---------- Sommeil ---------- */

/** Besoin de base : médiane des 30 nuits avant `day`, bornée à [7 h, 9 h]. */
function baseNeedBefore(byDate: ReadonlyMap<string, WellnessDay>, day: string): number {
  const nights = range(addDays(day, -30), addDays(day, -1))
    .map((d) => sleepOf(byDate.get(d)))
    .filter((s): s is number => s != null);
  if (nights.length < MIN_BASELINE_POINTS) return BASE_NEED_DEFAULT;
  return clamp(median(nights), BASE_NEED_MIN, BASE_NEED_MAX);
}

/** Dette : sommeil manquant par rapport à la base sur les 7 nuits qui finissent le matin de `lastDay` (inclus). */
function debtUntil(byDate: ReadonlyMap<string, WellnessDay>, lastDay: string, base: number): number {
  let debt = 0;
  for (const d of range(addDays(lastDay, -(SLEEP_WINDOW - 1)), lastDay)) {
    const s = sleepOf(byDate.get(d));
    if (s != null) debt += Math.max(0, base - s);
  }
  return debt;
}

/** Besoin de la nuit qui suit le jour `day` (charge du jour, dette au matin de `day`). */
function needAfter(byDate: ReadonlyMap<string, WellnessDay>, loads: ReadonlyMap<string, number>, day: string): { need: number; base: number; debt: number } {
  const base = baseNeedBefore(byDate, addDays(day, 1));
  const debt = debtUntil(byDate, day, base);
  const extra = clamp((loads.get(day) ?? 0) * LOAD_EXTRA_PER_POINT, 0, LOAD_EXTRA_MAX);
  return { need: base + extra + Math.min(debt * DEBT_REPAY_SHARE, DEBT_REPAY_MAX), base, debt };
}

/**
 * Sommeil du matin `today` : nuit passée comparée à son besoin, dette,
 * régularité, besoin de la nuit prochaine. La régularité porte sur la
 * **durée** des nuits (Intervals.icu ne transmet pas les heures de coucher).
 */
export function sleepSummary(days: readonly WellnessDay[], loads: ReadonlyMap<string, number>, today: string): SleepSummary {
  const byDate = indexByDate(days);
  const lastNight = sleepOf(byDate.get(today));
  const before = needAfter(byDate, loads, addDays(today, -1));
  const tonight = needAfter(byDate, loads, today);
  const recent = range(addDays(today, -(SLEEP_WINDOW - 1)), today)
    .map((d) => sleepOf(byDate.get(d)))
    .filter((s): s is number => s != null);
  let regularity: number | null = null;
  if (recent.length >= 4) {
    const mean = recent.reduce((s, v) => s + v, 0) / recent.length;
    const sdMin = Math.sqrt(recent.reduce((s, v) => s + (v - mean) ** 2, 0) / recent.length) / 60;
    // 0 min d'écart-type → 100 ; 1 h → 28 ; au-delà de 83 min → 0.
    regularity = Math.round(clamp(100 - sdMin * 1.2, 0, 100));
  }
  return {
    lastNightSecs: lastNight,
    lastNightNeedSecs: Math.round(before.need),
    performance: lastNight == null ? null : Math.round(clamp(lastNight / before.need, 0, 1) * 100),
    needTonightSecs: Math.round(tonight.need),
    baseNeedSecs: Math.round(tonight.base),
    debtSecs: Math.round(tonight.debt),
    regularity,
    nights: recent.length,
  };
}

/* ---------- Récupération ---------- */

export function statusOf(score: number): RecoveryStatus {
  if (score >= GREEN_MIN) return 'green';
  if (score >= YELLOW_MIN) return 'yellow';
  return 'red';
}

/**
 * Score de récupération du matin `today` (0 → 100). Composantes, en écarts à
 * la norme de l'athlète (bornés à ±3) :
 *  - HRV : (ln HRV − moyenne) / écart-type, plus haut = mieux (poids 0,5) ;
 *  - FC au repos : même calcul inversé, plus bas = mieux (poids 0,25) ;
 *  - sommeil : (nuit / besoin − 1) / 0,15, plafonné à +1 (dormir plus que le
 *    besoin aide peu) (poids 0,25).
 * Moyenne pondérée c des composantes présentes → score = 100 / (1 + e^−(c + 0,3)) :
 * un matin « dans la norme » vaut 57, un écart favorable d'un écart-type 79,
 * défavorable 33. Pente douce : le bruit d'une nuit à l'autre ne fait pas
 * passer du rouge au vert.
 * Null sans HRV ni FC au repos exploitables (le sommeil seul ne suffit pas).
 */
export function recoveryOf(days: readonly WellnessDay[], loads: ReadonlyMap<string, number>, today: string): Recovery | null {
  const byDate = indexByDate(days);
  const row = byDate.get(today);
  const hrv = hrvOf(row);
  const rhr = rhrOf(row);
  const { lnHrv, restingHr } = baselinesBefore(byDate, today);
  const zHrv = hrv != null && lnHrv ? clamp((Math.log(hrv) - lnHrv.mean) / lnHrv.sd, -3, 3) : null;
  const zRhr = rhr != null && restingHr ? clamp(-(rhr - restingHr.mean) / restingHr.sd, -3, 3) : null;
  if (zHrv == null && zRhr == null) return null;

  const sleep = sleepSummary(days, loads, today);
  const zSleep = sleep.lastNightSecs != null ? clamp((sleep.lastNightSecs / sleep.lastNightNeedSecs - 1) / 0.15, -3, 1) : null;

  let sum = 0;
  let weight = 0;
  for (const [z, w] of [
    [zHrv, WEIGHTS.hrv],
    [zRhr, WEIGHTS.restingHr],
    [zSleep, WEIGHTS.sleep],
  ] as const) {
    if (z == null) continue;
    sum += z * w;
    weight += w;
  }
  const c = sum / weight;
  const score = Math.round(100 / (1 + Math.exp(-(c + 0.3))));
  const r2 = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100);
  return {
    score,
    status: statusOf(score),
    hrv,
    hrvNormal: lnHrv ? Math.round(Math.exp(lnHrv.mean)) : null,
    restingHr: rhr,
    restingHrNormal: restingHr ? Math.round(restingHr.mean) : null,
    sleepSecs: sleep.lastNightSecs,
    sleepNeedSecs: sleep.lastNightNeedSecs,
    components: { hrv: r2(zHrv), restingHr: r2(zRhr), sleep: r2(zSleep) },
  };
}

/* ---------- Alerte de surmenage ---------- */

/** Jours examinés pour l'alerte (aujourd'hui compris) et jours mesurés minimum. */
const ALERT_WINDOW = 3;
const ALERT_MIN_DAYS = 2;

/**
 * Surmenage ou début de maladie probable : sur les 3 derniers matins (au
 * moins 2 mesurés), HRV moyenne sous la norme d'au moins un écart-type
 * **et** FC au repos moyenne au-dessus d'au moins max(1 écart-type, 3 bpm).
 * Normes calculées sur les 60 jours qui précèdent la fenêtre (le signal ne
 * se dilue pas dans sa propre norme). Null sinon.
 */
export function overreachingOf(days: readonly WellnessDay[], today: string): OverreachingAlert | null {
  const byDate = indexByDate(days);
  const since = addDays(today, -(ALERT_WINDOW - 1));
  const { lnHrv, restingHr } = baselinesBefore(byDate, since);
  if (!lnHrv || !restingHr) return null;
  const window = range(since, today).map((d) => byDate.get(d));
  const lnH = window.map(hrvOf).filter((v): v is number => v != null).map(Math.log);
  const rh = window.map(rhrOf).filter((v): v is number => v != null);
  if (lnH.length < ALERT_MIN_DAYS || rh.length < ALERT_MIN_DAYS) return null;
  const meanLnH = lnH.reduce((s, v) => s + v, 0) / lnH.length;
  const meanRh = rh.reduce((s, v) => s + v, 0) / rh.length;
  const hrvLow = meanLnH <= lnHrv.mean - lnHrv.sd;
  const rhrHigh = meanRh >= restingHr.mean + Math.max(restingHr.sd, 3);
  if (!hrvLow || !rhrHigh) return null;
  const hrvDrop = Math.round((1 - Math.exp(meanLnH - lnHrv.mean)) * 100);
  const rhrRise = Math.round(meanRh - restingHr.mean);
  return {
    code: 'overreaching',
    since,
    text: `HRV ${hrvDrop} % sous la normale et FC au repos +${rhrRise} bpm depuis ${ALERT_WINDOW} jours : fatigue profonde ou début de maladie possible.`,
  };
}

/* ---------- Recommandation ---------- */

type Base = Pick<Recommendation, 'level' | 'reason' | 'formOnly'>;

/** Conseil d'après les seules mesures (récupération, Forme, alerte). */
function baseRecommendation(recovery: Recovery | null, form: number | null, alert: OverreachingAlert | null): Base {
  if (alert) return { level: 'rest', reason: 'overreaching', formOnly: false };
  if (recovery) {
    if (recovery.status === 'red') return { level: 'easy', reason: 'recovery-red', formOnly: false };
    if (recovery.status === 'yellow') return { level: 'moderate', reason: 'recovery-yellow', formOnly: false };
    if (form != null && form < -20) return { level: 'moderate', reason: 'recovery-green-tired', formOnly: false };
    return { level: 'hard', reason: 'recovery-green', formOnly: false };
  }
  if (form == null) return { level: 'moderate', reason: 'no-data', formOnly: true };
  if (form < -25) return { level: 'easy', reason: 'form-low', formOnly: true };
  if (form < -10) return { level: 'moderate', reason: 'form-tired', formOnly: true };
  return { level: 'hard', reason: 'form-fresh', formOnly: true };
}

const ONE_NOTCH_DOWN: Partial<Record<RecommendationLevel, RecommendationLevel>> = { hard: 'moderate', moderate: 'easy' };

/**
 * Conseil du jour : la récupération décide ; la Forme (fitness − fatigue du
 * matin) tempère un feu vert quand la fatigue accumulée est forte. Sans
 * mesure de récupération, la Forme seule. Un ressenti du matin nettement
 * mauvais (`feelingLow`) baisse le conseil d'un cran (jamais jusqu'au repos,
 * réservé à l'alerte de surmenage) ; un bon ressenti ne le relève jamais.
 */
export function recommendationOf(
  recovery: Recovery | null,
  form: number | null,
  alert: OverreachingAlert | null,
  morning: MorningAnswers | null = null,
): Recommendation {
  const base = baseRecommendation(recovery, form, alert);
  const feeling = feelingLow(morning);
  const lower = feeling ? ONE_NOTCH_DOWN[base.level] : undefined;
  return { ...base, level: lower ?? base.level, feeling, downgraded: lower != null };
}
