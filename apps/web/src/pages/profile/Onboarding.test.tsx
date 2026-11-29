import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderPage } from '@/hooks/test-utils';
import type { ProfileView } from '@/services/profileApi';
import type { Me } from '@/types';
import ProfileOnboarding from './Onboarding';

const calls = vi.hoisted(() => ({
  identity: [] as unknown[],
  physio: [] as unknown[],
  finished: 0,
}));

vi.mock('@/hooks/useProfileTarget', () => ({
  useProfileTarget: () => ({ athleteId: 'i1', base: '/profil', self: true, back: { to: '/reglages', label: 'Réglages' } }),
}));

// Valeurs pré-remplies depuis Intervals.icu : tout sauf la date de naissance
// (identité) et la FC max (physio), deux champs requis.
const profile: ProfileView = {
  identity: { birthDate: null, sex: 'F', heightCm: 168, weightKg: 68, restingHr: null },
  physiology: {
    Ride: { ftp: 240, lthr: null, maxHr: null, thresholdSecs: null },
    Run: { ftp: null, lthr: null, maxHr: null, thresholdSecs: null },
    Swim: { ftp: null, lthr: null, maxHr: null, thresholdSecs: null },
  },
  vmaKmh: null,
  intervals: null,
  suggestions: [],
  sync: { syncedAt: null, error: null, needsReconnect: false },
  updatedBy: 'intervals',
  updatedAt: '2026-11-29T08:00:00.000Z',
};

vi.mock('@/services/profileApi', () => ({
  profileApi: {
    get: async () => profile,
    saveIdentity: async (_id: string, body: unknown) => {
      calls.identity.push(body);
      return profile;
    },
    savePhysiology: async (_id: string, sport: string, body: unknown) => {
      calls.physio.push({ sport, body });
      return profile;
    },
  },
}));

vi.mock('@/services/api', () => ({
  api: {
    // La barre de navigation (Page) lit /me.
    me: async () => me,
    markProfileOnboarded: async () => {
      calls.finished += 1;
      return { profileOnboarded: true };
    },
  },
}));

// Les lignes « Aller plus loin » ont leurs propres données : hors sujet ici.
vi.mock('./Availability', () => ({ AvailabilityRow: () => <div>Disponibilités</div> }));
vi.mock('./Goals', () => ({ GoalsRow: () => <div>Objectifs</div> }));
vi.mock('./Health', () => ({ HealthRow: () => <div>Santé</div>, EquipmentRow: () => <div>Matériel</div> }));
vi.mock('./Devices', () => ({ DevicesRow: () => <div>Appareils</div> }));
// Note de synchro : dépend de la session (useAuth), testée avec la page Physiologie.
vi.mock('./Physiology', () => ({ SyncNote: () => null, CoachNote: () => null, IdentityRow: () => null }));

const me: Me = { role: 'athlete', name: 'Julie', athleteId: 'i1', demo: false, profileOnboarded: false };

function setup() {
  const utils = renderPage(
    <Routes>
      <Route path="/profil/bienvenue" element={<ProfileOnboarding />} />
      <Route path="/" element={<div>accueil</div>} />
    </Routes>,
    '/profil/bienvenue',
  );
  utils.client.setQueryData(['me'], me);
  return utils;
}

beforeEach(() => {
  calls.identity.length = 0;
  calls.physio.length = 0;
  calls.finished = 0;
});

describe('parcours d’accueil du profil', () => {
  it('identité et physio obligatoires : pas de « Plus tard », champs clés requis', async () => {
    const { client } = setup();
    await screen.findByText(/Étape 1 sur 2/);
    expect(screen.queryByRole('button', { name: 'Plus tard' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeDisabled();
    expect(screen.getByText('À remplir : date de naissance.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Date de naissance'), { target: { value: '1990-05-04' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    await screen.findByText(/Étape 2 sur 2/);
    // Seule la valeur modifiée part vers Intervals.icu.
    expect(calls.identity).toEqual([{ birthDate: '1990-05-04' }]);

    expect(screen.queryByRole('button', { name: 'Plus tard' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Terminer' })).toBeDisabled();
    expect(screen.getByText('À remplir : FC max.')).toBeInTheDocument();
    expect(calls.finished).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'FC max : plus' }));
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    await screen.findByText('Aller plus loin', { selector: 'h1' });
    expect(calls.physio).toHaveLength(1);
    expect(calls.physio[0]).toMatchObject({ sport: 'Ride', body: { maxHr: expect.any(Number) } });
    expect(calls.finished).toBe(1);
    expect(client.getQueryData<Me>(['me'])?.profileOnboarded).toBe(true);
  });

  it('la suite est facultative : « Plus tard » sort vers la destination prévue', async () => {
    setup();
    await screen.findByText(/Étape 1 sur 2/);
    fireEvent.change(screen.getByLabelText('Date de naissance'), { target: { value: '1990-05-04' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    await screen.findByText(/Étape 2 sur 2/);
    fireEvent.click(screen.getByRole('button', { name: 'FC max : plus' }));
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    await screen.findByText('Aller plus loin', { selector: 'h1' });
    expect(screen.getByText('Disponibilités')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    await screen.findByText('accueil');
  });
});
