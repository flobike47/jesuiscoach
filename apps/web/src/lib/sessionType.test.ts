import { describe, expect, it } from 'vitest';
import { byTime, eventTime, formatMinutes, isEndurance, sessionSportOf } from './sessionType';

describe('sessionSportOf', () => {
  it('lit le vocabulaire de l’app et celui d’Intervals.icu', () => {
    expect(sessionSportOf('Strength')).toBe('Strength');
    expect(sessionSportOf('WeightTraining')).toBe('Strength');
    expect(sessionSportOf('Yoga')).toBe('Mobility');
    expect(sessionSportOf('VirtualRide')).toBe('Ride');
    expect(sessionSportOf('TrailRun')).toBe('Run');
    expect(sessionSportOf(undefined)).toBe('Ride');
    expect(sessionSportOf('Walk')).toBe('Other');
  });

  it('distingue les séances en paliers des séances libres', () => {
    expect(isEndurance('Swim')).toBe(true);
    expect(isEndurance('Strength')).toBe(false);
    expect(isEndurance(null)).toBe(false);
  });
});

describe('heure des événements', () => {
  it('prend startTime, sinon l’heure de start_date_local (minuit = pas d’heure)', () => {
    expect(eventTime({ startTime: '18:30', start_date_local: '2026-12-01T00:00:00' })).toBe('18:30');
    expect(eventTime({ start_date_local: '2026-12-01T07:15:00' })).toBe('07:15');
    expect(eventTime({ start_date_local: '2026-12-01T00:00:00' })).toBeNull();
  });

  it('range sans heure d’abord, puis par heure', () => {
    const evs = [
      { name: 'soir', start_date_local: '2026-12-01T18:30:00' },
      { name: 'libre', start_date_local: '2026-12-01T00:00:00' },
      { name: 'matin', startTime: '07:00', start_date_local: '2026-12-01T07:00:00' },
    ];
    expect(byTime(evs).map((e) => e.name)).toEqual(['libre', 'matin', 'soir']);
  });

  it('formate une durée saisie', () => {
    expect(formatMinutes(2700)).toBe('45 min');
    expect(formatMinutes(5400)).toBe('1 h 30');
    expect(formatMinutes(7200)).toBe('2 h');
  });
});
