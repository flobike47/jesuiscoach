import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { resetDb, setupTestDb } from './helpers.js';

vi.hoisted(() => {
  process.env.DEMO_MODE = 'true';
});

vi.mock('ioredis', async () => {
  const { default: RedisMock } = await import('ioredis-mock');
  return { Redis: RedisMock, default: RedisMock };
});

let app: FastifyInstance;
beforeAll(async () => {
  await setupTestDb();
  await resetDb();
  const { buildServer } = await import('../src/server.js');
  app = await buildServer();
});
afterAll(() => app.close());

const demo = { authorization: 'Bearer demo' };

describe('séries en mode démo (magasin en mémoire)', () => {
  it('crée, détache, modifie la suite puis arrête une série', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const start = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
    const created = await app.inject({
      method: 'POST',
      url: '/api/athletes/demo-2/series',
      headers: demo,
      payload: { kind: 'workout', sport: 'Mobility', name: 'Mobilité', durationSec: 1800, weekdays: [0, 1, 2, 3, 4, 5, 6], startDay: start, weeks: 1 },
    });
    expect(created.statusCode).toBe(201);
    const { series, created: n } = created.json();
    expect(n).toBeGreaterThan(0);

    const to = new Date(Date.parse(`${start}T12:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
    const events = (await app.inject({ method: 'GET', url: `/api/athletes/demo-2/calendar?from=${start}&to=${to}`, headers: demo })).json().events.filter((e: { seriesId?: string }) => e.seriesId === series.id);
    expect(events).toHaveLength(n);

    await app.inject({ method: 'PUT', url: `/api/athletes/demo-2/events/${events[0].id}`, headers: demo, payload: { name: 'Exception' } });
    const upd = await app.inject({ method: 'PUT', url: `/api/athletes/demo-2/series/${series.id}?from=${start}`, headers: demo, payload: { name: 'Mobilité hanches' } });
    expect(upd.json().updated).toBe(n - 1);

    const del = await app.inject({ method: 'DELETE', url: `/api/athletes/demo-2/series/${series.id}?from=${start}`, headers: demo });
    expect(del.json().removed).toBe(n);
    expect((await app.inject({ method: 'GET', url: '/api/athletes/demo-2/series', headers: demo })).json().series).toEqual([]);
  });
});

describe('/me/today lit le calendrier de l’app (mode démo)', () => {
  it('montre à l’athlète le repos prescrit par son coach', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const day = new Date().toISOString().slice(0, 10);
    // Jour serveur (UTC) utilisé par /me/today ; identique à Paris sauf autour de minuit.
    if (day !== today) return;
    const res = await app.inject({ method: 'POST', url: '/api/athletes/demo-1/events', headers: demo, payload: { kind: 'rest', date: day, description: 'Récupération complète' } });
    expect(res.statusCode).toBe(201);
    const me = await app.inject({ method: 'GET', url: '/api/me/today', headers: { authorization: 'Bearer demo-athlete' } });
    expect(me.statusCode).toBe(200);
    expect(me.json().rest).toEqual({ name: 'Repos', description: 'Récupération complète' });
  });
});
