import { describe, expect, it } from 'vitest';
import { occurrenceDays, plan, validateSeriesInput, validateSeriesPatch, weekdayOf } from '../src/lib/series.js';

describe('séries : jours des occurrences', () => {
  it('prend les jours de la semaine demandés entre le premier et le dernier jour', () => {
    // 2026-11-30 est un lundi.
    expect(weekdayOf('2026-11-30')).toBe(0);
    expect(occurrenceDays([1, 3], '2026-11-30', '2026-12-13')).toEqual(['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10']);
  });

  it('sépare jours retenus et jours sautés', () => {
    expect(plan(['a', 'b', 'c'], (d) => (d === 'b' ? 'repos prescrit' : null))).toEqual({ kept: ['a', 'c'], skipped: [{ day: 'b', reason: 'repos prescrit' }] });
  });
});

describe('validateSeriesInput', () => {
  const base = { kind: 'workout', sport: 'Strength', name: 'Renfo', weekdays: [1, 1, 3], startDay: '2026-11-30', weeks: 2, durationSec: 2700, targetRpe: 6, startTime: '18:30' };

  it('calcule le dernier jour, dédoublonne et trie les jours', () => {
    expect(validateSeriesInput(base)).toMatchObject({ weekdays: [1, 3], startDay: '2026-11-30', endDay: '2026-12-13', durationSec: 2700, targetRpe: 6, startTime: '18:30' });
  });

  it('borne semaines et occurrences, exige un sport pour une séance', () => {
    expect(() => validateSeriesInput({ ...base, weeks: 13 })).toThrow(/weeks/);
    expect(() => validateSeriesInput({ ...base, weekdays: [0, 1, 2, 3, 4], weeks: 9 })).toThrow(/Trop d'occurrences/);
    expect(() => validateSeriesInput({ ...base, weekdays: [7] })).toThrow(/weekdays/);
    expect(() => validateSeriesInput({ ...base, sport: undefined })).toThrow(/sport/);
  });

  it('un débriefing n’a ni sport, ni durée, ni effort', () => {
    expect(validateSeriesInput({ ...base, kind: 'meeting', name: 'Point hebdo' })).toMatchObject({ kind: 'meeting', sport: null, durationSec: null, targetRpe: null, startTime: '18:30' });
  });
});

describe('validateSeriesPatch', () => {
  it('refuse la date (on déplace une occurrence seule) et un patch vide', () => {
    expect(() => validateSeriesPatch({ date: '2026-12-01' }, 'workout')).toThrow(/date/);
    expect(() => validateSeriesPatch({}, 'workout')).toThrow(/Rien/);
    expect(validateSeriesPatch({ name: 'Nouveau', sport: 'Ride' }, 'meeting')).toEqual({ name: 'Nouveau' });
  });
});
