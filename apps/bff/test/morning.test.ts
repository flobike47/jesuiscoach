import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../src/db/index.js';
import { morningOf, morningReminderTargets, upsertMorning } from '../src/db/morningRepo.js';
import { setHealthConsent } from '../src/db/sharingRepo.js';
import { MORNING_REMINDER, parisHour, runMorningReminder } from '../src/jobs/morningReminder.js';
import type { Gate } from '../src/jobs/forme.js';
import { feelingLow, parseAnswers, type MorningCheckin } from '../src/lib/morning.js';
import { recommendationOf, type Recovery } from '../src/lib/readiness.js';
import { isoDay } from '../src/lib/summary.js';
import { USER_A, USER_B, auth, resetDb, rows, setupTestDb } from './helpers.js';

vi.mock('ioredis', async () => {
  const { default: RedisMock } = await import('ioredis-mock');
  return { Redis: RedisMock, default: RedisMock };
});

const answers = (over: Partial<MorningCheckin> = {}) => ({ soreness: 1, fatigue: 2, stress: 2, mood: 1, motivation: 1, ...over });

describe('feelingLow', () => {
  it.each([
    ['tout va bien', answers(), false],
    ['une seule réponse moyenne', answers({ fatigue: 3 }), false],
    ['deux réponses à 3 ou plus', answers({ soreness: 3, motivation: 3 }), true],
    ['jambes au pire', answers({ soreness: 4 }), true],
    ['fatigue au pire', answers({ fatigue: 4 }), true],
    ['stress au pire seul', answers({ stress: 4 }), false],
  ])('%s', (_name, m, expected) => {
    expect(feelingLow(m)).toBe(expected);
  });

  it('sans ressenti : jamais mauvais', () => {
    expect(feelingLow(null)).toBe(false);
  });
});

describe('parseAnswers', () => {
  it('accepte des réponses partielles', () => {
    expect(parseAnswers({ fatigue: 3 })).toEqual({ soreness: null, fatigue: 3, stress: null, mood: null, motivation: null });
  });

  it.each([
    [{}, 'au moins une réponse'],
    [{ fatigue: 0 }, 'fatigue entre 1 et 4'],
    [{ mood: 5 }, 'mood entre 1 et 4'],
    [{ stress: 2.5 }, 'stress entre 1 et 4'],
    [{ motivation: '2' }, 'motivation entre 1 et 4'],
  ])('refuse %j', (body, message) => {
    expect(parseAnswers(body)).toBe(message);
  });
});

describe('recommendationOf avec le ressenti', () => {
  const rec = (status: Recovery['status']) => ({ status }) as Recovery;
  const low = answers({ soreness: 3, fatigue: 3 });

  it('ressenti mauvais : baisse le conseil d’un cran', () => {
    expect(recommendationOf(rec('yellow'), 0, null, low)).toMatchObject({ level: 'easy', reason: 'recovery-yellow', feeling: true, downgraded: true });
    expect(recommendationOf(rec('green'), 0, null, low)).toMatchObject({ level: 'moderate', reason: 'recovery-green', downgraded: true });
  });

  it('jamais jusqu’au repos : un conseil facile le reste, le ressenti le confirme', () => {
    expect(recommendationOf(rec('red'), 0, null, low)).toMatchObject({ level: 'easy', feeling: true, downgraded: false });
  });

  it('bon ressenti : ne relève jamais le conseil', () => {
    expect(recommendationOf(rec('red'), 0, null, answers())).toMatchObject({ level: 'easy', feeling: false, downgraded: false });
  });

  it('sans mesure de récupération : s’applique à la Forme seule', () => {
    expect(recommendationOf(null, 3, null, low)).toMatchObject({ level: 'moderate', formOnly: true, downgraded: true });
  });
});

/* ---------- Base, route et rappel ---------- */

const TODAY = isoDay(new Date());
const C_USER = '33333333-3333-4333-8333-333333333333';
const morning = (over: Partial<MorningCheckin> = {}): MorningCheckin => ({ day: TODAY, ...answers(), note: null, ...over });

let app: FastifyInstance;
let db: Db;
beforeAll(async () => {
  db = await setupTestDb();
  const { buildServer } = await import('../src/server.js');
  app = await buildServer();
});
afterAll(() => app.close());
beforeEach(async () => {
  await resetDb();
  await db.query('insert into coach_athletes (coach_id, athlete_id) values ($1, $2)', [USER_A, USER_B]);
  await db.query(`insert into users (id, intervals_athlete_id, name) values ($1, 'iC', 'Hors équipe')`, [C_USER]);
});
const consent = (userId: string) => db.query('insert into data_sharing (user_id, health_consent_at) values ($1, now())', [userId]);
const post = (payload: unknown, token: 'token-a' | 'token-b' | null = 'token-b') =>
  app.inject({ method: 'POST', url: '/api/me/morning', headers: token ? auth(token) : {}, payload: payload as object });

