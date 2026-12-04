import { describe, expect, it } from 'vitest';
import { activityTiles, intervalFigures, keyFigure, type ActivityFigures } from './activityMetrics';

const base: ActivityFigures = {
  type: 'Ride',
  movingTime: 3600,
  distance: 30_000,
  elevation: 420,
  load: 72,
  weightedWatts: 231,
  intensity: 0.85,
  heartrate: 148,
  averageSpeed: null,
};

const labels = (a: ActivityFigures) => activityTiles(a).map((t) => t.label);
const valueOf = (a: ActivityFigures, label: string) => activityTiles(a).find((t) => t.label === label)?.value;

describe('activityTiles', () => {
  it('vélo : puissance pondérée et Intensité', () => {
    expect(labels({ ...base, type: 'VirtualRide' })).toEqual(['Durée', 'Distance', 'D+', 'Charge', 'P. pondérée', 'Intensité']);
    expect(valueOf(base, 'P. pondérée')).toBe('231 W');
  });

  it('course : allure et cardio, aucun watt (même avec un capteur de puissance)', () => {
    const run = { ...base, type: 'TrailRun', distance: 10_000, movingTime: 3000 };
    expect(labels(run)).toEqual(['Durée', 'Distance', 'D+', 'Charge', 'Allure', 'FC moy.']);
    expect(valueOf(run, 'Allure')).toBe('5:00 /km');
    expect(valueOf(run, 'FC moy.')).toBe('148 bpm');
    expect(activityTiles(run).some((t) => t.value.includes('W'))).toBe(false);
  });

  it('course : prend la vitesse moyenne d’Intervals.icu quand elle existe', () => {
    expect(valueOf({ ...base, type: 'Run', averageSpeed: 4 }, 'Allure')).toBe('4:10 /km');
  });

  it('natation : distance en mètres et allure aux 100 m', () => {
    const swim = { ...base, type: 'Swim', distance: 2000, movingTime: 2400, elevation: null };
    expect(labels(swim)).toEqual(['Durée', 'Distance', 'Charge', 'Allure', 'FC moy.']);
    expect(valueOf(swim, 'Distance')).toBe('2000 m');
    expect(valueOf(swim, 'Allure')).toBe('2:00 /100 m');
  });

  it('renfo et autres : durée, charge, cardio', () => {
    expect(labels({ ...base, type: 'WeightTraining' })).toEqual(['Durée', 'Charge', 'FC moy.']);
    expect(labels({ ...base, type: null })).toEqual(['Durée', 'Charge', 'FC moy.']);
  });
});

describe('keyFigure', () => {
  it('puissance à vélo, allure en course, cardio ailleurs', () => {
    expect(keyFigure({ type: 'Ride', icu_weighted_avg_watts: 240 })).toEqual({ label: 'P. pondérée', value: '240 W' });
    expect(keyFigure({ type: 'Run', icu_weighted_avg_watts: 240, distance: 12_000, moving_time: 3600 })).toEqual({ label: 'Allure', value: '5:00 /km' });
    expect(keyFigure({ type: 'Swim', distance: 1500, moving_time: 1800 })).toEqual({ label: 'Allure', value: '2:00 /100 m' });
    expect(keyFigure({ type: 'Yoga', average_heartrate: 92.4 })).toEqual({ label: 'FC moy.', value: '92 bpm' });
  });
});

describe('intervalFigures', () => {
  const iv = { watts: 280, heartrate: 165, zone: 4, speed: 4.5 };
  it('watts à vélo, allure en course', () => {
    expect(intervalFigures(iv, 'Ride')).toBe('280 W · 165 bpm · Z4');
    expect(intervalFigures(iv, 'Run')).toBe('3:42 /km · 165 bpm · Z4');
  });
  it('sans vitesse ni watts : cardio et zone seulement', () => {
    expect(intervalFigures({ watts: null, heartrate: 150, zone: null, speed: null }, 'Run')).toBe('150 bpm');
  });
});
