import { useEffect, useRef, type ComponentType } from 'react';
import { Bike, Dumbbell, Ellipsis, Flag, Footprints, MessageSquare, Moon, PersonStanding, StickyNote, Waves } from 'lucide-react';
import { NumberStepper } from '@/components/common/NumberStepper';
import { TimeInput } from '@/components/ios';
import { EFFORT_LABELS, SESSION_SPORT_LABELS, type SessionSport } from '@/lib/sessionType';

/**
 * Champs communs aux feuilles d'ajout et de modification du calendrier :
 * choix du type (maquette O), heure, et séance libre (renfo, mobilité,
 * autre : durée, effort visé, consignes — maquette P).
 */

/** Ce que l'on ajoute : une séance d'un sport donné, ou un autre type d'événement. */
export type EntryChoice = SessionSport | 'meeting' | 'race' | 'rest' | 'note';

type Icon = ComponentType<{ size?: number; color?: string; 'aria-hidden'?: boolean }>;

const ICONS: Record<EntryChoice, Icon> = {
  Ride: Bike,
  Run: Footprints,
  Swim: Waves,
  Strength: Dumbbell,
  Mobility: PersonStanding,
  Other: Ellipsis,
  meeting: MessageSquare,
  race: Flag,
  rest: Moon,
  note: StickyNote,
};

const LABELS: Record<EntryChoice, string> = {
  ...SESSION_SPORT_LABELS,
  meeting: 'Débriefing',
  race: 'Compétition',
  rest: 'Repos',
  note: 'Note',
};

/** Couleur d'accent par type (jetons de styles.css). */
const ENTRY_COLOR: Record<EntryChoice, string> = {
  Ride: 'var(--tint)',
  Run: 'var(--tint)',
  Swim: 'var(--tint)',
  Strength: 'var(--purple)',
  Mobility: 'var(--teal)',
  Other: 'var(--label-2)',
  meeting: 'var(--indigo)',
  race: 'var(--orange)',
  rest: 'var(--label-2)',
  note: 'var(--label-2)',
};

export function EntryIcon({ choice, size = 16, color }: { choice: EntryChoice; size?: number; color?: string }) {
  const I = ICONS[choice];
  return <I size={size} color={color ?? ENTRY_COLOR[choice]} aria-hidden />;
}

/** Grille de types (5 colonnes). */
export function EntryTypePicker({ value, onChange, choices }: { value: EntryChoice; onChange: (c: EntryChoice) => void; choices: readonly EntryChoice[] }) {
  return (
    <div role="radiogroup" aria-label="Type" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6 }}>
      {choices.map((c) => {
        const on = c === value;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(c)}
            className="pressable"
            style={{
              minHeight: 60,
              borderRadius: 12,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              fontSize: 12,
              fontWeight: 500,
              background: on ? 'color-mix(in srgb, var(--tint) 22%, transparent)' : 'var(--fill)',
              color: on ? 'var(--tint)' : 'var(--label)',
              boxShadow: on ? 'inset 0 0 0 2px var(--tint)' : 'none',
            }}
          >
            <EntryIcon choice={c} size={22} color="currentColor" />
            {LABELS[c]}
          </button>
        );
      })}
    </div>
  );
}

/** Ligne « Heure » facultative (HH:MM) ; vide = pas d'heure. À poser dans un `.group`. */
export function TimeRow({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="cell picker-row">
      <span>Heure</span>
      <TimeInput label="Heure (facultative)" placeholder="facultative" value={value} onChange={onChange} />
      {value && (
        <button type="button" onClick={() => onChange('')} style={{ color: 'var(--tint)', fontSize: 15, minHeight: 44 }}>
          Effacer
        </button>
      )}
    </div>
  );
}

/** Heure facultative, dans son propre groupe. */
export function TimeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="group" style={{ marginTop: 12 }}>
      <TimeRow value={value} onChange={onChange} />
    </div>
  );
}

/** Ligne « Durée » d'une séance libre (minutes). À poser dans un `.group`. */
export function DurationRow({ minutes, onMinutes }: { minutes: number | null; onMinutes: (v: number) => void }) {
  return (
    <div className="cell">
      <NumberStepper label="Durée" value={minutes} onChange={onMinutes} min={5} max={600} step={5} unit="min" />
    </div>
  );
}

/** Durée proposée à la création d'une séance libre (maquettes J et P). */
export const DEFAULT_FREE_MINUTES: Partial<Record<SessionSport, number>> = { Strength: 45, Mobility: 30 };

/**
 * Effort ressenti visé, de 1 à 10, sur une rangée qui défile (maquette P :
 * cibles de 44 px, la valeur choisie amenée au centre) ; un second toucher
 * sur la valeur choisie l'efface.
 */
export function EffortPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const row = useRef<HTMLDivElement>(null);
  // À l'ouverture seulement : la valeur choisie visible sans faire défiler à la main.
  useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (on && row.current) row.current.scrollLeft = on.offsetLeft - (row.current.clientWidth - on.offsetWidth) / 2;
  }, []);
  return (
    <>
      <h3 className="section-header" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Effort visé</span>
        <span style={{ textTransform: 'none' }}>{value ? `${value} · ${EFFORT_LABELS[value]}` : 'facultatif'}</span>
      </h3>
      <div ref={row} role="radiogroup" aria-label="Effort ressenti visé, de 1 à 10" className="effort-row">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const on = n === value;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${n}, ${EFFORT_LABELS[n]}`}
              onClick={() => onChange(on ? null : n)}
              className="pressable tabular-nums"
              style={{ flex: '0 0 44px', minHeight: 44, borderRadius: 8, fontSize: 15, fontWeight: 600, background: on ? 'var(--fill-2)' : 'transparent', color: 'var(--label)', boxShadow: on ? 'inset 0 0 0 1.5px var(--label-2)' : 'none' }}
            >
              {n}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** Séance libre : durée (minutes), effort visé et consignes en texte. `showDuration` à false : la durée est déjà dans le groupe du dessus. */
export function FreeSessionFields({
  minutes,
  onMinutes,
  effort,
  onEffort,
  instructions,
  onInstructions,
  showDuration = true,
}: {
  minutes: number | null;
  onMinutes: (v: number) => void;
  effort: number | null;
  onEffort: (v: number | null) => void;
  instructions: string;
  onInstructions: (v: string) => void;
  showDuration?: boolean;
}) {
  return (
    <>
      {showDuration && (
        <div style={{ marginTop: 12 }}>
          <NumberStepper label="Durée" value={minutes} onChange={onMinutes} min={5} max={600} step={5} unit="min" />
        </div>
      )}
      <EffortPicker value={effort} onChange={onEffort} />
      <h3 className="section-header">Consignes</h3>
      <div className="group">
        <textarea
          className="field prose"
          aria-label="Consignes de la séance"
          placeholder={'Exercices, séries, répétitions, récupération…\nEx. 3 tours :\n• Squat × 12\n• Fentes × 10 par jambe\n• Gainage 45 s'}
          rows={7}
          value={instructions}
          onChange={(e) => onInstructions(e.target.value)}
          maxLength={4000}
        />
      </div>
      <p className="section-footer">Envoyée à Intervals.icu comme séance de musculation : elle arrive sur la montre avec ces consignes, sans paliers. Pas de charge calculée.</p>
    </>
  );
}
