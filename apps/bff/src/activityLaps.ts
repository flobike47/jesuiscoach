import type { FastifyBaseLogger } from 'fastify';
import type { ActivityBackend } from './activityStore.js';
import { readFitLaps, type FitLap } from './lib/fit.js';
import { ProviderError } from './providers/http.js';
import type { IntervalsActivity } from './types.js';

/**
 * Tours d'une sortie, lus dans son fichier d'origine à la première ouverture
 * du détail puis gardés avec la sortie (une seule requête Intervals.icu par
 * sortie). Le fichier est lu en mémoire et jeté. Tout échec laisse le détail
 * se replier sur les intervalles d'Intervals.icu.
 */

/** Une sortie dont les tours peuvent décrire la séance : plusieurs tours, pas une coquille Strava. */
export function lapsWorthReading(detail: Pick<IntervalsActivity, 'source' | 'icu_lap_count'>): boolean {
  return detail.source !== 'STRAVA' && (detail.icu_lap_count ?? 0) > 1;
}

/** Échec passager (Intervals.icu indisponible, quota, délai) : on réessaiera à la prochaine ouverture. */
const transient = (err: unknown) => err instanceof ProviderError && (err.status === 429 || err.status >= 500);

export async function lapsOf(
  backend: ActivityBackend,
  activityId: string,
  detail: Pick<IntervalsActivity, 'source' | 'icu_lap_count'>,
  download: () => Promise<Uint8Array>,
  log: FastifyBaseLogger,
): Promise<FitLap[] | null> {
  const state = await backend.getLaps(activityId);
  if (!state) return null;
  if (state.status === 'stored') return state.laps;
  if (state.status === 'none' || !lapsWorthReading(detail)) return null;
  try {
    const laps = readFitLaps(await download());
    await backend.saveLaps(activityId, laps ? 'stored' : 'none', laps);
    return laps;
  } catch (err) {
    const status = err instanceof ProviderError ? err.status : undefined;
    log.warn({ status, activityId }, 'tours : fichier d’origine illisible');
    if (!transient(err)) await backend.saveLaps(activityId, 'none', null).catch(() => undefined);
    return null;
  }
}
