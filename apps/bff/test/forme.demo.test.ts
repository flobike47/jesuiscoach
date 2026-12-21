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

let app: FastifyInstance;
beforeAll(async () => {
  await setupTestDb();
  const { buildServer } = await import('../src/server.js');
  app = await buildServer();
});
afterAll(() => app.close());

const coach = { authorization: 'Bearer demo' };
const julie = { authorization: 'Bearer demo-athlete' };

describe('onglet Récupération (mode démo)', () => {
  it('donne la récupération, le sommeil, la charge et le conseil du jour à l’athlète', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/athletes/demo-1/forme', headers: julie });
    expect(res.statusCode).toBe(200);
    const f = res.json();
    expect(f.healthConsent).toBe(true);
    expect(f.recovery.score).toBeGreaterThanOrEqual(0);
    expect(f.recovery.score).toBeLessThanOrEqual(100);
    expect(f.sleep.needTonightSecs).toBeGreaterThan(0);
    expect(f.load.source).toBe('app');
    expect(f.history).toHaveLength(30);
    expect(typeof f.recommendation.reason).toBe('string');
  });

  it('montre le surmenage simulé de Hugo au coach', async () => {
    const f = (await app.inject({ method: 'GET', url: '/api/athletes/demo-6/forme', headers: coach })).json();
    expect(f.alert?.code).toBe('overreaching');
    expect(f.recommendation.level).toBe('rest');
  });

  it('sans HRV transmise, calcule sur la FC au repos et le sommeil', async () => {
    const f = (await app.inject({ method: 'GET', url: '/api/athletes/demo-5/forme', headers: coach })).json();
    expect(f.recovery.hrv).toBeNull();
    expect(f.recovery.components.hrv).toBeNull();
    expect(f.recovery.components.restingHr).not.toBeNull();
  });

  it('ajoute la récupération du jour à l’écran Équipe', async () => {
    const { athletes } = (await app.inject({ method: 'GET', url: '/api/team', headers: coach })).json();
    const hugo = athletes.find((a: { id: string }) => a.id === 'demo-6');
    expect(hugo.recovery).toMatchObject({ alert: true });
    expect(athletes.every((a: { recovery: { score: number } | null }) => a.recovery && a.recovery.score >= 0)).toBe(true);
  });

  it('refuse un autre athlète, un id invalide et l’absence de session', async () => {
    expect([403, 404]).toContain((await app.inject({ method: 'GET', url: '/api/athletes/demo-6/forme', headers: julie })).statusCode);
    expect((await app.inject({ method: 'GET', url: '/api/athletes/x%20y/forme', headers: coach })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/athletes/demo-1/forme' })).statusCode).toBe(401);
  });

  it('ressenti du matin : Julie n’a rien saisi aujourd’hui, le coach voit la tendance de Hugo', async () => {
    const julieView = (await app.inject({ method: 'GET', url: '/api/athletes/demo-1/forme', headers: julie })).json();
    expect(julieView.morning.today).toBeNull();
    const hugo = (await app.inject({ method: 'GET', url: '/api/athletes/demo-6/forme', headers: coach })).json();
    expect(hugo.morning.days.length).toBeGreaterThan(0);
    expect(hugo.morning.today?.fatigue).toBeGreaterThanOrEqual(3);
  });

  it('ressenti saisi par Julie : relu par l’onglet et par « Aujourd’hui », il tempère le conseil', async () => {
    const day = (await app.inject({ method: 'GET', url: '/api/me/today', headers: julie })).json().today;
    const saved = await app.inject({ method: 'POST', url: '/api/me/morning', headers: julie, payload: { day, soreness: 4, fatigue: 3, stress: 2, mood: 2, motivation: 3 } });
    expect(saved.statusCode).toBe(200);
    const f = (await app.inject({ method: 'GET', url: '/api/athletes/demo-1/forme', headers: julie })).json();
    expect(f.morning.today).toMatchObject({ day, soreness: 4 });
    expect(f.recommendation.feeling).toBe(true);
    const today = (await app.inject({ method: 'GET', url: '/api/me/today', headers: julie })).json();
    expect(today).toMatchObject({ healthConsent: true, morning: { day, fatigue: 3 } });
  });

  it('retrait de l’accord santé en démo : le ressenti n’est plus lu ni accepté', async () => {
    await app.inject({ method: 'PUT', url: '/api/me/health-consent', headers: julie, payload: { consent: false } });
    const f = (await app.inject({ method: 'GET', url: '/api/athletes/demo-1/forme', headers: julie })).json();
    expect(f.morning).toEqual({ today: null, days: [] });
    const day = f.date;
    expect((await app.inject({ method: 'POST', url: '/api/me/morning', headers: julie, payload: { day, fatigue: 2 } })).statusCode).toBe(409);
    await app.inject({ method: 'PUT', url: '/api/me/health-consent', headers: julie, payload: { consent: true } });
  });
});
