// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Me } from '@/types';
import { isWelcomeFlow, needsTermsAcceptance, TERMS_ACCEPT_PATH, termsNext } from './terms';

const me = (termsAccepted: boolean | undefined): Me => ({ role: 'coach', name: 'C', athleteId: 'i1', demo: false, termsAccepted, profileOnboarded: true });

describe('conditions d’utilisation : garde', () => {
  it('bloque seulement quand /me dit explicitement « non accepté »', () => {
    expect(needsTermsAcceptance(me(false), '/equipe')).toBe(true);
    expect(needsTermsAcceptance(me(true), '/equipe')).toBe(false);
    // Ancien BFF sans le champ : personne n'est bloqué.
    expect(needsTermsAcceptance(me(undefined), '/equipe')).toBe(false);
    expect(needsTermsAcceptance(undefined, '/equipe')).toBe(false);
  });

  it('ne redirige pas depuis l’écran d’acceptation lui-même', () => {
    expect(needsTermsAcceptance(me(false), TERMS_ACCEPT_PATH)).toBe(false);
  });

  it.each([
    [{ next: '/bien-demarrer?x=1' }, '/bien-demarrer?x=1'],
    [{ next: 'https://exemple.com' }, '/'],
    [{ next: '//exemple.com' }, '/'],
    [{ next: TERMS_ACCEPT_PATH }, '/'],
    [null, '/'],
  ])('destination après acceptation : %j → %s', (state, expected) => {
    expect(termsNext(state)).toBe(expected);
  });

  it('les écrans d’accueil se passent d’onglets', () => {
    expect(isWelcomeFlow(TERMS_ACCEPT_PATH)).toBe(true);
    expect(isWelcomeFlow('/profil/bienvenue')).toBe(true);
    expect(isWelcomeFlow('/')).toBe(false);
  });
});
