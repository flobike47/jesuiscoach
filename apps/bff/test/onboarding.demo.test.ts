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

describe("parcours d'accueil du profil (mode démo)", () => {
  it("Julie l'a à faire, puis plus après « Plus tard » ; le coach démo jamais", async () => {
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: coach })).json().profileOnboarded).toBe(true);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: julie })).json().profileOnboarded).toBe(false);
    const res = await app.inject({ method: 'POST', url: '/api/me/profile-onboarding', headers: julie, payload: {} });
    expect(res.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: julie })).json().profileOnboarded).toBe(true);
    expect((await app.inject({ method: 'POST', url: '/api/me/profile-onboarding', headers: coach, payload: {} })).statusCode).toBe(403);
  });
});
