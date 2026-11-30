import type { AuthUser } from './auth.js';
import { config } from './config.js';
import { acceptTerms, termsAccepted } from './db/repo.js';

/**
 * Version courante des conditions d'utilisation (date de la page /conditions
 * côté web, `TERMS_VERSION` de apps/web/src/lib/terms.ts). La changer
 * redemande l'acceptation à tous les utilisateurs, coachs compris.
 */
export const TERMS_VERSION = '2026-11-30';

/** Démo : mémoire (les comptes démo n'existent pas en base), revue à chaque redémarrage. */
const demoAccepted = new Set<string>();

export async function hasAcceptedTerms(me: AuthUser): Promise<boolean> {
  if (config.demoMode) return demoAccepted.has(`${me.athleteId}:${TERMS_VERSION}`);
  return termsAccepted(me.id, TERMS_VERSION);
}

/** Acceptation de la version courante : identité issue de la session, jamais d'un paramètre. */
export async function recordTermsAcceptance(me: AuthUser): Promise<void> {
  if (config.demoMode) {
    demoAccepted.add(`${me.athleteId}:${TERMS_VERSION}`);
    return;
  }
  await acceptTerms(me.id, TERMS_VERSION);
}
