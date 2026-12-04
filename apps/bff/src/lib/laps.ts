import type { FitLap } from './fit.js';

/**
 * Tours d'une sortie → séries affichées. Les tours d'une séance structurée
 * (Garmin, Coros, MyWhoosh, Zwift…) ou pris à la main deviennent la liste des
 * séries, récupérations comprises ; les tours automatiques (tous les km, tous
 * les 5 km…) ne disent rien de la séance et sont ignorés.
 */

export type LapKind = 'warmup' | 'work' | 'recovery' | 'cooldown';

export interface WorkoutLap extends FitLap {
  kind: LapKind;
  /** Répétition dans une série (1, 2, 3…), sur les tours d'effort d'une série. */
  rep: number | null;
  /** Sur le premier tour d'une série répétée : « 3 × (1:00 / 1:00) ». */
  set: string | null;
}

/** Fermetures automatiques : temps, distance, position (auto-lap du compteur ou fin d'étape). */
const AUTO_TRIGGERS = new Set(['time', 'distance', 'position']);
/** Écart toléré entre tours « égaux » d'un auto-lap. */
const EVEN = 0.05;
/** Un tour au-dessus de la médiane de 10 % est un effort (quand le compteur ne le dit pas). */
const WORK_ABOVE_MEDIAN = 1.1;
/** Tour résiduel de fin de séance, ignoré. */
const TINY_SECS = 5;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Valeurs toutes à ± EVEN de leur médiane. */
const even = (xs: number[]) => xs.length > 0 && xs.every((x) => Math.abs(x - median(xs)) <= median(xs) * EVEN);

/**
 * Tours automatiques ? Seulement si le compteur les a tous fermés seul ET
 * qu'ils sont réguliers (même distance ou même durée, hors dernier tour) :
 * une étape de séance fermée « au temps » n'a pas des durées toutes égales.
 */
function automatic(laps: FitLap[]): boolean {
  const body = laps.slice(0, -1);
  if (body.length === 0) return false;
  if (!body.every((l) => l.trigger != null && AUTO_TRIGGERS.has(l.trigger))) return false;
  const distances = body.map((l) => l.distance ?? 0);
  return (distances.every((d) => d > 0) && even(distances)) || even(body.map((l) => l.timer));
}

/** Effort ou récupération, d'après l'intensité déclarée, sinon la puissance (vitesse, cardio) relative. */
function kinds(laps: FitLap[]): LapKind[] {
  if (laps.some((l) => l.intensity != null && l.intensity !== 'active')) {
    return laps.map((l) =>
      l.intensity === 'warmup' ? 'warmup' : l.intensity === 'cooldown' ? 'cooldown' : l.intensity === 'rest' || l.intensity === 'recovery' ? 'recovery' : 'work',
    );
  }
  const metric = (['watts', 'speed', 'heartrate'] as const).find((k) => laps.filter((l) => l[k] != null).length >= laps.length / 2);
  if (!metric) return laps.map(() => 'work');
  const values = laps.map((l) => l[metric]);
  const m = median(values.filter((v): v is number => v != null));
  const hard = values.map((v) => v != null && v > m * WORK_ABOVE_MEDIAN);
  // Tous au même niveau : simples tours, tous « effort ».
  if (!hard.some(Boolean)) return laps.map(() => 'work');
  const last = laps.length - 1;
  return hard.map((h, i) => (h ? 'work' : i === 0 ? 'warmup' : i === last ? 'cooldown' : 'recovery'));
}

const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;
const same = (a: number, b: number) => Math.abs(a - b) <= 2;

/**
 * Répétitions : au moins deux paires (effort, récup) de mêmes durées à la
 * suite → une série « n × (effort / récup) ». Une dernière répétition sans
 * récup derrière compte aussi.
 */
function groupSets(laps: WorkoutLap[]): void {
  let i = 0;
  while (i < laps.length - 1) {
    const work = laps[i];
    const rest = laps[i + 1];
    if (work.kind !== 'work' || rest.kind !== 'recovery') {
      i++;
      continue;
    }
    let count = 0;
    let j = i;
    while (j + 1 < laps.length && laps[j].kind === 'work' && laps[j + 1].kind === 'recovery' && same(laps[j].timer, work.timer) && same(laps[j + 1].timer, rest.timer)) {
      count++;
      j += 2;
    }
    if (j < laps.length && laps[j].kind === 'work' && same(laps[j].timer, work.timer) && count >= 1 && !(laps[j + 1]?.kind === 'recovery')) {
      count++;
      j++;
    }
    if (count >= 2) {
      work.set = `${count} × (${mmss(work.timer)} / ${mmss(rest.timer)})`;
      let rep = 0;
      for (let k = i; k < j; k++) if (laps[k].kind === 'work') laps[k].rep = ++rep;
      i = j;
    } else {
      i++;
    }
  }
}

/**
 * Tours à afficher comme séries, ou null s'ils ne disent rien de la séance
 * (moins de deux tours, tours automatiques). `planned` : sortie liée à une
 * séance prévue, dont les tours sont forcément ceux de la séance.
 */
export function workoutLaps(raw: FitLap[], planned = false): WorkoutLap[] | null {
  const laps = raw.filter((l, i) => !(i === raw.length - 1 && l.timer < TINY_SECS));
  if (laps.length < 2) return null;
  const structured = planned || laps.some((l) => l.step != null) || laps.some((l) => l.intensity != null && l.intensity !== 'active');
  if (!structured && automatic(laps)) return null;
  const k = kinds(laps);
  const out: WorkoutLap[] = laps.map((l, i) => ({ ...l, kind: k[i], rep: null, set: null }));
  groupSets(out);
  return out;
}
