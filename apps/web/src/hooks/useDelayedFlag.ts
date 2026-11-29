import { useEffect, useRef, useState } from 'react';

/**
 * Indicateur qui n'apparaît qu'après `delay` ms d'activité (pas de flash sur
 * un chargement rapide) et, une fois visible, reste au moins `minVisible` ms
 * (pas de scintillement quand l'activité s'arrête juste après).
 */
export function useDelayedFlag(active: boolean, { delay = 150, minVisible = 300 }: { delay?: number; minVisible?: number } = {}): boolean {
  const [visible, setVisible] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (active === visible) return;
    const wait = active ? delay : Math.max(0, minVisible - (Date.now() - shownAt.current));
    const t = setTimeout(() => {
      if (active) shownAt.current = Date.now();
      setVisible(active);
    }, wait);
    return () => clearTimeout(t);
  }, [active, visible, delay, minVisible]);

  return visible;
}
