import { db } from './index.js';

/**
 * Partages de données de santé décidés par l'athlète (migration 015).
 * Toujours filtrés par `user_id` de l'athlète : c'est la seule barrière
 * d'isolation (pas de RLS).
 */

const toIso = (v: unknown): string | null => (v == null ? null : new Date(v as string | Date).toISOString());

/** Date depuis laquelle l'athlète partage la courbe de son poids avec son coach ; null = non partagé. */
export async function weightSharedSince(userId: string): Promise<string | null> {
  const { rows } = await db().query<{ weight_shared_at: unknown }>('select weight_shared_at from data_sharing where user_id = $1', [userId]);
  return toIso(rows[0]?.weight_shared_at);
}

/**
 * Accorde ou retire le partage, en une seule instruction. Un accord déjà
 * donné garde sa date d'origine ; un retrait remet la colonne à null.
 */
export async function setWeightShared(userId: string, shared: boolean): Promise<string | null> {
  const { rows } = await db().query<{ weight_shared_at: unknown }>(
    `insert into data_sharing (user_id, weight_shared_at, updated_at)
     values ($1, case when $2::boolean then now() else null end, now())
     on conflict (user_id) do update
       set weight_shared_at = case when $2::boolean then coalesce(data_sharing.weight_shared_at, now()) else null end,
           updated_at = now()
     returning weight_shared_at`,
    [userId, shared],
  );
  return toIso(rows[0]?.weight_shared_at);
}

/** Date depuis laquelle l'athlète autorise l'enregistrement de ses blessures ; null = pas d'accord. */
export async function healthConsentSince(userId: string): Promise<string | null> {
  const { rows } = await db().query<{ health_consent_at: unknown }>('select health_consent_at from data_sharing where user_id = $1', [userId]);
  return toIso(rows[0]?.health_consent_at);
}

/**
 * Donne ou retire l'accord pour les données de santé. Un accord déjà donné
 * garde sa date. Un retrait efface aussi toutes les blessures et tous les
 * ressentis du matin de l'athlète,
 * dans la même transaction : plus d'accord, plus de donnée.
 */
export async function setHealthConsent(userId: string, consent: boolean): Promise<string | null> {
  return db().transaction(async (tx) => {
    const { rows } = await tx.query<{ health_consent_at: unknown }>(
      `insert into data_sharing (user_id, health_consent_at, updated_at)
       values ($1, case when $2::boolean then now() else null end, now())
       on conflict (user_id) do update
         set health_consent_at = case when $2::boolean then coalesce(data_sharing.health_consent_at, now()) else null end,
             updated_at = now()
       returning health_consent_at`,
      [userId, consent],
    );
    if (!consent) {
      await tx.query('delete from injuries where user_id = $1', [userId]);
      await tx.query('delete from morning_checkins where user_id = $1', [userId]);
    }
    return toIso(rows[0]?.health_consent_at);
  });
}
