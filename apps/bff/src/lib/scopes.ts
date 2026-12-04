/**
 * Droits accordés par l'athlète sur l'écran de connexion d'Intervals.icu.
 * Certains y sont décochés par défaut (« Mise à jour des activités »,
 * « Bibliothèque ») et l'app ne peut pas les imposer : chaque fonction qui en
 * dépend vérifie le droit et fonctionne sans.
 */
export type ScopeArea = 'ACTIVITY' | 'WELLNESS' | 'CALENDAR' | 'LIBRARY' | 'SETTINGS';

/** Le jeton a-t-il ce droit ? WRITE vaut READ. Séparateur virgule ou espace. */
export function grants(scope: string, area: ScopeArea, level: 'READ' | 'WRITE'): boolean {
  const granted = scope.split(/[\s,]+/);
  return granted.includes(`${area}:WRITE`) || (level === 'READ' && granted.includes(`${area}:READ`));
}

/**
 * Faut-il tenter l'appel ? Scope inconnu (vide : non renvoyé à la connexion,
 * ancien compte) : on essaie, et un refus d'Intervals.icu le dira.
 */
export const mayUse = (scope: string, area: ScopeArea, level: 'READ' | 'WRITE'): boolean => scope.trim() === '' || grants(scope, area, level);
