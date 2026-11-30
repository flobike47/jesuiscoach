---
name: privacy-policy
description: Tenir la politique de confidentialité (apps/web/src/pages/Privacy.tsx) et les conditions d'utilisation (apps/web/src/pages/Terms.tsx) de jesuiscoach, FR + EN, alignées sur ce que l'app fait réellement. À utiliser dès qu'un changement ajoute, rend obligatoire, partage, conserve, envoie à un tiers ou supprime une donnée personnelle (nouvelle table ou colonne, nouveau champ de profil, nouveau fournisseur ou appareil, contenu des notifications, stockage local, durée de conservation, droits du coach, suppression de compte), ou quand l'utilisateur demande si la politique ou les CGU sont à jour.
---

# Politique de confidentialité et CGU — garder les textes fidèles au code

La page `/confidentialite` (`apps/web/src/pages/Privacy.tsx`) est publique et exigée par Intervals.icu pour valider l'app OAuth. Elle doit décrire **ce que le code fait**, ni plus ni moins. Un texte en retard sur le code, c'est une promesse fausse faite aux athlètes.

## 1. Quand la mettre à jour
Dès qu'un changement touche l'un de ces points (sinon, rien à faire) :
- **Ce qui est stocké** : nouvelle table ou colonne contenant une donnée sur une personne (`apps/bff/migrations/*.sql`).
- **Ce qui est obligatoire** : un champ facultatif devient requis (parcours d'accueil, formulaire bloquant). Cela change la base légale.
- **Qui voit quoi** : ce que le coach peut lire ou modifier (`assertCanView`, routes `/athletes/:id/*`), partage optionnel (`data_sharing`).
- **Vers où ça part** : nouveau fournisseur ou appareil (`apps/bff/src/providers`, `apps/bff/src/devices`), donnée nouvellement envoyée à Intervals.icu, contenu des notifications (`apps/bff/src/jobs/sync.ts`).
- **Combien de temps** : TTL du cache (`cache.ts`, `sources.ts`), durée des sessions, rotation des sauvegardes ou des journaux.
- **Suppression** : ce que `deleteAccount` (`apps/bff/src/sources.ts`) efface ou révoque (cascades `on delete cascade`, révocation chez les fournisseurs).
- **Côté navigateur** : nouvelle clé `localStorage` ou cookie (`grep -rn localStorage apps/web/src`).
- **Traitements nouveaux** : mesure d'audience, IA, export, e-mail… La politique affirme qu'il n'y en a pas.

## 2. Auditer avant d'écrire
Partir du code, pas de la mémoire :
```bash
git log --format='%h %ad %s' --date=short -- apps/web/src/pages/Privacy.tsx   # dernière mise à jour
git log --oneline <dernier-commit-politique>..HEAD                           # ce qui a changé depuis
ls apps/bff/migrations                                                       # tables créées depuis
grep -rn "localStorage\|sessionStorage\|persist(" apps/web/src | grep -v test
```
Pour chaque écart, noter : donnée, où elle est stockée, qui la voit, où elle part, combien de temps, comment elle est effacée. Relire aussi les textes courts qui parlent de données hors de la politique : `Welcome.tsx` (« Seul ton coach voit… »), `Settings.tsx` (suppression de compte), `Login.tsx`. Ils doivent rester vrais.

## 3. Bases légales (à garder cohérentes)
- **Service demandé** (art. 6.1.b RGPD) : ce sans quoi l'app ne fonctionne pas : identité, données d'entraînement, calendrier, objectifs, ressenti, valeurs de profil obligatoires.
- **Consentement explicite** (art. 9.2.a) : données de santé (blessures, partage de la courbe de poids), valeurs facultatives, appareils reliés, notifications. Doit rester **facultatif, retirable et séparé des CGU** (accepter les CGU ne vaut jamais consentement). Les blessures : accord `data_sharing.health_consent_at`, vérifié dans `careStore.ts` (lecture et écriture) et verrouillé en base (`careRepo.ts`) ; le retrait les efface. Une nouvelle donnée de santé suit le même modèle. Si une donnée de santé devient obligatoire, le signaler à l'utilisateur avant de l'écrire dans la politique : ce n'est plus un consentement libre.
- **Intérêt légitime** : journaux techniques (sécurité).

## 4. Écrire
- Modifier **les deux versions**, française et anglaise, dans le même commit, avec le même sens, section par section.
- Mettre à jour `UPDATED_FR` et `UPDATED_EN` (date du jour).
- Tutoyer, phrases courtes, aucun jargon : la page est lue par des cyclistes, pas par des juristes.
- Vocabulaire du projet : « Charge », « Puissance pondérée », « Intensité » (jamais TSS/NP/IF). En anglais : load, weighted power, intensity.
- Ne rien promettre que le code ne garantit pas (ex. « effacé » seulement si une cascade ou un job l'efface vraiment). Si le code ne tient pas la promesse attendue, **signaler l'écart** à l'utilisateur plutôt que d'adoucir le texte.
- Ne pas modifier `CONTACT`, `OWNER` ni `SITE` sans demande explicite.

## 5. Conditions d'utilisation (CGU)
- Acceptées une fois par version (table `terms_acceptances`, écran `/accepter-conditions`, garde dans `AppLayout`), par les coachs comme par les athlètes.
- **Toute modification du sens des CGU** change la version, des deux côtés, dans le même commit : `TERMS_VERSION` de `apps/bff/src/terms.ts` et de `apps/web/src/lib/terms.ts` (+ `TERMS_UPDATED_FR/EN`). Un test BFF vérifie qu'elles sont égales. Une coquille corrigée sans changer le sens ne change pas la version.
- Les CGU couvrent l'usage (santé et sécurité, rôle du coach, service sans garantie) ; tout ce qui touche aux données renvoie à la politique.

## 6. Vérifier
- `npm run check`.
- Ouvrir `/confidentialite` et `/conditions` (`npm run dev`) : les deux langues s'affichent, les listes et le lien « English version ↓ » marchent.
- Relire le diff FR/EN côte à côte : même nombre de puces, mêmes faits.
- Commit à part : `docs: politique de confidentialité …`, corps listant les écarts corrigés.
