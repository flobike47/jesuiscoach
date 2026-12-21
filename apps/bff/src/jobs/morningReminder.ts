import type { FastifyBaseLogger } from 'fastify';
import { config } from '../config.js';
import { morningReminderTargets } from '../db/morningRepo.js';
import { isoDay } from '../lib/summary.js';
import type { PushPayload } from '../push.js';
import { redisGate, type Gate } from './forme.js';
import { pushNotify, type Notify } from './sync.js';

/**
 * Rappel du ressenti du matin : une notification par athlète et par jour,
 * entre 8 h et 11 h (heure de Paris : l'app n'enregistre pas le fuseau des
 * athlètes), seulement s'il a donné l'accord santé, a un appareil abonné et
 * n'a encore rien saisi. Aucune donnée de santé dans la notification (elle
 * passe par les services de push d'Apple, Google…).
 */

const TICK_MS = 10 * 60 * 1000;
const WINDOW_START_HOUR = 8;
const WINDOW_END_HOUR = 11;
/** Au plus un rappel par athlète et par jour, même si le BFF redémarre. */
const ONCE_PER_DAY_SECS = 36 * 60 * 60;
const TIME_ZONE = 'Europe/Paris';

export const MORNING_REMINDER: PushPayload = {
  title: 'Comment tu te sens ce matin ?',
  body: '5 questions pour ajuster le conseil du jour.',
  url: 'recuperation',
  tag: 'morning-checkin',
};

/** Heure locale (0-23) à Paris. */
export function parisHour(now: Date): number {
  // formatToParts : le texte formaté (« 08 h » en français) ne se convertit pas en nombre.
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  return Number(parts.find((p) => p.type === 'hour')?.value);
}

/** Un passage : renvoie le nombre de rappels envoyés. Hors de la fenêtre du matin, rien. */
export async function runMorningReminder(
  notify: Notify,
  now = new Date(),
  gate: Gate = redisGate,
  targetsOf: (day: string) => Promise<string[]> = morningReminderTargets,
): Promise<number> {
  const hour = parisHour(now);
  if (hour < WINDOW_START_HOUR || hour >= WINDOW_END_HOUR) return 0;
  // Entre 8 h et 11 h à Paris, le jour UTC est celui de Paris (le jour du ressenti).
  const day = isoDay(now);
  let sent = 0;
  for (const userId of await targetsOf(day)) {
    if (!(await gate(`morning:remind:${userId}:${day}`, ONCE_PER_DAY_SECS))) continue;
    await notify([userId], MORNING_REMINDER);
    sent++;
  }
  return sent;
}

/** Démarre le rappel (toutes les 10 min). Désactivé en mode démo (aucun compte en base). */
export function startMorningReminder(log: FastifyBaseLogger): () => void {
  if (config.demoMode) return () => undefined;
  const notify = pushNotify(log);
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const sent = await runMorningReminder(notify);
      if (sent) log.info({ sent }, 'ressenti du matin : rappels envoyés');
    } catch (err) {
      log.warn({ err }, 'ressenti du matin : rappel en échec');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, TICK_MS);
  timer.unref();
  return () => clearInterval(timer);
}
