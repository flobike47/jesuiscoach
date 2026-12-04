import { ZONES, type Zone } from './workout';
import { clamp, LIMITS, type BlockTarget, type InnerBlock } from './workoutBlocks';

/**
 * Remplissage rapide par zone dans l'éditeur par blocs : toucher « Z2 » met le
 * palier sur la plage de la zone, la rampe du bas au haut de la zone.
 */

/** Zone qui contient une valeur ; null sous la première ou au-dessus de la dernière. */
export function zoneAt(pct: number, target: BlockTarget): Zone | null {
  return ZONES[target].find((z) => pct >= z.low && pct < z.high + 1) ?? null;
}

/** Intensité « centrale » d'un bloc : milieu de la plage ou de la rampe. */
export const midOf = (b: InnerBlock): number => (b.kind === 'ramp' ? (b.from + b.to) / 2 : (b.low + b.high) / 2);

export function applyZone<T extends InnerBlock>(b: T, zone: Zone): T {
  const low = clamp(zone.low, LIMITS.minPct, LIMITS.maxPct);
  const high = clamp(zone.high, LIMITS.minPct, LIMITS.maxPct);
  return (b.kind === 'ramp' ? { ...b, from: low, to: high } : { ...b, low, high }) as T;
}
