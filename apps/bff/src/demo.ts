import { isoDay } from './lib/summary.js';
import { intervalsTypeOf, sportOf } from './lib/sport.js';
import type { ActivityFeedbackInput, ActivityFeedbackRow, CheckinRow } from './db/repo.js';
import { demoFitFile, type DemoLap } from './demoFit.js';
import { downsampleStreams } from './lib/dashboards.js';
import type {
  ActivityStreams,
  CalendarEventPatch,
  IntervalsActivity,
  IntervalsActivityDetail,
  IntervalsAthlete,
  IntervalsEvent,
  IntervalsFolder,
  IntervalsInterval,
  IntervalsPowerCurves,
  IntervalsStream,
  IntervalsWellness,
  NewCalendarEvent,
  NewWorkoutEvent,
} from './types.js';

/**
 * Données fictives stables pour 10 cyclistes (mode démo, DEMO_MODE=true).
 * Mêmes formes que les réponses Intervals.icu : le reste du BFF ne fait
 * pas la différence. Profils : régulier, surcharge, inactif, en reprise, léger.
 */

const NAMES = ['Florian', 'Julie', 'Paul', 'Sarah', 'Thomas', 'Léa', 'Hugo', 'Camille', 'Maxime', 'Inès'];
const RIDE_NAMES = ['Sortie endurance', 'Sweet spot 3×12', 'Sortie club', 'Col du coin', 'Récupération', 'Seuil 3×10', 'VO2max 5×4'];
const DAY = 24 * 60 * 60 * 1000;
const POWER_ZONES = [55, 75, 90, 105, 120, 150, 999];
const HR_ZONES = [130, 148, 160, 170, 178, 185, 195];

/**
 * Temps par zone d'une sortie démo, déduit de son intensité (sans tirage
 * aléatoire : le reste de la démo ne change pas). Plus l'intensité est
 * haute, plus le temps glisse vers les zones hautes.
 */
function demoZones(seconds: number, intensity: number) {
  const t = Math.min(1, Math.max(0, (intensity - 0.6) / 0.3));
  const power = [0.35 - 0.15 * t, 0.4 - 0.15 * t, 0.12 + 0.05 * t, 0.07 + 0.12 * t, 0.03 + 0.08 * t, 0.02 + 0.03 * t, 0.01 + 0.02 * t];
  const hr = [0.3 - 0.15 * t, 0.4 - 0.1 * t, 0.15 + 0.05 * t, 0.1 + 0.12 * t, 0.05 + 0.08 * t, 0, 0];
  return {
    icu_zone_times: power.map((w, i) => ({ id: `Z${i + 1}`, secs: Math.round(w * seconds) })),
    icu_hr_zone_times: hr.map((w) => Math.round(w * seconds)),
  };
}

