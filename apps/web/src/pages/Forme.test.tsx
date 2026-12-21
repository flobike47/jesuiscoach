import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderPage } from '@/hooks/test-utils';
import type { FormeView, MorningCheckin } from '@/types';
import Recuperation from './Forme';

const view = vi.hoisted(() => ({ current: null as unknown }));
const saveMorning = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('@/hooks/useCoach', () => ({
  useForme: () => ({ data: view.current, isLoading: false, error: null }),
  useMe: () => ({ data: { role: 'athlete', name: 'Julie', athleteId: 'a1' } }),
  useSaveMorning: () => ({ mutateAsync: saveMorning, isPending: false }),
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

const morning = (patch: Partial<MorningCheckin> = {}): MorningCheckin => ({ day: TODAY, soreness: 3, fatigue: 3, stress: 2, mood: 2, motivation: 1, note: null, ...patch });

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
    recommendation: { level: 'hard', reason: 'recovery-green', formOnly: false, feeling: false, downgraded: false },
    alert: null,
    calibration: { days: 60, needed: 7 },
    history,
    morning: { today: morning({ soreness: 1, fatigue: 2 }), days: [] },
    planned: { workouts: [], rest: false },
    ...patch,
  };
}

const renderMine = () => renderPage(<Routes><Route path="/recuperation" element={<Recuperation />} /></Routes>, '/recuperation');
const renderCoach = () => renderPage(<Routes><Route path="/athletes/:id/recuperation" element={<Recuperation />} /></Routes>, '/athletes/a1/recuperation');

beforeEach(() => {
  view.current = forme();
  saveMorning.mockClear();
});

describe('onglet Récupération (athlète)', () => {
  it('score, mesures dans le bon sens, nuit à venir, Forme et conseil', async () => {
    renderMine();
    expect(await screen.findByRole('heading', { name: 'Récupération' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Récupération 78 sur 100' })).toBeInTheDocument();
    expect(screen.getByText('Bien récupéré')).toBeInTheDocument();
    expect(screen.getByText('Feu vert')).toBeInTheDocument();
    expect(screen.getByText('68 ms')).toBeInTheDocument();
    expect(screen.getByText('Plus haute que d’habitude')).toBeInTheDocument();
    expect(screen.getByText('Plus basse que d’habitude')).toBeInTheDocument();
    expect(screen.getByText(/94 % de ton besoin \(8 h 00\)/)).toBeInTheDocument();
    expect(screen.getByText('Durée à viser')).toBeInTheDocument();
    expect(screen.getByText('8 h 30')).toBeInTheDocument();
    expect(screen.queryByText('Régularité')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Forme/ })).toHaveAttribute('href', '/progres');
    expect(screen.getByRole('img', { name: /Récupération sur 30 jours, moyenne \d+/ })).toBeInTheDocument();
  });

  it('pas encore de ressenti ce matin : la carte de saisie, enregistrée pour le jour', async () => {
    view.current = forme({ morning: { today: null, days: [] } });
    renderMine();
    const jambes = await screen.findByRole('radiogroup', { name: 'Jambes' });
    fireEvent.pointerDown(within(jambes).getByRole('radio', { name: 'Lourdes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer (1 sur 5)' }));
    expect(saveMorning).toHaveBeenCalledWith({ day: TODAY, soreness: 3, fatigue: null, stress: null, mood: null, motivation: null, note: null });
  });

  it('ressenti saisi : résumé modifiable, et la phrase sous le score le reprend', async () => {
    view.current = forme({
      recovery: { ...forme().recovery!, status: 'yellow', score: 40, components: { hrv: 0.1, restingHr: -1.5, sleep: -0.7 } },
      morning: { today: morning(), days: [] },
      recommendation: { level: 'easy', reason: 'recovery-yellow', formOnly: false, feeling: true, downgraded: true },
    });
    renderMine();
    expect(await screen.findByText('FC au repos nettement plus haute, nuit un peu courte. Ressenti : jambes lourdes, fatigue forte.')).toBeInTheDocument();
    expect(screen.getByText('Journée facile')).toBeInTheDocument();
    expect(screen.getByText('Tes mesures et ton ressenti disent la même chose : endurance douce, 1 h au plus.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Jambes' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    expect(screen.getByRole('radiogroup', { name: 'Jambes' })).toBeInTheDocument();
  });

  it('séance prévue par le coach sous le conseil', async () => {
    view.current = forme({
      planned: { workouts: ['3 × 12 min au seuil'], rest: false },
      recommendation: { level: 'moderate', reason: 'recovery-yellow', formOnly: false, feeling: false, downgraded: false },
    });
    renderMine();
    expect(await screen.findByText('Prévu par ton coach aujourd’hui')).toBeInTheDocument();
    expect(screen.getByText('3 × 12 min au seuil')).toBeInTheDocument();
    expect(screen.getByText(/préviens ton coach plutôt que de forcer/)).toBeInTheDocument();
  });

  it('alerte de surmenage en tête', async () => {
    view.current = forme({
      alert: { code: 'overreaching', since: '2026-12-19', text: 'HRV 30 % sous la normale et FC au repos +7 bpm depuis 3 jours.' },
      recommendation: { level: 'rest', reason: 'overreaching', formOnly: false, feeling: false, downgraded: false },
    });
    renderMine();
    expect(await screen.findByRole('alert')).toHaveTextContent('Surmenage possible');
    expect(screen.getByText('Repos')).toBeInTheDocument();
  });

  it('sans accord : l’athlète peut le donner, ni saisie du ressenti ni mesures', async () => {
    view.current = forme({
      healthConsent: false,
      recovery: null,
      sleep: null,
      morning: { today: null, days: [] },
      recommendation: { level: 'moderate', reason: 'form-tired', formOnly: true, feeling: false, downgraded: false },
    });
    renderMine();
    expect(await screen.findByText('Récupération désactivée')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Donner mon accord' })).toHaveAttribute('href', '/profil/sante');
    expect(screen.getByText('D’après la Forme seulement.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Jambes' })).not.toBeInTheDocument();
    expect(screen.queryByText('Mesures du matin')).not.toBeInTheDocument();
  });

  it('calibrage : nombre de matins restants', async () => {
    view.current = forme({ recovery: null, calibration: { days: 3, needed: 7 } });
    renderMine();
    expect(await screen.findByText('Calibrage en cours')).toBeInTheDocument();
    expect(screen.getByText(/Encore 4 matins de mesures pour établir ta normale/)).toBeInTheDocument();
  });
});

describe('onglet Récupération (coach)', () => {
  it('textes à la 3e personne, grille des 7 matins, lien vers le calendrier', async () => {
    view.current = forme({
      recovery: { ...forme().recovery!, date: '2026-12-20', status: 'yellow', score: 45 },
      recommendation: { level: 'moderate', reason: 'recovery-yellow', formOnly: false, feeling: false, downgraded: false },
      planned: { workouts: ['2 h endurance'], rest: false },
      morning: { today: morning({ note: 'mal dormi' }), days: [morning({ note: 'mal dormi' })] },
    });
    renderCoach();
    expect(await screen.findByText('À doser')).toBeInTheDocument();
    expect(screen.getByText(/sa montre n’a pas encore été synchronisée/)).toBeInTheDocument();
    expect(screen.getByText(/de son besoin/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Jambes, lundi : Lourdes/ })).toBeInTheDocument();
    expect(screen.getByText('mal dormi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Modifier dans le calendrier' })).toHaveAttribute('href', '/calendrier?athlete=a1');
    expect(screen.queryByRole('radiogroup', { name: 'Jambes' })).not.toBeInTheDocument();
  });

  it('sans accord : pas de lien pour consentir à sa place, pas de grille', async () => {
    view.current = forme({ healthConsent: false, recovery: null, sleep: null, morning: { today: null, days: [] } });
    renderCoach();
    expect(await screen.findByText('Récupération non partagée')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Donner mon accord' })).not.toBeInTheDocument();
    expect(screen.queryByText('Son ressenti, 7 derniers matins')).not.toBeInTheDocument();
  });
});
