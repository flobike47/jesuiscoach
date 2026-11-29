-- ============================================================================
-- Premier remplissage de la fiche profil par l'athlète (parcours d'accueil).
-- `profile_onboarded_at` non nul = parcours terminé ou reporté (« Plus tard ») :
-- l'app ne le propose plus. Nul = à proposer à l'ouverture de l'app.
-- Les comptes existants sont marqués faits : seuls les nouveaux athlètes
-- voient le parcours. Colonne nullable sans défaut : rétrocompatible.
-- Pas de RLS : isolation dans src/db/repo.ts (toujours filtrée par users.id).
-- ============================================================================

alter table users add column profile_onboarded_at timestamptz;

update users set profile_onboarded_at = now();
