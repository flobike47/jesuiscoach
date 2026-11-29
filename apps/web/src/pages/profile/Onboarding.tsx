import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Page, Placeholder, Section } from '@/components/ios';
import { NumberStepper } from '@/components/common/NumberStepper';
import { PageLoader } from '@/components/common/PageLoader';
import { useProfileTarget } from '@/hooks/useProfileTarget';
import { useFinishProfileOnboarding, useProfile, useSaveIdentity, useSavePhysiology } from '@/hooks/useProfile';
import { missingIdentity, missingLabel, missingRidePhysio, onboardingNext } from '@/lib/onboarding';
import { changedOf, LIMITS } from '@/lib/physio';
import type { IdentityValues, PhysioValues } from '@/services/profileApi';
import { IdentityFields } from './Identity';
import { SyncNote } from './Physiology';
import { AvailabilityRow } from './Availability';
import { GoalsRow } from './Goals';
import { EquipmentRow, HealthRow } from './Health';
import { DevicesRow } from './Devices';

type Step = 'identity' | 'physio' | 'more';

const INTRO: Record<Step, string> = {
  identity: 'Étape 1 sur 2. Ton coach s’en sert pour tes zones et ta charge. Ce que connaît déjà Intervals.icu est pré-rempli : vérifie et complète.',
  physio: 'Étape 2 sur 2. Ces valeurs fixent tes zones d’entraînement vélo. Pas encore de FTP mesurée ? Mets une estimation, ton coach l’ajustera avec un test.',
  more: 'C’est enregistré. La suite est facultative : plus ton coach en sait, plus ton plan colle à ta vie. Tu pourras y revenir depuis Réglages → Profil.',
};

/**
 * Parcours d'accueil du nouvel athlète (envoyé ici par la garde d'AppLayout).
 * Identité et physiologie vélo sont obligatoires (champs clés requis, pas de
 * « Plus tard ») ; le parcours est marqué fait une fois la physiologie
 * enregistrée. Disponibilités et la suite sont facultatives.
 */
