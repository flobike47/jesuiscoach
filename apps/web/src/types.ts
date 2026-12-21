/** Formes des réponses du BFF (miroir de apps/bff/src/types.ts). */

export interface PublicStatus {
  demo: boolean;
  intervals: boolean;
}

export interface Me {
  role: 'coach' | 'athlete';
  name: string;
  athleteId: string;
  demo: boolean;
  /** Version courante des conditions d'utilisation (absente sur un ancien BFF). */
  termsVersion?: string;
  /** Conditions acceptées dans leur version courante (absent sur un ancien BFF : personne n'est bloqué). */
  termsAccepted?: boolean;
  /** Parcours d'accueil du profil terminé ou reporté (toujours true pour un coach). */
  profileOnboarded: boolean;
}

/** Réglages de connexion Intervals.icu (« Bien démarrer ») ; null = non lisible. */
export interface DeviceLink {
  provider: 'garmin' | 'coros' | 'wahoo' | 'suunto';
  label: string;
  sync: boolean | null;
  uploadWorkouts: boolean | null;
}

export interface SetupStatus {
  devices: DeviceLink[];
  deviceSync: boolean | null;
  uploadWorkouts: boolean | null;
  stravaLinked: boolean | null;
}

export interface Alert {
  level: 'high' | 'warn';
  code: 'fatigue' | 'ramp' | 'inactive' | 'missed';
  text: string;
}

export interface AthleteSummary {
  id: string;
  name: string;
  ftp: number | null;
  fitness: number;
  fatigue: number;
  form: number;
  ramp: number | null;
  weekLoad: number;
  weekHours: number;
  weekKm: number;
  lastRide: string | null;
  daysSinceRide: number | null;
  plannedDone: number;
  plannedTotal: number;
  alerts: Alert[];
  /** Récupération du jour (onglet Récupération) ; null sans accord santé ou sans mesure. Absent des anciennes réponses. */
  recovery?: RecoveryBadge | null;
}

/* ---------- Onglet Récupération (récupération, ressenti, sommeil, charge) ---------- */

export type RecoveryStatus = 'green' | 'yellow' | 'red';

export interface RecoveryBadge {
  score: number;
  status: RecoveryStatus;
  /** Jour de la mesure (la veille si la montre n'a pas encore synchronisé). */
  date: string;
  alert: boolean;
}

export interface Recovery {
  date: string;
  score: number;
  status: RecoveryStatus;
  hrv: number | null;
  hrvNormal: number | null;
  restingHr: number | null;
  restingHrNormal: number | null;
  sleepSecs: number | null;
  sleepNeedSecs: number | null;
  /** Écart à la norme de l'athlète (positif = favorable). */
  components: { hrv: number | null; restingHr: number | null; sleep: number | null };
}

export interface SleepSummary {
  lastNightSecs: number | null;
  lastNightNeedSecs: number;
  performance: number | null;
  needTonightSecs: number;
  baseNeedSecs: number;
  debtSecs: number;
  regularity: number | null;
  nights: number;
}

/** Ressenti du matin, de 1 (meilleure valeur) à 4 (moins bonne) ; null = pas répondu. */
export interface MorningAnswers {
  soreness: number | null;
  fatigue: number | null;
  stress: number | null;
  mood: number | null;
  motivation: number | null;
}

export interface MorningCheckin extends MorningAnswers {
  day: string;
  note: string | null;
}

export type RecommendationReason =
  | 'overreaching'
  | 'recovery-red'
  | 'recovery-yellow'
  | 'recovery-green-tired'
  | 'recovery-green'
  | 'no-data'
  | 'form-low'
  | 'form-tired'
  | 'form-fresh';

export interface Recommendation {
  level: 'rest' | 'easy' | 'moderate' | 'hard';
  /** Raison du conseil : le texte (athlète ou coach) est écrit par lib/forme.ts. */
  reason: RecommendationReason;
  formOnly: boolean;
  /** Ressenti du matin mauvais : il confirme le conseil, ou le baisse d'un cran (`downgraded`). */
  feeling: boolean;
  downgraded: boolean;
}

export interface FormeView {
  date: string;
  healthConsent: boolean;
  recovery: Recovery | null;
  sleep: SleepSummary | null;
  load: { today: number; last7: number; fitness: number | null; fatigue: number | null; form: number | null; source: 'app' | 'intervals' };
  recommendation: Recommendation;
  alert: { code: 'overreaching'; since: string; text: string } | null;
  calibration: { days: number; needed: number };
  history: Array<{
    date: string;
    score: number | null;
    status: RecoveryStatus | null;
    hrv: number | null;
    restingHr: number | null;
    sleepSecs: number | null;
    load: number;
  }>;
  /** Ressenti du jour et des 7 derniers matins (vides sans accord santé). */
  morning: { today: MorningCheckin | null; days: MorningCheckin[] };
  /** Séances prévues aujourd'hui (noms) et repos prescrit par le coach. */
  planned: { workouts: string[]; rest: boolean };
}

