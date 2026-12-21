import type { FastifyInstance } from 'fastify';
import { requireUser } from '../auth.js';
import { invalidateKeys } from '../cache.js';
import { config } from '../config.js';
import { appFitness, storeOf, withAppLoad } from '../activityStore.js';
import { setupStatus } from '../lib/setup.js';
import { isoDay, summarize } from '../lib/summary.js';
import { readCalendar } from '../calendarService.js';
import { enforceQuota } from '../ratelimit.js';
import { listCheckins, saveCheckin, sourceFor } from '../sources.js';
import { listMorning } from '../morningStore.js';
import { healthConsent } from '../sharingStore.js';
import { ACTIVITY_ID_RE, BadRequest } from '../validation.js';
import { saveActivityFeedback } from '../activityFeedback.js';

/**
 * Parcours de l'athlète connecté (« Aujourd'hui ») : ses propres données
 * uniquement — l'identité vient de la session, jamais d'un paramètre.
 */

const DAY = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Lundi de la semaine de `d` (UTC). */
function mondayOf(d: Date): Date {
  const offset = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - offset));
}

interface CheckinBody {
  day?: string;
  feeling?: number;
  rpe?: number | null;
  note?: string | null;
}

interface FeedbackBody {
  feeling?: number | null;
  rpe?: number | null;
  note?: string | null;
}

/** Note facultative : espaces retirés, 500 caractères au plus, vide = pas de note. */
const noteOf = (note: unknown): string | null => (note == null ? null : String(note).trim().slice(0, 500) || null);

