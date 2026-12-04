import { gunzipSync } from 'node:zlib';

/**
 * Lecture minimale d'un fichier FIT (Garmin, Coros, Wahoo, MyWhoosh, Zwift…) :
 * seulement les tours (message « lap ») et le départ de la séance. Le format
 * est public (protocole FIT) ; le SDK officiel de Garmin, sous licence
 * propriétaire, n'est pas embarqué. Le fichier est lu en mémoire puis jeté :
 * rien d'autre (positions GPS comprises) n'en est extrait.
 */

/** Intensité déclarée par le compteur pour un tour (étape de séance). */
export type FitIntensity = 'active' | 'rest' | 'warmup' | 'cooldown' | 'recovery' | 'interval' | 'other';
/** Ce qui a fermé le tour : bouton, étape de séance (temps, distance), auto-lap, fin de séance… */
export type FitLapTrigger = 'manual' | 'time' | 'distance' | 'position' | 'session_end' | 'fitness_equipment';

export interface FitLap {
  /** Début, en secondes depuis le départ de la sortie (même repère que les courbes). */
  start: number;
  /** Durée écoulée (pauses comprises) et durée chronométrée, en secondes. */
  elapsed: number;
  timer: number;
  distance: number | null;
  watts: number | null;
  heartrate: number | null;
  cadence: number | null;
  /** Vitesse moyenne en m/s. */
  speed: number | null;
  intensity: FitIntensity | null;
  trigger: FitLapTrigger | null;
  /** Étape de la séance structurée (Garmin, Coros…), null hors séance. */
  step: number | null;
}

/** Secondes entre l'époque Unix et l'époque FIT (31/12/1989 00:00 UTC). */
export const FIT_EPOCH_OFFSET = 631065600;

const MSG = { session: 18, lap: 19, record: 20 } as const;
const F = {
  timestamp: 253,
  startTime: 2,
  totalElapsedTime: 7,
  totalTimerTime: 8,
  totalDistance: 9,
  avgSpeed: 13,
  avgHeartRate: 15,
  avgCadence: 17,
  avgPower: 19,
  intensity: 23,
  lapTrigger: 24,
  wktStepIndex: 71,
  enhancedAvgSpeed: 110,
} as const;

const INTENSITY: FitIntensity[] = ['active', 'rest', 'warmup', 'cooldown', 'recovery', 'interval', 'other'];
const TRIGGER: FitLapTrigger[] = ['manual', 'time', 'distance', 'position', 'position', 'position', 'position', 'session_end', 'fitness_equipment'];

/** Garde-fous contre un fichier malformé ou démesuré. */
const MAX_LAPS = 1000;

interface FieldDef {
  num: number;
  size: number;
}
interface Definition {
  global: number;
  little: boolean;
  fields: FieldDef[];
  /** Octets des champs « développeur » (applis tierces), sautés. */
  devBytes: number;
  size: number;
}

type Values = Map<number, number | null>;

/** Entier non signé de 1, 2 ou 4 octets ; la valeur « invalide » du FIT (tous les bits à 1) devient null. */
function readUint(buf: Uint8Array, at: number, size: number, little: boolean): number | null {
  const view = new DataView(buf.buffer, buf.byteOffset + at, size);
  let v: number;
  if (size === 1) v = view.getUint8(0);
  else if (size === 2) v = view.getUint16(0, little);
  else if (size === 4) v = view.getUint32(0, little);
  else return null; // tableau ou type non attendu pour les champs lus ici
  const invalid = size === 1 ? 0xff : size === 2 ? 0xffff : 0xffffffff;
  return v === invalid ? null : v;
}

/** Décompresse au besoin (gzip). null : pas un fichier FIT (TCX, GPX, ZIP…). */
function fitBytes(input: Uint8Array): Uint8Array | null {
  let buf = input;
  if (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    try {
      buf = new Uint8Array(gunzipSync(buf));
    } catch {
      return null;
    }
  }
  if (buf.length < 14) return null;
  const headerSize = buf[0];
  if ((headerSize !== 12 && headerSize !== 14) || String.fromCharCode(buf[8], buf[9], buf[10], buf[11]) !== '.FIT') return null;
  return buf;
}

/**
 * Tours d'un fichier FIT, dans l'ordre. null si ce n'est pas un FIT lisible.
 * Seul le premier fichier d'un FIT chaîné est lu.
 */
export function readFitLaps(input: Uint8Array): FitLap[] | null {
  const buf = fitBytes(input);
  if (!buf) return null;
  try {
    return parse(buf);
  } catch {
    return null;
  }
}

