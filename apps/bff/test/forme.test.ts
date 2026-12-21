import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/index.js';
import { syncTargets, type SyncTarget } from '../src/db/repo.js';
import { buildForme, latestRecovery, loadsOfActivities, recoveryBadge, wellnessDays } from '../src/forme.js';
import { checkOverreaching, type Gate } from '../src/jobs/forme.js';
import { addDays } from '../src/lib/readiness.js';
import type { AthleteSource } from '../src/sources.js';
import type { IntervalsWellness } from '../src/types.js';
import { USER_A, USER_B, resetDb, setupTestDb } from './helpers.js';

vi.mock('ioredis', async () => {
  const { default: RedisMock } = await import('ioredis-mock');
  return { Redis: RedisMock, default: RedisMock };
});

const TODAY = '2026-12-21';
const H = 3600;

/** 60 jours normaux puis, optionnellement, les `bad` derniers matins dégradés (aujourd'hui compris). */
function wellness(bad = 0, today: Partial<IntervalsWellness> | null = { hrv: 60, restingHR: 49, sleepSecs: 8 * H }): IntervalsWellness[] {
  const out: IntervalsWellness[] = [];
  for (let i = 60; i >= 1; i--) {
    const degraded = i < bad;
    out.push({ id: addDays(TODAY, -i), hrv: degraded ? 42 : i % 2 ? 55 : 65, restingHR: degraded ? 56 : i % 2 ? 48 : 50, sleepSecs: 8 * H, ctl: 50, atl: 55 });
  }
  if (today) out.push({ id: TODAY, ctl: 50, atl: 55, ...today, ...(bad > 0 ? { hrv: 42, restingHR: 56 } : {}) });
  return out;
}

const fitness = { fitness: 50, fatigue: 55, form: -5 };

describe('buildForme', () => {
  it('sans accord santé : ni HRV, ni sommeil, ni alerte, mais la charge et la Forme', () => {
    const f = buildForme({ today: TODAY, consent: false, wellness: wellness(3), loads: new Map([[TODAY, 80]]), fitness, source: 'app' });
    expect(f.healthConsent).toBe(false);
    expect(f.recovery).toBeNull();
    expect(f.sleep).toBeNull();
    expect(f.alert).toBeNull();
    expect(f.history.every((d) => d.hrv == null && d.restingHr == null && d.sleepSecs == null && d.score == null)).toBe(true);
    expect(f.load).toMatchObject({ today: 80, last7: 80, form: -5 });
    expect(f.recommendation.formOnly).toBe(true);
  });

  it('avec accord : récupération, sommeil, historique sur 30 jours', () => {
    const f = buildForme({ today: TODAY, consent: true, wellness: wellness(), loads: new Map(), fitness, source: 'app' });
    expect(f.recovery?.date).toBe(TODAY);
    expect(f.recovery?.status).toBe('yellow');
    expect(f.sleep?.lastNightSecs).toBe(8 * H);
    expect(f.history).toHaveLength(30);
    expect(f.history[29].date).toBe(TODAY);
    expect(f.history[29].score).toBe(f.recovery?.score);
    expect(f.calibration).toEqual({ days: 60, needed: 7 });
    expect(f.recommendation.formOnly).toBe(false);
  });

  it('surmenage : alerte et repos conseillé', () => {
    const f = buildForme({ today: TODAY, consent: true, wellness: wellness(3), loads: new Map(), fitness, source: 'app' });
    expect(f.alert?.code).toBe('overreaching');
    expect(f.recommendation.level).toBe('rest');
  });

  it('matin pas encore synchronisé : récupération de la veille, datée', () => {
    const r = latestRecovery(wellnessDays(wellness(0, null), true), new Map(), TODAY);
    expect(r?.date).toBe(addDays(TODAY, -1));
  });
});

