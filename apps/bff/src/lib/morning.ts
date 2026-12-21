/**
 * Ressenti du matin : jambes, fatigue, stress, humeur, motivation, de 1
 * (meilleure valeur) à 4 (moins bonne). Fonctions pures, sans réseau ni base.
 */

export const MORNING_FIELDS = ['soreness', 'fatigue', 'stress', 'mood', 'motivation'] as const;
export type MorningField = (typeof MORNING_FIELDS)[number];

export type MorningAnswers = Record<MorningField, number | null>;

export interface MorningCheckin extends MorningAnswers {
  day: string;
  note: string | null;
}

/** Une réponse vaut « mauvaise » à partir de 3 (lourdes, fatigué, élevé, bof, moyenne). */
const BAD = 3;

/**
 * Ressenti nettement mauvais : au moins deux réponses à 3 ou 4, ou des
 * jambes ou une fatigue au pire (4). Une seule réponse moyenne ne suffit pas.
 */
export function feelingLow(m: MorningAnswers | null): boolean {
  if (!m) return false;
  const values = MORNING_FIELDS.map((f) => m[f]).filter((v): v is number => v != null);
  const bad = values.filter((v) => v >= BAD).length;
  return bad >= 2 || m.soreness === 4 || m.fatigue === 4;
}

/**
 * Valide les réponses envoyées par l'athlète : entiers de 1 à 4 ou null, au
 * moins une réponse. Renvoie un message d'erreur, ou les réponses.
 */
export function parseAnswers(body: Record<string, unknown>): MorningAnswers | string {
  const out = {} as MorningAnswers;
  for (const f of MORNING_FIELDS) {
    const v = body[f] ?? null;
    if (v !== null && (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 4)) return `${f} entre 1 et 4`;
    out[f] = v as number | null;
  }
  if (MORNING_FIELDS.every((f) => out[f] == null)) return 'au moins une réponse';
  return out;
}
