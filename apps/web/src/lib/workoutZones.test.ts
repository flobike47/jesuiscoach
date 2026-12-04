import { describe, expect, it } from 'vitest';
import { ZONES, zoneColor } from './workout';
import { newBlock, type InnerBlock } from './workoutBlocks';
import { applyZone, zoneAt } from './workoutZones';

describe('zones en un toucher', () => {
  it('zones contiguës, croissantes, six par cible', () => {
    for (const zones of Object.values(ZONES)) {
      expect(zones).toHaveLength(6);
      zones.forEach((z, i) => {
        expect(z.high).toBeGreaterThan(z.low);
        if (i > 0) expect(z.low).toBe(zones[i - 1].high + 1);
      });
    }
  });

  it('zone d’une valeur, bornes comprises, et entre deux entiers', () => {
    expect(zoneAt(55, 'power')?.id).toBe('Z1');
    expect(zoneAt(56, 'power')?.id).toBe('Z2');
    expect(zoneAt(75, 'power')?.id).toBe('Z2');
    expect(zoneAt(75.5, 'power')?.id).toBe('Z2');
    expect(zoneAt(76, 'power')?.id).toBe('Z3');
    expect(zoneAt(30, 'power')).toBeNull();
    expect(zoneAt(160, 'power')).toBeNull();
    expect(zoneAt(85, 'hr')?.id).toBe('Z2');
    expect(zoneAt(101, 'hr')?.id).toBe('Z5a');
  });

  it('même couleur pour la pastille et pour la ligne du bloc', () => {
    expect([50, 60, 80, 100, 110, 130].map((v) => zoneColor(v))).toEqual([
      'var(--label-3)',
      'var(--blue)',
      'var(--green)',
      'var(--yellow)',
      'var(--orange)',
      'var(--red)',
    ]);
    expect([80, 85, 92, 97, 101, 104].map((v) => zoneColor(v, 'hr'))).toEqual([
      'var(--label-3)',
      'var(--blue)',
      'var(--green)',
      'var(--yellow)',
      'var(--orange)',
      'var(--red)',
    ]);
  });

  it('palier : plage de la zone ; rampe : du bas au haut', () => {
    const z2 = ZONES.power[1];
    expect(applyZone(newBlock('step') as InnerBlock, z2)).toMatchObject({ low: 56, high: 75 });
    expect(applyZone(newBlock('ramp') as InnerBlock, z2)).toMatchObject({ from: 56, to: 75 });
  });
});