export interface Activity {
  id: string;
  start_date_local: string;
  type?: string;
  name?: string;
  moving_time?: number | null;
  distance?: number | null;
  icu_training_load?: number | null;
  icu_weighted_avg_watts?: number | null;
  icu_intensity?: number | null;
  average_heartrate?: number | null;
  /** Ressenti de l'athlète sur la sortie (1 = très mal … 5 = en pleine forme), listes du coach. */
  feeling?: number | null;
}

export interface PlannedEvent {
  id?: number | string;
  category?: string;
  type?: string;
  start_date_local: string;
  name?: string;
  description?: string;
}

export interface SeriesPoint {
  date: string;
  fitness: number;
  fatigue: number;
  form: number;
}

export interface Checkin {
  day: string;
  /** 1 = très mal … 5 = en pleine forme */
  feeling: number;
  rpe: number | null;
  note: string | null;
}

export interface AthleteOverview {
  summary: AthleteSummary;
  series: SeriesPoint[];
  activities: Activity[];
  checkins: Checkin[];
}

export interface TodayView {
  today: string;
  name: string;
  /** FTP vélo. */
  ftp: number | null;
  /** FTP de chaque sport qui en a une (course : capteur de puissance). */
  ftpBySport?: { Ride: number | null; Run: number | null };
  workouts: PlannedEvent[];
  activitiesToday: Activity[];
  doneEventIds: string[];
  /** Repos prescrit par le coach aujourd'hui. */
  rest?: { name: string; description: string | null } | null;
  /** Débriefings ou appels du jour avec le coach. */
  meetings?: PlannedEvent[];
  tomorrow: PlannedEvent[];
  week: Array<{ date: string; planned: string[]; load: number; done: boolean }>;
  form: { fitness: number; fatigue: number; form: number };
  checkin: Checkin | null;
  /** Accord santé : le matin, la carte de ressenti est celle de l'onglet Récupération. */
  healthConsent?: boolean;
  morning?: MorningCheckin | null;
}

export interface FeedItem {
  athleteId: string;
  athleteName: string;
  activity: Activity;
  plannedName: string | null;
}

export interface CalendarRange {
  events: PlannedEvent[];
  activities: Activity[];
  /** Séances réalisées (appariées par Intervals.icu, sinon sortie du même jour). */
  doneEventIds: string[];
  /** Séance réalisée → sortie qui la réalise. Facultatif : absent d'un BFF plus ancien. */
  activityByEvent?: Record<string, string>;
}

/* ---------- Tableaux de bord avancés (BFF : lib/dashboards.ts) ---------- */

export type CurveRange = '90d' | '1y';

export interface CurvePoint {
  secs: number;
  watts: number;
}

export interface PowerRecord {
  secs: number;
  watts: number;
  wkg: number | null;
  activityId: string | null;
  activityName: string | null;
  date: string | null;
  /** Record de l'année établi dans les 90 derniers jours. */
  yearBest: boolean;
}

export interface PowerModel {
  ftp: number | null;
  cp: number | null;
  wPrime: number | null;
  pMax: number | null;
}

export interface PowerView {
  ftp: number | null;
  curves: Record<CurveRange, CurvePoint[]>;
  records: Record<CurveRange, PowerRecord[]>;
  models: Record<CurveRange, PowerModel | null>;
}

export interface ZoneRange {
  name: string;
  from: number;
  to: number | null;
}

export interface ZonesWeek {
  week: string;
  power: number[];
  hr: number[];
  movingTime: number;
}

export interface ZonesView {
  weeks: ZonesWeek[];
  ftp: number | null;
  powerZones: ZoneRange[];
  hrZones: ZoneRange[];
  sweetSpot: { from: number; to: number } | null;
  ridesWithPower: number;
  ridesWithHr: number;
  rides: number;
}

export interface ActivityStreams {
  step: number;
  time: number[];
  watts: Array<number | null> | null;
  heartrate: Array<number | null> | null;
  /** Absents des réponses en cache d'avant les graphes séparés. */
  cadence?: Array<number | null> | null;
  /** Vitesse en m/s. */
  velocity?: Array<number | null> | null;
  altitude?: Array<number | null> | null;
}

