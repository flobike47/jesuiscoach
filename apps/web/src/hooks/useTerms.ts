import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { TERMS_VERSION } from '@/lib/terms';
import type { Me } from '@/types';

/**
 * Acceptation des conditions (version affichée). Le cache de /me est mis à
 * jour AVANT la navigation : sans ça, la garde du layout (useMe, 5 min de
 * fraîcheur) renverrait vers l'écran d'acceptation.
 */
export function useAcceptTerms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.acceptTerms(TERMS_VERSION),
    onSuccess: (res) => qc.setQueryData<Me>(['me'], (me) => (me ? { ...me, termsAccepted: true, termsVersion: res.termsVersion } : me)),
  });
}
