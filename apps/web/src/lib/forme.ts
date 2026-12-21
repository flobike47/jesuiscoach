import type { MorningAnswers, Recommendation, Recovery, RecoveryStatus } from '@/types';

/**
 * Présentation de l'onglet Récupération (pure, sans React) : couleurs, mots
 * d'état, durées, écarts à la normale, ressenti du matin et conseil du jour.
 * L'athlète lit « tu », le coach lit l'état de l'athlète (3e personne).
 */

export type Audience = 'athlete' | 'coach';

export const STATUS_COLOR: Record<RecoveryStatus, string> = {
  green: 'var(--green)',
  yellow: 'var(--yellow)',
  red: 'var(--red)',
};

/** Mot d'état : l'athlète lit « tu », le coach lit l'état de l'athlète. */
export function statusLabel(status: RecoveryStatus, audience: Audience = 'athlete'): string {
  if (audience === 'coach') return { green: 'Récupéré', yellow: 'Récupération moyenne', red: 'À ménager' }[status];
  return { green: 'Bien récupéré', yellow: 'Récupération moyenne', red: 'Récupère encore' }[status];
}

/** « 7 h 05 », « 45 min » ; tiret si inconnu. */
export function formatSleep(secs: number | null | undefined): string {
  if (secs == null || !Number.isFinite(secs)) return '–';
  const total = Math.round(secs / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

/* ---------- Mesures du matin ---------- */

export type Measure = 'hrv' | 'restingHr' | 'sleep';

/** Mots de l'écart, dans le sens de la mesure : [mieux, un peu moins bien, nettement moins bien, normal]. */
const MEASURE_WORDS: Record<Measure, [string, string, string, string]> = {
  hrv: ['Plus haute que d’habitude', 'Un peu plus basse', 'Nettement plus basse', 'Dans la normale'],
  restingHr: ['Plus basse que d’habitude', 'Un peu plus haute', 'Nettement plus haute', 'Dans la normale'],
  sleep: ['Nuit complète', 'Un peu courte', 'Trop courte', 'Suffisante'],
};

/** Mots de la phrase « pourquoi », pour les écarts défavorables seulement. */
const MEASURE_WHY: Record<Measure, [string, string]> = {
  hrv: ['variabilité cardiaque un peu plus basse', 'variabilité cardiaque nettement plus basse'],
  restingHr: ['FC au repos un peu plus haute', 'FC au repos nettement plus haute'],
  sleep: ['nuit un peu courte', 'nuit trop courte'],
};

/**
 * Écart à la normale en mots (z : écarts-types, positif = favorable).
 * Seuil ±0,5 : en dessous, la variation du jour est du bruit.
 */
export function measureLabel(measure: Measure, z: number | null | undefined): { text: string; color: string } | null {
  if (z == null) return null;
  const [better, worse, muchWorse, normal] = MEASURE_WORDS[measure];
  if (z >= 0.5) return { text: better, color: 'var(--green)' };
  if (z <= -1) return { text: muchWorse, color: 'var(--red)' };
  if (z <= -0.5) return { text: worse, color: 'var(--orange)' };
  return { text: normal, color: 'var(--label-2)' };
}

/* ---------- Ressenti du matin ---------- */

export type MorningField = keyof MorningAnswers;

/** Questions dans l'ordre d'affichage ; réponses de 1 (meilleure) à 4 (moins bonne). */
export const MORNING_QUESTIONS: Array<{ field: MorningField; label: string; options: [string, string, string, string] }> = [
  { field: 'soreness', label: 'Jambes', options: ['Fraîches', 'Légères', 'Lourdes', 'Très lourdes'] },
  { field: 'fatigue', label: 'Fatigue', options: ['Aucune', 'Normale', 'Forte', 'Extrême'] },
  { field: 'stress', label: 'Stress', options: ['Calme', 'Normal', 'Élevé', 'Très élevé'] },
  { field: 'mood', label: 'Humeur', options: ['Super', 'Bien', 'Bof', 'Mauvaise'] },
  { field: 'motivation', label: 'Motivation', options: ['À fond', 'Bonne', 'Moyenne', 'Aucune'] },
];

export const EMPTY_MORNING: MorningAnswers = { soreness: null, fatigue: null, stress: null, mood: null, motivation: null };

/** Mot de la réponse (« Lourdes ») ; tiret sans réponse. */
export function morningWord(field: MorningField, value: number | null): string {
  const q = MORNING_QUESTIONS.find((x) => x.field === field)!;
  return value != null ? q.options[value - 1] : '–';
}

/** Couleur d'une réponse : rien de signalé pour 1 et 2, orange pour 3, rouge pour 4. */
export function morningColor(value: number | null): string | undefined {
  if (value === 4) return 'var(--red)';
  if (value === 3) return 'var(--orange)';
  return undefined;
}

/** Ressenti en quelques mots, réponses à 3 ou 4 seulement : « jambes lourdes, fatigue forte ». */
export function morningConcerns(m: MorningAnswers | null): string[] {
  if (!m) return [];
  return MORNING_QUESTIONS.filter((q) => (m[q.field] ?? 0) >= 3).map((q) => `${q.label.toLowerCase()} ${q.options[m[q.field]! - 1].toLowerCase()}`);
}

/**
 * Phrase sous le score : ce qui s'écarte de la normale, puis le ressenti.
 * Sans possessif, elle se lit pareil côté athlète et côté coach.
 */
export function whySentence(recovery: Pick<Recovery, 'components'> | null, morning: MorningAnswers | null): string | null {
  const parts: string[] = [];
  if (recovery) {
    for (const m of ['restingHr', 'hrv', 'sleep'] as const) {
      const z = recovery.components[m];
      if (z == null || z > -0.5) continue;
      parts.push(MEASURE_WHY[m][z <= -1 ? 1 : 0]);
    }
  }
  const concerns = morningConcerns(morning);
  const measures = parts.length ? `${capitalize(parts.join(', '))}.` : recovery ? 'Mesures du matin dans la normale.' : '';
  const feeling = concerns.length ? `Ressenti : ${concerns.join(', ')}.` : '';
  return [measures, feeling].filter(Boolean).join(' ') || null;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- Conseil du jour ---------- */

type Advice = { title: string; text: string };

/** Conseil d'après les seules mesures, pour l'athlète puis pour le coach. */
const ADVICE: Record<Recommendation['reason'], [Advice, Advice]> = {
  overreaching: [
    { title: 'Repos', text: 'Signaux de surmenage : repos ou sortie très facile, et surveille les signes de maladie.' },
    { title: 'Allège sa journée', text: 'Signaux de surmenage : repos ou sortie très facile. Demande-lui comment ça va avant la prochaine séance dure.' },
  ],
  'recovery-red': [
    { title: 'Journée facile', text: 'Récupération basse : repos ou endurance douce, 1 h au plus.' },
    { title: 'Journée facile', text: 'Récupération basse : repos ou endurance douce, 1 h au plus.' },
  ],
  'recovery-yellow': [
    { title: 'Vas-y en douceur', text: 'Récupération moyenne : garde l’intensité pour un jour mieux récupéré.' },
    { title: 'À doser', text: 'Récupération moyenne : endurance plutôt qu’intensité aujourd’hui.' },
  ],
  'recovery-green-tired': [
    { title: 'Qualité courte', text: 'Bonne récupération, mais fatigue accumulée : intensité courte et volume réduit.' },
    { title: 'Qualité courte', text: 'Bonne récupération, mais fatigue accumulée : intensité courte et volume réduit.' },
  ],
  'recovery-green': [
    { title: 'Feu vert', text: 'Bonne récupération : bon jour pour une séance intense.' },
    { title: 'Feu vert', text: 'Bonne récupération : bon jour pour une séance intense.' },
  ],
  'no-data': [
    { title: 'Écoute tes sensations', text: 'Pas encore assez de données pour un conseil.' },
    { title: 'Pas assez de données', text: 'Pas encore assez de mesures pour un conseil.' },
  ],
  'form-low': [
    { title: 'Journée facile', text: 'Forme très basse : allège la séance du jour.' },
    { title: 'Journée facile', text: 'Forme très basse : allège la séance du jour.' },
  ],
  'form-tired': [
    { title: 'Vas-y en douceur', text: 'Fatigue d’entraînement normale : endurance ou séance prévue sans forcer.' },
    { title: 'À doser', text: 'Fatigue d’entraînement normale : endurance ou séance prévue sans forcer.' },
  ],
  'form-fresh': [
    { title: 'Feu vert', text: 'Forme fraîche : bon jour pour une séance intense.' },
    { title: 'Feu vert', text: 'Forme fraîche : bon jour pour une séance intense.' },
  ],
};

/** Titre et texte du conseil, pour l'athlète ou pour le coach, ressenti compris. */
export function adviceOf(rec: Recommendation, audience: Audience = 'athlete'): Advice {
  const coach = audience === 'coach';
  const base = ADVICE[rec.reason][coach ? 1 : 0];
  if (!rec.feeling) return base;
  const measures = coach ? (rec.formOnly ? 'Sa Forme' : 'Ses mesures') : rec.formOnly ? 'Ta Forme' : 'Tes mesures';
  const feeling = coach ? 'son ressenti' : 'ton ressenti';
  if (rec.downgraded && rec.level === 'moderate') {
    return coach
      ? { title: 'À doser', text: `${measures} ${rec.formOnly ? 'est bonne' : 'sont bonnes'}, mais ${feeling} dit fatigue : endurance plutôt qu’intensité.` }
      : { title: 'Vas-y en douceur', text: `${measures} ${rec.formOnly ? 'est bonne' : 'sont bonnes'}, mais ${feeling} dit fatigue : garde l’intensité pour un autre jour.` };
  }
  if (rec.downgraded) {
    return { title: 'Journée facile', text: `${measures} et ${feeling} disent la même chose : endurance douce, 1 h au plus.` };
  }
  return { title: base.title, text: `${base.text} ${capitalize(feeling)} va dans le même sens.` };
}

/* ---------- Divers ---------- */

/** Le score affiché est-il celui d'un autre jour que `today` ? Renvoie le message le cas échéant. */
export function staleLabel(date: string, today: string, audience: Audience = 'athlete'): string | null {
  if (date === today) return null;
  return audience === 'coach'
    ? 'Mesure d’hier : sa montre n’a pas encore été synchronisée ce matin.'
    : 'Mesure d’hier : synchronise ta montre dans son app (Coros, Garmin…), la mesure du matin arrive ensuite.';
}

/** Jours de mesure qui manquent pour établir la norme. */
export function calibrationLeft(c: { days: number; needed: number }): number {
  return Math.max(0, c.needed - c.days);
}

/** Jour AAAA-MM-JJ décalé de `n` jours (calcul en UTC, sans fuseau). */
export function addDaysIso(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Initiale du jour de la semaine (L M M J V S D) pour l'axe de l'historique. */
export function weekdayInitial(date: string): string {
  return 'DLMMJVS'[new Date(`${date}T12:00:00Z`).getUTCDay()];
}
