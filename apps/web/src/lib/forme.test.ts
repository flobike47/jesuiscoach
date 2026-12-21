import { describe, expect, it } from 'vitest';
import { calibrationLeft, deviationLabel, formatSleep, staleLabel, statusLabel, weekdayInitial } from './forme';

describe('formatSleep', () => {
  it('heures et minutes', () => {
    expect(formatSleep(7 * 3600 + 5 * 60)).toBe('7 h 05');
    expect(formatSleep(45 * 60)).toBe('45 min');
    expect(formatSleep(null)).toBe('–');
  });
});

describe('deviationLabel', () => {
  it('ignore les petites variations', () => {
    expect(deviationLabel(0.3)?.text).toBe('Dans la normale');
    expect(deviationLabel(-0.4)?.text).toBe('Dans la normale');
  });
  it('signale les écarts nets', () => {
    expect(deviationLabel(0.8)?.color).toBe('var(--green)');
    expect(deviationLabel(-0.7)?.color).toBe('var(--orange)');
    expect(deviationLabel(-1.4)?.color).toBe('var(--red)');
    expect(deviationLabel(null)).toBeNull();
  });
});

describe('libellés', () => {
  it('état selon le lecteur', () => {
    expect(statusLabel('red')).toBe('Récupère encore');
    expect(statusLabel('red', 'coach')).toBe('À ménager');
  });
  it('mesure de la veille', () => {
    expect(staleLabel('2026-12-21', '2026-12-21')).toBeNull();
    expect(staleLabel('2026-12-20', '2026-12-21')).toMatch(/hier/);
  });
  it('calibrage et jours', () => {
    expect(calibrationLeft({ days: 3, needed: 7 })).toBe(4);
    expect(calibrationLeft({ days: 30, needed: 7 })).toBe(0);
    expect(weekdayInitial('2026-12-21')).toBe('L');
  });
});
