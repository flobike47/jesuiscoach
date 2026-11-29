import { useState } from 'react';
import { Page, Placeholder, Section, Segmented } from '@/components/ios';
import { NumberStepper } from '@/components/common/NumberStepper';
import { PageLoader } from '@/components/common/PageLoader';
import { useProfileTarget } from '@/hooks/useProfileTarget';
import { useProfile, useSaveIdentity } from '@/hooks/useProfile';
import { changedOf, LIMITS, maxBirthDate, todayIso } from '@/lib/physio';
import type { IdentityValues } from '@/services/profileApi';
import { CoachNote, SyncNote } from './Physiology';
import { WeightSharingSection } from '@/components/trends/WeightSharingSection';

/** Identité : date de naissance, sexe, taille, poids, FC de repos. Même envoi que la physiologie. */
export { IdentityRow } from './Physiology';
export type { RowProps } from './Physiology';

type SexChoice = 'M' | 'F' | 'none';
const SEX_OPTIONS: Array<{ value: SexChoice; label: string }> = [
  { value: 'M', label: 'Homme' },
  { value: 'F', label: 'Femme' },
  { value: 'none', label: 'Non précisé' },
];

export default function IdentityPage() {
  const { athleteId, base, self } = useProfileTarget();
  const q = useProfile(athleteId);
  const save = useSaveIdentity(athleteId ?? '');
  const [draft, setDraft] = useState<Partial<IdentityValues>>({});

  const data = q.data;
  if (!athleteId || !data) {
    return (
      <Page title="Identité" back={{ to: base, label: 'Profil' }}>
        {q.isError ? <Placeholder title="Fiche indisponible">{(q.error as Error).message}</Placeholder> : <PageLoader />}
      </Page>
    );
  }

  const current: IdentityValues = { ...data.identity, ...draft };
  const set = (patch: Partial<IdentityValues>) => setDraft((d) => ({ ...d, ...patch }));
  const patch = changedOf(draft, data.identity);
  const dirty = Object.keys(patch).length > 0;

  async function onSave() {
    try {
      await save.mutateAsync(patch);
      setDraft({});
    } catch {
      // Message affiché ci-dessous (save.error).
    }
  }

  return (
    <Page
      title="Identité"
      back={{ to: base, label: 'Profil' }}
      actions={
        <button type="button" onClick={onSave} disabled={!dirty || save.isPending} style={{ color: 'var(--tint)', fontWeight: 600, minHeight: 44, opacity: !dirty || save.isPending ? 0.4 : 1 }}>
          {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      }
    >
      <CoachNote profile={data} self={self} />
      <Section footer="Ces valeurs sont envoyées à Intervals.icu. Le poids et la FC de repos vont aussi dans la forme du jour d’Intervals.icu.">
        <IdentityFields values={current} onChange={set} />
      </Section>
      <div style={{ padding: '0 0 16px' }}>
        {save.error && (
          <p role="alert" className="footnote" style={{ padding: '0 16px', color: 'var(--red)' }}>
            {(save.error as Error).message}
          </p>
        )}
        <SyncNote sync={data.sync} />
      </div>
      {/* Partage de la courbe du poids : décision de l'athlète seul. */}
      {self && <WeightSharingSection />}
    </Page>
  );
}

/**
 * Champs d'identité (cellules d'une Section), partagés par la page Identité et
 * le parcours d'accueil du profil. `values` = valeurs affichées (fiche + brouillon).
 */
export function IdentityFields({
  values,
  onChange,
  sexRequired = false,
}: {
  values: IdentityValues;
  onChange: (patch: Partial<IdentityValues>) => void;
  /** Parcours d'accueil : sexe requis, pas de « Non précisé » (rien de sélectionné au départ). */
  sexRequired?: boolean;
}) {
  const sexChoice: SexChoice = values.sex ?? 'none';
  const sexOptions = sexRequired ? SEX_OPTIONS.filter((o) => o.value !== 'none') : SEX_OPTIONS;
  return (
    <>
      <div className="cell">
        <label htmlFor="identity-birth" style={{ flex: 1 }}>
          Date de naissance
        </label>
        <input
          id="identity-birth"
          type="date"
          value={values.birthDate ?? ''}
          min={LIMITS.birthMin}
          max={maxBirthDate(todayIso())}
          onChange={(e) => onChange({ birthDate: e.target.value || null })}
          style={{ fontSize: 16, background: 'transparent', color: 'var(--label)', border: 0 }}
        />
      </div>
      <div className="cell" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8, padding: '10px 16px' }}>
        <span>Sexe</span>
        <Segmented<SexChoice> value={sexChoice} options={sexOptions} onChange={(c) => onChange({ sex: c === 'none' ? null : c })} label="Sexe" />
      </div>
      <div className="cell">
        <NumberStepper label="Taille" value={values.heightCm} onChange={(n) => onChange({ heightCm: n })} min={LIMITS.heightCm.min} max={LIMITS.heightCm.max} step={LIMITS.heightCm.step} unit="cm" />
      </div>
      <div className="cell">
        <NumberStepper label="Poids" value={values.weightKg} onChange={(n) => onChange({ weightKg: n })} min={LIMITS.weightKg.min} max={LIMITS.weightKg.max} step={LIMITS.weightKg.step} unit="kg" />
      </div>
      <div className="cell">
        <NumberStepper label="FC de repos" value={values.restingHr} onChange={(n) => onChange({ restingHr: n })} min={LIMITS.restingHr.min} max={LIMITS.restingHr.max} step={LIMITS.restingHr.step} unit="bpm" />
      </div>
    </>
  );
}
