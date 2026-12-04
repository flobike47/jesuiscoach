import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderPage } from '@/hooks/test-utils';
import type { ActivityView } from '@/types';
import ActivityDetail from './ActivityDetail';

const view = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/hooks/useCoach', () => ({
  useActivityDetail: () => ({ data: view.current, isLoading: false, error: null }),
  useMe: () => ({ data: { role: 'coach', name: 'Coach' } }),
}));

const run: ActivityView = {
  activity: {
    id: 'r1',
    name: 'Fractionné',
    date: '2026-12-03T07:00:00',
    type: 'Run',
    sport: 'Run',
    movingTime: 3000,
    distance: 10_000,
    elevation: 80,
    load: 64,
    // Capteur de puissance de course : présent, mais pas affiché en watts.
    weightedWatts: 265,
    averageWatts: 250,
    intensity: 0.88,
    heartrate: 158,
    averageSpeed: 3.333,
    cadence: 84,
    decoupling: null,
    ftp: null,
  },
  streams: { step: 1, time: [], watts: null, heartrate: null },
  intervals: [{ label: 'Intervalle 1', start: 600, end: 840, duration: 240, watts: 300, weightedWatts: null, heartrate: 172, cadence: 88, speed: 4.167, zone: 4 }],
  powerZones: null,
  hrZones: null,
};

const renderDetail = () =>
  renderPage(
    <Routes>
      <Route path="/athletes/:id/sorties/:activityId" element={<ActivityDetail />} />
    </Routes>,
    '/athletes/a1/sorties/r1',
  );

describe('ActivityDetail', () => {
  it('course : allure et cardio, aucun watt', () => {
    view.current = run;
    renderDetail();
    expect(screen.getByText('5:00 /km')).toBeInTheDocument();
    expect(screen.getByText('158 bpm')).toBeInTheDocument();
    expect(screen.getByText('4:00 /km · 172 bpm · Z4')).toBeInTheDocument();
    expect(screen.queryByText('P. pondérée')).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+ W\b/)).not.toBeInTheDocument();
  });

  it('séries lues dans les tours : série répétée, efforts numérotés, récups', () => {
    const lap = (kind: 'warmup' | 'work' | 'recovery' | 'cooldown', label: string, start: number, duration: number, watts: number, rep: number | null = null, set: string | null = null) => ({
      label, kind, rep, set, start, end: start + duration, duration, watts, weightedWatts: null, heartrate: null, cadence: 88, speed: 9, zone: null,
    });
    view.current = {
      ...run,
      activity: { ...run.activity, type: 'VirtualRide', sport: 'Ride' },
      intervalsSource: 'laps',
      intervals: [
        lap('warmup', 'Échauffement', 0, 240, 123),
        lap('work', 'Effort', 240, 60, 235, 1, '2 × (1:00 / 1:00)'),
        lap('recovery', 'Récupération', 300, 60, 140),
        lap('work', 'Effort', 360, 60, 279, 2),
        lap('cooldown', 'Retour au calme', 420, 120, 125),
      ],
    };
    renderDetail();
    expect(screen.getByText('Séries')).toBeInTheDocument();
    expect(screen.getByText('2 × (1:00 / 1:00)')).toBeInTheDocument();
    expect(screen.getByText('Effort 1 · 1:00')).toBeInTheDocument();
    expect(screen.getByText('Effort 2 · 1:00')).toBeInTheDocument();
    expect(screen.getByText('Récupération · 1:00')).toBeInTheDocument();
    expect(screen.getByText('Échauffement · 4:00')).toBeInTheDocument();
    expect(screen.getByText('279 W')).toBeInTheDocument();
  });

  it('vélo : puissance pondérée en watts', () => {
    view.current = { ...run, activity: { ...run.activity, type: 'Ride', sport: 'Ride' } };
    renderDetail();
    expect(screen.getByText('P. pondérée')).toBeInTheDocument();
    expect(screen.getByText('265 W')).toBeInTheDocument();
    expect(screen.getByText('300 W · 172 bpm · Z4')).toBeInTheDocument();
  });
});
