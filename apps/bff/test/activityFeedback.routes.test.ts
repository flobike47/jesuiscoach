import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { canWriteActivities, fromIcuFeel, sendPendingFeedback, toIcuFeel, withFeelings } from '../src/activityFeedback.js';
import { db } from '../src/db/index.js';
import { linkCoachAthlete } from '../src/db/repo.js';
import { ProviderError } from '../src/providers/http.js';
import type { AthleteSource } from '../src/sources.js';
import type { ActivityPatch, IntervalsActivityDetail } from '../src/types.js';
import { USER_A, USER_B, auth, resetDb, rows, setupTestDb } from './helpers.js';

vi.mock('ioredis', async () => {
  const { default: RedisMock } = await import('ioredis-mock');
  return { Redis: RedisMock, default: RedisMock };
});

/**
 * Source Intervals.icu factice : la sortie « a1 » est à l'athlète B, « a2 » au
 * coach A, « s1 » est une sortie Strava de B. Aucun appel réseau.
 */
const { state } = vi.hoisted(() => ({
  state: {
    puts: [] as Array<{ activityId: string; patch: ActivityPatch }>,
    putError: null as Error | null,
    feel: null as number | null,
  },
}));
vi.mock('../src/sources.js', async (orig) => ({
  ...(await orig<typeof import('../src/sources.js')>()),
  sourceFor: async (): Promise<Partial<AthleteSource>> => ({
    athlete: async () => ({ id: 'iB', name: 'Athlète B' }),
    activities: async () => [],
    activity: async (_id, activityId): Promise<IntervalsActivityDetail> => ({
      id: activityId,
      start_date_local: '2026-12-03T09:00:00',
      type: 'Ride',
      name: 'Seuil',
      icu_athlete_id: activityId === 'a2' ? 'iA' : 'iB',
      source: activityId === 's1' ? 'STRAVA' : 'GARMIN_CONNECT',
      feel: state.feel,
      icu_rpe: state.feel ? 6 : null,
      icu_intervals: [],
    }),
    streams: async () => ({ step: 1, time: [], watts: null, heartrate: null, cadence: null, velocity: null, altitude: null }),
    updateActivity: async (_id, activityId, patch) => {
      if (state.putError) throw state.putError;
      state.puts.push({ activityId, patch });
    },
  }),
}));

let app: FastifyInstance;
beforeAll(async () => {
  await setupTestDb();
  const { buildServer } = await import('../src/server.js');
  app = await buildServer();
});
afterAll(() => app.close());

/** Jeton de B, avec ou sans le droit de modifier ses sorties. */
const grant = (scope: string) =>
  db().query(`insert into intervals_tokens (user_id, access_token_enc, scope) values ($1, 'x', $2) on conflict (user_id) do update set scope = excluded.scope`, [
    USER_B,
    scope,
  ]);

beforeEach(async () => {
  await resetDb();
  state.puts = [];
  state.putError = null;
  state.feel = null;
  await grant('ACTIVITY:WRITE,WELLNESS:WRITE,CALENDAR:WRITE');
});

const put = (activityId: string, payload: Record<string, unknown>, token: 'token-a' | 'token-b' = 'token-b') =>
  app.inject({ method: 'PUT', url: `/api/me/activities/${activityId}/feedback`, headers: auth(token), payload });

