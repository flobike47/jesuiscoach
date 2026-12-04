import { FIT_EPOCH_OFFSET, type FitIntensity } from './lib/fit.js';

/**
 * Démo seulement : fabrique le « fichier d'origine » (.fit) d'une sortie fictive,
 * réduit à ses tours, pour que le détail montre les séries comme avec un vrai
 * compteur. Format FIT minimal (en-tête, définitions, messages lap et session) ;
 * pas de CRC (le lecteur de l'app ne le vérifie pas).
 */

export interface DemoLap {
  start: number;
  secs: number;
  distance: number;
  watts: number | null;
  heartrate: number;
  cadence: number;
  speed: number;
  intensity: FitIntensity;
  step: number;
}

const INTENSITY: FitIntensity[] = ['active', 'rest', 'warmup', 'cooldown', 'recovery', 'interval', 'other'];

/** [n° de champ, taille, type de base FIT] des messages écrits. */
const LAP_FIELDS: Array<[number, number, number]> = [
  [253, 4, 0x86], // timestamp
  [2, 4, 0x86], // start_time
  [7, 4, 0x86], // total_elapsed_time (ms)
  [8, 4, 0x86], // total_timer_time (ms)
  [9, 4, 0x86], // total_distance (cm)
  [110, 4, 0x86], // enhanced_avg_speed (mm/s)
  [19, 2, 0x84], // avg_power
  [15, 1, 0x02], // avg_heart_rate
  [17, 1, 0x02], // avg_cadence
  [23, 1, 0x00], // intensity
  [24, 1, 0x00], // lap_trigger
  [71, 2, 0x84], // wkt_step_index
];
const SESSION_FIELDS: Array<[number, number, number]> = [
  [253, 4, 0x86],
  [2, 4, 0x86],
];

export function demoFitFile(startUtc: Date, laps: DemoLap[]): Uint8Array {
  const t0 = Math.floor(startUtc.getTime() / 1000) - FIT_EPOCH_OFFSET;
  const body: number[] = [];
  const u = (v: number, size: number) => {
    for (let i = 0; i < size; i++) body.push((v >>> (8 * i)) & 0xff);
  };
  const define = (local: number, global: number, fields: Array<[number, number, number]>) => {
    body.push(0x40 | local, 0, 0); // définition, réservé, petit-boutiste
    u(global, 2);
    body.push(fields.length);
    for (const f of fields) body.push(...f);
  };
  define(0, 18, SESSION_FIELDS);
  body.push(0);
  u(t0, 4);
  u(t0, 4);
  define(1, 19, LAP_FIELDS);
  for (const l of laps) {
    body.push(1);
    u(t0 + l.start + l.secs, 4);
    u(t0 + l.start, 4);
    u(l.secs * 1000, 4);
    u(l.secs * 1000, 4);
    u(Math.round(l.distance * 100), 4);
    u(Math.round(l.speed * 1000), 4);
    u(l.watts ?? 0xffff, 2);
    u(l.heartrate, 1);
    u(l.cadence, 1);
    u(INTENSITY.indexOf(l.intensity), 1);
    u(1, 1); // fermé au temps (étape de séance)
    u(l.step, 2);
  }
  const header = [14, 0x20, 0, 0];
  const size = body.length;
  const out = new Uint8Array(14 + size + 2);
  out.set(header, 0);
  new DataView(out.buffer).setUint32(4, size, true);
  out.set([0x2e, 0x46, 0x49, 0x54], 8); // « .FIT »
  out.set(body, 14);
  return out;
}