export default function ProfileOnboarding() {
  const { athleteId } = useProfileTarget();
  const navigate = useNavigate();
  const next = onboardingNext(useLocation().state);
  const q = useProfile(athleteId);
  const saveIdentity = useSaveIdentity(athleteId ?? '');
  const savePhysio = useSavePhysiology(athleteId ?? '');
  const finish = useFinishProfileOnboarding();
  const [step, setStep] = useState<Step>('identity');
  const [identity, setIdentity] = useState<Partial<IdentityValues>>({});
  const [ride, setRide] = useState<Partial<PhysioValues>>({});

  const busy = saveIdentity.isPending || savePhysio.isPending || finish.isPending;
  const error = (saveIdentity.error ?? savePhysio.error ?? finish.error) as Error | null;
  const leave = () => navigate(next, { replace: true });

  const data = q.data;
  if (!athleteId || !data) {
    return (
      <Page title="Ton profil">
        {q.isError ? (
          // Sans « Plus tard » ici, il faut toujours une issue : réessayer.
          <Placeholder
            title="Fiche indisponible"
            action={
              <button type="button" className="button tinted pressable" disabled={q.isFetching} onClick={() => q.refetch()}>
                {q.isFetching ? 'Nouvel essai…' : 'Réessayer'}
              </button>
            }
          >
            {(q.error as Error).message}
          </Placeholder>
        ) : (
          <PageLoader />
        )}
      </Page>
    );
  }

  if (step === 'more') {
    return (
      <Page
        title="Aller plus loin"
        header={<Intro step={step} />}
        actions={
          <button type="button" onClick={leave} style={{ color: 'var(--tint)', minHeight: 44 }}>
            Plus tard
          </button>
        }
      >
        <Section>
          <AvailabilityRow athleteId={athleteId} base="/profil" />
          <GoalsRow athleteId={athleteId} base="/profil" />
          <HealthRow athleteId={athleteId} base="/profil" />
          <EquipmentRow athleteId={athleteId} base="/profil" />
          <DevicesRow athleteId={athleteId} base="/profil" />
        </Section>
      </Page>
    );
  }

  const currentIdentity: IdentityValues = { ...data.identity, ...identity };
  const currentRide: PhysioValues = { ...data.physiology.Ride, ...ride };
  const missing = step === 'identity' ? missingIdentity(currentIdentity) : missingRidePhysio(currentRide);
  const blocked = busy || missing.length > 0;

  async function saveIdentityStep() {
    try {
      const patch = changedOf(identity, data!.identity);
      if (Object.keys(patch).length > 0) await saveIdentity.mutateAsync(patch);
      setIdentity({});
      setStep('physio');
    } catch {
      // Message affiché ci-dessous.
    }
  }

  async function savePhysioStep() {
    try {
      const patch = changedOf(ride, data!.physiology.Ride);
      if (Object.keys(patch).length > 0) await savePhysio.mutateAsync({ sport: 'Ride', body: patch });
      setRide({});
      // Identité et physiologie remplies : le parcours obligatoire est fait.
      await finish.mutateAsync();
      setStep('more');
    } catch {
      // Message affiché ci-dessous.
    }
  }

  return (
    <Page title={step === 'identity' ? 'Ton profil' : 'Physiologie vélo'} header={<Intro step={step} />}>
      {step === 'identity' ? (
        <Section footer="FC de repos facultative.">
          <IdentityFields values={currentIdentity} onChange={(p) => setIdentity((d) => ({ ...d, ...p }))} sexRequired />
        </Section>
      ) : (
        <Section footer="FC seuil facultative.">
          <div className="cell">
            <NumberStepper label="FTP" value={currentRide.ftp} onChange={(v) => setRide((d) => ({ ...d, ftp: v }))} min={LIMITS.ftp.min} max={LIMITS.ftp.max} step={LIMITS.ftp.step} unit="W" />
          </div>
          <div className="cell">
            <NumberStepper label="FC seuil" value={currentRide.lthr} onChange={(v) => setRide((d) => ({ ...d, lthr: v }))} min={LIMITS.lthr.min} max={LIMITS.lthr.max} step={LIMITS.lthr.step} unit="bpm" />
          </div>
          <div className="cell">
            <NumberStepper label="FC max" value={currentRide.maxHr} onChange={(v) => setRide((d) => ({ ...d, maxHr: v }))} min={LIMITS.maxHr.min} max={LIMITS.maxHr.max} step={LIMITS.maxHr.step} unit="bpm" />
          </div>
        </Section>
      )}

      {error && <ErrorNote error={error} />}
      {/* « Envoyé à Intervals.icu », état du dernier envoi, reconnexion si besoin. */}
      <div style={{ padding: '0 0 8px' }}>
        <SyncNote sync={data.sync} />
      </div>

      <div style={{ display: 'grid', gap: 8, padding: '8px 0 24px' }}>
        <button
          type="button"
          className="button filled block pressable"
          disabled={blocked}
          aria-describedby={missing.length > 0 ? 'onboarding-missing' : undefined}
          onClick={step === 'identity' ? saveIdentityStep : savePhysioStep}
          style={{ opacity: blocked ? 0.4 : 1 }}
        >
          {busy ? 'Enregistrement…' : step === 'identity' ? 'Suivant' : 'Terminer'}
        </button>
        {missing.length > 0 && (
          <p id="onboarding-missing" className="footnote" style={{ margin: 0, textAlign: 'center', color: 'var(--label-2)' }}>
            {missingLabel(missing)}
          </p>
        )}
        {step === 'physio' && (
          <button type="button" className="button block pressable" disabled={busy} onClick={() => setStep('identity')} style={{ color: 'var(--tint)' }}>
            Étape précédente
          </button>
        )}
      </div>
    </Page>
  );
}

function Intro({ step }: { step: Step }) {
  return (
    <p className="secondary" style={{ margin: '-4px 0 12px', fontSize: 17, lineHeight: 1.45 }}>
      {INTRO[step]}
    </p>
  );
}

function ErrorNote({ error }: { error: Error }) {
  return (
    <p role="alert" className="footnote" style={{ padding: '0 16px', color: 'var(--red)' }}>
      {error.message}
    </p>
  );
}
