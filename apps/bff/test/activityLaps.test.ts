import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { FastifyBaseLogger } from 'fastify';
import type { ActivityBackend } from '../src/activityStore.js';
import { lapsOf, lapsWorthReading } from '../src/activityLaps.js';
import type { LapsStatus } from '../src/db/activityRepo.js';
import type { FitLap } from '../src/lib/fit.js';
import { activityView } from '../src/lib/dashboards.js';
import { ProviderError } from '../src/providers/http.js';

const fit = new Uint8Array(readFileSync(new URL('./fixtures/fit/structured-run.fit', import.meta.url)));
const log = { warn: () => undefined } as unknown as FastifyBaseLogger;

/** Magasin réduit aux tours : une sortie « a1 » présente dans l'app. */
function backend(initial: { status: LapsStatus; laps: FitLap[] | null } | null = { status: 'missing', laps: null }) {
  let state = initial;
  const b = {
    getLaps: async (id: string) => (id === 'a1' ? state : null),
    saveLaps: vi.fn(async (_id: string, status: LapsStatus, laps: FitLap[] | null) => {
      state = { status, laps };
    }),
  };
  return b as unknown as ActivityBackend & { saveLaps: typeof b.saveLaps };
}

const garmin = { source: 'GARMIN_CONNECT', icu_lap_count: 10 };

describe('tours du fichier d’origine', () => {
  it('lus une seule fois, puis repris de la base sans téléchargement', async () => {
    const b = backend();
    const download = vi.fn(async () => fit);
    expect(await lapsOf(b, 'a1', garmin, download, log)).toHaveLength(10);
    expect(await lapsOf(b, 'a1', garmin, download, log)).toHaveLength(10);
    expect(download).toHaveBeenCalledTimes(1);
    expect(b.saveLaps).toHaveBeenCalledWith('a1', 'stored', expect.any(Array));
  });

  it('rien à lire : sortie Strava, un seul tour, sortie hors de l’app', async () => {
    const download = vi.fn(async () => fit);
    expect(lapsWorthReading({ source: 'STRAVA', icu_lap_count: 8 })).toBe(false);
    expect(lapsWorthReading({ source: 'GARMIN_CONNECT', icu_lap_count: 1 })).toBe(false);
    expect(lapsWorthReading({ source: 'GARMIN_CONNECT' })).toBe(false);
    expect(await lapsOf(backend(), 'a1', { source: 'STRAVA', icu_lap_count: 8 }, download, log)).toBeNull();
    expect(await lapsOf(backend(), 'zz', garmin, download, log)).toBeNull();
    expect(download).not.toHaveBeenCalled();
  });

  it('fichier non FIT (TCX, GPX) ou absent (404) : marqué, jamais retéléchargé', async () => {
    const b = backend();
    expect(await lapsOf(b, 'a1', garmin, async () => new TextEncoder().encode('<gpx/>'), log)).toBeNull();
    expect(b.saveLaps).toHaveBeenLastCalledWith('a1', 'none', null);
    const b404 = backend();
    expect(await lapsOf(b404, 'a1', garmin, async () => Promise.reject(new ProviderError('absent', 404, 'Intervals.icu')), log)).toBeNull();
    expect(b404.saveLaps).toHaveBeenLastCalledWith('a1', 'none', null);
    const again = vi.fn(async () => fit);
    expect(await lapsOf(b404, 'a1', garmin, again, log)).toBeNull();
    expect(again).not.toHaveBeenCalled();
  });

  it('Intervals.icu indisponible (503, 429) : rien de marqué, réessayé à la prochaine ouverture', async () => {
    const b = backend();
    expect(await lapsOf(b, 'a1', garmin, async () => Promise.reject(new ProviderError('indispo', 503, 'Intervals.icu')), log)).toBeNull();
    expect(b.saveLaps).not.toHaveBeenCalled();
    expect(await lapsOf(b, 'a1', garmin, async () => fit, log)).toHaveLength(10);
  });
});

describe('détail d’une sortie avec ses tours', () => {
  const detail = { id: 'a1', start_date_local: '2026-11-20T08:00:00', type: 'Run', icu_ftp: null, icu_intervals: [{ type: 'WORK' as const, start_index: 0, end_index: 10, moving_time: 999 }] };
  const streams = { step: 1, time: [0, 2000], watts: null, heartrate: null, cadence: null, velocity: null, altitude: null };
  const laps: FitLap[] = [
    { start: 0, elapsed: 600, timer: 600, distance: 1700, watts: null, heartrate: 128, cadence: 82, speed: 2.83, intensity: 'warmup', trigger: 'time', step: 0 },
    { start: 600, elapsed: 200, timer: 180, distance: 720, watts: null, heartrate: 165, cadence: 90, speed: 4, intensity: 'active', trigger: 'time', step: 1 },
    { start: 800, elapsed: 120, timer: 120, distance: 300, watts: null, heartrate: 140, cadence: 80, speed: 2.5, intensity: 'recovery', trigger: 'time', step: 2 },
    { start: 920, elapsed: 180, timer: 180, distance: 720, watts: null, heartrate: 168, cadence: 90, speed: 4, intensity: 'active', trigger: 'time', step: 1 },
    { start: 1100, elapsed: 300, timer: 300, distance: 800, watts: null, heartrate: 130, cadence: 80, speed: 2.67, intensity: 'cooldown', trigger: 'time', step: 3 },
  ];

  it('les tours remplacent les intervalles d’Intervals.icu, récupérations comprises', () => {
    const v = activityView(detail, streams, laps);
    expect(v.intervalsSource).toBe('laps');
    expect(v.intervals.map((iv) => [iv.label, iv.kind, iv.start, iv.end, iv.duration])).toEqual([
      ['Échauffement', 'warmup', 0, 600, 600],
      // Pause dans le tour : la fin suit le temps écoulé (axe des courbes), la durée le temps chronométré.
      ['Effort', 'work', 600, 800, 180],
      ['Récupération', 'recovery', 800, 920, 120],
      ['Effort', 'work', 920, 1100, 180],
      ['Retour au calme', 'cooldown', 1100, 1400, 300],
    ]);
  });

  it('sans tours utiles : intervalles d’Intervals.icu, comme avant', () => {
    expect(activityView(detail, streams, null)).toMatchObject({ intervalsSource: 'intervals', intervals: [{ kind: 'work', duration: 999 }] });
    expect(activityView(detail, streams, [laps[0]]).intervalsSource).toBe('intervals');
  });

  it('zone de puissance de chaque tour d’après la FTP', () => {
    const ride = laps.map((l, i) => ({ ...l, watts: [150, 300, 120, 300, 140][i] }));
    expect(activityView({ ...detail, type: 'Ride', icu_ftp: 250 }, streams, ride).intervals.map((iv) => iv.zone)).toEqual([2, 5, 1, 5, 2]);
  });
});
