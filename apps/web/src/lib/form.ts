/**
 * Interprétation de la forme (fitness − fatigue, Intervals.icu).
 * 5 zones : surcharge, productif, neutre, frais, désentraînement.
 */

export interface FormZone {
  key: 'risk' | 'productive' | 'neutral' | 'fresh' | 'transition';
  label: string;
  athleteLabel: string;
  advice: string;
  color: string;
}

/**
 * Détermine la zone de forme d'après le score (fitness − fatigue).
 * Seuils d'Intervals.icu : < −30 risk ; −30…−10 productive ; −10…5 neutral ; 5…25 fresh ; > 25 transition.
 */
/**
 * Calcule la position du curseur sur la jauge de forme (−50…+40).
 * Les 5 segments ont des largeurs proportionnelles 1.2, 1.6, 1, 1.3, 0.9.
 * Retourne un pourcentage (0…100).
 */
export function gaugePosition(form: number): number {
  const proportions = [1.2, 1.6, 1, 1.3, 0.9];
  const boundaries = [-50, -30, -10, 5, 25, 40];
  const normalizedForm = Math.max(-50, Math.min(40, form));
  const totalWidth = proportions.reduce((a, b) => a + b, 0);

  // Trouver le segment contenant form
  let segmentIndex = proportions.length - 1; // Par défaut, dernier segment
  for (let i = 0; i < boundaries.length - 1; i++) {
    if (normalizedForm >= boundaries[i] && normalizedForm <= boundaries[i + 1]) {
      segmentIndex = i;
      break;
    }
  }

  // Calculer la position relative dans le segment
  const segmentStart = boundaries[segmentIndex];
  const segmentEnd = boundaries[segmentIndex + 1];
  const segmentRange = segmentEnd - segmentStart;
  const positionInSegment = segmentRange > 0 ? (normalizedForm - segmentStart) / segmentRange : 1; // 0…1

  // Calculer la largeur cumulée jusqu'au début de ce segment
  const cumulativeWidth = proportions.slice(0, segmentIndex).reduce((a, b) => a + b, 0);
  const segmentWidth = proportions[segmentIndex];

  // Position finale en pourcentage
  const position = ((cumulativeWidth + positionInSegment * segmentWidth) / totalWidth) * 100;
  return Math.round(position * 1000) / 1000; // Éviter les erreurs d'arrondi à virgule flottante
}

export function formZone(form: number): FormZone {
  if (form < -30) {
    return {
      key: 'risk',
      label: 'Surcharge',
      athleteLabel: 'Très fatigué·e',
      advice: 'Deux jours faciles avant le prochain effort intense.',
      color: 'var(--red)',
    };
  }
  if (form < -10) {
    return {
      key: 'productive',
      label: 'Productif',
      athleteLabel: 'En progression',
      advice: 'Tu encaisses bien la charge. Garde les sorties faciles vraiment faciles.',
      color: 'var(--green)',
    };
  }
  if (form < 5) {
    return {
      key: 'neutral',
      label: 'Neutre',
      athleteLabel: 'Stable',
      advice: 'Ni fatigue ni fraîcheur : bon moment pour une séance clé.',
      color: 'var(--gray)',
    };
  }
  if (form < 25) {
    return {
      key: 'fresh',
      label: 'Frais',
      athleteLabel: 'Frais',
      advice: 'Tu es reposé·e : idéal avant une course.',
      color: 'var(--blue)',
    };
  }
  return {
    key: 'transition',
    label: 'Désentraînement',
    athleteLabel: 'Très reposé·e',
    advice: 'La forme baisse faute de charge : reprendre progressivement.',
    color: 'var(--yellow)',
  };
}

/** Libellés courts des cinq zones, sous la jauge du coach (maquette B). */
export const ZONE_SHORT_LABELS = ['Risque', 'Productif', 'Neutre', 'Frais', 'Repos'] as const;

/** Un jour de la courbe : la forme affichée est fitness − fatigue, comme le chiffre de la carte. */
export interface FormPoint {
  date: string;
  fitness: number;
  fatigue: number;
}

const formAt = (p: FormPoint) => p.fitness - p.fatigue;

/**
 * Nombre de jours, en partant du plus récent, passés dans la zone de `form`.
 * `whole` : toute la série est dans cette zone (« depuis plus de N jours »).
 */
export function daysInZone(series: FormPoint[], form: number): { days: number; whole: boolean } {
  const key = formZone(form).key;
  let days = 0;
  for (let i = series.length - 1; i >= 0 && formZone(formAt(series[i])).key === key; i--) days++;
  return { days, whole: days > 0 && days === series.length };
}

/** « depuis 4 jours », « depuis aujourd'hui », « depuis plus de 90 jours » ; null sans série. */
export function zoneSinceLabel(series: FormPoint[], form: number): string | null {
  const { days, whole } = daysInZone(series, form);
  if (days === 0) return null;
  if (whole) return `depuis plus de ${days} jours`;
  return days === 1 ? 'depuis aujourd’hui' : `depuis ${days} jours`;
}

/** Bornes des zones (Intervals.icu), de la plus fatiguée à la plus reposée. */
const ZONE_BOUNDS = [-30, -10, 5, 25];

/**
 * Courbe de forme dans un repère `width` × `height` (y vers le bas) : tracé,
 * bandes des zones (du haut vers le bas) et dernier point. L'échelle couvre au
 * moins −35…30 pour que les zones restent lisibles, et s'élargit si besoin.
 */
export function formCurve(
  series: FormPoint[],
  width: number,
  height: number,
): { path: string; bands: Array<{ key: FormZone['key']; y: number; h: number }>; last: { x: number; y: number; form: number } } | null {
  if (series.length < 2) return null;
  const values = series.map(formAt);
  const lo = Math.min(-35, Math.floor(Math.min(...values) - 3));
  const hi = Math.max(30, Math.ceil(Math.max(...values) + 3));
  const y = (v: number) => Math.round(((hi - v) / (hi - lo)) * height * 10) / 10;
  const x = (i: number) => Math.round((i / (series.length - 1)) * width * 10) / 10;
  const path = values.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join(' ');
  // Bandes du haut (repos) vers le bas (risque).
  const edges = [hi, ...[...ZONE_BOUNDS].reverse(), lo];
  const keys: Array<FormZone['key']> = ['transition', 'fresh', 'neutral', 'productive', 'risk'];
  const bands = keys
    .map((key, i) => {
      const top = y(Math.min(hi, edges[i]));
      const bottom = y(Math.max(lo, edges[i + 1]));
      return { key, y: top, h: Math.round((bottom - top) * 10) / 10 };
    })
    .filter((b) => b.h > 0);
  const lastForm = values[values.length - 1];
  return { path, bands, last: { x: width, y: y(lastForm), form: lastForm } };
}
