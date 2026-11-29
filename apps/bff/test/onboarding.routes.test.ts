import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { USER_B, auth, resetDb, setupTestDb } from './helpers.js';

vi.mock('ioredis', async () => {
  const { default: RedisMock } = await import('ioredis-mock');
  return { Redis: RedisMock, default: RedisMock };
});

/** Second athlète (D) : le parcours de B ne doit pas toucher le sien. */
const USER_D = '44444444-4444-4444-8444-444444444444';

let app: FastifyInstance;
beforeAll(async () => {
  await setupTestDb();
  const { buildServer } = await import('../src/server.js');
  app = await buildServer();
});
afterAll(() => app.close());
beforeEach(async () => {
  await resetDb();
  const { db } = await import('../src/db/index.js');
  await db().query(`insert into users (id, intervals_athlete_id, name, role) values ($1, 'iD', 'Athlète D', 'athlete')`, [USER_D]);
  await db().query(`insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')`, [
    createHash('sha256').update('token-d').digest('hex'),
    USER_D,
  ]);
});

const me = (headers: Record<string, string>) => app.inject({ method: 'GET', url: '/api/me', headers });
const finish = (headers?: Record<string, string>) => app.inject({ method: 'POST', url: '/api/me/profile-onboarding', headers, payload: {} });
const tokenD = { authorization: 'Bearer token-d' };

describe("parcours d'accueil du profil", () => {
  it('refuse sans session (401)', async () => {
    expect((await finish()).statusCode).toBe(401);
  });

  it('un nouvel athlète a le parcours à faire, un coach jamais', async () => {
    expect((await me(auth('token-b'))).json()).toMatchObject({ role: 'athlete', profileOnboarded: false });
    expect((await me(auth('token-a'))).json()).toMatchObject({ role: 'coach', profileOnboarded: true });
  });

  it("le coach ne peut pas le marquer (403)", async () => {
    expect((await finish(auth('token-a'))).statusCode).toBe(403);
  });

  it("l'athlète le marque fait, sans toucher celui d'un autre, et la date d'origine est gardée", async () => {
    const res = await finish(auth('token-b'));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ profileOnboarded: true });
    expect((await me(auth('token-b'))).json().profileOnboarded).toBe(true);
    expect((await me(tokenD)).json().profileOnboarded).toBe(false);

    const { db } = await import('../src/db/index.js');
    const first = (await db().query<{ at: string }>('select profile_onboarded_at as at from users where id = $1', [USER_B])).rows[0].at;
    expect((await finish(auth('token-b'))).statusCode).toBe(200);
    const second = (await db().query<{ at: string }>('select profile_onboarded_at as at from users where id = $1', [USER_B])).rows[0].at;
    expect(new Date(second).getTime()).toBe(new Date(first).getTime());
  });
});
