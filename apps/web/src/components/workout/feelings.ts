import { Frown, Meh, Smile, Laugh, Angry, type LucideIcon } from 'lucide-react';

/** Ressenti : 1 = très mal … 5 = en pleine forme. */
export const FEELINGS: Array<{ value: number; label: string; icon: LucideIcon; color: string }> = [
  { value: 1, label: 'Épuisé·e', icon: Angry, color: 'var(--red)' },
  { value: 2, label: 'Fatigué·e', icon: Frown, color: 'var(--orange)' },
  { value: 3, label: 'Correct', icon: Meh, color: 'var(--yellow)' },
  { value: 4, label: 'Bien', icon: Smile, color: 'var(--green)' },
  { value: 5, label: 'En forme', icon: Laugh, color: 'var(--teal)' },
];

/** Libellés pour l'effort perçu (RPE). */
export const RPE_LABELS: Record<number, string> = {
  1: 'Très facile',
  2: 'Très facile',
  3: 'Facile',
  4: 'Facile',
  5: 'Modéré',
  6: 'Modéré',
  7: 'Dur',
  8: 'Dur',
  9: 'Très dur',
  10: 'Maximal',
};
