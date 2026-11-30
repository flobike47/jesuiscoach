import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { TERMS_VERSION } from '../src/terms.js';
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
const get = (url: string, headers: Record<string, string>) => app.inject({ method: 'GET', url, headers });
const put = (url: string, headers: Record<string, string>, payload: object) => app.inject({ method: 'PUT', url, headers, payload });

describe('conditions et accord santé (mode démo)', () => {
  it('chaque compte démo accepte les conditions pour lui-même', async () => {
    expect((await get('/api/me', julie)).json().termsAccepted).toBe(false);
    const res = await app.inject({ method: 'POST', url: '/api/me/terms', headers: julie, payload: { version: TERMS_VERSION } });
    expect(res.statusCode).toBe(200);
    expect((await get('/api/me', julie)).json().termsAccepted).toBe(true);
    expect((await get('/api/me', coach)).json().termsAccepted).toBe(false);
  });

  it('les athlètes démo ont donné leur accord santé ; le retrait efface leurs blessures', async () => {
    const before = await get('/api/athletes/demo-1/care', coach);
    expect(before.statusCode).toBe(200);
    expect(typeof before.json().healthConsent).toBe('string');
    const julieId = (await get('/api/me', julie)).json().athleteId as string;
    expect((await put('/api/me/health-consent', julie, { consent: false })).json()).toEqual({ healthConsent: null });
    const after = (await get(`/api/athletes/${julieId}/care`, julie)).json();
    expect(after).toMatchObject({ healthConsent: null, injuries: { current: [], past: [] } });
    expect(typeof (await put('/api/me/health-consent', julie, { consent: true })).json().healthConsent).toBe('string');
    expect((await get(`/api/athletes/${julieId}/care`, julie)).json().injuries).toEqual({ current: [], past: [] });
  });
});