describe('échelle du ressenti', () => {
  it("s'inverse entre l'app (5 = en forme) et Intervals.icu (1 = très bien)", () => {
    expect([1, 2, 3, 4, 5].map(toIcuFeel)).toEqual([5, 4, 3, 2, 1]);
    expect([1, 2, 3, 4, 5].map(fromIcuFeel)).toEqual([5, 4, 3, 2, 1]);
    expect([0, 6, 2.5, null, undefined].map(fromIcuFeel)).toEqual([null, null, null, null, null]);
  });

  it('reconnaît le droit ACTIVITY:WRITE quel que soit le séparateur', () => {
    expect(canWriteActivities('ACTIVITY:WRITE,CALENDAR:WRITE')).toBe(true);
    expect(canWriteActivities('CALENDAR:WRITE ACTIVITY:WRITE')).toBe(true);
    expect(canWriteActivities('ACTIVITY:READ,CALENDAR:WRITE')).toBe(false);
    expect(canWriteActivities('')).toBe(false);
  });

  it('droits accordés : WRITE vaut READ, scope inconnu (vide) tenté', async () => {
    const { grants, mayUse } = await import('../src/lib/scopes.js');
    expect(grants('LIBRARY:READ', 'LIBRARY', 'READ')).toBe(true);
    expect(grants('LIBRARY:WRITE', 'LIBRARY', 'READ')).toBe(true);
    expect(grants('LIBRARY:READ', 'LIBRARY', 'WRITE')).toBe(false);
    expect(grants('ACTIVITY:READ,CALENDAR:WRITE', 'LIBRARY', 'READ')).toBe(false);
    expect(mayUse('', 'LIBRARY', 'READ')).toBe(true);
    expect(mayUse('ACTIVITY:READ', 'LIBRARY', 'READ')).toBe(false);
  });
});

describe('ressenti par sortie (PUT /api/me/activities/:id/feedback)', () => {
  it('enregistre, envoie ressenti et effort à Intervals.icu (pas la note), sans renvoyer ce qui n’a pas changé', async () => {
    const res = await put('a1', { feeling: 4, rpe: 7, note: '  Jambes lourdes  ' });
    expect(res.statusCode).toBe(200);
    expect(res.json().feedback).toEqual({ feeling: 4, rpe: 7, note: 'Jambes lourdes', sync: 'sent', source: 'app' });
    expect(state.puts).toEqual([{ activityId: 'a1', patch: { feel: 2, icu_rpe: 7 } }]);

    // Seule la note change : rien n'est renvoyé.
    expect((await put('a1', { feeling: 4, rpe: 7, note: 'Finalement ça allait' })).json().feedback.sync).toBe('sent');
    expect(state.puts).toHaveLength(1);

    // L'effort change : nouvel envoi.
    await put('a1', { feeling: 4, rpe: 8 });
    expect(state.puts.at(-1)).toEqual({ activityId: 'a1', patch: { feel: 2, icu_rpe: 8 } });
    const saved = await rows('activity_feedback');
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ user_id: USER_B, activity_id: 'a1', feeling: 4, rpe: 8, note: null, sent_feeling: 4, sent_rpe: 8, sync_error: null });
  });

  it('sans le droit d’écrire : enregistré quand même, en attente de reconnexion, envoyé à la reconnexion', async () => {
    await grant('ACTIVITY:READ,CALENDAR:WRITE');
    const res = await put('a1', { feeling: 2 });
    expect(res.statusCode).toBe(200);
    expect(res.json().feedback.sync).toBe('reconnect');
    expect(state.puts).toHaveLength(0);

    await grant('ACTIVITY:WRITE,CALENDAR:WRITE');
    const log = app.log;
    expect(await sendPendingFeedback({ id: USER_B, athleteId: 'iB' }, log)).toBe(1);
    // Effort non saisi : pas envoyé (celui de la montre, s'il existe, reste).
    expect(state.puts).toEqual([{ activityId: 'a1', patch: { feel: 4 } }]);
    // Déjà envoyé : rien à refaire.
    expect(await sendPendingFeedback({ id: USER_B, athleteId: 'iB' }, log)).toBe(0);
  });

  it('Intervals.icu refuse : enregistré, marqué en échec, retenté au prochain enregistrement', async () => {
    state.putError = new ProviderError('Intervals.icu : erreur', 500, 'Intervals.icu');
    const res = await put('a1', { feeling: 3, rpe: 5 });
    expect(res.statusCode).toBe(200);
    expect(res.json().feedback.sync).toBe('failed');
    expect((await rows('activity_feedback'))[0]).toMatchObject({ feeling: 3, sync_error: 'provider', sent_at: null });

    state.putError = null;
    expect((await put('a1', { feeling: 3, rpe: 5 })).json().feedback.sync).toBe('sent');
    expect(state.puts).toHaveLength(1);
  });

  it('effacer un effort déjà envoyé l’efface aussi dans Intervals.icu', async () => {
    await put('a1', { feeling: 4, rpe: 7 });
    await put('a1', { feeling: 4 });
    expect(state.puts.at(-1)).toEqual({ activityId: 'a1', patch: { feel: 2, icu_rpe: null } });
  });

  it('scope inconnu (vide) : l’envoi est tenté', async () => {
    await grant('');
    expect((await put('a1', { feeling: 3 })).json().feedback.sync).toBe('sent');
    expect(state.puts).toHaveLength(1);
  });

  it('jeton refusé par Intervals.icu (403) : reconnexion demandée', async () => {
    state.putError = new ProviderError('Intervals.icu : interdit', 403, 'Intervals.icu');
    expect((await put('a1', { feeling: 3 })).json().feedback.sync).toBe('reconnect');
  });

  it('sortie Strava : enregistrée dans l’app seulement', async () => {
    expect((await put('s1', { feeling: 5 })).json().feedback.sync).toBe('unsupported');
    expect(state.puts).toHaveLength(0);
  });

  it('note seule : rien à envoyer', async () => {
    expect((await put('a1', { note: 'Vent de face' })).json().feedback).toMatchObject({ feeling: null, note: 'Vent de face', sync: 'none' });
    expect(state.puts).toHaveLength(0);
  });

  it("refuse la sortie d'un autre athlète (404), sans rien enregistrer", async () => {
    expect((await put('a2', { feeling: 3 })).statusCode).toBe(404);
    expect(await rows('activity_feedback')).toHaveLength(0);
    expect(state.puts).toHaveLength(0);
  });

  it.each([
    ['a1', { feeling: 0 }],
    ['a1', { feeling: 6 }],
    ['a1', { feeling: 3.5 }],
    ['a1', { rpe: 11 }],
    ['a1', {}],
    ['a1', { note: '   ' }],
    ['a%20b', { feeling: 3 }],
  ])('refuse %s %j', async (id, payload) => {
    expect((await put(id, payload)).statusCode).toBe(400);
  });

  it('exige une session', async () => {
    expect((await app.inject({ method: 'PUT', url: '/api/me/activities/a1/feedback', payload: { feeling: 3 } })).statusCode).toBe(401);
  });
});

