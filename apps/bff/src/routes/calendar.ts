import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireUser, type AuthUser } from '../auth.js';
import { applyRestRange, calendarStoreFor, createEvent, planRestRange, readCalendar, removeEvent, replacePlannedWorkout, resyncEvent, teamDay, teamCalendar, updateEvent } from '../calendarService.js';
import { formatDay, validateWorkoutCheck } from '../lib/care.js';
import { findUserByAthlete } from '../db/repo.js';
import { pushConfigured, sendToUser } from '../push.js';
import { warningsOfAthlete } from './care.js';
import { CALENDAR_LIMITS, eventJson, goalJson, parisToday, validateEventInput, validateEventPatch, validateGoalInput, validateRestRange, type GoalInput, type CalendarRow } from '../lib/calendar.js';
import { validateSport } from '../lib/sport.js';
import { enforceQuota } from '../ratelimit.js';
import { assertCanView, teamOf } from '../sources.js';
import { ATHLETE_ID_RE, BadRequest, Conflict, DATE_RE, Forbidden, NotFound, clampArray, validateString, validateUuid } from '../validation.js';
import { config } from '../config.js';
import { getGroupIds } from '../db/groupRepo.js';
import { demoGetGroupIds } from '../demoGroups.js';

/**
 * Calendrier des athlètes (phase C) : séances, compétitions et notes stockées
 * dans l'app et recopiées vers Intervals.icu ; vue « Aujourd'hui » du coach ;
 * objectifs. Règles de synchronisation : lib/calendar.ts et calendarService.ts.
 */

const DAY = 24 * 60 * 60 * 1000;
const EVENT_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

interface AssignBody {
  athleteIds: string[];
  date: string;
  name: string;
  description: string;
  sport?: unknown;
  /** Contrôle des avertissements (routes/care.ts) : durée estimée, puissance, effort au-dessus du seuil. */
  durationSec?: unknown;
  usesPower?: unknown;
  highIntensity?: unknown;
  /** Athlètes pour lesquels l'envoi malgré un blocage (blessure) a été confirmé. */
  force?: unknown;
  /** Prévenir chaque athlète servi par une notification (appareils abonnés). */
  notify?: unknown;
  /** Attribution intelligente : séance à remplacer, par athlète ({ athleteId: eventId }). */
  replaces?: unknown;
}

/**
 * Notification à un athlète (séance attribuée, repos prescrit). N'échoue jamais
 * l'action qui la déclenche : pas de compte, pas d'appareil, push non configuré
 * ou en démo, elle n'est simplement pas envoyée. Renvoie true si un appareil l'a reçue.
 */
async function notifyAthlete(athleteId: string, payload: { title: string; body: string; url: string; tag: string }, log: FastifyRequest['log']): Promise<boolean> {
  if (!pushConfigured || config.demoMode) return false;
  try {
    const user = await findUserByAthlete(athleteId);
    if (!user) return false;
    return (await sendToUser(user.id, payload, log)).sent > 0;
  } catch (err) {
    log.warn({ err, athleteId }, 'notification non envoyée');
    return false;
  }
}

/** Accès en lecture ou en écriture au calendrier d'un athlète : connecté, id valide, droit de voir (404 sinon). */
export async function access(req: FastifyRequest, id: string): Promise<{ me: AuthUser; by: 'athlete' | 'coach' }> {
  const me = requireUser(req);
  if (!ATHLETE_ID_RE.test(id)) throw new BadRequest('id invalide');
  await assertCanView(me, id);
  return { me, by: me.athleteId === id ? 'athlete' : 'coach' };
}

/**
 * Séance prévue par le coach, vue par l'athlète : il peut la déplacer (« Reporter »),
 * pas en changer le contenu ni la supprimer (403). Ses propres ajouts restent à lui.
 */
async function assertAthleteMay(athleteId: string, eventId: string, by: 'athlete' | 'coach', patch: Record<string, unknown> | null): Promise<void> {
  if (by !== 'athlete') return;
  const row = await (await calendarStoreFor(athleteId)).find(eventId);
  if (!row || row.createdBy !== 'coach') return;
  const onlyMove = patch != null && Object.keys(patch).every((k) => k === 'date');
  if (!onlyMove) throw new Forbidden('Séance prévue par ton coach : tu peux la reporter, pas la modifier ni la supprimer.');
}

function checkEventId(id: string, eventId: string): void {
  if (!ATHLETE_ID_RE.test(id) || !EVENT_ID_RE.test(eventId)) throw new BadRequest('id invalide');
}

