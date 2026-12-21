import { db } from './index.js';
import { lockHealthConsent } from './careRepo.js';
import type { MorningCheckin } from '../lib/morning.js';

/**
 * Ressenti du matin (migration 022). Donnée de santé : écrite seulement avec
 * l'accord santé, verrouillé pendant l'écriture (un retrait simultané, qui
 * efface ces lignes, attend ou passe avant et l'écriture est refusée).
 * Toujours filtré par l'athlète : c'est la barrière d'isolation.
 */

const COLS = `to_char(m.day, 'YYYY-MM-DD') as day, m.soreness, m.fatigue, m.stress, m.mood, m.motivation, m.note`;

/** Enregistre (ou remplace) le ressenti du jour ; Conflict (409) sans accord santé. */
export async function upsertMorning(userId: string, m: MorningCheckin): Promise<void> {
  await db().transaction(async (tx) => {
    await lockHealthConsent(tx, userId);
    await tx.query(
      `insert into morning_checkins (user_id, day, soreness, fatigue, stress, mood, motivation, note, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, now())
       on conflict (user_id, day) do update
         set soreness = excluded.soreness, fatigue = excluded.fatigue, stress = excluded.stress, mood = excluded.mood,
             motivation = excluded.motivation, note = excluded.note, updated_at = now()`,
      [userId, m.day, m.soreness, m.fatigue, m.stress, m.mood, m.motivation, m.note],
    );
  });
}

/**
 * Ressentis d'un athlète (ID Intervals.icu) entre deux dates, du plus récent
 * au plus ancien. Rien sans accord santé (une ligne ne survit pas à un
 * retrait, mais la lecture le vérifie aussi).
 */
export async function morningOf(athleteId: string, from: string, to: string): Promise<MorningCheckin[]> {
  const { rows } = await db().query<MorningCheckin>(
    `select ${COLS}
     from morning_checkins m
     join users u on u.id = m.user_id
     join data_sharing d on d.user_id = u.id and d.health_consent_at is not null
     where u.intervals_athlete_id = $1 and m.day between $2 and $3
     order by m.day desc`,
    [athleteId, from, to],
  );
  return rows;
}

/**
 * Athlètes à qui rappeler le ressenti ce matin : accord santé donné, au moins
 * un appareil abonné aux notifications, rien saisi pour `day`.
 */
export async function morningReminderTargets(day: string): Promise<string[]> {
  const { rows } = await db().query<{ id: string }>(
    `select u.id
     from users u
     join data_sharing d on d.user_id = u.id and d.health_consent_at is not null
     where u.role = 'athlete'
       and exists (select 1 from push_subscriptions p where p.user_id = u.id)
       and not exists (select 1 from morning_checkins m where m.user_id = u.id and m.day = $1)
     order by u.id`,
    [day],
  );
  return rows.map((r) => r.id);
}
