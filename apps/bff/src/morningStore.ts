import { config } from './config.js';
import { morningOf, upsertMorning } from './db/morningRepo.js';
import { addDays } from './lib/readiness.js';
import { MORNING_FIELDS, type MorningCheckin } from './lib/morning.js';
import { isoDay } from './lib/summary.js';
import { healthConsent } from './sharingStore.js';
import { Conflict } from './validation.js';

/**
 * Ressenti du matin : Postgres pour les vrais comptes, mémoire en démo (les
 * athlètes démo n'existent pas en base). Donnée de santé : ni écrite ni lue
 * sans l'accord santé de l'athlète.
 */

const SEED_DAYS = 7;
/** Julie (« Démo athlète ») n'a rien saisi aujourd'hui : la carte de saisie s'affiche. */
const DEMO_ATHLETE = 'demo-1';
/** Hugo : en surmenage dans la démo (mesures et ressenti mauvais depuis 3 jours). */
const DEMO_OVERREACHING = 'demo-6';

const saved = new Map<string, Map<string, MorningCheckin>>();

/** Ressentis fictifs et stables (même jour → mêmes réponses) des 7 derniers matins. */
function demoSeed(athleteId: string, today: string): MorningCheckin[] {
  const k = Number(athleteId.replace('demo-', ''));
  if (!Number.isInteger(k)) return [];
  const out: MorningCheckin[] = [];
  for (let i = SEED_DAYS - 1; i >= 0; i--) {
    if (i === 0 && athleteId === DEMO_ATHLETE) continue;
    // Un matin sur sept sans saisie (oubli) pour montrer la case vide.
    if ((k + i) % 7 === 3) continue;
    const day = addDays(today, -i);
    const answer = (f: number) => {
      if (athleteId === DEMO_OVERREACHING && i < 3) return f === 2 || f === 3 ? 2 : 4 - (f % 2);
      return 1 + ((k * 3 + i * 5 + f * 7) % 3);
    };
    const m = Object.fromEntries(MORNING_FIELDS.map((f, j) => [f, answer(j)])) as Record<(typeof MORNING_FIELDS)[number], number>;
    out.push({ day, ...m, note: null });
  }
  return out;
}

export async function saveMorning(me: { id: string; athleteId: string }, m: MorningCheckin): Promise<void> {
  if (!config.demoMode) return upsertMorning(me.id, m);
  if (!(await healthConsent(me.athleteId))) throw new Conflict("Pas d'accord pour enregistrer des données de santé");
  const mine = saved.get(me.athleteId) ?? new Map<string, MorningCheckin>();
  mine.set(m.day, m);
  saved.set(me.athleteId, mine);
}

/** Ressentis entre deux dates, du plus récent au plus ancien ; vide sans accord santé. */
export async function listMorning(athleteId: string, from: string, to: string, now = new Date()): Promise<MorningCheckin[]> {
  if (!config.demoMode) return morningOf(athleteId, from, to);
  if (!(await healthConsent(athleteId))) return [];
  const byDay = new Map(demoSeed(athleteId, isoDay(now)).map((m) => [m.day, m]));
  for (const [day, m] of saved.get(athleteId) ?? []) byDay.set(day, m);
  return [...byDay.values()].filter((m) => m.day >= from && m.day <= to).sort((a, b) => b.day.localeCompare(a.day));
}

/** Démo : retrait de l'accord santé, les ressentis saisis sont effacés (comme en base). */
export function clearDemoMorning(athleteId: string): void {
  saved.delete(athleteId);
}
