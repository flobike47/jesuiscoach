import type { FastifyBaseLogger } from 'fastify';
import type { AuthUser } from './auth.js';
import { config } from './config.js';
import {
  activityFeedbackOf,
  activityFeelingsOf,
  intervalsScopeOf,
  markFeedbackError,
  markFeedbackSent,
  pendingActivityFeedback,
  upsertActivityFeedback,
  type ActivityFeedbackInput,
  type ActivityFeedbackRow,
  type FeedbackSyncError,
} from './db/repo.js';
import { enforceQuota, QuotaExceeded } from './ratelimit.js';
import { demoSource, sourceFor, type AthleteSource } from './sources.js';
import type { ActivityPatch, IntervalsActivity } from './types.js';
import { ProviderError } from './providers/http.js';
import { NotFound } from './validation.js';

/**
 * Ressenti par sortie : enregistré dans l'app (note comprise), puis ressenti
 * et effort envoyés sur la sortie Intervals.icu (scope ACTIVITY:WRITE). Un
 * envoi manqué n'empêche jamais l'enregistrement : il est retenté au prochain
 * enregistrement, ou à la reconnexion pour un jeton sans le droit d'écrire.
 */

/**
 * Échelle « feel » d'Intervals.icu : 1 = très bien (Strong) … 5 = très mal
 * (Weak), l'inverse de celle de l'app (1 = très mal … 5 = en pleine forme).
 * Sens non documenté dans l'API : vérifié à la main sur une vraie sortie.
 */
export const toIcuFeel = (feeling: number): number => 6 - feeling;
export function fromIcuFeel(feel: number | null | undefined): number | null {
  return Number.isInteger(feel) && (feel as number) >= 1 && (feel as number) <= 5 ? 6 - (feel as number) : null;
}

const validRpe = (rpe: number | null | undefined): number | null => (Number.isInteger(rpe) && (rpe as number) >= 1 && (rpe as number) <= 10 ? (rpe as number) : null);

/** Le jeton permet-il de modifier une sortie ? (« ACTIVITY:WRITE », séparateur virgule ou espace) */
export const canWriteActivities = (scope: string): boolean => scope.split(/[\s,]+/).includes('ACTIVITY:WRITE');

/**
 * Faut-il tenter l'écriture ? Scope inconnu (vide, non renvoyé à la connexion) :
 * on essaie, et un refus 401/403 d'Intervals.icu demandera la reconnexion.
 */
const mayWriteActivities = (scope: string): boolean => scope.trim() === '' || canWriteActivities(scope);

/**
 * Champs à écrire : un ressenti ou un effort vide n'efface pas celui saisi
 * depuis la montre ou Intervals.icu, sauf s'il venait de l'app (déjà envoyé).
 */
function patchOf(row: ActivityFeedbackRow): ActivityPatch {
  const patch: ActivityPatch = {};
  if (row.feeling != null || row.sentFeeling != null) patch.feel = row.feeling == null ? null : toIcuFeel(row.feeling);
  if (row.rpe != null || row.sentRpe != null) patch.icu_rpe = row.rpe;
  return patch;
}

/**
 * État de l'envoi à Intervals.icu :
 * - none : rien à envoyer (note seule, ou mode démo) ;
 * - sent : Intervals.icu a les mêmes valeurs ;
 * - pending : pas encore envoyé ;
 * - reconnect : le jeton n'a pas le droit d'écrire, reconnexion nécessaire ;
 * - unsupported : sortie importée de Strava, non modifiable ;
 * - failed : Intervals.icu a refusé ou quota atteint, retenté au prochain enregistrement.
 */
export type FeedbackSync = 'none' | 'sent' | 'pending' | 'reconnect' | 'unsupported' | 'failed';

export interface FeedbackView {
  feeling: number | null;
  rpe: number | null;
  note: string | null;
  sync: FeedbackSync;
  /** 'intervals' : pas encore saisi dans l'app, repris de la sortie Intervals.icu (montre, appli). */
  source: 'app' | 'intervals';
}

const SYNC_OF_ERROR: Record<FeedbackSyncError, FeedbackSync> = { scope: 'reconnect', strava: 'unsupported', quota: 'failed', provider: 'failed' };

/** Ressenti ou effort à envoyer : différents des dernières valeurs acceptées par Intervals.icu. */
function needsSend(row: ActivityFeedbackRow): boolean {
  if (row.sentAt == null) return row.feeling != null || row.rpe != null;
  return row.feeling !== row.sentFeeling || row.rpe !== row.sentRpe;
}

export function feedbackView(row: ActivityFeedbackRow, demo = false): FeedbackView {
  const base = { feeling: row.feeling, rpe: row.rpe, note: row.note, source: 'app' as const };
  if (demo) return { ...base, sync: 'none' };
  if (!needsSend(row)) return { ...base, sync: row.sentAt ? 'sent' : 'none' };
  return { ...base, sync: row.syncError ? SYNC_OF_ERROR[row.syncError] : 'pending' };
}