const raceJson = (r: CalendarRow) => ({
  id: r.id,
  name: r.name,
  date: r.day,
  racePriority: r.racePriority,
  raceDistanceM: r.raceDistanceM,
  raceGoal: r.raceGoal,
  syncStatus: r.syncStatus,
});

export async function registerCalendarRoutes(app: FastifyInstance) {
  /** Calendrier d'un athlète entre deux dates (séances prévues, compétitions, sorties faites). */
  app.get<{ Params: { id: string }; Querystring: { from?: string; to?: string } }>('/athletes/:id/calendar', async (req) => {
    const { id } = req.params;
    const { from, to } = req.query;
    if (!ATHLETE_ID_RE.test(id)) throw new BadRequest('id invalide');
    if (!from || !to || !DATE_RE.test(from) || !DATE_RE.test(to) || from > to) throw new BadRequest('from / to invalides (AAAA-MM-JJ)');
    if ((Date.parse(to) - Date.parse(from)) / DAY > CALENDAR_LIMITS.maxRange) throw new BadRequest(`Période limitée à ${CALENDAR_LIMITS.maxRange} jours`);
    await access(req, id);
    return readCalendar(id, from, to);
  });

  /** Crée une séance, une compétition (A/B/C), une note ou un repos prescrit (coach) dans le calendrier de l'athlète. */
  app.post<{ Params: { id: string }; Body: unknown }>('/athletes/:id/events', async (req, reply) => {
    const { id } = req.params;
    const { me, by } = await access(req, id);
    const input = validateEventInput(req.body);
    // Le repos prescrit est une consigne du coach ; l'athlète déclare les siens dans ses disponibilités.
    if (input.kind === 'rest' && by !== 'coach') throw new Forbidden();
    await enforceQuota(me.id, 'editCalendar');
    const row = await createEvent(id, input, by);
    reply.code(201);
    return { event: eventJson(row) };
  });

  /**
   * Repos prescrit sur une période (coach) : un repos par jour (ceux qui en ont déjà un
   * sont laissés) ; `replace` retire les séances prévues non faites de la période.
   */
  app.post<{ Params: { id: string }; Body: unknown }>('/athletes/:id/rest-range', async (req) => {
    const { id } = req.params;
    const { me, by } = await access(req, id);
    if (by !== 'coach') throw new Forbidden();
    const input = validateRestRange(req.body, parisToday());
    const plan = await planRestRange(id, input);
    // Toutes les écritures (repos + séances retirées) débitées d'avance.
    await enforceQuota(me.id, 'editCalendar', Math.max(1, plan.days.length + plan.toRemove.length));
    const result = await applyRestRange(id, input, plan);
    // Les dates seulement : le motif peut toucher à la santé, il reste dans l'app.
    const when = input.from === input.to ? `le ${formatDay(input.from)}` : `du ${formatDay(input.from)} au ${formatDay(input.to)}`;
    const notified =
      input.notify && result.created > 0 ? await notifyAthlete(id, { title: 'Repos prescrit par ton coach', body: `Repos ${when}`, url: 'plan', tag: `repos-${input.from}` }, req.log) : false;
    return { ...result, notified };
  });

  /** Modifie une séance / compétition / note (corps partiel). `eventId` : id Intervals.icu ou id de l'app. */
  app.put<{ Params: { id: string; eventId: string }; Body: unknown }>('/athletes/:id/events/:eventId', async (req) => {
    const { id, eventId } = req.params;
    checkEventId(id, eventId);
    const { me, by } = await access(req, id);
    const patch = validateEventPatch(req.body);
    await assertAthleteMay(id, eventId, by, patch);
    await enforceQuota(me.id, 'editCalendar');
    return { event: eventJson(await updateEvent(id, eventId, patch)) };
  });

  /** Supprime un événement (chez Intervals.icu aussi). Si Intervals.icu refuse, la ligne reste en erreur. */
  app.delete<{ Params: { id: string; eventId: string } }>('/athletes/:id/events/:eventId', async (req) => {
    const { id, eventId } = req.params;
    checkEventId(id, eventId);
    const { me, by } = await access(req, id);
    await assertAthleteMay(id, eventId, by, null);
    await enforceQuota(me.id, 'editCalendar');
    const result = await removeEvent(id, eventId);
    return result.removed ? { ok: true } : { ok: false, syncStatus: 'error', error: result.syncError };
  });

  /** Renvoie vers Intervals.icu un événement non synchronisé (ou supprimé là-bas). */
  app.post<{ Params: { id: string; eventId: string } }>('/athletes/:id/events/:eventId/resync', async (req) => {
    const { id, eventId } = req.params;
    checkEventId(id, eventId);
    const { me } = await access(req, id);
    await enforceQuota(me.id, 'editCalendar');
    return { event: eventJson(await resyncEvent(id, eventId)) };
  });

  /**
   * Envoi d'une séance au calendrier de plusieurs athlètes (coach). Contrôles A2
   * (blessures : pas d'envoi sans `force`). Un athlète = une ligne, recopiée vers Intervals.icu.
   */
  app.post<{ Body: AssignBody }>('/workouts', async (req) => {
    const me = requireUser(req);
    if (me.role !== 'coach') throw new Forbidden();
    const body = req.body ?? ({} as AssignBody);
    if (!Array.isArray(body.athleteIds) || body.athleteIds.length === 0) throw new BadRequest('athleteIds requis');
    if (typeof body.date !== 'string' || !DATE_RE.test(body.date)) throw new BadRequest('date invalide (AAAA-MM-JJ)');
    const workout = {
      date: body.date,
      name: validateString(body.name, 'name', 120),
      description: validateString(body.description, 'description', 4000),
      sport: validateSport(body.sport),
    };
    const team = new Set(await teamOf(me));
    const targets = clampArray(body.athleteIds, 50).filter((id): id is string => typeof id === 'string' && team.has(id));
    if (targets.length === 0) throw new BadRequest('Aucun athlète de ton équipe dans la sélection');
    // Avertissements « bloquants » (blessure en cours) : pas d'envoi sans `force` pour cet athlète.
    const check = validateWorkoutCheck({ ...workout, durationSec: body.durationSec, usesPower: body.usesPower, highIntensity: body.highIntensity });
    const forced = new Set(Array.isArray(body.force) ? clampArray(body.force, 50).filter((x): x is string => typeof x === 'string') : []);
    const checked = await Promise.all(targets.map(async (id) => ({ id, warnings: await warningsOfAthlete(id, check) })));
    const blocked = new Map<string, string>();
    for (const { id, warnings } of checked) {
      const block = warnings.find((w) => w.level === 'block');
      if (block && !forced.has(id)) blocked.set(id, block.title);
    }
    // Séance remplacée par athlète : ids validés, seulement pour les athlètes servis.
    const replaces = new Map<string, string>();
    if (body.replaces != null) {
      if (typeof body.replaces !== 'object' || Array.isArray(body.replaces)) throw new BadRequest('replaces invalide');
      for (const [athleteId, eventId] of Object.entries(body.replaces as Record<string, unknown>).slice(0, 50)) {
        if (typeof eventId !== 'string' || !EVENT_ID_RE.test(eventId) || !ATHLETE_ID_RE.test(athleteId)) throw new BadRequest('replaces invalide');
        if (targets.includes(athleteId)) replaces.set(athleteId, eventId);
      }
    }
    await enforceQuota(me.id, 'assignWorkout');

    const results = await Promise.all(
      targets.map(async (id) => {
        const blockedBy = blocked.get(id);
        if (blockedBy) return { id, ok: false as const, blocked: true as const, syncStatus: 'error' as const, error: blockedBy };
        try {
          const row = await createEvent(id, { kind: 'workout', ...workout, description: workout.description, racePriority: null, raceDistanceM: null, raceGoal: null, startTime: null, durationSec: null, targetRpe: null }, 'coach');
          // Remplacement : seulement une fois la nouvelle séance enregistrée, jamais avant
          // (un échec ne laisse donc pas l'athlète sans séance).
          const ref = replaces.get(id);
          let replaced: boolean | undefined;
          if (ref) {
            replaced = await replacePlannedWorkout(id, ref, workout.date).catch((err: unknown) => {
              req.log.warn({ err, athleteId: id }, 'workouts: remplacement impossible');
              return false;
            });
          }
          return {
            id,
            ok: row.syncStatus === 'synced',
            eventId: row.intervalsId ?? row.id,
            syncStatus: row.syncStatus,
            ...(replaced !== undefined ? { replaced } : {}),
            ...(row.syncError ? { error: row.syncError } : {}),
          };
        } catch (e) {
          req.log.warn({ err: e, athleteId: id }, 'workouts: envoi en échec');
          return { id, ok: false as const, syncStatus: 'error' as const, error: e instanceof Error ? e.message : 'Envoi impossible' };
        }
      }),
    );

    // Notification aux athlètes servis : n'échoue jamais l'envoi (appareil absent, push non configuré).
    let notified = 0;
    if (body.notify === true) {
      for (const r of results.filter((x) => x.ok)) {
        const payload = { title: 'Nouvelle séance de ton coach', body: `${workout.name} · ${formatDay(workout.date)}`, url: 'plan', tag: `seance-${workout.date}` };
        if (await notifyAthlete(r.id, payload, req.log)) notified++;
      }
    }
    return { results, notified };
  });

  /** Vue « Aujourd'hui » du coach : séances prévues, sorties faites et statut de chaque athlète de son équipe. */
  app.get<{ Querystring: { date?: string } }>('/team/today', async (req) => {
    const me = requireUser(req);
    if (me.role !== 'coach') throw new Forbidden();
    const date = req.query.date ?? parisToday();
    if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date))) throw new BadRequest('date invalide (AAAA-MM-JJ)');
    const athletes = await teamDay(clampArray(await teamOf(me), 50), date);
    return { date, athletes };
  });

  /** Planning d'équipe : calendrier sur une plage de dates. */
  app.get<{ Querystring: { from?: string; to?: string } }>('/team/calendar', async (req) => {
    const me = requireUser(req);
    if (me.role !== 'coach') throw new Forbidden();

    const { from, to } = req.query;
    if (!from || !to || !DATE_RE.test(from) || !DATE_RE.test(to) || from > to) {
      throw new BadRequest('from / to invalides (AAAA-MM-JJ)');
    }
    if ((Date.parse(to) - Date.parse(from)) / (24 * 60 * 60 * 1000) > 34) {
      throw new BadRequest('Période limitée à 34 jours');
    }

    const ids = clampArray(await teamOf(me), 50);
    const getGroupIdsForAthlete = async (athleteId: string) =>
      config.demoMode ? demoGetGroupIds(athleteId) : await getGroupIds(me.id, athleteId);

    return await teamCalendar(ids, from, to, getGroupIdsForAthlete);
  });

  /** Prochaines compétitions et objectifs de l'athlète. */
  app.get<{ Params: { id: string } }>('/athletes/:id/goals', async (req) => {
    const { id } = req.params;
    await access(req, id);
    const store = await calendarStoreFor(id);
    const [races, goals] = await Promise.all([store.races(parisToday()), store.goals()]);
    return { races: races.map(raceJson), goals: goals.map(goalJson) };
  });

  app.post<{ Params: { id: string }; Body: unknown }>('/athletes/:id/goals', async (req, reply) => {
    const { id } = req.params;
    const { by } = await access(req, id);
    const input = validateGoalInput(req.body) as GoalInput;
    const store = await calendarStoreFor(id);
    if (input.raceId && !(await store.raceExists(input.raceId))) throw new BadRequest('Compétition introuvable');
    const goal = await store.insertGoal(input, by, CALENDAR_LIMITS.maxGoals);
    if (!goal) throw new Conflict(`${CALENDAR_LIMITS.maxGoals} objectifs au plus : supprime-en un ancien`);
    reply.code(201);
    return goalJson(goal);
  });

  app.put<{ Params: { id: string; goalId: string }; Body: unknown }>('/athletes/:id/goals/:goalId', async (req) => {
    const { id } = req.params;
    const goalId = validateUuid(req.params.goalId, 'goalId');
    await access(req, id);
    const store = await calendarStoreFor(id);
    const current = await store.goal(goalId);
    if (!current) throw new NotFound('Objectif introuvable');
    const patch = validateGoalInput(req.body, true);
    if (patch.raceId && !(await store.raceExists(patch.raceId))) throw new BadRequest('Compétition introuvable');
    const merged: GoalInput = {
      title: current.title,
      metric: current.metric,
      targetValue: current.targetValue,
      dueDay: current.dueDay,
      raceId: current.raceId,
      achievedOn: current.achievedOn,
      note: current.note,
      ...patch,
    };
    const goal = await store.updateGoal(goalId, merged);
    if (!goal) throw new NotFound('Objectif introuvable');
    return goalJson(goal);
  });

  app.delete<{ Params: { id: string; goalId: string } }>('/athletes/:id/goals/:goalId', async (req) => {
    const { id } = req.params;
    const goalId = validateUuid(req.params.goalId, 'goalId');
    await access(req, id);
    const store = await calendarStoreFor(id);
    if (!(await store.deleteGoal(goalId))) throw new NotFound('Objectif introuvable');
    return { ok: true };
  });
}