/** Graine stable tirée d'un identifiant (même sortie démo → mêmes courbes). */
function seedOf(id: string): number {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** PRNG déterministe (mulberry32) : la démo est identique à chaque démarrage. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DemoAthlete {
  info: IntervalsAthlete;
  wellness: IntervalsWellness[];
  /** Pesées antérieures à la fenêtre simulée (courbe du poids sur un an). */
  olderWeighIns: IntervalsWellness[];
  activities: IntervalsActivity[];
  events: IntervalsEvent[];
}

function simulate(k: number, now: Date): DemoAthlete {
  const r = rng(k * 7919 + 1);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const ftp = pick([210, 230, 245, 260, 275, 290, 310]);
  const profile = k % 5;
  let ctl = 35 + r() * 30;
  let atl = ctl;
  const wellness: IntervalsWellness[] = [];
  const activities: IntervalsActivity[] = [];
  const events: IntervalsEvent[] = [];

  for (let d = 120; d >= 0; d--) {
    const day = new Date(now.getTime() - d * DAY);
    const date = isoDay(day);
    const weekend = day.getUTCDay() === 0 || day.getUTCDay() === 6;
    let prob = [0.6, 0.8, 0.55, 0.35 + (120 - d) / 300, 0.4][profile];
    if (profile === 2 && d < 11) prob = 0;
    if (profile === 1 && d < 12) prob = 0.85;
    let load = 0;
    if (r() < prob) {
      let hours = 0.8 + r() * 1.4 + (weekend ? 1.8 : 0);
      let intensity = 0.62 + r() * 0.28;
      if (profile === 1 && d < 12) {
        hours *= 1.05;
        intensity = Math.min(0.9, intensity + 0.02);
      } else if (profile === 1) {
        hours *= 0.7;
      }
      load = Math.round(hours * intensity ** 2 * 100);
      activities.push({
        id: `demo-${k}-${d}`,
        start_date_local: `${date}T${String(7 + Math.floor(r() * 12)).padStart(2, '0')}:00:00`,
        type: 'Ride',
        name: pick(RIDE_NAMES),
        moving_time: Math.round(hours * 3600),
        distance: Math.round(hours * (26 + r() * 7) * 1000),
        icu_training_load: load,
        icu_weighted_avg_watts: Math.round(ftp * intensity),
        icu_intensity: Math.round(intensity * 1000) / 10,
        average_heartrate: 125 + Math.floor(r() * 33),
        ...demoZones(Math.round(hours * 3600), intensity),
      });
    }
    ctl += (load - ctl) / 42;
    atl += (load - atl) / 7;
    wellness.push({ id: date, ctl: Math.round(ctl * 10) / 10, atl: Math.round(atl * 10) / 10 });
    if (d <= 7 && [2, 4, 6].includes(day.getUTCDay())) {
      const names = ['Sweet spot 3×12', 'Seuil 3×10', 'VO2max 5×4'];
      const descriptions = [
        '- 15m ramp 50-75%\n\n3x\n- 12m 88-93%\n- 4m 55%\n\n- 10m 50%',
        '- 20m 60-80%\n\n3x\n- 10m 95-100%\n- 2m 60%\n\n- 15m 50%',
        '- 15m 50-70%\n\n5x\n- 4m 110-120%\n- 2m 60%\n\n- 10m 50%',
      ];
      const idx = Math.floor(r() * 3);
      const ev = {
        id: `demo-ev-${k}-${d}`,
        category: 'WORKOUT' as const,
        type: 'Ride',
        start_date_local: `${date}T00:00:00`,
        // Nom et structure sur toutes les séances : la démo montre durée, charge et profil (maquettes C, T).
        name: names[idx],
        description: descriptions[idx],
      };
      events.push(ev);
    }
  }
  wellness.forEach((w, i) => {
    const past = wellness[Math.max(0, i - 7)].ctl ?? 0;
    w.rampRate = Math.round(((w.ctl ?? 0) - past) * 10) / 10;
  });

  addDemoRecovery(k, wellness, activities);

  return {
    info: {
      id: `demo-${k}`,
      name: NAMES[k],
      icu_weight: 62 + k * 2,
      // Réglages de connexion variés : la démo athlète (Julie, k = 1) a une étape à faire.
      // Garmin pour la plupart, un Wahoo et un Coros pour varier.
      icu_garmin_sync_activities: k !== 3 && k !== 5,
      icu_garmin_upload_workouts: k % 2 === 0 && k !== 3 && k !== 5,
      wahoo_sync_activities: k === 3,
      wahoo_upload_workouts: k === 3,
      coros_sync_activities: k === 5,
      coros_upload_workouts: false,
      strava_authorized: k % 3 === 0,
      // Le groupe vélo reste en premier (les lectures démo prennent sportSettings[0] pour la FTP).
      sportSettings: [
        { types: ['Ride', 'VirtualRide'], ftp, power_zones: POWER_ZONES, hr_zones: HR_ZONES, sweet_spot_min: 84, sweet_spot_max: 97 },
        { types: ['Run', 'TrailRun'], lthr: 172, max_hr: 191, threshold_pace: 1000 / 280 },
        { types: ['Swim', 'OpenWaterSwim'], threshold_pace: 100 / 115 },
      ],
    },
    wellness,
    olderWeighIns: addDemoWeighIns(k, now, wellness, 62 + k * 2),
    activities: retagDemoSports(k, activities),
    events,
  };
}

/**
 * HRV, FC au repos et durée de nuit simulées (onglet Récupération). Tirage séparé :
 * sorties et forme ne changent pas. Variété voulue : Hugo (k = 6) en
 * surmenage sur les 4 derniers jours ; k = 5 sans HRV (montre qui ne la
 * transmet pas) : récupération calculée sur la FC au repos et le sommeil.
 */
function addDemoRecovery(k: number, wellness: IntervalsWellness[], activities: IntervalsActivity[]): void {
  const r = rng(seedOf(`recovery-${k}`));
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const loadByDay = new Map<string, number>();
  for (const a of activities) {
    const day = a.start_date_local.slice(0, 10);
    loadByDay.set(day, (loadByDay.get(day) ?? 0) + (a.icu_training_load ?? 0));
  }
  const hrvBase = 42 + k * 4 + r() * 8;
  const rhrBase = 44 + ((k * 3) % 11);
  const sleepBase = (7 + r() * 0.8) * 3600;
  wellness.forEach((w, i) => {
    const yesterday = i > 0 ? (loadByDay.get(wellness[i - 1].id) ?? 0) : 0;
    const heavy = yesterday > 110;
    const daysLeft = wellness.length - 1 - i;
    const overreached = k === 6 && daysLeft < 4;
    const weekday = new Date(`${w.id}T12:00:00Z`).getUTCDay();
    const weekendNight = weekday === 0 || weekday === 6;
    let hrv = hrvBase * Math.exp(0.08 * gauss()) * (heavy ? 0.93 : 1);
    let rhr = rhrBase + 1.2 * gauss() + (heavy ? 1.5 : 0);
    if (overreached) {
      hrv *= 0.7;
      rhr += 7;
    }
    w.hrv = k === 5 ? null : Math.round(hrv);
    w.restingHR = Math.round(rhr);
    w.sleepSecs = Math.round((sleepBase + 0.45 * 3600 * gauss() + (weekendNight ? 1800 : 0) - (overreached ? 2700 : 0)) / 60) * 60;
  });
}

/**
 * Quelques sorties de semaine deviennent course, natation ou renforcement,
 * pour que la répartition des sports ait du relief (deux triathlètes, les
 * autres courent un peu). Tirage séparé : le nombre, les dates et les durées
 * des sorties ne changent pas.
 */
function retagDemoSports(k: number, activities: IntervalsActivity[]): IntervalsActivity[] {
  const r = rng(seedOf(`sports-${k}`));
  const triathlete = k % 5 === 3;
  for (const a of activities) {
    const weekday = new Date(`${a.start_date_local.slice(0, 10)}T12:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const x = r();
    const hours = (a.moving_time ?? 3600) / 3600;
    if (x < (triathlete ? 0.25 : 0.1)) {
      Object.assign(a, { type: 'Run', name: 'Footing', distance: Math.round(hours * 10_500) });
    } else if (triathlete && x < 0.4) {
      Object.assign(a, { type: 'Swim', name: 'Natation', distance: Math.round(hours * 2_600) });
    } else if (x > 0.97) {
      Object.assign(a, { type: 'WeightTraining', name: 'Renforcement', distance: 0 });
    }
  }
  return activities;
}

/**
 * Pesées démo sur un an (environ deux par semaine), qui finissent près du
 * poids du profil : certains perdent, d'autres restent stables ou prennent un
 * peu. Tirage séparé du reste de la simulation (sorties et forme inchangées).
 * Ajoute le poids aux jours de `wellness` et renvoie les pesées plus anciennes.
 */
function addDemoWeighIns(k: number, now: Date, wellness: IntervalsWellness[], finalKg: number): IntervalsWellness[] {
  const r = rng(seedOf(`poids-${k}`));
  const drift = [-3.5, 0, 1.5, -2, 0.5][k % 5];
  const byDay = new Map(wellness.map((w) => [w.id, w]));
  const older: IntervalsWellness[] = [];
  for (let d = 365; d >= 0; d--) {
    if (d > 0 && r() > 0.3) continue;
    const date = isoDay(new Date(now.getTime() - d * DAY));
    // `drift` = évolution sur l'année : on part de finalKg − drift il y a un an.
    const seasonal = 0.5 * Math.sin((d / 365) * 2 * Math.PI);
    const noise = d === 0 ? 0 : (r() - 0.5) * 0.8;
    const kg = Math.round((finalKg - drift * (d / 365) + seasonal + noise) * 10) / 10;
    const w = byDay.get(date);
    if (w) w.weight = kg;
    else older.push({ id: date, weight: kg });
  }
  return older;
}

const between = <T,>(xs: T[], key: (x: T) => string, oldest: string, newest: string) =>
  xs.filter((x) => key(x).slice(0, 10) >= oldest && key(x).slice(0, 10) <= newest);

export class DemoSource {
  private athletes: DemoAthlete[];
  private checkins = new Map<string, CheckinRow[]>();

  saveCheckin(athleteId: string, c: CheckinRow): void {
    const list = (this.checkins.get(athleteId) ?? []).filter((x) => x.day !== c.day);
    this.checkins.set(athleteId, [c, ...list].sort((a, b) => b.day.localeCompare(a.day)));
  }

  listCheckins(athleteId: string, from: string, to: string): CheckinRow[] {
    return (this.checkins.get(athleteId) ?? []).filter((c) => c.day >= from && c.day <= to);
  }

  /** Ressentis par sortie, en mémoire : rien n'est envoyé à Intervals.icu en démo. */
  private feedback = new Map<string, ActivityFeedbackRow>();

  saveFeedback(athleteId: string, activityId: string, f: ActivityFeedbackInput): ActivityFeedbackRow {
    const row: ActivityFeedbackRow = { ...f, activityId, sentFeeling: null, sentRpe: null, sentAt: null, syncError: null };
    this.feedback.set(`${athleteId}:${activityId}`, row);
    return row;
  }

  feedbackOf(athleteId: string, activityId: string): ActivityFeedbackRow | null {
    return this.feedback.get(`${athleteId}:${activityId}`) ?? null;
  }

  feelingsOf(athleteId: string, activityIds: string[]): Map<string, number> {
    const out = new Map<string, number>();
    for (const id of activityIds) {
      const feeling = this.feedback.get(`${athleteId}:${id}`)?.feeling;
      if (feeling != null) out.set(id, feeling);
    }
    return out;
  }

  constructor(now = new Date()) {
    this.athletes = NAMES.map((_, k) => simulate(k, now));
  }

  /** Ajoute une sortie « qui vient de se terminer » à un athlète démo (test des notifications). */
  simulateRide(athleteId: string, now = new Date()): { name: string; activity: IntervalsActivity } {
    const a = this.get(athleteId);
    const ftp = a.info.sportSettings?.[0]?.ftp ?? 250;
    const pick = RIDE_NAMES[Math.floor(Math.random() * RIDE_NAMES.length)];
    const hours = 1 + Math.round(Math.random() * 20) / 10;
    const intensity = 0.7 + Math.random() * 0.2;
    const activity: IntervalsActivity = {
      id: `demo-sim-${now.getTime()}`,
      start_date_local: now.toISOString().slice(0, 19),
      type: 'Ride',
      name: pick,
      moving_time: Math.round(hours * 3600),
      distance: Math.round(hours * 29 * 1000),
      icu_training_load: Math.round(hours * intensity ** 2 * 100),
      icu_weighted_avg_watts: Math.round(ftp * intensity),
      icu_intensity: Math.round(intensity * 1000) / 10,
      average_heartrate: 145,
      ...demoZones(Math.round(hours * 3600), intensity),
    };
    a.activities.push(activity);
    return { name: a.info.name ?? athleteId, activity };
  }

  athleteIds(): string[] {
    return this.athletes.map((a) => a.info.id);
  }

  private get(id: string): DemoAthlete {
    const a = this.athletes.find((x) => x.info.id === id);
    if (!a) throw Object.assign(new Error('Athlète inconnu'), { statusCode: 404 });
    return a;
  }

  async athlete(id: string) {
    return this.get(id).info;
  }
  async wellness(id: string, oldest: string, newest: string) {
    return between(this.get(id).wellness, (w) => w.id, oldest, newest);
  }
  async wellnessHistory(id: string, oldest: string, newest: string) {
    const a = this.get(id);
    return between([...a.olderWeighIns, ...a.wellness], (w) => w.id, oldest, newest);
  }
  async activities(id: string, oldest: string, newest: string) {
    return between(this.get(id).activities, (a) => a.start_date_local, oldest, newest).reverse();
  }
  async events(id: string, oldest: string, newest: string) {
    return between(this.get(id).events, (e) => e.start_date_local, oldest, newest);
  }
  async createWorkout(id: string, w: NewWorkoutEvent): Promise<IntervalsEvent> {
    const ev = { id: `demo-new-${Date.now()}`, category: 'WORKOUT', type: w.sport ?? 'Ride', start_date_local: `${w.date}T00:00:00`, name: w.name, description: w.description };
    this.get(id).events.push(ev);
    return ev;
  }
  private event(id: string, eventId: string): IntervalsEvent {
    const ev = this.get(id).events.find((e) => String(e.id) === eventId);
    if (!ev) throw Object.assign(new Error('Séance introuvable'), { statusCode: 404 });
    return ev;
  }
  async moveEvent(id: string, eventId: string, date: string): Promise<IntervalsEvent> {
    const ev = this.event(id, eventId);
    ev.start_date_local = `${date}T00:00:00`;
    return ev;
  }
  async createEvent(id: string, e: NewCalendarEvent): Promise<IntervalsEvent> {
    const ev: IntervalsEvent = {
      id: `demo-ev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      category: e.category,
      ...(e.sport ? { type: intervalsTypeOf(e.sport) } : {}),
      start_date_local: `${e.date}T${e.time ?? '00:00'}:00`,
      name: e.name,
      ...(e.description != null ? { description: e.description } : {}),
    };
    this.get(id).events.push(ev);
    return ev;
  }
  async updateEvent(id: string, eventId: string, patch: CalendarEventPatch): Promise<IntervalsEvent> {
    const ev = this.event(id, eventId);
    if (patch.date) ev.start_date_local = `${patch.date}T${patch.time ?? '00:00'}:00`;
    if (patch.name != null) ev.name = patch.name;
    if (patch.description != null) ev.description = patch.description;
    if (patch.sport) ev.type = intervalsTypeOf(patch.sport);
    if (patch.category) ev.category = patch.category;
    return ev;
  }
  async deleteEvent(id: string, eventId: string): Promise<void> {
    this.event(id, eventId);
    const a = this.get(id);
    a.events = a.events.filter((e) => String(e.id) !== eventId);
  }

  /* ---------- Écritures de la fiche profil (en mémoire) ---------- */

  /** Démo : rien n'est écrit (la source fictive est recalculée à chaque lecture). */
  async updateActivity(): Promise<void> {}

  async updateSportSettings(id: string, sport: 'Ride' | 'Run' | 'Swim', patch: { ftp?: number; lthr?: number; max_hr?: number; threshold_pace?: number }): Promise<void> {
    const info = this.get(id).info;
    const types = sport === 'Ride' ? ['Ride', 'VirtualRide'] : sport === 'Run' ? ['Run', 'TrailRun'] : ['Swim', 'OpenWaterSwim'];
    info.sportSettings ??= [];
    let group = info.sportSettings.find((g) => g.types?.includes(sport));
    if (!group) {
      group = { types };
      info.sportSettings.push(group);
    }
    if (patch.ftp !== undefined) group.ftp = patch.ftp;
    if (patch.lthr !== undefined) group.lthr = patch.lthr;
    if (patch.max_hr !== undefined) group.max_hr = patch.max_hr;
    if (patch.threshold_pace !== undefined) group.threshold_pace = patch.threshold_pace;
  }

  async updateAthleteProfile(id: string, patch: { icu_weight?: number | null; icu_resting_hr?: number | null; sex?: string | null; height?: number | null; icu_date_of_birth?: string | null }): Promise<void> {
    const info = this.get(id).info;
    if (patch.icu_weight !== undefined) info.icu_weight = patch.icu_weight;
    if (patch.icu_resting_hr !== undefined) info.icu_resting_hr = patch.icu_resting_hr;
    if (patch.sex !== undefined) info.sex = patch.sex;
    if (patch.height !== undefined) info.height = patch.height;
    if (patch.icu_date_of_birth !== undefined) info.icu_date_of_birth = patch.icu_date_of_birth;
  }

  async updateWellness(id: string, day: string, patch: { weight?: number; restingHR?: number }): Promise<void> {
    const a = this.get(id);
    let w = a.wellness.find((x) => x.id === day);
    if (!w) {
      w = { id: day };
      a.wellness.push(w);
    }
    if (patch.weight !== undefined) w.weight = patch.weight;
    if (patch.restingHR !== undefined) w.restingHR = patch.restingHR;
  }

  /* ---------- Tableaux de bord avancés ---------- */

  private activityOf(id: string, activityId: string): { a: DemoAthlete; activity: IntervalsActivity } {
    const a = this.get(id);
    const activity = a.activities.find((x) => x.id === activityId);
    if (!activity) throw Object.assign(new Error('Sortie introuvable'), { statusCode: 404 });
    return { a, activity };
  }

  /** Séance fictive : échauffement, blocs selon le nom (« 3×10 », « 5×4 »…), retour au calme. */
  private demoRide(id: string, activityId: string) {
    const { a, activity } = this.activityOf(id, activityId);
    const ftp = a.info.sportSettings?.[0]?.ftp ?? 250;
    const r = rng(seedOf(activityId));
    const STEP = 5; // un point toutes les 5 s
    const n = Math.max(60, Math.round((activity.moving_time ?? 3600) / STEP));
    const blocks = /(\d)×(\d+)/.exec(activity.name ?? '');
    const reps = blocks ? Number(blocks[1]) : 0;
    const minutes = blocks ? Number(blocks[2]) : 0;
    const target = /VO2/.test(activity.name ?? '') ? 1.15 : /Sweet/.test(activity.name ?? '') ? 0.9 : 1.0;
    const work: Array<[number, number]> = [];
    let cursor = Math.round((15 * 60) / STEP);
    for (let i = 0; i < reps && cursor < n; i++) {
      const len = Math.round((minutes * 60) / STEP);
      work.push([cursor, Math.min(n - 1, cursor + len)]);
      cursor += len + Math.round(((minutes >= 8 ? 5 : minutes) * 60) / STEP);
    }
    const watts: number[] = [];
    const heartrate: number[] = [];
    let hr = 105;
    for (let i = 0; i < n; i++) {
      const inWork = work.some(([s, e]) => i >= s && i < e);
      const base = inWork ? target : i < 180 / STEP ? 0.5 + (i * STEP) / 600 : 0.62;
      const w = Math.max(0, Math.round(ftp * base * (0.92 + r() * 0.16)));
      hr += (100 + (w / ftp) * 70 - hr) * 0.08;
      watts.push(w);
      heartrate.push(Math.round(hr));
    }
    const avg = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length));
    const intervals: IntervalsInterval[] = work.map(([s, e]) => ({
      type: 'WORK',
      start_index: s,
      end_index: e,
      moving_time: (e - s) * STEP,
      average_watts: avg(watts.slice(s, e)),
      weighted_average_watts: avg(watts.slice(s, e)) + 3,
      average_heartrate: avg(heartrate.slice(s, e)),
      average_cadence: 88 + Math.floor(r() * 8),
      zone: target >= 1.1 ? 5 : target >= 0.95 ? 4 : 3,
      intensity: Math.round(target * 100),
    }));
    // Hors vélo (course, natation, renfo), pas de capteur de puissance en démo : cardio seulement.
    const ride = sportOf(activity.type) === 'Ride';
    // Relief en vagues, vitesse qui suit l'effort (et baisse en montée), cadence régulière.
    const altitude = Array.from({ length: n }, (_, i) => Math.round((120 + 60 * Math.sin((i / n) * Math.PI * 3) + 25 * Math.sin((i / n) * Math.PI * 11)) * 10) / 10);
    const meanSpeed = activity.distance && activity.moving_time ? activity.distance / activity.moving_time : ride ? 8 : 3;
    const velocity = watts.map((w, i) => {
      const climb = i > 0 ? (altitude[i] - altitude[i - 1]) / STEP : 0;
      return Math.max(0.5, Math.round(meanSpeed * (0.85 + 0.25 * (w / ftp) - climb * 0.6) * 100) / 100);
    });
    const cadence = Array.from({ length: n }, (_, i) => Math.round((ride ? 87 : 174) + 3 * Math.sin(i / 9)));
    const streams: IntervalsStream[] = [
      { type: 'time', data: Array.from({ length: n }, (_, i) => i * STEP) },
      ...(ride ? [{ type: 'watts', data: watts }] : []),
      { type: 'heartrate', data: heartrate },
      { type: 'cadence', data: cadence },
      { type: 'velocity_smooth', data: velocity },
      { type: 'altitude', data: altitude },
    ];
    if (!ride) {
      const speed = activity.distance && activity.moving_time ? activity.distance / activity.moving_time : null;
      for (const iv of intervals) Object.assign(iv, { average_watts: null, weighted_average_watts: null, average_cadence: null, average_speed: speed ? speed * (iv.intensity ?? 100) / 90 : null });
    }
    return { a, activity, intervals, streams, r, ride };
  }

  async activity(id: string, activityId: string): Promise<IntervalsActivityDetail> {
    const { activity, intervals, r, ride } = this.demoRide(id, activityId);
    if (!ride) {
      const { icu_weighted_avg_watts: _w, icu_zone_times: _z, ...rest } = activity;
      return {
        ...rest,
        icu_athlete_id: id,
        icu_intensity: null,
        average_speed: activity.distance && activity.moving_time ? activity.distance / activity.moving_time : null,
        average_cadence: sportOf(activity.type) === 'Run' ? 84 : null,
        total_elevation_gain: sportOf(activity.type) === 'Run' ? Math.round(20 + r() * 150) : 0,
        icu_lap_count: intervals.length ? intervals.length * 2 + 1 : 1,
        icu_intervals: intervals,
      };
    }
    return {
      ...activity,
      icu_athlete_id: id,
      icu_average_watts: Math.round((activity.icu_weighted_avg_watts ?? 200) * 0.93),
      total_elevation_gain: Math.round(150 + r() * 900),
      decoupling: Math.round((1 + r() * 6) * 10) / 10,
      icu_lap_count: intervals.length ? intervals.length * 2 + 1 : 1,
      icu_intervals: intervals,
    };
  }

  /**
   * « Fichier d'origine » d'une sortie démo : ses tours (échauffement, efforts,
   * récupérations, retour au calme), comme les écrirait un compteur en séance.
   */
  async originalFile(id: string, activityId: string): Promise<Uint8Array> {
    const { activity, intervals, streams } = this.demoRide(id, activityId);
    const series = (type: string) => streams.find((s) => s.type === type)?.data ?? [];
    const time = series('time') as number[];
    const step = time[1] ?? 1;
    const avg = (type: string, from: number, to: number) => {
      const xs = (series(type) as Array<number | null>).slice(from, to).filter((v): v is number => v != null);
      return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
    };
    const bounds: Array<[number, number, DemoLap['intensity'], number]> = [];
    let at = 0;
    intervals.forEach((iv, k) => {
      bounds.push([at, iv.start_index, k === 0 ? 'warmup' : 'recovery', k === 0 ? 0 : 2]);
      bounds.push([iv.start_index, iv.end_index, 'active', 1]);
      at = iv.end_index;
    });
    bounds.push([at, time.length, intervals.length ? 'cooldown' : 'active', 3]);
    const laps: DemoLap[] = bounds
      .filter(([from, to]) => to > from)
      .map(([from, to, intensity, stepIndex]) => {
        const speed = avg('velocity_smooth', from, to) ?? 0;
        return {
          start: from * step,
          secs: (to - from) * step,
          distance: speed * (to - from) * step,
          watts: avg('watts', from, to),
          heartrate: avg('heartrate', from, to) ?? 0,
          cadence: avg('cadence', from, to) ?? 0,
          speed,
          intensity,
          step: stepIndex,
        };
      });
    return demoFitFile(new Date(`${activity.start_date_local}Z`), laps);
  }

  /** Streams complets (un point toutes les 5 s en démo). */
  async rawStreams(id: string, activityId: string): Promise<IntervalsStream[]> {
    return this.demoRide(id, activityId).streams;
  }

  async streams(id: string, activityId: string): Promise<ActivityStreams> {
    return downsampleStreams(this.demoRide(id, activityId).streams);
  }

  async powerCurves(id: string): Promise<IntervalsPowerCurves> {
    const a = this.get(id);
    const k = this.athletes.indexOf(a);
    const ftp = a.info.sportSettings?.[0]?.ftp ?? 250;
    const weight = a.info.icu_weight ?? 70;
    const cp = ftp * 1.03;
    const wPrime = 15000 + k * 800;
    const pMax = ftp * 3.4;
    const secs = [1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 420, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200, 10800, 14400];
    // Modèle à 3 paramètres (CP, W′, Pmax) puis lente décroissance au-delà de 20 min.
    const short = (t: number) => cp + wPrime / (t + wPrime / (pMax - cp));
    const model = (t: number) => (t <= 1200 ? short(t) : short(1200) * (1 - 0.07 * Math.log(t / 1200)));
    const rides = [...a.activities].reverse();
    const recent = rides.slice(0, 20);
    const curve = (id90: '90d' | '1y', factor: (t: number) => number, pool: IntervalsActivity[]) => {
      const watts = secs.map((t) => Math.round(model(t) * factor(t)));
      return {
        id: id90,
        secs,
        watts,
        watts_per_kg: watts.map((w) => Math.round((w / weight) * 100) / 100),
        activity_id: secs.map((_, i) => pool[i % Math.max(1, pool.length)]?.id ?? ''),
        weight,
        powerModels: [{ type: 'ECP', criticalPower: Math.round(cp * factor(1200)), wPrime, pMax: Math.round(pMax * factor(1)), ftp: Math.round(cp * factor(1200) * 0.98) }],
      };
    };
    // 1 an un peu au-dessus de 90 jours, sauf certains records récents (20 min).
    const yearFactor = (t: number) => (t === 1200 && k % 2 === 0 ? 1 : 1.04);
    return {
      list: [curve('90d', () => 1, recent), curve('1y', yearFactor, rides)],
      activities: Object.fromEntries(rides.map((x) => [x.id, { id: x.id, name: x.name, start_date_local: x.start_date_local }])),
    };
  }

  /** Bibliothèque fictive du coach démo : deux dossiers de séances. */
  async folders(): Promise<IntervalsFolder[]> {
    return [
      {
        id: 101,
        name: 'Hiver : bases',
        type: 'FOLDER',
        children: [
          { id: 1011, name: 'Endurance 1 h 30 + cadence', type: 'Ride', description: 'Échauffement\n- 10m ramp 50-65%\n\n- 70m 65-72%\n\n- 10m 55%' },
          { id: 1012, name: 'Tempo 2×20', type: 'Ride', description: 'Échauffement\n- 15m ramp 50-75%\n\n2x\n- 20m 80-85%\n- 5m 55%\n\n- 10m 50%' },
          { id: 1013, name: 'Course à pied', type: 'Run', description: '- 40m Z2 Pace' },
        ],
      },
      {
        id: 102,
        name: 'Printemps : intensité',
        type: 'FOLDER',
        children: [
          { id: 1021, name: 'Seuil 2×15', type: 'Ride', description: 'Échauffement\n- 15m ramp 50-75%\n\n2x\n- 15m 98-102%\n- 5m 55%\n\n- 10m 50%' },
          { id: 1022, name: '30/30 × 12', type: 'Ride', description: 'Échauffement\n- 15m ramp 50-75%\n\n12x\n- 30s 130%\n- 30s 50%\n\n- 15m 55%' },
          { id: 1023, name: 'Pignon fixe en cadence', type: 'Ride', description: '- 45m 70% 95rpm' },
          { id: 1024, name: 'Natation 10×100 m', type: 'Swim', description: 'Échauffement\n- 400mtr 70% Pace\n\n10x\n- 100mtr 100% Pace\n- 20s 40% Pace\n\n- 200mtr 65% Pace' },
        ],
      },
    ];
  }
}
