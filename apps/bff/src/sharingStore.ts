import { config } from './config.js';
import { findUserByAthlete } from './db/repo.js';
import { demoCareState } from './demoCare.js';
import { clearDemoMorning } from './morningStore.js';
import { healthConsentSince, setHealthConsent, setWeightShared, weightSharedSince } from './db/sharingRepo.js';

/**
 * Partage de la courbe du poids avec le coach : Postgres pour les vrais
 * comptes, mémoire en démo (les athlètes démo n'existent pas en base).
 * Lu à chaque requête : un retrait prend effet immédiatement.
 */

/** Démo : la moitié de l'équipe partage déjà (pour montrer les deux cas), pas Julie (démo athlète). */
const demoShared = new Map<string, string | null>();
const demoDefault = (athleteId: string): string | null => {
  const k = Number(athleteId.replace('demo-', ''));
  return Number.isInteger(k) && k % 2 === 0 ? '2026-01-05T08:00:00.000Z' : null;
};

/** Date du partage, ou null si l'athlète ne partage pas (ou n'a pas de compte). */
export async function weightSharing(athleteId: string): Promise<string | null> {
  if (config.demoMode) return demoShared.has(athleteId) ? (demoShared.get(athleteId) ?? null) : demoDefault(athleteId);
  const user = await findUserByAthlete(athleteId);
  if (!user) return null;
  return weightSharedSince(user.id);
}

/** Choix de l'athlète connecté (identité issue de la session, jamais d'un paramètre). */
export async function saveWeightSharing(me: { id: string; athleteId: string }, shared: boolean): Promise<string | null> {
  if (config.demoMode) {
    const prev = await weightSharing(me.athleteId);
    const next = shared ? (prev ?? new Date().toISOString()) : null;
    demoShared.set(me.athleteId, next);
    return next;
  }
  return setWeightShared(me.id, shared);
}

/* ---------- Accord pour les données de santé (blessures et limitations) ---------- */

/** Démo : toute l'équipe a donné son accord (les blessures fictives restent visibles). */
const DEMO_CONSENT = '2026-01-05T08:00:00.000Z';
const demoHealth = new Map<string, string | null>();

/** Date de l'accord, ou null : sans accord, aucune blessure n'est enregistrée ni lue. */
export async function healthConsent(athleteId: string): Promise<string | null> {
  if (config.demoMode) return demoHealth.has(athleteId) ? (demoHealth.get(athleteId) ?? null) : DEMO_CONSENT;
  const user = await findUserByAthlete(athleteId);
  if (!user) return null;
  return healthConsentSince(user.id);
}

/**
 * Choix de l'athlète connecté (identité issue de la session) : le coach ne
 * peut jamais consentir à sa place. Un retrait efface ses blessures et ses
 * ressentis du matin.
 */
export async function saveHealthConsent(me: { id: string; athleteId: string }, consent: boolean): Promise<string | null> {
  if (config.demoMode) {
    const next = consent ? ((await healthConsent(me.athleteId)) ?? new Date().toISOString()) : null;
    demoHealth.set(me.athleteId, next);
    if (!consent) {
      demoCareState(me.athleteId).injuries = [];
      clearDemoMorning(me.athleteId);
    }
    return next;
  }
  return setHealthConsent(me.id, consent);
}
