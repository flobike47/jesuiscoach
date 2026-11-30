import { config } from './config.js';
import { dbCareStore, type Actor, type CareStore } from './db/careRepo.js';
import { findUserByAthlete } from './db/repo.js';
import { demoCareStore } from './demoCare.js';
import { healthConsent } from './sharingStore.js';
import { demoSource } from './sources.js';
import { Conflict, NotFound } from './validation.js';

/**
 * Fiche « disponibilités, matériel, santé » d'un athlète : Postgres, ou
 * mémoire en démo. Les blessures sont des données de santé : sans l'accord
 * de l'athlète, elles ne sont ni lues (fiche, avertissements, calendrier) ni
 * enregistrées. La base le garantit aussi (verrou dans careRepo).
 */
export async function careStoreFor(athleteId: string): Promise<{ store: CareStore; name: string; healthConsent: string | null }> {
  const [base, name] = config.demoMode ? [demoCareStore(athleteId), (await demoSource().athlete(athleteId)).name ?? athleteId] : await dbStore(athleteId);
  const consent = await healthConsent(athleteId);
  return { store: consent ? base : withoutHealth(base, name), name, healthConsent: consent };
}

async function dbStore(athleteId: string): Promise<[CareStore, string]> {
  const user = await findUserByAthlete(athleteId);
  if (!user) throw new NotFound('Athlète introuvable');
  return [dbCareStore(user.id), user.name];
}

/** Message selon qui écrit : seul l'athlète peut donner son accord. */
export function healthConsentMissing(by: Actor, name: string): Conflict {
  return new Conflict(
    by === 'athlete'
      ? 'Autorise d’abord l’enregistrement de tes blessures et limitations.'
      : `${name} n’a pas autorisé l’enregistrement de ses blessures et limitations.`,
  );
}

/** Fiche sans données de santé : lecture sans blessures, écriture de blessures refusée. */
function withoutHealth(store: CareStore, name: string): CareStore {
  return {
    ...store,
    async read() {
      return { ...(await store.read()), injuries: [] };
    },
    async addInjury(_input, by) {
      throw healthConsentMissing(by, name);
    },
    async updateInjury(_id, _input, by) {
      throw healthConsentMissing(by, name);
    },
  };
}
