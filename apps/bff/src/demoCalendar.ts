import { randomUUID } from 'node:crypto';
import type { CalendarStore, NewCalendarRow } from './db/calendarRepo.js';
import { addDays } from './lib/care.js';
import { categoryOf, parisToday, type CalendarRow, type GoalInput, type GoalRow } from './lib/calendar.js';
import type { SeriesRow } from './lib/series.js';
import { demoSource } from './sources.js';

/**
 * Calendrier et objectifs du mode démo : données en mémoire (les comptes démo
 * n'existent pas en base). Les règles sont les mêmes que la base ; « Intervals.icu »
 * est DemoSource. Seed pour demo-1 : une compétition A dans 6 semaines et
 * deux objectifs, créés aussi côté DemoSource pour que l'import les retrouve.
 */

const stores = new Map<string, Promise<CalendarStore>>();

/** Magasin de l'athlète démo (créé et amorcé au premier accès). */
export function demoCalendarStore(athleteId: string): Promise<CalendarStore> {
  let store = stores.get(athleteId);
  if (!store) {
    store = createStore(athleteId);
    stores.set(athleteId, store);
  }
  return store;
}

async function createStore(athleteId: string): Promise<CalendarStore> {
  const rows = new Map<string, CalendarRow>();
  const goals = new Map<string, GoalRow>();
  const series = new Map<string, SeriesRow>();
  const now = () => new Date().toISOString();
  // Même ordre que la base : par jour, sans heure d'abord, puis par heure.
  const byDay = (a: CalendarRow, b: CalendarRow) => a.day.localeCompare(b.day) || (a.startTime ?? '').localeCompare(b.startTime ?? '') || a.id.localeCompare(b.id);

  const store: CalendarStore = {
    async list(from, to) {
      return [...rows.values()].filter((r) => r.day >= from && r.day <= to).sort(byDay);
    },
    async find(ref) {
      return [...rows.values()].find((r) => r.id === ref || r.intervalsId === ref) ?? null;
    },
    async insert(r: NewCalendarRow, maxFuture) {
      const today = parisToday();
      const future = [...rows.values()].filter((x) => x.day >= today).length;
      if (r.day >= today && future >= maxFuture) return null;
      const row: CalendarRow = { ...r, seriesId: r.seriesId && series.has(r.seriesId) ? r.seriesId : null, id: randomUUID(), updatedAt: now() };
      rows.set(row.id, row);
      return row;
    },
    async update(id, r) {
      const current = rows.get(id);
      if (!current) return null;
      // Comme la base : le lien à la série ne change pas par une mise à jour.
      const row: CalendarRow = { ...r, seriesId: current.seriesId, id, updatedAt: now() };
      rows.set(id, row);
      return row;
    },
    async remove(id) {
      return rows.delete(id);
    },
    async races(from) {
      return [...rows.values()].filter((r) => r.kind === 'race' && r.day >= from).sort(byDay);
    },
    async raceExists(id) {
      return rows.get(id)?.kind === 'race';
    },
    async goals() {
      return [...goals.values()].sort((a, b) => (a.dueDay ?? '9999').localeCompare(b.dueDay ?? '9999'));
    },
    async goal(id) {
      return goals.get(id) ?? null;
    },
    async insertGoal(g: GoalInput, createdBy, max) {
      if (goals.size >= max) return null;
      const row: GoalRow = { ...g, id: randomUUID(), createdBy, updatedAt: now() };
      goals.set(row.id, row);
      return row;
    },
    async updateGoal(id, g) {
      if (!goals.has(id)) return null;
      const row: GoalRow = { ...g, id, createdBy: goals.get(id)!.createdBy, updatedAt: now() };
      goals.set(id, row);
      return row;
    },
    async deleteGoal(id) {
      return goals.delete(id);
    },
    async insertSeries(s, createdBy) {
      const row: SeriesRow = { ...s, id: randomUUID(), createdBy, stoppedAt: null, updatedAt: now() };
      series.set(row.id, row);
      return row;
    },
    async series(id) {
      return series.get(id) ?? null;
    },
    async activeSeries(from) {
      return [...series.values()].filter((s) => !s.stoppedAt && s.endDay >= from).sort((a, b) => a.startDay.localeCompare(b.startDay));
    },
    async updateSeriesTemplate(id, t) {
      const cur = series.get(id);
      if (!cur) return null;
      const row: SeriesRow = { ...cur, sport: t.sport, name: t.name, description: t.description, startTime: t.startTime, durationSec: t.durationSec, targetRpe: t.targetRpe, updatedAt: now() };
      series.set(id, row);
      return row;
    },
    async stopSeries(id, lastDay) {
      const cur = series.get(id);
      if (!cur) return null;
      const end = lastDay < cur.endDay ? lastDay : cur.endDay;
      const row: SeriesRow = { ...cur, stoppedAt: now(), endDay: end < cur.startDay ? cur.startDay : end, updatedAt: now() };
      series.set(id, row);
      return row;
    },
    async seriesRows(seriesId, from) {
      return [...rows.values()].filter((r) => r.seriesId === seriesId && r.day >= from).sort(byDay);
    },
  };

  if (athleteId === 'demo-1') await seed(store, athleteId);
  return store;
}

