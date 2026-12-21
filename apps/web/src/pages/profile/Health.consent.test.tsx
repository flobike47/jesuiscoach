import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderPage } from '@/hooks/test-utils';
import type { CareView } from '@/services/careApi';
import type { Me } from '@/types';
import HealthPage from './Health';

const state = vi.hoisted(() => ({ self: true, consent: null as string | null, calls: [] as boolean[] }));

vi.mock('@/hooks/useProfileTarget', () => ({
  useProfileTarget: () => ({ athleteId: 'i1', base: '/profil', self: state.self, back: { to: '/reglages', label: 'Réglages' } }),
}));

const view = (): CareView => ({
  weeklyMinutes: null,
  days: [],
  exceptions: [],
  equipment: { powerMeter: false, hrStrap: false, smartTrainer: false, poolAccess: false },
  injuries: { current: [], past: [] },
  healthConsent: state.consent,
  updatedBy: 'athlete',
  updatedAt: null,
});

vi.mock('@/services/careApi', () => ({
  careApi: {
    care: async () => view(),
    setHealthConsent: async (consent: boolean) => {
      state.calls.push(consent);
      state.consent = consent ? '2026-11-30T08:00:00.000Z' : null;
      return { healthConsent: state.consent };
    },
  },
}));

vi.mock('@/services/api', () => ({ api: { me: async () => me } }));

const me: Me = { role: 'athlete', name: 'Julie', athleteId: 'i1', demo: false, termsAccepted: true, profileOnboarded: true };

function setup() {
  const utils = renderPage(<HealthPage />, '/profil/sante');
  utils.client.setQueryData(['me'], me);
  return utils;
}

beforeEach(() => {
  state.self = true;
  state.consent = null;
  state.calls.length = 0;
});

describe('accord pour les données de santé', () => {
  it("sans accord, l'athlète peut le donner ; les blessures apparaissent ensuite", async () => {
    setup();
    fireEvent.click(await screen.findByText('Oui, j’accepte'));
    await screen.findByText('Signaler une blessure ou une limitation');
    expect(state.calls).toEqual([true]);
  });

  it('le coach voit que ce n’est pas autorisé, sans pouvoir le donner ni saisir de blessure', async () => {
    state.self = false;
    setup();
    await screen.findByText(/n’a pas autorisé l’app à utiliser ses données de santé/);
    expect(screen.queryByText('Oui, j’accepte')).not.toBeInTheDocument();
    expect(screen.queryByText('Signaler une blessure ou une limitation')).not.toBeInTheDocument();
  });

  it('retirer son accord demande une confirmation', async () => {
    state.consent = '2026-11-30T08:00:00.000Z';
    setup();
    fireEvent.click(await screen.findByText('Retirer mon accord'));
    expect(state.calls).toEqual([]);
    fireEvent.click(screen.getByText('Confirmer : retirer et tout effacer'));
    await waitFor(() => expect(state.calls).toEqual([false]));
    await screen.findByText('Oui, j’accepte');
  });
});
