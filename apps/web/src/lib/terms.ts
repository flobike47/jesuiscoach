import type { Me } from '@/types';
import { PROFILE_ONBOARDING_PATH } from '@/lib/onboarding';

/**
 * Conditions d'utilisation : version affichée par la page /conditions. Doit
 * être égale à `TERMS_VERSION` du BFF (apps/bff/src/terms.ts), qui refuse
 * l'acceptation d'une autre version (app en cache après une mise à jour).
 */
export const TERMS_VERSION = '2026-11-30';
export const TERMS_UPDATED_FR = '30 novembre 2026';
export const TERMS_UPDATED_EN = 'November 30, 2026';

/** Écran d'acceptation (dans l'app, après connexion). La page publique est /conditions. */
export const TERMS_ACCEPT_PATH = '/accepter-conditions';

/**
 * L'utilisateur (coach ou athlète) doit-il accepter les conditions avant
 * d'aller plus loin ? Seulement si /me dit explicitement « non » (un ancien BFF
 * sans le champ ne bloque personne) et hors de l'écran lui-même.
 */
export function needsTermsAcceptance(me: Me | undefined, pathname: string): boolean {
  return me?.termsAccepted === false && pathname !== TERMS_ACCEPT_PATH;
}

/** Destination après acceptation : un chemin interne, jamais une URL externe ni l'écran lui-même. */
export function termsNext(state: unknown): string {
  const next = (state as { next?: unknown } | null)?.next;
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && next !== TERMS_ACCEPT_PATH ? next : '/';
}

/** Les écrans d'accueil (conditions, profil) se passent d'onglets : ils y ramèneraient. */
export const isWelcomeFlow = (pathname: string) => pathname === TERMS_ACCEPT_PATH || pathname === PROFILE_ONBOARDING_PATH;
