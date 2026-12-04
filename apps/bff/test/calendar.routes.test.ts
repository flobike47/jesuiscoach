import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../src/db/index.js';
import { USER_A, USER_B, auth, resetDb, rows, setupTestDb } from './helpers.js';

vi.mock('ioredis', async () => {
  const { default: RedisMock } = await import('ioredis-mock');
  return { Redis: RedisMock, default: RedisMock };
});

/**
 * Intervals.icu factice : un tableau d'événements et d'activités, des appels
 * enregistrés et des pannes programmées. Aucun appel réseau.
 */
interface FakeEvent { id: string; category: string; type?: string; start_date_local: string; name?: string; description?: string }
const { icu } = vi.hoisted(() => ({
  icu: {
    events: [] as FakeEvent[],
    activities: [] as Array<Record<string, unknown>>,
    calls: [] as Array<[string, ...unknown[]]>,
    failNext: '' as '' | 'create' | 'update' | 'delete',
    nextId: 1000,
  },
}));
/** Notifications : push configuré, envois enregistrés (aucun appareil réel). */
const { pushes } = vi.hoisted(() => ({ pushes: [] as Array<{ userId: string; payload: { title: string; body: string } }> }));
vi.mock('../src/push.js', async (orig) => ({
  ...(await orig<typeof import('../src/push.js')>()),
  pushConfigured: true,
  sendToUser: async (userId: string, payload: { title: string; body: string }) => {
    pushes.push({ userId, payload });
    return { devices: 1, sent: 1, failures: [] };
  },
}));
const notFound = () => Object.assign(new Error('introuvable'), { status: 404 });
const outage = () => new Error('Intervals.icu indisponible');

vi.mock('../src/sources.js', async (orig) => ({
  ...(await orig<typeof import('../src/sources.js')>()),
  sourceFor: async () => ({
    events: async (_id: string, from: string, to: string) => icu.events.filter((e) => e.start_date_local.slice(0, 10) >= from && e.start_date_local.slice(0, 10) <= to),
    activities: async (_id: string, from: string, to: string) => icu.activities.filter((a) => String(a.start_date_local).slice(0, 10) >= from && String(a.start_date_local).slice(0, 10) <= to),
    createEvent: async (_id: string, ev: { category: string; date: string; name: string; description?: string; sport?: string }) => {
      icu.calls.push(['create', ev]);
      if (icu.failNext === 'create') {
        icu.failNext = '';
        throw outage();
      }
      const e: FakeEvent = { id: String(++icu.nextId), category: ev.category, type: ev.sport, start_date_local: `${ev.date}T00:00:00`, name: ev.name, description: ev.description };
      icu.events.push(e);
      return e;
    },
    updateEvent: async (_id: string, eventId: string, patch: Record<string, unknown>) => {
      icu.calls.push(['update', eventId, patch]);
      if (icu.failNext === 'update') {
        icu.failNext = '';
        throw outage();
      }
      const e = icu.events.find((x) => x.id === eventId);
      if (!e) throw notFound();
      if (patch.date) e.start_date_local = `${patch.date}T00:00:00`;
      if (patch.name) e.name = patch.name as string;
      if (patch.category) e.category = patch.category as string;
      if (patch.sport) e.type = patch.sport as string;
      return e;
    },
    deleteEvent: async (_id: string, eventId: string) => {
      icu.calls.push(['delete', eventId]);
      if (icu.failNext === 'delete') {
        icu.failNext = '';
        throw outage();
      }
      const idx = icu.events.findIndex((x) => x.id === eventId);
      if (idx < 0) throw notFound();
      icu.events.splice(idx, 1);
    },
  }),
}));

const ATHLETE_B = 'iB';
const C_USER = '33333333-3333-4333-8333-333333333333';
const C_ATHLETE = 'iC';

let app: FastifyInstance;
let db: Db;
let redis: { flushall: () => Promise<unknown> };

beforeAll(async () => {
  db = await setupTestDb();
  const { buildServer } = await import('../src/server.js');
  ({ redis } = (await import('../src/cache.js')) as never);
  app = await buildServer();
});
afterAll(() => app.close());

beforeEach(async () => {
  await redis.flushall();
  await resetDb();
  icu.events.length = 0;
  icu.activities.length = 0;
  icu.calls.length = 0;
  icu.failNext = '';
  await db.query('insert into coach_athletes (coach_id, athlete_id) values ($1, $2)', [USER_A, USER_B]);
  await db.query(`insert into users (id, intervals_athlete_id, name) values ($1, $2, 'Hors équipe')`, [C_USER, C_ATHLETE]);
});

const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, token: 'token-a' | 'token-b' | null, payload?: unknown) =>
  app.inject({ method, url, headers: token ? auth(token) : {}, ...(payload !== undefined ? { payload: payload as object } : {}) });

const cal = (athlete = ATHLETE_B) => `/api/athletes/${athlete}/calendar`;
const eventsUrl = (athlete = ATHLETE_B) => `/api/athletes/${athlete}/events`;
const pause = () => new Promise((r) => setTimeout(r, 5));

