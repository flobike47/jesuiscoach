import { describe, expect, it } from 'vitest';
import {
  addDays,
  baselineOf,
  overreachingOf,
  recommendationOf,
  recoveryOf,
  sleepSummary,
  statusOf,
  type Recovery,
  type WellnessDay,
} from '../src/lib/readiness.js';

const TODAY = '2026-12-21';
const H = 3600;
const noLoads = new Map<string, number>();

/** 60 jours « normaux » avant `TODAY` : HRV 55/65 ms, FC repos 48/50, nuits de 8 h. */
function history(n = 60, patch: (d: WellnessDay, i: number) => void = () => undefined): WellnessDay[] {
  const out: WellnessDay[] = [];
  for (let i = n; i >= 1; i--) {
    const d: WellnessDay = { date: addDays(TODAY, -i), hrv: i % 2 ? 55 : 65, restingHr: i % 2 ? 48 : 50, sleepSecs: 8 * H };
    patch(d, i);
    out.push(d);
  }
  return out;
}
const withToday = (days: WellnessDay[], today: Partial<WellnessDay>): WellnessDay[] => [
  ...days,
  { date: TODAY, hrv: null, restingHr: null, sleepSecs: null, ...today },
];

describe('baselineOf', () => {
  it('exige 7 mesures', () => {
    expect(baselineOf([1, 2, 3, 4, 5, 6])).toBeNull();
    expect(baselineOf([1, 2, 3, 4, 5, 6, 7])?.mean).toBe(4);
  });
  it('applique l’écart-type plancher', () => {
    expect(baselineOf([5, 5, 5, 5, 5, 5, 5], 1.5)?.sd).toBe(1.5);
  });
});

describe('recoveryOf', () => {
  it('un matin dans la norme vaut environ 57 (jaune)', () => {
    const r = recoveryOf(withToday(history(), { hrv: 60, restingHr: 49, sleepSecs: 8 * H }), noLoads, TODAY)!;
    expect(r.score).toBeGreaterThanOrEqual(52);
    expect(r.score).toBeLessThanOrEqual(62);
    expect(r.status).toBe('yellow');
    expect(r.hrvNormal).toBe(60);
    expect(r.restingHrNormal).toBe(49);
  });

  it('HRV haute et FC basse : vert', () => {
    const r = recoveryOf(withToday(history(), { hrv: 72, restingHr: 46, sleepSecs: 8.2 * H }), noLoads, TODAY)!;
    expect(r.status).toBe('green');
    expect(r.components.hrv).toBeGreaterThan(1);
    expect(r.components.restingHr).toBeGreaterThan(1);
  });

  it('HRV effondrée, FC haute, nuit courte : rouge', () => {
    const r = recoveryOf(withToday(history(), { hrv: 40, restingHr: 56, sleepSecs: 5 * H }), noLoads, TODAY)!;
    expect(r.status).toBe('red');
    expect(r.score).toBeLessThan(20);
  });

  it('sans HRV, se contente de la FC au repos', () => {
    const r = recoveryOf(withToday(history(), { restingHr: 46 }), noLoads, TODAY)!;
    expect(r.components.hrv).toBeNull();
    expect(r.score).toBeGreaterThan(57);
  });

  it('null sans HRV ni FC au repos, ou sans norme', () => {
    expect(recoveryOf(withToday(history(), { sleepSecs: 8 * H }), noLoads, TODAY)).toBeNull();
    expect(recoveryOf(withToday(history(5), { hrv: 60, restingHr: 49 }), noLoads, TODAY)).toBeNull();
  });

  it('ignore les valeurs aberrantes', () => {
    expect(recoveryOf(withToday(history(), { hrv: 900, restingHr: 3 }), noLoads, TODAY)).toBeNull();
  });

  it('le score est borné et les composantes plafonnées', () => {
    const r = recoveryOf(withToday(history(), { hrv: 290, restingHr: 30, sleepSecs: 15 * H }), noLoads, TODAY)!;
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.components.hrv).toBe(3);
    expect(r.components.sleep).toBe(1);
  });
});

describe('statusOf', () => {
  it('seuils 67 et 34', () => {
    expect(statusOf(67)).toBe('green');
    expect(statusOf(66)).toBe('yellow');
    expect(statusOf(34)).toBe('yellow');
    expect(statusOf(33)).toBe('red');
  });
});