export interface IntervalView {
  label: string;
  /** Tours d'une séance : effort, récupération, échauffement, retour au calme. Intervals.icu : effort. */
  kind?: 'warmup' | 'work' | 'recovery' | 'cooldown';
  /** Répétition dans une série (1, 2, 3…). */
  rep?: number | null;
  /** Sur le premier tour d'une série : « 3 × (1:00 / 1:00) ». */
  set?: string | null;
  start: number;
  end: number;
  duration: number;
  watts: number | null;
  weightedWatts: number | null;
  heartrate: number | null;
  cadence: number | null;
  /** Vitesse moyenne en m/s (allure en course et natation). */
  speed?: number | null;
  zone: number | null;
}

export interface ActivityView {
  activity: {
    id: string;
    name: string;
    date: string;
    type: string | null;
    /** Vélo, course, natation ; null pour les autres activités. */
    sport?: 'Ride' | 'Run' | 'Swim' | null;
    movingTime: number | null;
    distance: number | null;
    elevation: number | null;
    load: number | null;
    weightedWatts: number | null;
    averageWatts: number | null;
    intensity: number | null;
    heartrate: number | null;
    /** Vitesse moyenne en m/s. */
    averageSpeed?: number | null;
    cadence?: number | null;
    decoupling: number | null;
    ftp: number | null;
  };
  streams: ActivityStreams;
  /** Séries lues dans les tours du compteur, ou efforts détectés par Intervals.icu. */
  intervalsSource?: 'laps' | 'intervals';
  intervals: IntervalView[];
  powerZones: number[] | null;
  hrZones: number[] | null;
  /** Ressenti de l'athlète sur la sortie ; null s'il n'en a pas donné. */
  feedback?: ActivityFeedback | null;
}

/**
 * Envoi du ressenti et de l'effort à Intervals.icu : none (rien à envoyer),
 * sent, pending, reconnect (jeton sans droit d'écrire), unsupported (sortie
 * Strava), failed (retenté au prochain enregistrement).
 */
export type FeedbackSync = 'none' | 'sent' | 'pending' | 'reconnect' | 'unsupported' | 'failed';

export interface ActivityFeedback {
  feeling: number | null;
  rpe: number | null;
  note: string | null;
  sync: FeedbackSync;
  /** 'intervals' : repris de la sortie Intervals.icu, pas encore saisi dans l'app. */
  source: 'app' | 'intervals';
}

/* ---------- Planification (BFF : routes/planning.ts) ---------- */

export type Sport = 'Ride' | 'Run' | 'Swim';

export interface LibraryWorkout {
  id: string;
  name: string;
  description: string;
  sport: Sport;
}

/** Séance enregistrée par le coach sans être envoyée (« Mes séances »). */
export interface SavedWorkout {
  id: string;
  name: string;
  sport: Sport;
  description: string;
  updatedAt: string;
  favorite: boolean;
  sentCount: number;
  lastSentAt: string | null;
}

export interface LibraryFolder {
  id: string;
  name: string;
  workouts: LibraryWorkout[];
}

export interface PlanWorkout {
  /** 0 = jour de départ du plan. */
  day: number;
  name: string;
  description: string;
  /** Absent dans les plans créés avant la course et la natation : vélo. */
  sport?: Sport;
}

export interface TrainingPlan {
  id: string;
  name: string;
  workouts: PlanWorkout[];
  updatedAt: string;
}

export interface ApplyPlanResult {
  total: number;
  results: Array<{ id: string; ok: boolean; created: number; error?: string }>;
}

/* ---------- Planning d'équipe (BFF : routes/team.ts) ---------- */

export interface Group {
  id: string;
  name: string;
  athleteIds: string[];
}

export interface TeamCalendarDay {
  date: string;
  availability: 'repos' | 'indisponible' | null;
  /** Repos prescrit par le coach (distinct du repos habituel des disponibilités). Toujours renvoyé par le BFF. */
  rest?: { id: string; name: string; description: string | null } | null;
  workouts: Array<{
    id: string;
    name: string;
    description: string | null;
    sport: string | null;
    load: number | null;
    seconds: number | null;
    /** Heure (HH:MM), durée saisie et effort visé (séances libres : renfo, mobilité…). */
    startTime?: string | null;
    durationSec?: number | null;
    targetRpe?: number | null;
    done: boolean;
    activityId?: string | null;
  }>;
  races: Array<{ id: string; name: string; priority: 'A' | 'B' | 'C' | null }>;
  /** Débriefings et notes du jour. */
  others?: Array<{ id: string; kind: 'meeting' | 'note'; name: string; startTime: string | null }>;
  activities: Array<{ id: string; name: string | null; moving_time: number | null; load: number | null }>;
}

export interface TeamCalendarAthlete {
  id: string;
  name: string;
  ftp: number | null;
  form: number | null;
  groupIds: string[];
  error: string | null;
  days: TeamCalendarDay[];
  load: { planned: number; done: number; usual: number | null };
}

export interface TeamCalendar {
  from: string;
  to: string;
  athletes: TeamCalendarAthlete[];
}
