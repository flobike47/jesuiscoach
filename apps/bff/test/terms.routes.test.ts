import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { readFileSync } from 'node:fs';
import { TERMS_VERSION } from '../src/terms.js';
import { USER_B, auth, resetDb, rows, setupTestDb } from './helpers.js';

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
beforeEach(() => resetDb());

const me = (token: 'token-a' | 'token-b') => app.inject({ method: 'GET', url: '/api/me', headers: auth(token) });
const accept = (headers: Record<string, string>, payload: unknown) => app.inject({ method: 'POST', url: '/api/me/terms', headers, payload: payload as object });

describe("conditions d'utilisation", () => {
  it('refuse sans session (401)', async () => {
    expect((await accept({}, { version: TERMS_VERSION })).statusCode).toBe(401);
  });

  it('coach et athlète ont la version courante à accepter', async () => {
    expect((await me('token-a')).json()).toMatchObject({ role: 'coach', termsVersion: TERMS_VERSION, termsAccepted: false });
    expect((await me('token-b')).json()).toMatchObject({ role: 'athlete', termsVersion: TERMS_VERSION, termsAccepted: false });
  });

  it('refuse une version absente (400) ou périmée (409), sans rien enregistrer', async () => {
    expect((await accept(auth('token-b'), {})).statusCode).toBe(400);
    const stale = await accept(auth('token-b'), { version: '2020-01-01' });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error).toMatch(/recharge/);
    expect(await rows('terms_acceptances')).toEqual([]);
  });

  it("enregistre l'acceptation de l'utilisateur seulement, une fois, en gardant la première date", async () => {
    const res = await accept(auth('token-b'), { version: TERMS_VERSION });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ termsAccepted: true, termsVersion: TERMS_VERSION });
    expect((await me('token-b')).json().termsAccepted).toBe(true);
    expect((await me('token-a')).json().termsAccepted).toBe(false);

    const [first] = await rows<{ user_id: string; version: string; accepted_at: string }>('terms_acceptances');
    expect(first).toMatchObject({ user_id: USER_B, version: TERMS_VERSION });
    expect((await accept(auth('token-b'), { version: TERMS_VERSION })).statusCode).toBe(200);
    const all = await rows<{ accepted_at: string }>('terms_acceptances');
    expect(all).toHaveLength(1);
    expect(new Date(all[0].accepted_at).getTime()).toBe(new Date(first.accepted_at).getTime());
  });
});

describe('version des conditions', () => {
  it('est la même que celle affichée par le web (sinon personne ne peut accepter)', () => {
    const web = readFileSync(new URL('../../web/src/lib/terms.ts', import.meta.url), 'utf8');
    expect(web).toContain(`export const TERMS_VERSION = '${TERMS_VERSION}';`);
  });
});
