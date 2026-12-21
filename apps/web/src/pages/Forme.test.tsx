import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderPage } from '@/hooks/test-utils';
import type { FormeView } from '@/types';
import Forme from './Forme';

const view = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/hooks/useCoach', () => ({
  useForme: () => ({ data: view.current, isLoading: false, error: null }),
  useMe: () => ({ data: { role: 'athlete', name: 'Julie', athleteId: 'a1' } }),
}));
vi.mock('@/hooks/useAthleteBack', () => ({ useAthleteBack: () => ({ to: '/athletes/a1', label: 'Julie' }) }));

const TODAY = '2026-12-21';
const history = Array.from({ length: 30 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 10, 22 + i)).toISOString().slice(0, 10),
  score: 40 + (i % 5) * 10,
  status: 'yellow' as const,
  hrv: 60,
  restingHr: 49,
  sleepSecs: 8 * 3600,
  load: 50,
}));

function forme(patch: Partial<FormeView> = {}): FormeView {
  return {
    date: TODAY,
    healthConsent: true,
    recovery: {
      date: TODAY,
      score: 78,
      status: 'green',
      hrv: 68,
      hrvNormal: 60,
      restingHr: 47,
      restingHrNormal: 49,
      sleepSecs: 7.5 * 3600,
      sleepNeedSecs: 8 * 3600,
      components: { hrv: 1.2, restingHr: 0.8, sleep: -0.4 },
    },
    sleep: { lastNightSecs: 7.5 * 3600, lastNightNeedSecs: 8 * 3600, performance: 94, needTonightSecs: 8.5 * 3600, baseNeedSecs: 8 * 3600, debtSecs: 2 * 3600, regularity: 82, nights: 7 },
    load: { today: 85, last7: 420, fitness: 55, fatigue: 62, form: -6, source: 'app' },
    recommendation: { level: 'hard', title: 'Feu vert', text: 'Bonne récupération : bon jour pour une séance intense.', formOnly: false },
    alert: null,
    calibration: { days: 60, needed: 7 },
    history,
    ...patch,
  };
}

const renderMine = () => renderPage(<Routes><Route path="/forme" element={<Forme />} /></Routes>, '/forme');
const renderCoach = () => renderPage(<Routes><Route path="/athletes/:id/forme" element={<Forme />} /></Routes>, '/athletes/a1/forme');

beforeEach(() => {
  view.current = forme();
});

describe('onglet Forme', () => {
  it('score, mesures comparées à la normale, sommeil, charge et conseil', async () => {
    renderMine();
    expect(await screen.findByRole('img', { name: 'Récupération 78 sur 100' })).toBeInTheDocument();
    expect(screen.getByText('Bien récupéré')).toBeInTheDocument();
    expect(screen.getByText('Feu vert')).toBeInTheDocument();
    expect(screen.getByText('68 ms')).toBeInTheDocument();
    expect(screen.getByText(/Mieux que d’habitude · normale 60 ms/)).toBeInTheDocument();
    expect(screen.getByText('8 h 30')).toBeInTheDocument();
    expect(screen.getByText('Charge 7 jours')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Récupération sur 30 jours, moyenne \d+/ })).toBeInTheDocument();
  });

  it('alerte de surmenage en tête', async () => {
    view.current = forme({
      alert: { code: 'overreaching', since: '2026-12-19', text: 'HRV 30 % sous la normale et FC au repos +7 bpm depuis 3 jours.' },
      recommendation: { level: 'rest', title: 'Repos', text: 'Signaux de surmenage.', formOnly: false },
    });
    renderMine();
    expect(await screen.findByRole('alert')).toHaveTextContent('Surmenage possible');
    expect(screen.getByText('Repos')).toBeInTheDocument();
  });

  it('sans accord : l’athlète peut le donner, la charge reste affichée', async () => {
    view.current = forme({ healthConsent: false, recovery: null, sleep: null, recommendation: { level: 'moderate', title: 'Endurance', text: '…', formOnly: true } });
    renderMine();
    expect(await screen.findByText('Récupération désactivée')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Donner mon accord' })).toHaveAttribute('href', '/profil/sante');
    expect(screen.getByText('D’après la Forme seulement.')).toBeInTheDocument();
    expect(screen.getByText('Charge du jour')).toBeInTheDocument();
    expect(screen.queryByText('Mesures du matin')).not.toBeInTheDocument();
  });

  it('sans accord, vu par le coach : pas de lien pour consentir à sa place', async () => {
    view.current = forme({ healthConsent: false, recovery: null, sleep: null });
    renderCoach();
    expect(await screen.findByText('Récupération non partagée')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Donner mon accord' })).not.toBeInTheDocument();
  });

  it('calibrage : nombre de matins restants', async () => {
    view.current = forme({ recovery: null, calibration: { days: 3, needed: 7 } });
    renderMine();
    expect(await screen.findByText('Calibrage en cours')).toBeInTheDocument();
    expect(screen.getByText(/Encore 4 matins de mesures/)).toBeInTheDocument();
  });
});
