import dayjs from 'dayjs';

/** Durée en secondes → « 1:32 » (heures:minutes). */
export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return '–';
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return m === 60 ? `${h + 1}:00` : `${h}:${String(m).padStart(2, '0')}`;
}

/**
 * Vitesse (m/s) → allure : « 4:52 /km » en course, « 1:45 /100 m » en
 * natation ; « – » si la vitesse est inconnue ou trop lente pour être une allure.
 */
export function formatPace(speed: number | null | undefined, per: 'km' | '100m'): string {
  if (!speed || !(speed > 0)) return '–';
  const secs = Math.round((per === 'km' ? 1000 : 100) / speed);
  if (secs >= 3600) return '–';
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} /${per === 'km' ? 'km' : '100 m'}`;
}

/** Distance en mètres → « 48 km ». */
export function formatKm(meters: number | null | undefined): string {
  return meters ? `${Math.round(meters / 1000)} km` : '–';
}

/** Valeur signée : « +12 », « −34 » (vrai signe moins typographique). */
export function signed(n: number): string {
  const r = Math.round(n);
  if (r > 0) return `+${r}`;
  if (r < 0) return `−${Math.abs(r)}`;
  return '0';
}

/** « il y a 12 min », « hier », « mar. 24 nov. ». */
export function relativeDay(iso: string, now = dayjs()): string {
  const d = dayjs(iso);
  const days = now.startOf('day').diff(d.startOf('day'), 'day');
  if (days === 0) return "aujourd'hui";
  if (days === 1) return 'hier';
  if (days < 7) return d.format('dddd');
  return d.format('ddd D MMM');
}

/** Couleur de la forme (fitness − fatigue). */
export function formColor(form: number): string {
  if (form < -30) return 'var(--red)';
  if (form < -10) return 'var(--orange)';
  if (form > 15) return 'var(--blue)';
  return 'var(--green)';
}

/** Durée d'effort → « 5 s », « 1 min », « 20 min », « 1 h », « 1 h 30 ». */
export function formatSpan(secs: number): string {
  if (secs < 60) return `${secs} s`;
  if (secs < 3600) return `${Math.round(secs / 60)} min`;
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Secondes → « 1:05:30 » ou « 12:30 » (chronomètre). */
export function formatClock(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/** Secondes → « 7 h 30 » / « 45 min ». */
export function formatHours(secs: number): string {
  if (secs < 3600) return `${Math.round(secs / 60)} min`;
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return m === 60 ? `${h + 1} h` : m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Charge d'entraînement (nombre entier) → « 84 » ou « – » si null/undefined. */
export function formatLoad(n: number | null | undefined): string {
  return n != null ? String(Math.round(n)) : '–';
}

/** Intensité IF (nombre 0–1) → « 0,83 » (virgule française, 2 décimales) ou « – » si null. */
export function formatIntensity(n: number | null | undefined): string {
  if (n == null) return '–';
  return n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Jour court de la semaine à partir d'une ISO date : « lu » (lundi) → « di » (dimanche). */
export function dayShort(dateIso: string): string {
  const d = dayjs(dateIso);
  const dayOfWeek = d.day(); // 0=dimanche, 1=lundi…6=samedi
  const days = ['di', 'lu', 'ma', 'me', 'je', 've', 'sa'];
  return days[dayOfWeek];
}

/** « lundi 21 décembre », avec l'année si ce n'est pas l'année en cours (ou si demandé). */
export function formatDateLong(iso: string, withYear = false): string {
  const d = dayjs(iso);
  if (!iso || !d.isValid()) return '';
  return d.format(withYear || d.year() !== dayjs().year() ? 'dddd D MMMM YYYY' : 'dddd D MMMM');
}