describe('ressenti du matin en base', () => {
  it('sans accord santé : écriture refusée, rien enregistré', async () => {
    await expect(upsertMorning(USER_B, morning())).rejects.toMatchObject({ statusCode: 409 });
    expect(await rows('morning_checkins')).toHaveLength(0);
  });

  it('avec accord : enregistré, puis remplacé le même jour', async () => {
    await consent(USER_B);
    await upsertMorning(USER_B, morning({ fatigue: 2 }));
    await upsertMorning(USER_B, morning({ fatigue: 4, note: 'mal dormi' }));
    expect(await morningOf('iB', TODAY, TODAY)).toEqual([morning({ fatigue: 4, note: 'mal dormi' })]);
  });

  it('isolation : le ressenti de B ne sort pas pour un autre athlète', async () => {
    await consent(USER_B);
    await consent(C_USER);
    await upsertMorning(USER_B, morning());
    expect(await morningOf('iC', TODAY, TODAY)).toEqual([]);
  });

  it('retrait de l’accord : tous les ressentis de l’athlète sont effacés', async () => {
    await consent(USER_B);
    await consent(C_USER);
    await upsertMorning(USER_B, morning());
    await upsertMorning(C_USER, morning());
    await setHealthConsent(USER_B, false);
    expect(await rows<{ user_id: string }>('morning_checkins')).toEqual([expect.objectContaining({ user_id: C_USER })]);
  });

  it('la base refuse une valeur hors échelle', async () => {
    await consent(USER_B);
    await expect(db.query(`insert into morning_checkins (user_id, day, fatigue) values ($1, $2, 5)`, [USER_B, TODAY])).rejects.toThrow();
  });
});

describe('POST /api/me/morning', () => {
  it('401 sans session', async () => {
    expect((await post(answers(), null)).statusCode).toBe(401);
  });

  it('400 : jour invalide, aucune réponse ou valeur hors échelle', async () => {
    await consent(USER_B);
    expect((await post({ day: '2020-01-01', ...answers() })).statusCode).toBe(400);
    expect((await post({ day: TODAY })).statusCode).toBe(400);
    expect((await post({ day: TODAY, ...answers({ mood: 7 }) })).statusCode).toBe(400);
    expect(await rows('morning_checkins')).toHaveLength(0);
  });

  it('409 sans accord santé', async () => {
    expect((await post({ day: TODAY, ...answers() })).statusCode).toBe(409);
  });

  it('enregistre le ressenti de l’athlète connecté, pour lui seul', async () => {
    await consent(USER_B);
    const res = await post({ day: TODAY, ...answers({ fatigue: 3 }), note: '  jambes lourdes  ' });
    expect(res.statusCode).toBe(200);
    expect(res.json().morning).toEqual(morning({ fatigue: 3, note: 'jambes lourdes' }));
    expect(await rows<{ user_id: string }>('morning_checkins')).toEqual([expect.objectContaining({ user_id: USER_B })]);
  });
});

describe('rappel du matin', () => {
  const at = (iso: string) => new Date(iso);
  const subscribe = (userId: string) =>
    db.query(`insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, 'k', 'a')`, [userId, `https://web.push.apple.com/${userId}`]);
  const open: Gate = async () => true;

  it('heure de Paris, été comme hiver', () => {
    expect(parisHour(at('2026-12-21T07:00:00Z'))).toBe(8);
    expect(parisHour(at('2026-07-01T06:00:00Z'))).toBe(8);
  });

  it('cible : accord santé, appareil abonné, rien saisi ce jour-là', async () => {
    await consent(USER_B);
    await consent(C_USER);
    await subscribe(USER_B);
    await subscribe(C_USER);
    await subscribe(USER_A);
    await upsertMorning(C_USER, morning({ day: '2026-12-21' }));
    expect(await morningReminderTargets('2026-12-21')).toEqual([USER_B]);
  });

  it('hors de la fenêtre de 8 h à 11 h : rien', async () => {
    const notify = vi.fn(async () => undefined);
    const targets = vi.fn(async () => [USER_B]);
    expect(await runMorningReminder(notify, at('2026-12-21T06:30:00Z'), open, targets)).toBe(0);
    expect(await runMorningReminder(notify, at('2026-12-21T10:00:00Z'), open, targets)).toBe(0);
    expect(targets).not.toHaveBeenCalled();
  });

  it('dans la fenêtre : un rappel générique, sans donnée de santé', async () => {
    const notify = vi.fn(async () => undefined);
    expect(await runMorningReminder(notify, at('2026-12-21T07:10:00Z'), open, async () => [USER_B])).toBe(1);
    expect(notify).toHaveBeenCalledWith([USER_B], MORNING_REMINDER);
  });

  it('une seule fois par jour (créneau Redis)', async () => {
    const notify = vi.fn(async () => undefined);
    const { redisGate } = await import('../src/jobs/forme.js');
    const targets = async () => [USER_B];
    await runMorningReminder(notify, at('2026-12-21T07:10:00Z'), redisGate, targets);
    await runMorningReminder(notify, at('2026-12-21T07:20:00Z'), redisGate, targets);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
