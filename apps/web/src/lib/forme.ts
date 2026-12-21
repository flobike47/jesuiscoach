import type { RecoveryStatus } from '@/types';

/**
 * Présentation de l'onglet Forme (pure, sans React) : couleurs, mots d'état,
 * durées et écarts à la normale.
 */

export const STATUS_COLOR: Record<RecoveryStatus, string> = {
  green: 'var(--green)',
  yellow: 'var(--yellow)',
  red: 'var(--red)',
};

/** Mot d'état : l'athlète lit « tu », le coach lit l'état de l'athlète. */
export function statusLabel(status: RecoveryStatus, audience: 'athlete' | 'coach' = 'athlete'): string {
  if (audience === 'coach') return { green: 'Récupéré', yellow: 'Récupération moyenne', red: 'À ménager' }[status];
  return { green: 'Bien récupéré', yellow: 'Récupération moyenne', red: 'Récupère encore' }[status];
}

/** « 7 h 05 », « 45 min » ; tiret si inconnu. */
export function formatSleep(secs: number | null | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return '–';
  const total = Math.round(secs / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

/**
 * Écart à la normale en mots (z : écarts-types, positif = favorable).
 * Seuil ±0,5 : en dessous, la variation du jour est du bruit.
 */
export function deviationLabel(z: number | null | undefined): { text: string; color: string } | null {
  if (z == null) return null;
  if (z >= 0.5) return { text: 'Mieux que d’habitude', color: 'var(--green)' };
  if (z <= -1) return { text: 'Nettement moins bien', color: 'var(--red)' };
  if (z <= -0.5) return { text: 'Un peu moins bien', color: 'var(--orange)' };
  return { text: 'Dans la normale', color: 'var(--label-2)' };
}

/** Le score affiché est-il celui d'un autre jour que `today` ? Renvoie « mesure d'hier » le cas échéant. */
export function staleLabel(date: string, today: string): string | null {
  return date === today ? null : 'Mesure d’hier : ta montre n’a pas encore envoyé celle de ce matin.';
}

/** Jours de mesure qui manquent pour établir la norme. */
export function calibrationLeft(c: { days: number; needed: number }): number {
  return Math.max(0, c.needed - c.days);
}

/** Initiale du jour de la semaine (L M M J V S D) pour l'axe de l'historique. */
export function weekdayInitial(date: string): string {
  return 'DLMMJVS'[new Date(`${date}T12:00:00Z`).getUTCDay()];
}
