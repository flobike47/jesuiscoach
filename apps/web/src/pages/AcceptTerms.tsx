import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Cell, Page, Section } from '@/components/ios';
import { DeleteAccountSheet } from '@/components/common/DeleteAccountSheet';
import { useMe } from '@/hooks/useCoach';
import { useAcceptTerms } from '@/hooks/useTerms';
import { useAuth } from '@/lib/auth';
import { termsNext } from '@/lib/terms';
import type { ApiError } from '@/services/api';

const POINTS: Array<{ title: string; text: string }> = [
  { title: 'Pas un avis médical', text: 'Tu restes seul juge de ton effort. En cas de doute sur ta santé, consulte un médecin.' },
  { title: 'Gratuit, entre amis', text: 'L’app est fournie telle quelle : elle peut évoluer ou s’arrêter.' },
  { title: 'Tes données', text: 'Visibles par toi et ton coach seulement. Tes blessures ne sont enregistrées qu’avec ton accord, donné à part.' },
];

/**
 * Acceptation des conditions d'utilisation (envoyé ici par la garde
 * d'AppLayout, coach comme athlète). Accepter enregistre la version affichée ;
 * refuser laisse se déconnecter ou supprimer son compte : personne n'est coincé.
 */
export default function AcceptTerms() {
  const navigate = useNavigate();
  const next = termsNext(useLocation().state);
  const me = useMe();
  const { signOut, demo } = useAuth();
  const accept = useAcceptTerms();
  const [deleting, setDeleting] = useState(false);
  const stale = (accept.error as ApiError | null)?.status === 409;

  const onAccept = async () => {
    try {
      await accept.mutateAsync();
      navigate(next, { replace: true });
    } catch {
      // Message affiché sous le bouton (accept.error).
    }
  };

  return (
    <Page
      title="Conditions d’utilisation"
      header={
        <p className="secondary" style={{ margin: '-4px 0 12px', fontSize: 17, lineHeight: 1.45 }}>
          Avant de continuer, voici l’essentiel des conditions de Je suis coach.
        </p>
      }
    >
      <Section>
        {POINTS.map((p) => (
          <Cell key={p.title} title={p.title} subtitle={p.text} />
        ))}
      </Section>

      <Section>
        <Cell title="Lire les conditions complètes" to="/conditions" chevron />
        <Cell title="Politique de confidentialité" to="/confidentialite" chevron />
      </Section>

      <div style={{ display: 'grid', gap: 8, padding: '8px 0 16px' }}>
        <button type="button" className="button filled block pressable" disabled={accept.isPending} onClick={onAccept}>
          {accept.isPending ? 'Enregistrement…' : 'J’accepte les conditions'}
        </button>
        {accept.error && (
          <p role="alert" className="footnote" style={{ margin: 0, textAlign: 'center', color: 'var(--red)' }}>
            {accept.error.message}
          </p>
        )}
        {stale && (
          <button type="button" className="button tinted block pressable" onClick={() => window.location.reload()}>
            Recharger l’app
          </button>
        )}
      </div>

      <Section header="Tu ne veux pas les accepter ?" footer="Sans accord, l’app ne peut pas être utilisée. Tu peux revenir plus tard ou effacer ton compte.">
        <Cell title={<span style={{ color: 'var(--red)' }}>{demo ? 'Quitter la démo' : 'Se déconnecter'}</span>} onClick={() => signOut()} />
        {!demo && <Cell title={<span style={{ color: 'var(--red)' }}>Supprimer mon compte</span>} onClick={() => setDeleting(true)} />}
      </Section>
      <DeleteAccountSheet open={deleting} onClose={() => setDeleting(false)} isCoach={me.data?.role === 'coach'} />
    </Page>
  );
}
