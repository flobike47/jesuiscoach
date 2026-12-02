import { useSyncExternalStore } from 'react';

/**
 * Source externe compatible `useSyncExternalStore` pour une media query :
 * la valeur suit les changements en direct (réglage d'accessibilité modifié
 * pendant que l'app est ouverte). Sans React, donc testable seule.
 */
export interface MediaQueryStore {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => boolean;
}

export function createMediaQueryStore(query: string): MediaQueryStore {
  // jsdom et quelques vieux navigateurs n'exposent pas matchMedia.
  const mql = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query)
      : null;

  return {
    subscribe(onChange) {
      const list = mql();
      if (!list) return () => {};
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    getSnapshot() {
      return mql()?.matches ?? false;
    },
  };
}

export const reducedMotionQuery = createMediaQueryStore('(prefers-reduced-motion: reduce)');

const stores = new Map<string, MediaQueryStore>();

/** Media query suivie en direct (redimensionnement, rotation de l'iPad). */
export function useMediaQuery(query: string): boolean {
  let store = stores.get(query);
  if (!store) stores.set(query, (store = createMediaQueryStore(query)));
  return useSyncExternalStore(store.subscribe, store.getSnapshot, () => false);
}

/** Grand écran (iPad paysage, ordinateur) : barre latérale, dialogues, vues larges. */
export const WIDE_QUERY = '(min-width: 1024px)';

export function useWide(): boolean {
  return useMediaQuery(WIDE_QUERY);
}