/** Ressenti de la sortie : celui de l'app, sinon celui déjà saisi dans Intervals.icu (aucun appel en plus). */
export async function readActivityFeedback(athleteId: string, activity: Pick<IntervalsActivity, 'id' | 'feel' | 'icu_rpe'>): Promise<FeedbackView | null> {
  const activityId = String(activity.id);
  const row = config.demoMode ? demoSource().feedbackOf(athleteId, activityId) : await activityFeedbackOf(athleteId, activityId);
  if (row) return feedbackView(row, config.demoMode);
  const feeling = fromIcuFeel(activity.feel);
  const rpe = validRpe(activity.icu_rpe);
  if (feeling == null && rpe == null) return null;
  return { feeling, rpe, note: null, sync: 'sent', source: 'intervals' };
}

/**
 * Pastille de ressenti des listes de sorties : celui de l'app, sinon celui
 * saisi dans Intervals.icu (déjà dans la liste lue). Une seule requête en base.
 */
export async function withFeelings<T extends Pick<IntervalsActivity, 'id' | 'feel'>>(athleteId: string, list: T[]): Promise<Array<T & { feeling: number | null }>> {
  const ids = list.map((a) => String(a.id));
  const saved = config.demoMode ? demoSource().feelingsOf(athleteId, ids) : await activityFeelingsOf(athleteId, ids);
  return list.map((a) => ({ ...a, feeling: saved.get(String(a.id)) ?? fromIcuFeel(a.feel) }));
}

/**
 * Enregistre le ressenti de l'utilisateur sur une de SES sorties, puis
 * l'envoie à Intervals.icu. Une sortie d'un autre athlète : 404.
 */
export async function saveActivityFeedback(me: AuthUser, activityId: string, input: ActivityFeedbackInput, log: FastifyBaseLogger): Promise<FeedbackView> {
  const src = await sourceFor(me.athleteId);
  const detail = await src.activity(me.athleteId, activityId);
  // Écriture : la propriété doit être prouvée (champ absent = refus).
  if (detail.icu_athlete_id !== me.athleteId) throw new NotFound('Sortie introuvable');
  if (config.demoMode) return feedbackView(demoSource().saveFeedback(me.athleteId, activityId, input), true);
  const row = await upsertActivityFeedback(me.id, activityId, input);
  return feedbackView(await sendFeedback(me, row, src, detail.source ?? null, log));
}

/** Envoie ressenti et effort si besoin ; renvoie la ligne à jour (envoyée, ou avec l'erreur). */
async function sendFeedback(
  me: Pick<AuthUser, 'id' | 'athleteId'>,
  row: ActivityFeedbackRow,
  src: AthleteSource,
  origin: string | null,
  log: FastifyBaseLogger,
): Promise<ActivityFeedbackRow> {
  if (!needsSend(row)) return row;
  const fail = async (syncError: FeedbackSyncError): Promise<ActivityFeedbackRow> => {
    await markFeedbackError(me.id, row.activityId, syncError);
    return { ...row, syncError };
  };
  if (origin === 'STRAVA') return fail('strava');
  if (!mayWriteActivities(await intervalsScopeOf(me.id))) return fail('scope');
  try {
    // Un PUT, puis le webhook « sortie modifiée » relit la liste : ~2 requêtes du quota Intervals.icu.
    await enforceQuota(me.id, 'activityFeedback');
  } catch (err) {
    if (err instanceof QuotaExceeded) return fail('quota');
    throw err;
  }
  try {
    await src.updateActivity(me.athleteId, row.activityId, patchOf(row));
  } catch (err) {
    const status = err instanceof ProviderError ? err.status : undefined;
    log.warn({ status, activityId: row.activityId }, 'ressenti : envoi à Intervals.icu refusé');
    return fail(status === 401 || status === 403 ? 'scope' : 'provider');
  }
  await markFeedbackSent(me.id, row.activityId, row.feeling, row.rpe);
  return { ...row, sentFeeling: row.feeling, sentRpe: row.rpe, sentAt: new Date().toISOString(), syncError: null };
}

/** Plafonds de l'envoi à la reconnexion : un retard accumulé ne doit pas vider le quota du jour. */
const PENDING_DAYS = 30;
const PENDING_MAX = 10;

/**
 * Après une (re)connexion qui accorde ACTIVITY:WRITE : envoie les ressentis en
 * attente, les plus récents d'abord, dans la limite des plafonds ci-dessus.
 */
export async function sendPendingFeedback(me: Pick<AuthUser, 'id' | 'athleteId'>, log: FastifyBaseLogger): Promise<number> {
  if (config.demoMode) return 0;
  if (!mayWriteActivities(await intervalsScopeOf(me.id))) return 0;
  const rows = await pendingActivityFeedback(me.id, new Date(Date.now() - PENDING_DAYS * 24 * 60 * 60 * 1000), PENDING_MAX);
  if (rows.length === 0) return 0;
  const src = await sourceFor(me.athleteId);
  let sent = 0;
  for (const row of rows) {
    // Origine inconnue ici (la lire coûterait une requête) : une sortie Strava échoue proprement.
    const after = await sendFeedback(me, row, src, null, log);
    if (after.syncError === 'quota') break;
    if (after.syncError == null) sent++;
  }
  return sent;
}