describe('ressenti dans le détail de la sortie', () => {
  const detail = (token: 'token-a' | 'token-b') => app.inject({ method: 'GET', url: '/api/athletes/iB/activities/a1', headers: auth(token) });

  it("lu par l'athlète et par son coach", async () => {
    await linkCoachAthlete(USER_A, USER_B);
    await put('a1', { feeling: 4, rpe: 6, note: 'Bien' });
    expect((await detail('token-b')).json().feedback).toEqual({ feeling: 4, rpe: 6, note: 'Bien', sync: 'sent', source: 'app' });
    expect((await detail('token-a')).json().feedback).toMatchObject({ feeling: 4, note: 'Bien' });
  });

  it('repris de la sortie Intervals.icu quand rien n’est saisi dans l’app', async () => {
    state.feel = 2; // « Good » chez Intervals.icu
    expect((await detail('token-b')).json().feedback).toEqual({ feeling: 4, rpe: 6, note: null, sync: 'sent', source: 'intervals' });
    state.feel = null;
    expect((await detail('token-b')).json().feedback).toBeNull();
  });
});

describe('pastille de ressenti des listes', () => {
  it("ressenti de l'app, sinon celui saisi dans Intervals.icu ; jamais celui d'un autre athlète", async () => {
    await put('a1', { feeling: 2 });
    const list = [{ id: 'a1', feel: 1 }, { id: 'a3', feel: 2 }, { id: 'a4' }];
    expect((await withFeelings('iB', list)).map((a) => a.feeling)).toEqual([2, 4, null]);
    expect((await withFeelings('iA', [{ id: 'a1' }]))[0].feeling).toBeNull();
  });
});