/** Compétition A dans 6 semaines (côté Intervals démo et côté app) + deux objectifs. */
async function seed(store: CalendarStore, athleteId: string): Promise<void> {
  const today = parisToday();
  const raceDay = addDays(today, 42);
  const ev = await demoSource().createEvent(athleteId, { category: 'RACE_A', date: raceDay, name: 'Grand Fond de démo', sport: 'Ride' });
  const race = await store.insert(
    {
      kind: 'race',
      sport: 'Ride',
      day: raceDay,
      startTime: null,
      durationSec: null,
      targetRpe: null,
      name: 'Grand Fond de démo',
      description: null,
      racePriority: 'A',
      raceDistanceM: 120_000,
      raceGoal: 'Finir en moins de 5 h',
      origin: 'app',
      intervalsId: String(ev.id),
      syncStatus: 'synced',
      syncError: null,
      createdBy: 'coach',
      seriesId: null,
      seriesDetached: false,
    },
    Number.MAX_SAFE_INTEGER,
  );
  // Séance de renfo (demain soir) et débriefing (après-demain) : les types hors vélo.
  const extras: Array<Omit<NewCalendarRow, 'intervalsId' | 'origin' | 'syncStatus' | 'syncError' | 'createdBy' | 'seriesId' | 'seriesDetached'>> = [
    {
      kind: 'workout',
      sport: 'Strength',
      day: addDays(today, 1),
      startTime: '18:30',
      durationSec: 45 * 60,
      targetRpe: 6,
      name: 'Renfo gainage + jambes',
      description: '3 tours, 1 min de récup entre les tours :\n• Squat gobelet × 12\n• Fentes marchées × 10 par jambe\n• Pont fessier × 15\n• Gainage 45 s face, 30 s chaque côté',
      racePriority: null,
      raceDistanceM: null,
      raceGoal: null,
    },
    {
      kind: 'meeting',
      sport: null,
      day: addDays(today, 2),
      startTime: '19:00',
      durationSec: null,
      targetRpe: null,
      name: 'Bilan du bloc',
      description: 'Appel visio : ressenti de la semaine, prochaines séances clés.',
      racePriority: null,
      raceDistanceM: null,
      raceGoal: null,
    },
  ];
  for (const x of extras) {
    const created = await demoSource().createEvent(athleteId, {
      category: categoryOf(x.kind, null),
      date: x.day,
      time: x.startTime,
      name: x.name,
      ...(x.description ? { description: x.description } : {}),
      ...(x.sport ? { sport: x.sport } : {}),
    });
    await store.insert({ ...x, origin: 'app', intervalsId: String(created.id), syncStatus: 'synced', syncError: null, createdBy: 'coach', seriesId: null, seriesDetached: false }, Number.MAX_SAFE_INTEGER);
  }

  const base = { targetValue: null, achievedOn: null, note: null };
  for (const g of [
    { ...base, title: 'FTP à 280 W', metric: 'ftp' as const, targetValue: 280, dueDay: addDays(today, 90), raceId: null },
    { ...base, title: 'Finir le Grand Fond', metric: 'other' as const, dueDay: raceDay, raceId: race?.id ?? null },
  ]) {
    await store.insertGoal(g, 'coach', Number.MAX_SAFE_INTEGER);
  }
}
