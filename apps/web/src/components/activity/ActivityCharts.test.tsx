import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Node récent expose un `localStorage` vide qui masque celui de jsdom : stockage en mémoire,
// installé avant le chargement du store (persist le lit à sa création).
vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, String(v)),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    },
  });
});
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useLocalSettings } from '@/store/localSettings';
import type { ActivityStreams } from '@/types';
import { ActivityCharts } from './ActivityCharts';

// jsdom n'a pas ResizeObserver (utilisé par ResponsiveContainer de recharts)
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const time = [0, 10, 20, 30];
const ride: ActivityStreams = {
  step: 10,
  time,
  watts: [200, 250, 300, 220],
  heartrate: [130, 140, 150, 145],
  cadence: [85, 88, 90, 86],
  velocity: [8, 9, 9.5, 8.5],
  altitude: [100, 110, 125, 130],
};

const charts = () => screen.getAllByRole('img').map((el) => el.getAttribute('aria-label'));

beforeEach(() => useLocalSettings.setState({ chartLayout: 'overlay' }));
afterEach(cleanup);

describe('ActivityCharts', () => {
  it('superposé par défaut : puissance et cardio sur un même graphe', () => {
    render(<ActivityCharts streams={ride} intervals={[]} type="Ride" />);
    expect(charts()).toEqual(['Puissance et Cardio au fil de la sortie, intervalles surlignés']);
  });

  it('séparé : un graphe par mesure présente, et le choix est mémorisé', () => {
    render(<ActivityCharts streams={ride} intervals={[]} type="Ride" />);
    fireEvent.pointerDown(screen.getByRole('tab', { name: 'Séparé' }));
    expect(charts()).toEqual([
      'Puissance au fil de la sortie',
      'Cardio au fil de la sortie',
      'Vitesse au fil de la sortie',
      'Cadence au fil de la sortie',
      'Altitude au fil de la sortie',
    ]);
    expect(useLocalSettings.getState().chartLayout).toBe('split');
    expect(localStorage.getItem('jesuiscoach.localSettings')).toContain('"chartLayout":"split"');
  });

  it('course sans puissance : allure et cardio, pas de graphe de puissance', () => {
    useLocalSettings.setState({ chartLayout: 'split' });
    render(<ActivityCharts streams={{ ...ride, watts: null, altitude: [50, 50, 51, 50] }} intervals={[]} type="Run" />);
    // Altitude presque plate (moins de 5 m) : pas de graphe.
    expect(charts()).toEqual(['Cardio au fil de la sortie', 'Allure au fil de la sortie', 'Cadence au fil de la sortie']);
  });

  it('réponse d’avant les graphes séparés (puissance et cardio seulement)', () => {
    render(<ActivityCharts streams={{ step: 10, time, watts: ride.watts, heartrate: ride.heartrate }} intervals={[]} type="Ride" />);
    expect(screen.getByRole('tab', { name: 'Séparé' })).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole('tab', { name: 'Séparé' }));
    expect(charts()).toEqual(['Puissance au fil de la sortie', 'Cardio au fil de la sortie']);
  });

  it('une seule courbe : pas de choix d’affichage ; aucune : un message', () => {
    render(<ActivityCharts streams={{ step: 10, time, watts: null, heartrate: ride.heartrate }} intervals={[]} type="WeightTraining" />);
    expect(screen.queryByRole('tab', { name: 'Séparé' })).not.toBeInTheDocument();
    cleanup();
    render(<ActivityCharts streams={{ step: 1, time: [], watts: null, heartrate: null }} intervals={[]} type="Ride" />);
    expect(screen.getByText('Pas de courbe pour cette sortie.')).toBeInTheDocument();
  });
});