export async function registerAthleteRoutes(app: FastifyInstance) {
  /**
   * « Bien démarrer » : réglages de connexion de l'utilisateur connecté (Garmin
   * direct, envoi des séances). Lu dans le profil en cache (6 h) ; `refresh=1`
   * (bouton « Revérifier ») relit Intervals.icu, borné par le quota de synchro manuelle.
   */
  app.get<{ Querystring: { refresh?: string } }>('/me/setup', async (req) => {
    const me = requireUser(req);
    if (req.query.refresh === '1' && !config.demoMode) {
      await enforceQuota(me.id, 'manualSync');
      await invalidateKeys(`icu:athlete:${me.athleteId}:*`);
    }
    const src = await sourceFor(me.athleteId);
    return setupStatus(await src.athlete(me.athleteId));
  });

  app.get('/me/today', async (req) => {
    const me = requireUser(req);
    const id = me.athleteId;
    const now = new Date();
    const today = isoDay(now);
    const tomorrow = isoDay(new Date(now.getTime() + DAY));
    const monday = mondayOf(now);
    const sunday = new Date(monday.getTime() + 6 * DAY);
    const src = await sourceFor(id);
    // Le calendrier de l'app (repos prescrit, types de séance, heures, séries), pas les événements
    // bruts d'Intervals.icu : mêmes lectures (sorties et événements de la semaine), en cache.
    const [info, wellness, calendar, checkins, consent, morning] = await Promise.all([
      src.athlete(id),
      // 90 jours : la forme calculée par l'app part de la wellness de J−90.
      src.wellness(id, isoDay(new Date(now.getTime() - 90 * DAY)), today),
      readCalendar(id, isoDay(monday), isoDay(new Date(sunday.getTime() + DAY))),
      listCheckins(id, today, today),
      healthConsent(id),
      listMorning(id, today, today, now),
    ]);
    const { activities, events } = calendar;
    // Charge de l'app quand elle existe (sinon celle d'Intervals.icu), sortie par sortie.
    const store = await storeOf(id, src, now);
    const shownActivities = await withAppLoad(store, activities, isoDay(monday), isoDay(new Date(sunday.getTime() + DAY)));
    const workouts = events.filter((e) => e.category === 'WORKOUT');
    const week = Array.from({ length: 7 }, (_, i) => {
      const date = isoDay(new Date(monday.getTime() + i * DAY));
      const dayActivities = shownActivities.filter((a) => a.start_date_local.startsWith(date));
      return {
        date,
        planned: workouts.filter((e) => e.start_date_local.startsWith(date)).map((e) => e.name ?? 'Séance'),
        load: dayActivities.reduce((s, a) => s + (a.icu_training_load ?? 0), 0),
        done: dayActivities.length > 0,
      };
    });
    const app = store ? await appFitness(store, isoDay(new Date(now.getTime() - 90 * DAY)), today, wellness) : null;
    const summary = summarize(info, app?.wellness ?? wellness, activities, events, now);

    // Séances du jour (dans l'ordre de la journée) et appariement fait par readCalendar (matchPlan).
    const todayWorkouts = workouts.filter((e) => e.start_date_local.startsWith(today));
    const todayActivities = shownActivities.filter((a) => a.start_date_local.startsWith(today));
    const todayIds = new Set(todayWorkouts.map((e) => String(e.id)));
    const doneEventIds = calendar.doneEventIds.filter((x) => todayIds.has(x));
    // Repos prescrit par le coach et débriefings du jour : l'athlète les voit sur son écran.
    const restEvent = events.find((e) => e.kind === 'rest' && e.start_date_local.startsWith(today));
    const meetings = events.filter((e) => e.kind === 'meeting' && e.start_date_local.startsWith(today));

    // FTP depuis les réglages de sport : celle du vélo (`ftp`, historique) et celle de
    // la course (capteur de puissance), pour afficher chaque séance avec la sienne.
    const ftpOfSport = (sport: string) => info.sportSettings?.find((s) => s.types?.includes(sport))?.ftp ?? null;
    const ftp = ftpOfSport('Ride');

    return {
      today,
      name: me.name,
      ftp,
      ftpBySport: { Ride: ftp, Run: ftpOfSport('Run') },
      workouts: todayWorkouts,
      activitiesToday: todayActivities,
      doneEventIds,
      rest: restEvent ? { name: restEvent.name ?? 'Repos', description: restEvent.description ?? null } : null,
      meetings,
      tomorrow: workouts.filter((e) => e.start_date_local.startsWith(tomorrow)),
      week,
      form: { fitness: summary.fitness, fatigue: summary.fatigue, form: summary.form },
      checkin: checkins[0] ?? null,
      // Le matin, la carte de ressenti est celle de l'onglet Récupération (accord santé requis).
      healthConsent: consent != null,
      morning: morning[0] ?? null,
    };
  });

  app.post<{ Body: CheckinBody }>('/me/checkins', async (req) => {
    const me = requireUser(req);
    const body = req.body ?? {};
    // Jour local de l'athlète : accepté à ± 1 jour du jour serveur (fuseaux).
    const day = body.day;
    if (typeof day !== 'string' || !DATE_RE.test(day) || Math.abs(Date.parse(day) - Date.parse(isoDay(new Date()))) > DAY) {
      throw new BadRequest('day invalide (aujourd’hui, AAAA-MM-JJ)');
    }
    const feeling = body.feeling;
    if (!Number.isInteger(feeling) || (feeling as number) < 1 || (feeling as number) > 5) throw new BadRequest('feeling entre 1 et 5');
    const rpe = body.rpe ?? null;
    if (rpe !== null && (!Number.isInteger(rpe) || rpe < 1 || rpe > 10)) throw new BadRequest('rpe entre 1 et 10');
    const note = noteOf(body.note);
    const checkin = { day, feeling: feeling as number, rpe, note };
    await saveCheckin(me, checkin);
    return { checkin };
  });

  /**
   * Ressenti sur une de SES sorties (détail d'une sortie réalisée). Ressenti et
   * effort partent aussi sur la sortie Intervals.icu ; la note reste dans l'app.
   */
  app.put<{ Params: { activityId: string }; Body: FeedbackBody }>('/me/activities/:activityId/feedback', async (req) => {
    const me = requireUser(req);
    const { activityId } = req.params;
    if (!ACTIVITY_ID_RE.test(activityId)) throw new BadRequest('id de sortie invalide');
    const body = req.body ?? {};
    const feeling = body.feeling ?? null;
    if (feeling !== null && (!Number.isInteger(feeling) || feeling < 1 || feeling > 5)) throw new BadRequest('feeling entre 1 et 5');
    const rpe = body.rpe ?? null;
    if (rpe !== null && (!Number.isInteger(rpe) || rpe < 1 || rpe > 10)) throw new BadRequest('rpe entre 1 et 10');
    const note = noteOf(body.note);
    if (feeling === null && rpe === null && note === null) throw new BadRequest('Ressenti, effort ou note : au moins un des trois');
    return { feedback: await saveActivityFeedback(me, activityId, { feeling, rpe, note }, req.log) };
  });
}
