import { useState } from 'react';
import { Section } from '@/components/ios';
import { useSaveMorning } from '@/hooks/useCoach';
import { EMPTY_MORNING, MORNING_QUESTIONS, type MorningField } from '@/lib/forme';
import type { MorningAnswers, MorningCheckin } from '@/types';

/**
 * Ressenti du matin : 5 questions à 4 choix (une touche chacune) et un mot
 * pour le coach. Même carte sur « Aujourd'hui » et dans l'onglet Récupération.
 * Déjà enregistré : les réponses restent affichées, le bouton revient au
 * premier changement.
 */
export function MorningCard({
  today,
  saved,
  header = 'Comment tu te sens ce matin ?',
  onDone,
}: {
  today: string;
  saved: MorningCheckin | null;
  header?: string;
  /** Appelé après l'enregistrement (l'onglet Récupération replie la carte). */
  onDone?: () => void;
}) {
  const save = useSaveMorning();
  const initial: MorningAnswers = saved ?? EMPTY_MORNING;
  const [answers, setAnswers] = useState<MorningAnswers>(initial);
  const [note, setNote] = useState(saved?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const count = MORNING_QUESTIONS.filter((q) => answers[q.field] != null).length;
  const dirty = MORNING_QUESTIONS.some((q) => answers[q.field] !== initial[q.field]) || note !== (saved?.note ?? '');

  const pick = (field: MorningField, value: number) => setAnswers((a) => ({ ...a, [field]: value }));

  const submit = async () => {
    setError(null);
    if (count === 0) return setError('Réponds à au moins une question.');
    try {
      await save.mutateAsync({ day: today, ...answers, note: note.trim() || null });
      setNote(note.trim());
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Section header={header} footer={!dirty && saved ? 'Enregistré. Ton coach le voit aussi.' : 'Ton coach le voit aussi.'}>
      {MORNING_QUESTIONS.map((q) => (
        <div key={q.field} className="cell" style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
          <span id={`morning-${q.field}`} style={{ fontSize: 15, fontWeight: 600 }}>
            {q.label}
          </span>
          <div role="radiogroup" aria-labelledby={`morning-${q.field}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
            {q.options.map((label, i) => {
              const value = i + 1;
              const on = answers[q.field] === value;
              return (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onPointerDown={() => pick(q.field, value)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && pick(q.field, value)}
                  className="pressable"
                  style={{
                    minHeight: 44,
                    padding: '4px 2px',
                    borderRadius: 10,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 13,
                    lineHeight: 1.15,
                    fontWeight: on ? 600 : 400,
                    background: on ? 'var(--tint)' : 'var(--fill)',
                    color: on ? '#fff' : 'var(--label)',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <label className="cell" style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
        <span className="footnote secondary">Un mot pour ton coach (facultatif)</span>
        <textarea
          aria-label="Un mot pour ton coach"
          placeholder="Sommeil, douleur, contexte…"
          maxLength={500}
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          style={{ minHeight: 56, fontFamily: 'inherit', fontSize: 16, color: 'var(--label)', background: 'var(--fill)', borderRadius: 10, border: 'none', padding: '10px 12px', resize: 'none' }}
        />
      </label>

      {(dirty || !saved) && (
        <div className="cell" style={{ display: 'block' }}>
          <button
            type="button"
            className="button filled block pressable"
            onClick={submit}
            disabled={save.isPending}
            style={{ minHeight: 48, borderRadius: 12, fontSize: 17, opacity: save.isPending ? 0.6 : 1 }}
          >
            {save.isPending ? 'Enregistrement…' : count === 5 || count === 0 ? 'Enregistrer' : `Enregistrer (${count} sur 5)`}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="footnote" style={{ color: 'var(--red)', margin: 0, padding: '0 16px 12px' }}>
          {error}
        </p>
      )}
    </Section>
  );
}
