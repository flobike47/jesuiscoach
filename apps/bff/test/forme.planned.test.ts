import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { setupTestDb } from './helpers.js';

vi.hoisted(() => {
  process.env.DEMO_MODE = 'true';
});

vi.mock('ioredis', async () => {
  const { default: RedisMock } = await import('ioredis-mock');
  return { Redis: RedisMock, default: RedisMock };
});

// Calendrier illisible (Intervals.icu en panne, quota épuisé) pour la route ; le reste réel.
const calendarDown = vi.hoisted(() => ({ on: false }));
vi.mock('../src/calendarService.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/calendarService.js')>();
  return {
    ...real,
    readCalendar: (...args: Parameters<typeof real.readCalendar>) =>
      calendarDown.on ? Promise.reject(new Error('Intervals.icu indisponible')) : real.readCalendar(...args),
  };
});

const { plannedOf } = await import('../src/forme.js');

let app: FastifyInstance;
beforeAll(async () => {
  await setupTestDb();
  const { buildServer } = await import('../src/server.js');
  app = await buildServer();
});
afterAll(() => app.close());

const julie = { authorization: 'Bearer demo-athlete' };

describe('séance prévue sous le conseil du jour', () => {
  it('garde les séances et le repos du jour seulement', () => {
    const events = [
      { start_date_local: '2026-12-20T00:00:00', category: 'WORKOUT', name: 'Hier' },
      { start_date_local: '2026-12-21T00:00:00', category: 'WORKOUT', name: '3 × 12 min au seuil' },
      { start_date_local: '2026-12-21T00:00:00', category: 'WORKOUT' },
      { start_date_local: '2026-12-21T00:00:00', category: 'NOTE', name: 'Note' },
    ];
    expect(plannedOf(events, '2026-12-21')).toEqual({ workouts: ['3 × 12 min au seuil', 'Séance'], rest: false });
    expect(plannedOf([{ start_date_local: '2026-12-21T00:00:00', category: 'NOTE', name: 'Repos', kind: 'rest' }], '2026-12-21')).toEqual({ workouts: [], rest: true });
    expect(plannedOf([], '2026-12-21')).toEqual({ workouts: [], rest: false });
  });

  it('calendrier illisible : l’écran s’affiche quand même, sans séance prévue', async () => {
    calendarDown.on = true;
    try {
      const res = await app.inject({ method: 'GET', url: '/api/athletes/demo-1/forme', headers: julie });
      expect(res.statusCode).toBe(200);
      expect(res.json().planned).toEqual({ workouts: [], rest: false });
      expect(res.json().recovery).not.toBeNull();
    } finally {
      calendarDown.on = false;
    }
  });
});
