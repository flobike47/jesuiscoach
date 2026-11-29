import type { AuthUser } from './auth.js';
import { config } from './config.js';
import { markProfileOnboarded, profileOnboarded } from './db/repo.js';

/**
 * Parcours d'accueil du profil : Postgres pour les vrais comptes, mémoire en
 * démo (les comptes démo n'existent pas en base). En démo, l'athlète le voit
 * à chaque redémarrage du BFF, pour pouvoir le montrer.
 */
const demoDone = new Set<string>();

/** Un coach n'a pas de parcours : toujours « fait ». */
export async function isProfileOnboarded(me: AuthUser): Promise<boolean> {
  if (me.role !== 'athlete') return true;
  if (config.demoMode) return demoDone.has(me.athleteId);
  return profileOnboarded(me.id);
}

/** Terminé ou reporté : identité issue de la session, jamais d'un paramètre. */
export async function finishProfileOnboarding(me: AuthUser): Promise<void> {
  if (config.demoMode) {
    demoDone.add(me.athleteId);
    return;
  }
  await markProfileOnboarded(me.id);
}
