import { useState, type ReactNode } from 'react';
import { Section } from '@/components/ios';
import { FEELINGS, RPE_LABELS } from './feelings';

export interface FeedbackValue {
  /** 1 = très mal … 5 = en pleine forme */
  feeling: number | null;
  rpe: number | null;
  note: string | null;
}

/**
 * Ressenti (visages), effort perçu (1 → 10) et un mot pour le coach : le
 * ressenti du jour (« Aujourd'hui ») et celui d'une sortie (son détail).
 */
export function FeedbackForm({
  header,
  initial,
  saved,
  withEffort,
  requireFeeling,
  submitLabel,
  savedFooter,
  pending,
  onSubmit,
}: {
  header: string;
  /** Valeurs de départ (enregistrées, ou reprises d'ailleurs). */
  initial: FeedbackValue | null;
  /** true : `initial` est déjà enregistré (le bouton n'apparaît qu'après un changement). */
  saved: boolean;
  /** Effort perçu et note (seulement s'il y a une sortie). */
  withEffort: boolean;
  /** Ressenti obligatoire ; sinon il faut au moins un des trois. */
  requireFeeling: boolean;
  submitLabel: string;
  /** Pied de section quand rien n'a changé depuis l'enregistrement (ou les valeurs reprises). */
  savedFooter?: ReactNode;
  pending: boolean;
  onSubmit: (value: FeedbackValue) => Promise<unknown>;
}) {
  const [feeling, setFeeling] = useState<number | null>(initial?.feeling ?? null);
  const [rpe, setRpe] = useState<number | null>(initial?.rpe ?? null);
  const [note, setNote] = useState(initial?.note ?? '');
  const [noteOpen, setNoteOpen] = useState(Boolean(initial?.note));
  const [error, setError] = useState<string | null>(null);
  const dirty = feeling !== (initial?.feeling ?? null) || rpe !== (initial?.rpe ?? null) || note !== (initial?.note ?? '');

  const submit = async () => {
    setError(null);
    if (requireFeeling && feeling == null) return setError('Choisis comment tu te sens.');
    if (feeling == null && rpe == null && !note.trim()) return setError('Choisis ton ressenti, ton effort ou écris un mot.');
    try {
      await onSubmit({ feeling, rpe, note: note.trim() || null });
      // Comme le BFF : la note enregistrée est sans espaces autour (sinon le formulaire resterait « modifié »).
      setNote(note.trim());
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const footer = !dirty ? savedFooter : undefined;

  return (
    <Section header={header} footer={footer}>
      {/* Visages avec libellés visibles */}
      <div className="cell" style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'flex-start' }}>
        {FEELINGS.map(({ value, label, icon: Icon, color }) => {
          const on = feeling === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={label}
              onPointerDown={() => setFeeling(value)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setFeeling(value)}
              className="pressable"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                minWidth: 56,
                background: 'none',
                border: 'none',
                color: 'inherit',
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  background: on ? `color-mix(in srgb, ${color} 22%, transparent)` : 'var(--fill)',
                  color: on ? color : 'var(--label-3)',
                  boxShadow: on ? `inset 0 0 0 2px ${color}` : 'none',
                }}
              >
                <Icon size={26} strokeWidth={1.8} aria-hidden />
              </span>
              <span
                style={{
                  fontSize: 11,
                  color: on ? color : 'var(--label-2)',
                  fontWeight: on ? 600 : 400,
                  textAlign: 'center',
                  marginBottom: 12,
                }}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Effort perçu (seulement s'il y a une sortie) */}
      {withEffort && (
        <>
          <div className="cell" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span>Effort perçu</span>
            <span style={{ fontSize: 15, fontWeight: 600, color: rpe ? 'var(--label)' : 'var(--label-2)', fontVariantNumeric: 'tabular-nums' }}>
              {rpe ? `${rpe} · ${RPE_LABELS[rpe]}` : '–'}
            </span>
          </div>
          <div
            className="cell"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(10, minmax(0, 1fr))',
              gap: 4,
              padding: '10px 16px',
            }}
            role="radiogroup"
            aria-label="Effort perçu de 1 à 10"
          >
            {Array.from({ length: 10 }, (_, i) => i + 1).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={rpe === value}
                onPointerDown={() => setRpe(value)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setRpe(value)}
                className="pressable"
                style={{
                  minHeight: 44,
                  borderRadius: 10,
                  background: rpe === value ? 'var(--orange)' : 'var(--fill)',
                  color: rpe === value ? 'var(--label)' : 'var(--label-2)',
                  fontWeight: 600,
                  fontSize: 13,
                  border: 'none',
                  cursor: 'pointer',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="cell" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--label-2)', padding: '10px 16px' }}>
            <span>Très facile</span>
            <span>Maximal</span>
          </div>
        </>
      )}

      {/* Note repliée derrière lien ou dépliée si elle existe */}
      {withEffort && (
        <div className="cell" style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
          {!noteOpen && (
            <button
              type="button"
              onClick={() => setNoteOpen(true)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--tint)',
                cursor: 'pointer',
                fontSize: 15,
                textAlign: 'left',
                padding: 0,
              }}
            >
              {note ? 'Modifier un mot' : 'Ajouter un mot'}
            </button>
          )}
          {noteOpen && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '0.5px solid var(--separator)', paddingTop: 12 }}>
              <span className="footnote secondary">Un mot pour ton coach</span>
              <textarea
                aria-label="Un mot pour ton coach"
                placeholder="Sommeil, douleur, motivation…"
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                style={{ minHeight: 72, fontFamily: 'inherit', fontSize: 15, background: 'var(--fill)', borderRadius: 10, border: 'none', padding: '10px 12px', resize: 'none' }}
              />
            </label>
          )}
        </div>
      )}

      {(dirty || !saved) && (
        <button
          type="button"
          className="cell"
          onClick={submit}
          disabled={pending}
          style={{ color: 'var(--tint)', fontWeight: 600, justifyContent: 'center', minHeight: 48 }}
        >
          {pending ? 'Envoi…' : submitLabel}
        </button>
      )}
      {error && (
        <p role="alert" className="footnote" style={{ color: 'var(--red)', margin: 0, padding: '0 16px 12px' }}>
          {error}
        </p>
      )}
    </Section>
  );
}
