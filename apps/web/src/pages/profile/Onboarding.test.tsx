import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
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

// Valeurs pré-remplies depuis Intervals.icu : poids et FTP connus, le reste vide.
const profile: ProfileView = {
  identity: { birthDate: null, sex: null, heightCm: null, weightKg: 68, restingHr: null },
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
  it('n’envoie que ce qui change, puis marque le parcours fait et propose la suite', async () => {
    const { client } = setup();
    await screen.findByText(/Étape 1 sur 2/);

    // Identité inchangée : aucun envoi, on passe à l'étape suivante.
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    await screen.findByText(/Étape 2 sur 2/);
    expect(calls.identity).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    await screen.findByText('Aller plus loin', { selector: 'h1' });
    expect(calls.physio).toEqual([]);
    expect(calls.finished).toBe(1);
    expect(client.getQueryData<Me>(['me'])?.profileOnboarded).toBe(true);
    expect(screen.getByText('Disponibilités')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    await screen.findByText('accueil');
  });

  it('« Plus tard » reporte le parcours pour de bon et sort', async () => {
    const { client } = setup();
    await screen.findByText(/Étape 1 sur 2/);
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    await screen.findByText('accueil');
    expect(calls.finished).toBe(1);
    expect(client.getQueryData<Me>(['me'])?.profileOnboarded).toBe(true);
  });

  it('envoie la valeur modifiée à Intervals.icu', async () => {
    setup();
    await screen.findByText(/Étape 1 sur 2/);
    fireEvent.change(screen.getByLabelText('Date de naissance'), { target: { value: '1990-05-04' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    await waitFor(() => expect(calls.identity).toEqual([{ birthDate: '1990-05-04' }]));
  });
});