/** Dates relatives à aujourd'hui (Paris) pour que les tests restent valables. */
const T = new Date().toISOString().slice(0, 10);
const FROM = '2000-01-01';
const TO = '2100-01-01';
const addDays = (n: number) => new Date(Date.parse(`${T}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe('calendrier : accès', () => {
  it('exige une session', async () => {
    expect((await call('GET', `${cal()}?from=${FROM}&to=${TO}`, null)).statusCode).toBe(401);
  });

  it('répond 404 pour un athlète hors équipe, et valide la période', async () => {
    expect((await call('GET', `${cal(C_ATHLETE)}?from=${T}&to=${addDays(3)}`, 'token-a')).statusCode).toBe(404);
    expect((await call('POST', eventsUrl(C_ATHLETE), 'token-a', { kind: 'note', date: T, name: 'x' })).statusCode).toBe(404);
    expect((await call('GET', `${cal()}?from=${FROM}&to=${addDays(200)}`, 'token-b')).statusCode).toBe(400);
  });
});

describe('calendrier : écriture recopiée vers Intervals.icu', () => {
  it('crée une séance : ligne en base, événement chez Intervals.icu, identifiant partagé', async () => {
    const res = await call('POST', eventsUrl(), 'token-a', { kind: 'workout', date: addDays(3), name: 'Seuil', sport: 'Ride', description: '- 3x10m 95%' });
    expect(res.statusCode).toBe(201);
    const { event } = res.json();
    expect(event).toMatchObject({ id: '1001', appId: expect.any(String), category: 'WORKOUT', origin: 'app', syncStatus: 'synced' });
    expect(icu.calls[0]).toEqual(['create', expect.objectContaining({ category: 'WORKOUT', date: addDays(3), name: 'Seuil', sport: 'Ride' })]);
    expect(await rows('calendar_events')).toEqual([expect.objectContaining({ intervals_id: '1001', sync_status: 'synced', created_by: 'coach' })]);
  });

  it('crée une compétition A avec la catégorie RACE_A', async () => {
    const res = await call('POST', eventsUrl(), 'token-b', { kind: 'race', date: addDays(40), name: 'Marmotte', racePriority: 'A', raceDistanceM: 175000 });
    expect(res.statusCode).toBe(201);
    expect(res.json().event).toMatchObject({ category: 'RACE_A', racePriority: 'A', raceDistanceM: 175000 });
    expect(icu.calls[0][1]).toMatchObject({ category: 'RACE_A' });
  });

  it("garde la séance en erreur si Intervals.icu est en panne, puis la renvoie", async () => {
    icu.failNext = 'create';
    const res = await call('POST', eventsUrl(), 'token-a', { kind: 'workout', date: addDays(2), name: 'Footing', sport: 'Run' });
    expect(res.statusCode).toBe(201);
    // Une erreur inattendue ne fuit pas son détail : message générique.
    expect(res.json().event).toMatchObject({ syncStatus: 'error', syncError: 'Envoi à Intervals.icu impossible' });
    const appId = res.json().event.appId;

    const resync = await call('POST', `${eventsUrl()}/${appId}/resync`, 'token-a');
    expect(resync.statusCode).toBe(200);
    expect(resync.json().event).toMatchObject({ syncStatus: 'synced', id: expect.any(String) });
    expect(icu.events).toHaveLength(1);
  });

  it('modifie seulement les champs changés chez Intervals.icu', async () => {
    const { event } = (await call('POST', eventsUrl(), 'token-a', { kind: 'workout', date: addDays(2), name: 'Sortie', sport: 'Ride', description: 'a' })).json();
    icu.calls.length = 0;
    const res = await call('PUT', `${eventsUrl()}/${event.id}`, 'token-a', { name: 'Sortie longue' });
    expect(res.statusCode).toBe(200);
    expect(res.json().event).toMatchObject({ name: 'Sortie longue', syncStatus: 'synced' });
    expect(icu.calls).toEqual([['update', event.id, { name: 'Sortie longue' }]]);
  });

  it('déplace une séance (PUT { date }) et ne touche qu’à la date', async () => {
    const { event } = (await call('POST', eventsUrl(), 'token-a', { kind: 'workout', date: addDays(2), name: 'Sortie', sport: 'Ride' })).json();
    icu.calls.length = 0;
    const res = await call('PUT', `${eventsUrl()}/${event.id}`, 'token-a', { date: addDays(5) });
    expect(res.json().event.start_date_local).toBe(`${addDays(5)}T00:00:00`);
    expect(icu.calls).toEqual([['update', event.id, { date: addDays(5) }]]);
  });

  it("supprime chez Intervals.icu puis en base, même si Intervals.icu répond 404", async () => {
    const { event } = (await call('POST', eventsUrl(), 'token-a', { kind: 'note', date: addDays(1), name: 'Repos' })).json();
    icu.events.length = 0; // déjà supprimée là-bas
    const res = await call('DELETE', `${eventsUrl()}/${event.id}`, 'token-a');
    expect(res.json()).toEqual({ ok: true });
    expect(await rows('calendar_events')).toEqual([]);
  });

  it("garde la ligne en erreur si Intervals.icu refuse la suppression", async () => {
    const { event } = (await call('POST', eventsUrl(), 'token-a', { kind: 'note', date: addDays(1), name: 'Repos' })).json();
    icu.failNext = 'delete';
    const res = await call('DELETE', `${eventsUrl()}/${event.id}`, 'token-a');
    expect(res.json()).toMatchObject({ ok: false, syncStatus: 'error' });
    expect(await rows('calendar_events')).toHaveLength(1);
  });
});

describe('calendrier : repos prescrit par le coach', () => {
  it("crée un repos : ligne « rest » en base, NOTE « Repos » chez Intervals.icu", async () => {
    const res = await call('POST', eventsUrl(), 'token-a', { kind: 'rest', date: addDays(2), description: 'Récupération complète' });
    expect(res.statusCode).toBe(201);
    expect(res.json().event).toMatchObject({ kind: 'rest', category: 'NOTE', name: 'Repos', syncStatus: 'synced' });
    expect(icu.calls).toEqual([['create', { category: 'NOTE', date: addDays(2), name: 'Repos', description: 'Récupération complète' }]]);
    expect(await rows('calendar_events')).toEqual([expect.objectContaining({ kind: 'rest', sport: null, created_by: 'coach' })]);
  });

  it("reste un repos à la relecture (pas réimporté comme une note)", async () => {
    await call('POST', eventsUrl(), 'token-a', { kind: 'rest', date: addDays(2) });
    await pause();
    const { events } = (await call('GET', `${cal()}?from=${addDays(0)}&to=${addDays(5)}`, 'token-b')).json();
    expect(events).toEqual([expect.objectContaining({ kind: 'rest', category: 'NOTE', origin: 'app' })]);
  });

  it("refuse qu'un athlète se prescrive un repos (403, rien chez Intervals.icu)", async () => {
    const res = await call('POST', eventsUrl(), 'token-b', { kind: 'rest', date: addDays(2) });
    expect(res.statusCode).toBe(403);
    expect(icu.calls).toEqual([]);
    expect(await rows('calendar_events')).toEqual([]);
  });
});

describe('calendrier : import et réconciliation à la lecture', () => {
  it('importe un événement créé directement dans Intervals.icu, une seule fois', async () => {
    icu.events.push({ id: '555', category: 'WORKOUT', type: 'Run', start_date_local: `${addDays(4)}T00:00:00`, name: 'Fractionné Intervals' });
    const first = (await call('GET', `${cal()}?from=${addDays(0)}&to=${addDays(10)}`, 'token-b')).json();
    const imported = first.events.find((e: { id: string }) => e.id === '555');
    expect(imported).toMatchObject({ origin: 'intervals', category: 'WORKOUT', syncStatus: 'synced', name: 'Fractionné Intervals' });
    await pause();
    const second = (await call('GET', `${cal()}?from=${addDays(0)}&to=${addDays(10)}`, 'token-b')).json();
    expect(second.events.filter((e: { id: string }) => e.id === '555')).toHaveLength(1);
    expect(await rows('calendar_events')).toHaveLength(1);
  });

  it('retire une ligne importée supprimée chez Intervals.icu, et signale une ligne de l’app supprimée là-bas', async () => {
    icu.events.push({ id: '556', category: 'NOTE', start_date_local: `${addDays(4)}T00:00:00`, name: 'Note importée' });
    await call('GET', `${cal()}?from=${addDays(0)}&to=${addDays(10)}`, 'token-b');
    const { event } = (await call('POST', eventsUrl(), 'token-b', { kind: 'workout', date: addDays(6), name: 'Vélo', sport: 'Ride' })).json();

    icu.events.length = 0; // supprimées chez Intervals.icu
    await pause();
    const res = (await call('GET', `${cal()}?from=${addDays(0)}&to=${addDays(10)}`, 'token-b')).json();
    // La note importée a disparu ; la séance de l'app reste, en erreur.
    expect(res.events).toEqual([expect.objectContaining({ appId: event.appId, syncStatus: 'error' })]);
    expect(await rows('calendar_events')).toEqual([expect.objectContaining({ id: event.appId, sync_status: 'error', sync_error: 'Supprimée dans Intervals.icu' })]);

    // « Renvoyer » recrée l'événement chez Intervals.icu.
    const resync = (await call('POST', `${eventsUrl()}/${event.appId}/resync`, 'token-b')).json();
    expect(resync.event).toMatchObject({ syncStatus: 'synced' });
    expect(icu.events.map((e) => e.name)).toEqual(['Vélo']);
  });

  it('laisse passer les événements d’autres catégories (HOLIDAY) sans les importer', async () => {
    icu.events.push({ id: '557', category: 'HOLIDAY', start_date_local: `${addDays(4)}T00:00:00`, name: 'Vacances' });
    const res = (await call('GET', `${cal()}?from=${addDays(0)}&to=${addDays(10)}`, 'token-b')).json();
    expect(res.events).toEqual([expect.objectContaining({ id: '557', category: 'HOLIDAY' })]);
    expect(await rows('calendar_events')).toEqual([]);
  });

  it('indique les séances faites (appariement inchangé)', async () => {
    icu.events.push({ id: '600', category: 'WORKOUT', type: 'Ride', start_date_local: `${addDays(-1)}T00:00:00`, name: 'Hier' });
    icu.activities.push({ id: 'a1', start_date_local: `${addDays(-1)}T08:00:00`, type: 'Ride', paired_event_id: 600 });
    const res = (await call('GET', `${cal()}?from=${addDays(-3)}&to=${addDays(3)}`, 'token-b')).json();
    expect(res.doneEventIds).toEqual(['600']);
    // La séance faite pointe vers la sortie qui la réalise (lien depuis le calendrier).
    expect(res.activityByEvent).toEqual({ '600': 'a1' });
  });
});

describe('vue « Aujourd’hui » du coach', () => {
  it('donne le statut de chaque athlète de l’équipe', async () => {
    icu.events.push({ id: '700', category: 'WORKOUT', type: 'Ride', start_date_local: `${T}T00:00:00`, name: 'Prévue' });
    icu.activities.push({ id: 'b1', start_date_local: `${T}T09:00:00`, type: 'Ride', name: 'Sortie', moving_time: 3600, icu_training_load: 80, paired_event_id: 700 });
    const res = await call('GET', `/api/team/today?date=${T}`, 'token-a');
    expect(res.statusCode).toBe(200);
    const b = res.json().athletes.find((a: { id: string }) => a.id === ATHLETE_B);
    expect(b).toMatchObject({ name: 'Athlète B', status: 'done' });
    expect(b.done).toEqual([{ id: 'b1', name: 'Sortie', type: 'Ride', moving_time: 3600, icu_training_load: 80 }]);
    expect(res.json().athletes.map((a: { id: string }) => a.id)).not.toContain(C_ATHLETE);
  });

  it('marque une séance passée non faite comme manquée, et une sortie sans plan comme extra', async () => {
    icu.events.push({ id: '701', category: 'WORKOUT', type: 'Run', start_date_local: `${addDays(-2)}T00:00:00`, name: 'Oubliée' });
    icu.activities.push({ id: 'c1', start_date_local: `${addDays(-3)}T08:00:00`, type: 'Ride' });
    const missed = (await call('GET', `/api/team/today?date=${addDays(-2)}`, 'token-a')).json().athletes[0];
    expect(missed.status).toBe('missed');
    const extra = (await call('GET', `/api/team/today?date=${addDays(-3)}`, 'token-a')).json().athletes[0];
    expect(extra.status).toBe('extra');
    const rest = (await call('GET', `/api/team/today?date=${addDays(-5)}`, 'token-a')).json().athletes[0];
    expect(rest.status).toBe('rest');
  });

  it('refuse un athlète, et valide la date', async () => {
    expect((await call('GET', `/api/team/today?date=${T}`, 'token-b')).statusCode).toBe(403);
    expect((await call('GET', '/api/team/today?date=demain', 'token-a')).statusCode).toBe(400);
  });
});

describe('objectifs et compétitions', () => {
  const GOAL = { title: 'FTP à 280 W', metric: 'ftp', targetValue: 280, dueDay: addDays(90) };

  it('crée, modifie et supprime un objectif', async () => {
    const created = await call('POST', `/api/athletes/${ATHLETE_B}/goals`, 'token-a', GOAL);
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    const put = await call('PUT', `/api/athletes/${ATHLETE_B}/goals/${id}`, 'token-a', { achievedOn: T });
    expect(put.json()).toMatchObject({ title: 'FTP à 280 W', targetValue: 280, achievedOn: T });
    const list = (await call('GET', `/api/athletes/${ATHLETE_B}/goals`, 'token-b')).json();
    expect(list.goals).toEqual([expect.objectContaining({ id, achievedOn: T, createdBy: 'coach' })]);
    expect((await call('DELETE', `/api/athletes/${ATHLETE_B}/goals/${id}`, 'token-a')).statusCode).toBe(200);
    expect((await call('GET', `/api/athletes/${ATHLETE_B}/goals`, 'token-b')).json().goals).toEqual([]);
  });

  it('liste les prochaines compétitions et lie un objectif à une compétition', async () => {
    const race = (await call('POST', eventsUrl(), 'token-a', { kind: 'race', date: addDays(42), name: 'Grand Fond', racePriority: 'A' })).json().event;
    const list = (await call('GET', `/api/athletes/${ATHLETE_B}/goals`, 'token-a')).json();
    expect(list.races).toEqual([expect.objectContaining({ id: race.appId, name: 'Grand Fond', racePriority: 'A' })]);
    const linked = await call('POST', `/api/athletes/${ATHLETE_B}/goals`, 'token-a', { ...GOAL, raceId: race.appId });
    expect(linked.statusCode).toBe(201);
    const unknown = await call('POST', `/api/athletes/${ATHLETE_B}/goals`, 'token-a', { ...GOAL, raceId: '44444444-4444-4444-8444-444444444444' });
    expect(unknown.statusCode).toBe(400);
  });

  it('isole les objectifs : un id d’un autre athlète donne 404', async () => {
    const goal = (await call('POST', `/api/athletes/${ATHLETE_B}/goals`, 'token-a', GOAL)).json();
    expect((await call('PUT', `/api/athletes/iA/goals/${goal.id}`, 'token-a', { note: 'x' })).statusCode).toBe(404);
    expect((await call('DELETE', `/api/athletes/iA/goals/${goal.id}`, 'token-a')).statusCode).toBe(404);
    expect((await call('GET', `/api/athletes/${C_ATHLETE}/goals`, 'token-a')).statusCode).toBe(404);
  });
});

describe('calendrier : renfo, débriefing et heure (retours testeurs)', () => {
  it('crée une séance de renfo avec heure, durée et effort visé', async () => {
    const res = await call('POST', eventsUrl(), 'token-a', {
      kind: 'workout',
      sport: 'Strength',
      date: addDays(1),
      startTime: '18:30',
      durationSec: 2700,
      targetRpe: 6,
      name: 'Renfo gainage',
      description: '- Squat gobelet × 12',
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().event).toMatchObject({ category: 'WORKOUT', type: 'Strength', start_date_local: `${addDays(1)}T18:30:00`, startTime: '18:30', durationSec: 2700, targetRpe: 6, syncStatus: 'synced' });
    expect(icu.calls).toEqual([['create', { category: 'WORKOUT', date: addDays(1), time: '18:30', name: 'Renfo gainage', description: '- Squat gobelet × 12', sport: 'Strength' }]]);
    expect(await rows('calendar_events')).toEqual([expect.objectContaining({ sport: 'Strength', duration_sec: 2700, target_rpe: 6 })]);
  });

  it('crée un débriefing (NOTE chez Intervals.icu, sans sport ni durée), y compris par l’athlète', async () => {
    const res = await call('POST', eventsUrl(), 'token-b', { kind: 'meeting', sport: 'Ride', date: addDays(2), startTime: '19:00', durationSec: 600, name: 'Bilan du bloc' });
    expect(res.statusCode).toBe(201);
    expect(res.json().event).toMatchObject({ kind: 'meeting', category: 'NOTE', startTime: '19:00', durationSec: null });
    expect(res.json().event.type).toBeUndefined();
    expect(icu.calls[0]).toEqual(['create', { category: 'NOTE', date: addDays(2), time: '19:00', name: 'Bilan du bloc' }]);
  });

  it('refuse une heure ou une durée invalide', async () => {
    expect((await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Strength', date: addDays(1), startTime: '24:00', name: 'x' })).statusCode).toBe(400);
    expect((await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Strength', date: addDays(1), durationSec: 30, name: 'x' })).statusCode).toBe(400);
    expect((await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Yoga', date: addDays(1), name: 'x' })).statusCode).toBe(400);
  });

  it('range les séances d’un jour par heure (sans heure en premier)', async () => {
    for (const [name, startTime] of [['Soir', '18:30'], ['Sans heure', null], ['Matin', '07:00']] as const) {
      await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Ride', date: addDays(3), name, startTime });
    }
    const res = await call('GET', `${cal()}?from=${addDays(3)}&to=${addDays(3)}`, 'token-a');
    expect(res.json().events.map((e: { name: string }) => e.name)).toEqual(['Sans heure', 'Matin', 'Soir']);
  });

  it('change l’heure seule : Intervals.icu reçoit la date et l’heure', async () => {
    const created = (await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Run', date: addDays(4), name: 'Footing' })).json().event;
    icu.calls.length = 0;
    const res = await call('PUT', `${eventsUrl()}/${created.id}`, 'token-a', { startTime: '07:15' });
    expect(res.json().event.start_date_local).toBe(`${addDays(4)}T07:15:00`);
    expect(icu.calls).toEqual([['update', created.id, { date: addDays(4), time: '07:15' }]]);
  });

  it('importe une séance de musculation créée chez Intervals.icu et permet de la renommer', async () => {
    icu.events.push({ id: '777', category: 'WORKOUT', type: 'WeightTraining', start_date_local: `${addDays(5)}T18:00:00`, name: 'Muscu' });
    const read = await call('GET', `${cal()}?from=${addDays(5)}&to=${addDays(5)}`, 'token-a');
    expect(read.json().events[0]).toMatchObject({ id: '777', type: 'Strength', startTime: '18:00', origin: 'intervals' });
    // Avant : « sport requis pour une séance » (400), le type n'étant pas reconnu.
    const res = await call('PUT', `${eventsUrl()}/777`, 'token-a', { name: 'Renfo haut du corps' });
    expect(res.statusCode).toBe(200);
    expect(res.json().event).toMatchObject({ name: 'Renfo haut du corps', type: 'Strength', syncStatus: 'synced' });
  });
});

describe('calendrier : séances importées avant les nouveaux types', () => {
  it('renomme une séance restée sans sport, sans lui inventer de type chez Intervals.icu', async () => {
    icu.events.push({ id: '888', category: 'WORKOUT', type: 'WeightTraining', start_date_local: `${addDays(6)}T00:00:00`, name: 'Muscu' });
    await db.query(
      `insert into calendar_events (user_id, kind, sport, day, name, origin, intervals_id, sync_status, created_by)
       values ($1, 'workout', null, $2, 'Muscu', 'intervals', '888', 'synced', 'intervals')`,
      [USER_B, addDays(6)],
    );
    const res = await call('PUT', `${eventsUrl()}/888`, 'token-a', { name: 'Renfo' });
    expect(res.statusCode).toBe(200);
    expect(icu.calls).toEqual([['update', '888', { name: 'Renfo' }]]);
    // Effacer le sport d'une séance qui en a un reste refusé.
    const ride = (await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Ride', date: addDays(6), name: 'Endu' })).json().event;
    expect((await call('PUT', `${eventsUrl()}/${ride.id}`, 'token-a', { sport: null })).statusCode).toBe(400);
  });
});

describe('envoi groupé : remplacer une séance (attribution intelligente)', () => {
  const send = (replaces: Record<string, string>, date = addDays(2)) =>
    call('POST', '/api/workouts', 'token-a', { athleteIds: [ATHLETE_B], date, name: 'Seuil 2×20', description: '- 20m 95%', sport: 'Ride', replaces });

  it('supprime la séance remplacée une fois la nouvelle enregistrée', async () => {
    const old = (await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Ride', date: addDays(2), name: 'Récup' })).json().event;
    const res = await send({ [ATHLETE_B]: old.id });
    expect(res.statusCode).toBe(200);
    expect(res.json().results[0]).toMatchObject({ ok: true, replaced: true });
    expect((await rows('calendar_events')).map((r) => r.name)).toEqual(['Seuil 2×20']);
    // Création avant suppression : jamais d'athlète sans séance si la création échoue.
    expect(icu.calls.map((c) => c[0])).toEqual(['create', 'create', 'delete']);
  });

  it('ne supprime rien si la séance n’est pas ce jour-là, n’est pas une séance, ou n’existe pas chez cet athlète', async () => {
    const otherDay = (await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Ride', date: addDays(3), name: 'Endu' })).json().event;
    const race = (await call('POST', eventsUrl(), 'token-a', { kind: 'race', racePriority: 'C', date: addDays(2), name: 'Course' })).json().event;
    expect((await send({ [ATHLETE_B]: otherDay.id })).json().results[0]).toMatchObject({ ok: true, replaced: false });
    expect((await send({ [ATHLETE_B]: race.id })).json().results[0]).toMatchObject({ ok: true, replaced: false });
    expect((await send({ [ATHLETE_B]: '99999' })).json().results[0]).toMatchObject({ ok: true, replaced: false });
    expect((await rows('calendar_events')).map((r) => r.name).sort()).toEqual(['Course', 'Endu', 'Seuil 2×20', 'Seuil 2×20', 'Seuil 2×20']);
    expect(icu.calls.some((c) => c[0] === 'delete')).toBe(false);
  });

  it('refuse un remplacement mal formé', async () => {
    expect((await send({ [ATHLETE_B]: '../x' })).statusCode).toBe(400);
  });
});

describe('/team/today : plusieurs séances dans la journée', () => {
  it('indique pour chaque séance si elle est faite', async () => {
    const morning = (await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Ride', date: T, startTime: '07:00', name: 'Matin' })).json().event;
    await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Strength', date: T, startTime: '18:30', name: 'Renfo' });
    icu.activities.push({ id: 'a1', type: 'Ride', start_date_local: `${T}T07:05:00`, paired_event_id: morning.id, moving_time: 3600 });
    const res = await call('GET', `/api/team/today?date=${T}`, 'token-a');
    expect(res.statusCode).toBe(200);
    const b = res.json().athletes.find((a: { id: string }) => a.id === ATHLETE_B);
    expect(b.planned.map((e: { name: string; done: boolean }) => [e.name, e.done])).toEqual([
      ['Matin', true],
      ['Renfo', false],
    ]);
  });
});

describe('séances récurrentes : série enregistrée (retours testeurs)', () => {
  const seriesUrl = (athlete = ATHLETE_B) => `/api/athletes/${athlete}/series`;
  /** Lundi de la semaine prochaine : les 4 occurrences (lu, je × 2 semaines) sont toutes à venir. */
  const monday = (() => {
    const wd = (new Date(`${T}T12:00:00Z`).getUTCDay() + 6) % 7;
    return addDays(7 - wd);
  })();
  const at = (n: number) => new Date(Date.parse(`${monday}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const body = { kind: 'workout', sport: 'Ride', name: 'Sweet spot', description: '- 12m 90%', startTime: '07:30', weekdays: [0, 3], startDay: monday, weeks: 2 };
  const dayOf = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));
  const seriesRows = async () => (await rows('calendar_events')).filter((r) => r.series_id != null).sort((a, b) => dayOf(a.day).localeCompare(dayOf(b.day)));

  it('crée la série et ses occurrences (une écriture Intervals.icu chacune)', async () => {
    const res = await call('POST', seriesUrl(), 'token-a', body);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ created: 4, skipped: [], errors: [], series: { weekdays: [0, 3], startDay: monday, endDay: at(13) } });
    const occ = await seriesRows();
    expect(occ).toHaveLength(4);
    expect(new Set(occ.map((r) => r.series_id)).size).toBe(1);
    expect(icu.calls.filter((c) => c[0] === 'create')).toHaveLength(4);
    const read = await call('GET', `${cal()}?from=${at(0)}&to=${at(13)}`, 'token-a');
    expect(read.json().events.every((e: { seriesId: string | null }) => e.seriesId === res.json().series.id)).toBe(true);
    expect((await call('GET', seriesUrl(), 'token-a')).json().series).toEqual([expect.objectContaining({ name: 'Sweet spot', remaining: 4 })]);
  });

  it('saute un jour de repos prescrit et le dit', async () => {
    await call('POST', eventsUrl(), 'token-a', { kind: 'rest', date: at(3) });
    const res = await call('POST', seriesUrl(), 'token-a', body);
    expect(res.json()).toMatchObject({ created: 3, skipped: [{ day: at(3), reason: 'repos prescrit' }] });
  });

  it('refuse trop de semaines ou d’occurrences, et un athlète hors équipe', async () => {
    expect((await call('POST', seriesUrl(), 'token-a', { ...body, weeks: 13 })).statusCode).toBe(400);
    expect((await call('POST', seriesUrl(), 'token-a', { ...body, weekdays: [0, 1, 2, 3, 4, 5, 6], weeks: 12 })).statusCode).toBe(400);
    expect((await call('POST', seriesUrl(C_ATHLETE), 'token-a', body)).statusCode).toBe(404);
    expect((await call('POST', seriesUrl(), null, body)).statusCode).toBe(401);
  });

  it('« celle-ci et les suivantes » ne touche pas une occurrence modifiée seule (détachée)', async () => {
    const { series } = (await call('POST', seriesUrl(), 'token-a', body)).json();
    const occ = await seriesRows();
    // Modifier une seule occurrence la détache.
    await call('PUT', `${eventsUrl()}/${occ[1].id}`, 'token-a', { name: 'Seuil (exception)' });
    expect((await seriesRows())[1].series_detached).toBe(true);
    icu.calls.length = 0;
    const res = await call('PUT', `${seriesUrl()}/${series.id}?from=${at(0)}`, 'token-a', { name: 'Sweet spot 3×15', startTime: '18:00' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ updated: 3, series: { name: 'Sweet spot 3×15', startTime: '18:00' } });
    expect((await seriesRows()).map((r) => r.name)).toEqual(['Sweet spot 3×15', 'Seuil (exception)', 'Sweet spot 3×15', 'Sweet spot 3×15']);
    expect(icu.calls.filter((c) => c[0] === 'update')).toHaveLength(3);
    // Une occurrence modifiée par la série reste attachée.
    expect((await seriesRows()).filter((r) => r.series_detached)).toHaveLength(1);
  });

  it('arrête la série : supprime les occurrences à partir du jour choisi (détachées comprises)', async () => {
    const { series } = (await call('POST', seriesUrl(), 'token-a', body)).json();
    const occ = await seriesRows();
    await call('PUT', `${eventsUrl()}/${occ[2].id}`, 'token-a', { name: 'Exception' });
    const res = await call('DELETE', `${seriesUrl()}/${series.id}?from=${at(3)}`, 'token-a');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ removed: 3, series: { endDay: at(2) } });
    expect((await seriesRows()).map((r) => dayOf(r.day))).toEqual([at(0)]);
    expect((await call('GET', seriesUrl(), 'token-a')).json().series).toEqual([]);
  });

  it('ne trouve pas la série d’un autre athlète (404) et valide les ids', async () => {
    const { series } = (await call('POST', seriesUrl(), 'token-a', body)).json();
    await db.query(`insert into coach_athletes (coach_id, athlete_id) values ($1, $2)`, [USER_A, C_USER]);
    expect((await call('DELETE', `${seriesUrl(C_ATHLETE)}/${series.id}`, 'token-a')).statusCode).toBe(404);
    expect((await call('PUT', `${seriesUrl()}/pas-un-uuid`, 'token-a', { name: 'x' })).statusCode).toBe(400);
    expect((await call('PUT', `${seriesUrl()}/${series.id}`, 'token-a', { date: at(1) })).statusCode).toBe(400);
  });
});

