/**
 * Helpers de validation pour borner les entrées des routes API.
 * Toutes les valeurs hors bornes sont coupées en silence (clamp) plutôt
 * que rejetées : c'est plus tolérant pour les clients et ça évite les
 * 400 à répétition tout en empêchant les abus de cache.
 */

/** Erreur HTTP typée : le setErrorHandler global la formate en { error, reqId }. */
export class HttpError extends Error {
  constructor(public statusCode: number, message: string) { super(message); }
}

export class BadRequest extends HttpError {
  constructor(message: string) { super(400, message); }
}

export class Unauthorized extends HttpError {
  constructor(message = 'Unauthorized') { super(401, message); }
}

export class Forbidden extends HttpError {
  constructor(message = 'Réservé au coach') { super(403, message); }
}

export class NotFound extends HttpError {
  constructor(message = 'Not found') { super(404, message); }
}

export class Conflict extends HttpError {
  constructor(message = 'Conflict') { super(409, message); }
}

export class Gone extends HttpError {
  constructor(message = 'Gone') { super(410, message); }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Identifiant d'athlète Intervals.icu (même contrainte que users.intervals_athlete_id). */
export const ATHLETE_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

/** Date du calendrier (AAAA-MM-JJ). */
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateUuid(input: unknown, name = 'id'): string {
  if (typeof input !== 'string' || !UUID_RE.test(input)) throw new BadRequest(`${name} invalide`);
  return input;
}

/** Limite la longueur d'une chaîne libre. Lève si trop long. */
export function validateString(input: string, name: string, max: number, min = 1): string {
  const s = String(input ?? '').trim();
  if (s.length < min) throw new BadRequest(`${name} requis (min ${min} car.)`);
  if (s.length > max) throw new BadRequest(`${name} trop long (max ${max} car.)`);
  return s;
}

/** Borne un entier. Retourne fallback si NaN. */
export function clampInt(input: unknown, fallback: number, min: number, max: number): number {
  const n = Number(input);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/** Valide qu'une string est dans un set d'allowlist. */
export function validateEnum<T extends string>(input: unknown, allowed: readonly T[], fallback: T): T {
  if (typeof input === 'string' && (allowed as readonly string[]).includes(input)) {
    return input as T;
  }
  return fallback;
}

/** Coupe un tableau à une taille max. */
export function clampArray<T>(arr: T[], max: number): T[] {
  return arr.slice(0, max);
}

/** Identifiant de sortie Intervals.icu (« i12345 », ou id numérique d'une sortie importée). */
export const ACTIVITY_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
