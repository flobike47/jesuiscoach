import type { FastifyInstance } from 'fastify';
import { access } from './calendar.js';
import { calendarStoreFor, nameOf } from '../calendarService.js';
import { requireUser } from '../auth.js';
import { teamOf } from '../sources.js';
import { clampArray } from '../validation.js';
import { createSeries, listSeries, plannedDays, rowsFrom, stopSeriesFrom, updateSeriesFrom } from '../seriesService.js';
import { parisToday } from '../lib/calendar.js';
import { SERIES_LIMITS, validateSeriesInput, validateSeriesPatch } from '../lib/series.js';
import { enforceQuota } from '../ratelimit.js';
import { BadRequest, DATE_RE, Forbidden, NotFound, validateUuid } from '../validation.js';

/**
 * Séances récurrentes (série enregistrée) d'un athlète : création, liste,
 * modification « celle-ci et les suivantes », arrêt. Accès comme le
 * calendrier (l'athlète lui-même ou son coach, 404 sinon). Chaque occurrence
 * est une écriture chez Intervals.icu : quota débité d'avance pour toutes.
 */

function fromDay(q: string | undefined): string {
  const today = parisToday();
  if (q === undefined) return today;
  if (!DATE_RE.test(q) || Number.isNaN(Date.parse(q))) throw new BadRequest('from invalide (AAAA-MM-JJ)');
  return q < today ? today : q;
}

export async function registerSeriesRoutes(app: FastifyInstance) {
  /** Séries en cours de toute l'équipe (coach) : onglet Séances › Récurrences. Lecture de la base seulement. */
  app.get('/team/series', async (req) => {
    const me = requireUser(req);
    if (me.role !== 'coach') throw new Forbidden();
    const ids = clampArray(await teamOf(me), 50);
    const lists = await Promise.all(
      ids.map(async (athleteId) => {
        const [name, series] = await Promise.all([nameOf(athleteId).catch(() => athleteId), listSeries(athleteId).catch(() => [])]);
        return series.map((s) => ({ ...s, athleteId, athleteName: name }));
      }),
    );
    return { series: lists.flat().sort((a, b) => a.startDay.localeCompare(b.startDay) || a.athleteName.localeCompare(b.athleteName, 'fr')) };
  });

  /** Séries en cours de l'athlète (occurrences à venir comptées). */
  app.get<{ Params: { id: string } }>('/athletes/:id/series', async (req) => {
    await access(req, req.params.id);
    return { series: await listSeries(req.params.id) };
  });

  /** Crée une série et ses occurrences ; les jours de repos, d'indisponibilité ou de blessure sont sautés. */
  app.post<{ Params: { id: string }; Body: unknown }>('/athletes/:id/series', async (req, reply) => {
    const { id } = req.params;
    const { me, by } = await access(req, id);
    const input = validateSeriesInput(req.body);
    // Toutes les écritures débitées d'avance : rien ne part si elles ne tiennent pas dans le quota.
    const { kept } = await plannedDays(id, input);
    await enforceQuota(me.id, 'assignWorkout', Math.max(1, kept.length));
    reply.code(201);
    return createSeries(id, input, by);
  });

  /** « Celle-ci et les suivantes » : modifie le gabarit et les occurrences non détachées à partir de `from`. */
  app.put<{ Params: { id: string; seriesId: string }; Querystring: { from?: string }; Body: unknown }>('/athletes/:id/series/:seriesId', async (req) => {
    const { id } = req.params;
    const seriesId = validateUuid(req.params.seriesId, 'seriesId');
    const { me, by } = await access(req, id);
    const series = await (await calendarStoreFor(id)).series(seriesId);
    if (!series) throw new NotFound('Série introuvable');
    if (by === 'athlete' && series.createdBy === 'coach') throw new Forbidden('Série prévue par ton coach : seul ton coach la modifie.');
    const patch = validateSeriesPatch(req.body, series.kind);
    const rows = await rowsFrom(id, seriesId, fromDay(req.query.from), false);
    if (rows.length > SERIES_LIMITS.maxOccurrences) throw new BadRequest('Trop d’occurrences à modifier d’un coup : réduis la période.');
    await enforceQuota(me.id, 'editCalendar', Math.max(1, rows.length));
    return updateSeriesFrom(id, seriesId, patch, rows);
  });

  /** Arrête la série à partir de `from` : ses occurrences à venir sont supprimées (aussi chez Intervals.icu). */
  app.delete<{ Params: { id: string; seriesId: string }; Querystring: { from?: string } }>('/athletes/:id/series/:seriesId', async (req) => {
    const { id } = req.params;
    const seriesId = validateUuid(req.params.seriesId, 'seriesId');
    const { me, by } = await access(req, id);
    const series = await (await calendarStoreFor(id)).series(seriesId);
    if (!series) throw new NotFound('Série introuvable');
    if (by === 'athlete' && series.createdBy === 'coach') throw new Forbidden('Série prévue par ton coach : seul ton coach l’arrête.');
    const from = fromDay(req.query.from);
    const rows = await rowsFrom(id, seriesId, from, true);
    await enforceQuota(me.id, 'editCalendar', Math.max(1, rows.length));
    return stopSeriesFrom(id, seriesId, from, rows);
  });
}