describe('droits de l’athlète sur les séances de son coach', () => {
  it('reporte une séance du coach, mais ne peut ni la modifier ni la supprimer ; ses propres ajouts restent à lui', async () => {
    const coach = (await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Ride', date: addDays(1), name: 'Seuil' })).json().event;
    expect((await call('PUT', `${eventsUrl()}/${coach.id}`, 'token-b', { date: addDays(2) })).statusCode).toBe(200);
    expect((await call('PUT', `${eventsUrl()}/${coach.id}`, 'token-b', { name: 'Balade' })).statusCode).toBe(403);
    expect((await call('PUT', `${eventsUrl()}/${coach.id}`, 'token-b', { date: addDays(3), description: '- 1h 60%' })).statusCode).toBe(403);
    expect((await call('DELETE', `${eventsUrl()}/${coach.id}`, 'token-b')).statusCode).toBe(403);
    expect((await call('GET', `${cal()}?from=${addDays(2)}&to=${addDays(2)}`, 'token-b')).json().events[0]).toMatchObject({ name: 'Seuil', createdBy: 'coach' });

    const mine = (await call('POST', eventsUrl(), 'token-b', { kind: 'workout', sport: 'Run', date: addDays(1), name: 'Footing' })).json().event;
    expect((await call('PUT', `${eventsUrl()}/${mine.id}`, 'token-b', { name: 'Footing souple' })).statusCode).toBe(200);
    expect((await call('DELETE', `${eventsUrl()}/${mine.id}`, 'token-b')).statusCode).toBe(200);
    // Le coach garde tous les droits.
    expect((await call('DELETE', `${eventsUrl()}/${coach.id}`, 'token-a')).statusCode).toBe(200);
  });

  it('ne laisse pas l’athlète modifier ni arrêter une série de son coach', async () => {
    const wd = (new Date(`${T}T12:00:00Z`).getUTCDay() + 6) % 7;
    const { series } = (
      await call('POST', `/api/athletes/${ATHLETE_B}/series`, 'token-a', { kind: 'workout', sport: 'Ride', name: 'SST', weekdays: [(wd + 1) % 7], startDay: addDays(1), weeks: 1 })
    ).json();
    expect((await call('PUT', `/api/athletes/${ATHLETE_B}/series/${series.id}`, 'token-b', { name: 'x' })).statusCode).toBe(403);
    expect((await call('DELETE', `/api/athletes/${ATHLETE_B}/series/${series.id}`, 'token-b')).statusCode).toBe(403);
  });
});

describe('repos sur une période (coach)', () => {
  const restUrl = `/api/athletes/${ATHLETE_B}/rest-range`;

  it('prescrit un repos par jour et, avec replace, retire les séances prévues', async () => {
    await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Ride', date: addDays(2), name: 'Seuil' });
    await call('POST', eventsUrl(), 'token-a', { kind: 'rest', date: addDays(3) });
    const res = await call('POST', restUrl, 'token-a', { from: addDays(1), to: addDays(4), reason: 'Coupure', replace: true });
    expect(res.statusCode).toBe(200);
    // 4 jours, dont un déjà en repos : 3 repos créés ; la séance du jour 2 retirée.
    expect(res.json()).toEqual({ created: 3, removed: 1, errors: [], notified: false });
    const evs = (await call('GET', `${cal()}?from=${addDays(1)}&to=${addDays(4)}`, 'token-a')).json().events;
    expect(evs.map((e: { kind: string }) => e.kind)).toEqual(['rest', 'rest', 'rest', 'rest']);
  });

  it('sans replace, laisse les séances prévues à côté du repos', async () => {
    await call('POST', eventsUrl(), 'token-a', { kind: 'workout', sport: 'Ride', date: addDays(2), name: 'Seuil' });
    expect((await call('POST', restUrl, 'token-a', { from: addDays(2), to: addDays(2) })).json()).toEqual({ created: 1, removed: 0, errors: [], notified: false });
    expect((await rows('calendar_events')).map((r) => r.kind).sort()).toEqual(['rest', 'workout']);
  });

  it('« Prévenir » : une notification avec les dates, jamais le motif ; rien sans notify', async () => {
    pushes.length = 0;
    await call('POST', restUrl, 'token-a', { from: addDays(1), to: addDays(1), reason: 'Tendinite' });
    expect(pushes).toHaveLength(0);
    const res = await call('POST', restUrl, 'token-a', { from: addDays(2), to: addDays(4), reason: 'Tendinite', notify: true });
    expect(res.json().notified).toBe(true);
    expect(pushes).toEqual([{ userId: USER_B, payload: expect.objectContaining({ title: 'Repos prescrit par ton coach' }) }]);
    expect(pushes[0].payload.body).toMatch(/^Repos du \d+ \S+ au \d+ \S+$/);
    expect(JSON.stringify(pushes)).not.toContain('Tendinite');
    expect((await call('POST', restUrl, 'token-a', { from: addDays(5), to: addDays(5), notify: 'oui' })).statusCode).toBe(400);
  });

  it('réservé au coach, 31 jours au plus, pas dans le passé', async () => {
    expect((await call('POST', restUrl, 'token-b', { from: addDays(1), to: addDays(2) })).statusCode).toBe(403);
    expect((await call('POST', restUrl, 'token-a', { from: addDays(1), to: addDays(40) })).statusCode).toBe(400);
    expect((await call('POST', restUrl, 'token-a', { from: addDays(-3), to: addDays(1) })).statusCode).toBe(400);
    expect((await call('POST', `/api/athletes/${C_ATHLETE}/rest-range`, 'token-a', { from: addDays(1), to: addDays(2) })).statusCode).toBe(404);
  });
});

describe('/team/series', () => {
  it('liste les séries en cours de l’équipe (coach seulement)', async () => {
    const wd = (new Date(`${T}T12:00:00Z`).getUTCDay() + 6) % 7;
    await call('POST', `/api/athletes/${ATHLETE_B}/series`, 'token-a', { kind: 'workout', sport: 'Ride', name: 'SST', weekdays: [(wd + 1) % 7], startDay: addDays(1), weeks: 2 });
    const res = await call('GET', '/api/team/series', 'token-a');
    expect(res.statusCode).toBe(200);
    expect(res.json().series).toEqual([expect.objectContaining({ athleteId: ATHLETE_B, name: 'SST', remaining: 2 })]);
    expect((await call('GET', '/api/team/series', 'token-b')).statusCode).toBe(403);
  });
});
