import { describe, it, expect } from 'vitest';
import { todayCounts } from './today';
import type { TeamDayAthlete } from '@/services/calendarApi';

describe('todayCounts', () => {
  it('retourne des zéros pour une liste vide', () => {
    const result = todayCounts([]);
    expect(result).toEqual({
      toWatch: 0,
      doneWorkouts: 0,
      totalWorkouts: 0,
      stillPlanned: 0,
      ridesToday: 0,
    });
  });

  it('compte les séances faites et restantes, et les athlètes à surveiller', () => {
    // Compté en séances : un athlète peut en avoir plusieurs dans la journée.
    const athletes = [
      { id: '1', name: 'Alice', status: 'done', planned: [{ id: 'a', category: 'WORKOUT', done: true }], done: [{ id: 'x' }] },
      { id: '2', name: 'Bob', status: 'planned', planned: [{ id: 'b1', category: 'WORKOUT', done: true }, { id: 'b2', category: 'WORKOUT', done: false }, { id: 'n', category: 'NOTE', kind: 'meeting' }], done: [{ id: 'y' }] },
      { id: '3', name: 'Charlie', status: 'planned', planned: [{ id: 'c', category: 'WORKOUT' }], done: [] },
      { id: '5', name: 'Eve', status: 'missed', planned: [], done: [] },
    ] as unknown as TeamDayAthlete[];

    const result = todayCounts(athletes);
    expect(result.doneWorkouts).toBe(2);
    expect(result.totalWorkouts).toBe(4);
    expect(result.stillPlanned).toBe(2);
    expect(result.toWatch).toBe(1);
  });

  it("compte les sorties du jour, prévues ou non (hors plan compris)", () => {
    const athletes = [
      { id: '1', name: 'A', status: 'extra', planned: [], done: [{ id: 'x' }] },
      { id: '2', name: 'B', status: 'done', planned: [{ id: 'p', category: 'WORKOUT' }], done: [{ id: 'y' }] },
      { id: '3', name: 'C', status: 'rest', planned: [], done: [] },
    ] as unknown as TeamDayAthlete[];
    const r = todayCounts(athletes);
    expect(r.ridesToday).toBe(2);
    expect(r.totalWorkouts).toBe(1);
    expect(r.toWatch).toBe(0);
  });
});
