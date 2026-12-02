import { describe, expect, it, vi } from 'vitest';
import { IntervalsClient, authHeader, usableActivities } from '../src/providers/intervals.js';

/** Faux client axios : enregistre les appels et renvoie `data`. */
function fakeHttp(data: unknown) {
  return {
    defaults: { headers: { common: {} as Record<string, string> } },
    get: vi.fn(async () => ({ data })),
  };
}

describe('client Intervals.icu', () => {
  it("retire les coquilles Strava et les sorties sans type", async () => {
    const http = fakeHttp([
      { id: 'i1', start_date_local: '2026-11-14T08:57:33', type: 'Ride', name: 'Linselles' },
      { id: '1897', start_date_local: '2026-11-10T10:00:00', source: 'STRAVA', _note: 'STRAVA activities are not available via the API' },
      { id: 'i2', start_date_local: '2026-11-09T10:00:00', type: 'Run' },
      { id: 'i3', start_date_local: '2026-11-08T10:00:00' },
    ]);
    const client = new IntervalsClient({ kind: 'apiKey', apiKey: 'k' }, http as never);
    const acts = await client.activities('0', '2026-11-01', '2026-11-25');
    expect(acts.map((a) => a.id)).toEqual(['i1', 'i2']);
    expect(http.get).toHaveBeenCalledWith('/athlete/0/activities', { params: { oldest: '2026-11-01', newest: '2026-11-25' } });
  });

  it('garde une sortie Garmin complète', () => {
    expect(usableActivities([{ id: 'i1', start_date_local: '2026-11-14', type: 'GravelRide', source: 'GARMIN_CONNECT' }])).toHaveLength(1);
  });

  it("s'authentifie en clé API ou en OAuth, avec un user-agent explicite", () => {
    expect(authHeader({ kind: 'apiKey', apiKey: 'abc' })).toBe(`Basic ${Buffer.from('API_KEY:abc').toString('base64')}`);
    expect(authHeader({ kind: 'oauth', accessToken: 'tok' })).toBe('Bearer tok');
    const http = fakeHttp([]);
    new IntervalsClient({ kind: 'oauth', accessToken: 'tok' }, http as never);
    expect(http.defaults.headers.common['User-Agent']).toMatch(/^jesuiscoach\//);
  });
});

describe('écritures du calendrier et streams complets (phases C et D)', () => {
  it('crée une compétition, modifie partiellement un événement, lit les streams complets', async () => {
    const calls: Array<{ method: string; url: string; data?: unknown; params?: unknown }> = [];
    const http = {
      defaults: { headers: { common: {} as Record<string, string> } },
      post: async (url: string, data: unknown) => (calls.push({ method: 'post', url, data }), { data: { id: 7, ...(data as object) } }),
      put: async (url: string, data: unknown) => (calls.push({ method: 'put', url, data }), { data: { id: 7 } }),
      get: async (url: string, cfg: { params?: unknown }) => (calls.push({ method: 'get', url, params: cfg?.params }), { data: [{ type: 'watts', data: [1] }] }),
    };
    const { IntervalsClient } = await import('../src/providers/intervals.js');
    const client = new IntervalsClient({ kind: 'oauth', accessToken: 't' }, http as never);
    await client.createEvent('i1', { category: 'RACE_A', date: '2027-05-01', name: 'Marmotte', sport: 'Ride' });
    await client.updateEvent('i1', '7', { description: '- 10m 70%' });
    await client.rawStreams('i9');
    expect(calls[0]).toEqual({ method: 'post', url: '/athlete/i1/events', data: { category: 'RACE_A', type: 'Ride', start_date_local: '2027-05-01T00:00:00', name: 'Marmotte' } });
    expect(calls[1]).toEqual({ method: 'put', url: '/athlete/i1/events/7', data: { description: '- 10m 70%' } });
    expect(calls[2]).toMatchObject({ url: '/activity/i9/streams.json', params: { types: 'time,watts,heartrate,cadence,velocity_smooth,distance,altitude' } });
  });
});

describe('types de séance et heure envoyés à Intervals.icu (retours testeurs)', () => {
  function recorder() {
    const calls: Array<{ method: string; url: string; data: Record<string, unknown> }> = [];
    const http = {
      defaults: { headers: { common: {} as Record<string, string> } },
      post: async (url: string, data: Record<string, unknown>) => (calls.push({ method: 'post', url, data }), { data: { id: 9 } }),
      put: async (url: string, data: Record<string, unknown>) => (calls.push({ method: 'put', url, data }), { data: { id: 9 } }),
    };
    return { calls, client: new IntervalsClient({ kind: 'oauth', accessToken: 't' }, http as never) };
  }

  it('crée une renfo en WeightTraining à son heure, une séance sans heure à minuit', async () => {
    const { calls, client } = recorder();
    await client.createEvent('i1', { category: 'WORKOUT', date: '2026-12-03', time: '18:30', name: 'Renfo', sport: 'Strength', description: '• Squat × 12' });
    await client.createEvent('i1', { category: 'WORKOUT', date: '2026-12-04', name: 'Endurance', sport: 'Ride' });
    await client.createEvent('i1', { category: 'NOTE', date: '2026-12-04', time: '19:00', name: 'Bilan' });
    expect(calls.map((c) => c.data)).toEqual([
      { category: 'WORKOUT', type: 'WeightTraining', start_date_local: '2026-12-03T18:30:00', name: 'Renfo', description: '• Squat × 12' },
      { category: 'WORKOUT', type: 'Ride', start_date_local: '2026-12-04T00:00:00', name: 'Endurance' },
      { category: 'NOTE', start_date_local: '2026-12-04T19:00:00', name: 'Bilan' },
    ]);
  });

  it('modifie la date et l’heure ensemble, et traduit le sport (mobilité → Yoga, autre → Workout)', async () => {
    const { calls, client } = recorder();
    await client.updateEvent('i1', '9', { date: '2026-12-05', time: '07:15', sport: 'Mobility' });
    await client.updateEvent('i1', '9', { sport: 'Other' });
    expect(calls).toEqual([
      { method: 'put', url: '/athlete/i1/events/9', data: { start_date_local: '2026-12-05T07:15:00', type: 'Yoga' } },
      { method: 'put', url: '/athlete/i1/events/9', data: { type: 'Workout' } },
    ]);
  });
});