describe('recoveryBadge et loadsOfActivities', () => {
  it('null sans accord, score et alerte sinon', () => {
    expect(recoveryBadge(wellness(), new Map(), false, TODAY)).toBeNull();
    expect(recoveryBadge(wellness(), new Map(), true, TODAY)).toMatchObject({ date: TODAY, status: 'yellow', alert: false });
    expect(recoveryBadge(wellness(3), new Map(), true, TODAY)?.alert).toBe(true);
  });

  it('somme les charges par jour', () => {
    const loads = loadsOfActivities([
      { id: 'a', start_date_local: `${TODAY}T08:00:00`, icu_training_load: 40 },
      { id: 'b', start_date_local: `${TODAY}T18:00:00`, icu_training_load: 25 },
      { id: 'c', start_date_local: '2026-12-20T08:00:00' },
    ]);
    expect(loads.get(TODAY)).toBe(65);
    expect(loads.get('2026-12-20')).toBe(0);
  });
});

/* ---------- Alerte notifiée pendant la synchro ---------- */

const unused = async (): Promise<never> => {
  throw new Error('non utilisé');
};
function source(w: IntervalsWellness[]): AthleteSource & { calls: number } {
  const s = {
    calls: 0,
    wellness: async () => (s.calls++, w),
  } as unknown as AthleteSource & { calls: number };
  return new Proxy(s, { get: (t, k) => (k in t ? (t as never)[k] : unused) });
}
const open: Gate = async () => true;
const closed: Gate = async () => false;
const NOW = new Date(`${TODAY}T09:00:00Z`);

let db: Db;
beforeAll(async () => {
  db = await setupTestDb();
});
beforeEach(async () => {
  await resetDb();
  await db.query(`insert into intervals_tokens (user_id, access_token_enc) values ($1, 'x')`, [USER_B]);
  await db.query('insert into coach_athletes (coach_id, athlete_id) values ($1, $2)', [USER_A, USER_B]);
});
const targetB = async (): Promise<SyncTarget> => (await syncTargets()).find((t) => t.id === USER_B)!;
const consentB = () => db.query('insert into data_sharing (user_id, health_consent_at) values ($1, now())', [USER_B]);

describe('checkOverreaching', () => {
  it('sans accord santé : rien lu, rien notifié', async () => {
    const notify = vi.fn(async () => undefined);
    const src = source(wellness(3));
    expect(await checkOverreaching(await targetB(), src, notify, NOW, open)).toBe(false);
    expect(src.calls).toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it('avec accord : notifie l’athlète et son coach', async () => {
    await consentB();
    const notify = vi.fn(async () => undefined);
    expect(await checkOverreaching(await targetB(), source(wellness(3)), notify, NOW, open)).toBe(true);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls[0]).toEqual([[USER_B], expect.objectContaining({ url: 'recuperation' })]);
    expect(notify.mock.calls[1]).toEqual([[USER_A], expect.objectContaining({ url: 'athletes/iB/recuperation' })]);
  });

  it('récupération normale : pas de notification', async () => {
    await consentB();
    const notify = vi.fn(async () => undefined);
    expect(await checkOverreaching(await targetB(), source(wellness()), notify, NOW, open)).toBe(false);
    expect(notify).not.toHaveBeenCalled();
  });

  it('créneau déjà pris (vérifiée récemment) : aucune lecture', async () => {
    await consentB();
    const src = source(wellness(3));
    expect(await checkOverreaching(await targetB(), src, vi.fn(), NOW, closed)).toBe(false);
    expect(src.calls).toBe(0);
  });

  it('une seule notification par épisode (créneau Redis de 5 jours)', async () => {
    await consentB();
    const notify = vi.fn(async () => undefined);
    const target = await targetB();
    // Créneau de vérification toujours libre, créneau d'alerte réel (Redis simulé).
    const { redisGate } = await import('../src/jobs/forme.js');
    const gate: Gate = (key, ttl) => (key.startsWith('forme:check:') ? open(key, ttl) : redisGate(key, ttl));
    expect(await checkOverreaching(target, source(wellness(3)), notify, NOW, gate)).toBe(true);
    expect(await checkOverreaching(target, source(wellness(3)), notify, NOW, gate)).toBe(false);
    expect(notify).toHaveBeenCalledTimes(2);
  });
});
