import { FEELINGS } from '@/components/workout/feelings';

/**
 * Pastille du ressenti de l'athlète sur une sortie (listes du coach). Sans
 * ressenti : rien, ou une place vide pour garder les titres alignés.
 */
export function FeelingBadge({ feeling, placeholder }: { feeling: number | null | undefined; placeholder?: boolean }) {
  const f = FEELINGS.find((x) => x.value === feeling);
  if (!f) return placeholder ? <span style={{ width: 24, flexShrink: 0 }} aria-hidden /> : null;
  return (
    <span role="img" aria-label={`Ressenti : ${f.label}`} title={f.label} style={{ display: 'inline-flex', flexShrink: 0, color: f.color }}>
      <f.icon size={24} strokeWidth={1.8} aria-hidden />
    </span>
  );
}
