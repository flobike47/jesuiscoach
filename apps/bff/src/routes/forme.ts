import type { FastifyInstance } from 'fastify';
import { requireUser } from '../auth.js';
import { formeOf } from '../forme.js';
import { assertCanView } from '../sources.js';
import { ATHLETE_ID_RE, BadRequest } from '../validation.js';

/**
 * Onglet « Forme » : récupération, sommeil, charge et conseil du jour.
 * Accès : l'athlète lui-même ou son coach (`assertCanView`, 404 sinon).
 * Aucune requête Intervals.icu en plus : la wellness lue est celle déjà en
 * cache pour l'écran Équipe et la fiche athlète.
 */
export async function registerFormeRoutes(app: FastifyInstance) {
  app.get<{ Params: { id: string } }>('/athletes/:id/forme', async (req) => {
    const me = requireUser(req);
    const id = req.params.id;
    if (!ATHLETE_ID_RE.test(id)) throw new BadRequest('id invalide');
    await assertCanView(me, id);
    return formeOf(id);
  });
}
