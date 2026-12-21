import type { FastifyInstance } from 'fastify';
import { requireUser } from '../auth.js';
import { formeOf } from '../forme.js';
import { parseAnswers } from '../lib/morning.js';
import { isoDay } from '../lib/summary.js';
import { saveMorning } from '../morningStore.js';
import { assertCanView } from '../sources.js';
import { ATHLETE_ID_RE, BadRequest } from '../validation.js';

/**
 * Onglet « Récupération » : récupération, ressenti, sommeil, charge et conseil
 * du jour. Accès : l'athlète lui-même ou son coach (`assertCanView`, 404
 * sinon). Aucune requête Intervals.icu en plus : la wellness et le calendrier
 * lus sont ceux déjà en cache pour l'écran Équipe et « Aujourd'hui ».
 */

const DAY = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Note facultative : espaces retirés, 500 caractères au plus, vide = pas de note. */
const noteOf = (note: unknown): string | null => (note == null ? null : String(note).trim().slice(0, 500) || null);

export async function registerFormeRoutes(app: FastifyInstance) {
  app.get<{ Params: { id: string } }>('/athletes/:id/forme', async (req) => {
    const me = requireUser(req);
    const id = req.params.id;
    if (!ATHLETE_ID_RE.test(id)) throw new BadRequest('id invalide');
    await assertCanView(me, id);
    return formeOf(id, new Date(), (err) => req.log.warn({ err }, 'séance prévue illisible : écran Récupération sans elle'));
  });

  /**
   * Ressenti du matin de l'athlète connecté (identité issue de la session) :
   * le dernier saisi du jour remplace le précédent. 409 sans accord santé.
   * Rien n'est envoyé à Intervals.icu : la donnée reste dans l'app.
   */
  app.post<{ Body: Record<string, unknown> }>('/me/morning', async (req) => {
    const me = requireUser(req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    // Jour local de l'athlète : accepté à ± 1 jour du jour serveur (fuseaux).
    const day = body.day;
    if (typeof day !== 'string' || !DATE_RE.test(day) || Math.abs(Date.parse(day) - Date.parse(isoDay(new Date()))) > DAY) {
      throw new BadRequest('day invalide (aujourd’hui, AAAA-MM-JJ)');
    }
    const answers = parseAnswers(body);
    if (typeof answers === 'string') throw new BadRequest(answers);
    const morning = { day, ...answers, note: noteOf(body.note) };
    await saveMorning(me, morning);
    return { morning };
  });
}
