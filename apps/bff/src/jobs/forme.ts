import { redis } from '../cache.js';
import { coachesOf, type SyncTarget } from '../db/repo.js';
import { healthConsentSince } from '../db/sharingRepo.js';
import { FORME_WINDOW_DAYS, wellnessDays } from '../forme.js';
import { overreachingOf } from '../lib/readiness.js';
import { isoDay } from '../lib/summary.js';
import type { AthleteSource } from '../sources.js';
import type { Notify } from './sync.js';

/**
 * Alerte de surmenage (onglet Récupération), vérifiée pendant la synchro.
 *
 * Budget : au plus une vérification toutes les 4 h par athlète ; la wellness
 * lue est celle de l'écran Équipe (même clé de cache), donc souvent sans
 * requête. Une alerte est notifiée au plus une fois tous les 5 jours, à
 * l'athlète et à ses coachs. Rien sans accord santé.
 */

const DAY = 24 * 60 * 60 * 1000;
const CHECK_EVERY_SECS = 4 * 60 * 60;
const ALERT_SILENCE_SECS = 5 * 24 * 60 * 60;

/** Prend un créneau (SET NX EX, atomique). Redis indisponible → non : ni requête ni notification en rafale. */
export type Gate = (key: string, ttlSecs: number) => Promise<boolean>;

export const redisGate: Gate = async (key, ttlSecs) => {
  try {
    return (await redis.set(key, '1', 'EX', ttlSecs, 'NX')) === 'OK';
  } catch {
    return false;
  }
};

/** Vérifie la récupération d'un athlète ; renvoie vrai si une alerte a été notifiée. */
export async function checkOverreaching(target: SyncTarget, source: AthleteSource, notify: Notify, now = new Date(), gate: Gate = redisGate): Promise<boolean> {
  if (!(await healthConsentSince(target.id))) return false;
  if (!(await gate(`forme:check:${target.id}`, CHECK_EVERY_SECS))) return false;
  const id = target.intervals_athlete_id;
  const today = isoDay(now);
  const wellness = await source.wellness(id, isoDay(new Date(now.getTime() - FORME_WINDOW_DAYS * DAY)), today);
  const alert = overreachingOf(wellnessDays(wellness, true), today);
  if (!alert) return false;
  if (!(await gate(`forme:alert:${target.id}`, ALERT_SILENCE_SECS))) return false;
  await notify([target.id], { title: 'Récupération : à surveiller', body: alert.text, url: 'recuperation', tag: `forme-${target.id}` });
  const coaches = await coachesOf(target.id);
  if (coaches.length) {
    await notify(coaches, {
      title: `${target.name} : surmenage possible`,
      body: alert.text,
      url: `athletes/${encodeURIComponent(id)}/recuperation`,
      tag: `forme-${target.id}`,
    });
  }
  return true;
}