function parse(buf: Uint8Array): FitLap[] | null {
  const headerSize = buf[0];
  const dataSize = new DataView(buf.buffer, buf.byteOffset + 4, 4).getUint32(0, true);
  const end = Math.min(buf.length, headerSize + dataSize);
  const defs = new Map<number, Definition>();
  const laps: Values[] = [];
  let sessionStart: number | null = null;
  let firstRecord: number | null = null;
  let lastTimestamp = 0;
  let at = headerSize;

  while (at < end) {
    const header = buf[at++];
    let local: number;
    let compressedTime: number | null = null;
    if (header & 0x80) {
      // En-tête compressé : type local sur 2 bits, décalage de temps sur 5 bits.
      local = (header >> 5) & 0x03;
      const offset = header & 0x1f;
      compressedTime = (lastTimestamp & ~0x1f) + offset + (offset < (lastTimestamp & 0x1f) ? 0x20 : 0);
      lastTimestamp = compressedTime;
    } else if (header & 0x40) {
      // Définition : architecture, n° de message global, champs (+ champs développeur).
      local = header & 0x0f;
      const little = buf[at + 1] === 0;
      const global = new DataView(buf.buffer, buf.byteOffset + at + 2, 2).getUint16(0, little);
      const count = buf[at + 4];
      at += 5;
      const fields: FieldDef[] = [];
      for (let i = 0; i < count; i++, at += 3) fields.push({ num: buf[at], size: buf[at + 1] });
      let devBytes = 0;
      if (header & 0x20) {
        const devCount = buf[at++];
        for (let i = 0; i < devCount; i++, at += 3) devBytes += buf[at + 1];
      }
      const size = fields.reduce((s, f) => s + f.size, 0) + devBytes;
      defs.set(local, { global, little, fields, devBytes, size });
      if (at > end) return null;
      continue;
    } else {
      local = header & 0x0f;
    }

    const def = defs.get(local);
    if (!def) return null; // donnée sans définition : fichier corrompu
    if (at + def.size > end) return null;
    const wanted = def.global === MSG.lap || def.global === MSG.session || def.global === MSG.record;
    const values: Values = new Map();
    let p = at;
    for (const f of def.fields) {
      if (wanted || f.num === F.timestamp) values.set(f.num, readUint(buf, p, f.size, def.little));
      p += f.size;
    }
    at += def.size;

    const ts = values.get(F.timestamp) ?? compressedTime;
    if (ts != null) lastTimestamp = ts;
    if (def.global === MSG.lap) {
      if (compressedTime != null && !values.has(F.timestamp)) values.set(F.timestamp, compressedTime);
      laps.push(values);
      if (laps.length > MAX_LAPS) return null;
    } else if (def.global === MSG.session) {
      sessionStart ??= values.get(F.startTime) ?? null;
    } else if (def.global === MSG.record && firstRecord == null && ts != null) {
      firstRecord = ts;
    }
  }

  // Départ de la sortie : celui de la séance, sinon le premier point, sinon le premier tour.
  const t0 = sessionStart ?? firstRecord ?? laps.map((l) => l.get(F.startTime)).find((v) => v != null) ?? null;
  if (t0 == null) return [];
  return laps.flatMap((l) => lapOf(l, t0));
}

function lapOf(v: Values, t0: number): FitLap[] {
  const start = v.get(F.startTime);
  const timerMs = v.get(F.totalTimerTime);
  const elapsedMs = v.get(F.totalElapsedTime) ?? timerMs;
  if (start == null || elapsedMs == null) return [];
  const scaled = (n: number | null | undefined, s: number) => (n == null ? null : n / s);
  const speed = scaled(v.get(F.enhancedAvgSpeed), 1000) ?? scaled(v.get(F.avgSpeed), 1000);
  const intensity = v.get(F.intensity);
  const trigger = v.get(F.lapTrigger);
  const step = v.get(F.wktStepIndex);
  const hr = v.get(F.avgHeartRate);
  return [
    {
      start: start - t0,
      elapsed: elapsedMs / 1000,
      timer: (timerMs ?? elapsedMs) / 1000,
      distance: scaled(v.get(F.totalDistance), 100),
      watts: v.get(F.avgPower) ?? null,
      // Cardio à 0 : pas de ceinture (MyWhoosh l'écrit ainsi).
      heartrate: hr ? hr : null,
      cadence: v.get(F.avgCadence) ?? null,
      speed,
      intensity: intensity == null ? null : (INTENSITY[intensity] ?? null),
      trigger: trigger == null ? null : (TRIGGER[trigger] ?? null),
      // message_index : les 12 bits de poids faible portent l'index.
      step: step == null ? null : step & 0x0fff,
    },
  ];
}
