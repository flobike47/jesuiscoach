import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderPage } from '@/hooks/test-utils';
import { TERMS_VERSION } from '@/lib/terms';
import type { Me } from '@/types';
import AcceptTerms from './AcceptTerms';

const calls = vi.hoisted(() => ({ accepted: [] as string[], signOut: 0, fail: null as null | (Error & { status: number }) }));

vi.mock('@/services/api', () => ({
  api: {
    me: async () => me,
    acceptTerms: async (version: string) => {
      if (calls.fail) throw calls.fail;
      calls.accepted.push(version);
      return { termsAccepted: true, termsVersion: version };
    },
  },
}));

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    demo: false,
    signOut: async () => {
      calls.signOut += 1;
    },
    deleteAccount: async () => {},
  }),
}));

const me: Me = { role: 'athlete', name: 'Julie', athleteId: 'i1', demo: false, termsAccepted: false, profileOnboarded: true };

function setup() {
  const utils = renderPage(
    <Routes>
      <Route path="/accepter-conditions" element={<AcceptTerms />} />
      <Route path="/" element={<div>accueil</div>} />
    </Routes>,
    '/accepter-conditions',
  );
  utils.client.setQueryData(['me'], me);
  return utils;
}

beforeEach(() => {
  calls.accepted.length = 0;
  calls.signOut = 0;
  calls.fail = null;
});

describe('acceptation des conditions', () => {
  it('enregistre la version affichée, met /me à jour puis continue', async () => {
    const { client } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'J’accepte les conditions' }));
    await screen.findByText('accueil');
    expect(calls.accepted).toEqual([TERMS_VERSION]);
    expect(client.getQueryData<Me>(['me'])?.termsAccepted).toBe(true);
  });

  it('version périmée (409) : explique et propose de recharger, sans continuer', async () => {
    calls.fail = Object.assign(new Error('Les conditions ont changé : recharge l’app pour lire la nouvelle version.'), { status: 409 });
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'J’accepte les conditions' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/recharge/);
    expect(screen.getByRole('button', { name: 'Recharger l’app' })).toBeInTheDocument();
    expect(screen.queryByText('accueil')).not.toBeInTheDocument();
  });

  it('refuser ne coince personne : déconnexion et suppression du compte proposées', () => {
    setup();
    expect(screen.getByText('Supprimer mon compte')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Se déconnecter'));
    expect(calls.signOut).toBe(1);
  });

  it('donne accès au texte complet et à la politique de confidentialité', () => {
    setup();
    expect(screen.getByRole('link', { name: /Lire les conditions complètes/ })).toHaveAttribute('href', '/conditions');
    expect(screen.getByRole('link', { name: /Politique de confidentialité/ })).toHaveAttribute('href', '/confidentialite');
  });
});
