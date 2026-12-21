import { describe, expect, it } from 'vitest';
import type { Recommendation } from '@/types';
import { addDaysIso, adviceOf, calibrationLeft, formatSleep, measureLabel, morningConcerns, staleLabel, statusLabel, weekdayInitial, whySentence } from './forme';

describe('formatSleep', () => {
  it('heures et minutes', () => {
    expect(formatSleep(7 * 3600 + 5 * 60)).toBe('7 h 05');
    expect(formatSleep(45 * 60)).toBe('45 min');
    expect(formatSleep(null)).toBe('–');
  });
});

describe('measureLabel', () => {
  it('ignore les petites variations', () => {
    expect(measureLabel('hrv', 0.3)?.text).toBe('Dans la normale');
    expect(measureLabel('restingHr', -0.4)?.text).toBe('Dans la normale');
    expect(measureLabel('hrv', null)).toBeNull();
  });
  it('dit l’écart dans le sens de la mesure', () => {
    expect(measureLabel('hrv', -1.4)).toEqual({ text: 'Nettement plus basse', color: 'var(--red)' });
    expect(measureLabel('restingHr', -1.4)).toEqual({ text: 'Nettement plus haute', color: 'var(--red)' });
    expect(measureLabel('restingHr', 0.8)).toEqual({ text: 'Plus basse que d’habitude', color: 'var(--green)' });
    expect(measureLabel('sleep', -0.7)).toEqual({ text: 'Un peu courte', color: 'var(--orange)' });
  });
});

describe('whySentence', () => {
  const components = { hrv: 0.1, restingHr: -1.5, sleep: -0.7 };
  it('écarts défavorables puis ressenti, sans possessif', () => {
    expect(whySentence({ components }, { soreness: 3, fatigue: 4, stress: 1, mood: 2, motivation: null })).toBe(
      'FC au repos nettement plus haute, nuit un peu courte. Ressenti : jambes lourdes, fatigue extrême.',
    );
  });
  it('tout est normal', () => {
    expect(whySentence({ components: { hrv: 0, restingHr: 0.2, sleep: null } }, null)).toBe('Mesures du matin dans la normale.');
  });
  it('sans mesure ni ressenti mauvais : rien', () => {
    expect(whySentence(null, { soreness: 1, fatigue: 2, stress: 1, mood: 1, motivation: 2 })).toBeNull();
    expect(morningConcerns(null)).toEqual([]);
  });
});

describe('adviceOf', () => {
  const rec = (patch: Partial<Recommendation>): Recommendation => ({ level: 'moderate', reason: 'recovery-yellow', formOnly: false, feeling: false, downgraded: false, ...patch });
  it('athlète « tu », coach 3e personne', () => {
    expect(adviceOf(rec({}))).toEqual({ title: 'Vas-y en douceur', text: 'Récupération moyenne : garde l’intensité pour un jour mieux récupéré.' });
    expect(adviceOf(rec({}), 'coach').title).toBe('À doser');
    expect(adviceOf(rec({ level: 'rest', reason: 'overreaching' }), 'coach').text).toMatch(/Demande-lui/);
  });
  it('ressenti qui baisse le conseil', () => {
    expect(adviceOf(rec({ level: 'easy', feeling: true, downgraded: true }))).toEqual({
      title: 'Journée facile',
      text: 'Tes mesures et ton ressenti disent la même chose : endurance douce, 1 h au plus.',
    });
    expect(adviceOf(rec({ level: 'moderate', reason: 'recovery-green', feeling: true, downgraded: true }), 'coach').text).toBe(
      'Ses mesures sont bonnes, mais son ressenti dit fatigue : endurance plutôt qu’intensité.',
    );
    expect(adviceOf(rec({ level: 'moderate', reason: 'form-fresh', formOnly: true, feeling: true, downgraded: true })).text).toMatch(/^Ta Forme est bonne/);
  });
  it('ressenti qui confirme un conseil déjà prudent', () => {
    expect(adviceOf(rec({ level: 'easy', reason: 'recovery-red', feeling: true })).text).toMatch(/Ton ressenti va dans le même sens\.$/);
  });
});

describe('libellés', () => {
  it('état selon le lecteur', () => {
    expect(statusLabel('red')).toBe('Récupère encore');
    expect(statusLabel('red', 'coach')).toBe('À ménager');
  });
  it('mesure de la veille, selon le lecteur', () => {
    expect(staleLabel('2026-12-21', '2026-12-21')).toBeNull();
    expect(staleLabel('2026-12-20', '2026-12-21')).toMatch(/synchronise ta montre/);
    expect(staleLabel('2026-12-20', '2026-12-21', 'coach')).toMatch(/sa montre/);
  });
  it('calibrage et jours', () => {
    expect(calibrationLeft({ days: 3, needed: 7 })).toBe(4);
    expect(calibrationLeft({ days: 30, needed: 7 })).toBe(0);
    expect(weekdayInitial('2026-12-21')).toBe('L');
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysIso('2026-12-21', -6)).toBe('2026-12-15');
  });
});