describe('sleepSummary', () => {
  it('besoin de base 8 h par défaut avec trop peu de nuits', () => {
    const s = sleepSummary([{ date: TODAY, hrv: null, restingHr: null, sleepSecs: 7 * H }], noLoads, TODAY);
    expect(s.baseNeedSecs).toBe(8 * H);
    expect(s.regularity).toBeNull();
  });

  it('base = médiane des nuits, bornée entre 7 h et 9 h', () => {
    const short = history(30, (d) => (d.sleepSecs = 6 * H));
    expect(sleepSummary(short, noLoads, TODAY).baseNeedSecs).toBe(7 * H);
    const long = history(30, (d) => (d.sleepSecs = 8.5 * H));
    expect(sleepSummary(long, noLoads, TODAY).baseNeedSecs).toBe(8.5 * H);
  });

  it('dette sur 7 nuits et rattrapage dans le besoin de la nuit', () => {
    // Base 8 h ; trois nuits à 6 h → 6 h de dette.
    const days = withToday(
      history(30, (d, i) => {
        if (i <= 2) d.sleepSecs = 6 * H;
      }),
      { sleepSecs: 6 * H },
    );
    const s = sleepSummary(days, noLoads, TODAY);
    expect(s.debtSecs).toBe(6 * H);
    // 8 h + min(6 h × 0,25, 1 h) = 9 h.
    expect(s.needTonightSecs).toBe(9 * H);
  });

  it('une grosse charge augmente le besoin (30 min pour 100, au plus 1 h)', () => {
    const days = withToday(history(30), { sleepSecs: 8 * H });
    expect(sleepSummary(days, new Map([[TODAY, 100]]), TODAY).needTonightSecs).toBe(8.5 * H);
    expect(sleepSummary(days, new Map([[TODAY, 400]]), TODAY).needTonightSecs).toBe(9 * H);
  });

  it('performance plafonnée à 100 et régularité parfaite pour des nuits égales', () => {
    const s = sleepSummary(withToday(history(30), { sleepSecs: 10 * H }), noLoads, TODAY);
    expect(s.performance).toBe(100);
    const regular = sleepSummary(withToday(history(30), { sleepSecs: 8 * H }), noLoads, TODAY);
    expect(regular.regularity).toBe(100);
  });

  it('des nuits irrégulières baissent la régularité', () => {
    const days = withToday(history(30, (d, i) => (d.sleepSecs = i % 2 ? 6 * H : 9 * H)), { sleepSecs: 6 * H });
    expect(sleepSummary(days, noLoads, TODAY).regularity).toBeLessThan(10);
  });
});

describe('overreachingOf', () => {
  /** Les `n` derniers matins (aujourd'hui compris) dégradés. */
  function degraded(n: number, hrv: number, rhr: number): WellnessDay[] {
    const before = history(62).filter((d) => d.date <= addDays(TODAY, -n));
    const window = Array.from({ length: n }, (_, k) => ({ date: addDays(TODAY, -(n - 1 - k)), hrv, restingHr: rhr, sleepSecs: 7 * H }));
    return [...before, ...window];
  }

  it('HRV basse et FC haute sur 3 jours : alerte', () => {
    const a = overreachingOf(degraded(3, 44, 55), TODAY);
    expect(a?.code).toBe('overreaching');
    expect(a?.since).toBe(addDays(TODAY, -2));
    expect(a?.text).toMatch(/HRV \d+ % sous la normale/);
  });

  it('un seul signal ne suffit pas', () => {
    expect(overreachingOf(degraded(3, 44, 49), TODAY)).toBeNull();
    expect(overreachingOf(degraded(3, 60, 56), TODAY)).toBeNull();
  });

  it('il faut au moins 2 matins mesurés', () => {
    const days = degraded(3, 44, 55).map((d) => (d.date !== TODAY && d.date >= addDays(TODAY, -2) ? { ...d, hrv: null, restingHr: null } : d));
    expect(overreachingOf(days, TODAY)).toBeNull();
  });

  it('pas d’alerte sans norme', () => {
    expect(overreachingOf(degraded(3, 44, 55).slice(-5), TODAY)).toBeNull();
  });
});

describe('recommendationOf', () => {
  const rec = (status: Recovery['status']): Recovery => ({
    score: status === 'green' ? 80 : status === 'yellow' ? 50 : 20,
    status,
    hrv: 60,
    hrvNormal: 60,
    restingHr: 49,
    restingHrNormal: 49,
    sleepSecs: 8 * H,
    sleepNeedSecs: 8 * H,
    components: { hrv: 0, restingHr: 0, sleep: 0 },
  });
  const alert = { code: 'overreaching' as const, since: TODAY, text: '' };

  it('l’alerte passe avant tout', () => {
    expect(recommendationOf(rec('green'), 5, alert).level).toBe('rest');
  });
  it('suit la couleur de la récupération', () => {
    expect(recommendationOf(rec('red'), 0, null).level).toBe('easy');
    expect(recommendationOf(rec('yellow'), 0, null).level).toBe('moderate');
    expect(recommendationOf(rec('green'), 0, null).level).toBe('hard');
  });
  it('un feu vert avec beaucoup de fatigue devient une qualité courte', () => {
    expect(recommendationOf(rec('green'), -28, null)).toMatchObject({ level: 'moderate', reason: 'recovery-green-tired' });
  });
  it('sans récupération, la Forme seule', () => {
    expect(recommendationOf(null, -30, null)).toMatchObject({ level: 'easy', formOnly: true });
    expect(recommendationOf(null, -15, null).level).toBe('moderate');
    expect(recommendationOf(null, 3, null).level).toBe('hard');
    expect(recommendationOf(null, null, null).formOnly).toBe(true);
  });
});
