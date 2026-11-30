import { useState } from 'react';
import { Sheet } from '@/components/ios';
import { useAuth } from '@/lib/auth';

/** Confirmation de la suppression : action destructive et définitive, donc une étape explicite. */
export function DeleteAccountSheet({ open, onClose, isCoach }: { open: boolean; onClose: () => void; isCoach: boolean }) {
  const { deleteAccount } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
    } catch {
      setError("La suppression n'a pas abouti. Réessaie dans un instant.");
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Supprimer mon compte">
      <div style={{ padding: '8px 20px 24px', display: 'grid', gap: 16 }}>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.45 }}>
          Ton compte et tout ce que l'app garde sur toi seront effacés : copie de tes sorties, calendrier, objectifs, fiche
          profil, ressentis, connexion Wahoo, notifications et lien avec {isCoach ? 'tes athlètes' : 'ton coach'}. L'accès de
          l'app à ton compte Intervals.icu sera coupé.
        </p>
        <p className="footnote secondary" style={{ margin: 0 }}>
          {isCoach
            ? "Tes athlètes gardent leur compte, mais tu ne recevras plus leurs sorties. Tes sorties, ta forme et ton calendrier restent dans Intervals.icu."
            : "Tes sorties, ta forme et ton calendrier restent dans Intervals.icu. Ton coach ne verra plus rien dans l'app."}{' '}
          Cette action est définitive.
        </p>
        {error && (
          <p role="alert" className="footnote" style={{ margin: 0, color: 'var(--red)' }}>
            {error}
          </p>
        )}
        <button type="button" className="button filled block pressable" style={{ background: 'var(--red)' }} disabled={busy} onClick={confirm}>
          {busy ? 'Suppression…' : 'Supprimer définitivement'}
        </button>
      </div>
    </Sheet>
  );
}
