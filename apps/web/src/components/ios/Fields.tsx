import type { ReactNode } from 'react';
import { formatDateLong } from '@/lib/format';

/**
 * Contrôles de formulaire façon iOS (maquettes du canvas) : interrupteur,
 * coche ronde, date et heure lisibles (« lundi 21 décembre », « 07:30 »).
 * Date et heure gardent le sélecteur natif (roue sur iPhone), posé invisible
 * sur la valeur affichée : un toucher l'ouvre.
 */

/** Interrupteur iOS (style `.switch`) : une vraie case à cocher, pour le clavier, les libellés et les lecteurs d'écran. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Nom accessible, si le libellé visible n'est pas un `<label>` autour. */
  label?: string;
  disabled?: boolean;
}) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="switch"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

/** Coche ronde d'une liste à choix multiple (visuelle : le rôle est porté par la ligne). */
export function CheckMark({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`check-mark${on ? ' on' : ''}`}>
      {on ? '✓' : ''}
    </span>
  );
}

interface PickerProps {
  value: string;
  onChange: (value: string) => void;
  /** Nom accessible du champ natif. */
  label: string;
  placeholder?: string;
  min?: string;
  max?: string;
  /** Vide refusé : une valeur effacée au sélecteur est ignorée. */
  required?: boolean;
  /** Valeur alignée à droite (ligne de liste, défaut) ou à gauche (champ de formulaire). */
  align?: 'end' | 'start';
}

function Picker({ type, value, onChange, label, placeholder, min, max, required, align = 'end', shown }: PickerProps & { type: 'date' | 'time'; shown: ReactNode }) {
  return (
    <span className={`picker-field ${align}`}>
      <span className={value ? 'picker-value tabular-nums' : 'picker-value picker-empty'}>{value ? shown : (placeholder ?? 'Choisir')}</span>
      <input
        type={type}
        aria-label={label}
        value={value}
        min={min}
        max={max}
        onChange={(e) => (e.target.value || !required) && onChange(e.target.value)}
        // Sur ordinateur, cliquer le champ n'ouvre pas le calendrier : on le demande.
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            // Navigateur sans showPicker ou appel refusé : le champ reste utilisable au clavier.
          }
        }}
      />
    </span>
  );
}

/** Date lisible (« lundi 21 décembre ») ; le sélecteur natif s'ouvre au toucher. */
export function DateInput(props: PickerProps & { withYear?: boolean }) {
  return <Picker {...props} type="date" shown={formatDateLong(props.value, props.withYear)} />;
}

/** Heure (« 07:30 ») ; le sélecteur natif s'ouvre au toucher. */
export function TimeInput(props: PickerProps) {
  return <Picker {...props} type="time" shown={props.value} />;
}

/** Ligne de liste « Du   lundi 21 décembre » : toute la ligne ouvre le sélecteur. */
export function DateRow({ title, ...props }: PickerProps & { title: ReactNode; withYear?: boolean }) {
  return (
    <div className="cell picker-row">
      <span>{title}</span>
      <DateInput {...props} />
    </div>
  );
}
